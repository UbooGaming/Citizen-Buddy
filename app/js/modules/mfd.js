/**
 * Context-Aware Interactive MFD Controls & Multi-Key Macros.
 * Automatically adapts button decks to what you're doing (PILOT, TURRET, ON FOOT, MINING)
 * when AUTO is enabled, or lets you switch decks manually in 1 tap.
 */

const CORE_DECKS = [
  {
    title: "Power & Core Systems",
    buttons: [
      { id: "toggle_power", label: "POWER", sys: "power_on", bind: "U" },
      { id: "toggle_engines", label: "ENGINES", sys: "engines_on", bind: "I" },
      { id: "toggle_shields", label: "SHIELDS", sys: "shields_on", bind: "O" },
      { id: "toggle_weapons", label: "WEAPONS", sys: "weapons_on", bind: "P" },
    ],
  },
  {
    title: "Flight & Navigation",
    buttons: [
      { id: "toggle_master_mode", label: "SCM / NAV MODE", sys: "master_mode", bind: "B" },
      { id: "toggle_landing_gear", label: "LANDING GEAR", sys: "landing_gear", bind: "N" },
      { id: "toggle_vtol", label: "VTOL THRUSTERS", sys: "vtol", bind: "K" },
      { id: "toggle_coupled", label: "COUPLED", sys: "coupled", bind: "C" },
      { id: "toggle_cruise", label: "CRUISE CONTROL", sys: "cruise", bind: "ALT+C" },
      { id: "toggle_quantum", label: "QUANTUM SPOOL", sys: "quantum_spooled", bind: "B" },
    ],
  },
  {
    title: "Access, Comms & Countermeasures",
    buttons: [
      { id: "toggle_lights", label: "EXTERIOR LIGHTS", sys: "lights", bind: "L" },
      { id: "toggle_doors", label: "OPEN / CLOSE DOORS", sys: "doors_open", bind: "RALT+K" },
      { id: "toggle_locks", label: "LOCK / UNLOCK PORTS", sys: "ports_locked", bind: "RALT+L" },
      { id: "request_landing", label: "REQUEST ATC LANDING", sys: null, bind: "ALT+N" },
      { id: "launch_decoy", label: "LAUNCH DECOY", sys: null, bind: "H" },
      { id: "launch_noise", label: "LAUNCH NOISE FIELD", sys: null, bind: "J" },
    ],
  },
];

const DEFAULT_MACROS = [
  { id: "combat", label: "COMBAT MODE", keybind: "C", sub: "G-SAFE • GRAV • PREC • DECPL", tone: "danger" },
  { id: "travel", label: "QT TRAVEL MODE", keybind: "B, F6", sub: "NAV + MAX ENG", tone: "active" },
  { id: "landing", label: "LANDING PREP", keybind: "N, K, L, ALT+N", sub: "GEAR + VTOL + ATC", tone: "warn" },
  { id: "stealth", label: "STEALTH / COLD", keybind: "O, P, L", sub: "SHD/WEP/LGT OFF", tone: "" },
  { id: "accept", label: "ACCEPT INVITE", keybind: "[", sub: "KEY [", tone: "active" },
  { id: "decline", label: "DECLINE INVITE", keybind: "]", sub: "KEY ]", tone: "danger" },
];

const TURRET_DECKS = [
  {
    title: "Turret Systems & Aim",
    buttons: [
      { label: "TURRET POWER", keybind: "U", sub: "U", tone: "active" },
      { label: "GYRO STABILIZATION", keybind: "G", sub: "G", tone: "active" },
      { label: "SPEED LIMITER MODE", keybind: "Q", sub: "Q", tone: "" },
      { label: "TURRET LIGHTS", keybind: "L", sub: "L", tone: "warn" },
      { label: "CENTER / RECENTER", keybind: "C", sub: "C", tone: "" },
      { label: "EXIT TURRET", keybind: "Y", sub: "Y", tone: "danger" },
    ],
  },
  {
    title: "Targeting & Fire Control",
    buttons: [
      { label: "TARGET UNDER RETICLE", keybind: "T", sub: "T", tone: "danger" },
      { label: "CYCLE HOSTILES", keybind: "5", sub: "5", tone: "danger" },
      { label: "CYCLE ATTACKERS", keybind: "4", sub: "4", tone: "warn" },
      { label: "PIN TARGET 1", keybind: "1", sub: "1", tone: "" },
      { label: "PING SCAN", keybind: "TAB", sub: "TAB", tone: "" },
      { label: "STAGGERED FIRE", keybind: "F", sub: "F", tone: "" },
    ],
  },
  {
    title: "Comms & Survival",
    buttons: [
      { label: "ACCEPT INVITE", keybind: "[", sub: "[", tone: "active" },
      { label: "DECLINE INVITE", keybind: "]", sub: "]", tone: "danger" },
      { label: "WIPE VISOR", keybind: "ALT+X", sub: "ALT+X", tone: "" },
      { label: "HELMET TOGGLE", keybind: "ALT+H", sub: "ALT+H", tone: "warn" },
      { label: "MOBIGLAS", keybind: "F1", sub: "F1", tone: "" },
      { label: "HIDE CHAT HUD", keybind: "F12", sub: "F12", tone: "" },
    ],
  },
];

