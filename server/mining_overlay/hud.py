"""Top overlay drawn with per-pixel alpha.

The game shows through every pixel that is not a signature tag.
The window never takes clicks.
"""

import ctypes
import json
from ctypes import wintypes

user32 = ctypes.windll.user32
gdi32 = ctypes.windll.gdi32
gdiplus = ctypes.windll.gdiplus

WS_POPUP = 0x80000000
WS_EX_LAYERED = 0x00080000
WS_EX_TRANSPARENT = 0x00000020
WS_EX_TOOLWINDOW = 0x00000080
WS_EX_TOPMOST = 0x00000008
WS_EX_NOACTIVATE = 0x08000000
HWND_TOPMOST = -1
SW_HIDE = 0
SW_SHOWNOACTIVATE = 4
SWP_NOMOVE = 0x0002
SWP_NOSIZE = 0x0001
SWP_NOACTIVATE = 0x0010
ULW_ALPHA = 0x00000002
AC_SRC_OVER = 0
AC_SRC_ALPHA = 1
BI_RGB = 0
DIB_RGB_COLORS = 0
PIXEL_FORMAT_PARGB = 0xE200B
PIXEL_FORMAT_ARGB = 0x26200A
SMOOTHING_ANTIALIAS = 4
TEXT_ANTIALIAS = 4
UNIT_PIXEL = 2
FONT_BOLD = 1
FONT_REGULAR = 0
LOCK_READ = 1

RARITY = {
    "legendary": (230, 162, 58),
    "epic": (200, 107, 255),
    "rare": (74, 163, 255),
    "uncommon": (61, 222, 176),
    "common": (197, 206, 214),
}
CHIP = (12, 20, 48)
TEXT = (247, 248, 252)
MUTED = (168, 180, 208)
DANGER = (255, 107, 107)
CYAN = (255, 138, 42)
TELL_INK = {
    "hadanite": (255, 150, 190),
    "aphorite": (190, 120, 255),
    "dolivine": (120, 200, 120),
    "janalite": (245, 220, 90),
    "feynmaline": (80, 190, 255),
    "beradom": (90, 140, 255),
    "glacosite": (220, 235, 245),
}
TELL_FALLBACK = (232, 214, 170)

WNDPROC = ctypes.WINFUNCTYPE(ctypes.c_ssize_t, wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM)


class POINT(ctypes.Structure):
    _fields_ = [("x", ctypes.c_long), ("y", ctypes.c_long)]


class SIZE(ctypes.Structure):
    _fields_ = [("cx", ctypes.c_long), ("cy", ctypes.c_long)]


class RECTF(ctypes.Structure):
    _fields_ = [("x", ctypes.c_float), ("y", ctypes.c_float), ("w", ctypes.c_float), ("h", ctypes.c_float)]


class GPRECT(ctypes.Structure):
    _fields_ = [("x", ctypes.c_int), ("y", ctypes.c_int), ("width", ctypes.c_int), ("height", ctypes.c_int)]


class BITMAPINFOHEADER(ctypes.Structure):
    _fields_ = [
        ("biSize", wintypes.DWORD),
        ("biWidth", ctypes.c_long),
        ("biHeight", ctypes.c_long),
        ("biPlanes", wintypes.WORD),
        ("biBitCount", wintypes.WORD),
        ("biCompression", wintypes.DWORD),
        ("biSizeImage", wintypes.DWORD),
        ("biXPelsPerMeter", ctypes.c_long),
        ("biYPelsPerMeter", ctypes.c_long),
        ("biClrUsed", wintypes.DWORD),
        ("biClrImportant", wintypes.DWORD),
    ]


class BITMAPINFO(ctypes.Structure):
    _fields_ = [("bmiHeader", BITMAPINFOHEADER), ("bmiColors", wintypes.DWORD * 3)]


class BITMAPDATA(ctypes.Structure):
    _fields_ = [
        ("Width", ctypes.c_uint),
        ("Height", ctypes.c_uint),
        ("Stride", ctypes.c_int),
        ("PixelFormat", ctypes.c_int),
        ("Scan0", ctypes.c_void_p),
        ("Reserved", ctypes.c_void_p),
    ]


class BLENDFUNCTION(ctypes.Structure):
    _fields_ = [
        ("BlendOp", ctypes.c_byte),
        ("BlendFlags", ctypes.c_byte),
        ("SourceConstantAlpha", ctypes.c_byte),
        ("AlphaFormat", ctypes.c_byte),
    ]


class STARTUP(ctypes.Structure):
    _fields_ = [
        ("GdiplusVersion", ctypes.c_uint32),
        ("DebugEventCallback", ctypes.c_void_p),
        ("SuppressBackgroundThread", wintypes.BOOL),
        ("SuppressExternalCodecs", wintypes.BOOL),
    ]


