"""
DirectInput-compatible Windows hardware scan-code keybind sender for Star Citizen.

Uses Win32 SendInput with KEYEVENTF_SCANCODE so Star Citizen reliably registers
keystrokes triggered from Citizen Buddy (PC or wireless Tablet/Phone MFD).
"""
from __future__ import annotations

import ctypes
import time
import xml.etree.ElementTree as ET
from ctypes import wintypes
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

user32 = ctypes.windll.user32

INPUT_KEYBOARD = 1
KEYEVENTF_EXTENDEDKEY = 0x0001
KEYEVENTF_KEYUP = 0x0002
KEYEVENTF_UNICODE = 0x0004
KEYEVENTF_SCANCODE = 0x0008

# Hardware Make Scan Codes (Set 1) + extended flag
SCAN_CODES: Dict[str, Tuple[int, bool]] = {
    "esc": (0x01, False),
    "1": (0x02, False), "2": (0x03, False), "3": (0x04, False), "4": (0x05, False),
    "5": (0x06, False), "6": (0x07, False), "7": (0x08, False), "8": (0x09, False),
    "9": (0x0A, False), "0": (0x0B, False), "-": (0x0C, False), "=": (0x0D, False),
    "backspace": (0x0E, False), "tab": (0x0F, False),
    "q": (0x10, False), "w": (0x11, False), "e": (0x12, False), "r": (0x13, False),
    "t": (0x14, False), "y": (0x15, False), "u": (0x16, False), "i": (0x17, False),
    "o": (0x18, False), "p": (0x19, False), "[": (0x1A, False), "]": (0x1B, False),
    "enter": (0x1C, False), "ctrl": (0x1D, False), "lctrl": (0x1D, False), "rctrl": (0x1D, True),
    "a": (0x1E, False), "s": (0x1F, False), "d": (0x20, False), "f": (0x21, False),
    "g": (0x22, False), "h": (0x23, False), "j": (0x24, False), "k": (0x25, False),
    "l": (0x26, False), ";": (0x27, False), "'": (0x28, False), "`": (0x29, False),
    "shift": (0x2A, False), "lshift": (0x2A, False), "rshift": (0x36, False),
    "\\": (0x2B, False), "z": (0x2C, False), "x": (0x2D, False), "c": (0x2E, False),
    "v": (0x2F, False), "b": (0x30, False), "n": (0x31, False), "m": (0x32, False),
    ",": (0x33, False), ".": (0x34, False), "/": (0x35, False),
    "alt": (0x38, False), "lalt": (0x38, False), "ralt": (0x38, True),
    "space": (0x39, False),
    "f1": (0x3B, False), "f2": (0x3C, False), "f3": (0x3D, False), "f4": (0x3E, False),
    "f5": (0x3F, False), "f6": (0x40, False), "f7": (0x41, False), "f8": (0x42, False),
    "f9": (0x43, False), "f10": (0x44, False), "f11": (0x57, False), "f12": (0x58, False),
    "insert": (0x52, True), "delete": (0x53, True), "home": (0x47, True), "end": (0x4F, True),
    "pgup": (0x49, True), "pgdn": (0x51, True),
    "up": (0x48, True), "down": (0x50, True), "left": (0x4B, True), "right": (0x4D, True),
    "num0": (0x52, False), "num1": (0x4F, False), "num2": (0x50, False), "num3": (0x51, False),
    "num4": (0x4B, False), "num5": (0x4C, False), "num6": (0x4D, False),
    "num7": (0x47, False), "num8": (0x48, False), "num9": (0x49, False),
    "num*": (0x37, False), "num-": (0x4A, False), "num+": (0x4E, False), "num/": (0x35, True),
    "prtsc": (0x37, True),
    "scrolllock": (0x46, False), "capslock": (0x3A, False), "numlock": (0x45, False),
    "minus": (0x0C, False), "equals": (0x0D, False), "apostrophe": (0x28, False),
    "period": (0x34, False), "comma": (0x33, False), "semicolon": (0x27, False),
    "slash": (0x35, False), "backslash": (0x2B, False),
}

