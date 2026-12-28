"""
Citizen Buddy — Star Citizen Keybind Mapper & Safe Backup Manager.

Reads & edits Star Citizen's real `actionmaps.xml` (keyboard, mouse,
joystick/HOTAS/HOSAS, gamepad), detects connected stick instances from XML,
and enforces automatic timestamped backups before every write, restore,
import, or LIVE <-> PTU/EPTU copy.
"""
from __future__ import annotations

import os
import re
import shutil
import xml.etree.ElementTree as ET
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple


# Comprehensive Star Citizen 4.x / 5.0 core action catalog
# (map, action, label, category, default_kb)
SC_ACTION_CATALOG: List[Tuple[str, str, str, str, str]] = [
    # --- FLIGHT ---
    ("seat_general", "v_toggle_all_doorlocks", "Lock / Unlock Doors", "flight", "ralt+l"),
    ("seat_general", "v_toggle_all_doors", "Open / Close All Doors", "flight", "ralt+k"),
    ("spaceship_general", "v_flightready", "Flight Ready", "flight", "r"),
    ("spaceship_general", "v_lights", "Exterior Lights", "flight", "l"),
    ("spaceship_general", "v_self_destruct", "Self Destruct", "flight", "backspace"),
    ("spaceship_general", "v_eject", "Eject", "flight", "ralt+y"),
    ("spaceship_general", "v_exit", "Exit Seat", "flight", "y"),
    ("spaceship_movement", "v_strafe_forward", "Strafe Forward", "flight", "w"),
    ("spaceship_movement", "v_strafe_back", "Strafe Backward", "flight", "s"),
    ("spaceship_movement", "v_strafe_left", "Strafe Left", "flight", "a"),
    ("spaceship_movement", "v_strafe_right", "Strafe Right", "flight", "d"),
    ("spaceship_movement", "v_strafe_up", "Strafe Up", "flight", "space"),
    ("spaceship_movement", "v_strafe_down", "Strafe Down", "flight", "lctrl"),
    ("spaceship_movement", "v_roll_left", "Roll Left", "flight", "q"),
    ("spaceship_movement", "v_roll_right", "Roll Right", "flight", "e"),
    ("spaceship_movement", "v_afterburner", "Boost / Afterburner", "flight", "lshift"),
    ("spaceship_movement", "v_space_brake", "Spacebrake", "flight", "x"),
    ("spaceship_movement", "v_ifcs_toggle_vector_decoupling", "Coupled / Decoupled", "flight", "c"),
    ("spaceship_movement", "v_ifcs_toggle_cruise_control", "Cruise Control", "flight", "lalt+c"),
    ("spaceship_movement", "v_ifcs_toggle_speed_limiter", "Speed Limiter Toggle", "flight", ""),
    ("spaceship_movement", "v_ifcs_toggle_gforce_safety", "G-Safe Toggle", "flight", "lalt+g"),
    ("spaceship_movement", "v_ifcs_toggle_esp", "ESP Toggle", "flight", ""),
    ("spaceship_movement", "v_ifcs_toggle_gravity_compensation", "Gravity Assist Toggle", "flight", "lalt+v"),
    ("spaceship_movement", "v_toggle_landing_system", "Landing Gear", "flight", "n"),
    ("spaceship_movement", "v_autoland", "Auto-Land (Hold)", "flight", "n"),
    ("spaceship_movement", "v_toggle_vtol", "VTOL Toggle", "flight", "k"),
    ("spaceship_movement", "v_atc_loading_area_request", "Request Landing (ATC)", "flight", "lalt+n"),
    ("spaceship_movement", "v_master_mode_cycle", "Master Modes (SCM / NAV)", "flight", "b"),
    ("spaceship_movement", "v_master_mode_set_scm", "Set SCM Mode", "flight", ""),
    ("spaceship_movement", "v_master_mode_set_nav", "Set NAV Mode", "flight", ""),
    ("spaceship_quantum", "v_toggle_qdrive_engagement", "Engage Quantum Drive", "flight", "b"),
    ("spaceship_quantum", "v_quantum_mode_cycle", "Cycle Quantum / NAV Sub-Mode", "flight", ""),
    ("spaceship_movement", "v_ifcs_speed_limiter_reset_scm", "Reset Speed Limiter (SCM)", "flight", ""),

    # --- WEAPONS & TARGETING ---
    ("spaceship_weapons", "v_attack_group1", "Fire Weapon Group 1", "weapons", ""),
    ("spaceship_weapons", "v_attack_group2", "Fire Weapon Group 2", "weapons", ""),
    ("spaceship_weapons", "v_weapon_gimbal_mode_cycle_all", "Gimbal Mode Cycle", "weapons", "g"),
    ("spaceship_weapons", "v_weapon_pip_toggle_lead_lag", "Lead / Lag Pips", "weapons", "lalt+t"),
    ("spaceship_weapons", "v_weapon_staggered_fire_toggle", "Staggered Fire Toggle", "weapons", ""),
    ("spaceship_weapons", "v_weapon_precision_lines_toggle", "Precision Lines Toggle", "weapons", "lalt+p"),
    ("spaceship_missiles", "v_weapon_toggle_launch_missile", "Fire Missile", "weapons", ""),
    ("spaceship_missiles", "v_weapon_cycle_missile_fwd", "Cycle Missile Type", "weapons", "g"),
    ("spaceship_missiles", "v_weapon_increase_max_missiles", "Increase Missile Salvo", "weapons", "g"),
    ("spaceship_targeting", "v_target_lock_selected", "Lock Target Under Reticle", "weapons", "t"),
    ("spaceship_targeting", "v_target_unlock_selected", "Unlock Target", "weapons", "lalt+t"),
    ("spaceship_targeting", "v_target_cycle_hostile_fwd", "Cycle Hostiles", "weapons", "5"),
    ("spaceship_targeting", "v_target_cycle_attacker_fwd", "Cycle Attackers", "weapons", "4"),
    ("spaceship_targeting", "v_target_cycle_friendly_fwd", "Cycle Friendlies", "weapons", "6"),
    ("spaceship_targeting", "v_target_cycle_all_fwd", "Cycle All Targets", "weapons", "7"),
    ("spaceship_targeting", "v_target_pin_selected_1", "Pin Target 1", "weapons", "1"),
    ("spaceship_targeting", "v_target_pin_selected_2", "Pin Target 2", "weapons", "2"),
    ("spaceship_targeting", "v_target_pin_selected_3", "Pin Target 3", "weapons", "3"),
    ("spaceship_targeting", "v_target_cycle_subitem_fwd", "Sub-Target Next Component", "weapons", "r"),
    ("spaceship_targeting", "v_target_cycle_subitem_reset", "Sub-Target Reset", "weapons", "lalt+r"),
    ("spaceship_defensive", "v_weapon_countermeasure_decoy_launch", "Launch Decoy (Flare)", "weapons", "h"),
    ("spaceship_defensive", "v_weapon_countermeasure_noise_launch", "Launch Noise (Chaff)", "weapons", "j"),
    ("spaceship_radar", "v_invoke_ping", "Ping Radar", "weapons", "tab"),
    ("spaceship_scanning", "v_toggle_scan_mode", "Toggle Scan Mode", "weapons", "v"),

    # --- POWER & SHIELDS ---
    ("spaceship_power", "v_power_toggle", "Power On / Off", "power", "u"),
    ("spaceship_power", "v_power_toggle_thrusters", "Engines On / Off", "power", "i"),
    ("spaceship_power", "v_power_toggle_shields", "Shields On / Off", "power", "o"),
    ("spaceship_power", "v_power_toggle_weapons", "Weapons On / Off", "power", "p"),
    ("spaceship_power", "v_power_set_weapons", "Power Preset: Weapons", "power", "f5"),
    ("spaceship_power", "v_power_set_thrusters", "Power Preset: Engines", "power", "f6"),
    ("spaceship_power", "v_power_set_shields", "Power Preset: Shields", "power", "f7"),
    ("spaceship_power", "v_power_reset_assignments", "Power Preset: Balanced", "power", "f8"),
    ("spaceship_defensive", "v_shield_raise_level_forward", "Shields → Front", "power", "num8"),
    ("spaceship_defensive", "v_shield_raise_level_back", "Shields → Back", "power", "num2"),
    ("spaceship_defensive", "v_shield_raise_level_left", "Shields → Left", "power", "num4"),
    ("spaceship_defensive", "v_shield_raise_level_right", "Shields → Right", "power", "num6"),
    ("spaceship_defensive", "v_shield_raise_level_top", "Shields → Top", "power", "num7"),
    ("spaceship_defensive", "v_shield_raise_level_bottom", "Shields → Bottom", "power", "num9"),
    ("spaceship_defensive", "v_shield_reset_level", "Shields Balance Reset", "power", "num5"),

    # --- TURRET ---
    ("turret_movement", "turret_gyromode", "Turret Gyro Stabilizer", "turret", "g"),
    ("turret_movement", "turret_recenter", "Turret Recenter", "turret", "c"),
    ("turret_movement", "turret_toggle_mouse_mode", "Turret Relative / VJoy Mode", "turret", "q"),
    ("turret_movement", "turret_limiter_toggle", "Turret Speed Limiter", "turret", "e"),
    ("turret_movement", "turret_esp_toggle", "Turret ESP Toggle", "turret", "lalt+o"),
    ("turret_advanced", "turret_change_firemode", "Turret Staggered Fire", "turret", ""),

    # --- MINING & SALVAGE ---
    ("spaceship_mining", "v_toggle_mining_mode", "Toggle Mining Mode", "mining", "m"),
    ("spaceship_mining", "v_mining_toggle_laser", "Toggle Mining Laser", "mining", ""),
    ("spaceship_mining", "v_mining_toggle_mode", "Switch Fracture / Extraction", "mining", ""),
    ("spaceship_mining", "v_mining_use_consumable1", "Mining Module 1", "mining", "lalt+1"),
    ("spaceship_mining", "v_mining_use_consumable2", "Mining Module 2", "mining", "lalt+2"),
    ("spaceship_mining", "v_mining_use_consumable3", "Mining Module 3", "mining", "lalt+3"),
    ("spaceship_salvage", "v_toggle_salvage_mode", "Toggle Salvage Mode", "mining", "m"),
    ("spaceship_salvage", "v_salvage_toggle_gimbal_mode", "Salvage Gimbal Mode", "mining", "g"),
    ("spaceship_salvage", "v_salvage_cycle_modifiers_structural", "Salvage Fracture / Disintegrate", "mining", "lalt+w"),

    # --- ON FOOT ---
    ("on_foot", "moveforward", "Move Forward", "onfoot", "w"),
    ("on_foot", "moveback", "Move Backward", "onfoot", "s"),
    ("on_foot", "moveleft", "Strafe Left", "onfoot", "a"),
    ("on_foot", "moveright", "Strafe Right", "onfoot", "d"),
    ("on_foot", "sprint", "Sprint", "onfoot", "lshift"),
    ("on_foot", "crouch", "Crouch", "onfoot", "lctrl"),
    ("on_foot", "prone", "Prone", "onfoot", "x"),
    ("on_foot", "jump", "Jump", "onfoot", "space"),
    ("on_foot", "interact", "Interact (Inner Thought)", "onfoot", "f"),
    ("on_foot", "reload", "Reload Weapon", "onfoot", "r"),
    ("on_foot", "holster", "Holster Weapon", "onfoot", "r"),
    ("on_foot", "consume_medpen", "Use MedPen", "onfoot", "c"),
    ("on_foot", "flashlight", "Helmet Flashlight", "onfoot", "t"),
    ("on_foot", "toggle_equip_helmet", "Equip / Remove Helmet", "onfoot", "lalt+h"),
    ("on_foot", "inventory", "Open Inventory", "onfoot", "i"),
    ("default", "mobiglas", "Open mobiGlas", "onfoot", "f1"),
    ("default", "starmap", "Open Starmap", "onfoot", "f2"),
    ("default", "toggle_chat", "Toggle Chat HUD", "onfoot", "f12"),
    ("default", "voip_pushtotalk", "Proximity VOIP Push-to-Talk", "onfoot", "num+"),

    # --- CAMERA & HUD ---
    ("spaceship_view", "v_view_cycle_fwd", "3rd Person Camera (F4)", "camera", "f4"),
    ("spaceship_view", "v_view_freelook_mode", "Freelook (Hold)", "camera", "z"),
    ("spaceship_view", "v_view_dynamic_zoom_abs", "Zoom In / Out", "camera", ""),
    ("spaceship_hud", "v_hud_toggle_advanced_scm", "Advanced HUD (SCM)", "camera", "ralt+h"),
    ("spaceship_hud", "v_hud_toggle_advanced_nav", "Advanced HUD (NAV)", "camera", ""),
    ("default", "screenshot", "In-Game Screenshot", "camera", "prtsc"),
]

