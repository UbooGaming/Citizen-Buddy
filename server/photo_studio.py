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


_FONT_5X7: Dict[str, List[str]] = {
    "A": ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
    "B": ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
    "C": ["01111", "10000", "10000", "10000", "10000", "10000", "01111"],
    "D": ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
    "E": ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
    "F": ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
    "G": ["01111", "10000", "10000", "10111", "10001", "10001", "01110"],
    "H": ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
    "I": ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
    "J": ["00111", "00010", "00010", "00010", "10010", "10010", "01100"],
    "K": ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
    "L": ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
    "M": ["10001", "11011", "10101", "10001", "10001", "10001", "10001"],
    "N": ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
    "O": ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
    "P": ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
    "Q": ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
    "R": ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
    "S": ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
    "T": ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
    "U": ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
    "V": ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
    "W": ["10001", "10001", "10001", "10001", "10101", "11011", "10001"],
    "X": ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
    "Y": ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
    "Z": ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
    "0": ["01110", "10011", "10101", "10101", "11001", "10001", "01110"],
    "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
    "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
    "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
    "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
    "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
    "6": ["01110", "10000", "11110", "10001", "10001", "10001", "01110"],
    "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
    "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
    "9": ["01110", "10001", "10001", "01111", "00001", "00001", "01110"],
    "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
    ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
    ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
    "/": ["00001", "00010", "00100", "00100", "01000", "10000", "00000"],
    "|": ["00100", "00100", "00100", "00100", "00100", "00100", "00100"],
    " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
}


def _stamp_corner_watermark(rgb_buf: bytearray, width: int, height: int, text: str) -> None:
    """Stamp a crisp, subtle bottom-right badge directly onto the lossless RGB scanlines."""
    clean = "".join(ch if ch in _FONT_5X7 else " " for ch in (text or "").upper()).strip()
    if not clean or width < 320 or height < 180:
        return
    scale = 3 if width >= 2560 else 2
    char_w = 6 * scale
    text_w = len(clean) * char_w - scale
    text_h = 7 * scale
    pad_x = 12 * scale // 2
    pad_y = 8 * scale // 2
    box_w = text_w + pad_x * 2
    box_h = text_h + pad_y * 2
    margin = 20 * scale // 2
    x0 = max(0, width - box_w - margin)
    y0 = max(0, height - box_h - margin)
    out_stride = 1 + width * 3

    # Dark translucent backdrop pill (55% darken) + subtle orange left accent stripe
    for y in range(y0, min(height, y0 + box_h)):
        row_base = y * out_stride + 1
        for x in range(x0, min(width, x0 + box_w)):
            idx = row_base + x * 3
            if x < x0 + scale * 2:
                rgb_buf[idx] = 255
                rgb_buf[idx + 1] = 132
                rgb_buf[idx + 2] = 38
            else:
                rgb_buf[idx] = (rgb_buf[idx] * 45) // 100
                rgb_buf[idx + 1] = (rgb_buf[idx + 1] * 48) // 100
                rgb_buf[idx + 2] = (rgb_buf[idx + 2] * 55) // 100

    # Crisp white bitmap text
    tx = x0 + pad_x
    ty = y0 + pad_y
    for ch in clean:
        glyph = _FONT_5X7.get(ch, _FONT_5X7[" "])
        for gy, row in enumerate(glyph):
            for gx, bit in enumerate(row):
                if bit != "1":
                    continue
                for sy in range(scale):
                    py = ty + gy * scale + sy
                    if py >= height:
                        continue
                    row_base = py * out_stride + 1
                    for sx in range(scale):
                        px = tx + gx * scale + sx
                        if px >= width:
                            continue
                        idx = row_base + px * 3
                        rgb_buf[idx] = 242
                        rgb_buf[idx + 1] = 247
                        rgb_buf[idx + 2] = 255
        tx += char_w


def _encode_bgra_to_lossless_png(bgra: bytes, width: int, height: int, watermark_text: str = "") -> bytes:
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

    if watermark_text:
        _stamp_corner_watermark(rgb_buf, width, height, watermark_text)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)  # 8-bit truecolor RGB
    idat = zlib.compress(bytes(rgb_buf), level=3)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


def _safe_tag(text: str) -> str:
    clean = re.sub(r"[^A-Za-z0-9_\-]+", "_", (text or "").strip()).strip("_")
    return clean[:28]


