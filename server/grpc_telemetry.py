"""
Native Star Citizen local gRPC Telemetry & Control client (127.0.0.1:2942).

Uses gRPC Server Reflection to dynamically discover the exact protobuf schema
exported by the running Star Citizen build, stream live telemetry, list
triggerable actions (ListTriggerableActions), and execute bi-directional ship
controls (TriggerGameActions) without fragile keybind macros.
"""
from __future__ import annotations

import asyncio
import logging
import time
from typing import Any, Callable, Dict, List, Optional

logger = logging.getLogger("citizen_buddy.grpc")

try:
    import grpc
    from google.protobuf import descriptor_pb2, descriptor_pool, json_format, message_factory
    from grpc_reflection.v1alpha import reflection_pb2, reflection_pb2_grpc

    GRPC_AVAILABLE = True
except Exception as exc:  # pragma: no cover
    GRPC_AVAILABLE = False
    logger.warning("gRPC dependencies unavailable: %s", exc)


def _walk_find(obj: Any, candidate_keys: tuple[str, ...], default: Any = None) -> Any:
    """Recursively search a nested dict for any of the candidate keys (case-insensitive)."""
    if not isinstance(obj, dict):
        return default
    lowered = {k.lower(): v for k, v in obj.items()}
    for ck in candidate_keys:
        if ck.lower() in lowered and lowered[ck.lower()] is not None:
            return lowered[ck.lower()]
    for v in obj.values():
        if isinstance(v, dict):
            found = _walk_find(v, candidate_keys, None)
            if found is not None:
                return found
    return default


def _as_float(val: Any, default: float = 0.0) -> float:
    try:
        return float(val)
    except (TypeError, ValueError):
        return default


def _as_bool(val: Any, default: bool = False) -> bool:
    if isinstance(val, bool):
        return val
    if isinstance(val, (int, float)):
        return val != 0
    if isinstance(val, str):
        return val.strip().lower() in ("1", "true", "yes", "on", "active", "deployed", "open")
    return default