# Default Star Citizen 4.x keyboard binds for core MFD actions
CORE_ACTION_KEYBINDS: Dict[str, str] = {
    "toggle_power": "u",
    "toggle_engines": "i",
    "toggle_shields": "o",
    "toggle_weapons": "p",
    "toggle_master_mode": "b",
    "toggle_landing_gear": "n",
    "toggle_vtol": "k",
    "toggle_coupled": "c",
    "toggle_cruise": "alt+c",
    "toggle_quantum": "b",
    "toggle_lights": "l",
    "toggle_doors": "ralt+k",
    "toggle_locks": "ralt+l",
    "unlock_doors": "ralt+l",
    "lock_doors": "ralt+l",
    "toggle_portlocks": "ralt+k",
    "request_landing": "alt+n",
    "launch_decoy": "h",
    "launch_noise": "j",
    "power_weapons": "f5",
    "power_engines": "f6",
    "power_shields": "f7",
    "power_reset": "f8",
    "flight_ready": "r",
    "shield_front": "num8",
    "shield_back": "num2",
    "shield_left": "num4",
    "shield_right": "num6",
    "shield_reset": "num5",
    "toggle_advanced_hud": "ralt+h",
    "cfg_gsafe": "alt+g",
    "cfg_grav": "alt+v",
    "cfg_gimbals": "g",
    "cfg_prec": "alt+p",
    "cfg_pips": "alt+t",
    "ping_scan": "tab",
    "scan_mode": "v",
    "target_reticle": "t",
    "cycle_hostiles": "5",
    "cycle_attackers": "4",
    "pin_target": "1",
    "unlock_target": "alt+t",
    "subtarget_next": "2",
    "subtarget_prev": "alt+2",
    "subtarget_reset": "alt+0",
    "exit_seat": "y",
}

DEFAULT_CORE_KEYBINDS: Dict[str, str] = dict(CORE_ACTION_KEYBINDS)
LAST_IMPORTED_BINDS: Dict[str, str] = {}
LAST_ACTIONMAPS_PATH: str = ""

# Maps Star Citizen actionmaps.xml <action name="..."> -> Citizen Buddy action_id
SC_XML_ACTION_MAP: Dict[str, str] = {
    "v_flightready": "flight_ready",
    "v_power_toggle": "toggle_power",
    "v_power_toggle_thrusters": "toggle_engines",
    "v_power_toggle_shields": "toggle_shields",
    "v_power_toggle_weapons": "toggle_weapons",
    "v_master_mode_cycle": "toggle_master_mode",
    "v_master_mode_set_nav": "toggle_master_mode",
    "v_toggle_landing_system": "toggle_landing_gear",
    "v_toggle_vtol": "toggle_vtol",
    "v_ifcs_toggle_vector_decoupling": "toggle_coupled",
    "v_ifcs_toggle_cruise_control": "toggle_cruise",
    "v_lights": "toggle_lights",
    "v_toggle_all_doors": "toggle_doors",
    "v_toggle_all_doorlocks": "toggle_locks",
    "v_unlock_all_doors": "unlock_doors",
    "v_lock_all_doors": "lock_doors",
    "v_toggle_all_portlocks": "toggle_portlocks",
    "v_atc_request": "request_landing",
    "v_weapon_countermeasure_decoy_launch": "launch_decoy",
    "v_weapon_countermeasure_noise_launch": "launch_noise",
    "v_engineering_assignment_weapons_max": "power_weapons",
    "v_engineering_assignment_weapons_increase": "power_weapons",
    "v_engineering_assignment_engine_max": "power_engines",
    "v_engineering_assignment_engine_increase": "power_engines",
    "v_engineering_assignment_shields_max": "power_shields",
    "v_engineering_assignment_shields_increase": "power_shields",
    "v_engineering_assignment_reset": "power_reset",
    "v_shield_raise_level_forward": "shield_front",
    "v_shield_raise_level_back": "shield_back",
    "v_shield_raise_level_left": "shield_left",
    "v_shield_raise_level_right": "shield_right",
    "v_shield_reset_level": "shield_reset",
    "v_ifcs_toggle_gforce_safety": "cfg_gsafe",
    "v_ifcs_toggle_gravity_compensation": "cfg_grav",
    "v_weapon_gimbal_mode_cycle_all": "cfg_gimbals",
    "v_weapon_pip_prec_line_toggle": "cfg_prec",
    "v_weapon_pip_toggle_lead_lag": "cfg_pips",
    "v_invoke_ping": "ping_scan",
    "v_toggle_scan_mode": "scan_mode",
    "v_target_lock_selected": "target_reticle",
    "v_target_cycle_hostile_fwd": "cycle_hostiles",
    "v_target_cycle_attacker_fwd": "cycle_attackers",
    "v_target_pin_selected": "pin_target",
    "v_target_unlock_selected": "unlock_target",
    "v_target_cycle_subtarget_fwd": "subtarget_next",
    "v_target_cycle_subtarget_back": "subtarget_prev",
    "v_target_cycle_subtarget_reset": "subtarget_reset",
    "v_exit": "exit_seat",
}