VK_MAP: Dict[str, int] = {
    "prtsc": 0x2C, "printscreen": 0x2C, "snapshot": 0x2C,
    "insert": 0x2D, "delete": 0x2E, "home": 0x24, "end": 0x23,
    "scrolllock": 0x91, "pause": 0x13,
    "f1": 0x70, "f2": 0x71, "f3": 0x72, "f4": 0x73, "f5": 0x74, "f6": 0x75,
    "f7": 0x76, "f8": 0x77, "f9": 0x78, "f10": 0x79, "f11": 0x7A, "f12": 0x7B,
    "num0": 0x60, "num1": 0x61, "num2": 0x62, "num3": 0x63, "num4": 0x64,
    "num5": 0x65, "num6": 0x66, "num7": 0x67, "num8": 0x68, "num9": 0x69,
    "num*": 0x6A, "num+": 0x6B, "num-": 0x6D, "num/": 0x6F,
    "alt": 0x12, "lalt": 0xA4, "ralt": 0xA5,
    "ctrl": 0x11, "lctrl": 0xA2, "rctrl": 0xA3,
    "shift": 0x10, "lshift": 0xA0, "rshift": 0xA1,
}
for _c in "abcdefghijklmnopqrstuvwxyz":
    VK_MAP[_c] = ord(_c.upper())
for _d in "0123456789":
    VK_MAP[_d] = ord(_d)


def _parse_vk_combo(combo: str) -> List[int]:
    parts = [p.strip().lower() for p in str(combo or "prtsc").split("+") if p.strip()]
    vks = [VK_MAP[p] for p in parts if p in VK_MAP]
    return vks or [VK_SNAPSHOT]


class PhotoStudio:
    def __init__(
        self,
        get_context_tag: Optional[Callable[[], str]] = None,
        folder: str = "",
        prefix: str = "",
        hotkey: str = "PRTSC",
        watermark_enabled: bool = False,
        watermark_text: str = "",
    ) -> None:
        self._get_context_tag = get_context_tag
        self._lock = threading.Lock()
        self.custom_folder: str = (folder or "").strip()
        self.filename_prefix: str = (prefix or "").strip()
        self.capture_hotkey: str = (hotkey or "PRTSC").strip().upper()
        self.watermark_enabled: bool = bool(watermark_enabled)
        self.watermark_text: str = (watermark_text or "").strip()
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

    def configure(
        self,
        folder: Optional[str] = None,
        prefix: Optional[str] = None,
        hotkey: Optional[str] = None,
        watermark_enabled: Optional[bool] = None,
        watermark_text: Optional[str] = None,
    ) -> Dict[str, Any]:
        with self._lock:
            if folder is not None:
                self.custom_folder = folder.strip()
            if prefix is not None:
                self.filename_prefix = prefix.strip()
            if hotkey is not None and hotkey.strip():
                self.capture_hotkey = hotkey.strip().upper()[:24]
            if watermark_enabled is not None:
                self.watermark_enabled = bool(watermark_enabled)
            if watermark_text is not None:
                self.watermark_text = watermark_text.strip()[:48]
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
        ctx = _safe_tag(tag or (self._get_context_tag() if self._get_context_tag else ""))
        with self._lock:
            pref = _safe_tag(self.filename_prefix)
            wm_on = self.watermark_enabled
            wm_txt = self.watermark_text
        wm_stamp = ""
        if wm_on:
            parts = [p for p in (wm_txt or "CITIZEN BUDDY", ctx.replace("_", " "), datetime.now().strftime("%Y-%m-%d")) if p]
            wm_stamp = " | ".join(parts)
        png_bytes = _encode_bgra_to_lossless_png(bgra, mw, mh, watermark_text=wm_stamp)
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
        """Poll chosen capture hotkey via GetAsyncKeyState (works even if Windows Snipping Tool or SC reserves PrtSc)."""
        was_down = False
        last_fire = 0.0
        while not self._stop.is_set():
            with self._lock:
                want = self.prtsc_enabled
                combo = self.capture_hotkey
            if want:
                vks = _parse_vk_combo(combo)
                all_down = all((user32.GetAsyncKeyState(vk) & 0x8000) != 0 for vk in vks)
                now = time.time()
                if all_down and not was_down and (now - last_fire >= 0.7):
                    last_fire = now
                    try:
                        self.capture_lossless_png()
                    except Exception:
                        pass
                was_down = all_down
            else:
                was_down = False
            time.sleep(0.03)

    def snapshot(self) -> Dict[str, Any]:
        folder_str = str(self.get_shots_dir())
        with self._lock:
            return {
                "capture_available": CAPTURE_AVAILABLE,
                "prtsc_enabled": self.prtsc_enabled,
                "hotkey": self.capture_hotkey,
                "folder": folder_str,
                "prefix": self.filename_prefix,
                "watermark_enabled": self.watermark_enabled,
                "watermark_text": self.watermark_text,
                "last_capture": self.last_capture,
            }
