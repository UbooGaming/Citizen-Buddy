"""
Bridge between Citizen Buddy and Uboo's SCMiningOverlay.

Provides:
- Full 4.10.3 Wiki ore, location, and Aaron's Halo database loaded from data.js
- Exact scan-mass matching via SCMiningOverlay's signature.match_mass
- Live Windows OCR signature reader + ScanChime background worker (broadcast via WS)
- 1-click zero-EXE launch/stop for the transparent click-through in-game HUD overlay
"""
from __future__ import annotations

import ctypes
import json
import logging
import os
import re
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any, Dict, List, Optional

from .cbdata_codec import is_cbdata, pack_cbdata, unpack_cbdata

logger = logging.getLogger("citizen_buddy.mining_overlay")

OVERLAY_DIR = Path(__file__).resolve().parent / "mining_overlay"
BUNDLED_CBDATA_PATH = OVERLAY_DIR / "mining-data.cbdata"
DATA_JS_PATH = OVERLAY_DIR / "web" / "data.js"
OVERLAY_MAIN_PY = OVERLAY_DIR / "main.py"
CACHE_CBDATA_PATH = Path(__file__).resolve().parent.parent / "data" / "mining_data_cache.cbdata"
LEGACY_CACHE_JSON_PATH = Path(__file__).resolve().parent.parent / "data" / "mining_data_cache.json"
OFFICIAL_MINING_FEED_URL = "https://uboogaming.com/api/citizen-buddy-mining.php"

if str(OVERLAY_DIR) not in sys.path:
    sys.path.insert(0, str(OVERLAY_DIR))

try:
    import signature as _ov_sig
    from chime import ScanChime
    from reader import SignatureReader

    OVERLAY_MODULES_OK = True
except Exception as exc:  # pragma: no cover
    OVERLAY_MODULES_OK = False
    logger.warning("SCMiningOverlay Python modules unavailable: %s", exc)


def _validate_mining_dict(data: Any) -> Dict[str, Any]:
    if not isinstance(data, dict):
        raise ValueError("Mining data root must be a JSON object")
    for req_key in ("systems", "places", "ores"):
        if req_key not in data or not isinstance(data[req_key], list) or len(data[req_key]) == 0:
            raise ValueError(f"Mining data missing non-empty '{req_key}' list")
    return data


def _parse_mining_payload(raw_text: str) -> Dict[str, Any]:
    """Accept either pure JSON or a data.js file (`window.MINING = {...};`)."""
    raw = raw_text.strip()
    if raw.startswith("window.MINING"):
        eq = raw.find("=")
        if eq != -1:
            raw = raw[eq + 1 :].strip()
    if raw.endswith(";"):
        raw = raw[:-1].strip()
    return _validate_mining_dict(json.loads(raw))


def _parse_mining_bytes(raw_bytes: bytes) -> Dict[str, Any]:
    """Accept encrypted .cbdata (binary or base64), raw JSON, or data.js."""
    if is_cbdata(raw_bytes):
        return _validate_mining_dict(unpack_cbdata(raw_bytes))
    return _parse_mining_payload(raw_bytes.decode("utf-8", errors="ignore"))


def load_mining_database() -> tuple[Dict[str, Any], str]:
    """Load encrypted remote cache if valid, otherwise fall back to bundled encrypted .cbdata."""
    if CACHE_CBDATA_PATH.exists():
        try:
            data = _parse_mining_bytes(CACHE_CBDATA_PATH.read_bytes())
            return data, "remote_cache"
        except Exception as exc:
            logger.warning("Cached mining_data_cache.cbdata invalid, falling back to bundled: %s", exc)

    if BUNDLED_CBDATA_PATH.exists():
        try:
            data = _parse_mining_bytes(BUNDLED_CBDATA_PATH.read_bytes())
            return data, "bundled"
        except Exception as exc:
            logger.error("Failed to decrypt bundled mining-data.cbdata: %s", exc)

    if DATA_JS_PATH.exists():
        try:
            data = _parse_mining_payload(DATA_JS_PATH.read_text(encoding="utf-8", errors="ignore"))
            return data, "bundled"
        except Exception as exc:
            logger.error("Failed to parse bundled mining data.js: %s", exc)

    return {"patch": "unknown", "systems": [], "places": [], "ores": [], "halo": {}}, "empty"


