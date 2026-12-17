"""
Native Star Citizen local gRPC Telemetry & Control client (127.0.0.1:2942).

Connects directly to `/sc.game.telemetry.v1.GameTelemetryService/TelemetryStream`
using a zero-schema pure-Python Protobuf wire decoder (so it works immediately
without requiring gRPC Server Reflection or external .proto files).
"""
from __future__ import annotations

import asyncio
import logging
import struct
import time
from typing import Any, Callable, Dict, List, Optional

logger = logging.getLogger("citizen_buddy.grpc")

TELEMETRY_METHOD = "/sc.game.telemetry.v1.GameTelemetryService/TelemetryStream"
TRIGGER_ACTION_METHOD = "/sc.game.telemetry.v1.GameTelemetryService/TriggerGameActions"
LIST_ACTIONS_METHOD = "/sc.game.telemetry.v1.GameTelemetryService/ListTriggerableActions"

try:
    import grpc

    GRPC_AVAILABLE = True
except Exception as exc:  # pragma: no cover
    GRPC_AVAILABLE = False
    logger.warning("gRPC dependencies unavailable: %s", exc)


def decode_wire(data: bytes, depth: int = 0) -> Dict[str, Any]:
    """Decode raw Protobuf wire bytes into a JSON-friendly nested dict keyed by field number."""
    out: Dict[str, Any] = {}
    i, n = 0, len(data)
    while i < n:
        tag, shift = 0, 0
        while i < n:
            b = data[i]
            i += 1
            tag |= (b & 0x7F) << shift
            if not (b & 0x80):
                break
            shift += 7
            if shift > 64:
                return out
        fnum, wtype = tag >> 3, tag & 7
        if fnum == 0:
            break

        val: Any = None
        if wtype == 0:  # Varint
            v, sh = 0, 0
            while i < n:
                b = data[i]
                i += 1
                v |= (b & 0x7F) << sh
                if not (b & 0x80):
                    break
                sh += 7
            val = v
        elif wtype == 1:  # 64-bit fixed
            if i + 8 > n:
                break
            raw = data[i : i + 8]
            i += 8
            val = round(struct.unpack("<d", raw)[0], 4)
        elif wtype == 5:  # 32-bit fixed (float)
            if i + 4 > n:
                break
            raw = data[i : i + 4]
            i += 4
            val = round(struct.unpack("<f", raw)[0], 4)
        elif wtype == 2:  # Length-delimited (string / embedded message / bytes)
            ln, sh = 0, 0
            while i < n:
                b = data[i]
                i += 1
                ln |= (b & 0x7F) << sh
                if not (b & 0x80):
                    break
                sh += 7
            if i + ln > n:
                break
            chunk = data[i : i + ln]
            i += ln
            try:
                txt = chunk.decode("utf-8")
                if txt and all(32 <= ord(c) < 127 for c in txt):
                    val = txt
                else:
                    raise ValueError()
            except Exception:
                if depth < 5 and len(chunk) >= 2:
                    try:
                        nested = decode_wire(chunk, depth + 1)
                        val = nested if nested else chunk.hex()
                    except Exception:
                        val = chunk.hex()
                else:
                    val = chunk.hex()
        else:
            break

        key = str(fnum)
        if key in out:
            if not isinstance(out[key], list):
                out[key] = [out[key]]
            out[key].append(val)
        else:
            out[key] = val
    return out


def _get(obj: Any, *keys: str, default: Any = None) -> Any:
    cur = obj
    for k in keys:
        if isinstance(cur, dict) and k in cur:
            cur = cur[k]
        else:
            return default
    return cur


def _as_float(val: Any, default: float = 0.0) -> float:
    try:
        return float(val)
    except (TypeError, ValueError):
        return default


