"""Always-on-top Star Citizen mining overlay.

The window covers the monitor, but only the signature tags and the left menu
are visible. Everything else is clipped away so the game shows through.
Star Citizen has to be borderless or windowed.
"""

import ctypes
import json
import os
import sys
import threading
import time
from ctypes import wintypes
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

from chime import ScanChime
from hud import Hud, load_mining
from reader import SignatureReader

APP_NAME = "Uboo's Mining Overlay"
APP_VERSION = "1.0.1"

if getattr(sys, "frozen", False):
    # A windowed exe has no console. print() would crash on a closed stdout.
    sys.stdout = open(os.devnull, "w", encoding="utf-8")
    sys.stderr = sys.stdout
    ROOT = Path(getattr(sys, "_MEIPASS"))
else:
    ROOT = Path(__file__).resolve().parent
WEB = ROOT / "web"
APP_DIR = Path(os.environ["APPDATA"]) / "SCMiningOverlay"
SETTINGS_PATH = APP_DIR / "settings.json"
PROFILE = APP_DIR / "edge-profile"

user32 = ctypes.windll.user32
gdi32 = ctypes.windll.gdi32

GWL_STYLE = -16
GWL_EXSTYLE = -20
WS_CAPTION = 0x00C00000
WS_THICKFRAME = 0x00040000
WS_SYSMENU = 0x00080000
WS_MINIMIZEBOX = 0x00020000
WS_MAXIMIZEBOX = 0x00010000
WS_POPUP = 0x80000000
WS_EX_LAYERED = 0x00080000
WS_EX_TRANSPARENT = 0x00000020
WS_EX_TOOLWINDOW = 0x00000080
WS_EX_APPWINDOW = 0x00040000
HWND_TOPMOST = -1
SWP_NOSIZE = 0x0001
SWP_NOMOVE = 0x0002
SWP_NOZORDER = 0x0004
SWP_FRAMECHANGED = 0x0020
SWP_NOACTIVATE = 0x0010
DWMWA_USE_IMMERSIVE_DARK_MODE = 20
DWMWA_WINDOW_CORNER_PREFERENCE = 33
DWMWA_BORDER_COLOR = 34
DWMWA_CAPTION_COLOR = 35
DWMWA_TEXT_COLOR = 36
DWMWCP_ROUND = 2
SW_HIDE = 0
SW_SHOWNOACTIVATE = 4
WM_HOTKEY = 0x0312
MOD_ALT = 0x0001
MOD_CONTROL = 0x0002
MOD_SHIFT = 0x0004
MOD_NOREPEAT = 0x4000
RGN_OR = 2
DEFAULT_MENU_KEY = {"ctrl": True, "shift": True, "alt": False, "vk": 0x4D, "label": "M"}
DEFAULT_PRESET_KEY = {"ctrl": True, "shift": True, "alt": False, "vk": 0x50, "label": "P"}

user32.GetWindowLongPtrW.restype = ctypes.c_ssize_t
user32.GetWindowLongPtrW.argtypes = [wintypes.HWND, ctypes.c_int]
user32.SetWindowLongPtrW.restype = ctypes.c_ssize_t
user32.SetWindowLongPtrW.argtypes = [wintypes.HWND, ctypes.c_int, ctypes.c_ssize_t]
user32.SetWindowPos.argtypes = [
    wintypes.HWND, wintypes.HWND, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_uint,
]
user32.IsWindow.argtypes = [wintypes.HWND]
user32.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
user32.SetForegroundWindow.argtypes = [wintypes.HWND]
user32.SetWindowRgn.argtypes = [wintypes.HWND, ctypes.c_void_p, wintypes.BOOL]
user32.SetWindowRgn.restype = wintypes.BOOL
gdi32.CreateRoundRectRgn.restype = ctypes.c_void_p
gdi32.CreateRoundRectRgn.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int]
gdi32.CreateRectRgn.restype = ctypes.c_void_p
gdi32.CreateRectRgn.argtypes = [ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int]
gdi32.CombineRgn.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_int]
gdi32.DeleteObject.argtypes = [ctypes.c_void_p]

dwmapi = ctypes.windll.dwmapi
dwmapi.DwmSetWindowAttribute.argtypes = [wintypes.HWND, wintypes.DWORD, ctypes.c_void_p, wintypes.DWORD]
dwmapi.DwmSetWindowAttribute.restype = ctypes.c_long


def colorref(red, green, blue):
    return (blue << 16) | (green << 8) | red


# Menu tokens from styles.css: navy #0c1430, text #f7f8fc, --line over that navy.
MENU_CAPTION = colorref(0x0C, 0x14, 0x30)
MENU_CAPTION_TEXT = colorref(0xF7, 0xF8, 0xFC)
MENU_BORDER = colorref(0x68, 0x41, 0x2E)


class POINT(ctypes.Structure):
    _fields_ = [("x", ctypes.c_long), ("y", ctypes.c_long)]


class MONITORINFOEXW(ctypes.Structure):
    _fields_ = [
        ("cbSize", wintypes.DWORD),
        ("rcMonitor", wintypes.RECT),
        ("rcWork", wintypes.RECT),
        ("dwFlags", wintypes.DWORD),
        ("szDevice", wintypes.WCHAR * 32),
    ]


MONITORINFOF_PRIMARY = 1
MonitorEnumProc = ctypes.WINFUNCTYPE(
    wintypes.BOOL,
    ctypes.c_void_p,
    wintypes.HDC,
    ctypes.POINTER(wintypes.RECT),
    wintypes.LPARAM,
)

user32.GetCursorPos.argtypes = [ctypes.POINTER(POINT)]
user32.GetCursorPos.restype = wintypes.BOOL
user32.EnumDisplayMonitors.argtypes = [wintypes.HDC, ctypes.c_void_p, MonitorEnumProc, wintypes.LPARAM]
user32.EnumDisplayMonitors.restype = wintypes.BOOL
user32.GetMonitorInfoW.argtypes = [ctypes.c_void_p, ctypes.c_void_p]
user32.GetMonitorInfoW.restype = wintypes.BOOL
user32.MonitorFromWindow.argtypes = [wintypes.HWND, wintypes.DWORD]
user32.MonitorFromWindow.restype = ctypes.c_void_p
user32.GetWindowRect.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.RECT)]
user32.GetWindowRect.restype = wintypes.BOOL
user32.IsWindowVisible.argtypes = [wintypes.HWND]
user32.IsWindowVisible.restype = wintypes.BOOL
try:
    ctypes.windll.shcore.GetDpiForMonitor.argtypes = [
        ctypes.c_void_p, ctypes.c_int, ctypes.POINTER(ctypes.c_uint), ctypes.POINTER(ctypes.c_uint),
    ]
    ctypes.windll.shcore.GetDpiForMonitor.restype = ctypes.c_long
