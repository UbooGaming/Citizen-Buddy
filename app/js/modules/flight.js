/**
 * Live Flight & Vehicle HUD Module — Holographic Star Citizen MFD Edition.
 * Features:
 * - SVG Radial Speed / SCM Gauge & Live Heading Compass Tape
 * - Segmented LED Propulsion & Fuel Bars + Flight Telemetry Strip
 * - Top-Down Holographic Ship Silhouette + 4 Curved Glowing Shield Arcs
 * - Interactive Power Distribution + Master Caution Annunciator Panel
 * - Illuminated Tactile Cockpit Switches & Countermeasure Bay
 */

function pctClass(val, invert = false) {
  const v = Number(val) || 0;
  if (invert) return v > 80 ? "danger" : v > 50 ? "warn" : "ok";
  return v <= 20 ? "danger" : v <= 45 ? "warn" : "ok";
}

function shieldStroke(pct) {
  const v = Number(pct) || 0;
  if (v <= 0) return "#475569";
  if (v <= 25) return "#ef4444";
  if (v <= 55) return "#f59e0b";
  return "#38bdf8";
}

function headingCardinal(deg) {
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return dirs[Math.round(((deg % 360) / 45)) % 8];
}

export function mountFlight(container, api) {
  container.innerHTML = `
    <div class="grid-flight">
      <!-- Column 1: Flight Dynamics, Radial Speed Gauge, Compass & Propulsion -->
      <div class="panel">
        <div class="panel-head">
          <span class="panel-title">Flight Dynamics</span>
          <span class="badge badge-live" id="fl-master-mode">SCM</span>
        </div>

        <div class="speed-gauge-wrap">
          <div class="radial-gauge">
            <svg viewBox="0 0 160 120">
              <path d="M 22 100 A 62 62 0 1 1 138 100" fill="none" stroke="rgba(255,255,255,0.08)" stroke-width="11" stroke-linecap="round"/>
              <path id="fl-speed-arc" d="M 22 100 A 62 62 0 1 1 138 100" fill="none" stroke="var(--accent)" stroke-width="11" stroke-linecap="round"
                stroke-dasharray="254" stroke-dashoffset="254" style="transition: stroke-dashoffset 0.14s linear, stroke 0.2s ease;"/>
            </svg>
            <div class="radial-center">
              <span class="big-metric" style="font-size:2.1rem;" id="fl-speed">0</span>
              <span class="big-unit" style="margin:0; font-size:0.72rem;">m/s</span>
            </div>
          </div>

          <div class="col" style="flex:1; gap:7px;">
            <div class="list-item" style="padding:6px 9px;">
              <div class="kv-label">SCM / NAV MAX</div>
              <div class="kv-val" id="fl-speed-limits">215 / 1225</div>
            </div>
            <div class="list-item" style="padding:6px 9px; border-left-color:var(--warn);">
              <div class="kv-label">G-Load</div>
              <div class="kv-val" id="fl-g">1.00 G</div>
            </div>
            <div class="list-item" style="padding:6px 9px;">
              <div class="kv-label">Altitude</div>
              <div class="kv-val" id="fl-alt">0 m</div>
            </div>
          </div>
        </div>

        <!-- Heading Compass Tape -->
        <div class="compass-bar">
          <div class="compass-center-mark"></div>
          <span id="fl-compass-l" style="opacity:0.45; margin-right:14px;">NW</span>
          <span class="compass-readout" id="fl-hdg">000° N</span>
          <span id="fl-compass-r" style="opacity:0.45; margin-left:14px;">NE</span>
        </div>

        <div class="panel-head" style="margin-top:2px;">
          <span class="panel-title">Propulsion &amp; Fuel</span>
          <span class="panel-sub" id="fl-env">SPACE</span>
        </div>

        <div class="bar-wrap">
          <div class="kv-row"><span class="kv-label">Hydrogen Fuel</span><span class="kv-val" id="fl-h2-val">100%</span></div>
          <div class="bar-track"><div class="bar-fill ok" id="fl-h2-bar" style="width:100%"></div></div>
        </div>
        <div class="bar-wrap">
          <div class="kv-row"><span class="kv-label">Quantum Fuel</span><span class="kv-val" id="fl-qt-val">100%</span></div>
          <div class="bar-track"><div class="bar-fill" id="fl-qt-bar" style="width:100%"></div></div>
        </div>
        <div class="bar-wrap">
          <div class="kv-row"><span class="kv-label">Boost Capacitor</span><span class="kv-val" id="fl-boost-val">100%</span></div>
          <div class="bar-track"><div class="bar-fill warn" id="fl-boost-bar" style="width:100%"></div></div>
        </div>

        <div class="list-item" style="margin-top:auto;">
          <div class="kv-row">
            <span class="kv-label">Flight Computer</span>
            <span class="kv-val" id="fl-ifcs-status" style="color:var(--ok);">IFCS NOMINAL</span>
          </div>
        </div>
      </div>

      <!-- Column 2: Holographic Ship & Shield Arcs, Power & Annunciator -->
      <div class="panel">
        <div class="panel-head">
          <span class="panel-title">Defense &amp; Hologram</span>
          <span class="panel-sub" id="fl-ship-maker">ANVIL</span>
        </div>

        <div class="holo-shield-wrap" style="flex-direction:column; gap:2px;">
          <svg viewBox="0 0 280 216">
            <!-- Outer Radar Rings -->
            <circle cx="140" cy="108" r="76" fill="none" stroke="rgba(56,189,248,0.10)" stroke-width="1" stroke-dasharray="3 4"/>
            <circle cx="140" cy="108" r="54" fill="none" stroke="rgba(56,189,248,0.08)" stroke-width="1"/>

            <!-- Interactive Front Shield Tap Zone (NUM8) -->
            <g class="shield-tap" data-action="shield_front">
              <title>Tap to boost Front Shield (NUM8)</title>
              <path d="M 90 46 A 78 78 0 0 1 190 46" fill="none" stroke="transparent" stroke-width="32"/>
              <path id="arc-sh-f" d="M 96 51 A 72 72 0 0 1 184 51" fill="none" stroke="#38bdf8" stroke-width="7" stroke-linecap="round"/>
              <text id="fl-sh-f" x="140" y="20" text-anchor="middle" fill="#e6f1fb" font-family="Consolas,monospace" font-size="12" font-weight="700">F 100%</text>
            </g>

            <!-- Interactive Back Shield Tap Zone (NUM2) -->
            <g class="shield-tap" data-action="shield_back">
              <title>Tap to boost Back Shield (NUM2)</title>
              <path d="M 190 170 A 78 78 0 0 1 90 170" fill="none" stroke="transparent" stroke-width="32"/>
              <path id="arc-sh-b" d="M 184 165 A 72 72 0 0 1 96 165" fill="none" stroke="#38bdf8" stroke-width="7" stroke-linecap="round"/>
              <text id="fl-sh-b" x="140" y="204" text-anchor="middle" fill="#e6f1fb" font-family="Consolas,monospace" font-size="12" font-weight="700">B 100%</text>
            </g>

            <!-- Interactive Left Shield Tap Zone (NUM4) -->
            <g class="shield-tap" data-action="shield_left">
              <title>Tap to boost Left Shield (NUM4)</title>
              <path d="M 78 158 A 78 78 0 0 1 78 58" fill="none" stroke="transparent" stroke-width="34"/>
              <path id="arc-sh-l" d="M 83 152 A 72 72 0 0 1 83 64" fill="none" stroke="#38bdf8" stroke-width="7" stroke-linecap="round"/>
              <text id="fl-sh-l" x="28" y="112" text-anchor="middle" fill="#e6f1fb" font-family="Consolas,monospace" font-size="12" font-weight="700">L 100%</text>
            </g>

            <!-- Interactive Right Shield Tap Zone (NUM6) -->
            <g class="shield-tap" data-action="shield_right">
              <title>Tap to boost Right Shield (NUM6)</title>
              <path d="M 202 58 A 78 78 0 0 1 202 158" fill="none" stroke="transparent" stroke-width="34"/>
              <path id="arc-sh-r" d="M 197 64 A 72 72 0 0 1 197 152" fill="none" stroke="#38bdf8" stroke-width="7" stroke-linecap="round"/>
              <text id="fl-sh-r" x="252" y="112" text-anchor="middle" fill="#e6f1fb" font-family="Consolas,monospace" font-size="12" font-weight="700">R 100%</text>
            </g>

            <!-- Interactive Center Ship / Hull Pill -> Reset Shields Balanced (NUM5) -->
            <g class="shield-tap" data-action="shield_reset">
              <title>Tap center to balance all shields (NUM5)</title>
              <circle cx="140" cy="108" r="46" fill="transparent"/>
              <g opacity="0.92">
                <polygon points="140,55 152,87 180,121 176,133 152,121 148,145 140,139 132,145 128,121 104,133 100,121 128,87"
                  fill="rgba(56,189,248,0.18)" stroke="var(--accent)" stroke-width="1.8" stroke-linejoin="round"/>
                <polygon points="140,69 145,95 140,99 135,95" fill="rgba(125,211,252,0.45)"/>
                <line x1="140" y1="55" x2="140" y2="139" stroke="rgba(125,211,252,0.3)" stroke-width="1"/>
              </g>
              <rect x="106" y="105" width="68" height="22" rx="4" fill="rgba(6,12,20,0.92)" stroke="#22c55e" stroke-width="1.4" id="fl-hull-rect"/>
              <text id="fl-hull-val" x="140" y="120" text-anchor="middle" fill="#4ade80" font-family="Consolas,monospace" font-size="11" font-weight="800">HULL 100%</text>
            </g>
          </svg>
          <div class="muted" style="font-size:0.68rem; text-align:center;">Tap any shield side to boost • Tap center to balance</div>
        </div>

        <div class="panel-head">
          <span class="panel-title">Power Distribution</span>
          <button class="btn btn-sm" data-action="power_reset">BALANCED</button>
        </div>

        <div class="col" style="gap:6px;">
          <div class="bar-wrap">
            <div class="kv-row"><span class="kv-label">Weapons</span><span class="kv-val" id="fl-pwr-w">33%</span></div>
            <div class="bar-track"><div class="bar-fill danger" id="fl-pwr-w-bar" style="width:33%"></div></div>
          </div>
          <div class="bar-wrap">
            <div class="kv-row"><span class="kv-label">Engines</span><span class="kv-val" id="fl-pwr-e">33%</span></div>
            <div class="bar-track"><div class="bar-fill warn" id="fl-pwr-e-bar" style="width:33%"></div></div>
          </div>
          <div class="bar-wrap">
            <div class="kv-row"><span class="kv-label">Shields</span><span class="kv-val" id="fl-pwr-s">33%</span></div>
            <div class="bar-track"><div class="bar-fill" id="fl-pwr-s-bar" style="width:33%"></div></div>
          </div>
        </div>

        <div class="grid-3" style="gap:6px;">
          <button class="btn btn-sm" data-action="power_weapons">MAX WEP</button>
          <button class="btn btn-sm" data-action="power_engines">MAX ENG</button>
          <button class="btn btn-sm" data-action="power_shields">MAX SHD</button>
        </div>

        <!-- Master Caution Annunciator Panel -->
        <div style="margin-top:auto;">
          <div class="kv-label" style="margin-bottom:5px;">Master Annunciator</div>
          <div class="annunciator-grid">
            <div class="ann-lamp ok" id="ann-pwr">PWR</div>
            <div class="ann-lamp ok" id="ann-eng">ENG</div>
            <div class="ann-lamp ok" id="ann-shd">SHD</div>
            <div class="ann-lamp ok" id="ann-wep">WEP</div>
            <div class="ann-lamp" id="ann-gear">GEAR</div>
            <div class="ann-lamp" id="ann-vtol">VTOL</div>
            <div class="ann-lamp" id="ann-doors">DOORS</div>
            <div class="ann-lamp" id="ann-cpl">DECPL</div>
          </div>
        </div>
      </div>

      <!-- Column 3: Illuminated Cockpit Switches & Countermeasure Bay -->
      <div class="panel">
        <div class="panel-head">
          <span class="panel-title">Cockpit Quick Controls</span>
          <span class="panel-sub" id="fl-cm-info">DEC 24 • NOI 6</span>
        </div>

        <div class="mfd-grid" id="fl-quick-deck">
          <button class="mfd-btn danger" data-action="flight_ready" data-sys="flight_ready">
            <span>FLIGHT READY</span><span class="mfd-sub" id="sys-fr">OFF • R</span>
          </button>
          <button class="mfd-btn" data-action="toggle_power" data-sys="power_on">
            <span>POWER</span><span class="mfd-sub" id="sys-pwr">U</span>
          </button>
          <button class="mfd-btn" data-action="toggle_engines" data-sys="engines_on">
            <span>ENGINES</span><span class="mfd-sub" id="sys-eng">I</span>
          </button>
          <button class="mfd-btn" data-action="toggle_shields" data-sys="shields_on">
            <span>SHIELDS</span><span class="mfd-sub" id="sys-shd">O</span>
          </button>
          <button class="mfd-btn" data-action="toggle_master_mode" data-sys="master_mode">
            <span>MASTER MODE</span><span class="mfd-sub" id="sys-mm">SCM</span>
          </button>
          <button class="mfd-btn" data-action="toggle_landing_gear" data-sys="landing_gear">
            <span>LANDING GEAR</span><span class="mfd-sub" id="sys-gear">UP</span>
          </button>
          <button class="mfd-btn" data-action="toggle_vtol" data-sys="vtol">
            <span>VTOL</span><span class="mfd-sub" id="sys-vtol">OFF</span>
          </button>
          <button class="mfd-btn" data-action="toggle_coupled" data-sys="coupled">
            <span>COUPLED</span><span class="mfd-sub" id="sys-coupled">ON</span>
          </button>
          <button class="mfd-btn" data-action="toggle_lights" data-sys="lights">
            <span>LIGHTS</span><span class="mfd-sub" id="sys-lights">OFF</span>
          </button>
          <button class="mfd-btn" data-action="toggle_quantum" data-sys="quantum_spooled">
            <span>QUANTUM</span><span class="mfd-sub" id="sys-qt">STBY</span>
          </button>
          <button class="mfd-btn" data-action="toggle_doors" data-sys="doors_open">
            <span>EXT DOORS</span><span class="mfd-sub" id="sys-doors">CLOSED</span>
          </button>
          <button class="mfd-btn" data-action="request_landing">
            <span>ATC LANDING</span><span class="mfd-sub">ALT+N</span>
          </button>
          <div class="mfd-btn" id="fl-btn-adv-hud" style="position:relative;">
            <button id="fl-edit-adv-hud" title="Change Advanced HUD keybind"
              style="position:absolute; top:3px; right:4px; background:transparent; border:none; color:var(--muted); cursor:pointer; font-size:0.72rem; padding:2px 4px;">✎</button>
            <span>ADVANCED HUD</span><span class="mfd-sub" id="sys-adv-hud">RALT+H</span>
          </div>
        </div>

        <div class="panel-head" style="margin-top:auto;">
          <span class="panel-title">Countermeasure Bay</span>
          <span class="panel-sub">DEFENSIVE</span>
        </div>

        <div class="col" style="gap:6px;">
          <div class="bar-wrap">
            <div class="kv-row"><span class="kv-label">Decoy Flares</span><span class="kv-val" id="fl-decoy-cnt">24</span></div>
            <div class="bar-track"><div class="bar-fill warn" id="fl-decoy-bar" style="width:100%"></div></div>
          </div>
          <div class="bar-wrap">
            <div class="kv-row"><span class="kv-label">Noise Fields</span><span class="kv-val" id="fl-noise-cnt">6</span></div>
            <div class="bar-track"><div class="bar-fill" id="fl-noise-bar" style="width:100%"></div></div>
          </div>
        </div>

        <div class="grid-2" style="gap:8px;">
          <button class="btn" data-action="launch_decoy" style="padding:10px;">LAUNCH DECOY</button>
          <button class="btn" data-action="launch_noise" style="padding:10px;">LAUNCH NOISE</button>
        </div>
      </div>
    </div>
  `;

  // Advanced HUD toggle button (with 1-click editable keybind in case player uses a custom SC bind)
  let advHudKey = localStorage.getItem("cb_adv_hud_key") || "RALT+H";
  let advHudOn = localStorage.getItem("cb_adv_hud_on") === "1";
  const syncAdvHud = () => {
    const btn = container.querySelector("#fl-btn-adv-hud");
    const sub = container.querySelector("#sys-adv-hud");
    if (btn) {
      btn.classList.toggle("active", advHudOn);
    }
    if (sub) sub.textContent = `${advHudOn ? "ON" : "OFF"} • ${advHudKey}`;
  };
  syncAdvHud();

  container.querySelector("#fl-edit-adv-hud")?.addEventListener("click", (e) => {
    e.stopPropagation();
    const next = window.prompt(
      "Enter your Star Citizen keybind for 'Toggle Advanced HUD' (e.g. RALT+H, ALT+H, F9):",
      advHudKey
    );
    if (next && next.trim()) {
      advHudKey = next.trim().toUpperCase();
      localStorage.setItem("cb_adv_hud_key", advHudKey);
      syncAdvHud();
      api.toast(`Advanced HUD keybind set to [${advHudKey}]`);
    }
  });

  container.querySelector("#fl-btn-adv-hud")?.addEventListener("click", async () => {
    if (api.getSettings().cockpit_lock) {
      api.toast("Cockpit is LOCKED — double-tap 🔒 Locked to unlock");
      return;
    }
    const res = await fetch("/api/action", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action_id: "custom", keybind: advHudKey }),
    }).then((r) => r.json());
    if (res.ok) {
      advHudOn = !advHudOn;
      localStorage.setItem("cb_adv_hud_on", advHudOn ? "1" : "0");
      syncAdvHud();
    }
    api.toast(res.message || res.error || `Sent [${advHudKey}]`);
  });

  container.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    api.triggerAction(btn.dataset.action);
  });
}

