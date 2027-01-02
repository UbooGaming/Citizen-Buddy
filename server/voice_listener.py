"""
Citizen Buddy — Windows Native Offline Voice Control Engine.

Uses Windows' built-in .NET `System.Speech.Recognition.SpeechRecognitionEngine`
(ships with every Windows 10/11 PC, zero external installs, 100% offline).
Runs an exact-grammar recognizer on the Windows Default Recording Device so
cockpit voice commands work reliably even when Star Citizen is fullscreen or
Citizen Buddy is minimized / controlled from a tablet.
"""
from __future__ import annotations

import json
import logging
import os
import subprocess
import threading
import time
from typing import Any, Callable, Dict, List, Optional

logger = logging.getLogger("citizen_buddy.voice")

# All cockpit voice commands: (phrases, cmd_type, target, hold_ms, reply)
VOICE_COMMAND_DEFS: List[Dict[str, Any]] = [
    {"phrases": ["flight ready", "start ship", "power up", "ready to fly"], "type": "action", "id": "flight_ready", "reply": "Flight ready"},
    {"phrases": ["toggle power", "ship power", "power off", "power on", "turn power off", "turn power on", "shut down ship"], "type": "action", "id": "toggle_power", "reply": "Power toggled"},
    {"phrases": ["engines off", "engines on", "turn off engines", "turn on engines", "shut down engines", "toggle engines", "engines", "thrusters"], "type": "action", "id": "toggle_engines", "reply": "Engines toggled"},
    {"phrases": ["shields front", "front shield", "shield front"], "type": "action", "id": "shield_front", "reply": "Shields forward"},
    {"phrases": ["shields back", "rear shield", "back shield"], "type": "action", "id": "shield_back", "reply": "Shields aft"},
    {"phrases": ["shields left", "left shield"], "type": "action", "id": "shield_left", "reply": "Shields port"},
    {"phrases": ["shields right", "right shield"], "type": "action", "id": "shield_right", "reply": "Shields starboard"},
    {"phrases": ["balance shields", "reset shields", "equal shields"], "type": "action", "id": "shield_reset", "reply": "Shields balanced"},
    {"phrases": ["toggle shields", "shields up", "shields down", "shields off", "shields on"], "type": "action", "id": "toggle_shields", "reply": "Shields toggled"},
    {"phrases": ["weapons off", "weapons on", "arm weapons", "disarm weapons", "toggle weapons"], "type": "action", "id": "toggle_weapons", "reply": "Weapons toggled"},
    {"phrases": ["master mode", "nav mode", "scm mode", "switch mode"], "type": "action", "id": "toggle_master_mode", "reply": "Switching master mode"},
    {"phrases": ["landing gear", "gear up", "gear down", "toggle gear", "drop gear", "lower gear", "raise gear", "deploy gear", "retract gear", "landing gear down", "landing gear up"], "type": "action", "id": "toggle_landing_gear", "reply": "Landing gear"},
    {"phrases": ["atc land", "request landing", "call atc", "landing services", "open hangar", "request hangar"], "type": "action", "id": "request_landing", "reply": "Calling landing services"},
    {"phrases": ["vtol on", "vtol off", "toggle vtol", "vtol"], "type": "action", "id": "toggle_vtol", "reply": "VTOL toggled"},
    {"phrases": ["lights on", "lights off", "turn lights on", "turn lights off", "exterior lights", "headlights"], "type": "action", "id": "toggle_lights", "reply": "Lights toggled"},
    {"phrases": ["ext doors", "exterior doors", "open doors", "close doors", "open ramp", "close ramp"], "type": "action", "id": "toggle_doors", "reply": "Doors toggled"},
    {"phrases": ["unlock ship", "unlock all doors", "unlock doors"], "type": "action", "id": "unlock_doors", "reply": "Ship doors unlocked"},
    {"phrases": ["port locks", "lock ports", "unlock ports", "lock ship", "lock doors", "toggle door locks"], "type": "action", "id": "toggle_locks", "reply": "Door locks toggled"},
    {"phrases": ["coupled on", "coupled off", "toggle coupled", "decoupled", "decouple", "coupled"], "type": "action", "id": "toggle_coupled", "reply": "Coupled mode toggled"},
    {"phrases": ["cruise control", "cruise on", "cruise off", "toggle cruise"], "type": "action", "id": "toggle_cruise", "reply": "Cruise control"},
    {"phrases": ["engage quantum", "quantum jump", "spool quantum", "quantum drive"], "type": "action", "id": "toggle_quantum", "reply": "Quantum"},
    {"phrases": ["ping scan", "radar ping", "scan ping"], "type": "action", "id": "ping_scan", "hold_ms": 1500, "reply": "Pinging"},
    {"phrases": ["scan mode", "toggle scan"], "type": "action", "id": "scan_mode", "reply": "Scan mode"},
    {"phrases": ["launch decoy", "decoy", "flares"], "type": "action", "id": "launch_decoy", "reply": "Launching decoy"},
    {"phrases": ["launch noise", "chaff", "noise field"], "type": "action", "id": "launch_noise", "reply": "Noise field deployed"},
    {"phrases": ["next sub target", "sub target", "next component"], "type": "action", "id": "subtarget_next", "reply": "Next component"},
    {"phrases": ["reset hull", "reset sub target"], "type": "action", "id": "subtarget_reset", "reply": "Target reset to hull"},
    {"phrases": ["cycle hostiles", "next hostile", "target hostile", "nearest hostile", "hostiles"], "type": "action", "id": "cycle_hostiles", "reply": "Cycling hostiles"},
    {"phrases": ["lock target", "target reticle", "select target"], "type": "action", "id": "target_reticle", "reply": "Target locked"},
    {"phrases": ["exit seat", "leave seat", "stand up"], "type": "action", "id": "exit_seat", "reply": "Exiting seat"},
    {"phrases": ["power weapons", "max weapons"], "type": "action", "id": "power_weapons", "reply": "Power to weapons"},
    {"phrases": ["power engines", "max engines"], "type": "action", "id": "power_engines", "reply": "Power to engines"},
    {"phrases": ["power shields", "max shields"], "type": "action", "id": "power_shields", "reply": "Power to shields"},
    {"phrases": ["reset power", "balance power"], "type": "action", "id": "power_reset", "reply": "Power balanced"},
    {"phrases": ["take photo", "screenshot", "snap picture"], "type": "photo", "id": "photo", "reply": "Lossless photo captured"},
    {"phrases": ["accept invite"], "type": "key", "key": "[", "reply": "Accepted"},
    {"phrases": ["decline invite"], "type": "key", "key": "]", "reply": "Declined"},
    {"phrases": ["salute"], "type": "emote", "cmd": "/salute", "reply": "Saluting"},
    {"phrases": ["wave"], "type": "emote", "cmd": "/wave", "reply": "Waving"},
    {"phrases": ["dance"], "type": "emote", "cmd": "/dance", "reply": "Dancing"},
    {"phrases": ["guide me to my body", "navigate to my body", "find my body", "last death"], "type": "client_cmd", "id": "nav_death", "reply": "Checking last known death marker"},
    {"phrases": ["what time is it here", "local time", "when is sunrise", "when is sunset"], "type": "client_cmd", "id": "speak_astro", "reply": ""},
    {"phrases": ["where am i", "show location"], "type": "client_cmd", "id": "show_location", "reply": "Checking location"},
    {"phrases": ["scan blueprints", "scan my blueprints", "ocr blueprints"], "type": "client_cmd", "id": "scan_blueprints", "reply": "Scanning blueprints"},
]

