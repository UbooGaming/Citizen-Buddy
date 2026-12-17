"""Wait for Citizen Buddy's local HTTP server, then open Edge/Chrome in --app mode
with a dedicated profile, custom taskbar icon, and dark cockpit title bar."""
from __future__ import annotations

import os
import subprocess
import sys
import time
import urllib.request
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from server.win_chrome import polish_all_windows


def main() -> int:
    url = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8765"
    for _ in range(40):
        try:
            with urllib.request.urlopen(f"{url}/api/installations", timeout=1) as resp:
                if resp.status == 200:
                    break
        except Exception:
            time.sleep(0.25)

    profile_dir = ROOT / "data" / "app-profile"
    profile_dir.mkdir(parents=True, exist_ok=True)

    pf = os.environ.get("ProgramFiles", r"C:\Program Files")
    pf86 = os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")
    candidates = [
        Path(pf) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
        Path(pf86) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
        Path(pf) / "Google" / "Chrome" / "Application" / "chrome.exe",
        Path(pf86) / "Google" / "Chrome" / "Application" / "chrome.exe",
    ]

    launched = False
    for browser in candidates:
        if browser.exists():
            subprocess.Popen(
                [
                    str(browser),
                    f"--app={url}",
                    f"--user-data-dir={profile_dir}",
                    "--window-size=1380,840",
                    "--class=CitizenBuddy",
                ]
            )
            launched = True
            break

    if not launched:
        webbrowser.open(url)
        return 0

    # Wait briefly for the window to appear, then apply custom taskbar .ico & dark DWM titlebar
    for _ in range(30):
        time.sleep(0.25)
        if polish_all_windows() > 0:
            # Re-apply once more after favicon finishes loading so Edge doesn't overwrite it
            time.sleep(0.8)
            polish_all_windows()
            break

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