class WNDCLASSW(ctypes.Structure):
    _fields_ = [
        ("style", wintypes.UINT),
        ("lpfnWndProc", WNDPROC),
        ("cbClsExtra", ctypes.c_int),
        ("cbWndExtra", ctypes.c_int),
        ("hInstance", wintypes.HINSTANCE),
        ("hIcon", wintypes.HICON),
        ("hCursor", wintypes.HANDLE),
        ("hbrBackground", wintypes.HBRUSH),
        ("lpszMenuName", wintypes.LPCWSTR),
        ("lpszClassName", wintypes.LPCWSTR),
    ]


def _gdip(name, argtypes):
    fn = getattr(gdiplus, name)
    fn.restype = ctypes.c_int
    fn.argtypes = argtypes
    return fn


GdiplusStartup = _gdip("GdiplusStartup", [ctypes.POINTER(ctypes.c_ulong), ctypes.POINTER(STARTUP), ctypes.c_void_p])
GdipCreateBitmapFromScan0 = _gdip("GdipCreateBitmapFromScan0", [ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p)])
GdipGetImageGraphicsContext = _gdip("GdipGetImageGraphicsContext", [ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p)])
GdipDeleteGraphics = _gdip("GdipDeleteGraphics", [ctypes.c_void_p])
GdipDisposeImage = _gdip("GdipDisposeImage", [ctypes.c_void_p])
GdipSetSmoothingMode = _gdip("GdipSetSmoothingMode", [ctypes.c_void_p, ctypes.c_int])
GdipSetTextRenderingHint = _gdip("GdipSetTextRenderingHint", [ctypes.c_void_p, ctypes.c_int])
GdipCreateFontFamilyFromName = _gdip("GdipCreateFontFamilyFromName", [ctypes.c_wchar_p, ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p)])
GdipDeleteFontFamily = _gdip("GdipDeleteFontFamily", [ctypes.c_void_p])
GdipCreateFont = _gdip("GdipCreateFont", [ctypes.c_void_p, ctypes.c_float, ctypes.c_int, ctypes.c_int, ctypes.POINTER(ctypes.c_void_p)])
GdipDeleteFont = _gdip("GdipDeleteFont", [ctypes.c_void_p])
GdipCreateStringFormat = _gdip("GdipCreateStringFormat", [ctypes.c_int, ctypes.c_int, ctypes.POINTER(ctypes.c_void_p)])
GdipSetStringFormatFlags = _gdip("GdipSetStringFormatFlags", [ctypes.c_void_p, ctypes.c_int])
GdipDeleteStringFormat = _gdip("GdipDeleteStringFormat", [ctypes.c_void_p])
GdipMeasureString = _gdip("GdipMeasureString", [ctypes.c_void_p, ctypes.c_wchar_p, ctypes.c_int, ctypes.c_void_p, ctypes.POINTER(RECTF), ctypes.c_void_p, ctypes.POINTER(RECTF), ctypes.POINTER(ctypes.c_int), ctypes.POINTER(ctypes.c_int)])
GdipDrawString = _gdip("GdipDrawString", [ctypes.c_void_p, ctypes.c_wchar_p, ctypes.c_int, ctypes.c_void_p, ctypes.POINTER(RECTF), ctypes.c_void_p, ctypes.c_void_p])
GdipCreateSolidFill = _gdip("GdipCreateSolidFill", [ctypes.c_uint, ctypes.POINTER(ctypes.c_void_p)])
GdipDeleteBrush = _gdip("GdipDeleteBrush", [ctypes.c_void_p])
GdipCreatePen1 = _gdip("GdipCreatePen1", [ctypes.c_uint, ctypes.c_float, ctypes.c_int, ctypes.POINTER(ctypes.c_void_p)])
GdipDeletePen = _gdip("GdipDeletePen", [ctypes.c_void_p])
GdipCreatePath = _gdip("GdipCreatePath", [ctypes.c_int, ctypes.POINTER(ctypes.c_void_p)])
GdipDeletePath = _gdip("GdipDeletePath", [ctypes.c_void_p])
GdipAddPathArc = _gdip("GdipAddPathArc", [ctypes.c_void_p, ctypes.c_float, ctypes.c_float, ctypes.c_float, ctypes.c_float, ctypes.c_float, ctypes.c_float])
GdipClosePathFigure = _gdip("GdipClosePathFigure", [ctypes.c_void_p])
GdipFillPath = _gdip("GdipFillPath", [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p])
GdipDrawPath = _gdip("GdipDrawPath", [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p])
GdipBitmapLockBits = _gdip("GdipBitmapLockBits", [ctypes.c_void_p, ctypes.POINTER(GPRECT), ctypes.c_uint, ctypes.c_int, ctypes.POINTER(BITMAPDATA)])
GdipBitmapUnlockBits = _gdip("GdipBitmapUnlockBits", [ctypes.c_void_p, ctypes.POINTER(BITMAPDATA)])