except Exception:
    pass


def normalize_key(raw, fallback=None):
    fallback = dict(fallback or DEFAULT_MENU_KEY)
    if not isinstance(raw, dict):
        return fallback
    try:
        vk = int(raw.get("vk") or 0)
    except (TypeError, ValueError):
        return fallback
    ctrl = bool(raw.get("ctrl"))
    shift = bool(raw.get("shift"))
    alt = bool(raw.get("alt"))
    if vk < 8 or vk > 255 or not (ctrl or shift or alt):
        return fallback
    label = str(raw.get("label") or fallback["label"])[:16]
    return {"ctrl": ctrl, "shift": shift, "alt": alt, "vk": vk, "label": label}


def cycle_preset_patch(settings):
    """Return the settings written when the hunt key advances one saved hunt."""
    if not isinstance(settings, dict):
        return None
    raw = settings.get("presets")
    if not isinstance(raw, list):
        return None
    presets = [
        item for item in raw
        if isinstance(item, dict) and item.get("id") and isinstance(item.get("selected"), dict)
    ]
    if not presets:
        return None
    current = settings.get("activePreset")
    index = 0
    for i, item in enumerate(presets):
        if item.get("id") == current:
            index = (i + 1) % len(presets)
            break
    chosen = presets[index]
    selected = chosen["selected"]
    method = chosen.get("method") if chosen.get("method") in ("ship", "roc", "fps") else "ship"
    try:
        band = int(chosen.get("haloBand") or 5)
    except (TypeError, ValueError):
        band = 5
    return {
        "system": chosen.get("system") or "stanton",
        "place": chosen.get("place") or "any",
        "method": method,
        "selected": {
            "ship": [str(item) for item in (selected.get("ship") or [])][:40],
            "roc": [str(item) for item in (selected.get("roc") or [])][:40],
            "fps": [str(item) for item in (selected.get("fps") or [])][:40],
        },
        "showRoute": bool(chosen.get("showRoute")),
        "haloFrom": chosen.get("haloFrom") or "HUR-L1",
        "haloTo": chosen.get("haloTo") or "ARC-L4",
        "haloBand": min(10, max(1, band)),
        "haloMode": "star" if chosen.get("haloMode") == "star" else "hud",
        "activePreset": chosen["id"],
    }


def hotkey_text(key):
    parts = []
    if key["ctrl"]:
        parts.append("Ctrl")
    if key["alt"]:
        parts.append("Alt")
    if key["shift"]:
        parts.append("Shift")
    parts.append(key["label"])
    return " + ".join(parts)


class Host:
    def __init__(self):
        self.hwnd = None
        self.hidden = False
        self.menu_open = False
        self.menu_key = dict(DEFAULT_MENU_KEY)
        self.preset_key = dict(DEFAULT_PRESET_KEY)
        self.preset_stamp = 0
        self.menu_hotkey_paused = False
        self.hotkey_reload = threading.Event()
        self.topmost = True
        self.monitor_id = "game"
        self.latched_monitor = ""
        self.game_monitor = ""
        self.lock = threading.Lock()
        self.stop = threading.Event()
        self._hidden_applied = False
        self._borderless = False
        self.hud_dirty = threading.Event()
        self.hud = None
        self.reader = SignatureReader()
        self.chime = ScanChime()

    def state(self):
        screens = monitor_state()
        with self.lock:
            screens.update({
                "menuOpen": self.menu_open,
                "hidden": self.hidden,
                "menuKey": self.menu_key,
                "presetStamp": self.preset_stamp,
            })
            return screens

    def apply(self):
        hwnd = self.hwnd
        if not hwnd or not user32.IsWindow(hwnd):
            return
        with self.lock:
            click = not self.menu_open
            hidden = self.hidden
            topmost = self.topmost
        style = user32.GetWindowLongPtrW(hwnd, GWL_EXSTYLE)
        # The menu is a normal window the size of the panel. Clicks outside it
        # hit the game because the window is not covering the screen.
        desired = style | WS_EX_TOOLWINDOW
        desired &= ~(WS_EX_APPWINDOW | WS_EX_LAYERED | WS_EX_TRANSPARENT)
        if desired != style:
            user32.SetWindowLongPtrW(hwnd, GWL_EXSTYLE, desired)
        place_menu(hwnd)
        show_menu = (not hidden) and (not click)
        if show_menu:
            if not user32.IsWindowVisible(hwnd):
                user32.ShowWindow(hwnd, SW_SHOWNOACTIVATE)
        elif user32.IsWindowVisible(hwnd):
            user32.ShowWindow(hwnd, SW_HIDE)
        if self.hud:
            self.hud.raise_top()
        if show_menu:
            user32.SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE)
        # Edge draws its own light caption again after the window is shown.
        strip_caption(hwnd)
        paint_menu_frame(hwnd)

    def set_menu(self, open_menu):
        with self.lock:
            self.menu_open = bool(open_menu)
        self.apply()
        self.hud_dirty.set()
        if self.menu_open and self.hwnd and user32.IsWindow(self.hwnd):
            focus_menu(self.hwnd)

    def toggle_menu(self):
        with self.lock:
            if self.hidden:
                self.hidden = False
                open_menu = True
            else:
                open_menu = not self.menu_open
        self.set_menu(open_menu)

    def toggle_hide(self):
        with self.lock:
            self.hidden = not self.hidden
        self.apply()
        self.hud_dirty.set()

    def cycle_preset(self):
        patch = cycle_preset_patch(load_settings())
        if not patch:
            return
        save_settings(patch)
        with self.lock:
            self.preset_stamp += 1
        self.hud_dirty.set()

    def update_from_settings(self, settings):
        if "menuKey" in settings:
            self.menu_key = normalize_key(settings["menuKey"])
            self.menu_hotkey_paused = False
            self.hotkey_reload.set()
        if "presetKey" in settings:
            self.preset_key = normalize_key(settings["presetKey"], DEFAULT_PRESET_KEY)
            self.menu_hotkey_paused = False
            self.hotkey_reload.set()
        moved = False
        if "monitor" in settings:
            wanted = clean_monitor_choice(settings.get("monitor"))
            if wanted != self.monitor_id:
                self.monitor_id = wanted
                if wanted != "game":
                    self.latched_monitor = wanted
                moved = True
        self.hud_dirty.set()
        if moved:
            self.apply()


HOST = Host()


def find_edge():
    candidates = [
        Path(os.environ.get("PROGRAMFILES(X86)", r"C:\Program Files (x86)")) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
        Path(os.environ.get("PROGRAMFILES", r"C:\Program Files")) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
    ]
    for path in candidates:
        if path.exists():
            return path
    return None


