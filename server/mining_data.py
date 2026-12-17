"""
Star Citizen Mining & Salvage reference database and Rock Break physics calculator.

Includes RS signature identification (space asteroids, salvage panels, surface
deposits, ROC/hand gems) and laser power/resistance/instability break solver.
"""
from __future__ import annotations

from typing import Any, Dict, List

# Base RS signature per deposit unit (multiples of 1..12 rocks/panels)
RS_SIGNATURES: List[Dict[str, Any]] = [
    # Space Asteroids
    {"name": "C-Type Asteroid", "rs": 1700, "env": "space", "category": "Asteroid", "tier": "B", "notes": "Common; Beryl, Agricium, Bexalite, Quantanium"},
    {"name": "E-Type Asteroid", "rs": 1900, "env": "space", "category": "Asteroid", "tier": "A", "notes": "Rich metallic; Gold, Taranite, Quantanium"},
    {"name": "M-Type Asteroid", "rs": 1850, "env": "space", "category": "Asteroid", "tier": "A", "notes": "High density metal; Gold, Titanium, Taranite"},
    {"name": "P-Type Asteroid", "rs": 1750, "env": "space", "category": "Asteroid", "tier": "B", "notes": "Borase, Laranite, Bexalite"},
    {"name": "Q-Type Asteroid", "rs": 1870, "env": "space", "category": "Asteroid", "tier": "S", "notes": "Rare; High Quantanium & Riccite/Stileron potential"},
    {"name": "S-Type Asteroid", "rs": 1720, "env": "space", "category": "Asteroid", "tier": "B", "notes": "Silicate; Quartz, Tungsten, Beryl"},
    {"name": "Salvage Panels", "rs": 2000, "env": "space", "category": "Salvage", "tier": "S", "notes": "Pure RMC panels (multiples of 2,000 RS)"},
    # Planetary / Moon Surface Rocks
    {"name": "Shale Deposit", "rs": 1730, "env": "surface", "category": "Surface Rock", "tier": "B", "notes": "Daymar, Cellin, Lyria"},
    {"name": "Granite Deposit", "rs": 1920, "env": "surface", "category": "Surface Rock", "tier": "A", "notes": "High resistance; Gold, Bexalite, Quantanium"},
    {"name": "Felsic Deposit", "rs": 1770, "env": "surface", "category": "Surface Rock", "tier": "B", "notes": "Beryl, Laranite, Borase"},
    {"name": "Gneiss Deposit", "rs": 1840, "env": "surface", "category": "Surface Rock", "tier": "A", "notes": "Taranite, Quantanium, Agricium"},
    {"name": "Igneous Deposit", "rs": 1950, "env": "surface", "category": "Surface Rock", "tier": "A", "notes": "Dense; Quantanium, Gold, Taranite"},
    {"name": "Obsidian Deposit", "rs": 1790, "env": "surface", "category": "Surface Rock", "tier": "A", "notes": "High instability; Bexalite, Quantanium"},
    {"name": "Quartzite Deposit", "rs": 1820, "env": "surface", "category": "Surface Rock", "tier": "B", "notes": "Laranite, Hephaestanite, Quantanium"},
    {"name": "ROC Gem Cluster (Hadanite / Feynmaline)", "rs": 620, "env": "surface", "category": "ROC Gem", "tier": "S", "notes": "Multiples of 620 RS on moons (Aberdeen, Daymar, Arial)"},
    {"name": "Hand-Mineable Gem (Aphorite / Dolivine / Janalite)", "rs": 310, "env": "surface", "category": "Hand Gem", "tier": "A", "notes": "Multiples of 310 RS (caves & surface)"},
]

LASER_HEADS: Dict[str, Dict[str, Any]] = {
    "Helix I (S1)": {"max_power": 3150, "min_power": 315, "res_mod": -30, "inst_mod": 0, "size": 1},
    "Hofstede-S1 (S1)": {"max_power": 2100, "min_power": 210, "res_mod": -30, "inst_mod": -10, "size": 1},
    "Klein-S1 (S1)": {"max_power": 2400, "min_power": 480, "res_mod": -45, "inst_mod": 15, "size": 1},
    "Impact I (S1)": {"max_power": 2100, "min_power": 105, "res_mod": 0, "inst_mod": -10, "size": 1},
    "Arbor MH1 (S1)": {"max_power": 1890, "min_power": 189, "res_mod": 25, "inst_mod": -35, "size": 1},
    "Helix II (S2)": {"max_power": 4080, "min_power": 408, "res_mod": -30, "inst_mod": 0, "size": 2},
    "Hofstede-S2 (S2)": {"max_power": 3360, "min_power": 336, "res_mod": -30, "inst_mod": -10, "size": 2},
    "Impact II (S2)": {"max_power": 3150, "min_power": 158, "res_mod": 0, "inst_mod": -10, "size": 2},
    "Klein-S2 (S2)": {"max_power": 3360, "min_power": 672, "res_mod": -45, "inst_mod": 15, "size": 2},
}

