/**
 * Family-Friendly Ship Computer (Co-Pilot Voice), Voice Control (Speech-to-Action),
 * Chime Alerts, and Audio Input/Output Device Routing.
 * Uses built-in Web Speech API, Web Audio API, and MediaDevices — zero installs required.
 */

const cooldowns = new Map();
const notifiedRefinery = new Set();
let refinerySeeded = false;

let preferredOutputId = "";
let recognition = null;
let browserVoiceActive = false;
let voiceListening = false;
let nativeVoiceActive = false;
let lastNativeVoiceTs = 0;
let lastNativeClientCmdTs = 0;
let activeMicStream = null;
let onVoiceHeardCb = null;
let onVoiceStatusCb = null;

export function setAudioOutputDevice(deviceId) {
  preferredOutputId = deviceId || "";
}

export function getAudioOutputDevice() {
  return preferredOutputId;
}

export async function applySinkId(audioEl) {
  if (!audioEl || !preferredOutputId || typeof audioEl.setSinkId !== "function") return;
  try {
    await audioEl.setSinkId(preferredOutputId);
  } catch {
    // ignore unsupported sink
  }
}

export async function listAudioDevices(requestPermission = false) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
    return { inputs: [], outputs: [], error: "Audio device selection is not supported in this browser" };
  }
  if (requestPermission) {
    try {
      const tmp = await navigator.mediaDevices.getUserMedia({ audio: true });
      tmp.getTracks().forEach((t) => t.stop());
    } catch (e) {
      return { inputs: [], outputs: [], error: "Microphone permission was denied" };
    }
  }
  try {
    const devs = await navigator.mediaDevices.enumerateDevices();
    const inputs = devs
      .filter((d) => d.kind === "audioinput")
      .map((d, i) => ({ id: d.deviceId, label: d.label || `Microphone ${i + 1}` }));
    const outputs = devs
      .filter((d) => d.kind === "audiooutput")
      .map((d, i) => ({ id: d.deviceId, label: d.label || `Speaker / Output ${i + 1}` }));
    return { inputs, outputs, error: "" };
  } catch (e) {
    return { inputs: [], outputs: [], error: String(e) };
  }
}

export async function playChime(volume = 0.6) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    if (preferredOutputId && typeof ctx.setSinkId === "function") {
      try { await ctx.setSinkId(preferredOutputId); } catch {}
    }
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99]; // C5 -> E5 -> G5 pleasant triad
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.11);
      gain.gain.setValueAtTime(0.001, now + idx * 0.11);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.02, Math.min(0.35, volume * 0.25)), now + idx * 0.11 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.11 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.11);
      osc.stop(now + idx * 0.11 + 0.38);
    });
  } catch {
    // ignore audio policy block until first user tap
  }
}

export function speakCoPilot(text, volume = 0.8) {
  if (!text || typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 1.02;
    utter.pitch = 1.0;
    utter.volume = Math.max(0.1, Math.min(1.0, Number(volume) || 0.8));
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore
  }
}

function speakWithCooldown(key, text, cooldownMs, settings) {
  if (!settings || !settings.voice_alerts) return;
  const now = Date.now();
  const prev = cooldowns.get(key) || 0;
  if (now - prev < cooldownMs) return;
  cooldowns.set(key, now);
  speakCoPilot(text, settings.voice_volume ?? 0.8);
}

const DEFAULT_ALERT_CONFIG = {
  chime_on_alert: true,
  oxygen: { enabled: true, threshold: 30 },
  hydration: { enabled: true, threshold: 25 },
  hunger: { enabled: true, threshold: 25 },
  radiation: { enabled: true, threshold: 1.5 },
  hydrogen: { enabled: true, threshold: 20 },
  quantum: { enabled: true, threshold: 15 },
  shields: { enabled: true, threshold: 25 },
  hull: { enabled: true, threshold: 35 },
};

function triggerConfigurableAlert(key, toastText, voiceText, cooldownMs, settings, toastFn, chimeOn) {
  const now = Date.now();
  const prev = cooldowns.get(`alert_${key}`) || 0;
  if (now - prev < cooldownMs) return;
  cooldowns.set(`alert_${key}`, now);
  if (toastFn) toastFn(toastText);
  if (chimeOn) playChime(settings?.voice_volume ?? 0.65);
  if (settings?.voice_alerts) {
    speakCoPilot(voiceText, settings.voice_volume ?? 0.8);
  }
}

