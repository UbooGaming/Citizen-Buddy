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
from .mining_data import calculate_rock_break
from .storage import upsert_refinery_order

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
    from capture import grab_bgra
    from chime import ScanChime
    from ocr_engine import recognize as _winrt_ocr
    from reader import SignatureReader

    OVERLAY_MODULES_OK = True
except Exception as exc:  # pragma: no cover
    OVERLAY_MODULES_OK = False
    grab_bgra = None
    _winrt_ocr = None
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


def _sc_monitor_rect() -> tuple[int, int, int, int]:
    """Return (x, y, w, h) of the monitor hosting the foreground Star Citizen window (supports multi-monitor)."""
    if os.name == "nt":
        try:
            class RECT(ctypes.Structure):
                _fields_ = [("left", ctypes.c_long), ("top", ctypes.c_long), ("right", ctypes.c_long), ("bottom", ctypes.c_long)]

            class MONITORINFO(ctypes.Structure):
                _fields_ = [("cbSize", ctypes.c_ulong), ("rcMonitor", RECT), ("rcWork", RECT), ("dwFlags", ctypes.c_ulong)]

            user32 = ctypes.windll.user32
            hwnd = user32.GetForegroundWindow()
            if hwnd:
                hmon = user32.MonitorFromWindow(hwnd, 2)  # MONITOR_DEFAULTTONEAREST
                if hmon:
                    mi = MONITORINFO()
                    mi.cbSize = ctypes.sizeof(MONITORINFO)
                    if user32.GetMonitorInfoW(hmon, ctypes.byref(mi)):
                        r = mi.rcMonitor
                        w, h = int(r.right - r.left), int(r.bottom - r.top)
                        if w >= 320 and h >= 240:
                            return (int(r.left), int(r.top), w, h)
        except Exception:
            pass
    return _primary_monitor_rect()


def _is_sc_foreground() -> bool:
    """Only run OCR while Star Citizen is the active foreground window (privacy & performance)."""
    if os.name != "nt":
        return False
    try:
        user32 = ctypes.windll.user32
        hwnd = user32.GetForegroundWindow()
        if not hwnd:
            return False
        buf = ctypes.create_unicode_buffer(256)
        user32.GetWindowTextW(hwnd, buf, 256)
        return "star citizen" in buf.value.lower()
    except Exception:
        return False