GADGETS: Dict[str, Dict[str, Any]] = {
    "None": {"res_mod": 0, "inst_mod": 0, "window_mod": 0},
    "Sabir": {"res_mod": -50, "inst_mod": 15, "window_mod": 50},
    "OptiMax": {"res_mod": -30, "inst_mod": -30, "window_mod": 0},
    "BoreMax": {"res_mod": 10, "inst_mod": -70, "window_mod": 0},
    "WaveShift": {"res_mod": -35, "inst_mod": 0, "window_mod": 100},
}


def identify_rs_signature(rs_value: int, environment: str = "auto") -> Dict[str, Any]:
    """Match a scanned RS signature against known multiples (1x..16x)."""
    if rs_value <= 0:
        return {"rs": rs_value, "matches": [], "verdict": "Enter a valid RS signature"}

    matches: List[Dict[str, Any]] = []
    for entry in RS_SIGNATURES:
        if environment in ("space", "surface") and entry["env"] != environment:
            continue
        base = entry["rs"]
        if rs_value % base == 0:
            count = rs_value // base
            if 1 <= count <= 20:
                matches.append(
                    {
                        "name": entry["name"],
                        "count": count,
                        "base_rs": base,
                        "env": entry["env"],
                        "category": entry["category"],
                        "tier": entry["tier"],
                        "notes": entry["notes"],
                    }
                )

    verdict = (
        f"{matches[0]['count']}x {matches[0]['name']}"
        if matches
        else ("Likely Salvage Wreck / Ship Debris" if environment != "surface" else "Mixed / Non-standard Signature")
    )
    return {"rs": rs_value, "environment": environment, "matches": matches, "verdict": verdict}


def calculate_rock_break(
    mass: float,
    resistance_pct: float,
    instability: float,
    laser_name: str = "Helix I (S1)",
    laser_count: int = 1,
    gadget_name: str = "None",
    module_power_bonus_pct: float = 0.0,
) -> Dict[str, Any]:
    """Estimate whether the configured mining laser(s) can fracture a scanned rock."""
    laser = LASER_HEADS.get(laser_name, LASER_HEADS["Helix I (S1)"])
    gadget = GADGETS.get(gadget_name, GADGETS["None"])

    eff_res = max(0.0, min(95.0, resistance_pct + laser["res_mod"] + gadget["res_mod"]))
    eff_inst = max(0.0, instability * (1.0 + (laser["inst_mod"] + gadget["inst_mod"]) / 100.0))

    power_mult = 1.0 + (module_power_bonus_pct / 100.0)
    total_max_power = laser["max_power"] * max(1, int(laser_count)) * power_mult
    total_min_power = laser["min_power"] * max(1, int(laser_count)) * power_mult

    # Effective energy required scales with mass and effective resistance
    # Empirical SC model: ~0.22 power/mass at 0% resistance, scaled by 1/(1 - res)
    res_factor = 1.0 / max(0.08, 1.0 - eff_res / 100.0)
    required_power = mass * 0.21 * res_factor

    ratio = total_max_power / max(1.0, required_power)
    recommended_throttle = min(100.0, max(5.0, (required_power / max(1.0, total_max_power)) * 115.0))

    if total_min_power > required_power * 1.45:
        verdict = "SHORT BURSTS"
        tone = "warn"
        advice = "Laser is very strong for this rock — pulse at minimum throttle to avoid overcharge."
    elif ratio >= 1.25:
        verdict = "CAN BREAK"
        tone = "ok"
        advice = f"Comfortable crack. Start around {int(recommended_throttle)}% throttle and feather near green zone."
    elif ratio >= 0.95:
        verdict = "ONLY JUST"
        tone = "warn"
        advice = "Close to max power — get close to optimal range or attach a Sabir/OptiMax gadget."
    elif ratio >= 0.55 and laser_count == 1:
        verdict = "NEEDS 2 LASERS"
        tone = "danger"
        advice = "Too tough for 1 laser — add a Sabir gadget, Surge/Stampede module, or bring a 2nd laser."
    else:
        verdict = "CAN'T BREAK"
        tone = "danger"
        advice = "Insufficient fracture power even at 100% throttle. Use a Sabir gadget or multi-crew MOLE."

    return {
        "verdict": verdict,
        "tone": tone,
        "advice": advice,
        "recommended_throttle_pct": round(recommended_throttle, 0),
        "effective_resistance_pct": round(eff_res, 1),
        "effective_instability": round(eff_inst, 1),
        "total_max_power": round(total_max_power, 0),
        "required_power": round(required_power, 0),
        "power_margin_pct": round((ratio - 1.0) * 100.0, 1),
    }