def find_window():
    found = []

    @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    def visit(hwnd, _lparam):
        length = user32.GetWindowTextLengthW(hwnd)
        if length <= 0:
            return True
        buffer = ctypes.create_unicode_buffer(length + 1)
        user32.GetWindowTextW(hwnd, buffer, length + 1)
        if buffer.value == APP_NAME:
            found.append(hwnd)
        return True

    user32.EnumWindows(visit, 0)
    return found[0] if found else None


def clean_monitor_id(raw):
    """A Windows device name such as \\\\.\\DISPLAY1."""
    if not isinstance(raw, str):
        return ""
    text = raw.strip()
    if len(text) < 4 or len(text) > 64 or not text.startswith("\\\\.\\"):
        return ""
    if any(ord(ch) < 32 for ch in text):
        return ""
    return text


def clean_monitor_choice(raw):
    """'game' follows Star Citizen. A device name pins one screen."""
    if isinstance(raw, str) and raw.strip().lower() == "game":
        return "game"
    return clean_monitor_id(raw) or "game"


def apply_saved_screen(settings):
    if not isinstance(settings, dict):
        return
    if "monitor" in settings:
        HOST.monitor_id = clean_monitor_choice(settings.get("monitor"))
    if "gameMonitor" in settings:
        HOST.game_monitor = clean_monitor_id(settings.get("gameMonitor"))


def _monitor_dpi(hmon):
    dpi_x = ctypes.c_uint()
    dpi_y = ctypes.c_uint()
    try:
        if ctypes.windll.shcore.GetDpiForMonitor(hmon, 0, ctypes.byref(dpi_x), ctypes.byref(dpi_y)) == 0:
            dpi = int(dpi_x.value)
            if 96 <= dpi <= 480:
                return dpi
    except Exception:
        pass
    return 96


def describe_monitors(monitors):
    """Name each screen by where it sits relative to the primary."""
    items = []
    seen = set()
    for item in monitors:
        try:
            width = int(item["width"])
            height = int(item["height"])
            x = int(item["x"])
            y = int(item["y"])
        except (KeyError, TypeError, ValueError):
            continue
        if width < 1 or height < 1:
            continue
        ident = clean_monitor_id(item.get("id"))
        if ident and ident in seen:
            continue
        if ident:
            seen.add(ident)
        try:
            dpi = int(item.get("dpi") or 96)
        except (TypeError, ValueError):
            dpi = 96
        items.append({
            "id": ident,
            "x": x,
            "y": y,
            "width": width,
            "height": height,
            "primary": bool(item.get("primary")),
            "dpi": min(480, max(96, dpi)),
        })
    if not items:
        return []
    primary = next((item for item in items if item["primary"]), items[0])
    pcx = primary["x"] + primary["width"] / 2
    pcy = primary["y"] + primary["height"] / 2
    for item in items:
        if item is primary:
            item["side"] = "Primary"
            continue
        dx = (item["x"] + item["width"] / 2) - pcx
        dy = (item["y"] + item["height"] / 2) - pcy
        if abs(dx) >= abs(dy):
            item["side"] = "Left" if dx < 0 else "Right"
        else:
            item["side"] = "Above" if dy < 0 else "Below"
    buckets = {}
    for item in items:
        buckets.setdefault(item["side"], []).append(item)
    for side, group in buckets.items():
        ordered = sorted(group, key=lambda item: (item["y"], item["x"], item["id"]))
        for index, item in enumerate(ordered, start=1):
            prefix = side if len(ordered) == 1 else f"{side} {index}"
            item["label"] = f"{prefix} · {item['width']}×{item['height']}"
    items.sort(key=lambda item: (0 if item is primary else 1, item["y"], item["x"], item["id"]))
    return items


def list_monitors():
    found = []

    def visit(hmon, _hdc, _rect, _data):
        info = MONITORINFOEXW()
        info.cbSize = ctypes.sizeof(MONITORINFOEXW)
        if hmon and user32.GetMonitorInfoW(hmon, ctypes.byref(info)):
            rect = info.rcMonitor
            found.append({
                "id": info.szDevice,
                "x": int(rect.left),
                "y": int(rect.top),
                "width": int(rect.right - rect.left),
                "height": int(rect.bottom - rect.top),
                "primary": bool(info.dwFlags & MONITORINFOF_PRIMARY),
                "dpi": _monitor_dpi(hmon),
            })
        return True

    callback = MonitorEnumProc(visit)
    if not user32.EnumDisplayMonitors(None, None, callback, 0):
        found = []
    described = describe_monitors(found)
    if described:
        return described
    return describe_monitors([{
        "id": "",
        "x": 0,
        "y": 0,
        "width": int(user32.GetSystemMetrics(0)) or 800,
        "height": int(user32.GetSystemMetrics(1)) or 600,
        "primary": True,
        "dpi": 96,
    }])


_game_lookup = {"at": 0.0, "id": ""}


def _window_title(hwnd):
    length = user32.GetWindowTextLengthW(hwnd)
    if length <= 0:
        return ""
    buffer = ctypes.create_unicode_buffer(length + 1)
    user32.GetWindowTextW(hwnd, buffer, length + 1)
    return buffer.value


def _find_game_monitor_id():
    """The screen StarCitizen.exe is on, or a window titled Star Citizen."""
    best_area = 0
    best_hwnd = None

    @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    def visit(hwnd, _lparam):
        nonlocal best_area, best_hwnd
        if not user32.IsWindowVisible(hwnd):
            return True
        rect = wintypes.RECT()
        if not user32.GetWindowRect(hwnd, ctypes.byref(rect)):
            return True
        width = int(rect.right - rect.left)
        height = int(rect.bottom - rect.top)
        if width < 640 or height < 480:
            return True
        pid = wintypes.DWORD()
        user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
        image = _process_image(int(pid.value)).lower()
        title = _window_title(hwnd)
        if not image.endswith("starcitizen.exe") and title != "Star Citizen":
            return True
        area = width * height
        if area > best_area:
            best_area = area
            best_hwnd = hwnd
        return True

    user32.EnumWindows(visit, 0)
    if not best_hwnd:
        return ""
    monitor = user32.MonitorFromWindow(best_hwnd, 2)
    if not monitor:
        return ""
    info = MONITORINFOEXW()
    info.cbSize = ctypes.sizeof(MONITORINFOEXW)
    if not user32.GetMonitorInfoW(monitor, ctypes.byref(info)):
        return ""
    return clean_monitor_id(info.szDevice)


def game_monitor_id():
    now = time.time()
    if now - _game_lookup["at"] < 0.8:
        return _game_lookup["id"]
    _game_lookup["at"] = now
    _game_lookup["id"] = _find_game_monitor_id()
    return _game_lookup["id"]


def _screen_by_id(monitors, ident):
    if not ident:
        return None
    return next((item for item in monitors if item["id"] == ident), None)