def _primary_monitor_rect() -> tuple[int, int, int, int]:
    try:
        ctypes.windll.user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
    except Exception:
        pass
    try:
        user32 = ctypes.windll.user32
        w = int(user32.GetSystemMetrics(0))
        h = int(user32.GetSystemMetrics(1))
        if w >= 320 and h >= 240:
            return (0, 0, w, h)
    except Exception:
        pass
    return (0, 0, 1920, 1080)


class MiningOverlayBridge:
    def __init__(self) -> None:
        self.db, self.db_source = load_mining_database()
        self.db_version: int = 1
        self.last_pull_status: str = f"Loaded {self.db_source} (patch {self.db.get('patch', '?')})"
        self.last_pull_ts: float = 0.0
        self._lock = threading.Lock()
        self.ocr_settings: Dict[str, Any] = {
            "readSignature": False,
            "scanChime": True,
            "chimeVolume": 45,
            "autoFollowLocation": True,
            "system": "stanton",
            "place": "any",
            "method": "ship",
            "selectedOres": ["quantainium", "stileron", "savrilium", "ouratite", "riccite", "lindinium", "beryl", "taranite", "gold", "bexalite"],
        }
        self.detected_location: Dict[str, Any] = {
            "raw": "",
            "system": "",
            "place": "",
            "place_name": "",
        }
        self._last_synced_loc_key: Optional[str] = None
        self._reader = SignatureReader() if OVERLAY_MODULES_OK else None
        self._chime = ScanChime() if OVERLAY_MODULES_OK else None
        self._stop_event = threading.Event()
        self._thread: Optional[threading.Thread] = None
        self._overlay_proc: Optional[subprocess.Popen] = None

    def start_background(self) -> None:
        if not OVERLAY_MODULES_OK or self._thread is not None:
            return
        self._thread = threading.Thread(target=self._ocr_loop, name="cb-mining-ocr", daemon=True)
        self._thread.start()

    def stop_background(self) -> None:
        self._stop_event.set()
        self.stop_overlay()

    def update_ocr_settings(self, updates: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            for k in ("readSignature", "scanChime", "chimeVolume", "autoFollowLocation", "system", "place", "method", "selectedOres"):
                if k in updates:
                    self.ocr_settings[k] = updates[k]
            if not self.ocr_settings["readSignature"] and self._reader:
                self._reader.clear_off()
            return dict(self.ocr_settings)

    def match_location_text(self, raw_text: str) -> Optional[Dict[str, str]]:
        """Match a live Star Citizen telemetry/Game.log location string to a 4.10.3 mining DB (system, place)."""
        if not raw_text or raw_text.strip() in ("—", "-"):
            return None
        # Expand internal SC station/zone codes (e.g. RR_P3_L1 -> PYR3-L1, RR_HUR_L1 -> HUR-L1)
        expanded = raw_text
        m_pyro_l = re.search(r"\b(?:rr_)?p([1-6])_?l([1-5])\b", raw_text, re.IGNORECASE)
        if m_pyro_l:
            expanded = f"PYR{m_pyro_l.group(1)}-L{m_pyro_l.group(2)}"
        else:
            m_st_l = re.search(r"\b(?:rr_)?(hur|cru|arc|mic)_?l([1-5])\b", raw_text, re.IGNORECASE)
            if m_st_l:
                expanded = f"{m_st_l.group(1).upper()}-L{m_st_l.group(2)}"

        norm = re.sub(r"[^a-z0-9]+", " ", expanded.lower()).strip()
        if not norm:
            return None
        compact = norm.replace(" ", "")

        # 1. Exact/longest place name match (e.g. "HUR-L1", "Aaron Halo", "Daymar", "Yela", "Pyro IV", "Glaciem Ring")
        best_place = None
        best_len = 0
        for p in self.db.get("places", []):
            pname = str(p.get("name") or "")
            pnorm = re.sub(r"[^a-z0-9]+", " ", pname.lower()).strip()
            pcomp = pnorm.replace(" ", "")
            if not pnorm or len(pnorm) < 3:
                continue
            # Match whole-word boundary in normalized text, or compact match for Lagrange points (HUR-L1 / HURL1)
            matched = bool(re.search(rf"(?:^|\s){re.escape(pnorm)}(?:\s|$)", norm))
            if not matched and "-" in pname and pcomp in compact:
                matched = True
            if not matched and "aaron" in norm and "halo" in norm and p.get("id") == "stanton-aaron-halo":
                matched = True
            if matched and len(pnorm) > best_len:
                best_place = p
                best_len = len(pnorm)

        if best_place:
            return {
                "raw": raw_text,
                "system": str(best_place.get("system") or "stanton"),
                "place": str(best_place.get("id") or "any"),
                "place_name": str(best_place.get("name") or ""),
            }

        # 2. System-level fallback (Stanton / Pyro / Nyx)
        for s in self.db.get("systems", []):
            sname = str(s.get("name") or "").lower()
            if sname and re.search(rf"(?:^|\s){re.escape(sname)}(?:\s|$)", norm):
                return {
                    "raw": raw_text,
                    "system": str(s.get("id") or "stanton"),
                    "place": "any",
                    "place_name": f"Anywhere in {s.get('name')}",
                }
        return None

    def _push_location_to_transparent_overlay(self, system: str, place: str) -> None:
        """Push updated (system, place) to the running transparent HUD overlay via its local HTTP API."""
        if not self.overlay_running():
            return
        appdata = os.environ.get("APPDATA")
        if not appdata:
            return
        port_file = Path(appdata) / "SCMiningOverlay" / "overlay_port.txt"
        if not port_file.is_file():
            return
        try:
            port = int(port_file.read_text(encoding="utf-8").strip())
            body = json.dumps({"system": system, "place": place}).encode("utf-8")
            req = urllib.request.Request(
                f"http://127.0.0.1:{port}/api/settings",
                data=body,
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=1.5):
                pass
        except Exception:
            pass

    def sync_from_telemetry(self, location_text: str) -> None:
        """Auto-update mining system/place from live telemetry or Game.log when Auto-Follow is enabled."""
        if not location_text:
            return
        match = self.match_location_text(location_text)
        if not match:
            return
        loc_key = f"{match['system']}:{match['place']}"
        with self._lock:
            self.detected_location = match
            if not self.ocr_settings.get("autoFollowLocation", True):
                return
            if loc_key == self._last_synced_loc_key:
                return
            self._last_synced_loc_key = loc_key
            self.ocr_settings["system"] = match["system"]
            self.ocr_settings["place"] = match["place"]

        # Push asynchronously to the transparent in-game overlay if running
        if self.overlay_running():
            threading.Thread(
                target=self._push_location_to_transparent_overlay,
                args=(match["system"], match["place"]),
                daemon=True,
            ).start()

    def match_mass(self, mass: Any, method: Optional[str] = None, system: Optional[str] = None, place: Optional[str] = None) -> Dict[str, Any]:
        with self._lock:
            cfg = dict(self.ocr_settings)
        if method:
            cfg["method"] = method
        if system:
            cfg["system"] = system
        if place:
            cfg["place"] = place
        if OVERLAY_MODULES_OK:
            return _ov_sig.match_mass(self.db, cfg, mass)
        return {"mass": 0, "hits": [], "loose": False}

    def _ocr_loop(self) -> None:
        while not self._stop_event.is_set():
            with self._lock:
                cfg = dict(self.ocr_settings)
            if not cfg.get("readSignature") or not self._reader:
                time.sleep(0.35)
                continue
            try:
                mon = _primary_monitor_rect()
                self._reader.update(self.db, cfg, mon, exclude=(), hidden=False)
                reading = self._reader.reading()
                if self._chime and cfg.get("scanChime"):
                    # Play chime if any exact hit is in selectedOres
                    selected = set(cfg.get("selectedOres") or [])
                    if reading.get("status") == "match":
                        hits = reading.get("hits") or []
                        tracked = any(h.get("id") in selected for h in hits)
                        if tracked:
                            try:
                                self._chime.maybe_play(reading, cfg)
                            except Exception:
                                pass
            except Exception as exc:
                logger.debug("OCR loop tick error: %s", exc)
            time.sleep(0.35)

    def overlay_running(self) -> bool:
        return self._overlay_proc is not None and self._overlay_proc.poll() is None

    def start_overlay(self) -> Dict[str, Any]:
        """Launch Uboo's transparent click-through HUD overlay via Python (zero-EXE)."""
        if self.overlay_running():
            return {"ok": True, "running": True, "message": "In-game mining overlay is already running (Ctrl+Shift+M for menu)"}
        if not OVERLAY_MAIN_PY.exists():
            return {"ok": False, "running": False, "error": "Overlay script not found"}
        try:
            self._overlay_proc = subprocess.Popen(
                [sys.executable, str(OVERLAY_MAIN_PY)],
                cwd=str(OVERLAY_DIR),
                creationflags=subprocess.CREATE_NO_WINDOW if hasattr(subprocess, "CREATE_NO_WINDOW") else 0,
            )
            return {
                "ok": True,
                "running": True,
                "pid": self._overlay_proc.pid,
                "message": "Launched transparent in-game overlay (Ctrl+Shift+M menu, Ctrl+Shift+H hide/show)",
            }
        except Exception as exc:
            return {"ok": False, "running": False, "error": str(exc)}

    def stop_overlay(self) -> Dict[str, Any]:
        if self._overlay_proc and self._overlay_proc.poll() is None:
            try:
                self._overlay_proc.terminate()
                self._overlay_proc.wait(timeout=2.0)
            except Exception:
                try:
                    self._overlay_proc.kill()
                except Exception:
                    pass
        self._overlay_proc = None
        return {"ok": True, "running": False, "message": "Stopped in-game mining overlay"}

    def pull_remote_data(self) -> Dict[str, Any]:
        """Fetch, verify HMAC, cache, and hot-reload encrypted .cbdata from the official uboogaming.com feed."""
        clean_url = OFFICIAL_MINING_FEED_URL
        try:
            req = urllib.request.Request(
                clean_url,
                headers={
                    "User-Agent": "CitizenBuddy/0.1 (+https://uboogaming.com)",
                    "X-Citizen-Buddy-App": "1",
                },
            )
            with urllib.request.urlopen(req, timeout=10) as resp:
                raw_bytes = resp.read()
            if not is_cbdata(raw_bytes):
                raise ValueError("Remote server did not return a signed .cbdata payload")
            data = _parse_mining_bytes(raw_bytes)
        except urllib.error.URLError as exc:
            msg = f"Update server unreachable ({exc.reason})"
            self.last_pull_status = msg
            return {"ok": False, "error": msg}
        except Exception as exc:
            msg = f"Invalid mining update payload: {exc}"
            self.last_pull_status = msg
            return {"ok": False, "error": msg}

        try:
            CACHE_CBDATA_PATH.parent.mkdir(parents=True, exist_ok=True)
            CACHE_CBDATA_PATH.write_bytes(pack_cbdata(data))
            if LEGACY_CACHE_JSON_PATH.exists():
                LEGACY_CACHE_JSON_PATH.unlink()
        except OSError as exc:
            logger.warning("Could not persist encrypted mining cache: %s", exc)

        with self._lock:
            self.db = data
            self.db_source = "remote_cache"
            self.db_version += 1
            self.last_pull_ts = time.time()
            self.last_pull_status = f"Up to date — patch {data.get('patch', '?')} ({len(data['ores'])} ores, {len(data['places'])} places)"

        return {
            "ok": True,
            "patch": data.get("patch", "unknown"),
            "source": self.db_source,
            "db_version": self.db_version,
            "counts": {
                "systems": len(data.get("systems", [])),
                "places": len(data.get("places", [])),
                "ores": len(data.get("ores", [])),
                "halo_routes": len((data.get("halo") or {}).get("routes", [])),
            },
            "message": self.last_pull_status,
        }

    def reset_to_bundled(self) -> Dict[str, Any]:
        """Remove local encrypted cache and revert to the bundled 4.10.3 database."""
        for p in (CACHE_CBDATA_PATH, LEGACY_CACHE_JSON_PATH):
            if p.exists():
                try:
                    p.unlink()
                except OSError:
                    pass
        data, src = load_mining_database()
        with self._lock:
            self.db = data
            self.db_source = src
            self.db_version += 1
            self.last_pull_status = f"Reverted to bundled data (patch {data.get('patch', '?')})"
        return {"ok": True, "patch": data.get("patch", "unknown"), "message": self.last_pull_status}

    def snapshot(self) -> Dict[str, Any]:
        with self._lock:
            cfg = dict(self.ocr_settings)
        reading = (
            self._reader.reading()
            if self._reader
            else {"enabled": False, "status": "off", "mass": 0, "text": "", "detail": "", "hits": [], "error": ""}
        )
        return {
            "patch": self.db.get("patch", "4.10.3"),
            "db_source": self.db_source,
            "db_version": self.db_version,
            "last_pull_status": self.last_pull_status,
            "ocr_settings": cfg,
            "detected_location": dict(self.detected_location),
            "reading": reading,
            "overlay_running": self.overlay_running(),
        }
