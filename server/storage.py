"""
Local JSON persistence for Citizen Buddy settings, refinery orders,
and custom cockpit presets.
"""
from __future__ import annotations

import json
import re
import time
import uuid
from pathlib import Path
from typing import Any, Dict, List

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)

SETTINGS_FILE = DATA_DIR / "settings.json"
REFINERY_FILE = DATA_DIR / "refinery_orders.json"
CUSTOM_BUTTONS_FILE = DATA_DIR / "custom_buttons.json"
EMOTES_FILE = DATA_DIR / "emotes.json"
PROFILES_FILE = DATA_DIR / "profiles.json"
CARGO_FILE = DATA_DIR / "cargo_runs.json"
WAYPOINTS_FILE = DATA_DIR / "waypoints.json"
SESSION_LEDGER_FILE = DATA_DIR / "session_ledger.json"
SOUNDS_FILE = DATA_DIR / "sounds.json"
SOUNDS_DIR = DATA_DIR / "sounds"
SOUNDS_DIR.mkdir(parents=True, exist_ok=True)

PROFILE_SETTINGS_KEYS = (
    "theme",
    "layout",
    "custom_accent",
    "ui_scale",
    "hidden_tabs",
    "auto_switch",
    "mode_macros",
    "photo_folder",
    "photo_prefix",
)

DEFAULT_EMOTES: List[Dict[str, Any]] = [
    {"id": "salute", "label": "Salute", "cmd": "/salute", "fav": True},
    {"id": "wave", "label": "Wave", "cmd": "/wave", "fav": True},
    {"id": "dance", "label": "Dance", "cmd": "/dance", "fav": True},
    {"id": "sit", "label": "Sit", "cmd": "/sit", "fav": True},
    {"id": "clap", "label": "Clap", "cmd": "/clap", "fav": False},
    {"id": "cheer", "label": "Cheer", "cmd": "/cheer", "fav": False},
    {"id": "point", "label": "Point", "cmd": "/point", "fav": False},
    {"id": "bow", "label": "Bow", "cmd": "/bow", "fav": False},
    {"id": "laugh", "label": "Laugh", "cmd": "/laugh", "fav": False},
    {"id": "flex", "label": "Flex", "cmd": "/flex", "fav": False},
    {"id": "rude", "label": "Rude", "cmd": "/rude", "fav": False},
    {"id": "chicken", "label": "Chicken", "cmd": "/chicken", "fav": False},
    {"id": "taunt", "label": "Taunt", "cmd": "/taunt", "fav": False},
    {"id": "agree", "label": "Agree", "cmd": "/agree", "fav": False},
    {"id": "disagree", "label": "Disagree", "cmd": "/disagree", "fav": False},
    {"id": "attention", "label": "Attention", "cmd": "/attention", "fav": False},
    {"id": "at_ease", "label": "At Ease", "cmd": "/at_ease", "fav": False},
    {"id": "wait", "label": "Wait", "cmd": "/wait", "fav": False},
    {"id": "stop", "label": "Stop", "cmd": "/stop", "fav": False},
    {"id": "move", "label": "Move", "cmd": "/move", "fav": False},
    {"id": "come", "label": "Come Here", "cmd": "/come", "fav": False},
    {"id": "greet", "label": "Greet", "cmd": "/greet", "fav": False},
    {"id": "angry", "label": "Angry", "cmd": "/angry", "fav": False},
    {"id": "cry", "label": "Cry", "cmd": "/cry", "fav": False},
    {"id": "bored", "label": "Bored", "cmd": "/bored", "fav": False},
    {"id": "threaten", "label": "Threaten", "cmd": "/threaten", "fav": False},
    {"id": "whistle", "label": "Whistle", "cmd": "/whistle", "fav": False},
    {"id": "gloat", "label": "Gloat", "cmd": "/gloat", "fav": False},
    {"id": "sleep", "label": "Sleep", "cmd": "/sleep", "fav": False},
    {"id": "gasp", "label": "Gasp", "cmd": "/gasp", "fav": False},
    {"id": "failure", "label": "Failure", "cmd": "/failure", "fav": False},
    {"id": "smell", "label": "Smell", "cmd": "/smell", "fav": False},
]