# Build fast phrase -> command lookup
PHRASE_TO_CMD: Dict[str, Dict[str, Any]] = {}
for _cmd in VOICE_COMMAND_DEFS:
    for _p in _cmd["phrases"]:
        PHRASE_TO_CMD[_p.lower()] = _cmd


_PS_VOICE_SCRIPT = r"""
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech
$phrasesJson = $env:CB_VOICE_PHRASES
$phrases = $phrasesJson | ConvertFrom-Json
$rec = New-Object System.Speech.Recognition.SpeechRecognitionEngine
$rec.SetInputToDefaultAudioDevice()
$choices = New-Object System.Speech.Recognition.Choices
$choices.Add([string[]]$phrases)
$gb = New-Object System.Speech.Recognition.GrammarBuilder
$gb.Append($choices)
$grammar = New-Object System.Speech.Recognition.Grammar($gb)
$rec.LoadGrammar($grammar)
[Console]::Out.WriteLine('READY:' + $rec.RecognizerInfo.Name)
[Console]::Out.Flush()
while ($true) {
    $res = $rec.Recognize()
    if ($null -ne $res) {
        $conf = [Math]::Round($res.Confidence, 3)
        $txt = $res.Text
        [Console]::Out.WriteLine("HEARD:$conf|$txt")
        [Console]::Out.Flush()
    }
}
"""