def active_monitor():
    """Star Citizen's screen, a pinned screen, or the last screen the game used."""
    monitors = list_monitors()
    choice = HOST.monitor_id or "game"
    chosen = None
    from_game = False
    if choice != "game":
        chosen = _screen_by_id(monitors, choice)
    if chosen is None and choice == "game":
        chosen = _screen_by_id(monitors, game_monitor_id())
        from_game = chosen is not None
    if chosen is None:
        chosen = _screen_by_id(monitors, HOST.game_monitor)
    if chosen is None:
        chosen = _screen_by_id(monitors, HOST.latched_monitor)
    if chosen is None:
        point = POINT()
        if user32.GetCursorPos(ctypes.byref(point)):
            for item in monitors:
                if item["x"] <= point.x < item["x"] + item["width"] and item["y"] <= point.y < item["y"] + item["height"]:
                    chosen = item
                    break
    if chosen is None:
        chosen = next((item for item in monitors if item["primary"]), monitors[0])
    if chosen.get("id"):
        HOST.latched_monitor = chosen["id"]
    chosen = dict(chosen)
    chosen["fromGame"] = from_game
    return chosen


def monitor_rect():
    item = active_monitor()
    return int(item["x"]), int(item["y"]), int(item["width"]), int(item["height"])


def monitor_state():
    monitors = list_monitors()
    active = active_monitor()
    return {
        "monitors": [
            {
                "id": item["id"],
                "label": item["label"],
                "primary": item["primary"],
                "width": item["width"],
                "height": item["height"],
            }
            for item in monitors
            if item["id"]
        ],
        "monitor": active.get("id") or "",
        "monitorSaved": HOST.monitor_id or "game",
        "gameMonitor": game_monitor_id(),
    }


_settings_lock = threading.Lock()


def load_settings():
    if not SETTINGS_PATH.exists():
        return {}
    try:
        with _settings_lock:
            return json.loads(SETTINGS_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}


def save_settings(payload):
    APP_DIR.mkdir(parents=True, exist_ok=True)
    with _settings_lock:
        current = {}
        if SETTINGS_PATH.exists():
            try:
                current = json.loads(SETTINGS_PATH.read_text(encoding="utf-8"))
            except (OSError, json.JSONDecodeError):
                current = {}
        current.update(payload)
        SETTINGS_PATH.write_text(json.dumps(current, indent=2), encoding="utf-8")


def menu_bounds():
    """Menu size in physical pixels, scaled so it matches the screen's DPI."""
    item = active_monitor()
    scale = int(item.get("dpi") or 96) / 96
    margin = max(8, round(12 * scale))
    avail_w = max(1, int(item["width"]) - margin * 2)
    avail_h = max(1, int(item["height"]) - margin * 2)
    width = min(avail_w, max(280, round(376 * scale)))
    return int(item["x"]) + margin, int(item["y"]) + margin, width, avail_h


def place_menu(hwnd, frame=False):
    """Pin the panel on the game monitor. Skip a frame change when it is already there."""
    x, y, width, height = menu_bounds()
    flags = SWP_NOACTIVATE
    rect = wintypes.RECT()
    if user32.GetWindowRect(hwnd, ctypes.byref(rect)):
        if rect.left == x and rect.top == y and rect.right - rect.left == width and rect.bottom - rect.top == height:
            flags |= SWP_NOSIZE | SWP_NOMOVE
    if frame:
        flags |= SWP_FRAMECHANGED
    user32.SetWindowPos(hwnd, HWND_TOPMOST, x, y, width, height, flags)


def strip_caption(hwnd):
    style = user32.GetWindowLongPtrW(hwnd, GWL_STYLE) & 0xFFFFFFFF
    desired = (style & ~(WS_CAPTION | WS_THICKFRAME | WS_SYSMENU | WS_MINIMIZEBOX | WS_MAXIMIZEBOX)) | WS_POPUP
    if desired == style:
        return False
    user32.SetWindowLongPtrW(hwnd, GWL_STYLE, desired)
    user32.SetWindowPos(
        hwnd, 0, 0, 0, 0, 0,
        SWP_NOSIZE | SWP_NOMOVE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
    )
    return True


def paint_menu_frame(hwnd):
    """Color a caption Edge puts back so it matches the navy menu instead of the light Windows bar."""
    for attr, value in (
        (19, 1),
        (DWMWA_USE_IMMERSIVE_DARK_MODE, 1),
        (DWMWA_CAPTION_COLOR, MENU_CAPTION),
        (DWMWA_TEXT_COLOR, MENU_CAPTION_TEXT),
        (DWMWA_BORDER_COLOR, MENU_BORDER),
        (DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND),
    ):
        data = ctypes.c_int(value)
        dwmapi.DwmSetWindowAttribute(hwnd, attr, ctypes.byref(data), ctypes.sizeof(data))


def make_borderless(hwnd):
    strip_caption(hwnd)
    place_menu(hwnd, frame=True)
    paint_menu_frame(hwnd)


def clip_tiny(hwnd):
    region = gdi32.CreateRectRgn(0, 0, 1, 1)
    if region and not user32.SetWindowRgn(hwnd, region, True):
        gdi32.DeleteObject(region)


def apply_region(payload):
    rects = payload.get("rects") or []
    hwnd = HOST.hwnd
    if not hwnd or not user32.IsWindow(hwnd):
        HOST.pending_region = payload
        return
    try:
        scale = float(payload.get("dpr") or 1)
    except (TypeError, ValueError):
        scale = 1
    if scale < 0.5 or scale > 4:
        scale = 1
    # Edge keeps a toolbar inside the window. Viewport coordinates start below it.
    try:
        outer_w = float(payload.get("outerWidth") or 0) * scale
        outer_h = float(payload.get("outerHeight") or 0) * scale
        inner_w = float(payload.get("innerWidth") or 0) * scale
        inner_h = float(payload.get("innerHeight") or 0) * scale
    except (TypeError, ValueError):
        outer_w = outer_h = inner_w = inner_h = 0
    border_x = int(round((outer_w - inner_w) / 2)) if outer_w and inner_w else 0
    border_y = int(round(outer_h - inner_h - border_x)) if outer_h and inner_h else 0
    if border_x < 0:
        border_x = 0
    if border_y < 0:
        border_y = 0
    region = None
    for item in rects[:80]:
        try:
            x = int(float(item["x"]) * scale) + border_x - 2
            y = int(float(item["y"]) * scale) + border_y - 2
            width = int(float(item["w"]) * scale) + 4
            height = int(float(item["h"]) * scale) + 4
            radius = int(float(item.get("radius") or 10) * scale)
        except (KeyError, TypeError, ValueError):
            continue
        if width < 8 or height < 8 or x > 8000 or y > 8000:
            continue
        piece = gdi32.CreateRoundRectRgn(x, y, x + width, y + height, max(4, radius * 2), max(4, radius * 2))
        if not piece:
            continue
        if region is None:
            region = piece
            continue
        combined = gdi32.CreateRectRgn(0, 0, 1, 1)
        gdi32.CombineRgn(combined, region, piece, RGN_OR)
        gdi32.DeleteObject(region)
        gdi32.DeleteObject(piece)
        region = combined
    if not region:
        return
    if not user32.SetWindowRgn(hwnd, region, True):
        gdi32.DeleteObject(region)


