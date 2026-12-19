"""
Auto-detection of Star Citizen installations across all drives,
plus safe backup and one-click toggling of native gRPC telemetry in USER.cfg.
"""
from __future__ import annotations

import os
import re
import shutil
import string
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

TELEMETRY_BLOCK_START = "; --- Citizen Buddy Telemetry Start ---"
TELEMETRY_BLOCK_END = "; --- Citizen Buddy Telemetry End ---"

TELEMETRY_LINES = [
    TELEMETRY_BLOCK_START,
    "grpc.client.server.enabled = 1",
    "grpc.client.server.address = 127.0.0.1:2942",
    "server.game.telemetry.stream.interval.ms = 16",
    TELEMETRY_BLOCK_END,
]

COMMON_SUBPATHS = [
    r"Program Files\Roberts Space Industries\StarCitizen",
    r"Roberts Space Industries\StarCitizen",
    r"Games\Roberts Space Industries\StarCitizen",
    r"Games\StarCitizen",
    r"StarCitizen",
]

KNOWN_CHANNELS = ("LIVE", "PTU", "EPTU", "HOTFIX", "TECH-PREVIEW")


def _iter_windows_drives() -> List[str]:
    drives: List[str] = []
    for letter in string.ascii_uppercase:
        root = f"{letter}:\\"
        if os.path.exists(root):
            drives.append(root)
    return drives


def _parse_telemetry_status(user_cfg: Path) -> Dict[str, Any]:
    if not user_cfg.exists():
        return {"exists": False, "enabled": False, "address": "127.0.0.1:2942", "interval_ms": 16}

    try:
        text = user_cfg.read_text(encoding="utf-8", errors="ignore")
    except OSError:
        return {"exists": True, "enabled": False, "address": "127.0.0.1:2942", "interval_ms": 16}

    enabled = False
    address = "127.0.0.1:2942"
    interval_ms = 16

    for raw_line in text.splitlines():
        line = raw_line.split(";", 1)[0].split("--", 1)[0].strip()
        if not line or "=" not in line:
            continue
        k, v = [p.strip() for p in line.split("=", 1)]
        kl = k.lower()
        if kl in ("grpc.client.server.enabled", "server.game.telemetry.enabled"):
            enabled = v in ("1", "true", "yes")
        elif kl == "grpc.client.server.address":
            address = v
        elif kl == "server.game.telemetry.stream.interval.ms":
            try:
                interval_ms = int(v)
            except ValueError:
                pass

    return {
        "exists": True,
        "enabled": enabled,
        "address": address,
        "interval_ms": interval_ms,
    }


def detect_installations(extra_roots: Optional[List[str]] = None) -> List[Dict[str, Any]]:
    """Scan all drives (plus any user-added folders) for Star Citizen channel folders."""
    seen: set[str] = set()
    installs: List[Dict[str, Any]] = []

    candidate_roots: List[Path] = []
    if extra_roots:
        for r in extra_roots:
            if r:
                candidate_roots.append(Path(r))

    for drive in _iter_windows_drives():
        for sub in COMMON_SUBPATHS:
            p = Path(drive) / sub
            if p.exists() and p.is_dir():
                candidate_roots.append(p)

    for root in candidate_roots:
        if not root.exists() or not root.is_dir():
            continue

        # Check if root itself is a channel folder (e.g. user added ...\LIVE directly)
        subdirs = [root] if (root / "Game.log").exists() or (root / "Bin64").exists() else []
        try:
            for child in root.iterdir():
                if child.is_dir():
                    subdirs.append(child)
        except OSError:
            continue

        for ch_dir in subdirs:
            norm = str(ch_dir.resolve()).lower()
            if norm in seen:
                continue

            has_game_log = (ch_dir / "Game.log").exists()
            has_bin = (ch_dir / "Bin64").exists()
            has_data = (ch_dir / "Data.p4k").exists()
            if not (has_game_log or has_bin or has_data or ch_dir.name.upper() in KNOWN_CHANNELS):
                continue

            seen.add(norm)
            game_log = ch_dir / "Game.log"
            user_cfg = ch_dir / "USER.cfg"
            log_mtime = 0.0
            log_size = 0
            if game_log.exists():
                try:
                    st = game_log.stat()
                    log_mtime = st.st_mtime
                    log_size = st.st_size
                except OSError:
                    pass

            telem = _parse_telemetry_status(user_cfg)
            installs.append(
                {
                    "id": norm,
                    "channel": ch_dir.name.upper(),
                    "path": str(ch_dir.resolve()),
                    "has_game_log": has_game_log,
                    "game_log_path": str(game_log.resolve()) if has_game_log else None,
                    "log_mtime": log_mtime,
                    "log_last_played": (
                        datetime.fromtimestamp(log_mtime).strftime("%Y-%m-%d %H:%M")
                        if log_mtime > 0
                        else "Never"
                    ),
                    "log_size_mb": round(log_size / (1024 * 1024), 2),
                    "telemetry": telem,
                }
            )

    # Sort by most recently played Game.log first, then LIVE preference
    installs.sort(
        key=lambda x: (x["log_mtime"], 1 if x["channel"] == "LIVE" else 0),
        reverse=True,
    )
    return installs


