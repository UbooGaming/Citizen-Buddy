"""
Citizen Buddy — Click-Through On-Screen Alert Banners (T2-D).

Zero-EXE, EAC-safe separate transparent window using Win32
`WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_NOACTIVATE | WS_EX_TOPMOST`.
Never injects into Star Citizen, never hooks DirectX, and never steals focus.
Includes optional `SetWindowDisplayAffinity(WDA_EXCLUDEFROMCAPTURE)` so
personal cockpit alerts stay hidden from OBS / stream capture.
"""
from __future__ import annotations

import ctypes
import logging
import os
import queue
import threading
import time
from typing import Any, Dict, Optional

logger = logging.getLogger("citizen_buddy.alert_overlay")

GWL_EXSTYLE = -20
WS_EX_LAYERED = 0x00080000
WS_EX_TRANSPARENT = 0x00000020
WS_EX_TOPMOST = 0x00000008
WS_EX_NOACTIVATE = 0x08000000
WS_EX_TOOLWINDOW = 0x00000080
WDA_NONE = 0x00000000
WDA_EXCLUDEFROMCAPTURE = 0x00000011

TONE_COLORS = {
    "info": ("#0b192c", "#38bdf8", "#e2f1ff"),
    "ok": ("#0b2419", "#39d98a", "#e6fff2"),
    "warn": ("#291d08", "#ffb020", "#fff5db"),
    "danger": ("#2e0b14", "#ff4d6d", "#ffe6eb"),
}

SIZE_FONTS = {
    "small": (11, 8, 12, 7),
    "medium": (13, 10, 18, 10),
    "large": (17, 12, 24, 14),
}


def _is_sc_foreground() -> bool:
    """Only show automatic banners while Star Citizen is in the foreground (TEST uses force=True)."""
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