const ONFOOT_DECKS = [
  {
    title: "Gear & Combat",
    buttons: [
      { label: "MEDPEN", keybind: "C", sub: "C", tone: "active" },
      { label: "RELOAD", keybind: "R", sub: "R", tone: "" },
      { label: "MULTITOOL", keybind: "4", sub: "4", tone: "warn" },
      { label: "INVENTORY", keybind: "I", sub: "I", tone: "" },
      { label: "FLASHLIGHT", keybind: "T", sub: "T", tone: "warn" },
      { label: "HOLSTER / DRAW", keybind: "R", sub: "HOLD R", tone: "" },
    ],
  },
  {
    title: "Suit & Survival",
    buttons: [
      { label: "WIPE VISOR", keybind: "ALT+X", sub: "ALT+X", tone: "" },
      { label: "HELMET STORE / EQUIP", keybind: "ALT+H", sub: "ALT+H", tone: "warn" },
      { label: "REQUEST RESCUE", keybind: "M", sub: "M", tone: "danger" },
      { label: "MOBIGLAS", keybind: "F1", sub: "F1", tone: "" },
      { label: "STAR MAP", keybind: "F2", sub: "F2", tone: "" },
      { label: "3RD PERSON", keybind: "F4", sub: "F4", tone: "" },
    ],
  },
  {
    title: "Quick Actions",
    buttons: [
      { label: "ACCEPT INVITE", keybind: "[", sub: "[", tone: "active" },
      { label: "DECLINE INVITE", keybind: "]", sub: "]", tone: "danger" },
      { label: "HIDE CHAT HUD", keybind: "F12", sub: "F12", tone: "" },
      { label: "EXIT SEAT", keybind: "Y", sub: "Y", tone: "warn" },
    ],
  },
];

const MINING_DECKS = [
  {
    title: "Mining & Salvage Laser",
    buttons: [
      { label: "MINING / SALVAGE MODE", keybind: "M", sub: "M", tone: "warn" },
      { label: "PING SCAN", keybind: "TAB", sub: "TAB", tone: "active" },
      { label: "SCAN MODE", keybind: "V", sub: "V", tone: "" },
      { label: "CYCLE GIMBAL", keybind: "G", sub: "G", tone: "" },
      { label: "CONSUMABLE 1", keybind: "ALT+1", sub: "ALT+1", tone: "active" },
      { label: "CONSUMABLE 2", keybind: "ALT+2", sub: "ALT+2", tone: "active" },
      { label: "CONSUMABLE 3", keybind: "ALT+3", sub: "ALT+3", tone: "active" },
      { label: "JETTISON CARGO", keybind: "ALT+J", sub: "ALT+J", tone: "danger" },
    ],
  },
  {
    title: "Shield Face Distribution",
    buttons: [
      { label: "SHIELD FRONT", keybind: "NUM8", sub: "NUM8", tone: "" },
      { label: "SHIELD BACK", keybind: "NUM2", sub: "NUM2", tone: "" },
      { label: "SHIELD LEFT", keybind: "NUM4", sub: "NUM4", tone: "" },
      { label: "SHIELD RIGHT", keybind: "NUM6", sub: "NUM6", tone: "" },
      { label: "SHIELD TOP", keybind: "NUM7", sub: "NUM7", tone: "" },
      { label: "SHIELD RESET", keybind: "NUM5", sub: "NUM5", tone: "active" },
    ],
  },
  {
    title: "Utility & Safety",
    buttons: [
      { label: "LIGHTS", keybind: "L", sub: "L", tone: "" },
      { label: "LANDING GEAR", keybind: "N", sub: "N", tone: "" },
      { label: "VTOL", keybind: "K", sub: "K", tone: "" },
      { label: "EXIT SEAT", keybind: "Y", sub: "Y", tone: "warn" },
      { label: "ACCEPT INVITE", keybind: "[", sub: "[", tone: "active" },
      { label: "DECLINE INVITE", keybind: "]", sub: "]", tone: "danger" },
    ],
  },
];

