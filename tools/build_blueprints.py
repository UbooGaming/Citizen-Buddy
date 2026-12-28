"""
Citizen Buddy — Offline Blueprint & Contract Reward Builder (T1-A / T1-B / P2-1).

Documented Community / User JSON Bundle Format (all top-level keys optional):
{
  "schema_version": 1,
  "patch": "5.0",
  "source": "My Open Dataset / Local Extraction",
  "factions": [
    { "id": "hurston_security", "name": "Hurston Security", "max_rank": 5 }
  ],
  "blueprints": [
    {
      "id": "bp_unique_slug",
      "name": "Item Display Name",
      "maker": "Manufacturer",
      "type": "Weapon | Armor | Ship Component | Ship Weapon | Crafting",
      "kind": "Assault Rifle",
      "size": "S2 | Personal",
      "faction_req": { "faction": "hurston_security", "rank": 2 },
      "missions": ["Mission Name"],
      "materials": [
        { "name": "Titanium", "qty": 4, "minable": true }
      ]
    }
  ],
  "wikelo_trades": [
    {
      "id": "wk_unique_slug",
      "give": "50x MG Scrip",
      "receive": "1x Wikelo Favor",
      "location": "Wikelo Emporium (Stanton)",
      "notes": "Optional note"
    }
  ],
  "contract_rewards": [
    {
      "match": "defend occupants",
      "faction": "Hurston Security",
      "rep_gain": 120,
      "blueprint_possible": true,
      "reward_blueprints": ["bp_unique_slug"]
    }
  ]
}

Note on Data.p4k:
  Star Citizen's `Data.p4k` uses CryEngine Zstd-compressed entries and stores
  game data in binary DataCore (`.dcb`) format rather than plain XML/JSON.
  This tool detects that cleanly and points users to the JSON bundle importer.

Usage:
    python tools/build_blueprints.py --p4k "C:\\Program Files\\Roberts Space Industries\\StarCitizen\\LIVE\\Data.p4k"
    python tools/build_blueprints.py --import-json "path/to/bundle.json"
    python tools/build_blueprints.py --print-schema
"""
from __future__ import annotations

import argparse
import json
import re
import zipfile
from pathlib import Path
from typing import Any, Dict, List

ROOT = Path(__file__).resolve().parent.parent
BP_PATH = ROOT / "server" / "data" / "blueprints.json"
CR_PATH = ROOT / "server" / "data" / "contract_rewards.json"

BUNDLE_SCHEMA_EXAMPLE = {
    "schema_version": 1,
    "patch": "5.0",
    "source": "Example Open/User Dataset",
    "factions": [{"id": "example_faction", "name": "Example Faction", "max_rank": 5}],
    "blueprints": [
        {
            "id": "bp_example_item",
            "name": "Example Item",
            "maker": "Example Maker",
            "type": "Weapon",
            "kind": "Rifle",
            "size": "Personal",
            "faction_req": {"faction": "example_faction", "rank": 2},
            "missions": ["Example Mission"],
            "materials": [{"name": "Titanium", "qty": 4, "minable": True}],
        }
    ],
    "wikelo_trades": [
        {
            "id": "wk_example_trade",
            "give": "10x Token",
            "receive": "1x Reward",
            "location": "Wikelo Emporium",
            "notes": "Example trade",
        }
    ],
    "contract_rewards": [
        {
            "match": "example mission",
            "faction": "Example Faction",
            "rep_gain": 120,
            "blueprint_possible": True,
            "reward_blueprints": ["bp_example_item"],
        }
    ],
}


def _humanize_slug(slug: str) -> str:
    clean = re.sub(r"^(bp_|blueprint_|recipe_|craft_)", "", slug, flags=re.IGNORECASE)
    clean = re.sub(r"\.(xml|dcb|json)$", "", clean, flags=re.IGNORECASE)
    parts = [p for p in re.split(r"[_\-]+", clean) if p]
    return " ".join(p.upper() if len(p) <= 3 else p.capitalize() for p in parts)


def _guess_type(path_lower: str) -> str:
    if "armor" in path_lower or "helmet" in path_lower or "undersuit" in path_lower:
        return "Armor"
    if "shipweapon" in path_lower or "turret" in path_lower or "repeater" in path_lower or "cannon" in path_lower:
        return "Ship Weapon"
    if "weapon" in path_lower or "rifle" in path_lower or "pistol" in path_lower or "lmg" in path_lower:
        return "Weapon"
    if "shield" in path_lower or "quantum" in path_lower or "power" in path_lower or "cooler" in path_lower or "mining" in path_lower:
        return "Ship Component"
    return "Crafting"