user32.CreateWindowExW.argtypes = [
    wintypes.DWORD, wintypes.LPCWSTR, wintypes.LPCWSTR, wintypes.DWORD,
    ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int,
    wintypes.HWND, wintypes.HMENU, wintypes.HINSTANCE, wintypes.LPVOID,
]
user32.CreateWindowExW.restype = wintypes.HWND
user32.DefWindowProcW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
user32.DefWindowProcW.restype = ctypes.c_ssize_t
user32.UpdateLayeredWindow.argtypes = [
    wintypes.HWND, wintypes.HDC, ctypes.POINTER(POINT), ctypes.POINTER(SIZE),
    wintypes.HDC, ctypes.POINTER(POINT), wintypes.DWORD, ctypes.POINTER(BLENDFUNCTION), wintypes.DWORD,
]
user32.UpdateLayeredWindow.restype = wintypes.BOOL
user32.ShowWindow.argtypes = [wintypes.HWND, ctypes.c_int]
user32.DestroyWindow.argtypes = [wintypes.HWND]
user32.GetDC.restype = wintypes.HDC
user32.GetDC.argtypes = [wintypes.HWND]
user32.ReleaseDC.argtypes = [wintypes.HWND, wintypes.HDC]
user32.SetWindowPos.argtypes = [wintypes.HWND, wintypes.HWND, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_uint]
gdi32.CreateCompatibleDC.restype = wintypes.HDC
gdi32.CreateCompatibleDC.argtypes = [wintypes.HDC]
gdi32.CreateDIBSection.restype = wintypes.HBITMAP
gdi32.CreateDIBSection.argtypes = [wintypes.HDC, ctypes.c_void_p, wintypes.UINT, ctypes.POINTER(ctypes.c_void_p), wintypes.HANDLE, wintypes.DWORD]
gdi32.SelectObject.restype = wintypes.HGDIOBJ
gdi32.SelectObject.argtypes = [wintypes.HDC, wintypes.HGDIOBJ]
gdi32.DeleteObject.argtypes = [wintypes.HGDIOBJ]
gdi32.DeleteDC.argtypes = [wintypes.HDC]


def argb(r, g, b, a=255):
    return (a << 24) | (r << 16) | (g << 8) | b


def load_mining(path):
    """Load mining DB from encrypted Citizen Buddy .cbdata (cache or bundled), or fallback to data.js."""
    import sys
    from pathlib import Path

    overlay_dir = Path(__file__).resolve().parent
    project_root = overlay_dir.parent.parent
    if str(project_root) not in sys.path:
        sys.path.insert(0, str(project_root))

    from server.cbdata_codec import unpack_cbdata

    for cb_path in (
        project_root / "data" / "mining_data_cache.cbdata",
        overlay_dir / "mining-data.cbdata",
    ):
        if cb_path.is_file():
            try:
                return unpack_cbdata(cb_path.read_bytes())
            except Exception:
                pass

    text = Path(path).read_text(encoding="utf-8")
    return json.loads(text[text.find("{"):text.rfind("}") + 1])


def _ores_here(mining, settings):
    method = settings.get("method") or "ship"
    system = settings.get("system") or "stanton"
    place_id = settings.get("place") or "any"
    places = {place["id"]: place for place in mining["places"]}
    found = []
    for ore in mining["ores"]:
        if ore["method"] != method:
            continue
        for spot in ore["spots"]:
            place = places.get(spot["place"])
            if not place or place["system"] != system:
                continue
            if place_id != "any" and place["id"] != place_id:
                continue
            found.append(ore)
            break
    found.sort(key=lambda ore: (ore["base"], ore["name"]))
    return found


def _hits(mining, settings):
    raw = str(settings.get("scan") or "")
    digits = "".join(ch for ch in raw if ch.isdigit() or ch == ".")
    try:
        mass = float(digits) if digits else 0
    except ValueError:
        mass = 0
    if mass <= 0:
        return set()
    method = settings.get("method") or "ship"
    exact = set()
    for ore in mining["ores"]:
        if ore["method"] != method:
            continue
        for count in range(1, int(ore["max"]) + 1):
            if ore["base"] * count == mass:
                exact.add((ore["id"], count))
    return exact


