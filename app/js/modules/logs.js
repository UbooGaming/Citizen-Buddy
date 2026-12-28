/**
 * Live Kill Feed, Game.log Event Feed, Session Tracker & Active Contracts Module.
 */

function escHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtUptime(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

export function mountLogs(container, api) {
  container._api = api;
  container._hiddenContracts = new Set(JSON.parse(localStorage.getItem("cb_hidden_contracts") || "[]"));
  container.innerHTML = `
    <div class="grid-3">
      <!-- Column 1: Dedicated Live Kill & Ship Destruction Feed -->
      <div class="panel">
        <div class="panel-head">
          <span class="panel-title">Live Kill Feed</span>
          <div class="row" style="gap:4px;">
            <button class="mini-btn" data-kf-scope="all">ALL NEARBY</button>
            <button class="mini-btn" data-kf-scope="me">MY COMBAT</button>
          </div>
        </div>

        <div class="grid-3" style="gap:6px;">
          <div class="list-item" style="border-left-color:var(--ok); padding:6px 8px;">
            <div class="kv-label">Kills</div>
            <div class="kv-val" id="lg-kills">0</div>
          </div>
          <div class="list-item" style="border-left-color:var(--danger); padding:6px 8px;">
            <div class="kv-label">Deaths</div>
            <div class="kv-val" id="lg-deaths">0</div>
          </div>
          <div class="list-item" style="border-left-color:var(--warn); padding:6px 8px;">
            <div class="kv-label">Ships</div>
            <div class="kv-val" id="lg-vloss">0</div>
          </div>
        </div>

        <div class="scroll-list" id="kf-list" style="max-height:450px;"></div>
      </div>

      <!-- Column 2: Session Info & Live Game.log Event Feed -->
      <div class="panel">
        <div class="panel-head">
          <span class="panel-title">Live Game.log Feed</span>
          <span class="panel-sub" id="lg-channel">LIVE</span>
        </div>

        <div class="grid-2" style="gap:8px;">
          <div class="list-item" style="padding:6px 9px;">
            <div class="kv-label">Session Uptime</div>
            <div class="kv-val" id="lg-uptime">00:00:00</div>
          </div>
          <div class="list-item" style="padding:6px 9px;">
            <div class="kv-label">Shard</div>
            <div class="kv-val" id="lg-shard">—</div>
          </div>
        </div>

        <div class="row">
          <button class="btn btn-sm" data-filter="all">ALL</button>
          <button class="btn btn-sm" data-filter="combat">COMBAT</button>
          <button class="btn btn-sm" data-filter="ship">SHIPS</button>
          <button class="btn btn-sm" data-filter="contract">CONTRACTS</button>
        </div>

        <div class="scroll-list" id="lg-events" style="max-height:400px;"></div>
      </div>

      <!-- Column 3: Active Contracts & Persistent Contract History (P1-7) -->
      <div class="panel">
        <div class="panel-head">
          <span class="panel-title">Active Contracts</span>
          <div class="row" style="gap:6px; align-items:center;">
            <button class="mini-btn hidden" id="ct-unhide-all" title="Restore hidden contracts">SHOW HIDDEN</button>
            <span class="panel-sub" id="ct-count">0 active</span>
          </div>
        </div>
        <div class="scroll-list" id="ct-list" style="max-height:290px;"></div>

        <div class="panel-head" style="margin-top:10px; padding-top:8px; border-top:1px solid var(--panel-border);">
          <span class="panel-title" style="font-size:0.78rem;">Contract History (Persisted)</span>
          <span class="panel-sub" id="ct-hist-count">0 logged</span>
        </div>
        <div class="scroll-list" id="ct-hist-list" style="max-height:185px;"></div>
      </div>
    </div>
  `;

  container._filter = "all";
  container._kfScope = "all";
  const syncFilterBtns = () => {
    container.querySelectorAll("[data-filter]").forEach((b) => {
      b.classList.toggle("btn-ok", b.dataset.filter === container._filter);
    });
    container.querySelectorAll("[data-kf-scope]").forEach((b) => {
      b.classList.toggle("active", b.dataset.kfScope === container._kfScope);
    });
  };
  syncFilterBtns();
  container.addEventListener("click", (e) => {
    const fbtn = e.target.closest("[data-filter]");
    if (fbtn) {
      container._filter = fbtn.dataset.filter;
      container._lastEventSig = "";
      syncFilterBtns();
      return;
    }
    const kfBtn = e.target.closest("[data-kf-scope]");
    if (kfBtn) {
      container._kfScope = kfBtn.dataset.kfScope;
      container._lastKfSig = "";
      syncFilterBtns();
      return;
    }
    const bpBtn = e.target.closest("[data-open-bp]");
    if (bpBtn) {
      container._api?.openBlueprint?.(bpBtn.dataset.openBp);
      return;
    }
    const unhideBtn = e.target.closest("#ct-unhide-all");
    if (unhideBtn) {
      container._hiddenContracts.clear();
      localStorage.setItem("cb_hidden_contracts", "[]");
      container._lastCtSig = "";
      container._api?.toast?.("Restored all hidden contracts");
      return;
    }
    const rmBtn = e.target.closest("[data-hide-contract]");
    if (rmBtn) {
      const key = rmBtn.dataset.hideContract;
      const card = rmBtn.closest(".list-item");
      if (card) card.style.display = "none";
      container._api?.undoToast?.(
        "Contract hidden from local list",
        () => {
          container._hiddenContracts.add(key);
          localStorage.setItem("cb_hidden_contracts", JSON.stringify(Array.from(container._hiddenContracts)));
          container._lastCtSig = "";
        },
        () => { if (card) card.style.display = ""; }
      );
    }
  });
}

export function updateLogs(container, state) {
  const log = state.log || {};
  const setText = (id, text) => {
    const el = container.querySelector(`#${id}`);
    if (el) el.textContent = text;
  };

  setText("lg-channel", log.channel || "LIVE");
  setText("lg-shard", log.shard_label && log.shard_label !== "—" ? log.shard_label : (log.shard_id || "—"));
  setText("lg-uptime", fmtUptime(log.session_uptime_sec));
  setText("lg-kills", `${log.kills || 0}`);
  setText("lg-deaths", `${log.deaths || 0}`);
  setText("lg-vloss", `${log.vehicle_destructions || 0}`);

  // Kill Feed
  const kf = log.kill_feed || [];
  const kfScope = container._kfScope || "all";
  const kfFiltered = kfScope === "me" ? kf.filter((k) => k.involves_me) : kf;
  const kfSig = `${kfScope}:${kfFiltered.length}:${kfFiltered[0] ? kfFiltered[0].time + kfFiltered[0].victim : ""}`;

  if (container._lastKfSig !== kfSig) {
    container._lastKfSig = kfSig;
    const kfEl = container.querySelector("#kf-list");
    if (kfEl) {
      kfEl.innerHTML = kfFiltered.length
        ? kfFiltered
            .map((k) => {
              const cls = k.kind === "kill" ? "contract" : k.kind === "death" ? "combat" : k.kind === "ship" ? "ship" : "";
              const badge =
                k.kind === "kill"
                  ? `<span class="badge badge-live">YOU KILLED</span>`
                  : k.kind === "death"
                  ? `<span class="badge badge-off">KILLED YOU</span>`
                  : k.kind === "ship"
                  ? `<span class="badge badge-demo">SHIP</span>`
                  : `<span class="badge badge-demo">NEARBY</span>`;
              return `
                <div class="list-item ${cls}">
                  <div class="kv-row" style="gap:6px;">
                    ${badge}
                    <span class="mono muted" style="font-size:0.72rem;">${escHtml(k.time)}</span>
                  </div>
                  <div style="margin-top:4px; font-size:0.84rem;">
                    <strong style="color:var(--accent);">${escHtml(k.killer)}</strong>
                    <span class="muted"> ▸ </span>
                    <strong>${escHtml(k.victim)}</strong>
                  </div>
                  <div class="muted" style="font-size:0.73rem; margin-top:2px;">${escHtml(k.weapon)} • ${escHtml(k.zone)}</div>
                </div>
              `;
            })
            .join("")
        : `<div class="muted" style="font-size:0.8rem;">No kills or ship destructions yet this session. Live player &amp; NPC kills appear here automatically as they happen.</div>`;
    }
  }

  // General Game.log Event Feed
  const events = log.events || [];
  const filter = container._filter || "all";
  const filtered = filter === "all" ? events : events.filter((ev) => ev.kind === filter);
  const sig = `${filter}:${filtered.length}:${filtered[0] ? filtered[0].time + filtered[0].title : ""}`;

  if (container._lastEventSig !== sig) {
    container._lastEventSig = sig;
    const evEl = container.querySelector("#lg-events");
    if (evEl) {
      evEl.innerHTML = filtered.length
        ? filtered
            .map(
              (ev) => `
              <div class="list-item ${escHtml(ev.kind)}">
                <div class="kv-row">
                  <strong>${escHtml(ev.title)}</strong>
                  <span class="mono muted" style="font-size:0.72rem;">${escHtml(ev.time)}</span>
                </div>
                ${ev.detail ? `<div class="muted" style="font-size:0.76rem; margin-top:2px;">${escHtml(ev.detail)}</div>` : ""}
              </div>`
            )
            .join("")
        : `<div class="muted" style="font-size:0.82rem;">Waiting for Game.log events...</div>`;
    }
  }

  // Active Contracts (supports Alpha 5.0 Tracked Contract + T1-B Rewards & Blueprint Drop Indicators)
  const rawContracts = (state.telemetry && state.telemetry.contracts) || [];
  const hiddenSet = container._hiddenContracts || new Set();
  const unhideBtn = container.querySelector("#ct-unhide-all");
  if (unhideBtn) {
    unhideBtn.classList.toggle("hidden", hiddenSet.size === 0);
    if (hiddenSet.size > 0) unhideBtn.textContent = `SHOW HIDDEN (${hiddenSet.size})`;
  }
  const contracts = rawContracts.filter((c) => !hiddenSet.has(c.id || c.title));
  const rewardRules = state.contract_rewards || [];
  const hasTimed = contracts.some((c) => c.ends_at_unix_ms);
  const ctSig = JSON.stringify(contracts) + `:${hiddenSet.size}` + (hasTimed ? `:${Math.floor(Date.now() / 1000)}` : "");
  if (container._lastCtSig !== ctSig) {
    container._lastCtSig = ctSig;
    setText("ct-count", `${contracts.length} active`);
    const ctEl = container.querySelector("#ct-list");
    if (ctEl) {
      const bpById = Object.fromEntries(((window._cbBlueprintsDb && window._cbBlueprintsDb.blueprints) || []).map((b) => [b.id, b]));
      ctEl.innerHTML = contracts.length
        ? contracts
            .map((c) => {
              let timerHtml = "";
              if (c.ends_at_unix_ms) {
                const remSec = Math.max(0, Math.floor((Number(c.ends_at_unix_ms) - Date.now()) / 1000));
                const m = Math.floor(remSec / 60);
                const s = remSec % 60;
                const h = Math.floor(m / 60);
                const tStr = h > 0 ? `${h}h ${m % 60}m` : `${m}m ${String(s).padStart(2, "0")}s`;
                timerHtml = `<span class="badge ${remSec < 180 ? "badge-off" : "badge-demo"}">⏱ ${tStr}</span>`;
              }
              const badgeTxt = escHtml(c.payout || c.progress || "ACTIVE");
              const subTxt = escHtml([c.giver || c.issuer, c.rep].filter(Boolean).join(" • "));
              const objs = (c.steps && c.steps.length)
                ? c.steps
                : (c.objectives || []).map((t) => ({ text: t, done: false }));
              const titleLow = `${c.title || ""} ${c.giver || ""} ${c.issuer || ""}`.toLowerCase();
              const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
              // P1-7: Whole-word / token matching so "Alert" never matches "ert"
              const matchedRule = rewardRules.find((r) => r.match && new RegExp(`(?<![a-z0-9])${escRe(String(r.match).toLowerCase())}(?![a-z0-9])`).test(titleLow));
              const rewardHtml = matchedRule
                ? `<div class="row" style="gap:5px; flex-wrap:wrap; margin:5px 0;">
                     ${matchedRule.rep_gain ? `<span class="badge badge-demo">🎖 REP +${Number(matchedRule.rep_gain)}</span>` : ""}
                     ${matchedRule.blueprint_possible ? `<span class="badge badge-live">🧬 BLUEPRINT POSSIBLE</span>` : ""}
                   </div>
                   ${(matchedRule.reward_blueprints || []).length
                     ? `<details style="margin:4px 0 6px;">
                          <summary class="muted" style="cursor:pointer; font-size:0.74rem; font-weight:700;">▸ POSSIBLE REWARDS (${matchedRule.reward_blueprints.length})</summary>
                          <div class="row" style="gap:5px; flex-wrap:wrap; margin-top:5px;">
                            ${matchedRule.reward_blueprints
                              .map((bid) => `<button class="mini-btn" data-open-bp="${escHtml(bid)}" style="font-size:0.74rem;">🧬 ${escHtml(bpById[bid] ? bpById[bid].name : bid)}</button>`)
                              .join("")}
                          </div>
                        </details>`
                     : ""}`
                : "";
              const cKey = escHtml(c.id || c.title || "");
              return `
              <div class="list-item contract">
                <div class="kv-row">
                  <strong style="color:var(--accent);">${escHtml(c.title)}</strong>
                  <div class="row" style="gap:4px;">
                    ${timerHtml}
                    <span class="badge badge-live">${badgeTxt}</span>
                    <button class="mini-btn" data-hide-contract="${cKey}" title="Remove stuck contract from local list">✕</button>
                  </div>
                </div>
                ${subTxt ? `<div class="muted" style="font-size:0.75rem; margin:2px 0 4px;">${subTxt}</div>` : ""}
                ${rewardHtml}
                ${objs
                  .map(
                    (st) => `<div style="font-size:0.8rem; opacity:${st.done ? 0.55 : 1}; text-decoration:${st.done ? "line-through" : "none"};">
                      ${st.done ? "✓" : "▸"} ${escHtml(st.text)}
                    </div>`
                  )
                  .join("")}
              </div>`;
            })
            .join("")
        : `<div class="muted" style="font-size:0.82rem;">No active contracts tracked yet.</div>`;
    }
  }

  // P1-7: Persistent local Contract History (survives restarts)
  const hist = state.contract_history || [];
  const hSig = `${hist.length}:${hist[0] ? hist[0].id : ""}`;
  if (container._lastHistSig !== hSig) {
    container._lastHistSig = hSig;
    setText("ct-hist-count", `${hist.length} logged`);
    const hEl = container.querySelector("#ct-hist-list");
    if (hEl) {
      hEl.innerHTML = hist.length
        ? hist
            .map((h) => {
              const cls = h.status === "COMPLETED" ? "contract" : (h.status === "FAILED" || h.status === "ABANDONED") ? "combat" : "ship";
              return `
                <div class="list-item ${cls}" style="padding:6px 8px;">
                  <div class="kv-row" style="gap:6px;">
                    <span class="badge ${h.status === "COMPLETED" ? "badge-live" : h.status === "ACCEPTED" ? "badge-demo" : "badge-off"}" style="font-size:0.62rem;">${escHtml(h.status)}</span>
                    <span class="mono muted" style="font-size:0.7rem;">${escHtml(h.time)}${h.payout ? ` • ${escHtml(h.payout)}` : ""}</span>
                  </div>
                  <div style="font-size:0.78rem; margin-top:2px;">${escHtml(h.title)}</div>
                </div>
              `;
            })
            .join("")
        : `<div class="muted" style="font-size:0.78rem;">Accepted, completed, and abandoned contracts from Game.log are saved here automatically.</div>`;
    }
  }
}
