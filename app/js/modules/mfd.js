/**
 * Interactive MFD & Bi-Directional Cockpit Controls Module.
 * Powered by Star Citizen's native gRPC TriggerGameActions (and Demo Simulator
 * when offline). Automatically displays any extra actions returned by
 * ListTriggerableActions from the running game build.
 */

const CORE_DECKS = [
  {
    title: "Power & Core Systems",
    buttons: [
      { id: "toggle_power", label: "FLIGHT READY / POWER", sys: "power_on" },
      { id: "toggle_engines", label: "ENGINES", sys: "engines_on" },
      { id: "toggle_shields", label: "SHIELDS", sys: "shields_on" },
      { id: "toggle_weapons", label: "WEAPONS", sys: "weapons_on" },
    ],
  },
  {
    title: "Flight & Navigation",
    buttons: [
      { id: "toggle_master_mode", label: "SCM / NAV MODE", sys: "master_mode" },
      { id: "toggle_landing_gear", label: "LANDING GEAR", sys: "landing_gear" },
      { id: "toggle_vtol", label: "VTOL THRUSTERS", sys: "vtol" },
      { id: "toggle_coupled", label: "COUPLED / DECOUPLED", sys: "coupled" },
      { id: "toggle_cruise", label: "CRUISE CONTROL", sys: "cruise" },
      { id: "toggle_quantum", label: "QUANTUM SPOOL", sys: "quantum_spooled" },
    ],
  },
  {
    title: "Access, Comms & Countermeasures",
    buttons: [
      { id: "toggle_lights", label: "EXTERIOR LIGHTS", sys: "lights" },
      { id: "toggle_doors", label: "OPEN / CLOSE DOORS", sys: "doors_open" },
      { id: "toggle_locks", label: "LOCK / UNLOCK PORTS", sys: "ports_locked" },
      { id: "request_landing", label: "REQUEST ATC LANDING", sys: null },
      { id: "launch_decoy", label: "LAUNCH DECOY", sys: null },
      { id: "launch_noise", label: "LAUNCH NOISE FIELD", sys: null },
    ],
  },
];

export function mountMfd(container, api) {
  container.innerHTML = `
    <div class="col" style="gap:12px;">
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
                  <span class="mfd-sub" data-mfd-sub="${b.id}">TAP</span>
                </button>`
                )
                .join("")}
            </div>
          </div>`
        ).join("")}
      </div>

      <div class="panel" id="mfd-live-actions-panel">
        <div class="panel-head">
          <span class="panel-title">Live Star Citizen Controls (Auto-Discovered)</span>
          <span class="panel-sub" id="mfd-live-count">0 discovered</span>
        </div>
        <div class="row">
          <input class="input" id="mfd-search" placeholder="Search in-game ship actions..." style="max-width:360px;" />
          <span class="muted" style="font-size:0.78rem;">When Star Citizen is running with live telemetry enabled, extra ship controls supported by your build appear here automatically.</span>
        </div>
        <div class="mfd-grid" id="mfd-live-grid"></div>
      </div>
    </div>
  `;

  container.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    api.triggerAction(btn.dataset.action);
  });

  const search = container.querySelector("#mfd-search");
  search.addEventListener("input", () => {
    renderLiveActions(container, container._lastLiveActions || [], search.value);
  });
}

function renderLiveActions(container, actions, filter = "") {
  const grid = container.querySelector("#mfd-live-grid");
  const countEl = container.querySelector("#mfd-live-count");
  if (!grid || !countEl) return;

  countEl.textContent = `${actions.length} discovered`;
  if (!actions.length) {
    grid.innerHTML = `<div class="muted" style="grid-column:1/-1; font-size:0.82rem; padding:6px 0;">
      No extra live controls discovered yet — start Star Citizen with Telemetry enabled (see SETUP tab) to load all supported ship actions automatically.
    </div>`;
    return;
  }

  const q = filter.trim().toLowerCase();
  const filtered = q
    ? actions.filter((a) => a.label.toLowerCase().includes(q) || a.id.toLowerCase().includes(q))
    : actions.slice(0, 48);

  grid.innerHTML = filtered
    .map(
      (a) => `
      <button class="mfd-btn" data-action="${a.id}">
        <span>${a.label}</span>
        <span class="mfd-sub">${a.category || "LIVE"}</span>
      </button>`
    )
    .join("");
}

export function updateMfd(container, state, bootstrap) {
  const s = state.telemetry.ship;
  const sys = s.systems;

  const map = {
    power_on: [sys.power_on ? "active" : "danger", sys.power_on ? "ON" : "OFF"],
    engines_on: [sys.engines_on ? "active" : "", sys.engines_on ? "ON" : "OFF"],
    shields_on: [sys.shields_on ? "active" : "warn", sys.shields_on ? "UP" : "DOWN"],
    weapons_on: [sys.weapons_on ? "active" : "", sys.weapons_on ? "ARMED" : "SAFE"],
    master_mode: [s.master_mode === "NAV" ? "warn" : "active", s.master_mode],
    landing_gear: [sys.landing_gear ? "warn" : "", sys.landing_gear ? "DEPLOYED" : "RETRACTED"],
    vtol: [sys.vtol ? "active" : "", sys.vtol ? "ENGAGED" : "OFF"],
    coupled: [sys.coupled ? "active" : "warn", sys.coupled ? "COUPLED" : "DECOUPLED"],
    cruise: [sys.cruise ? "active" : "", sys.cruise ? "ACTIVE" : "OFF"],
    quantum_spooled: [sys.quantum_spooled ? "active" : "", sys.quantum_spooled ? "SPOOLED" : "STANDBY"],
    lights: [sys.lights ? "active" : "", sys.lights ? "ON" : "OFF"],
    doors_open: [sys.doors_open ? "warn" : "", sys.doors_open ? "OPEN" : "CLOSED"],
    ports_locked: [sys.ports_locked ? "active" : "warn", sys.ports_locked ? "LOCKED" : "UNLOCKED"],
  };

  for (const [k, [cls, label]] of Object.entries(map)) {
    const btn = container.querySelector(`[data-mfd-sys="${k}"]`);
    if (!btn) continue;
    btn.classList.remove("active", "warn", "danger");
    if (cls) btn.classList.add(cls);
    const sub = btn.querySelector(".mfd-sub");
    if (sub) sub.textContent = label;
  }

  const liveActions = (bootstrap && bootstrap.triggerable_actions) || [];
  if (container._lastLiveCount !== liveActions.length) {
    container._lastLiveCount = liveActions.length;
    container._lastLiveActions = liveActions;
    const search = container.querySelector("#mfd-search");
    renderLiveActions(container, liveActions, search ? search.value : "");
  }
}
