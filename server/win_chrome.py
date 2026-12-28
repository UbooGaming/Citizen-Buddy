"""
Windows native chrome polish for Citizen Buddy's Edge/Chrome --app window.

Applies:
- Custom app/favicon.ico on both the window title bar and Windows taskbar
- Seamless dark cockpit DWM title bar (#070d15) & subtle accent border
- Live Always-On-Top (Pin) toggling over borderless Star Citizen
"""
from __future__ import annotations

import ctypes
import os
import sys
from ctypes import wintypes
from pathlib import Path
from typing import List

user32 = ctypes.windll.user32
dwmapi = ctypes.windll.dwmapi

IMAGE_ICON = 1
LR_LOADFROMFILE = 0x0010
LR_DEFAULTSIZE = 0x0040
WM_SETICON = 0x0080
ICON_SMALL = 0
ICON_BIG = 1

DWMWA_USE_IMMERSIVE_DARK_MODE = 20
DWMWA_BORDER_COLOR = 34
DWMWA_CAPTION_COLOR = 35
DWMWA_TEXT_COLOR = 36

HWND_TOPMOST = -1
HWND_NOTOPMOST = -2
SWP_NOMOVE = 0x0002
SWP_NOSIZE = 0x0001
SWP_NOACTIVATE = 0x0010

ICO_PATH = Path(__file__).resolve().parent.parent / "app" / "favicon.ico"


def _colorref(r: int, g: int, b: int) -> int:
    return (b << 16) | (g << 8) | r


def find_citizen_buddy_hwnds() -> List[int]:
    """Return HWNDs of all visible top-level Citizen Buddy windows."""
    found: List[int] = []
    EnumWindowsProc = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)

    def _cb(hwnd: int, _lparam: int) -> bool:
        if not user32.IsWindowVisible(hwnd):
            return True
        length = user32.GetWindowTextLengthW(hwnd)
        if length <= 0:
            return True
        buf = ctypes.create_unicode_buffer(length + 1)
        user32.GetWindowTextW(hwnd, buf, length + 1)
        title = buf.value
        if "Citizen Buddy" in title and "Start Citizen Buddy" not in title:
            # Exclude console cmd window class
            cls = ctypes.create_unicode_buffer(64)
            user32.GetClassNameW(hwnd, cls, 64)
            if cls.value not in ("ConsoleWindowClass", "CASCADIA_HOSTING_WINDOW_CLASS"):
                found.append(hwnd)
        return True

    user32.EnumWindows(EnumWindowsProc(_cb), 0)
    return found


def apply_window_polish(hwnd: int) -> None:
    """Apply custom .ico and seamless dark cockpit title bar to a window handle."""
    # Dark mode + exact cockpit topbar color (#070d15)
    dark = ctypes.c_int(1)
    dwmapi.DwmSetWindowAttribute(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, ctypes.byref(dark), ctypes.sizeof(dark))

    caption = ctypes.c_uint32(_colorref(0x07, 0x0D, 0x15))
    dwmapi.DwmSetWindowAttribute(hwnd, DWMWA_CAPTION_COLOR, ctypes.byref(caption), ctypes.sizeof(caption))

    border = ctypes.c_uint32(_colorref(0x1B, 0x4A, 0x72))
    dwmapi.DwmSetWindowAttribute(hwnd, DWMWA_BORDER_COLOR, ctypes.byref(border), ctypes.sizeof(border))

    text_col = ctypes.c_uint32(_colorref(0x7D, 0xD3, 0xFC))
    dwmapi.DwmSetWindowAttribute(hwnd, DWMWA_TEXT_COLOR, ctypes.byref(text_col), ctypes.sizeof(text_col))

    # Apply custom .ico to titlebar & taskbar
    if ICO_PATH.is_file():
        ico_str = str(ICO_PATH)
        h_small = user32.LoadImageW(None, ico_str, IMAGE_ICON, 16, 16, LR_LOADFROMFILE)
        h_big = user32.LoadImageW(None, ico_str, IMAGE_ICON, 48, 48, LR_LOADFROMFILE)
        if h_small:
            user32.SendMessageW(hwnd, WM_SETICON, ICON_SMALL, h_small)
        if h_big:
            user32.SendMessageW(hwnd, WM_SETICON, ICON_BIG, h_big)


def polish_all_windows() -> int:
    hwnds = find_citizen_buddy_hwnds()
    for hwnd in hwnds:
        apply_window_polish(hwnd)
    return len(hwnds)


def set_topmost(enabled: bool) -> dict:
    hwnds = find_citizen_buddy_hwnds()
    flag = HWND_TOPMOST if enabled else HWND_NOTOPMOST
    for hwnd in hwnds:
        apply_window_polish(hwnd)
        user32.SetWindowPos(hwnd, flag, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE)
    return {"ok": True, "topmost": enabled, "windows": len(hwnds)}


