r"""
Citizen Buddy Lossless 4K PNG Photo Studio (ReShade Screenshot Replacement).

Captures full native resolution (DPI-aware, e.g. 3840x2160) raw BGRA frames
and encodes 100% lossless RGB PNGs directly to your chosen folder (default:
Pictures\Citizen Buddy Shots\) using Python's stdlib zlib/struct.
Also supports an optional Windows kernel PrtSc hotkey so pressing PrtSc in-game
automatically snaps a lossless PNG.
"""
from __future__ import annotations

import ctypes
import os
import re
import struct
import subprocess
import sys
import threading
import time
import zlib
from ctypes import wintypes
from datetime import datetime
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional

OVERLAY_DIR = Path(__file__).resolve().parent / "mining_overlay"
if str(OVERLAY_DIR) not in sys.path:
    sys.path.insert(0, str(OVERLAY_DIR))

try:
    from capture import grab_bgra

    CAPTURE_AVAILABLE = True
except Exception:
    CAPTURE_AVAILABLE = False

user32 = ctypes.windll.user32
WM_HOTKEY = 0x0312
VK_SNAPSHOT = 0x2C  # Print Screen
MOD_NOREPEAT = 0x4000


def _default_shots_dir() -> Path:
    pics = Path.home() / "Pictures" / "Citizen Buddy Shots"
    pics.mkdir(parents=True, exist_ok=True)
    return pics


def browse_folder_dialog(initial_dir: str = "") -> Optional[str]:
    """Open the native Windows FolderBrowserDialog and return the chosen path (or None)."""
    init_escaped = str(initial_dir or _default_shots_dir()).replace("'", "''")
    ps = (
        "Add-Type -AssemblyName System.Windows.Forms; "
        "$d = New-Object System.Windows.Forms.FolderBrowserDialog; "
        "$d.Description = 'Choose where Citizen Buddy saves lossless PNG screenshots'; "
        f"$d.SelectedPath = '{init_escaped}'; "
        "$d.ShowNewFolderButton = $true; "
        "if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $d.SelectedPath }"
    )
    try:
        res = subprocess.run(
            ["powershell", "-NoProfile", "-STA", "-Command", ps],
            capture_output=True,
            text=True,
            timeout=120,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        chosen = (res.stdout or "").strip()
        return chosen if chosen else None
    except Exception:
        return None


def _enable_dpi() -> None:
    try:
        user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
    except Exception:
        pass


def _primary_rect() -> tuple[int, int, int, int]:
    _enable_dpi()
    w = int(user32.GetSystemMetrics(0)) or 1920
    h = int(user32.GetSystemMetrics(1)) or 1080
    return (0, 0, w, h)


def _encode_bgra_to_lossless_png(bgra: bytes, width: int, height: int) -> bytes:
    """Fast lossless RGB PNG encoder from Windows BGRA buffer (level 3 zlib for ~0.25s 4K speed)."""
    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    # Convert BGRA -> RGB scanlines with filter byte 0 using fast slicing
    mv = memoryview(bgra)
    stride_in = width * 4
    rgb_buf = bytearray(height * (1 + width * 3))
    out_stride = 1 + width * 3

    for y in range(height):
        row_in = mv[y * stride_in : (y + 1) * stride_in]
        out_base = y * out_stride
        rgb_buf[out_base] = 0  # PNG filter type: None
        dst = out_base + 1
        # Slice B, G, R channels directly in C-speed bytearray slice assignment
        rgb_buf[dst : dst + width * 3 : 3] = row_in[2::4]  # R
        rgb_buf[dst + 1 : dst + width * 3 : 3] = row_in[1::4]  # G
        rgb_buf[dst + 2 : dst + width * 3 : 3] = row_in[0::4]  # B

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)  # 8-bit truecolor RGB
    idat = zlib.compress(bytes(rgb_buf), level=3)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


def _safe_tag(text: str) -> str:
    clean = re.sub(r"[^A-Za-z0-9_\-]+", "_", (text or "").strip()).strip("_")
    return clean[:28]


