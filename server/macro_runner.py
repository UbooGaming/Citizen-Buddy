"""
Citizen Buddy — Background Toggle Macro Runner (AFK Anti-Kick, Spam [, Auto-Run, Auto-Sprint).
Uses Star Citizen's DirectInput scan codes and cleanly releases any held keys on stop/shutdown.
"""
from __future__ import annotations

import threading
import time
from typing import Any, Dict

from .keybind_sender import (
    SCAN_CODES,
    _find_sc_hwnd,
    _focus_sc_window,
    _send_scan,
    controls_need_admin,
    send_keybind,
)


class MacroRunner:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        self.afk_on: bool = False
        self.spam_accept_on: bool = False
        self.auto_run_on: bool = False
        self.auto_sprint_on: bool = False
        self._last_afk_ts: float = 0.0
        self._last_spam_ts: float = 0.0
        self._held_keys: set[str] = set()

    def start_background(self) -> None:
        if self._thread is not None:
            return
        self._thread = threading.Thread(target=self._loop, name="cb-macro-runner", daemon=True)
        self._thread.start()

    def stop_background(self) -> None:
        self._stop.set()
        self.stop_all()

    def _release_key(self, key_name: str) -> None:
        if key_name in self._held_keys and key_name in SCAN_CODES:
            scan, ext = SCAN_CODES[key_name]
            _send_scan(scan, ext, keyup=True)
            self._held_keys.discard(key_name)

    def _hold_key(self, key_name: str) -> None:
        if key_name in SCAN_CODES:
            scan, ext = SCAN_CODES[key_name]
            _send_scan(scan, ext, keyup=False)
            self._held_keys.add(key_name)

    def _release_all_held(self) -> None:
        for k in list(self._held_keys):
            self._release_key(k)

    def toggle(self, macro_id: str, enabled: bool | None = None) -> Dict[str, Any]:
        if controls_need_admin():
            return {
                "ok": False,
                "needs_admin": True,
                "error": "Star Citizen is running as Administrator — click '🛡 Enable Controls' in the top bar on your PC first.",
                "macros": self.snapshot(),
            }
        sc_hwnd = _find_sc_hwnd()
        if not sc_hwnd and enabled is not False:
            return {"ok": False, "error": "Star Citizen window is not running", "macros": self.snapshot()}

        with self._lock:
            if macro_id == "afk":
                self.afk_on = (not self.afk_on) if enabled is None else bool(enabled)
                self._last_afk_ts = 0.0
                msg = f"AFK Anti-Kick {'ON (wiggles every 45s)' if self.afk_on else 'OFF'}"
            elif macro_id == "spam_accept":
                self.spam_accept_on = (not self.spam_accept_on) if enabled is None else bool(enabled)
                self._last_spam_ts = 0.0
                msg = f"Spam [ (Auto-Accept) {'ON' if self.spam_accept_on else 'OFF'}"
            elif macro_id == "auto_run":
                next_val = (not self.auto_run_on) if enabled is None else bool(enabled)
                self.auto_sprint_on = False
                self._release_all_held()
                self.auto_run_on = next_val
                if self.auto_run_on and sc_hwnd:
                    _focus_sc_window(sc_hwnd)
                    self._hold_key("w")
                msg = f"Auto-Run (Hold W) {'ON' if self.auto_run_on else 'OFF'}"
            elif macro_id == "auto_sprint":
                next_val = (not self.auto_sprint_on) if enabled is None else bool(enabled)
                self.auto_run_on = False
                self._release_all_held()
                self.auto_sprint_on = next_val
                if self.auto_sprint_on and sc_hwnd:
                    _focus_sc_window(sc_hwnd)
                    self._hold_key("lshift")
                    time.sleep(0.02)
                    self._hold_key("w")
                msg = f"Auto-Sprint (Hold W + Shift) {'ON' if self.auto_sprint_on else 'OFF'}"
            else:
                return {"ok": False, "error": f"Unknown macro '{macro_id}'", "macros": self.snapshot()}

        return {"ok": True, "message": msg, "macros": self.snapshot()}

    def stop_all(self) -> Dict[str, Any]:
        with self._lock:
            self.afk_on = False
            self.spam_accept_on = False
            self.auto_run_on = False
            self.auto_sprint_on = False
            self._release_all_held()
        return {"ok": True, "message": "All active macros stopped", "macros": self.snapshot()}

    def _loop(self) -> None:
        while not self._stop.is_set():
            now = time.time()
            with self._lock:
                do_afk = self.afk_on and (now - self._last_afk_ts >= 45.0)
                do_spam = self.spam_accept_on and (now - self._last_spam_ts >= 1.2)
                any_hold = self.auto_run_on or self.auto_sprint_on

            if any_hold and not _find_sc_hwnd():
                self.stop_all()

            if do_afk:
                if _find_sc_hwnd() and not controls_need_admin():
                    send_keybind("a", focus_game=False, hold_ms=90)
                    time.sleep(0.15)
                    send_keybind("d", focus_game=False, hold_ms=90)
                with self._lock:
                    self._last_afk_ts = time.time()

            if do_spam:
                if _find_sc_hwnd() and not controls_need_admin():
                    send_keybind("[", focus_game=False, hold_ms=65)
                with self._lock:
                    self._last_spam_ts = time.time()

            time.sleep(0.15)

    def snapshot(self) -> Dict[str, Any]:
        with self._lock:
            return {
                "afk": self.afk_on,
                "spam_accept": self.spam_accept_on,
                "auto_run": self.auto_run_on,
                "auto_sprint": self.auto_sprint_on,
                "any_active": self.afk_on or self.spam_accept_on or self.auto_run_on or self.auto_sprint_on,
            }
