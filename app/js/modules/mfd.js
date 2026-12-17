/**
 * Interactive MFD Controls, Multi-Key Combat Macros & Lossless 4K Photo Studio.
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

const QUICK_MACROS = [
  { label: "COMBAT MODE", keybind: "B, F5, O, P", sub: "SCM + MAX WEP", tone: "danger" },
  { label: "QT TRAVEL MODE", keybind: "B, F6", sub: "NAV + MAX ENG", tone: "active" },
  { label: "LANDING PREP", keybind: "N, K, L, ALT+N", sub: "GEAR + VTOL + ATC", tone: "warn" },
  { label: "STEALTH / COLD", keybind: "O, P, L", sub: "SHD/WEP/LGT OFF", tone: "" },
  { label: "ACCEPT INVITE", keybind: "[", sub: "KEY [", tone: "active" },
  { label: "DECLINE INVITE", keybind: "]", sub: "KEY ]", tone: "danger" },
];

const CAMERA_BUTTONS = [
  { label: "3RD PERSON / DIRECTOR", keybind: "F4", sub: "F4", tone: "active" },
  { label: "FREE LOOK ORBIT", keybind: "Z", sub: "Z", tone: "" },
  { label: "RESET CAMERA", keybind: "F4+NUM*", sub: "F4 + NUM*", tone: "warn" },
  { label: "HIDE / SHOW CHAT HUD", keybind: "F12", sub: "F12", tone: "" },
  { label: "ZOOM IN", keybind: "F4+UP", sub: "F4 + UP", tone: "" },
  { label: "ZOOM OUT", keybind: "F4+DOWN", sub: "F4 + DOWN", tone: "" },
  { label: "FOV NARROW (TELE)", keybind: "F4+NUM-", sub: "F4 + NUM-", tone: "" },
  { label: "FOV WIDE", keybind: "F4+NUM+", sub: "F4 + NUM+", tone: "" },
  { label: "DOF BLUR +", keybind: "F4+HOME", sub: "F4 + HOME", tone: "" },
  { label: "DOF BLUR -", keybind: "F4+END", sub: "F4 + END", tone: "" },
  { label: "WIPE VISOR", keybind: "ALT+X", sub: "ALT+X", tone: "" },
  { label: "HELMET STORE / EQUIP", keybind: "ALT+H", sub: "ALT+H", tone: "warn" },
  { label: "CAM PRESET 1", keybind: "F4+NUM1", sub: "F4 + NUM1", tone: "" },
  { label: "CAM PRESET 2", keybind: "F4+NUM2", sub: "F4 + NUM2", tone: "" },
  { label: "CAM PRESET 3", keybind: "F4+NUM3", sub: "F4 + NUM3", tone: "" },
  { label: "CAM PRESET 4", keybind: "F4+NUM4", sub: "F4 + NUM4", tone: "" },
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
  onfoot: [
    { label: "MEDPEN", keybind: "C", category: "On Foot", tone: "active" },
    { label: "INVENTORY", keybind: "I", category: "On Foot", tone: "" },
    { label: "FLASHLIGHT", keybind: "T", category: "On Foot", tone: "warn" },
    { label: "WIPE VISOR", keybind: "ALT+X", category: "On Foot", tone: "" },
    { label: "HELMET TOGGLE", keybind: "ALT+H", category: "On Foot", tone: "warn" },
    { label: "RELOAD", keybind: "R", category: "On Foot", tone: "" },
    { label: "MULTITOOL", keybind: "4", category: "On Foot", tone: "" },
    { label: "REQUEST RESCUE", keybind: "M", category: "On Foot", tone: "danger" },
  ],
  mining: [
    { label: "MINING MODE", keybind: "M", category: "Mining", tone: "warn" },
    { label: "CONSUMABLE 1", keybind: "ALT+1", category: "Mining", tone: "active" },
    { label: "CONSUMABLE 2", keybind: "ALT+2", category: "Mining", tone: "active" },
    { label: "CONSUMABLE 3", keybind: "ALT+3", category: "Mining", tone: "active" },
    { label: "JETTISON CARGO", keybind: "ALT+J", category: "Mining", tone: "danger" },
    { label: "SHIELD FRONT", keybind: "NUM8", category: "Shields", tone: "" },
    { label: "SHIELD BACK", keybind: "NUM2", category: "Shields", tone: "" },
    { label: "SHIELD RESET", keybind: "NUM5", category: "Shields", tone: "active" },
  ],
};

export function mountMfd(container, api) {
  container.innerHTML = `
    <div class="col" style="gap:10px;">
      <!-- Sub-tab Switcher -->
      <div class="panel" style="padding:9px 14px;">
        <div class="row" style="justify-content:space-between; align-items:center;">
          <div class="row" style="gap:6px;">
            <button class="tab-btn active" data-mfd-sub="ship">SHIP CONTROLS &amp; MACROS</button>
            <button class="tab-btn" data-mfd-sub="photo">PHOTO STUDIO &amp; CAMERA (LOSSLESS PNG)</button>
          </div>
          <div class="row" style="gap:8px;">
            <button class="btn btn-sm btn-ok" id="mfd-quick-snap">SNAP LOSSLESS 4K PNG</button>
          </div>
        </div>
      </div>

      <!-- SUBTAB 1: SHIP CONTROLS & MULTI-KEY MACROS -->
      <div id="mfd-sub-ship" class="col" style="gap:10px;">
        <!-- 1-Click Multi-Key Flight & Combat Macros -->
        <div class="panel" style="padding:10px 14px;">
          <div class="panel-head">
            <span class="panel-title">1-Tap Multi-Key Mode Macros</span>
            <span class="panel-sub">COMBINED SEQUENCES</span>
          </div>
          <div class="mfd-grid" style="grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));">
            ${QUICK_MACROS.map(
              (m) => `
              <button class="mfd-btn ${m.tone}" data-custom-keybind="${m.keybind}">
                <span>${m.label}</span>
                <span class="mfd-sub">${m.sub}</span>
              </button>`
            ).join("")}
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

        <!-- Custom & Extra Controls Builder + Preset Packs -->
        <div class="panel">
          <div class="panel-head">
            <span class="panel-title">Custom Buttons &amp; Multi-Key Macro Deck</span>
            <div class="row" style="gap:5px;">
              <button class="mini-btn" data-pack="utility">+ Flight &amp; Scan</button>
              <button class="mini-btn" data-pack="combat">+ Combat &amp; Power</button>
              <button class="mini-btn" data-pack="onfoot">+ On Foot</button>
              <button class="mini-btn" data-pack="mining">+ Mining &amp; Shields</button>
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

      <!-- SUBTAB 2: PHOTO STUDIO & CINEMATIC DIRECTOR CAMERA -->
      <div id="mfd-sub-photo" class="hidden col" style="gap:10px;">
        <div class="grid-2">
          <!-- Lossless PNG Capture Controls -->
          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Lossless PNG Capture (ReShade Replacement)</span>
              <span class="badge badge-live">LOSSLESS RGB PNG</span>
            </div>
            <div class="muted" style="font-size:0.8rem;">
              Captures full native resolution (4K / 1440p / 1080p) lossless PNGs — zero JPEG compression.
            </div>
            <div class="col" style="gap:6px;">
              <div>
                <div class="kv-label">Save Folder</div>
                <div class="row" style="gap:6px; flex-wrap:nowrap;">
                  <input class="input" id="ph-folder" placeholder="Pictures\\Citizen Buddy Shots" style="flex:1;" />
                  <button class="btn btn-sm" id="ph-btn-browse">BROWSE</button>
                </div>
              </div>
              <div class="row" style="gap:6px; align-items:flex-end;">
                <div style="flex:1;">
                  <div class="kv-label">Filename Prefix (Optional)</div>
                  <input class="input" id="ph-prefix" placeholder="e.g. Uboo_SC  →  Uboo_SC_2026-12-17_PYR3-L1.png" />
                </div>
                <button class="btn btn-sm btn-ok" id="ph-btn-save-cfg">SAVE</button>
              </div>
            </div>
            <div class="row" style="gap:8px;">
              <button class="btn btn-ok" id="ph-btn-capture">CAPTURE LOSSLESS PNG</button>
              <button class="btn" id="ph-btn-prtsc">PRTSC HOTKEY: OFF</button>
              <button class="btn btn-sm" id="ph-btn-folder">OPEN FOLDER</button>
            </div>
            <div class="mono muted" id="ph-last-info" style="font-size:0.75rem;">Ready — turn on PrtSc Hotkey to snap lossless PNGs directly in-game!</div>

            <div class="panel-head" style="margin-top:4px;">
              <span class="panel-title">Recent Lossless Captures</span>
              <button class="mini-btn" id="ph-refresh-gal">REFRESH</button>
            </div>
            <div id="ph-gallery" style="display:grid; grid-template-columns:repeat(auto-fill, minmax(120px, 1fr)); gap:8px; max-height:240px; overflow-y:auto;"></div>
          </div>

          <!-- Cinematic Director Camera & HUD Controls -->
          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Cinematic Camera &amp; HUD Controls</span>
              <span class="panel-sub">DIRECTOR MODE</span>
            </div>
            <div class="mfd-grid">
              ${CAMERA_BUTTONS.map(
                (c) => `
                <button class="mfd-btn ${c.tone}" data-custom-keybind="${c.keybind}">
                  <span>${c.label}</span>
                  <span class="mfd-sub">${c.sub}</span>
                </button>`
              ).join("")}
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  async function refreshGallery() {
    const res = await fetch("/api/photo/gallery").then((r) => r.json()).catch(() => ({ shots: [] }));
    const gal = container.querySelector("#ph-gallery");
    if (!gal) return;
    const shots = res.shots || [];
    gal.innerHTML = shots.length
      ? shots
          .map(
            (s) => `
          <a href="${s.url}" target="_blank" title="${s.filename} (${s.size_mb} MB)"
             style="display:block; border:1px solid var(--panel-border); border-radius:6px; overflow:hidden; background:#050a12; text-decoration:none;">
            <img src="${s.url}" alt="${s.filename}" style="width:100%; height:72px; object-fit:cover; display:block;" loading="lazy" />
            <div class="mono muted" style="font-size:0.65rem; padding:3px 5px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${s.size_mb} MB • ${s.time}</div>
          </a>`
          )
          .join("")
      : `<div class="muted" style="grid-column:1/-1; font-size:0.8rem;">No screenshots yet — click Capture Lossless PNG or press PrtSc in-game!</div>`;
  }

  async function takeLosslessSnap() {
    api.toast("Capturing lossless PNG...");
    const res = await fetch("/api/photo/capture", { method: "POST" }).then((r) => r.json());
    api.toast(res.message || res.error || "Captured");
    refreshGallery();
  }

  // Sub-tab switching
  container.querySelectorAll("[data-mfd-sub]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.mfdSub;
      container.querySelectorAll("[data-mfd-sub]").forEach((b) => b.classList.toggle("active", b === btn));
      container.querySelector("#mfd-sub-ship").classList.toggle("hidden", target !== "ship");
      container.querySelector("#mfd-sub-photo").classList.toggle("hidden", target !== "photo");
      if (target === "photo") refreshGallery();
    });
  });

  container.querySelector("#mfd-quick-snap").addEventListener("click", takeLosslessSnap);
  container.querySelector("#ph-btn-capture").addEventListener("click", takeLosslessSnap);
  container.querySelector("#ph-refresh-gal").addEventListener("click", refreshGallery);
  container.querySelector("#ph-btn-folder").addEventListener("click", async () => {
    const res = await fetch("/api/photo/open-folder", { method: "POST" }).then((r) => r.json());
    api.toast(res.message || res.error || "Opened folder");
  });

  container.querySelector("#ph-btn-browse").addEventListener("click", async () => {
    api.toast("Choose a screenshots folder in the Windows dialog...");
    const res = await fetch("/api/photo/browse-folder", { method: "POST" }).then((r) => r.json());
    if (res.ok && res.folder) {
      container.querySelector("#ph-folder").value = res.folder;
      api.toast(res.message || "Folder updated");
      refreshGallery();
    }
  });

  container.querySelector("#ph-btn-save-cfg").addEventListener("click", async () => {
    const folder = container.querySelector("#ph-folder").value.trim();
    const prefix = container.querySelector("#ph-prefix").value.trim();
    const res = await fetch("/api/photo/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, prefix }),
    }).then((r) => r.json());
    api.toast(res.message || "Photo Studio settings saved");
    refreshGallery();
  });

  container._prtscEnabled = false;
  container.querySelector("#ph-btn-prtsc").addEventListener("click", async () => {
    const next = !container._prtscEnabled;
    const res = await fetch("/api/photo/prtsc", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: next }),
    }).then((r) => r.json());
    container._prtscEnabled = !!(res.photo_studio && res.photo_studio.prtsc_enabled);
    api.toast(container._prtscEnabled ? "Global PrtSc Lossless PNG capture ON!" : "Global PrtSc capture OFF");
  });

  // Button deck click delegation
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
      Click any 1-click Pack above (<strong>+ Flight &amp; Scan</strong>, <strong>+ Combat &amp; Power</strong>, <strong>+ On Foot</strong>, <strong>+ Mining &amp; Shields</strong>) or add your own custom button/macro!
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
  const s = state.telemetry.ship;
  const sys = s.systems;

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

  // Update Photo Studio PrtSc button, folder/prefix & last capture readout
  const ps = state.photo_studio || {};
  container._prtscEnabled = !!ps.prtsc_enabled;
  if (!container._phSynced && ps.folder) {
    container._phSynced = true;
    const fInp = container.querySelector("#ph-folder");
    const pInp = container.querySelector("#ph-prefix");
    if (fInp && document.activeElement !== fInp) fInp.value = ps.folder || "";
    if (pInp && document.activeElement !== pInp) pInp.value = ps.prefix || "";
  }
  const prtBtn = container.querySelector("#ph-btn-prtsc");
  if (prtBtn) {
    prtBtn.textContent = ps.prtsc_enabled ? "PRTSC HOTKEY: ON" : "PRTSC HOTKEY: OFF";
    prtBtn.className = `btn ${ps.prtsc_enabled ? "btn-danger" : ""}`;
  }
  const lastEl = container.querySelector("#ph-last-info");
  if (lastEl && ps.last_capture) {
    lastEl.textContent = `Last shot: ${ps.last_capture.filename} (${ps.last_capture.width}x${ps.last_capture.height}, ${ps.last_capture.size_mb} MB in ${ps.last_capture.elapsed_ms}ms)`;
  }

  const custom = state.custom_buttons || [];
  const sig = JSON.stringify(custom);
  if (container._lastCustomSig !== sig) {
    container._lastCustomSig = sig;
    container._lastCustom = custom;
    renderCustomDeck(container, custom);
  }
}