def _route_text(mining, settings):
    if (settings.get("system") or "stanton") != "stanton":
        return ""
    if not settings.get("showRoute"):
        return ""
    try:
        band = int(settings.get("haloBand") or 5)
    except (TypeError, ValueError):
        band = 5
    band = min(10, max(1, band))
    if settings.get("haloMode") == "star":
        marker = mining["halo"]["stantonMarker"]["bands"][band - 1]
        return f"{int(marker['densest']):,} km"
    wanted_from = settings.get("haloFrom") or "HUR-L1"
    wanted_to = settings.get("haloTo") or "ARC-L4"
    for route in mining["halo"]["routes"]:
        if route["from"] == wanted_from and route["to"] == wanted_to:
            return f"{int(route['out'][band - 1]):,} km"
    return ""


def cluster_limit(ore, settings):
    mode = settings.get("tags") or "all"
    limit = int(ore["max"])
    if mode == "base":
        return 1
    if mode == "pair":
        return min(2, limit)
    return limit


def hud_side(settings):
    side = settings.get("hudSide") or "top"
    return side if side in ("top", "left", "right") else "top"


def pack_groups(groups, max_width, gap, group_gap):
    rows = []
    current = []
    used = 0.0
    for group in groups:
        group_w = sum(chip["w"] for chip in group) + gap * max(0, len(group) - 1)
        # A signature chip stays on its own row, ahead of the ore groups.
        alone = any(chip.get("kind") == "read" for chip in group)
        if current and (alone or used + group_gap + group_w > max_width):
            rows.append(current)
            current = []
            used = 0.0
        if current:
            used += group_gap
        current.extend(group)
        used += group_w
        if alone:
            rows.append(current)
            current = []
            used = 0.0
    if current:
        rows.append(current)
    return rows


def pack_chips(chips, max_width, gap):
    """Each ore starts on its own line, then wraps inside the side column."""
    rows = []
    current = []
    used = 0.0
    for chip in chips:
        if chip.get("kind") != "tag" and current:
            rows.append(current)
            current = []
            used = 0.0
        width = chip["w"]
        if current and used + gap + width > max_width:
            rows.append(current)
            current = []
            used = 0.0
        if current:
            used += gap
        current.append(chip)
        used += width
    if current:
        rows.append(current)
    return rows


def trim_rows(rows, chip_h, row_gap, max_h, pad):
    kept = []
    y = pad
    for row in rows:
        if kept and y + chip_h > max_h:
            break
        kept.append(row)
        y += chip_h + row_gap
    return kept


def _same_ids(left, right):
    return sorted(str(item) for item in (left or [])) == sorted(str(item) for item in (right or []))


def preset_matches(settings, preset):
    selected = preset.get("selected") if isinstance(preset.get("selected"), dict) else {}
    current = settings.get("selected") if isinstance(settings.get("selected"), dict) else {}
    try:
        band = int(preset.get("haloBand") or 5)
    except (TypeError, ValueError):
        band = 5
    try:
        current_band = int(settings.get("haloBand") or 5)
    except (TypeError, ValueError):
        current_band = 5
    return (
        (preset.get("system") or "stanton") == (settings.get("system") or "stanton")
        and (preset.get("place") or "any") == (settings.get("place") or "any")
        and (preset.get("method") or "ship") == (settings.get("method") or "ship")
        and bool(preset.get("showRoute")) == bool(settings.get("showRoute"))
        and (preset.get("haloFrom") or "HUR-L1") == (settings.get("haloFrom") or "HUR-L1")
        and (preset.get("haloTo") or "ARC-L4") == (settings.get("haloTo") or "ARC-L4")
        and band == current_band
        and (preset.get("haloMode") or "hud") == (settings.get("haloMode") or "hud")
        and _same_ids(selected.get("ship"), current.get("ship"))
        and _same_ids(selected.get("roc"), current.get("roc"))
        and _same_ids(selected.get("fps"), current.get("fps"))
    )


def preset_label(settings):
    active = settings.get("activePreset") or ""
    presets = settings.get("presets") or []
    if not isinstance(presets, list):
        return ""
    for item in presets:
        if isinstance(item, dict) and item.get("id") == active and preset_matches(settings, item):
            return str(item.get("name") or "")[:24]
    return ""


def _place_name(mining, settings):
    place_id = settings.get("place") or "any"
    if place_id == "any":
        system = settings.get("system") or "stanton"
        for item in mining["systems"]:
            if item["id"] == system:
                return item["name"]
        return "Anywhere"
    for place in mining["places"]:
        if place["id"] == place_id:
            return place["name"]
    return "Anywhere"


