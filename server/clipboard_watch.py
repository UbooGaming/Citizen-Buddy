"""
Optional silent /showlocation clipboard watcher.

Read-only: polls the Windows clipboard sequence number and parses Star Citizen
coordinate text the player already copied. Never sends chat, never hooks the
game, and stays off unless the user enables it in Settings.
"""
from __future__ import annotations

import re
import threading
import time
from typing import Any, Callable, Dict, Optional

SHOWLOC_RE = re.compile(
    r"x\s*:\s*([-+]?\d+(?:\.\d+)?)\s*,?\s*y\s*:\s*([-+]?\d+(?:\.\d+)?)\s*,?\s*z\s*:\s*([-+]?\d+(?:\.\d+)?)",
    re.IGNORECASE,
)


def parse_showlocation(text: str) -> Optional[Dict[str, float]]:
    m = SHOWLOC_RE.search(text or "")
    if not m:
        return None
    try:
        return {
            "x": round(float(m.group(1)), 2),
            "y": round(float(m.group(2)), 2),
            "z": round(float(m.group(3)), 2),
        }
    except ValueError:
        return None


class ClipboardShowlocationWatcher:
    def __init__(
        self,
        read_seq: Callable[[], int],
        read_text: Callable[[], str],
        get_location: Callable[[], str],
    ) -> None:
        self._read_seq = read_seq
        self._read_text = read_text
        self._get_location = get_location
        self._lock = threading.Lock()
        self._stop = threading.Event()
        self._thread: Optional[threading.Thread] = None
        self.enabled = False
        self.last_fix: Dict[str, Any] = {}
        self._last_seq = 0

    def start_background(self) -> None:
        if self._thread is not None:
            return
        self._thread = threading.Thread(target=self._loop, name="cb-clipboard-watch", daemon=True)
        self._thread.start()

    def stop_background(self) -> None:
        self._stop.set()

    def set_enabled(self, enabled: bool) -> None:
        with self._lock:
            self.enabled = bool(enabled)
            if self.enabled:
                self._last_seq = int(self._read_seq() or 0)

    def snapshot(self) -> Dict[str, Any]:
        with self._lock:
            return {
                "enabled": self.enabled,
                "fix": dict(self.last_fix) if self.last_fix else None,
            }

    def ingest_text(self, text: str, source: str = "clipboard") -> Optional[Dict[str, Any]]:
        parsed = parse_showlocation(text)
        if not parsed:
            return None
        loc = ""
        try:
            loc = str(self._get_location() or "")
        except Exception:
            loc = ""
        fix = {
            **parsed,
            "location": loc[:80],
            "source": source,
            "ts": time.time(),
        }
        with self._lock:
            self.last_fix = fix
        return fix

    def _loop(self) -> None:
        while not self._stop.is_set():
            with self._lock:
                on = self.enabled
            if not on:
                time.sleep(0.4)
                continue
            try:
                seq = int(self._read_seq() or 0)
                if seq and seq != self._last_seq:
                    self._last_seq = seq
                    text = self._read_text() or ""
                    self.ingest_text(text, source="clipboard")
            except Exception:
                pass
            time.sleep(0.35)