def adopt(hwnd):
    HOST.hwnd = hwnd
    HOST._hidden_applied = False
    HOST._borderless = False
    user32.ShowWindow(hwnd, SW_HIDE)
    make_borderless(hwnd)
    HOST._borderless = True
    HOST.apply()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        return

    def _send(self, code, body, content_type):
        data = body if isinstance(body, bytes) else body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/api/settings":
            self._send(200, json.dumps(load_settings()), "application/json")
            return
        if path == "/api/state":
            self._send(200, json.dumps(HOST.state()), "application/json")
            return
        if path == "/api/reading":
            self._send(200, json.dumps(HOST.reader.reading()), "application/json")
            return
        if path == "/data.js":
            data = getattr(HOST, "mining", None)
            if data is None:
                data = load_mining(WEB / "data.js")
                HOST.mining = data
            js_body = f"window.MINING = {json.dumps(data)};"
            self._send(200, js_body, "text/javascript; charset=utf-8")
            return
        if path == "/":
            path = "/index.html"
        file_path = (WEB / path.lstrip("/")).resolve()
        if not str(file_path).startswith(str(WEB.resolve())) or not file_path.is_file():
            self._send(404, "Not found", "text/plain")
            return
        kind = {
            ".html": "text/html; charset=utf-8",
            ".css": "text/css; charset=utf-8",
            ".js": "text/javascript; charset=utf-8",
            ".json": "application/json",
        }.get(file_path.suffix, "application/octet-stream")
        self._send(200, file_path.read_bytes(), kind)

    def do_POST(self):
        path = urlparse(self.path).path
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length) if length else b"{}"
        try:
            payload = json.loads(raw.decode("utf-8") or "{}")
        except json.JSONDecodeError:
            self._send(400, "Bad JSON", "text/plain")
            return
        if path == "/api/settings":
            save_settings(payload)
            HOST.update_from_settings(payload)
            self._send(200, '{"ok":true}', "application/json")
            return
        if path == "/api/region":
            self._send(200, '{"ok":true}', "application/json")
            return
        if path == "/api/command":
            cmd = payload.get("cmd")
            if cmd == "menu-open":
                HOST.set_menu(True)
            elif cmd == "menu-close":
                HOST.set_menu(False)
            elif cmd == "menu-toggle":
                HOST.toggle_menu()
            elif cmd == "hide":
                HOST.toggle_hide()
            elif cmd == "pausehotkey":
                HOST.menu_hotkey_paused = True
                HOST.hotkey_reload.set()
            elif cmd == "resumehotkey":
                HOST.menu_hotkey_paused = False
                HOST.hotkey_reload.set()
            elif cmd == "shutdown":
                HOST.stop.set()
            elif cmd == "chime-preview":
                HOST.chime.preview(payload.get("volume"))
            self._send(200, '{"ok":true}', "application/json")
            return
        self._send(404, "Not found", "text/plain")


WH_KEYBOARD_LL = 13
WM_KEYDOWN = 0x0100
WM_KEYUP = 0x0101
WM_SYSKEYDOWN = 0x0104
WM_SYSKEYUP = 0x0105
VK_SHIFT = 0x10
VK_CONTROL = 0x11
VK_MENU = 0x12
LLKHF_UP = 0x80

kernel32 = ctypes.windll.kernel32
advapi32 = ctypes.windll.advapi32
shell32 = ctypes.windll.shell32

user32.GetAsyncKeyState.argtypes = [ctypes.c_int]
user32.GetAsyncKeyState.restype = ctypes.c_short
user32.CallNextHookEx.argtypes = [wintypes.HHOOK, ctypes.c_int, wintypes.WPARAM, wintypes.LPARAM]
user32.CallNextHookEx.restype = ctypes.c_ssize_t
user32.UnhookWindowsHookEx.argtypes = [wintypes.HHOOK]
user32.GetForegroundWindow.restype = wintypes.HWND
user32.AttachThreadInput.argtypes = [wintypes.DWORD, wintypes.DWORD, wintypes.BOOL]
user32.AttachThreadInput.restype = wintypes.BOOL
user32.GetWindowThreadProcessId.argtypes = [wintypes.HWND, ctypes.POINTER(wintypes.DWORD)]
user32.GetWindowThreadProcessId.restype = wintypes.DWORD
kernel32.GetCurrentThreadId.restype = wintypes.DWORD
kernel32.OpenProcess.argtypes = [wintypes.DWORD, wintypes.BOOL, wintypes.DWORD]
kernel32.OpenProcess.restype = wintypes.HANDLE
kernel32.CloseHandle.argtypes = [wintypes.HANDLE]
advapi32.OpenProcessToken.argtypes = [wintypes.HANDLE, wintypes.DWORD, ctypes.POINTER(wintypes.HANDLE)]
advapi32.OpenProcessToken.restype = wintypes.BOOL
shell32.IsUserAnAdmin.restype = wintypes.BOOL
shell32.ShellExecuteW.restype = ctypes.c_void_p


