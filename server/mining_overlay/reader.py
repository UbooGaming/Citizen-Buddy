"""Read the mining scanner signature off the game view. No screenshots are saved."""

import threading
import time

from capture import crop_bgra, grab_bgra, label_boxes, paint_rects, scale_bgra
from ocr_engine import engine_status, prepare_bgra, recognize
from signature import known_masses, match_mass
from spots import pick_signature

_HOLD_SECONDS = 1.5
_MAX_ERROR = 180


def _monitor_box(monitor):
    mx, my, mw, mh = (int(v) for v in monitor)
    return mx, my, mw, mh


def _search_crop(width, height):
    """Signature lives in the 3D view. The lower band is the ship dashboard."""
    left = int(round(width * 0.04))
    top = int(round(height * 0.02))
    right = int(round(width * 0.96))
    bottom = int(round(height * 0.78))
    left = min(max(0, left), max(0, width - 1))
    top = min(max(0, top), max(0, height - 1))
    right = min(width, max(left + 1, right))
    bottom = min(height, max(top + 1, bottom))
    return left, top, right - left, bottom - top


def _target_size(cw, ch):
    """Grow a 1080p view so the pin number is tall enough to read.

    A 4K frame is only shrunk to 2600 wide. Below that, double the crop and
    cap the width so a small HUD digit is not sent to OCR at native size.
    """
    if cw > 2600:
        dst_w = 2600
    elif cw < 2200:
        dst_w = min(2600, cw * 2)
    else:
        dst_w = cw
    dst_w = max(1, int(dst_w))
    dst_h = max(1, int(round(ch * dst_w / float(cw))))
    return dst_w, dst_h


def _map_words(words, cw, ch, dst_w, dst_h):
    """OCR boxes are scaled-crop pixels. Map them back into crop pixels."""
    mapped = []
    if not words or dst_w < 1 or dst_h < 1:
        return mapped
    sx = cw / float(dst_w)
    sy = ch / float(dst_h)
    for word in words:
        if not isinstance(word, dict):
            continue
        text = word.get("text")
        if not isinstance(text, str):
            text = "" if text is None else str(text)
        try:
            mapped.append({
                "text": text,
                "x": float(word.get("x", 0)) * sx,
                "y": float(word.get("y", 0)) * sy,
                "w": float(word.get("w", 0)) * sx,
                "h": float(word.get("h", 0)) * sy,
            })
        except (TypeError, ValueError):
            continue
    return mapped


def _as_int(value):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    if isinstance(value, float):
        if not value.is_integer():
            return None
        value = int(value)
    return value


def _exact(matched):
    hits = matched.get("hits") if isinstance(matched, dict) else None
    if not isinstance(hits, list):
        return []
    return [hit for hit in hits if isinstance(hit, dict) and hit.get("delta") == 0]


def _reading_text(hits):
    if len(hits) == 1:
        hit = hits[0]
        name = "" if hit.get("name") is None else str(hit.get("name"))
        count = _as_int(hit.get("count")) or 0
        if count > 1:
            return f"{name} ×{count}"
        return name
    return " · ".join("" if hit.get("name") is None else str(hit.get("name")) for hit in hits)


def _public_hit(hit):
    tell = hit.get("tell")
    return {
        "id": hit.get("id"),
        "name": hit.get("name"),
        "count": hit.get("count"),
        "local": hit.get("local"),
        "tell": "" if tell is None else tell,
    }


def _read_labels(cropped, cw, ch):
    """OCR the small scan marker. Full-frame text stays too short to read.

    The chip is enlarged in color. The black-on-white pass used for a big
    orange signature wipes this purple pill.
    """
    words = []
    for x, y, bw, bh in label_boxes(cropped, cw, ch):
        chip, tw, th = crop_bgra(cropped, cw, ch, x, y, bw, bh)
        if tw < 8 or th < 8 or len(chip) != tw * th * 4:
            continue
        scale = 4 if th < 140 else 2
        dw = tw * scale
        dh = th * scale
        if dw > 900:
            dh = max(1, int(round(dh * 900 / dw)))
            dw = 900
        grown = scale_bgra(chip, tw, th, dw, dh)
        if len(grown) != dw * dh * 4:
            continue
        found = recognize(grown, dw, dh, prepared=True) or []
        sx = tw / float(dw)
        sy = th / float(dh)
        for word in found:
            if not isinstance(word, dict):
                continue
            text = word.get("text")
            if not isinstance(text, str):
                text = "" if text is None else str(text)
            try:
                words.append({
                    "text": text,
                    "x": x + float(word.get("x", 0)) * sx,
                    "y": y + float(word.get("y", 0)) * sy,
                    "w": float(word.get("w", 0)) * sx,
                    "h": float(word.get("h", 0)) * sy,
                })
            except (TypeError, ValueError):
                continue
    return words


def _local_rects(exclude, origin_x, origin_y):
    local = []
    for rect in exclude or ():
        try:
            rx, ry, rw, rh = (int(v) for v in rect)
        except (TypeError, ValueError):
            continue
        local.append((rx - origin_x, ry - origin_y, rw, rh))
    return local