export function checkVoiceAndRefineryAlerts(state, settings, toastFn) {
  const t = state.telemetry || {};
  const s = t.ship || {};
  const c = t.character || {};

  // 1. Refinery order completion alerts (works even if voice is off -> chime + toast!)
  const orders = state.refinery_orders || [];
  const nowSec = Date.now() / 1000;
  let readyCount = 0;
  for (const ord of orders) {
    const endTs = Number(ord.ready_at || ord.end_time || 0);
    if (endTs > 0 && nowSec >= endTs) {
      readyCount += 1;
      if (!refinerySeeded) {
        notifiedRefinery.add(ord.id);
      } else if (!notifiedRefinery.has(ord.id)) {
        notifiedRefinery.add(ord.id);
        playChime(settings?.voice_volume ?? 0.7);
        const msg = `Refinery order ready at ${ord.station || "station"} (${ord.ore_summary || ord.ore || "ore"})!`;
        if (toastFn) toastFn(msg);
        if (settings?.voice_alerts) {
          speakCoPilot(`Refinery order complete at ${ord.station || "your station"}.`, settings.voice_volume ?? 0.8);
        }
      }
    }
  }
  if (!refinerySeeded && Array.isArray(state.refinery_orders)) {
    refinerySeeded = true;
  }
  const miningTabBtn = document.querySelector('#tab-bar .tab-btn[data-tab="mining"]');
  if (miningTabBtn) {
    const tx = miningTabBtn.querySelector(".tab-tx");
    if (tx) tx.textContent = readyCount > 0 ? `MINING (${readyCount})` : "MINING";
    else miningTabBtn.textContent = readyCount > 0 ? `⛏ MINING (${readyCount} READY)` : "⛏ MINING";
  }

  // 2. Configurable Low-Vitals, Fuel & Hazard Alerts (LIVE only — visual + optional chime + optional voice!)
  if (t.source !== "LIVE") return;
  const ac = { ...DEFAULT_ALERT_CONFIG, ...(settings?.alert_config || {}) };
  const rule = (k) => ({ ...(DEFAULT_ALERT_CONFIG[k] || {}), ...(ac[k] || {}) });
  const chimeOn = ac.chime_on_alert !== false;

  if (t.context_mode !== "onfoot" && s.in_ship) {
    // Immediate missile & proximity voice callouts (when voice alerts enabled)
    const ann = s.annunciators || {};
    if (ann.misl && ann.misl !== "off" && ann.misl !== "nominal") {
      speakWithCooldown("misl", "Warning! Incoming missile!", 10000, settings);
    }
    if (ann.prox && ann.prox !== "off" && ann.prox !== "nominal") {
      speakWithCooldown("prox", "Caution! Proximity alert!", 12000, settings);
    }

    const rShd = rule("shields");
    const sh = s.shields || {};
    const avgSh = ((sh.front ?? 100) + (sh.back ?? 100) + (sh.left ?? 100) + (sh.right ?? 100)) / 4;
    if (rShd.enabled && avgSh > 0 && avgSh < Number(rShd.threshold)) {
      triggerConfigurableAlert("shields", `⚠ Shields low (${Math.round(avgSh)}%)`, "Attention pilot. Shields are low.", 45000, settings, toastFn, chimeOn);
    }

    const rHull = rule("hull");
    if (rHull.enabled && typeof s.hull_pct === "number" && s.hull_pct > 0 && s.hull_pct < Number(rHull.threshold)) {
      triggerConfigurableAlert("hull", `⚠ Hull integrity low (${Math.round(s.hull_pct)}%)`, "Caution. Hull integrity is low.", 45000, settings, toastFn, chimeOn);
    }

    const rH2 = rule("hydrogen");
    if (rH2.enabled && typeof s.hydrogen_pct === "number" && s.hydrogen_pct > 0 && s.hydrogen_pct < Number(rH2.threshold)) {
      triggerConfigurableAlert("hydrogen", `⛽ Hydrogen fuel low (${Math.round(s.hydrogen_pct)}%)`, "Heads up. Hydrogen fuel is getting low.", 90000, settings, toastFn, chimeOn);
    }

    const rQt = rule("quantum");
    if (rQt.enabled && typeof s.quantum_pct === "number" && s.quantum_pct > 0 && s.quantum_pct < Number(rQt.threshold)) {
      triggerConfigurableAlert("quantum", `⛽ Quantum fuel low (${Math.round(s.quantum_pct)}%)`, "Heads up. Quantum fuel is getting low.", 90000, settings, toastFn, chimeOn);
    }
  }

  const rO2 = rule("oxygen");
  if (rO2.enabled && typeof c.oxygen === "number" && c.oxygen > 0 && c.oxygen < Number(rO2.threshold)) {
    triggerConfigurableAlert("oxygen", `⚠ Oxygen low (${Math.round(c.oxygen)}%)`, "Attention. Oxygen supply is low.", 60000, settings, toastFn, chimeOn);
  }

  const rHyd = rule("hydration");
  if (rHyd.enabled && typeof c.hydration === "number" && c.hydration > 0 && c.hydration < Number(rHyd.threshold)) {
    triggerConfigurableAlert("hydration", `💧 Hydration low (${Math.round(c.hydration)}%)`, "Friendly reminder. Hydration is getting low.", 120000, settings, toastFn, chimeOn);
  }

  const rHun = rule("hunger");
  if (rHun.enabled && typeof c.hunger === "number" && c.hunger > 0 && c.hunger < Number(rHun.threshold)) {
    triggerConfigurableAlert("hunger", `🍎 Nutrition low (${Math.round(c.hunger)}%)`, "Friendly reminder. Nutrition is getting low.", 120000, settings, toastFn, chimeOn);
  }

  const rRad = rule("radiation");
  if (rRad.enabled && typeof c.radiation_rate === "number" && c.radiation_rate >= Number(rRad.threshold)) {
    triggerConfigurableAlert("radiation", `☢ High radiation detected (${c.radiation_rate.toFixed(1)})`, "Caution. Elevated radiation levels detected.", 45000, settings, toastFn, chimeOn);
  }
}