def toggle_user_cfg_telemetry(
    channel_path: str,
    enable: bool,
    address: str = "127.0.0.1:2942",
    interval_ms: int = 16,
) -> Dict[str, Any]:
    """Safely enable or disable Star Citizen gRPC telemetry in USER.cfg with timestamped backup."""
    ch_dir = Path(channel_path)
    if not ch_dir.exists() or not ch_dir.is_dir():
        return {"ok": False, "error": f"Folder does not exist: {channel_path}"}

    user_cfg = ch_dir / "USER.cfg"
    backup_path: Optional[str] = None

    existing_text = ""
    if user_cfg.exists():
        existing_text = user_cfg.read_text(encoding="utf-8", errors="ignore")
        ts = datetime.now().strftime("%Y%m%d-%H%M%S")
        backup = ch_dir / f"USER.cfg.before-citizen-buddy-{ts}"
        shutil.copy2(user_cfg, backup)
        backup_path = str(backup)

    # Remove any previous Citizen Buddy block and any standalone telemetry lines
    cleaned_lines: List[str] = []
    inside_block = False
    telemetry_key_re = re.compile(
        r"^\s*(grpc\.client\.server\.enabled|grpc\.client\.server\.address|"
        r"server\.game\.telemetry\.stream\.interval\.ms|server\.game\.telemetry\.enabled|"
        r"server\.game\.telemetry\.trigger\.actions\.enabled|server\.game\.telemetry\.debug\.displayinfo)\s*=",
        re.IGNORECASE,
    )

    for line in existing_text.splitlines():
        stripped = line.strip()
        if stripped == TELEMETRY_BLOCK_START:
            inside_block = True
            continue
        if stripped == TELEMETRY_BLOCK_END:
            inside_block = False
            continue
        if inside_block:
            continue
        if telemetry_key_re.match(line):
            continue
        cleaned_lines.append(line)

    # Trim trailing blank lines
    while cleaned_lines and not cleaned_lines[-1].strip():
        cleaned_lines.pop()

    if enable:
        if cleaned_lines:
            cleaned_lines.append("")
        cleaned_lines.extend(
            [
                TELEMETRY_BLOCK_START,
                "grpc.client.server.enabled = 1",
                f"grpc.client.server.address = {address}",
                "server.game.telemetry.enabled = 1",
                "server.game.telemetry.trigger.actions.enabled = 1",
                "server.game.telemetry.debug.displayinfo = 1",
                f"server.game.telemetry.stream.interval.ms = {int(interval_ms)}",
                TELEMETRY_BLOCK_END,
            ]
        )

    new_content = "\n".join(cleaned_lines) + ("\n" if cleaned_lines else "")
    user_cfg.write_text(new_content, encoding="utf-8")

    return {
        "ok": True,
        "enabled": enable,
        "user_cfg": str(user_cfg),
        "backup": backup_path,
        "telemetry": _parse_telemetry_status(user_cfg),
    }
