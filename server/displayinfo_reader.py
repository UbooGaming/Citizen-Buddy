"""
Live Star Citizen `r_DisplayInfo` top-right HUD reader.

Crops only the top-right corner of the primary monitor (zero screenshots saved),
runs Windows WinRT OCR via Citizen Buddy's bundled mining_overlay OCR engine,
and parses Server FPS, Shard/Local Players, Ping, Packet Loss, Bandwidth,
Client FPS, Entities, RAM, Renderer, Location, and Planet in real time.
"""
from __future__ import annotations

import ctypes
import logging
import re
import sys
import threading
import time
from collections import deque
from pathlib import Path
from typing import Any, Deque, Dict, List, Optional

logger = logging.getLogger("citizen_buddy.displayinfo")

OVERLAY_DIR = Path(__file__).resolve().parent / "mining_overlay"
if str(OVERLAY_DIR) not in sys.path:
    sys.path.insert(0, str(OVERLAY_DIR))

try:
    from capture import crop_bgra, grab_bgra, scale_bgra
    from ocr_engine import engine_status, recognize

    OCR_AVAILABLE = True
except Exception as exc:  # pragma: no cover
    OCR_AVAILABLE = False
    logger.warning("DisplayInfo OCR modules unavailable: %s", exc)


def _enable_dpi_awareness() -> None:
    try:
        # DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = -4
        ctypes.windll.user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
    except Exception:
        try:
            ctypes.windll.shcore.SetProcessDpiAwareness(2)
        except Exception:
            pass


def _primary_monitor() -> tuple[int, int, int, int]:
    """Return (x, y, w, h) of the monitor hosting the foreground window (multi-monitor safe)."""
    _enable_dpi_awareness()
    try:
        class RECT(ctypes.Structure):
            _fields_ = [("left", ctypes.c_long), ("top", ctypes.c_long), ("right", ctypes.c_long), ("bottom", ctypes.c_long)]

        class MONITORINFO(ctypes.Structure):
            _fields_ = [("cbSize", ctypes.c_ulong), ("rcMonitor", RECT), ("rcWork", RECT), ("dwFlags", ctypes.c_ulong)]

        u32 = ctypes.windll.user32
        hwnd = u32.GetForegroundWindow()
        if hwnd:
            hmon = u32.MonitorFromWindow(hwnd, 2)
            if hmon:
                mi = MONITORINFO()
                mi.cbSize = ctypes.sizeof(MONITORINFO)
                if u32.GetMonitorInfoW(hmon, ctypes.byref(mi)):
                    r = mi.rcMonitor
                    w, h = int(r.right - r.left), int(r.bottom - r.top)
                    if w >= 640 and h >= 480:
                        return (int(r.left), int(r.top), w, h)
        w = int(u32.GetSystemMetrics(0))
        h = int(u32.GetSystemMetrics(1))
        if w >= 640 and h >= 480:
            return (0, 0, w, h)
    except Exception:
        pass
    return (0, 0, 1920, 1080)


def _reconstruct_lines(words: List[Dict[str, Any]]) -> List[str]:
    """Group OCR word boxes into sorted horizontal lines."""
    items = []
    for w in words or []:
        text = str(w.get("text") or "").strip()
        if not text:
            continue
        items.append((float(w.get("y", 0)), float(w.get("x", 0)), float(w.get("h", 12)), text))
    items.sort(key=lambda t: (t[0], t[1]))
    lines: List[List[tuple]] = []
    for item in items:
        cy = item[0] + item[2] * 0.5
        if lines:
            last = lines[-1][-1]
            last_cy = last[0] + last[2] * 0.5
            band = max(8.0, max(item[2], last[2]) * 0.65)
            if abs(cy - last_cy) <= band:
                lines[-1].append(item)
                continue
        lines.append([item])
    out: List[str] = []
    for ln in lines:
        ln.sort(key=lambda t: t[1])
        out.append(" ".join(t[3] for t in ln))
    return out