// --- Voice Control (Hands-Free Cockpit Commands) ---

const VOICE_COMMANDS = [
  { match: ["flight ready", "start ship", "power up", "ready to fly"], type: "action", id: "flight_ready", reply: "Flight ready" },
  { match: ["toggle power", "ship power", "power off", "power on", "turn power off", "turn power on", "shut down ship", "power"], type: "action", id: "toggle_power", reply: "Power toggled" },
  { match: ["engines off", "engines on", "turn off engines", "turn on engines", "shut down engines", "toggle engines", "engines", "thrusters"], type: "action", id: "toggle_engines", reply: "Engines toggled" },
  { match: ["shields front", "front shield", "shield front"], type: "action", id: "shield_front", holdMs: 280, reply: "Shields forward" },
  { match: ["shields back", "rear shield", "back shield"], type: "action", id: "shield_back", holdMs: 280, reply: "Shields aft" },
  { match: ["shields left", "left shield"], type: "action", id: "shield_left", holdMs: 280, reply: "Shields port" },
  { match: ["shields right", "right shield"], type: "action", id: "shield_right", holdMs: 280, reply: "Shields starboard" },
  { match: ["balance shields", "reset shields", "equal shields"], type: "action", id: "shield_reset", reply: "Shields balanced" },
  { match: ["toggle shields", "shields up", "shields down", "shields off", "shields on", "shields"], type: "action", id: "toggle_shields", reply: "Shields toggled" },
  { match: ["weapons off", "weapons on", "arm weapons", "disarm weapons", "toggle weapons", "weapons"], type: "action", id: "toggle_weapons", reply: "Weapons toggled" },
  { match: ["master mode", "nav mode", "scm mode", "switch mode"], type: "action", id: "toggle_master_mode", reply: "Switching master mode" },
  { match: ["landing gear", "gear up", "gear down", "toggle gear", "drop gear", "lower gear", "raise gear", "deploy gear", "retract gear", "landing gear down", "landing gear up", "gear"], type: "action", id: "toggle_landing_gear", reply: "Landing gear" },
  { match: ["atc land", "request landing", "call atc", "landing services", "open hangar", "request hangar", "atc"], type: "action", id: "request_landing", reply: "Calling landing services" },
  { match: ["vtol on", "vtol off", "toggle vtol", "vtol", "v tall"], type: "action", id: "toggle_vtol", reply: "VTOL toggled" },
  { match: ["lights on", "lights off", "turn lights on", "turn lights off", "exterior lights", "headlights", "lights"], type: "action", id: "toggle_lights", reply: "Lights toggled" },
  { match: ["ext doors", "exterior doors", "open doors", "close doors", "open ramp", "close ramp", "doors"], type: "action", id: "toggle_doors", reply: "Doors toggled" },
  { match: ["unlock ship", "unlock all doors", "unlock doors"], type: "action", id: "unlock_doors", reply: "Ship doors unlocked" },
  { match: ["lock ship", "lock doors", "toggle door locks", "door locks"], type: "action", id: "toggle_locks", reply: "Door locks toggled" },
  { match: ["port locks", "lock ports", "unlock ports"], type: "action", id: "toggle_portlocks", reply: "Port locks toggled" },
  { match: ["coupled on", "coupled off", "toggle coupled", "decoupled", "decouple", "coupled"], type: "action", id: "toggle_coupled", reply: "Coupled mode toggled" },
  { match: ["cruise control", "cruise on", "cruise off", "toggle cruise", "cruise"], type: "action", id: "toggle_cruise", reply: "Cruise control" },
  { match: ["engage quantum", "quantum jump", "spool quantum", "quantum drive", "quantum"], type: "action", id: "toggle_quantum", reply: "Quantum" },
  { match: ["ping scan", "radar ping", "scan ping", "ping"], type: "action", id: "ping_scan", holdMs: 1500, reply: "Pinging" },
  { match: ["scan mode", "toggle scan", "scanner"], type: "action", id: "scan_mode", reply: "Scan mode" },
  { match: ["decoy", "flare", "flares"], type: "action", id: "launch_decoy", reply: "Launching decoy" },
  { match: ["noise", "chaff"], type: "action", id: "launch_noise", reply: "Noise field deployed" },
  { match: ["next sub target", "sub target", "next component"], type: "action", id: "subtarget_next", reply: "Next component" },
  { match: ["reset hull", "reset sub target"], type: "action", id: "subtarget_reset", reply: "Target reset to hull" },
  { match: ["cycle hostiles", "next hostile", "target hostile", "nearest hostile", "hostiles"], type: "action", id: "cycle_hostiles", reply: "Cycling hostiles" },
  { match: ["lock target", "target reticle", "select target", "target"], type: "action", id: "target_reticle", reply: "Target locked" },
  { match: ["exit seat", "leave seat", "stand up"], type: "action", id: "exit_seat", reply: "Exiting seat" },
  { match: ["power weapons", "max weapons"], type: "action", id: "power_weapons", reply: "Power to weapons" },
  { match: ["power engines", "max engines"], type: "action", id: "power_engines", reply: "Power to engines" },
  { match: ["power shields", "max shields"], type: "action", id: "power_shields", reply: "Power to shields" },
  { match: ["reset power", "balance power"], type: "action", id: "power_reset", reply: "Power balanced" },
  { match: ["take photo", "screenshot", "snap picture", "capture"], type: "photo", reply: "Lossless photo captured" },
  { match: ["accept invite", "accept"], type: "key", key: "[", reply: "Accepted" },
  { match: ["decline invite", "decline"], type: "key", key: "]", reply: "Declined" },
  { match: ["salute"], type: "emote", cmd: "/salute", reply: "Saluting" },
  { match: ["wave"], type: "emote", cmd: "/wave", reply: "Waving" },
  { match: ["dance"], type: "emote", cmd: "/dance", reply: "Dancing" },
  { match: ["guide me to my body", "navigate to my body", "find my body", "last death"], type: "client_cmd", id: "nav_death", reply: "" },
  { match: ["what time is it here", "local time", "when is sunrise", "when is sunset"], type: "client_cmd", id: "speak_astro", reply: "" },
  { match: ["where am i", "show location"], type: "client_cmd", id: "show_location", reply: "" },
  { match: ["scan blueprints", "scan my blueprints", "ocr blueprints"], type: "client_cmd", id: "scan_blueprints", reply: "Scanning blueprints" },
];

