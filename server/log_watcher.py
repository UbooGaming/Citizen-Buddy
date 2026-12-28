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
NICKNAME_RE = re.compile(r'nickname="([^"]{2,32})"', re.IGNORECASE)
CHAR_NAME_RE = re.compile(r"<AccountLoginCharacterStatus_Character>.*?\-\s*name\s+([A-Za-z0-9_\-]{2,32})\s*\-", re.IGNORECASE)
JOIN_SHARD_RE = re.compile(r"shard\[([A-Za-z0-9_\-]+)\]", re.IGNORECASE)
UPDATE_SHARD_RE = re.compile(r"New Shard Id:\s*([A-Za-z0-9_\-]+)", re.IGNORECASE)
ZONE_RE = re.compile(r"(?:RequestLocationInventory|Zone|Location|ObjectContainer)[=:\s\"'\[]+([A-Za-z0-9_\- ]{3,48})", re.IGNORECASE)
DEATH_RE = re.compile(r"<Actor Death> CActor::Kill: '([^']+)' \[.*?\] in zone '([^']+)' killed by '([^']+)' \[.*?\] using '([^']+)'", re.IGNORECASE)
DESTROY_RE = re.compile(r"<Vehicle Destruction> CVehicle::OnAdvanceDestroyLevel: Vehicle '([^']+)' .*? in zone '([^']+)' .*? caused by '([^']+)'", re.IGNORECASE)
DESTROY_410_RE = re.compile(
    r"<Vehicle Destroyed>\s*Vehicle\s+'([^']+)'\s*\[[^\]]*\]\s*class\s+'([^']+)'.*?destroyed:\s*reason\s*\[([^\]]*)\]\s*level\s*\[[^\]]*\]\s*->\s*\[(\d+)\].*?killer\s+'([^']+)'",
    re.IGNORECASE,
)
ACTOR_DEAD_410_RE = re.compile(
    r"<\[ActorState\]\s*Dead>.*?Actor\s+'([^']+)'\s*\[[^\]]*\].*?ejected\s+from\s+zone\s+'([^']+)'",
    re.IGNORECASE,
)
SPAWN_RE = re.compile(r"<Spawn Flow>.*?player '([^']+)'", re.IGNORECASE)
MISSION_RE = re.compile(r"(?:Mission|Contract)\s+(Accepted|Completed|Failed|Abandoned|Updated|Shared)([^\r\n]{0,120})", re.IGNORECASE)
BLUEPRINT_AWARD_RE = re.compile(
    r"(?:Blueprint|Recipe)\s+(?:Awarded|Unlocked|Granted|Learned|Received)[:\s'\"]+([A-Za-z0-9_\-\s]{3,64})",
    re.IGNORECASE,
)


def format_shard_info(shard_id: str) -> Dict[str, str]:
    """Turn 'pub_use1b_13165946_410' into friendly region + short shard number."""
    if not shard_id or shard_id == "—":
        return {"region": "—", "short": "—"}
    s = shard_id.strip().rstrip(".")
    sl = s.lower()
    region = "PU"
    if "use1" in sl or "use2" in sl or "us_east" in sl:
        region = "US-East"
    elif "usw1" in sl or "usw2" in sl or "us_west" in sl:
        region = "US-West"
    elif "euw" in sl or "euc" in sl or "eu_" in sl:
        region = "EU"
    elif "apne" in sl or "apse" in sl or "ape1" in sl or "ape2" in sl or "asia" in sl:
        region = "Asia"
    elif "aus" in sl or "apse2" in sl:
        region = "AUS"
    parts = s.split("_")
    num = f"#{parts[-1]}" if parts and parts[-1].isdigit() else s
    return {"region": region, "short": f"{region} • Shard {num}"}


