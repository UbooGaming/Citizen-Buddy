"""
Local JSON persistence for Citizen Buddy settings, refinery orders,
and custom cockpit presets.
"""
from __future__ import annotations

import json
import time
import uuid
from pathlib import Path
from typing import Any, Dict, List

DATA_DIR = Path(__file__).resolve().parent.parent / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)

SETTINGS_FILE = DATA_DIR / "settings.json"
REFINERY_FILE = DATA_DIR / "refinery_orders.json"

DEFAULT_SETTINGS: Dict[str, Any] = {
    "theme": "aegis",           # aegis | rsi | drake | anvil | crusader
    "layout": "auto",           # auto | desktop | ultrawide | tablet | compact
    "auto_switch": True,        # Auto-switch Flight / On-Foot / Ground tab
    "cockpit_lock": False,      # Lock MFD buttons against accidental taps
    "grpc_address": "127.0.0.1:2942",
    "extra_sc_roots": [],
    "active_channel_path": "",
    "demo_mode_override": "auto",  # auto | force_demo | live_only
    "sound_alerts": True,
    "show_lan_qr": True,
    "mining_auto_update": True,
}


def load_settings() -> Dict[str, Any]:
    merged = dict(DEFAULT_SETTINGS)
    if SETTINGS_FILE.exists():
        try:
            saved = json.loads(SETTINGS_FILE.read_text(encoding="utf-8"))
            if isinstance(saved, dict):
                merged.update(saved)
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


def delete_refinery_order(order_id: str) -> List[Dict[str, Any]]:
    orders = [o for o in load_refinery_orders() if o.get("id") != order_id]
    return save_refinery_orders(orders)
