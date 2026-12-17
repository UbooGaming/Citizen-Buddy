"""Read on-screen text with Windows.Media.Ocr.

Windows OCR ships with Windows 10 and 11. The overlay bundles the Python bindings.
Nothing is sent off the PC.
"""

import threading

# RPC_E_CHANGED_MODE: the thread already has an apartment, so keep using it.
_CHANGED_MODE = -2147417850
# Engine class missing or the OCR language pack is not installed.
_MISSING_ENGINE = {
    -2147221164,  # REGDB_E_CLASSNOTREG
    0x80040154,
    -2147467262,  # E_NOINTERFACE
    0x80004002,
    126,
    127,
}

_tls = threading.local()
_apis = None


class _Unavailable(Exception):
    """WinRT projections or the Windows OCR engine are not installed."""


def _load():
    global _apis
    if _apis is not None:
        return _apis
    # Literal imports so a one-file build can trace the WinRT projections.
    import winrt.runtime
    import winrt.windows.foundation
    import winrt.windows.foundation.collections
    import winrt.windows.globalization
    import winrt.windows.graphics.imaging
    import winrt.windows.media.ocr
    import winrt.windows.storage.streams
    from winrt.runtime import ApartmentType, init_apartment
    from winrt.windows.globalization import Language
    from winrt.windows.graphics.imaging import BitmapAlphaMode, BitmapPixelFormat, SoftwareBitmap
    from winrt.windows.media.ocr import OcrEngine
    from winrt.windows.storage.streams import DataWriter

    _apis = {
        "ApartmentType": ApartmentType,
        "init_apartment": init_apartment,
        "Language": Language,
        "BitmapAlphaMode": BitmapAlphaMode,
        "BitmapPixelFormat": BitmapPixelFormat,
        "SoftwareBitmap": SoftwareBitmap,
        "OcrEngine": OcrEngine,
        "DataWriter": DataWriter,
    }
    return _apis


def _is_unavailable(exc: BaseException) -> bool:
    if isinstance(exc, ImportError):
        return True
    winerror = getattr(exc, "winerror", None)
    if winerror in _MISSING_ENGINE:
        return True
    text = str(exc).lower()
    return "class not registered" in text or "module could not be found" in text


def _ensure_apartment(apis) -> None:
    if getattr(_tls, "apartment", False):
        return
    try:
        # Background recognize() has no message pump, so this thread is MTA.
        apis["init_apartment"](apis["ApartmentType"].MULTI_THREADED)
    except OSError as exc:
        if getattr(exc, "winerror", None) not in (_CHANGED_MODE, 0x80010106):
            raise
    _tls.apartment = True


def _create_engine(apis):
    OcrEngine = apis["OcrEngine"]
    Language = apis["Language"]
    engine = OcrEngine.try_create_from_user_profile_languages()
    if engine is not None:
        return engine
    tags = ["en-US", "en"]
    try:
        for lang in OcrEngine.available_recognizer_languages:
            tag = lang.language_tag
            if tag.lower().startswith("en") and tag not in tags:
                tags.append(tag)
    except Exception:
        pass
    for tag in tags:
        try:
            lang = Language(tag)
            if not OcrEngine.is_language_supported(lang):
                continue
            engine = OcrEngine.try_create_from_language(lang)
        except Exception:
            continue
        if engine is not None:
            return engine
    return None


def _get_engine():
    try:
        apis = _load()
    except Exception as exc:
        if _is_unavailable(exc):
            raise _Unavailable() from exc
        raise
    _ensure_apartment(apis)
    if getattr(_tls, "have_engine", False):
        return _tls.engine
    try:
        engine = _create_engine(apis)
    except Exception as exc:
        if _is_unavailable(exc):
            raise _Unavailable() from exc
        raise
    # WinRT objects stay on the thread that created them.
    _tls.engine = engine
    _tls.have_engine = True
    return engine


def _reset_engine() -> None:
    _tls.have_engine = False
    _tls.engine = None


def _close(obj) -> None:
    close = getattr(obj, "close", None)
    if not callable(close):
        return
    try:
        close()
    except Exception:
        pass


