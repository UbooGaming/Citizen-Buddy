"""
Elgato Stream Deck Auto-Switcher integration for Citizen Buddy.

- Inspects uploaded .streamDeckProfile ZIP archives
- Packages them into %APPDATA%/Elgato/StreamDeck/Plugins/com.citizenbuddy.streamdeck.sdPlugin/
- Connects over WebSocket (/ws/streamdeck) to switch profiles natively via Elgato's
  switchToProfile SDK event whenever you enter/exit a ship or ground vehicle.
"""
from __future__ import annotations

import asyncio
import json
import os
import shutil
import subprocess
import time
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import WebSocket

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data" / "streamdeck"
PROFILES_DIR = DATA_DIR / "profiles"
STATE_FILE = DATA_DIR / "streamdeck_config.json"
PLUGIN_JS_TEMPLATE = ROOT / "server" / "streamdeck" / "plugin.js"
LOGO_PNG = ROOT / "app" / "img" / "logo-256.png"

PLUGIN_UUID = "com.citizenbuddy.streamdeck"

SLOT_PROFILE_NAMES = {
    "flight": "CB_InShip",
    "onfoot": "CB_OnFoot",
    "ground": "CB_Ground",
}

MODEL_PREFIX_TO_DEVICE_TYPE = {
    "20GAA": 0,  # Stream Deck Original
    "20GBA": 0,  # Stream Deck MK.2
    "20GAI": 1,  # Stream Deck Mini
    "20GAT": 2,  # Stream Deck XL
    "20GBF": 5,  # Stream Deck Pedal
    "20GBD": 7,  # Stream Deck +
    "20GBJ": 9,  # Stream Deck Neo
    "Stream Deck Mobile": 3,
}


def _infer_device_type(model: Optional[str]) -> int:
    if not model:
        return 0
    upper = model.upper()
    for prefix, dtype in MODEL_PREFIX_TO_DEVICE_TYPE.items():
        if upper.startswith(prefix.upper()):
            return dtype
    if "XL" in upper:
        return 2
    if "MINI" in upper:
        return 1
    if "PLUS" in upper or "+" in upper:
        return 7
    if "NEO" in upper:
        return 9
    if "PEDAL" in upper:
        return 5
    if "MOBILE" in upper:
        return 3
    return 0


def inspect_profile_zip(path: Path) -> Dict[str, Any]:
    if not path.is_file() or not zipfile.is_zipfile(path):
        return {"valid": False, "error": "Please upload a valid .streamDeckProfile file exported from Elgato Stream Deck."}
    try:
        with zipfile.ZipFile(path, "r") as zf:
            names = zf.namelist()
            cands = [
                n for n in names
                if n.lower().endswith(".sdprofile/manifest.json")
                or (n.count("/") == 1 and n.lower().endswith("manifest.json"))
            ] or [n for n in names if n.lower().endswith("manifest.json")]
            if not cands:
                return {"valid": False, "error": "Profile archive is missing manifest.json."}
            cands.sort(key=lambda s: s.count("/"))
            data = json.loads(zf.read(cands[0]).decode("utf-8", errors="replace"))
            orig_name = str(data.get("Name") or path.stem)
            model = (data.get("Device") or {}).get("Model")
            return {
                "valid": True,
                "original_name": orig_name,
                "detected_model": str(model) if model else "",
                "device_type": _infer_device_type(model),
            }
    except Exception as exc:
        return {"valid": False, "error": f"Could not read profile: {exc}"}


def get_streamdeck_plugins_dir() -> Path:
    appdata = os.environ.get("APPDATA") or str(Path.home() / "AppData" / "Roaming")
    return Path(appdata) / "Elgato" / "StreamDeck" / "Plugins"


def find_streamdeck_exe() -> Optional[Path]:
    for env_key in ("ProgramFiles", "ProgramFiles(x86)"):
        base = os.environ.get(env_key)
        if not base:
            continue
        p = Path(base) / "Elgato" / "StreamDeck" / "StreamDeck.exe"
        if p.is_file():
            return p
    return None


