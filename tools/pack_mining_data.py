r"""
Build and pack Star Citizen mining data from SCData (G:\Coding\SCData\output\mining\*)
into an encrypted, compressed, HMAC-signed .cbdata file + mining-meta.json for
Website\main\data\scdata.

Merges live SCData ores, locations, spawn shares, and patch version with static
UI/scanner metadata (scan-chart base signatures, gem tells, Aaron's Halo routes)
from SCMiningOverlay\app\web\data.js.

Usage:
  python tools/pack_mining_data.py
  python tools/pack_mining_data.py --website
  python tools/pack_mining_data.py path/to/custom_data.js dist/mining-data.cbdata
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from server.cbdata_codec import pack_cbdata, unpack_cbdata
from server.mining_overlay_bridge import _parse_mining_payload

WEBSITE_SCDATA_DIR = Path(r"C:\Users\Uboo\OneDrive\Documents\Coding\Website\main\data\scdata")
SCDATA_OUTPUT_DIR = Path(r"G:\Coding\SCData\output")
SCDATA_MANIFEST_PATH = SCDATA_OUTPUT_DIR / "manifest.json"
SCDATA_MINING_DIR = SCDATA_OUTPUT_DIR / "mining"
DEFAULT_REF_DATA_JS = Path(r"C:\Users\Uboo\OneDrive\Documents\Coding\SCMiningOverlay\app\web\data.js")

KIND_ORDER = {"belt": 0, "planet": 1, "moon": 2, "lagrange": 3, "cluster": 4, "outpost": 5}

# Normalize CIG XML spelling variants/typos to canonical ore IDs.
MINERAL_ALIASES: dict[str, str] = {
    "aluminium": "aluminum",
    "sileron": "stileron",
}

METHOD_MAP: dict[str, str] = {
    "ship": "ship",
    "fps": "fps",
    "ground_vehicle": "roc",
    "roc": "roc",
}

# Friendly place metadata for SCData bodyKeys so Citizen Buddy auto-follow
# telemetry matching ("Daymar", "Aaron Halo", "Bloom", "Glaciem Ring", etc.)
# stays 100% consistent with in-game names.
BODY_OVERRIDES: dict[str, dict[str, str]] = {
    # Nyx
    "nyx_glaciemring": {"id": "nyx-glaciem-ring", "name": "Glaciem Ring", "system": "nyx", "kind": "belt", "detail": "Asteroid belt"},
    "nyx_keegerbelt": {"id": "nyx-keeger-belt", "name": "Keeger Belt", "system": "nyx", "kind": "belt", "detail": "Asteroid belt"},
    # Pyro
    "pyro_akirocluster": {"id": "pyro-akiro-cluster", "name": "Akiro Cluster", "system": "pyro", "kind": "belt", "detail": "Asteroid belt"},
    "pyro_cool01": {"id": "pyro-cool-01", "name": "Pyro Cool Asteroids 1", "system": "pyro", "kind": "cluster", "detail": "Asteroid field"},
    "pyro_cool02": {"id": "pyro-cool-02", "name": "Pyro Cool Asteroids 2", "system": "pyro", "kind": "cluster", "detail": "Asteroid field"},
    "pyro_deepspaceasteroids": {"id": "pyro-deep-space-asteroids", "name": "Pyro Deep Space Asteroids", "system": "pyro", "kind": "cluster", "detail": "Asteroid field"},
    "pyro_warm01": {"id": "pyro-warm-01", "name": "Pyro Warm Asteroids 1", "system": "pyro", "kind": "cluster", "detail": "Asteroid field"},
    "pyro_warm02": {"id": "pyro-warm-02", "name": "Pyro Warm Asteroids 2", "system": "pyro", "kind": "cluster", "detail": "Asteroid field"},
    "pyro1": {"id": "pyro-pyro-i", "name": "Pyro I", "system": "pyro", "kind": "planet", "detail": "Planet"},
    "pyro2": {"id": "pyro-monox", "name": "Monox", "system": "pyro", "kind": "planet", "detail": "Planet"},
    "pyro3": {"id": "pyro-bloom", "name": "Bloom", "system": "pyro", "kind": "planet", "detail": "Planet"},
    "pyro4": {"id": "pyro-pyro-iv", "name": "Pyro IV", "system": "pyro", "kind": "planet", "detail": "Planet"},
    "pyro5a": {"id": "pyro-ignis", "name": "Ignis", "system": "pyro", "kind": "moon", "detail": "Moon of Pyro V"},
    "pyro5b": {"id": "pyro-vatra", "name": "Vatra", "system": "pyro", "kind": "moon", "detail": "Moon of Pyro V"},
    "pyro5c": {"id": "pyro-adir", "name": "Adir", "system": "pyro", "kind": "moon", "detail": "Moon of Pyro V"},
    "pyro5d": {"id": "pyro-fairo", "name": "Fairo", "system": "pyro", "kind": "moon", "detail": "Moon of Pyro V"},
    "pyro5e": {"id": "pyro-fuego", "name": "Fuego", "system": "pyro", "kind": "moon", "detail": "Moon of Pyro V"},
    "pyro5f": {"id": "pyro-vuur", "name": "Vuur", "system": "pyro", "kind": "moon", "detail": "Moon of Pyro V"},
    "pyro6": {"id": "pyro-terminus", "name": "Terminus", "system": "pyro", "kind": "planet", "detail": "Planet"},
    # Stanton
    "aaronhalo": {"id": "stanton-aaron-halo", "name": "Aaron Halo", "system": "stanton", "kind": "belt", "detail": "Belt between Crusader and ArcCorp"},
    "stanton2c_belt": {"id": "stanton-yela-belt", "name": "Yela Asteroid Belt", "system": "stanton", "kind": "belt", "detail": "Asteroid belt around Yela"},
    "lagrange_a": {"id": "stanton-lagrange-a", "name": "Lagrange Belt A", "system": "stanton", "kind": "lagrange", "detail": "Asteroids at Lagrange points"},
    "lagrange_b": {"id": "stanton-lagrange-b", "name": "Lagrange Belt B", "system": "stanton", "kind": "lagrange", "detail": "Asteroids at Lagrange points"},
    "lagrange_c": {"id": "stanton-lagrange-c", "name": "Lagrange Belt C", "system": "stanton", "kind": "lagrange", "detail": "Asteroids at Lagrange points"},
    "lagrange_d": {"id": "stanton-lagrange-d", "name": "Lagrange Belt D", "system": "stanton", "kind": "lagrange", "detail": "Asteroids at Lagrange points"},
    "lagrange_e": {"id": "stanton-lagrange-e", "name": "Lagrange Belt E", "system": "stanton", "kind": "lagrange", "detail": "Asteroids at Lagrange points"},
    "lagrange_f": {"id": "stanton-lagrange-f", "name": "Lagrange Belt F", "system": "stanton", "kind": "lagrange", "detail": "Asteroids at Lagrange points"},
    "lagrange_g": {"id": "stanton-lagrange-g", "name": "Lagrange Belt G", "system": "stanton", "kind": "lagrange", "detail": "Asteroids at Lagrange points"},
    "lagrange_occupied": {"id": "stanton-lagrange-occupied", "name": "Lagrange Belt (Occupied)", "system": "stanton", "kind": "lagrange", "detail": "Asteroids at occupied Lagrange points"},
    "stanton1": {"id": "stanton-hurston", "name": "Hurston", "system": "stanton", "kind": "planet", "detail": "Planet"},
    "stanton1a": {"id": "stanton-arial", "name": "Arial", "system": "stanton", "kind": "moon", "detail": "Moon of Hurston"},
    "stanton1b": {"id": "stanton-aberdeen", "name": "Aberdeen", "system": "stanton", "kind": "moon", "detail": "Moon of Hurston"},
    "stanton1c": {"id": "stanton-magda", "name": "Magda", "system": "stanton", "kind": "moon", "detail": "Moon of Hurston"},
    "stanton1d": {"id": "stanton-ita", "name": "Ita", "system": "stanton", "kind": "moon", "detail": "Moon of Hurston"},
    "stanton2a": {"id": "stanton-cellin", "name": "Cellin", "system": "stanton", "kind": "moon", "detail": "Moon of Crusader"},
    "stanton2b": {"id": "stanton-daymar", "name": "Daymar", "system": "stanton", "kind": "moon", "detail": "Moon of Crusader"},
    "stanton2c": {"id": "stanton-yela", "name": "Yela", "system": "stanton", "kind": "moon", "detail": "Moon of Crusader"},
    "stanton3a": {"id": "stanton-lyria", "name": "Lyria", "system": "stanton", "kind": "moon", "detail": "Moon of ArcCorp"},
    "stanton3b": {"id": "stanton-wala", "name": "Wala", "system": "stanton", "kind": "moon", "detail": "Moon of ArcCorp"},
    "stanton4": {"id": "stanton-microtech", "name": "microTech", "system": "stanton", "kind": "planet", "detail": "Planet"},
    "stanton4a": {"id": "stanton-calliope", "name": "Calliope", "system": "stanton", "kind": "moon", "detail": "Moon of microTech"},
    "stanton4b": {"id": "stanton-clio", "name": "Clio", "system": "stanton", "kind": "moon", "detail": "Moon of microTech"},
    "stanton4c": {"id": "stanton-euterpe", "name": "Euterpe", "system": "stanton", "kind": "moon", "detail": "Moon of microTech"},
}


def _slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def _detect_live_game_version(fallback_patch: str) -> tuple[str, str]:
    """Read LIVE gameVersion & launcherVersion from SCData output manifest if available."""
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


def _place_for_scdata_location(loc: dict[str, Any]) -> dict[str, str]:
    body_key = str(loc.get("bodyKey") or "").strip().lower()
    if body_key in BODY_OVERRIDES:
        return dict(BODY_OVERRIDES[body_key])

    sys_id = str(loc.get("systemId") or "stanton").strip().lower()
    name = str(loc.get("body") or body_key.replace("_", " ").title()).strip()
    loc_type = str(loc.get("locationType") or "").strip().lower()
    if loc_type == "asteroid_field":
        kind, detail = "belt", "Asteroid field"
    elif loc_type == "special_zone":
        kind, detail = "cluster", "Mining zone"
    else:
        kind, detail = "planet", "Planet"
    return {
        "id": f"{sys_id}-{_slug(name or body_key)}",
        "name": name or body_key,
        "system": sys_id,
        "kind": kind,
        "detail": detail,
    }


def _build_payload_from_scdata(ref_path: Path | None) -> dict[str, Any]:
    locations_path = SCDATA_MINING_DIR / "locations.json"
    by_mineral_path = SCDATA_MINING_DIR / "by-mineral.json"
    if not locations_path.is_file() or not by_mineral_path.is_file():
        raise FileNotFoundError(
            f"SCData mining tables not found in {SCDATA_MINING_DIR}. Run SCData build first."
        )

    sc_locations = json.loads(locations_path.read_text(encoding="utf-8"))
    sc_by_mineral = json.loads(by_mineral_path.read_text(encoding="utf-8"))
    if not sc_locations or not sc_by_mineral:
        raise ValueError(
            f"SCData mining tables in {SCDATA_MINING_DIR} are empty (0 locations or 0 minerals)."
        )

    # Load static UI metadata (scan-chart bases, gem tells, Aaron's Halo routes) from reference data.js
    ref_data: dict[str, Any] = {}
    if ref_path and ref_path.is_file():
        ref_data = _parse_mining_payload(ref_path.read_text(encoding="utf-8", errors="ignore"))

    ref_ores_list: list[dict[str, Any]] = list(ref_data.get("ores") or [])
    ref_ores_by_id: dict[str, dict[str, Any]] = {str(o["id"]).lower(): o for o in ref_ores_list if o.get("id")}
    ref_order: dict[str, int] = {str(o["id"]).lower(): idx for idx, o in enumerate(ref_ores_list) if o.get("id")}

    # Build places from live SCData locations
    body_to_place: dict[str, dict[str, str]] = {}
    places_by_id: dict[str, dict[str, str]] = {}
    system_names: dict[str, str] = {"stanton": "Stanton", "pyro": "Pyro", "nyx": "Nyx"}
    for loc in sc_locations:
        body_key = str(loc.get("bodyKey") or "").strip().lower()
        if not body_key:
            continue
        place = _place_for_scdata_location(loc)
        body_to_place[body_key] = place
        places_by_id[place["id"]] = place
        sys_id = place["system"]
        if sys_id and sys_id not in system_names:
            system_names[sys_id] = str(loc.get("system") or sys_id.title())

    # Aggregate spawns per canonical mineral ID
    # Map: ore_id -> {place_id: max_pct_chance}, plus observed methods & tiers
    ore_spots: dict[str, dict[str, float]] = {}
    ore_methods: dict[str, set[str]] = {}
    ore_tiers: dict[str, set[str]] = {}

    for raw_mineral, bucket in sc_by_mineral.items():
        ore_id = MINERAL_ALIASES.get(raw_mineral.lower(), raw_mineral.lower())
        spot_map = ore_spots.setdefault(ore_id, {})
        methods = ore_methods.setdefault(ore_id, set())
        tiers = ore_tiers.setdefault(ore_id, set())

        for spawn in bucket.get("spawns") or []:
            body_key = str(spawn.get("bodyKey") or "").strip().lower()
            place = body_to_place.get(body_key)
            if not place:
                continue
            method = METHOD_MAP.get(str(spawn.get("miningMethod") or "").lower(), "ship")
            methods.add(method)
            tier = str(spawn.get("mineableTier") or "").strip().lower()
            if tier:
                tiers.add(tier)

            # Filter to the ore's primary method if known from reference metadata
            ref_ore = ref_ores_by_id.get(ore_id)
            if ref_ore and ref_ore.get("method") and method != ref_ore["method"]:
                continue

            share = spawn.get("effectiveSpawnShare")
            pct = round(float(share) * 100.0, 1) if share is not None else 0.0
            pid = place["id"]
            # Combine multiple rock deposits at the same body (cap at 100.0)
            spot_map[pid] = round(min(100.0, spot_map.get(pid, 0.0) + pct), 1)

    ores: list[dict[str, Any]] = []
    all_ore_ids = sorted(
        set(ore_spots.keys()) | set(ref_ores_by_id.keys()),
        key=lambda oid: (ref_order.get(oid, 10_000), oid),
    )
    for ore_id in all_ore_ids:
        ref_ore = ref_ores_by_id.get(ore_id)
        spot_map = ore_spots.get(ore_id, {})
        # Skip ores with no live spawns and no reference entry
        if not spot_map and not ref_ore:
            continue
        spots = [
            {"place": pid, "chance": chance if chance > 0 else None}
            for pid, chance in spot_map.items()
            if pid in places_by_id
        ]
        spots.sort(key=lambda s: (places_by_id[s["place"]]["system"], places_by_id[s["place"]]["name"]))

        if ref_ore:
            ore_entry = {
                "id": ore_id,
                "name": ref_ore.get("name") or ore_id.replace("_", " ").title(),
                "method": ref_ore.get("method") or (sorted(ore_methods.get(ore_id, {"ship"}))[0]),
                "base": ref_ore.get("base", 0),
                "max": ref_ore.get("max", 1),
                "rarity": ref_ore.get("rarity") or (sorted(ore_tiers.get(ore_id, {"common"}))[0]),
                "volatile": bool(ref_ore.get("volatile", False)),
                "tell": ref_ore.get("tell", ""),
                "spots": spots,
            }
        else:
            method = sorted(ore_methods.get(ore_id, {"ship"}))[0]
            tier = sorted(ore_tiers.get(ore_id, {"common"}))[0]
            ore_entry = {
                "id": ore_id,
                "name": ore_id.replace("_", " ").title(),
                "method": method,
                "base": 0,
                "max": 1,
                "rarity": tier,
                "volatile": ore_id == "quantainium",
                "tell": "",
                "spots": spots,
            }
        ores.append(ore_entry)

    place_list = sorted(
        places_by_id.values(),
        key=lambda p: (p["system"], KIND_ORDER.get(p["kind"], 9), p["name"]),
    )
    sys_order = {"stanton": 0, "pyro": 1, "nyx": 2}
    systems = [
        {"id": sid, "name": sname}
        for sid, sname in sorted(system_names.items(), key=lambda kv: (sys_order.get(kv[0], 99), kv[0]))
        if any(p["system"] == sid for p in place_list)
    ]

    game_ver, launcher_ver = _detect_live_game_version("unknown")
    patch_label = launcher_ver or game_ver

    return {
        "patch": patch_label,
        "signatureNote": ref_data.get(
            "signatureNote",
            "Ship scanner mass equals the base signature times the number of rocks in the cluster. 6,340 is two Quantainium rocks.",
        ),
        "systems": systems,
        "places": place_list,
        "ores": ores,
        "halo": ref_data.get("halo") or {},
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Pack encrypted mining-data.cbdata from SCData")
    parser.add_argument(
        "src",
        nargs="?",
        default="",
        help="Optional explicit data.js / JSON source file (omit to build live from SCData)",
    )
    parser.add_argument("dst", nargs="?", default="")
    parser.add_argument("--website", action="store_true", help="Publish directly to Website\\main\\data\\scdata\\")
    parser.add_argument("--meta", default="", help="Optional path to write mining-meta.json")
    parser.add_argument("--ref-data", default=str(DEFAULT_REF_DATA_JS), help="Reference data.js for scan-chart bases & Halo routes")
    args = parser.parse_args()

    if args.src:
        src = Path(args.src)
        if not src.exists():
            print(f"[ERROR] Source file not found: {src}")
            return 1
        data = _parse_mining_payload(src.read_text(encoding="utf-8", errors="ignore"))
        src_label = src.name
    else:
        ref_path = Path(args.ref_data) if args.ref_data else None
        data = _build_payload_from_scdata(ref_path)
        src_label = str(SCDATA_MINING_DIR)

    if args.website:
        dst = WEBSITE_SCDATA_DIR / "mining-data.cbdata"
        meta_path = WEBSITE_SCDATA_DIR / "mining-meta.json"
    else:
        dst = Path(args.dst) if args.dst else ROOT / "dist" / "mining-data.cbdata"
        meta_path = Path(args.meta) if args.meta else None

    blob = pack_cbdata(data)

    # Round-trip self-check before writing
    verify = unpack_cbdata(blob)
    assert verify.get("patch") == data.get("patch")
    assert len(verify.get("ores", [])) == len(data.get("ores", []))
    assert len(verify.get("places", [])) == len(data.get("places", []))

    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_bytes(blob)

    patch = str(data.get("patch") or "unknown")
    game_ver, launcher_ver = _detect_live_game_version(patch)
    sha256 = hashlib.sha256(blob).hexdigest().lower()

    if meta_path is not None:
        meta = {
            "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "gameVersion": game_ver,
            "launcherVersion": launcher_ver,
            "miningPatch": patch,
            "oreCount": len(data.get("ores", [])),
            "placeCount": len(data.get("places", [])),
            "haloRouteCount": len((data.get("halo") or {}).get("routes", [])),
            "sizeBytes": len(blob),
            "sha256": sha256,
        }
        meta_path.parent.mkdir(parents=True, exist_ok=True)
        meta_path.write_text(json.dumps(meta, indent=2) + "\n", encoding="utf-8")
        print(f"[OK] Wrote metadata -> {meta_path}")

    print(f"[OK] Packed {src_label} -> {dst}")
    print(f"     Patch: {patch} (SCData LIVE: {game_ver}) | Ores: {len(data['ores'])} | Places: {len(data['places'])}")
    print(f"     Size:  {len(blob):,} bytes | SHA-256: {sha256[:16]}...")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
