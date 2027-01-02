"""
Local Windows WinRT OCR scanner for Star Citizen Blueprints & Mission Reward Popups.

100% EAC-safe & local-first:
- Uses Citizen Buddy's bundled Windows WinRT OCR engine (ocr_engine.py).
- Captures Star Citizen's window in memory only (never saves or uploads screenshots).
- Live Scroll-Scan & Mission Reward Auto-Scan ONLY run while Star Citizen is focused.
- Matches OCR text strictly against the loaded 1,700+ Blueprint catalog to prevent false positives.
"""
from __future__ import annotations

import ctypes
from difflib import SequenceMatcher
import io
import logging
import os
import re
import sys
import threading
import time
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

logger = logging.getLogger("citizen_buddy.blueprint_ocr")

_MINING_OVERLAY_DIR = Path(__file__).resolve().parent / "mining_overlay"
if _MINING_OVERLAY_DIR.exists() and str(_MINING_OVERLAY_DIR) not in sys.path:
    sys.path.insert(0, str(_MINING_OVERLAY_DIR))

try:
    from capture import grab_bgra
    from ocr_engine import engine_status, recognize as _winrt_ocr

    OCR_AVAILABLE = True
except Exception as exc:  # pragma: no cover
    grab_bgra = None  # type: ignore[assignment]
    _winrt_ocr = None  # type: ignore[assignment]
    engine_status = lambda: f"unavailable ({exc})"  # type: ignore[assignment]
    OCR_AVAILABLE = False