const PRESET_PACKS = {
  utility: [
    { label: "FLIGHT READY", keybind: "R", category: "Flight", tone: "active" },
    { label: "PING SCAN", keybind: "TAB", category: "Scan", tone: "" },
    { label: "SCAN MODE", keybind: "V", category: "Scan", tone: "" },
    { label: "MINING / SALVAGE", keybind: "M", category: "Industry", tone: "warn" },
    { label: "MOBIGLAS", keybind: "F1", category: "Utility", tone: "" },
    { label: "STAR MAP", keybind: "F2", category: "Utility", tone: "" },
    { label: "HIDE CHAT HUD", keybind: "F12", category: "HUD", tone: "" },
    { label: "EXIT SEAT", keybind: "Y", category: "Access", tone: "warn" },
  ],
  combat: [
    { label: "POWER: WEAPONS", keybind: "F5", category: "Power", tone: "danger" },
    { label: "POWER: ENGINES", keybind: "F6", category: "Power", tone: "warn" },
    { label: "POWER: SHIELDS", keybind: "F7", category: "Power", tone: "active" },
    { label: "RESET POWER", keybind: "F8", category: "Power", tone: "" },
    { label: "CYCLE HOSTILES", keybind: "5", category: "Targeting", tone: "danger" },
    { label: "PIN TARGET", keybind: "1", category: "Targeting", tone: "" },
    { label: "GIMBAL MODE", keybind: "G", category: "Weapons", tone: "" },
    { label: "SELF DESTRUCT", keybind: "BACKSPACE", category: "Danger", tone: "danger" },
  ],
};

function renderKeybindDeckGroup(decks) {
  return `
    <div class="grid-3">
      ${decks
        .map(
          (deck) => `
          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">${deck.title}</span>
              <span class="panel-sub">TOUCH MFD</span>
            </div>
            <div class="mfd-grid">
              ${deck.buttons
                .map(
                  (b) => `
                <button class="mfd-btn ${b.tone || ""}" data-custom-keybind="${b.keybind}">
                  <span>${b.label}</span>
                  <span class="mfd-sub">${b.sub}</span>
                </button>`
                )
                .join("")}
            </div>
          </div>`
        )
        .join("")}
    </div>
  `;
}

