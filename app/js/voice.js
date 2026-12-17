/**
 * Family-Friendly Ship Computer (Co-Pilot Voice) & Chime Alerts.
 * Uses built-in Web Speech API & Web Audio API — zero installs required.
 */

const cooldowns = new Map();
const notifiedRefinery = new Set();

export function playChime(volume = 0.6) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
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
  for (const ord of orders) {
    const endTs = Number(ord.end_time || 0);
    if (endTs > 0 && nowSec >= endTs && !notifiedRefinery.has(ord.id)) {
      notifiedRefinery.add(ord.id);
      playChime(settings?.voice_volume ?? 0.7);
      const msg = `Refinery order ready at ${ord.station || "station"} (${ord.ore_summary || "ore"})!`;
      if (toastFn) toastFn(msg);
      if (settings?.voice_alerts) {
        speakCoPilot(`Refinery order complete at ${ord.station || "your station"}.`, settings.voice_volume ?? 0.8);
      }
    }
  }

  // 2. Family-friendly Ship Computer / Co-Pilot Voice alerts (only when enabled & LIVE)
  if (!settings || !settings.voice_alerts || t.source !== "LIVE") return;

  if (t.context_mode !== "onfoot") {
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