# Quick lookup: (map, action) -> tuple, plus action-only fallback
_CATALOG_BY_PAIR = {(m, a): row for row in SC_ACTION_CATALOG for (m, a, _, _, _) in [row]}
_CATALOG_BY_ACTION = {a: row for row in SC_ACTION_CATALOG for (_, a, _, _, _) in [row]}

# Map SC actionmap prefixes to categories for unknown custom XML actions
_MAP_CATEGORY_HINTS = [
    ("mining", "mining"),
    ("salvage", "mining"),
    ("turret", "turret"),
    ("weapon", "weapons"),
    ("missile", "weapons"),
    ("target", "weapons"),
    ("radar", "weapons"),
    ("scan", "weapons"),
    ("power", "power"),
    ("defensive", "power"),
    ("shield", "power"),
    ("view", "camera"),
    ("camera", "camera"),
    ("hud", "camera"),
    ("on_foot", "onfoot"),
    ("player", "onfoot"),
    ("eva", "onfoot"),
    ("prone", "onfoot"),
    ("spaceship", "flight"),
    ("vehicle", "flight"),
    ("seat", "flight"),
]


def _guess_category(actionmap: str, action: str) -> str:
    low = f"{actionmap}_{action}".lower()
    for hint, cat in _MAP_CATEGORY_HINTS:
        if hint in low:
            return cat
    return "flight"