export function mountMfd(container, api) {
  container.innerHTML = `
    <div class="col" style="gap:10px;">
      <!-- Context-Aware Deck Selector -->
      <div class="panel" style="padding:9px 14px;">
        <div class="row" style="justify-content:space-between; align-items:center; gap:8px;">
          <div class="row" style="gap:6px;">
            <button class="tab-btn active" data-deck="pilot">PILOT</button>
            <button class="tab-btn" data-deck="turret">TURRET</button>
            <button class="tab-btn" data-deck="onfoot">ON FOOT</button>
            <button class="tab-btn" data-deck="mining">MINING</button>
          </div>
          <div class="row" style="gap:8px; align-items:center;">
            <span class="muted" id="mfd-ctx-hint" style="font-size:0.75rem;">Follows Pilot / Turret / On-Foot automatically</span>
            <button class="btn btn-sm btn-ok" id="mfd-btn-auto">AUTO-DECK: ON</button>
          </div>
        </div>
      </div>

      <!-- PILOT DECK -->
      <div id="mfd-deck-pilot" class="col" style="gap:10px;">
        <div class="panel" style="padding:10px 14px;">
          <div class="panel-head">
            <span class="panel-title">1-Tap Multi-Key Mode Macros</span>
            <div class="row" style="gap:6px;">
              <span class="panel-sub">COMBINED SEQUENCES</span>
              <button class="mini-btn" id="mfd-edit-macros-btn">✎ EDIT KEYS</button>
            </div>
          </div>
          <div class="mfd-grid" id="mfd-macros-grid" style="grid-template-columns: repeat(auto-fill, minmax(158px, 1fr));"></div>
          <div id="mfd-macros-editor" class="hidden col" style="gap:6px; margin-top:8px; padding-top:8px; border-top:1px solid var(--panel-border);">
            <div class="muted" style="font-size:0.75rem;">
              Enter comma-separated keys for each macro — e.g. for <strong>COMBAT MODE</strong> (G-Safe, Gravity Assist, Precision Lines, Decoupled): <code>ALT+G, ALT+V, ALT+P, C</code>
            </div>
            <div id="mfd-macros-edit-rows" class="grid-2" style="gap:6px;"></div>
            <div class="row" style="justify-content:flex-end;">
              <button class="btn btn-sm btn-ok" id="mfd-save-macros-btn">SAVE MACRO KEYS</button>
            </div>
          </div>
        </div>

        <div class="grid-3">
          ${CORE_DECKS.map(
            (deck) => `
            <div class="panel">
              <div class="panel-head">
                <span class="panel-title">${deck.title}</span>
                <span class="panel-sub">TOUCH MFD</span>
              </div>
              <div class="mfd-grid">
                ${deck.buttons
                  .map(
                    (b) => `
                  <button class="mfd-btn" data-action="${b.id}" ${b.sys ? `data-mfd-sys="${b.sys}"` : ""}>
                    <span>${b.label}</span>
                    <span class="mfd-sub" data-mfd-sub="${b.id}">${b.bind}</span>
                  </button>`
                  )
                  .join("")}
              </div>
            </div>`
          ).join("")}
        </div>
      </div>

      <!-- TURRET DECK -->
      <div id="mfd-deck-turret" class="hidden">${renderKeybindDeckGroup(TURRET_DECKS)}</div>

      <!-- ON FOOT DECK -->
      <div id="mfd-deck-onfoot" class="hidden">${renderKeybindDeckGroup(ONFOOT_DECKS)}</div>

      <!-- MINING DECK -->
      <div id="mfd-deck-mining" class="hidden">${renderKeybindDeckGroup(MINING_DECKS)}</div>

      <!-- Always-Available Custom Buttons & Multi-Key Macro Deck -->
      <div class="panel">
        <div class="panel-head">
          <span class="panel-title">Custom Buttons &amp; Multi-Key Macro Deck</span>
          <div class="row" style="gap:5px;">
            <button class="mini-btn" data-pack="utility">+ Flight &amp; Scan</button>
            <button class="mini-btn" data-pack="combat">+ Combat &amp; Power</button>
            <span class="panel-sub" id="mfd-custom-count">0 buttons</span>
          </div>
        </div>

        <div class="row" style="gap:8px; align-items:flex-end;">
          <div style="flex:1.4; min-width:140px;">
            <div class="kv-label">Button Name</div>
            <input class="input" id="mfd-add-label" placeholder="e.g. Combat Ready, Ping Scan, Star Map" />
          </div>
          <div style="flex:1.2; min-width:160px;">
            <div class="kv-label">Keybind or Macro (comma-separated)</div>
            <input class="input" id="mfd-add-key" placeholder="e.g. Tab  or  B, F5, O, P" />
          </div>
          <div style="width:115px;">
            <div class="kv-label">Style</div>
            <select class="select" id="mfd-add-tone">
              <option value="">Default</option>
              <option value="active">Green</option>
              <option value="warn">Amber</option>
              <option value="danger">Red</option>
            </select>
          </div>
          <button class="btn btn-ok" id="mfd-add-btn">+ ADD</button>
        </div>

        <div class="mfd-grid" id="mfd-custom-grid" style="margin-top:4px;"></div>
      </div>
    </div>
  `;

  container._autoDeck = true;
  container._activeDeck = "pilot";
  container._macros = DEFAULT_MACROS.map((m) => ({ ...m }));

  const renderMacros = (macros) => {
    container._macros = macros;
    const grid = container.querySelector("#mfd-macros-grid");
    if (grid) {
      grid.innerHTML = macros
        .map(
          (m) => `
          <button class="mfd-btn ${m.tone || ""}" data-custom-keybind="${m.keybind}">
            <span>${m.label}</span>
            <span class="mfd-sub">${m.sub || m.keybind}</span>
          </button>`
        )
        .join("");
    }
    const rows = container.querySelector("#mfd-macros-edit-rows");
    if (rows) {
      rows.innerHTML = macros
        .map(
          (m, idx) => `
          <div class="list-item" style="padding:6px 8px;">
            <div class="kv-label">${m.label} <span class="muted">(${m.sub || ""})</span></div>
            <input class="input" data-macro-idx="${idx}" value="${m.keybind}" style="margin-top:4px;" />
          </div>`
        )
        .join("");
    }
  };
  container._renderMacros = renderMacros;
  renderMacros(container._macros);

  container.querySelector("#mfd-edit-macros-btn").addEventListener("click", () => {
    container.querySelector("#mfd-macros-editor").classList.toggle("hidden");
  });

  container.querySelector("#mfd-save-macros-btn").addEventListener("click", async () => {
    const updated = container._macros.map((m, idx) => {
      const inp = container.querySelector(`[data-macro-idx="${idx}"]`);
      return { ...m, keybind: (inp ? inp.value.trim().toUpperCase() : m.keybind) || m.keybind };
    });
    const res = await fetch("/api/mfd/macros", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ macros: updated }),
    }).then((r) => r.json());
    if (res.ok) {
      renderMacros(res.mode_macros || updated);
      container.querySelector("#mfd-macros-editor").classList.add("hidden");
      api.toast("Combat & Mode macro keys saved!");
    }
  });

  const showDeck = (deckName) => {
    container._activeDeck = deckName;
    container.querySelectorAll("[data-deck]").forEach((b) => b.classList.toggle("active", b.dataset.deck === deckName));
    ["pilot", "turret", "onfoot", "mining"].forEach((d) => {
      container.querySelector(`#mfd-deck-${d}`)?.classList.toggle("hidden", d !== deckName);
    });
  };
  container._showDeck = showDeck;

  container.querySelectorAll("[data-deck]").forEach((btn) => {
    btn.addEventListener("click", () => {
      showDeck(btn.dataset.deck);
    });
  });

  container.querySelector("#mfd-btn-auto").addEventListener("click", (e) => {
    container._autoDeck = !container._autoDeck;
    e.target.textContent = container._autoDeck ? "AUTO-DECK: ON" : "AUTO-DECK: OFF";
    e.target.className = `btn btn-sm ${container._autoDeck ? "btn-ok" : ""}`;
    api.toast(container._autoDeck ? "MFD Auto-Deck ON (follows Pilot / Turret / On-Foot)" : "MFD Auto-Deck OFF (manual)");
  });

  container.addEventListener("click", async (e) => {
    const delBtn = e.target.closest("[data-del-custom]");
    if (delBtn) {
      e.stopPropagation();
      await fetch(`/api/mfd/custom/${encodeURIComponent(delBtn.dataset.delCustom)}`, { method: "DELETE" });
      api.toast("Custom button removed");
      return;
    }

    const packBtn = e.target.closest("[data-pack]");
    if (packBtn) {
      const key = packBtn.dataset.pack;
      const existing = new Set((container._lastCustom || []).map((b) => b.label.toUpperCase()));
      let added = 0;
      for (const item of PRESET_PACKS[key] || []) {
        if (existing.has(item.label.toUpperCase())) continue;
        await fetch("/api/mfd/custom", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(item),
        });
        added++;
      }
      api.toast(added ? `Added ${added} buttons to your Custom Deck!` : "Those pack buttons are already in your deck");
      return;
    }

    const customBtn = e.target.closest("[data-custom-keybind]");
    if (customBtn) {
      if (api.getSettings().cockpit_lock) {
        api.toast("Cockpit is LOCKED — hold LOCKED button to unlock");
        return;
      }
      const res = await fetch("/api/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action_id: "custom", keybind: customBtn.dataset.customKeybind }),
      }).then((r) => r.json());
      api.toast(res.message || res.error || "Keybind sent");
      return;
    }

    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    api.triggerAction(btn.dataset.action);
  });

  container.querySelector("#mfd-add-btn").addEventListener("click", async () => {
    const label = container.querySelector("#mfd-add-label").value.trim();
    const keybind = container.querySelector("#mfd-add-key").value.trim();
    const tone = container.querySelector("#mfd-add-tone").value;
    if (!label || !keybind) {
      api.toast("Enter both a Button Name and a Keybind/Macro (e.g. Tab or B, F5, O, P)");
      return;
    }
    await fetch("/api/mfd/custom", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label, keybind, category: "Custom", tone }),
    });
    container.querySelector("#mfd-add-label").value = "";
    container.querySelector("#mfd-add-key").value = "";
    api.toast(`Added "${label}" [${keybind.toUpperCase()}]`);
  });
}

