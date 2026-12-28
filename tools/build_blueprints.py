"""
Citizen Buddy — Offline Blueprint & Contract Reward Builder (T1-A / T1-B).

Scans the user's OWN local Star Citizen `Data.p4k` archive (read-only) for
blueprint / crafting record names, or merges an open-licensed community JSON,
to update `server/data/blueprints.json` without ever bundling proprietary files.

Usage:
    python tools/build_blueprints.py --p4k "C:\\Program Files\\Roberts Space Industries\\StarCitizen\\LIVE\\Data.p4k"
    python tools/build_blueprints.py --import-json "path/to/open_blueprints.json"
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


def scan_local_p4k(p4k_path: Path) -> Dict[str, Any]:
    """Read-only scan of Data.p4k zip directory entries for blueprint/crafting records."""
    if not p4k_path.exists():
        return {"ok": False, "error": f"Data.p4k not found at {p4k_path}"}

    existing = json.loads(BP_PATH.read_text(encoding="utf-8")) if BP_PATH.exists() else {"blueprints": []}
    by_id = {b["id"]: b for b in existing.get("blueprints", []) if isinstance(b, dict) and b.get("id")}
    added = 0

    try:
        with zipfile.ZipFile(p4k_path, "r") as zf:
            for info in zf.infolist():
                fn = info.filename
                low = fn.lower()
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
    except Exception as exc:
        return {"ok": False, "error": f"Could not read Data.p4k: {exc}"}

    existing["blueprints"] = list(by_id.values())
    existing["source"] = f"Local Data.p4k ({p4k_path.parent.name}) + Built-in Starter"
    BP_PATH.write_text(json.dumps(existing, indent=2), encoding="utf-8")
    return {"ok": True, "added": added, "total": len(existing["blueprints"]), "message": f"Scanned Data.p4k: +{added} new record(s) ({len(existing['blueprints'])} total)."}


def import_community_json(json_path: Path) -> Dict[str, Any]:
    if not json_path.exists():
        return {"ok": False, "error": f"File not found: {json_path}"}
    data = json.loads(json_path.read_text(encoding="utf-8"))
    incoming: List[Dict[str, Any]] = data.get("blueprints", []) if isinstance(data, dict) else (data if isinstance(data, list) else [])
    existing = json.loads(BP_PATH.read_text(encoding="utf-8")) if BP_PATH.exists() else {"blueprints": []}
    by_id = {b["id"]: b for b in existing.get("blueprints", []) if isinstance(b, dict) and b.get("id")}
    added = 0
    for item in incoming:
        if isinstance(item, dict) and item.get("id") and item.get("name"):
            if item["id"] not in by_id:
                added += 1
            by_id[item["id"]] = item
    existing["blueprints"] = list(by_id.values())
    BP_PATH.write_text(json.dumps(existing, indent=2), encoding="utf-8")
    return {"ok": True, "added": added, "total": len(existing["blueprints"])}


def main() -> None:
    ap = argparse.ArgumentParser(description="Citizen Buddy offline Blueprints dataset builder")
    ap.add_argument("--p4k", type=str, help="Path to local Star Citizen LIVE\\Data.p4k")
    ap.add_argument("--import-json", type=str, help="Path to open-licensed community blueprints JSON")
    args = ap.parse_args()
    if args.p4k:
        print(json.dumps(scan_local_p4k(Path(args.p4k)), indent=2))
    elif args.import_json:
        print(json.dumps(import_community_json(Path(args.import_json)), indent=2))
    else:
        ap.print_help()


if __name__ == "__main__":
    main()