def _pair_pct(node: Any, default: float = 100.0) -> float:
    """Convert {1: current, 2: max} protobuf meter to 0..100%."""
    if isinstance(node, dict):
        cur = _as_float(node.get("1"), default)
        mx = _as_float(node.get("2"), 100.0)
        if mx > 0:
            if mx <= 1.01:
                return round(max(0.0, min(100.0, (cur / mx) * 100.0)), 1)
            return round(max(0.0, min(100.0, (cur / mx) * 100.0)), 1)
    if isinstance(node, (int, float)):
        v = float(node)
        return round(v * 100.0 if 0.0 < v <= 1.0 else v, 1)
    return default


def _clean_ship_name(raw_name: str) -> str:
    if not raw_name:
        return ""
    name = raw_name.replace("_", " ").strip()
    return name


def _encode_varint(n: int) -> bytes:
    out = bytearray()
    while True:
        b = n & 0x7F
        n >>= 7
        if n:
            out.append(b | 0x80)
        else:
            out.append(b)
            return bytes(out)


def _encode_string_field(field_num: int, text: str) -> bytes:
    raw = text.encode("utf-8")
    return _encode_varint((field_num << 3) | 2) + _encode_varint(len(raw)) + raw


class SCGrpcTelemetryClient:
    """Resilient async client for Star Citizen's local gRPC TelemetryStream."""

    def __init__(self, address: str = "127.0.0.1:2942") -> None:
        self.address = address
        self.connected = False
        self.last_error: Optional[str] = None
        self.last_packet_ts: float = 0.0
        self.frames_received: int = 0
        self.discovered_services: List[str] = ["sc.game.telemetry.v1.GameTelemetryService"]
        self.discovered_methods: List[str] = [TELEMETRY_METHOD]
        self.triggerable_actions: List[Dict[str, Any]] = []
        self.latest_raw: Dict[str, Any] = {}
        self.latest_normalized: Dict[str, Any] = {}

        self._stop = False
        self._channel: Optional[Any] = None
        self._on_update: Optional[Callable[[Dict[str, Any], Dict[str, Any]], None]] = None

    def set_address(self, address: str) -> None:
        if address and address != self.address:
            self.address = address
            self.connected = False

    def set_callback(self, cb: Callable[[Dict[str, Any], Dict[str, Any]], None]) -> None:
        self._on_update = cb

    def stop(self) -> None:
        self._stop = True

    def status_dict(self) -> Dict[str, Any]:
        return {
            "grpc_available": GRPC_AVAILABLE,
            "address": self.address,
            "connected": self.connected,
            "frames_received": self.frames_received,
            "last_error": self.last_error,
            "last_packet_age_ms": (
                int((time.time() - self.last_packet_ts) * 1000) if self.last_packet_ts else None
            ),
            "services": self.discovered_services,
            "methods": self.discovered_methods,
            "triggerable_action_count": len(self.triggerable_actions),
        }

    async def run_forever(self) -> None:
        if not GRPC_AVAILABLE:
            self.last_error = "grpcio not installed"
            return

        while not self._stop:
            try:
                await self._connect_and_stream()
            except asyncio.CancelledError:
                break
            except Exception as exc:
                self.connected = False
                self.last_error = str(exc)
            await asyncio.sleep(2.0)

    async def _connect_and_stream(self) -> None:
        channel = grpc.aio.insecure_channel(self.address)
        self._channel = channel
        try:
            await asyncio.wait_for(channel.channel_ready(), timeout=2.5)
        except Exception:
            await channel.close()
            self._channel = None
            self.connected = False
            self.last_error = f"Waiting for Star Citizen on {self.address}"
            return

        # Try fetching ListTriggerableActions (non-fatal if not supported on this build)
        try:
            list_rpc = channel.unary_unary(
                LIST_ACTIONS_METHOD,
                request_serializer=lambda x: x,
                response_deserializer=lambda x: x,
            )
            raw_actions = await list_rpc(b"", timeout=2.0)
            decoded_actions = decode_wire(raw_actions)
            self.triggerable_actions = self._extract_wire_actions(decoded_actions)
        except Exception:
            pass

        stream_rpc = channel.unary_stream(
            TELEMETRY_METHOD,
            request_serializer=lambda x: x,
            response_deserializer=lambda x: x,
        )

        self.connected = True
        self.last_error = None
        logger.info("Connected LIVE to Star Citizen telemetry on %s", self.address)

        try:
            async for raw_frame in stream_rpc(b""):
                if self._stop:
                    break
                decoded = decode_wire(raw_frame)
                self.latest_raw = decoded
                self.last_packet_ts = time.time()
                self.frames_received += 1
                norm = self.normalize_wire_frame(decoded)
                self.latest_normalized = norm
                if self._on_update:
                    self._on_update(norm, decoded)
        finally:
            self.connected = False
            await channel.close()
            self._channel = None

    async def trigger_action(self, action_name: str) -> Dict[str, Any]:
        """Attempt native TriggerGameActions call over local gRPC."""
        if not self.connected or not self._channel:
            return {"ok": False, "mode": "unavailable", "error": "Not connected to live Star Citizen telemetry"}
        try:
            rpc = self._channel.unary_unary(
                TRIGGER_ACTION_METHOD,
                request_serializer=lambda x: x,
                response_deserializer=lambda x: x,
            )
            resp_bytes = await rpc(_encode_string_field(1, action_name), timeout=2.5)
            return {
                "ok": True,
                "mode": "grpc_live",
                "action": action_name,
                "response": decode_wire(resp_bytes) if resp_bytes else {},
            }
        except Exception as exc:
            return {"ok": False, "mode": "grpc_live", "action": action_name, "error": str(exc)}

    @staticmethod
    def _extract_wire_actions(decoded: Dict[str, Any]) -> List[Dict[str, Any]]:
        actions: List[Dict[str, Any]] = []
        for v in decoded.values():
            items = v if isinstance(v, list) else [v]
            for item in items:
                if isinstance(item, str) and len(item) >= 2:
                    actions.append({"id": item, "label": item.replace("_", " ").title(), "category": "LIVE"})
                elif isinstance(item, dict):
                    aid = item.get("1")
                    if isinstance(aid, str) and aid:
                        label = item.get("2") if isinstance(item.get("2"), str) else aid.replace("_", " ").title()
                        actions.append({"id": aid, "label": label, "category": "LIVE"})
        return actions

    @staticmethod
    def normalize_wire_frame(w: Dict[str, Any]) -> Dict[str, Any]:
        """Map Star Citizen TelemetryStream wire fields into Citizen Buddy's unified state.

        Observed live 4.10.3 wire layout:
          - Field 3: Vehicle container (when seated in ship / ground vehicle)
            - 3.2.1: Ship/Vehicle Name, 3.2.2: Class, 3.2.8: Flight data
          - Field 6: Character / Actor container
            - 6.1.1: Health {1: cur, 2: max}
            - 6.1.2: Oxygen / Stamina {1: cur, 2: max}
            - 6.1.3: Hydration {1: cur, 2: max}
            - 6.1.4: Hunger / Nutrition {1: cur, 2: max}
            - 6.1.5: Body Temperature {1: degC, 2: max}
            - 6.1.7: Heart Rate (BPM)
            - 6.1.8: G-Force / Gravity
            - 6.2.4: Wallet aUEC
            - 6.3.1: Ambient Temperature (degC)
        """
        veh = w.get("3")
        in_ship = isinstance(veh, dict) and bool(veh)
        ship_name = ""
        ship_class = ""
        if in_ship:
            v_state = veh.get("2") if isinstance(veh.get("2"), dict) else veh
            if isinstance(v_state.get("1"), str):
                ship_name = _clean_ship_name(v_state["1"])
            if isinstance(v_state.get("2"), str):
                ship_class = _clean_ship_name(v_state["2"])

        if in_ship:
            lower_name = (ship_name + " " + ship_class).lower()
            is_turret = any(k in lower_name for k in ("turret", "gunner", "remote_turret"))
            is_ground = any(k in lower_name for k in ("ursa", "cyclone", "roc", "ptv", "stv", "nova", "ballista", "centurion", "spartan", "mule", "lynx", "storm", "rover", "ground"))
            context_mode = "turret" if is_turret else ("ground" if is_ground else "flight")
        else:
            context_mode = "onfoot"

        # Character vitals (Field 6)
        vitals = _get(w, "6", "1", default={}) or {}
        meta = _get(w, "6", "2", default={}) or {}
        env = _get(w, "6", "3", default={}) or {}

        health = _pair_pct(vitals.get("1"), 100.0)
        o2 = _pair_pct(vitals.get("2"), 100.0)
        hydration = _pair_pct(vitals.get("3"), 100.0)
        hunger = _pair_pct(vitals.get("4"), 100.0)
        body_temp = round(_as_float(_get(vitals, "5", "1", default=37.0), 37.0), 1)
        heart_rate = int(round(_as_float(vitals.get("7"), 72.0)))
        g_force = round(_as_float(vitals.get("8"), 1.0), 2)
        stamina = _pair_pct(vitals.get("9"), 100.0)
        auec = int(_as_float(meta.get("4"), 0))
        ambient_temp = round(_as_float(env.get("1"), 21.0), 1)

        # Basic ship flight metrics if vehicle flight node (3.2.8) is present
        flight = _get(w, "3", "2", "8", default={}) or {}
        speed = round(_as_float(flight.get("1"), 0.0), 1) if isinstance(flight, dict) else 0.0
        scm_speed = round(_as_float(flight.get("2"), 210.0), 1) if isinstance(flight, dict) else 210.0
        max_speed = round(_as_float(flight.get("3"), 1150.0), 1) if isinstance(flight, dict) else 1150.0
        altitude = round(_as_float(flight.get("4"), 0.0), 1) if isinstance(flight, dict) else 0.0
        heading = round(_as_float(flight.get("5"), 0.0), 1) if isinstance(flight, dict) else 0.0

        return {
            "source": "LIVE",
            "context_mode": context_mode,
            "timestamp": time.time(),
            "ship": {
                "name": ship_name or ship_class or ("On Foot" if not in_ship else "Active Ship"),
                "manufacturer": (ship_name.split()[0].upper() if ship_name else "LIVE"),
                "in_ship": in_ship,
                "speed": speed,
                "scm_speed": scm_speed,
                "max_speed": max_speed,
                "altitude": altitude,
                "heading": heading,
                "g_force": g_force,
                "in_atmosphere": altitude > 0 and altitude < 85000,
                "master_mode": "SCM",
                "hydrogen_pct": 100.0,
                "quantum_pct": 100.0,
                "boost_pct": 100.0,
                "hull_pct": 100.0,
                "shields": {"front": 100.0, "back": 100.0, "left": 100.0, "right": 100.0},
                "power": {"weapons": 33.3, "engines": 33.3, "shields": 33.4},
                "systems": {
                    "power_on": in_ship,
                    "engines_on": in_ship,
                    "shields_on": in_ship,
                    "weapons_on": in_ship,
                    "landing_gear": False,
                    "vtol": False,
                    "lights": False,
                    "coupled": True,
                    "cruise": False,
                    "doors_open": False,
                    "ports_locked": True,
                    "quantum_spooled": False,
                },
                "countermeasures": {"decoy": 24, "noise": 6},
                "warnings": [],
            },
            "character": {
                "health": health,
                "oxygen": o2,
                "hydration": hydration,
                "hunger": hunger,
                "body_temp_c": body_temp,
                "ambient_temp_c": ambient_temp,
                "heart_rate": heart_rate,
                "stamina": stamina,
                "posture": "Seated (Pilot)" if context_mode == "flight" else ("Seated (Driver)" if context_mode == "ground" else "On Foot"),
                "location": "",
                "auec": auec,
                "crimestat": 0,
            },
        }