def _prettify_action(action: str) -> str:
    s = re.sub(r"^(v_|pc_|turret_)", "", action)
    return s.replace("_", " ").strip().title() or action


def _sc_kb_to_norm(sc_input: str) -> str:
    """Convert SC XML `kb1_ralt+k` / `kb1_np_8` into normalized `ralt+k` / `num8`."""
    raw = (sc_input or "").strip().lower()
    if raw.startswith("kb1_"):
        raw = raw[4:]
    if not raw or raw in (" ", "unbound"):
        return ""
    parts = [p.strip() for p in raw.split("+") if p.strip()]
    out: List[str] = []
    for p in parts:
        p = {
            "lalt": "lalt", "ralt": "ralt",
            "lctrl": "lctrl", "rctrl": "rctrl",
            "lshift": "lshift", "rshift": "rshift",
            "np_0": "num0", "np_1": "num1", "np_2": "num2", "np_3": "num3",
            "np_4": "num4", "np_5": "num5", "np_6": "num6", "np_7": "num7",
            "np_8": "num8", "np_9": "num9",
            "np_multiply": "num*", "np_subtract": "num-", "np_add": "num+", "np_divide": "num/",
            "pgup": "pgup", "pgdn": "pgdn",
            "lbracket": "[", "rbracket": "]",
            "semicolon": ";", "apostrophe": "'", "grave": "`",
            "comma": ",", "period": ".", "slash": "/", "backslash": "\\",
            "minus": "-", "equals": "=", "return": "enter", "escape": "esc",
            "print": "prtsc", "sysrq": "prtsc",
        }.get(p, p)
        out.append(p)
    return "+".join(out)


