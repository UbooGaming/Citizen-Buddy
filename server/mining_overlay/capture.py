"""Screen grab and BGRA buffer edits for optional OCR.

The overlay blanks its own rectangle before calling grab_bgra.
This module only copies pixels and paints rectangles.
"""

import ctypes
from ctypes import wintypes

user32 = ctypes.WinDLL("user32", use_last_error=True)
gdi32 = ctypes.WinDLL("gdi32", use_last_error=True)

SRCCOPY = 0x00CC0020
CAPTUREBLT = 0x40000000
BI_RGB = 0
DIB_RGB_COLORS = 0
_MAX_SIDE = 8000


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


user32.GetDC.argtypes = [wintypes.HWND]
user32.GetDC.restype = wintypes.HDC
user32.ReleaseDC.argtypes = [wintypes.HWND, wintypes.HDC]
user32.ReleaseDC.restype = ctypes.c_int

gdi32.CreateCompatibleDC.argtypes = [wintypes.HDC]
gdi32.CreateCompatibleDC.restype = wintypes.HDC
gdi32.CreateDIBSection.argtypes = [
    wintypes.HDC,
    ctypes.c_void_p,
    wintypes.UINT,
    ctypes.POINTER(ctypes.c_void_p),
    wintypes.HANDLE,
    wintypes.DWORD,
]
gdi32.CreateDIBSection.restype = wintypes.HBITMAP
gdi32.SelectObject.argtypes = [wintypes.HDC, wintypes.HGDIOBJ]
gdi32.SelectObject.restype = wintypes.HGDIOBJ
gdi32.DeleteObject.argtypes = [wintypes.HGDIOBJ]
gdi32.DeleteObject.restype = wintypes.BOOL
gdi32.DeleteDC.argtypes = [wintypes.HDC]
gdi32.DeleteDC.restype = wintypes.BOOL
gdi32.BitBlt.argtypes = [
    wintypes.HDC,
    ctypes.c_int,
    ctypes.c_int,
    ctypes.c_int,
    ctypes.c_int,
    wintypes.HDC,
    ctypes.c_int,
    ctypes.c_int,
    wintypes.DWORD,
]
gdi32.BitBlt.restype = wintypes.BOOL


def _raise(what: str) -> None:
    code = ctypes.get_last_error()
    raise OSError(f"{what} failed (winerror {code})")


def _clip(x: int, y: int, w: int, h: int, width: int, height: int):
    """Return inclusive-exclusive pixel bounds, or None if nothing remains."""
    if w < 1 or h < 1 or width < 1 or height < 1:
        return None
    x0 = int(x)
    y0 = int(y)
    x1 = x0 + int(w)
    y1 = y0 + int(h)
    if x0 < 0:
        x0 = 0
    if y0 < 0:
        y0 = 0
    if x1 > width:
        x1 = width
    if y1 > height:
        y1 = height
    if x0 >= x1 or y0 >= y1:
        return None
    return x0, y0, x1, y1


def grab_bgra(x: int, y: int, width: int, height: int) -> bytes:
    """BitBlt from the screen into a top-down BGRA buffer, length width*height*4.
    x,y are virtual screen coordinates (can be negative on a left monitor).
    Raise OSError if the DC or blit fails. Return b'' if width or height < 1.
    Reject width or height above 8000.
    """
    width = int(width)
    height = int(height)
    if width < 1 or height < 1:
        return b""
    if width > _MAX_SIDE or height > _MAX_SIDE:
        raise ValueError("width and height must be <= 8000")
    x = int(x)
    y = int(y)
    screen = None
    mem = None
    dib = None
    old = None
    try:
        screen = user32.GetDC(0)
        if not screen:
            _raise("GetDC")
        mem = gdi32.CreateCompatibleDC(screen)
        if not mem:
            _raise("CreateCompatibleDC")
        info = BITMAPINFO()
        info.bmiHeader.biSize = ctypes.sizeof(BITMAPINFOHEADER)
        info.bmiHeader.biWidth = width
        info.bmiHeader.biHeight = -height  # top-down: row 0 is the top
        info.bmiHeader.biPlanes = 1
        info.bmiHeader.biBitCount = 32
        info.bmiHeader.biCompression = BI_RGB
        info.bmiHeader.biSizeImage = width * height * 4
        bits = ctypes.c_void_p()
        dib = gdi32.CreateDIBSection(screen, ctypes.byref(info), DIB_RGB_COLORS, ctypes.byref(bits), None, 0)
        if not dib or not bits:
            _raise("CreateDIBSection")
        old = gdi32.SelectObject(mem, dib)
        if not old:
            _raise("SelectObject")
        # CAPTUREBLT includes layered windows. Callers blank the overlay first.
        if not gdi32.BitBlt(mem, 0, 0, width, height, screen, x, y, SRCCOPY | CAPTUREBLT):
            _raise("BitBlt")
        return ctypes.string_at(bits.value, width * height * 4)
    finally:
        try:
            if mem and old:
                gdi32.SelectObject(mem, old)
            if dib:
                gdi32.DeleteObject(dib)
            if mem:
                gdi32.DeleteDC(mem)
        finally:
            if screen:
                user32.ReleaseDC(0, screen)


