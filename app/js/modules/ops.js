/**
 * OPS & TRADE Module:
 *  - Live Session aUEC & aUEC/hr Tracker + Cargo / Trade Profit Logger
 *  - Quantum Route & Jump Estimator (Stanton & Pyro)
 *  - Waypoints, Mining Spots & Squad / Medical Roster Notes
 */

// Approximate 2D orbital coordinates in Mkm for Stanton & Pyro QT distance estimation
const QT_LOCATIONS = {
  // Stanton
  "Stanton: Hurston (Lorville)": { sys: "Stanton", x: 12.8, y: 0.0 },
  "Stanton: Crusader (Orison)": { sys: "Stanton", x: -18.9, y: -2.6 },
  "Stanton: ArcCorp (Area18)": { sys: "Stanton", x: 18.6, y: -22.1 },
  "Stanton: microTech (New Babbage)": { sys: "Stanton", x: 22.5, y: 37.1 },
  "Stanton: CRU-L1 Ambitious Dream": { sys: "Stanton", x: -17.0, y: -2.4 },
  "Stanton: HUR-L1 Green Glade": { sys: "Stanton", x: 11.5, y: 0.0 },
  "Stanton: ARC-L1 Wide Forest": { sys: "Stanton", x: 16.7, y: -19.9 },
  "Stanton: MIC-L1 Shallow Frontier": { sys: "Stanton", x: 20.2, y: 33.4 },
  "Stanton: Pyro Jump Point": { sys: "Stanton", x: -34.2, y: -18.5 },
  // Pyro
  "Pyro: Pyro I": { sys: "Pyro", x: 14.5, y: 4.0 },
  "Pyro: Monox (Pyro II)": { sys: "Pyro", x: -24.0, y: 12.5 },
  "Pyro: Bloom (Pyro III)": { sys: "Pyro", x: 35.0, y: -18.0 },
  "Pyro: Pyro IV": { sys: "Pyro", x: -48.0, y: -32.0 },
  "Pyro: Pyro V": { sys: "Pyro", x: 64.0, y: 42.0 },
  "Pyro: Terminus / Ruin Station": { sys: "Pyro", x: -82.0, y: 58.0 },
  "Pyro: Checkmate Station": { sys: "Pyro", x: -21.0, y: 11.0 },
  "Pyro: Orbituary Station": { sys: "Pyro", x: 32.0, y: -16.0 },
  "Pyro: Stanton Jump Point": { sys: "Pyro", x: 52.0, y: -44.0 },
};

// Speed in Mkm/sec (approx SC 4.x live QT speeds)
const QT_DRIVES = [
  { id: "s1_fast", label: "S1 Military / Fast (VK-00 • ~0.24 Mkm/s)", speed: 0.24 },
  { id: "s1_bal", label: "S1 Civilian / Balanced (Atlas • ~0.16 Mkm/s)", speed: 0.16 },
  { id: "s2_fast", label: "S2 Military (XL-1 • ~0.26 Mkm/s)", speed: 0.26 },
  { id: "s2_bal", label: "S2 Balanced (Hemera • ~0.19 Mkm/s)", speed: 0.19 },
  { id: "s3_cap", label: "S3 Capital / Heavy (TS-2 • ~0.28 Mkm/s)", speed: 0.28 },
];

function fmtTime(sec) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m > 0 ? `${m}m ${String(r).padStart(2, "0")}s` : `${r}s`;
}

function fmtAuec(n) {
  const v = Number(n) || 0;
  return `${v >= 0 ? "" : "-"}${Math.abs(Math.round(v)).toLocaleString()} aUEC`;
}

function fmtDist(meters) {
  const m = Math.abs(Number(meters) || 0);
  if (m >= 1_000_000_000) return `${(m / 1_000_000_000).toFixed(2)} Mkm`;
  if (m >= 1000) return `${(m / 1000).toFixed(2)} km`;
  return `${Math.round(m)} m`;
}

