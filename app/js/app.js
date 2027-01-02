/**
 * Citizen Buddy — Main Frontend Controller
 * Manages WebSocket live state, Auto-Switch Context Mode, Cockpit Lock
 * (double-tap to unlock), Pop-out Windows, Themes/Layouts, and Toasts.
 */
import { mountFlight, updateFlight } from "./modules/flight.js";
import { mountMfd, updateMfd } from "./modules/mfd.js";
import { mountKeybinds, updateKeybinds, getLiveStickDeflection } from "./modules/keybinds.js";
import { mountBlueprints, updateBlueprints } from "./modules/blueprints.js";
import { mountOnFoot, updateOnFoot } from "./modules/onfoot.js";
import { mountMining, updateMining } from "./modules/mining.js";
import { mountNav, updateNav } from "./modules/nav.js";
import { mountOps, updateOps } from "./modules/ops.js";
import { mountPhoto, updatePhoto } from "./modules/photo.js";
import { mountServer, updateServer } from "./modules/server.js";
import { mountLogs, updateLogs } from "./modules/logs.js";
import { mountSettings, updateSettings } from "./modules/settings.js";
import { initCommandPalette } from "./palette.js";
import {
  checkVoiceAndRefineryAlerts,
  isVoiceControlListening,
  playChime,
  setAudioOutputDevice,
  speakCoPilot,
  startVoiceControl,
  stopVoiceControl,
  syncNativeVoiceState,
} from "./voice.js";

const params = new URLSearchParams(window.location.search);
const isPopout = params.get("popout") === "1";
const initialTab = params.get("tab") || "flight";

if (isPopout) {
  document.body.classList.add("popout");
}

let bootstrapData = null;
let settings = {};
let activeTab = initialTab;
let lastContextMode = null;
let lastMiningDbVersion = 1;
let lastProfilesSig = "";
let lastSettingsSig = "";
let ws = null;
let lockHoldTimer = null;

const panes = {
  flight: document.getElementById("pane-flight"),
  mfd: document.getElementById("pane-mfd"),
  keybinds: document.getElementById("pane-keybinds"),
  blueprints: document.getElementById("pane-blueprints"),
  onfoot: document.getElementById("pane-onfoot"),
  mining: document.getElementById("pane-mining"),
  nav: document.getElementById("pane-nav"),
  ops: document.getElementById("pane-ops"),
  photo: document.getElementById("pane-photo"),
  server: document.getElementById("pane-server"),
  logs: document.getElementById("pane-logs"),
  settings: document.getElementById("pane-settings"),
};

const pendingUndoCommits = new Set();

function _evictOldestNonUndoToast(root) {
  while (root.children.length >= 3) {
    const victim = Array.from(root.children).find((c) => !c.dataset.hasUndo);
    if (!victim) break; // Never evict an active UNDO toast
    victim.remove();
  }
}

window.addEventListener("beforeunload", () => {
  for (const fn of Array.from(pendingUndoCommits)) {
    try { fn(); } catch {}
  }
  pendingUndoCommits.clear();
});
window.addEventListener("pagehide", () => {
  for (const fn of Array.from(pendingUndoCommits)) {
    try { fn(); } catch {}
  }
  pendingUndoCommits.clear();
});

function toast(message) {
  const root = document.getElementById("toast-root");
  if (!root || !message) return;
  const last = root.lastElementChild;
  if (last && last.dataset.rawMsg === message && !last.dataset.hasUndo) {
    const cnt = Number(last.dataset.count || 1) + 1;
    last.dataset.count = String(cnt);
    last.textContent = `${message} ×${cnt}`;
    clearTimeout(Number(last.dataset.timerId));
    last.dataset.timerId = String(setTimeout(() => last.remove(), 3200));
    return;
  }
  _evictOldestNonUndoToast(root);
  const el = document.createElement("div");
  el.className = "toast";
  el.dataset.rawMsg = message;
  el.dataset.count = "1";
  el.textContent = message;
  root.appendChild(el);
  el.dataset.timerId = String(setTimeout(() => el.remove(), 3200));
}

function undoToast(message, onCommit, onUndo, delayMs = 5500) {
  const root = document.getElementById("toast-root");
  if (!root) { onCommit?.(); return; }
  _evictOldestNonUndoToast(root);
  const el = document.createElement("div");
  el.className = "toast";
  el.dataset.hasUndo = "1";
  el.style.display = "flex";
  el.style.alignItems = "center";
  el.style.gap = "10px";
  const span = document.createElement("span");
  span.textContent = message;
  const btn = document.createElement("button");
  btn.className = "mini-btn";
  btn.textContent = "UNDO";
  btn.style.borderColor = "var(--warn)";
  btn.style.color = "var(--warn)";
  el.appendChild(span);
  el.appendChild(btn);
  root.appendChild(el);

  let settled = false;
  const commitNow = () => {
    if (settled) return;
    settled = true;
    pendingUndoCommits.delete(commitNow);
    clearTimeout(timer);
    el.remove();
    onCommit?.();
  };
  if (onCommit) pendingUndoCommits.add(commitNow);
  const timer = setTimeout(commitNow, delayMs);

  btn.addEventListener("click", () => {
    if (settled) return;
    settled = true;
    pendingUndoCommits.delete(commitNow);
    clearTimeout(timer);
    el.remove();
    onUndo?.();
    toast("Undone!");
  });
}

function setActiveTab(tab) {
  if (!panes[tab]) return;
  activeTab = tab;
  document.querySelectorAll("#tab-bar .tab-btn[data-tab]").forEach((b) => {
    const isAct = b.dataset.tab === tab;
    b.classList.toggle("active", isAct);
    b.setAttribute("aria-selected", isAct ? "true" : "false");
    if (isAct && typeof b.scrollIntoView === "function") {
      b.scrollIntoView({ inline: "nearest", block: "nearest", behavior: "smooth" });
    }
  });
  const popSel = document.getElementById("popout-tab-select");
  if (popSel && popSel.value !== tab) popSel.value = tab;
  const mobileMore = document.getElementById("btn-mobile-more");
  if (mobileMore) {
    mobileMore.classList.toggle("active", !["flight", "mfd", "mining", "nav"].includes(tab));
  }
  Object.entries(panes).forEach(([k, el]) => {
    el.classList.toggle("active", k === tab);
  });
}

function hexToRgba(hex, alpha) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || "");
  if (!m) return null;
  return `rgba(${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}, ${alpha})`;
}

