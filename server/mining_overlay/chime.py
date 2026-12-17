"""A short chime when the reader names an ore the player has selected.

The reader stays off until that box is checked. This sound stays off until
its own box is checked, and the slider sets how loud the tone is.
"""

import ctypes
import math
import struct
import threading
from ctypes import wintypes

_RATE = 22050
_SND_ASYNC = 0x0001
_SND_NODEFAULT = 0x0002
_SND_MEMORY = 0x0004
_FLAGS = _SND_ASYNC | _SND_NODEFAULT | _SND_MEMORY

_winmm = ctypes.windll.winmm
_winmm.PlaySoundW.argtypes = [ctypes.c_void_p, wintypes.HANDLE, wintypes.DWORD]
_winmm.PlaySoundW.restype = wintypes.BOOL

_play_lock = threading.Lock()
_playing = None
_cache = {}


def clamp_volume(value, default=45):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return default
    if isinstance(value, float) and not math.isfinite(value):
        return default
    return max(0, min(100, int(round(value))))


def _envelope(index, count):
    if count <= 1:
        return 0.0
    return math.sin(math.pi * index / (count - 1))


def _tone(freq, seconds):
    count = max(1, int(_RATE * seconds))
    samples = []
    for index in range(count):
        t = index / _RATE
        env = _envelope(index, count)
        sample = math.sin(2 * math.pi * freq * t)
        sample += 0.16 * math.sin(2 * math.pi * freq * 2 * t)
        samples.append(sample * env)
    return samples


def _pcm(samples, gain):
    frames = bytearray()
    for sample in samples:
        value = int(max(-1.0, min(1.0, sample * gain)) * 32767)
        frames += struct.pack("<h", value)
    return bytes(frames)


def _wav(pcm):
    header = struct.pack(
        "<4sI4s4sIHHIIHH4sI",
        b"RIFF",
        36 + len(pcm),
        b"WAVE",
        b"fmt ",
        16,
        1,
        1,
        _RATE,
        _RATE * 2,
        2,
        16,
        b"data",
        len(pcm),
    )
    return header + pcm


def wav_for(volume):
    """A soft two-note chime. 100 is audible, not a beep. 0 is silence."""
    level = clamp_volume(volume, default=0)
    cached = _cache.get(level)
    if cached is not None:
        return cached
    if level <= 0:
        pcm = _pcm([0.0, 0.0], 0)
    else:
        gap = [0.0] * int(_RATE * 0.02)
        samples = _tone(523.25, 0.14) + gap + _tone(659.25, 0.20)
        pcm = _pcm(samples, 0.42 * (level / 100))
    wav = _wav(pcm)
    _cache[level] = wav
    return wav


def _play_wav(wav):
    global _playing
    if not wav:
        return False
    buffer = ctypes.create_string_buffer(wav)
    with _play_lock:
        ok = bool(_winmm.PlaySoundW(ctypes.cast(buffer, ctypes.c_void_p), None, _FLAGS))
        if ok:
            _playing = buffer
        return ok


def _tracked(reading, settings):
    if not isinstance(reading, dict) or reading.get("status") != "found":
        return False
    selected = settings.get("selected") if isinstance(settings, dict) else None
    if not isinstance(selected, dict):
        return False
    method = settings.get("method")
    if method not in ("ship", "roc", "fps"):
        method = "ship"
    chosen = selected.get(method)
    if not isinstance(chosen, (list, tuple)):
        return False
    ids = {str(item) for item in chosen}
    hits = reading.get("hits")
    if not isinstance(hits, list) or not ids:
        return False
    for hit in hits:
        if isinstance(hit, dict) and hit.get("id") is not None and str(hit.get("id")) in ids:
            return True
    return False


class ScanChime:
    def __init__(self, play=None):
        self._play = play or _play_wav
        self._last = None
        self._lock = threading.Lock()

    def silence(self):
        with self._lock:
            self._last = None

    def consider(self, reading, settings):
        """Play once when a selected ore is confirmed. The same rock does not repeat."""
        reading = reading if isinstance(reading, dict) else {}
        settings = settings if isinstance(settings, dict) else {}
        if not settings.get("readSignature") or not settings.get("scanChime"):
            self.silence()
            return
        volume = clamp_volume(settings.get("scanVolume"), default=45)
        mass = reading.get("mass")
        tracked = volume > 0 and _tracked(reading, settings)
        with self._lock:
            if not tracked:
                self._last = None
                return
            if mass == self._last:
                return
            self._last = mass
            wav = wav_for(volume)
        self._play(wav)

    def preview(self, volume):
        level = clamp_volume(volume, default=45)
        if level <= 0:
            return
        self._play(wav_for(level))