function renderCustomDeck(container, buttons) {
  const grid = container.querySelector("#mfd-custom-grid");
  const countEl = container.querySelector("#mfd-custom-count");
  if (!grid || !countEl) return;

  countEl.textContent = `${buttons.length} button${buttons.length === 1 ? "" : "s"}`;
  if (!buttons.length) {
    grid.innerHTML = `<div class="muted" style="grid-column:1/-1; font-size:0.82rem; padding:4px 0;">
      Click a 1-click Pack above or add your own custom button/macro (separate multiple keys with commas, e.g. <code>B, F5, O, P</code>)!
    </div>`;
    return;
  }

  grid.innerHTML = buttons
    .map(
      (b) => `
      <div class="mfd-btn ${b.tone || ""}" data-custom-keybind="${b.keybind}" style="position:relative;">
        <button data-del-custom="${b.id}" title="Remove button"
          style="position:absolute; top:4px; right:5px; background:transparent; border:none; color:var(--muted); cursor:pointer; font-size:0.72rem; padding:2px 4px;">✕</button>
        <span>${b.label}</span>
        <span class="mfd-sub">[${b.keybind}]</span>
      </div>`
    )
    .join("");
}

export function updateMfd(container, state) {
  const t = state.telemetry;
  const s = t.ship;
  const sys = s.systems;

  // Auto-switch MFD deck when context changes (Pilot / Turret / On-Foot)
  if (container._autoDeck && t.context_mode !== container._lastCtx) {
    container._lastCtx = t.context_mode;
    const mapped =
      t.context_mode === "turret" ? "turret" :
      t.context_mode === "onfoot" ? "onfoot" : "pilot";
    if (container._activeDeck !== "mining") {
      container._showDeck?.(mapped);
    }
  }

  const map = {
    power_on: [sys.power_on ? "active" : "danger", sys.power_on ? "ON • U" : "OFF • U"],
    engines_on: [sys.engines_on ? "active" : "", sys.engines_on ? "ON • I" : "OFF • I"],
    shields_on: [sys.shields_on ? "active" : "warn", sys.shields_on ? "UP • O" : "DOWN • O"],
    weapons_on: [sys.weapons_on ? "active" : "", sys.weapons_on ? "ARMED • P" : "SAFE • P"],
    master_mode: [s.master_mode === "NAV" ? "warn" : "active", `${s.master_mode} • B`],
    landing_gear: [sys.landing_gear ? "warn" : "", sys.landing_gear ? "DOWN • N" : "UP • N"],
    vtol: [sys.vtol ? "active" : "", sys.vtol ? "ON • K" : "OFF • K"],
    coupled: [sys.coupled ? "active" : "warn", sys.coupled ? "ON • C" : "DECPL • C"],
    cruise: [sys.cruise ? "active" : "", sys.cruise ? "ON • ALT+C" : "OFF • ALT+C"],
    quantum_spooled: [sys.quantum_spooled ? "active" : "", sys.quantum_spooled ? "SPOOLED • B" : "STBY • B"],
    lights: [sys.lights ? "active" : "", sys.lights ? "ON • L" : "OFF • L"],
    doors_open: [sys.doors_open ? "warn" : "", sys.doors_open ? "OPEN • RALT+K" : "CLOSED • RALT+K"],
    ports_locked: [sys.ports_locked ? "active" : "warn", sys.ports_locked ? "LOCKED • RALT+L" : "OPEN • RALT+L"],
  };

  for (const [k, [cls, label]] of Object.entries(map)) {
    const btn = container.querySelector(`[data-mfd-sys="${k}"]`);
    if (!btn) continue;
    btn.classList.remove("active", "warn", "danger");
    if (cls) btn.classList.add(cls);
    const sub = btn.querySelector(".mfd-sub");
    if (sub) sub.textContent = label;
  }

  const macros = state.mode_macros;
  if (macros && macros.length) {
    const mSig = JSON.stringify(macros);
    if (container._lastMacroSig !== mSig) {
      container._lastMacroSig = mSig;
      container._renderMacros?.(macros);
    }
  }

  const custom = state.custom_buttons || [];
  const sig = JSON.stringify(custom);
  if (container._lastCustomSig !== sig) {
    container._lastCustomSig = sig;
    container._lastCustom = custom;
    renderCustomDeck(container, custom);
  }
}