class NativeVoiceListener:
    """Runs Windows System.Speech.Recognition in a hidden PowerShell subprocess."""

    def __init__(self, on_command: Callable[[Dict[str, Any], str, float], None]) -> None:
        self._on_command = on_command
        self._lock = threading.Lock()
        self._proc: Optional[subprocess.Popen] = None
        self._thread: Optional[threading.Thread] = None
        self._ready_event = threading.Event()
        self.listening = False
        self.wake_word = ""
        self.engine_name = ""
        self.last_heard = ""
        self.last_reply = ""
        self.last_confidence = 0.0
        self.last_ts = 0.0
        self.last_client_cmd = ""
        self.last_client_cmd_ts = 0.0
        self.last_error = ""

    def start(self, wake_word: str = "") -> Dict[str, Any]:
        if os.name != "nt":
            self.last_error = "Native voice control requires Windows"
            return {"ok": False, "error": self.last_error}

        self.stop()
        ww = (wake_word or "").strip().lower()
        phrases: List[str] = []
        for p in PHRASE_TO_CMD.keys():
            phrases.append(f"{ww} {p}" if ww else p)

        env = dict(os.environ)
        env["CB_VOICE_PHRASES"] = json.dumps(phrases)

        creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        try:
            proc = subprocess.Popen(
                ["powershell", "-NoProfile", "-WindowStyle", "Hidden", "-Command", _PS_VOICE_SCRIPT],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                encoding="utf-8",
                errors="replace",
                env=env,
                creationflags=creationflags,
            )
        except Exception as exc:
            self.last_error = f"Could not start Windows Speech engine: {exc}"
            return {"ok": False, "error": self.last_error}

        with self._lock:
            self._proc = proc
            self.listening = True
            self.wake_word = ww
            self.engine_name = ""
            self.last_error = ""
            self._ready_event.clear()

        self._thread = threading.Thread(target=self._read_loop, args=(proc, ww), daemon=True)
        self._thread.start()

        # Wait briefly for READY: or early process exit so failures report ok: False cleanly (N4)
        self._ready_event.wait(timeout=3.5)
        if not self.listening or not self.engine_name:
            err = self.last_error or "Windows Speech engine failed to initialize"
            self.stop()
            return {"ok": False, "listening": False, "error": err}
        return {"ok": True, "listening": True, "engine": self.engine_name, "message": f"Windows Native Voice Control ON ({self.engine_name})"}

    def stop(self) -> Dict[str, Any]:
        with self._lock:
            self.listening = False
            proc = self._proc
            self._proc = None
        if proc is not None:
            try:
                proc.terminate()
                proc.wait(timeout=1.5)
            except Exception:
                try:
                    proc.kill()
                except Exception:
                    pass
        return {"ok": True, "listening": False, "message": "Voice Control OFF"}

    def _read_loop(self, proc: subprocess.Popen, ww: str) -> None:
        try:
            assert proc.stdout is not None
            for raw_line in proc.stdout:
                line = raw_line.strip()
                if not line:
                    continue
                if line.startswith("READY:"):
                    self.engine_name = line[6:].strip()
                    self._ready_event.set()
                    logger.info("Native Voice Control ready (%s)", self.engine_name)
                elif line.startswith("HEARD:"):
                    payload = line[6:]
                    if "|" not in payload:
                        continue
                    conf_s, text = payload.split("|", 1)
                    try:
                        conf = float(conf_s)
                    except ValueError:
                        conf = 0.0
                    clean = text.strip().lower()
                    if ww and clean.startswith(ww + " "):
                        clean = clean[len(ww) + 1:].strip()
                    # Confidence filter (>= 0.72 avoids background chatter false triggers)
                    if conf < 0.72:
                        continue
                    cmd = PHRASE_TO_CMD.get(clean)
                    if not cmd:
                        continue
                    now = time.time()
                    # 1.2s debounce per command
                    if clean == self.last_heard and (now - self.last_ts) < 1.2:
                        continue
                    self.last_heard = text.strip()
                    self.last_reply = cmd.get("reply", "")
                    self.last_confidence = conf
                    self.last_ts = now
                    if cmd.get("type") == "client_cmd" and cmd.get("id"):
                        self.last_client_cmd = str(cmd["id"])
                        self.last_client_cmd_ts = now
                    try:
                        self._on_command(cmd, text.strip(), conf)
                    except Exception as exc:
                        logger.warning("Voice command dispatch error: %s", exc)
        except Exception as exc:
            if self.listening:
                self.last_error = str(exc)
        finally:
            if proc.stderr is not None:
                try:
                    err = proc.stderr.read().strip()
                    if err and self.listening:
                        self.last_error = err.splitlines()[-1][:180]
                except Exception:
                    pass
            with self._lock:
                if self._proc is proc:
                    self._proc = None
                    self.listening = False
            self._ready_event.set()

    def snapshot(self) -> Dict[str, Any]:
        return {
            "listening": self.listening,
            "engine": self.engine_name or "Windows Native Speech",
            "wake_word": self.wake_word,
            "last_heard": self.last_heard,
            "last_reply": self.last_reply,
            "last_confidence": self.last_confidence,
            "last_ts": self.last_ts,
            "last_client_cmd": self.last_client_cmd,
            "last_client_cmd_ts": self.last_client_cmd_ts,
            "last_error": self.last_error,
        }