export function mountOps(container, api) {
  const locOptions = Object.keys(QT_LOCATIONS)
    .map((k) => `<option value="${k}">${k}</option>`)
    .join("");
  const driveOptions = QT_DRIVES.map((d) => `<option value="${d.speed}">${d.label}</option>`).join("");

  container.innerHTML = `
    <div class="col" style="gap:10px;">
      <!-- Top Row: Live Session aUEC + Quantum Route Estimator -->
      <div class="grid-2" style="gap:10px;">
        <!-- Live Session aUEC Tracker -->
        <div class="panel">
          <div class="panel-head">
            <span class="panel-title">Live Session aUEC Tracker</span>
            <button class="mini-btn" id="ops-reset-session">RESET SESSION</button>
          </div>
          <div class="grid-3" style="gap:8px; margin-top:4px;">
            <div class="list-item" style="padding:8px 10px;">
              <div class="kv-label">CURRENT WALLET</div>
              <div class="mono" id="ops-wallet-cur" style="font-size:1.05rem; font-weight:800; color:var(--accent);">—</div>
            </div>
            <div class="list-item contract" style="padding:8px 10px;">
              <div class="kv-label">SESSION NET</div>
              <div class="mono" id="ops-wallet-net" style="font-size:1.05rem; font-weight:800; color:var(--ok);">+0 aUEC</div>
            </div>
            <div class="list-item ship" style="padding:8px 10px;">
              <div class="kv-label">EST. RATE / HR</div>
              <div class="mono" id="ops-wallet-rate" style="font-size:1.05rem; font-weight:800;">0 aUEC/hr</div>
            </div>
          </div>
          <div class="muted" style="font-size:0.74rem; margin-top:6px;">
            Automatically tracks your live wallet balance from Star Citizen telemetry while you play.
          </div>
        </div>

        <!-- Quantum Route & Jump Calculator -->
        <div class="panel">
          <div class="panel-head">
            <span class="panel-title">Quantum Route &amp; Jump Estimator</span>
            <span class="panel-sub">STANTON &amp; PYRO</span>
          </div>
          <div class="grid-2" style="gap:8px;">
            <div>
              <div class="kv-label">From</div>
              <select class="select" id="qt-from">${locOptions}</select>
            </div>
            <div>
              <div class="kv-label">To</div>
              <select class="select" id="qt-to">${locOptions}</select>
            </div>
          </div>
          <div class="row" style="gap:8px; margin-top:6px; align-items:flex-end;">
            <div style="flex:1;">
              <div class="kv-label">Quantum Drive Class</div>
              <select class="select" id="qt-drive">${driveOptions}</select>
            </div>
            <div class="verdict-pill verdict-ok" id="qt-result" style="min-width:170px;">0.0 Mkm • 0s</div>
          </div>
        </div>
      </div>

      <!-- Bottom Row: Cargo / Trade Profit Logger + Waypoints & Squad Roster -->
      <div class="grid-2" style="gap:10px;">
        <!-- Cargo / Trade Profit Log -->
        <div class="panel">
          <div class="panel-head">
            <span class="panel-title">Cargo &amp; Trade Profit Logger</span>
            <span class="panel-sub" id="ops-cargo-total">Total: 0 aUEC</span>
          </div>
          <div class="grid-2" style="gap:6px;">
            <input class="input" id="cg-comm" placeholder="Commodity (e.g. Gold, RMC, Beryl)" />
            <input class="input" id="cg-route" placeholder="Route (e.g. SMO-18 → Orison)" />
          </div>
          <div class="row" style="gap:6px; margin-top:6px; align-items:flex-end;">
            <div style="flex:1;">
              <div class="kv-label">SCU</div>
              <input class="input" id="cg-scu" type="number" step="1" value="64" />
            </div>
            <div style="flex:1;">
              <div class="kv-label">Buy / SCU</div>
              <input class="input" id="cg-buy" type="number" step="1" value="5800" />
            </div>
            <div style="flex:1;">
              <div class="kv-label">Sell / SCU</div>
              <input class="input" id="cg-sell" type="number" step="1" value="7400" />
            </div>
            <button class="btn btn-ok" id="cg-add-btn">+ LOG RUN</button>
          </div>
          <div class="mono muted" id="cg-preview" style="font-size:0.75rem; margin-top:4px;"></div>
          <div class="scroll-list" id="ops-cargo-list" style="max-height:240px; margin-top:6px;"></div>
        </div>

        <!-- Live X/Y/Z GPS Navigator, Mining Spots & Squad Roster -->
        <div class="panel">
          <div class="panel-head">
            <span class="panel-title">Live X/Y/Z GPS Navigator &amp; Spots</span>
            <div class="row" style="gap:6px; align-items:center;">
              <span class="badge badge-demo" id="gps-status-badge">REQUIRES r_DisplayInfo 2+</span>
              <button class="mini-btn" id="gps-enable-ocr">ENABLE LIVE OCR</button>
            </div>
          </div>

          <div class="list-item ship" id="gps-req-notice" style="padding:7px 10px; font-size:0.75rem;">
            <strong>Requires Display Info ON:</strong> In Star Citizen press <code>~</code> and enter <code>r_DisplayInfo 2</code> (or <code>3</code>) so Citizen Buddy can read your live <strong>Pos X / Y / Z</strong> in real time.
          </div>

          <!-- Active Guidance Arrow HUD (shown when navigating to a saved XYZ spot) -->
          <div id="gps-nav-box" class="hidden list-item contract" style="padding:10px 12px; background:rgba(8, 22, 34, 0.85);">
            <div class="kv-row" style="align-items:center; gap:12px;">
              <div style="display:flex; align-items:center; gap:12px;">
                <svg id="gps-arrow-svg" width="68" height="68" viewBox="0 0 68 68" style="flex-shrink:0;">
                  <circle cx="34" cy="34" r="30" fill="rgba(56,189,248,0.08)" stroke="var(--accent)" stroke-width="2" stroke-dasharray="4 3" />
                  <text x="34" y="11" text-anchor="middle" fill="var(--muted)" font-size="8" font-family="monospace">FWD</text>
                  <g id="gps-arrow-rot" transform="rotate(0 34 34)" style="transition: transform 0.25s ease-out;">
                    <polygon points="34,12 45,48 34,40 23,48" fill="var(--accent)" stroke="#ffffff" stroke-width="1.2" />
                  </g>
                </svg>
                <div>
                  <div class="kv-label">GUIDING TO</div>
                  <strong id="gps-nav-name" style="font-size:1rem; color:var(--accent);">—</strong>
                  <div class="mono" id="gps-nav-dist" style="font-size:1.15rem; font-weight:800; color:var(--ok);">—</div>
                  <div class="mono muted" id="gps-nav-meta" style="font-size:0.74rem;">—</div>
                </div>
              </div>
              <button class="btn btn-sm btn-danger" id="gps-stop-nav">STOP NAV</button>
            </div>
          </div>

          <div class="kv-row" style="margin-top:4px; gap:6px;">
            <span class="mono muted" id="gps-live-xyz" style="font-size:0.74rem;">Live Pos: Waiting for r_DisplayInfo 2+...</span>
            <button class="mini-btn" id="wp-use-loc">📍 CAPTURE LIVE X/Y/Z</button>
          </div>

          <div class="row" style="gap:6px; margin-top:4px;">
            <select class="select" id="wp-kind" style="width:125px;">
              <option value="mining">Mining Spot</option>
              <option value="waypoint">Waypoint</option>
              <option value="squad">Squadmate</option>
              <option value="medical">Medical / Rescue</option>
            </select>
            <input class="input" id="wp-title" placeholder="Spot Name / Callsign (e.g. Halo Quant Rock)" style="flex:1;" />
          </div>
          <div class="row" style="gap:6px; margin-top:6px;">
            <input class="input" id="wp-x" type="number" step="any" placeholder="X (m)" style="flex:1;" />
            <input class="input" id="wp-y" type="number" step="any" placeholder="Y (m)" style="flex:1;" />
            <input class="input" id="wp-z" type="number" step="any" placeholder="Z (m)" style="flex:1;" />
          </div>
          <div class="row" style="gap:6px; margin-top:6px;">
            <input class="input" id="wp-loc" placeholder="Zone / Moon" style="flex:1;" />
            <input class="input" id="wp-notes" placeholder="Notes (ore %, heading, ship...)" style="flex:1.2;" />
            <button class="btn btn-ok" id="wp-add-btn">+ SAVE</button>
          </div>
          <div class="scroll-list" id="ops-wp-list" style="max-height:210px; margin-top:6px;"></div>
        </div>
      </div>
    </div>
  `;

  // Default QT pair: Hurston -> Crusader
  const qtFrom = container.querySelector("#qt-from");
  const qtTo = container.querySelector("#qt-to");
  const qtDrive = container.querySelector("#qt-drive");
  if (qtTo && qtTo.options.length > 1) qtTo.selectedIndex = 1;

  const calcQt = () => {
    const a = QT_LOCATIONS[qtFrom.value];
    const b = QT_LOCATIONS[qtTo.value];
    const speed = Number(qtDrive.value) || 0.2;
    const resEl = container.querySelector("#qt-result");
    if (!a || !b || !resEl) return;
    if (a.sys !== b.sys) {
      resEl.textContent = "JUMP GATE REQUIRED (Stanton ↔ Pyro)";
      resEl.className = "verdict-pill verdict-warn";
      return;
    }
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    const secs = dist > 0 ? dist / speed + 14 : 0; // +14s spool/accel/decel overhead
    resEl.textContent = `${dist.toFixed(1)} Mkm • ~${fmtTime(secs)}`;
    resEl.className = "verdict-pill verdict-ok";
  };
  [qtFrom, qtTo, qtDrive].forEach((el) => el?.addEventListener("change", calcQt));
  calcQt();

  // Cargo live profit preview
  const updateCargoPreview = () => {
    const scu = Number(container.querySelector("#cg-scu")?.value || 0);
    const buy = Number(container.querySelector("#cg-buy")?.value || 0);
    const sell = Number(container.querySelector("#cg-sell")?.value || 0);
    const cost = scu * buy;
    const profit = scu * (sell - buy);
    const roi = cost > 0 ? ((profit / cost) * 100).toFixed(1) : "0.0";
    const el = container.querySelector("#cg-preview");
    if (el) {
      el.textContent = `Cost: ${fmtAuec(cost)} • Est. Profit: ${profit >= 0 ? "+" : ""}${fmtAuec(profit)} (${roi}% ROI)`;
    }
  };
  ["#cg-scu", "#cg-buy", "#cg-sell"].forEach((sel) => {
    container.querySelector(sel)?.addEventListener("input", updateCargoPreview);
  });
  updateCargoPreview();

  // Session aUEC & Live GPS tracking state
  container._sessionStartAuec = null;
  container._sessionStartTs = Date.now();
  container._lastLiveLoc = "";
  container._livePos = null; // { x, y, z, zone }
  container._prevPos = null;
  container._moveHeadingDeg = null;
  container._navTarget = null;
  container._waypoints = [];

  container.querySelector("#gps-enable-ocr")?.addEventListener("click", async () => {
    const res = await fetch("/api/server-stats/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: true }),
    }).then((r) => r.json());
    if (res.ok) {
      api.toast("Live r_DisplayInfo OCR enabled! Make sure r_DisplayInfo 2 or 3 is ON in Star Citizen.");
    }
  });

  container.querySelector("#gps-stop-nav")?.addEventListener("click", () => {
    container._navTarget = null;
    container.querySelector("#gps-nav-box")?.classList.add("hidden");
    api.toast("GPS Guidance stopped");
  });

  container.querySelector("#ops-reset-session")?.addEventListener("click", () => {
    container._sessionStartAuec = container._lastWallet ?? null;
    container._sessionStartTs = Date.now();
    api.toast("Session aUEC tracker reset!");
  });

  container.querySelector("#cg-add-btn")?.addEventListener("click", async () => {
    const commodity = container.querySelector("#cg-comm").value.trim() || "Cargo";
    const route = container.querySelector("#cg-route").value.trim();
    const scu = Number(container.querySelector("#cg-scu").value || 0);
    const buy_price = Number(container.querySelector("#cg-buy").value || 0);
    const sell_price = Number(container.querySelector("#cg-sell").value || 0);
    const res = await fetch("/api/cargo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ commodity, scu, buy_price, sell_price, route }),
    }).then((r) => r.json());
    if (res.ok) {
      container.querySelector("#cg-comm").value = "";
      container.querySelector("#cg-route").value = "";
      api.toast(`Logged ${commodity} (${res.run.profit >= 0 ? "+" : ""}${fmtAuec(res.run.profit)})`);
    }
  });

  container.querySelector("#wp-use-loc")?.addEventListener("click", () => {
    if (container._livePos) {
      container.querySelector("#wp-x").value = container._livePos.x;
      container.querySelector("#wp-y").value = container._livePos.y;
      container.querySelector("#wp-z").value = container._livePos.z;
      container.querySelector("#wp-loc").value = container._livePos.zone || container._lastLiveLoc || "";
      api.toast(`Captured live X/Y/Z (${container._livePos.x}, ${container._livePos.y}, ${container._livePos.z})`);
    } else if (container._lastLiveLoc) {
      container.querySelector("#wp-loc").value = container._lastLiveLoc;
      api.toast("Filled zone name — turn ON r_DisplayInfo 2+ & Live OCR to capture exact X/Y/Z!");
    } else {
      api.toast("Turn ON r_DisplayInfo 2+ in Star Citizen & click ENABLE LIVE OCR first");
    }
  });

  container.querySelector("#wp-add-btn")?.addEventListener("click", async () => {
    const title = container.querySelector("#wp-title").value.trim();
    if (!title) {
      api.toast("Enter a spot name or callsign first");
      return;
    }
    const kind = container.querySelector("#wp-kind").value;
    const location = container.querySelector("#wp-loc").value.trim();
    const notes = container.querySelector("#wp-notes").value.trim();
    const xRaw = container.querySelector("#wp-x").value.trim();
    const yRaw = container.querySelector("#wp-y").value.trim();
    const zRaw = container.querySelector("#wp-z").value.trim();
    const payload = { title, kind, location, notes, zone: location };
    if (xRaw !== "" && yRaw !== "" && zRaw !== "") {
      payload.x = Number(xRaw);
      payload.y = Number(yRaw);
      payload.z = Number(zRaw);
    }
    const res = await fetch("/api/waypoints", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then((r) => r.json());
    if (res.ok) {
      container.querySelector("#wp-title").value = "";
      container.querySelector("#wp-loc").value = "";
      container.querySelector("#wp-notes").value = "";
      container.querySelector("#wp-x").value = "";
      container.querySelector("#wp-y").value = "";
      container.querySelector("#wp-z").value = "";
      api.toast(`Saved "${title}"!`);
    }
  });

  container.addEventListener("click", async (e) => {
    const navBtn = e.target.closest("[data-nav-wp]");
    if (navBtn) {
      const wp = (container._waypoints || []).find((w) => w.id === navBtn.dataset.navWp);
      if (wp && typeof wp.x === "number") {
        container._navTarget = wp;
        container.querySelector("#gps-nav-box")?.classList.remove("hidden");
        container.querySelector("#gps-nav-name").textContent = wp.title;
        api.toast(`Navigating to "${wp.title}" — keep r_DisplayInfo 2+ ON!`);
      }
      return;
    }
    const delCg = e.target.closest("[data-del-cargo]");
    if (delCg) {
      await fetch(`/api/cargo/${encodeURIComponent(delCg.dataset.delCargo)}`, { method: "DELETE" });
      api.toast("Trade run removed");
      return;
    }
    const delWp = e.target.closest("[data-del-wp]");
    if (delWp) {
      if (container._navTarget && container._navTarget.id === delWp.dataset.delWp) {
        container._navTarget = null;
        container.querySelector("#gps-nav-box")?.classList.add("hidden");
      }
      await fetch(`/api/waypoints/${encodeURIComponent(delWp.dataset.delWp)}`, { method: "DELETE" });
      api.toast("Bookmark removed");
    }
  });
}

