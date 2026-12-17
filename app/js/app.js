/**
 * Citizen Buddy — Main Frontend Controller
 * Manages WebSocket live state, Auto-Switch Context Mode, Cockpit Lock
 * (hold 1s to unlock), Pop-out Windows, Themes/Layouts, and Toasts.
 */
import { mountFlight, updateFlight } from "./modules/flight.js";
import { mountMfd, updateMfd } from "./modules/mfd.js";
import { mountOnFoot, updateOnFoot } from "./modules/onfoot.js";
import { mountMining, updateMining } from "./modules/mining.js";
import { mountPhoto, updatePhoto } from "./modules/photo.js";
import { mountServer, updateServer } from "./modules/server.js";
import { mountLogs, updateLogs } from "./modules/logs.js";
import { mountSettings, updateSettings } from "./modules/settings.js";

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
let ws = null;
let lockHoldTimer = null;

const panes = {
  flight: document.getElementById("pane-flight"),
  mfd: document.getElementById("pane-mfd"),
  onfoot: document.getElementById("pane-onfoot"),
  mining: document.getElementById("pane-mining"),
  photo: document.getElementById("pane-photo"),
  server: document.getElementById("pane-server"),
  logs: document.getElementById("pane-logs"),
  settings: document.getElementById("pane-settings"),
};

function toast(message) {
  const root = document.getElementById("toast-root");
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = message;
  root.appendChild(el);
  setTimeout(() => el.remove(), 3200);
}

function setActiveTab(tab) {
  if (!panes[tab]) return;
  activeTab = tab;
  document.querySelectorAll(".tab-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.tab === tab);
  });
  Object.entries(panes).forEach(([k, el]) => {
    el.classList.toggle("active", k === tab);
  });
}

function applySettingsVisuals() {
  document.documentElement.setAttribute("data-theme", settings.theme || "aegis");
  document.documentElement.setAttribute("data-layout", settings.layout || "auto");

  const autoBtn = document.getElementById("btn-auto-switch");
  if (autoBtn) autoBtn.classList.toggle("on", !!settings.auto_switch);

  const lockBtn = document.getElementById("btn-cockpit-lock");
  if (lockBtn) {
    lockBtn.classList.toggle("locked", !!settings.cockpit_lock);
    lockBtn.textContent = settings.cockpit_lock ? "LOCKED (HOLD)" : "UNLOCKED";
  }

  // Visually lock interactive MFD grids when cockpit lock is on
  document.querySelectorAll(".mfd-grid").forEach((g) => {
    g.classList.toggle("locked-overlay", !!settings.cockpit_lock);
  });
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

async function triggerAction(actionId) {
  if (settings.cockpit_lock && !actionId.startsWith("demo_mode_")) {
    toast("Cockpit is LOCKED — hold LOCKED button for 1s to unlock");
    return;
  }
  const res = await fetch("/api/action", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action_id: actionId }),
  }).then((r) => r.json());

  if (res.message) {
    toast(res.message);
  } else if (!res.ok && res.error) {
    toast(`Action failed: ${res.error}`);
  }
}

const api = {
  toast,
  triggerAction,
  updateSettings: updateSettingsRemote,
  getSettings: () => settings,
};

