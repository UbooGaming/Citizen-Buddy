"""
Citizen Buddy — Planetary Local Solar Time, Day/Night, Sunrise & Sunset Calculator (T1-D).

Computes approximate local solar time and time until sunrise/sunset for Star Citizen
planets and moons in Stanton, Pyro, and Nyx using community-measured rotation periods
(inspired by open community data such as VerseTime) against the live universe clock
from Star Citizen Alpha 5.0 telemetry (`GameDebugInfo.universe_time_unix_ms`) or UTC.
"""
from __future__ import annotations

import math
import re
import time
from typing import Any, Dict, Optional

# Rotation periods (real-world hours per full 360° planetary day) & axial phase offsets
# Sources: Star Citizen community astronomical measurements (Stanton, Pyro, Nyx)
BODIES: Dict[str, Dict[str, Any]] = {
    # --- STANTON ---
    "hurston": {"name": "Hurston", "system": "Stanton", "rot_hours": 2.47, "phase_deg": 0.0},
    "arial": {"name": "Arial", "system": "Stanton", "rot_hours": 1.17, "phase_deg": 45.0},
    "aberdeen": {"name": "Aberdeen", "system": "Stanton", "rot_hours": 2.45, "phase_deg": 90.0},
    "magda": {"name": "Magda", "system": "Stanton", "rot_hours": 1.56, "phase_deg": 135.0},
    "ita": {"name": "Ita", "system": "Stanton", "rot_hours": 1.80, "phase_deg": 180.0},
    "crusader": {"name": "Crusader", "system": "Stanton", "rot_hours": 5.14, "phase_deg": 20.0},
    "cellin": {"name": "Cellin", "system": "Stanton", "rot_hours": 1.56, "phase_deg": 60.0},
    "daymar": {"name": "Daymar", "system": "Stanton", "rot_hours": 2.45, "phase_deg": 110.0},
    "yela": {"name": "Yela", "system": "Stanton", "rot_hours": 1.83, "phase_deg": 150.0},
    "arccorp": {"name": "ArcCorp", "system": "Stanton", "rot_hours": 3.11, "phase_deg": 35.0},
    "lyria": {"name": "Lyria", "system": "Stanton", "rot_hours": 6.56, "phase_deg": 80.0},
    "wala": {"name": "Wala", "system": "Stanton", "rot_hours": 6.22, "phase_deg": 120.0},
    "microtech": {"name": "microTech", "system": "Stanton", "rot_hours": 4.11, "phase_deg": 15.0},
    "calliope": {"name": "Calliope", "system": "Stanton", "rot_hours": 4.56, "phase_deg": 55.0},
    "clio": {"name": "Clio", "system": "Stanton", "rot_hours": 6.56, "phase_deg": 95.0},
    "euterpe": {"name": "Euterpe", "system": "Stanton", "rot_hours": 4.22, "phase_deg": 140.0},
    # --- PYRO ---
    "pyro i": {"name": "Pyro I", "system": "Pyro", "rot_hours": 3.20, "phase_deg": 10.0},
    "monox": {"name": "Monox (Pyro II)", "system": "Pyro", "rot_hours": 4.10, "phase_deg": 50.0},
    "pyro ii": {"name": "Monox (Pyro II)", "system": "Pyro", "rot_hours": 4.10, "phase_deg": 50.0},
    "bloom": {"name": "Bloom (Pyro III)", "system": "Pyro", "rot_hours": 3.80, "phase_deg": 90.0},
    "pyro iii": {"name": "Bloom (Pyro III)", "system": "Pyro", "rot_hours": 3.80, "phase_deg": 90.0},
    "pyro iv": {"name": "Pyro IV", "system": "Pyro", "rot_hours": 4.50, "phase_deg": 130.0},
    "ignis": {"name": "Ignis", "system": "Pyro", "rot_hours": 2.90, "phase_deg": 170.0},
    "vatra": {"name": "Vatra", "system": "Pyro", "rot_hours": 3.40, "phase_deg": 210.0},
    "adir": {"name": "Adir", "system": "Pyro", "rot_hours": 2.60, "phase_deg": 250.0},
    "fairo": {"name": "Fairo", "system": "Pyro", "rot_hours": 3.10, "phase_deg": 290.0},
    "fuego": {"name": "Fuego", "system": "Pyro", "rot_hours": 2.75, "phase_deg": 320.0},
    "terminus": {"name": "Terminus (Pyro VI)", "system": "Pyro", "rot_hours": 5.20, "phase_deg": 35.0},
    "pyro vi": {"name": "Terminus (Pyro VI)", "system": "Pyro", "rot_hours": 5.20, "phase_deg": 35.0},
    # --- NYX ---
    "delamar": {"name": "Delamar", "system": "Nyx", "rot_hours": 3.60, "phase_deg": 0.0},
    "levski": {"name": "Delamar (Levski)", "system": "Nyx", "rot_hours": 3.60, "phase_deg": 0.0},
    "nyx i": {"name": "Nyx I", "system": "Nyx", "rot_hours": 4.00, "phase_deg": 60.0},
    "nyx ii": {"name": "Nyx II", "system": "Nyx", "rot_hours": 4.80, "phase_deg": 120.0},
    "nyx iii": {"name": "Nyx III", "system": "Nyx", "rot_hours": 5.50, "phase_deg": 180.0},
}