class StreamDeckManager:
    def __init__(self) -> None:
        PROFILES_DIR.mkdir(parents=True, exist_ok=True)
        self._ws: Optional[WebSocket] = None
        self.connected: bool = False
        self.devices: List[Dict[str, Any]] = []
        self.last_switched_profile: Optional[str] = None
        self.last_switch_time: Optional[float] = None
        self._last_auto_mode: Optional[str] = None
        self.config: Dict[str, Any] = self._load_config()

    def _load_config(self) -> Dict[str, Any]:
        default = {
            "auto_switch": True,
            "profiles": {},  # flight | onfoot | ground -> {filename, original_name, device_type, plugin_profile_name}
            "installed_path": "",
            "last_synced": "",
        }
        if STATE_FILE.is_file():
            try:
                saved = json.loads(STATE_FILE.read_text(encoding="utf-8"))
                if isinstance(saved, dict):
                    default.update(saved)
            except Exception:
                pass
        return default

    def _save_config(self) -> None:
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        STATE_FILE.write_text(json.dumps(self.config, indent=2), encoding="utf-8")

    def set_auto_switch(self, enabled: bool) -> Dict[str, Any]:
        self.config["auto_switch"] = bool(enabled)
        self._save_config()
        return {"ok": True, "auto_switch": self.config["auto_switch"]}

    def save_uploaded_profile(self, slot: str, filename: str, raw_bytes: bytes) -> Dict[str, Any]:
        if slot not in SLOT_PROFILE_NAMES:
            return {"ok": False, "error": f"Unknown slot: {slot}"}
        PROFILES_DIR.mkdir(parents=True, exist_ok=True)
        dest = PROFILES_DIR / f"{slot}.streamDeckProfile"
        dest.write_bytes(raw_bytes)
        info = inspect_profile_zip(dest)
        if not info.get("valid"):
            try:
                dest.unlink()
            except OSError:
                pass
            return {"ok": False, "error": info.get("error", "Invalid profile")}

        self.config.setdefault("profiles", {})[slot] = {
            "filename": dest.name,
            "original_name": info["original_name"],
            "detected_model": info["detected_model"],
            "device_type": info["device_type"],
            "plugin_profile_name": SLOT_PROFILE_NAMES[slot],
        }
        self._save_config()
        return {"ok": True, "slot": slot, "profile": self.config["profiles"][slot]}

    def build_and_install_plugin(self) -> Dict[str, Any]:
        plugins_dir = get_streamdeck_plugins_dir()
        plugin_dir = plugins_dir / f"{PLUGIN_UUID}.sdPlugin"
        bin_dir = plugin_dir / "bin"
        imgs_dir = plugin_dir / "imgs"
        bin_dir.mkdir(parents=True, exist_ok=True)
        imgs_dir.mkdir(parents=True, exist_ok=True)

        shutil.copy2(PLUGIN_JS_TEMPLATE, bin_dir / "plugin.js")

        # Reuse Citizen Buddy's crisp PNG logo for all required Elgato icon slots
        if LOGO_PNG.is_file():
            for name in ("plugin.png", "plugin@2x.png", "category.png", "category@2x.png", "action.png", "action@2x.png", "key.png", "key@2x.png"):
                shutil.copy2(LOGO_PNG, imgs_dir / name)

        manifest_profiles: List[Dict[str, Any]] = []
        bundled: List[str] = []
        for slot in ("flight", "onfoot", "ground"):
            entry = (self.config.get("profiles") or {}).get(slot)
            if not entry:
                continue
            src = PROFILES_DIR / entry["filename"]
            if not src.is_file():
                continue
            pname = entry.get("plugin_profile_name") or SLOT_PROFILE_NAMES[slot]
            shutil.copy2(src, plugin_dir / f"{pname}.streamDeckProfile")
            manifest_profiles.append(
                {
                    "Name": pname,
                    "DeviceType": int(entry.get("device_type", 0)),
                    "Readonly": True,
                    "DontAutoSwitchWhenInstalled": True,
                    "AutoInstall": True,
                }
            )
            bundled.append(f"{slot} ({entry.get('original_name', pname)})")

        manifest: Dict[str, Any] = {
            "$schema": "https://schemas.elgato.com/streamdeck/plugins/manifest.json",
            "UUID": PLUGIN_UUID,
            "Name": "Citizen Buddy Stream Deck",
            "Version": "1.0.0.0",
            "Author": "Citizen Buddy",
            "Description": "Automatically switches Elgato Stream Deck profiles between In Ship, On Foot, and Ground Vehicle.",
            "Category": "Citizen Buddy",
            "CategoryIcon": "imgs/category",
            "Icon": "imgs/plugin",
            "CodePath": "bin/plugin.js",
            "Nodejs": {"Version": "20", "Debug": "disabled"},
            "SDKVersion": 2,
            "Software": {"MinimumVersion": "6.5"},
            "OS": [{"Platform": "windows", "MinimumVersion": "10"}],
            "Actions": [
                {
                    "UUID": f"{PLUGIN_UUID}.status",
                    "Name": "Citizen Buddy Link",
                    "Icon": "imgs/action",
                    "Tooltip": "Managed automatically by Citizen Buddy",
                    "States": [{"Image": "imgs/key", "TitleAlignment": "bottom"}],
                    "Controllers": ["Keypad"],
                }
            ],
        }
        if manifest_profiles:
            manifest["Profiles"] = manifest_profiles

        (plugin_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
        now_iso = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
        self.config["installed_path"] = str(plugin_dir)
        self.config["last_synced"] = now_iso
        self._save_config()

        return {
            "ok": True,
            "installed_path": str(plugin_dir),
            "bundled": bundled,
            "message": f"Installed Stream Deck plugin with {len(bundled)} profile(s). Click Restart Stream Deck to apply!",
        }

    def restart_stream_deck(self) -> Dict[str, Any]:
        exe = find_streamdeck_exe()
        if not exe:
            return {"ok": False, "error": "Elgato Stream Deck was not found on this PC. Please restart it manually."}
        try:
            subprocess.run(["taskkill", "/F", "/IM", "StreamDeck.exe"], capture_output=True, check=False)
            time.sleep(1.2)
            subprocess.Popen(
                [str(exe)],
                creationflags=getattr(subprocess, "DETACHED_PROCESS", 0) | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0),
            )
            return {"ok": True, "message": "Elgato Stream Deck restarted — wait ~3 seconds for it to reconnect."}
        except Exception as exc:
            return {"ok": False, "error": f"Failed to restart Stream Deck: {exc}"}

    async def handle_plugin_socket(self, ws: WebSocket) -> None:
        await ws.accept()
        self._ws = ws
        self.connected = True
        try:
            while True:
                data = await ws.receive_json()
                msg_type = data.get("type")
                if msg_type in ("hello", "devices"):
                    devs = data.get("devices")
                    if isinstance(devs, list):
                        self.devices = devs
                elif msg_type == "switched":
                    self.last_switched_profile = data.get("profile")
                    self.last_switch_time = time.time()
        except Exception:
            pass
        finally:
            if self._ws is ws:
                self._ws = None
                self.connected = False
                self.devices = []

    async def switch_slot(self, slot: str) -> Dict[str, Any]:
        profiles = self.config.get("profiles") or {}
        entry = profiles.get(slot)
        # Ground falls back to flight if user didn't upload a separate Ground profile
        if not entry and slot == "ground":
            entry = profiles.get("flight")
        if not entry:
            return {"ok": False, "error": f"No Stream Deck profile uploaded for '{slot}' yet."}
        if not self._ws or not self.connected:
            return {"ok": False, "error": "Elgato Stream Deck plugin is not connected yet. Install & Restart Stream Deck first."}
        try:
            await self._ws.send_json(
                {
                    "type": "switchProfile",
                    "profile": entry["plugin_profile_name"],
                    "deviceType": entry.get("device_type", 0),
                }
            )
            return {"ok": True, "profile": entry["original_name"], "message": f"Switched Stream Deck to {entry['original_name']}"}
        except Exception as exc:
            return {"ok": False, "error": str(exc)}

    async def maybe_auto_switch(self, context_mode: str) -> None:
        if not self.config.get("auto_switch", True) or not self.connected:
            return
        if context_mode == self._last_auto_mode:
            return
        self._last_auto_mode = context_mode
        await self.switch_slot(context_mode)

    def snapshot(self) -> Dict[str, Any]:
        return {
            "connected": self.connected,
            "streamdeck_installed": find_streamdeck_exe() is not None,
            "devices": list(self.devices),
            "auto_switch": bool(self.config.get("auto_switch", True)),
            "profiles": self.config.get("profiles") or {},
            "last_synced": self.config.get("last_synced") or "",
            "last_switched_profile": self.last_switched_profile,
        }