class SCGrpcTelemetryClient:
    """Resilient async client for Star Citizen's local gRPC telemetry server."""

    def __init__(self, address: str = "127.0.0.1:2942") -> None:
        self.address = address
        self.connected = False
        self.last_error: Optional[str] = None
        self.last_packet_ts: float = 0.0
        self.discovered_services: List[str] = []
        self.discovered_methods: List[str] = []
        self.triggerable_actions: List[Dict[str, Any]] = []
        self.latest_raw: Dict[str, Any] = {}
        self.latest_normalized: Dict[str, Any] = {}

        self._stop = False
        self._channel: Optional[Any] = None
        self._pool: Optional[Any] = None
        self._trigger_method_path: Optional[str] = None
        self._trigger_req_cls: Optional[Any] = None
        self._trigger_resp_cls: Optional[Any] = None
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
            self.last_error = "grpcio / protobuf not installed"
            return

        while not self._stop:
            try:
                await self._connect_and_stream()
            except asyncio.CancelledError:
                break
            except Exception as exc:
                self.connected = False
                self.last_error = str(exc)
            await asyncio.sleep(2.5)

    async def _connect_and_stream(self) -> None:
        channel = grpc.aio.insecure_channel(self.address)
        self._channel = channel
        try:
            await asyncio.wait_for(channel.channel_ready(), timeout=2.0)
        except Exception:
            await channel.close()
            self._channel = None
            self.connected = False
            self.last_error = f"Waiting for Star Citizen gRPC on {self.address}"
            return

        # Discover services via gRPC Server Reflection
        pool = descriptor_pool.DescriptorPool()
        self._pool = pool
        stub = reflection_pb2_grpc.ServerReflectionStub(channel)

        async def _reflect_call(req: Any) -> Any:
            async def _gen():
                yield req

            async for resp in stub.ServerReflectionInfo(_gen(), timeout=4.0):
                return resp
            return None

        list_resp = await _reflect_call(
            reflection_pb2.ServerReflectionRequest(list_services="")
        )
        if not list_resp or not list_resp.list_services_response.service:
            await channel.close()
            self.last_error = "Connected to port, but gRPC reflection returned no services"
            return

        services = [s.name for s in list_resp.list_services_response.service]
        self.discovered_services = services
        loaded_files: set[str] = set()

        async def _load_file_for_symbol(symbol: str) -> None:
            resp = await _reflect_call(
                reflection_pb2.ServerReflectionRequest(file_containing_symbol=symbol)
            )
            if not resp:
                return
            for raw_fd in resp.file_descriptor_response.file_descriptor_proto:
                fdp = descriptor_pb2.FileDescriptorProto()
                fdp.ParseFromString(raw_fd)
                if fdp.name not in loaded_files:
                    await _ensure_deps(fdp)
                    try:
                        pool.Add(fdp)
                    except Exception:
                        pass
                    loaded_files.add(fdp.name)

        async def _ensure_deps(fdp: Any) -> None:
            for dep in fdp.dependency:
                if dep in loaded_files:
                    continue
                dep_resp = await _reflect_call(
                    reflection_pb2.ServerReflectionRequest(file_by_filename=dep)
                )
                if not dep_resp:
                    continue
                for raw_dep in dep_resp.file_descriptor_response.file_descriptor_proto:
                    sub = descriptor_pb2.FileDescriptorProto()
                    sub.ParseFromString(raw_dep)
                    if sub.name not in loaded_files:
                        await _ensure_deps(sub)
                        try:
                            pool.Add(sub)
                        except Exception:
                            pass
                        loaded_files.add(sub.name)

        telemetry_service = None
        for svc in services:
            if "reflection" in svc.lower():
                continue
            await _load_file_for_symbol(svc)
            if "telemetry" in svc.lower() or telemetry_service is None:
                telemetry_service = svc

        if not telemetry_service:
            await channel.close()
            self.last_error = "No Star Citizen telemetry service found via reflection"
            return

        svc_desc = pool.FindServiceByName(telemetry_service)
        methods_list = [f"/{telemetry_service}/{m.name}" for m in svc_desc.methods]
        self.discovered_methods = methods_list

        stream_method = None
        list_actions_method = None
        trigger_method = None

        for m in svc_desc.methods:
            ml = m.name.lower()
            if m.server_streaming and (
                "telemetry" in ml or "stream" in ml or "subscribe" in ml or stream_method is None
            ):
                stream_method = m
            if "listtriggerable" in ml or ("list" in ml and "action" in ml):
                list_actions_method = m
            if "triggergameaction" in ml or ("trigger" in ml and "action" in ml):
                trigger_method = m

        # Wire up TriggerGameActions if exposed by this SC build
        if trigger_method is not None:
            self._trigger_method_path = f"/{telemetry_service}/{trigger_method.name}"
            self._trigger_req_cls = message_factory.GetMessageClass(trigger_method.input_type)
            self._trigger_resp_cls = message_factory.GetMessageClass(trigger_method.output_type)

        # Fetch ListTriggerableActions if available
        if list_actions_method is not None:
            try:
                req_cls = message_factory.GetMessageClass(list_actions_method.input_type)
                resp_cls = message_factory.GetMessageClass(list_actions_method.output_type)
                rpc = channel.unary_unary(
                    f"/{telemetry_service}/{list_actions_method.name}",
                    request_serializer=req_cls.SerializeToString,
                    response_deserializer=resp_cls.FromString,
                )
                resp_msg = await rpc(req_cls(), timeout=4.0)
                resp_dict = json_format.MessageToDict(resp_msg, preserving_proto_field_name=True)
                self.triggerable_actions = self._extract_actions_list(resp_dict)
            except Exception as exc:
                logger.info("ListTriggerableActions call skipped: %s", exc)

        if stream_method is None:
            await channel.close()
            self.last_error = "Telemetry service has no server-streaming method"
            return

        req_cls = message_factory.GetMessageClass(stream_method.input_type)
        resp_cls = message_factory.GetMessageClass(stream_method.output_type)
        stream_rpc = channel.unary_stream(
            f"/{telemetry_service}/{stream_method.name}",
            request_serializer=req_cls.SerializeToString,
            response_deserializer=resp_cls.FromString,
        )

        self.connected = True
        self.last_error = None
        logger.info("Connected to Star Citizen gRPC telemetry: /%s/%s", telemetry_service, stream_method.name)

        try:
            async for msg in stream_rpc(req_cls()):
                if self._stop:
                    break
                raw = json_format.MessageToDict(msg, preserving_proto_field_name=True)
                self.latest_raw = raw
                self.last_packet_ts = time.time()
                norm = self.normalize_telemetry(raw)
                self.latest_normalized = norm
                if self._on_update:
                    self._on_update(norm, raw)
        finally:
            self.connected = False
            await channel.close()
            self._channel = None

    async def trigger_action(self, action_name: str) -> Dict[str, Any]:
        """Execute a native Star Citizen TriggerGameActions call if connected."""
        if not self.connected or not self._channel or not self._trigger_method_path:
            return {
                "ok": False,
                "mode": "unavailable",
                "error": "Not connected to live Star Citizen gRPC TriggerGameActions",
            }
        try:
            req_cls = self._trigger_req_cls
            resp_cls = self._trigger_resp_cls
            req = req_cls()
            # Populate the first repeated string or scalar string field matching action name
            populated = False
            for field in req.DESCRIPTOR.fields:
                fl = field.name.lower()
                if field.label == field.LABEL_REPEATED and ("action" in fl or "name" in fl or "id" in fl):
                    if field.type == field.TYPE_STRING:
                        getattr(req, field.name).append(action_name)
                        populated = True
                        break
                    elif field.type == field.TYPE_MESSAGE:
                        item = getattr(req, field.name).add()
                        for sf in item.DESCRIPTOR.fields:
                            if sf.type == sf.TYPE_STRING:
                                setattr(item, sf.name, action_name)
                                populated = True
                                break
                        if populated:
                            break
                elif field.type == field.TYPE_STRING and ("action" in fl or "name" in fl or "id" in fl):
                    setattr(req, field.name, action_name)
                    populated = True
                    break

            if not populated:
                return {"ok": False, "error": "Could not map action field in TriggerGameActions proto"}

            rpc = self._channel.unary_unary(
                self._trigger_method_path,
                request_serializer=req_cls.SerializeToString,
                response_deserializer=resp_cls.FromString,
            )
            resp = await rpc(req, timeout=3.0)
            return {
                "ok": True,
                "mode": "grpc_live",
                "action": action_name,
                "response": json_format.MessageToDict(resp, preserving_proto_field_name=True),
            }
        except Exception as exc:
            return {"ok": False, "mode": "grpc_live", "action": action_name, "error": str(exc)}

    @staticmethod
    def _extract_actions_list(resp_dict: Dict[str, Any]) -> List[Dict[str, Any]]:
        actions: List[Dict[str, Any]] = []
        for v in resp_dict.values():
            if isinstance(v, list):
                for item in v:
                    if isinstance(item, str):
                        actions.append({"id": item, "label": item.replace("_", " ").title(), "category": "Game"})
                    elif isinstance(item, dict):
                        aid = item.get("name") or item.get("id") or item.get("action") or str(item)
                        label = item.get("display_name") or item.get("label") or aid.replace("_", " ").title()
                        cat = item.get("category") or item.get("group") or "Game"
                        actions.append({"id": str(aid), "label": str(label), "category": str(cat)})
        return actions

    @staticmethod
    def normalize_telemetry(raw: Dict[str, Any]) -> Dict[str, Any]:
        """Map CIG's live telemetry JSON tree into Citizen Buddy's unified dashboard state."""
        in_ship = _as_bool(_walk_find(raw, ("in_ship", "in_vehicle", "is_piloting", "in_cockpit"), False))
        ship_name = str(_walk_find(raw, ("ship_name", "vehicle_name", "vehicle_class", "ship_class"), "") or "")
        if ship_name and not in_ship:
            # If speed or ship_name is present alongside seat state
            seat = str(_walk_find(raw, ("seat_name", "seat_type", "posture"), "") or "").lower()
            if "pilot" in seat or "driver" in seat or "turret" in seat:
                in_ship = True

        vehicle_type = str(_walk_find(raw, ("vehicle_type", "domain"), "") or "").lower()
        if in_ship:
            context_mode = "ground" if ("ground" in vehicle_type or "rover" in ship_name.lower()) else "flight"
        else:
            context_mode = "onfoot"

        speed = _as_float(_walk_find(raw, ("speed", "velocity_magnitude", "current_speed", "airspeed"), 0.0))
        scm_speed = _as_float(_walk_find(raw, ("scm_speed", "max_scm_speed", "speed_limit"), 210.0), 210.0)
        max_speed = _as_float(_walk_find(raw, ("max_speed", "nav_max_speed"), 1150.0), 1150.0)

        h2_pct = _as_float(_walk_find(raw, ("hydrogen_fuel_pct", "fuel_pct", "hydrogen_fuel"), 100.0), 100.0)
        if 0.0 < h2_pct <= 1.0:
            h2_pct *= 100.0
        qt_pct = _as_float(_walk_find(raw, ("quantum_fuel_pct", "quantum_fuel"), 100.0), 100.0)
        if 0.0 < qt_pct <= 1.0:
            qt_pct *= 100.0
        boost_pct = _as_float(_walk_find(raw, ("boost_pct", "afterburner_pct", "boost"), 100.0), 100.0)
        if 0.0 < boost_pct <= 1.0:
            boost_pct *= 100.0

        hull_pct = _as_float(_walk_find(raw, ("hull_health_pct", "hull_integrity", "vehicle_health_pct"), 100.0), 100.0)
        if 0.0 < hull_pct <= 1.0:
            hull_pct *= 100.0

        sh_f = _as_float(_walk_find(raw, ("shield_front", "front_shield_pct", "shield_pct"), 100.0), 100.0)
        sh_b = _as_float(_walk_find(raw, ("shield_back", "rear_shield_pct", "shield_pct"), 100.0), 100.0)
        sh_l = _as_float(_walk_find(raw, ("shield_left", "left_shield_pct", "shield_pct"), 100.0), 100.0)
        sh_r = _as_float(_walk_find(raw, ("shield_right", "right_shield_pct", "shield_pct"), 100.0), 100.0)
        for val_name, v in (("f", sh_f), ("b", sh_b), ("l", sh_l), ("r", sh_r)):
            if 0.0 < v <= 1.0:
                if val_name == "f":
                    sh_f *= 100.0
                elif val_name == "b":
                    sh_b *= 100.0
                elif val_name == "l":
                    sh_l *= 100.0
                elif val_name == "r":
                    sh_r *= 100.0

        health = _as_float(_walk_find(raw, ("health", "actor_health", "health_pct"), 100.0), 100.0)
        if 0.0 < health <= 1.0:
            health *= 100.0
        o2 = _as_float(_walk_find(raw, ("oxygen", "oxygen_pct", "suit_oxygen"), 100.0), 100.0)
        if 0.0 < o2 <= 1.0:
            o2 *= 100.0
        hydration = _as_float(_walk_find(raw, ("hydration", "thirst", "hydration_pct"), 100.0), 100.0)
        if 0.0 < hydration <= 1.0:
            hydration *= 100.0
        hunger = _as_float(_walk_find(raw, ("hunger", "nutrition", "hunger_pct"), 100.0), 100.0)
        if 0.0 < hunger <= 1.0:
            hunger *= 100.0

        altitude = _as_float(_walk_find(raw, ("altitude", "radar_altitude", "height_above_ground"), 0.0))
        in_atmo = _as_bool(_walk_find(raw, ("in_atmosphere", "is_in_atmosphere"), altitude > 0 and altitude < 85000))

        return {
            "source": "LIVE",
            "context_mode": context_mode,
            "timestamp": time.time(),
            "ship": {
                "name": ship_name or "Unknown Ship",
                "manufacturer": str(_walk_find(raw, ("manufacturer", "ship_manufacturer"), "RSI") or "RSI"),
                "in_ship": in_ship,
                "speed": round(speed, 1),
                "scm_speed": round(scm_speed, 1),
                "max_speed": round(max_speed, 1),
                "altitude": round(altitude, 1),
                "heading": round(_as_float(_walk_find(raw, ("heading", "yaw", "compass_heading"), 0.0)), 1),
                "g_force": round(_as_float(_walk_find(raw, ("g_force", "g_load", "acceleration_g"), 1.0), 1.0), 2),
                "in_atmosphere": in_atmo,
                "master_mode": str(_walk_find(raw, ("master_mode", "flight_mode"), "SCM") or "SCM").upper(),
                "hydrogen_pct": round(h2_pct, 1),
                "quantum_pct": round(qt_pct, 1),
                "boost_pct": round(boost_pct, 1),
                "hull_pct": round(hull_pct, 1),
                "shields": {
                    "front": round(sh_f, 1),
                    "back": round(sh_b, 1),
                    "left": round(sh_l, 1),
                    "right": round(sh_r, 1),
                },
                "power": {
                    "weapons": round(_as_float(_walk_find(raw, ("power_weapons", "weapons_power_pct"), 33.3), 33.3), 1),
                    "engines": round(_as_float(_walk_find(raw, ("power_engines", "thrusters_power_pct"), 33.3), 33.3), 1),
                    "shields": round(_as_float(_walk_find(raw, ("power_shields", "shields_power_pct"), 33.4), 33.4), 1),
                },
                "systems": {
                    "power_on": _as_bool(_walk_find(raw, ("power_on", "ship_power"), True), True),
                    "engines_on": _as_bool(_walk_find(raw, ("engines_on", "thrusters_on"), True), True),
                    "shields_on": _as_bool(_walk_find(raw, ("shields_on",), True), True),
                    "weapons_on": _as_bool(_walk_find(raw, ("weapons_on",), True), True),
                    "landing_gear": _as_bool(_walk_find(raw, ("landing_gear", "landing_gear_deployed"), False)),
                    "vtol": _as_bool(_walk_find(raw, ("vtol", "vtol_active"), False)),
                    "lights": _as_bool(_walk_find(raw, ("lights", "headlights_on"), False)),
                    "coupled": _as_bool(_walk_find(raw, ("coupled", "ifcs_coupled"), True), True),
                    "cruise": _as_bool(_walk_find(raw, ("cruise", "cruise_control"), False)),
                    "doors_open": _as_bool(_walk_find(raw, ("doors_open", "exterior_doors_open"), False)),
                    "ports_locked": _as_bool(_walk_find(raw, ("ports_locked", "doors_locked"), True), True),
                    "quantum_spooled": _as_bool(_walk_find(raw, ("quantum_spooled", "quantum_ready"), False)),
                },
                "countermeasures": {
                    "decoy": int(_as_float(_walk_find(raw, ("decoy_count", "flares"), 24), 24)),
                    "noise": int(_as_float(_walk_find(raw, ("noise_count", "chaff"), 5), 5)),
                },
                "warnings": [],
            },
            "character": {
                "health": round(health, 1),
                "oxygen": round(o2, 1),
                "hydration": round(hydration, 1),
                "hunger": round(hunger, 1),
                "body_temp_c": round(_as_float(_walk_find(raw, ("body_temp", "body_temperature"), 37.0), 37.0), 1),
                "ambient_temp_c": round(_as_float(_walk_find(raw, ("ambient_temp", "external_temperature"), 21.0), 21.0), 1),
                "heart_rate": int(_as_float(_walk_find(raw, ("heart_rate", "bpm"), 72), 72)),
                "stamina": round(_as_float(_walk_find(raw, ("stamina", "stamina_pct"), 100.0), 100.0), 1),
                "posture": str(_walk_find(raw, ("posture", "stance"), "Standing") or "Standing"),
                "location": str(_walk_find(raw, ("location", "zone", "zone_name"), "Stanton System") or "Stanton System"),
                "auec": int(_as_float(_walk_find(raw, ("auec", "money", "wallet_balance"), 0), 0)),
                "crimestat": int(_as_float(_walk_find(raw, ("crimestat", "crime_stat"), 0), 0)),
            },
        }