def _norm_kb_to_sc(norm: str) -> str:
    """Convert normalized `ralt+k` / `num8` back to SC XML `kb1_ralt+k` / `kb1_np_8`."""
    raw = (norm or "").strip().lower()
    if not raw:
        return "kb1_ "
    parts = [p.strip() for p in raw.split("+") if p.strip()]
    out: List[str] = []
    for p in parts:
        p = {
            "alt": "lalt", "ctrl": "lctrl", "shift": "lshift",
            "num0": "np_0", "num1": "np_1", "num2": "np_2", "num3": "np_3",
            "num4": "np_4", "num5": "np_5", "num6": "np_6", "num7": "np_7",
            "num8": "np_8", "num9": "np_9",
            "num*": "np_multiply", "num-": "np_subtract", "num+": "np_add", "num/": "np_divide",
            "[": "lbracket", "]": "rbracket",
            ";": "semicolon", "'": "apostrophe", "`": "grave",
            ",": "comma", ".": "period", "/": "slash", "\\": "backslash",
            "-": "minus", "=": "equals", "enter": "return", "esc": "escape",
            "prtsc": "print",
        }.get(p, p)
        out.append(p)
    return "kb1_" + "+".join(out)


def get_actionmaps_path(install_path: str) -> Path:
    return Path(install_path) / "user" / "client" / "0" / "Profiles" / "default" / "actionmaps.xml"