def _verdict_label(mass: float, res_pct: float, instab: float, mining_setup: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Map rock break calculation using the player's real laser setup (P1-3)."""
    if mass <= 0:
        return {"code": "UNKNOWN", "label": "WAITING FOR SCAN", "tone": "demo", "throttle_pct": 0}
    ms = mining_setup or {}
    calc = calculate_rock_break(
        mass=mass,
        resistance_pct=res_pct,
        instability=instab,
        laser_name=str(ms.get("laser_name") or "Helix I (S1)"),
        laser_count=int(ms.get("laser_count") or 1),
        gadget_name=str(ms.get("gadget_name") or "None"),
        module_power_bonus_pct=float(ms.get("module_power_bonus_pct") or 0.0),
    )
    ratio = float(calc.get("power_ratio") or 0.0)
    thr = int(round(float(calc.get("recommended_throttle_pct") or 0)))
    if instab >= 45.0 and ratio >= 0.75:
        return {"code": "SHORT_BURSTS", "label": "SHORT BURSTS", "tone": "warn", "throttle_pct": thr, "detail": f"Start {thr}% throttle • High instability ({instab:.1f})"}
    v = str(calc.get("verdict") or "CAN BREAK").upper()
    code = v.replace(" ", "_").replace("'", "")
    return {"code": code, "label": v, "tone": calc.get("tone", "ok"), "throttle_pct": thr, "detail": f"Start {thr}% throttle • {calc.get('advice', '')}"}


_COMP_ROW_RE = re.compile(
    r"\b(Quantainium|Quantanium|Bexalite|Taranite|Gold|Laranite|Agricium|Beryl|Borase|Hephaestanite|Titanium|Tungsten|Copper|Corundum|Quartz|Iron|Stileron|Riccite|Savrilium|Lindinium|Ouratite|Inert)\b([^\n]{0,42}?(\d{1,3}(?:\.\d)?)\s*%([^\n]{0,24}))",
    re.IGNORECASE,
)
_QUALITY_RE = re.compile(r"(?:QUAL(?:ITY)?|Q)\s*[:\-]?\s*(\d{2,4})", re.IGNORECASE)
_REF_TIMER_RE = re.compile(r"\b(\d{1,2})\s*[:hH]\s*(\d{2})(?:\s*[:mM]\s*(\d{2}))?\b")


def parse_scan_panel_text(raw_text: str, mining_setup: Optional[Dict[str, Any]] = None, hold_text: str = "") -> Dict[str, Any]:
    """Parse Star Citizen mining SCAN RESULTS + Ship Hold text (T2-B / P1-3 / P1-4)."""
    txt = raw_text or ""
    mass = 0.0
    res_pct = 0.0
    instab = 0.0
    m_mass = re.search(r"(?:MASS|ROCK\s+MASS)\s*[:\-]?\s*([\d,]+(?:\.\d+)?)", txt, re.IGNORECASE)
    if m_mass:
        try:
            mass = float(m_mass.group(1).replace(",", ""))
        except ValueError:
            pass
    m_res = re.search(r"RESIST(?:ANCE)?\s*[:\-]?\s*(\d{1,3}(?:\.\d+)?)\s*%?", txt, re.IGNORECASE)
    if m_res:
        res_pct = float(m_res.group(1))
    m_ins = re.search(r"INSTAB(?:ILITY)?\s*[:\-]?\s*(\d{1,3}(?:\.\d+)?)", txt, re.IGNORECASE)
    if m_ins:
        instab = float(m_ins.group(1))

    comp: List[Dict[str, Any]] = []
    seen = set()
    for m in _COMP_ROW_RE.finditer(txt):
        ore = m.group(1).title()
        if ore.lower() in seen:
            continue
        seen.add(ore.lower())
        pct = float(m.group(3))
        row_tail = (m.group(2) or "") + " " + (m.group(4) or "")
        qm = _QUALITY_RE.search(row_tail)
        # P1-4: Never guess quality from percentage — show "—" unless actually read
        quality = qm.group(1) if qm else "—"
        est_scu = round((mass * (pct / 100.0)) / 50.0, 2) if mass > 0 else 0.0
        comp.append({"ore": ore, "pct": pct, "quality": quality, "scu": est_scu})

    hold_src = hold_text or txt
    hold_used = None
    hold_cap = None
    hold_free = None
    m_hold = re.search(r"(?:CARGO|HOLD|ORE)\s*[:\-]?\s*(\d+(?:\.\d+)?)\s*/\s*(\d+(?:\.\d+)?)\s*SCU", hold_src, re.IGNORECASE)
    if m_hold:
        hold_used = round(float(m_hold.group(1)), 2)
        hold_cap = round(float(m_hold.group(2)), 2)
        hold_free = round(max(0.0, hold_cap - hold_used), 2)

    hold_ores: List[Dict[str, Any]] = []
    if hold_text:
        h_seen = set()
        for hm in _COMP_ROW_RE.finditer(hold_text):
            hore = hm.group(1).title()
            if hore.lower() not in h_seen:
                h_seen.add(hore.lower())
                hold_ores.append({"ore": hore, "pct": float(hm.group(3))})

    return {
        "mass": round(mass, 1),
        "resistance": round(res_pct, 1),
        "instability": round(instab, 1),
        "composition": comp[:8],
        "verdict": _verdict_label(mass, res_pct, instab, mining_setup=mining_setup),
        "hold_used_scu": hold_used,
        "hold_cap_scu": hold_cap,
        "hold_free_scu": hold_free,
        "hold_ores": hold_ores[:6],
        "ts": time.time(),
    }


def parse_refinery_terminal_text(raw_text: str, station_hint: str = "") -> List[Dict[str, Any]]:
    """Detect active refinery jobs from terminal OCR text (T2-C)."""
    txt = raw_text or ""
    if "refinery" not in txt.lower() and "work order" not in txt.lower() and "processing" not in txt.lower():
        return []
    found: List[Dict[str, Any]] = []
    st_match = re.search(r"\b((?:CRU|HUR|ARC|MIC|PYR\d)\-L\d|Checkmate|Orbituary|Ruin Station|Starlight)\b", txt, re.IGNORECASE)
    station = st_match.group(1).upper() if st_match else (station_hint or "Refinery")
    for idx, line in enumerate(txt.splitlines()):
        tm = _REF_TIMER_RE.search(line)
        if not tm:
            continue
        h = int(tm.group(1))
        m = int(tm.group(2))
        mins = h * 60 + m
        if mins <= 0 or mins > 72 * 60:
            continue
        ores = [om.group(1).title() for om in _COMP_ROW_RE.finditer(line)]
        ore_sum = " / ".join(dict.fromkeys(ores)) if ores else f"Refined Ore #{idx + 1}"
        scu_m = re.search(r"(\d+(?:\.\d+)?)\s*SCU", line, re.IGNORECASE)
        scu = float(scu_m.group(1)) if scu_m else 0.0
        found.append({"station": station, "ore_summary": ore_sum, "scu": scu, "duration_minutes": mins, "line_idx": idx})
    return found


class MiningOverlayBridge:
    def __init__(self) -> None:
        self.db, self.db_source = load_mining_database()
        self.db_version: int = 1
        self.last_pull_status: str = f"Loaded {self.db_source} (patch {self.db.get('patch', '?')})"
        self.last_pull_ts: float = 0.0
        self._lock = threading.Lock()
        self.ocr_settings: Dict[str, Any] = {
            "readSignature": False,
            "readRefinery": False,
            "scanChime": True,
            "chimeVolume": 45,
            "autoFollowLocation": True,
            "system": "stanton",
            "place": "any",
            "method": "ship",
            "selectedOres": ["quantainium", "stileron", "savrilium", "ouratite", "riccite", "lindinium", "beryl", "taranite", "gold", "bexalite"],
            "ocrRegions": {
                "scan_panel": [0.64, 0.22, 0.34, 0.52],
                "hold_panel": [0.02, 0.62, 0.28, 0.32],
                "refinery_panel": [0.15, 0.18, 0.70, 0.64],
            },
        }
        self.rock_scan: Dict[str, Any] = {
            "mass": 0.0,
            "resistance": 0.0,
            "instability": 0.0,
            "composition": [],
            "verdict": {"code": "UNKNOWN", "label": "WAITING FOR SCAN", "tone": "demo"},
            "hold_used_scu": None,
            "hold_cap_scu": None,
            "ts": 0.0,
        }
        self.refinery_ocr_status: str = "OFF"
        self.current_context_mode: str = "flight"
        self.mining_setup: Dict[str, Any] = {
            "ship_preset": "Prospector",
            "laser_name": "Helix I (S1)",
            "laser_count": 1,
            "gadget_name": "None",
            "module_power_bonus_pct": 0.0,
        }
        self.on_mining_verdict = None  # Optional callback(rock_scan_dict) for T2-D banners
        self.on_mining_scan = None     # Optional callback(reading_dict) for P1-9 scan result banners
        self._last_verdict_sig: str = ""
        self._last_scan_sig: str = ""
        self._last_panel_ocr_ts: float = 0.0
        self._last_ref_ocr_ts: float = 0.0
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
        if (not OVERLAY_MODULES_OK and not (grab_bgra and _winrt_ocr)) or self._thread is not None:
            return
        self._thread = threading.Thread(target=self._ocr_loop, name="cb-mining-ocr", daemon=True)
        self._thread.start()

    def stop_background(self) -> None:
        self._stop_event.set()
        self.stop_overlay()

    def update_ocr_settings(self, updates: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            for k in ("readSignature", "readRefinery", "scanChime", "chimeVolume", "autoFollowLocation", "system", "place", "method", "selectedOres", "ocrRegions"):
                if k in updates:
                    self.ocr_settings[k] = updates[k]
            if not self.ocr_settings["readSignature"] and self._reader:
                self._reader.clear_off()
            self.refinery_ocr_status = "WATCHING (ON FOOT)" if self.ocr_settings.get("readRefinery") else "OFF"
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

    def _ocr_region_text(self, mon: tuple[int, int, int, int], region_pct: List[float]) -> str:
        """Capture an in-memory screen percentage crop (never saved to disk) and run WinRT OCR."""
        if not grab_bgra or not _winrt_ocr or len(region_pct) != 4:
            return ""
        mx, my, mw, mh = mon
        rx = int(mx + mw * float(region_pct[0]))
        ry = int(my + mh * float(region_pct[1]))
        rw = max(64, int(mw * float(region_pct[2])))
        rh = max(48, int(mh * float(region_pct[3])))
        bgra = grab_bgra(rx, ry, rw, rh)
        if not bgra:
            return ""
        words = _winrt_ocr(bgra, rw, rh) or []
        if not words:
            return ""
        # Group into lines by vertical Y coordinate
        items = sorted(
            [(float(w.get("y", 0)), float(w.get("x", 0)), float(w.get("h", 12)), str(w.get("text") or "").strip()) for w in words if str(w.get("text") or "").strip()],
            key=lambda t: (t[0], t[1]),
        )
        lines: List[List[tuple]] = []
        for it in items:
            cy = it[0] + it[2] * 0.5
            if lines and abs(cy - (lines[-1][-1][0] + lines[-1][-1][2] * 0.5)) <= max(8.0, max(it[2], lines[-1][-1][2]) * 0.65):
                lines[-1].append(it)
            else:
                lines.append([it])
        return "\n".join(" ".join(t[3] for t in sorted(ln, key=lambda z: z[1])) for ln in lines)

    def _ocr_loop(self) -> None:
        while not self._stop_event.is_set():
            with self._lock:
                cfg = dict(self.ocr_settings)
                ctx_mode = self.current_context_mode
                loc_hint = str(self.detected_location.get("place_name") or "")
            want_rock = bool(cfg.get("readSignature"))
            want_ref = bool(cfg.get("readRefinery"))
            if not want_rock and not want_ref:
                time.sleep(0.35)
                continue
            # Clear stale rock_scan verdict after 10s without a fresh parse
            now = time.time()
            with self._lock:
                if self.rock_scan.get("ts", 0) > 0 and (now - float(self.rock_scan.get("ts", 0))) > 10.0:
                    self.rock_scan = {
                        "mass": 0.0,
                        "resistance": 0.0,
                        "instability": 0.0,
                        "composition": [],
                        "verdict": {"code": "UNKNOWN", "label": "WAITING FOR SCAN", "tone": "demo"},
                        "hold_used_scu": None,
                        "hold_cap_scu": None,
                        "ts": 0.0,
                    }
                    self._last_verdict_sig = ""
            # Only run OCR while Star Citizen is the active foreground window (privacy & perf)
            if not _is_sc_foreground():
                time.sleep(0.5)
                continue
            try:
                mon = _sc_monitor_rect()
                if want_rock and self._reader:
                    self._reader.update(self.db, cfg, mon, exclude=(), hidden=False)
                    reading = self._reader.reading()
                    if reading.get("status") == "match" and reading.get("text"):
                        s_sig = f"{reading.get('mass')}:{reading.get('text')}"
                        if s_sig != self._last_scan_sig:
                            self._last_scan_sig = s_sig
                            if callable(self.on_mining_scan):
                                try:
                                    self.on_mining_scan(reading)
                                except Exception:
                                    pass
                    if self._chime and cfg.get("scanChime"):
                        selected = set(cfg.get("selectedOres") or [])
                        if reading.get("status") == "match":
                            hits = reading.get("hits") or []
                            tracked = any(h.get("id") in selected for h in hits)
                            if tracked:
                                try:
                                    self._chime.maybe_play(reading, cfg)
                                except Exception:
                                    pass
                # T2-B: Periodic SCAN RESULTS + HOLD OCR (every 1.4s while focused in SC)
                if want_rock and (now - self._last_panel_ocr_ts) >= 1.4:
                    self._last_panel_ocr_ts = now
                    regions = cfg.get("ocrRegions") or {}
                    scan_txt = self._ocr_region_text(mon, regions.get("scan_panel", [0.64, 0.22, 0.34, 0.52]))
                    hold_txt = self._ocr_region_text(mon, regions.get("hold_panel", [0.02, 0.62, 0.28, 0.32]))
                    parsed = parse_scan_panel_text(scan_txt, mining_setup=self.mining_setup, hold_text=hold_txt)
                    if parsed.get("mass", 0) > 0 or parsed.get("composition") or parsed.get("hold_cap_scu"):
                        with self._lock:
                            self.rock_scan = parsed
                        v_code = (parsed.get("verdict") or {}).get("code", "UNKNOWN")
                        v_sig = f"{int(parsed.get('mass', 0))}:{v_code}"
                        if parsed.get("mass", 0) > 0 and v_code != "UNKNOWN" and v_sig != self._last_verdict_sig:
                            self._last_verdict_sig = v_sig
                            if callable(self.on_mining_verdict):
                                try:
                                    self.on_mining_verdict(parsed)
                                except Exception:
                                    pass
                # T2-C: Refinery Terminal OCR when on foot (runs independently of self._reader!)
                if want_ref and ctx_mode == "onfoot" and (now - self._last_ref_ocr_ts) >= 2.5:
                    self._last_ref_ocr_ts = now
                    regions = cfg.get("ocrRegions") or {}
                    ref_txt = self._ocr_region_text(mon, regions.get("refinery_panel", [0.15, 0.18, 0.70, 0.64]))
                    jobs = parse_refinery_terminal_text(ref_txt, station_hint=loc_hint)
                    for job in jobs:
                        upsert_refinery_order(
                            station=job["station"],
                            method="OCR Detected",
                            ore_summary=job["ore_summary"],
                            scu=job["scu"],
                            duration_minutes=job["duration_minutes"],
                            line_idx=job.get("line_idx"),
                        )
                    if jobs:
                        self.refinery_ocr_status = f"SYNCED {len(jobs)} ORDER(S)"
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
            "rock_scan": dict(self.rock_scan),
            "refinery_ocr_status": self.refinery_ocr_status,
            "overlay_running": self.overlay_running(),
        }