class PhotoStudio:
    def __init__(
        self,
        get_context_tag: Optional[Callable[[], str]] = None,
        folder: str = "",
        prefix: str = "",
    ) -> None:
        self._get_context_tag = get_context_tag
        self._lock = threading.Lock()
        self.custom_folder: str = (folder or "").strip()
        self.filename_prefix: str = (prefix or "").strip()
        self.prtsc_enabled: bool = False
        self.last_capture: Optional[Dict[str, Any]] = None
        self._stop = threading.Event()
        self._thread: Optional[threading.Thread] = None

    def get_shots_dir(self) -> Path:
        with self._lock:
            cf = self.custom_folder
        if cf:
            try:
                p = Path(cf).expanduser()
                p.mkdir(parents=True, exist_ok=True)
                return p
            except OSError:
                pass
        return _default_shots_dir()

    def configure(self, folder: Optional[str] = None, prefix: Optional[str] = None) -> Dict[str, Any]:
        with self._lock:
            if folder is not None:
                self.custom_folder = folder.strip()
            if prefix is not None:
                self.filename_prefix = prefix.strip()
        # Ensure directory exists
        self.get_shots_dir()
        return self.snapshot()

    def start_background(self) -> None:
        if self._thread is not None:
            return
        self._thread = threading.Thread(target=self._hotkey_loop, name="cb-prtsc-hook", daemon=True)
        self._thread.start()

    def stop_background(self) -> None:
        self._stop.set()

    def set_prtsc_enabled(self, enabled: bool) -> Dict[str, Any]:
        with self._lock:
            self.prtsc_enabled = bool(enabled)
        return self.snapshot()

    def capture_lossless_png(self, tag: str = "") -> Dict[str, Any]:
        if not CAPTURE_AVAILABLE:
            return {"ok": False, "error": "Screen capture module unavailable"}
        t0 = time.time()
        mx, my, mw, mh = _primary_rect()
        bgra = grab_bgra(mx, my, mw, mh)
        png_bytes = _encode_bgra_to_lossless_png(bgra, mw, mh)

        ctx = _safe_tag(tag or (self._get_context_tag() if self._get_context_tag else ""))
        with self._lock:
            pref = _safe_tag(self.filename_prefix)
        ts = datetime.now().strftime("%Y-%m-%d_%H-%M-%S")
        name_parts = [p for p in (pref, ts, ctx) if p]
        fname = "_".join(name_parts) + ".png"
        out_path = self.get_shots_dir() / fname
        out_path.write_bytes(png_bytes)

        elapsed_ms = int((time.time() - t0) * 1000)
        info = {
            "ok": True,
            "filename": fname,
            "path": str(out_path),
            "width": mw,
            "height": mh,
            "size_mb": round(len(png_bytes) / (1024 * 1024), 2),
            "elapsed_ms": elapsed_ms,
            "url": f"/api/photo/file/{fname}",
            "message": f"Saved lossless {mw}x{mh} PNG ({round(len(png_bytes)/(1024*1024), 2)} MB)",
        }
        with self._lock:
            self.last_capture = info
        return info

    def list_recent(self, limit: int = 12) -> List[Dict[str, Any]]:
        d = self.get_shots_dir()
        files = sorted(d.glob("*.png"), key=lambda p: p.stat().st_mtime, reverse=True)[:limit]
        out: List[Dict[str, Any]] = []
        for p in files:
            try:
                st = p.stat()
                out.append(
                    {
                        "filename": p.name,
                        "size_mb": round(st.st_size / (1024 * 1024), 2),
                        "time": datetime.fromtimestamp(st.st_mtime).strftime("%Y-%m-%d %H:%M"),
                        "url": f"/api/photo/file/{p.name}",
                    }
                )
            except OSError:
                pass
        return out

    def get_file_path(self, filename: str) -> Optional[Path]:
        safe = Path(filename).name
        d = self.get_shots_dir().resolve()
        p = (d / safe).resolve()
        if str(p).startswith(str(d)) and p.is_file():
            return p
        return None

    def open_folder(self) -> Dict[str, Any]:
        d = self.get_shots_dir()
        try:
            subprocess.Popen(["explorer.exe", str(d)])
            return {"ok": True, "path": str(d), "message": f"Opened {d}"}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    def _hotkey_loop(self) -> None:
        HK_PRTSC = 701
        registered = False
        msg = wintypes.MSG()
        while not self._stop.is_set():
            with self._lock:
                want = self.prtsc_enabled
            if want and not registered:
                registered = bool(user32.RegisterHotKey(None, HK_PRTSC, MOD_NOREPEAT, VK_SNAPSHOT))
            elif not want and registered:
                user32.UnregisterHotKey(None, HK_PRTSC)
                registered = False

            if registered:
                while user32.PeekMessageW(ctypes.byref(msg), None, 0, 0, 1):
                    if msg.message == WM_HOTKEY and int(msg.wParam) == HK_PRTSC:
                        try:
                            self.capture_lossless_png()
                        except Exception:
                            pass
                    user32.TranslateMessage(ctypes.byref(msg))
                    user32.DispatchMessageW(ctypes.byref(msg))
            time.sleep(0.05)

        if registered:
            user32.UnregisterHotKey(None, HK_PRTSC)

    def snapshot(self) -> Dict[str, Any]:
        folder_str = str(self.get_shots_dir())
        with self._lock:
            return {
                "capture_available": CAPTURE_AVAILABLE,
                "prtsc_enabled": self.prtsc_enabled,
                "folder": folder_str,
                "prefix": self.filename_prefix,
                "last_capture": self.last_capture,
            }