def _p4k_guidance_msg(reason: str) -> str:
    return (
        f"{reason} Star Citizen's Data.p4k is a CryEngine archive (often Zstd-compressed, "
        "compression method 93) storing records in binary DataCore (.dcb) format rather than plain XML/JSON. "
        "Extract or obtain an open-licensed/user-generated JSON bundle and import it via "
        "'📥 IMPORT JSON' in the Blueprints tab or `python tools/build_blueprints.py --import-json bundle.json`."
    )


def scan_local_p4k(p4k_path: Path) -> Dict[str, Any]:
    """Read-only scan of Data.p4k with explicit CryEngine/Zstd/.dcb detection."""
    if not p4k_path.exists():
        return {"ok": False, "error": f"Data.p4k not found at {p4k_path}"}

    # Inspect leading magic bytes without loading the huge archive
    try:
        with p4k_path.open("rb") as f:
            head = f.read(8)
    except OSError as exc:
        return {"ok": False, "error": f"Could not open Data.p4k: {exc}"}

    is_pk_like = head.startswith((b"PK\x03\x04", b"PK\x03\x14", b"PK\x05\x06"))
    if not is_pk_like:
        return {
            "ok": False,
            "format": "cryengine_p4k",
            "error": _p4k_guidance_msg("Detected CryEngine P4K header (not a standard zip archive)."),
        }

    existing = json.loads(BP_PATH.read_text(encoding="utf-8")) if BP_PATH.exists() else {"blueprints": []}
    by_id = {b["id"]: b for b in existing.get("blueprints", []) if isinstance(b, dict) and b.get("id")}
    added = 0
    saw_dcb = False
    saw_zstd = False

    try:
        with zipfile.ZipFile(p4k_path, "r") as zf:
            for info in zf.infolist():
                fn = info.filename
                low = fn.lower()
                if info.compress_type == 93:
                    saw_zstd = True
                if low.endswith(".dcb"):
                    saw_dcb = True
                    continue
                if not any(tok in low for tok in ("blueprint", "crafting/recipes", "crafting\\recipes")):
                    continue
                if not low.endswith((".xml", ".json")):
                    continue
                stem = Path(fn).stem
                bp_id = "p4k_" + re.sub(r"[^a-z0-9_]+", "_", stem.lower()).strip("_")
                if not bp_id or bp_id in by_id:
                    continue
                by_id[bp_id] = {
                    "id": bp_id,
                    "name": _humanize_slug(stem),
                    "maker": "Star Citizen (Local Data.p4k)",
                    "type": _guess_type(low),
                    "kind": "Discovered Record",
                    "size": "Standard",
                    "faction_req": None,
                    "missions": ["Local Data.p4k Record"],
                    "materials": [],
                }
                added += 1
    except (zipfile.BadZipFile, NotImplementedError) as exc:
        return {
            "ok": False,
            "format": "cryengine_p4k_zstd",
            "error": _p4k_guidance_msg(f"Archive could not be parsed as plain zip ({exc})."),
        }
    except Exception as exc:
        return {"ok": False, "error": f"Could not read Data.p4k: {exc}"}

    if added == 0 and (saw_dcb or saw_zstd):
        detail = "Detected Zstd-compressed entries and binary DataCore (.dcb) records" if (saw_dcb and saw_zstd) else (
            "Detected binary DataCore (.dcb) records" if saw_dcb else "Detected Zstd-compressed entries"
        )
        return {
            "ok": False,
            "format": "datacore_dcb",
            "saw_dcb": saw_dcb,
            "saw_zstd": saw_zstd,
            "error": _p4k_guidance_msg(f"{detail}; 0 plain XML/JSON blueprint records found."),
        }

    existing["blueprints"] = list(by_id.values())
    existing["source"] = f"Local Data.p4k ({p4k_path.parent.name}) + Built-in Starter"
    BP_PATH.write_text(json.dumps(existing, indent=2), encoding="utf-8")
    return {
        "ok": True,
        "added": added,
        "total": len(existing["blueprints"]),
        "message": f"Scanned Data.p4k: +{added} new record(s) ({len(existing['blueprints'])} total).",
    }


def _clean_material(raw: Any) -> Dict[str, Any] | None:
    if not isinstance(raw, dict) or not raw.get("name"):
        return None
    try:
        qty = max(1, int(raw.get("qty") or 1))
    except (TypeError, ValueError):
        qty = 1
    return {
        "name": str(raw["name"]).strip()[:60],
        "qty": qty,
        "minable": bool(raw.get("minable", False)),
    }