# Reverse map: Citizen Buddy action_id -> official Star Citizen Alpha 5.0 TriggerGameAction name
CB_TO_SC_ACTION: Dict[str, str] = {}
for _sc_act, _cb_act in SC_XML_ACTION_MAP.items():
    if _cb_act not in CB_TO_SC_ACTION:
        CB_TO_SC_ACTION[_cb_act] = _sc_act

_SC_TOKEN_ALIASES: Dict[str, str] = {
    "lalt": "lalt", "ralt": "ralt", "lctrl": "lctrl", "rctrl": "rctrl",
    "lshift": "lshift", "rshift": "rshift",
    "np_0": "num0", "np_1": "num1", "np_2": "num2", "np_3": "num3",
    "np_4": "num4", "np_5": "num5", "np_6": "num6", "np_7": "num7",
    "np_8": "num8", "np_9": "num9",
    "np_subtract": "num-", "np_add": "num+", "np_multiply": "num*", "np_divide": "num/",
    "minus": "-", "equals": "=", "apostrophe": "'", "period": ".", "comma": ",",
    "semicolon": ";", "slash": "/", "backslash": "\\",
    "lbracket": "[", "rbracket": "]", "escape": "esc", "return": "enter",
    "pgup": "pgup", "pgdn": "pgdn", "scrolllock": "scrolllock",
    "insert": "insert", "delete": "delete", "home": "home", "end": "end",
}


def _sc_input_to_combo(sc_input: str) -> Optional[str]:
    raw = (sc_input or "").strip().lower()
    if not raw.startswith("kb1_"):
        return None
    body = raw[4:].strip()
    if not body:
        return None
    parts = [p.strip() for p in body.split("+") if p.strip()]
    out: List[str] = []
    for p in parts:
        mapped = _SC_TOKEN_ALIASES.get(p, p)
        if mapped not in SCAN_CODES:
            return None
        out.append(mapped)
    return "+".join(out) if out else None


