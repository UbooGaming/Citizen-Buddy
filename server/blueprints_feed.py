"""
Citizen Buddy — Signed Blueprints, Wikelo & Contract Rewards Feed Manager.

Mirrors server/mining_overlay_bridge.py's zero-friction .cbdata architecture:
  - Auto-pulls encrypted, HMAC-signed blueprints-data.cbdata from uboogaming.com
  - Verifies integrity via server/cbdata_codec.py before caching in data/blueprints_data_cache.cbdata
  - Seamlessly falls back to bundled server/data/blueprints-data.cbdata or JSON starter files offline
  - Supports custom user/org JSON bundle imports right inside server/ (no tools/ dependency)
"""
from __future__ import annotations

import json
import logging
import threading
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Tuple

from .cbdata_codec import is_cbdata, pack_cbdata, unpack_cbdata
from .storage import DATA_DIR
from .updater import APP_VERSION

logger = logging.getLogger("citizen_buddy.blueprints_feed")

SERVER_DATA_DIR = Path(__file__).resolve().parent / "data"
BUNDLED_BP_JSON = SERVER_DATA_DIR / "blueprints.json"
BUNDLED_CR_JSON = SERVER_DATA_DIR / "contract_rewards.json"
BUNDLED_CBDATA_PATH = SERVER_DATA_DIR / "blueprints-data.cbdata"
CACHE_CBDATA_PATH = DATA_DIR / "blueprints_data_cache.cbdata"
OFFICIAL_BLUEPRINTS_FEED_URL = "https://uboogaming.com/api/citizen-buddy-blueprints.php"


def _read_json_file(path: Path, default: Dict[str, Any]) -> Dict[str, Any]:
    if not path.is_file():
        return dict(default)
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else dict(default)
    except Exception:
        return dict(default)


def _validate_feed_payload(raw: Dict[str, Any]) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    if not isinstance(raw, dict):
        raise ValueError("Blueprints feed payload is not a JSON object")
    bp_db = raw.get("blueprints_db")
    cr_db = raw.get("contract_rewards")
    if not isinstance(bp_db, dict) or not isinstance(bp_db.get("blueprints"), list):
        raise ValueError("Missing blueprints_db.blueprints list in .cbdata payload")
    if isinstance(cr_db, dict):
        if not isinstance(cr_db.get("contracts"), list):
            cr_db = {**cr_db, "contracts": list(cr_db.get("rules") or [])}
    else:
        cr_db = {"schema_version": 1, "patch": bp_db.get("patch", "5.0"), "contracts": []}
    return bp_db, cr_db


def _load_bundled() -> Tuple[Dict[str, Any], Dict[str, Any], str]:
    if BUNDLED_CBDATA_PATH.is_file():
        try:
            bp_db, cr_db = _validate_feed_payload(unpack_cbdata(BUNDLED_CBDATA_PATH.read_bytes()))
            return bp_db, cr_db, "bundled_cbdata"
        except Exception as exc:
            logger.warning("Bundled blueprints-data.cbdata invalid, falling back to starter JSON: %s", exc)
    bp_db = _read_json_file(BUNDLED_BP_JSON, {"schema_version": 1, "patch": "5.0", "factions": [], "blueprints": [], "wikelo_trades": []})
    cr_db = _read_json_file(BUNDLED_CR_JSON, {"schema_version": 1, "patch": "5.0", "contracts": []})
    return bp_db, cr_db, "bundled"


