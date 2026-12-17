"""
Live Star Citizen Game.log watcher and event parser.

Auto-detects the most recently active Game.log, reads recent history on startup,
and tails new lines in real time for shard/server ID, player handle, location,
ship spawns, actor deaths/kills, and contract activity.
"""
from __future__ import annotations

import asyncio
import re
import time
from collections import deque
from pathlib import Path
from typing import Any, Deque, Dict, List, Optional

TS_RE = re.compile(r"^<(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d+Z)>")
HANDLE_RE = re.compile(r"(?:AccountLoginCharacterStatus|Nickname|PlayerName|handle)[=:\s\"']+([A-Za-z0-9_\-]{3,32})", re.IGNORECASE)
SHARD_RE = re.compile(r"(?:shard|server|instance)[_\s]?(?:id|name)?[=:\s\"']+([A-Za-z0-9_\-\.]{4,48})", re.IGNORECASE)
ZONE_RE = re.compile(r"(?:RequestLocationInventory|Zone|Location|ObjectContainer)[=:\s\"'\[]+([A-Za-z0-9_\- ]{3,48})", re.IGNORECASE)
DEATH_RE = re.compile(r"<Actor Death> CActor::Kill: '([^']+)' \[.*?\] in zone '([^']+)' killed by '([^']+)' \[.*?\] using '([^']+)'", re.IGNORECASE)
DESTROY_RE = re.compile(r"<Vehicle Destruction> CVehicle::OnAdvanceDestroyLevel: Vehicle '([^']+)' .*? in zone '([^']+)' .*? caused by '([^']+)'", re.IGNORECASE)
SPAWN_RE = re.compile(r"<Spawn Flow>.*?player '([^']+)'", re.IGNORECASE)
MISSION_RE = re.compile(r"(?:Mission|Contract)\s+(?:Accepted|Completed|Failed|Updated|Shared)[^\r\n]{0,120}", re.IGNORECASE)


class GameLogWatcher:
    def __init__(self) -> None:
        self.log_path: Optional[Path] = None
        self.channel: str = "UNKNOWN"
        self.player_handle: str = "Citizen"
        self.shard_id: str = "—"
        self.last_zone: str = "—"
        self.session_start: float = time.time()
        self.kills: int = 0
        self.deaths: int = 0
        self.vehicle_destructions: int = 0
        self.events: Deque[Dict[str, Any]] = deque(maxlen=150)
        self.contracts: List[Dict[str, Any]] = []
        self._file_pos: int = 0
        self._stop = False

    def set_log_path(self, path: Optional[str], channel: str = "LIVE") -> None:
        if not path:
            self.log_path = None
            return
        p = Path(path)
        if self.log_path != p:
            self.log_path = p
            self.channel = channel
            self._file_pos = 0
            self.events.clear()
            self._parse_initial_tail()

    def stop(self) -> None:
        self._stop = True

    def _push_event(self, kind: str, title: str, detail: str = "", ts: Optional[str] = None) -> None:
        self.events.appendleft(
            {
                "time": ts or time.strftime("%H:%M:%S"),
                "kind": kind,  # info | combat | ship | contract | system
                "title": title,
                "detail": detail,
            }
        )

    def _parse_initial_tail(self) -> None:
        """Read the last ~256KB of Game.log on startup so recent context is immediately populated."""
        if not self.log_path or not self.log_path.exists():
            return
        try:
            size = self.log_path.stat().st_size
            read_from = max(0, size - 262_144)
            with self.log_path.open("r", encoding="utf-8", errors="ignore") as f:
                if read_from > 0:
                    f.seek(read_from)
                    f.readline()  # align to next full line
                for line in f:
                    self._process_line(line)
                self._file_pos = f.tell()
            self._push_event("system", f"Attached to {self.channel} Game.log", str(self.log_path))
        except OSError:
            pass

    def _process_line(self, line: str) -> None:
        if not line:
            return
        ts_match = TS_RE.match(line)
        ts_short = ts_match.group(1)[11:19] if ts_match else time.strftime("%H:%M:%S")

        if "AccountLoginCharacterStatus" in line or "Nickname" in line:
            m = HANDLE_RE.search(line)
            if m and len(m.group(1)) >= 3 and m.group(1).lower() not in ("true", "false", "null", "none"):
                self.player_handle = m.group(1)

        if "shard" in line.lower() and ("pub_" in line.lower() or "use1" in line.lower() or "euw1" in line.lower() or "apne" in line.lower() or "shard" in line.lower()):
            m = SHARD_RE.search(line)
            if m and len(m.group(1)) >= 5:
                self.shard_id = m.group(1)

        dm = DEATH_RE.search(line)
        if dm:
            victim, zone, killer, weapon = dm.groups()
            self.last_zone = zone
            if victim.lower() == self.player_handle.lower():
                self.deaths += 1
            elif killer.lower() == self.player_handle.lower():
                self.kills += 1
            self._push_event(
                "combat",
                f"{victim} incapacitated by {killer}",
                f"Zone: {zone} • Weapon: {weapon}",
                ts_short,
            )
            return

        vm = DESTROY_RE.search(line)
        if vm:
            veh, zone, cause = vm.groups()
            self.vehicle_destructions += 1
            self.last_zone = zone
            self._push_event(
                "ship",
                f"Vehicle Destroyed: {veh}",
                f"Zone: {zone} • Cause: {cause}",
                ts_short,
            )
            return

        sm = SPAWN_RE.search(line)
        if sm:
            self._push_event("info", f"Spawn Flow: {sm.group(1)}", "Character spawned in verse", ts_short)
            return

        if "Mission" in line or "Contract" in line:
            mm = MISSION_RE.search(line)
            if mm:
                text = mm.group(0).strip()
                self._push_event("contract", text[:72], text, ts_short)
                return

        if "RequestLocationInventory" in line:
            zm = ZONE_RE.search(line)
            if zm:
                self.last_zone = zm.group(1).strip()

    async def run_forever(self) -> None:
        while not self._stop:
            if self.log_path and self.log_path.exists():
                try:
                    size = self.log_path.stat().st_size
                    if size < self._file_pos:
                        # Log rotated / new SC launch
                        self._file_pos = 0
                        self.session_start = time.time()
                        self._push_event("system", "New Star Citizen session detected", str(self.log_path))
                    if size > self._file_pos:
                        with self.log_path.open("r", encoding="utf-8", errors="ignore") as f:
                            f.seek(self._file_pos)
                            for line in f:
                                self._process_line(line)
                            self._file_pos = f.tell()
                except OSError:
                    pass
            await asyncio.sleep(1.0)

    def snapshot(self) -> Dict[str, Any]:
        return {
            "channel": self.channel,
            "log_path": str(self.log_path) if self.log_path else None,
            "player_handle": self.player_handle,
            "shard_id": self.shard_id,
            "last_zone": self.last_zone,
            "session_uptime_sec": int(time.time() - self.session_start),
            "kills": self.kills,
            "deaths": self.deaths,
            "vehicle_destructions": self.vehicle_destructions,
            "events": list(self.events)[:80],
        }