def parse_display_info_text(full_text: str) -> Dict[str, Any]:
    """Extract structured metrics from r_DisplayInfo OCR text."""
    res: Dict[str, Any] = {}
    if not full_text:
        return res

    # Server FPS: "Server FPS 9.7" or "Server FPS: 9.7"
    m = re.search(r"Server\s*FPS[:\s]+(\d+(?:\.\d+)?)", full_text, re.IGNORECASE)
    if m:
        res["server_fps"] = round(float(m.group(1)), 1)

    # Client FPS: "FPS 96.2" (not preceded by Server)
    m = re.search(r"(?<!Server\s)\bFPS[:\s]+(\d+(?:\.\d+)?)", full_text, re.IGNORECASE)
    if m:
        res["client_fps"] = round(float(m.group(1)), 1)

    # Shard ID: "ShardId: pub_use1b_13165946_410"
    m = re.search(r"Shard\s*Id[:\s]+([A-Za-z0-9_\-]+)", full_text, re.IGNORECASE)
    if m:
        res["shard_id"] = m.group(1).strip()

    # Players: Star Citizen 4.x prints `pop: [Shard 192, Srv 28]` or `Players: 12 / 540`
    m_pop = re.search(r"Shard[:\s]+(\d+)[,\s]+(?:Srv|Server|DGS)[:\s]+(\d+)", full_text, re.IGNORECASE)
    if m_pop:
        res["shard_players"] = int(m_pop.group(1))
        res["local_players"] = int(m_pop.group(2))
    else:
        m = re.search(r"Players[:\s]+(\d+)(?:\s*/\s*(\d+))?", full_text, re.IGNORECASE)
        if m:
            res["local_players"] = int(m.group(1))
            if m.group(2):
                res["shard_players"] = int(m.group(2))
        else:
            m2 = re.search(r"\b(\d{1,3})\s*/\s*(\d{2,4})\b", full_text)
            if m2 and "players" in full_text.lower():
                res["local_players"] = int(m2.group(1))
                res["shard_players"] = int(m2.group(2))

    # Network: "Net: ping 37.8ms, loss 0.0%, BwIn 57.877kbps, BwOut 35.978kbps"
    m = re.search(r"ping[:\s]+(\d+(?:\.\d+)?)\s*ms", full_text, re.IGNORECASE)
    if m:
        res["ping_ms"] = round(float(m.group(1)), 1)
    m = re.search(r"loss[:\s]+(\d+(?:\.\d+)?)\s*%", full_text, re.IGNORECASE)
    if m:
        res["packet_loss_pct"] = round(float(m.group(1)), 2)
    m = re.search(r"BwIn[:\s]+(\d+(?:\.\d+)?)\s*kbps", full_text, re.IGNORECASE)
    if m:
        res["bw_in_kbps"] = round(float(m.group(1)), 1)
    m = re.search(r"BwOut[:\s]+(\d+(?:\.\d+)?)\s*kbps", full_text, re.IGNORECASE)
    if m:
        res["bw_out_kbps"] = round(float(m.group(1)), 1)

    # Entities: "Entities: 26896" or "entities: 10356"
    m = re.search(r"Entities[:\s]+(\d+)", full_text, re.IGNORECASE)
    if m:
        res["entities"] = int(m.group(1))

    # Memory: "Working Set (OS): 18.21 GiB Committed (OS): 29.29 GiB"
    m = re.search(r"Working\s*Set[^:]*[:\s]+(\d+(?:\.\d+)?)\s*G", full_text, re.IGNORECASE)
    if m:
        res["ram_working_gb"] = round(float(m.group(1)), 2)
    m = re.search(r"Committed[^:]*[:\s]+(\d+(?:\.\d+)?)\s*G", full_text, re.IGNORECASE)
    if m:
        res["ram_committed_gb"] = round(float(m.group(1)), 2)

    # Graphics Renderer: "Graphics Renderer: Vulkan (DLSS-SR)"
    m = re.search(r"Graphics\s*Renderer[:\s]+([^\r\n]+)", full_text, re.IGNORECASE)
    if m:
        res["renderer"] = m.group(1).strip()[:48]

    # Current player location: "Current player location: RR_P3_L1"
    m = re.search(r"Current\s*player\s*location[:\s]+([A-Za-z0-9_\-\s\[\]:]+)", full_text, re.IGNORECASE)
    if m:
        res["location"] = m.group(1).strip()[:48]

    # Planet: "Planet: pyro3"
    m = re.search(r"Planet[:\s]+([A-Za-z0-9_\-]+)", full_text, re.IGNORECASE)
    if m:
        res["planet"] = m.group(1).strip()

    # UniverseTime: "UniverseTime: Sun Oct 9 19:22:27 2981"
    m = re.search(r"Universe\s*Time[:\s]+([^\r\n]+)", full_text, re.IGNORECASE)
    if m:
        res["universe_time"] = m.group(1).strip()[:40]

    # Zone: "Zone: OOC_Stanton_2b_Daymar" or "Zone: RR_P3_L1"
    m = re.search(r"\bZone[:\s]+([A-Za-z0-9_\-\.]+)", full_text, re.IGNORECASE)
    if m:
        res["pos_zone"] = m.group(1).strip()[:48]

    # Live Position: "Pos: 1234.56km -7890.12km 345.67m" or "Pos: x:123.4 y:-567.8 z:90.1"
    def _to_meters(num_s: str, unit_s: str) -> float:
        val = float(num_s)
        u = (unit_s or "").lower()
        if u == "mkm":
            return val * 1_000_000_000.0
        if u == "mm":
            return val * 1_000_000.0
        if u == "km":
            return val * 1_000.0
        return val

    m_pos = re.search(
        r"\bPos[:\s]+(?:x[:\s]*)?(-?\d+(?:\.\d+)?)\s*(mkm|mm|km|m)?[,\s]+"
        r"(?:y[:\s]*)?(-?\d+(?:\.\d+)?)\s*(mkm|mm|km|m)?[,\s]+"
        r"(?:z[:\s]*)?(-?\d+(?:\.\d+)?)\s*(mkm|mm|km|m)?",
        full_text,
        re.IGNORECASE,
    )
    if m_pos:
        try:
            res["pos_x"] = round(_to_meters(m_pos.group(1), m_pos.group(2) or ""), 2)
            res["pos_y"] = round(_to_meters(m_pos.group(3), m_pos.group(4) or ""), 2)
            res["pos_z"] = round(_to_meters(m_pos.group(5), m_pos.group(6) or ""), 2)
        except ValueError:
            pass

    return res


