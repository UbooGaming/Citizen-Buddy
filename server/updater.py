"""
Citizen Buddy — 1-Click GitHub Release Checker & Auto-Updater.
Checks https://api.github.com/repos/UbooGaming/Citizen-Buddy/releases/latest,
downloads the official release .zip, safely extracts over app/server/tools
(preserving all user data/profiles and the per-machine venv), installs any new Python deps,
and relaunches cleanly via Start Citizen Buddy.vbs.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

APP_VERSION = "0.2.5"
GITHUB_REPO = "UbooGaming/Citizen-Buddy"
RELEASES_API_URL = f"https://api.github.com/repos/{GITHUB_REPO}/releases/latest"
RELEASES_PAGE_URL = f"https://github.com/{GITHUB_REPO}/releases"

ALLOWED_DOWNLOAD_HOSTS = {
    "github.com",
    "api.github.com",
    "objects.githubusercontent.com",
    "codeload.github.com",
    "release-assets.githubusercontent.com",
}

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"
TMP_DIR = DATA_DIR / "_update_tmp"

# Only these paths are updated — user `data/` and venv are NEVER touched
ALLOWED_TOP_DIRS = ("app", "server", "tools")
ALLOWED_TOP_FILES = ("Start Citizen Buddy.cmd", "requirements.txt", "README.md")


def parse_version(tag: str) -> Tuple[int, ...]:
    nums = re.findall(r"\d+", str(tag or ""))
    return tuple(int(n) for n in nums) if nums else (0, 0, 0)


def _sha256_file(path: Path) -> str:
    if not path.exists():
        return ""
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


class AppUpdater:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.current_version: str = APP_VERSION
        self.latest_version: str = APP_VERSION
        self.release_name: str = ""
        self.release_notes: str = ""
        self.release_url: str = RELEASES_PAGE_URL
        self.download_url: str = ""
        self.published_at: str = ""
        self.update_available: bool = False
        self.checking: bool = False
        self.updating: bool = False
        self.status: str = "Ready to check GitHub"
        self.last_checked: float = 0.0

    def snapshot(self) -> Dict[str, Any]:
        return {
            "current_version": self.current_version,
            "latest_version": self.latest_version,
            "release_name": self.release_name,
            "release_notes": self.release_notes[:1200],
            "release_url": self.release_url,
            "download_url": bool(self.download_url),
            "published_at": self.published_at,
            "update_available": self.update_available,
            "checking": self.checking,
            "updating": self.updating,
            "status": self.status,
            "last_checked": self.last_checked,
            "repo": GITHUB_REPO,
        }

    def check_for_updates(self) -> Dict[str, Any]:
        if self.checking or self.updating:
            return {"ok": True, "updater": self.snapshot()}
        with self._lock:
            self.checking = True
            self.status = "Checking GitHub for updates..."
        try:
            req = urllib.request.Request(
                RELEASES_API_URL,
                headers={
                    "Accept": "application/vnd.github+json",
                    "User-Agent": f"CitizenBuddy/{APP_VERSION}",
                },
            )
            with urllib.request.urlopen(req, timeout=10) as resp:
                data = json.loads(resp.read().decode("utf-8", errors="replace"))

            tag = str(data.get("tag_name") or "").strip()
            clean_ver = tag.lstrip("vV") or APP_VERSION
            assets = data.get("assets") or []
            zip_url = ""
            for a in assets:
                name = str(a.get("name") or "").lower()
                url = str(a.get("browser_download_url") or "")
                if name.endswith(".zip") and url:
                    zip_url = url
                    break
            if not zip_url:
                zip_url = str(data.get("zipball_url") or "")

            self.latest_version = clean_ver
            self.release_name = str(data.get("name") or tag or f"v{clean_ver}")
            self.release_notes = str(data.get("body") or "").strip()
            self.release_url = str(data.get("html_url") or RELEASES_PAGE_URL)
            self.download_url = zip_url
            self.published_at = str(data.get("published_at") or "")
            self.update_available = parse_version(clean_ver) > parse_version(self.current_version)
            self.last_checked = time.time()
            self.status = (
                f"Update available: v{clean_ver} (you have v{self.current_version})"
                if self.update_available
                else f"Up to date (v{self.current_version})"
            )
            return {"ok": True, "updater": self.snapshot()}
        except urllib.error.HTTPError as e:
            self.last_checked = time.time()
            if e.code == 404:
                self.update_available = False
                self.status = f"Up to date (v{self.current_version}) — no GitHub releases published yet"
                return {"ok": True, "updater": self.snapshot()}
            self.status = f"GitHub check failed (HTTP {e.code})"
            return {"ok": False, "error": self.status, "updater": self.snapshot()}
        except Exception as e:
            self.last_checked = time.time()
            self.status = f"Could not reach GitHub: {e}"
            return {"ok": False, "error": self.status, "updater": self.snapshot()}
        finally:
            self.checking = False

    def _validate_url(self, url: str) -> bool:
        try:
            parsed = urllib.parse.urlparse(url)
            return parsed.scheme == "https" and (parsed.hostname or "").lower() in ALLOWED_DOWNLOAD_HOSTS
        except Exception:
            return False

    def _safe_extract(self, zf: zipfile.ZipFile, dest: Path) -> None:
        dest_resolved = dest.resolve()
        for info in zf.infolist():
            target = (dest / info.filename).resolve()
            if not str(target).startswith(str(dest_resolved)):
                raise ValueError(f"Unsafe zip entry: {info.filename}")
            if info.is_dir():
                target.mkdir(parents=True, exist_ok=True)
            else:
                target.parent.mkdir(parents=True, exist_ok=True)
                with zf.open(info, "r") as src, target.open("wb") as dst:
                    shutil.copyfileobj(src, dst)

    def _find_payload_root(self, extracted: Path) -> Path:
        entries = [p for p in extracted.iterdir() if not p.name.startswith("__MACOSX")]
        if len(entries) == 1 and entries[0].is_dir():
            inner = entries[0]
            if (inner / "app").is_dir() or (inner / "server").is_dir():
                return inner
        return extracted

    def apply_update(self) -> Dict[str, Any]:
        if self.updating:
            return {"ok": False, "error": "Update is already in progress"}

        if not self.download_url:
            chk = self.check_for_updates()
            if not chk.get("ok") or not self.download_url:
                return {"ok": False, "error": "No downloadable release zip found on GitHub", "updater": self.snapshot()}

        if not self._validate_url(self.download_url):
            return {"ok": False, "error": "Blocked untrusted download URL", "updater": self.snapshot()}

        self.updating = True
        try:
            if TMP_DIR.exists():
                shutil.rmtree(TMP_DIR, ignore_errors=True)
            TMP_DIR.mkdir(parents=True, exist_ok=True)
            zip_path = TMP_DIR / "update.zip"
            extract_dir = TMP_DIR / "extracted"

            self.status = f"Downloading v{self.latest_version} from GitHub..."
            req = urllib.request.Request(
                self.download_url,
                headers={"User-Agent": f"CitizenBuddy/{APP_VERSION}"},
            )
            with urllib.request.urlopen(req, timeout=60) as resp, zip_path.open("wb") as out:
                shutil.copyfileobj(resp, out)

            self.status = "Extracting update package..."
            with zipfile.ZipFile(zip_path, "r") as zf:
                self._safe_extract(zf, extract_dir)

            payload_root = self._find_payload_root(extract_dir)
            if not (payload_root / "server").is_dir() or not (payload_root / "app").is_dir():
                raise RuntimeError("Downloaded archive is missing app/ or server/ folders")

            old_req_hash = _sha256_file(ROOT_DIR / "requirements.txt")

            self.status = "Installing updated files (keeping all your profiles & settings)..."
            for dname in ALLOWED_TOP_DIRS:
                src_dir = payload_root / dname
                if src_dir.is_dir():
                    shutil.copytree(src_dir, ROOT_DIR / dname, dirs_exist_ok=True)
            for fname in ALLOWED_TOP_FILES:
                src_file = payload_root / fname
                if src_file.is_file():
                    shutil.copy2(src_file, ROOT_DIR / fname)

            new_req_hash = _sha256_file(ROOT_DIR / "requirements.txt")
            if new_req_hash and new_req_hash != old_req_hash:
                self.status = "Updating Python packages..."
                local_app_data = os.environ.get("LOCALAPPDATA", "")
                candidates = []
                if local_app_data:
                    candidates.append(Path(local_app_data) / "CitizenBuddy" / "venv" / "Scripts" / "python.exe")
                candidates.append(ROOT_DIR / ".venv" / "Scripts" / "python.exe")
                candidates.append(Path(sys.executable))
                py_exe = next((p for p in candidates if p.is_file()), None)
                if py_exe is not None:
                    subprocess.run(
                        [str(py_exe), "-m", "pip", "install", "-r", str(ROOT_DIR / "requirements.txt"), "--quiet"],
                        cwd=str(ROOT_DIR),
                        creationflags=0x08000000 if os.name == "nt" else 0,
                        timeout=180,
                        check=False,
                    )

            shutil.rmtree(TMP_DIR, ignore_errors=True)
            self.status = f"Updated to v{self.latest_version}! Restarting Citizen Buddy..."
            self._schedule_relaunch()
            return {
                "ok": True,
                "restarting": True,
                "version": self.latest_version,
                "message": f"Updated to v{self.latest_version}! Restarting Citizen Buddy...",
                "updater": self.snapshot(),
            }
        except Exception as e:
            self.updating = False
            self.status = f"Update failed: {e}"
            shutil.rmtree(TMP_DIR, ignore_errors=True)
            return {"ok": False, "error": str(e), "updater": self.snapshot()}

    def _schedule_relaunch(self) -> None:
        def _go() -> None:
            time.sleep(0.8)
            launcher = ROOT_DIR / "Start Citizen Buddy.cmd"
            try:
                if launcher.exists() and os.name == "nt":
                    subprocess.Popen(
                        ["cmd.exe", "/c", str(launcher)],
                        cwd=str(ROOT_DIR),
                        creationflags=0x00000008 | 0x08000000,  # DETACHED_PROCESS | CREATE_NO_WINDOW
                        close_fds=True,
                    )
                else:
                    subprocess.Popen([sys.executable, str(ROOT_DIR / "server" / "run_silent.py")], cwd=str(ROOT_DIR))
            except Exception:
                pass
            time.sleep(0.4)
            os._exit(0)

        threading.Thread(target=_go, daemon=True).start()
