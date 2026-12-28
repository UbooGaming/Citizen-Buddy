/**
 * OPS & TRADE Module:
 *  - Live Session aUEC & aUEC/hr Tracker (from Star Citizen live telemetry)
 *  - Cargo & Trade Profit Logger with live Cost / Profit / ROI% calculator
 */

function escHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtAuec(n) {
  const v = Number(n) || 0;
  return `${v >= 0 ? "" : "-"}${Math.abs(Math.round(v)).toLocaleString()} aUEC`;
}

export function mountOps(container, api) {
  container.innerHTML = `
    <div class="col" style="gap:10px;">
      <!-- Live Session aUEC Tracker -->
      <div class="panel">
        <div class="panel-head">
          <span class="panel-title">Live Session aUEC Tracker</span>
          <button class="mini-btn" id="ops-reset-session">RESET SESSION</button>
        </div>
        <div class="grid-3" style="gap:10px; margin-top:4px;">
          <div class="list-item metric-tile">
            <div class="kv-label">CURRENT WALLET</div>
            <div class="metric-val metric-val-accent" id="ops-wallet-cur">—</div>
          </div>
          <div class="list-item contract metric-tile">
            <div class="kv-label">SESSION NET</div>
            <div class="metric-val metric-val-ok" id="ops-wallet-net">+0 aUEC</div>
          </div>
          <div class="list-item ship metric-tile">
            <div class="kv-label">EST. RATE / HR</div>
            <div class="metric-val" id="ops-wallet-rate">0 aUEC/hr</div>
          </div>
        </div>
        <div class="section-note" style="margin-top:6px;">
          Automatically tracks your live wallet balance from Star Citizen telemetry while you play. Session history is saved locally and survives reloads.
        </div>
        <div class="row" style="gap:10px; flex-wrap:wrap; align-items:center; margin-top:8px;">
          <div class="row" style="gap:6px; align-items:center; flex-wrap:wrap;">
            <span class="kv-label" style="margin-right:2px;">COSTS:</span>
            <button class="btn btn-sm" id="ops-led-repair">LOG REPAIR</button>
            <button class="btn btn-sm" id="ops-led-refuel">LOG REFUEL</button>
          </div>
          <span style="width:1px; height:24px; background:var(--panel-border);" aria-hidden="true"></span>
          <div class="row" style="gap:6px; align-items:center; flex-wrap:wrap;">
            <span class="kv-label" style="margin-right:2px;">DISCORD BEACONS:</span>
            <button class="btn btn-sm" id="ops-beacon-lfg">POST LFG</button>
            <button class="btn btn-sm" id="ops-beacon-med">MEDICAL</button>
            <button class="btn btn-sm" id="ops-beacon-fuel">REFUEL</button>
          </div>
        </div>
        <div class="list-item ship hidden" id="ops-quick-composer" style="margin-top:8px; padding:10px;">
          <div class="kv-label" id="ops-qc-label" style="margin-bottom:6px;">Enter value</div>
          <div class="row" style="gap:8px; flex-wrap:wrap; align-items:center;">
            <input class="input" id="ops-qc-input" style="flex:1; min-width:180px;" />
            <button class="btn btn-ok" id="ops-qc-submit" style="min-height:44px; min-width:88px;">SAVE</button>
            <button class="btn" id="ops-qc-cancel" style="min-height:44px; min-width:44px;" title="Cancel">✕</button>
          </div>
        </div>
        <div class="scroll-list" id="ops-ledger-list" style="max-height:160px; margin-top:8px;"></div>
      </div>

      <!-- UEX Trade-Route Finder (T2-A) -->
      <div class="panel">
        <div class="panel-head" style="flex-wrap:wrap; gap:6px;">
          <span class="panel-title">📈 Find Trade Runs (UEX)</span>
          <div class="row" style="gap:6px; align-items:center;">
            <span class="badge badge-demo" id="uex-meta">Powered by UEX</span>
            <button class="mini-btn" id="uex-refresh-btn" title="Refresh live prices from UEX">🔄 REFRESH</button>
          </div>
        </div>
        <div class="row" style="gap:8px; flex-wrap:wrap; align-items:flex-end;">
          <div style="flex:1.2; min-width:160px;">
            <div class="kv-label">Buy From (Optional)</div>
            <input class="input" id="uex-from" placeholder="e.g. Hurston, SMO-18, Pyro..." />
          </div>
          <div style="flex:1.2; min-width:160px;">
            <div class="kv-label">Destination (Optional)</div>
            <input class="input" id="uex-to" placeholder="e.g. Area18, Orison, New Babbage..." />
          </div>
          <div style="width:96px;">
            <div class="kv-label">Cargo SCU</div>
            <input class="input" id="uex-scu" type="number" step="1" value="64" />
          </div>
          <div style="width:140px;">
            <div class="kv-label">Max Budget (aUEC)</div>
            <input class="input" id="uex-budget" type="number" step="1000" min="0" placeholder="No limit" />
          </div>
          <button class="btn" id="uex-use-loc" title="Start from my current live telemetry location">📍 MY LOCATION</button>
          <button class="btn btn-ok" id="uex-find-btn">🔍 FIND RUNS</button>
        </div>
        <div class="scroll-list" id="uex-routes-list" style="max-height:240px; margin-top:8px;">
          <div class="muted" style="font-size:0.8rem;">Tap <strong>🔍 FIND RUNS</strong> to fetch top commodity trade routes from UEX (cached locally for offline use). Tapping any route pre-fills <strong>+ LOG RUN</strong> below!</div>
        </div>
      </div>

      <!-- Cargo & Trade Profit Logger -->
      <div class="panel">
        <div class="panel-head">
          <span class="panel-title">Cargo &amp; Trade Profit Logger</span>
          <span class="panel-sub" id="ops-cargo-total">Total Profit: 0 aUEC</span>
        </div>
        <div class="grid-2" style="gap:8px;">
          <input class="input" id="cg-comm" placeholder="Commodity (e.g. Gold, RMC, Beryl, Quantanium)" />
          <input class="input" id="cg-route" placeholder="Route (e.g. SMO-18 → Orison)" />
        </div>
        <div class="row" style="gap:8px; margin-top:6px; align-items:flex-end;">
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
        <div class="mono muted" id="cg-preview" style="font-size:0.78rem; margin-top:6px;"></div>
        <div class="scroll-list" id="ops-cargo-list" style="max-height:300px; margin-top:8px;"></div>
      </div>
    </div>
  `;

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

  container._sessionStartAuec = null;
  container._sessionStartTs = Date.now();

  container.querySelector("#ops-reset-session")?.addEventListener("click", async () => {
    container._sessionStartAuec = container._lastWallet ?? null;
    container._sessionStartTs = Date.now();
    await fetch("/api/ops/ledger/reset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ start_wallet: container._lastWallet }),
    }).catch(() => {});
    api.toast("New session started — ledger reset");
  });
  const qcBox = container.querySelector("#ops-quick-composer");
  const qcLabel = container.querySelector("#ops-qc-label");
  const qcInput = container.querySelector("#ops-qc-input");
  const qcSubmit = container.querySelector("#ops-qc-submit");
  let qcMode = null;

  const closeComposer = () => {
    qcMode = null;
    qcBox?.classList.add("hidden");
    if (qcInput) qcInput.value = "";
  };
  const openComposer = (mode) => {
    qcMode = mode;
    if (!qcBox || !qcLabel || !qcInput || !qcSubmit) return;
    qcLabel.textContent = mode.label;
    qcInput.type = mode.inputType;
    qcInput.placeholder = mode.placeholder;
    qcInput.value = "";
    qcSubmit.textContent = mode.submitText;
    qcBox.classList.remove("hidden");
    qcInput.focus();
  };
  const submitComposer = async () => {
    if (!qcMode || !qcInput) return;
    const raw = qcInput.value.trim();
    const cur = qcMode;
    if (cur.category === "ledger") {
      const amount = -Math.abs(Number(raw) || 0);
      if (!amount) {
        api.toast("Enter a positive aUEC amount");
        return;
      }
      await fetch("/api/ops/ledger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: cur.kind, amount, note: cur.kind, wallet: container._lastWallet }),
      });
      api.toast(`Logged ${cur.kind}: ${fmtAuec(amount)}`);
      closeComposer();
    } else {
      const res = await fetch("/api/discord/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: cur.kind, title: cur.title, detail: raw }),
      }).then((r) => r.json()).catch(() => ({}));
      api.toast(res.ok ? `${cur.title} posted` : (res.error || "Could not post beacon"));
      if (res.ok) closeComposer();
    }
  };
  qcSubmit?.addEventListener("click", submitComposer);
  container.querySelector("#ops-qc-cancel")?.addEventListener("click", closeComposer);
  qcInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); submitComposer(); }
    else if (e.key === "Escape") { e.preventDefault(); closeComposer(); }
  });

  container.querySelector("#ops-led-repair")?.addEventListener("click", () =>
    openComposer({ category: "ledger", kind: "repair", label: "Repair cost (aUEC)", inputType: "number", placeholder: "e.g. 12500", submitText: "LOG" })
  );
  container.querySelector("#ops-led-refuel")?.addEventListener("click", () =>
    openComposer({ category: "ledger", kind: "refuel", label: "Refuel cost (aUEC)", inputType: "number", placeholder: "e.g. 4200", submitText: "LOG" })
  );
  container.querySelector("#ops-beacon-lfg")?.addEventListener("click", () =>
    openComposer({ category: "beacon", kind: "lfg", title: "LFG", label: "LFG details (manual post only — no live telemetry sent)", inputType: "text", placeholder: "e.g. Running HRTs around Crusader, need gunner", submitText: "POST" })
  );
  container.querySelector("#ops-beacon-med")?.addEventListener("click", () =>
    openComposer({ category: "beacon", kind: "medical", title: "Medical", label: "Medical Beacon details (manual post only — no live telemetry sent)", inputType: "text", placeholder: "e.g. Downed at Daymar cave, need revive", submitText: "POST" })
  );
  container.querySelector("#ops-beacon-fuel")?.addEventListener("click", () =>
    openComposer({ category: "beacon", kind: "refuel", title: "Refuel", label: "Refuel Beacon details (manual post only — no live telemetry sent)", inputType: "text", placeholder: "e.g. Out of QT fuel near HUR-L1", submitText: "POST" })
  );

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

  const loadUexRoutes = async (refresh = false) => {
    const fromLoc = (container.querySelector("#uex-from")?.value || "").trim();
    const toLoc = (container.querySelector("#uex-to")?.value || "").trim();
    const scu = Number(container.querySelector("#uex-scu")?.value || 64) || 64;
    const budgetRaw = Number(container.querySelector("#uex-budget")?.value || 0);
    const maxInv = Number.isFinite(budgetRaw) && budgetRaw > 0 ? budgetRaw : 0;
    const listEl = container.querySelector("#uex-routes-list");
    const metaEl = container.querySelector("#uex-meta");
    if (listEl) listEl.innerHTML = `<div class="muted" style="font-size:0.8rem;">Loading UEX commodity routes...</div>`;
    try {
      const qs = new URLSearchParams({
        from_loc: fromLoc,
        to_loc: toLoc,
        scu: String(scu),
        max_investment: String(maxInv),
        refresh: refresh ? "1" : "0",
      });
      const res = await fetch(`/api/uex/routes?${qs}`).then((r) => r.json());
      const routes = res.routes || [];
      container._uexRoutes = routes;
      if (metaEl) {
        const ageTxt = res.age_min >= 0 ? ` • ${res.age_min}m ago` : "";
        metaEl.textContent = `${res.source || "UEX"}${ageTxt}`;
      }
      if (listEl) {
        listEl.innerHTML = routes.length
          ? routes
              .map(
                (r, idx) => `
              <div class="list-item ship uex-route-card" data-uex-pick="${idx}" title="Tap to pre-fill Cargo Logger below">
                <div class="kv-row">
                  <strong>${escHtml(r.commodity)} <span class="muted mono">(+${r.profit_per_scu.toLocaleString()}/SCU)</span></strong>
                  <span class="mono" style="color:var(--ok); font-weight:800;">+${fmtAuec(r.total_profit)}</span>
                </div>
                <div class="muted" style="font-size:0.74rem; margin-top:2px;">
                  ${escHtml(r.buy_from)} (${r.buy_price.toLocaleString()}) → ${escHtml(r.sell_to)} (${r.sell_price.toLocaleString()}) • Investment: ${fmtAuec(r.investment || (r.buy_price * r.scu))} • Tap to pre-fill
                </div>
              </div>`
              )
              .join("")
          : `<div class="muted" style="font-size:0.8rem;">No profitable routes matched those filters. Try clearing location or increasing your budget.</div>`;
      }
    } catch (err) {
      if (listEl) listEl.innerHTML = `<div class="muted">Could not load UEX routes: ${escHtml(err.message)}</div>`;
    }
  };
  container.querySelector("#uex-find-btn")?.addEventListener("click", () => loadUexRoutes(false));
  container.querySelector("#uex-refresh-btn")?.addEventListener("click", () => loadUexRoutes(true));
  container.querySelector("#uex-use-loc")?.addEventListener("click", () => {
    const raw = (container._liveLocation || "").trim();
    if (!raw || raw === "—") {
      api.toast("No live telemetry location yet — connect Star Citizen or type a location.");
      return;
    }
    const cleaned = raw.replace(/\s*\([^)]*\)\s*/g, " ").replace(/Stanton|Pyro|Nyx/gi, "").split("•")[0].trim();
    const el = container.querySelector("#uex-from");
    if (el) el.value = cleaned || raw;
    loadUexRoutes(false);
  });
  ["#uex-from", "#uex-to", "#uex-budget"].forEach((sel) => {
    container.querySelector(sel)?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); loadUexRoutes(false); }
    });
  });

  container.addEventListener("click", async (e) => {
    const pickUex = e.target.closest("[data-uex-pick]");
    if (pickUex) {
      const r = (container._uexRoutes || [])[Number(pickUex.dataset.uexPick)];
      if (r) {
        container.querySelector("#cg-comm").value = r.commodity;
        container.querySelector("#cg-route").value = `${r.buy_from} → ${r.sell_to}`;
        container.querySelector("#cg-scu").value = r.scu;
        container.querySelector("#cg-buy").value = r.buy_price;
        container.querySelector("#cg-sell").value = r.sell_price;
        updateCargoPreview();
        api.toast(`Pre-filled ${r.commodity} (${r.scu} SCU) — tap + LOG RUN when complete!`);
      }
      return;
    }
    const delCg = e.target.closest("[data-del-cargo]");
    if (delCg) {
      const rid = delCg.dataset.delCargo;
      const card = delCg.closest(".list-item");
      if (card) card.style.display = "none";
      api.undoToast(
        "Trade run removed",
        () => fetch(`/api/cargo/${encodeURIComponent(rid)}`, { method: "DELETE", keepalive: true }),
        () => { if (card) card.style.display = ""; }
      );
    }
  });
}