def _clean_blueprint(raw: Any, warnings: List[str]) -> Dict[str, Any] | None:
    if not isinstance(raw, dict) or not raw.get("id") or not raw.get("name"):
        warnings.append("Skipped blueprint entry missing 'id' or 'name'.")
        return None
    bp_id = str(raw["id"]).strip()[:80]
    mats = [m for m in (_clean_material(x) for x in (raw.get("materials") or [])) if m is not None]
    freq = None
    if isinstance(raw.get("faction_req"), dict) and raw["faction_req"].get("faction"):
        try:
            rank = max(0, min(10, int(raw["faction_req"].get("rank") or 0)))
        except (TypeError, ValueError):
            rank = 0
        freq = {"faction": str(raw["faction_req"]["faction"]).strip()[:60], "rank": rank}
    missions = [str(m).strip()[:100] for m in (raw.get("missions") or []) if str(m).strip()][:20]
    return {
        "id": bp_id,
        "name": str(raw["name"]).strip()[:100],
        "maker": str(raw.get("maker") or "").strip()[:60],
        "type": str(raw.get("type") or "Crafting").strip()[:40],
        "kind": str(raw.get("kind") or "").strip()[:40],
        "size": str(raw.get("size") or "").strip()[:24],
        "faction_req": freq,
        "missions": missions,
        "materials": mats[:30],
    }


