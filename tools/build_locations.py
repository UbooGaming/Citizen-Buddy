"""
Citizen Buddy — Location / POI Dataset Importer (P1-1).

Imports a user-supplied open/community JSON file into `server/data/locations.json`
with schema validation so pilots can expand their local POI catalog without
bundling third-party proprietary databases.

Expected JSON format (either `{ "places": [...] }` or a top-level list `[...]`):
  {
    "id": "unique_slug",
    "name": "Display Name",
    "system": "Stanton | Pyro | Nyx",
    "body": "Daymar",
    "type": "city | station | lagrange | outpost | cave | wreck | poi | om",
    "x": 1234.5,   // optional float
    "y": -5678.9,  // optional float
    "z": 42.0,     // optional float
    "services": ["Refuel/Repair", "ASOP"],
    "notes": "Short pilot note",
    "links": ["https://..."]
  }

Usage:
    python tools/build_locations.py --import-json "path/to/my_places.json"
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any, Dict, List

ROOT = Path(__file__).resolve().parent.parent
LOC_PATH = ROOT / "server" / "data" / "locations.json"
ALLOWED_TYPES = {"city", "station", "lagrange", "outpost", "cave", "wreck", "poi", "om"}


def _clean_float(val: Any) -> float | None:
    if val is None or val == "":
        return None
    try:
        return round(float(val), 2)
    except (TypeError, ValueError):
        return None


def import_locations_json(json_path: Path) -> Dict[str, Any]:
    if not json_path.exists():
        return {"ok": False, "error": f"File not found: {json_path}"}
    raw = json.loads(json_path.read_text(encoding="utf-8"))
    incoming: List[Dict[str, Any]] = raw.get("places", []) if isinstance(raw, dict) else (raw if isinstance(raw, list) else [])
    existing = json.loads(LOC_PATH.read_text(encoding="utf-8")) if LOC_PATH.exists() else {"schema_version": 1, "patch": "5.0", "places": []}
    by_id = {p["id"]: p for p in existing.get("places", []) if isinstance(p, dict) and p.get("id")}

    added = 0
    updated = 0
    for item in incoming:
        if not isinstance(item, dict) or not item.get("id") or not item.get("name"):
            continue
        pid = str(item["id"]).strip()[:64]
        ptype = str(item.get("type") or "poi").strip().lower()
        if ptype not in ALLOWED_TYPES:
            ptype = "poi"
        clean = {
            "id": pid,
            "name": str(item["name"]).strip()[:80],
            "system": str(item.get("system") or "Stanton").strip()[:32],
            "body": str(item.get("body") or "").strip()[:48],
            "type": ptype,
            "x": _clean_float(item.get("x")),
            "y": _clean_float(item.get("y")),
            "z": _clean_float(item.get("z")),
            "services": [str(s).strip()[:40] for s in (item.get("services") or []) if str(s).strip()][:10],
            "notes": str(item.get("notes") or "").strip()[:200],
            "links": [str(u).strip()[:200] for u in (item.get("links") or []) if str(u).strip().startswith(("http://", "https://"))][:3],
        }
        if pid in by_id:
            updated += 1
        else:
            added += 1
        by_id[pid] = clean

    existing["places"] = list(by_id.values())
    LOC_PATH.write_text(json.dumps(existing, indent=2), encoding="utf-8")
    return {"ok": True, "added": added, "updated": updated, "total": len(existing["places"])}


def main() -> None:
    ap = argparse.ArgumentParser(description="Citizen Buddy Location / POI JSON Importer")
    ap.add_argument("--import-json", type=str, required=True, help="Path to user/community locations JSON")
    args = ap.parse_args()
    print(json.dumps(import_locations_json(Path(args.import_json)), indent=2))


if __name__ == "__main__":
    main()