def sync_keybinds_from_actionmaps(channel_path: str) -> Dict[str, Any]:
    """Read Star Citizen's actionmaps.xml and automatically update CORE_ACTION_KEYBINDS."""
    global LAST_ACTIONMAPS_PATH
    CORE_ACTION_KEYBINDS.clear()
    CORE_ACTION_KEYBINDS.update(DEFAULT_CORE_KEYBINDS)
    LAST_IMPORTED_BINDS.clear()

    if not channel_path:
        return {"ok": False, "imported_count": 0, "error": "No Star Citizen channel folder configured"}

    xml_path = Path(channel_path) / "user" / "client" / "0" / "Profiles" / "default" / "actionmaps.xml"
    if not xml_path.is_file():
        return {"ok": False, "imported_count": 0, "error": f"actionmaps.xml not found in {channel_path}"}

    LAST_ACTIONMAPS_PATH = str(xml_path)
    try:
        root = ET.parse(xml_path).getroot()
    except Exception as exc:
        return {"ok": False, "imported_count": 0, "error": f"Could not parse actionmaps.xml: {exc}"}

    for act in root.findall(".//action"):
        sc_name = act.attrib.get("name", "")
        cb_id = SC_XML_ACTION_MAP.get(sc_name)
        if not cb_id:
            continue
        for rb in act.findall("rebind"):
            combo = _sc_input_to_combo(rb.attrib.get("input", ""))
            if combo:
                CORE_ACTION_KEYBINDS[cb_id] = combo
                LAST_IMPORTED_BINDS[cb_id] = combo.upper()
                break

    return {
        "ok": True,
        "imported_count": len(LAST_IMPORTED_BINDS),
        "imported_map": dict(LAST_IMPORTED_BINDS),
        "active_keybinds": {k: v.upper() for k, v in CORE_ACTION_KEYBINDS.items()},
        "path": str(xml_path),
        "message": f"Synced {len(LAST_IMPORTED_BINDS)} custom keybind(s) from Star Citizen actionmaps.xml!",
    }


def get_keybind_status() -> Dict[str, Any]:
    return {
        "imported_count": len(LAST_IMPORTED_BINDS),
        "imported_map": dict(LAST_IMPORTED_BINDS),
        "active_keybinds": {k: v.upper() for k, v in CORE_ACTION_KEYBINDS.items()},
        "path": LAST_ACTIONMAPS_PATH,
    }


class KEYBDINPUT(ctypes.Structure):
    _fields_ = [
        ("wVk", wintypes.WORD),
        ("wScan", wintypes.WORD),
        ("dwFlags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        ("dwExtraInfo", ctypes.c_size_t),
    ]


class MOUSEINPUT(ctypes.Structure):
    _fields_ = [
        ("dx", wintypes.LONG),
        ("dy", wintypes.LONG),
        ("mouseData", wintypes.DWORD),
        ("dwFlags", wintypes.DWORD),
        ("time", wintypes.DWORD),
        ("dwExtraInfo", ctypes.c_size_t),
    ]


class INPUTUNION(ctypes.Union):
    _fields_ = [("mi", MOUSEINPUT), ("ki", KEYBDINPUT)]


class INPUT(ctypes.Structure):
    _anonymous_ = ("u",)
    _fields_ = [("type", wintypes.DWORD), ("u", INPUTUNION)]


def _send_scan(scan: int, extended: bool, keyup: bool) -> None:
    flags = KEYEVENTF_SCANCODE
    if extended:
        flags |= KEYEVENTF_EXTENDEDKEY
    if keyup:
        flags |= KEYEVENTF_KEYUP
    inp = INPUT(type=INPUT_KEYBOARD)
    inp.u.ki = KEYBDINPUT(wVk=0, wScan=scan, dwFlags=flags, time=0, dwExtraInfo=0)
    user32.SendInput(1, ctypes.byref(inp), ctypes.sizeof(INPUT))


def _get_process_exe_name(hwnd: int) -> str:
    pid = wintypes.DWORD(0)
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    if not pid.value:
        return ""
    k32 = ctypes.windll.kernel32
    PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
    hproc = k32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, pid.value)
    if not hproc:
        return ""
    try:
        buf = ctypes.create_unicode_buffer(512)
        size = wintypes.DWORD(512)
        if k32.QueryFullProcessImageNameW(hproc, 0, buf, ctypes.byref(size)):
            return buf.value.rsplit("\\", 1)[-1].lower()
    finally:
        k32.CloseHandle(hproc)
    return ""