ZONE_FRIENDLY_NAMES: Dict[str, str] = {
    # Pyro Stations
    "RR_P1_L1": "Checkmate Station (PYR1)",
    "RR_P2_L1": "Gaslight (PYR2-L1)",
    "RR_P2_L4": "Dudley & Daughters (PYR2-L4)",
    "RR_P3_L1": "Starlight Service Station (PYR3-L1)",
    "RR_P3_L3": "Orbituary (PYR3)",
    "RR_P3_L4": "Patch City (PYR3-L4)",
    "RR_P4_L1": "Megumi Refueling (PYR4-L1)",
    "RR_P5_L1": "Endgame (PYR5-L1)",
    "RR_P5_L2": "Rat's Nest (PYR5-L2)",
    "RR_P6_L1": "Ruin Station (Terminus)",
    "RR_P6_L3": "Ruin Station (Terminus)",
    # Stanton Stations
    "RR_CRU_L1": "CRU-L1 Ambitious Dream",
    "RR_CRU_L4": "CRU-L4 Shallow Fields",
    "RR_CRU_L5": "CRU-L5 Beautiful Glen",
    "RR_HUR_L1": "HUR-L1 Green Glade",
    "RR_HUR_L2": "HUR-L2 Faithful Dream",
    "RR_HUR_L3": "HUR-L3 Thundering Express",
    "RR_HUR_L4": "HUR-L4 Melodic Fields",
    "RR_HUR_L5": "HUR-L5 High Course",
    "RR_ARC_L1": "ARC-L1 Wide Forest",
    "RR_ARC_L2": "ARC-L2 Lively Pathway",
    "RR_ARC_L3": "ARC-L3 Modern Express",
    "RR_ARC_L4": "ARC-L4 Faint Glen",
    "RR_ARC_L5": "ARC-L5 Yellow Core",
    "RR_MIC_L1": "MIC-L1 Shallow Frontier",
    "RR_MIC_L2": "MIC-L2 Long Forest",
    "RR_MIC_L3": "MIC-L3 Endless Odyssey",
    "RR_MIC_L4": "MIC-L4 Red Crossroads",
    "RR_MIC_L5": "MIC-L5 Modern Icarus",
}