def get_attributes_path(install_path: str) -> Path:
    return Path(install_path) / "user" / "client" / "0" / "Profiles" / "default" / "attributes.xml"


class KeybindMapper:
    """Manages Star Citizen actionmaps.xml inspection, editing, and safe backups."""

    def __init__(self, data_dir: Path) -> None:
        self.data_dir = Path(data_dir)
        self.backups_dir = self.data_dir / "keybind_backups"
        self.backups_dir.mkdir(parents=True, exist_ok=True)

    # ── Reading ──────────────────────────────────────────────────────────

    def read_channel(self, install_path: str, channel: str = "LIVE") -> Dict[str, Any]:
        xml_path = get_actionmaps_path(install_path)
        devices: List[Dict[str, Any]] = []
        custom_binds: Dict[Tuple[str, str], Dict[str, str]] = {}
        axis_inverts: Dict[str, Dict[str, bool]] = {}
        raw_rebind_count = 0

        if xml_path.exists():
            try:
                tree = ET.parse(xml_path)
                root = tree.getroot()
                # Detect configured joysticks / gamepads from <options type="joystick" ...>
                for opt in root.findall(".//options"):
                    otype = (opt.attrib.get("type") or "").lower()
                    if otype in ("joystick", "gamepad"):
                        inst = opt.attrib.get("instance") or "1"
                        prod = opt.attrib.get("Product") or opt.attrib.get("product") or f"{otype.title()} {inst}"
                        # Strip trailing GUID like " {0123-4567...}"
                        clean_name = re.sub(r"\s*\{[0-9A-Fa-f\-]+\}\s*$", "", prod).strip()
                        prefix = f"{'js' if otype == 'joystick' else 'gp'}{inst}"
                        devices.append({
                            "type": otype,
                            "instance": int(inst) if str(inst).isdigit() else 1,
                            "prefix": prefix,
                            "name": clean_name or f"Joystick {inst}",
                            "raw_product": prod,
                        })
                        for child in opt.iter():
                            inv_attr = str(child.attrib.get("invert", "")).strip().lower()
                            if inv_attr in ("1", "true"):
                                axis_inverts.setdefault(prefix, {})[child.tag.lower()] = True

                for am in root.findall(".//actionmap"):
                    am_name = am.attrib.get("name", "")
                    for act in am.findall("action"):
                        act_name = act.attrib.get("name", "")
                        if not am_name or not act_name:
                            continue
                        slot = custom_binds.setdefault((am_name, act_name), {})
                        for rb in act.findall("rebind"):
                            inp = (rb.attrib.get("input") or "").strip()
                            if not inp:
                                continue
                            raw_rebind_count += 1
                            low = inp.lower()
                            if low.startswith("kb1_"):
                                slot["kb"] = _sc_kb_to_norm(inp)
                                slot["kb_custom"] = "1"
                            elif re.match(r"^js[1-4]_", low):
                                dev_key = low[:3]  # js1, js2, ...
                                slot[dev_key] = low
                            elif low.startswith("gp1_"):
                                slot["gp1"] = low
                            elif low.startswith("mo1_"):
                                slot["mo1"] = low
            except Exception as exc:
                return {
                    "ok": False,
                    "error": f"Could not parse actionmaps.xml: {exc}",
                    "xml_path": str(xml_path),
                    "exists": True,
                }

        # Merge built-in catalog + any extra custom actions from user's XML
        actions: List[Dict[str, Any]] = []
        seen_pairs: set[Tuple[str, str]] = set()

        for am_name, act_name, label, cat, default_kb in SC_ACTION_CATALOG:
            seen_pairs.add((am_name, act_name))
            c = custom_binds.get((am_name, act_name), {})
            kb = c["kb"] if "kb_custom" in c else default_kb
            actions.append({
                "map": am_name,
                "action": act_name,
                "label": label,
                "category": cat,
                "default_kb": default_kb,
                "kb": kb,
                "kb_is_custom": "kb_custom" in c,
                "js1": c.get("js1", ""),
                "js2": c.get("js2", ""),
                "js3": c.get("js3", ""),
                "js4": c.get("js4", ""),
                "gp1": c.get("gp1", ""),
                "mo1": c.get("mo1", ""),
            })

        # Add user's custom actions not in our core catalog so nothing is hidden
        for (am_name, act_name), c in sorted(custom_binds.items()):
            if (am_name, act_name) in seen_pairs:
                continue
            actions.append({
                "map": am_name,
                "action": act_name,
                "label": _prettify_action(act_name),
                "category": _guess_category(am_name, act_name),
                "default_kb": "",
                "kb": c.get("kb", ""),
                "kb_is_custom": "kb_custom" in c,
                "js1": c.get("js1", ""),
                "js2": c.get("js2", ""),
                "js3": c.get("js3", ""),
                "js4": c.get("js4", ""),
                "gp1": c.get("gp1", ""),
                "mo1": c.get("mo1", ""),
                "extra_xml": True,
            })

        # Deduplicate devices by prefix
        dedup_devs: Dict[str, Dict[str, Any]] = {}
        for d in devices:
            dedup_devs[d["prefix"]] = d

        return {
            "ok": True,
            "channel": channel,
            "install_path": install_path,
            "xml_path": str(xml_path),
            "exists": xml_path.exists(),
            "raw_rebind_count": raw_rebind_count,
            "devices": sorted(dedup_devs.values(), key=lambda x: x["prefix"]),
            "axis_inverts": axis_inverts,
            "actions": actions,
            "backups": self.list_backups(),
        }

    # ── Backups ──────────────────────────────────────────────────────────

    def create_backup(self, install_path: str, channel: str = "LIVE", label: str = "") -> Dict[str, Any]:
        xml_path = get_actionmaps_path(install_path)
        if not xml_path.exists():
            return {"ok": False, "error": f"No actionmaps.xml found in {channel} yet."}

        ts = datetime.now().strftime("%Y-%m-%d_%H-%M-%S")
        safe_ch = re.sub(r"[^A-Za-z0-9\-]", "", channel or "LIVE").upper() or "LIVE"
        safe_lbl = re.sub(r"[^A-Za-z0-9_\- ]", "", label or "").strip().replace(" ", "_")[:36]
        fname = f"{ts}__{safe_ch}" + (f"__{safe_lbl}" if safe_lbl else "") + ".xml"
        dst = self.backups_dir / fname
        try:
            shutil.copy2(xml_path, dst)
            attr_src = get_attributes_path(install_path)
            attr_saved = False
            if attr_src.exists():
                shutil.copy2(attr_src, self.backups_dir / f"{dst.stem}.attributes.xml")
                attr_saved = True
            extra = " + attributes.xml" if attr_saved else ""
            return {
                "ok": True,
                "filename": fname,
                "path": str(dst),
                "attributes_backed_up": attr_saved,
                "message": f"Backup saved: {fname}{extra}",
                "backups": self.list_backups(),
            }
        except OSError as exc:
            return {"ok": False, "error": str(exc)}

    def list_backups(self) -> List[Dict[str, Any]]:
        items: List[Dict[str, Any]] = []
        if not self.backups_dir.exists():
            return items
        for f in sorted(self.backups_dir.glob("*.xml"), key=lambda p: p.stat().st_mtime, reverse=True):
            if f.name.endswith(".attributes.xml"):
                continue
            parts = f.stem.split("__")
            ts_str = parts[0].replace("_", " ") if len(parts) >= 1 else ""
            ch = parts[1] if len(parts) >= 2 else "LIVE"
            lbl = parts[2].replace("_", " ") if len(parts) >= 3 else ""
            size_kb = round(f.stat().st_size / 1024, 1)
            rebinds = 0
            try:
                txt = f.read_text(encoding="utf-8", errors="ignore")
                rebinds = txt.count("<rebind ")
            except OSError:
                pass
            items.append({
                "filename": f.name,
                "timestamp": ts_str,
                "channel": ch,
                "label": lbl,
                "size_kb": size_kb,
                "rebind_count": rebinds,
                "has_attributes": (self.backups_dir / f"{f.stem}.attributes.xml").exists(),
            })
        return items

    def delete_backup(self, filename: str) -> Dict[str, Any]:
        safe_name = Path(filename).name
        target = self.backups_dir / safe_name
        if not target.exists():
            return {"ok": False, "error": "Backup file not found."}
        try:
            target.unlink()
            sidecar = self.backups_dir / f"{target.stem}.attributes.xml"
            if sidecar.exists():
                sidecar.unlink()
            return {"ok": True, "message": f"Deleted backup {safe_name}", "backups": self.list_backups()}
        except OSError as exc:
            return {"ok": False, "error": str(exc)}

    def restore_backup(self, filename: str, install_path: str, channel: str = "LIVE") -> Dict[str, Any]:
        safe_name = Path(filename).name
        src = self.backups_dir / safe_name
        if not src.exists():
            return {"ok": False, "error": f"Backup not found: {safe_name}"}

        dst = get_actionmaps_path(install_path)
        # Always auto-backup current file before overwriting
        if dst.exists():
            self.create_backup(install_path, channel, label="auto_before_restore")

        try:
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dst)
            attr_src = self.backups_dir / f"{src.stem}.attributes.xml"
            attr_dst = get_attributes_path(install_path)
            restored_attr = False
            if attr_src.exists():
                attr_dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(attr_src, attr_dst)
                restored_attr = True
            extra = " + attributes.xml" if restored_attr else ""
            return {
                "ok": True,
                "message": f"Restored {safe_name}{extra} → {channel} (previous file auto-backed up!)",
                "backups": self.list_backups(),
            }
        except OSError as exc:
            return {"ok": False, "error": str(exc)}

    def copy_between_channels(
        self, src_install: str, dst_install: str, src_channel: str, dst_channel: str
    ) -> Dict[str, Any]:
        src = get_actionmaps_path(src_install)
        dst = get_actionmaps_path(dst_install)
        if not src.exists():
            return {"ok": False, "error": f"Source {src_channel} has no actionmaps.xml yet."}
        if dst.exists():
            self.create_backup(dst_install, dst_channel, label=f"auto_before_copy_from_{src_channel}")
        try:
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dst)
            return {
                "ok": True,
                "message": f"Copied keybinds {src_channel} → {dst_channel} (backup saved first!)",
                "backups": self.list_backups(),
            }
        except OSError as exc:
            return {"ok": False, "error": str(exc)}

    # ── Export / Import ──────────────────────────────────────────────────

    def read_raw_xml(self, install_path: str) -> Dict[str, Any]:
        xml_path = get_actionmaps_path(install_path)
        if not xml_path.exists():
            return {"ok": False, "error": "No actionmaps.xml exists for this channel yet."}
        try:
            return {
                "ok": True,
                "xml": xml_path.read_text(encoding="utf-8", errors="replace"),
                "filename": f"CitizenBuddy_Keybinds_{datetime.now().strftime('%Y-%m-%d')}.xml",
            }
        except OSError as exc:
            return {"ok": False, "error": str(exc)}

    def import_raw_xml(self, xml_text: str, install_path: str, channel: str = "LIVE") -> Dict[str, Any]:
        if not xml_text or not xml_text.strip():
            return {"ok": False, "error": "Empty XML content."}
        try:
            root = ET.fromstring(xml_text)
            if root.tag.lower() != "actionmaps":
                return {"ok": False, "error": f"Expected <ActionMaps> root tag, got <{root.tag}>."}
        except ET.ParseError as exc:
            return {"ok": False, "error": f"Invalid XML file: {exc}"}

        dst = get_actionmaps_path(install_path)
        if dst.exists():
            self.create_backup(install_path, channel, label="auto_before_import")
        try:
            dst.parent.mkdir(parents=True, exist_ok=True)
            tmp = dst.with_suffix(".xml.tmp")
            tmp.write_text(xml_text, encoding="utf-8")
            os.replace(tmp, dst)
            return {
                "ok": True,
                "message": f"Imported XML into {channel} (previous binds auto-backed up!)",
                "backups": self.list_backups(),
            }
        except OSError as exc:
            return {"ok": False, "error": str(exc)}

    # ── Safe In-Place XML Editing ────────────────────────────────────────

    def save_rebinds(
        self,
        install_path: str,
        channel: str,
        changes: List[Dict[str, str]],
    ) -> Dict[str, Any]:
        """
        Safely apply a list of `{map, action, device, value}` changes to actionmaps.xml.
        `device` is one of: 'kb', 'js1', 'js2', 'js3', 'js4', 'gp1'.
        `value` is normalized key string (for 'kb', e.g. 'ralt+k' or '') or raw SC stick input (e.g. 'js1_button4' or '').
        """
        if not changes:
            return {"ok": True, "message": "No changes to save.", "saved": 0}

        xml_path = get_actionmaps_path(install_path)
        if xml_path.exists():
            # Always create an automatic safety backup first!
            self.create_backup(install_path, channel, label="auto_before_edit")
            try:
                tree = ET.parse(xml_path)
                root = tree.getroot()
            except Exception as exc:
                return {"ok": False, "error": f"Failed to parse existing actionmaps.xml: {exc}"}
        else:
            xml_path.parent.mkdir(parents=True, exist_ok=True)
            root = ET.Element(
                "ActionMaps",
                {"version": "1", "optionsVersion": "2", "rebindVersion": "2", "profileName": "default"},
            )
            ET.SubElement(root, "CustomisationUIHeader", {"label": "default", "description": "", "image": ""})
            tree = ET.ElementTree(root)

        applied = 0
        for ch in changes:
            am_name = (ch.get("map") or "").strip()
            act_name = (ch.get("action") or "").strip()
            device = (ch.get("device") or "kb").strip().lower()
            val = (ch.get("value") or "").strip().lower()
            if not am_name or not act_name:
                continue

            prefix = "kb1_" if device == "kb" else f"{device}_"
            if device == "kb":
                sc_input = _norm_kb_to_sc(val) if val else "kb1_ "
            else:
                if not val:
                    sc_input = f"{prefix} "
                elif val.startswith(prefix):
                    sc_input = val
                else:
                    sc_input = f"{prefix}{val}"

            # Find or create <actionmap name="...">
            am_el = None
            for existing_am in root.findall("actionmap"):
                if existing_am.attrib.get("name") == am_name:
                    am_el = existing_am
                    break
            if am_el is None:
                am_el = ET.SubElement(root, "actionmap", {"name": am_name})

            # Find or create <action name="...">
            act_el = None
            for existing_act in am_el.findall("action"):
                if existing_act.attrib.get("name") == act_name:
                    act_el = existing_act
                    break
            if act_el is None:
                act_el = ET.SubElement(am_el, "action", {"name": act_name})

            # Replace existing <rebind> for that device prefix, or append a new one
            updated = False
            for rb in list(act_el.findall("rebind")):
                inp = (rb.attrib.get("input") or "").lower()
                if inp.startswith(prefix):
                    rb.set("input", sc_input)
                    updated = True
                    break
            if not updated:
                ET.SubElement(act_el, "rebind", {"input": sc_input})
            applied += 1

        try:
            ET.indent(tree, space="  ")
        except AttributeError:
            pass

        try:
            tmp = xml_path.with_suffix(".xml.tmp")
            tree.write(tmp, encoding="utf-8", xml_declaration=False)
            os.replace(tmp, xml_path)
            return {
                "ok": True,
                "saved": applied,
                "message": f"Saved {applied} keybind(s) to {channel} (auto-backup created first!)",
                "backups": self.list_backups(),
            }
        except OSError as exc:
            return {"ok": False, "error": f"Could not write actionmaps.xml: {exc}"}
