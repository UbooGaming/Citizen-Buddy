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

        <!-- Waypoints, Mining Spots & Squad / Medical Notes -->
        <div class="panel">
          <div class="panel-head">
            <span class="panel-title">Waypoints, Mining Spots &amp; Squad Roster</span>
            <button class="mini-btn" id="wp-use-loc">📍 USE LIVE LOCATION</button>
          </div>
          <div class="row" style="gap:6px;">
            <select class="select" id="wp-kind" style="width:130px;">
              <option value="waypoint">Waypoint</option>
              <option value="mining">Mining Spot</option>
              <option value="squad">Squadmate</option>
              <option value="medical">Medical / Rescue</option>
            </select>
            <input class="input" id="wp-title" placeholder="Name / Callsign (e.g. Halo Quant Spot, Wingman)" style="flex:1;" />
          </div>
          <div class="row" style="gap:6px; margin-top:6px;">
            <input class="input" id="wp-loc" placeholder="Location / Coords / Ship" style="flex:1;" />
            <input class="input" id="wp-notes" placeholder="Notes (heading, ore %, role...)" style="flex:1.2;" />
            <button class="btn btn-ok" id="wp-add-btn">+ SAVE</button>
          </div>
          <div class="scroll-list" id="ops-wp-list" style="max-height:240px; margin-top:6px;"></div>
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

  // Session aUEC tracking state
  container._sessionStartAuec = null;
  container._sessionStartTs = Date.now();
  container._lastLiveLoc = "";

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
    if (container._lastLiveLoc) {
      container.querySelector("#wp-loc").value = container._lastLiveLoc;
      api.toast(`Filled location: ${container._lastLiveLoc}`);
    } else {
      api.toast("No live location detected yet");
    }
  });

  container.querySelector("#wp-add-btn")?.addEventListener("click", async () => {
    const title = container.querySelector("#wp-title").value.trim();
    if (!title) {
      api.toast("Enter a name or callsign first");
      return;
    }
    const kind = container.querySelector("#wp-kind").value;
    const location = container.querySelector("#wp-loc").value.trim();
    const notes = container.querySelector("#wp-notes").value.trim();
    const res = await fetch("/api/waypoints", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, kind, location, notes }),
    }).then((r) => r.json());
    if (res.ok) {
      container.querySelector("#wp-title").value = "";
      container.querySelector("#wp-loc").value = "";
      container.querySelector("#wp-notes").value = "";
      api.toast(`Saved "${title}"!`);
    }
  });

  container.addEventListener("click", async (e) => {
    const delCg = e.target.closest("[data-del-cargo]");
    if (delCg) {
      await fetch(`/api/cargo/${encodeURIComponent(delCg.dataset.delCargo)}`, { method: "DELETE" });
      api.toast("Trade run removed");
      return;
    }
    const delWp = e.target.closest("[data-del-wp]");
    if (delWp) {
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

  // Waypoints & Squad Roster list
  const wps = state.waypoints || [];
  const wpSig = JSON.stringify(wps);
  if (container._lastWpSig !== wpSig) {
    container._lastWpSig = wpSig;
    const list = container.querySelector("#ops-wp-list");
    const kindTag = { waypoint: "📍 WAYPOINT", mining: "⛏ MINING", squad: "👥 SQUAD", medical: "✚ MEDICAL" };
    if (list) {
      list.innerHTML = wps.length
        ? wps
            .map(
              (w) => `
              <div class="list-item ${w.kind === "medical" ? "combat" : w.kind === "mining" ? "ship" : ""}" style="padding:7px 10px;">
                <div class="kv-row">
                  <div>
                    <span class="badge badge-demo" style="font-size:0.65rem; margin-right:6px;">${kindTag[w.kind] || "NOTE"}</span>
                    <strong>${w.title}</strong>
                  </div>
                  <button class="mini-btn" data-del-wp="${w.id}">✕</button>
                </div>
                ${w.location ? `<div class="mono" style="font-size:0.74rem; color:var(--accent); margin-top:2px;">${w.location}</div>` : ""}
                ${w.notes ? `<div class="muted" style="font-size:0.75rem; margin-top:2px;">${w.notes}</div>` : ""}
              </div>`
            )
            .join("")
        : `<div class="muted" style="font-size:0.8rem;">Save bed-log spots, cave coords, mining hotspots, or squadmate callsigns here.</div>`;
    }
  }
}
