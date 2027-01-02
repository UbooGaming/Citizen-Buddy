"""
Citizen Buddy — Local Live Cockpit Dashboard Server for Star Citizen.

Serves the zero-build responsive web UI, streams live gRPC telemetry (with
automatic Demo Simulator fallback), watches Game.log, executes TriggerGameActions,
and manages one-click USER.cfg telemetry setup.
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import re
import socket
import sys
import threading
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple

# Ensure windowless pythonw.exe launches never crash on None stdout/stderr
if sys.stdout is None or sys.stderr is None:
    _log_dir = Path(__file__).resolve().parent.parent / "data"
    _log_dir.mkdir(parents=True, exist_ok=True)
    _log_fh = (_log_dir / "server.log").open("a", encoding="utf-8", buffering=1)
    if sys.stdout is None:
        sys.stdout = _log_fh
    if sys.stderr is None:
        sys.stderr = _log_fh

from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from .alert_overlay import AlertBannerOverlay
from .blueprints_feed import BlueprintsFeedManager
from .blueprint_ocr import BlueprintOCRScanner
from .clipboard_watch import ClipboardShowlocationWatcher
from .session_ledger import add_entry as ledger_add_entry
from .session_ledger import note_wallet as ledger_note_wallet
from .session_ledger import reset_ledger, snapshot as ledger_snapshot
from .astro import compute_local_solar_time
from .uex import UexTradeFinder
from .demo_sim import DemoSimulator
from .displayinfo_reader import DisplayInfoReader
from .grpc_telemetry import SCGrpcTelemetryClient
from .keybind_mapper import KeybindMapper
from .keybind_sender import (
    CB_TO_SC_ACTION,
    CORE_ACTION_KEYBINDS,
    controls_need_admin,
    get_keybind_status,
    send_chat_command,
    send_keybind,
    sync_keybinds_from_actionmaps,
)
from .log_watcher import GameLogWatcher
from .macro_runner import MacroRunner
from .mining_data import GADGETS, LASER_HEADS, RS_SIGNATURES, calculate_rock_break, identify_rs_signature
from .mining_overlay_bridge import MiningOverlayBridge
from .photo_studio import PhotoStudio, browse_folder_dialog
from .sc_detect import detect_installations, toggle_user_cfg_telemetry
from .streamdeck_bridge import StreamDeckManager
from .updater import APP_VERSION, AppUpdater
from .voice_listener import NativeVoiceListener
from .win_chrome import (
    allow_firewall_rule_elevated,
    check_firewall_rule,
    get_startup_status,
    restart_as_admin,
    set_startup_enabled,
    set_topmost as set_window_topmost,
)
from .storage import (
    DATA_DIR,
    SOUNDS_DIR,
    activate_profile,
    add_cargo_run,
    add_contract_history_entry,
    add_custom_button,
    add_emote,
    add_refinery_order,
    add_waypoint,
    delete_cargo_run,
    delete_custom_button,
    delete_emote,
    delete_profile,
    delete_refinery_order,
    delete_sound_clip,
    delete_waypoint,
    import_profile,
    load_blueprints_db,
    load_blueprints_user,
    load_cargo_runs,
    load_contract_history,
    load_contract_rewards_db,
    load_custom_buttons,
    load_emotes,
    load_location_bookmarks,
    load_locations_db,
    load_profiles,
    load_refinery_orders,
    load_settings,
    load_sounds,
    load_waypoints,
    rename_profile,
    save_blueprints_user,
    save_current_to_profile,
    save_emotes,
    save_settings,
    save_sound_clip,
    set_blueprint_owned,
    toggle_location_bookmark,
    update_refinery_order,
    update_waypoint_notes,
    upsert_death_marker,
)

logging.basicConfig(level=logging.INFO, format="[%(asctime)s] %(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("citizen_buddy")

BASE_DIR = Path(__file__).resolve().parent.parent
APP_DIR = BASE_DIR / "app"
SERVER_PORT = int(os.environ.get("CITIZEN_BUDDY_PORT", "8765"))


def get_lan_ip() -> str:
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except OSError:
        return "127.0.0.1"


# Global runtime services
settings_state: Dict[str, Any] = load_settings()
grpc_client = SCGrpcTelemetryClient(
    address=settings_state.get("grpc_address", "127.0.0.1:2942"),
    passphrase=settings_state.get("telemetry_passphrase", ""),
)
log_watcher = GameLogWatcher()
demo_sim = DemoSimulator()
displayinfo_reader = DisplayInfoReader()
mining_bridge = MiningOverlayBridge()
if isinstance(settings_state.get("mining_setup"), dict):
    mining_bridge.mining_setup.update(settings_state["mining_setup"])
if isinstance(settings_state.get("mining_ocr_cfg"), dict):
    mining_bridge.update_ocr_settings(settings_state["mining_ocr_cfg"])
streamdeck_mgr = StreamDeckManager()
macro_runner = MacroRunner()
app_updater = AppUpdater()
keybind_mapper = KeybindMapper(DATA_DIR)
uex_finder = UexTradeFinder(DATA_DIR)
alert_overlay = AlertBannerOverlay()
blueprints_feed = BlueprintsFeedManager()
blueprint_ocr = BlueprintOCRScanner(
    get_catalog=blueprints_feed.get_blueprints_db,
    get_user=load_blueprints_user,
    save_user=save_blueprints_user,
)
if isinstance(settings_state.get("alert_banner_cfg"), dict):
    alert_overlay.configure(settings_state["alert_banner_cfg"])

_deck_command: Dict[str, Any] = {"seq": 0, "tab": None, "action_id": None, "ts": 0.0}
_last_jurisdiction_sig = ""


def _current_location_text() -> str:
    try:
        snap = grpc_client.latest_normalized or {}
    except Exception:
        snap = {}
    loc = ((snap or {}).get("character") or {}).get("location") or ""
    if loc:
        return str(loc)
    return str(getattr(log_watcher, "last_zone", "") or "")


clipboard_watcher: Optional[ClipboardShowlocationWatcher] = None


def _clipboard_snapshot() -> Dict[str, Any]:
    if clipboard_watcher is None:
        return {"enabled": bool(settings_state.get("showlocation_clipboard_watch")), "fix": None}
    return clipboard_watcher.snapshot()


def _on_mining_verdict_banner(scan: Dict[str, Any]) -> None:
    v = scan.get("verdict") or {}
    lbl = v.get("label") or "ROCK SCANNED"
    tone = v.get("tone") or "info"
    mass = int(scan.get("mass") or 0)
    res = scan.get("resistance") or 0
    alert_overlay.show_banner(
        f"⛏ {lbl}",
        f"Mass {mass:,} • Resist {res}% • {v.get('detail') or ''}".strip(" •"),
        tone=tone,
        category="mining_verdict",
    )


def _on_mining_scan_banner(reading: Dict[str, Any]) -> None:
    txt = str(reading.get("text") or "").strip()
    det = str(reading.get("detail") or "").strip()
    if txt:
        alert_overlay.show_banner(
            f"⛏ ORE SCAN: {txt}",
            det or f"Signature mass {reading.get('mass', '')}",
            tone="info",
            category="mining_scan",
        )


mining_bridge.on_mining_verdict = _on_mining_verdict_banner
mining_bridge.on_mining_scan = _on_mining_scan_banner
_main_loop: Optional[asyncio.AbstractEventLoop] = None


def _dispatch_native_voice_cmd(cmd: Dict[str, Any], heard_text: str, conf: float) -> None:
    if settings_state.get("cockpit_lock"):
        logger.info("Voice heard '%s' ignored (cockpit locked)", heard_text)
        return
    ctype = cmd.get("type")
    if ctype == "photo":
        threading.Thread(target=photo_studio.capture_lossless_png, daemon=True).start()
        return
    if ctype == "emote" and cmd.get("cmd"):
        threading.Thread(target=send_chat_command, args=(str(cmd["cmd"]),), daemon=True).start()
        return
    if _main_loop and _main_loop.is_running():
        if ctype == "action" and cmd.get("id"):
            req = ActionReq(action_id=str(cmd["id"]), hold_ms=int(cmd.get("hold_ms") or 0))
            asyncio.run_coroutine_threadsafe(api_trigger_action(req), _main_loop)
        elif ctype == "key" and cmd.get("key"):
            req = ActionReq(action_id="custom", keybind=str(cmd["key"]))
            asyncio.run_coroutine_threadsafe(api_trigger_action(req), _main_loop)


voice_listener = NativeVoiceListener(on_command=_dispatch_native_voice_cmd)
photo_studio = PhotoStudio(
    get_context_tag=lambda: (mining_bridge.detected_location.get("place_name") or log_watcher.last_zone or "SC"),
    folder=settings_state.get("photo_folder", ""),
    prefix=settings_state.get("photo_prefix", ""),
    hotkey=settings_state.get("photo_hotkey", "PRTSC"),
    watermark_enabled=bool(settings_state.get("photo_watermark", False)),
    watermark_text=settings_state.get("photo_watermark_text", ""),
)
if settings_state.get("photo_hotkey_enabled"):
    photo_studio.set_prtsc_enabled(True)
ws_clients: Set[WebSocket] = set()
cached_installations: List[Dict[str, Any]] = []


def _apply_debug_logging() -> None:
    lvl = logging.DEBUG if settings_state.get("debug_mode") else logging.INFO
    logging.getLogger().setLevel(lvl)
    logger.setLevel(lvl)
    for name in ("citizen_buddy", "uvicorn", "uvicorn.error"):
        logging.getLogger(name).setLevel(lvl)
    if settings_state.get("debug_mode"):
        logger.debug("Debug mode enabled (APP_VERSION=%s)", APP_VERSION)


_apply_debug_logging()


def refresh_installations() -> List[Dict[str, Any]]:
    global cached_installations
    extra = settings_state.get("extra_sc_roots") or []
    cached_installations = detect_installations(extra)

    active_path = settings_state.get("active_channel_path") or ""
    chosen = None
    if active_path:
        for inst in cached_installations:
            if inst["path"].lower() == active_path.lower():
                chosen = inst
                break
    if chosen is None and cached_installations:
        chosen = cached_installations[0]

    if chosen and chosen.get("game_log_path"):
        log_watcher.set_log_path(chosen["game_log_path"], chosen["channel"])
    if chosen and chosen.get("path"):
        sync_keybinds_from_actionmaps(chosen["path"])
    return cached_installations


def _offline_telemetry() -> Dict[str, Any]:
    return {
        "source": "WAITING",
        "context_mode": "flight",
        "timestamp": time.time(),
        "ship": {
            "name": "Waiting for Star Citizen...",
            "manufacturer": "STANDBY",
            "in_ship": False,
            "speed": 0.0,
            "scm_speed": 0.0,
            "max_speed": 0.0,
            "altitude": 0.0,
            "heading": 0.0,
            "g_force": 0.0,
            "in_atmosphere": False,
            "master_mode": "SCM",
            "hydrogen_pct": 0.0,
            "quantum_pct": 0.0,
            "boost_pct": 0.0,
            "hull_pct": 0.0,
            "shields": {"front": 0.0, "back": 0.0, "left": 0.0, "right": 0.0},
            "power": {"weapons": 33.3, "engines": 33.3, "shields": 33.4},
            "systems": {
                "power_on": False,
                "engines_on": False,
                "shields_on": False,
                "weapons_on": False,
                "landing_gear": False,
                "vtol": False,
                "lights": False,
                "coupled": True,
                "cruise": False,
                "doors_open": False,
                "ports_locked": False,
                "quantum_spooled": False,
            },
            "countermeasures": {"decoy": 0, "noise": 0},
            "warnings": [],
        },
        "character": {
            "health": 0.0,
            "oxygen": 0.0,
            "hydration": 0.0,
            "hunger": 0.0,
            "body_temp_c": 0.0,
            "ambient_temp_c": 0.0,
            "heart_rate": 0,
            "stamina": 0.0,
            "posture": "Waiting for game",
            "location": "—",
            "auec": 0,
            "crimestat": 0,
        },
        "contracts": [],
    }


def _parse_universe_time_s(ndbg: Dict[str, Any]) -> Optional[float]:
    """Safely extract numeric Unix seconds from native_debug without ever crashing on formatted strings."""
    if not isinstance(ndbg, dict):
        return None
    for key in ("universe_time_unix_s", "universe_time_ms"):
        raw = ndbg.get(key)
        if isinstance(raw, (int, float)) and raw > 0:
            return float(raw) / 1000.0 if float(raw) > 1e12 else float(raw)
    raw_txt = ndbg.get("universe_time")
    if isinstance(raw_txt, (int, float)) and raw_txt > 0:
        return float(raw_txt) / 1000.0 if float(raw_txt) > 1e12 else float(raw_txt)
    if isinstance(raw_txt, str) and raw_txt.strip():
        txt = raw_txt.strip()
        try:
            v = float(txt)
            if v > 0:
                return v / 1000.0 if v > 1e12 else v
        except ValueError:
            pass
        from datetime import datetime, timezone
        for fmt in ("%Y-%m-%d %H:%M UTC", "%Y-%m-%d %H:%M:%S UTC", "%a %b %d %H:%M:%S %Y"):
            try:
                dt = datetime.strptime(txt, fmt).replace(tzinfo=timezone.utc)
                return dt.timestamp()
            except ValueError:
                continue
    return None


def build_state_payload() -> Dict[str, Any]:
    use_live = grpc_client.connected and bool(grpc_client.latest_normalized)

    if use_live:
        telemetry = dict(grpc_client.latest_normalized)
        if not telemetry.get("contracts"):
            telemetry["contracts"] = list(log_watcher.contracts)
    else:
        telemetry = _offline_telemetry()

    # Merge player handle / shard / zone from Game.log when available
    log_snap = log_watcher.snapshot()
    if telemetry["source"] == "LIVE":
        if telemetry["character"].get("player_name") and log_snap["player_handle"] == "Citizen":
            log_snap["player_handle"] = telemetry["character"]["player_name"]
        if log_snap["last_zone"] != "—" and telemetry["character"]["location"] in ("", "Stanton System"):
            telemetry["character"]["location"] = log_snap["last_zone"]

    # Feed native Alpha 5.0 GameDebugInfo (Field 9.5) into DisplayInfoReader (zero OCR needed!)
    nd = telemetry.get("native_debug") if isinstance(telemetry, dict) else None
    if isinstance(nd, dict) and any(v is not None for v in nd.values()):
        displayinfo_reader.ingest_native_debug(nd)
    srv_snap = displayinfo_reader.snapshot()
    srv_metrics = srv_snap.get("metrics") or {}
    # Snapshot last known OCR X/Y/Z and check for DEAD/DOWNED -> auto-save Last Known Death Marker (T1-C)
    _track_death_and_xyz(telemetry, log_snap, srv_metrics)
    loc_for_astro = (
        (telemetry.get("character") or {}).get("location")
        or srv_metrics.get("planet")
        or log_snap.get("last_zone")
        or ""
    )
    ndbg = telemetry.get("native_debug") or {}
    u_time = _parse_universe_time_s(ndbg)
    astro_snap = compute_local_solar_time(
        loc_for_astro,
        universe_unix_s=u_time,
        pos_x=srv_metrics.get("pos_x"),
        pos_y=srv_metrics.get("pos_y"),
    )

    return {
        "type": "state",
        "telemetry": telemetry,
        "astro": astro_snap,
        "log": log_snap,
        "grpc": grpc_client.status_dict(),
        "mining_overlay": mining_bridge.snapshot(),
        "streamdeck": streamdeck_mgr.snapshot(),
        "server_stats": srv_snap,
        "photo_studio": photo_studio.snapshot(),
        "updater": app_updater.snapshot(),
        "controls_need_admin": controls_need_admin(),
        "keybinds": get_keybind_status(),
        "loop_macros": macro_runner.snapshot(),
        "voice_control": voice_listener.snapshot(),
        "mode_macros": settings_state.get("mode_macros") or [],
        "custom_buttons": load_custom_buttons(),
        "emotes": load_emotes(),
        "sounds": load_sounds(),
        "cargo_runs": load_cargo_runs(),
        "waypoints": load_waypoints(),
        "location_bookmarks": load_location_bookmarks(),
        "clipboard_fix": _clipboard_snapshot(),
        "session_ledger": ledger_snapshot(),
        "deck_command": dict(_deck_command),
        "profiles": load_profiles(),
        "active_profile": settings_state.get("active_profile", "default"),
        "auto_profile_event": _last_auto_profile_event,
        "settings": settings_state,
        "refinery_orders": load_refinery_orders(),
        "blueprints_user": load_blueprints_user(),
        "blueprints_feed": blueprints_feed.snapshot(),
        "blueprint_ocr": blueprint_ocr.snapshot(),
        "contract_rewards": blueprints_feed.get_contract_rewards_db().get("contracts", []),
        "contract_history": load_contract_history()[:40],
        "alert_banner": alert_overlay.snapshot(),
        "server_time": time.time(),
    }


_last_auto_profile_event: Optional[Dict[str, Any]] = None
_pending_ctx_name: str = ""
_pending_ctx_since: float = 0.0
_last_applied_ctx: str = ""
_last_known_xyz: Dict[str, Any] = {}
_last_death_saved_ts: float = 0.0
_last_log_deaths: int = -1
_last_awarded_bp_count: int = 0
_last_contract_ev_sig: str = ""
_notified_refinery_banners: set[str] = set()
_refinery_banner_seeded: bool = False


def _track_death_and_xyz(telem: Dict[str, Any], log_snap: Dict[str, Any], srv_metrics: Dict[str, Any]) -> None:
    global _last_death_saved_ts, _last_log_deaths
    now = time.time()
    if srv_metrics.get("pos_x") is not None and srv_metrics.get("pos_y") is not None and srv_metrics.get("pos_z") is not None:
        _last_known_xyz.update({
            "x": srv_metrics["pos_x"],
            "y": srv_metrics["pos_y"],
            "z": srv_metrics["pos_z"],
            "zone": srv_metrics.get("location") or srv_metrics.get("planet") or "",
            "ts": now,
        })

    deaths_now = int(log_snap.get("deaths") or 0)
    if _last_log_deaths < 0:
        _last_log_deaths = deaths_now
    log_died = deaths_now > _last_log_deaths
    _last_log_deaths = deaths_now

    evs = telem.get("events") or []
    telem_died = any(ev in ("DEAD", "DOWNED") for ev in evs)

    if (telem_died or log_died) and (now - _last_death_saved_ts) > 15.0:
        _last_death_saved_ts = now
        char = telem.get("character") or {}
        loc = char.get("location") or log_snap.get("last_zone") or _last_known_xyz.get("zone") or "Unknown Location"
        fresh_xyz = (now - float(_last_known_xyz.get("ts") or 0)) < 300.0 and "x" in _last_known_xyz
        upsert_death_marker(
            location=loc,
            zone=_last_known_xyz.get("zone") or log_snap.get("last_zone") or "",
            x=_last_known_xyz["x"] if fresh_xyz else None,
            y=_last_known_xyz["y"] if fresh_xyz else None,
            z=_last_known_xyz["z"] if fresh_xyz else None,
        )
        alert_overlay.show_banner(
            "☠ LAST KNOWN DEATH SAVED",
            f"{loc} ({'Exact X/Y/Z' if fresh_xyz else 'Named place only'})",
            tone="danger",
            category="death_saved",
        )
        logger.info("Saved Last Known Death marker at %s (exact_xyz=%s)", loc, fresh_xyz)

    # T1-A: Auto-tick blueprints awarded in Game.log (exact normalized name/ID match, only when list grows)
    global _last_awarded_bp_count
    awarded = log_snap.get("awarded_blueprints") or []
    if len(awarded) > _last_awarded_bp_count:
        new_items = awarded[_last_awarded_bp_count:]
        _last_awarded_bp_count = len(awarded)
        bp_db = blueprints_feed.get_blueprints_db().get("blueprints", [])
        bp_user = load_blueprints_user()
        owned_set = set(bp_user.get("owned") or [])
        norm_fn = lambda s: "".join(ch for ch in str(s).lower() if ch.isalnum())
        for raw_name in new_items:
            rn = norm_fn(raw_name)
            if not rn:
                continue
            for bp in bp_db:
                bid = bp.get("id", "")
                if bid and bid not in owned_set and (rn == norm_fn(bid) or rn == norm_fn(bp.get("name", ""))):
                    set_blueprint_owned(bid, True)
                    owned_set.add(bid)

    # P1-7: Persist newly detected Game.log contract history events
    global _last_contract_ev_sig
    c_evs = log_snap.get("contract_events") or []
    if c_evs:
        top = c_evs[0]
        sig = f"{top.get('time')}:{top.get('status')}:{top.get('title')}"
        if sig != _last_contract_ev_sig:
            if _last_contract_ev_sig:
                c_status = str(top.get("status") or "UPDATED").upper()
                add_contract_history_entry(
                    title=str(top.get("title") or "Contract"),
                    status=c_status,
                    payout=str(top.get("payout") or ""),
                    ts_str=str(top.get("time") or ""),
                )
                if c_status == "COMPLETED" and settings_state.get("bp_mission_reward_ocr", True):
                    blueprint_ocr.trigger_reward_burst(scans=3)
            _last_contract_ev_sig = sig


def _resolve_activity_context(telem: Dict[str, Any]) -> str:
    op = int(telem.get("operator_mode") or 0)
    cm = str(telem.get("context_mode") or "").lower()
    if op == 7:
        return "mining"
    if op == 11:
        return "salvage"
    if cm == "turret" or op == 4:
        return "turret"
    if cm == "onfoot":
        return "onfoot"
    if op == 3:
        return "combat"
    return "flight"


def _maybe_auto_switch_profile(telem: Dict[str, Any]) -> None:
    global _last_auto_profile_event, _pending_ctx_name, _pending_ctx_since, _last_applied_ctx
    if not settings_state.get("auto_profile_switch"):
        _pending_ctx_name = ""
        return
    if telem.get("source") != "LIVE":
        return
    ctx = _resolve_activity_context(telem)
    ctx_map = settings_state.get("context_profiles") or {}
    target_pid = (ctx_map.get(ctx) or "").strip()
    if not target_pid and ctx == "combat":
        target_pid = (ctx_map.get("flight") or "").strip()
    if not target_pid or ctx == _last_applied_ctx:
        _pending_ctx_name = ""
        return
    cur_pid = settings_state.get("active_profile", "default")
    if target_pid == cur_pid:
        _last_applied_ctx = ctx
        _pending_ctx_name = ""
        return

    now = time.time()
    if ctx != _pending_ctx_name:
        _pending_ctx_name = ctx
        _pending_ctx_since = now
        return
    if now - _pending_ctx_since < 2.2:
        return

    res = activate_profile(target_pid)
    if res.get("ok") and res.get("settings"):
        settings_state.clear()
        settings_state.update(res["settings"])
        _last_applied_ctx = ctx
        _pending_ctx_name = ""
        prof = res.get("profile") or {}
        _last_auto_profile_event = {
            "ts": now,
            "from_id": cur_pid,
            "to_id": target_pid,
            "to_name": prof.get("name") or target_pid,
            "context": ctx,
        }
        logger.info("Auto-switched profile to %s for context=%s", target_pid, ctx)


async def broadcast_loop() -> None:
    while True:
        try:
            state_obj = build_state_payload()
            # Automatically switch Elgato Stream Deck profile when Flight / On-Foot / Ground changes
            telem = state_obj.get("telemetry") or {}
            if telem.get("source") == "LIVE":
                auec = (telem.get("character") or {}).get("auec")
                if isinstance(auec, (int, float)) and auec > 0:
                    ledger_note_wallet(float(auec))
            _maybe_auto_switch_profile(telem)
            ctx = telem.get("context_mode")
            if ctx:
                mining_bridge.current_context_mode = str(ctx)
                await streamdeck_mgr.maybe_auto_switch(ctx)
            # Automatically sync Mining tab + transparent overlay to current Star Citizen location
            loc_text = (telem.get("character") or {}).get("location") or (state_obj.get("log") or {}).get("last_zone") or ""
            if loc_text:
                mining_bridge.sync_from_telemetry(loc_text)
            # T2-D: Trigger click-through banners on incoming missile lock & newly completed refinery orders
            ann = ((telem.get("ship") or {}).get("annunciators") or {})
            if telem.get("source") == "LIVE" and ann.get("misl") not in (None, "", "off", "nominal"):
                alert_overlay.show_banner("⚠ INCOMING MISSILE / RADAR LOCK", "Deploy decoy flares or break lock!", tone="danger", category="missile_lock")
            _maybe_jurisdiction_alert(telem)
            global _refinery_banner_seeded
            now_s = time.time()
            for ord_item in state_obj.get("refinery_orders") or []:
                oid = str(ord_item.get("id") or "")
                ready_at = float(ord_item.get("ready_at") or 0)
                if oid and ready_at > 0 and now_s >= ready_at:
                    if not _refinery_banner_seeded:
                        _notified_refinery_banners.add(oid)
                    elif oid not in _notified_refinery_banners:
                        _notified_refinery_banners.add(oid)
                        alert_overlay.show_banner(
                            "⛏ REFINERY ORDER READY",
                            f"{ord_item.get('station', 'Station')} — {ord_item.get('ore_summary', 'Ore')}",
                            tone="ok",
                            category="refinery_ready",
                        )
            _refinery_banner_seeded = True
            if ws_clients:
                payload = json.dumps(state_obj)
                dead: List[WebSocket] = []
                for ws in list(ws_clients):
                    try:
                        await ws.send_text(payload)
                    except Exception:
                        dead.append(ws)
                for ws in dead:
                    ws_clients.discard(ws)
        except Exception as exc:
            logger.exception("broadcast_loop iteration error (continuing): %s", exc)
        await asyncio.sleep(0.12)  # ~8-10 Hz smooth cockpit refresh


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Suppress benign Windows Proactor WinError 10054 noise when a browser/tablet closes a tab
    global _main_loop
    loop = asyncio.get_running_loop()
    _main_loop = loop
    orig_handler = loop.get_exception_handler()

    def _quiet_win_reset(lp, context):
        exc = context.get("exception")
        if isinstance(exc, ConnectionResetError) and getattr(exc, "winerror", None) == 10054:
            return
        if orig_handler:
            orig_handler(lp, context)
        else:
            lp.default_exception_handler(context)

    loop.set_exception_handler(_quiet_win_reset)

    refresh_installations()
    mining_bridge.start_background()
    displayinfo_reader.start_background()
    blueprint_ocr.start_background()
    global clipboard_watcher
    clipboard_watcher = ClipboardShowlocationWatcher(
        read_seq=_get_clipboard_seq,
        read_text=_read_clipboard_text,
        get_location=_current_location_text,
    )
    clipboard_watcher.set_enabled(bool(settings_state.get("showlocation_clipboard_watch")))
    clipboard_watcher.start_background()
    photo_studio.start_background()
    macro_runner.start_background()
    # Automatic background pull of signed mining & blueprints .cbdata on startup
    if settings_state.get("mining_auto_update", True):
        asyncio.create_task(asyncio.to_thread(mining_bridge.pull_remote_data))
    if settings_state.get("blueprints_auto_update", True):
        asyncio.create_task(asyncio.to_thread(blueprints_feed.pull_remote_data))
    # Automatic background check for newer GitHub release
    asyncio.create_task(asyncio.to_thread(app_updater.check_for_updates))
    t_grpc = asyncio.create_task(grpc_client.run_forever())
    t_log = asyncio.create_task(log_watcher.run_forever())
    t_bcast = asyncio.create_task(broadcast_loop())
    logger.info("Citizen Buddy ready on http://127.0.0.1:%s (LAN: http://%s:%s)", SERVER_PORT, get_lan_ip(), SERVER_PORT)
    yield
    voice_listener.stop()
    macro_runner.stop_background()
    photo_studio.stop_background()
    displayinfo_reader.stop_background()
    blueprint_ocr.stop_background()
    if clipboard_watcher is not None:
        clipboard_watcher.stop_background()
    mining_bridge.stop_background()
    grpc_client.stop()
    log_watcher.stop()
    for t in (t_grpc, t_log, t_bcast):
        t.cancel()


app = FastAPI(title="Citizen Buddy", version=APP_VERSION, lifespan=lifespan)


@app.middleware("http")
async def _no_cache_middleware(request: Request, call_next):
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
    response.headers["Pragma"] = "no-cache"
    return response


# --- Pydantic Request Models ---

class TelemetryToggleReq(BaseModel):
    channel_path: str
    enable: bool
    address: str = "127.0.0.1:2942"
    interval_ms: int = 16


class ActionReq(BaseModel):
    action_id: str
    keybind: str = ""
    hold_ms: int = 0


class CustomButtonReq(BaseModel):
    label: str
    keybind: str
    category: str = "Custom"
    tone: str = ""


class SettingsUpdateReq(BaseModel):
    updates: Dict[str, Any]


class AddRootReq(BaseModel):
    path: str


class RockBreakReq(BaseModel):
    mass: float
    resistance_pct: float
    instability: float
    laser_name: str = "Helix I (S1)"
    laser_count: int = 1
    gadget_name: str = "None"
    module_power_bonus_pct: float = 0.0


class RefineryOrderReq(BaseModel):
    station: str
    method: str
    ore_summary: str
    scu: float
    duration_minutes: float


class TopmostReq(BaseModel):
    enabled: bool = True


class PhotoConfigReq(BaseModel):
    folder: str = ""
    prefix: str = ""
    hotkey: str = "PRTSC"
    watermark_enabled: bool = False
    watermark_text: str = ""


class CargoRunReq(BaseModel):
    commodity: str
    scu: float
    buy_price: float
    sell_price: float
    route: str = ""


class WaypointReq(BaseModel):
    title: str
    kind: str = "waypoint"
    location: str = ""
    notes: str = ""
    x: Optional[float] = None
    y: Optional[float] = None
    z: Optional[float] = None
    zone: str = ""


class ModeMacrosReq(BaseModel):
    macros: List[Dict[str, Any]]


class LoopMacroToggleReq(BaseModel):
    macro_id: str
    enabled: Optional[bool] = None


class EmoteTriggerReq(BaseModel):
    cmd: str


class EmoteAddReq(BaseModel):
    label: str
    cmd: str


class EmotesReorderReq(BaseModel):
    emotes: List[Dict[str, Any]]


class ProfileSaveReq(BaseModel):
    name: str = ""
    profile_id: str = ""


class ProfileActivateReq(BaseModel):
    profile_id: str


class ProfileRenameReq(BaseModel):
    profile_id: str
    name: str


class ProfileImportReq(BaseModel):
    profile: Dict[str, Any]
    activate: bool = True


# --- REST API Routes ---

@app.get("/api/bootstrap")
async def api_bootstrap() -> Dict[str, Any]:
    installs = refresh_installations()
    lan_ip = get_lan_ip()
    return {
        "version": APP_VERSION,
        "updater": app_updater.snapshot(),
        "local_url": f"http://127.0.0.1:{SERVER_PORT}",
        "lan_url": f"http://{lan_ip}:{SERVER_PORT}",
        "lan_ip": lan_ip,
        "port": SERVER_PORT,
        "firewall": check_firewall_rule(SERVER_PORT),
        "startup": get_startup_status(),
        "settings": settings_state,
        "installations": installs,
        "grpc": grpc_client.status_dict(),
        "triggerable_actions": grpc_client.triggerable_actions,
        "mining_meta": {
            "lasers": list(LASER_HEADS.keys()),
            "gadgets": list(GADGETS.keys()),
            "signatures": RS_SIGNATURES,
        },
        "mining_db": mining_bridge.db,
        "mining_overlay": mining_bridge.snapshot(),
        "blueprints_feed": blueprints_feed.snapshot(),
        "streamdeck": streamdeck_mgr.snapshot(),
        "keybinds": get_keybind_status(),
        "profiles": load_profiles(),
        "refinery_orders": load_refinery_orders(),
        "state": build_state_payload(),
    }


@app.get("/api/installations")
async def api_installations() -> Dict[str, Any]:
    return {"installations": refresh_installations()}


@app.post("/api/installations/add-root")
async def api_add_root(req: AddRootReq) -> Dict[str, Any]:
    roots = list(settings_state.get("extra_sc_roots") or [])
    if req.path and req.path not in roots:
        roots.append(req.path)
        settings_state.update(save_settings({"extra_sc_roots": roots}))
    return {"installations": refresh_installations(), "settings": settings_state}


@app.post("/api/telemetry/toggle")
async def api_toggle_telemetry(req: TelemetryToggleReq) -> Dict[str, Any]:
    res = toggle_user_cfg_telemetry(req.channel_path, req.enable, req.address, req.interval_ms)
    if not res.get("ok"):
        raise HTTPException(status_code=400, detail=res.get("error", "Failed to update USER.cfg"))
    return {**res, "installations": refresh_installations()}


@app.post("/api/keybinds/sync")
async def api_sync_keybinds() -> Dict[str, Any]:
    installs = refresh_installations()
    active_path = settings_state.get("active_channel_path") or (installs[0]["path"] if installs else "")
    return sync_keybinds_from_actionmaps(active_path)


@app.post("/api/settings")
async def api_save_settings(req: SettingsUpdateReq) -> Dict[str, Any]:
    updated = save_settings(req.updates)
    settings_state.clear()
    settings_state.update(updated)
    grpc_client.set_address(settings_state.get("grpc_address", "127.0.0.1:2942"))
    grpc_client.set_passphrase(settings_state.get("telemetry_passphrase", ""))
    if clipboard_watcher is not None:
        clipboard_watcher.set_enabled(bool(settings_state.get("showlocation_clipboard_watch")))
    _apply_debug_logging()
    refresh_installations()
    return {"ok": True, "settings": settings_state}


@app.post("/api/action")
async def api_trigger_action(req: ActionReq) -> Dict[str, Any]:
    # 1. Explicit custom keybind button
    if req.keybind:
        return await asyncio.to_thread(send_keybind, req.keybind)

    # 2. Alpha 5.0+: try native TriggerGameAction over gRPC first (zero Admin needed, supports hold_ms!)
    # Only call gRPC when the action is actually in SC's live triggerable_actions list (e.g. shield face shifts
    # are excluded from CIG's native list and must fall through to hardware scan-code keybinds immediately).
    if grpc_client.connected and (grpc_client.triggerable_actions or grpc_client.passphrase):
        sc_action = CB_TO_SC_ACTION.get(req.action_id, req.action_id)
        live_ids = {str(a.get("id") or "") for a in (grpc_client.triggerable_actions or []) if isinstance(a, dict)}
        if not live_ids or sc_action in live_ids:
            native_res = await grpc_client.trigger_action(sc_action, hold_ms=req.hold_ms)
            if native_res.get("ok"):
                return native_res

    # 3. Fallback: send hardware scan-code keybind directly to Star Citizen
    combo = CORE_ACTION_KEYBINDS.get(req.action_id)
    if combo:
        return await asyncio.to_thread(send_keybind, combo, True, max(80, req.hold_ms or 80))
    return {"ok": False, "error": f"No keybind mapped for '{req.action_id}'"}


@app.get("/api/mfd/custom")
async def api_get_custom_buttons() -> Dict[str, Any]:
    return {"buttons": load_custom_buttons()}


@app.post("/api/mfd/custom")
async def api_add_custom_button(req: CustomButtonReq) -> Dict[str, Any]:
    btn = add_custom_button(req.label, req.keybind, req.category, req.tone)
    return {"ok": True, "button": btn, "buttons": load_custom_buttons()}


@app.delete("/api/mfd/custom/{btn_id}")
async def api_delete_custom_button(btn_id: str) -> Dict[str, Any]:
    return {"ok": True, "buttons": delete_custom_button(btn_id)}


@app.post("/api/mfd/macros")
async def api_save_mode_macros(req: ModeMacrosReq) -> Dict[str, Any]:
    settings_state.update(save_settings({"mode_macros": req.macros}))
    return {"ok": True, "mode_macros": settings_state.get("mode_macros") or [], "message": "Mode macros saved!"}


@app.post("/api/macros/toggle")
async def api_toggle_loop_macro(req: LoopMacroToggleReq) -> Dict[str, Any]:
    return await asyncio.to_thread(macro_runner.toggle, req.macro_id, req.enabled)


@app.post("/api/macros/stop-all")
async def api_stop_all_loop_macros() -> Dict[str, Any]:
    return await asyncio.to_thread(macro_runner.stop_all)


# --- Star Citizen Emotes Routes (Drag & Drop Favorites) ---

@app.post("/api/emotes/trigger")
async def api_emote_trigger(req: EmoteTriggerReq) -> Dict[str, Any]:
    return await asyncio.to_thread(send_chat_command, req.cmd)


@app.post("/api/emotes/reorder")
async def api_emotes_reorder(req: EmotesReorderReq) -> Dict[str, Any]:
    saved = save_emotes(req.emotes)
    return {"ok": True, "emotes": saved}


@app.post("/api/emotes/add")
async def api_emotes_add(req: EmoteAddReq) -> Dict[str, Any]:
    item = add_emote(req.label, req.cmd)
    return {"ok": True, "emote": item, "emotes": load_emotes()}


@app.delete("/api/emotes/{emote_id}")
async def api_emotes_delete(emote_id: str) -> Dict[str, Any]:
    return {"ok": True, "emotes": delete_emote(emote_id)}


# --- User Profiles (Save, Switch, Rename, Delete, Export & Import) ---

@app.get("/api/profiles")
async def api_profiles_list() -> Dict[str, Any]:
    return {"profiles": load_profiles(), "active_profile": settings_state.get("active_profile", "default")}


@app.post("/api/profiles/save")
async def api_profiles_save(req: ProfileSaveReq) -> Dict[str, Any]:
    res = save_current_to_profile(req.name, req.profile_id)
    settings_state.update(load_settings())
    return {**res, "settings": settings_state}


@app.post("/api/profiles/activate")
async def api_profiles_activate(req: ProfileActivateReq) -> Dict[str, Any]:
    res = activate_profile(req.profile_id)
    if res.get("ok"):
        settings_state.clear()
        settings_state.update(load_settings())
        photo_studio.configure(
            folder=settings_state.get("photo_folder", ""),
            prefix=settings_state.get("photo_prefix", ""),
        )
    return {**res, "settings": settings_state}


@app.post("/api/profiles/rename")
async def api_profiles_rename(req: ProfileRenameReq) -> Dict[str, Any]:
    return rename_profile(req.profile_id, req.name)


@app.delete("/api/profiles/{profile_id}")
async def api_profiles_delete(profile_id: str) -> Dict[str, Any]:
    res = delete_profile(profile_id)
    if res.get("ok"):
        settings_state.update(load_settings())
    return {**res, "settings": settings_state}


@app.post("/api/profiles/import")
async def api_profiles_import(req: ProfileImportReq) -> Dict[str, Any]:
    res = import_profile(req.profile, activate=req.activate)
    if res.get("ok"):
        settings_state.clear()
        settings_state.update(load_settings())
        photo_studio.configure(
            folder=settings_state.get("photo_folder", ""),
            prefix=settings_state.get("photo_prefix", ""),
        )
    return {**res, "settings": settings_state}


@app.get("/api/telemetry/raw")
async def api_raw_telemetry() -> Dict[str, Any]:
    return {
        "grpc": grpc_client.status_dict(),
        "raw": grpc_client.latest_raw,
        "triggerable_actions": grpc_client.triggerable_actions,
    }


@app.get("/api/mining/rs/{rs_value}")
async def api_mining_rs(rs_value: int, env: str = "auto") -> Dict[str, Any]:
    if env == "auto":
        # Auto-detect space vs surface from live/demo telemetry!
        state = build_state_payload()["telemetry"]
        env = "surface" if state["ship"].get("in_atmosphere") else "space"
    return identify_rs_signature(rs_value, env)


@app.get("/api/mining/match/{mass}")
async def api_mining_match(mass: str, method: str = "ship", system: str = "stanton", place: str = "any") -> Dict[str, Any]:
    return mining_bridge.match_mass(mass, method=method, system=system, place=place)


@app.post("/api/mining/ocr-settings")
async def api_mining_ocr_settings(req: SettingsUpdateReq) -> Dict[str, Any]:
    cfg = mining_bridge.update_ocr_settings(req.updates)
    persist_keys = ("readSignature", "readRefinery", "scanChime", "chimeVolume", "autoFollowLocation", "ocrRegions")
    persisted = {k: cfg[k] for k in persist_keys if k in cfg}
    settings_state.update(save_settings({"mining_ocr_cfg": persisted}))
    return {"ok": True, "ocr_settings": cfg, "mining_overlay": mining_bridge.snapshot()}


@app.post("/api/mining/overlay/start")
async def api_mining_overlay_start() -> Dict[str, Any]:
    return mining_bridge.start_overlay()


@app.post("/api/mining/overlay/stop")
async def api_mining_overlay_stop() -> Dict[str, Any]:
    return mining_bridge.stop_overlay()


@app.get("/api/mining/db")
async def api_mining_db() -> Dict[str, Any]:
    return {"db": mining_bridge.db, "mining_overlay": mining_bridge.snapshot()}


@app.post("/api/mining/update")
async def api_mining_update() -> Dict[str, Any]:
    return await asyncio.to_thread(mining_bridge.pull_remote_data)


@app.post("/api/mining/reset-bundled")
async def api_mining_reset_bundled() -> Dict[str, Any]:
    return mining_bridge.reset_to_bundled()


@app.post("/api/mining/break")
async def api_mining_break(req: RockBreakReq) -> Dict[str, Any]:
    return calculate_rock_break(
        mass=req.mass,
        resistance_pct=req.resistance_pct,
        instability=req.instability,
        laser_name=req.laser_name,
        laser_count=req.laser_count,
        gadget_name=req.gadget_name,
        module_power_bonus_pct=req.module_power_bonus_pct,
    )


@app.get("/api/refinery")
async def api_get_refinery() -> Dict[str, Any]:
    return {"orders": load_refinery_orders()}


@app.post("/api/refinery")
async def api_add_refinery(req: RefineryOrderReq) -> Dict[str, Any]:
    order = add_refinery_order(req.station, req.method, req.ore_summary, req.scu, req.duration_minutes)
    return {"ok": True, "order": order, "orders": load_refinery_orders()}


@app.delete("/api/refinery/{order_id}")
async def api_delete_refinery(order_id: str) -> Dict[str, Any]:
    orders = delete_refinery_order(order_id)
    return {"ok": True, "orders": orders}


@app.post("/api/window/topmost")
async def api_window_topmost(req: TopmostReq) -> Dict[str, Any]:
    return set_window_topmost(req.enabled)


@app.get("/api/network/firewall-status")
async def api_firewall_status() -> Dict[str, Any]:
    return check_firewall_rule(SERVER_PORT)


@app.post("/api/network/allow-firewall")
async def api_allow_firewall() -> Dict[str, Any]:
    return allow_firewall_rule_elevated(SERVER_PORT)


@app.post("/api/system/startup")
async def api_toggle_startup(req: TopmostReq) -> Dict[str, Any]:
    return set_startup_enabled(req.enabled, SERVER_PORT)


@app.post("/api/system/restart-admin")
async def api_restart_admin() -> Dict[str, Any]:
    res = restart_as_admin()
    if res.get("ok"):
        async def _bye() -> None:
            await asyncio.sleep(0.9)
            os._exit(0)
        asyncio.create_task(_bye())
    return res


@app.post("/api/server/shutdown")
async def api_server_shutdown() -> Dict[str, Any]:
    async def _bye() -> None:
        await asyncio.sleep(0.25)
        os._exit(0)

    asyncio.create_task(_bye())
    return {"ok": True, "message": "Shutting down Citizen Buddy..."}


# --- 1-Click GitHub App Auto-Updater Routes ---

@app.post("/api/app/check-update")
async def api_app_check_update() -> Dict[str, Any]:
    return await asyncio.to_thread(app_updater.check_for_updates)


@app.post("/api/app/apply-update")
async def api_app_apply_update() -> Dict[str, Any]:
    return await asyncio.to_thread(app_updater.apply_update)


# --- Debug Mode & Diagnostic Tools ---

def _read_server_log_tail(max_lines: int = 120) -> str:
    log_path = DATA_DIR / "server.log"
    if not log_path.exists():
        return "(server.log is empty — enable Debug Mode to capture detailed logs)"
    try:
        lines = log_path.read_text(encoding="utf-8", errors="replace").splitlines()
        return "\n".join(lines[-max(10, min(500, max_lines)):]) or "(server.log is empty)"
    except OSError as e:
        return f"Could not read server.log: {e}"


@app.get("/api/debug/logs")
async def api_debug_logs(lines: int = 120) -> Dict[str, Any]:
    return {
        "ok": True,
        "debug_mode": bool(settings_state.get("debug_mode")),
        "log_path": str(DATA_DIR / "server.log"),
        "logs": _read_server_log_tail(lines),
    }


@app.post("/api/debug/clear-logs")
async def api_debug_clear_logs() -> Dict[str, Any]:
    log_path = DATA_DIR / "server.log"
    try:
        log_path.write_text("", encoding="utf-8")
        return {"ok": True, "message": "Server log cleared"}
    except OSError as e:
        return {"ok": False, "error": str(e)}


@app.get("/api/debug/report")
async def api_debug_report() -> Dict[str, Any]:
    import platform
    return {
        "ok": True,
        "report": {
            "app_version": APP_VERSION,
            "python": platform.python_version(),
            "os": platform.platform(),
            "debug_mode": bool(settings_state.get("debug_mode")),
            "demo_mode_override": settings_state.get("demo_mode_override"),
            "theme": settings_state.get("theme"),
            "active_profile": settings_state.get("active_profile"),
            "grpc": grpc_client.status_dict(),
            "log_watcher": {
                "path": str(getattr(log_watcher, "log_path", "")),
                "player_handle": log_watcher.player_handle,
                "shard_id": log_watcher.shard_id,
                "last_zone": log_watcher.last_zone,
            },
            "installations": [
                {"channel": i.get("channel"), "telemetry_enabled": (i.get("telemetry") or {}).get("enabled")}
                for i in cached_installations
            ],
            "mining_overlay": mining_bridge.snapshot(),
            "streamdeck": {
                "connected": streamdeck_mgr.snapshot().get("connected"),
                "auto_switch": streamdeck_mgr.snapshot().get("auto_switch"),
                "streamdeck_installed": streamdeck_mgr.snapshot().get("streamdeck_installed"),
            },
            "server_stats": displayinfo_reader.snapshot(),
            "photo_studio": photo_studio.snapshot(),
            "updater": app_updater.snapshot(),
            "recent_logs": _read_server_log_tail(60).splitlines(),
        },
    }


@app.post("/api/debug/open-data-folder")
async def api_debug_open_data_folder() -> Dict[str, Any]:
    try:
        if os.name == "nt":
            os.startfile(str(DATA_DIR))
        return {"ok": True, "path": str(DATA_DIR)}
    except Exception as e:
        return {"ok": False, "error": str(e)}


# --- Elgato Stream Deck Auto-Switcher Routes ---

@app.post("/api/streamdeck/upload/{slot}")
async def api_streamdeck_upload(slot: str, request: Request) -> Dict[str, Any]:
    raw = await request.body()
    fname = request.headers.get("X-Filename", f"{slot}.streamDeckProfile")
    return {**streamdeck_mgr.save_uploaded_profile(slot, fname, raw), "streamdeck": streamdeck_mgr.snapshot()}


@app.post("/api/streamdeck/install")
async def api_streamdeck_install() -> Dict[str, Any]:
    return {**streamdeck_mgr.build_and_install_plugin(), "streamdeck": streamdeck_mgr.snapshot()}


@app.post("/api/streamdeck/restart")
async def api_streamdeck_restart() -> Dict[str, Any]:
    return await asyncio.to_thread(streamdeck_mgr.restart_stream_deck)


@app.post("/api/streamdeck/test/{slot}")
async def api_streamdeck_test(slot: str) -> Dict[str, Any]:
    return await streamdeck_mgr.switch_slot(slot)


@app.post("/api/streamdeck/auto-switch")
async def api_streamdeck_auto(req: TopmostReq) -> Dict[str, Any]:
    return {**streamdeck_mgr.set_auto_switch(req.enabled), "streamdeck": streamdeck_mgr.snapshot()}


# --- Live Server / r_DisplayInfo OCR Routes ---

@app.post("/api/server-stats/toggle")
async def api_server_stats_toggle(req: TopmostReq) -> Dict[str, Any]:
    return {"ok": True, "server_stats": displayinfo_reader.set_enabled(req.enabled)}


@app.post("/api/server-stats/read-once")
async def api_server_stats_once() -> Dict[str, Any]:
    res = await asyncio.to_thread(displayinfo_reader.read_once)
    return {**res, "server_stats": displayinfo_reader.snapshot()}


# --- Lossless 4K PNG Photo Studio Routes ---

@app.post("/api/photo/capture")
async def api_photo_capture() -> Dict[str, Any]:
    return await asyncio.to_thread(photo_studio.capture_lossless_png)


@app.post("/api/photo/prtsc")
async def api_photo_prtsc(req: TopmostReq) -> Dict[str, Any]:
    settings_state.update(save_settings({"photo_hotkey_enabled": bool(req.enabled)}))
    return {"ok": True, "photo_studio": photo_studio.set_prtsc_enabled(req.enabled)}


@app.get("/api/photo/gallery")
async def api_photo_gallery() -> Dict[str, Any]:
    return {"shots": photo_studio.list_recent(12), "photo_studio": photo_studio.snapshot()}


@app.get("/api/photo/file/{filename}")
async def api_photo_file(filename: str) -> FileResponse:
    p = photo_studio.get_file_path(filename)
    if not p:
        raise HTTPException(status_code=404, detail="Screenshot not found")
    return FileResponse(str(p), media_type="image/png")


@app.post("/api/photo/open-folder")
async def api_photo_open_folder() -> Dict[str, Any]:
    return photo_studio.open_folder()


@app.post("/api/photo/settings")
async def api_photo_settings(req: PhotoConfigReq) -> Dict[str, Any]:
    settings_state.update(
        save_settings(
            {
                "photo_folder": req.folder.strip(),
                "photo_prefix": req.prefix.strip(),
                "photo_hotkey": (req.hotkey or "PRTSC").strip().upper(),
                "photo_watermark": bool(req.watermark_enabled),
                "photo_watermark_text": req.watermark_text.strip(),
            }
        )
    )
    snap = photo_studio.configure(
        folder=req.folder,
        prefix=req.prefix,
        hotkey=req.hotkey,
        watermark_enabled=req.watermark_enabled,
        watermark_text=req.watermark_text,
    )
    return {"ok": True, "photo_studio": snap, "message": f"Photo Studio saved (Hotkey: {snap['hotkey']})"}


# --- Cargo / Trade Runs, Waypoints & Soundboard Routes ---

@app.post("/api/cargo")
async def api_add_cargo(req: CargoRunReq) -> Dict[str, Any]:
    item = add_cargo_run(req.commodity, req.scu, req.buy_price, req.sell_price, req.route)
    return {"ok": True, "run": item, "cargo_runs": load_cargo_runs()}


@app.delete("/api/cargo/{run_id}")
async def api_delete_cargo(run_id: str) -> Dict[str, Any]:
    return {"ok": True, "cargo_runs": delete_cargo_run(run_id)}


@app.post("/api/waypoints")
async def api_add_waypoint(req: WaypointReq) -> Dict[str, Any]:
    item = add_waypoint(req.title, req.kind, req.location, req.notes, req.x, req.y, req.z, req.zone)
    return {"ok": True, "waypoint": item, "waypoints": load_waypoints()}


@app.patch("/api/waypoints/{wp_id}")
async def api_update_waypoint_notes(wp_id: str, req: Dict[str, Any]) -> Dict[str, Any]:
    updated = update_waypoint_notes(wp_id, str((req or {}).get("notes") or ""))
    if not updated:
        return {"ok": False, "error": "Saved spot not found"}
    return {"ok": True, "waypoint": updated, "waypoints": load_waypoints()}


@app.delete("/api/waypoints/{wp_id}")
async def api_delete_waypoint(wp_id: str) -> Dict[str, Any]:
    return {"ok": True, "waypoints": delete_waypoint(wp_id)}


@app.post("/api/sounds/upload")
async def api_upload_sound(request: Request) -> Dict[str, Any]:
    raw = await request.body()
    fname = request.headers.get("X-Filename", "clip.mp3")
    label = request.headers.get("X-Label", "")
    return save_sound_clip(label, fname, raw)


@app.delete("/api/sounds/{sound_id}")
async def api_delete_sound(sound_id: str) -> Dict[str, Any]:
    return {"ok": True, "sounds": delete_sound_clip(sound_id)}


@app.get("/api/sounds/file/{filename}")
async def api_get_sound_file(filename: str) -> FileResponse:
    safe = Path(filename).name
    target = (SOUNDS_DIR / safe).resolve()
    if not str(target).startswith(str(SOUNDS_DIR.resolve())) or not target.is_file():
        raise HTTPException(status_code=404, detail="Sound clip not found")
    return FileResponse(str(target))


@app.post("/api/photo/browse-folder")
async def api_photo_browse_folder() -> Dict[str, Any]:
    chosen = await asyncio.to_thread(browse_folder_dialog, str(photo_studio.get_shots_dir()))
    if not chosen:
        return {"ok": False, "cancelled": True}
    settings_state.update(save_settings({"photo_folder": chosen}))
    snap = photo_studio.configure(folder=chosen)
    return {"ok": True, "folder": chosen, "photo_studio": snap, "message": f"Screenshots folder set to {chosen}"}


# --- Star Citizen Keybind Mapper & Safe Backup Routes ---

def _resolve_install_for_channel(channel: Optional[str] = None) -> Tuple[str, str]:
    """Return (install_path, channel_name) for the requested or best detected SC install."""
    global cached_installations
    if not cached_installations:
        cached_installations = detect_installations(settings_state.get("custom_install_paths", []))
    ch_req = (channel or "").strip().upper()
    if ch_req:
        for inst in cached_installations:
            if (inst.get("channel") or "").upper() == ch_req:
                return str(inst.get("path", "")), str(inst.get("channel", ch_req))
    # Default: prefer LIVE, then first detected
    for inst in cached_installations:
        if (inst.get("channel") or "").upper() == "LIVE":
            return str(inst.get("path", "")), "LIVE"
    if cached_installations:
        inst = cached_installations[0]
        return str(inst.get("path", "")), str(inst.get("channel", "LIVE"))
    return "", ch_req or "LIVE"


class KeybindSaveReq(BaseModel):
    channel: str = "LIVE"
    changes: List[Dict[str, str]] = []


class KeybindBackupReq(BaseModel):
    channel: str = "LIVE"
    label: str = ""


class KeybindRestoreReq(BaseModel):
    filename: str
    channel: str = "LIVE"


class KeybindDeleteBackupReq(BaseModel):
    filename: str


class KeybindCopyChannelReq(BaseModel):
    src_channel: str
    dst_channel: str


class KeybindImportReq(BaseModel):
    channel: str = "LIVE"
    xml: str


@app.post("/api/telemetry/reconnect")
async def api_telemetry_reconnect() -> Dict[str, Any]:
    grpc_client.force_reconnect()
    return {"ok": True, "message": "Reconnecting to Star Citizen telemetry..."}


class VoiceToggleReq(BaseModel):
    enabled: bool
    wake_word: Optional[str] = None


@app.post("/api/voice/toggle")
async def api_voice_toggle(req: VoiceToggleReq) -> Dict[str, Any]:
    ww = req.wake_word if req.wake_word is not None else str(settings_state.get("voice_wake_word") or "")
    if req.enabled:
        res = await asyncio.to_thread(voice_listener.start, ww)
    else:
        res = await asyncio.to_thread(voice_listener.stop)
    return {**res, "voice_control": voice_listener.snapshot()}


@app.get("/api/telemetry/actions")
async def api_telemetry_actions() -> Dict[str, Any]:
    return {
        "ok": True,
        "connected": grpc_client.connected,
        "actions": grpc_client.triggerable_actions,
    }


@app.get("/api/keybinds/load")
async def api_keybinds_load(channel: Optional[str] = None) -> Dict[str, Any]:
    install_path, ch_name = _resolve_install_for_channel(channel)
    channels = [
        {"channel": i.get("channel"), "path": i.get("path")}
        for i in cached_installations
    ]
    if not install_path:
        return {
            "ok": True,
            "channel": ch_name,
            "install_path": "",
            "exists": False,
            "channels": channels,
            "devices": [],
            "actions": keybind_mapper.read_channel("", ch_name).get("actions", []),
            "backups": keybind_mapper.list_backups(),
            "notice": "No Star Citizen install auto-detected yet — showing default binds. Add your install folder in SETUP to edit & backup actionmaps.xml.",
        }
    res = await asyncio.to_thread(keybind_mapper.read_channel, install_path, ch_name)
    res["channels"] = channels
    return res


@app.post("/api/keybinds/save")
async def api_keybinds_save(req: KeybindSaveReq) -> Dict[str, Any]:
    install_path, ch_name = _resolve_install_for_channel(req.channel)
    if not install_path:
        return {"ok": False, "error": "No Star Citizen installation detected. Add your SC folder in SETUP first."}
    res = await asyncio.to_thread(keybind_mapper.save_rebinds, install_path, ch_name, req.changes)
    if res.get("ok"):
        # Auto-sync Citizen Buddy's MFD keybind table with the newly saved actionmaps.xml
        try:
            sync_res = sync_keybinds_from_actionmaps([install_path])
            if sync_res.get("ok") and sync_res.get("synced"):
                merged = dict(settings_state.get("custom_keybinds") or {})
                merged.update(sync_res["synced"])
                settings_state.update(save_settings({"custom_keybinds": merged}))
        except Exception:
            pass
    return res


@app.post("/api/keybinds/backup")
async def api_keybinds_backup(req: KeybindBackupReq) -> Dict[str, Any]:
    install_path, ch_name = _resolve_install_for_channel(req.channel)
    if not install_path:
        return {"ok": False, "error": "No Star Citizen installation detected."}
    return await asyncio.to_thread(keybind_mapper.create_backup, install_path, ch_name, req.label)


@app.post("/api/keybinds/restore")
async def api_keybinds_restore(req: KeybindRestoreReq) -> Dict[str, Any]:
    install_path, ch_name = _resolve_install_for_channel(req.channel)
    if not install_path:
        return {"ok": False, "error": "No Star Citizen installation detected."}
    res = await asyncio.to_thread(keybind_mapper.restore_backup, req.filename, install_path, ch_name)
    if res.get("ok"):
        try:
            sync_res = sync_keybinds_from_actionmaps([install_path])
            if sync_res.get("ok") and sync_res.get("synced"):
                merged = dict(settings_state.get("custom_keybinds") or {})
                merged.update(sync_res["synced"])
                settings_state.update(save_settings({"custom_keybinds": merged}))
        except Exception:
            pass
    return res


@app.post("/api/keybinds/delete-backup")
async def api_keybinds_delete_backup(req: KeybindDeleteBackupReq) -> Dict[str, Any]:
    return await asyncio.to_thread(keybind_mapper.delete_backup, req.filename)


@app.post("/api/keybinds/copy-channel")
async def api_keybinds_copy_channel(req: KeybindCopyChannelReq) -> Dict[str, Any]:
    src_path, src_ch = _resolve_install_for_channel(req.src_channel)
    dst_path, dst_ch = _resolve_install_for_channel(req.dst_channel)
    if not src_path or not dst_path or src_ch == dst_ch:
        return {"ok": False, "error": "Pick two different installed Star Citizen channels to copy between."}
    return await asyncio.to_thread(keybind_mapper.copy_between_channels, src_path, dst_path, src_ch, dst_ch)


@app.get("/api/keybinds/export")
async def api_keybinds_export(channel: Optional[str] = None) -> Dict[str, Any]:
    install_path, _ = _resolve_install_for_channel(channel)
    if not install_path:
        return {"ok": False, "error": "No Star Citizen installation detected."}
    return await asyncio.to_thread(keybind_mapper.read_raw_xml, install_path)


@app.post("/api/keybinds/import")
async def api_keybinds_import(req: KeybindImportReq) -> Dict[str, Any]:
    install_path, ch_name = _resolve_install_for_channel(req.channel)
    if not install_path:
        return {"ok": False, "error": "No Star Citizen installation detected."}
    res = await asyncio.to_thread(keybind_mapper.import_raw_xml, req.xml, install_path, ch_name)
    if res.get("ok"):
        try:
            sync_res = sync_keybinds_from_actionmaps([install_path])
            if sync_res.get("ok") and sync_res.get("synced"):
                merged = dict(settings_state.get("custom_keybinds") or {})
                merged.update(sync_res["synced"])
                settings_state.update(save_settings({"custom_keybinds": merged}))
        except Exception:
            pass
    return res


@app.post("/api/keybinds/open-backups-folder")
async def api_keybinds_open_backups_folder() -> Dict[str, Any]:
    try:
        keybind_mapper.backups_dir.mkdir(parents=True, exist_ok=True)
        if os.name == "nt":
            os.startfile(str(keybind_mapper.backups_dir))
        return {"ok": True, "path": str(keybind_mapper.backups_dir)}
    except Exception as e:
        return {"ok": False, "error": str(e)}


@app.put("/api/refinery/{order_id}")
async def api_update_refinery(order_id: str, req: Dict[str, Any]) -> Dict[str, Any]:
    updated = update_refinery_order(
        order_id=order_id,
        station=str(req.get("station") or ""),
        method=str(req.get("method") or ""),
        ore_summary=str(req.get("ore_summary") or ""),
        scu=float(req.get("scu") or 0.0),
        duration_minutes=float(req["duration_minutes"]) if req.get("duration_minutes") is not None else None,
        notes=str(req.get("notes") or ""),
    )
    if not updated:
        return {"ok": False, "error": "Order not found"}
    return {"ok": True, "order": updated, "orders": load_refinery_orders()}


@app.post("/api/mining/setup")
async def api_mining_setup(req: Dict[str, Any]) -> Dict[str, Any]:
    setup = {
        "ship_preset": str((req or {}).get("ship_preset") or "Prospector")[:32],
        "laser_name": str((req or {}).get("laser_name") or "Helix I (S1)")[:48],
        "laser_count": max(1, min(3, int((req or {}).get("laser_count") or 1))),
        "gadget_name": str((req or {}).get("gadget_name") or "None")[:48],
        "module_power_bonus_pct": float((req or {}).get("module_power_bonus_pct") or 0.0),
    }
    mining_bridge.mining_setup = setup
    settings_state.update(save_settings({"mining_setup": setup}))
    return {"ok": True, "mining_setup": setup}


@app.get("/api/locations/db")
async def api_locations_db() -> Dict[str, Any]:
    return {"ok": True, "db": load_locations_db(), "bookmarks": load_location_bookmarks()}


@app.post("/api/locations/bookmark")
async def api_locations_bookmark(req: Dict[str, Any]) -> Dict[str, Any]:
    loc_id = str((req or {}).get("id") or "").strip()
    if not loc_id:
        return {"ok": False, "error": "Missing location id"}
    bms = toggle_location_bookmark(loc_id)
    return {"ok": True, "bookmarks": bms}


@app.get("/api/blueprints/db")
async def api_blueprints_db() -> Dict[str, Any]:
    return {
        "ok": True,
        "db": blueprints_feed.get_blueprints_db(),
        "contract_rewards": blueprints_feed.get_contract_rewards_db(),
        "status": blueprints_feed.snapshot(),
    }


@app.post("/api/blueprints/update")
async def api_blueprints_update() -> Dict[str, Any]:
    return await asyncio.to_thread(blueprints_feed.pull_remote_data)


@app.post("/api/blueprints/reset-bundled")
async def api_blueprints_reset_bundled() -> Dict[str, Any]:
    return blueprints_feed.reset_to_bundled()


@app.get("/api/blueprints/user")
async def api_blueprints_user_get() -> Dict[str, Any]:
    return {"ok": True, "user": load_blueprints_user()}


@app.post("/api/blueprints/user")
async def api_blueprints_user_post(req: Dict[str, Any]) -> Dict[str, Any]:
    user = save_blueprints_user(req or {})
    return {"ok": True, "user": user}


@app.post("/api/blueprints/owned")
async def api_blueprints_owned(req: Dict[str, Any]) -> Dict[str, Any]:
    bp_id = str((req or {}).get("id") or "").strip()
    if not bp_id:
        return {"ok": False, "error": "Missing blueprint id"}
    owned = bool((req or {}).get("owned", True))
    user = set_blueprint_owned(bp_id, owned)
    return {"ok": True, "user": user}


@app.post("/api/blueprints/ocr/scan")
async def api_blueprints_ocr_scan() -> Dict[str, Any]:
    res = await asyncio.to_thread(blueprint_ocr.scan_once, "manual", False)
    return {**res, "user": load_blueprints_user(), "ocr": blueprint_ocr.snapshot()}


@app.post("/api/blueprints/ocr/live")
async def api_blueprints_ocr_live(req: Dict[str, Any]) -> Dict[str, Any]:
    enabled = bool((req or {}).get("enabled", False))
    res = blueprint_ocr.set_live_scan(enabled)
    return {**res, "ocr": blueprint_ocr.snapshot()}


@app.post("/api/blueprints/ocr/undo")
async def api_blueprints_ocr_undo(req: Dict[str, Any]) -> Dict[str, Any]:
    ids = [str(x) for x in ((req or {}).get("ids") or []) if x]
    if not ids:
        return {"ok": True, "user": load_blueprints_user()}
    cur = load_blueprints_user()
    rm = set(ids)
    cur["owned"] = [x for x in (cur.get("owned") or []) if x not in rm]
    user = save_blueprints_user({"owned": cur["owned"]})
    return {"ok": True, "user": user}


@app.post("/api/blueprints/import")
async def api_blueprints_import(request: Request) -> Dict[str, Any]:
    raw_bytes = await request.body()
    if len(raw_bytes) > 2 * 1024 * 1024:
        return {"ok": False, "error": "Bundle JSON exceeds 2 MB limit."}
    try:
        payload = json.loads(raw_bytes.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        return {"ok": False, "error": f"Invalid JSON: {exc}"}
    res = await asyncio.to_thread(blueprints_feed.import_json_bundle, payload)
    return res


@app.post("/api/blueprints/build-p4k")
async def api_blueprints_build_p4k() -> Dict[str, Any]:
    from tools.build_blueprints import scan_local_p4k
    installs = detect_installations(settings_state.get("sc_install_path") or "")
    for inst in installs:
        p4k = Path(inst["path"]) / "Data.p4k"
        if p4k.exists():
            res = await asyncio.to_thread(scan_local_p4k, p4k)
            if res.get("ok"):
                res["db"] = load_blueprints_db()
            return res
    return {"ok": False, "error": "No local Star Citizen Data.p4k found. Set your install path in SETUP → Game Connection."}


@app.post("/api/alerts/banner/config")
async def api_alert_banner_config(req: Dict[str, Any]) -> Dict[str, Any]:
    cfg = alert_overlay.configure(req or {})
    settings_state.update(save_settings({"alert_banner_cfg": cfg}))
    return {"ok": True, "config": cfg}


@app.post("/api/alerts/banner/test")
async def api_alert_banner_test() -> Dict[str, Any]:
    alert_overlay.show_banner(
        "★ CITIZEN BUDDY — TEST ALERT BANNER",
        "Click-through overlay working! Works over Borderless / Windowed Star Citizen.",
        tone="ok",
        duration_ms=4500,
        force=True,
    )
    return {"ok": True, "message": "Sent test click-through banner!"}


def _get_clipboard_seq() -> int:
    """Return the Windows clipboard sequence number (increments on every copy, even identical text)."""
    if os.name != "nt":
        return 0
    import ctypes
    user32 = ctypes.windll.user32
    user32.GetClipboardSequenceNumber.restype = ctypes.c_uint
    try:
        return int(user32.GetClipboardSequenceNumber())
    except Exception:
        return 0


def _read_clipboard_text() -> str:
    """Read-only 64-bit safe Windows clipboard text reader via ctypes (no hooks, no external deps)."""
    if os.name != "nt":
        return ""
    import ctypes
    CF_UNICODETEXT = 13
    user32 = ctypes.windll.user32
    kernel32 = ctypes.windll.kernel32
    user32.OpenClipboard.argtypes = [ctypes.c_void_p]
    user32.GetClipboardData.argtypes = [ctypes.c_uint]
    user32.GetClipboardData.restype = ctypes.c_void_p
    kernel32.GlobalLock.argtypes = [ctypes.c_void_p]
    kernel32.GlobalLock.restype = ctypes.c_void_p
    kernel32.GlobalUnlock.argtypes = [ctypes.c_void_p]
    if not user32.OpenClipboard(None):
        return ""
    try:
        handle = user32.GetClipboardData(CF_UNICODETEXT)
        if not handle:
            return ""
        ptr = kernel32.GlobalLock(handle)
        if not ptr:
            return ""
        try:
            return ctypes.wstring_at(ptr)
        finally:
            kernel32.GlobalUnlock(handle)
    except Exception:
        return ""
    finally:
        user32.CloseClipboard()


_SHOWLOC_RE = re.compile(
    r"x\s*:\s*([-+]?\d+(?:\.\d+)?)\s*,?\s*y\s*:\s*([-+]?\d+(?:\.\d+)?)\s*,?\s*z\s*:\s*([-+]?\d+(?:\.\d+)?)",
    re.IGNORECASE,
)


def _run_showlocation_and_poll() -> Dict[str, Any]:
    seq_before = _get_clipboard_seq()
    before = _read_clipboard_text()
    send_res = send_chat_command("/showlocation")
    if not send_res.get("ok", True):
        return {"ok": False, "found": False, "error": send_res.get("error") or "Could not send /showlocation"}
    deadline = time.time() + 3.2
    while time.time() < deadline:
        time.sleep(0.15)
        seq_now = _get_clipboard_seq()
        clip = _read_clipboard_text()
        if not clip or (seq_now == seq_before and clip == before):
            continue
        m = _SHOWLOC_RE.search(clip)
        if m:
            x, y, z = round(float(m.group(1)), 2), round(float(m.group(2)), 2), round(float(m.group(3)), 2)
            _last_known_xyz.update({"x": x, "y": y, "z": z, "ts": time.time()})
            if clipboard_watcher is not None:
                clipboard_watcher.ingest_text(clip, source="showlocation")
            return {
                "ok": True,
                "found": True,
                "x": x,
                "y": y,
                "z": z,
                "raw": clip.strip()[:160],
                "message": f"Got coordinates: X {x:,.0f}, Y {y:,.0f}, Z {z:,.0f} m",
            }
    return {
        "ok": True,
        "found": False,
        "message": "Sent /showlocation — no coordinates received in clipboard within 3s. Make sure Star Citizen is focused.",
    }


@app.post("/api/nav/showlocation")
async def api_nav_showlocation() -> Dict[str, Any]:
    """T3-B / P0-3: On-demand /showlocation fallback (never auto-repeating; reads coordinates back from clipboard)."""
    if settings_state.get("cockpit_lock"):
        return {"ok": False, "error": "Cockpit is LOCKED"}
    return await asyncio.to_thread(_run_showlocation_and_poll)


def _maybe_jurisdiction_alert(telem: Dict[str, Any]) -> None:
    global _last_jurisdiction_sig
    if not settings_state.get("jurisdiction_alerts", True):
        return
    ch = telem.get("character") or {}
    juris = str(ch.get("jurisdiction") or "").strip()
    armistice = bool(ch.get("armistice_zone"))
    cs = int(ch.get("crimestat") or 0)
    if not juris and not armistice and cs <= 0:
        return
    lawless = "lawless" in juris.lower() or "pyro" in juris.lower()
    sig = f"{juris}|{int(armistice)}|{cs}|{int(lawless)}"
    if not _last_jurisdiction_sig:
        _last_jurisdiction_sig = sig
        return
    if sig == _last_jurisdiction_sig:
        return
    _last_jurisdiction_sig = sig
    bits = []
    if juris:
        bits.append(juris)
    bits.append("ARMISTICE" if armistice else ("LAWLESS" if lawless else "LAWFUL"))
    if cs:
        bits.append(f"CS {cs}")
    title = "JURISDICTION CHANGE"
    subtitle = " • ".join(bits)
    tone = "danger" if (lawless or cs or not armistice and "lawless" in subtitle.lower()) else "warn"
    alert_overlay.show_banner(title, subtitle, tone=tone, category="jurisdiction")


def _sanitize_diag(obj: Any) -> Any:
    secret_keys = ("passphrase", "webhook", "token", "secret", "password")
    if isinstance(obj, dict):
        out = {}
        for k, v in obj.items():
            lk = str(k).lower()
            if any(s in lk for s in secret_keys):
                out[k] = "[redacted]" if v else ""
            else:
                out[k] = _sanitize_diag(v)
        return out
    if isinstance(obj, list):
        return [_sanitize_diag(x) for x in obj[:80]]
    return obj


class LedgerEntryReq(BaseModel):
    kind: str = "manual"
    amount: float = 0
    note: str = ""
    wallet: Optional[float] = None


class LedgerResetReq(BaseModel):
    start_wallet: Optional[float] = None


class DiscordShareReq(BaseModel):
    kind: str = "poi"
    title: str = ""
    detail: str = ""


@app.get("/api/ops/ledger")
async def api_ops_ledger() -> Dict[str, Any]:
    return {"ok": True, "ledger": ledger_snapshot()}


@app.post("/api/ops/ledger")
async def api_ops_ledger_add(req: LedgerEntryReq) -> Dict[str, Any]:
    return {"ok": True, "ledger": ledger_add_entry(req.kind, req.amount, req.note, req.wallet)}


@app.post("/api/ops/ledger/wallet")
async def api_ops_ledger_wallet(req: LedgerEntryReq) -> Dict[str, Any]:
    if req.wallet is None:
        return {"ok": False, "error": "wallet required"}
    return {"ok": True, "ledger": ledger_note_wallet(req.wallet)}


@app.post("/api/ops/ledger/reset")
async def api_ops_ledger_reset(req: LedgerResetReq) -> Dict[str, Any]:
    return {"ok": True, "ledger": reset_ledger(req.start_wallet)}


@app.get("/api/diagnostics/snapshot")
async def api_diagnostics_snapshot() -> Dict[str, Any]:
    state = build_state_payload()
    log_tail = []
    log_path = DATA_DIR / "server.log"
    if log_path.exists():
        try:
            log_tail = log_path.read_text(encoding="utf-8", errors="ignore").splitlines()[-80:]
        except OSError:
            log_tail = []
    payload = {
        "exported_at": time.time(),
        "version": APP_VERSION,
        "state": _sanitize_diag(state),
        "log_tail": log_tail,
    }
    return payload


@app.post("/api/deck/page/{tab}")
async def api_deck_page(tab: str) -> Dict[str, Any]:
    allowed = {"flight", "mfd", "onfoot", "mining", "nav", "keybinds", "blueprints", "ops", "photo", "server", "logs", "settings"}
    clean = str(tab or "").strip().lower()
    if clean not in allowed:
        return {"ok": False, "error": f"Unknown tab '{tab}'"}
    _deck_command["seq"] = int(_deck_command.get("seq") or 0) + 1
    _deck_command["tab"] = clean
    _deck_command["action_id"] = None
    _deck_command["ts"] = time.time()
    return {"ok": True, "tab": clean, "seq": _deck_command["seq"], "ts": _deck_command["ts"]}


@app.post("/api/deck/action/{action_id}")
async def api_deck_action(action_id: str) -> Dict[str, Any]:
    clean = str(action_id or "").strip()
    if not clean:
        return {"ok": False, "error": "action_id required"}
    if settings_state.get("cockpit_lock"):
        return {"ok": False, "error": "Cockpit is LOCKED"}
    _deck_command["seq"] = int(_deck_command.get("seq") or 0) + 1
    _deck_command["tab"] = None
    _deck_command["action_id"] = clean
    res = await api_trigger_action(ActionReq(action_id=clean))
    return {"ok": bool(res.get("ok", True)), "action_id": clean, "result": res, "seq": _deck_command["seq"]}


@app.post("/api/discord/share")
async def api_discord_share(req: DiscordShareReq) -> Dict[str, Any]:
    url = str(settings_state.get("discord_webhook_url") or "").strip()
    if not url:
        return {"ok": False, "error": "Add a Discord webhook URL in SETUP first"}
    if not re.match(r"^https://(discord|discordapp)\.com/api/webhooks/", url):
        return {"ok": False, "error": "Webhook URL must be a Discord webhook"}
    kind = str(req.kind or "poi").strip().lower()
    title = str(req.title or "Citizen Buddy").strip()[:80]
    detail = str(req.detail or "").strip()[:400]
    labels = {
        "poi": "POI Share",
        "lfg": "LFG Beacon",
        "medical": "Medical Beacon",
        "refuel": "Refuel Beacon",
    }
    heading = labels.get(kind, "Squad Note")
    content = f"**{heading}: {title}**\n{detail}".strip()

    def _post() -> Dict[str, Any]:
        import urllib.request
        body = json.dumps({"content": content, "allowed_mentions": {"parse": []}}).encode("utf-8")
        request = urllib.request.Request(url, data=body, headers={"Content-Type": "application/json"}, method="POST")
        try:
            with urllib.request.urlopen(request, timeout=8) as resp:
                return {"ok": 200 <= resp.status < 300, "status": resp.status}
        except Exception as exc:
            return {"ok": False, "error": str(exc)[:160]}

    return await asyncio.to_thread(_post)


@app.get("/overlay/sticks")
async def serve_obs_sticks_overlay() -> FileResponse:
    return FileResponse(str(APP_DIR / "overlay_sticks.html"))


@app.get("/api/uex/routes")
async def api_uex_routes(
    from_loc: str = "",
    scu: int = 64,
    refresh: int = 0,
    to_loc: str = "",
    max_investment: float = 0.0,
) -> Dict[str, Any]:
    return await asyncio.to_thread(
        uex_finder.find_routes, from_loc, scu, 12, bool(refresh), to_loc, max_investment
    )


@app.websocket("/ws/streamdeck")
async def ws_streamdeck(ws: WebSocket) -> None:
    await streamdeck_mgr.handle_plugin_socket(ws)


@app.websocket("/ws")
async def ws_endpoint(ws: WebSocket) -> None:
    await ws.accept()
    ws_clients.add(ws)
    try:
        await ws.send_text(json.dumps(build_state_payload()))
        while True:
            msg = await ws.receive_text()
            try:
                data = json.loads(msg)
                if data.get("type") == "action" and data.get("action_id"):
                    res = await api_trigger_action(ActionReq(action_id=str(data["action_id"])))
                    await ws.send_text(json.dumps({"type": "action_result", **res}))
            except Exception:
                pass
    except WebSocketDisconnect:
        ws_clients.discard(ws)
    except Exception:
        ws_clients.discard(ws)


# Static frontend assets
app.mount("/css", StaticFiles(directory=str(APP_DIR / "css")), name="css")
app.mount("/js", StaticFiles(directory=str(APP_DIR / "js")), name="js")
app.mount("/img", StaticFiles(directory=str(APP_DIR / "img")), name="img")


@app.get("/favicon.ico")
async def serve_favicon() -> FileResponse:
    return FileResponse(str(APP_DIR / "favicon.ico"), media_type="image/x-icon")


@app.get("/manifest.json")
async def serve_manifest() -> FileResponse:
    return FileResponse(str(APP_DIR / "manifest.json"), media_type="application/manifest+json")


@app.get("/")
async def serve_index() -> FileResponse:
    return FileResponse(str(APP_DIR / "index.html"))