export function updateOps(container, state) {
  const t = state.telemetry || {};
  const c = t.character || {};
  container._lastLiveLoc = c.location || (state.log && state.log.last_zone) || "";

  // Live wallet & session aUEC/hr
  const wallet = Number(c.auec ?? 0);
  container._lastWallet = wallet;
  if (wallet > 0 && container._sessionStartAuec === null) {
    container._sessionStartAuec = wallet;
    container._sessionStartTs = Date.now();
  }
  const curEl = container.querySelector("#ops-wallet-cur");
  const netEl = container.querySelector("#ops-wallet-net");
  const rateEl = container.querySelector("#ops-wallet-rate");
  if (curEl) curEl.textContent = wallet > 0 ? fmtAuec(wallet) : "Waiting...";
  if (container._sessionStartAuec !== null) {
    const net = wallet - container._sessionStartAuec;
    const hrs = Math.max(1 / 60, (Date.now() - container._sessionStartTs) / 3600000);
    const perHr = net / hrs;
    if (netEl) {
      netEl.textContent = `${net >= 0 ? "+" : ""}${fmtAuec(net)}`;
      netEl.style.color = net >= 0 ? "var(--ok)" : "var(--danger)";
    }
    if (rateEl) rateEl.textContent = `${perHr >= 0 ? "+" : ""}${Math.round(perHr).toLocaleString()} /hr`;
  }

  // Cargo runs list
  const runs = state.cargo_runs || [];
  const cgSig = JSON.stringify(runs);
  if (container._lastCgSig !== cgSig) {
    container._lastCgSig = cgSig;
    const totalProfit = runs.reduce((acc, r) => acc + (Number(r.profit) || 0), 0);
    const totEl = container.querySelector("#ops-cargo-total");
    if (totEl) totEl.textContent = `Total Profit: ${totalProfit >= 0 ? "+" : ""}${fmtAuec(totalProfit)}`;
    const list = container.querySelector("#ops-cargo-list");
    if (list) {
      list.innerHTML = runs.length
        ? runs
            .map(
              (r) => `
              <div class="list-item ${r.profit >= 0 ? "contract" : "combat"}" style="padding:7px 10px;">
                <div class="kv-row">
                  <strong>${r.commodity} <span class="muted mono">(${r.scu} SCU)</span></strong>
                  <div class="row" style="gap:6px;">
                    <span class="mono" style="color:${r.profit >= 0 ? "var(--ok)" : "var(--danger)"}; font-weight:700;">
                      ${r.profit >= 0 ? "+" : ""}${fmtAuec(r.profit)}
                    </span>
                    <button class="mini-btn" data-del-cargo="${r.id}">✕</button>
                  </div>
                </div>
                ${r.route ? `<div class="muted" style="font-size:0.74rem;">${r.route}</div>` : ""}
              </div>`
            )
            .join("")
        : `<div class="muted" style="font-size:0.8rem;">No trade runs logged yet.</div>`;
    }
  }

  // Live X/Y/Z GPS readout from r_DisplayInfo OCR
  const ss = state.server_stats || {};
  const sm = ss.metrics || {};
  const hasPos = typeof sm.pos_x === "number" && typeof sm.pos_y === "number" && typeof sm.pos_z === "number";
  const gpsBadge = container.querySelector("#gps-status-badge");
  const gpsNotice = container.querySelector("#gps-req-notice");
  const gpsLiveEl = container.querySelector("#gps-live-xyz");
  const gpsOcrBtn = container.querySelector("#gps-enable-ocr");

  if (gpsOcrBtn) gpsOcrBtn.classList.toggle("hidden", !!ss.enabled);
  if (hasPos) {
    const nextPos = { x: sm.pos_x, y: sm.pos_y, z: sm.pos_z, zone: sm.pos_zone || sm.location || "" };
    if (container._livePos) {
      const mx = nextPos.x - container._livePos.x;
      const my = nextPos.y - container._livePos.y;
      if (Math.hypot(mx, my) >= 15) {
        container._prevPos = container._livePos;
        container._moveHeadingDeg = (Math.atan2(mx, my) * 180 / Math.PI + 360) % 360;
      }
    }
    container._livePos = nextPos;
    if (gpsBadge) {
      gpsBadge.textContent = "GPS LOCKED (r_DisplayInfo)";
      gpsBadge.className = "badge badge-live";
    }
    if (gpsNotice) gpsNotice.classList.add("hidden");
    if (gpsLiveEl) {
      gpsLiveEl.textContent = `Live Pos: X ${Math.round(nextPos.x).toLocaleString()} • Y ${Math.round(nextPos.y).toLocaleString()} • Z ${Math.round(nextPos.z).toLocaleString()} m${nextPos.zone ? ` (${nextPos.zone})` : ""}`;
    }
  } else {
    if (gpsBadge) {
      gpsBadge.textContent = ss.enabled ? "WAITING FOR r_DisplayInfo 2+" : "REQUIRES r_DisplayInfo 2+";
      gpsBadge.className = "badge badge-demo";
    }
    if (gpsNotice) gpsNotice.classList.remove("hidden");
    if (gpsLiveEl) {
      gpsLiveEl.textContent = ss.enabled
        ? "Live OCR ON — waiting for Pos: X Y Z in Star Citizen (r_DisplayInfo 2 or 3)"
        : "Live Pos: Click ENABLE LIVE OCR and turn on r_DisplayInfo 2 in Star Citizen";
    }
  }

  // Update Live Rotating Guidance Arrow if navigating
  if (container._navTarget) {
    const tgt = container._navTarget;
    const distEl = container.querySelector("#gps-nav-dist");
    const metaEl = container.querySelector("#gps-nav-meta");
    const arrowRot = container.querySelector("#gps-arrow-rot");
    if (container._livePos) {
      const dx = tgt.x - container._livePos.x;
      const dy = tgt.y - container._livePos.y;
      const dz = tgt.z - container._livePos.z;
      const dist3d = Math.hypot(dx, dy, dz);
      const targetBearing = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
      const hasFlightVec = container._moveHeadingDeg !== null;
      const arrowDeg = hasFlightVec
        ? (targetBearing - container._moveHeadingDeg + 360) % 360
        : targetBearing;
      if (arrowRot) arrowRot.setAttribute("transform", `rotate(${Math.round(arrowDeg)} 34 34)`);
      const vertTxt = Math.abs(dz) < 35 ? "● LEVEL" : dz > 0 ? `▲ CLIMB +${fmtDist(dz)}` : `▼ DESCEND -${fmtDist(dz)}`;
      if (distEl) {
        distEl.textContent = dist3d < 150 ? `★ ARRIVED (${Math.round(dist3d)} m)` : `${fmtDist(dist3d)}  •  ${vertTxt}`;
      }
      if (metaEl) {
        metaEl.textContent = hasFlightVec
          ? `HDG ${Math.round(targetBearing)}° • Arrow relative to your flight path`
          : `HDG ${Math.round(targetBearing)}° • Fly forward >15m to lock relative arrow`;
      }
    } else {
      if (distEl) distEl.textContent = "WAITING FOR r_DisplayInfo 2+";
      if (metaEl) metaEl.textContent = `Target: X ${Math.round(tgt.x)} • Y ${Math.round(tgt.y)} • Z ${Math.round(tgt.z)}`;
    }
  }

  // Waypoints & Squad Roster list
  const wps = state.waypoints || [];
  container._waypoints = wps;
  const wpSig = JSON.stringify(wps);
  if (container._lastWpSig !== wpSig) {
    container._lastWpSig = wpSig;
    const list = container.querySelector("#ops-wp-list");
    const kindTag = { waypoint: "📍 WAYPOINT", mining: "⛏ MINING", squad: "👥 SQUAD", medical: "✚ MEDICAL" };
    if (list) {
      list.innerHTML = wps.length
        ? wps
            .map((w) => {
              const hasXYZ = typeof w.x === "number" && typeof w.y === "number" && typeof w.z === "number";
              return `
              <div class="list-item ${w.kind === "medical" ? "combat" : w.kind === "mining" ? "ship" : ""}" style="padding:7px 10px;">
                <div class="kv-row">
                  <div>
                    <span class="badge badge-demo" style="font-size:0.65rem; margin-right:6px;">${kindTag[w.kind] || "NOTE"}</span>
                    <strong>${w.title}</strong>
                  </div>
                  <div class="row" style="gap:5px;">
                    ${hasXYZ ? `<button class="mini-btn" style="color:var(--ok); border-color:var(--ok);" data-nav-wp="${w.id}">🧭 NAVIGATE</button>` : ""}
                    <button class="mini-btn" data-del-wp="${w.id}">✕</button>
                  </div>
                </div>
                ${w.location ? `<div class="mono" style="font-size:0.74rem; color:var(--accent); margin-top:2px;">${w.location}</div>` : ""}
                ${hasXYZ ? `<div class="mono muted" style="font-size:0.7rem;">XYZ: ${Math.round(w.x).toLocaleString()}, ${Math.round(w.y).toLocaleString()}, ${Math.round(w.z).toLocaleString()} m</div>` : ""}
                ${w.notes ? `<div class="muted" style="font-size:0.75rem; margin-top:2px;">${w.notes}</div>` : ""}
              </div>`;
            })
            .join("")
        : `<div class="muted" style="font-size:0.8rem;">Turn ON <code>r_DisplayInfo 2</code> in Star Citizen, click <strong>CAPTURE LIVE X/Y/Z</strong> to save a spot, then hit <strong>🧭 NAVIGATE</strong> to guide yourself back with the live arrow!</div>`;
    }
  }
}
