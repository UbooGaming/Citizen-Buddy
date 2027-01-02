"""
Native Star Citizen local gRPC Telemetry & Control client (127.0.0.1:2942).

Connects directly to `/sc.game.telemetry.v1.GameTelemetryService/TelemetryStream`
using a zero-schema pure-Python Protobuf wire decoder (so it works immediately
without requiring gRPC Server Reflection or external .proto files).
"""
from __future__ import annotations

import asyncio
import logging
import math
import re
import struct
import time
from typing import Any, Callable, Dict, List, Optional, Tuple

logger = logging.getLogger("citizen_buddy.grpc")

TELEMETRY_METHOD = "/sc.game.telemetry.v1.GameTelemetryService/TelemetryStream"
TRIGGER_ACTION_METHOD = "/sc.game.telemetry.v1.GameTelemetryService/TriggerGameAction"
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


def _encode_varint_field(field_num: int, val: int) -> bytes:
    return _encode_varint((field_num << 3) | 0) + _encode_varint(max(0, int(val)))


class SCGrpcTelemetryClient:
    """Resilient async client for Star Citizen's local gRPC TelemetryStream."""

    def __init__(self, address: str = "127.0.0.1:2942", passphrase: str = "") -> None:
        self.address = address
        self.passphrase = (passphrase or "").strip()
        self.connected = False
        self.last_error: Optional[str] = None
        self.last_packet_ts: float = 0.0
        self.frames_received: int = 0
        self.discovered_services: List[str] = ["sc.game.telemetry.v1.GameTelemetryService"]
        self.discovered_methods: List[str] = [TELEMETRY_METHOD]
        self.triggerable_actions: List[Dict[str, Any]] = []
        self.latest_raw: Dict[str, Any] = {}
        self.latest_normalized: Dict[str, Any] = {}
        self._last_contract: Optional[Dict[str, Any]] = None
        self._last_contract_rev: int = -1

        self._stop = False
        self._channel: Optional[Any] = None
        self._active_call: Optional[Any] = None
        self._wake_event: Optional[asyncio.Event] = None
        self._on_update: Optional[Callable[[Dict[str, Any], Dict[str, Any]], None]] = None

    def force_reconnect(self) -> None:
        """Immediately cancel any stalled gRPC stream/channel and wake the reconnect loop."""
        self.connected = False
        self.last_error = "Reconnecting to Star Citizen..."
        call = self._active_call
        if call is not None:
            try:
                call.cancel()
            except Exception:
                pass
        if self._wake_event is not None:
            try:
                self._wake_event.set()
            except Exception:
                pass

    def set_address(self, address: str) -> None:
        if address and address != self.address:
            self.address = address
            self.force_reconnect()

    def set_passphrase(self, passphrase: str) -> None:
        clean = (passphrase or "").strip()
        if clean != self.passphrase:
            self.passphrase = clean
            self.force_reconnect()

    def _auth_metadata(self) -> Optional[List[Tuple[str, str]]]:
        if self.passphrase:
            return [("authorization", f"Bearer {self.passphrase}")]
        return None

    def set_callback(self, cb: Callable[[Dict[str, Any], Dict[str, Any]], None]) -> None:
        self._on_update = cb

    def stop(self) -> None:
        self._stop = True

    def status_dict(self) -> Dict[str, Any]:
        return {
            "grpc_available": GRPC_AVAILABLE,
            "address": self.address,
            "connected": self.connected,
            "passphrase_set": bool(self.passphrase),
            "needs_passphrase": bool(self.last_error and "passphrase" in self.last_error.lower()),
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

        self._wake_event = asyncio.Event()
        while not self._stop:
            self._wake_event.clear()
            try:
                await self._connect_and_stream()
            except asyncio.CancelledError:
                break
            except Exception as exc:
                self.connected = False
                err_s = str(exc)
                if "UNAUTHENTICATED" in err_s.upper():
                    self.last_error = "Passphrase required — paste your Telemetry Passphrase from Star Citizen (Options → Comms, FOIP & Head Tracking)"
                elif "RESOURCE_EXHAUSTED" in err_s.upper():
                    self.last_error = "Telemetry rate-limited after wrong passphrase — retrying shortly..."
                else:
                    self.last_error = err_s
            try:
                await asyncio.wait_for(self._wake_event.wait(), timeout=2.0)
            except asyncio.TimeoutError:
                pass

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

        meta = self._auth_metadata()
        # Try fetching ListTriggerableActions (non-fatal if not supported on this build)
        try:
            list_rpc = channel.unary_unary(
                LIST_ACTIONS_METHOD,
                request_serializer=lambda x: x,
                response_deserializer=lambda x: x,
            )
            raw_actions = await list_rpc(b"", timeout=2.0, metadata=meta)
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

        call = stream_rpc(b"", metadata=meta)
        self._active_call = call
        try:
            while not self._stop:
                try:
                    raw_frame = await asyncio.wait_for(call.read(), timeout=6.0)
                except asyncio.TimeoutError:
                    logger.info("Telemetry stream stalled (>6s without frame) — reconnecting...")
                    break
                if raw_frame is grpc.aio.EOF or not raw_frame:
                    break
                decoded = decode_wire(raw_frame)
                self.latest_raw = decoded
                self.last_packet_ts = time.time()
                self.frames_received += 1
                norm = self.normalize_wire_frame(decoded)
                # Cache revisioned Tracked Contract (6.2.7) across frames per types.proto
                tc = norm.pop("_tracked_contract", None)
                if tc and tc.get("details"):
                    self._last_contract = tc["details"]
                    self._last_contract_rev = tc.get("revision", 0)
                elif tc is None and not _get(decoded, "6", "2", "7"):
                    self._last_contract = None
                if self._last_contract:
                    norm["contracts"] = [self._last_contract]
                self.latest_normalized = norm
                if self._on_update:
                    self._on_update(norm, decoded)
        finally:
            self._active_call = None
            try:
                call.cancel()
            except Exception:
                pass
            self.connected = False
            await channel.close()
            self._channel = None

    async def trigger_action(self, action_name: str, hold_ms: int = 0) -> Dict[str, Any]:
        """Attempt native TriggerGameAction call over local gRPC (official Alpha 5.0+ RPC with optional hold_ms)."""
        if not self.connected or not self._channel:
            return {"ok": False, "mode": "unavailable", "error": "Not connected to live Star Citizen telemetry"}
        try:
            rpc = self._channel.unary_unary(
                TRIGGER_ACTION_METHOD,
                request_serializer=lambda x: x,
                response_deserializer=lambda x: x,
            )
            payload = _encode_string_field(1, action_name)
            if hold_ms and int(hold_ms) > 0:
                payload += _encode_varint_field(2, min(10000, int(hold_ms)))
            resp_bytes = await rpc(payload, timeout=max(2.5, (hold_ms / 1000.0) + 2.0), metadata=self._auth_metadata())
            decoded = decode_wire(resp_bytes) if resp_bytes else {}
            status_code = int(_as_float(decoded.get("1"), 1))
            if status_code not in (0, 1):
                return {"ok": False, "mode": "grpc_live", "action": action_name, "error": str(decoded.get("2") or f"Action rejected (status {status_code})")}
            return {
                "ok": True,
                "mode": "grpc_live",
                "action": action_name,
                "message": f"Triggered [{action_name}]{f' ({hold_ms}ms hold)' if hold_ms else ''} natively via SC Telemetry",
                "response": decoded,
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
                        cat = str(item.get("2") or "LIVE").strip()
                        holdable = bool(_as_float(item.get("3"), 0))
                        clean_lbl = re.sub(r"^(v_|pc_|turret_)", "", aid).replace("_", " ").strip().title() or aid
                        actions.append({"id": aid, "label": clean_lbl, "category": cat, "holdable": holdable})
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
        # SC 4.10.3: 6.1.3 = Nutrition/Hunger, 6.1.4 = Hydration/Thirst
        hunger = _pair_pct(vitals.get("3"), 100.0)
        hydration = _pair_pct(vitals.get("4"), 100.0)
        body_temp = round(_as_float(_get(vitals, "5", "1", default=37.0), 37.0), 1)
        heart_rate = int(round(_as_float(vitals.get("7"), 72.0)))
        g_force = round(_as_float(vitals.get("8"), 1.0), 2)
        stamina = _pair_pct(vitals.get("9"), 100.0)
        auec = int(_as_float(meta.get("4"), 0))
        ambient_temp = round(_as_float(env.get("1"), 21.0), 1)

        # Vehicle / Ship state (Official sc.game.telemetry.v1.VehicleState at 3.2)
        v_state = _get(w, "3", "2", default={}) if in_ship else {}
        if not isinstance(v_state, dict):
            v_state = {}

        if in_ship:
            if isinstance(v_state.get("2"), str) and v_state["2"]:
                ship_class = _clean_ship_name(v_state["2"])
            if isinstance(v_state.get("1"), str) and v_state["1"]:
                ship_name = _clean_ship_name(v_state["1"])
        veh_type = int(_as_float(v_state.get("4"), 0))  # 1=SPACESHIP, 2=GROUND, 3=GRAVLEV, 4=BOAT
        in_turret = isinstance(w.get("8"), dict) and bool(w.get("8"))
        crew_role = int(_as_float(meta.get("2"), 0))  # 1=PILOT, 2=GUNNER, 3=CREW
        op_mode = int(_as_float(meta.get("5"), 0))    # 4=TURRET, 7=MINING, 11=SALVAGE
        if in_turret or crew_role == 2 or op_mode == 4:
            context_mode = "turret"
        elif in_ship:
            if veh_type in (2, 3):
                context_mode = "ground"
            else:
                context_mode = "flight"
        else:
            context_mode = "onfoot"

        # Flight Dynamics (3.2.8 -> 1: VehicleFlightState, 2: VehicleFlightSettings, 3: VehicleFlightInstruments)
        flight = v_state.get("8") if isinstance(v_state.get("8"), dict) else {}
        f_state = flight.get("1") if isinstance(flight.get("1"), dict) else {}
        f_set = flight.get("2") if isinstance(flight.get("2"), dict) else {}
        kin = flight.get("3") if isinstance(flight.get("3"), dict) else {}

        # Official VehicleFlightInstruments (types.proto lines 151-172)
        speed = round(abs(_as_float(kin.get("1"), 0.0)), 1)
        hydrogen_pct = round(max(0.0, min(100.0, _as_float(kin.get("2"), 1.0) * 100.0)), 1) if "2" in kin else 100.0
        quantum_pct = round(max(0.0, min(100.0, _as_float(kin.get("3"), 1.0) * 100.0)), 1) if "3" in kin else 100.0
        g_meter = kin.get("4") if isinstance(kin.get("4"), dict) else {}
        peak_g = round(_as_float(g_meter.get("2"), 0.0), 2) if "2" in g_meter else None
        if "1" in g_meter:
            g_force = round(_as_float(g_meter.get("1"), g_force), 2)
        boost_node = kin.get("5") if isinstance(kin.get("5"), dict) else {}
        boost_pct = round(max(0.0, min(100.0, _as_float(boost_node.get("3"), 1.0) * 100.0)), 1) if "3" in boost_node else 100.0
        sea_alt = _as_float(kin.get("6"), 0.0)
        raw_radar_alt = _as_float(kin.get("7"), 0.0) if "7" in kin else None
        raw_vsi = _as_float(kin.get("8"), 0.0) if "8" in kin else 0.0
        vsi = round(raw_vsi, 1) if (math.isfinite(raw_vsi) and abs(raw_vsi) < 1e6) else 0.0
        has_valid_sea_alt = ("6" in kin) and math.isfinite(sea_alt) and (-50_000.0 < sea_alt < 10_000_000.0)
        has_valid_radar_alt = (
            raw_radar_alt is not None
            and math.isfinite(raw_radar_alt)
            and (-50_000.0 < raw_radar_alt < 10_000_000.0)
        )
        radar_alt = round(raw_radar_alt, 1) if has_valid_radar_alt else None
        altitude = round(sea_alt, 1) if has_valid_sea_alt else radar_alt
        atmo_density = _as_float(kin.get("9"), 0.0)
        heading = round(_as_float(kin.get("10"), 0.0) % 360.0, 1)
        scm_speed = 210.0
        max_speed = 1150.0

        # Official Master Mode (3.2.12: 1=NAV, 2=SCM, 3=STEALTH; 2=spooled)
        mm_node = v_state.get("12") if isinstance(v_state.get("12"), dict) else {}
        mm_code = int(_as_float(mm_node.get("1"), 2))
        master_mode = "NAV" if mm_code == 1 else ("STEALTH" if mm_code == 3 else "SCM")
        master_mode_spooled = bool(_as_float(mm_node.get("2"), 1)) if "2" in mm_node else True

        # Official Quantum Travel (3.2.13)
        qt_node = v_state.get("13") if isinstance(v_state.get("13"), dict) else {}
        qt_state_code = int(_as_float(qt_node.get("1"), 0))  # 1=OFF, 2=IDLE, 3=ALIGNING, 4=TRAVELING, 5=COOLDOWN
        qt_state_names = {0: "OFF", 1: "OFF", 2: "IDLE", 3: "ALIGNING", 4: "TRAVELING", 5: "COOLDOWN"}
        qt_dest_node = qt_node.get("4") if isinstance(qt_node.get("4"), dict) else {}
        raw_qt_eta = _as_float(qt_node.get("5"), 0.0) if "5" in qt_node else None
        raw_qt_dist = _as_float(qt_node.get("6"), 0.0) if "6" in qt_node else None
        quantum_travel = {
            "state": qt_state_names.get(qt_state_code, "OFF"),
            "spool_pct": round(max(0.0, min(100.0, _as_float(qt_node.get("2"), 0.0) * 100.0)), 1),
            "calibration_pct": round(max(0.0, min(100.0, _as_float(qt_node.get("3"), 0.0) * 100.0)), 1),
            "destination": str(qt_dest_node.get("2") or qt_dest_node.get("1") or "").strip(),
            "eta_seconds": round(raw_qt_eta, 1) if (raw_qt_eta is not None and math.isfinite(raw_qt_eta) and 0 < raw_qt_eta < 86400) else None,
            "remaining_distance_m": round(raw_qt_dist, 1) if (raw_qt_dist is not None and math.isfinite(raw_qt_dist) and 0 < raw_qt_dist < 1e15) else None,
        }

        # Official 10-Lamp VehicleAnnunciator (3.2.7: 1=NOMINAL, 2=OFF, 3=MINOR_FLASH, 4=MINOR, 5=MAJOR_FLASH, 6=MAJOR)
        ann_node = v_state.get("7") if isinstance(v_state.get("7"), dict) else {}
        ann_map_keys = [
            ("1", "pwr"), ("2", "wpn"), ("3", "thr"), ("4", "shld"), ("5", "cool"),
            ("6", "qdrv"), ("7", "radr"), ("8", "prox"), ("9", "hit"), ("10", "misl"),
        ]
        ann_state_names = {0: "off", 1: "nominal", 2: "off", 3: "minor_flash", 4: "minor", 5: "major_flash", 6: "major"}
        annunciators: Dict[str, str] = {}
        for fnum, akey in ann_map_keys:
            annunciators[akey] = ann_state_names.get(int(_as_float(ann_node.get(fnum), 0)), "off")

        warnings: List[str] = []
        if annunciators["misl"] in ("minor", "minor_flash", "major", "major_flash"):
            warnings.append("INCOMING MISSILE")
        if annunciators["hit"] in ("minor", "minor_flash", "major", "major_flash"):
            warnings.append("TAKING FIRE")
        if annunciators["prox"] in ("minor", "minor_flash", "major", "major_flash"):
            warnings.append("PROXIMITY ALERT")
        if boost_node and bool(_as_float(boost_node.get("4"), 0)):
            warnings.append("BOOST CRITICAL")

        # Official VehicleFlightState (3.2.8.1: 1=is_landed, 2=gear, 3=vtol, 4=transformation; 3=DEPLOYED, 2=DEPLOYING)
        is_landed = bool(_as_float(f_state.get("1"), 0))
        gear_state = int(_as_float(f_state.get("2"), 0))
        vtol_state = int(_as_float(f_state.get("3"), 0))
        transform_code = int(_as_float(f_state.get("4"), 0))
        transform_names = {0: "", 1: "RETRACTED", 2: "DEPLOYING", 3: "DEPLOYED", 4: "RETRACTING"}
        transform_state = transform_names.get(transform_code, "")
        landing_gear = gear_state in (2, 3)
        vtol_on = vtol_state in (2, 3)

        # Official Doors & Lights (3.2.5 lights_enabled, 3.2.6 VehicleDoorState)
        lights_on = bool(_as_float(v_state.get("5"), 0))
        door_node = v_state.get("6") if isinstance(v_state.get("6"), dict) else {}
        doors_open = int(_as_float(door_node.get("1"), 2)) == 1
        ports_locked = int(_as_float(door_node.get("2"), 2)) == 2

        # Official VehiclePowerState (3.2.9: 1=powerplants, 2=engines, 3=weapons, 4=coolers, 5=life_support, 6=gravity_gen, 7=sensors, 8=shld_gen, 9=shld_emit)
        # IMPORTANT: In Protobuf3, `false` booleans are omitted from the wire! When field 9 is present, missing fields mean OFF (0), NOT ON (1).
        has_pwr = isinstance(v_state.get("9"), dict)
        pwr_node = v_state.get("9") if has_pwr else {}
        if in_ship and has_pwr:
            power_on = bool(_as_float(pwr_node.get("1"), 0))
            engines_on = bool(_as_float(pwr_node.get("2"), 0))
            weapons_on = bool(_as_float(pwr_node.get("3"), 0))
            coolers_on = bool(_as_float(pwr_node.get("4"), 0))
            life_support_on = bool(_as_float(pwr_node.get("5"), 0))
            gravity_gen_on = bool(_as_float(pwr_node.get("6"), 0))
            sensors_on = bool(_as_float(pwr_node.get("7"), 0))
            shields_on = bool(_as_float(pwr_node.get("8"), _as_float(pwr_node.get("9"), 0)))
        elif in_ship:
            power_on = annunciators.get("pwr") not in ("off", "")
            engines_on = annunciators.get("thr") not in ("off", "")
            weapons_on = annunciators.get("wpn") not in ("off", "")
            shields_on = annunciators.get("shld") not in ("off", "")
            coolers_on = annunciators.get("cool") not in ("off", "")
            life_support_on = power_on
            gravity_gen_on = power_on
            sensors_on = annunciators.get("radr") not in ("off", "")
        else:
            power_on = engines_on = weapons_on = coolers_on = life_support_on = gravity_gen_on = sensors_on = shields_on = False

        # Official VehicleShields (3.2.10: 1=level, 2=faces [Front, Back, Left, Right]) & Health (3.2.11)
        sh_node = v_state.get("10") if isinstance(v_state.get("10"), dict) else {}
        sh_level = round(max(0.0, min(100.0, _as_float(sh_node.get("1"), 1.0) * 100.0)), 1) if "1" in sh_node else 100.0
        sh_faces = sh_node.get("2")
        if isinstance(sh_faces, list) and len(sh_faces) >= 4:
            sh_f, sh_b, sh_l, sh_r = [round(max(0.0, min(100.0, _as_float(x, 1.0) * 100.0)), 1) for x in sh_faces[:4]]
        elif isinstance(sh_faces, list) and len(sh_faces) == 2:
            sh_f = round(max(0.0, min(100.0, _as_float(sh_faces[0], 1.0) * 100.0)), 1)
            sh_b = round(max(0.0, min(100.0, _as_float(sh_faces[1], 1.0) * 100.0)), 1)
            sh_l = sh_r = sh_level
        else:
            sh_f = sh_b = sh_l = sh_r = sh_level
        hull_pct = round(max(0.0, min(100.0, _as_float(v_state.get("11"), 1.0) * 100.0)), 1) if "11" in v_state else 100.0

        # Official IFCS + MFD Config live states (3.2.8.2 + 4.1 WeaponsSettings)
        def _avail_active(node: Any, default: bool = False) -> bool:
            if isinstance(node, dict):
                return bool(_as_float(node.get("2"), 0))
            return default

        coupled_on = _avail_active(f_set.get("1"), True)
        esp_on = _avail_active(f_set.get("2"), False)
        grav_comp_on = _avail_active(f_set.get("3"), True)
        gsafe_on = _avail_active(f_set.get("4"), True)
        cruise_on = _avail_active(f_set.get("5"), False)
        speed_lim_on = _avail_active(f_set.get("7"), False)
        prox_assist_on = _avail_active(f_set.get("8"), False)
        wind_comp_on = _avail_active(f_set.get("16"), False)
        adv_hud_scm = bool(_as_float(f_set.get("12"), 0))
        adv_hud_nav = bool(_as_float(f_set.get("13"), 0))
        adv_hud_labels = bool(_as_float(f_set.get("14"), 0))
        course_pred_on = bool(_as_float(f_set.get("15"), 0))
        light_amp_on = bool(_as_float(f_set.get("19"), 0)) or bool(_as_float(_get(w, "8", "1", default=0), 0))

        wep_frame = w.get("4") if isinstance(w.get("4"), dict) else {}
        wep_set = wep_frame.get("1") if isinstance(wep_frame.get("1"), dict) else {}
        prec_lines = bool(_as_float(wep_set.get("3"), 0))
        staggered_fire = bool(_as_float(wep_set.get("4"), 0))
        lag_pips = bool(_as_float(wep_set.get("5"), 0))
        gimbals_locked = bool(_as_float(wep_set.get("8"), 0))

        # Live Weapon Group & Individual Weapons (4.2, 4.3, 4.4)
        weapon_preset_name = str(wep_frame.get("3") or "").strip()
        raw_weps = wep_frame.get("4") or []
        if isinstance(raw_weps, dict):
            raw_weps = [raw_weps]
        weapons_list: List[Dict[str, Any]] = []
        if isinstance(raw_weps, list):
            for wp in raw_weps[:10]:
                if not isinstance(wp, dict):
                    continue
                wname = _clean_ship_name(str(wp.get("1") or ""))
                # Strip trailing numeric entity ID if present (e.g. "... 987406735034")
                parts = wname.split()
                if len(parts) > 1 and parts[-1].isdigit() and len(parts[-1]) >= 6:
                    wname = " ".join(parts[:-1])
                weapons_list.append(
                    {
                        "name": wname or "Weapon",
                        "powered": bool(_as_float(wp.get("2"), 0)),
                        "ready": bool(_as_float(wp.get("3"), 0)),
                        "in_preset": bool(_as_float(wp.get("4"), 1)),
                    }
                )

        # Live Countermeasures (Field 4.5: [{1: 1, 2: decoy_cnt}, {1: 2, 2: noise_cnt}])
        decoy_cnt = 0
        noise_cnt = 0
        cm_list = _get(w, "4", "5", default=[])
        if isinstance(cm_list, dict):
            cm_list = [cm_list]
        if isinstance(cm_list, list):
            for cm in cm_list:
                if not isinstance(cm, dict):
                    continue
                cm_type = int(_as_float(cm.get("1"), 0))
                cm_val = int(_as_float(cm.get("2"), 0))
                if cm_type == 1:
                    decoy_cnt = cm_val
                elif cm_type == 2:
                    noise_cnt = cm_val

        # Official Actor Location (6.2.6), Tracked Contract (6.2.7), CrimeStat (6.2.8), Player Name (6.2.9)
        loc_text = ""
        loc_node = meta.get("6") if isinstance(meta.get("6"), dict) else {}
        hier = loc_node.get("1")
        if isinstance(hier, dict):
            hier = [hier]
        if isinstance(hier, list) and hier:
            names = [h.get("2") or h.get("1") for h in hier if isinstance(h, dict) and (h.get("2") or h.get("1"))]
            if names:
                loc_text = " • ".join(names[-2:])
        juris_node = loc_node.get("2") if isinstance(loc_node.get("2"), dict) else {}
        jurisdiction = str(juris_node.get("2") or juris_node.get("1") or "").strip()
        armistice_zone = bool(_as_float(loc_node.get("3"), 0))
        intoxication_level = int(_as_float(vitals.get("10"), 0))
        local_gravity = round(_as_float(vitals.get("8"), 1.0), 2) if "8" in vitals else None
        pressure_atm = round(_as_float(vitals.get("9"), 1.0), 2) if "9" in vitals else None
        radiation_rate = round(_as_float(env.get("2"), 0.0), 2)
        breathable_atmo = bool(_as_float(env.get("3"), 1)) if "3" in env else True

        # Discrete EventsFrame (5.1) & ForceFeedbackFrame (7)
        ev_names = {1: "SPAWN", 2: "DEAD", 3: "ENTER_SEAT", 4: "LEAVE_SEAT", 5: "RESPAWN", 6: "DOWNED"}
        raw_evs = _get(w, "5", "1", default=[])
        if isinstance(raw_evs, dict):
            raw_evs = [raw_evs]
        events_list: List[str] = []
        if isinstance(raw_evs, list):
            for ev in raw_evs:
                if isinstance(ev, dict):
                    ec = int(_as_float(ev.get("1"), 0))
                    if ec in ev_names:
                        events_list.append(ev_names[ec])

        ffb_node = w.get("7") if isinstance(w.get("7"), dict) else {}
        stick_shaker = round(_as_float(ffb_node.get("5"), 0.0), 2) if "5" in ffb_node else 0.0
        gunfire_ffb = round(_as_float(ffb_node.get("4"), 0.0), 2) if "4" in ffb_node else 0.0

        crimestat = int(_as_float(meta.get("8"), 0))
        player_name = str(meta.get("9") or "").strip()

        tracked_contract = None
        tc_node = meta.get("7") if isinstance(meta.get("7"), dict) else None
        if tc_node:
            rev = int(_as_float(tc_node.get("1"), 0))
            det = tc_node.get("2") if isinstance(tc_node.get("2"), dict) else None
            if det and det.get("2"):
                cur_obj = _get(det, "4", "1", default="")
                ends_at = int(_as_float(det.get("7"), 0)) if "7" in det else None
                tracked_contract = {
                    "revision": rev,
                    "details": {
                        "id": str(det.get("1") or rev),
                        "title": str(det.get("2") or "Active Contract"),
                        "giver": str(det.get("3") or ""),
                        "reward": "",
                        "objectives": [str(cur_obj)] if cur_obj else [],
                        "progress": f"{int(_as_float(det.get('5'), 0))}/{int(_as_float(det.get('6'), 0))}",
                        "ends_at_unix_ms": ends_at if (ends_at and ends_at > 0) else None,
                    },
                }

        # Official GameDebugInfo (9.5 -> native Server FPS, Client FPS, Ping, Loss, BwIn/Out, VRAM, Shard, Hitches, Frame Times!)
        dbg = _get(w, "9", "5", default={}) or {}
        native_debug = None
        if isinstance(dbg, dict) and dbg:
            net = dbg.get("7") if isinstance(dbg.get("7"), dict) else {}
            srv = dbg.get("8") if isinstance(dbg.get("8"), dict) else {}
            vram = dbg.get("6") if isinstance(dbg.get("6"), dict) else {}
            uni_ms = int(_as_float(dbg.get("9"), 0))
            uni_str = ""
            if uni_ms > 0:
                try:
                    from datetime import datetime, timezone
                    uni_str = datetime.fromtimestamp(uni_ms / 1000.0, tz=timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
                except Exception:
                    uni_str = ""
            native_debug = {
                "client_fps": round(_as_float(dbg.get("1"), 0.0), 1) if "1" in dbg else None,
                "main_thread_ms": round(_as_float(dbg.get("3"), 0.0), 1) if "3" in dbg else None,
                "render_thread_ms": round(_as_float(dbg.get("4"), 0.0), 1) if "4" in dbg else None,
                "gpu_ms": round(_as_float(dbg.get("5"), 0.0), 1) if "5" in dbg else None,
                "server_fps": round(_as_float(srv.get("1"), 0.0), 1) if "1" in srv else None,
                "server_min_ms": round(_as_float(srv.get("2"), 0.0), 1) if "2" in srv else None,
                "server_max_ms": round(_as_float(srv.get("3"), 0.0), 1) if "3" in srv else None,
                "server_hitches": int(_as_float(srv.get("4"), 0)) if "4" in srv else None,
                "ping_ms": round(_as_float(net.get("1"), 0.0), 1) if "1" in net else None,
                "packet_loss_pct": round(_as_float(net.get("2"), 0.0), 2) if "2" in net else None,
                "bw_in_kbps": round(_as_float(net.get("3"), 0.0) / 1000.0, 1) if "3" in net else None,
                "bw_out_kbps": round(_as_float(net.get("4"), 0.0) / 1000.0, 1) if "4" in net else None,
                "ram_working_gb": round(_as_float(vram.get("1"), 0.0) / 1024.0, 2) if "1" in vram else None,
                "ram_committed_gb": round(_as_float(vram.get("2"), 0.0) / 1024.0, 2) if "2" in vram else None,
                "shard_id": str(dbg.get("10") or dbg.get("11") or "").strip() or None,
                "universe_time": uni_str or None,
                "universe_time_unix_s": (uni_ms / 1000.0) if uni_ms > 0 else None,
            }

        mfr = str(v_state.get("3") or "").strip()
        display_ship = ship_class or ship_name or ("On Foot" if not in_ship else "Active Ship")
        return {
            "source": "LIVE",
            "context_mode": context_mode,
            "operator_mode": op_mode,
            "timestamp": time.time(),
            "native_debug": native_debug,
            "events": events_list,
            "force_feedback": {"stick_shaker": stick_shaker, "gunfire": gunfire_ffb},
            "_tracked_contract": tracked_contract,
            "ship": {
                "name": display_ship,
                "manufacturer": mfr or (display_ship.split()[0].upper() if display_ship else "LIVE"),
                "in_ship": in_ship,
                "speed": speed,
                "scm_speed": scm_speed,
                "max_speed": max_speed,
                "altitude": altitude,
                "radar_alt": radar_alt,
                "vsi": vsi,
                "heading": heading,
                "g_force": g_force,
                "peak_g": peak_g,
                "is_landed": is_landed,
                "transform_state": transform_state,
                "in_atmosphere": atmo_density > 0.01 or (altitude is not None and 0 < altitude < 85000),
                "master_mode": master_mode,
                "master_mode_spooled": master_mode_spooled,
                "hydrogen_pct": hydrogen_pct,
                "quantum_pct": quantum_pct,
                "boost_pct": boost_pct,
                "hull_pct": hull_pct,
                "shields": {"front": sh_f, "back": sh_b, "left": sh_l, "right": sh_r},
                "power": {"weapons": 33.3, "engines": 33.3, "shields": 33.4},
                "quantum_travel": quantum_travel,
                "annunciators": annunciators,
                "weapon_preset": weapon_preset_name,
                "weapons_list": weapons_list,
                "mfd_flags": {
                    "adv_hud_scm": adv_hud_scm,
                    "adv_hud_nav": adv_hud_nav,
                    "hud_labels": adv_hud_labels,
                    "cfg_coupled": coupled_on,
                    "cfg_cruise": cruise_on,
                    "cfg_gsafe": gsafe_on,
                    "cfg_grav": grav_comp_on,
                    "cfg_esp": esp_on,
                    "cfg_speed_lim": speed_lim_on,
                    "cfg_prox_assist": prox_assist_on,
                    "cfg_wind_comp": wind_comp_on,
                    "cfg_course_pred": course_pred_on,
                    "cfg_gimbals": gimbals_locked,
                    "cfg_prec": prec_lines,
                    "cfg_staggered": staggered_fire,
                    "cfg_pips": lag_pips,
                    "light_amp": light_amp_on,
                },
                "systems": {
                    "power_on": power_on,
                    "engines_on": engines_on,
                    "shields_on": shields_on,
                    "weapons_on": weapons_on,
                    "coolers_on": coolers_on,
                    "life_support_on": life_support_on,
                    "gravity_gen_on": gravity_gen_on,
                    "sensors_on": sensors_on,
                    "landing_gear": landing_gear,
                    "vtol": vtol_on,
                    "lights": lights_on,
                    "coupled": coupled_on,
                    "cruise": cruise_on,
                    "doors_open": doors_open,
                    "ports_locked": ports_locked,
                    "quantum_spooled": qt_state_code in (3, 4) or master_mode == "NAV",
                    "light_amp": light_amp_on,
                },
                "countermeasures": {"decoy": decoy_cnt, "noise": noise_cnt},
                "warnings": warnings,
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
                "gravity": local_gravity,
                "pressure_atm": pressure_atm,
                "posture": "Seated (Turret)" if context_mode == "turret" else ("Seated (Pilot)" if context_mode == "flight" else ("Seated (Driver)" if context_mode == "ground" else "On Foot")),
                "location": loc_text,
                "jurisdiction": jurisdiction,
                "armistice_zone": armistice_zone,
                "breathable_atmosphere": breathable_atmo,
                "radiation_rate": radiation_rate,
                "intoxication_level": intoxication_level,
                "auec": auec,
                "crimestat": crimestat,
                "player_name": player_name,
            },
        }
