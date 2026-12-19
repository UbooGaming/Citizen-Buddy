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
let voiceListening = false;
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
        // Seed already-completed orders on initial page load so they don't spam chimes on reload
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
  // Surface a live READY count badge on the Mining tab
  const miningTabBtn = document.querySelector('#tab-bar .tab-btn[data-tab="mining"]');
  if (miningTabBtn) {
    miningTabBtn.textContent = readyCount > 0 ? `⛏ MINING (${readyCount} READY)` : "⛏ MINING";
  }

  // 2. Family-friendly Ship Computer / Co-Pilot Voice alerts (only when enabled & LIVE)
  if (!settings || !settings.voice_alerts || t.source !== "LIVE") return;

  if (t.context_mode !== "onfoot") {
    const ann = s.annunciators || {};
    if (ann.misl && ann.misl !== "off" && ann.misl !== "nominal") {
      speakWithCooldown("misl", "Warning! Incoming missile!", 10000, settings);
    }
    if (ann.prox && ann.prox !== "off" && ann.prox !== "nominal") {
      speakWithCooldown("prox", "Caution! Proximity alert!", 12000, settings);
    }
    const sh = s.shields || {};
    const avgSh = ((sh.front ?? 100) + (sh.back ?? 100) + (sh.left ?? 100) + (sh.right ?? 100)) / 4;
    if (avgSh > 0 && avgSh < 25) {
      speakWithCooldown("shields", "Attention pilot. Shields are low.", 45000, settings);
    }
    if (typeof s.hull_pct === "number" && s.hull_pct > 0 && s.hull_pct < 35) {
      speakWithCooldown("hull", "Caution. Hull integrity is low.", 45000, settings);
    }
  }

  if (typeof c.hydration === "number" && c.hydration > 0 && c.hydration < 25) {
    speakWithCooldown("hydration", "Friendly reminder. Hydration is getting low.", 120000, settings);
  }
  if (typeof c.oxygen === "number" && c.oxygen > 0 && c.oxygen < 30) {
    speakWithCooldown("oxygen", "Attention. Oxygen supply is low.", 60000, settings);
  }
}

// --- Voice Control (Hands-Free Cockpit Commands) ---