def format_zone_name(raw_zone: str) -> str:
    z = (raw_zone or "").strip()
    if not z or z == "—":
        return "—"
    up = z.upper()
    if up in ZONE_FRIENDLY_NAMES:
        return ZONE_FRIENDLY_NAMES[up]
    for code, friendly in ZONE_FRIENDLY_NAMES.items():
        if code in up:
            return friendly
    return z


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
        self.kill_feed: Deque[Dict[str, Any]] = deque(maxlen=80)
        self.contracts: List[Dict[str, Any]] = []
        self.awarded_blueprints: List[str] = []
        self._last_ship_killer: Dict[str, tuple[str, str]] = {}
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
            self.kill_feed.clear()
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
        """Scan Game.log for session login/shard header, then parse recent tail events."""
        if not self.log_path or not self.log_path.exists():
            return
        try:
            size = self.log_path.stat().st_size
            read_from = max(0, size - 262_144)
            with self.log_path.open("r", encoding="utf-8", errors="ignore") as f:
                # Quick pass over header/login lines for handle & shard even in large logs
                if read_from > 0:
                    while True:
                        line = f.readline()
                        if not line:
                            break
                        if "nickname=" in line or "AccountLoginCharacterStatus_Character" in line or "<Join PU>" in line or "<Update Shard Id>" in line:
                            self._extract_identity_and_shard(line)
                        if f.tell() >= read_from:
                            break
                    f.seek(read_from)
                    f.readline()  # align to next full line
                while True:
                    line = f.readline()
                    if not line:
                        break
                    self._process_line(line)
                self._file_pos = f.tell()
            self._push_event("system", f"Attached to {self.channel} Game.log", str(self.log_path))
        except OSError:
            pass

    def _extract_identity_and_shard(self, line: str) -> None:
        m = NICKNAME_RE.search(line) or CHAR_NAME_RE.search(line)
        if m:
            self.player_handle = m.group(1).strip()
        sm = JOIN_SHARD_RE.search(line) or UPDATE_SHARD_RE.search(line)
        if sm:
            self.shard_id = sm.group(1).strip().rstrip(".")

    def _process_line(self, line: str) -> None:
        if not line:
            return
        ts_match = TS_RE.match(line)
        ts_short = ts_match.group(1)[11:19] if ts_match else time.strftime("%H:%M:%S")

        if "nickname=" in line or "AccountLoginCharacterStatus_Character" in line or "shard[" in line or "New Shard Id:" in line:
            self._extract_identity_and_shard(line)

        dm = DEATH_RE.search(line)
        if dm:
            victim, zone, killer, weapon = dm.groups()
            self.last_zone = zone
            me = self.player_handle.lower()
            is_my_death = victim.lower() == me
            is_my_kill = killer.lower() == me and not is_my_death
            if is_my_death:
                self.deaths += 1
            elif is_my_kill:
                self.kills += 1
            self.kill_feed.appendleft(
                {
                    "time": ts_short,
                    "kind": "death" if is_my_death else ("kill" if is_my_kill else "nearby"),
                    "killer": killer,
                    "victim": victim,
                    "weapon": weapon.replace("_", " "),
                    "zone": zone,
                    "involves_me": is_my_death or is_my_kill,
                }
            )
            self._push_event(
                "combat",
                f"{victim} incapacitated by {killer}",
                f"Zone: {zone} • Weapon: {weapon}",
                ts_short,
            )
            return

        vm410 = DESTROY_410_RE.search(line)
        if vm410:
            veh_id, veh_cls, reason, lvl, killer = vm410.groups()
            self.vehicle_destructions += 1
            me = self.player_handle.lower()
            clean_cls = veh_cls.replace("_", " ")
            soft = lvl == "1"
            self._last_ship_killer[veh_id] = (killer, clean_cls)
            is_my_kill = killer.lower() == me
            if is_my_kill:
                self.kills += 1
            self.kill_feed.appendleft(
                {
                    "time": ts_short,
                    "kind": "kill" if is_my_kill else "ship",
                    "killer": killer,
                    "victim": f"{clean_cls} ({'Soft Death' if soft else 'Destroyed'})",
                    "weapon": reason or "Combat",
                    "zone": format_zone_name(self.last_zone),
                    "involves_me": is_my_kill,
                }
            )
            self._push_event(
                "ship",
                f"{clean_cls} destroyed by {killer}",
                f"Reason: {reason} • Level {lvl}",
                ts_short,
            )
            return

        ad410 = ACTOR_DEAD_410_RE.search(line)
        if ad410:
            victim, zone_id = ad410.groups()
            me = self.player_handle.lower()
            is_my_death = victim.lower() == me
            killer, ship_cls = self._last_ship_killer.get(zone_id, ("Unknown", zone_id.replace("_", " ")))
            is_my_kill = killer.lower() == me and not is_my_death
            if is_my_death:
                self.deaths += 1
            self.kill_feed.appendleft(
                {
                    "time": ts_short,
                    "kind": "death" if is_my_death else ("kill" if is_my_kill else "nearby"),
                    "killer": killer,
                    "victim": victim,
                    "weapon": ship_cls,
                    "zone": format_zone_name(self.last_zone),
                    "involves_me": is_my_death or is_my_kill,
                }
            )
            self._push_event(
                "combat",
                f"{victim} killed by {killer}",
                f"Ship: {ship_cls}",
                ts_short,
            )
            return

        vm = DESTROY_RE.search(line)
        if vm:
            veh, zone, cause = vm.groups()
            self.vehicle_destructions += 1
            self.last_zone = zone
            me = self.player_handle.lower()
            soft = "destroy level 1" in line.lower() or "soft" in line.lower()
            self.kill_feed.appendleft(
                {
                    "time": ts_short,
                    "kind": "ship",
                    "killer": cause,
                    "victim": f"{veh.replace('_', ' ')} ({'Soft Death' if soft else 'Destroyed'})",
                    "weapon": "Vehicle Destruction",
                    "zone": zone,
                    "involves_me": cause.lower() == me or me in veh.lower(),
                }
            )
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

        if "Blueprint" in line or "Recipe" in line:
            bm = BLUEPRINT_AWARD_RE.search(line)
            if bm:
                bp_name = bm.group(1).strip().strip("'\"")
                if bp_name and bp_name not in self.awarded_blueprints:
                    self.awarded_blueprints.append(bp_name)
                    self._push_event("contract", f"Blueprint Unlocked: {bp_name}", "Auto-detected in Game.log", ts_short)

        if "Mission" in line or "Contract" in line:
            mm = MISSION_RE.search(line)
            if mm:
                status_word = mm.group(1).strip().upper()
                tail = mm.group(2).strip(" :-\"'")
                text = mm.group(0).strip()
                self._push_event("contract", text[:72], text, ts_short)
                if status_word in ("ACCEPTED", "COMPLETED", "FAILED", "ABANDONED"):
                    pay_m = re.search(r"(\d[\d,]*\s*aUEC)", tail, re.IGNORECASE)
                    self.contracts.insert(0, {
                        "title": tail[:90] or text[:90],
                        "status": status_word,
                        "payout": pay_m.group(1) if pay_m else "",
                        "time": ts_short,
                    })
                    self.contracts = self.contracts[:80]
                return

        if "RequestLocationInventory" in line:
            zm = ZONE_RE.search(line)
            if zm:
                self.last_zone = format_zone_name(zm.group(1).strip())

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
                            while True:
                                line = f.readline()
                                if not line:
                                    break
                                self._process_line(line)
                            self._file_pos = f.tell()
                except OSError:
                    pass
            await asyncio.sleep(1.0)

    def snapshot(self) -> Dict[str, Any]:
        sinfo = format_shard_info(self.shard_id)
        return {
            "channel": self.channel,
            "log_path": str(self.log_path) if self.log_path else None,
            "player_handle": self.player_handle,
            "shard_id": self.shard_id,
            "shard_region": sinfo["region"],
            "shard_label": sinfo["short"],
            "last_zone": format_zone_name(self.last_zone),
            "session_uptime_sec": int(time.time() - self.session_start),
            "kills": self.kills,
            "deaths": self.deaths,
            "vehicle_destructions": self.vehicle_destructions,
            "kill_feed": list(self.kill_feed)[:60],
            "events": list(self.events)[:80],
            "awarded_blueprints": list(self.awarded_blueprints),
            "contract_events": list(self.contracts)[:40],
        }
