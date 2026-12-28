/**
 * Citizen Buddy — Command Palette (Ctrl+K / Cmd+K)
 * Instant keyboard navigation to any Tab, Setup Section, Ship Action,
 * Emote, Custom Button, or Saved NAV Spot.
 */

function escHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const TAB_ITEMS = [
  { group: "TABS", label: "✈ Flight HUD & Shields", tab: "flight", hint: "Alt+1" },
  { group: "TABS", label: "🚶 On-Foot Vitals & Survival", tab: "onfoot", hint: "Alt+2" },
  { group: "TABS", label: "🎛 Controls, Macros & Emotes", tab: "mfd", hint: "Alt+3" },
  { group: "TABS", label: "⌨ Keybind Mapper & Backups", tab: "keybinds", hint: "Alt+4" },
  { group: "TABS", label: "🧬 Blueprints, Hunting & Wikelo", tab: "blueprints", hint: "Crafts" },
  { group: "TABS", label: "⛏ Mining & Refinery Timers", tab: "mining", hint: "Alt+5" },
  { group: "TABS", label: "🧭 NAV 3D Arrow & Saved Spots", tab: "nav", hint: "Alt+6" },
  { group: "TABS", label: "📦 OPS & Trade Logger", tab: "ops", hint: "Alt+7" },
  { group: "TABS", label: "📷 Photo Mode (4K PNG Studio)", tab: "photo", hint: "Alt+8" },
  { group: "TABS", label: "📡 Live Server & Shard Health", tab: "server", hint: "Alt+9" },
  { group: "TABS", label: "📜 Kill Feed, Logs & Contracts", tab: "logs", hint: "Alt+0" },
  { group: "TABS", label: "⚙ Setup, Themes & Voice", tab: "settings", hint: "Ctrl+," },
];

const QUICK_ACTIONS = [
  { group: "ACTIONS", label: "Flight Ready", actionId: "flight_ready", hint: "Ship" },
  { group: "ACTIONS", label: "Request Landing (ATC)", actionId: "request_landing", hint: "Ship" },
  { group: "ACTIONS", label: "Toggle Master Mode (SCM / NAV)", actionId: "toggle_master_mode", hint: "Ship" },
  { group: "ACTIONS", label: "Toggle Landing Gear", actionId: "toggle_landing_gear", hint: "Ship" },
  { group: "ACTIONS", label: "Toggle VTOL", actionId: "toggle_vtol", hint: "Ship" },
  { group: "ACTIONS", label: "Toggle Coupled / Decoupled", actionId: "toggle_coupled", hint: "Ship" },
  { group: "ACTIONS", label: "Open / Close Exterior Doors", actionId: "toggle_doors", hint: "Ship" },
  { group: "ACTIONS", label: "Lock / Unlock Ports", actionId: "toggle_locks", hint: "Ship" },
  { group: "ACTIONS", label: "Balance Shields", actionId: "shield_reset", hint: "Shields" },
  { group: "ACTIONS", label: "Ping Radar", actionId: "ping_scan", hint: "Scan" },
  { group: "ACTIONS", label: "Capture Lossless 4K PNG", photo: true, hint: "Photo" },
];