const VOICE_COMMANDS = [
  { match: ["flight ready", "start ship", "power up"], type: "action", id: "flight_ready", reply: "Flight ready" },
  { match: ["toggle power", "ship power", "power off", "power on"], type: "action", id: "toggle_power", reply: "Power toggled" },
  { match: ["engines", "thrusters"], type: "action", id: "toggle_engines", reply: "Engines toggled" },
  { match: ["shields front", "front shield", "shield front"], type: "action", id: "shield_front", reply: "Shields forward" },
  { match: ["shields back", "rear shield", "back shield"], type: "action", id: "shield_back", reply: "Shields aft" },
  { match: ["shields left", "left shield"], type: "action", id: "shield_left", reply: "Shields port" },
  { match: ["shields right", "right shield"], type: "action", id: "shield_right", reply: "Shields starboard" },
  { match: ["balance shields", "reset shields", "equal shields"], type: "action", id: "shield_reset", reply: "Shields balanced" },
  { match: ["toggle shields", "shields up", "shields down"], type: "action", id: "toggle_shields", reply: "Shields toggled" },
  { match: ["weapons", "arm weapons"], type: "action", id: "toggle_weapons", reply: "Weapons toggled" },
  { match: ["master mode", "nav mode", "scm mode", "switch mode"], type: "action", id: "toggle_master_mode", reply: "Switching master mode" },
  { match: ["landing gear", "gear up", "gear down", "toggle gear"], type: "action", id: "toggle_landing_gear", reply: "Landing gear" },
  { match: ["request landing", "call atc", "landing services", "open hangar"], type: "action", id: "request_landing", reply: "Calling landing services" },
  { match: ["vtol", "v tall"], type: "action", id: "toggle_vtol", reply: "VTOL toggled" },
  { match: ["lights", "headlights"], type: "action", id: "toggle_lights", reply: "Lights toggled" },
  { match: ["open doors", "close doors", "exterior doors", "open ramp", "close ramp"], type: "action", id: "toggle_doors", reply: "Doors toggled" },
  { match: ["lock ports", "unlock ports", "lock ship", "unlock ship"], type: "action", id: "toggle_locks", reply: "Port locks toggled" },
  { match: ["decoupled", "coupled"], type: "action", id: "toggle_coupled", reply: "Coupled mode toggled" },
  { match: ["cruise control", "cruise"], type: "action", id: "toggle_cruise", reply: "Cruise control" },
  { match: ["engage quantum", "quantum jump", "spool quantum", "quantum drive"], type: "action", id: "toggle_quantum", reply: "Quantum" },
  { match: ["ping", "radar ping"], type: "action", id: "ping_scan", reply: "Pinging" },
  { match: ["scan mode"], type: "action", id: "scan_mode", reply: "Scan mode" },
  { match: ["decoy", "flare", "flares"], type: "action", id: "launch_decoy", reply: "Launching decoy" },
  { match: ["noise", "chaff"], type: "action", id: "launch_noise", reply: "Noise field deployed" },
  { match: ["next sub target", "sub target", "next component"], type: "action", id: "subtarget_next", reply: "Next component" },
  { match: ["reset hull", "reset sub target"], type: "action", id: "subtarget_reset", reply: "Target reset to hull" },
  { match: ["cycle hostiles", "next hostile", "target hostile"], type: "action", id: "cycle_hostiles", reply: "Cycling hostiles" },
  { match: ["lock target", "target reticle"], type: "action", id: "target_reticle", reply: "Target locked" },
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

export async function startVoiceControl(api, getSettings) {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    api.toast("Voice Control requires Chrome or Edge");
    return false;
  }

  // Acquire chosen microphone device if user picked one
  const st = getSettings ? getSettings() : {};
  const inputId = st.audio_input_id || "";
  if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
    try {
      if (activeMicStream) {
        activeMicStream.getTracks().forEach((t) => t.stop());
        activeMicStream = null;
      }
      const constraints = inputId ? { audio: { deviceId: { exact: inputId } } } : { audio: true };
      activeMicStream = await navigator.mediaDevices.getUserMedia(constraints);
    } catch {
      api.toast("Could not open selected microphone — check Windows/browser mic permissions");
      return false;
    }
  }

  stopVoiceControl(true);
  voiceListening = true;
  recognition = new SpeechRec();
  recognition.continuous = true;
  recognition.interimResults = false;
  recognition.lang = "en-US";

  recognition.onresult = async (event) => {
    const last = event.results[event.results.length - 1];
    if (!last || !last.isFinal) return;
    const transcript = (last[0] && last[0].transcript || "").trim();
    if (!transcript) return;
    const curSettings = getSettings ? getSettings() : {};
    const matched = matchVoicePhrase(transcript, curSettings.voice_wake_word || "");
    if (onVoiceHeardCb) onVoiceHeardCb(transcript, matched);
    if (!matched) return;

    if (curSettings.cockpit_lock) {
      api.toast(`Heard "${transcript}" — Cockpit is LOCKED`);
      return;
    }
    if (matched.type === "action") {
      api.triggerAction(matched.id);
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
      if (onVoiceStatusCb) onVoiceStatusCb(false, "Microphone blocked");
    }
  };

  recognition.onend = () => {
    if (voiceListening) {
      setTimeout(() => {
        if (voiceListening && recognition) {
          try { recognition.start(); } catch {}
        }
      }, 300);
    } else if (onVoiceStatusCb) {
      onVoiceStatusCb(false, "Off");
    }
  };

  try {
    recognition.start();
    if (onVoiceStatusCb) onVoiceStatusCb(true, "Listening...");
    return true;
  } catch {
    voiceListening = false;
    return false;
  }
}

export function stopVoiceControl(keepMic = false) {
  voiceListening = false;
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