class KBDLLHOOKSTRUCT(ctypes.Structure):
    _fields_ = [
        ("vkCode", wintypes.DWORD),
        ("scanCode", wintypes.DWORD),
        ("flags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        ("dwExtraInfo", ctypes.c_size_t),
    ]


HOOKPROC = ctypes.WINFUNCTYPE(ctypes.c_ssize_t, ctypes.c_int, wintypes.WPARAM, wintypes.LPARAM)
user32.SetWindowsHookExW.argtypes = [ctypes.c_int, HOOKPROC, wintypes.HINSTANCE, wintypes.DWORD]
user32.SetWindowsHookExW.restype = wintypes.HHOOK

_held_keys = set()
_held_at = {}
_pending_hotkeys = []
_pending_lock = threading.Lock()
_hook_handle = None



def _key_down(vk):
    return bool(user32.GetAsyncKeyState(vk) & 0x8000)


def _hotkey_action(vk):
    # Track modifiers from the hook itself. GetAsyncKeyState lags inside this callback.
    ctrl = bool(_held_keys & {VK_CONTROL, 0xA2, 0xA3})
    shift = bool(_held_keys & {VK_SHIFT, 0xA0, 0xA1})
    alt = bool(_held_keys & {VK_MENU, 0xA4, 0xA5})
    key = HOST.menu_key
    hunt = HOST.preset_key
    hide = ctrl and shift and not alt and vk == 0x48
    menu = (
        not HOST.menu_hotkey_paused
        and ctrl == bool(key.get("ctrl"))
        and shift == bool(key.get("shift"))
        and alt == bool(key.get("alt"))
        and vk == int(key.get("vk") or 0)
    )
    preset = (
        not HOST.menu_hotkey_paused
        and ctrl == bool(hunt.get("ctrl"))
        and shift == bool(hunt.get("shift"))
        and alt == bool(hunt.get("alt"))
        and vk == int(hunt.get("vk") or 0)
    )
    if hide:
        return "hide"
    if menu:
        return "menu"
    if preset:
        return "preset"
    return None


def _low_level_keyboard(nCode, wParam, lParam):
    swallow = False
    try:
        if nCode >= 0 and lParam:
            info = ctypes.cast(lParam, ctypes.POINTER(KBDLLHOOKSTRUCT)).contents
            vk = int(info.vkCode)
            if wParam in (WM_KEYUP, WM_SYSKEYUP) or info.flags & LLKHF_UP:
                _held_keys.discard(vk)
                _held_at.pop(vk, None)
            elif wParam in (WM_KEYDOWN, WM_SYSKEYDOWN):
                if vk not in _held_keys:
                    _held_keys.add(vk)
                    _held_at[vk] = time.time()
                    action = _hotkey_action(vk)
                    if action:
                        with _pending_lock:
                            if action not in _pending_hotkeys:
                                _pending_hotkeys.append(action)
                        swallow = True
                elif _hotkey_action(vk):
                    swallow = True
    except Exception:
        swallow = False
    if swallow:
        return 1
    return user32.CallNextHookEx(None, nCode, wParam, lParam)


_hook_proc = HOOKPROC(_low_level_keyboard)


def _install_keyboard_hook():
    global _hook_handle
    if _hook_handle:
        return True
    kernel32.GetModuleHandleW.restype = wintypes.HMODULE
    module = kernel32.GetModuleHandleW(None)
    _hook_handle = user32.SetWindowsHookExW(WH_KEYBOARD_LL, _hook_proc, module, 0)
    if not _hook_handle:
        print("Keyboard hook failed.", kernel32.GetLastError(), flush=True)
        return False
    return True


def _remove_keyboard_hook():
    global _hook_handle
    if _hook_handle:
        user32.UnhookWindowsHookEx(_hook_handle)
        _hook_handle = None


def _drain_hotkeys():
    with _pending_lock:
        items = list(_pending_hotkeys)
        _pending_hotkeys.clear()
    now = time.time()
    for vk in list(_held_keys):
        if now - _held_at.get(vk, now) > 0.4 and not _key_down(vk):
            _held_keys.discard(vk)
            _held_at.pop(vk, None)
    return items


def focus_menu(hwnd):
    """Pull the menu in front of the game. Windows blocks this unless we join the game's input thread."""
    foreground = user32.GetForegroundWindow()
    foreground_pid = wintypes.DWORD()
    foreground_thread = user32.GetWindowThreadProcessId(foreground, ctypes.byref(foreground_pid)) if foreground else 0
    this_thread = kernel32.GetCurrentThreadId()
    attached = False
    if foreground_thread and foreground_thread != this_thread:
        attached = bool(user32.AttachThreadInput(this_thread, foreground_thread, True))
    user32.ShowWindow(hwnd, 5)
    user32.SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0040)
    user32.SetForegroundWindow(hwnd)
    if attached:
        user32.AttachThreadInput(this_thread, foreground_thread, False)


def _foreground_pid():
    hwnd = user32.GetForegroundWindow()
    if not hwnd:
        return 0
    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    return int(pid.value)


def _process_image(pid):
    handle = kernel32.OpenProcess(0x1000, False, pid)
    if not handle:
        return ""
    try:
        size = wintypes.DWORD(512)
        buf = ctypes.create_unicode_buffer(512)
        kernel32.QueryFullProcessImageNameW.argtypes = [wintypes.HANDLE, wintypes.DWORD, wintypes.LPWSTR, ctypes.POINTER(wintypes.DWORD)]
        kernel32.QueryFullProcessImageNameW.restype = wintypes.BOOL
        if not kernel32.QueryFullProcessImageNameW(handle, 0, buf, ctypes.byref(size)):
            return ""
        return buf.value
    finally:
        kernel32.CloseHandle(handle)


def _process_is_elevated(pid):
    handle = kernel32.OpenProcess(0x1000, False, pid)
    if not handle:
        return False
    token = wintypes.HANDLE()
    try:
        if not advapi32.OpenProcessToken(handle, 0x0008, ctypes.byref(token)):
            return False
        class TOKEN_ELEVATION(ctypes.Structure):
            _fields_ = [("TokenIsElevated", wintypes.DWORD)]
        elev = TOKEN_ELEVATION()
        size = wintypes.DWORD(ctypes.sizeof(elev))
        advapi32.GetTokenInformation.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD, ctypes.POINTER(wintypes.DWORD)]
        advapi32.GetTokenInformation.restype = wintypes.BOOL
        if not advapi32.GetTokenInformation(token, 20, ctypes.byref(elev), size, ctypes.byref(size)):
            return False
        return bool(elev.TokenIsElevated)
    finally:
        if token:
            kernel32.CloseHandle(token)
        kernel32.CloseHandle(handle)


def _relaunch_elevated():
    if getattr(sys, "frozen", False):
        executable = sys.executable
        arguments = "--elevated"
        workdir = str(Path(sys.executable).parent)
    else:
        executable = sys.executable
        arguments = f'"{ROOT / "main.py"}" --elevated'
        workdir = str(ROOT.parent)
    result = shell32.ShellExecuteW(None, "runas", executable, arguments, workdir, 1)
    return int(result or 0) > 32


def elevate_for_game():
    """Star Citizen launched as admin does not deliver keys to a normal overlay."""
    if getattr(HOST, "elevate_declined", False):
        return False
    if "--elevated" in sys.argv or shell32.IsUserAnAdmin():
        return False
    pid = _foreground_pid()
    if not pid:
        return False
    image = _process_image(pid)
    if not image.lower().endswith("starcitizen.exe"):
        return False
    if not _process_is_elevated(pid):
        return False
    user32.MessageBoxW(
        None,
        "Star Citizen is running as administrator, so Windows blocks the overlay keys.\n\n"
        "Choose Yes on the next prompt and the overlay restarts with the same permission.",
        APP_NAME,
        0x40,
    )
    if not _relaunch_elevated():
        HOST.elevate_declined = True
        return False
    if HOST.hud:
        HOST.hud.close()
        HOST.hud = None
    if HOST.hwnd and user32.IsWindow(HOST.hwnd):
        user32.PostMessageW(HOST.hwnd, 0x0010, 0, 0)
    HOST.stop.set()
    return True


