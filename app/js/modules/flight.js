/**
 * Live Flight & Vehicle HUD Module — Holographic Star Citizen MFD Edition.
 * Features:
 * - SVG Radial Speed / SCM Gauge & Live Heading Compass Tape
 * - Segmented LED Propulsion & Fuel Bars + Flight Telemetry Strip
 * - Top-Down Holographic Ship Silhouette + 4 Curved Glowing Shield Arcs
 * - Interactive Power Distribution + Master Caution Annunciator Panel
 * - Illuminated Tactile Cockpit Switches & Countermeasure Bay
 */

function escHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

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
    <!-- Live Alpha 5.0 Quantum Travel Strip (auto-appears while spooling/aligning/jumping/cooldown) -->
    <div class="panel hidden" id="fl-qt-strip" style="margin-bottom:10px; padding:10px 14px; border-color:var(--accent); background:linear-gradient(90deg, rgba(14,38,62,0.92), rgba(8,18,32,0.96));">
      <div class="row" style="justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap;">
        <div class="row" style="gap:10px; align-items:center;">
          <span class="badge badge-live" id="fl-qt-state">TRAVELING</span>
          <strong id="fl-qt-dest" style="font-size:1.05rem; color:var(--accent); letter-spacing:0.8px;">QUANTUM JUMP</strong>
        </div>
        <div class="row" style="gap:16px; align-items:center;">
          <div><span class="kv-label">ETA </span><strong class="mono" id="fl-qt-eta" style="font-size:1.05rem; color:var(--ok);">—</strong></div>
          <div><span class="kv-label">REMAINING </span><strong class="mono" id="fl-qt-dist" style="font-size:1.05rem;">—</strong></div>
          <div><span class="kv-label">SPOOL </span><strong class="mono" id="fl-qt-spool">0%</strong></div>
          <div><span class="kv-label">CALIB </span><strong class="mono" id="fl-qt-calib">0%</strong></div>
        </div>
      </div>
    </div>

    <div class="grid-flight">
      <!-- Column 1: Flight Dynamics, Radial Speed Gauge, Compass & Propulsion -->
      <div class="panel">
        <div class="panel-head">
          <span class="panel-title">Flight Dynamics</span>
          <div class="row" style="gap:5px; align-items:center;">
            <span class="badge badge-off hidden" id="fl-stall-badge">⚠ STALL</span>
            <span class="badge badge-live hidden" id="fl-landed-badge">LANDED</span>
            <span class="badge badge-demo hidden" id="fl-xform-badge">WINGS</span>
            <span class="badge badge-live" id="fl-master-mode">SCM</span>
          </div>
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
              <span class="big-unit" style="margin:0; font-size:0.72rem;" id="fl-speed-unit">m/s</span>
            </div>
          </div>

          <div class="col" style="flex:1; gap:7px;">
            <div class="list-item" style="padding:6px 9px;">
              <div class="kv-label">SCM / NAV MAX</div>
              <div class="kv-val" id="fl-speed-limits">215 / 1225</div>
            </div>
            <div class="list-item" style="padding:6px 9px; border-left-color:var(--warn);">
              <div class="kv-row">
                <span class="kv-label">G-Load</span>
                <span class="muted mono" style="font-size:0.68rem;" id="fl-peak-g"></span>
              </div>
              <div class="kv-val" id="fl-g">1.00 G</div>
            </div>
            <div class="list-item" style="padding:6px 9px;">
              <div class="kv-row">
                <span class="kv-label">ALT / R-ALT</span>
                <span class="muted mono" style="font-size:0.68rem;" id="fl-vsi">VSI 0 m/s</span>
              </div>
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

        <!-- In-Ship MFD Configuration Strip moved into Column 1 (eliminates empty space!) -->
        <div style="margin-top:8px; padding-top:8px; border-top:1px solid var(--panel-border);">
          <div class="row" style="justify-content:space-between; align-items:center; gap:6px; margin-bottom:6px; flex-wrap:wrap;">
            <span class="panel-title" style="font-size:0.74rem;">SHIP MFD CONFIG</span>
            <div class="row" style="gap:4px;">
              <button class="mini-btn active-mfd-sub" data-mfd-cfg-tab="hud" style="border-color:var(--accent); color:var(--accent);">HUD</button>
              <button class="mini-btn" data-mfd-cfg-tab="flight">FLIGHT</button>
              <button class="mini-btn" data-mfd-cfg-tab="gunnery">GUNNERY</button>
              <button class="mini-btn" data-mfd-cfg-tab="subtarget">SUB-TGT</button>
            </div>
          </div>
          <div class="mfd-grid" id="fl-mfd-cfg-grid" style="grid-template-columns: repeat(2, 1fr); gap:6px;"></div>
        </div>

        <div class="list-item" style="margin-top:8px;">
          <div class="kv-row">
            <span class="kv-label">Flight Computer</span>
            <span class="kv-val" id="fl-ifcs-status" style="color:var(--ok);">IFCS NOMINAL</span>
          </div>
          <div class="row" id="fl-extra-subsys" style="gap:4px; flex-wrap:wrap; margin-top:5px;"></div>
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

            <!-- Interactive Front Shield Tap Zone (NUM8, 280ms hold to visibly shift face) -->
            <g class="shield-tap" data-action="shield_front" data-hold-ms="280">
              <title>Tap to boost Front Shield (NUM8)</title>
              <path d="M 90 46 A 78 78 0 0 1 190 46" fill="none" stroke="transparent" stroke-width="32"/>
              <path id="arc-sh-f" d="M 96 51 A 72 72 0 0 1 184 51" fill="none" stroke="#38bdf8" stroke-width="7" stroke-linecap="round"/>
              <text id="fl-sh-f" x="140" y="20" text-anchor="middle" fill="#e6f1fb" font-family="Consolas,monospace" font-size="12" font-weight="700">F 100%</text>
            </g>

            <!-- Interactive Back Shield Tap Zone (NUM2) -->
            <g class="shield-tap" data-action="shield_back" data-hold-ms="280">
              <title>Tap to boost Back Shield (NUM2)</title>
              <path d="M 190 170 A 78 78 0 0 1 90 170" fill="none" stroke="transparent" stroke-width="32"/>
              <path id="arc-sh-b" d="M 184 165 A 72 72 0 0 1 96 165" fill="none" stroke="#38bdf8" stroke-width="7" stroke-linecap="round"/>
              <text id="fl-sh-b" x="140" y="204" text-anchor="middle" fill="#e6f1fb" font-family="Consolas,monospace" font-size="12" font-weight="700">B 100%</text>
            </g>

            <!-- Interactive Left Shield Tap Zone (NUM4) -->
            <g class="shield-tap" data-action="shield_left" data-hold-ms="280">
              <title>Tap to boost Left Shield (NUM4)</title>
              <path d="M 78 158 A 78 78 0 0 1 78 58" fill="none" stroke="transparent" stroke-width="34"/>
              <path id="arc-sh-l" d="M 83 152 A 72 72 0 0 1 83 64" fill="none" stroke="#38bdf8" stroke-width="7" stroke-linecap="round"/>
              <text id="fl-sh-l" x="28" y="112" text-anchor="middle" fill="#e6f1fb" font-family="Consolas,monospace" font-size="12" font-weight="700">L 100%</text>
            </g>

            <!-- Interactive Right Shield Tap Zone (NUM6) -->
            <g class="shield-tap" data-action="shield_right" data-hold-ms="280">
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
          <span class="panel-title">Power Presets</span>
          <span class="panel-sub" id="fl-pwr-active">BALANCED</span>
        </div>

        <div class="mfd-grid" id="fl-pwr-presets" style="grid-template-columns: repeat(4, 1fr); gap:6px;">
          <button class="mfd-btn" data-action="power_weapons" data-pwr-preset="WEAPONS" style="min-height:52px; padding:10px 4px 6px;">
            <span>MAX WEP</span><span class="mfd-sub" id="sys-pw-w">F5</span>
          </button>
          <button class="mfd-btn" data-action="power_engines" data-pwr-preset="ENGINES" style="min-height:52px; padding:10px 4px 6px;">
            <span>MAX ENG</span><span class="mfd-sub" id="sys-pw-e">F6</span>
          </button>
          <button class="mfd-btn" data-action="power_shields" data-pwr-preset="SHIELDS" style="min-height:52px; padding:10px 4px 6px;">
            <span>MAX SHD</span><span class="mfd-sub" id="sys-pw-s">F7</span>
          </button>
          <button class="mfd-btn active" data-action="power_reset" data-pwr-preset="BALANCED" style="min-height:52px; padding:10px 4px 6px;">
            <span>BALANCED</span><span class="mfd-sub" id="sys-pw-r">F8</span>
          </button>
        </div>

        <!-- Master Caution Annunciator Panel (10 Official SC Alpha 5.0 Lamps) -->
        <div style="margin-top:8px; padding-top:8px; border-top:1px solid var(--panel-border);">
          <div class="kv-label" style="margin-bottom:5px;">Master Caution Annunciator</div>
          <div class="annunciator-grid">
            <div class="ann-lamp ok" id="ann-pwr">PWR</div>
            <div class="ann-lamp ok" id="ann-wpn">WPN</div>
            <div class="ann-lamp ok" id="ann-thr">THR</div>
            <div class="ann-lamp ok" id="ann-shld">SHLD</div>
            <div class="ann-lamp ok" id="ann-cool">COOL</div>
            <div class="ann-lamp" id="ann-qdrv">QDRV</div>
            <div class="ann-lamp" id="ann-radr">RADR</div>
            <div class="ann-lamp" id="ann-prox">PROX</div>
            <div class="ann-lamp" id="ann-hit">HIT</div>
            <div class="ann-lamp" id="ann-misl">MISL</div>
          </div>
        </div>

        <!-- Live Ship Weapons & Readiness moved into Column 2 (eliminates empty space!) -->
        <div style="margin-top:8px; padding-top:8px; border-top:1px solid var(--panel-border);">
          <div class="panel-head" style="margin-bottom:6px;">
            <span class="panel-title" style="font-size:0.74rem;">Ship Weapons &amp; Readiness</span>
            <span class="badge badge-live" id="fl-wep-preset">ALL WEAPONS</span>
          </div>
          <div id="fl-wep-list" class="row" style="gap:6px; flex-wrap:wrap;">
            <span class="muted" style="font-size:0.76rem;">Enter a ship with weapons to see live gun status.</span>
          </div>
        </div>
      </div>

      <!-- Column 3: Organized Cockpit Quick Controls & Countermeasure Bay -->
      <div class="panel">
        <div class="panel-head">
          <span class="panel-title">Cockpit Quick Controls</span>
          <span class="panel-sub" id="fl-cm-info">DEC 24 • NOI 6</span>
        </div>

        <div class="col" style="gap:6px;" id="fl-quick-deck">
          <div>
            <div class="kv-label" style="margin-bottom:3px;">Startup &amp; Core Systems</div>
            <div class="mfd-grid" style="grid-template-columns: repeat(3, 1fr); gap:5px;">
              <button class="mfd-btn danger qb-dup" data-action="flight_ready" data-sys="flight_ready" style="min-height:52px; padding:10px 5px 6px;">
                <span>FLIGHT READY</span><span class="mfd-sub" id="sys-fr">OFF • R</span>
              </button>
              <button class="mfd-btn danger" data-action="toggle_power" data-sys="power_on" style="min-height:52px; padding:10px 5px 6px;">
                <span>POWER</span><span class="mfd-sub" id="sys-pwr">U</span>
              </button>
              <button class="mfd-btn danger" data-action="toggle_engines" data-sys="engines_on" style="min-height:52px; padding:10px 5px 6px;">
                <span>ENGINES</span><span class="mfd-sub" id="sys-eng">I</span>
              </button>
              <button class="mfd-btn danger" data-action="toggle_shields" data-sys="shields_on" style="min-height:52px; padding:10px 5px 6px;">
                <span>SHIELDS</span><span class="mfd-sub" id="sys-shd">O</span>
              </button>
              <button class="mfd-btn danger" data-action="toggle_weapons" data-sys="weapons_on" style="min-height:52px; padding:10px 5px 6px;">
                <span>WEAPONS</span><span class="mfd-sub" id="sys-wep">P</span>
              </button>
              <button class="mfd-btn" data-action="toggle_master_mode" data-sys="master_mode" style="min-height:52px; padding:10px 5px 6px;">
                <span>MASTER MODE</span><span class="mfd-sub" id="sys-mm">SCM ↔ NAV</span>
              </button>
            </div>
          </div>

          <div>
            <div class="kv-label" style="margin-bottom:3px;">Landing, Lights &amp; Access</div>
            <div class="mfd-grid" style="grid-template-columns: repeat(3, 1fr); gap:5px;">
              <button class="mfd-btn qb-dup" data-action="toggle_landing_gear" data-sys="landing_gear" style="min-height:52px; padding:10px 5px 6px;">
                <span>GEAR</span><span class="mfd-sub" id="sys-gear">UP</span>
              </button>
              <button class="mfd-btn qb-dup" data-action="toggle_vtol" data-sys="vtol" style="min-height:52px; padding:10px 5px 6px;">
                <span>VTOL</span><span class="mfd-sub" id="sys-vtol">OFF</span>
              </button>
              <button class="mfd-btn qb-dup" data-action="request_landing" style="min-height:52px; padding:10px 5px 6px;">
                <span>ATC LAND</span><span class="mfd-sub" id="sys-atc">ALT+N</span>
              </button>
              <button class="mfd-btn" data-action="toggle_lights" data-sys="lights" style="min-height:52px; padding:10px 5px 6px;">
                <span>LIGHTS</span><span class="mfd-sub" id="sys-lights">OFF</span>
              </button>
              <button class="mfd-btn" data-action="toggle_doors" data-sys="doors_open" style="min-height:52px; padding:10px 5px 6px;">
                <span>EXT DOORS</span><span class="mfd-sub" id="sys-doors">CLOSED</span>
              </button>
              <button class="mfd-btn" data-action="toggle_locks" data-sys="ports_locked" style="min-height:52px; padding:10px 5px 6px;">
                <span>DOOR LOCKS</span><span class="mfd-sub" id="sys-locks">UNLOCKED</span>
              </button>
              <button class="mfd-btn" data-action="unlock_doors" style="min-height:52px; padding:10px 5px 6px;" title="Unlock all ship doors &amp; ramps (native v_unlock_all_doors)">
                <span>UNLOCK SHIP</span><span class="mfd-sub" id="sys-unlock">NATIVE</span>
              </button>
              <button class="mfd-btn" data-action="toggle_portlocks" style="min-height:52px; padding:10px 5px 6px;" title="Toggle weapon &amp; component item port locks (native v_toggle_all_portlocks)">
                <span>PORT LOCKS</span><span class="mfd-sub" id="sys-portlocks">ITEM PORTS</span>
              </button>
            </div>
          </div>

          <div>
            <div class="kv-label" style="margin-bottom:3px;">Flight, Scan &amp; Targeting</div>
            <div class="mfd-grid" style="grid-template-columns: repeat(3, 1fr); gap:5px;">
              <button class="mfd-btn" data-action="toggle_coupled" data-sys="coupled" style="min-height:52px; padding:10px 5px 6px;">
                <span>COUPLED</span><span class="mfd-sub" id="sys-coupled">ON</span>
              </button>
              <button class="mfd-btn" data-action="toggle_cruise" data-sys="cruise" style="min-height:52px; padding:10px 5px 6px;">
                <span>CRUISE</span><span class="mfd-sub" id="sys-cruise">OFF</span>
              </button>
              <button class="mfd-btn" data-action="toggle_quantum" data-sys="quantum_spooled" style="min-height:52px; padding:10px 5px 6px;">
                <span>QUANTUM</span><span class="mfd-sub" id="sys-qt">STBY</span>
              </button>
              <button class="mfd-btn qb-dup" data-action="ping_scan" data-hold-ms="1500" style="min-height:52px; padding:10px 5px 6px;" title="Native 1.5s charged radar ping">
                <span>PING SCAN</span><span class="mfd-sub" id="sys-ping">TAB • 1.5s</span>
              </button>
              <button class="mfd-btn" data-action="scan_mode" style="min-height:52px; padding:10px 5px 6px;">
                <span>SCAN MODE</span><span class="mfd-sub" id="sys-scan">V</span>
              </button>
              <button class="mfd-btn" data-action="target_reticle" style="min-height:52px; padding:10px 5px 6px;">
                <span>TARGET</span><span class="mfd-sub" id="sys-tgt">T</span>
              </button>
              <button class="mfd-btn" data-action="cycle_hostiles" style="min-height:52px; padding:10px 5px 6px;">
                <span>HOSTILES</span><span class="mfd-sub" id="sys-hos">5</span>
              </button>
              <button class="mfd-btn" data-action="exit_seat" style="min-height:52px; padding:10px 5px 6px;">
                <span>EXIT SEAT</span><span class="mfd-sub" id="sys-exit">Y</span>
              </button>
            </div>
          </div>
        </div>

        <div class="panel-head" style="margin-top:8px; padding-top:8px; border-top:1px solid var(--panel-border);">
          <span class="panel-title">Countermeasure Bay</span>
          <span class="panel-sub">DEFENSIVE</span>
        </div>

        <div class="col" style="gap:5px;">
          <div class="bar-wrap">
            <div class="kv-row"><span class="kv-label">Decoy Flares</span><span class="kv-val" id="fl-decoy-cnt">24</span></div>
            <div class="bar-track"><div class="bar-fill warn" id="fl-decoy-bar" style="width:100%"></div></div>
          </div>
          <div class="bar-wrap">
            <div class="kv-row"><span class="kv-label">Noise Fields</span><span class="kv-val" id="fl-noise-cnt">6</span></div>
            <div class="bar-track"><div class="bar-fill" id="fl-noise-bar" style="width:100%"></div></div>
          </div>
        </div>

        <div class="grid-2" style="gap:6px; margin-top:6px;">
          <button class="btn qb-dup" data-action="launch_decoy" style="padding:8px;">LAUNCH DECOY</button>
          <button class="btn" data-action="launch_noise" style="padding:8px;">LAUNCH NOISE</button>
        </div>
      </div>
    </div>
  `;

  // In-Ship MFD Configuration Switches (matching Star Citizen's MFD FLIGHT / GUNNERY / HUD tabs)
  const MFD_CFG_DEFAULTS = {
    hud: [
      { id: "adv_hud_scm", label: "ADVANCED HUD - SCM", key: "RALT+H", note: "SCM Adv HUD" },
      { id: "adv_hud_nav", label: "ADVANCED HUD - NAV", key: "RALT+J", note: "NAV Adv HUD" },
      { id: "mfd_casts", label: "MFD CASTS", key: "", note: "Cast MFD to HUD" },
      { id: "hud_labels", label: "ADV HUD - LABELS", key: "", note: "HUD Labels" },
    ],
    flight: [
      { id: "cfg_coupled", label: "COUPLED MODE", key: "C", kbId: "toggle_coupled" },
      { id: "cfg_cruise", label: "CRUISE MODE", key: "ALT+C", kbId: "toggle_cruise" },
      { id: "cfg_gsafe", label: "G-SAFE", key: "ALT+G", kbId: "cfg_gsafe" },
      { id: "cfg_grav", label: "GRAVITY COMP", key: "ALT+V", kbId: "cfg_grav" },
    ],
    gunnery: [
      { id: "cfg_gimbals", label: "GIMBALS LOCKED", key: "G", kbId: "cfg_gimbals" },
      { id: "cfg_prec", label: "PRECISION LINES", key: "ALT+P", kbId: "cfg_prec" },
      { id: "cfg_pips", label: "LAG / LEAD PIPS", key: "ALT+T", kbId: "cfg_pips" },
    ],
    subtarget: [
      { id: "st_next", label: "NEXT SUB-TARGET", key: "2", kbId: "subtarget_next" },
      { id: "st_prev", label: "PREV SUB-TARGET", key: "ALT+2", kbId: "subtarget_prev" },
      { id: "st_reset", label: "RESET TO HULL", key: "ALT+0", kbId: "subtarget_reset" },
      { id: "st_pin", label: "PIN TARGET", key: "1", kbId: "pin_target" },
      { id: "st_atk", label: "CYCLE ATTACKERS", key: "4", kbId: "cycle_attackers" },
      { id: "st_unl", label: "UNLOCK TARGET", key: "ALT+T", kbId: "unlock_target" },
    ],
  };

  let activeCfgTab = "hud";
  container._scSyncedKeys = {};
  const loadCfgMap = () => {
    try { return JSON.parse(localStorage.getItem("cb_mfd_cfg_keys") || "{}"); } catch { return {}; }
  };
  const loadCfgStates = () => {
    try { return JSON.parse(localStorage.getItem("cb_mfd_cfg_on") || "{}"); } catch { return {}; }
  };
  const cfgKeys = loadCfgMap();
  const cfgStates = loadCfgStates();

  const resolveCfgKey = (it) => {
    if (cfgKeys[it.id]) return cfgKeys[it.id];
    if (it.kbId && container._scSyncedKeys[it.kbId]) return container._scSyncedKeys[it.kbId];
    return it.key || "";
  };

  const renderMfdCfg = () => {
    const grid = container.querySelector("#fl-mfd-cfg-grid");
    if (!grid) return;
    container.querySelectorAll("[data-mfd-cfg-tab]").forEach((b) => {
      const on = b.dataset.mfdCfgTab === activeCfgTab;
      b.style.borderColor = on ? "var(--accent)" : "";
      b.style.color = on ? "var(--accent)" : "";
    });
    const items = MFD_CFG_DEFAULTS[activeCfgTab] || [];
    grid.innerHTML = items
      .map((it) => {
        const key = resolveCfgKey(it);
        const hasLive = container._liveMfdFlags && (it.id in container._liveMfdFlags);
        const isOn = hasLive ? !!container._liveMfdFlags[it.id] : !!cfgStates[it.id];
        return `
          <div class="mfd-btn ${isOn ? "active" : ""}" data-mfd-cfg-id="${escHtml(it.id)}" style="position:relative; min-height:52px; padding:10px 44px 6px 8px;">
            <button data-mfd-cfg-edit="${escHtml(it.id)}" title="Set Star Citizen keybind for ${escHtml(it.label)}"
              style="position:absolute; top:0; right:0; background:transparent; border:none; color:var(--muted); cursor:pointer; font-size:0.82rem; min-width:44px; min-height:44px; display:inline-flex; align-items:center; justify-content:center; padding:0;">✎</button>
            <span>${escHtml(it.label)}</span>
            <span class="mfd-sub">${key ? `${isOn ? "ON" : "OFF"} • ${escHtml(key)}` : (isOn ? "ON • LIVE" : "OFF • ✎")}</span>
          </div>`;
      })
      .join("");
  };
  container._renderMfdCfg = renderMfdCfg;
  renderMfdCfg();

  container.addEventListener("click", async (e) => {
    const tabBtn = e.target.closest("[data-mfd-cfg-tab]");
    if (tabBtn) {
      activeCfgTab = tabBtn.dataset.mfdCfgTab;
      renderMfdCfg();
      return;
    }

    const editBtn = e.target.closest("[data-mfd-cfg-edit]");
    if (editBtn) {
      e.stopPropagation();
      const id = editBtn.dataset.mfdCfgEdit;
      const item = Object.values(MFD_CFG_DEFAULTS).flat().find((x) => x.id === id);
      const cur = cfgKeys[id] || item?.key || "";
      const next = await api.captureKeybindModal({
        title: item?.label || id,
        currentKey: cur,
        defaultKey: item?.key || "",
      });
      if (next && next.trim()) {
        cfgKeys[id] = next.trim().toUpperCase();
        localStorage.setItem("cb_mfd_cfg_keys", JSON.stringify(cfgKeys));
        renderMfdCfg();
        api.toast(`${item?.label || id} bound to [${cfgKeys[id]}]`);
      }
      container.querySelector(`[data-mfd-cfg-edit="${CSS.escape ? CSS.escape(id) : id}"]`)?.focus();
      return;
    }

    const cfgBtn = e.target.closest("[data-mfd-cfg-id]");
    if (cfgBtn) {
      if (api.getSettings().cockpit_lock) {
        api.toast("Cockpit is LOCKED — double-tap 🔒 Locked to unlock");
        return;
      }
      const id = cfgBtn.dataset.mfdCfgId;
      const item = Object.values(MFD_CFG_DEFAULTS).flat().find((x) => x.id === id);
      const key = item ? resolveCfgKey(item) : "";
      if (!key) {
        api.toast(`Click ✎ on "${item?.label || id}" to set your Star Citizen keybind first`);
        return;
      }
      const res = await fetch("/api/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action_id: "custom", keybind: key }),
      }).then((r) => r.json());
      if (res.ok) {
        cfgStates[id] = !cfgStates[id];
        localStorage.setItem("cb_mfd_cfg_on", JSON.stringify(cfgStates));
        renderMfdCfg();
      }
      api.toast(res.message || res.error || `Sent [${key}]`);
      return;
    }

    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const act = btn.dataset.action;
    if (btn.dataset.pwrPreset) {
      const lbl = container.querySelector("#fl-pwr-active");
      if (lbl) lbl.textContent = btn.dataset.pwrPreset;
      container.querySelectorAll("[data-pwr-preset]").forEach((p) => p.classList.toggle("active", p === btn));
    } else if (act === "scan_mode") {
      const on = btn.dataset.toggled !== "1";
      btn.dataset.toggled = on ? "1" : "0";
      btn.classList.toggle("active", on);
    } else {
      btn.classList.add("tap-flash");
      setTimeout(() => btn.classList.remove("tap-flash"), 220);
    }
    const holdMs = Number(btn.dataset.holdMs || 0);
    api.triggerAction(act, holdMs);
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
  const qt = s.quantum_travel || {};
  const inQuantum = qt.state === "TRAVELING";
  if (inQuantum && (Number(s.speed) || 0) < 1) {
    setText("fl-speed", "QT");
    setText("fl-speed-unit", "QUANTUM");
  } else {
    setText("fl-speed", Math.round(Number(s.speed) || 0));
    setText("fl-speed-unit", "m/s");
  }
  setText("fl-speed-limits", `${Math.round(s.scm_speed)} / ${Math.round(s.max_speed)}`);
  const arc = container.querySelector("#fl-speed-arc");
  if (arc) {
    const ratio = inQuantum ? 1 : Math.max(0, Math.min(1, s.speed / Math.max(1, s.max_speed)));
    arc.setAttribute("stroke-dashoffset", String(Math.round(254 * (1 - ratio))));
    arc.setAttribute("stroke", inQuantum ? "var(--accent)" : (s.speed > s.scm_speed ? "#f59e0b" : "var(--accent)"));
  }

  // Compass tape
  const hdg = Math.round(((s.heading % 360) + 360) % 360);
  setText("fl-hdg", `${String(hdg).padStart(3, "0")}° ${headingCardinal(hdg)}`);
  setText("fl-compass-l", headingCardinal((hdg + 315) % 360));
  setText("fl-compass-r", headingCardinal((hdg + 45) % 360));

  const validAlt = typeof s.altitude === "number" && Number.isFinite(s.altitude) && Math.abs(s.altitude) < 1e7;
  const validRAlt = typeof s.radar_alt === "number" && Number.isFinite(s.radar_alt) && Math.abs(s.radar_alt) < 1e7;
  const altTxt = validAlt ? `${Math.round(s.altitude).toLocaleString()} m` : (inQuantum ? "QUANTUM" : "SPACE");
  const rAltTxt = (validAlt && validRAlt && Math.abs(s.radar_alt - s.altitude) > 5)
    ? ` • R ${Math.round(s.radar_alt).toLocaleString()} m`
    : "";
  setText("fl-alt", altTxt + rAltTxt);
  const vsiNum = Number(s.vsi || 0);
  const vsiEl = container.querySelector("#fl-vsi");
  if (vsiEl) {
    vsiEl.textContent = `VSI ${vsiNum > 0.4 ? "+" : ""}${vsiNum.toFixed(1)} m/s`;
    vsiEl.style.color = vsiNum < -12 ? "var(--danger)" : vsiNum < -4 ? "var(--warn)" : "";
  }
  setText("fl-g", `${Number(s.g_force).toFixed(2)} G`);
  const validPeakG = typeof s.peak_g === "number" && s.peak_g > 0 && s.peak_g < 80;
  setText("fl-peak-g", validPeakG ? `PEAK ${Number(s.peak_g).toFixed(1)}G` : "");
  setText("fl-env", s.in_atmosphere ? "ATMOSPHERE" : "SPACE");
  setText("fl-ship-maker", s.manufacturer || "SHIP");

  // Landed, Wing Transform & Optional Stall/Stick-Shaker Warning + Tablet Haptics
  const landedBadge = container.querySelector("#fl-landed-badge");
  if (landedBadge) landedBadge.classList.toggle("hidden", !s.is_landed);
  const xformBadge = container.querySelector("#fl-xform-badge");
  if (xformBadge) {
    const xf = s.transform_state || "";
    xformBadge.classList.toggle("hidden", !xf || xf === "RETRACTED");
    if (xf) xformBadge.textContent = `WINGS ${xf}`;
  }
  const ffb = (state.telemetry && state.telemetry.force_feedback) || {};
  const nicheStallOn = !state.settings || state.settings.niche_stall_haptics !== false;
  const stalling = nicheStallOn && Number(ffb.stick_shaker || 0) > 0.25;
  const stallBadge = container.querySelector("#fl-stall-badge");
  if (stallBadge) stallBadge.classList.toggle("hidden", !stalling);
  if (stalling && navigator.vibrate && Date.now() - (container._lastVibeTs || 0) > 900) {
    container._lastVibeTs = Date.now();
    try { navigator.vibrate([120, 60, 120]); } catch {}
  }

  // Extra Subsystem Power & IFCS live status chips
  const extraSubEl = container.querySelector("#fl-extra-subsys");
  if (extraSubEl && s.in_ship) {
    const mf = s.mfd_flags || {};
    const chips = [
      ["COOL", sys.coolers_on],
      ["LIFE", sys.life_support_on],
      ["GRAV", sys.gravity_gen_on],
      ["SENS", sys.sensors_on],
      ["ESP", mf.cfg_esp],
      ["SPD-LIM", mf.cfg_speed_lim],
      ["PROX-A", mf.cfg_prox_assist],
      ["WIND", mf.cfg_wind_comp],
      ["STAG", mf.cfg_staggered],
    ];
    const sig = chips.map(([l, v]) => `${l}:${v ? 1 : 0}`).join(",");
    if (container._lastExtraSubSig !== sig) {
      container._lastExtraSubSig = sig;
      extraSubEl.innerHTML = chips
        .map(([l, on]) => `<span class="mono" style="font-size:0.62rem; padding:1px 5px; border-radius:4px; border:1px solid ${on ? "var(--ok)" : "var(--border)"}; color:${on ? "var(--ok)" : "var(--text-dim)"}; opacity:${on ? 1 : 0.55};">${l}</span>`)
        .join("");
    }
  } else if (extraSubEl && container._lastExtraSubSig !== "") {
    container._lastExtraSubSig = "";
    extraSubEl.innerHTML = "";
  }

  const ifcsEl = container.querySelector("#fl-ifcs-status");
  if (ifcsEl) {
    if (!sys.power_on) { ifcsEl.textContent = "SYSTEMS OFFLINE"; ifcsEl.style.color = "var(--danger)"; }
    else if (!sys.coupled) { ifcsEl.textContent = "DECOUPLED DRIFT"; ifcsEl.style.color = "var(--warn)"; }
    else if (s.master_mode === "NAV") { ifcsEl.textContent = "NAV CRUISE ACTIVE"; ifcsEl.style.color = "var(--warn)"; }
    else { ifcsEl.textContent = "IFCS NOMINAL"; ifcsEl.style.color = "var(--ok)"; }
  }

  const mmBadge = container.querySelector("#fl-master-mode");
  if (mmBadge) {
    mmBadge.textContent = s.master_mode_spooled === false ? `${s.master_mode} (SPOOLING)` : s.master_mode;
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

  // Live Quantum Travel HUD Strip (Alpha 5.0 VehicleQuantumTravel)
  const qtStrip = container.querySelector("#fl-qt-strip");
  if (qtStrip) {
    const showQt = qt.state && !["OFF", "IDLE"].includes(qt.state);
    qtStrip.classList.toggle("hidden", !showQt);
    if (showQt) {
      setText("fl-qt-state", qt.state);
      setText("fl-qt-dest", qt.destination || "QUANTUM TRAVEL");
      setText("fl-qt-spool", `${Math.round(qt.spool_pct || 0)}%`);
      setText("fl-qt-calib", `${Math.round(qt.calibration_pct || 0)}%`);
      if (typeof qt.eta_seconds === "number" && qt.eta_seconds > 0) {
        const m = Math.floor(qt.eta_seconds / 60);
        const sec = Math.round(qt.eta_seconds % 60);
        setText("fl-qt-eta", `${m}:${String(sec).padStart(2, "0")}`);
      } else {
        setText("fl-qt-eta", "—");
      }
      if (typeof qt.remaining_distance_m === "number" && qt.remaining_distance_m > 0) {
        const d = qt.remaining_distance_m;
        setText("fl-qt-dist", d >= 1e9 ? `${(d / 1e9).toFixed(2)} Mkm` : d >= 1e3 ? `${(d / 1e3).toFixed(1)} km` : `${Math.round(d)} m`);
      } else {
        setText("fl-qt-dist", "—");
      }
    }
  }

  // Official 10-Lamp Master Caution Annunciator Panel (3.2.7)
  const ann = s.annunciators || {};
  const mapAnnClass = (st, fallbackCls = "") => {
    if (!st) return fallbackCls;
    if (st === "nominal") return "ok";
    if (st === "off") return "";
    if (st === "minor") return "warn";
    if (st === "minor_flash") return "warn flash";
    if (st === "major") return "danger";
    if (st === "major_flash") return "danger flash";
    return fallbackCls;
  };
  setLamp("ann-pwr", mapAnnClass(ann.pwr, sys.power_on ? "ok" : "danger"));
  setLamp("ann-wpn", mapAnnClass(ann.wpn, sys.weapons_on ? "ok" : ""));
  setLamp("ann-thr", mapAnnClass(ann.thr, sys.engines_on ? "ok" : "warn"));
  setLamp("ann-shld", mapAnnClass(ann.shld, sys.shields_on ? "ok" : "warn"));
  setLamp("ann-cool", mapAnnClass(ann.cool, sys.power_on ? "ok" : ""));
  setLamp("ann-qdrv", mapAnnClass(ann.qdrv, sys.quantum_spooled ? "ok" : ""));
  setLamp("ann-radr", mapAnnClass(ann.radr, sys.power_on ? "ok" : ""));
  setLamp("ann-prox", mapAnnClass(ann.prox, ""));
  setLamp("ann-hit", mapAnnClass(ann.hit, ""));
  setLamp("ann-misl", mapAnnClass(ann.misl, ""));

  // Live Ship Weapons Rack (4.2-4.4)
  const wepPresetEl = container.querySelector("#fl-wep-preset");
  if (wepPresetEl) wepPresetEl.textContent = (s.weapon_preset || "ALL WEAPONS").toUpperCase();
  const weps = s.weapons_list || [];
  const wepSig = JSON.stringify(weps);
  if (container._lastWepSig !== wepSig) {
    container._lastWepSig = wepSig;
    const wl = container.querySelector("#fl-wep-list");
    if (wl) {
      wl.innerHTML = weps.length
        ? weps
            .map((w) => {
              const cls = w.ready ? "contract" : (w.powered ? "ship" : "combat");
              const st = w.ready ? "● READY" : (w.powered ? "CHARGING" : "OFF");
              const col = w.ready ? "var(--ok)" : (w.powered ? "var(--warn)" : "var(--danger)");
              return `<div class="list-item ${cls}" style="padding:5px 9px; font-size:0.75rem; flex:1 1 160px;">
                <div style="font-weight:700;">${escHtml(w.name)}</div>
                <div class="mono" style="font-size:0.68rem; color:${col};">${st}</div>
              </div>`;
            })
            .join("")
        : `<span class="muted" style="font-size:0.78rem;">Enter a ship with weapons to see live gun status.</span>`;
    }
  }

  // Countermeasures
  const dec = s.countermeasures.decoy;
  const noi = s.countermeasures.noise;
  setText("fl-cm-info", `DEC ${dec} • NOI ${noi}`);
  setText("fl-decoy-cnt", `${dec}`);
  setBar("fl-decoy-bar", (dec / 24) * 100, dec <= 5 ? "danger" : "warn");
  setText("fl-noise-cnt", `${noi}`);
  setBar("fl-noise-bar", (noi / 6) * 100, noi <= 1 ? "danger" : "");

  // Sync live MFD Config flags directly from official SC Telemetry (3.2.8.2 + 4.1)
  const mfdFlags = s.mfd_flags;
  if (mfdFlags && typeof mfdFlags === "object") {
    const fSig = JSON.stringify(mfdFlags);
    if (fSig !== container._lastMfdFlagSig) {
      container._lastMfdFlagSig = fSig;
      container._liveMfdFlags = mfdFlags;
      container._renderMfdCfg?.();
    }
  }

  // Sync live actionmaps.xml keybinds onto Flight quick controls
  const kb = (state.keybinds && state.keybinds.active_keybinds) || {};
  const kbSig = JSON.stringify(kb);
  if (kbSig !== container._lastKbSig) {
    container._lastKbSig = kbSig;
    container._scSyncedKeys = kb;
    container._renderMfdCfg?.();
  }
  const k = (id, fb) => kb[id] || fb;

  // Update quick deck toggle states (RED OFF reserved for critical core systems; neutral/amber for optional toggles — N7)
  const isFlightReady = !!(sys.power_on && sys.engines_on);
  const isNav = s.master_mode === "NAV";
  const deckState = [
    ["flight_ready", isFlightReady ? "active" : "danger", "sys-fr", `${isFlightReady ? "READY" : "OFF"} • ${k("flight_ready", "R")}`],
    ["power_on", sys.power_on ? "active" : "danger", "sys-pwr", `${sys.power_on ? "ON" : "OFF"} • ${k("toggle_power", "U")}`],
    ["engines_on", sys.engines_on ? "active" : "danger", "sys-eng", `${sys.engines_on ? "ON" : "OFF"} • ${k("toggle_engines", "I")}`],
    ["shields_on", sys.shields_on ? "active" : "danger", "sys-shd", `${sys.shields_on ? "UP" : "OFF"} • ${k("toggle_shields", "O")}`],
    ["weapons_on", sys.weapons_on ? "active" : "danger", "sys-wep", `${sys.weapons_on ? "ARMED" : "OFF"} • ${k("toggle_weapons", "P")}`],
    ["master_mode", isNav ? "warn" : "active", "sys-mm", `${isNav ? "NAV ↔ SCM" : "SCM ↔ NAV"} • ${k("toggle_master_mode", "B")}`],
    ["landing_gear", sys.landing_gear ? "active" : "", "sys-gear", `${sys.landing_gear ? "DOWN" : "UP"} • ${k("toggle_landing_gear", "N")}`],
    ["vtol", sys.vtol ? "active" : "", "sys-vtol", `${sys.vtol ? "ON" : "OFF"} • ${k("toggle_vtol", "K")}`],
    ["coupled", sys.coupled ? "active" : "warn", "sys-coupled", `${sys.coupled ? "ON" : "DECPL"} • ${k("toggle_coupled", "C")}`],
    ["cruise", sys.cruise ? "active" : "", "sys-cruise", `${sys.cruise ? "ON" : "OFF"} • ${k("toggle_cruise", "ALT+C")}`],
    ["lights", sys.lights ? "active" : "", "sys-lights", `${sys.lights ? "ON" : "OFF"} • ${k("toggle_lights", "L")}`],
    ["quantum_spooled", sys.quantum_spooled ? "active" : "", "sys-qt", `${sys.quantum_spooled ? "SPOOLED" : "STBY"} • ${k("toggle_quantum", "B")}`],
    ["doors_open", sys.doors_open ? "warn" : "", "sys-doors", `${sys.doors_open ? "OPEN" : "CLOSED"} • ${k("toggle_doors", "RALT+K")}`],
    ["ports_locked", sys.ports_locked ? "active" : "warn", "sys-locks", `${sys.ports_locked ? "LOCKED" : "UNLOCKED"} • ${k("toggle_locks", "RALT+L")}`],
  ];
  setText("sys-atc", k("request_landing", "ALT+N"));
  setText("sys-ping", k("ping_scan", "TAB"));
  setText("sys-scan", k("scan_mode", "V"));
  setText("sys-tgt", k("target_reticle", "T"));
  setText("sys-hos", k("cycle_hostiles", "5"));
  setText("sys-exit", k("exit_seat", "Y"));
  setText("sys-pw-w", k("power_weapons", "F5"));
  setText("sys-pw-e", k("power_engines", "F6"));
  setText("sys-pw-s", k("power_shields", "F7"));
  setText("sys-pw-r", k("power_reset", "F8"));

  for (const [key, cls, subId, subText] of deckState) {
    const btn = container.querySelector(`[data-sys="${key}"]`);
    if (btn) {
      btn.classList.remove("active", "warn", "danger");
      if (cls) btn.classList.add(cls);
    }
    setText(subId, subText);
  }
}