function _escRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function matchVoicePhrase(transcript, wakeWord = "") {
  let clean = (transcript || "").toLowerCase().trim();
  if (!clean) return null;
  const ww = (wakeWord || "").toLowerCase().trim();
  if (ww) {
    const wwRe = new RegExp(`\\b${_escRegex(ww)}\\b`);
    const m = wwRe.exec(clean);
    if (!m) return null;
    clean = clean.slice(m.index + m[0].length).trim();
  }
  // Collect all whole-word/phrase matches and pick the longest (most specific) phrase
  let best = null;
  let bestLen = -1;
  for (const cmd of VOICE_COMMANDS) {
    for (const phrase of cmd.match) {
      const re = new RegExp(`\\b${_escRegex(phrase)}\\b`);
      if (re.test(clean) && phrase.length > bestLen) {
        best = cmd;
        bestLen = phrase.length;
      }
    }
  }
  return best;
}

export function isVoiceControlListening() {
  return voiceListening;
}

export function setVoiceCallbacks({ onHeard, onStatus } = {}) {
  onVoiceHeardCb = onHeard || null;
  onVoiceStatusCb = onStatus || null;
}

export function syncNativeVoiceState(vc, settings, toastFn, onClientCmd = null) {
  if (!vc || typeof vc !== "object") return;
  const listening = !!vc.listening;
  // Always sync across all open windows & tablets when native voice turns ON or OFF (N5)
  if (nativeVoiceActive !== listening || (listening && !voiceListening)) {
    nativeVoiceActive = listening;
    if (!browserVoiceActive) {
      voiceListening = listening;
      if (onVoiceStatusCb) {
        onVoiceStatusCb(listening, listening ? `Listening (${vc.engine || "Windows Native Speech"})` : (vc.last_error || "Off"));
      }
      const pill = document.getElementById("btn-voice-pill");
      if (pill) {
        pill.classList.toggle("on", listening);
        pill.textContent = listening ? "🎙 Listening" : "🎙 Voice";
      }
    }
  }
  if (vc.last_client_cmd_ts && vc.last_client_cmd_ts !== lastNativeClientCmdTs) {
    const isFresh = (Date.now() / 1000 - Number(vc.last_client_cmd_ts)) < 5.0;
    if ((lastNativeClientCmdTs !== 0 || isFresh) && vc.last_client_cmd && typeof onClientCmd === "function") {
      onClientCmd(vc.last_client_cmd);
    }
    lastNativeClientCmdTs = vc.last_client_cmd_ts;
  }
  if (vc.last_ts && vc.last_ts !== lastNativeVoiceTs) {
    if (lastNativeVoiceTs !== 0 && vc.last_heard) {
      const confPct = vc.last_confidence ? ` (${Math.round(vc.last_confidence * 100)}%)` : "";
      if (onVoiceHeardCb) onVoiceHeardCb(vc.last_heard, { reply: vc.last_reply || "Executed" });
      if (vc.last_reply) {
        if (toastFn) toastFn(`🎙 "${vc.last_heard}" → ${vc.last_reply}${confPct}`);
        if (settings && settings.voice_alerts) {
          speakCoPilot(vc.last_reply, settings.voice_volume ?? 0.8);
        }
      }
    }
    lastNativeVoiceTs = vc.last_ts;
  }
}