def _norm(text: str) -> str:
    s = (text or "").lower().strip()
    s = s.replace("|", "l").replace("—", " ").replace("–", " ").replace("_", " ")
    s = re.sub(r"[^a-z0-9\s\-]", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def _is_sc_foreground() -> bool:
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


def _find_sc_window_rect() -> Optional[Tuple[int, int, int, int]]:
    """Locate the Star Citizen window bounding box (left, top, right, bottom) even on a 2nd monitor."""
    if os.name != "nt":
        return None
    try:
        class RECT(ctypes.Structure):
            _fields_ = [("left", ctypes.c_long), ("top", ctypes.c_long), ("right", ctypes.c_long), ("bottom", ctypes.c_long)]

        user32 = ctypes.windll.user32
        found_rect: List[Tuple[int, int, int, int]] = []

        @ctypes.WINFUNCTYPE(ctypes.c_bool, ctypes.c_void_p, ctypes.c_void_p)
        def _enum_cb(hwnd, _lparam):
            if not user32.IsWindowVisible(hwnd):
                return True
            buf = ctypes.create_unicode_buffer(256)
            user32.GetWindowTextW(hwnd, buf, 256)
            title = buf.value.strip().lower()
            if "star citizen" in title and "citizen buddy" not in title:
                r = RECT()
                if user32.GetWindowRect(hwnd, ctypes.byref(r)):
                    w, h = int(r.right - r.left), int(r.bottom - r.top)
                    if w >= 640 and h >= 400:
                        found_rect.append((int(r.left), int(r.top), int(r.right), int(r.bottom)))
                        return False
            return True

        user32.EnumWindows(_enum_cb, 0)
        return found_rect[0] if found_rect else None
    except Exception:
        return None


def _reconstruct_lines(words: List[Dict[str, Any]]) -> List[str]:
    """Group OCR word boxes into sorted horizontal lines."""
    if not words:
        return []
    ordered = sorted(words, key=lambda w: (float(w.get("y", 0)), float(w.get("x", 0))))
    lines: List[List[Dict[str, Any]]] = []
    for w in ordered:
        wy = float(w.get("y", 0))
        wh = max(8.0, float(w.get("h", 12)))
        placed = False
        for ln in lines:
            ly = float(ln[0].get("y", 0))
            lh = max(8.0, float(ln[0].get("h", 12)))
            if abs(wy - ly) <= max(wh, lh) * 0.65:
                ln.append(w)
                placed = True
                break
        if not placed:
            lines.append([w])
    out: List[str] = []
    for ln in lines:
        ln.sort(key=lambda w: float(w.get("x", 0)))
        txt = " ".join(str(w.get("text", "")).strip() for w in ln if str(w.get("text", "")).strip())
        if txt:
            out.append(txt)
    return out


def match_blueprints_from_lines(lines: List[str], blueprints: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Match OCR lines strictly against known blueprint catalog entries."""
    if not lines or not blueprints:
        return []

    # Index catalog by normalized name
    by_norm: Dict[str, Dict[str, Any]] = {}
    phrase_entries: List[Tuple[str, re.Pattern[str], Dict[str, Any]]] = []
    fuzzy_entries: List[Tuple[str, Dict[str, Any]]] = []

    for bp in blueprints:
        name = str(bp.get("name") or "").strip()
        nn = _norm(name)
        if len(nn) < 4:
            continue
        by_norm[nn] = bp
        if len(nn) >= 7:
            pat = re.compile(r"(?<![a-z0-9])" + re.escape(nn) + r"(?![a-z0-9])")
            phrase_entries.append((nn, pat, bp))
        if len(nn) >= 8:
            fuzzy_entries.append((nn, bp))

    # Build candidate strings: individual lines + adjacent 2-line joins (for wrapped titles)
    norm_lines = [_norm(ln) for ln in lines if _norm(ln)]
    candidates: List[str] = list(norm_lines)
    for i in range(len(norm_lines) - 1):
        joined = f"{norm_lines[i]} {norm_lines[i + 1]}".strip()
        if len(joined) <= 90:
            candidates.append(joined)

    matched: Dict[str, Dict[str, Any]] = {}

    # Pass 1: Exact normalized line match
    for cand in candidates:
        bp = by_norm.get(cand)
        if bp:
            matched[bp["id"]] = bp

    # Pass 2: Whole-phrase containment inside longer lines (e.g. mission reward banners)
    for cand in norm_lines:
        if len(cand) < 7:
            continue
        for nn, pat, bp in phrase_entries:
            if bp["id"] in matched:
                continue
            if nn in cand and pat.search(cand):
                matched[bp["id"]] = bp

    # Pass 3: High-confidence fuzzy match for minor 1-char OCR typos on single lines
    for cand in norm_lines:
        clen = len(cand)
        if clen < 8 or clen > 70 or cand in by_norm:
            continue
        best_bp = None
        best_ratio = 0.0
        for nn, bp in fuzzy_entries:
            if bp["id"] in matched:
                continue
            if abs(len(nn) - clen) > 3:
                continue
            ratio = SequenceMatcher(None, cand, nn).ratio()
            if ratio >= 0.90 and ratio > best_ratio:
                best_ratio = ratio
                best_bp = bp
        if best_bp:
            matched[best_bp["id"]] = best_bp

    return list(matched.values())


class BlueprintOCRScanner:
    """Background & on-demand Windows OCR scanner for Blueprints + Mission Reward popups."""

    def __init__(
        self,
        get_catalog: Callable[[], Dict[str, Any]],
        get_user: Callable[[], Dict[str, Any]],
        save_user: Callable[[Dict[str, Any]], Dict[str, Any]],
    ) -> None:
        self._get_catalog = get_catalog
        self._get_user = get_user
        self._save_user = save_user

        self.live_scan: bool = False
        self._reward_burst_remaining: int = 0
        self._reward_burst_next_ts: float = 0.0
        self._stop = False
        self._thread: Optional[threading.Thread] = None
        self._lock = threading.Lock()

        self.last_scan_ts: float = 0.0
        self.last_event_ts: float = 0.0
        self.last_source: str = ""
        self.last_newly_owned: List[Dict[str, str]] = []
        self.last_error: str = ""
        self.session_found_count: int = 0

    def start_background(self) -> None:
        if self._thread is not None:
            return
        self._stop = False
        self._thread = threading.Thread(target=self._loop, name="cb-blueprint-ocr", daemon=True)
        self._thread.start()

    def stop_background(self) -> None:
        self._stop = True

    def set_live_scan(self, enabled: bool) -> Dict[str, Any]:
        self.live_scan = bool(enabled)
        return {"ok": True, "live_scan": self.live_scan, "ocr_available": OCR_AVAILABLE}

    def trigger_reward_burst(self, scans: int = 3) -> None:
        """Schedule quick foreground OCR captures right after a mission completes to catch reward popups."""
        if not OCR_AVAILABLE:
            return
        with self._lock:
            self._reward_burst_remaining = max(self._reward_burst_remaining, int(scans))
            self._reward_burst_next_ts = time.time() + 0.6

    def scan_once(self, source: str = "manual", require_sc_foreground: bool = False) -> Dict[str, Any]:
        if not OCR_AVAILABLE or grab_bgra is None or _winrt_ocr is None:
            self.last_error = f"Windows OCR unavailable ({engine_status()})"
            return {"ok": False, "error": self.last_error}
        if engine_status() != "ready":
            self.last_error = f"Windows OCR not ready ({engine_status()})"
            return {"ok": False, "error": self.last_error}
        if require_sc_foreground and not _is_sc_foreground():
            return {"ok": False, "skipped": True, "reason": "Star Citizen not focused"}

        bbox = _find_sc_window_rect()
        if not bbox:
            if require_sc_foreground:
                return {"ok": False, "skipped": True, "reason": "Star Citizen window not found"}
            try:
                user32 = ctypes.windll.user32
                bbox = (0, 0, int(user32.GetSystemMetrics(0)), int(user32.GetSystemMetrics(1)))
            except Exception:
                bbox = (0, 0, 1920, 1080)

        left, top, right, bottom = bbox
        w, h = max(320, right - left), max(240, bottom - top)

        try:
            bgra = grab_bgra(left, top, w, h)
        except Exception as exc:
            self.last_error = f"Screen capture failed: {exc}"
            return {"ok": False, "error": self.last_error}

        try:
            words = _winrt_ocr(bgra, w, h, prepared=False) or []
        except Exception as exc:
            self.last_error = f"OCR failed: {exc}"
            return {"ok": False, "error": self.last_error}

        lines = _reconstruct_lines(words)
        db = self._get_catalog() or {}
        bps = db.get("blueprints") or []
        matches = match_blueprints_from_lines(lines, bps)

        cur_user = self._get_user() or {}
        owned_set = set(cur_user.get("owned") or [])
        newly_owned: List[Dict[str, str]] = []
        already_owned: List[Dict[str, str]] = []

        for bp in matches:
            entry = {"id": str(bp["id"]), "name": str(bp.get("name") or bp["id"])}
            if bp["id"] in owned_set:
                already_owned.append(entry)
            else:
                newly_owned.append(entry)
                owned_set.add(bp["id"])

        now = time.time()
        self.last_scan_ts = now
        self.last_error = ""
        if newly_owned:
            self._save_user({"owned": list(owned_set)})
            self.last_newly_owned = newly_owned
            self.last_source = source
            self.last_event_ts = now
            self.session_found_count += len(newly_owned)

        return {
            "ok": True,
            "source": source,
            "matched_count": len(matches),
            "newly_owned": newly_owned,
            "already_owned": already_owned,
            "raw_line_count": len(lines),
        }

    def _loop(self) -> None:
        while not self._stop:
            try:
                now = time.time()
                do_burst = False
                with self._lock:
                    if self._reward_burst_remaining > 0 and now >= self._reward_burst_next_ts:
                        self._reward_burst_remaining -= 1
                        self._reward_burst_next_ts = now + 2.0
                        do_burst = True

                if do_burst:
                    self.scan_once(source="mission_reward", require_sc_foreground=True)
                elif self.live_scan and (now - self.last_scan_ts) >= 1.5:
                    self.scan_once(source="live", require_sc_foreground=True)
            except Exception as exc:
                logger.debug("Blueprint OCR loop error: %s", exc)
            time.sleep(0.35)

    def snapshot(self) -> Dict[str, Any]:
        return {
            "ocr_available": OCR_AVAILABLE,
            "live_scan": self.live_scan,
            "reward_burst_active": self._reward_burst_remaining > 0,
            "last_scan_ts": self.last_scan_ts,
            "last_event_ts": self.last_event_ts,
            "last_source": self.last_source,
            "last_newly_owned": list(self.last_newly_owned),
            "session_found_count": self.session_found_count,
            "last_error": self.last_error,
        }
