r"""
Pack Star Citizen blueprints, Wikelo trades, factions & contract reward rules
from SCData (G:\Coding\SCData\output\blueprints.json + Website\main\data\scdata\wikelo.json)
into an encrypted, compressed, HMAC-signed .cbdata file + blueprints-meta.json
for Website\main\data\scdata\.

Usage:
  python tools/pack_blueprints_data.py --website
  python tools/pack_blueprints_data.py --website --bundle
  python tools/pack_blueprints_data.py --out dist/blueprints-data.cbdata
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from server.cbdata_codec import pack_cbdata, unpack_cbdata

SCDATA_BLUEPRINTS_PATH = Path(r"G:\Coding\SCData\output\blueprints.json")
SCDATA_MANIFEST_PATH = Path(r"G:\Coding\SCData\output\manifest.json")
WEBSITE_SCDATA_DIR = Path(r"C:\Users\Uboo\OneDrive\Documents\Coding\Website\main\data\scdata")
WIKELO_JSON_PATH = WEBSITE_SCDATA_DIR / "wikelo.json"
STARTER_BP_PATH = ROOT / "server" / "data" / "blueprints.json"
STARTER_CR_PATH = ROOT / "server" / "data" / "contract_rewards.json"
BUNDLED_CBDATA_PATH = ROOT / "server" / "data" / "blueprints-data.cbdata"


def _detect_live_game_version(fallback_patch: str = "5.0") -> tuple[str, str]:
    if SCDATA_MANIFEST_PATH.is_file():
        try:
            m = json.loads(SCDATA_MANIFEST_PATH.read_text(encoding="utf-8", errors="ignore"))
            game = m.get("game") or {}
            gv = str(game.get("gameVersion") or "").strip()
            lv = str(game.get("launcherVersion") or "").strip()
            if gv:
                return gv, lv
        except Exception:
            pass
    return fallback_patch, ""


def _humanize_slug(slug: str) -> str:
    clean = re.sub(r"^(BP_CRAFT_|BP_|blueprint_|craft_)", "", str(slug or ""), flags=re.IGNORECASE)
    parts = [p for p in re.split(r"[_\-]+", clean) if p and not p.isdigit()]
    if not parts:
        return str(slug or "Blueprint")
    return " ".join(p.upper() if len(p) <= 3 else p.capitalize() for p in parts)


def _classify_category(cat: str, name: str) -> tuple[str, str, str]:
    low = f"{cat} {name}".lower()
    if any(k in low for k in ("armour", "armor", "helmet", "undersuit", "flightsuit", "backpack", "core", "arms", "legs")):
        kind = "Armor"
        if "heavy" in low:
            kind = "Heavy Armor"
        elif "medium" in low:
            kind = "Medium Armor"
        elif "light" in low:
            kind = "Light Armor"
        elif "undersuit" in low or "flightsuit" in low:
            kind = "Undersuit"
        elif "backpack" in low:
            kind = "Backpack"
        return "Armor", kind, "Personal"
    if any(k in low for k in ("shipweapon", "turret", "repeater", "cannon", "missile", "railgun_ship")):
        return "Ship Weapon", "Ship Weapon", "Ship"
    if any(k in low for k in ("shield", "quantum", "powerplant", "cooler", "mining", "salvage", "radar", "component")):
        return "Ship Component", "Ship Component", "Ship"
    if any(k in low for k in ("ammo", "mag", "magazine", "battery", "grenade", "medpen", "gadget")):
        return "Weapon", "Ammo / Utility", "Personal"
    if any(k in low for k in ("weapon", "rifle", "pistol", "lmg", "smg", "shotgun", "sniper", "knife", "fps")):
        kind = "FPS Weapon"
        if "lmg" in low:
            kind = "LMG"
        elif "smg" in low:
            kind = "SMG"
        elif "pistol" in low:
            kind = "Pistol"
        elif "sniper" in low:
            kind = "Sniper Rifle"
        elif "shotgun" in low:
            kind = "Shotgun"
        elif "rifle" in low:
            kind = "Assault Rifle"
        return "Weapon", kind, "Personal"
    return "Crafting", "Craftable Item", "Standard"


def _guess_maker(entity_class: str, bp_id: str) -> str:
    low = f"{entity_class} {bp_id}".lower()
    makers = {
        "behr": "Behring",
        "ksar": "Kastak Arms",
        "klwe": "Klaus & Werner",
        "gmni": "Gemini",
        "volt": "Volt",
        "apoc": "Apocalypse Arms",
        "hdpc": "Hurston Dynamics",
        "cds_": "Clark Defense Systems",
        "rsi_": "RSI",
        "aegs": "Aegis Dynamics",
        "anvl": "Anvil Aerospace",
        "drak": "Drake Interplanetary",
        "crus": "Crusader Industries",
        "misc": "MISC",
        "orig": "Origin Jumpworks",
        "banu": "Banu",
        "vncl": "Vanduul",
        "gama": "Gallenson Tactical",
        "qrt_": "Quirinus Tech",
        "ccc_": "Caldera",
    }
    for prefix, label in makers.items():
        if prefix in low:
            return label
    return "Star Citizen"


def _prettify_faction(gen_name: str) -> tuple[str, str]:
    raw = str(gen_name or "").split("_")[0].strip()
    if not raw:
        return "", ""
    spaced = re.sub(r"(?<!^)([A-Z])", r" \1", raw).strip()
    fid = re.sub(r"[^a-z0-9]+", "_", spaced.lower()).strip("_")
    return fid, spaced


def _load_wikelo_trades() -> List[Dict[str, Any]]:
    if not WIKELO_JSON_PATH.is_file():
        return []
    try:
        wk = json.loads(WIKELO_JSON_PATH.read_text(encoding="utf-8", errors="ignore"))
    except Exception:
        return []
    trades: List[Dict[str, Any]] = []
    for rec in wk.get("recipes") or []:
        if not isinstance(rec, dict) or not rec.get("available"):
            continue
        rid = str(rec.get("id") or rec.get("guid") or "").strip()
        title = str(rec.get("title") or "").strip()
        if not rid or not title or "DO_NOT_USE" in rid.upper():
            continue
        costs = rec.get("cost") or []
        give_parts = []
        for c in costs:
            if not isinstance(c, dict):
                continue
            amt = c.get("amount") or 1
            nm = str(c.get("name") or c.get("id") or "Item").strip()
            give_parts.append(f"{amt}x {nm}")
        rewards = rec.get("reward") or rec.get("rewards") or []
        rec_parts = []
        if isinstance(rewards, list):
            for r in rewards:
                if isinstance(r, dict):
                    amt = r.get("amount") or 1
                    nm = str(r.get("name") or r.get("id") or "").strip()
                    if nm:
                        rec_parts.append(f"{amt}x {nm}" if amt != 1 else nm)
        receive = " + ".join(rec_parts) if rec_parts else title
        cat = str(rec.get("category") or rec.get("group") or "").strip()
        trades.append({
            "id": f"wk_{re.sub(r'[^a-z0-9_]+', '_', rid.lower()).strip('_')[:60]}",
            "give": " + ".join(give_parts) if give_parts else "See Wikelo contract",
            "receive": receive[:120],
            "location": "Wikelo Emporium (Stanton)",
            "notes": f"{title}" + (f" • {cat.title()}" if cat else ""),
        })
    return trades


def build_combined_payload() -> Dict[str, Any]:
    game_ver, launcher_ver = _detect_live_game_version("5.0")

    starter_bp = json.loads(STARTER_BP_PATH.read_text(encoding="utf-8")) if STARTER_BP_PATH.is_file() else {}
    starter_cr = json.loads(STARTER_CR_PATH.read_text(encoding="utf-8")) if STARTER_CR_PATH.is_file() else {}

    factions_by_id: Dict[str, Dict[str, Any]] = {}
    for f in starter_bp.get("factions") or []:
        if isinstance(f, dict) and f.get("id"):
            factions_by_id[f["id"]] = dict(f)

    bp_by_id: Dict[str, Dict[str, Any]] = {}
    for b in starter_bp.get("blueprints") or []:
        if isinstance(b, dict) and b.get("id"):
            bp_by_id[b["id"]] = dict(b)

    rules_by_match: Dict[str, Dict[str, Any]] = {}
    for r in starter_cr.get("contracts") or starter_cr.get("rules") or []:
        if isinstance(r, dict) and r.get("match"):
            rules_by_match[str(r["match"]).lower()] = dict(r)

    scdata_count = 0
    if SCDATA_BLUEPRINTS_PATH.is_file():
        raw_bps = json.loads(SCDATA_BLUEPRINTS_PATH.read_text(encoding="utf-8", errors="ignore"))
        if isinstance(raw_bps, list):
            for entry in raw_bps:
                if not isinstance(entry, dict):
                    continue
                raw_id = str(entry.get("id") or "").strip()
                cat = str(entry.get("category") or "").strip()
                if not raw_id or "$templates" in cat.lower() or "template" in raw_id.lower():
                    continue
                bp_id = re.sub(r"[^a-z0-9_]+", "_", raw_id.lower()).strip("_")[:80]
                if not bp_id:
                    continue
                name = str(entry.get("outputEntityName") or "").strip()
                if not name or name.startswith("@"):
                    name = _humanize_slug(entry.get("outputEntityClass") or raw_id)
                btype, bkind, bsize = _classify_category(cat, name)
                maker = _guess_maker(str(entry.get("outputEntityClass") or ""), raw_id)

                missions: List[str] = []
                seen_m: set[str] = set()
                faction_req = None
                for cs in entry.get("contractSources") or []:
                    if not isinstance(cs, dict):
                        continue
                    mtitle = str(cs.get("title") or "").strip()
                    if mtitle and not mtitle.startswith("@") and mtitle.lower() not in seen_m:
                        seen_m.add(mtitle.lower())
                        missions.append(mtitle[:90])
                    fid, fname = _prettify_faction(cs.get("generator") or "")
                    if fid and fname and fid not in factions_by_id:
                        factions_by_id[fid] = {"id": fid, "name": fname, "max_rank": 5}
                    if fid and faction_req is None:
                        faction_req = {"faction": fid, "rank": 1}
                    if mtitle and not mtitle.startswith("@"):
                        mkey = mtitle.lower()
                        rule = rules_by_match.get(mkey)
                        if rule is None:
                            rule = {
                                "match": mkey[:90],
                                "faction": fname or "Contract",
                                "rep_gain": 100,
                                "blueprint_possible": True,
                                "reward_blueprints": [],
                            }
                            rules_by_match[mkey] = rule
                        if bp_id not in rule["reward_blueprints"] and len(rule["reward_blueprints"]) < 12:
                            rule["reward_blueprints"].append(bp_id)

                if bp_id not in bp_by_id:
                    bp_by_id[bp_id] = {
                        "id": bp_id,
                        "name": name[:96],
                        "maker": maker,
                        "type": btype,
                        "kind": bkind,
                        "size": bsize,
                        "craft_minutes": int(entry.get("craftMinutes") or 0),
                        "faction_req": faction_req,
                        "missions": missions[:8],
                        "materials": [],
                    }
                    scdata_count += 1

    wikelo_trades = _load_wikelo_trades()
    if not wikelo_trades:
        wikelo_trades = list(starter_bp.get("wikelo_trades") or [])

    blueprints_db = {
        "schema_version": 1,
        "patch": game_ver,
        "source": f"SC Data Index (uboogaming.com • {game_ver})",
        "factions": sorted(factions_by_id.values(), key=lambda x: str(x.get("name") or "")),
        "blueprints": sorted(bp_by_id.values(), key=lambda x: str(x.get("name") or "")),
        "wikelo_trades": wikelo_trades,
    }
    contract_rewards = {
        "schema_version": 1,
        "patch": game_ver,
        "source": f"SC Data Index (uboogaming.com • {game_ver})",
        "contracts": list(rules_by_match.values()),
    }
    return {
        "schema_version": 1,
        "patch": game_ver,
        "launcher_version": launcher_ver,
        "generated_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": f"SC Data Index (uboogaming.com • {game_ver})",
        "scdata_imported": scdata_count,
        "blueprints_db": blueprints_db,
        "contract_rewards": contract_rewards,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Pack encrypted blueprints-data.cbdata from SCData")
    parser.add_argument("--website", action="store_true", help="Publish to Website\\main\\data\\scdata\\")
    parser.add_argument("--bundle", action="store_true", help="Also update bundled server/data/blueprints-data.cbdata")
    parser.add_argument("--out", default="", help="Optional custom output .cbdata path")
    args = parser.parse_args()

    payload = build_combined_payload()
    blob = pack_cbdata(payload)

    # Round-trip HMAC & decrypt verification
    verify = unpack_cbdata(blob)
    bp_list = (verify.get("blueprints_db") or {}).get("blueprints") or []
    wk_list = (verify.get("blueprints_db") or {}).get("wikelo_trades") or []
    cr_list = (verify.get("contract_rewards") or {}).get("contracts") or []
    assert len(bp_list) == len(payload["blueprints_db"]["blueprints"])

    sha256 = hashlib.sha256(blob).hexdigest().lower()
    game_ver = str(payload.get("patch") or "5.0")
    launcher_ver = str(payload.get("launcher_version") or "")

    targets: List[Path] = []
    if args.website:
        dst = WEBSITE_SCDATA_DIR / "blueprints-data.cbdata"
        dst.parent.mkdir(parents=True, exist_ok=True)
        dst.write_bytes(blob)
        targets.append(dst)

        meta = {
            "generatedAt": payload["generated_at"],
            "gameVersion": game_ver,
            "launcherVersion": launcher_ver,
            "blueprintCount": len(bp_list),
            "wikeloCount": len(wk_list),
            "contractRuleCount": len(cr_list),
            "factionCount": len((verify.get("blueprints_db") or {}).get("factions") or []),
            "sizeBytes": len(blob),
            "sha256": sha256,
        }
        meta_path = WEBSITE_SCDATA_DIR / "blueprints-meta.json"
        meta_path.write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
        print(f"[OK] Wrote metadata -> {meta_path}")

    if args.bundle:
        BUNDLED_CBDATA_PATH.parent.mkdir(parents=True, exist_ok=True)
        BUNDLED_CBDATA_PATH.write_bytes(blob)
        targets.append(BUNDLED_CBDATA_PATH)

    if args.out or not targets:
        out_path = Path(args.out) if args.out else ROOT / "dist" / "blueprints-data.cbdata"
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_bytes(blob)
        targets.append(out_path)

    for t in targets:
        print(f"[OK] Packed blueprints-data.cbdata -> {t}")
    print(
        f"     SCData LIVE: {game_ver} | Blueprints: {len(bp_list)} | Wikelo: {len(wk_list)} | "
        f"Contract Rules: {len(cr_list)} | Size: {len(blob):,} bytes | SHA-256: {sha256[:16]}..."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
