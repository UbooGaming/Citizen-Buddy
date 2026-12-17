r"""
Pack Star Citizen mining data (data.js or mining-data.json) into an encrypted,
compressed, HMAC-signed .cbdata file + optional mining-meta.json for Website\main\data\scdata.

Usage:
  python tools/pack_mining_data.py
  python tools/pack_mining_data.py --website
  python tools/pack_mining_data.py path/to/data.js dist/mining-data.cbdata
"""
from __future__ import annotations

import argparse
import hashlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from server.cbdata_codec import pack_cbdata, unpack_cbdata
from server.mining_overlay_bridge import _parse_mining_payload

WEBSITE_SCDATA_DIR = Path(r"C:\Users\Uboo\OneDrive\Documents\Coding\Website\main\data\scdata")
SCDATA_MANIFEST_PATH = Path(r"G:\Coding\SCData\output\manifest.json")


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


def main() -> int:
    parser = argparse.ArgumentParser(description="Pack encrypted mining-data.cbdata")
    default_src = Path(r"C:\Users\Uboo\OneDrive\Documents\Coding\SCMiningOverlay\app\web\data.js")
    parser.add_argument("src", nargs="?", default=str(default_src))
    parser.add_argument("dst", nargs="?", default="")
    parser.add_argument("--website", action="store_true", help="Publish directly to Website\\main\\data\\scdata\\")
    parser.add_argument("--meta", default="", help="Optional path to write mining-meta.json")
    args = parser.parse_args()

    src = Path(args.src)
    if not src.exists():
        print(f"[ERROR] Source file not found: {src}")
        return 1

    if args.website:
        dst = WEBSITE_SCDATA_DIR / "mining-data.cbdata"
        meta_path = WEBSITE_SCDATA_DIR / "mining-meta.json"
    else:
        dst = Path(args.dst) if args.dst else ROOT / "dist" / "mining-data.cbdata"
        meta_path = Path(args.meta) if args.meta else None

    data = _parse_mining_payload(src.read_text(encoding="utf-8", errors="ignore"))
    blob = pack_cbdata(data)

    # Round-trip self-check before writing
    verify = unpack_cbdata(blob)
    assert verify.get("patch") == data.get("patch")
    assert len(verify.get("ores", [])) == len(data.get("ores", []))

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

    print(f"[OK] Packed {src.name} -> {dst}")
    print(f"     Patch: {patch} (SCData LIVE: {game_ver}) | Ores: {len(data['ores'])} | Places: {len(data['places'])}")
    print(f"     Size:  {len(blob):,} bytes | SHA-256: {sha256[:16]}...")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