function applySettingsVisuals() {
  document.documentElement.setAttribute("data-theme", settings.theme || "aegis");
  document.documentElement.setAttribute("data-layout", settings.layout || "auto");

  // Custom Accent Color override
  const accent = (settings.custom_accent || "").trim();
  const soft = accent ? hexToRgba(accent, 0.16) : null;
  if (accent && soft) {
    document.documentElement.style.setProperty("--accent", accent);
    document.documentElement.style.setProperty("--accent-soft", soft);
  } else {
    document.documentElement.style.removeProperty("--accent");
    document.documentElement.style.removeProperty("--accent-soft");
  }

  // UI Scale (85% - 130%)
  const scale = Math.max(85, Math.min(130, Number(settings.ui_scale) || 100));
  document.documentElement.style.fontSize = `${(scale / 100) * 16}px`;

  // Show / Hide Top Tabs (never hide Setup/settings)
  const hidden = new Set(Array.isArray(settings.hidden_tabs) ? settings.hidden_tabs : []);
  hidden.delete("settings");
  document.querySelectorAll("#tab-bar .tab-btn[data-tab]").forEach((b) => {
    b.classList.toggle("hidden", hidden.has(b.dataset.tab));
  });
  document.querySelectorAll("[data-sheet-tab]").forEach((b) => {
    b.classList.toggle("hidden", hidden.has(b.dataset.sheetTab));
  });
  document.querySelectorAll("#popout-tab-select option").forEach((opt) => {
    opt.hidden = hidden.has(opt.value);
  });
  if (hidden.has(activeTab)) {
    const firstVis = document.querySelector("#tab-bar .tab-btn:not(.hidden)");
    if (firstVis) setActiveTab(firstVis.dataset.tab);
  }

  const autoBtn = document.getElementById("btn-auto-switch");
  if (autoBtn) autoBtn.classList.toggle("on", !!settings.auto_switch);
  const autoPill = document.getElementById("mm-auto-pill");
  if (autoPill) {
    autoPill.textContent = settings.auto_switch ? "ON" : "OFF";
    autoPill.classList.toggle("on", !!settings.auto_switch);
  }

  const lockBtn = document.getElementById("btn-cockpit-lock");
  if (lockBtn) {
    lockBtn.classList.toggle("locked", !!settings.cockpit_lock);
    lockBtn.textContent = settings.cockpit_lock ? "🔒 Locked (2× Tap)" : "🔓 Unlocked";
  }

  // Visually lock all interactive cockpit controls uniformly when cockpit lock is on
  document.body.classList.toggle("cockpit-locked", !!settings.cockpit_lock);
  document.querySelectorAll(".mfd-grid").forEach((g) => {
    g.classList.toggle("locked-overlay", !!settings.cockpit_lock);
  });

  // Sync preferred Audio Output device
  setAudioOutputDevice(settings.audio_output_id || "");

  // Subtle statusbar DEBUG pill when Debug Mode is active
  const dbgBadge = document.getElementById("status-debug-badge");
  if (dbgBadge) dbgBadge.classList.toggle("hidden", !settings.debug_mode);
}

function syncTopProfileSelect(profiles, activeId) {
  const sel = document.getElementById("top-profile-select");
  if (!sel || !Array.isArray(profiles) || !profiles.length) return;
  const sig = JSON.stringify(profiles.map((p) => [p.id, p.name])) + "|" + (activeId || "");
  if (sig === lastProfilesSig) return;
  lastProfilesSig = sig;
  sel.innerHTML = profiles
    .map((p) => `<option value="${p.id}" ${p.id === activeId ? "selected" : ""}>${p.name}</option>`)
    .join("");
}

async function updateSettingsRemote(updates) {
  const res = await fetch("/api/settings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ updates }),
  }).then((r) => r.json());
  if (res.settings) {
    settings = res.settings;
    applySettingsVisuals();
  }
}

async function triggerAction(actionId, holdMs = 0) {
  if (settings.cockpit_lock && !actionId.startsWith("demo_mode_")) {
    toast("Cockpit is LOCKED — double-tap 🔒 Locked to unlock");
    return;
  }
  const res = await fetch("/api/action", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action_id: actionId, hold_ms: Number(holdMs) || 0 }),
  }).then((r) => r.json());

  if (res.message) {
    toast(res.message);
  } else if (!res.ok && res.error) {
    toast(`Action failed: ${res.error}`);
  }
}

function runVoiceClientCmd(cmdId) {
  if (cmdId === "nav_death") {
    setActiveTab("nav");
    const res = panes.nav._startDeathNav?.();
    if (res && res.spoken && settings.voice_alerts) {
      speakCoPilot(res.spoken, settings.voice_volume ?? 0.8);
    }
  } else if (cmdId === "speak_astro") {
    const a = lastLiveState && lastLiveState.astro;
    if (a && a.known) {
      const nextEvent = a.phase === "NIGHT" ? `Sunrise in ${a.sunrise_in}` : `Sunset in ${a.sunset_in}`;
      const msg = `☀ ${a.body}: ${a.local_time} (${a.phase}) • ${nextEvent}`;
      const spoken = `Local time on ${a.body} is ${a.local_time}, ${String(a.phase || "").toLowerCase()}. ${nextEvent}.`;
      toast(msg);
      speakCoPilot(spoken, settings.voice_volume ?? 0.8);
    } else {
      const msg = "☀ Local solar time is only available near a planet or moon.";
      toast(msg);
      speakCoPilot("Local solar time is not available in deep space.", settings.voice_volume ?? 0.8);
    }
  } else if (cmdId === "show_location") {
    const loc = (lastLiveState?.telemetry?.character?.location) || (lastLiveState?.log?.last_zone) || "an unknown location";
    toast(`📍 Current location: ${loc}`);
    speakCoPilot(`You are currently at ${loc}.`, settings.voice_volume ?? 0.8);
  } else if (cmdId === "scan_blueprints") {
    fetch("/api/blueprints/ocr/scan", { method: "POST" })
      .then((r) => r.json())
      .then((res) => {
        if (!res.ok) {
          toast(res.error || "Blueprint OCR scan failed");
          return;
        }
        const added = res.newly_owned || [];
        if (added.length) {
          const names = added.slice(0, 3).map((x) => x.name).join(", ") + (added.length > 3 ? ` +${added.length - 3}` : "");
          toast(`🧬 Added ${added.length} blueprint${added.length > 1 ? "s" : ""}: ${names}`);
          if (settings.voice_alerts) speakCoPilot(`Added ${added.length} blueprint${added.length > 1 ? "s" : ""}.`, settings.voice_volume ?? 0.8);
        } else if ((res.already_owned || []).length) {
          toast(`🧬 Recognized ${res.already_owned.length} already-owned blueprint(s) on screen`);
        } else {
          toast("🧬 No blueprint names detected on Star Citizen screen");
        }
      })
      .catch(() => toast("Blueprint OCR scan failed"));
  }
}

function escModalHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function keyEventToCombo(e) {
  const bare = ["Control", "Shift", "Alt", "Meta", "OS"];
  if (bare.includes(e.key)) return "";
  const mods = [];
  if (e.ctrlKey) mods.push("CTRL");
  if (e.altKey) mods.push(e.location === 2 || e.code === "AltRight" ? "RALT" : "ALT");
  if (e.shiftKey) mods.push("SHIFT");
  const code = e.code || "";
  let main = "";
  if (/^Numpad\d$/.test(code)) main = `NUM${code.slice(-1)}`;
  else if (code === "NumpadMultiply") main = "NUM*";
  else if (code === "NumpadAdd") main = "NUM+";
  else if (code === "NumpadSubtract") main = "NUM-";
  else if (code === "NumpadDivide") main = "NUM/";
  else if (code === "NumpadDecimal") main = "NUM.";
  else if (code === "ArrowUp") main = "UP";
  else if (code === "ArrowDown") main = "DOWN";
  else if (code === "ArrowLeft") main = "LEFT";
  else if (code === "ArrowRight") main = "RIGHT";
  else if (code === "Space") main = "SPACE";
  else if (code === "Backspace") main = "BACKSPACE";
  else if (code === "Delete") main = "DELETE";
  else if (code === "Insert") main = "INSERT";
  else if (code === "Home") main = "HOME";
  else if (code === "End") main = "END";
  else if (code === "PageUp") main = "PGUP";
  else if (code === "PageDown") main = "PGDN";
  else if (code === "PrintScreen" || e.key === "PrintScreen") main = "PRTSC";
  else if (/^F([1-9]|1[0-2])$/.test(code)) main = code;
  else if (/^Key[A-Z]$/.test(code)) main = code.slice(3);
  else if (/^Digit\d$/.test(code)) main = code.slice(5);
  else main = String(e.key || "").toUpperCase();
  if (!main) return "";
  return mods.concat(main).join("+");
}