def _is_pid_elevated(pid: int) -> Optional[bool]:
    if not pid:
        return None
    k32 = ctypes.windll.kernel32
    advapi = ctypes.windll.advapi32
    hproc = k32.OpenProcess(0x1000, False, pid)
    if not hproc:
        return True  # Access denied to non-elevated caller -> target is elevated
    htok = ctypes.c_void_p()
    try:
        if not advapi.OpenProcessToken(hproc, 0x0008, ctypes.byref(htok)):
            return True
        elev = ctypes.c_uint32(0)
        ret_len = ctypes.c_uint32(0)
        if advapi.GetTokenInformation(htok, 20, ctypes.byref(elev), 4, ctypes.byref(ret_len)):
            return bool(elev.value)
        return None
    finally:
        if htok:
            k32.CloseHandle(htok)
        k32.CloseHandle(hproc)


def is_current_process_elevated() -> bool:
    try:
        return bool(ctypes.windll.shell32.IsUserAnAdmin())
    except Exception:
        return False


def controls_need_admin() -> bool:
    """True if StarCitizen.exe is running elevated (Admin) while Citizen Buddy is not."""
    if is_current_process_elevated():
        return False
    sc_hwnd = _find_sc_hwnd()
    if not sc_hwnd:
        return False
    pid = wintypes.DWORD(0)
    user32.GetWindowThreadProcessId(sc_hwnd, ctypes.byref(pid))
    return _is_pid_elevated(pid.value) is True


def _find_sc_hwnd() -> Optional[int]:
    """Find the actual StarCitizen.exe game window (never a browser tab or IDE titled 'Star Citizen ...')."""
    found: List[int] = []
    EnumWindowsProc = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

    def _cb(hwnd: int, _lparam: int) -> bool:
        if not user32.IsWindowVisible(hwnd):
            return True
        if _get_process_exe_name(hwnd) == "starcitizen.exe":
            found.append(hwnd)
            return False
        return True

    user32.EnumWindows(EnumWindowsProc(_cb), 0)
    return found[0] if found else None


def _focus_sc_window(sc_hwnd: int) -> None:
    """Reliably bring Star Citizen to the foreground even when triggered from a background server / mobile tap."""
    try:
        fg = user32.GetForegroundWindow()
        if fg == sc_hwnd:
            return
        cur_tid = ctypes.windll.kernel32.GetCurrentThreadId()
        fg_tid = user32.GetWindowThreadProcessId(fg, None) if fg else 0
        sc_tid = user32.GetWindowThreadProcessId(sc_hwnd, None)
        if fg_tid and fg_tid != cur_tid:
            user32.AttachThreadInput(cur_tid, fg_tid, True)
        if sc_tid and sc_tid != cur_tid:
            user32.AttachThreadInput(cur_tid, sc_tid, True)
        user32.ShowWindow(sc_hwnd, 9)  # SW_RESTORE if minimized
        user32.BringWindowToTop(sc_hwnd)
        user32.SetForegroundWindow(sc_hwnd)
        if fg_tid and fg_tid != cur_tid:
            user32.AttachThreadInput(cur_tid, fg_tid, False)
        if sc_tid and sc_tid != cur_tid:
            user32.AttachThreadInput(cur_tid, sc_tid, False)
        time.sleep(0.08)
    except Exception:
        pass