export async function startVoiceControl(api, getSettings) {
  const st = getSettings ? getSettings() : {};
  // Prefer Windows Native Offline Speech Engine (100% local, zero Edge/Chrome --app quirks!)
  try {
    const res = await fetch("/api/voice/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: true, wake_word: st.voice_wake_word || "" }),
    }).then((r) => r.json());
    if (res && res.ok) {
      nativeVoiceActive = true;
      voiceListening = true;
      if (onVoiceStatusCb) onVoiceStatusCb(true, "Listening (Windows Native Speech)...");
      return true;
    }
  } catch {
    // Fall back to browser Web Speech API if backend unavailable
  }

  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    api.toast("Voice Control requires Windows Native Speech or Chrome/Edge");
    return false;
  }

  stopVoiceControl(true);

  // Verify microphone permission briefly, then immediately release the raw MediaStream
  // so it never locks the audio device away from the browser's SpeechRecognition engine.
  if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
    try {
      const testStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      testStream.getTracks().forEach((t) => t.stop());
    } catch {
      api.toast("🎙 Microphone permission denied — check Windows & browser mic permissions");
      return false;
    }
  }

  voiceListening = true;
  browserVoiceActive = true;
  recognition = new SpeechRec();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.lang = "en-US";

  let lastTriggerKey = "";
  let lastTriggerTs = 0;
  let shownNetErr = false;

  const startRec = () => {
    if (!recognition) return;
    recognition.start();
  };

  recognition.onresult = async (event) => {
    const last = event.results[event.results.length - 1];
    if (!last) return;
    const transcript = (last[0] && last[0].transcript || "").trim();
    if (!transcript) return;
    const curSettings = getSettings ? getSettings() : {};
    const matched = matchVoicePhrase(transcript, curSettings.voice_wake_word || "");
    if (onVoiceHeardCb) onVoiceHeardCb(transcript, matched);
    if (!matched) {
      if (last.isFinal && transcript.length >= 2) {
        // Show brief feedback if the user said something that didn't match a command
        const pill = document.getElementById("btn-voice-pill");
        if (pill) pill.title = `Last heard: "${transcript}" (no matching command)`;
      }
      return;
    }

    // Debounce interim + final so each spoken command fires once cleanly
    const trigKey = `${matched.type}:${matched.id || matched.key || matched.cmd}`;
    const now = Date.now();
    if (trigKey === lastTriggerKey && now - lastTriggerTs < 1800) return;
    lastTriggerKey = trigKey;
    lastTriggerTs = now;

    if (matched.type === "client_cmd") {
      api.runVoiceClientCmd?.(matched.id);
      return;
    }
    if (curSettings.cockpit_lock) {
      api.toast(`Heard "${transcript}" — Cockpit is LOCKED`);
      return;
    }
    if (matched.type === "action") {
      api.triggerAction(matched.id, matched.holdMs || 0);
    } else if (matched.type === "key") {
      await fetch("/api/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action_id: "custom", keybind: matched.key }),
      });
    } else if (matched.type === "photo") {
      await fetch("/api/photo/capture", { method: "POST" });
    } else if (matched.type === "emote") {
      await fetch("/api/emotes/trigger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cmd: matched.cmd }),
      });
    }
    api.toast(`🎙 "${transcript}" → ${matched.reply}`);
    if (curSettings.voice_alerts) {
      speakCoPilot(matched.reply, curSettings.voice_volume ?? 0.8);
    }
  };

  recognition.onerror = (e) => {
    if (e.error === "not-allowed" || e.error === "service-not-allowed") {
      voiceListening = false;
      browserVoiceActive = false;
      if (onVoiceStatusCb) onVoiceStatusCb(false, "Microphone blocked");
      api.toast("🎙 Microphone permission blocked in browser/Windows");
    } else if (e.error === "audio-capture") {
      if (onVoiceStatusCb) onVoiceStatusCb(true, "No audio from mic — check Windows Default Input");
      api.toast("🎙 No audio detected — set your mic as Windows Default Recording Device");
    } else if (e.error === "network") {
      if (onVoiceStatusCb) onVoiceStatusCb(true, "Browser speech service unreachable (network error)");
      if (!shownNetErr) {
        shownNetErr = true;
        api.toast("🎙 Browser speech service returned a network error — make sure Chrome/Edge has internet access");
      }
    }
  };

  recognition.onend = () => {
    if (voiceListening) {
      setTimeout(() => {
        if (voiceListening && recognition) {
          try { startRec(); } catch {}
        }
      }, 300);
    } else if (onVoiceStatusCb) {
      onVoiceStatusCb(false, "Off");
    }
  };

  try {
    startRec();
    if (onVoiceStatusCb) onVoiceStatusCb(true, "Listening...");
    return true;
  } catch {
    voiceListening = false;
    browserVoiceActive = false;
    return false;
  }
}

export function stopVoiceControl(keepMic = false) {
  voiceListening = false;
  browserVoiceActive = false;
  if (nativeVoiceActive) {
    nativeVoiceActive = false;
    fetch("/api/voice/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: false }),
    }).catch(() => {});
  }
  if (recognition) {
    try { recognition.onend = null; recognition.stop(); } catch {}
    recognition = null;
  }
  if (!keepMic && activeMicStream) {
    activeMicStream.getTracks().forEach((t) => t.stop());
    activeMicStream = null;
  }
  if (onVoiceStatusCb) onVoiceStatusCb(false, "Off");
}