function captureKeybindModal({ title = "Rebind Key", currentKey = "", defaultKey = "" } = {}) {
  return new Promise((resolve) => {
    const backdrop = document.createElement("div");
    backdrop.setAttribute("role", "dialog");
    backdrop.setAttribute("aria-modal", "true");
    backdrop.style.cssText = "position:fixed; inset:0; z-index:9500; background:rgba(3,8,16,0.78); backdrop-filter:blur(4px); display:flex; align-items:center; justify-content:center; padding:16px;";
    backdrop.innerHTML = `
      <div class="panel" style="width:100%; max-width:440px; border-color:var(--accent); box-shadow:0 20px 50px rgba(0,0,0,0.6);">
        <div class="panel-head">
          <span class="panel-title">⌨ REBIND: ${escModalHtml(title)}</span>
          <button class="mini-btn" id="cb-cap-close" title="Cancel">✕</button>
        </div>
        <div id="cb-cap-box" tabindex="0" style="padding:14px 12px; border-radius:8px; border:1px dashed var(--accent); background:var(--accent-soft); text-align:center; outline:none; cursor:pointer;">
          <div class="kv-label" style="margin-bottom:4px;">PRESS ANY KEY COMBINATION NOW</div>
          <div class="mono" id="cb-cap-preview" style="font-size:1.15rem; font-weight:800; color:var(--accent);">${escModalHtml(currentKey || "WAITING FOR KEY...")}</div>
          <div class="muted" style="font-size:0.72rem; margin-top:4px;">Or click the field below to type a chord like <code>F4+NUM*</code></div>
        </div>
        <div style="margin-top:10px;">
          <div class="kv-label" style="margin-bottom:4px;">Keybind Combo</div>
          <input class="input mono" id="cb-cap-input" value="${escModalHtml(currentKey)}" placeholder="e.g. F4, ALT+G, F4+NUM*" />
        </div>
        <div class="row" style="gap:8px; margin-top:12px; flex-wrap:wrap; justify-content:flex-end;">
          ${defaultKey ? `<button class="btn" id="cb-cap-default" style="min-height:44px; margin-right:auto;">DEFAULT (${escModalHtml(defaultKey)})</button>` : ""}
          <button class="btn" id="cb-cap-cancel" style="min-height:44px;">CANCEL</button>
          <button class="btn btn-ok" id="cb-cap-save" style="min-height:44px; min-width:96px;">SAVE</button>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    const capBox = backdrop.querySelector("#cb-cap-box");
    const capPreview = backdrop.querySelector("#cb-cap-preview");
    const capInput = backdrop.querySelector("#cb-cap-input");
    let settled = false;

    const cleanup = (val) => {
      if (settled) return;
      settled = true;
      window.removeEventListener("keydown", onKey, true);
      backdrop.remove();
      resolve(val);
    };

    const onKey = (e) => {
      e.stopPropagation();
      if (e.key === "Escape") {
        e.preventDefault();
        cleanup(null);
        return;
      }
      if (document.activeElement === capInput) {
        if (e.key === "Enter") {
          e.preventDefault();
          const v = capInput.value.trim().toUpperCase();
          cleanup(v || null);
        }
        return;
      }
      if (e.key === "Enter") {
        e.preventDefault();
        const v = capInput.value.trim().toUpperCase();
        cleanup(v || null);
        return;
      }
      const combo = keyEventToCombo(e);
      if (!combo) return;
      e.preventDefault();
      capInput.value = combo;
      if (capPreview) capPreview.textContent = combo;
    };

    window.addEventListener("keydown", onKey, true);
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) cleanup(null);
    });
    backdrop.querySelector("#cb-cap-close")?.addEventListener("click", () => cleanup(null));
    backdrop.querySelector("#cb-cap-cancel")?.addEventListener("click", () => cleanup(null));
    backdrop.querySelector("#cb-cap-default")?.addEventListener("click", () => {
      capInput.value = defaultKey.toUpperCase();
      if (capPreview) capPreview.textContent = defaultKey.toUpperCase();
    });
    backdrop.querySelector("#cb-cap-save")?.addEventListener("click", () => {
      const v = capInput.value.trim().toUpperCase();
      cleanup(v || null);
    });
    capInput.addEventListener("input", () => {
      const v = capInput.value.trim().toUpperCase();
      if (capPreview) capPreview.textContent = v || "WAITING FOR KEY...";
    });
    capBox?.addEventListener("click", () => capBox.focus());
    setTimeout(() => capBox?.focus(), 0);
  });
}

function promptTextModal({ title = "Edit", label = "Value", value = "", placeholder = "", confirmText = "SAVE" } = {}) {
  return new Promise((resolve) => {
    const backdrop = document.createElement("div");
    backdrop.setAttribute("role", "dialog");
    backdrop.setAttribute("aria-modal", "true");
    backdrop.style.cssText = "position:fixed; inset:0; z-index:9500; background:rgba(3,8,16,0.78); backdrop-filter:blur(4px); display:flex; align-items:center; justify-content:center; padding:16px;";
    backdrop.innerHTML = `
      <div class="panel" style="width:100%; max-width:420px; border-color:var(--accent); box-shadow:0 20px 50px rgba(0,0,0,0.6);">
        <div class="panel-head">
          <span class="panel-title">${escModalHtml(title)}</span>
          <button class="mini-btn" id="cb-pm-close" title="Cancel">✕</button>
        </div>
        <div>
          <div class="kv-label" style="margin-bottom:4px;">${escModalHtml(label)}</div>
          <input class="input" id="cb-pm-input" value="${escModalHtml(value)}" placeholder="${escModalHtml(placeholder)}" />
        </div>
        <div class="row" style="gap:8px; margin-top:12px; justify-content:flex-end;">
          <button class="btn" id="cb-pm-cancel" style="min-height:44px;">CANCEL</button>
          <button class="btn btn-ok" id="cb-pm-save" style="min-height:44px; min-width:96px;">${escModalHtml(confirmText)}</button>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    const inp = backdrop.querySelector("#cb-pm-input");
    let settled = false;

    const cleanup = (val) => {
      if (settled) return;
      settled = true;
      window.removeEventListener("keydown", onKey, true);
      backdrop.remove();
      resolve(val);
    };

    const submit = () => {
      const v = inp.value.trim();
      cleanup(v || null);
    };

    const onKey = (e) => {
      e.stopPropagation();
      if (e.key === "Escape") {
        e.preventDefault();
        cleanup(null);
      } else if (e.key === "Enter") {
        e.preventDefault();
        submit();
      }
    };

    window.addEventListener("keydown", onKey, true);
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) cleanup(null);
    });
    backdrop.querySelector("#cb-pm-close")?.addEventListener("click", () => cleanup(null));
    backdrop.querySelector("#cb-pm-cancel")?.addEventListener("click", () => cleanup(null));
    backdrop.querySelector("#cb-pm-save")?.addEventListener("click", submit);
    setTimeout(() => {
      inp?.focus();
      inp?.select();
    }, 0);
  });
}

const api = {
  toast,
  undoToast,
  captureKeybindModal,
  promptTextModal,
  setActiveTab,
  openBlueprint: (bpId) => {
    setActiveTab("blueprints");
    panes.blueprints._focusBlueprint?.(bpId);
  },
  openMiningOre: (oreName) => {
    setActiveTab("mining");
    panes.mining._selectSpawnOre?.(oreName);
  },
  triggerAction,
  runVoiceClientCmd,
  updateSettings: updateSettingsRemote,
  openOnboarding: () => openOnboardingModal(1),
  getLastState: () => lastLiveState,
  applyRemoteSettings: (newSettings) => {
    if (newSettings && typeof newSettings === "object") {
      settings = { ...settings, ...newSettings };
      lastSettingsSig = JSON.stringify(settings);
      applySettingsVisuals();
    }
  },
  getSettings: () => settings,
};

let lastLiveState = null;

let lastJurisSig = "";
let jurisHideTimer = null;
let lastInhibitTs = 0;
let inhibitActiveSince = 0;
let lastDeckSeq = null;

function handleDeckCommand(state) {
  const cmd = state.deck_command || {};
  const seq = Number(cmd.seq || 0);
  if (lastDeckSeq === null) {
    lastDeckSeq = seq;
    const ageSec = cmd.ts ? (Date.now() / 1000 - Number(cmd.ts)) : Infinity;
    if (cmd.tab && ageSec >= 0 && ageSec < 3.0) {
      setActiveTab(cmd.tab);
    }
    return;
  }
  if (!seq || seq === lastDeckSeq) return;
  lastDeckSeq = seq;
  if (cmd.tab) setActiveTab(cmd.tab);
}

