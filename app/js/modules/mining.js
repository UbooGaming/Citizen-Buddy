/**
 * Unified Mining Command Center — Integrates Uboo's SCMiningOverlay (Alpha 5.0)
 * with Citizen Buddy's Rock Break Physics Solver & Refinery Order Timers.
 */

const RARITY_COLOR = {
  legendary: "#f59e0b",
  epic: "#c084fc",
  rare: "#60a5fa",
  uncommon: "#34d399",
  common: "#94a3b8",
};

function fmtCountdown(readyAtSec) {
  const diff = Math.floor(readyAtSec - Date.now() / 1000);
  if (diff <= 0) return "READY TO COLLECT";
  const h = Math.floor(diff / 3600);
  const m = Math.floor((diff % 3600) / 60);
  const s = diff % 60;
  return `${String(h).padStart(2, "0")}h ${String(m).padStart(2, "0")}m ${String(s).padStart(2, "0")}s`;
}

function fmtKm(n) {
  return `${Number(n || 0).toLocaleString()} km`;
}

export function mountMining(container, api, bootstrap) {
  const db = bootstrap.mining_db || { patch: "5.0", systems: [], places: [], ores: [], halo: { stations: [], routes: [], stantonMarker: { bands: [] } } };
  const ov = (bootstrap.mining_overlay && bootstrap.mining_overlay.ocr_settings) || {
    readSignature: false,
    scanChime: true,
    chimeVolume: 45,
    system: "stanton",
    place: "any",
    method: "ship",
    selectedOres: ["quantainium", "stileron", "savrilium", "ouratite", "riccite", "lindinium", "beryl", "taranite", "gold", "bexalite"],
  };
  const lasers = (bootstrap.mining_meta && bootstrap.mining_meta.lasers) || ["Helix I (S1)"];
  const gadgets = (bootstrap.mining_meta && bootstrap.mining_meta.gadgets) || ["None"];

  const localState = {
    subtab: "scanner",
    system: ov.system || "stanton",
    place: ov.place || "any",
    method: ov.method || "ship",
    selectedOres: new Set(ov.selectedOres || []),
    readSignature: !!ov.readSignature,
    scanChime: ov.scanChime !== false,
    autoFollowLocation: ov.autoFollowLocation !== false,
    overlayRunning: !!(bootstrap.mining_overlay && bootstrap.mining_overlay.overlay_running),
    haloDir: "out",
  };

  const placesById = Object.fromEntries((db.places || []).map((p) => [p.id, p]));

  container.innerHTML = `
    <div class="col" style="gap:10px;">
      <!-- Top Bar: Live OCR Status + Sub-tabs + 1-Click In-Game Transparent Overlay -->
      <div class="panel" style="padding:10px 14px;">
        <div class="row" style="justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
          <div class="subtab-bar">
            <button class="tab-btn active" data-mn-sub="scanner">SCANNER &amp; ORES (${db.patch || "5.0"})</button>
            <button class="tab-btn" data-mn-sub="halo">AARON'S HALO</button>
            <button class="tab-btn" data-mn-sub="tools">BREAK SOLVER &amp; REFINERY</button>
          </div>
          <div class="row" style="gap:8px; align-items:center; flex-wrap:wrap;">
            <div id="mn-ocr-pill" class="badge badge-demo">OCR OFF</div>
            <button class="btn btn-sm btn-ok" id="mn-btn-overlay" title="Launch transparent click-through tag bar over borderless Star Citizen (Ctrl+Shift+M)">
              LAUNCH IN-GAME OVERLAY
            </button>
          </div>
        </div>
        <div class="row" style="margin-top:8px; padding-top:8px; border-top:1px solid var(--panel-border); gap:6px; flex-wrap:wrap; align-items:center;">
          <span class="kv-label" style="margin-right:4px;">SCANNER CONTROLS</span>
          <button class="btn btn-sm btn-ok" id="mn-btn-autoloc" title="Automatically follow your live Star Citizen location">AUTO-LOC: ON</button>
          <button class="btn btn-sm" id="mn-btn-ocr">AUTO-READ ROCK: OFF</button>
          <button class="btn btn-sm" id="mn-btn-ref-ocr" title="Auto-read Refinery Terminal orders while on foot (default OFF)">REFINERY OCR: OFF</button>
          <button class="btn btn-sm" id="mn-btn-chime">CHIME: ON</button>
        </div>
      </div>

      <!-- SUBTAB 1: SCANNER & ORES (Uboo's 4.10.3 Mining Overlay Web Suite) -->
      <div id="mn-sub-scanner" class="col" style="gap:10px;">
        <!-- Live Scan-Mass Tag Board (mirrors Uboo's top overlay tags!) -->
        <div class="panel" style="padding:10px 14px;">
          <div class="panel-head">
            <span class="panel-title">Tracked Ore Scan-Mass Tags (×1 to ×5)</span>
            <span class="panel-sub" id="mn-tag-sub">Click any ore below to track</span>
          </div>
          <div class="row" id="mn-tag-board" style="gap:6px; flex-wrap:wrap;"></div>
        </div>

        <div class="grid-3">
          <!-- Column 1: System / Place / Method / Ores Here -->
          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Location &amp; Ores Here</span>
              <div class="row" style="gap:4px;">
                <button class="mini-btn" id="mn-pick-high">High Value</button>
                <button class="mini-btn" id="mn-pick-all">All</button>
                <button class="mini-btn" id="mn-pick-none">None</button>
              </div>
            </div>

            <div class="grid-2" style="gap:6px;">
              <div>
                <div class="kv-label">System</div>
                <select class="select" id="mn-system">
                  ${(db.systems || []).map((s) => `<option value="${s.id}">${s.name}</option>`).join("")}
                </select>
              </div>
              <div>
                <div class="kv-label">Place</div>
                <select class="select" id="mn-place"></select>
              </div>
            </div>

            <div class="grid-3" style="gap:6px;">
              <button class="btn btn-sm" data-method="ship">SHIP</button>
              <button class="btn btn-sm" data-method="roc">ROC</button>
              <button class="btn btn-sm" data-method="fps">HAND</button>
            </div>

            <div class="scroll-list" id="mn-ore-list" style="max-height:310px;"></div>
          </div>

          <!-- Column 2: Exact Scan-Mass Keypad ↔ Rock + Hold View Switcher (P1-4) -->
          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Scanner &amp; Rock Detail</span>
              <div class="chip-bar">
                <button class="mini-btn active" data-mn-col2="rs">RS NUMBER</button>
                <button class="mini-btn" data-mn-col2="rock">ROCK + HOLD</button>
              </div>
            </div>

            <div id="mn-col2-rs">
              <div class="row">
                <input class="input" id="mn-rs-input" type="number" placeholder="e.g. 6340 (Quant ×2), 21350 (Iron ×5)" />
                <button class="btn" id="mn-rs-go">MATCH</button>
              </div>

              <div class="keypad" id="mn-keypad">
                ${["7","8","9","4","5","6","1","2","3","CLR","0","⌫"].map((k) => `<button class="key-btn" data-key="${k}">${k}</button>`).join("")}
              </div>

              <div id="mn-rs-result" class="list-item">
                <div class="kv-label">Match Result</div>
                <div class="kv-val">Type a rock scan mass (e.g. 6340 = Quantainium ×2) or turn on Auto-Read OCR above.</div>
              </div>
            </div>

            <!-- T2-B / P1-4: Live Rock Composition, Break Verdict & Ship Hold -->
            <div class="list-item ship hidden" id="mn-rock-hold-card" style="padding:10px 12px;">
              <div class="kv-row">
                <span class="kv-label">ROCK + HOLD (LIVE OCR)</span>
                <span class="badge badge-demo" id="mn-rock-verdict">WAITING FOR SCAN</span>
              </div>
              <div class="mono muted" id="mn-rock-stats" style="font-size:0.78rem; margin-top:6px;">
                Mass: — • Resist: — • Instability: —
              </div>
              <div id="mn-rock-comp" style="margin-top:8px; font-size:0.8rem;"></div>
              <div class="mono muted" id="mn-hold-bar" style="font-size:0.76rem; margin-top:8px; padding-top:6px; border-top:1px solid var(--panel-border);">Hold: —</div>
              <div class="muted" id="mn-hold-ores" style="font-size:0.74rem; margin-top:4px;"></div>
            </div>
          </div>

          <!-- Column 3: Where It Spawns Finder -->
          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Where It Spawns</span>
              <span class="panel-sub">TOP LOCATIONS</span>
            </div>
            <div id="mn-hunt-targets" class="row hidden" style="gap:5px; flex-wrap:wrap; margin-bottom:8px;"></div>
            <div>
              <div class="kv-label">Select Ore / Gem</div>
              <select class="select" id="mn-find-ore">
                ${(db.ores || []).map((o) => `<option value="${o.id}">${o.name} (${o.method.toUpperCase()} • ${o.base.toLocaleString()})</option>`).join("")}
              </select>
            </div>
            <div class="scroll-list" id="mn-find-list" style="max-height:350px;"></div>
          </div>
        </div>
      </div>

      <!-- SUBTAB 2: AARON'S HALO NAVIGATOR -->
      <div id="mn-sub-halo" class="hidden">
        <div class="grid-2">
          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Aaron's Halo — Route Drop Calculator</span>
              <span class="badge badge-live">BAND 5 QUANTAINIUM</span>
            </div>
            <div class="muted" style="font-size:0.78rem;">
              Plot the route in Quantum, spool &amp; jump, and cut quantum (hold B) when the distance remaining hits your target band.
            </div>
            <div class="grid-3" style="gap:8px;">
              <div>
                <div class="kv-label">From Refinery</div>
                <select class="select" id="halo-from"></select>
              </div>
              <div>
                <div class="kv-label">Toward</div>
                <select class="select" id="halo-to"></select>
              </div>
              <div>
                <div class="kv-label">Direction</div>
                <select class="select" id="halo-dir">
                  <option value="out">Outbound (To Target)</option>
                  <option value="back">Return (Back to Station)</option>
                </select>
              </div>
            </div>

            <div id="halo-band5-hero" class="verdict-pill verdict-ok" style="font-size:1.05rem; padding:12px;">—</div>
            <div class="scroll-list" id="halo-bands-list" style="max-height:320px;"></div>
          </div>

          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Stanton Star Method (Any Crossing Route)</span>
              <span class="panel-sub">BANDS 1–10</span>
            </div>
            <div class="muted" style="font-size:0.78rem;">${(db.halo && db.halo.stantonMarker && db.halo.stantonMarker.how) || ""}</div>
            <div class="scroll-list" id="halo-star-list" style="max-height:420px;"></div>
          </div>
        </div>
      </div>

      <!-- SUBTAB 3: ROCK BREAK SOLVER & REFINERY TIMERS -->
      <div id="mn-sub-tools" class="hidden">
        <div class="grid-2">
          <div class="panel">
            <div class="panel-head" style="flex-wrap:wrap; gap:6px;">
              <span class="panel-title">Rock Break Physics Solver (Live OCR Rig)</span>
              <select class="select" id="brk-ship-preset" style="width:140px; font-size:0.76rem;" title="Mining ship/rig preset">
                <option value="Prospector">Prospector (1× S1)</option>
                <option value="MOLE">ARGO MOLE (3× S2)</option>
                <option value="Golem">Golem (1× S1)</option>
                <option value="ROC">Greycat ROC</option>
                <option value="Hand">FPS Hand Tool</option>
              </select>
            </div>

            <div class="grid-2" style="gap:8px;">
              <div>
                <div class="kv-label">Laser Head</div>
                <select class="select" id="brk-laser">${lasers.map((l) => `<option value="${l}">${l}</option>`).join("")}</select>
              </div>
              <div>
                <div class="kv-label">Active Lasers</div>
                <select class="select" id="brk-count">
                  <option value="1">1 Laser (Solo)</option>
                  <option value="2">2 Lasers (MOLE)</option>
                  <option value="3">3 Lasers (MOLE)</option>
                </select>
              </div>
              <div>
                <div class="kv-label">Gadget</div>
                <select class="select" id="brk-gadget">${gadgets.map((g) => `<option value="${g}">${g}</option>`).join("")}</select>
              </div>
              <div>
                <div class="kv-label">Module Power +%</div>
                <input class="input" id="brk-mod" type="number" value="0" />
              </div>
            </div>

            <div class="grid-3" style="gap:8px;">
              <div>
                <div class="kv-label">Mass (t)</div>
                <input class="input" id="brk-mass" type="number" value="6500" />
              </div>
              <div>
                <div class="kv-label">Resistance %</div>
                <input class="input" id="brk-res" type="number" value="35" />
              </div>
              <div>
                <div class="kv-label">Instability</div>
                <input class="input" id="brk-inst" type="number" value="2.8" step="0.1" />
              </div>
            </div>

            <button class="btn" id="brk-calc">CALCULATE FRACTURE</button>
            <div id="brk-out" class="col" style="gap:6px;"></div>
          </div>

          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Refinery Order Timers</span>
              <span class="panel-sub" id="ref-count">0 active</span>
            </div>

            <div class="grid-2" style="gap:6px;">
              <input class="input" id="ref-station" placeholder="Station (CRU-L1)" value="CRU-L1" />
              <input class="input" id="ref-method" placeholder="Method" value="Dinyx Solventation" />
              <input class="input" id="ref-ore" placeholder="Ores (Quantainium)" value="Quantainium / Gold" />
              <div class="row" style="gap:6px; flex-wrap:nowrap;">
                <input class="input" id="ref-scu" type="number" placeholder="SCU" value="32" />
                <input class="input" id="ref-mins" type="number" placeholder="Mins" value="180" />
              </div>
            </div>
            <input class="input" id="ref-notes" placeholder="Optional note (e.g. haul to Area18 TDD)" style="margin-top:6px;" />
            <div class="row" style="gap:6px; margin-top:6px;">
              <button class="btn btn-ok" id="ref-add" style="flex:1;">+ ADD REFINERY ORDER</button>
              <button class="btn btn-sm hidden" id="ref-edit-cancel">CANCEL EDIT</button>
            </div>

            <div class="scroll-list" id="ref-list" style="max-height:300px;"></div>
          </div>
        </div>
      </div>
    </div>
  `;

  // --- Helper functions ---
  async function syncOcrSettings() {
    await fetch("/api/mining/ocr-settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        updates: {
          readSignature: localState.readSignature,
          scanChime: localState.scanChime,
          autoFollowLocation: localState.autoFollowLocation,
          system: localState.system,
          place: localState.place,
          method: localState.method,
          selectedOres: Array.from(localState.selectedOres),
        },
      }),
    });
  }

  function oresForSelection() {
    return (db.ores || []).filter((o) => {
      if (o.method !== localState.method) return false;
      return (o.spots || []).some((sp) => {
        const p = placesById[sp.place];
        if (!p || p.system !== localState.system) return false;
        if (localState.place !== "any" && p.id !== localState.place) return false;
        return true;
      });
    });
  }

  function renderPlaces() {
    const sel = container.querySelector("#mn-place");
    const list = (db.places || []).filter((p) => p.system === localState.system);
    sel.innerHTML = `<option value="any">Anywhere in ${localState.system.toUpperCase()}</option>` +
      list.map((p) => `<option value="${p.id}">${p.name} (${p.kind})</option>`).join("");
    if (list.some((p) => p.id === localState.place)) sel.value = localState.place;
    else { localState.place = "any"; sel.value = "any"; }
  }

  function renderOreListAndTags() {
    const ores = oresForSelection();
    const listEl = container.querySelector("#mn-ore-list");
    listEl.innerHTML = ores.length
      ? ores
          .map((o) => {
            const checked = localState.selectedOres.has(o.id);
            const col = RARITY_COLOR[o.rarity] || "#94a3b8";
            return `
              <label class="list-item" style="border-left-color:${col}; cursor:pointer; display:flex; justify-content:space-between; align-items:center; gap:8px;">
                <span class="row" style="gap:8px;">
                  <input type="checkbox" data-ore-toggle="${o.id}" ${checked ? "checked" : ""} />
                  <strong style="color:${col};">${o.name}</strong>
                  ${o.volatile ? `<span class="badge badge-off">VOLATILE</span>` : ""}
                </span>
                <span class="mono muted" style="font-size:0.75rem;">${o.base.toLocaleString()}${o.tell ? ` • ${o.tell}` : ""}</span>
              </label>
            `;
          })
          .join("")
      : `<div class="muted" style="font-size:0.8rem;">No ${localState.method.toUpperCase()} ores spawn at this location.</div>`;

    const board = container.querySelector("#mn-tag-board");
    const tracked = ores.filter((o) => localState.selectedOres.has(o.id));
    container.querySelector("#mn-tag-sub").textContent = `${tracked.length} tracked • ${localState.method.toUpperCase()}`;
    board.innerHTML = tracked.length
      ? tracked
          .map((o) => {
            const col = RARITY_COLOR[o.rarity] || "#94a3b8";
            const maxC = Math.min(5, o.max || 1);
            const masses = [];
            for (let c = 1; c <= maxC; c++) masses.push((o.base * c).toLocaleString());
            return `
              <div style="background:rgba(255,255,255,0.04); border:1px solid ${col}66; border-left:3px solid ${col}; border-radius:6px; padding:5px 9px;">
                <div style="font-size:0.74rem; font-weight:700; color:${col};">${o.name}${o.tell ? ` (${o.tell})` : ""}</div>
                <div class="mono" style="font-size:0.76rem; color:var(--text);">${masses.join(" · ")}</div>
              </div>
            `;
          })
          .join("")
      : `<span class="muted" style="font-size:0.8rem;">Select ores below (or click High Value) to display their live scan-mass tags here.</span>`;

    // Highlight active method button
    container.querySelectorAll("[data-method]").forEach((b) => {
      b.classList.toggle("btn-ok", b.dataset.method === localState.method);
    });
  }

  function renderWhereItSpawns() {
    const oreId = container.querySelector("#mn-find-ore").value;
    const ore = (db.ores || []).find((o) => o.id === oreId);
    const out = container.querySelector("#mn-find-list");
    if (!ore) return;
    const sorted = [...(ore.spots || [])].sort((a, b) => (b.chance || 0) - (a.chance || 0)).slice(0, 20);
    out.innerHTML = sorted
      .map((sp) => {
        const p = placesById[sp.place] || { name: sp.place, system: "", detail: "" };
        return `
          <div class="list-item">
            <div class="kv-row">
              <strong>${p.name} <span class="muted" style="font-size:0.72rem;">(${(p.system || "").toUpperCase()})</span></strong>
              <span class="badge badge-live">${sp.chance}%</span>
            </div>
            <div class="muted" style="font-size:0.73rem;">${p.detail || p.kind || ""}</div>
          </div>
        `;
      })
      .join("");
  }

  // --- Aaron's Halo ---
  const haloRoutes = (db.halo && db.halo.routes) || [];
  const haloFromSel = container.querySelector("#halo-from");
  const haloToSel = container.querySelector("#halo-to");
  const haloDirSel = container.querySelector("#halo-dir");

  function initHalo() {
    const fromStations = [...new Set(haloRoutes.map((r) => r.from))];
    const stationNames = Object.fromEntries(((db.halo && db.halo.stations) || []).map((s) => [s.id, s.name]));
    haloFromSel.innerHTML = fromStations.map((f) => `<option value="${f}">${f}${stationNames[f] ? ` (${stationNames[f]})` : ""}</option>`).join("");
    if (fromStations.includes("HUR-L1")) haloFromSel.value = "HUR-L1";
    updateHaloTargets();

    const starBands = (db.halo && db.halo.stantonMarker && db.halo.stantonMarker.bands) || [];
    container.querySelector("#halo-star-list").innerHTML = starBands
      .map(
        (b) => `
        <div class="list-item ${b.band === 5 ? "contract" : ""}">
          <div class="kv-row">
            <strong>Band ${b.band} ${b.band === 5 ? "★ DENSEST" : ""}</strong>
            <span class="mono" style="color:var(--accent); font-weight:700;">${fmtKm(b.densest)}</span>
          </div>
          <div class="muted" style="font-size:0.74rem;">Range: ${fmtKm(b.inner)} – ${fmtKm(b.outer)} ${b.note ? `• ${b.note}` : ""}</div>
        </div>`
      )
      .join("");
  }

  function updateHaloTargets() {
    const from = haloFromSel.value;
    const targets = haloRoutes.filter((r) => r.from === from).map((r) => r.to);
    haloToSel.innerHTML = targets.map((t) => `<option value="${t}">${t}</option>`).join("");
    if (from === "HUR-L1" && targets.includes("ARC-L4")) haloToSel.value = "ARC-L4";
    renderHaloRoute();
  }

  function renderHaloRoute() {
    const route = haloRoutes.find((r) => r.from === haloFromSel.value && r.to === haloToSel.value);
    const dir = haloDirSel.value;
    const hero = container.querySelector("#halo-band5-hero");
    const list = container.querySelector("#halo-bands-list");
    if (!route) {
      hero.textContent = "Select a route";
      list.innerHTML = "";
      return;
    }
    const arr = route[dir] || route.out || [];
    const band5 = arr[4];
    hero.textContent = `BAND 5 DROP: ${fmtKm(band5)} (${route.from} → ${route.to}, ${dir === "out" ? "Outbound" : "Return"})`;
    list.innerHTML = arr
      .map(
        (km, i) => `
        <div class="list-item ${i === 4 ? "contract" : ""}">
          <div class="kv-row">
            <strong>Band ${i + 1} ${i === 4 ? "★ BEST QUANTAINIUM" : i === 6 ? "★ 2ND QUANTAINIUM" : ""}</strong>
            <span class="mono" style="color:${i === 4 ? "var(--ok)" : "var(--accent)"}; font-weight:700;">${fmtKm(km)}</span>
          </div>
        </div>`
      )
      .join("");
  }

  // --- Wire Events ---
  container.querySelectorAll("[data-mn-sub]").forEach((btn) => {
    btn.addEventListener("click", () => {
      localState.subtab = btn.dataset.mnSub;
      container.querySelectorAll("[data-mn-sub]").forEach((b) => b.classList.toggle("active", b === btn));
      ["scanner", "halo", "tools"].forEach((s) => {
        container.querySelector(`#mn-sub-${s}`).classList.toggle("hidden", s !== localState.subtab);
      });
    });
  });

  const sysSel = container.querySelector("#mn-system");
  sysSel.value = localState.system;
  sysSel.addEventListener("change", () => {
    localState.system = sysSel.value;
    localState.place = "any";
    renderPlaces();
    renderOreListAndTags();
    syncOcrSettings();
  });

  container.querySelector("#mn-place").addEventListener("change", (e) => {
    localState.place = e.target.value;
    renderOreListAndTags();
    syncOcrSettings();
  });

  container.querySelectorAll("[data-method]").forEach((b) => {
    b.addEventListener("click", () => {
      localState.method = b.dataset.method;
      renderOreListAndTags();
      syncOcrSettings();
    });
  });

  container.querySelector("#mn-ore-list").addEventListener("change", (e) => {
    const cb = e.target.closest("[data-ore-toggle]");
    if (!cb) return;
    if (cb.checked) localState.selectedOres.add(cb.dataset.oreToggle);
    else localState.selectedOres.delete(cb.dataset.oreToggle);
    renderOreListAndTags();
    syncOcrSettings();
  });

  container.querySelector("#mn-pick-high").addEventListener("click", () => {
    oresForSelection().forEach((o) => {
      if (["legendary", "epic", "rare"].includes(o.rarity)) localState.selectedOres.add(o.id);
      else localState.selectedOres.delete(o.id);
    });
    renderOreListAndTags();
    syncOcrSettings();
  });
  container.querySelector("#mn-pick-all").addEventListener("click", () => {
    oresForSelection().forEach((o) => localState.selectedOres.add(o.id));
    renderOreListAndTags();
    syncOcrSettings();
  });
  container.querySelector("#mn-pick-none").addEventListener("click", () => {
    oresForSelection().forEach((o) => localState.selectedOres.delete(o.id));
    renderOreListAndTags();
    syncOcrSettings();
  });

  container.querySelector("#mn-find-ore").addEventListener("change", renderWhereItSpawns);
  haloFromSel.addEventListener("change", updateHaloTargets);
  haloToSel.addEventListener("change", renderHaloRoute);
  haloDirSel.addEventListener("change", renderHaloRoute);

  // Auto-Location, OCR, Chime & Overlay launch buttons
  container.querySelector("#mn-btn-autoloc").addEventListener("click", async () => {
    localState.autoFollowLocation = !localState.autoFollowLocation;
    await syncOcrSettings();
    api.toast(localState.autoFollowLocation ? "Mining Auto-Location ON (follows telemetry)" : "Mining Auto-Location OFF (manual)");
  });

  container.querySelector("#mn-btn-ocr").addEventListener("click", async () => {
    localState.readSignature = !localState.readSignature;
    await syncOcrSettings();
    api.toast(localState.readSignature ? "Live Windows OCR rock reader ENABLED" : "Live OCR rock reader stopped");
  });

  container.querySelector("#mn-btn-chime").addEventListener("click", async () => {
    localState.scanChime = !localState.scanChime;
    await syncOcrSettings();
    api.toast(localState.scanChime ? "Tracked-ore scan chime ON" : "Scan chime muted");
  });

  container.querySelector("#mn-btn-overlay").addEventListener("click", async () => {
    const endpoint = localState.overlayRunning ? "/api/mining/overlay/stop" : "/api/mining/overlay/start";
    const res = await fetch(endpoint, { method: "POST" }).then((r) => r.json());
    localState.overlayRunning = !!res.running;
    api.toast(res.message || res.error || "Overlay updated");
  });

  // Exact 4.10.3 Scan Mass Keypad
  const rsInput = container.querySelector("#mn-rs-input");
  const rsOut = container.querySelector("#mn-rs-result");

  async function lookupMass() {
    const val = rsInput.value.trim();
    if (!val) return;
    const url = `/api/mining/match/${encodeURIComponent(val)}?method=${encodeURIComponent(localState.method)}&system=${encodeURIComponent(localState.system)}&place=${encodeURIComponent(localState.place)}`;
    const res = await fetch(url).then((r) => r.json());
    const hits = res.hits || [];
    if (!hits.length) {
      rsOut.innerHTML = `<div class="kv-label">Scan Mass ${val}</div><div class="kv-val muted">No matching ${localState.method.toUpperCase()} ore signature.</div>`;
      return;
    }
    rsOut.innerHTML = `
      <div class="kv-label">Match for ${Number(res.mass || val).toLocaleString()} (${localState.method.toUpperCase()})</div>
      ${hits
        .map((h) => {
          const col = RARITY_COLOR[h.rarity] || "#94a3b8";
          const exactLabel = h.delta === 0 ? "EXACT" : `±${h.delta}`;
          return `
            <div style="margin-top:6px; padding-top:6px; border-top:1px solid rgba(255,255,255,0.08);">
              <strong style="color:${col}; font-size:1rem;">${h.name}${h.count > 1 ? ` ×${h.count}` : ""}</strong>
              <span class="badge ${h.delta === 0 ? "badge-live" : "badge-demo"}" style="margin-left:6px;">${exactLabel}</span>
              ${h.local ? `<span class="badge badge-live" style="margin-left:4px;">SPAWNS HERE</span>` : `<span class="badge badge-demo" style="margin-left:4px;">OTHER LOC</span>`}
              ${h.tell ? `<div class="muted" style="font-size:0.75rem;">Visual tell: ${h.tell}</div>` : ""}
            </div>
          `;
        })
        .join("")}
    `;
  }

  container.querySelector("#mn-rs-go").addEventListener("click", lookupMass);
  rsInput.addEventListener("keydown", (e) => { if (e.key === "Enter") lookupMass(); });
  container.querySelector("#mn-keypad").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-key]");
    if (!btn) return;
    const k = btn.dataset.key;
    if (k === "CLR") rsInput.value = "";
    else if (k === "⌫") rsInput.value = rsInput.value.slice(0, -1);
    else rsInput.value += k;
    if (rsInput.value.length >= 4) lookupMass();
  });

  // Rock Break Solver
  async function calcBreak() {
    const body = {
      mass: parseFloat(container.querySelector("#brk-mass").value) || 0,
      resistance_pct: parseFloat(container.querySelector("#brk-res").value) || 0,
      instability: parseFloat(container.querySelector("#brk-inst").value) || 0,
      laser_name: container.querySelector("#brk-laser").value,
      laser_count: parseInt(container.querySelector("#brk-count").value, 10) || 1,
      gadget_name: container.querySelector("#brk-gadget").value,
      module_power_bonus_pct: parseFloat(container.querySelector("#brk-mod").value) || 0,
    };
    const res = await fetch("/api/mining/break", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).then((r) => r.json());

    container.querySelector("#brk-out").innerHTML = `
      <div class="verdict-pill verdict-${res.tone}">${res.verdict} • START ${res.recommended_throttle_pct}% THROTTLE</div>
      <div class="muted" style="font-size:0.78rem;">${res.advice}</div>
      <div class="kv-row"><span class="kv-label">Eff. Resistance</span><span class="kv-val">${res.effective_resistance_pct}%</span></div>
      <div class="kv-row"><span class="kv-label">Power Margin</span><span class="kv-val">${res.power_margin_pct >= 0 ? "+" : ""}${res.power_margin_pct}%</span></div>
    `;
  }
  // P1-4: RS NUMBER ↔ ROCK + HOLD view switcher
  container.querySelectorAll("[data-mn-col2]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.mnCol2;
      container.querySelectorAll("[data-mn-col2]").forEach((b) => b.classList.toggle("active", b === btn));
      container.querySelector("#mn-col2-rs")?.classList.toggle("hidden", mode !== "rs");
      container.querySelector("#mn-rock-hold-card")?.classList.toggle("hidden", mode !== "rock");
    });
  });

  // P1-3: Persist mining laser setup so live OCR verdicts & banners use the player's real rig
  const savedSetup = (bootstrap.settings && bootstrap.settings.mining_setup) || {};
  if (savedSetup.ship_preset && container.querySelector("#brk-ship-preset")) container.querySelector("#brk-ship-preset").value = savedSetup.ship_preset;
  if (savedSetup.laser_name && container.querySelector("#brk-laser")) container.querySelector("#brk-laser").value = savedSetup.laser_name;
  if (savedSetup.laser_count && container.querySelector("#brk-count")) container.querySelector("#brk-count").value = String(savedSetup.laser_count);
  if (savedSetup.gadget_name && container.querySelector("#brk-gadget")) container.querySelector("#brk-gadget").value = savedSetup.gadget_name;
  if (savedSetup.module_power_bonus_pct !== undefined && container.querySelector("#brk-mod")) container.querySelector("#brk-mod").value = String(savedSetup.module_power_bonus_pct);

  const saveMiningSetup = async () => {
    await fetch("/api/mining/setup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ship_preset: container.querySelector("#brk-ship-preset")?.value || "Prospector",
        laser_name: container.querySelector("#brk-laser")?.value || "Helix I (S1)",
        laser_count: parseInt(container.querySelector("#brk-count")?.value, 10) || 1,
        gadget_name: container.querySelector("#brk-gadget")?.value || "None",
        module_power_bonus_pct: parseFloat(container.querySelector("#brk-mod")?.value) || 0,
      }),
    }).catch(() => {});
  };
  container.querySelector("#brk-ship-preset")?.addEventListener("change", (e) => {
    const p = e.target.value;
    if (p === "MOLE") container.querySelector("#brk-count").value = "3";
    else container.querySelector("#brk-count").value = "1";
    saveMiningSetup();
    calcBreak();
  });
  ["#brk-laser", "#brk-count", "#brk-gadget", "#brk-mod"].forEach((id) => {
    container.querySelector(id)?.addEventListener("change", () => { saveMiningSetup(); calcBreak(); });
  });
  container.querySelector("#brk-calc").addEventListener("click", () => { saveMiningSetup(); calcBreak(); });

  // P1-5: Refinery Orders (Add + Inline Edit + READY until Clear)
  let editingOrderId = null;
  const resetRefForm = () => {
    editingOrderId = null;
    const addBtn = container.querySelector("#ref-add");
    if (addBtn) addBtn.textContent = "+ ADD REFINERY ORDER";
    container.querySelector("#ref-edit-cancel")?.classList.add("hidden");
  };
  container.querySelector("#ref-edit-cancel")?.addEventListener("click", resetRefForm);

  container.querySelector("#ref-add").addEventListener("click", async () => {
    const body = {
      station: container.querySelector("#ref-station").value,
      method: container.querySelector("#ref-method").value,
      ore_summary: container.querySelector("#ref-ore").value,
      scu: parseFloat(container.querySelector("#ref-scu").value) || 1,
      duration_minutes: parseFloat(container.querySelector("#ref-mins").value) || 30,
      notes: (container.querySelector("#ref-notes")?.value || "").trim(),
    };
    if (editingOrderId) {
      await fetch(`/api/refinery/${encodeURIComponent(editingOrderId)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      resetRefForm();
      api.toast("Refinery order updated!");
    } else {
      await fetch("/api/refinery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      api.toast("Refinery order timer added");
    }
  });

  container.querySelector("#ref-list").addEventListener("click", async (e) => {
    const editBtn = e.target.closest("[data-edit-order]");
    if (editBtn) {
      const oid = editBtn.dataset.editOrder;
      const ord = (container._lastOrders || []).find((o) => o.id === oid);
      if (ord) {
        editingOrderId = oid;
        container.querySelector("#ref-station").value = ord.station || "";
        container.querySelector("#ref-method").value = ord.method || "";
        container.querySelector("#ref-ore").value = ord.ore_summary || "";
        container.querySelector("#ref-scu").value = ord.scu ?? 1;
        const remMins = Math.max(0, Math.round((Number(ord.ready_at || 0) - Date.now() / 1000) / 60));
        container.querySelector("#ref-mins").value = remMins;
        if (container.querySelector("#ref-notes")) container.querySelector("#ref-notes").value = ord.notes || "";
        const addBtn = container.querySelector("#ref-add");
        if (addBtn) addBtn.textContent = "💾 SAVE ORDER EDIT";
        container.querySelector("#ref-edit-cancel")?.classList.remove("hidden");
      }
      return;
    }
    const btn = e.target.closest("[data-del-order]");
    if (!btn) return;
    const oid = btn.dataset.delOrder;
    const card = btn.closest(".list-item");
    if (card) card.style.display = "none";
    api.undoToast(
      "Refinery order cleared",
      () => fetch(`/api/refinery/${encodeURIComponent(oid)}`, { method: "DELETE", keepalive: true }),
      () => { if (card) card.style.display = ""; }
    );
  });

  // Initial renders
  renderPlaces();
  renderOreListAndTags();
  renderWhereItSpawns();
  initHalo();
  calcBreak();
  container._localState = localState;
  container._renderPlaces = renderPlaces;
  container._renderOreListAndTags = renderOreListAndTags;
  container._selectSpawnOre = (oreName) => {
    const low = String(oreName || "").toLowerCase();
    // Switch to scanner subtab where "Where It Spawns" lives
    container.querySelector('[data-mn-sub="scanner"]')?.click();
    const sel = container.querySelector("#mn-find-ore");
    if (!sel || !low) return;
    const opt = Array.from(sel.options).find((o) => o.textContent.toLowerCase().includes(low) || o.value.toLowerCase().includes(low));
    if (opt) {
      sel.value = opt.value;
      sel.dispatchEvent(new Event("change"));
    }
  };
}

export function updateMining(container, state) {
  // Update live OCR, Auto-Location & Overlay status banner
  const mo = state.mining_overlay || {};
  const rd = mo.reading || {};
  const cfg = mo.ocr_settings || {};
  const det = mo.detected_location || {};
  const ls = container._localState;

  if (ls) {
    ls.readSignature = !!cfg.readSignature;
    ls.scanChime = !!cfg.scanChime;
    ls.autoFollowLocation = cfg.autoFollowLocation !== false;
    ls.overlayRunning = !!mo.overlay_running;

    // Auto-sync System & Place dropdowns when telemetry detects a new location
    if (ls.autoFollowLocation && cfg.system && cfg.place && (cfg.system !== ls.system || cfg.place !== ls.place)) {
      ls.system = cfg.system;
      ls.place = cfg.place;
      const sysSel = container.querySelector("#mn-system");
      if (sysSel) sysSel.value = ls.system;
      container._renderPlaces?.();
      container._renderOreListAndTags?.();
    }
  }

  const autoLocBtn = container.querySelector("#mn-btn-autoloc");
  if (autoLocBtn) {
    const locSuffix = cfg.autoFollowLocation !== false && det.place_name ? ` (${det.place_name})` : "";
    autoLocBtn.textContent = cfg.autoFollowLocation !== false ? `AUTO-LOC: ON${locSuffix}` : "AUTO-LOC: OFF";
    autoLocBtn.className = `btn btn-sm ${cfg.autoFollowLocation !== false ? "btn-ok" : ""}`;
  }

  const ocrBtn = container.querySelector("#mn-btn-ocr");
  if (ocrBtn) {
    ocrBtn.textContent = cfg.readSignature ? "AUTO-READ ROCK: ON" : "AUTO-READ ROCK: OFF";
    ocrBtn.className = `btn btn-sm ${cfg.readSignature ? "btn-ok" : ""}`;
  }
  const refOcrBtn = container.querySelector("#mn-btn-ref-ocr");
  if (refOcrBtn) {
    refOcrBtn.textContent = cfg.readRefinery ? "REFINERY OCR: ON" : "REFINERY OCR: OFF";
    refOcrBtn.className = `btn btn-sm ${cfg.readRefinery ? "btn-ok" : ""}`;
    if (!refOcrBtn.dataset.wired) {
      refOcrBtn.dataset.wired = "1";
      refOcrBtn.addEventListener("click", async () => {
        const next = !refOcrBtn.classList.contains("btn-ok");
        await fetch("/api/mining/ocr-settings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ updates: { readRefinery: next } }),
        });
      });
    }
  }

  // T2-B: Update Live Rock Composition, Break Verdict & Ship Hold card
  const rs = mo.rock_scan || {};
  const rvEl = container.querySelector("#mn-rock-verdict");
  const stEl = container.querySelector("#mn-rock-stats");
  const cpEl = container.querySelector("#mn-rock-comp");
  const hdEl = container.querySelector("#mn-hold-bar");
  const hoEl = container.querySelector("#mn-hold-ores");
  if (rvEl && rs.verdict) {
    const thrTxt = rs.verdict.throttle_pct ? ` • ${rs.verdict.throttle_pct}% THR` : "";
    rvEl.textContent = `${rs.verdict.label || "WAITING FOR SCAN"}${thrTxt}`;
    rvEl.className = `badge ${rs.verdict.tone === "ok" ? "badge-live" : rs.verdict.tone === "danger" ? "badge-off" : "badge-demo"}`;
  }
  if (stEl) {
    stEl.textContent = rs.mass > 0
      ? `Mass: ${rs.mass.toLocaleString()} • Resist: ${rs.resistance}% • Instab: ${rs.instability}`
      : "Mass: — • Resist: — • Instability: — (only scans while Star Citizen is focused)";
  }
  if (cpEl) {
    const escM = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const rows = rs.composition || [];
    cpEl.innerHTML = rows.length
      ? rows.map((r) => `<div class="kv-row"><span>${escM(r.ore)} <span class="muted">(Q: ${escM(r.quality || "—")})</span></span><span class="mono">${Number(r.pct) || 0}% • ${Number(r.scu) || 0} SCU</span></div>`).join("")
      : "";
  }
  if (hdEl) {
    if (rs.hold_cap_scu) {
      const used = Number(rs.hold_used_scu ?? 0);
      const cap = Number(rs.hold_cap_scu);
      const free = rs.hold_free_scu !== undefined && rs.hold_free_scu !== null ? Number(rs.hold_free_scu) : Math.max(0, cap - used);
      hdEl.textContent = `Hold: ${used} / ${cap} SCU • Room Left: ${free.toFixed(1)} SCU (${Math.round((used / cap) * 100)}%)`;
    } else {
      hdEl.textContent = "Hold: —";
    }
  }
  if (hoEl) {
    const escM = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
    const ho = rs.hold_ores || [];
    hoEl.textContent = ho.length ? `In Hold: ${ho.map((x) => `${x.ore} ${x.pct}%`).join(" • ")}` : "";
  }
  const chimeBtn = container.querySelector("#mn-btn-chime");
  if (chimeBtn) {
    chimeBtn.textContent = cfg.scanChime ? "CHIME: ON" : "CHIME: OFF";
    chimeBtn.className = `btn btn-sm ${cfg.scanChime ? "btn-ok" : ""}`;
  }
  const ovBtn = container.querySelector("#mn-btn-overlay");
  if (ovBtn) {
    ovBtn.textContent = mo.overlay_running ? "STOP IN-GAME OVERLAY" : "LAUNCH IN-GAME OVERLAY";
    ovBtn.className = `btn btn-sm ${mo.overlay_running ? "btn-danger" : "btn-ok"}`;
  }

  const pill = container.querySelector("#mn-ocr-pill");
  if (pill) {
    if (!cfg.readSignature) {
      pill.textContent = "OCR OFF";
      pill.className = "badge badge-demo";
    } else if (rd.status === "match" && rd.text) {
      pill.textContent = `SCANNED: ${rd.text} (${rd.detail})`;
      pill.className = "badge badge-live";
    } else if (rd.status === "error") {
      pill.textContent = `OCR: ${rd.error || "ERROR"}`;
      pill.className = "badge badge-off";
    } else {
      pill.textContent = "OCR WATCHING...";
      pill.className = "badge badge-live";
    }
  }

  // T1-A Mining Link: surface minable materials from Blueprints Hunting list as TARGETS chips
  const huntWrap = container.querySelector("#mn-hunt-targets");
  if (huntWrap) {
    const bpUser = state.blueprints_user || window._cbBlueprintsUser || {};
    const bpDb = window._cbBlueprintsDb || {};
    const huntingSet = new Set(bpUser.hunting || []);
    const needed = new Set();
    for (const bp of bpDb.blueprints || []) {
      if (!huntingSet.has(bp.id)) continue;
      const gath = new Set((bpUser.gathered && bpUser.gathered[bp.id]) || []);
      for (const m of bp.materials || []) {
        if (m.minable && !gath.has(m.name)) needed.add(m.name);
      }
    }
    const sig = Array.from(needed).sort().join(",");
    if (container._lastHuntTargetsSig !== sig) {
      container._lastHuntTargetsSig = sig;
      if (needed.size) {
        const escM = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
        huntWrap.classList.remove("hidden");
        huntWrap.innerHTML = `<span class="kv-label" style="align-self:center; margin-right:2px;">🎯 TARGETS:</span>` +
          Array.from(needed)
            .map((name) => `<button class="mini-btn active" data-hunt-ore="${escM(name)}" style="font-size:0.72rem;">⛏ ${escM(name)}</button>`)
            .join("");
        huntWrap.querySelectorAll("[data-hunt-ore]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const targetName = (btn.dataset.huntOre || "").toLowerCase();
            const sel = container.querySelector("#mn-find-ore");
            if (!sel) return;
            const matchOpt = Array.from(sel.options).find((o) => o.textContent.toLowerCase().includes(targetName) || o.value.toLowerCase().includes(targetName));
            if (matchOpt) {
              sel.value = matchOpt.value;
              sel.dispatchEvent(new Event("change"));
            }
          });
        });
      } else {
        huntWrap.classList.add("hidden");
        huntWrap.innerHTML = "";
      }
    }
  }

  // Update Refinery countdowns (P1-5: Edit + READY until Clear + sub-tab badge)
  const orders = state.refinery_orders || [];
  container._lastOrders = orders;
  const readyCnt = orders.filter((o) => Number(o.ready_at || 0) <= Date.now() / 1000).length;
  const toolsSubBtn = container.querySelector('[data-mn-sub="tools"]');
  if (toolsSubBtn) {
    toolsSubBtn.textContent = readyCnt > 0 ? `BREAK SOLVER & REFINERY (${readyCnt} READY)` : "BREAK SOLVER & REFINERY";
  }
  const countEl = container.querySelector("#ref-count");
  const listEl = container.querySelector("#ref-list");
  if (!listEl || !countEl) return;

  countEl.textContent = readyCnt > 0 ? `${orders.length} active • ${readyCnt} READY` : `${orders.length} active`;
  const refSig = `${Math.floor(Date.now() / 1000)}|${JSON.stringify(orders.map((o) => [o.id, o.ready_at, o.station, o.ore_summary, o.notes, o.scu]))}`;
  if (container._lastRefSig === refSig) return;
  container._lastRefSig = refSig;
  if (!orders.length) {
    listEl.innerHTML = `<div class="muted" style="font-size:0.8rem;">No refinery orders tracked yet. Add one above to track completion timers.</div>`;
    return;
  }

  const escRef = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  listEl.innerHTML = orders
    .map((o) => {
      const ready = o.ready_at <= Date.now() / 1000;
      return `
        <div class="list-item ${ready ? "card-ready" : ""}">
          <div class="kv-row">
            <div>
              <strong>${escRef(o.station)} • ${Number(o.scu) || 0} SCU</strong>
              ${ready ? `<span class="badge badge-live" style="margin-left:6px;">✓ READY</span>` : ""}
            </div>
            <div class="row" style="gap:4px;">
              <button class="mini-btn" data-edit-order="${escRef(o.id)}" title="Edit order">✎</button>
              <button class="btn btn-sm ${ready ? "btn-ok" : "btn-danger"}" data-del-order="${escRef(o.id)}">${ready ? "CLEAR" : "✕"}</button>
            </div>
          </div>
          <div class="muted" style="font-size:0.75rem;">${escRef(o.ore_summary)} (${escRef(o.method)})</div>
          ${o.notes ? `<div class="muted" style="font-size:0.72rem; margin-top:2px;">📝 ${escRef(o.notes)}</div>` : ""}
          <div class="mono" style="margin-top:4px; color:${ready ? "var(--ok)" : "var(--accent)"}; font-weight:700;">
            ${ready ? "READY TO COLLECT" : fmtCountdown(o.ready_at)}
          </div>
        </div>
      `;
    })
    .join("");
}
