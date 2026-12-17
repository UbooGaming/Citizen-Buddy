"""Match a scanner mass to ore signatures. Pure: no file or window I/O."""

import math
import re

_NOT_MASS = re.compile(r"[^\d.]")


def _whole(number):
    if isinstance(number, int) and not isinstance(number, bool):
        return number
    if isinstance(number, float) and math.isfinite(number) and number.is_integer():
        return int(number)
    return number


def _parse_mass(mass):
    if isinstance(mass, bool):
        return None
    if isinstance(mass, (int, float)):
        if isinstance(mass, float) and not math.isfinite(mass):
            return None
        return mass
    text = _NOT_MASS.sub("", str(mass))
    if not text:
        return None
    try:
        value = float(text)
    except ValueError:
        return None
    if not math.isfinite(value):
        return None
    return value


def _local(ore, places, system, place_id):
    for spot in ore["spots"]:
        place = places.get(spot["place"])
        if not place or place["system"] != system:
            continue
        if place_id != "any" and place["id"] != place_id:
            continue
        return True
    return False


def match_mass(mining: dict, settings: dict, mass) -> dict:
    parsed = _parse_mass(mass)
    if parsed is None or parsed <= 0:
        return {"mass": 0, "hits": [], "loose": False}
    parsed = _whole(parsed)
    method = settings.get("method") or "ship"
    system = settings.get("system") or "stanton"
    place_id = settings.get("place") or "any"
    places = {place["id"]: place for place in mining["places"]}
    hits = []
    for ore in mining["ores"]:
        if ore["method"] != method:
            continue
        local = _local(ore, places, system, place_id)
        base = ore["base"]
        for count in range(1, int(ore["max"]) + 1):
            value = base * count
            delta = abs(value - parsed)
            hits.append({
                "id": ore["id"],
                "name": ore["name"],
                "count": _whole(count),
                "value": _whole(value),
                "delta": _whole(delta),
                "local": local,
                "tell": ore.get("tell") or "",
                "rarity": ore["rarity"],
                "method": ore["method"],
            })
    hits.sort(key=lambda hit: (hit["delta"], hit["value"]))
    exact = [hit for hit in hits if hit["delta"] == 0]
    if exact:
        return {"mass": parsed, "hits": exact, "loose": False}
    close = [hit for hit in hits if hit["delta"] <= 60][:3]
    if close:
        return {"mass": parsed, "hits": close, "loose": False}
    return {"mass": parsed, "hits": hits[:1], "loose": True}


def known_masses(mining: dict) -> set:
    """Every base * count for every ore, as ints."""
    masses = set()
    for ore in mining["ores"]:
        base = ore["base"]
        for count in range(1, int(ore["max"]) + 1):
            masses.add(_whole(base * count))
    return masses