def _wait(operation):
    """Finish a WinRT async operation. This projection has .get(); older ones are awaitable."""
    get = getattr(operation, "get", None)
    if callable(get):
        return get()
    import asyncio

    if asyncio.iscoroutine(operation):
        return asyncio.run(operation)

    async def _drive():
        return await operation

    return asyncio.run(_drive())


def _checked(bgra, width, height) -> bytearray:
    if (
        isinstance(width, bool)
        or isinstance(height, bool)
        or not isinstance(width, int)
        or not isinstance(height, int)
        or width < 1
        or height < 1
    ):
        raise ValueError("width and height must be integers >= 1")
    try:
        view = memoryview(bgra)
        if view.format != "B":
            view = view.cast("B")
    except (TypeError, ValueError) as exc:
        raise ValueError("bgra must be a byte buffer") from exc
    expected = width * height * 4
    if view.nbytes != expected:
        raise ValueError(
            f"buffer length {view.nbytes} is not width*height*4 ({width}*{height}*4)"
        )
    # GDI captures leave alpha at 0. Opaque alpha keeps the RGB in every pixel mode.
    pixels = bytearray(view)
    pixels[3::4] = b"\xff" * (expected // 4)
    return pixels


def _swap_rb(pixels: bytearray) -> bytearray:
    swapped = bytearray(pixels)
    swapped[0::4], swapped[2::4] = swapped[2::4], swapped[0::4]
    return swapped


def _copy_bitmap(apis, pixels, fmt, width, height):
    SoftwareBitmap = apis["SoftwareBitmap"]
    alpha = apis["BitmapAlphaMode"].IGNORE
    try:
        return SoftwareBitmap.create_copy_from_buffer(pixels, fmt, width, height, alpha)
    except TypeError:
        writer = apis["DataWriter"]()
        try:
            writer.write_bytes(bytes(pixels))
            buffer = writer.detach_buffer()
            try:
                return SoftwareBitmap.create_copy_from_buffer(buffer, fmt, width, height, alpha)
            except TypeError:
                return SoftwareBitmap.create_copy_from_buffer(buffer, fmt, width, height)
        finally:
            _close(writer)


def _as_bgra8(apis, bitmap):
    formats = apis["BitmapPixelFormat"]
    if bitmap.bitmap_pixel_format in (formats.BGRA8, formats.GRAY8):
        return bitmap
    SoftwareBitmap = apis["SoftwareBitmap"]
    alpha = apis["BitmapAlphaMode"].IGNORE
    try:
        converted = SoftwareBitmap.convert(bitmap, formats.BGRA8, alpha)
    except TypeError:
        converted = SoftwareBitmap.convert(bitmap, formats.BGRA8)
    if converted is not bitmap:
        _close(bitmap)
    return converted


def _bitmap(apis, pixels, width, height):
    """OCR reads Gray8 or Bgra8. The capture is already BGRA; RGBA8 is the fallback."""
    formats = apis["BitmapPixelFormat"]
    try:
        bitmap = _copy_bitmap(apis, pixels, formats.BGRA8, width, height)
    except TypeError:
        raise
    except Exception:
        rgba = _copy_bitmap(apis, _swap_rb(pixels), formats.RGBA8, width, height)
        try:
            return _as_bgra8(apis, rgba)
        except Exception:
            _close(rgba)
            raise
    return _as_bgra8(apis, bitmap)


def _separate(pixels: bytearray, width: int, height: int) -> bytearray:
    """Black glyphs on white.

    Ship HUDs recolor the signature. Orange on the cyan mining field can
    share the sky's brightness, so a grayscale OCR pass sees an empty frame.
    A pixel is ink when it sits far from the average color around it. The
    window is wider than a digit, so the average stays the sky, the rock,
    or the dashboard instead of the glyph.
    """
    radius = max(8, min(36, max(width, height) // 28 or 8))
    limit = 70 * 70
    src = memoryview(pixels)
    stride = width + 1
    cells = (height + 1) * stride
    blue = [0] * cells
    green = [0] * cells
    red = [0] * cells
    for y in range(height):
        sum_b = sum_g = sum_r = 0
        row = y * width * 4
        below = (y + 1) * stride
        above = y * stride
        for x in range(width):
            i = row + (x << 2)
            sum_b += src[i]
            sum_g += src[i + 1]
            sum_r += src[i + 2]
            at = below + x + 1
            blue[at] = blue[above + x + 1] + sum_b
            green[at] = green[above + x + 1] + sum_g
            red[at] = red[above + x + 1] + sum_r

    out = bytearray(b"\xff\xff\xff\xff") * (width * height)
    dst = memoryview(out)
    last_x = width - 1
    last_y = height - 1
    for y in range(height):
        y1 = 0 if y < radius else y - radius
        y2 = last_y if y + radius >= height else y + radius
        y1s = y1 * stride
        y2s = (y2 + 1) * stride
        row = y * width
        for x in range(width):
            x1 = 0 if x < radius else x - radius
            x2 = last_x if x + radius >= width else x + radius
            area = (x2 - x1 + 1) * (y2 - y1 + 1)
            a = y2s + x2 + 1
            b = y1s + x2 + 1
            c = y2s + x1
            d = y1s + x1
            i = (row + x) << 2
            db = src[i] * area - (blue[a] - blue[b] - blue[c] + blue[d])
            dg = src[i + 1] * area - (green[a] - green[b] - green[c] + green[d])
            dr = src[i + 2] * area - (red[a] - red[b] - red[c] + red[d])
            if db * db + dg * dg + dr * dr > limit * area * area:
                dst[i] = 0
                dst[i + 1] = 0
                dst[i + 2] = 0
    return out


def _pixels(value) -> int:
    return int(round(float(value)))


def _words(result) -> list:
    found = []
    for line in result.lines:
        for word in line.words:
            rect = word.bounding_rect
            if callable(rect):
                rect = rect()
            found.append({
                "text": word.text or "",
                "x": _pixels(rect.x),
                "y": _pixels(rect.y),
                "w": _pixels(rect.width),
                "h": _pixels(rect.height),
            })
    return found


def _run(engine, pixels, width, height) -> list:
    bitmap = _bitmap(_load(), pixels, width, height)
    operation = None
    try:
        operation = engine.recognize_async(bitmap)
        return _words(_wait(operation))
    finally:
        _close(operation)
        _close(bitmap)


def _recognize_once(pixels, width, height) -> list:
    engine = _get_engine()
    if engine is None:
        raise _Unavailable()
    return _run(engine, pixels, width, height)


def engine_status() -> str:
    """Return 'ready', or 'missing' if the WinRT OCR packages or the Windows OCR engine cannot be created, or 'error: ...' for an unexpected failure. Never raise."""
    try:
        engine = _get_engine()
    except _Unavailable:
        return "missing"
    except Exception as exc:
        return f"error: {type(exc).__name__}: {exc}"
    if engine is None:
        return "missing"
    return "ready"


def prepare_bgra(bgra: bytes, width: int, height: int) -> bytes:
    """Turn colored HUD glyphs into black-on-white before a scale or OCR pass."""
    return bytes(_separate(_checked(bgra, width, height), width, height))


def recognize(bgra: bytes, width: int, height: int, prepared: bool = False) -> list:
    """Run Windows.Media.Ocr on a top-down BGRA buffer.
    Return a list of {text, x, y, w, h} in pixels of THIS buffer (one item per word).
    Return [] when the engine is missing. Do not raise just because OCR is unavailable.
    Raise ValueError if the buffer length is not width*height*4 or dimensions are < 1.
    Pass prepared=True when prepare_bgra already ran on this buffer.
    """
    pixels = _checked(bgra, width, height)
    if not prepared:
        pixels = _separate(pixels, width, height)
    try:
        return _recognize_once(pixels, width, height)
    except _Unavailable:
        return []
    except Exception:
        _reset_engine()
        try:
            return _recognize_once(pixels, width, height)
        except _Unavailable:
            return []