def _key_mods(key_dict):
    mods = MOD_NOREPEAT
    if key_dict.get("ctrl"):
        mods |= MOD_CONTROL
    if key_dict.get("shift"):
        mods |= MOD_SHIFT
    if key_dict.get("alt"):
        mods |= MOD_ALT
    return mods


def hotkey_loop():
    hook_ok = _install_keyboard_hook()

    # Also register Windows kernel hotkeys (WM_HOTKEY) which work reliably even
    # when Star Citizen / Easy Anti-Cheat blocks user-mode WH_KEYBOARD_LL hooks.
    HK_MENU = 101
    HK_HIDE = 102
    HK_PRESET = 103
    reg_menu = None
    reg_preset = None

    def _sync_kernel_hotkeys():
        nonlocal reg_menu, reg_preset
        mk = (bool(HOST.menu_key.get("ctrl")), bool(HOST.menu_key.get("shift")), bool(HOST.menu_key.get("alt")), int(HOST.menu_key.get("vk") or 0))
        if mk != reg_menu:
            user32.UnregisterHotKey(None, HK_MENU)
            if mk[3]:
                user32.RegisterHotKey(None, HK_MENU, _key_mods(HOST.menu_key), mk[3])
            reg_menu = mk
        pk = (bool(HOST.preset_key.get("ctrl")), bool(HOST.preset_key.get("shift")), bool(HOST.preset_key.get("alt")), int(HOST.preset_key.get("vk") or 0))
        if pk != reg_preset:
            user32.UnregisterHotKey(None, HK_PRESET)
            if pk[3]:
                user32.RegisterHotKey(None, HK_PRESET, _key_mods(HOST.preset_key), pk[3])
            reg_preset = pk

    user32.RegisterHotKey(None, HK_HIDE, MOD_CONTROL | MOD_SHIFT | MOD_NOREPEAT, 0x48)
    _sync_kernel_hotkeys()

    if not hook_ok and not reg_menu:
        if getattr(sys, "frozen", False):
            user32.MessageBoxW(None, "Windows did not allow the overlay keys.", APP_NAME, 0x10)
        return

    last_fired = {}

    def _fire_debounced(action):
        now = time.time()
        if now - last_fired.get(action, 0.0) < 0.25:
            return
        last_fired[action] = now
        if action == "menu":
            HOST.toggle_menu()
        elif action == "hide":
            HOST.toggle_hide()
        elif action == "preset":
            HOST.cycle_preset()

    message = wintypes.MSG()
    while not HOST.stop.is_set():
        _sync_kernel_hotkeys()
        while user32.PeekMessageW(ctypes.byref(message), None, 0, 0, 1):
            if message.message == WM_HOTKEY:
                hk_id = int(message.wParam)
                if hk_id == HK_MENU and not HOST.menu_hotkey_paused:
                    _fire_debounced("menu")
                elif hk_id == HK_HIDE:
                    _fire_debounced("hide")
                elif hk_id == HK_PRESET and not HOST.menu_hotkey_paused:
                    _fire_debounced("preset")
            user32.TranslateMessage(ctypes.byref(message))
            user32.DispatchMessageW(ctypes.byref(message))
        for action in _drain_hotkeys():
            _fire_debounced(action)
        time.sleep(0.01)

    for hk_id in (HK_MENU, HK_HIDE, HK_PRESET):
        user32.UnregisterHotKey(None, hk_id)
    _remove_keyboard_hook()


def hotkey_selftest():
    if not _install_keyboard_hook():
        return 1
    message = wintypes.MSG()

    class KEYBDINPUT(ctypes.Structure):
        _fields_ = [
            ("wVk", wintypes.WORD),
            ("wScan", wintypes.WORD),
            ("dwFlags", wintypes.DWORD),
            ("time", wintypes.DWORD),
            ("dwExtraInfo", ctypes.c_size_t),
        ]

    class MOUSEINPUT(ctypes.Structure):
        _fields_ = [
            ("dx", wintypes.LONG),
            ("dy", wintypes.LONG),
            ("mouseData", wintypes.DWORD),
            ("dwFlags", wintypes.DWORD),
            ("time", wintypes.DWORD),
            ("dwExtraInfo", ctypes.c_size_t),
        ]

    class INPUTUNION(ctypes.Union):
        _fields_ = [("mi", MOUSEINPUT), ("ki", KEYBDINPUT)]

    class INPUT(ctypes.Structure):
        _anonymous_ = ("u",)
        _fields_ = [("type", wintypes.DWORD), ("u", INPUTUNION)]

    user32.SendInput.argtypes = [wintypes.UINT, ctypes.POINTER(INPUT), ctypes.c_int]
    user32.SendInput.restype = wintypes.UINT

    def tap(vk, up=False):
        event = INPUT(type=1)
        event.u.ki.wVk = vk
        event.u.ki.dwFlags = 0x0002 if up else 0
        sent = user32.SendInput(1, ctypes.byref(event), ctypes.sizeof(INPUT))
        if sent != 1:
            print("SendInput failed", vk, sent, flush=True)

    HOST.menu_key = dict(DEFAULT_MENU_KEY)
    HOST.menu_hotkey_paused = False

    def press_combo():
        time.sleep(0.05)
        tap(VK_CONTROL)
        tap(VK_SHIFT)
        tap(0x4D)

    threading.Thread(target=press_combo, daemon=True).start()
    deadline = time.time() + 1.5
    seen = []
    while time.time() < deadline and "menu" not in seen:
        while user32.PeekMessageW(ctypes.byref(message), None, 0, 0, 1):
            user32.TranslateMessage(ctypes.byref(message))
            user32.DispatchMessageW(ctypes.byref(message))
        seen.extend(_drain_hotkeys())
        time.sleep(0.01)
    tap(0x4D, True)
    tap(VK_SHIFT, True)
    tap(VK_CONTROL, True)
    time.sleep(0.05)
    _remove_keyboard_hook()
    print("hotkey selftest", seen, flush=True)
    return 0 if "menu" in seen else 1


def launch_edge(port, edge):
    saved = load_settings()
    HOST.menu_key = normalize_key(saved.get("menuKey"))
    HOST.preset_key = normalize_key(saved.get("presetKey"), DEFAULT_PRESET_KEY)
    apply_saved_screen(saved)
    x, y, width, height = menu_bounds()
    PROFILE.mkdir(parents=True, exist_ok=True)
    ctypes.windll.shell32.ShellExecuteW(
        None,
        "open",
        str(edge),
        " ".join([
            f"--app=http://127.0.0.1:{port}/",
            f"--user-data-dir={PROFILE}",
            "--no-first-run",
            "--disable-session-crashed-bubble",
            "--disable-features=Translate",
            f"--window-size={width},{height}",
            f"--window-position={x},{y}",
        ]),
        None,
        0,
    )