export function initCommandPalette(api) {
  let backdrop = null;
  let activeIdx = 0;
  let filtered = [];

  function buildCatalog() {
    const items = [...TAB_ITEMS, ...QUICK_ACTIONS];
    const st = api.getLastState?.() || {};
    (st.custom_buttons || []).forEach((b) => {
      items.push({ group: "CUSTOM", label: b.label, keybind: b.keybind, hint: b.keybind });
    });
    (st.emotes || []).slice(0, 20).forEach((e) => {
      items.push({ group: "EMOTES", label: `${e.label} (${e.cmd})`, emote: e.cmd, hint: "Emote" });
    });
    (st.waypoints || []).forEach((w) => {
      items.push({ group: "NAV SPOTS", label: `📍 ${w.title || w.name || "Saved Spot"}`, tab: "nav", hint: w.kind || "Spot" });
    });
    ((window._cbBlueprintsDb && window._cbBlueprintsDb.blueprints) || []).forEach((bp) => {
      items.push({ group: "BLUEPRINTS", label: `🧬 ${bp.name}`, bpId: bp.id, hint: bp.type || "Blueprint" });
    });
    return items;
  }

  function close() {
    backdrop?.remove();
    backdrop = null;
  }

  async function runItem(item) {
    close();
    if (!item) return;
    if (item.bpId) {
      api.openBlueprint?.(item.bpId);
      return;
    }
    if (item.tab) {
      api.setActiveTab(item.tab);
      return;
    }
    if (item.photo) {
      if (api.getSettings().cockpit_lock) {
        api.toast("Cockpit is LOCKED — double-tap 🔒 Locked to unlock");
        return;
      }
      const r = await fetch("/api/photo/capture", { method: "POST" }).then((x) => x.json()).catch(() => ({}));
      api.toast(r.message || r.error || "Captured PNG");
      return;
    }
    if (item.actionId) {
      api.triggerAction(item.actionId);
      return;
    }
    if (item.keybind) {
      if (api.getSettings().cockpit_lock) {
        api.toast("Cockpit is LOCKED — double-tap 🔒 Locked to unlock");
        return;
      }
      const r = await fetch("/api/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action_id: "custom", keybind: item.keybind }),
      }).then((x) => x.json()).catch(() => ({}));
      api.toast(r.message || r.error || "Keybind sent");
      return;
    }
    if (item.emote) {
      if (api.getSettings().cockpit_lock) {
        api.toast("Cockpit is LOCKED — double-tap 🔒 Locked to unlock");
        return;
      }
      const r = await fetch("/api/emotes/trigger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cmd: item.emote }),
      }).then((x) => x.json()).catch(() => ({}));
      api.toast(r.message || r.error || `Sent ${item.emote}`);
    }
  }

  function renderList(listEl) {
    if (!filtered.length) {
      listEl.innerHTML = `<div class="muted" style="padding:14px; text-align:center; font-size:0.82rem;">No matching tabs, actions, or spots.</div>`;
      return;
    }
    listEl.innerHTML = filtered
      .slice(0, 14)
      .map(
        (it, i) => `
        <button class="cmd-palette-item ${i === activeIdx ? "active" : ""}" data-cp-idx="${i}">
          <span><span class="muted mono" style="font-size:0.68rem; margin-right:8px;">${escHtml(it.group)}</span>${escHtml(it.label)}</span>
          <span class="muted mono" style="font-size:0.7rem;">${escHtml(it.hint || "")}</span>
        </button>`
      )
      .join("");
  }

  function open() {
    if (backdrop) { close(); return; }
    const all = buildCatalog();
    filtered = all;
    activeIdx = 0;

    backdrop = document.createElement("div");
    backdrop.className = "cmd-palette-backdrop";
    backdrop.innerHTML = `
      <div class="cmd-palette-box" role="dialog" aria-label="Command Palette">
        <input class="cmd-palette-input" id="cp-input" placeholder="Jump to any tab, ship action, emote, or spot... (↑/↓ Enter, Esc)" autocomplete="off" />
        <div class="cmd-palette-list" id="cp-list"></div>
      </div>
    `;
    document.body.appendChild(backdrop);

    const inp = backdrop.querySelector("#cp-input");
    const listEl = backdrop.querySelector("#cp-list");
    renderList(listEl);
    inp.focus();

    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) close();
      const btn = e.target.closest("[data-cp-idx]");
      if (btn) runItem(filtered[Number(btn.dataset.cpIdx)]);
    });

    inp.addEventListener("input", () => {
      const q = inp.value.trim().toLowerCase();
      filtered = q
        ? all.filter((it) => `${it.group} ${it.label} ${it.hint || ""}`.toLowerCase().includes(q))
        : all;
      activeIdx = 0;
      renderList(listEl);
    });

    inp.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.preventDefault(); close(); }
      else if (e.key === "ArrowDown") {
        e.preventDefault();
        activeIdx = (activeIdx + 1) % Math.max(1, Math.min(14, filtered.length));
        renderList(listEl);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        const max = Math.max(1, Math.min(14, filtered.length));
        activeIdx = (activeIdx - 1 + max) % max;
        renderList(listEl);
      } else if (e.key === "Enter") {
        e.preventDefault();
        runItem(filtered[activeIdx]);
      }
    });
  }

  window.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      if (document.getElementById("kb-capture-modal")) return;
      e.preventDefault();
      open();
    }
  });

  return { open, close };
}