function handleJurisdictionAndInhibit(state, t) {
  const c = t.character || {};
  const juris = String(c.jurisdiction || "").trim();
  const hasJurisData = !!(juris || c.armistice_zone || (c.crimestat || 0) > 0);
  const sig = hasJurisData ? `${juris}|${c.armistice_zone ? 1 : 0}|${c.crimestat || 0}` : "";
  const jEl = document.getElementById("jurisdiction-strip");
  if (settings.jurisdiction_alerts !== false && hasJurisData && lastJurisSig && sig !== lastJurisSig && jEl) {
    const lawless = /lawless|pyro/i.test(juris);
    jEl.classList.remove("hidden");
    jEl.textContent = `JURISDICTION: ${juris || "Unknown"} • ${c.armistice_zone ? "ARMISTICE" : lawless ? "LAWLESS" : "LAWFUL"} • CS ${c.crimestat || 0}`;
    if (jurisHideTimer) clearTimeout(jurisHideTimer);
    jurisHideTimer = setTimeout(() => jEl.classList.add("hidden"), 5200);
  }
  if (sig) lastJurisSig = sig;

  const ship = t.ship || {};
  const isLiveFlight = t.source === "LIVE" && !!ship.in_ship && t.context_mode === "flight";
  const iEl = document.getElementById("inhibit-strip");
  if (!isLiveFlight || settings.flight_inhibit_alert === false) {
    inhibitActiveSince = 0;
    if (iEl) iEl.classList.add("hidden");
    return;
  }
  const deflect = getLiveStickDeflection();
  const poweredOff = ship.systems && (ship.systems.engines_on === false || ship.systems.power_on === false);
  const limiterCond = !poweredOff && !ship.is_landed && ship.mfd_flags && ship.mfd_flags.cfg_speed_lim && Number(ship.speed || 0) < 0.5 && deflect >= 0.35;
  const powerCond = poweredOff && deflect >= 0.25;
  const rawInhibit = powerCond || limiterCond;
  if (rawInhibit) {
    if (!inhibitActiveSince) inhibitActiveSince = Date.now();
  } else {
    inhibitActiveSince = 0;
  }
  const inhibit = powerCond || (limiterCond && Date.now() - inhibitActiveSince >= 1500);
  if (iEl) {
    if (inhibit) {
      iEl.classList.remove("hidden");
      iEl.textContent = poweredOff
        ? "WHY ISN'T MY SHIP MOVING? Power or engines are offline."
        : "WHY ISN'T MY SHIP MOVING? Speed limiter is holding you at 0.";
      if (settings.flight_inhibit_chime !== false && Date.now() - lastInhibitTs > 8000) {
        lastInhibitTs = Date.now();
        playChime(settings.voice_volume ?? 0.65);
        if (settings.voice_alerts) speakCoPilot("Your ship is not moving. Check power, engines, or the speed limiter.", settings.voice_volume ?? 0.8);
      }
    } else {
      iEl.classList.add("hidden");
    }
  }
}