export function updateFlight(container, state) {
  const s = state.telemetry.ship;
  const sys = s.systems;

  const setText = (id, text) => {
    const el = container.querySelector(`#${id}`);
    if (el) el.textContent = text;
  };
  const setBar = (id, pct, cls) => {
    const el = container.querySelector(`#${id}`);
    if (!el) return;
    el.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    if (cls) el.className = `bar-fill ${cls}`;
  };
  const setLamp = (id, cls) => {
    const el = container.querySelector(`#${id}`);
    if (el) el.className = `ann-lamp ${cls || ""}`;
  };

  // Speed radial arc (total path length ~254)
  setText("fl-speed", Math.round(s.speed));
  setText("fl-speed-limits", `${Math.round(s.scm_speed)} / ${Math.round(s.max_speed)}`);
  const arc = container.querySelector("#fl-speed-arc");
  if (arc) {
    const ratio = Math.max(0, Math.min(1, s.speed / Math.max(1, s.max_speed)));
    arc.setAttribute("stroke-dashoffset", String(Math.round(254 * (1 - ratio))));
    arc.setAttribute("stroke", s.speed > s.scm_speed ? "#f59e0b" : "var(--accent)");
  }

  // Compass tape
  const hdg = Math.round(((s.heading % 360) + 360) % 360);
  setText("fl-hdg", `${String(hdg).padStart(3, "0")}° ${headingCardinal(hdg)}`);
  setText("fl-compass-l", headingCardinal((hdg + 315) % 360));
  setText("fl-compass-r", headingCardinal((hdg + 45) % 360));

  setText("fl-alt", `${Math.round(s.altitude).toLocaleString()} m`);
  setText("fl-g", `${Number(s.g_force).toFixed(2)} G`);
  setText("fl-env", s.in_atmosphere ? "ATMOSPHERE" : "SPACE");
  setText("fl-ship-maker", s.manufacturer || "SHIP");

  const ifcsEl = container.querySelector("#fl-ifcs-status");
  if (ifcsEl) {
    if (!sys.power_on) { ifcsEl.textContent = "SYSTEMS OFFLINE"; ifcsEl.style.color = "var(--danger)"; }
    else if (!sys.coupled) { ifcsEl.textContent = "DECOUPLED DRIFT"; ifcsEl.style.color = "var(--warn)"; }
    else if (s.master_mode === "NAV") { ifcsEl.textContent = "NAV CRUISE ACTIVE"; ifcsEl.style.color = "var(--warn)"; }
    else { ifcsEl.textContent = "IFCS NOMINAL"; ifcsEl.style.color = "var(--ok)"; }
  }

  const mmBadge = container.querySelector("#fl-master-mode");
  if (mmBadge) {
    mmBadge.textContent = s.master_mode;
    mmBadge.className = `badge ${s.master_mode === "NAV" ? "badge-demo" : "badge-live"}`;
  }

  setText("fl-h2-val", `${s.hydrogen_pct}%`);
  setBar("fl-h2-bar", s.hydrogen_pct, pctClass(s.hydrogen_pct));
  setText("fl-qt-val", `${s.quantum_pct}%`);
  setBar("fl-qt-bar", s.quantum_pct, "");
  setText("fl-boost-val", `${s.boost_pct}%`);
  setBar("fl-boost-bar", s.boost_pct, "warn");

  // Holographic Shield Arcs
  const shMap = [
    ["f", s.shields.front, "F"],
    ["b", s.shields.back, "B"],
    ["l", s.shields.left, "L"],
    ["r", s.shields.right, "R"],
  ];
  for (const [k, val, lbl] of shMap) {
    setText(`fl-sh-${k}`, `${lbl} ${Math.round(val)}%`);
    const p = container.querySelector(`#arc-sh-${k}`);
    if (p) {
      p.setAttribute("stroke", shieldStroke(val));
      p.setAttribute("stroke-opacity", val <= 0 ? "0.28" : "0.95");
      p.setAttribute("stroke-dasharray", val <= 0 ? "6 6" : "none");
    }
  }
  setText("fl-hull-val", `HULL ${Math.round(s.hull_pct)}%`);

  setText("fl-pwr-w", `${Math.round(s.power.weapons)}%`);
  setBar("fl-pwr-w-bar", s.power.weapons, "danger");
  setText("fl-pwr-e", `${Math.round(s.power.engines)}%`);
  setBar("fl-pwr-e-bar", s.power.engines, "warn");
  setText("fl-pwr-s", `${Math.round(s.power.shields)}%`);
  setBar("fl-pwr-s-bar", s.power.shields, "");

  // Annunciator lamps
  setLamp("ann-pwr", sys.power_on ? "ok" : "danger");
  setLamp("ann-eng", sys.engines_on ? "ok" : "warn");
  setLamp("ann-shd", sys.shields_on ? "ok" : "warn");
  setLamp("ann-wep", sys.weapons_on ? "ok" : "");
  setLamp("ann-gear", sys.landing_gear ? "warn" : "");
  setLamp("ann-vtol", sys.vtol ? "ok" : "");
  setLamp("ann-doors", sys.doors_open ? "danger" : "");
  setLamp("ann-cpl", !sys.coupled ? "warn" : "");

  // Countermeasures
  const dec = s.countermeasures.decoy;
  const noi = s.countermeasures.noise;
  setText("fl-cm-info", `DEC ${dec} • NOI ${noi}`);
  setText("fl-decoy-cnt", `${dec}`);
  setBar("fl-decoy-bar", (dec / 24) * 100, dec <= 5 ? "danger" : "warn");
  setText("fl-noise-cnt", `${noi}`);
  setBar("fl-noise-bar", (noi / 6) * 100, noi <= 1 ? "danger" : "");

  // Update quick deck toggle states (RED when OFF, GREEN when ON)
  const isFlightReady = !!(sys.power_on && sys.engines_on);
  const deckState = [
    ["flight_ready", isFlightReady ? "active" : "danger", "sys-fr", isFlightReady ? "READY • R" : "OFF • R"],
    ["power_on", sys.power_on ? "active" : "danger", "sys-pwr", sys.power_on ? "ON • U" : "OFF • U"],
    ["engines_on", sys.engines_on ? "active" : "danger", "sys-eng", sys.engines_on ? "ON • I" : "OFF • I"],
    ["shields_on", sys.shields_on ? "active" : "danger", "sys-shd", sys.shields_on ? "UP • O" : "OFF • O"],
    ["master_mode", s.master_mode === "NAV" ? "warn" : "active", "sys-mm", s.master_mode],
    ["landing_gear", sys.landing_gear ? "warn" : "", "sys-gear", sys.landing_gear ? "DOWN" : "UP"],
    ["vtol", sys.vtol ? "active" : "", "sys-vtol", sys.vtol ? "ON" : "OFF"],
    ["coupled", sys.coupled ? "active" : "warn", "sys-coupled", sys.coupled ? "ON" : "DECOUPLED"],
    ["lights", sys.lights ? "active" : "", "sys-lights", sys.lights ? "ON" : "OFF"],
    ["quantum_spooled", sys.quantum_spooled ? "active" : "", "sys-qt", sys.quantum_spooled ? "SPOOLED" : "STBY"],
    ["doors_open", sys.doors_open ? "warn" : "", "sys-doors", sys.doors_open ? "OPEN" : "CLOSED"],
  ];

  for (const [key, cls, subId, subText] of deckState) {
    const btn = container.querySelector(`[data-sys="${key}"]`);
    if (btn) {
      btn.classList.remove("active", "warn", "danger");
      if (cls) btn.classList.add(cls);
    }
    setText(subId, subText);
  }
}