DEFAULT_SETTINGS: Dict[str, Any] = {
    "theme": "aegis",           # aegis | rsi | drake | anvil | crusader
    "layout": "auto",           # auto | desktop | ultrawide | tablet | compact
    "auto_switch": True,        # Auto-switch Flight / On-Foot / Ground tab
    "cockpit_lock": False,      # Lock MFD buttons against accidental taps
    "grpc_address": "127.0.0.1:2942",
    "telemetry_passphrase": "",
    "extra_sc_roots": [],
    "active_channel_path": "",
    "onboarding_done": False,
    "demo_mode_override": "live_only",
    "sound_alerts": True,
    "show_lan_qr": True,
    "mining_auto_update": True,
    "blueprints_auto_update": True,
    "bp_mission_reward_ocr": True,
    "debug_mode": False,
    "niche_stall_haptics": True,
    "niche_event_toasts": True,
    "niche_native_action_picker": True,
    "mining_setup": {
        "ship_preset": "Prospector",
        "laser_name": "Helix I (S1)",
        "laser_count": 1,
        "gadget_name": "None",
        "module_power_bonus_pct": 0.0,
    },
    "mining_ocr_cfg": {
        "readSignature": False,
        "readRefinery": False,
        "scanChime": True,
        "chimeVolume": 45,
        "autoFollowLocation": True,
        "ocrRegions": {
            "scan_panel": [0.64, 0.22, 0.34, 0.52],
            "hold_panel": [0.02, 0.62, 0.28, 0.32],
            "refinery_panel": [0.15, 0.18, 0.70, 0.64],
        },
    },
    "alert_banner_cfg": {
        "enabled": False,
        "position": "top-center",
        "size": "medium",
        "opacity": 0.90,
        "hide_from_obs": False,
        "refinery_sticky": False,
        "alerts": {
            "refinery_ready": True,
            "mining_scan": True,
            "mining_verdict": True,
            "missile_lock": True,
            "death_saved": True,
        },
    },
    "alert_config": {
        "chime_on_alert": True,
        "oxygen": {"enabled": True, "threshold": 30},
        "hydration": {"enabled": True, "threshold": 25},
        "hunger": {"enabled": True, "threshold": 25},
        "radiation": {"enabled": True, "threshold": 1.5},
        "hydrogen": {"enabled": True, "threshold": 20},
        "quantum": {"enabled": True, "threshold": 15},
        "shields": {"enabled": True, "threshold": 25},
        "hull": {"enabled": True, "threshold": 35},
    },
    "auto_profile_switch": False,
    "context_profiles": {
        "flight": "",
        "combat": "",
        "mining": "",
        "salvage": "",
        "turret": "",
        "onfoot": "",
    },
    "voice_alerts": False,
    "voice_volume": 0.8,
    "voice_control": False,
    "voice_wake_word": "",
    "audio_input_id": "",
    "audio_output_id": "",
    "photo_folder": "",
    "photo_prefix": "",
    "photo_hotkey": "PRTSC",
    "photo_hotkey_enabled": False,
    "photo_watermark": False,
    "photo_watermark_text": "",
    "custom_accent": "",
    "ui_scale": 100,
    "hidden_tabs": [],
    "active_profile": "default",
    "showlocation_clipboard_watch": False,
    "dead_reckoning_satnav": True,
    "stick_deadzone": 0.08,
    "flight_inhibit_alert": True,
    "flight_inhibit_chime": True,
    "jurisdiction_alerts": True,
    "discord_webhook_url": "",
    "mode_macros": [
        {"id": "combat", "label": "COMBAT MODE", "keybind": "ALT+G, ALT+V, ALT+P, C", "sub": "G-SAFE • GRAV • PREC • DECPL", "tone": "danger"},
        {"id": "travel", "label": "QT TRAVEL MODE", "keybind": "B, F6", "sub": "NAV + MAX ENG", "tone": "active"},
        {"id": "landing", "label": "LANDING PREP", "keybind": "N, K, L, ALT+N", "sub": "GEAR + VTOL + ATC", "tone": "warn"},
        {"id": "stealth", "label": "STEALTH / COLD", "keybind": "O, P, L", "sub": "SHD/WEP/LGT OFF", "tone": ""},
        {"id": "accept", "label": "ACCEPT INVITE", "keybind": "[", "sub": "KEY [", "tone": "active"},
        {"id": "decline", "label": "DECLINE INVITE", "keybind": "]", "sub": "KEY ]", "tone": "danger"},
    ],
}


def _migrate_combat_macro(macros: Any) -> bool:
    """One-time migration: upgrade legacy default Combat Mode 'C' -> 'ALT+G, ALT+V, ALT+P, C'."""
    changed = False
    if isinstance(macros, list):
        for m in macros:
            if isinstance(m, dict) and m.get("id") == "combat" and str(m.get("keybind") or "").strip().upper() == "C":
                m["keybind"] = "ALT+G, ALT+V, ALT+P, C"
                changed = True
    return changed