def paint_rects(bgra: bytes, width: int, height: int, rects, color=(0, 0, 0, 255)) -> bytes:
    """Return a NEW buffer. Fill each (x, y, w, h) with color (R, G, B, A) stored as BGRA.
    Clip to the buffer. Ignore bad rects. Do not mutate the input.
    color alpha is written into the alpha byte but callers mostly care about RGB.
    """
    out = bytearray(bgra)
    if width < 1 or height < 1 or not rects:
        return bytes(out)
    red = int(color[0])
    green = int(color[1])
    blue = int(color[2])
    alpha = int(color[3]) if len(color) > 3 else 255
    pixel = bytes((blue, green, red, alpha))
    stride = width * 4
    for rect in rects:
        try:
            rx, ry, rw, rh = rect
            bounds = _clip(rx, ry, rw, rh, width, height)
        except (TypeError, ValueError):
            continue
        if bounds is None:
            continue
        x0, y0, x1, y1 = bounds
        row_fill = pixel * (x1 - x0)
        span = (x1 - x0) * 4
        for row in range(y0, y1):
            start = row * stride + x0 * 4
            out[start:start + span] = row_fill
    return bytes(out)


def crop_bgra(bgra: bytes, width: int, height: int, x: int, y: int, cw: int, ch: int) -> tuple:
    """Return (bytes, cw, ch) clipped to the buffer. Empty bytes and 0,0 if the clip is empty."""
    try:
        bounds = _clip(x, y, cw, ch, width, height)
    except (TypeError, ValueError):
        return b"", 0, 0
    if bounds is None:
        return b"", 0, 0
    x0, y0, x1, y1 = bounds
    out_w = x1 - x0
    out_h = y1 - y0
    src = memoryview(bgra)
    row_bytes = out_w * 4
    src_stride = width * 4
    out = bytearray(out_w * out_h * 4)
    dst = memoryview(out)
    for row in range(out_h):
        s = (y0 + row) * src_stride + x0 * 4
        d = row * row_bytes
        dst[d:d + row_bytes] = src[s:s + row_bytes]
    return bytes(out), out_w, out_h