export function updateOps(container, state) {
  const t = state.telemetry || {};
  const c = t.character || {};
  container._liveLocation = c.location || (state.log && state.log.last_zone) || "";
  const wallet = Number(c.auec ?? 0);
  container._lastWallet = wallet;
  const ledger = state.session_ledger || {};
  if (ledger.start_wallet != null) {
    container._sessionStartAuec = Number(ledger.start_wallet);
    container._sessionStartTs = (Number(ledger.started_at) || Date.now() / 1000) * 1000;
  }
  const ledList = container.querySelector("#ops-ledger-list");
  const ledSig = JSON.stringify(ledger.entries || []);
  if (ledList && container._lastLedSig !== ledSig) {
    container._lastLedSig = ledSig;
    ledList.innerHTML = (ledger.entries || []).length
      ? ledger.entries.slice(0, 12).map((e) => `<div class="list-item"><strong>${escHtml(e.kind)}</strong> ${fmtAuec(e.amount)}<div class="muted" style="font-size:0.74rem;">${escHtml(e.note || "")}</div></div>`).join("")
      : `<div class="muted" style="font-size:0.78rem;">No ledger entries yet.</div>`;
  }
  if (wallet > 0 && container._sessionStartAuec === null) {
    container._sessionStartAuec = wallet;
    container._sessionStartTs = Date.now();
  }
  const curEl = container.querySelector("#ops-wallet-cur");
  const netEl = container.querySelector("#ops-wallet-net");
  const rateEl = container.querySelector("#ops-wallet-rate");
  if (curEl) curEl.textContent = wallet > 0 ? fmtAuec(wallet) : "Waiting...";
  if (container._sessionStartAuec !== null && wallet > 0) {
    const net = wallet - container._sessionStartAuec;
    const hrs = Math.max(1 / 60, (Date.now() - container._sessionStartTs) / 3600000);
    const perHr = net / hrs;
    if (netEl) {
      netEl.textContent = `${net >= 0 ? "+" : ""}${fmtAuec(net)}`;
      netEl.style.color = net >= 0 ? "var(--ok)" : "var(--danger)";
    }
    if (rateEl) rateEl.textContent = `${perHr >= 0 ? "+" : ""}${Math.round(perHr).toLocaleString()} /hr`;
  } else if ((ledger.entries || []).length > 0) {
    const net = Number(ledger.net || 0);
    const perHr = Number(ledger.auec_per_hr || 0);
    if (netEl) {
      netEl.textContent = `${net >= 0 ? "+" : ""}${fmtAuec(net)}`;
      netEl.style.color = net >= 0 ? "var(--ok)" : "var(--danger)";
    }
    if (rateEl) rateEl.textContent = `${perHr >= 0 ? "+" : ""}${Math.round(perHr).toLocaleString()} /hr`;
  }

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
              <div class="list-item ${r.profit >= 0 ? "contract" : "combat"}" style="padding:8px 10px;">
                <div class="kv-row">
                  <strong>${escHtml(r.commodity)} <span class="muted mono">(${Number(r.scu) || 0} SCU)</span></strong>
                  <div class="row" style="gap:6px;">
                    <span class="mono" style="color:${r.profit >= 0 ? "var(--ok)" : "var(--danger)"}; font-weight:700;">
                      ${r.profit >= 0 ? "+" : ""}${fmtAuec(r.profit)}
                    </span>
                    <button class="mini-btn" data-del-cargo="${escHtml(r.id)}">✕</button>
                  </div>
                </div>
                ${r.route ? `<div class="muted" style="font-size:0.74rem;">${escHtml(r.route)}</div>` : ""}
              </div>`
            )
            .join("")
        : `<div class="muted" style="font-size:0.82rem;">No trade runs logged yet.</div>`;
    }
  }
}