def load_settings() -> Dict[str, Any]:
    merged = dict(DEFAULT_SETTINGS)
    if SETTINGS_FILE.exists():
        try:
            saved = json.loads(SETTINGS_FILE.read_text(encoding="utf-8"))
            if isinstance(saved, dict):
                merged.update(saved)
                if _migrate_combat_macro(merged.get("mode_macros")):
                    try:
                        SETTINGS_FILE.write_text(json.dumps(merged, indent=2), encoding="utf-8")
                    except OSError:
                        pass
        except (OSError, json.JSONDecodeError):
            pass
    return merged


def save_settings(updates: Dict[str, Any]) -> Dict[str, Any]:
    current = load_settings()
    for k, v in updates.items():
        if k in DEFAULT_SETTINGS:
            current[k] = v
    SETTINGS_FILE.write_text(json.dumps(current, indent=2), encoding="utf-8")
    return current


def load_refinery_orders() -> List[Dict[str, Any]]:
    if not REFINERY_FILE.exists():
        return []
    try:
        data = json.loads(REFINERY_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except (OSError, json.JSONDecodeError):
        return []


def save_refinery_orders(orders: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    REFINERY_FILE.write_text(json.dumps(orders, indent=2), encoding="utf-8")
    return orders


def add_refinery_order(
    station: str,
    method: str,
    ore_summary: str,
    scu: float,
    duration_minutes: float,
) -> Dict[str, Any]:
    orders = load_refinery_orders()
    now = time.time()
    order = {
        "id": str(uuid.uuid4())[:8],
        "station": station.strip() or "CRU-L1",
        "method": method.strip() or "Dinyx Solventation",
        "ore_summary": ore_summary.strip() or "Quantanium / Bexalite",
        "scu": round(float(scu), 1),
        "created_at": now,
        "ready_at": now + max(1.0, float(duration_minutes)) * 60.0,
        "collected": False,
    }
    orders.insert(0, order)
    save_refinery_orders(orders)
    return order


def upsert_refinery_order(
    station: str,
    method: str,
    ore_summary: str,
    scu: float,
    duration_minutes: float,
    line_idx: int | None = None,
) -> Dict[str, Any]:
    """T2-C / P0-5: Upsert refinery order matched by station + ore + SCU/line_idx so distinct orders don't collapse."""
    orders = load_refinery_orders()
    now = time.time()
    st_clean = (station or "Refinery").strip()
    ore_clean = (ore_summary or "Mixed Ore").strip()
    scu_val = round(float(scu or 0.0), 1)
    new_ready = now + max(1.0, float(duration_minutes)) * 60.0
    for ord_item in orders:
        same_station = str(ord_item.get("station", "")).strip().lower() == st_clean.lower()
        same_ore = str(ord_item.get("ore_summary", "")).strip().lower() == ore_clean.lower()
        same_scu = abs(float(ord_item.get("scu") or 0.0) - scu_val) < 0.5
        same_line = line_idx is None or ord_item.get("ocr_line_idx") in (None, line_idx)
        if same_station and same_ore and same_scu and same_line:
            ord_item["ready_at"] = new_ready
            if scu_val > 0:
                ord_item["scu"] = scu_val
            if line_idx is not None:
                ord_item["ocr_line_idx"] = line_idx
            save_refinery_orders(orders)
            return ord_item
    item = add_refinery_order(st_clean, method or "OCR Detected", ore_clean, scu_val, duration_minutes)
    if line_idx is not None:
        orders = load_refinery_orders()
        for o in orders:
            if o.get("id") == item["id"]:
                o["ocr_line_idx"] = line_idx
                break
        save_refinery_orders(orders)
    return item


def update_refinery_order(
    order_id: str,
    station: str,
    method: str,
    ore_summary: str,
    scu: float,
    duration_minutes: float | None = None,
    notes: str = "",
) -> Dict[str, Any] | None:
    """P1-5: Edit an existing refinery order in place."""
    orders = load_refinery_orders()
    now = time.time()
    for o in orders:
        if o.get("id") == order_id:
            o["station"] = (station or o.get("station") or "CRU-L1").strip()
            o["method"] = (method or o.get("method") or "Dinyx Solventation").strip()
            o["ore_summary"] = (ore_summary or o.get("ore_summary") or "Ore").strip()
            o["scu"] = round(float(scu or 0.0), 1)
            o["notes"] = (notes or "").strip()[:120]
            if duration_minutes is not None:
                o["ready_at"] = now + max(0.0, float(duration_minutes)) * 60.0
            save_refinery_orders(orders)
            return o
    return None


def delete_refinery_order(order_id: str) -> List[Dict[str, Any]]:
    orders = [o for o in load_refinery_orders() if o.get("id") != order_id]
    return save_refinery_orders(orders)


def load_custom_buttons() -> List[Dict[str, Any]]:
    if not CUSTOM_BUTTONS_FILE.exists():
        return []
    try:
        data = json.loads(CUSTOM_BUTTONS_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except (OSError, json.JSONDecodeError):
        return []


def save_custom_buttons(buttons: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    CUSTOM_BUTTONS_FILE.write_text(json.dumps(buttons, indent=2), encoding="utf-8")
    return buttons


def add_custom_button(label: str, keybind: str, category: str = "Custom", tone: str = "") -> Dict[str, Any]:
    buttons = load_custom_buttons()
    btn = {
        "id": f"cb_{str(uuid.uuid4())[:8]}",
        "label": (label or "Custom Action").strip()[:32],
        "keybind": (keybind or "").strip().upper()[:24],
        "category": (category or "Custom").strip()[:20],
        "tone": tone if tone in ("", "active", "warn", "danger") else "",
    }
    buttons.append(btn)
    save_custom_buttons(buttons)
    return btn


def delete_custom_button(btn_id: str) -> List[Dict[str, Any]]:
    buttons = [b for b in load_custom_buttons() if b.get("id") != btn_id]
    return save_custom_buttons(buttons)


def load_emotes() -> List[Dict[str, Any]]:
    if not EMOTES_FILE.exists():
        return [dict(e) for e in DEFAULT_EMOTES]
    try:
        data = json.loads(EMOTES_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, list) and data else [dict(e) for e in DEFAULT_EMOTES]
    except (OSError, json.JSONDecodeError):
        return [dict(e) for e in DEFAULT_EMOTES]


def save_emotes(emotes: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    EMOTES_FILE.write_text(json.dumps(emotes, indent=2), encoding="utf-8")
    return emotes


def add_emote(label: str, cmd: str) -> Dict[str, Any]:
    emotes = load_emotes()
    clean_cmd = (cmd or "").strip()
    if clean_cmd and not clean_cmd.startswith("/"):
        clean_cmd = "/" + clean_cmd
    item = {
        "id": f"em_{str(uuid.uuid4())[:8]}",
        "label": (label or clean_cmd.lstrip("/").title()).strip()[:24],
        "cmd": clean_cmd[:32],
        "fav": True,
    }
    emotes.insert(0, item)
    save_emotes(emotes)
    return item


def delete_emote(emote_id: str) -> List[Dict[str, Any]]:
    emotes = [e for e in load_emotes() if e.get("id") != emote_id]
    return save_emotes(emotes)


# --- User Profiles (Save, Switch, Rename, Delete, Export & Import) ---

def _snapshot_current_profile(profile_id: str, name: str) -> Dict[str, Any]:
    cur_settings = load_settings()
    return {
        "id": profile_id,
        "name": (name or "My Profile").strip()[:36],
        "updated_at": int(time.time()),
        "settings": {k: cur_settings.get(k, DEFAULT_SETTINGS.get(k)) for k in PROFILE_SETTINGS_KEYS},
        "custom_buttons": load_custom_buttons(),
        "emotes": load_emotes(),
    }


def _write_profiles(profiles: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    PROFILES_FILE.write_text(json.dumps(profiles, indent=2), encoding="utf-8")
    return profiles


def load_profiles() -> List[Dict[str, Any]]:
    if PROFILES_FILE.exists():
        try:
            data = json.loads(PROFILES_FILE.read_text(encoding="utf-8"))
            if isinstance(data, list) and data:
                migrated = False
                for p in data:
                    if isinstance(p, dict) and isinstance(p.get("settings"), dict):
                        if _migrate_combat_macro(p["settings"].get("mode_macros")):
                            migrated = True
                if migrated:
                    try:
                        _write_profiles(data)
                    except OSError:
                        pass
                return data
        except (OSError, json.JSONDecodeError):
            pass
    default_prof = _snapshot_current_profile("default", "Default Pilot")
    return _write_profiles([default_prof])


def save_current_to_profile(name: str, profile_id: str = "") -> Dict[str, Any]:
    profiles = load_profiles()
    pid = (profile_id or "").strip()
    if pid:
        for i, p in enumerate(profiles):
            if p.get("id") == pid:
                updated = _snapshot_current_profile(pid, name or p.get("name", "Profile"))
                profiles[i] = updated
                _write_profiles(profiles)
                save_settings({"active_profile": pid})
                return {"ok": True, "profile": updated, "profiles": profiles}
    new_id = f"prof_{str(uuid.uuid4())[:8]}"
    created = _snapshot_current_profile(new_id, name or f"Profile {len(profiles) + 1}")
    profiles.append(created)
    _write_profiles(profiles)
    save_settings({"active_profile": new_id})
    return {"ok": True, "profile": created, "profiles": profiles}


def activate_profile(profile_id: str) -> Dict[str, Any]:
    profiles = load_profiles()
    target = next((p for p in profiles if p.get("id") == profile_id), None)
    if not target:
        return {"ok": False, "error": "Profile not found"}

    prof_settings = target.get("settings") or {}
    _migrate_combat_macro(prof_settings.get("mode_macros"))
    updates: Dict[str, Any] = {"active_profile": target["id"]}
    for k in PROFILE_SETTINGS_KEYS:
        if k in prof_settings:
            updates[k] = prof_settings[k]
    applied_settings = save_settings(updates)

    if isinstance(target.get("custom_buttons"), list):
        save_custom_buttons(target["custom_buttons"])
    if isinstance(target.get("emotes"), list) and target["emotes"]:
        save_emotes(target["emotes"])

    return {
        "ok": True,
        "profile": target,
        "profiles": profiles,
        "settings": applied_settings,
    }


def rename_profile(profile_id: str, new_name: str) -> Dict[str, Any]:
    profiles = load_profiles()
    clean = (new_name or "").strip()[:36]
    if not clean:
        return {"ok": False, "error": "Enter a profile name"}
    for p in profiles:
        if p.get("id") == profile_id:
            p["name"] = clean
            p["updated_at"] = int(time.time())
            _write_profiles(profiles)
            return {"ok": True, "profile": p, "profiles": profiles}
    return {"ok": False, "error": "Profile not found"}


def delete_profile(profile_id: str) -> Dict[str, Any]:
    profiles = load_profiles()
    if len(profiles) <= 1:
        return {"ok": False, "error": "You must keep at least 1 profile"}
    remaining = [p for p in profiles if p.get("id") != profile_id]
    if len(remaining) == len(profiles):
        return {"ok": False, "error": "Profile not found"}
    _write_profiles(remaining)
    cur = load_settings()
    if cur.get("active_profile") == profile_id:
        save_settings({"active_profile": remaining[0]["id"]})
    return {"ok": True, "profiles": remaining}


def import_profile(raw_profile: Dict[str, Any], activate: bool = True) -> Dict[str, Any]:
    if not isinstance(raw_profile, dict):
        return {"ok": False, "error": "Invalid profile JSON"}
    profiles = load_profiles()
    new_id = f"prof_{str(uuid.uuid4())[:8]}"
    raw_settings = raw_profile.get("settings") if isinstance(raw_profile.get("settings"), dict) else {}
    safe_settings = {}
    for k in PROFILE_SETTINGS_KEYS:
        if k in raw_settings:
            safe_settings[k] = raw_settings[k]
    safe_buttons = raw_profile.get("custom_buttons") if isinstance(raw_profile.get("custom_buttons"), list) else []
    safe_emotes = raw_profile.get("emotes") if isinstance(raw_profile.get("emotes"), list) and raw_profile.get("emotes") else [dict(e) for e in DEFAULT_EMOTES]
    imported = {
        "id": new_id,
        "name": str(raw_profile.get("name") or "Imported Profile").strip()[:36],
        "updated_at": int(time.time()),
        "settings": safe_settings,
        "custom_buttons": safe_buttons[:80],
        "emotes": safe_emotes[:80],
    }
    profiles.append(imported)
    _write_profiles(profiles)
    if activate:
        res = activate_profile(new_id)
        return {**res, "imported": imported}
    return {"ok": True, "profile": imported, "profiles": profiles}


# --- Cargo / Trade Runs, Waypoints & Soundboard Persistence ---

def load_cargo_runs() -> List[Dict[str, Any]]:
    if not CARGO_FILE.exists():
        return []
    try:
        data = json.loads(CARGO_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except (OSError, json.JSONDecodeError):
        return []


def add_cargo_run(commodity: str, scu: float, buy_price: float, sell_price: float, route: str = "") -> Dict[str, Any]:
    runs = load_cargo_runs()
    cost = round(scu * buy_price, 2)
    revenue = round(scu * sell_price, 2)
    profit = round(revenue - cost, 2)
    item = {
        "id": f"cg_{str(uuid.uuid4())[:8]}",
        "commodity": (commodity or "Cargo").strip()[:40],
        "scu": round(float(scu), 2),
        "buy_price": round(float(buy_price), 2),
        "sell_price": round(float(sell_price), 2),
        "route": (route or "").strip()[:60],
        "cost": cost,
        "revenue": revenue,
        "profit": profit,
        "created_at": int(time.time()),
    }
    runs.insert(0, item)
    CARGO_FILE.write_text(json.dumps(runs[:100], indent=2), encoding="utf-8")
    return item


def delete_cargo_run(run_id: str) -> List[Dict[str, Any]]:
    runs = [r for r in load_cargo_runs() if r.get("id") != run_id]
    CARGO_FILE.write_text(json.dumps(runs, indent=2), encoding="utf-8")
    return runs


def load_waypoints() -> List[Dict[str, Any]]:
    if not WAYPOINTS_FILE.exists():
        return []
    try:
        data = json.loads(WAYPOINTS_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, list) else []
    except (OSError, json.JSONDecodeError):
        return []


def add_waypoint(
    title: str,
    kind: str,
    location: str,
    notes: str = "",
    x: float | None = None,
    y: float | None = None,
    z: float | None = None,
    zone: str = "",
) -> Dict[str, Any]:
    items = load_waypoints()
    item: Dict[str, Any] = {
        "id": f"wp_{str(uuid.uuid4())[:8]}",
        "title": (title or "Bookmark").strip()[:48],
        "kind": kind if kind in ("waypoint", "mining", "squad", "medical", "death") else "waypoint",
        "location": (location or "").strip()[:60],
        "notes": (notes or "").strip()[:180],
        "zone": (zone or "").strip()[:48],
        "created_at": int(time.time()),
    }
    if x is not None and y is not None and z is not None:
        item["x"] = round(float(x), 2)
        item["y"] = round(float(y), 2)
        item["z"] = round(float(z), 2)
    items.insert(0, item)
    WAYPOINTS_FILE.write_text(json.dumps(items[:100], indent=2), encoding="utf-8")
    return item


def update_waypoint_notes(wp_id: str, notes: str) -> Dict[str, Any] | None:
    """P2-6: Update user note on an existing saved spot."""
    items = load_waypoints()
    for w in items:
        if w.get("id") == wp_id:
            w["notes"] = str(notes or "").strip()[:160]
            WAYPOINTS_FILE.write_text(json.dumps(items, indent=2), encoding="utf-8")
            return w
    return None


def delete_waypoint(wp_id: str) -> List[Dict[str, Any]]:
    items = [w for w in load_waypoints() if w.get("id") != wp_id]
    WAYPOINTS_FILE.write_text(json.dumps(items, indent=2), encoding="utf-8")
    return items


def upsert_death_marker(
    location: str,
    zone: str = "",
    x: float | None = None,
    y: float | None = None,
    z: float | None = None,
) -> Dict[str, Any]:
    """Keep only the latest Last Known Death marker pinned at index 0 of waypoints."""
    items = [w for w in load_waypoints() if w.get("kind") != "death"]
    has_xyz = x is not None and y is not None and z is not None
    item: Dict[str, Any] = {
        "id": "wp_last_death",
        "title": "Last Known Death",
        "kind": "death",
        "location": (location or zone or "Unknown Location").strip()[:60],
        "zone": (zone or "").strip()[:48],
        "accuracy": "exact spot" if has_xyz else "named place only",
        "notes": "Auto-saved on death/incapacitation",
        "created_at": int(time.time()),
    }
    if has_xyz:
        item["x"] = round(float(x), 2)
        item["y"] = round(float(y), 2)
        item["z"] = round(float(z), 2)
    items.insert(0, item)
    WAYPOINTS_FILE.write_text(json.dumps(items[:80], indent=2), encoding="utf-8")
    return item


def load_sounds() -> List[Dict[str, Any]]:
    if not SOUNDS_FILE.exists():
        return []
    try:
        data = json.loads(SOUNDS_FILE.read_text(encoding="utf-8"))
        if not isinstance(data, list):
            return []
        return [s for s in data if (SOUNDS_DIR / str(s.get("filename", ""))).is_file()]
    except (OSError, json.JSONDecodeError):
        return []


def save_sound_clip(label: str, orig_filename: str, raw_bytes: bytes) -> Dict[str, Any]:
    ext = Path(orig_filename or "clip.mp3").suffix.lower()
    if ext not in (".mp3", ".wav", ".ogg", ".m4a", ".webm"):
        return {"ok": False, "error": "Supported audio formats: .mp3, .wav, .ogg, .m4a, .webm"}
    if len(raw_bytes) > 10 * 1024 * 1024:
        return {"ok": False, "error": "Audio clip must be under 10 MB"}
    sid = f"snd_{str(uuid.uuid4())[:8]}"
    fname = f"{sid}{ext}"
    (SOUNDS_DIR / fname).write_bytes(raw_bytes)
    sounds = load_sounds()
    item = {
        "id": sid,
        "label": (label or Path(orig_filename).stem).strip()[:28],
        "filename": fname,
        "size_kb": round(len(raw_bytes) / 1024, 1),
    }
    sounds.append(item)
    SOUNDS_FILE.write_text(json.dumps(sounds, indent=2), encoding="utf-8")
    return {"ok": True, "sound": item, "sounds": sounds}


def delete_sound_clip(sound_id: str) -> List[Dict[str, Any]]:
    sounds = load_sounds()
    kept = []
    for s in sounds:
        if s.get("id") == sound_id:
            try:
                (SOUNDS_DIR / str(s.get("filename", ""))).unlink(missing_ok=True)
            except OSError:
                pass
        else:
            kept.append(s)
    SOUNDS_FILE.write_text(json.dumps(kept, indent=2), encoding="utf-8")
    return kept


# --- Blueprints & Contract Rewards (T1-A / T1-B) ---

BLUEPRINTS_USER_FILE = DATA_DIR / "blueprints_user.json"
LOC_BOOKMARKS_FILE = DATA_DIR / "location_bookmarks.json"
CONTRACT_HISTORY_FILE = DATA_DIR / "contract_history.json"
SERVER_DATA_DIR = Path(__file__).resolve().parent / "data"
BLUEPRINTS_DB_FILE = SERVER_DATA_DIR / "blueprints.json"
CONTRACT_REWARDS_DB_FILE = SERVER_DATA_DIR / "contract_rewards.json"
LOCATIONS_DB_FILE = SERVER_DATA_DIR / "locations.json"

DEFAULT_BLUEPRINTS_USER: Dict[str, Any] = {
    "owned": [],
    "hunting": [],
    "gathered": {},
    "reputation": {},
}


def load_blueprints_db() -> Dict[str, Any]:
    if not BLUEPRINTS_DB_FILE.exists():
        return {"schema_version": 1, "patch": "5.0", "factions": [], "blueprints": [], "wikelo_trades": []}
    try:
        data = json.loads(BLUEPRINTS_DB_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {"blueprints": []}
    except (OSError, json.JSONDecodeError):
        return {"blueprints": []}


def load_contract_rewards_db() -> Dict[str, Any]:
    if not CONTRACT_REWARDS_DB_FILE.exists():
        return {"schema_version": 1, "patch": "5.0", "contracts": []}
    try:
        data = json.loads(CONTRACT_REWARDS_DB_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {"contracts": []}
    except (OSError, json.JSONDecodeError):
        return {"contracts": []}


def load_blueprints_user() -> Dict[str, Any]:
    if not BLUEPRINTS_USER_FILE.exists():
        return {
            "owned": [],
            "hunting": [],
            "gathered": {},
            "reputation": {},
        }
    try:
        raw = json.loads(BLUEPRINTS_USER_FILE.read_text(encoding="utf-8"))
        if not isinstance(raw, dict):
            return dict(DEFAULT_BLUEPRINTS_USER)
        return {
            "owned": list(raw.get("owned") or []),
            "hunting": list(raw.get("hunting") or []),
            "gathered": dict(raw.get("gathered") or {}),
            "reputation": dict(raw.get("reputation") or {}),
        }
    except (OSError, json.JSONDecodeError):
        return dict(DEFAULT_BLUEPRINTS_USER)


def save_blueprints_user(patch: Dict[str, Any]) -> Dict[str, Any]:
    cur = load_blueprints_user()
    if "owned" in patch and isinstance(patch["owned"], list):
        cur["owned"] = list(dict.fromkeys(str(x) for x in patch["owned"] if x))
    if "hunting" in patch and isinstance(patch["hunting"], list):
        cur["hunting"] = list(dict.fromkeys(str(x) for x in patch["hunting"] if x))
    if "gathered" in patch and isinstance(patch["gathered"], dict):
        cur["gathered"] = {str(k): list(v) for k, v in patch["gathered"].items() if isinstance(v, list)}
    if "reputation" in patch and isinstance(patch["reputation"], dict):
        cur["reputation"] = {str(k): max(0, min(10, int(v))) for k, v in patch["reputation"].items()}
    BLUEPRINTS_USER_FILE.write_text(json.dumps(cur, indent=2), encoding="utf-8")
    return cur


def set_blueprint_owned(bp_id: str, owned: bool = True) -> Dict[str, Any]:
    cur = load_blueprints_user()
    owned_list = [x for x in cur["owned"] if x != bp_id]
    if owned:
        owned_list.append(bp_id)
    cur["owned"] = owned_list
    BLUEPRINTS_USER_FILE.write_text(json.dumps(cur, indent=2), encoding="utf-8")
    return cur


# --- Location / POI Database & User Bookmarks (P1-1) ---

def load_locations_db() -> Dict[str, Any]:
    if not LOCATIONS_DB_FILE.exists():
        return {"schema_version": 1, "patch": "5.0", "places": []}
    try:
        data = json.loads(LOCATIONS_DB_FILE.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {"places": []}
    except (OSError, json.JSONDecodeError):
        return {"places": []}


def load_location_bookmarks() -> List[str]:
    if not LOC_BOOKMARKS_FILE.exists():
        return []
    try:
        data = json.loads(LOC_BOOKMARKS_FILE.read_text(encoding="utf-8"))
        return [str(x) for x in data if x] if isinstance(data, list) else []
    except (OSError, json.JSONDecodeError):
        return []


def toggle_location_bookmark(loc_id: str) -> List[str]:
    cur = load_location_bookmarks()
    if loc_id in cur:
        cur = [x for x in cur if x != loc_id]
    else:
        cur.append(loc_id)
    LOC_BOOKMARKS_FILE.write_text(json.dumps(cur, indent=2), encoding="utf-8")
    return cur


# --- Persistent Local Contract History (P1-7) ---

def _sanitize_contract_title(title: str) -> str:
    s = str(title or "").strip()
    s = re.sub(r"</?EM\d*>", "", s, flags=re.IGNORECASE)
    s = re.sub(r",\s*Action:.*$", "", s, flags=re.IGNORECASE)
    s = re.sub(r"\[Team_[^\]]*\]?", "", s, flags=re.IGNORECASE)
    s = re.sub(r'[:\s]*"\s*\[\d+\].*$', "", s)
    s = re.sub(r"\s*\[\d+\]\s*$", "", s)
    s = re.sub(r"\s{2,}", " ", s).strip(" :-\"'")
    return (s or "Contract")[:100]


def load_contract_history() -> List[Dict[str, Any]]:
    if not CONTRACT_HISTORY_FILE.exists():
        return []
    try:
        data = json.loads(CONTRACT_HISTORY_FILE.read_text(encoding="utf-8"))
        if not isinstance(data, list):
            return []
    except (OSError, json.JSONDecodeError):
        return []

    cleaned: List[Dict[str, Any]] = []
    dirty = False
    for item in data:
        if not isinstance(item, dict):
            dirty = True
            continue
        raw_t = str(item.get("title") or "")
        new_t = _sanitize_contract_title(raw_t)
        new_s = str(item.get("status") or "UPDATED").strip().upper()[:20]
        item_ts = int(item.get("ts") or 0)
        if new_t != raw_t:
            dirty = True
        # Collapse consecutive duplicates within 90 seconds (HUD toast fade/remove replays)
        if (
            cleaned
            and cleaned[-1].get("title") == new_t
            and cleaned[-1].get("status") == new_s
            and abs(int(cleaned[-1].get("ts") or 0) - item_ts) < 90
        ):
            dirty = True
            continue
        entry = dict(item)
        entry["title"] = new_t
        entry["status"] = new_s
        cleaned.append(entry)

    if dirty:
        try:
            CONTRACT_HISTORY_FILE.write_text(json.dumps(cleaned[:120], indent=2), encoding="utf-8")
        except OSError:
            pass
    return cleaned


def add_contract_history_entry(title: str, status: str, payout: str = "", ts_str: str = "") -> List[Dict[str, Any]]:
    hist = load_contract_history()
    clean_t = _sanitize_contract_title(title)
    clean_s = (status or "UPDATED").strip().upper()[:20]
    # Deduplicate consecutive identical entries within 90s
    now = int(time.time())
    if hist and hist[0].get("title") == clean_t and hist[0].get("status") == clean_s and (now - int(hist[0].get("ts") or 0)) < 90:
        return hist
    hist.insert(0, {
        "id": f"ch_{str(uuid.uuid4())[:8]}",
        "title": clean_t,
        "status": clean_s,
        "payout": (payout or "").strip()[:32],
        "time": ts_str or time.strftime("%H:%M:%S"),
        "ts": now,
    })
    CONTRACT_HISTORY_FILE.write_text(json.dumps(hist[:120], indent=2), encoding="utf-8")
    return hist[:120]