def label_boxes(bgra: bytes, width: int, height: int, limit: int = 5) -> list:
    """Small bright clusters, nearest the middle of the frame first.

    A scan marker such as 6,800 is about 10 pixels tall. Pad each cluster so
    the chip includes the pill around the digits. Skip a cluster that is
    too small to be a number or large enough to be a panel.
    """
    try:
        width = int(width)
        height = int(height)
    except (TypeError, ValueError):
        return []
    if isinstance(bgra, (bytes, bytearray)) and width >= 40 and height >= 40 and len(bgra) == width * height * 4:
        src = memoryview(bgra)
    else:
        return []
    stride = width + 1
    integral = [0] * ((height + 1) * stride)
    lum = [0] * (width * height)
    for y in range(height):
        total = 0
        row = y * width * 4
        above = y * stride
        below = (y + 1) * stride
        for x in range(width):
            i = row + (x << 2)
            value = (src[i] * 29 + src[i + 1] * 150 + src[i + 2] * 77) >> 8
            lum[y * width + x] = value
            total += value
            integral[below + x + 1] = integral[above + x + 1] + total

    x_lo = max(1, width // 25)
    x_hi = width - x_lo
    y_lo = max(1, height // 16)
    y_hi = min(height - 1, int(height * 0.74))
    radius = 6
    mask = bytearray(width * height)
    for y in range(y_lo, y_hi):
        y1 = y - radius if y >= radius else 0
        y2 = y + radius if y + radius < height else height - 1
        y1s = y1 * stride
        y2s = (y2 + 1) * stride
        row = y * width
        for x in range(x_lo, x_hi):
            here = lum[row + x]
            if here < 80:
                continue
            x1 = x - radius if x >= radius else 0
            x2 = x + radius if x + radius < width else width - 1
            area = (x2 - x1 + 1) * (y2 - y1 + 1)
            window = integral[y2s + x2 + 1] - integral[y1s + x2 + 1] - integral[y2s + x1] + integral[y1s + x1]
            if here * area > window + 26 * area:
                mask[row + x] = 1

    seen = bytearray(width * height)
    raw = []
    for y in range(y_lo, y_hi):
        row = y * width
        for x in range(x_lo, x_hi):
            start = row + x
            if not mask[start] or seen[start]:
                continue
            stack = [(x, y)]
            seen[start] = 1
            minx = maxx = x
            miny = maxy = y
            count = 0
            spilled = False
            while stack:
                cx, cy = stack.pop()
                count += 1
                if count > 2500:
                    spilled = True
                    break
                if cx < minx:
                    minx = cx
                if cx > maxx:
                    maxx = cx
                if cy < miny:
                    miny = cy
                if cy > maxy:
                    maxy = cy
                for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                    if nx < x_lo or ny < y_lo or nx >= x_hi or ny >= y_hi:
                        continue
                    j = ny * width + nx
                    if mask[j] and not seen[j]:
                        seen[j] = 1
                        stack.append((nx, ny))
            bw = maxx - minx + 1
            bh = maxy - miny + 1
            if spilled or count < 12 or not (16 <= bw <= 180 and 8 <= bh <= 40):
                continue
            raw.append((minx, miny, bw, bh))

    merged = []
    for box in raw:
        bx, by, bw, bh = box
        placed = False
        for index, other in enumerate(merged):
            ox, oy, ow, oh = other
            if bx - 14 <= ox + ow and ox - 14 <= bx + bw and by - 14 <= oy + oh and oy - 14 <= by + bh:
                nx = min(bx, ox)
                ny = min(by, oy)
                merged[index] = (nx, ny, max(bx + bw, ox + ow) - nx, max(by + bh, oy + oh) - ny)
                placed = True
                break
        if not placed:
            merged.append(box)

    pad = 40
    cx = width / 2
    cy = height / 2
    padded = []
    for x, y, bw, bh in merged:
        if bw > 200 or bh > 80:
            continue
        x0 = max(0, x - pad)
        y0 = max(0, y - pad)
        x1 = min(width, x + bw + pad)
        y1 = min(height, y + bh + pad)
        dist = (x + bw / 2 - cx) ** 2 + (y + bh / 2 - cy) ** 2
        padded.append((dist, x0, y0, x1 - x0, y1 - y0))
    padded.sort()
    return [(x, y, bw, bh) for _dist, x, y, bw, bh in padded[: max(1, int(limit))]]


def scale_bgra(bgra: bytes, width: int, height: int, dst_w: int, dst_h: int) -> bytes:
    """Nearest-neighbor scale. Used so small HUD digits get larger before OCR.
    Return b'' if any dimension < 1. Pure Python is OK if you sample with memoryview;
    keep it correct rather than clever. A 1920x1080 to 960x540 should finish in a few seconds.
    """
    width = int(width)
    height = int(height)
    dst_w = int(dst_w)
    dst_h = int(dst_h)
    if width < 1 or height < 1 or dst_w < 1 or dst_h < 1:
        return b""
    src_px = memoryview(bgra).cast("I")
    out = bytearray(dst_w * dst_h * 4)
    dst_px = memoryview(out).cast("I")
    xs = [x * width // dst_w for x in range(dst_w)]
    for dy in range(dst_h):
        sbase = (dy * height // dst_h) * width
        dbase = dy * dst_w
        for dx, sx in enumerate(xs):
            dst_px[dbase + dx] = src_px[sbase + sx]
    return bytes(out)