function handleStateUpdate(state) {
  const t = state.telemetry;
  const log = state.log || {};

  // Top bar badges
  const badge = document.getElementById("mode-badge");
  const dot = document.getElementById("conn-dot");
  const isLive = t.source === "LIVE";
  if (badge) {
    badge.textContent = t.source;
    badge.className = `badge ${isLive ? "badge-live" : t.source === "OFFLINE" ? "badge-off" : "badge-demo"}`;
  }
  if (dot) dot.classList.toggle("live", isLive);

  const shipEl = document.getElementById("top-ship-name");
  if (shipEl) {
    shipEl.textContent = t.context_mode === "onfoot"
      ? `ON FOOT • ${t.character.location}`
      : `${t.ship.name}`;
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
  const demoCtrl = document.getElementById("demo-controls");
  if (demoCtrl) demoCtrl.classList.toggle("hidden", isLive);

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

  // Update all mounted modules
  updateFlight(panes.flight, state);
  updateMfd(panes.mfd, state, bootstrapData);
  updateOnFoot(panes.onfoot, state);
  updateMining(panes.mining, state);
  updatePhoto(panes.photo, state);
  updateServer(panes.server, state);
  updateLogs(panes.logs, state);
  updateSettings(panes.settings, state);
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

  ws.onclose = () => {
    setTimeout(connectWebSocket, 1500);
  };
}

async function init() {
  bootstrapData = await fetch("/api/bootstrap").then((r) => r.json());
  settings = bootstrapData.settings || {};

  // Mount modules
  mountFlight(panes.flight, api);
  mountMfd(panes.mfd, api);
  mountOnFoot(panes.onfoot, api);
  mountMining(panes.mining, api, bootstrapData);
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

  // First-Run Quick-Start Bar (only if SC is detected with telemetry off and not dismissed)
  const qsStrip = document.getElementById("quickstart-strip");
  const primaryInstall = (bootstrapData.installations || [])[0];
  const dismissedQs = localStorage.getItem("cb_qs_dismissed") === "1";
  if (qsStrip && !isPopout && !dismissedQs && primaryInstall && !(primaryInstall.telemetry && primaryInstall.telemetry.enabled)) {
    qsStrip.classList.remove("hidden");
    const qsText = document.getElementById("qs-text");
    if (qsText) {
      qsText.textContent = `Star Citizen (${primaryInstall.channel}) detected — enable live telemetry in 1 click (auto-backs up USER.cfg), then restart the game.`;
    }
    document.getElementById("qs-enable-telem")?.addEventListener("click", async () => {
      const res = await fetch("/api/telemetry/toggle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel_path: primaryInstall.path, enable: true }),
      }).then((r) => r.json());
      if (res.ok) {
        qsStrip.classList.add("hidden");
        toast(`Telemetry ENABLED for ${primaryInstall.channel}! Restart Star Citizen to go LIVE.`);
      }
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

  // Tab bar clicks
  document.getElementById("tab-bar").addEventListener("click", (e) => {
    const btn = e.target.closest(".tab-btn");
    if (!btn) return;
    setActiveTab(btn.dataset.tab);
  });

  // Demo context switcher
  document.getElementById("demo-controls").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-demo]");
    if (!btn) return;
    triggerAction(btn.dataset.demo);
  });

  // Auto-switch toggle
  document.getElementById("btn-auto-switch").addEventListener("click", () => {
    updateSettingsRemote({ auto_switch: !settings.auto_switch });
    toast(`Auto-Switch ${!settings.auto_switch ? "ON" : "OFF"}`);
  });

  // Cockpit Lock (instant lock, hold 0.8s to unlock so you never bump it!)
  const lockBtn = document.getElementById("btn-cockpit-lock");
  const startHold = () => {
    if (!settings.cockpit_lock) {
      updateSettingsRemote({ cockpit_lock: true });
      toast("Cockpit buttons LOCKED");
      return;
    }
    lockHoldTimer = setTimeout(() => {
      updateSettingsRemote({ cockpit_lock: false });
      toast("Cockpit buttons UNLOCKED");
    }, 800);
  };
  const cancelHold = () => {
    if (lockHoldTimer) {
      clearTimeout(lockHoldTimer);
      lockHoldTimer = null;
    }
  };
  lockBtn.addEventListener("mousedown", startHold);
  lockBtn.addEventListener("touchstart", startHold, { passive: true });
  ["mouseup", "mouseleave", "touchend", "touchcancel"].forEach((ev) => lockBtn.addEventListener(ev, cancelHold));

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
        pinBtn.textContent = pinned ? "PINNED" : "PIN";
        toast(pinned ? "Window PINNED on top of borderless Star Citizen" : "Window unpinned");
      }
    });
  }

  // Pop-out current tab into its own window
  document.getElementById("btn-popout").addEventListener("click", () => {
    const url = `${window.location.origin}/?tab=${encodeURIComponent(activeTab)}&popout=1`;
    window.open(url, `cb_${activeTab}_${Date.now()}`, "width=960,height=640,menubar=no,toolbar=no,location=no,status=no");
  });

  // Fullscreen toggle
  document.getElementById("btn-fullscreen").addEventListener("click", () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });

  // Clean in-app Quit button
  document.getElementById("btn-quit")?.addEventListener("click", async () => {
    toast("Shutting down Citizen Buddy...");
    await fetch("/api/server/shutdown", { method: "POST" }).catch(() => {});
    setTimeout(() => window.close(), 300);
  });

  // Clock tick
  setInterval(() => {
    const el = document.getElementById("status-clock");
    if (el) el.textContent = new Date().toLocaleTimeString([], { hour12: false });
  }, 1000);

  applySettingsVisuals();
  setActiveTab(initialTab);
  if (bootstrapData.state) {
    handleStateUpdate(bootstrapData.state);
  }
  connectWebSocket();
}

init();