# Location aliases -> body key
LOCATION_ALIASES = {
    "lorville": "hurston",
    "new babbage": "microtech",
    "area18": "arccorp",
    "area 18": "arccorp",
    "orison": "crusader",
    "grim hex": "yela",
    "grimhex": "yela",
    "klescher": "aberdeen",
    "brio": "daymar",
    "shubin": "daymar",
    "ruin station": "terminus",
    "orbituary": "bloom",
    "checkmate": "monox",
    "levski": "levski",
}


def _whole_word_match(needle: str, haystack: str) -> bool:
    return bool(re.search(rf"(?<![a-z0-9]){re.escape(needle)}(?![a-z0-9])", haystack))


def resolve_body(location_text: str) -> Optional[Dict[str, Any]]:
    low = (location_text or "").lower()
    if not low:
        return None
    for alias in sorted(LOCATION_ALIASES.keys(), key=len, reverse=True):
        if _whole_word_match(alias, low):
            return BODIES.get(LOCATION_ALIASES[alias])
    # Longest key match first so "pyro iii" beats "pyro i"
    for key in sorted(BODIES.keys(), key=len, reverse=True):
        if _whole_word_match(key, low):
            return BODIES[key]
    return None


def _fmt_duration(sec: float) -> str:
    s = max(0, int(round(sec)))
    h = s // 3600
    m = (s % 3600) // 60
    r = s % 60
    if h > 0:
        return f"{h}h {m:02d}m"
    return f"{m}m {r:02d}s"


def compute_local_solar_time(
    location_text: str,
    universe_unix_s: Optional[float] = None,
    pos_x: Optional[float] = None,
    pos_y: Optional[float] = None,
) -> Optional[Dict[str, Any]]:
    """
    Compute local solar time (00:00–24:00), Day/Night phase, and real-time countdown
    until next Sunrise (06:00 local) and Sunset (18:00 local).
    """
    body = resolve_body(location_text)
    if not body:
        return None

    used_universe = bool(universe_unix_s and float(universe_unix_s) > 0)
    now_s = float(universe_unix_s) if used_universe else time.time()
    rot_s = float(body["rot_hours"]) * 3600.0
    if rot_s <= 0:
        return None

    # Longitude offset from live X/Y if available (0° otherwise)
    lon_deg = 0.0
    if pos_x is not None and pos_y is not None and (pos_x != 0 or pos_y != 0):
        lon_deg = math.degrees(math.atan2(float(pos_y), float(pos_x)))

    # Solar angle in [0, 360): 0° = midnight, 90° = 06:00 sunrise, 180° = noon, 270° = 18:00 sunset
    cycle_frac = ((now_s % rot_s) / rot_s)
    solar_deg = (cycle_frac * 360.0 + float(body.get("phase_deg", 0.0)) + lon_deg) % 360.0
    local_hours = (solar_deg / 360.0) * 24.0
    lh = int(local_hours) % 24
    lm = int((local_hours - int(local_hours)) * 60)

    is_day = 6.0 <= local_hours < 18.0
    if 5.5 <= local_hours < 7.0:
        phase = "DAWN"
    elif 7.0 <= local_hours < 17.0:
        phase = "DAY"
    elif 17.0 <= local_hours < 18.5:
        phase = "DUSK"
    else:
        phase = "NIGHT"

    # Real-world seconds until 06:00 (sunrise) and 18:00 (sunset)
    hours_to_sunrise = (6.0 - local_hours) % 24.0
    hours_to_sunset = (18.0 - local_hours) % 24.0
    sec_to_sunrise = (hours_to_sunrise / 24.0) * rot_s
    sec_to_sunset = (hours_to_sunset / 24.0) * rot_s

    return {
        "known": True,
        "body": body["name"],
        "system": body["system"],
        "local_time": f"{lh:02d}:{lm:02d}",
        "phase": phase,
        "is_day": is_day,
        "sunrise_in": _fmt_duration(sec_to_sunrise),
        "sunset_in": _fmt_duration(sec_to_sunset),
        "day_length_min": round(rot_s / 60.0),
        "day_length_hrs": round(float(body["rot_hours"]), 2),
        "sun_elevation_deg": round(-math.cos(math.radians(solar_deg)) * 90.0, 1),
        "has_coords": pos_x is not None and pos_y is not None,
        "time_source": "universe_time" if used_universe else "pc_clock",
    }