def check_firewall_rule(port: int = 8765) -> dict:
    """Check whether an inbound Windows Firewall rule already allows Citizen Buddy on Private Wi-Fi."""
    import subprocess

    rule_name = f"Citizen Buddy Tablet ({port})"
    try:
        res = subprocess.run(
            ["netsh", "advfirewall", "firewall", "show", "rule", f"name={rule_name}"],
            capture_output=True,
            text=True,
            timeout=4,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        allowed = res.returncode == 0 and rule_name.lower() in (res.stdout or "").lower()
        return {"ok": True, "allowed": allowed, "rule_name": rule_name, "port": port}
    except Exception as exc:
        return {"ok": False, "allowed": False, "error": str(exc), "port": port}


def allow_firewall_rule_elevated(port: int = 8765) -> dict:
    """Prompt Windows UAC once to add an inbound Private-network firewall rule for tablet/phone access."""
    rule_name = f"Citizen Buddy Tablet ({port})"
    ps_cmd = (
        f"Remove-NetFirewallRule -DisplayName '{rule_name}' -ErrorAction SilentlyContinue; "
        f"New-NetFirewallRule -DisplayName '{rule_name}' -Direction Inbound -Protocol TCP "
        f"-LocalPort {int(port)} -Profile Private -Action Allow"
    )
    # ShellExecuteW with 'runas' triggers standard Windows UAC prompt cleanly
    ret = ctypes.windll.shell32.ShellExecuteW(
        None,
        "runas",
        "powershell.exe",
        f'-NoProfile -WindowStyle Hidden -Command "{ps_cmd}"',
        None,
        0,
    )
    if ret <= 32:
        return {"ok": False, "error": "Windows permission prompt was cancelled or blocked"}
    return {
        "ok": True,
        "message": f"Windows Firewall updated — tablets & phones on your Wi-Fi can now connect to port {port}!",
    }


def restart_as_admin() -> dict:
    """Relaunch Citizen Buddy with standard Windows UAC elevation so SendInput reaches elevated StarCitizen.exe."""
    root = Path(__file__).resolve().parent.parent
    launcher = root / "Start Citizen Buddy.cmd"
    if not launcher.is_file():
        return {"ok": False, "error": "Start Citizen Buddy.cmd not found"}
    ret = ctypes.windll.shell32.ShellExecuteW(
        None,
        "runas",
        "cmd.exe",
        f'/c "{launcher}"',
        str(root),
        0,
    )
    if ret <= 32:
        return {"ok": False, "error": "Windows Administrator prompt was cancelled"}
    return {"ok": True, "restarting": True, "message": "Restarting Citizen Buddy with Administrator permission..."}


def _startup_cmd_path() -> Path:
    import os

    appdata = os.environ.get("APPDATA") or str(Path.home())
    return Path(appdata) / "Microsoft" / "Windows" / "Start Menu" / "Programs" / "Startup" / "CitizenBuddy-Silent.cmd"


def _legacy_startup_vbs_path() -> Path:
    import os

    appdata = os.environ.get("APPDATA") or str(Path.home())
    return Path(appdata) / "Microsoft" / "Windows" / "Start Menu" / "Programs" / "Startup" / "CitizenBuddy-Silent.vbs"


def get_startup_status() -> dict:
    p = _startup_cmd_path()
    return {"ok": True, "enabled": p.is_file(), "path": str(p)}


def set_startup_enabled(enabled: bool, port: int = 8765) -> dict:
    """Enable/disable silent background launch when Windows starts (Smart App Control safe .cmd, no .vbs)."""
    p = _startup_cmd_path()
    legacy = _legacy_startup_vbs_path()
    if legacy.is_file():
        try:
            legacy.unlink()
        except OSError:
            pass

    root = Path(__file__).resolve().parent.parent
    local_app_data = os.environ.get("LOCALAPPDATA", "")
    candidates = []
    if local_app_data:
        la_venv = Path(local_app_data) / "CitizenBuddy" / "venv" / "Scripts"
        candidates.extend([la_venv / "pythonw.exe", la_venv / "python.exe"])
    legacy_venv = root / ".venv" / "Scripts"
    candidates.extend([legacy_venv / "pythonw.exe", legacy_venv / "python.exe", Path(sys.executable)])
    venv_pyw = next((c for c in candidates if c.is_file()), Path(sys.executable))

    if not enabled:
        if p.is_file():
            try:
                p.unlink()
            except OSError as exc:
                return {"ok": False, "enabled": True, "error": str(exc)}
        return {"ok": True, "enabled": False, "message": "Removed Citizen Buddy from Windows Startup"}

    cmd_txt = (
        "@echo off\n"
        f'cd /d "{root}"\n'
        f'start "" "{venv_pyw}" "{root}\\server\\run_silent.py" {int(port)}\n'
        "exit /b 0\n"
    )
    try:
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(cmd_txt, encoding="utf-8")
        return {
            "ok": True,
            "enabled": True,
            "message": "Citizen Buddy will now start silently in the background when Windows boots!",
        }
    except OSError as exc:
        return {"ok": False, "enabled": False, "error": str(exc)}