class SignatureReader:
    def __init__(self):
        self._lock = threading.Lock()
        self._enabled = False
        self._status = "off"
        self._mass = 0
        self._text = ""
        self._detail = ""
        self._hits = []
        self._error = ""
        self._streak_mass = None
        self._streak = 0
        self._held = None
        self._gap_at = None

    def reading(self) -> dict:
        with self._lock:
            return {
                "enabled": self._enabled,
                "status": self._status,
                "mass": self._mass,
                "text": self._text,
                "detail": self._detail,
                "hits": [dict(hit) for hit in self._hits],
                "error": self._error,
            }

    def update(self, mining, settings, monitor, exclude, hidden=False) -> None:
        enabled = isinstance(settings, dict) and bool(settings.get("readSignature")) and not hidden
        if not enabled:
            self.clear_off()
            return
        try:
            mx, my, mw, mh = _monitor_box(monitor)
        except (TypeError, ValueError):
            with self._lock:
                self._enabled = True
                self._apply_fail("Monitor size is invalid.")
            return
        if mw < 320 or mh < 240:
            with self._lock:
                self._enabled = True
                self._apply_fail("Monitor is smaller than 320 by 240.")
            return
        with self._lock:
            self._enabled = True
        try:
            bgra = grab_bgra(mx, my, mw, mh)
        except OSError as exc:
            self.fail(str(exc).strip() or "screen capture failed")
            return

        painted = paint_rects(bgra, mw, mh, _local_rects(exclude, mx, my))
        crop_x, crop_y, cw, ch = _search_crop(mw, mh)
        cropped, cw, ch = crop_bgra(painted, mw, mh, crop_x, crop_y, cw, ch)
        if cw < 1 or ch < 1 or len(cropped) != cw * ch * 4:
            self._see_nothing()
            return

        known = known_masses(mining)
        status = engine_status()
        if status != "ready":
            self._engine_down(status)
            return

        # The marker in the view is a short pill. Read that before the full frame.
        center = ((mw / 2) - crop_x, (mh / 2) - crop_y)
        label_words = _read_labels(cropped, cw, ch)
        picked = pick_signature(label_words, known, center, exclude=()) if label_words else None
        mass = _as_int(picked.get("mass")) if isinstance(picked, dict) else None
        if mass is None or mass <= 0:
            # Big orange signatures share the sky's brightness, so separate first.
            prepared = prepare_bgra(cropped, cw, ch)
            dst_w, dst_h = _target_size(cw, ch)
            if dst_w != cw or dst_h != ch:
                scaled = scale_bgra(prepared, cw, ch, dst_w, dst_h)
            else:
                scaled = prepared
            if len(scaled) != dst_w * dst_h * 4:
                self._see_nothing()
                return
            words = recognize(scaled, dst_w, dst_h, prepared=True) or []
            mapped = _map_words(words, cw, ch, dst_w, dst_h)
            picked = pick_signature(mapped, known, center, exclude=())
            mass = _as_int(picked.get("mass")) if isinstance(picked, dict) else None
        if mass is None or mass <= 0:
            self._see_nothing()
            return
        exact = _exact(match_mass(mining, settings, mass))
        if not exact:
            self._see_nothing()
            return
        shown = _as_int(mass)
        self._see_mass(shown, _reading_text(exact), f"{shown:,}", [_public_hit(hit) for hit in exact])

    def fail(self, message: str) -> None:
        with self._lock:
            self._apply_fail(message)

    def clear_off(self) -> None:
        with self._lock:
            self._enabled = False
            self._status = "off"
            self._mass = 0
            self._text = ""
            self._detail = ""
            self._hits = []
            self._error = ""
            self._streak_mass = None
            self._streak = 0
            self._held = None
            self._gap_at = None

    def _apply_fail(self, message):
        text = "" if message is None else str(message).strip()
        self._status = "error"
        self._error = text[:_MAX_ERROR]
        self._streak_mass = None
        self._streak = 0

    def _engine_down(self, status):
        text = "" if status is None else str(status).strip()
        with self._lock:
            self._enabled = True
            if text == "missing":
                self._status = "missing"
                self._error = ""
            else:
                self._status = "error"
                self._error = text[:_MAX_ERROR]
            self._mass = 0
            self._text = ""
            self._detail = ""
            self._hits = []
            self._streak_mass = None
            self._streak = 0
            self._held = None
            self._gap_at = None

    def _see_mass(self, mass, text, detail, hits):
        # Publish only after the same mass is chosen on two updates in a row.
        with self._lock:
            self._enabled = True
            if mass == self._streak_mass:
                self._streak += 1
            else:
                self._streak_mass = mass
                self._streak = 1
            if self._streak < 2:
                self._status = "watching"
                self._error = ""
                self._mass = 0
                self._text = ""
                self._detail = ""
                self._hits = []
                self._held = None
                self._gap_at = None
                return
            self._status = "found"
            self._error = ""
            self._mass = mass
            self._text = text
            self._detail = detail
            self._hits = hits
            self._held = {
                "mass": mass,
                "text": text,
                "detail": detail,
                "hits": [dict(hit) for hit in hits],
            }
            self._gap_at = None

    def _see_nothing(self):
        now = time.monotonic()
        with self._lock:
            self._enabled = True
            self._streak_mass = None
            self._streak = 0
            held = self._held
            if held is not None:
                if self._gap_at is None:
                    self._gap_at = now
                if now - self._gap_at < _HOLD_SECONDS:
                    self._status = "found"
                    self._error = ""
                    self._mass = held["mass"]
                    self._text = held["text"]
                    self._detail = held["detail"]
                    self._hits = [dict(hit) for hit in held["hits"]]
                    return
            self._held = None
            self._gap_at = None
            self._status = "watching"
            self._error = ""
            self._mass = 0
            self._text = ""
            self._detail = ""
            self._hits = []