class AlertBannerOverlay:
    """Runs a lightweight daemon tkinter thread displaying click-through HUD banners."""

    def __init__(self) -> None:
        self._queue: "queue.Queue[Dict[str, Any]]" = queue.Queue()
        self._thread: Optional[threading.Thread] = None
        self._running = False
        self._lock = threading.Lock()
        self.config: Dict[str, Any] = {
            "enabled": False,
            "position": "top-center",  # top-center | top-right | bottom-center
            "size": "medium",          # small | medium | large
            "opacity": 0.90,
            "hide_from_obs": False,
            "refinery_sticky": False,
            "alerts": {
                "refinery_ready": True,
                "mining_scan": True,
                "mining_verdict": True,
                "missile_lock": True,
                "death_saved": True,
            },
        }
        self._last_banner_ts: Dict[str, float] = {}

    def configure(self, patch: Dict[str, Any]) -> Dict[str, Any]:
        with self._lock:
            for k in ("enabled", "position", "size", "opacity", "hide_from_obs", "refinery_sticky"):
                if k in patch:
                    self.config[k] = patch[k]
            if isinstance(patch.get("alerts"), dict):
                self.config["alerts"].update(patch["alerts"])
            cfg = dict(self.config)
        if cfg.get("enabled"):
            self._ensure_thread()
            self._queue.put({"cmd": "restyle", "cfg": cfg})
        return cfg

    def snapshot(self) -> Dict[str, Any]:
        with self._lock:
            return dict(self.config)

    def _ensure_thread(self) -> None:
        if self._thread is not None and self._thread.is_alive():
            return
        if os.name != "nt":
            return
        self._running = True
        self._thread = threading.Thread(target=self._tk_loop, name="cb-alert-banner", daemon=True)
        self._thread.start()

    def show_banner(
        self,
        title: str,
        subtitle: str = "",
        tone: str = "info",
        duration_ms: int = 4200,
        category: str = "",
        force: bool = False,
    ) -> bool:
        with self._lock:
            cfg = dict(self.config)
        if not force:
            if not cfg.get("enabled"):
                return False
            if not _is_sc_foreground():
                return False
            if category and not (cfg.get("alerts") or {}).get(category, True):
                return False
            now = time.time()
            if category and (now - self._last_banner_ts.get(category, 0.0)) < 8.0:
                return False
            if category:
                self._last_banner_ts[category] = now
        if category == "refinery_ready" and cfg.get("refinery_sticky"):
            duration_ms = max(duration_ms, 11000)
        self._ensure_thread()
        self._queue.put({
            "cmd": "show",
            "title": str(title)[:80],
            "subtitle": str(subtitle)[:110],
            "tone": tone if tone in TONE_COLORS else "info",
            "duration_ms": max(1500, min(12000, int(duration_ms))),
            "cfg": cfg,
        })
        return True

    def _apply_win32_flags(self, hwnd: int, hide_from_obs: bool) -> None:
        try:
            user32 = ctypes.windll.user32
            style = user32.GetWindowLongW(hwnd, GWL_EXSTYLE)
            style |= WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOPMOST | WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW
            user32.SetWindowLongW(hwnd, GWL_EXSTYLE, style)
            affinity = WDA_EXCLUDEFROMCAPTURE if hide_from_obs else WDA_NONE
            user32.SetWindowDisplayAffinity(hwnd, affinity)
        except Exception as exc:
            logger.debug("Win32 banner flags error: %s", exc)

    def _tk_loop(self) -> None:
        try:
            import tkinter as tk
        except Exception as exc:
            logger.warning("tkinter unavailable for alert banners: %s", exc)
            return

        root = tk.Tk()
        root.overrideredirect(True)
        root.attributes("-topmost", True)
        root.withdraw()

        frame = tk.Frame(root, bg="#0b192c", highlightbackground="#38bdf8", highlightthickness=2, padx=18, pady=10)
        frame.pack(fill="both", expand=True)

        lbl_title = tk.Label(frame, text="", fg="#e2f1ff", bg="#0b192c", font=("Segoe UI", 13, "bold"))
        lbl_title.pack(anchor="w")
        lbl_sub = tk.Label(frame, text="", fg="#a8c4df", bg="#0b192c", font=("Segoe UI", 10))
        lbl_sub.pack(anchor="w")

        root.update_idletasks()
        hwnd = int(root.winfo_id())
        self._apply_win32_flags(hwnd, bool(self.config.get("hide_from_obs")))

        hide_after_id: Optional[str] = None

        def position_window(pos: str) -> None:
            root.update_idletasks()
            sw = root.winfo_screenwidth()
            sh = root.winfo_screenheight()
            ww = max(340, root.winfo_reqwidth())
            wh = max(62, root.winfo_reqheight())
            if pos == "top-right":
                x, y = sw - ww - 28, 36
            elif pos == "bottom-center":
                x, y = (sw - ww) // 2, sh - wh - 72
            else:
                x, y = (sw - ww) // 2, 34
            root.geometry(f"{ww}x{wh}+{x}+{y}")

        def poll() -> None:
            nonlocal hide_after_id
            try:
                while True:
                    msg = self._queue.get_nowait()
                    cfg = msg.get("cfg") or self.config
                    self._apply_win32_flags(hwnd, bool(cfg.get("hide_from_obs")))
                    root.attributes("-alpha", max(0.35, min(1.0, float(cfg.get("opacity", 0.9)))))
                    if msg.get("cmd") == "show":
                        bg, border, fg = TONE_COLORS.get(msg.get("tone", "info"), TONE_COLORS["info"])
                        tf, sf, px, py = SIZE_FONTS.get(str(cfg.get("size", "medium")), SIZE_FONTS["medium"])
                        frame.configure(bg=bg, highlightbackground=border, padx=px, pady=py)
                        lbl_title.configure(text=msg.get("title", ""), bg=bg, fg=fg, font=("Segoe UI", tf, "bold"))
                        lbl_sub.configure(text=msg.get("subtitle", ""), bg=bg, fg=fg, font=("Segoe UI", sf))
                        position_window(str(cfg.get("position", "top-center")))
                        root.deiconify()
                        if hide_after_id:
                            try:
                                root.after_cancel(hide_after_id)
                            except Exception:
                                pass
                        hide_after_id = root.after(int(msg.get("duration_ms", 4200)), root.withdraw)
            except queue.Empty:
                pass
            if self._running:
                root.after(120, poll)
            else:
                root.destroy()

        root.after(120, poll)
        try:
            root.mainloop()
        except Exception:
            pass
