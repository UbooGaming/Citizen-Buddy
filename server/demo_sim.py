"""
Built-in realistic Star Citizen telemetry simulator for Demo Mode.

Runs automatically whenever Star Citizen is not actively streaming gRPC data,
and responds immediately to interactive MFD cockpit controls so users can
explore, test layouts, and customize Citizen Buddy anytime.
"""
from __future__ import annotations

import math
import time
from typing import Any, Dict, List


class DemoSimulator:
    def __init__(self) -> None:
        self._start = time.time()
        self.context_mode = "flight"  # flight | onfoot | ground
        self.ship_name = "Anvil F7C-M Super Hornet Mk II"
        self.manufacturer = "ANVIL"
        self.master_mode = "SCM"
        self.systems: Dict[str, bool] = {
            "power_on": True,
            "engines_on": True,
            "shields_on": True,
            "weapons_on": True,
            "landing_gear": False,
            "vtol": False,
            "lights": True,
            "coupled": True,
            "cruise": False,
            "doors_open": False,
            "ports_locked": True,
            "quantum_spooled": False,
        }
        self.power = {"weapons": 40.0, "engines": 30.0, "shields": 30.0}
        self.decoy = 24
        self.noise = 6
        self.h2 = 86.4
        self.qt = 92.1
        self.boost = 100.0
        self.hull = 98.0
        self.shields = {"front": 100.0, "back": 100.0, "left": 96.0, "right": 100.0}
        self.contracts: List[Dict[str, Any]] = [
            {
                "id": "bounty-hrt-01",
                "title": "High Risk Target: Group Warrant",
                "issuer": "Crusader Security",
                "payout": "65,000 aUEC",
                "rep": "+Bounty Hunter Guild",
                "status": "ACTIVE",
                "steps": [
                    {"text": "Travel to Yela Asteroid Belt", "done": True},
                    {"text": "Neutralize Target: 'Valkyrie' Vance", "done": False},
                ],
            },
            {
                "id": "haul-02",
                "title": "Priority Cargo: Medical Supplies (12 SCU)",
                "issuer": "Covalex Independent",
                "payout": "42,500 aUEC",
                "rep": "+Covalex",
                "status": "ACTIVE",
                "steps": [
                    {"text": "Load 12 SCU at Seraphim Station", "done": True},
                    {"text": "Deliver to Orison Providence Platform", "done": False},
                ],
            },
        ]

    def trigger_action(self, action_id: str) -> Dict[str, Any]:
        """Handle interactive MFD button presses in Demo Mode."""
        a = action_id.lower()
        toggle_map = {
            "toggle_power": "power_on",
            "toggle_engines": "engines_on",
            "toggle_shields": "shields_on",
            "toggle_weapons": "weapons_on",
            "toggle_landing_gear": "landing_gear",
            "toggle_vtol": "vtol",
            "toggle_lights": "lights",
            "toggle_coupled": "coupled",
            "toggle_cruise": "cruise",
            "toggle_doors": "doors_open",
            "toggle_locks": "ports_locked",
            "toggle_quantum": "quantum_spooled",
        }
        if a in toggle_map:
            key = toggle_map[a]
            self.systems[key] = not self.systems[key]
            if key == "power_on" and not self.systems["power_on"]:
                self.systems["engines_on"] = False
                self.systems["shields_on"] = False
                self.systems["weapons_on"] = False
            elif key == "power_on" and self.systems["power_on"]:
                self.systems["engines_on"] = True
                self.systems["shields_on"] = True
                self.systems["weapons_on"] = True
            return {"ok": True, "mode": "demo", "action": action_id, "state": self.systems[key]}

        if a == "toggle_master_mode":
            self.master_mode = "NAV" if self.master_mode == "SCM" else "SCM"
            self.systems["shields_on"] = self.master_mode == "SCM"
            self.systems["weapons_on"] = self.master_mode == "SCM"
            return {"ok": True, "mode": "demo", "action": action_id, "master_mode": self.master_mode}

        if a == "power_weapons":
            self.power = {"weapons": 60.0, "engines": 20.0, "shields": 20.0}
            return {"ok": True, "mode": "demo", "action": action_id}
        if a == "power_engines":
            self.power = {"weapons": 20.0, "engines": 60.0, "shields": 20.0}
            return {"ok": True, "mode": "demo", "action": action_id}
        if a == "power_shields":
            self.power = {"weapons": 20.0, "engines": 20.0, "shields": 60.0}
            return {"ok": True, "mode": "demo", "action": action_id}
        if a == "power_reset":
            self.power = {"weapons": 33.3, "engines": 33.3, "shields": 33.4}
            return {"ok": True, "mode": "demo", "action": action_id}

        if a == "launch_decoy":
            self.decoy = max(0, self.decoy - 1)
            return {"ok": True, "mode": "demo", "action": action_id, "remaining": self.decoy}
        if a == "launch_noise":
            self.noise = max(0, self.noise - 1)
            return {"ok": True, "mode": "demo", "action": action_id, "remaining": self.noise}

        if a == "request_landing":
            return {"ok": True, "mode": "demo", "action": action_id, "message": "ATC: Hangar 04 assigned — cleared to land"}

        if a == "demo_mode_flight":
            self.context_mode = "flight"
            return {"ok": True, "mode": "demo", "context_mode": "flight"}
        if a == "demo_mode_onfoot":
            self.context_mode = "onfoot"
            return {"ok": True, "mode": "demo", "context_mode": "onfoot"}
        if a == "demo_mode_ground":
            self.context_mode = "ground"
            return {"ok": True, "mode": "demo", "context_mode": "ground"}

        return {"ok": True, "mode": "demo", "action": action_id, "message": f"Simulated {action_id}"}

    def tick(self) -> Dict[str, Any]:
        t = time.time() - self._start
        engines_live = self.systems["power_on"] and self.systems["engines_on"]

        if self.context_mode == "flight":
            base_speed = 0.0 if not engines_live else (720.0 if self.master_mode == "NAV" else 185.0)
            if self.systems["landing_gear"] and engines_live:
                base_speed = min(base_speed, 38.0)
            speed = max(0.0, base_speed + math.sin(t * 0.7) * (24.0 if engines_live else 0.0))
            altitude = max(12.0, 2480.0 + math.sin(t * 0.35) * 420.0)
            heading = (142.0 + t * 4.5) % 360.0
            g_force = 1.0 + abs(math.sin(t * 0.9)) * (2.6 if engines_live else 0.0)
        elif self.context_mode == "ground":
            speed = max(0.0, 22.0 + math.sin(t * 0.8) * 8.0) if engines_live else 0.0
            altitude = 1.5
            heading = (210.0 + math.sin(t * 0.3) * 35.0) % 360.0
            g_force = 1.0 + abs(math.sin(t * 1.3)) * 0.4
        else:
            speed = 0.0
            altitude = 0.0
            heading = (88.0 + math.sin(t * 0.25) * 20.0) % 360.0
            g_force = 1.0

        warnings: List[str] = []
        if not self.systems["power_on"]:
            warnings.append("POWER OFF")
        if self.systems["landing_gear"] and speed > 60:
            warnings.append("GEAR DEPLOYED")
        if self.systems["doors_open"] and speed > 10:
            warnings.append("EXTERIOR DOORS OPEN")
        if not self.systems["shields_on"] and self.systems["power_on"]:
            warnings.append("SHIELDS OFFLINE")
        if not self.systems["coupled"]:
            warnings.append("DECOUPLED")
        if self.master_mode == "NAV":
            warnings.append("NAV MODE — WEAPONS & SHIELDS STAGED")

        sh_mult = 1.0 if (self.systems["power_on"] and self.systems["shields_on"]) else 0.0

        return {
            "source": "DEMO",
            "context_mode": self.context_mode,
            "timestamp": time.time(),
            "ship": {
                "name": "RSI Ursa Medivac" if self.context_mode == "ground" else self.ship_name,
                "manufacturer": "RSI" if self.context_mode == "ground" else self.manufacturer,
                "in_ship": self.context_mode in ("flight", "ground"),
                "speed": round(speed, 1),
                "scm_speed": 215.0 if self.context_mode == "flight" else 34.0,
                "max_speed": 1225.0 if self.context_mode == "flight" else 42.0,
                "altitude": round(altitude, 1),
                "heading": round(heading, 1),
                "g_force": round(g_force, 2),
                "in_atmosphere": altitude < 65000,
                "master_mode": self.master_mode,
                "hydrogen_pct": round(max(10.0, self.h2 - (t % 300) * 0.015), 1),
                "quantum_pct": self.qt,
                "boost_pct": round(min(100.0, 82.0 + math.sin(t * 0.5) * 18.0), 1),
                "hull_pct": self.hull,
                "shields": {
                    "front": round(self.shields["front"] * sh_mult, 1),
                    "back": round(self.shields["back"] * sh_mult, 1),
                    "left": round(self.shields["left"] * sh_mult, 1),
                    "right": round(self.shields["right"] * sh_mult, 1),
                },
                "power": dict(self.power),
                "systems": dict(self.systems),
                "countermeasures": {
                    "decoy": self.decoy,
                    "noise": self.noise,
                },
                "warnings": warnings,
            },
            "character": {
                "health": 98.0,
                "oxygen": 99.4,
                "hydration": round(max(42.0, 84.0 - (t % 600) * 0.01), 1),
                "hunger": round(max(48.0, 79.0 - (t % 600) * 0.008), 1),
                "body_temp_c": 37.1,
                "ambient_temp_c": -34.2 if self.context_mode == "ground" else 21.4,
                "heart_rate": int(74 + math.sin(t * 1.1) * 6),
                "stamina": 100.0,
                "posture": "Seated (Pilot)" if self.context_mode == "flight" else ("Seated (Driver)" if self.context_mode == "ground" else "Standing"),
                "location": "Yela Orbital Space • Crusader" if self.context_mode == "flight" else "Daymar Surface • Shubin SCD-1",
                "auec": 1_842_500,
                "crimestat": 0,
            },
            "contracts": self.contracts,
        }