def send_keybind(combo: str, focus_game: bool = True, hold_ms: int = 80) -> Dict[str, object]:
    """Parse a single combo ('Alt+N') OR comma-separated macro sequence ('B, F5, O, P')
    and send hardware scan codes cleanly to Star Citizen."""
    steps = [s.strip() for s in str(combo or "").split(",") if s.strip()]
    if not steps:
        return {"ok": False, "error": "Empty keybind"}

    parsed_steps: List[List[Tuple[int, bool]]] = []
    for step in steps:
        parts = [p.strip().lower() for p in step.split("+") if p.strip()]
        codes: List[Tuple[int, bool]] = []
        for p in parts:
            if p not in SCAN_CODES:
                return {"ok": False, "error": f"Unknown key '{p}' (use A-Z, 0-9, F1-F12, Num0-9, Num*, Num+, Num-, Tab, Space, Alt, Ctrl, Shift, RAlt, Home, End, Arrows, Backspace)"}
            codes.append(SCAN_CODES[p])
        if codes:
            parsed_steps.append(codes)

    sc_hwnd = _find_sc_hwnd()
    if not sc_hwnd:
        return {"ok": False, "error": "Star Citizen window is not running"}

    if controls_need_admin():
        return {
            "ok": False,
            "needs_admin": True,
            "error": "Star Citizen is running as Administrator — click '🛡 Enable Controls' in the top bar on your PC to allow Citizen Buddy to send ship commands.",
        }

    if focus_game and user32.GetForegroundWindow() != sc_hwnd:
        _focus_sc_window(sc_hwnd)

    for idx, codes in enumerate(parsed_steps):
        for scan, ext in codes:
            _send_scan(scan, ext, keyup=False)
            time.sleep(0.015)
        time.sleep(max(0.03, hold_ms / 1000.0))
        for scan, ext in reversed(codes):
            _send_scan(scan, ext, keyup=True)
            time.sleep(0.015)
        if idx < len(parsed_steps) - 1:
            time.sleep(0.09)

    label = " → ".join(s.upper() for s in steps)
    return {"ok": True, "mode": "macro" if len(steps) > 1 else "keybind", "combo": label, "message": f"Sent [{label}] to Star Citizen"}


def _send_unicode_char(ch: str) -> None:
    code = ord(ch)
    down = INPUT(type=INPUT_KEYBOARD)
    down.u.ki = KEYBDINPUT(wVk=0, wScan=code, dwFlags=KEYEVENTF_UNICODE, time=0, dwExtraInfo=0)
    up = INPUT(type=INPUT_KEYBOARD)
    up.u.ki = KEYBDINPUT(wVk=0, wScan=code, dwFlags=KEYEVENTF_UNICODE | KEYEVENTF_KEYUP, time=0, dwExtraInfo=0)
    user32.SendInput(1, ctypes.byref(down), ctypes.sizeof(INPUT))
    user32.SendInput(1, ctypes.byref(up), ctypes.sizeof(INPUT))


def send_chat_command(command: str) -> Dict[str, object]:
    """Focus Star Citizen, open chat (Enter), type a slash emote/command, and submit (Enter)."""
    text = str(command or "").strip()
    if not text:
        return {"ok": False, "error": "Empty command"}
    if not text.startswith("/"):
        text = "/" + text

    sc_hwnd = _find_sc_hwnd()
    if not sc_hwnd:
        return {"ok": False, "error": "Star Citizen window is not running"}

    if controls_need_admin():
        return {
            "ok": False,
            "needs_admin": True,
            "error": "Star Citizen is running as Administrator — click '🛡 Enable Controls' in the top bar on your PC to allow Citizen Buddy to send ship commands.",
        }

    if user32.GetForegroundWindow() != sc_hwnd:
        _focus_sc_window(sc_hwnd)

    enter_scan, enter_ext = SCAN_CODES["enter"]
    # Open chat
    _send_scan(enter_scan, enter_ext, keyup=False)
    time.sleep(0.04)
    _send_scan(enter_scan, enter_ext, keyup=True)
    time.sleep(0.09)

    # Type slash command via Unicode events
    for ch in text:
        _send_unicode_char(ch)
        time.sleep(0.008)

    time.sleep(0.05)
    # Submit chat
    _send_scan(enter_scan, enter_ext, keyup=False)
    time.sleep(0.04)
    _send_scan(enter_scan, enter_ext, keyup=True)

    return {"ok": True, "mode": "emote", "command": text, "message": f"Triggered emote {text}"}