function handleStateUpdate(state) {
  lastLiveState = state;
  const t = state.telemetry;
  const log = state.log || {};

  // Top bar badges
  const badge = document.getElementById("mode-badge");
  const dot = document.getElementById("conn-dot");
  const isLive = t.source === "LIVE";
  const ageMs = state.grpc && typeof state.grpc.last_packet_age_ms === "number" ? state.grpc.last_packet_age_ms : 0;
  const isStale = isLive && ageMs > 5000;
  if (badge) {
    badge.textContent = isStale ? "STALE" : (isLive ? "LIVE" : "WAITING");
    badge.className = `badge ${isStale ? "badge-demo" : (isLive ? "badge-live" : "badge-off")}`;
  }
  if (dot) dot.classList.toggle("live", isLive && !isStale);

  // Red cockpit tint when character is downed / dead (clears automatically on respawn)
  const isDown = isLive && t.character && typeof t.character.health === "number" && t.character.health <= 0;
  document.body.classList.toggle("pilot-down", !!isDown);

  // Auto-hide the 3-step Setup Guide once Star Citizen goes LIVE
  if (isLive) {
    document.getElementById("quickstart-strip")?.classList.add("hidden");
  }

  const shipEl = document.getElementById("top-ship-name");
  if (shipEl) {
    const txt = !isLive
      ? "Launch Star Citizen to connect"
      : t.context_mode === "onfoot"
        ? `ON FOOT • ${t.character.location}`
        : `${t.ship.name}`;
    shipEl.textContent = txt;
    shipEl.title = txt;
  }

  // Warnings banner
  const warnEl = document.getElementById("warning-strip");
  const warnings = (t.ship && t.ship.warnings) || [];
  if (warnEl) {
    if (warnings.length) {
      warnEl.classList.remove("hidden");
      warnEl.innerHTML = warnings.map((w) => `<span>⚠ ${w}</span>`).join("<span>•</span>");
    } else {
      warnEl.classList.add("hidden");
    }
  }

  // Status bar
  document.getElementById("status-handle").textContent = log.player_handle || "Citizen";
  document.getElementById("status-shard").textContent = `Shard: ${log.shard_id || "—"}`;
  document.getElementById("status-zone").textContent = t.character.location || log.last_zone || "—";
  const tipEl = document.getElementById("status-tip");
  if (tipEl) tipEl.classList.toggle("hidden", isLive);

  // Auto-switch between Flight and On-Foot when context changes (unless user is on Mining/Logs/Setup or Popout)
  if (settings.auto_switch && !isPopout && t.context_mode !== lastContextMode) {
    lastContextMode = t.context_mode;
    if (activeTab === "flight" || activeTab === "onfoot") {
      setActiveTab(t.context_mode === "onfoot" ? "onfoot" : "flight");
    }
  }

  // Hot-reload Mining UI automatically if a remote mining data update was pulled
  const dbVer = state.mining_overlay && state.mining_overlay.db_version;
  if (dbVer && dbVer !== lastMiningDbVersion) {
    lastMiningDbVersion = dbVer;
    fetch("/api/mining/db")
      .then((r) => r.json())
      .then((d) => {
        if (d.db) {
          bootstrapData.mining_db = d.db;
          bootstrapData.mining_overlay = d.mining_overlay;
          mountMining(panes.mining, api, bootstrapData);
          updateMining(panes.mining, state);
          toast(`Mining database hot-reloaded (Patch ${d.db.patch || "?"})`);
        }
      })
      .catch(() => {});
  }

  // Sync settings & profile dropdown if changed on another window/tablet or via profile load
  if (state.settings) {
    const sSig = JSON.stringify(state.settings);
    if (sSig !== lastSettingsSig) {
      lastSettingsSig = sSig;
      settings = state.settings;
      applySettingsVisuals();
    }
  }
  if (state.profiles) {
    syncTopProfileSelect(state.profiles, state.active_profile || settings.active_profile);
  }

  // F8: Show undoable toast whenever the server auto-switches profiles by activity context
  const ape = state.auto_profile_event;
  if (ape && ape.ts && ape.ts !== window._cbLastAutoProfTs) {
    if (window._cbLastAutoProfTs !== undefined) {
      undoToast(
        `⚡ Auto-switched to "${ape.to_name}" (${String(ape.context || "").toUpperCase()})`,
        null,
        async () => {
          if (!ape.from_id) return;
          const r = await fetch("/api/profiles/activate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ profile_id: ape.from_id }),
          }).then((x) => x.json()).catch(() => ({}));
          if (r.ok && r.settings) api.applyRemoteSettings(r.settings);
        },
        7000
      );
    }
    window._cbLastAutoProfTs = ape.ts;
  }

  // Top-bar GitHub Update Available pill + Dismissible Update Notification Banner
  const upd = state.updater;
  const updPill = document.getElementById("btn-update-pill");
  const updBanner = document.getElementById("update-banner");
  if (updPill && upd) {
    updPill.classList.toggle("hidden", !upd.update_available);
    if (upd.update_available) {
      updPill.textContent = `↑ UPDATE v${upd.latest_version}`;
    }
  }
  if (updBanner && upd && !isPopout) {
    const dismissedVer = localStorage.getItem("cb_upd_dismissed") || "";
    const showBanner = !!(upd.update_available && dismissedVer !== upd.latest_version);
    updBanner.classList.toggle("hidden", !showBanner);
    if (showBanner) {
      const txt = document.getElementById("upd-banner-text");
      if (txt) {
        txt.innerHTML = `<strong>Citizen Buddy v${upd.latest_version}</strong> is available (you have v${upd.current_version}). Update in 1 click while keeping all your profiles &amp; settings!`;
      }
      updBanner.dataset.ver = upd.latest_version;
    }
  }

  // Top-bar "Enter Passphrase" pill when Alpha 5.0 returns UNAUTHENTICATED
  const passPill = document.getElementById("btn-pass-pill");
  if (passPill) {
    passPill.classList.toggle("hidden", !(state.grpc && state.grpc.needs_passphrase));
  }

  // Update live connection feedback inside Setup Wizard Step 2 when modal is open
  const onbPassStatus = document.getElementById("onb-pass-status");
  const onbSaveBtn = document.getElementById("onb-save-pass");
  if (onbPassStatus && !document.getElementById("onboarding-modal")?.classList.contains("hidden")) {
    if (isLive && !isStale) {
      const who = t.context_mode === "onfoot" ? "On Foot" : (t.ship?.name || "In Ship");
      onbPassStatus.innerHTML = `<span style="color:var(--ok); font-weight:700;">✅ CONNECTED LIVE to Star Citizen!</span> <span class="muted">(${who})</span>`;
      if (onbSaveBtn) onbSaveBtn.textContent = "✓ CONNECTED";
    } else if (state.grpc && state.grpc.needs_passphrase) {
      onbPassStatus.innerHTML = `<span style="color:var(--danger); font-weight:700;">⚠ Passphrase rejected</span> — check your Telemetry Passphrase in Star Citizen (Options → Comms, FOIP &amp; Head Tracking).`;
      if (onbSaveBtn) onbSaveBtn.textContent = "SAVE & CONNECT";
    } else if (settings.telemetry_passphrase && onbPassStatus.dataset.saved === "1") {
      onbPassStatus.innerHTML = `<span style="color:var(--ok); font-weight:700;">✓ Passphrase saved!</span> <span class="muted">Waiting for Star Citizen to connect...</span>`;
    }
  }

  // Show 1-click Reconnect SC pill whenever WAITING or STALE (hides automatically once LIVE!)
  const recPill = document.getElementById("btn-reconnect-pill");
  if (recPill) {
    recPill.classList.toggle("hidden", isLive && !isStale);
  }

  // Top-bar "Enable Controls (Admin)" pill when Star Citizen is running elevated
  const adminPill = document.getElementById("btn-admin-pill");
  if (adminPill) {
    adminPill.classList.toggle("hidden", !state.controls_need_admin);
  }

  // Update all mounted modules
  updateFlight(panes.flight, state);
  updateMfd(panes.mfd, state, bootstrapData);
  updateKeybinds(state);
  handleDeckCommand(state);
  handleJurisdictionAndInhibit(state, t);
  updateBlueprints(panes.blueprints, state);
  updateOnFoot(panes.onfoot, state);
  updateMining(panes.mining, state);
  updateNav(panes.nav, state);
  updateOps(panes.ops, state);
  updatePhoto(panes.photo, state);
  updateServer(panes.server, state);
  updateLogs(panes.logs, state);
  updateSettings(panes.settings, state);

  // Co-Pilot Voice & Refinery Ready chime alerts + Windows Native Voice status sync
  checkVoiceAndRefineryAlerts(state, settings, toast);
  syncNativeVoiceState(state.voice_control, settings, toast, runVoiceClientCmd);

  // Optional Alpha 5.0 Discrete EventsFrame instant alerts (Spawn / Downed / Dead / Seat)
  if (settings.niche_event_toasts !== false && Array.isArray(t.events) && t.events.length) {
    const evSig = `${t.timestamp}:${t.events.join(",")}`;
    if (evSig !== window._cbLastEvSig) {
      window._cbLastEvSig = evSig;
      const evLabels = {
        DOWNED: "⚠ You were incapacitated (DOWNED)!",
        DEAD: "☠ Character died",
        RESPAWN: "✨ Respawned",
        SPAWN: "✨ Spawned in verse",
        ENTER_SEAT: "🛫 Entered seat",
        LEAVE_SEAT: "🚶 Left seat",
      };
      for (const ev of t.events) {
        if (evLabels[ev]) toast(evLabels[ev]);
      }
    }
  }

  // Update Mini-HUD overlay if open
  const mh = document.getElementById("mini-hud-overlay");
  if (mh && !mh.classList.contains("hidden")) {
    const s = t.ship || {};
    const c = t.character || {};
    const sh = s.shields || {};
    const avgSh = Math.round(((sh.front ?? 100) + (sh.back ?? 100) + (sh.left ?? 100) + (sh.right ?? 100)) / 4);
    const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
    setTxt("mh-source", t.source || "DEMO");
    setTxt("mh-ship", t.context_mode === "onfoot" ? "ON FOOT" : (s.name || "SHIP"));
    const locStr = c.location || (log && log.last_zone) || "—";
    const astro = state.astro || {};
    const astroTag = astro.known ? ` • ${astro.phase === "NIGHT" ? "🌙" : "☀"} ${astro.local_time}` : "";
    setTxt("mh-loc", `${locStr}${astroTag}`);
    setTxt("mh-speed", `${Math.round(s.speed || 0)} m/s`);
    setTxt("mh-shields", `${avgSh}%`);
    setTxt("mh-hull", `${Math.round(s.hull_pct ?? 100)}%`);
    setTxt("mh-vitals", `${Math.round(c.health ?? 100)}% / ${Math.round(c.oxygen ?? 100)}%`);
  }
}

function connectWebSocket() {
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  ws = new WebSocket(`${proto}//${window.location.host}/ws`);

  ws.onmessage = (evt) => {
    try {
      const msg = JSON.parse(evt.data);
      if (msg.type === "state") {
        handleStateUpdate(msg);
      }
    } catch {
      // ignore malformed frames
    }
  };

  ws.onopen = () => {
    document.body.classList.remove("ws-disconnected");
    document.getElementById("ws-disconnect-banner")?.classList.add("hidden");
  };

  ws.onclose = () => {
    document.body.classList.add("ws-disconnected");
    document.getElementById("ws-disconnect-banner")?.classList.remove("hidden");
    const badge = document.getElementById("mode-badge");
    if (badge) {
      badge.textContent = "DISCONNECTED";
      badge.className = "badge badge-off";
    }
    const dot = document.getElementById("conn-dot");
    if (dot) dot.classList.remove("live");
    setTimeout(connectWebSocket, 1500);
  };
}

let openOnboardingModal = () => {};