def import_community_bundle(data: Any) -> Dict[str, Any]:
    """Validate and merge a full blueprints/factions/wikelo/contract_rewards JSON bundle."""
    if isinstance(data, list):
        data = {"blueprints": data}
    if not isinstance(data, dict):
        return {"ok": False, "error": "JSON root must be an object (or list of blueprints)."}

    warnings: List[str] = []
    existing_bp = json.loads(BP_PATH.read_text(encoding="utf-8")) if BP_PATH.exists() else {
        "schema_version": 1, "patch": "5.0", "factions": [], "blueprints": [], "wikelo_trades": []
    }
    existing_cr = json.loads(CR_PATH.read_text(encoding="utf-8")) if CR_PATH.exists() else {
        "schema_version": 1, "patch": "5.0", "contracts": []
    }

    added = {"blueprints": 0, "factions": 0, "wikelo_trades": 0, "contract_rewards": 0}
    updated = {"blueprints": 0, "factions": 0, "wikelo_trades": 0, "contract_rewards": 0}

    # 1. Factions
    if "factions" in data:
        if not isinstance(data["factions"], list):
            warnings.append("'factions' must be a list — skipped.")
        else:
            fac_map = {f["id"]: f for f in existing_bp.get("factions", []) if isinstance(f, dict) and f.get("id")}
            for item in data["factions"]:
                if not isinstance(item, dict) or not item.get("id") or not item.get("name"):
                    warnings.append("Skipped faction entry missing 'id' or 'name'.")
                    continue
                fid = str(item["id"]).strip()[:60]
                try:
                    mr = max(1, min(10, int(item.get("max_rank") or 5)))
                except (TypeError, ValueError):
                    mr = 5
                if fid in fac_map:
                    updated["factions"] += 1
                else:
                    added["factions"] += 1
                fac_map[fid] = {"id": fid, "name": str(item["name"]).strip()[:80], "max_rank": mr}
            existing_bp["factions"] = list(fac_map.values())

    # 2. Blueprints
    if "blueprints" in data:
        if not isinstance(data["blueprints"], list):
            warnings.append("'blueprints' must be a list — skipped.")
        else:
            bp_map = {b["id"]: b for b in existing_bp.get("blueprints", []) if isinstance(b, dict) and b.get("id")}
            for raw_bp in data["blueprints"]:
                clean = _clean_blueprint(raw_bp, warnings)
                if not clean:
                    continue
                if clean["id"] in bp_map:
                    updated["blueprints"] += 1
                else:
                    added["blueprints"] += 1
                bp_map[clean["id"]] = clean
            existing_bp["blueprints"] = list(bp_map.values())

    # 3. Wikelo Trades
    if "wikelo_trades" in data:
        if not isinstance(data["wikelo_trades"], list):
            warnings.append("'wikelo_trades' must be a list — skipped.")
        else:
            wk_map = {w["id"]: w for w in existing_bp.get("wikelo_trades", []) if isinstance(w, dict) and w.get("id")}
            for item in data["wikelo_trades"]:
                if not isinstance(item, dict) or not item.get("id") or not item.get("give") or not item.get("receive"):
                    warnings.append("Skipped wikelo_trade missing 'id', 'give', or 'receive'.")
                    continue
                wid = str(item["id"]).strip()[:80]
                if wid in wk_map:
                    updated["wikelo_trades"] += 1
                else:
                    added["wikelo_trades"] += 1
                wk_map[wid] = {
                    "id": wid,
                    "give": str(item["give"]).strip()[:120],
                    "receive": str(item["receive"]).strip()[:120],
                    "location": str(item.get("location") or "Wikelo Emporium").strip()[:80],
                    "notes": str(item.get("notes") or "").strip()[:200],
                }
            existing_bp["wikelo_trades"] = list(wk_map.values())

    # 4. Contract Rewards
    if "contract_rewards" in data:
        if not isinstance(data["contract_rewards"], list):
            warnings.append("'contract_rewards' must be a list — skipped.")
        else:
            cr_map = {
                str(c.get("match", "")).strip().lower(): c
                for c in existing_cr.get("contracts", [])
                if isinstance(c, dict) and c.get("match")
            }
            for item in data["contract_rewards"]:
                if not isinstance(item, dict) or not item.get("match"):
                    warnings.append("Skipped contract_reward entry missing 'match'.")
                    continue
                mkey = str(item["match"]).strip().lower()[:80]
                try:
                    rep_gain = max(0, int(item.get("rep_gain") or 0))
                except (TypeError, ValueError):
                    rep_gain = 0
                rbs = [str(x).strip()[:80] for x in (item.get("reward_blueprints") or []) if str(x).strip()][:20]
                if mkey in cr_map:
                    updated["contract_rewards"] += 1
                else:
                    added["contract_rewards"] += 1
                cr_map[mkey] = {
                    "match": str(item["match"]).strip()[:80],
                    "faction": str(item.get("faction") or "").strip()[:80],
                    "rep_gain": rep_gain,
                    "blueprint_possible": bool(item.get("blueprint_possible", bool(rbs))),
                    "reward_blueprints": rbs,
                }
            existing_cr["contracts"] = list(cr_map.values())

    total_touched = sum(added.values()) + sum(updated.values())
    if total_touched == 0:
        return {
            "ok": False,
            "error": "No valid blueprints, factions, wikelo_trades, or contract_rewards entries found in JSON.",
            "warnings": warnings[:15],
        }

    if data.get("patch"):
        existing_bp["patch"] = str(data["patch"]).strip()[:20]
        existing_cr["patch"] = str(data["patch"]).strip()[:20]
    if data.get("source"):
        existing_bp["source"] = str(data["source"]).strip()[:140]

    BP_PATH.parent.mkdir(parents=True, exist_ok=True)
    BP_PATH.write_text(json.dumps(existing_bp, indent=2), encoding="utf-8")
    CR_PATH.write_text(json.dumps(existing_cr, indent=2), encoding="utf-8")

    return {
        "ok": True,
        "added": added,
        "updated": updated,
        "warnings": warnings[:15],
        "totals": {
            "blueprints": len(existing_bp.get("blueprints", [])),
            "factions": len(existing_bp.get("factions", [])),
            "wikelo_trades": len(existing_bp.get("wikelo_trades", [])),
            "contract_rewards": len(existing_cr.get("contracts", [])),
        },
        "message": (
            f"Imported bundle: +{added['blueprints']} bp ({updated['blueprints']} upd), "
            f"+{added['factions']} factions, +{added['wikelo_trades']} Wikelo, "
            f"+{added['contract_rewards']} contract rules."
        ),
    }


def import_community_json(json_path: Path) -> Dict[str, Any]:
    if not json_path.exists():
        return {"ok": False, "error": f"File not found: {json_path}"}
    try:
        data = json.loads(json_path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        return {"ok": False, "error": f"Invalid JSON file: {exc}"}
    return import_community_bundle(data)


def main() -> None:
    ap = argparse.ArgumentParser(description="Citizen Buddy offline Blueprints & Contract Rewards builder")
    ap.add_argument("--p4k", type=str, help="Path to local Star Citizen LIVE\\Data.p4k")
    ap.add_argument("--import-json", type=str, help="Path to open-licensed/user JSON bundle")
    ap.add_argument("--print-schema", action="store_true", help="Print example JSON bundle schema")
    args = ap.parse_args()
    if args.print_schema:
        print(json.dumps(BUNDLE_SCHEMA_EXAMPLE, indent=2))
    elif args.p4k:
        print(json.dumps(scan_local_p4k(Path(args.p4k)), indent=2))
    elif args.import_json:
        print(json.dumps(import_community_json(Path(args.import_json)), indent=2))
    else:
        ap.print_help()


if __name__ == "__main__":
    main()