class Hud:
    def __init__(self):
        self.hwnd = None
        self.bounds = None
        self._proc = None
        self._token = ctypes.c_ulong()
        self._family = ctypes.c_void_p()
        self._format = ctypes.c_void_p()
        self._scratch_bmp = ctypes.c_void_p()
        self._scratch = ctypes.c_void_p()
        self._fonts = {}
        self.origin = (0, 0)
        self.monitor = (0, 0, 800, 600)
        self.dpi = 96
        self._last_opaque = 0

    def open(self, origin_x, origin_y, width, height):
        self.origin = (int(origin_x), int(origin_y))
        self.monitor = (int(origin_x), int(origin_y), int(width), int(height))
        startup = STARTUP()
        startup.GdiplusVersion = 1
        if GdiplusStartup(ctypes.byref(self._token), ctypes.byref(startup), None) != 0:
            raise RuntimeError("GDI+ failed to start")
        if GdipCreateFontFamilyFromName("Segoe UI", None, ctypes.byref(self._family)) != 0:
            raise RuntimeError("Segoe UI is missing")
        if GdipCreateStringFormat(0, 0, ctypes.byref(self._format)) != 0:
            raise RuntimeError("text format failed")
        GdipSetStringFormatFlags(self._format, 0x1000 | 0x4000 | 0x800)
        if GdipCreateBitmapFromScan0(32, 32, 0, PIXEL_FORMAT_PARGB, None, ctypes.byref(self._scratch_bmp)) != 0:
            raise RuntimeError("measure surface failed")
        if GdipGetImageGraphicsContext(self._scratch_bmp, ctypes.byref(self._scratch)) != 0:
            raise RuntimeError("measure graphics failed")
        GdipSetTextRenderingHint(self._scratch, TEXT_ANTIALIAS)

        def wndproc(hwnd, msg, wparam, lparam):
            return user32.DefWindowProcW(hwnd, msg, wparam, lparam)

        self._proc = WNDPROC(wndproc)
        cls = WNDCLASSW()
        cls.lpfnWndProc = self._proc
        cls.hInstance = ctypes.windll.kernel32.GetModuleHandleW(None)
        cls.lpszClassName = "SCMiningHud"
        user32.RegisterClassW(ctypes.byref(cls))
        self.hwnd = user32.CreateWindowExW(
            WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW | WS_EX_TOPMOST | WS_EX_NOACTIVATE,
            "SCMiningHud",
            "Uboo's Mining HUD",
            WS_POPUP,
            self.origin[0],
            self.origin[1],
            width,
            160,
            None,
            None,
            cls.hInstance,
            None,
        )
        if not self.hwnd:
            raise RuntimeError("HUD window failed")

    def set_monitor(self, origin_x, origin_y, width, height, dpi=96):
        self.origin = (int(origin_x), int(origin_y))
        self.monitor = (int(origin_x), int(origin_y), int(width), int(height))
        try:
            dpi = int(dpi)
        except (TypeError, ValueError):
            dpi = 96
        self.dpi = min(360, max(96, dpi))

    def close(self):
        if self.hwnd:
            user32.DestroyWindow(self.hwnd)
            self.hwnd = None
        for font in self._fonts.values():
            GdipDeleteFont(font)
        self._fonts.clear()
        if self._scratch:
            GdipDeleteGraphics(self._scratch)
            self._scratch = ctypes.c_void_p()
        if self._scratch_bmp:
            GdipDisposeImage(self._scratch_bmp)
            self._scratch_bmp = ctypes.c_void_p()
        if self._format:
            GdipDeleteStringFormat(self._format)
            self._format = ctypes.c_void_p()
        if self._family:
            GdipDeleteFontFamily(self._family)
            self._family = ctypes.c_void_p()

    def raise_top(self):
        if self.hwnd:
            user32.SetWindowPos(self.hwnd, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE)

    def _font(self, size, bold):
        key = (round(size, 1), bold)
        font = self._fonts.get(key)
        if font:
            return font
        font = ctypes.c_void_p()
        style = FONT_BOLD if bold else FONT_REGULAR
        if GdipCreateFont(self._family, ctypes.c_float(size), style, UNIT_PIXEL, ctypes.byref(font)) != 0:
            raise RuntimeError("font failed")
        self._fonts[key] = font
        return font

    def _measure(self, text, size, bold=True):
        font = self._font(size, bold)
        layout = RECTF(0, 0, 4000, 200)
        box = RECTF()
        fitted = ctypes.c_int()
        lines = ctypes.c_int()
        GdipMeasureString(self._scratch, text, -1, font, ctypes.byref(layout), self._format, ctypes.byref(box), ctypes.byref(fitted), ctypes.byref(lines))
        width = box.w if box.w > 1 else max(8, len(text) * size * 0.62)
        height = box.h if box.h > 1 else size
        return width, height

    def _draw_text(self, graphics, text, size, color, x, y, bold=True):
        font = self._font(size, bold)
        brush = ctypes.c_void_p()
        GdipCreateSolidFill(argb(*color), ctypes.byref(brush))
        rect = RECTF(x, y, 2000, size * 2)
        GdipDrawString(graphics, text, -1, font, ctypes.byref(rect), self._format, brush)
        GdipDeleteBrush(brush)

    def _round(self, graphics, x, y, w, h, radius, fill, border=None):
        radius = min(radius, h / 2, w / 2)
        path = ctypes.c_void_p()
        GdipCreatePath(0, ctypes.byref(path))
        diameter = max(1.0, radius * 2)
        GdipAddPathArc(path, x, y, diameter, diameter, 180, 90)
        GdipAddPathArc(path, x + w - diameter, y, diameter, diameter, 270, 90)
        GdipAddPathArc(path, x + w - diameter, y + h - diameter, diameter, diameter, 0, 90)
        GdipAddPathArc(path, x, y + h - diameter, diameter, diameter, 90, 90)
        GdipClosePathFigure(path)
        brush = ctypes.c_void_p()
        GdipCreateSolidFill(argb(*fill), ctypes.byref(brush))
        GdipFillPath(graphics, brush, path)
        GdipDeleteBrush(brush)
        if border:
            pen = ctypes.c_void_p()
            GdipCreatePen1(argb(*border), ctypes.c_float(1.5), UNIT_PIXEL, ctypes.byref(pen))
            GdipDrawPath(graphics, pen, path)
            GdipDeletePen(pen)
        GdipDeletePath(path)

    def update(self, mining, settings, menu_key, menu_open, hidden):
        if not self.hwnd:
            return
        if hidden:
            user32.ShowWindow(self.hwnd, SW_HIDE)
            return
        scale = 1.0
        try:
            scale = max(0.85, min(1.4, float(settings.get("scale") or 100) / 100))
        except (TypeError, ValueError):
            scale = 1.0
        # A 4K screen at 200% is 192 DPI. Draw twice as large so the tags match a 1080p screen.
        scale *= max(96, min(360, int(getattr(self, "dpi", 96) or 96))) / 96

        def px(value):
            return value * scale

        chip_h = px(34)
        gap = px(6)
        chosen = set((settings.get("selected") or {}).get(settings.get("method") or "ship") or [])
        reading = settings.get("reading")
        if not isinstance(reading, dict):
            reading = {}
        read_on = bool(settings.get("readSignature"))
        found = read_on and reading.get("status") == "found"
        hits = _hits(mining, settings)
        if found:
            mass = reading.get("mass")
            if isinstance(mass, (int, float)) and not isinstance(mass, bool) and mass > 0:
                scanned = dict(settings)
                scanned["scan"] = mass
                hits = hits | _hits(mining, scanned)
        groups = []
        label = str(reading.get("text") or "").strip()
        if found and label:
            label = label.upper()
            detail = str(reading.get("detail") or "").strip()
            mark = f"[{detail}]" if detail else ""
            mark_w = self._measure(mark, px(18))[0] if mark else 0
            name_w, _name_h = self._measure(label, px(12))
            between = px(8) if mark else 0
            groups.append([{
                "kind": "read",
                "text": label,
                "detail": detail,
                "detail_w": mark_w,
                "color": CYAN,
                "hit": True,
                "w": px(10) + mark_w + between + name_w + px(10),
            }])
        for ore in _ores_here(mining, settings):
            if ore["id"] not in chosen:
                continue
            color = RARITY.get(ore["rarity"], RARITY["common"])
            name = ore["name"].upper()
            name_w, _name_h = self._measure(name, px(12))
            tell = str(ore.get("tell") or "")
            tell_w = self._measure(tell, px(11), bold=False)[0] if tell else 0
            vol = bool(ore.get("volatile"))
            ore_hit = any((ore["id"], count) in hits for count in range(1, int(ore["max"]) + 1))
            chips = [{
                "kind": "name",
                "text": name,
                "tell": tell,
                "tell_color": TELL_INK.get(ore["id"], TELL_FALLBACK),
                "name_w": name_w,
                "vol": vol,
                "color": color,
                "hit": ore_hit,
                "w": name_w + px(20) + (px(8) + tell_w if tell else 0) + (px(28) if vol else 0),
            }]
            for count in range(1, cluster_limit(ore, settings) + 1):
                label = f"{ore['base'] * count:,}"
                mult = f"×{count}" if ore["max"] > 1 else ""
                label_w, _label_h = self._measure(label, px(18))
                mult_w = self._measure(mult, px(10))[0] if mult else 0
                chips.append({
                    "kind": "tag",
                    "text": label,
                    "mult": mult,
                    "color": color,
                    "hit": (ore["id"], count) in hits,
                    "w": px(8) + px(16) + px(7) + label_w + (px(4) + mult_w if mult else 0) + px(12),
                })
            groups.append(chips)

        hunt = preset_label(settings)
        where = _place_name(mining, settings)
        hint = f"{where}  ·  {hunt}  ·  {menu_key}" if hunt else f"{where}  ·  {menu_key}"
        hint_w, _hint_h = self._measure(hint, px(12))
        groups.append([{"kind": "hint", "text": hint, "color": MUTED, "w": hint_w + px(20)}])
        route = _route_text(mining, settings)
        if route:
            route_w, _route_h = self._measure(route, px(16))
            groups.append([{"kind": "route", "text": route, "color": CYAN, "w": route_w + px(20)}])

        side = hud_side(settings)
        margin = int(px(16))
        menu_push = int(px(400))
        if side == "top":
            left_bound = px(400) if menu_open else px(16)
            right_bound = self.monitor[2] - px(16)
            rows = pack_groups(groups, max(px(200), right_bound - left_bound), gap, px(10))
            rows = trim_rows(rows, chip_h, px(8), self.monitor[3] - margin, px(12))
            width = int(self.monitor[2])
            height = int(px(12) + len(rows) * (chip_h + px(8)) + px(4))
            height = max(height, int(px(56)))
            origin_x = self.monitor[0]
            origin_y = self.monitor[1]
            bitmap = self._paint(width, height, rows, left_bound, right_bound, chip_h, scale, True)
        else:
            column = min(px(560), max(px(220), self.monitor[2] - menu_push - margin * 2))
            flat = [chip for group in groups for chip in group]
            rows = pack_chips(flat, column, gap)
            rows = trim_rows(rows, chip_h, px(8), self.monitor[3] - margin * 2, px(12))
            widest = 0.0
            for row in rows:
                widest = max(widest, sum(chip["w"] for chip in row) + gap * max(0, len(row) - 1))
            width = max(int(px(80)), int(widest + px(8)))
            height = int(px(12) + max(1, len(rows)) * (chip_h + px(8)) + px(4))
            height = min(height, int(self.monitor[3] - margin))
            if side == "left":
                origin_x = self.monitor[0] + (menu_push if menu_open else margin)
            else:
                origin_x = self.monitor[0] + self.monitor[2] - width - margin
            origin_y = self.monitor[1] + margin
            origin_x = max(self.monitor[0], min(int(origin_x), self.monitor[0] + self.monitor[2] - width))
            bitmap = self._paint(width, height, rows, px(4), 0, chip_h, scale, False)
        self._present(bitmap, width, height, int(origin_x), int(origin_y))
        GdipDisposeImage(bitmap)
        user32.ShowWindow(self.hwnd, SW_SHOWNOACTIVATE)

    def _paint(self, width, height, rows, left_bound, right_bound, chip_h, scale, center):
        bitmap = ctypes.c_void_p()
        if GdipCreateBitmapFromScan0(width, height, 0, PIXEL_FORMAT_ARGB, None, ctypes.byref(bitmap)) != 0:
            raise RuntimeError("HUD bitmap failed")
        graphics = ctypes.c_void_p()
        if GdipGetImageGraphicsContext(bitmap, ctypes.byref(graphics)) != 0:
            GdipDisposeImage(bitmap)
            raise RuntimeError("HUD graphics failed")
        GdipSetSmoothingMode(graphics, SMOOTHING_ANTIALIAS)
        GdipSetTextRenderingHint(graphics, TEXT_ANTIALIAS)
        y = 12 * scale
        gap = 6 * scale
        for row in rows:
            row_w = sum(chip["w"] for chip in row) + gap * max(0, len(row) - 1)
            if center:
                x = left_bound + max(0, (right_bound - left_bound - row_w) / 2)
            else:
                x = left_bound
            for chip in row:
                self._chip(graphics, chip, x, y, chip_h, scale)
                x += chip["w"] + gap
            y += chip_h + 8 * scale
        GdipDeleteGraphics(graphics)
        return bitmap

    def _chip(self, graphics, chip, x, y, chip_h, scale):
        kind = chip["kind"]
        border = (255, 255, 255) if chip.get("hit") else chip["color"]
        if kind == "hint":
            border = (90, 70, 52)
        self._round(graphics, x, y, chip["w"], chip_h, 10 * scale, CHIP, border)
        if kind == "name":
            self._draw_text(graphics, chip["text"], 12 * scale, chip["color"], x + 10 * scale, y + 8 * scale)
            if chip.get("tell"):
                tell_x = x + 10 * scale + chip.get("name_w", 0) + 8 * scale
                self._draw_text(graphics, chip["tell"], 11 * scale, chip.get("tell_color") or TELL_FALLBACK, tell_x, y + 10 * scale, bold=False)
            if chip.get("vol"):
                vol_x = x + chip["w"] - 32 * scale
                self._draw_text(graphics, "VOL", 9 * scale, DANGER, vol_x, y + 11 * scale)
            return
        if kind == "tag":
            square = 16 * scale
            self._round(graphics, x + 8 * scale, y + (chip_h - square) / 2, square, square, 4 * scale, chip["color"], None)
            self._draw_text(graphics, chip["text"], 18 * scale, TEXT, x + 8 * scale + square + 7 * scale, y + 6 * scale)
            if chip.get("mult"):
                mult_w = self._measure(chip["mult"], 10 * scale)[0]
                self._draw_text(graphics, chip["mult"], 10 * scale, chip["color"], x + chip["w"] - 12 * scale - mult_w, y + 12 * scale)
            return
        if kind == "read":
            cursor = x + 10 * scale
            detail = str(chip.get("detail") or "")
            if detail:
                self._draw_text(graphics, f"[{detail}]", 18 * scale, TEXT, cursor, y + 6 * scale)
                cursor += (chip.get("detail_w") or 0) + 8 * scale
            self._draw_text(graphics, chip["text"], 12 * scale, chip["color"], cursor, y + (10 * scale if detail else 8 * scale))
            return
        self._draw_text(graphics, chip["text"], 12 * scale if kind == "hint" else 16 * scale, chip["color"], x + 10 * scale, y + 8 * scale)

    def _present(self, bitmap, width, height, origin_x, origin_y):
        data = BITMAPDATA()
        rect = GPRECT(0, 0, width, height)
        if GdipBitmapLockBits(bitmap, ctypes.byref(rect), LOCK_READ, PIXEL_FORMAT_ARGB, ctypes.byref(data)) != 0:
            raise RuntimeError("HUD lock failed")
        screen = user32.GetDC(0)
        mem = gdi32.CreateCompatibleDC(screen)
        info = BITMAPINFO()
        info.bmiHeader.biSize = ctypes.sizeof(BITMAPINFOHEADER)
        info.bmiHeader.biWidth = width
        info.bmiHeader.biHeight = -height
        info.bmiHeader.biPlanes = 1
        info.bmiHeader.biBitCount = 32
        info.bmiHeader.biCompression = BI_RGB
        bits = ctypes.c_void_p()
        dib = gdi32.CreateDIBSection(screen, ctypes.byref(info), DIB_RGB_COLORS, ctypes.byref(bits), None, 0)
        old = gdi32.SelectObject(mem, dib)
        src = data.Scan0 or 0
        row_bytes = width * 4
        opaque = 0
        for row in range(height):
            source = src + row * data.Stride
            dest = bits.value + row * row_bytes
            raw = (ctypes.c_ubyte * row_bytes).from_address(source)
            out = (ctypes.c_ubyte * row_bytes).from_address(dest)
            for index in range(0, row_bytes, 4):
                blue = raw[index]
                green = raw[index + 1]
                red = raw[index + 2]
                alpha = raw[index + 3]
                if alpha < 8 and (red or green or blue):
                    alpha = 255
                if alpha:
                    opaque += 1
                out[index] = blue * alpha // 255
                out[index + 1] = green * alpha // 255
                out[index + 2] = red * alpha // 255
                out[index + 3] = alpha
        self._last_opaque = opaque
        GdipBitmapUnlockBits(bitmap, ctypes.byref(data))
        user32.SetWindowPos(self.hwnd, HWND_TOPMOST, int(origin_x), int(origin_y), int(width), int(height), SWP_NOACTIVATE)
        origin = POINT(int(origin_x), int(origin_y))
        size = SIZE(int(width), int(height))
        zero = POINT(0, 0)
        blend = BLENDFUNCTION(AC_SRC_OVER, 0, 255, AC_SRC_ALPHA)
        ok = user32.UpdateLayeredWindow(self.hwnd, screen, ctypes.byref(origin), ctypes.byref(size), mem, ctypes.byref(zero), 0, ctypes.byref(blend), ULW_ALPHA)
        gdi32.SelectObject(mem, old)
        gdi32.DeleteObject(dib)
        gdi32.DeleteDC(mem)
        user32.ReleaseDC(0, screen)
        if not ok:
            raise RuntimeError("UpdateLayeredWindow failed")
        self.bounds = (int(origin_x), int(origin_y), int(width), int(height))