class DisplayInfoReader:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.enabled: bool = False
        self.status: str = "off"  # off | watching | active | error
        self.error: str = ""
        self.last_update_ts: float = 0.0
        self.metrics: Dict[str, Any] = {}
        self.raw_lines: List[str] = []
        self.sfps_history: Deque[float] = deque(maxlen=120)
        self.cfps_history: Deque[float] = deque(maxlen=120)
        self.ping_history: Deque[float] = deque(maxlen=60)
        self._stop = threading.Event()
        self._thread: Optional[threading.Thread] = None

    def start_background(self) -> None:
        if not OCR_AVAILABLE or self._thread is not None:
            return
        self._thread = threading.Thread(target=self._loop, name="cb-displayinfo-ocr", daemon=True)
        self._thread.start()

    def stop_background(self) -> None:
        self._stop.set()

    def set_enabled(self, enabled: bool) -> Dict[str, Any]:
        with self._lock:
            self.enabled = bool(enabled)
            if not self.enabled:
                self.status = "off"
                self.error = ""
            else:
                self.status = "watching"
                self.error = ""
        return self.snapshot()

    def read_once(self) -> Dict[str, Any]:
        """Perform a single top-right screen OCR capture & parse (no screenshots saved)."""
        if not OCR_AVAILABLE:
            return {"ok": False, "error": "Windows OCR module unavailable"}
        if engine_status() != "ready":
            return {"ok": False, "error": f"Windows OCR not ready ({engine_status()})"}

        mx, my, mw, mh = _primary_monitor()
        bgra = grab_bgra(mx, my, mw, mh)
        # Top-right 42% width x 34% height where r_DisplayInfo sits
        cx = int(mw * 0.58)
        cy = 0
        cw = mw - cx
        ch = int(mh * 0.34)
        cropped, cw, ch = crop_bgra(bgra, mw, mh, cx, cy, cw, ch)
        # Upscale slightly if 1080p so tiny r_DisplayInfo text reads crisply
        if cw < 1400:
            dst_w = cw * 2
            dst_h = ch * 2
            cropped = scale_bgra(cropped, cw, ch, dst_w, dst_h)
            cw, ch = dst_w, dst_h

        words = recognize(cropped, cw, ch, prepared=False) or []
        lines = _reconstruct_lines(words)
        text = "\n".join(lines)
        parsed = parse_display_info_text(text)

        with self._lock:
            self.raw_lines = lines[:28]
            if parsed:
                self.metrics.update(parsed)
                self.status = "active"
                self.error = ""
                self.last_update_ts = time.time()
                if "server_fps" in parsed:
                    self.sfps_history.append(parsed["server_fps"])
                if "client_fps" in parsed:
                    self.cfps_history.append(parsed["client_fps"])
                if "ping_ms" in parsed:
                    self.ping_history.append(parsed["ping_ms"])
            else:
                if time.time() - self.last_update_ts > 8.0:
                    self.status = "watching"
        return {"ok": True, "parsed": parsed, "lines": lines}

    def ingest_native_debug(self, nd: Dict[str, Any]) -> None:
        """Ingest Alpha 5.0+ native GameDebugInfo (Field 9.5) directly — zero OCR required!"""
        if not isinstance(nd, dict):
            return
        clean = {k: v for k, v in nd.items() if v is not None}
        if not clean:
            return
        now = time.time()
        with self._lock:
            self.metrics.update(clean)
            if self.status != "active":
                self.status = "native"
            self.error = ""
            # Append to sparklines at ~1 Hz so graphs stay smooth
            if now - getattr(self, "_last_native_hist_ts", 0.0) >= 1.0:
                self._last_native_hist_ts = now
                if "server_fps" in clean:
                    self.sfps_history.append(clean["server_fps"])
                if "client_fps" in clean:
                    self.cfps_history.append(clean["client_fps"])
                if "ping_ms" in clean:
                    self.ping_history.append(clean["ping_ms"])
            self.last_update_ts = now

    def _loop(self) -> None:
        while not self._stop.is_set():
            with self._lock:
                on = self.enabled
            if not on:
                time.sleep(0.4)
                continue
            try:
                self.read_once()
            except Exception as exc:
                with self._lock:
                    self.status = "error"
                    self.error = str(exc)[:140]
            time.sleep(1.5)

    def snapshot(self) -> Dict[str, Any]:
        with self._lock:
            sfps = self.metrics.get("server_fps")
            if sfps is None:
                health = "UNKNOWN"
            elif sfps >= 18:
                health = "HEALTHY"
            elif sfps >= 10:
                health = "PLAYABLE"
            elif sfps >= 5:
                health = "LAGGING"
            else:
                health = "CRITICAL"
            return {
                "ocr_available": OCR_AVAILABLE,
                "enabled": self.enabled,
                "status": self.status,
                "error": self.error,
                "health": health,
                "last_update_age_sec": (
                    round(time.time() - self.last_update_ts, 1) if self.last_update_ts else None
                ),
                "metrics": dict(self.metrics),
                "sfps_history": list(self.sfps_history),
                "cfps_history": list(self.cfps_history),
                "ping_history": list(self.ping_history),
                "raw_lines": list(self.raw_lines),
            }