async function init() {
  bootstrapData = await fetch("/api/bootstrap").then((r) => r.json());
  settings = bootstrapData.settings || {};

  // Mount modules
  mountFlight(panes.flight, api);
  mountMfd(panes.mfd, api);
  mountKeybinds(panes.keybinds, api);
  mountBlueprints(panes.blueprints, api);
  mountOnFoot(panes.onfoot, api);
  mountMining(panes.mining, api, bootstrapData);
  mountNav(panes.nav, api);
  mountOps(panes.ops, api);
  mountPhoto(panes.photo, api);
  mountServer(panes.server, api);
  mountLogs(panes.logs, api);
  mountSettings(panes.settings, api, bootstrapData);

  // LAN pill
  const lanPill = document.getElementById("status-lan");
  if (lanPill) {
    lanPill.textContent = `LAN: ${bootstrapData.lan_url}`;
    lanPill.addEventListener("click", () => {
      setActiveTab("settings");
      panes.settings._switchSection?.("tablet");
    });
  }

  // Interactive First-Run Onboarding Setup Wizard Modal
  const onbModal = document.getElementById("onboarding-modal");
  let onbStep = 1;
  const setOnbStep = (step) => {
    onbStep = Math.max(1, Math.min(3, step));
    const titles = {
      1: "Step 1 of 3 — Pick Your Cockpit Theme",
      2: "Step 2 of 3 — Connect Star Citizen & Sync Keybinds",
      3: "Step 3 of 3 — Tablet Access & Ready to Fly",
    };
    const sub = document.getElementById("onb-step-subtitle");
    if (sub) sub.textContent = titles[onbStep] || "";
    onbModal?.querySelectorAll("[data-onb-pane]").forEach((p) => {
      p.classList.toggle("hidden", Number(p.dataset.onbPane) !== onbStep);
    });
    onbModal?.querySelectorAll("[data-onb-pip]").forEach((pip) => {
      const n = Number(pip.dataset.onbPip);
      pip.classList.toggle("active", n === onbStep);
      pip.classList.toggle("done", n < onbStep);
    });
    document.getElementById("onb-back")?.classList.toggle("hidden", onbStep === 1);
    document.getElementById("onb-next")?.classList.toggle("hidden", onbStep === 3);
    document.getElementById("onb-finish")?.classList.toggle("hidden", onbStep !== 3);
  };

  openOnboardingModal = (startStep = 1) => {
    if (!onbModal) return;
    const themeSel = document.getElementById("onb-theme");
    if (themeSel) themeSel.value = settings.theme || "ramp";
    const passInp = document.getElementById("onb-passphrase");
    if (passInp) passInp.value = settings.telemetry_passphrase || "";
    const lanEl = document.getElementById("onb-lan-url");
    if (lanEl) lanEl.textContent = bootstrapData.lan_url || "";
    const scInfo = document.getElementById("onb-sc-detect");
    const scBtn = document.getElementById("onb-enable-telem");
    const inst = (bootstrapData.installations || [])[0];
    if (inst) {
      const on = !!(inst.telemetry && inst.telemetry.enabled);
      if (scInfo) scInfo.innerHTML = on
        ? `✅ <strong>${inst.channel}</strong> detected — Telemetry is already ENABLED!`
        : `Detected <strong>${inst.channel}</strong> (${inst.path}). Click to enable in <code>USER.cfg</code>.`;
      if (scBtn) {
        scBtn.textContent = on ? "✓ TELEMETRY ENABLED" : "1-CLICK ENABLE TELEMETRY";
        scBtn.disabled = on;
      }
    } else if (scInfo) {
      scInfo.textContent = "No Star Citizen folder auto-detected yet — you can add your path in SETUP → Game Connection.";
    }
    const kbSt = document.getElementById("onb-kb-status");
    if (kbSt && bootstrapData.keybinds && bootstrapData.keybinds.imported_count) {
      kbSt.textContent = `✅ Auto-synced ${bootstrapData.keybinds.imported_count} custom keybind(s) from actionmaps.xml!`;
    }
    setOnbStep(startStep);
    onbModal.classList.remove("hidden");
  };

  const closeOnboarding = async (markDone = true) => {
    onbModal?.classList.add("hidden");
    if (markDone) {
      await updateSettingsRemote({ onboarding_done: true });
      toast("Setup complete! Reopen anytime under SETUP → Game Connection → Open Setup Wizard.");
    }
  };

  document.getElementById("onb-theme")?.addEventListener("change", (e) => {
    updateSettingsRemote({ theme: e.target.value });
  });
  const doSaveOnbPass = async () => {
    const btn = document.getElementById("onb-save-pass");
    const stEl = document.getElementById("onb-pass-status");
    const val = (document.getElementById("onb-passphrase")?.value || "").trim();
    if (btn) { btn.disabled = true; btn.textContent = "SAVING..."; }
    await updateSettingsRemote({ telemetry_passphrase: val });
    if (btn) { btn.disabled = false; btn.textContent = val ? "✓ SAVED" : "SAVE & CONNECT"; }
    if (stEl) {
      stEl.dataset.saved = val ? "1" : "0";
      stEl.innerHTML = val
        ? `<span style="color:var(--accent); font-weight:700;">⏳ Passphrase saved — connecting to Star Citizen...</span>`
        : `<span class="muted">Passphrase cleared.</span>`;
    }
    toast(val ? "Passphrase saved — connecting to Star Citizen Alpha 5.0!" : "Passphrase cleared");
  };
  document.getElementById("onb-save-pass")?.addEventListener("click", doSaveOnbPass);
  document.getElementById("onb-passphrase")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); doSaveOnbPass(); }
  });

  document.getElementById("btn-reconnect-pill")?.addEventListener("click", async () => {
    const btn = document.getElementById("btn-reconnect-pill");
    if (btn) { btn.disabled = true; btn.textContent = "⏳ Connecting..."; }
    await fetch("/api/telemetry/reconnect", { method: "POST" }).catch(() => {});
    toast("Reconnecting to Star Citizen telemetry...");
    setTimeout(() => {
      if (btn) { btn.disabled = false; btn.textContent = "🔄 Reconnect SC"; }
    }, 1800);
  });

  document.getElementById("btn-pass-pill")?.addEventListener("click", () => {
    openOnboardingModal(2);
  });

  document.getElementById("onb-enable-telem")?.addEventListener("click", async () => {
    const inst = (bootstrapData.installations || [])[0];
    if (!inst) {
      onbModal?.classList.add("hidden");
      setActiveTab("settings");
      panes.settings._switchSection?.("game");
      return;
    }
    const res = await fetch("/api/telemetry/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel_path: inst.path, enable: true }),
    }).then((r) => r.json());
    if (res.ok) {
      const scInfo = document.getElementById("onb-sc-detect");
      const scBtn = document.getElementById("onb-enable-telem");
      if (scInfo) scInfo.innerHTML = `✅ <strong>Telemetry ENABLED</strong> for ${inst.channel}! Restart Star Citizen once.`;
      if (scBtn) { scBtn.textContent = "✓ TELEMETRY ENABLED"; scBtn.disabled = true; }
      toast(`Telemetry ENABLED for ${inst.channel}!`);
    }
  });
  document.getElementById("onb-sync-kb")?.addEventListener("click", async () => {
    const res = await fetch("/api/keybinds/sync", { method: "POST" }).then((r) => r.json());
    const kbSt = document.getElementById("onb-kb-status");
    if (kbSt) kbSt.textContent = res.ok ? `✅ ${res.message}` : (res.error || "Could not sync");
    toast(res.message || res.error || "Keybinds synced");
  });
  document.getElementById("onb-allow-fw")?.addEventListener("click", async () => {
    const res = await fetch("/api/network/allow-firewall", { method: "POST" }).then((r) => r.json());
    toast(res.message || res.error || "Firewall prompt opened");
  });
  document.getElementById("onb-back")?.addEventListener("click", () => setOnbStep(onbStep - 1));
  document.getElementById("onb-next")?.addEventListener("click", () => setOnbStep(onbStep + 1));
  document.getElementById("onb-finish")?.addEventListener("click", () => closeOnboarding(true));
  document.getElementById("onb-skip-top")?.addEventListener("click", () => closeOnboarding(true));

  // Automatically show the First-Run Onboarding Wizard for brand-new users (not in popout windows)
  if (!isPopout && !settings.onboarding_done) {
    openOnboardingModal(1);
  }

  // Guided 3-Step First-Time Setup Tutorial (shown while waiting for SC unless dismissed)
  const qsStrip = document.getElementById("quickstart-strip");
  const dismissedQs = localStorage.getItem("cb_qs_dismissed") === "1";
  const alreadyLive = bootstrapData.state && bootstrapData.state.telemetry && bootstrapData.state.telemetry.source === "LIVE";
  if (qsStrip && !isPopout && !dismissedQs && !alreadyLive) {
    qsStrip.classList.remove("hidden");
    document.getElementById("qs-open-pass")?.addEventListener("click", () => {
      openOnboardingModal(2);
    });
    document.getElementById("qs-sync-kb")?.addEventListener("click", async () => {
      const res = await fetch("/api/keybinds/sync", { method: "POST" }).then((r) => r.json());
      toast(res.message || res.error || "Keybinds synced!");
    });
    document.getElementById("qs-tablet")?.addEventListener("click", () => {
      setActiveTab("settings");
      panes.settings._switchSection?.("tablet");
    });
    document.getElementById("qs-dismiss")?.addEventListener("click", () => {
      localStorage.setItem("cb_qs_dismissed", "1");
      qsStrip.classList.add("hidden");
    });
  }

  // Debug pill -> jump straight to Setup -> Updates & Diagnostics
  document.getElementById("status-debug-badge")?.addEventListener("click", () => {
    setActiveTab("settings");
    panes.settings._switchSection?.("updates");
    const det = panes.settings.querySelector("#set-diag-details");
    if (det) det.open = true;
  });

  // Top-bar Admin elevation pill (when StarCitizen.exe is running as Administrator)
  document.getElementById("btn-admin-pill")?.addEventListener("click", async () => {
    toast("Approve the Windows UAC prompt on your PC to enable game controls...");
    const res = await fetch("/api/system/restart-admin", { method: "POST" }).then((r) => r.json()).catch(() => ({ ok: false }));
    if (res.ok) {
      const poll = setInterval(async () => {
        try {
          const b = await fetch("/api/bootstrap", { cache: "no-store" }).then((r) => r.json());
          if (b && b.version) {
            clearInterval(poll);
            window.location.reload();
          }
        } catch {}
      }, 1500);
    } else if (res.error) {
      toast(res.error);
    }
  });

  // Dismissible Update Banner buttons
  document.getElementById("upd-banner-hide")?.addEventListener("click", () => {
    const b = document.getElementById("update-banner");
    const ver = b?.dataset.ver || "";
    if (ver) localStorage.setItem("cb_upd_dismissed", ver);
    b?.classList.add("hidden");
    toast("Update notice hidden — you can still update anytime via SETUP → Updates");
  });
  document.getElementById("upd-banner-notes")?.addEventListener("click", () => {
    setActiveTab("settings");
    panes.settings._switchSection?.("updates");
  });
  document.getElementById("upd-banner-apply")?.addEventListener("click", async () => {
    const btn = document.getElementById("upd-banner-apply");
    if (btn) { btn.disabled = true; btn.textContent = "UPDATING & RESTARTING..."; }
    toast("Downloading update from GitHub — Citizen Buddy will restart automatically!");
    const res = await fetch("/api/app/apply-update", { method: "POST" }).then((r) => r.json()).catch(() => ({ ok: true }));
    if (res.ok) {
      const poll = setInterval(async () => {
        try {
          const b = await fetch("/api/bootstrap", { cache: "no-store" }).then((r) => r.json());
          if (b && b.version) {
            clearInterval(poll);
            window.location.reload();
          }
        } catch {}
      }, 1500);
    } else {
      if (btn) { btn.disabled = false; btn.textContent = "⬇ 1-CLICK UPDATE & RESTART"; }
      toast(res.error || "Update failed");
    }
  });

  // Top-bar update pill -> jump straight to Setup -> Updates
  document.getElementById("btn-update-pill")?.addEventListener("click", () => {
    setActiveTab("settings");
    panes.settings._switchSection?.("updates");
  });

  // Top-bar quick Voice Control toggle
  document.getElementById("btn-voice-pill")?.addEventListener("click", async () => {
    if (isVoiceControlListening()) {
      stopVoiceControl();
      toast("Voice Control OFF");
    } else {
      const ok = await startVoiceControl(api, api.getSettings);
      if (ok) toast("🎙 Voice Control ON — speak any ship command!");
    }
  });

  // Top-bar quick profile switcher
  const profSel = document.getElementById("top-profile-select");
  if (profSel) {
    syncTopProfileSelect(bootstrapData.profiles || [], settings.active_profile);
    profSel.addEventListener("change", async () => {
      const pid = profSel.value;
      const res = await fetch("/api/profiles/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile_id: pid }),
      }).then((r) => r.json());
      if (res.ok) {
        api.applyRemoteSettings(res.settings);
        syncTopProfileSelect(res.profiles, pid);
        toast(`Switched to profile: ${res.profile?.name || pid}`);
      }
    });
  }

  // Tab bar clicks
  document.getElementById("tab-bar").addEventListener("click", (e) => {
    const btn = e.target.closest(".tab-btn");
    if (!btn) return;
    setActiveTab(btn.dataset.tab);
  });

  // Friendly "More" popover menu toggle + auto-close on outside click
  const moreBtn = document.getElementById("btn-more-menu");
  const moreMenu = document.getElementById("more-menu-popover");
  moreBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    moreMenu?.classList.toggle("hidden");
  });
  document.addEventListener("click", (e) => {
    if (moreMenu && !moreMenu.classList.contains("hidden") && !e.target.closest(".more-menu-wrap")) {
      moreMenu.classList.add("hidden");
    }
  });
  moreMenu?.addEventListener("click", () => {
    setTimeout(() => moreMenu.classList.add("hidden"), 80);
  });

  // Auto-switch toggle
  document.getElementById("btn-auto-switch").addEventListener("click", () => {
    updateSettingsRemote({ auto_switch: !settings.auto_switch });
    toast(`Auto-Switch ${!settings.auto_switch ? "ON" : "OFF"}`);
  });

  // Cockpit Lock (1 tap to lock, double-tap within 450ms to unlock — mobile friendly!)
  const lockBtn = document.getElementById("btn-cockpit-lock");
  let lastLockTap = 0;
  lockBtn?.addEventListener("click", () => {
    if (!settings.cockpit_lock) {
      updateSettingsRemote({ cockpit_lock: true });
      toast("Cockpit buttons LOCKED — double-tap to unlock");
      return;
    }
    const now = Date.now();
    if (now - lastLockTap <= 450) {
      lastLockTap = 0;
      updateSettingsRemote({ cockpit_lock: false });
      toast("Cockpit buttons UNLOCKED");
    } else {
      lastLockTap = now;
      toast("Tap once more to UNLOCK cockpit");
    }
  });

  // Pin Always-On-Top toggle (for floating over borderless Star Citizen)
  let pinned = false;
  const pinBtn = document.getElementById("btn-pin");
  if (pinBtn) {
    pinBtn.addEventListener("click", async () => {
      pinned = !pinned;
      const res = await fetch("/api/window/topmost", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: pinned }),
      }).then((r) => r.json()).catch(() => ({ ok: false }));
      if (res.ok) {
        pinBtn.classList.toggle("on", pinned);
        const pinPill = document.getElementById("mm-pin-pill");
        if (pinPill) {
          pinPill.textContent = pinned ? "ON" : "OFF";
          pinPill.classList.toggle("on", pinned);
        }
        toast(pinned ? "Window PINNED on top of borderless Star Citizen" : "Window unpinned");
      }
    });
  }

  // Mini-HUD Companion Mode (great for phones & small tablets)
  const miniHud = document.getElementById("mini-hud-overlay");
  document.getElementById("btn-mini-hud")?.addEventListener("click", () => {
    miniHud?.classList.remove("hidden");
  });
  document.getElementById("btn-exit-mini-hud")?.addEventListener("click", () => {
    miniHud?.classList.add("hidden");
  });
  miniHud?.addEventListener("click", async (e) => {
    const act = e.target.closest("[data-mh-action]");
    if (act) {
      triggerAction(act.dataset.mhAction);
      return;
    }
    if (e.target.closest("[data-mh-photo]")) {
      const res = await fetch("/api/photo/capture", { method: "POST" }).then((r) => r.json());
      toast(res.message || res.error || "Screenshot captured");
    }
  });

  // Pop-out current tab into its own window
  document.getElementById("btn-popout").addEventListener("click", () => {
    const url = `${window.location.origin}/?tab=${encodeURIComponent(activeTab)}&popout=1`;
    window.open(url, `cb_${activeTab}_${Date.now()}`, "width=960,height=640,menubar=no,toolbar=no,location=no,status=no");
  });

  // Fullscreen / Tablet Maximize toggle (works on PC, Android tablets, and iPad/iPhone Safari)
  const fullBtn = document.getElementById("btn-fullscreen");
  const syncFullBtn = () => {
    const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement || document.body.classList.contains("tablet-max"));
    if (fullBtn) {
      fullBtn.classList.toggle("on", isFs);
      fullBtn.textContent = isFs ? "✕ Exit Full" : "⛶ Fullscreen";
    }
  };
  document.addEventListener("fullscreenchange", syncFullBtn);
  document.addEventListener("webkitfullscreenchange", syncFullBtn);

  fullBtn?.addEventListener("click", async () => {
    const docEl = document.documentElement;
    const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement);
    const isMax = document.body.classList.contains("tablet-max");

    if (isFs || isMax) {
      document.body.classList.remove("tablet-max");
      try {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      } catch {}
      syncFullBtn();
      return;
    }

    const reqFs = docEl.requestFullscreen || docEl.webkitRequestFullscreen || docEl.msRequestFullscreen;
    if (reqFs) {
      try {
        await reqFs.call(docEl);
        document.body.classList.add("tablet-max");
        syncFullBtn();
        return;
      } catch {
        // Fall through to tablet-max mode
      }
    }
    // Fallback for iPad/iPhone Safari tabs where Fullscreen API is restricted
    document.body.classList.add("tablet-max");
    syncFullBtn();
    toast("Maximized! For true edge-to-edge on iPad/iPhone: tap Share → Add to Home Screen");
  });

  // Clean in-app Quit button (with confirmation to prevent accidental shutdown)
  document.getElementById("btn-quit")?.addEventListener("click", async () => {
    if (!confirm("Quit Citizen Buddy and shut down the local server?")) return;
    toast("Shutting down Citizen Buddy...");
    await fetch("/api/server/shutdown", { method: "POST" }).catch(() => {});
    setTimeout(() => window.close(), 300);
  });

  // Clock tick & friendly rotating quick tips in bottom status bar
  setInterval(() => {
    const el = document.getElementById("status-clock");
    if (el) el.textContent = new Date().toLocaleTimeString([], { hour12: false });
  }, 1000);

  const quickTips = [
    "Tip: Press Alt+1 through Alt+9 to jump between cockpit tabs instantly",
    "Tip: Back up your Star Citizen keybinds in ⌨ KEYBINDS before major patches",
    "Tip: Tap any shield face on ✈ FLIGHT to divert shields (tap center to balance)",
    "Tip: Click the LAN address on the right to open Citizen Buddy on an iPad or phone",
    "Tip: Double-tap 🔒 Locked in the top bar to unlock cockpit buttons on mobile",
    "Tip: Turn on 🎙 Voice in the top bar for hands-free ship & shield commands",
  ];
  let tipIdx = 0;
  setInterval(() => {
    const el = document.getElementById("status-tip");
    if (!el) return;
    tipIdx = (tipIdx + 1) % quickTips.length;
    el.innerHTML = `<span class="muted">${quickTips[tipIdx]}</span>`;
  }, 16000);

  // Alt+1..9, Alt+0 (LOGS), Ctrl+, (SETUP) fast keyboard tab switcher
  const tabShortcutOrder = ["flight", "onfoot", "mfd", "keybinds", "mining", "nav", "ops", "photo", "server", "logs"];
  window.addEventListener("keydown", (e) => {
    const tag = (e.target && e.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") return;
    if (document.getElementById("kb-capture-modal")) return;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key === ",") {
      e.preventDefault();
      setActiveTab("settings");
      return;
    }
    if (!e.altKey || e.ctrlKey || e.shiftKey || e.metaKey) return;
    if (e.key === "0") {
      e.preventDefault();
      setActiveTab("logs");
      return;
    }
    const idx = Number(e.key) - 1;
    if (idx >= 0 && idx < tabShortcutOrder.length) {
      e.preventDefault();
      setActiveTab(tabShortcutOrder[idx]);
    }
  });

  applySettingsVisuals();
  const cmdPalette = initCommandPalette(api);
  document.getElementById("btn-cmd-palette")?.addEventListener("click", () => cmdPalette?.open());

  // Desktop Collapsible Right Quick Bar (persisted in localStorage)
  const syncQuickbarState = (collapsed) => {
    document.body.classList.toggle("quickbar-collapsed", collapsed);
    const tb = document.getElementById("btn-quickbar-toggle");
    if (tb) tb.classList.toggle("on", !collapsed);
  };
  syncQuickbarState(localStorage.getItem("cb_quickbar_collapsed") === "1");
  const toggleQuickbar = () => {
    const next = !document.body.classList.contains("quickbar-collapsed");
    localStorage.setItem("cb_quickbar_collapsed", next ? "1" : "0");
    syncQuickbarState(next);
  };
  document.getElementById("btn-quickbar-toggle")?.addEventListener("click", toggleQuickbar);
  document.getElementById("qb-collapse-btn")?.addEventListener("click", toggleQuickbar);

  document.getElementById("quickbar")?.addEventListener("click", async (e) => {
    const actBtn = e.target.closest("[data-action]");
    if (actBtn) {
      triggerAction(actBtn.dataset.action, Number(actBtn.dataset.holdMs || 0));
      return;
    }
    const photoBtn = e.target.closest("[data-mh-photo]");
    if (photoBtn) {
      if (settings.cockpit_lock) {
        toast("Cockpit is LOCKED — double-tap 🔒 Locked to unlock");
        return;
      }
      const r = await fetch("/api/photo/capture", { method: "POST" }).then((x) => x.json()).catch(() => ({}));
      toast(r.message || r.error || "Captured lossless PNG!");
    }
  });

  // Tablet / Touch Bottom Sheet ("More Tabs")
  const sheet = document.getElementById("mobile-more-sheet");
  document.getElementById("btn-mobile-more")?.addEventListener("click", () => {
    sheet?.classList.remove("hidden");
  });
  document.getElementById("mobile-sheet-close")?.addEventListener("click", () => {
    sheet?.classList.add("hidden");
  });
  sheet?.addEventListener("click", (e) => {
    if (e.target === sheet) {
      sheet.classList.add("hidden");
      return;
    }
    const btn = e.target.closest("[data-sheet-tab]");
    if (btn) {
      setActiveTab(btn.dataset.sheetTab);
      sheet.classList.add("hidden");
    }
  });

  // Pop-Out Window Tab Switcher
  document.getElementById("popout-tab-select")?.addEventListener("change", (e) => {
    setActiveTab(e.target.value);
  });

  // Keyboard Arrow-Key Navigation on #tab-bar (ARIA tablist)
  document.getElementById("tab-bar")?.addEventListener("keydown", (e) => {
    if (!["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
    const tabs = Array.from(document.querySelectorAll("#tab-bar .tab-btn[data-tab]:not(.hidden)"));
    const idx = tabs.indexOf(document.activeElement);
    if (idx < 0 || !tabs.length) return;
    e.preventDefault();
    const delta = (e.key === "ArrowDown" || e.key === "ArrowRight") ? 1 : -1;
    const next = tabs[(idx + delta + tabs.length) % tabs.length];
    next.focus();
    setActiveTab(next.dataset.tab);
  });

  setActiveTab(initialTab);
  if (bootstrapData.state) {
    handleStateUpdate(bootstrapData.state);
  }
  connectWebSocket();
}

init();