def run_selftest(port, edge):
    import subprocess
    result = subprocess.run(
        [
            str(edge),
            "--headless=new",
            "--disable-gpu",
            "--dump-dom",
            f"http://127.0.0.1:{port}/?selftest=1",
        ],
        capture_output=True,
        text=True,
        timeout=40,
    )
    text = result.stdout + result.stderr
    print(text)
    if "SELFTEST OK" not in text:
        raise SystemExit(1)


def enable_dpi_awareness():
    """Physical pixels on every screen, including a 4K display beside a 1080p one."""
    try:
        user32.SetProcessDpiAwarenessContext.restype = wintypes.BOOL
        user32.SetProcessDpiAwarenessContext.argtypes = [ctypes.c_void_p]
        if user32.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4)):
            return
    except Exception:
        pass
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(2)
    except Exception:
        pass


def main():
    enable_dpi_awareness()
    APP_DIR.mkdir(parents=True, exist_ok=True)
    edge = find_edge()
    if edge is None:
        user32.MessageBoxW(None, "Microsoft Edge is required to open the overlay.", APP_NAME, 0x10)
        raise SystemExit(1)

    if "--hotkey-selftest" in sys.argv:
        raise SystemExit(hotkey_selftest())

    if "--elevated" in sys.argv:
        for _ in range(40):
            if not find_window():
                break
            time.sleep(0.1)
        leftover = find_window()
        if leftover:
            user32.PostMessageW(leftover, 0x0010, 0, 0)
            time.sleep(0.4)

    existing = find_window()
    if existing and "--selftest" not in sys.argv and "--elevated" not in sys.argv:
        user32.ShowWindow(existing, 9)
        user32.SetForegroundWindow(existing)
        return

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    port = server.server_address[1]
    try:
        APP_DIR.mkdir(parents=True, exist_ok=True)
        (APP_DIR / "overlay_port.txt").write_text(str(port), encoding="utf-8")
    except OSError:
        pass
    threading.Thread(target=server.serve_forever, daemon=True).start()

    if "--selftest" in sys.argv:
        try:
            run_selftest(port, edge)
        finally:
            server.shutdown()
        return

    saved_keys = load_settings()
    HOST.menu_key = normalize_key(saved_keys.get("menuKey"))
    HOST.preset_key = normalize_key(saved_keys.get("presetKey"), DEFAULT_PRESET_KEY)
    apply_saved_screen(saved_keys)
    threading.Thread(target=hotkey_loop, daemon=True).start()
    mining = load_mining(WEB / "data.js")
    HOST.mining = mining
    hud = Hud()
    screen = active_monitor()
    hud.open(screen["x"], screen["y"], screen["width"], screen["height"])
    hud.set_monitor(screen["x"], screen["y"], screen["width"], screen["height"], screen.get("dpi") or 96)
    HOST.hud = hud

    def hud_settings():
        loaded = load_settings()
        settings = dict(loaded) if isinstance(loaded, dict) else {}
        settings["reading"] = HOST.reader.reading()
        return settings

    def reader_loop():
        while not HOST.stop.is_set():
            try:
                loaded = load_settings()
                loaded = loaded if isinstance(loaded, dict) else {}
                if HOST.hidden or not bool(loaded.get("readSignature")):
                    HOST.reader.clear_off()
                    HOST.chime.silence()
                    HOST.stop.wait(0.4)
                    continue
                screen = active_monitor()
                monitor = (int(screen["x"]), int(screen["y"]), int(screen["width"]), int(screen["height"]))
                exclude = []
                bounds = getattr(HOST.hud, "bounds", None)
                if bounds and len(bounds) == 4:
                    exclude.append(tuple(int(v) for v in bounds))
                if HOST.menu_open:
                    exclude.append(tuple(int(v) for v in menu_bounds()))
                before = HOST.reader.reading()
                fresh = load_settings()
                fresh = fresh if isinstance(fresh, dict) else {}
                HOST.reader.update(mining, fresh, monitor, exclude, hidden=HOST.hidden)
                after = HOST.reader.reading()
                if after != before:
                    HOST.hud_dirty.set()
                HOST.chime.consider(after, fresh)
            except Exception as exc:
                HOST.reader.fail(str(exc))
                HOST.chime.silence()
            HOST.stop.wait(0.6)

    threading.Thread(target=reader_loop, daemon=True).start()
    try:
        hud.update(mining, hud_settings(), hotkey_text(HOST.menu_key), False, False)
    except Exception as exc:
        print("HUD redraw failed:", exc, flush=True)
    launch_edge(port, edge)
    deadline = time.time() + 20
    while time.time() < deadline and not HOST.stop.is_set():
        hwnd = find_window()
        if hwnd:
            adopt(hwnd)
            break
        time.sleep(0.2)
    if HOST.hwnd is None:
        user32.MessageBoxW(None, "The overlay window did not open.", APP_NAME, 0x10)
        server.shutdown()
        raise SystemExit(1)

    print(f"{APP_NAME} {APP_VERSION} is running.", flush=True)
    print(f"Menu {hotkey_text(HOST.menu_key)}. Hunts {hotkey_text(HOST.preset_key)}. Ctrl+Shift+H hides.", flush=True)
    print(f"port {port}", flush=True)

    def refresh_hud():
        try:
            screen = active_monitor()
            hud.set_monitor(screen["x"], screen["y"], screen["width"], screen["height"], screen.get("dpi") or 96)
            hud.update(mining, hud_settings(), hotkey_text(HOST.menu_key), HOST.menu_open, HOST.hidden)
        except Exception as exc:
            print("HUD redraw failed:", exc, flush=True)

    refresh_hud()
    next_game_check = time.time() + 2
    while not HOST.stop.is_set():
        dirty = HOST.hud_dirty.wait(0.4)
        if HOST.stop.is_set():
            break
        screen = active_monitor()
        box = (int(screen["x"]), int(screen["y"]), int(screen["width"]), int(screen["height"]))
        dpi = int(screen.get("dpi") or 96)
        if tuple(hud.monitor) != box or int(getattr(hud, "dpi", 96)) != dpi:
            dirty = True
        live_game = game_monitor_id()
        if live_game and live_game != HOST.game_monitor:
            HOST.game_monitor = live_game
            save_settings({"gameMonitor": live_game})
        if time.time() >= next_game_check:
            next_game_check = time.time() + 2
            if elevate_for_game():
                break
        if not user32.IsWindow(HOST.hwnd):
            replacement = None
            for _ in range(15):
                replacement = find_window()
                if replacement:
                    break
                time.sleep(0.2)
            if not replacement:
                print("Overlay window closed.", flush=True)
                break
            adopt(replacement)
        HOST.apply()
        if dirty:
            HOST.hud_dirty.clear()
            refresh_hud()
    hud.close()
    server.shutdown()


if __name__ == "__main__":
    main()