class BlueprintsFeedManager:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.db_source: str = "bundled"
        self.last_pull_status: str = "Using bundled database"
        self._bp_db: Dict[str, Any] = {}
        self._cr_db: Dict[str, Any] = {}
        self.reload()

    def reload(self) -> None:
        if CACHE_CBDATA_PATH.is_file():
            try:
                bp_db, cr_db = _validate_feed_payload(unpack_cbdata(CACHE_CBDATA_PATH.read_bytes()))
                with self._lock:
                    self._bp_db = bp_db
                    self._cr_db = cr_db
                    self.db_source = "remote_cache"
                return
            except Exception as exc:
                logger.warning("Cached blueprints_data_cache.cbdata invalid, falling back to bundled: %s", exc)
        bp_db, cr_db, src = _load_bundled()
        with self._lock:
            self._bp_db = bp_db
            self._cr_db = cr_db
            self.db_source = src

    def get_blueprints_db(self) -> Dict[str, Any]:
        with self._lock:
            return dict(self._bp_db)

    def get_contract_rewards_db(self) -> Dict[str, Any]:
        with self._lock:
            return dict(self._cr_db)

    def snapshot(self) -> Dict[str, Any]:
        with self._lock:
            return {
                "patch": str(self._bp_db.get("patch") or "5.0"),
                "source": str(self._bp_db.get("source") or ""),
                "db_source": self.db_source,
                "blueprint_count": len(self._bp_db.get("blueprints") or []),
                "wikelo_count": len(self._bp_db.get("wikelo_trades") or []),
                "contract_rule_count": len(self._cr_db.get("contracts") or []),
                "last_pull_status": self.last_pull_status,
            }

    def pull_remote_data(self) -> Dict[str, Any]:
        try:
            req = urllib.request.Request(
                OFFICIAL_BLUEPRINTS_FEED_URL,
                headers={
                    "User-Agent": f"CitizenBuddy/{APP_VERSION} (+https://uboogaming.com)",
                    "X-Citizen-Buddy-App": "1",
                },
            )
            with urllib.request.urlopen(req, timeout=12) as resp:
                raw_bytes = resp.read()
            if not is_cbdata(raw_bytes):
                raise ValueError("Remote server did not return a signed .cbdata payload")
            payload = unpack_cbdata(raw_bytes)
            bp_db, cr_db = _validate_feed_payload(payload)
        except urllib.error.HTTPError as exc:
            msg = f"SC Data Index feed returned HTTP {exc.code}"
            self.last_pull_status = msg
            return {"ok": False, "error": msg}
        except urllib.error.URLError as exc:
            msg = f"Update server unreachable ({exc.reason})"
            self.last_pull_status = msg
            return {"ok": False, "error": msg}
        except Exception as exc:
            msg = f"Could not verify blueprints update: {exc}"
            self.last_pull_status = msg
            return {"ok": False, "error": msg}

        try:
            CACHE_CBDATA_PATH.parent.mkdir(parents=True, exist_ok=True)
            CACHE_CBDATA_PATH.write_bytes(pack_cbdata({"blueprints_db": bp_db, "contract_rewards": cr_db}))
        except OSError as exc:
            logger.warning("Could not persist blueprints cache: %s", exc)

        with self._lock:
            self._bp_db = bp_db
            self._cr_db = cr_db
            self.db_source = "remote_cache"
            bp_cnt = len(bp_db.get("blueprints") or [])
            wk_cnt = len(bp_db.get("wikelo_trades") or [])
            cr_cnt = len(cr_db.get("contracts") or [])
            patch = str(bp_db.get("patch") or "5.0")
            msg = f"Updated Blueprints ({patch}): {bp_cnt} blueprints, {wk_cnt} Wikelo trades, {cr_cnt} contract rules"
            self.last_pull_status = msg
            return {
                "ok": True,
                "message": msg,
                "db": dict(bp_db),
                "contract_rewards": dict(cr_db),
                "status": self.snapshot(),
            }

    def reset_to_bundled(self) -> Dict[str, Any]:
        if CACHE_CBDATA_PATH.is_file():
            try:
                CACHE_CBDATA_PATH.unlink()
            except OSError:
                pass
        bp_db, cr_db, src = _load_bundled()
        with self._lock:
            self._bp_db = bp_db
            self._cr_db = cr_db
            self.db_source = src
            self.last_pull_status = "Reverted to bundled database"
        return {
            "ok": True,
            "message": "Reverted Blueprints & Contract Rewards to bundled database",
            "db": self.get_blueprints_db(),
            "status": self.snapshot(),
        }

    def import_json_bundle(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        if not isinstance(payload, dict):
            return {"ok": False, "error": "JSON bundle must be an object"}
        with self._lock:
            bp_db = json.loads(json.dumps(self._bp_db))
            cr_db = json.loads(json.dumps(self._cr_db))

        by_bp = {b["id"]: b for b in bp_db.get("blueprints", []) if isinstance(b, dict) and b.get("id")}
        by_fac = {f["id"]: f for f in bp_db.get("factions", []) if isinstance(f, dict) and f.get("id")}
        by_wk = {w["id"]: w for w in bp_db.get("wikelo_trades", []) if isinstance(w, dict) and w.get("id")}
        by_cr = {str(r["match"]).lower(): r for r in cr_db.get("contracts", []) if isinstance(r, dict) and r.get("match")}

        added_bp = added_fac = added_wk = added_cr = 0
        for raw in payload.get("factions") or []:
            if isinstance(raw, dict) and raw.get("id") and raw.get("name"):
                fid = str(raw["id"]).strip()[:60]
                if fid not in by_fac:
                    added_fac += 1
                by_fac[fid] = {"id": fid, "name": str(raw["name"]).strip()[:80], "max_rank": max(1, min(10, int(raw.get("max_rank") or 5)))}

        for raw in payload.get("blueprints") or []:
            if isinstance(raw, dict) and raw.get("id") and raw.get("name"):
                bid = str(raw["id"]).strip()[:80]
                if bid not in by_bp:
                    added_bp += 1
                mats = []
                for m in raw.get("materials") or []:
                    if isinstance(m, dict) and m.get("name"):
                        mats.append({"name": str(m["name"]).strip()[:60], "qty": max(1, int(m.get("qty") or 1)), "minable": bool(m.get("minable", False))})
                by_bp[bid] = {
                    "id": bid,
                    "name": str(raw["name"]).strip()[:96],
                    "maker": str(raw.get("maker") or "Custom").strip()[:60],
                    "type": str(raw.get("type") or "Crafting").strip()[:40],
                    "kind": str(raw.get("kind") or "Item").strip()[:40],
                    "size": str(raw.get("size") or "Standard").strip()[:24],
                    "faction_req": raw.get("faction_req") if isinstance(raw.get("faction_req"), dict) else None,
                    "missions": [str(x).strip()[:90] for x in (raw.get("missions") or []) if str(x).strip()][:8],
                    "materials": mats,
                }

        for raw in payload.get("wikelo_trades") or []:
            if isinstance(raw, dict) and raw.get("id") and raw.get("give") and raw.get("receive"):
                wid = str(raw["id"]).strip()[:64]
                if wid not in by_wk:
                    added_wk += 1
                by_wk[wid] = {
                    "id": wid,
                    "give": str(raw["give"]).strip()[:140],
                    "receive": str(raw["receive"]).strip()[:120],
                    "location": str(raw.get("location") or "Wikelo Emporium").strip()[:80],
                    "notes": str(raw.get("notes") or "").strip()[:180],
                }

        for raw in payload.get("contract_rewards") or []:
            if isinstance(raw, dict) and raw.get("match"):
                mk = str(raw["match"]).strip().lower()[:90]
                if mk not in by_cr:
                    added_cr += 1
                by_cr[mk] = {
                    "match": mk,
                    "faction": str(raw.get("faction") or "Contract").strip()[:60],
                    "rep_gain": int(raw.get("rep_gain") or 0),
                    "blueprint_possible": bool(raw.get("blueprint_possible", False)),
                    "reward_blueprints": [str(x).strip()[:80] for x in (raw.get("reward_blueprints") or []) if str(x).strip()][:12],
                }

        bp_db["factions"] = list(by_fac.values())
        bp_db["blueprints"] = list(by_bp.values())
        bp_db["wikelo_trades"] = list(by_wk.values())
        if payload.get("patch"):
            bp_db["patch"] = str(payload["patch"]).strip()[:24]
            cr_db["patch"] = bp_db["patch"]
        bp_db["source"] = str(payload.get("source") or "Custom JSON Import").strip()[:90]
        cr_db["contracts"] = list(by_cr.values())

        try:
            CACHE_CBDATA_PATH.parent.mkdir(parents=True, exist_ok=True)
            CACHE_CBDATA_PATH.write_bytes(pack_cbdata({"blueprints_db": bp_db, "contract_rewards": cr_db}))
        except OSError as exc:
            logger.warning("Could not persist imported blueprints bundle: %s", exc)

        with self._lock:
            self._bp_db = bp_db
            self._cr_db = cr_db
            self.db_source = "remote_cache"
            self.last_pull_status = f"Imported JSON (+{added_bp} blueprints, +{added_wk} Wikelo, +{added_cr} rules)"

        return {
            "ok": True,
            "message": f"Imported JSON bundle: +{added_bp} blueprints, +{added_fac} factions, +{added_wk} Wikelo trades, +{added_cr} contract rules.",
            "db": self.get_blueprints_db(),
            "contract_rewards": self.get_contract_rewards_db(),
        }
