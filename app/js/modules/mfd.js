/**
 * Context-Aware Interactive MFD Controls & Multi-Key Macros.
 * Automatically adapts button decks to what you're doing (PILOT, TURRET, ON FOOT, MINING)
 * when AUTO is enabled, or lets you switch decks manually in 1 tap.
 */

import { applySinkId } from "../voice.js";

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
  { id: "combat", label: "COMBAT MODE", keybind: "ALT+G, ALT+V, ALT+P, C", sub: "G-SAFE • GRAV • PREC • DECPL", tone: "danger" },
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

const SALVAGE_DECKS = [
  {
    title: "Hull Scraping & Fracture",
    buttons: [
      { label: "SALVAGE MODE", keybind: "M", sub: "M", tone: "warn" },
      { label: "CYCLE SCRAPER / FRACTURE", keybind: "ALT+W", sub: "ALT+W", tone: "active" },
      { label: "CYCLE GIMBAL / FOCUS", keybind: "G", sub: "G", tone: "" },
      { label: "SCAN MODE", keybind: "V", sub: "V", tone: "" },
      { label: "PING SCAN", keybind: "TAB", sub: "TAB", tone: "active" },
      { label: "SPACEBRAKE / HOLD", keybind: "X", sub: "X", tone: "warn" },
    ],
  },
  {
    title: "Buffer, Tractor & Power",
    buttons: [
      { label: "EJECT BUFFER / SCU", keybind: "ALT+J", sub: "ALT+J", tone: "warn" },
      { label: "OPEN / CLOSE DOORS", keybind: "RALT+K", sub: "RALT+K", tone: "" },
      { label: "LOCK / UNLOCK PORTS", keybind: "RALT+L", sub: "RALT+L", tone: "" },
      { label: "POWER TO SHIELDS", keybind: "F7", sub: "F7", tone: "active" },
      { label: "RESET POWER", keybind: "F8", sub: "F8", tone: "" },
      { label: "EXIT SEAT", keybind: "Y", sub: "Y", tone: "danger" },
    ],
  },
  {
    title: "Visibility & Comms",
    buttons: [
      { label: "EXTERIOR LIGHTS", keybind: "L", sub: "L", tone: "active" },
      { label: "VTOL THRUSTERS", keybind: "K", sub: "K", tone: "" },
      { label: "LANDING GEAR", keybind: "N", sub: "N", tone: "" },
      { label: "REQUEST ATC", keybind: "ALT+N", sub: "ALT+N", tone: "" },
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

const STARDECK_PILOT_TILES = [
  { id: "flight_ready", icon: "⚡", label: "FLIGHT READY", sys: "flight_ready", bind: "R" },
  { id: "toggle_power", icon: "🔌", label: "POWER", sys: "power_on", bind: "U" },
  { id: "toggle_engines", icon: "🔥", label: "ENGINES", sys: "engines_on", bind: "I" },
  { id: "toggle_shields", icon: "🛡", label: "SHIELDS", sys: "shields_on", bind: "O" },
  { id: "toggle_weapons", icon: "🔫", label: "WEAPONS", sys: "weapons_on", bind: "P" },
  { id: "toggle_master_mode", icon: "🌌", label: "MASTER MODE", sys: "master_mode", bind: "B" },
  { id: "toggle_quantum", icon: "✨", label: "QUANTUM", sys: "quantum_spooled", bind: "B" },
  { id: "toggle_landing_gear", icon: "🛬", label: "LANDING GEAR", sys: "landing_gear", bind: "N" },
  { id: "toggle_vtol", icon: "🛫", label: "VTOL", sys: "vtol", bind: "K" },
  { id: "request_landing", icon: "📡", label: "ATC LAND", sys: null, bind: "ALT+N" },
  { id: "toggle_lights", icon: "💡", label: "LIGHTS", sys: "lights", bind: "L" },
  { id: "toggle_doors", icon: "🚪", label: "EXT DOORS", sys: "doors_open", bind: "RALT+K" },
  { id: "toggle_locks", icon: "🔒", label: "DOOR LOCKS", sys: "ports_locked", bind: "RALT+L" },
  { id: "unlock_doors", icon: "🔓", label: "UNLOCK SHIP", sys: null, bind: "NATIVE" },
  { id: "toggle_coupled", icon: "🎯", label: "COUPLED", sys: "coupled", bind: "C" },
  { id: "toggle_cruise", icon: "🚀", label: "CRUISE", sys: "cruise", bind: "ALT+C" },
  { id: "ping_scan", icon: "🔊", label: "PING SCAN", sys: null, bind: "TAB • 1.5s", holdMs: 1500 },
  { id: "launch_decoy", icon: "🎇", label: "DECOY FLARE", sys: "decoy_cnt", bind: "H" },
  { id: "launch_noise", icon: "💨", label: "NOISE FIELD", sys: "noise_cnt", bind: "J" },
];

const _TILE_ICON_MAP = [
  [/POWER/i, "🔌"], [/GYRO/i, "🧭"], [/LIMITER|SPEED/i, "⚡"], [/LIGHT/i, "💡"],
  [/CENTER|RECENTER/i, "🎯"], [/EXIT/i, "🚪"], [/TARGET|HOSTILE|ATTACKER/i, "🎯"],
  [/PIN/i, "📌"], [/PING/i, "🔊"], [/STAGGER|FIRE/i, "🔫"], [/ACCEPT/i, "✅"],
  [/DECLINE/i, "❌"], [/VISOR/i, "🧼"], [/HELMET/i, "🪖"], [/MOBIGLAS/i, "⌚"],
  [/CHAT|HUD/i, "💬"], [/MEDPEN/i, "💉"], [/RELOAD/i, "🔄"], [/MULTITOOL/i, "🔧"],
  [/INVENTORY/i, "🎒"], [/FLASHLIGHT/i, "🔦"], [/HOLSTER/i, "🔫"], [/RESCUE/i, "🆘"],
  [/STAR MAP/i, "🗺"], [/3RD PERSON/i, "📷"], [/MINING|LASER/i, "⛏"], [/SALVAGE|SCRAPER/i, "♻"],
  [/FRACTURE|EXTRACT|GIMBAL/i, "⚙"], [/MODULE|CONSUMABLE/i, "🧪"], [/SCAN/i, "📡"],
  [/BRAKE/i, "🛑"], [/EJECT|JETTISON/i, "📤"], [/DOOR/i, "🚪"], [/LOCK/i, "🔒"],
  [/SHIELD/i, "🛡"], [/VTOL/i, "🛫"], [/GEAR/i, "🛬"], [/ATC/i, "📡"],
];

function _pickTileIcon(label) {
  for (const [re, ic] of _TILE_ICON_MAP) {
    if (re.test(label || "")) return ic;
  }
  return "🎛";
}

function renderKeybindDeckGroup(decks) {
  const allBtns = decks.flatMap((d) => d.buttons || []);
  return `
    <div class="sd-tile-grid">
      ${allBtns
        .map(
          (b) => `
        <button class="sd-tile" data-custom-keybind="${b.keybind}">
          <span class="sd-tile-icon">${_pickTileIcon(b.label)}</span>
          <span class="sd-tile-lbl">${b.label}</span>
          <span class="sd-tile-sub">${b.sub}</span>
        </button>`
        )
        .join("")}
    </div>
  `;
}

export function mountMfd(container, api) {
  container.innerHTML = `
    <div class="sd-shell">
      <!-- Live StarDeck+ Instrument Touch Strip -->
      <div class="sd-strip" id="sd-strip">
        <div class="sd-strip-metrics" id="sd-strip-metrics">
          <div class="sd-metric"><span class="sd-metric-lbl">MODE</span><span class="sd-metric-val" id="sd-m-mode">SCM</span></div>
          <div class="sd-metric"><span class="sd-metric-lbl">SPEED</span><span class="sd-metric-val" id="sd-m-spd">0 m/s</span></div>
          <div class="sd-metric"><span class="sd-metric-lbl">ALT</span><span class="sd-metric-val" id="sd-m-alt">0 m</span></div>
          <div class="sd-metric"><span class="sd-metric-lbl">HDG</span><span class="sd-metric-val" id="sd-m-hdg">000°</span></div>
          <div class="sd-metric"><span class="sd-metric-lbl" id="sd-m-l1">SHIELD</span><span class="sd-metric-val" id="sd-m-v1">100%</span></div>
          <div class="sd-metric"><span class="sd-metric-lbl" id="sd-m-l2">HULL</span><span class="sd-metric-val" id="sd-m-v2">100%</span></div>
          <div class="sd-metric"><span class="sd-metric-lbl" id="sd-m-l3">H2 FUEL</span><span class="sd-metric-val" id="sd-m-v3">100%</span></div>
          <div class="sd-metric"><span class="sd-metric-lbl" id="sd-m-l4">QT FUEL</span><span class="sd-metric-val" id="sd-m-v4">100%</span></div>
        </div>
        <div class="sd-strip-qt hidden" id="sd-strip-qt">✨ QT → —</div>
        <div class="sd-strip-lamps" id="sd-strip-lamps">
          <span class="sd-mini-lamp" id="sd-l-pwr">PWR</span>
          <span class="sd-mini-lamp" id="sd-l-wpn">WPN</span>
          <span class="sd-mini-lamp" id="sd-l-thr">THR</span>
          <span class="sd-mini-lamp" id="sd-l-shld">SHLD</span>
          <span class="sd-mini-lamp" id="sd-l-prox">PROX</span>
          <span class="sd-mini-lamp" id="sd-l-hit">HIT</span>
          <span class="sd-mini-lamp" id="sd-l-misl">MISL</span>
        </div>
      </div>

      <!-- Grouped StarDeck Page Selector (Context | Tools) -->
      <div class="sd-page-bar">
        <div class="sd-page-group">
          <button class="tab-btn active" data-deck="pilot">✈ FLIGHT</button>
          <button class="tab-btn" data-deck="subtarget">🎯 COMBAT</button>
          <button class="tab-btn" data-deck="turret">🔫 TURRET</button>
          <button class="tab-btn" data-deck="onfoot">🚶 ON FOOT</button>
          <button class="tab-btn" data-deck="mining">⛏ MINING</button>
          <button class="tab-btn" data-deck="salvage">♻ SALVAGE</button>
          <span class="sd-page-sep"></span>
          <button class="tab-btn" data-deck="macros">⚡ MACROS</button>
          <button class="tab-btn" data-deck="emotes">💃 EMOTES</button>
          <button class="tab-btn" data-deck="sounds">🔊 SOUNDS</button>
        </div>
        <div class="row" style="gap:6px; align-items:center;">
          <button class="btn btn-sm btn-ok" id="mfd-btn-auto" title="Automatically switch page when entering ship, turret, mining, salvage, or on foot">AUTO: ON</button>
        </div>
      </div>

      <!-- FLIGHT STARDECK PAGE (18 Edge-to-Edge Live Tactile LCD Tiles + Mode Macros) -->
      <div id="mfd-deck-pilot" class="col" style="gap:10px;">
        <div class="sd-tile-grid">
          ${STARDECK_PILOT_TILES.map(
            (b) => `
          <button class="sd-tile ${b.sys && !b.sys.endsWith("_cnt") ? "danger" : ""}" data-action="${b.id}" ${b.sys ? `data-mfd-sys="${b.sys}"` : ""} ${b.holdMs ? `data-hold-ms="${b.holdMs}"` : ""}>
            <span class="sd-tile-icon">${b.icon}</span>
            <span class="sd-tile-lbl">${b.label}</span>
            <span class="sd-tile-sub" data-mfd-sub="${b.id}">${b.bind}</span>
          </button>`
          ).join("")}
        </div>

        <div class="panel" style="padding:10px 14px;">
          <div class="panel-head">
            <span class="panel-title">1-Tap Multi-Key Mode Macros</span>
            <div class="row" style="gap:6px;">
              <button class="mini-btn" id="mfd-combat-decouple-btn" title="Turn OFF around asteroids to keep Coupled flight during Combat Mode">DECPL IN COMBAT: ON</button>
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
      </div>

      <!-- TURRET DECK -->
      <div id="mfd-deck-turret" class="hidden">${renderKeybindDeckGroup(TURRET_DECKS)}</div>

      <!-- SUB-TARGETING SCREEN -->
      <div id="mfd-deck-subtarget" class="hidden">
        <div class="grid-2" style="gap:10px;">
          <!-- Target Hologram & Subsystem Cycle -->
          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Sub-Targeting &amp; Component Lock</span>
              <span class="badge badge-demo" id="st-focus-badge">HULL</span>
            </div>
            <div style="display:flex; flex-direction:column; align-items:center; gap:8px; padding:4px 0;">
              <svg viewBox="0 0 260 150" style="width:100%; max-width:260px; height:140px;">
                <circle cx="130" cy="75" r="64" fill="rgba(239,68,68,0.06)" stroke="rgba(239,68,68,0.45)" stroke-width="1.5" stroke-dasharray="5 4"/>
                <polygon points="130,18 144,52 178,92 172,106 144,92 140,122 130,114 120,122 116,92 88,106 82,92 116,52"
                  fill="rgba(239,68,68,0.16)" stroke="#f87171" stroke-width="1.8"/>
                <!-- Highlighted subsystem target nodes -->
                <circle cx="130" cy="48" r="6" fill="#fbbf24" opacity="0.85"><title>Weapons / Nose</title></circle>
                <circle cx="130" cy="76" r="7" fill="#38bdf8" opacity="0.85"><title>Power Plant / Shields</title></circle>
                <circle cx="118" cy="112" r="6" fill="#f87171" opacity="0.9"><title>Left Engine</title></circle>
                <circle cx="142" cy="112" r="6" fill="#f87171" opacity="0.9"><title>Right Engine</title></circle>
              </svg>
              <div class="mfd-grid" style="width:100%; grid-template-columns: repeat(3, 1fr);">
                <button class="mfd-btn warn" data-action="subtarget_prev">
                  <span>◀ PREV COMP</span>
                  <span class="mfd-sub" id="st-kb-prev">ALT+2</span>
                </button>
                <button class="mfd-btn danger" data-action="subtarget_next">
                  <span>NEXT COMP ▶</span>
                  <span class="mfd-sub" id="st-kb-next">2</span>
                </button>
                <button class="mfd-btn active" data-action="subtarget_reset">
                  <span>RESET HULL</span>
                  <span class="mfd-sub" id="st-kb-reset">ALT+0</span>
                </button>
              </div>
              <div class="muted" style="font-size:0.74rem; text-align:center;">
                Lock a target first, then tap <strong>NEXT COMP ▶</strong> to cycle Engines, Power Plant, Turrets, and Shields. Uses your synced <code>actionmaps.xml</code> keybinds!
              </div>
            </div>
          </div>

          <!-- Target Acquisition & Fire Control -->
          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Target Acquisition &amp; Pips</span>
              <span class="panel-sub">COMBAT LOCK</span>
            </div>
            <div class="mfd-grid">
              <button class="mfd-btn danger" data-action="target_reticle">
                <span>TARGET RETICLE</span>
                <span class="mfd-sub" id="st-kb-tgt">T</span>
              </button>
              <button class="mfd-btn danger" data-action="cycle_hostiles">
                <span>CYCLE HOSTILES</span>
                <span class="mfd-sub" id="st-kb-hos">5</span>
              </button>
              <button class="mfd-btn warn" data-action="cycle_attackers">
                <span>CYCLE ATTACKERS</span>
                <span class="mfd-sub" id="st-kb-atk">4</span>
              </button>
              <button class="mfd-btn active" data-action="pin_target">
                <span>PIN TARGET</span>
                <span class="mfd-sub" id="st-kb-pin">1</span>
              </button>
              <button class="mfd-btn" data-action="unlock_target">
                <span>UNLOCK TARGET</span>
                <span class="mfd-sub" id="st-kb-unl">ALT+T</span>
              </button>
              <button class="mfd-btn" data-action="cfg_prec">
                <span>PRECISION LINES</span>
                <span class="mfd-sub" id="st-kb-prec">ALT+P</span>
              </button>
              <button class="mfd-btn" data-action="cfg_pips">
                <span>LAG / LEAD PIPS</span>
                <span class="mfd-sub" id="st-kb-pips">ALT+T</span>
              </button>
              <button class="mfd-btn" data-action="cfg_gimbals">
                <span>CYCLE GIMBALS</span>
                <span class="mfd-sub" id="st-kb-gim">G</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- ON FOOT DECK -->
      <div id="mfd-deck-onfoot" class="hidden">${renderKeybindDeckGroup(ONFOOT_DECKS)}</div>

      <!-- MINING DECK -->
      <div id="mfd-deck-mining" class="hidden">${renderKeybindDeckGroup(MINING_DECKS)}</div>

      <!-- SALVAGE DECK -->
      <div id="mfd-deck-salvage" class="hidden">${renderKeybindDeckGroup(SALVAGE_DECKS)}</div>

      <!-- MACROS DECK (AFK Anti-Kick, Spam [, Auto-Run, Auto-Sprint) -->
      <div id="mfd-deck-macros" class="hidden">
        <div class="panel">
          <div class="panel-head">
            <span class="panel-title">Live Toggle Macros (Background Loops)</span>
            <button class="btn btn-sm btn-danger" id="btn-stop-all-loops">⏹ STOP ALL</button>
          </div>
          <div class="muted" style="font-size:0.78rem; margin-bottom:8px;">
            Tap any loop below to toggle it <strong>ON</strong> or <strong>OFF</strong> — stays synced across PC and phone/tablet, and automatically releases held keys when stopped.
          </div>
          <div class="mfd-grid" style="grid-template-columns: repeat(auto-fill, minmax(175px, 1fr));">
            <button class="mfd-btn" data-loop-macro="afk">
              <span>AFK ANTI-KICK</span>
              <span class="mfd-sub" id="lm-sub-afk">OFF • WIGGLE EVERY 45s</span>
            </button>
            <button class="mfd-btn" data-loop-macro="spam_accept">
              <span>SPAM [ (ACCEPT)</span>
              <span class="mfd-sub" id="lm-sub-spam_accept">OFF • TAPS [ EVERY 1.2s</span>
            </button>
            <button class="mfd-btn" data-loop-macro="auto_run">
              <span>AUTO-RUN</span>
              <span class="mfd-sub" id="lm-sub-auto_run">OFF • HOLDS W</span>
            </button>
            <button class="mfd-btn" data-loop-macro="auto_sprint">
              <span>AUTO-SPRINT</span>
              <span class="mfd-sub" id="lm-sub-auto_sprint">OFF • HOLDS W + SHIFT</span>
            </button>
          </div>
        </div>
      </div>

      <!-- SOUNDBOARD DECK -->
      <div id="mfd-deck-sounds" class="hidden">
        <div class="panel">
          <div class="panel-head">
            <span class="panel-title">Custom Soundboard &amp; Stream Alerts</span>
            <div class="row" style="gap:8px; align-items:center;">
              <span class="kv-label">VOL</span>
              <input type="range" id="snd-vol" min="0.1" max="1" step="0.05" value="0.85" style="width:85px;" />
              <button class="mini-btn" id="snd-stop-all">⏹ STOP ALL</button>
              <span class="panel-sub" id="mfd-sounds-count">0 clips</span>
            </div>
          </div>
          <div class="row" style="gap:8px; align-items:flex-end; margin-bottom:8px;">
            <div style="flex:1; min-width:140px;">
              <div class="kv-label">Clip Label (optional)</div>
              <input class="input" id="snd-add-label" placeholder="e.g. Airhorn, Quantum Boom, GG" />
            </div>
            <button class="btn btn-ok" id="snd-upload-btn">+ UPLOAD AUDIO (.MP3 / .WAV / .OGG)</button>
            <input type="file" id="snd-upload-file" accept=".mp3,.wav,.ogg,.m4a,.webm,audio/*" style="display:none;" />
          </div>
          <div class="mfd-grid" id="mfd-sounds-grid" style="grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));"></div>
        </div>
      </div>

      <!-- EMOTES DECK (Drag & Drop Favorites) -->
      <div id="mfd-deck-emotes" class="hidden">
        <div class="panel">
          <div class="panel-head">
            <span class="panel-title">Star Citizen Emotes — Drag &amp; Drop Favorites</span>
            <div class="row" style="gap:8px; align-items:center;">
              <input class="input" id="em-search" placeholder="Search emotes..." style="width:170px; padding:4px 8px; font-size:0.76rem;" />
              <span class="panel-sub" id="mfd-emotes-count">0 emotes</span>
            </div>
          </div>
          <div class="muted" style="font-size:0.75rem; margin-bottom:4px;">
            Click any tile to perform that emote in Star Citizen. <strong>Drag &amp; drop</strong> tiles to put your favorites on top, or tap <strong>★</strong> on touchscreens to pin straight to the top.
          </div>

          <div class="mfd-grid" id="mfd-emotes-grid" style="grid-template-columns: repeat(auto-fill, minmax(128px, 1fr));"></div>

          <div class="row" style="gap:8px; align-items:flex-end; margin-top:10px; padding-top:10px; border-top:1px solid var(--panel-border);">
            <div style="flex:1.2; min-width:130px;">
              <div class="kv-label">Add Custom Emote Name</div>
              <input class="input" id="em-add-label" placeholder="e.g. Salute 2" />
            </div>
            <div style="flex:1; min-width:130px;">
              <div class="kv-label">Slash Command</div>
              <input class="input" id="em-add-cmd" placeholder="e.g. /salute2" />
            </div>
            <button class="btn btn-ok" id="em-add-btn">+ ADD EMOTE</button>
          </div>
        </div>
      </div>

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

        <!-- Optional Live CIG ListTriggerableActions Picker (Alpha 5.0+) -->
        <div class="row" id="mfd-native-picker-wrap" style="gap:6px; align-items:center; margin-top:6px; flex-wrap:wrap;">
          <span class="kv-label">NATIVE 5.0 ACTION:</span>
          <select class="select" id="mfd-native-action-sel" style="max-width:300px; font-size:0.76rem;">
            <option value="">Click Refresh while Star Citizen is LIVE to browse CIG actions...</option>
          </select>
          <button class="mini-btn" id="mfd-native-action-refresh">🔄 LOAD LIVE ACTIONS</button>
        </div>

        <div class="mfd-grid" id="mfd-custom-grid" style="margin-top:4px;"></div>
      </div>
    </div>
  `;

  container._autoDeck = true;
  container._activeDeck = "pilot";
  container._macros = DEFAULT_MACROS.map((m) => ({ ...m }));

  // Native CIG ListTriggerableActions picker loader
  const loadNativeActions = async (notify = false) => {
    try {
      const res = await fetch("/api/telemetry/actions").then((r) => r.json());
      const sel = container.querySelector("#mfd-native-action-sel");
      if (!sel) return;
      const list = res.actions || [];
      if (!list.length) {
        sel.innerHTML = `<option value="">No live CIG actions yet — connect to Star Citizen 5.0+ first</option>`;
        if (notify) api.toast("Connect to Star Citizen Alpha 5.0+ to load live CIG actions.");
        return;
      }
      sel.innerHTML = `<option value="">Pick a native CIG action (${list.length} available)...</option>` +
        list.map((a) => `<option value="${a.id}" data-lbl="${a.label}">[${a.category}] ${a.label}${a.holdable ? " [HOLDABLE]" : ""} (${a.id})</option>`).join("");
      if (notify) api.toast(`Loaded ${list.length} native Star Citizen actions!`);
    } catch {}
  };
  container.querySelector("#mfd-native-action-refresh")?.addEventListener("click", () => loadNativeActions(true));
  container.querySelector("#mfd-native-action-sel")?.addEventListener("change", (e) => {
    const opt = e.target.selectedOptions?.[0];
    if (!opt || !opt.value) return;
    const lblIn = container.querySelector("#mfd-add-label");
    const keyIn = container.querySelector("#mfd-add-key");
    if (lblIn && !lblIn.value.trim()) lblIn.value = opt.dataset.lbl || opt.value;
    if (keyIn) keyIn.value = opt.value;
  });
  container._combatOn = localStorage.getItem("cb_combat_on") === "1";
  container._combatDecouple = localStorage.getItem("cb_combat_decouple") !== "0";

  const syncDecouplePill = () => {
    const btn = container.querySelector("#mfd-combat-decouple-btn");
    if (!btn) return;
    btn.textContent = container._combatDecouple ? "DECPL IN COMBAT: ON" : "DECPL IN COMBAT: OFF (ASTEROID SAFE)";
    btn.style.borderColor = container._combatDecouple ? "" : "var(--warn)";
    btn.style.color = container._combatDecouple ? "" : "var(--warn)";
  };
  syncDecouplePill();

  const renderMacros = (macros) => {
    container._macros = macros;
    const grid = container.querySelector("#mfd-macros-grid");
    if (grid) {
      grid.innerHTML = macros
        .map((m) => {
          if (m.id === "combat") {
            const on = container._combatOn;
            const label = on ? "COMBAT MODE: ON" : "COMBAT MODE: OFF";
            const sub = on
              ? "ACTIVE — TAP TO TOGGLE OFF"
              : container._combatDecouple
                ? (m.sub || "G-SAFE • GRAV • PREC • DECPL")
                : "G-SAFE • GRAV • PREC (COUPLED)";
            const tone = on ? "danger" : "warn";
            return `
              <button class="mfd-btn ${tone}" data-combat-toggle="1">
                <span>${label}</span>
                <span class="mfd-sub">${sub}</span>
              </button>`;
          }
          return `
            <button class="mfd-btn ${m.tone || ""}" data-custom-keybind="${m.keybind}">
              <span>${m.label}</span>
              <span class="mfd-sub">${m.sub || m.keybind}</span>
            </button>`;
        })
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
            ${m.id === "combat" ? `
              <div class="kv-label" style="margin-top:6px;">Combat OFF Keys <span class="muted">(optional — leave blank to toggle same keys)</span></div>
              <input class="input" data-macro-off-idx="${idx}" value="${m.off_keybind || ""}" placeholder="Same as ON (toggle)" style="margin-top:3px;" />
            ` : ""}
          </div>`
        )
        .join("");
    }
  };
  container._renderMacros = renderMacros;
  renderMacros(container._macros);

  container.querySelector("#mfd-combat-decouple-btn").addEventListener("click", () => {
    container._combatDecouple = !container._combatDecouple;
    localStorage.setItem("cb_combat_decouple", container._combatDecouple ? "1" : "0");
    syncDecouplePill();
    renderMacros(container._macros);
    api.toast(
      container._combatDecouple
        ? "Combat Mode will include Decoupled (C)"
        : "Asteroid Safe: Combat Mode will skip Decoupled (stays Coupled)"
    );
  });

  container.querySelector("#mfd-edit-macros-btn").addEventListener("click", () => {
    container.querySelector("#mfd-macros-editor").classList.toggle("hidden");
  });

  container.querySelector("#mfd-save-macros-btn").addEventListener("click", async () => {
    const updated = container._macros.map((m, idx) => {
      const inp = container.querySelector(`[data-macro-idx="${idx}"]`);
      const offInp = container.querySelector(`[data-macro-off-idx="${idx}"]`);
      const next = { ...m, keybind: (inp ? inp.value.trim().toUpperCase() : m.keybind) || m.keybind };
      if (offInp) next.off_keybind = offInp.value.trim().toUpperCase();
      return next;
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
    ["pilot", "subtarget", "turret", "onfoot", "mining", "salvage", "macros", "emotes", "sounds"].forEach((d) => {
      container.querySelector(`#mfd-deck-${d}`)?.classList.toggle("hidden", d !== deckName);
    });
  };
  container._showDeck = showDeck;

  // --- Soundboard Deck ---
  const activeAudios = new Set();
  const renderSounds = (sounds) => {
    container._sounds = sounds || [];
    const grid = container.querySelector("#mfd-sounds-grid");
    const countEl = container.querySelector("#mfd-sounds-count");
    if (countEl) countEl.textContent = `${container._sounds.length} clip${container._sounds.length === 1 ? "" : "s"}`;
    if (!grid) return;
    if (!container._sounds.length) {
      grid.innerHTML = `<div class="muted" style="grid-column:1/-1; font-size:0.82rem; padding:6px 0;">
        Upload any <code>.mp3</code>, <code>.wav</code>, or <code>.ogg</code> sound clip above to build your own stream/cockpit soundboard!
      </div>`;
      return;
    }
    grid.innerHTML = container._sounds
      .map(
        (s) => `
        <div class="mfd-btn active" data-play-sound="${s.filename}" style="position:relative;">
          <button class="emote-del" data-del-sound="${s.id}" title="Remove clip">✕</button>
          <span>🔊 ${s.label}</span>
          <span class="mfd-sub">${s.size_kb} KB</span>
        </div>`
      )
      .join("");
  };
  container._renderSounds = renderSounds;

  const sndInput = container.querySelector("#snd-upload-file");
  container.querySelector("#snd-upload-btn")?.addEventListener("click", () => sndInput?.click());
  sndInput?.addEventListener("change", async () => {
    const file = sndInput.files?.[0];
    sndInput.value = "";
    if (!file) return;
    const label = (container.querySelector("#snd-add-label")?.value || "").trim();
    const res = await fetch("/api/sounds/upload", {
      method: "POST",
      headers: {
        "X-Filename": file.name,
        "X-Label": label,
      },
      body: await file.arrayBuffer(),
    }).then((r) => r.json());
    if (res.ok) {
      container.querySelector("#snd-add-label").value = "";
      container._lastSoundsSig = JSON.stringify(res.sounds);
      renderSounds(res.sounds);
      api.toast(`Added sound "${res.sound.label}"!`);
    } else {
      api.toast(res.error || "Upload failed");
    }
  });

  container.querySelector("#snd-stop-all")?.addEventListener("click", () => {
    activeAudios.forEach((a) => {
      try { a.pause(); a.currentTime = 0; } catch {}
    });
    activeAudios.clear();
    api.toast("Stopped all sounds");
  });

  // --- Emotes Deck (Render + Drag-and-Drop Reorder + Pin to Top) ---
  container._emotes = [];
  container._emoteSearch = "";
  let draggedEmoteId = null;

  const persistEmotesOrder = async (newList, toastMsg) => {
    container._emotes = newList;
    container._lastEmotesSig = JSON.stringify(newList);
    renderEmotes(newList);
    const res = await fetch("/api/emotes/reorder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ emotes: newList }),
    }).then((r) => r.json());
    if (res.ok && res.emotes) {
      container._emotes = res.emotes;
      container._lastEmotesSig = JSON.stringify(res.emotes);
    }
    if (toastMsg) api.toast(toastMsg);
  };

  const renderEmotes = (emotes) => {
    container._emotes = emotes || [];
    const grid = container.querySelector("#mfd-emotes-grid");
    const countEl = container.querySelector("#mfd-emotes-count");
    if (!grid) return;

    const q = (container._emoteSearch || "").trim().toLowerCase();
    const visible = q
      ? container._emotes.filter((em) => em.label.toLowerCase().includes(q) || em.cmd.toLowerCase().includes(q))
      : container._emotes;

    if (countEl) {
      countEl.textContent = q
        ? `${visible.length} / ${container._emotes.length} emotes`
        : `${container._emotes.length} emotes`;
    }

    if (!visible.length) {
      grid.innerHTML = `<div class="muted" style="grid-column:1/-1; font-size:0.82rem; padding:6px 0;">No emotes match "${q}".</div>`;
      return;
    }

    grid.innerHTML = visible
      .map(
        (em) => `
        <div class="mfd-btn emote-tile ${em.fav ? "active" : ""}" draggable="true"
             data-emote-id="${em.id}" data-emote-cmd="${em.cmd}" title="Click to run ${em.cmd} • Drag to reorder">
          <button class="emote-pin ${em.fav ? "pinned" : ""}" data-emote-top="${em.id}" title="${em.fav ? "Unstar favorite" : "Pin to top as favorite"}">★</button>
          <button class="emote-del" data-del-emote="${em.id}" title="Remove emote">✕</button>
          <span class="emote-grip">⋮⋮</span>
          <span>${em.label}</span>
          <span class="mfd-sub">${em.cmd}</span>
        </div>`
      )
      .join("");
  };
  container._renderEmotes = renderEmotes;

  const emotesGrid = container.querySelector("#mfd-emotes-grid");
  emotesGrid.addEventListener("dragstart", (e) => {
    const tile = e.target.closest(".emote-tile");
    if (!tile) return;
    draggedEmoteId = tile.dataset.emoteId;
    tile.classList.add("dragging");
    e.dataTransfer.effectAllowed = "move";
    try {
      e.dataTransfer.setData("text/plain", draggedEmoteId);
    } catch (_) {}
  });

  emotesGrid.addEventListener("dragover", (e) => {
    const tile = e.target.closest(".emote-tile");
    if (!tile || !draggedEmoteId || tile.dataset.emoteId === draggedEmoteId) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    emotesGrid.querySelectorAll(".emote-tile.drag-over").forEach((el) => {
      if (el !== tile) el.classList.remove("drag-over");
    });
    tile.classList.add("drag-over");
  });

  emotesGrid.addEventListener("dragleave", (e) => {
    const tile = e.target.closest(".emote-tile");
    if (tile) tile.classList.remove("drag-over");
  });

  emotesGrid.addEventListener("drop", async (e) => {
    e.preventDefault();
    const targetTile = e.target.closest(".emote-tile");
    emotesGrid.querySelectorAll(".emote-tile.drag-over, .emote-tile.dragging").forEach((el) => {
      el.classList.remove("drag-over", "dragging");
    });
    if (!targetTile || !draggedEmoteId) return;
    const targetId = targetTile.dataset.emoteId;
    if (targetId === draggedEmoteId) return;

    const list = container._emotes.slice();
    const fromIdx = list.findIndex((x) => x.id === draggedEmoteId);
    const toIdx = list.findIndex((x) => x.id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;

    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    draggedEmoteId = null;
    await persistEmotesOrder(list, `Moved "${moved.label}"`);
  });

  emotesGrid.addEventListener("dragend", () => {
    draggedEmoteId = null;
    emotesGrid.querySelectorAll(".emote-tile.drag-over, .emote-tile.dragging").forEach((el) => {
      el.classList.remove("drag-over", "dragging");
    });
  });

  container.querySelector("#em-search").addEventListener("input", (e) => {
    container._emoteSearch = e.target.value;
    renderEmotes(container._emotes);
  });

  container.querySelector("#em-add-btn").addEventListener("click", async () => {
    const label = container.querySelector("#em-add-label").value.trim();
    const cmd = container.querySelector("#em-add-cmd").value.trim();
    if (!label || !cmd) {
      api.toast("Enter both an Emote Name and a Slash Command (e.g. /salute2)");
      return;
    }
    const res = await fetch("/api/emotes/add", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label, cmd }),
    }).then((r) => r.json());
    if (res.ok && res.emotes) {
      container._lastEmotesSig = JSON.stringify(res.emotes);
      renderEmotes(res.emotes);
      container.querySelector("#em-add-label").value = "";
      container.querySelector("#em-add-cmd").value = "";
      api.toast(`Added emote "${label}" (${cmd.startsWith("/") ? cmd : "/" + cmd}) at top!`);
    }
  });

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

  container.querySelector("#btn-stop-all-loops")?.addEventListener("click", async () => {
    const res = await fetch("/api/macros/stop-all", { method: "POST" }).then((r) => r.json());
    api.toast(res.message || "All macros stopped");
  });

  container.addEventListener("click", async (e) => {
    const loopBtn = e.target.closest("[data-loop-macro]");
    if (loopBtn) {
      if (api.getSettings().cockpit_lock) {
        api.toast("Cockpit is LOCKED — double-tap 🔒 Locked to unlock");
        return;
      }
      const macro_id = loopBtn.dataset.loopMacro;
      const res = await fetch("/api/macros/toggle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ macro_id }),
      }).then((r) => r.json());
      api.toast(res.message || res.error || "Macro toggled");
      return;
    }

    const delSoundBtn = e.target.closest("[data-del-sound]");
    if (delSoundBtn) {
      e.stopPropagation();
      const sid = delSoundBtn.dataset.delSound;
      const card = delSoundBtn.closest(".mfd-btn");
      if (card) card.style.display = "none";
      api.undoToast(
        "Sound clip removed",
        async () => {
          const res = await fetch(`/api/sounds/${encodeURIComponent(sid)}`, { method: "DELETE", keepalive: true }).then((r) => r.json());
          if (res.ok) {
            container._lastSoundsSig = JSON.stringify(res.sounds);
            renderSounds(res.sounds);
          }
        },
        () => { if (card) card.style.display = ""; }
      );
      return;
    }

    const playSoundBtn = e.target.closest("[data-play-sound]");
    if (playSoundBtn) {
      const fname = playSoundBtn.dataset.playSound;
      const vol = Number(container.querySelector("#snd-vol")?.value || 0.85);
      const audio = new Audio(`/api/sounds/file/${encodeURIComponent(fname)}`);
      audio.volume = Math.max(0.05, Math.min(1, vol));
      await applySinkId(audio);
      activeAudios.add(audio);
      audio.addEventListener("ended", () => activeAudios.delete(audio));
      audio.play().catch(() => api.toast("Could not play audio clip"));
      return;
    }

    const pinEmoteBtn = e.target.closest("[data-emote-top]");
    if (pinEmoteBtn) {
      e.stopPropagation();
      const id = pinEmoteBtn.dataset.emoteTop;
      const list = container._emotes.slice();
      const idx = list.findIndex((x) => x.id === id);
      if (idx >= 0) {
        const [item] = list.splice(idx, 1);
        if (item.fav && idx === 0) {
          item.fav = false;
          list.splice(0, 0, item);
          await persistEmotesOrder(list, `Unstarred "${item.label}"`);
        } else {
          item.fav = true;
          list.unshift(item);
          await persistEmotesOrder(list, `Pinned "${item.label}" to top ★`);
        }
      }
      return;
    }

    const delEmoteBtn = e.target.closest("[data-del-emote]");
    if (delEmoteBtn) {
      e.stopPropagation();
      const eid = delEmoteBtn.dataset.delEmote;
      const card = delEmoteBtn.closest(".emote-tile");
      if (card) card.style.display = "none";
      api.undoToast(
        "Emote removed",
        async () => {
          const res = await fetch(`/api/emotes/${encodeURIComponent(eid)}`, { method: "DELETE", keepalive: true }).then((r) => r.json());
          if (res.ok && res.emotes) {
            container._lastEmotesSig = JSON.stringify(res.emotes);
            renderEmotes(res.emotes);
          }
        },
        () => { if (card) card.style.display = ""; }
      );
      return;
    }

    const emoteTile = e.target.closest("[data-emote-cmd]");
    if (emoteTile) {
      if (api.getSettings().cockpit_lock) {
        api.toast("Cockpit is LOCKED — double-tap 🔒 Locked to unlock");
        return;
      }
      const cmd = emoteTile.dataset.emoteCmd;
      const res = await fetch("/api/emotes/trigger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cmd }),
      }).then((r) => r.json());
      api.toast(res.message || res.error || `Sent ${cmd}`);
      return;
    }

    const delBtn = e.target.closest("[data-del-custom]");
    if (delBtn) {
      e.stopPropagation();
      const cid = delBtn.dataset.delCustom;
      const card = delBtn.closest(".mfd-btn");
      if (card) card.style.display = "none";
      api.undoToast(
        "Custom button removed",
        () => fetch(`/api/mfd/custom/${encodeURIComponent(cid)}`, { method: "DELETE", keepalive: true }),
        () => { if (card) card.style.display = ""; }
      );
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

    const combatBtn = e.target.closest("[data-combat-toggle]");
    if (combatBtn) {
      if (api.getSettings().cockpit_lock) {
        api.toast("Cockpit is LOCKED — double-tap 🔒 Locked to unlock");
        return;
      }
      const combatMacro = container._macros.find((m) => m.id === "combat") || DEFAULT_MACROS[0];
      const turningOn = !container._combatOn;
      let rawKeys = (!turningOn && combatMacro.off_keybind) ? combatMacro.off_keybind : combatMacro.keybind;
      // Migrate legacy default "C" to full synced G-SAFE + GRAV + PREC + DECPL combo
      if ((rawKeys || "").trim().toUpperCase() === "C") {
        const sk = container._syncedKb || {};
        rawKeys = [sk.cfg_gsafe || "ALT+G", sk.cfg_grav || "ALT+V", sk.cfg_prec || "ALT+P", sk.toggle_coupled || "C"].join(", ");
      }
      let keyList = rawKeys.split(",").map((k) => k.trim()).filter(Boolean);
      const coupledKey = ((container._syncedKb && container._syncedKb.toggle_coupled) || "C").toUpperCase();
      if (!container._combatDecouple) {
        keyList = keyList.filter((k) => k.toUpperCase() !== coupledKey);
      }
      if (!keyList.length) {
        api.toast("Asteroid Safe skipped Decouple (C) — add your G-Safe / Grav / Precision keys in ✎ EDIT KEYS");
        return;
      }
      const res = await fetch("/api/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action_id: "custom", keybind: keyList.join(", ") }),
      }).then((r) => r.json());
      if (res.ok !== false) {
        container._combatOn = turningOn;
        localStorage.setItem("cb_combat_on", turningOn ? "1" : "0");
        renderMacros(container._macros);
        api.toast(
          turningOn
            ? `COMBAT MODE ON (${keyList.join(" → ")})`
            : `COMBAT MODE OFF — flight assists restored (${keyList.join(" → ")})`
        );
      } else {
        api.toast(res.error || "Could not send Combat Mode keys");
      }
      return;
    }

    const customBtn = e.target.closest("[data-custom-keybind]");
    if (customBtn) {
      if (api.getSettings().cockpit_lock) {
        api.toast("Cockpit is LOCKED — double-tap 🔒 Locked to unlock");
        return;
      }
      const btnText = (customBtn.textContent || "").toUpperCase();
      if (/SELF DESTRUCT|\bEJECT\b(?!\s+BUFFER)/.test(btnText)) {
        if (!confirm(`Confirm dangerous action: ${customBtn.querySelector("span")?.textContent || "Self Destruct"}?`)) {
          return;
        }
      }
      const res = await fetch("/api/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action_id: "custom", keybind: customBtn.dataset.customKeybind }),
      }).then((r) => r.json());
      if (res.ok !== false) {
        // Always use a crisp tap-flash for non-telemetry buttons so states never drift from Star Citizen
        customBtn.classList.add("tap-flash");
        setTimeout(() => customBtn.classList.remove("tap-flash"), 260);
      }
      api.toast(res.message || res.error || "Keybind sent");
      return;
    }

    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    btn.classList.add("tap-flash");
    setTimeout(() => btn.classList.remove("tap-flash"), 220);
    api.triggerAction(btn.dataset.action, Number(btn.dataset.holdMs || 0));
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

  // Auto-switch CONTROLS deck when context OR Alpha 5.0 Operator Mode changes (Pilot / Turret / Mining / Salvage / On-Foot)
  const opMode = Number(t.operator_mode || 0); // 4=TURRET, 7=MINING, 11=SALVAGE
  const ctxKey = `${t.context_mode}|${opMode}`;
  if (container._autoDeck && ctxKey !== container._lastCtx) {
    container._lastCtx = ctxKey;
    const mapped =
      t.context_mode === "onfoot" ? "onfoot" :
      opMode === 7 ? "mining" :
      opMode === 11 ? "salvage" :
      (t.context_mode === "turret" || opMode === 4) ? "turret" : "pilot";
    if (!["subtarget", "macros", "emotes", "sounds"].includes(container._activeDeck)) {
      container._showDeck?.(mapped);
    }
  }

  const skb = (state.keybinds && state.keybinds.active_keybinds) || {};
  container._syncedKb = skb;
  const k = (id, fb) => skb[id] || fb;
  const isFlightReady = !!(sys.power_on && sys.engines_on);
  const cm = s.countermeasures || { decoy: 0, noise: 0 };

  // Update StarDeck+ Live Top Instrument Strip
  const setSd = (id, val) => { const el = container.querySelector(`#${id}`); if (el) el.textContent = val; };
  const c = t.character || {};
  const isOnFoot = t.context_mode === "onfoot";
  const qt = s.quantum_travel || {};
  const inQt = !isOnFoot && qt.state === "TRAVELING";
  const validAlt = typeof s.altitude === "number" && Number.isFinite(s.altitude) && Math.abs(s.altitude) < 1e7;
  setSd("sd-m-mode", isOnFoot ? "ON FOOT" : (s.master_mode || "SCM"));
  setSd("sd-m-spd", inQt && (s.speed || 0) < 1 ? "QT" : `${Math.round(s.speed || 0)} m/s`);
  setSd("sd-m-alt", validAlt ? `${Math.round(s.altitude).toLocaleString()} m` : (inQt ? "QT" : "SPACE"));
  setSd("sd-m-hdg", `${String(Math.round(((s.heading || 0) % 360 + 360) % 360)).padStart(3, "0")}°`);
  if (isOnFoot) {
    setSd("sd-m-l1", "HEALTH"); setSd("sd-m-v1", `${Math.round(c.health ?? 100)}%`);
    setSd("sd-m-l2", "OXYGEN"); setSd("sd-m-v2", `${Math.round(c.oxygen ?? 100)}%`);
    setSd("sd-m-l3", "HYDRATION"); setSd("sd-m-v3", `${Math.round(c.hydration ?? 100)}%`);
    setSd("sd-m-l4", "NUTRITION"); setSd("sd-m-v4", `${Math.round(c.hunger ?? 100)}%`);
  } else {
    const sh = s.shields || {};
    const avgSh = Math.round(((sh.front ?? 100) + (sh.back ?? 100) + (sh.left ?? 100) + (sh.right ?? 100)) / 4);
    setSd("sd-m-l1", "SHIELDS"); setSd("sd-m-v1", `${avgSh}%`);
    setSd("sd-m-l2", "HULL"); setSd("sd-m-v2", `${Math.round(s.hull_pct ?? 100)}%`);
    setSd("sd-m-l3", "H2 FUEL"); setSd("sd-m-v3", `${Math.round(s.hydrogen_pct ?? 100)}%`);
    setSd("sd-m-l4", "QT FUEL"); setSd("sd-m-v4", `${Math.round(s.quantum_pct ?? 100)}%`);
  }
  const qtPill = container.querySelector("#sd-strip-qt");
  if (qtPill) {
    const showQt = !isOnFoot && qt.state && !["OFF", "IDLE"].includes(qt.state);
    qtPill.classList.toggle("hidden", !showQt);
    if (showQt) {
      const etaTxt = typeof qt.eta_seconds === "number" && qt.eta_seconds > 0
        ? ` • ${Math.floor(qt.eta_seconds / 60)}:${String(Math.round(qt.eta_seconds % 60)).padStart(2, "0")}`
        : "";
      qtPill.textContent = `✨ ${qt.state}: ${qt.destination || "QUANTUM"}${etaTxt}`;
    }
  }
  const ann = s.annunciators || {};
  for (const lkey of ["pwr", "wpn", "thr", "shld", "prox", "hit", "misl"]) {
    const el = container.querySelector(`#sd-l-${lkey}`);
    if (!el) continue;
    const st = ann[lkey] || "off";
    el.className = "sd-mini-lamp " + (st === "nominal" ? "ok" : st.startsWith("minor") ? "warn" : st.startsWith("major") ? "danger" : "");
  }

  const map = {
    flight_ready: [isFlightReady ? "active" : "danger", `${isFlightReady ? "READY" : "OFF"} • ${k("flight_ready", "R")}`],
    power_on: [sys.power_on ? "active" : "danger", `${sys.power_on ? "ON" : "OFF"} • ${k("toggle_power", "U")}`],
    engines_on: [sys.engines_on ? "active" : "danger", `${sys.engines_on ? "ON" : "OFF"} • ${k("toggle_engines", "I")}`],
    shields_on: [sys.shields_on ? "active" : "danger", `${sys.shields_on ? "UP" : "OFF"} • ${k("toggle_shields", "O")}`],
    weapons_on: [sys.weapons_on ? "active" : "danger", `${sys.weapons_on ? "ARMED" : "OFF"} • ${k("toggle_weapons", "P")}`],
    master_mode: [s.master_mode === "NAV" ? "warn" : "active", `${s.master_mode} • ${k("toggle_master_mode", "B")}`],
    landing_gear: [sys.landing_gear ? "active" : "", `${sys.landing_gear ? "DOWN" : "UP"} • ${k("toggle_landing_gear", "N")}`],
    vtol: [sys.vtol ? "active" : "", `${sys.vtol ? "ON" : "OFF"} • ${k("toggle_vtol", "K")}`],
    coupled: [sys.coupled ? "active" : "warn", `${sys.coupled ? "ON" : "DECPL"} • ${k("toggle_coupled", "C")}`],
    cruise: [sys.cruise ? "active" : "", `${sys.cruise ? "ON" : "OFF"} • ${k("toggle_cruise", "ALT+C")}`],
    quantum_spooled: [sys.quantum_spooled ? "active" : "", `${sys.quantum_spooled ? "SPOOLED" : "STBY"} • ${k("toggle_quantum", "B")}`],
    lights: [sys.lights ? "active" : "", `${sys.lights ? "ON" : "OFF"} • ${k("toggle_lights", "L")}`],
    doors_open: [sys.doors_open ? "warn" : "", `${sys.doors_open ? "OPEN" : "CLOSED"} • ${k("toggle_doors", "RALT+K")}`],
    ports_locked: [sys.ports_locked ? "active" : "warn", `${sys.ports_locked ? "LOCKED" : "OPEN"} • ${k("toggle_locks", "RALT+L")}`],
    decoy_cnt: [cm.decoy <= 5 ? "danger" : "", `DEC ${cm.decoy} • ${k("launch_decoy", "H")}`],
    noise_cnt: [cm.noise <= 1 ? "danger" : "", `NOI ${cm.noise} • ${k("launch_noise", "J")}`],
  };

  for (const [k2, [cls, label]] of Object.entries(map)) {
    const btn = container.querySelector(`[data-mfd-sys="${k2}"]`);
    if (!btn) continue;
    btn.classList.remove("active", "warn", "danger");
    if (cls) btn.classList.add(cls);
    const sub = btn.querySelector(".sd-tile-sub, .mfd-sub");
    if (sub) sub.textContent = label;
  }

  // Sync keybind labels on Turret, On Foot, Mining & Salvage tiles from actionmaps.xml (H4)
  const tileKbAliases = {
    "TURRET POWER": "toggle_power", "TURRET LIGHTS": "toggle_lights", "EXIT TURRET": "exit_seat",
    "TARGET UNDER RETICLE": "target_reticle", "CYCLE HOSTILES": "cycle_hostiles", "CYCLE ATTACKERS": "cycle_attackers",
    "PIN TARGET 1": "pin_target", "PING SCAN": "ping_scan", "SCAN MODE": "scan_mode",
    "EXIT SEAT": "exit_seat", "EXTERIOR LIGHTS": "toggle_lights", "LIGHTS": "toggle_lights",
    "VTOL THRUSTERS": "toggle_vtol", "VTOL": "toggle_vtol",
    "LANDING GEAR": "toggle_landing_gear", "REQUEST ATC": "request_landing",
    "OPEN / CLOSE DOORS": "toggle_doors", "LOCK / UNLOCK PORTS": "toggle_locks",
    "POWER TO SHIELDS": "power_shields", "RESET POWER": "power_reset",
  };
  container.querySelectorAll(".sd-tile[data-custom-keybind]").forEach((tile) => {
    const lbl = (tile.querySelector(".sd-tile-lbl")?.textContent || "").trim().toUpperCase();
    const aid = tileKbAliases[lbl];
    if (aid && skb[aid]) {
      tile.dataset.customKeybind = skb[aid];
      const sub = tile.querySelector(".sd-tile-sub");
      if (sub) sub.textContent = skb[aid];
    }
  });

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

  const emotes = state.emotes || [];
  const emSig = JSON.stringify(emotes);
  if (container._lastEmotesSig !== emSig) {
    container._lastEmotesSig = emSig;
    container._renderEmotes?.(emotes);
  }

  const sounds = state.sounds || [];
  const sSig = JSON.stringify(sounds);
  if (container._lastSoundsSig !== sSig) {
    container._lastSoundsSig = sSig;
    container._renderSounds?.(sounds);
  }

  // Sync live actionmaps.xml keybind labels onto Sub-Target screen
  const kb = (state.keybinds && state.keybinds.active_keybinds) || {};
  const setKb = (id, key, fb) => {
    const el = container.querySelector(`#${id}`);
    if (el) el.textContent = kb[key] || fb;
  };
  setKb("st-kb-next", "subtarget_next", "2");
  setKb("st-kb-prev", "subtarget_prev", "ALT+2");
  setKb("st-kb-reset", "subtarget_reset", "ALT+0");
  setKb("st-kb-tgt", "target_reticle", "T");
  setKb("st-kb-hos", "cycle_hostiles", "5");
  setKb("st-kb-atk", "cycle_attackers", "4");
  setKb("st-kb-pin", "pin_target", "1");
  setKb("st-kb-unl", "unlock_target", "ALT+T");
  setKb("st-kb-prec", "cfg_prec", "ALT+P");
  setKb("st-kb-pips", "cfg_pips", "ALT+T");
  setKb("st-kb-gim", "cfg_gimbals", "G");

  // Sync live background loop macros (AFK, Spam [, Auto-Run, Auto-Sprint)
  const lm = state.loop_macros || {};
  const lmDefs = [
    ["afk", "ON • WIGGLING EVERY 45s", "OFF • WIGGLE EVERY 45s"],
    ["spam_accept", "ON • SPAMMING [", "OFF • TAPS [ EVERY 1.2s"],
    ["auto_run", "ON • HOLDING W", "OFF • HOLDS W"],
    ["auto_sprint", "ON • HOLDING W + SHIFT", "OFF • HOLDS W + SHIFT"],
  ];
  for (const [id, onTxt, offTxt] of lmDefs) {
    const btn = container.querySelector(`[data-loop-macro="${id}"]`);
    const sub = container.querySelector(`#lm-sub-${id}`);
    const on = !!lm[id];
    if (btn) btn.classList.toggle("active", on);
    if (sub) sub.textContent = on ? onTxt : offTxt;
  }

  // Respect optional Native CIG Action Picker toggle from Setup
  const pickerWrap = container.querySelector("#mfd-native-picker-wrap");
  if (pickerWrap && state.settings) {
    pickerWrap.classList.toggle("hidden", state.settings.niche_native_action_picker === false);
  }
}
