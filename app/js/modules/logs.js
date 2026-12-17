/**
 * Live Game.log Event Feed, Session Tracker & Active Contracts Module.
 */

function fmtUptime(sec) {
  const s = Math.max(0, Number(sec) || 0);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

export function mountLogs(container) {
  container.innerHTML = `
    <div class="grid-2">
      <!-- Left: Session Stats & Live Game.log Feed -->
      <div class="panel">
        <div class="panel-head">
          <span class="panel-title">Live Game.log Feed</span>
          <span class="panel-sub" id="lg-channel">LIVE</span>
        </div>

        <div class="grid-3" style="gap:8px;">
          <div class="list-item">
            <div class="kv-label">Session Uptime</div>
            <div class="kv-val" id="lg-uptime">00:00:00</div>
          </div>
          <div class="list-item" style="border-left-color:var(--ok);">
            <div class="kv-label">Kills / Deaths</div>
            <div class="kv-val" id="lg-kd">0 / 0</div>
          </div>
          <div class="list-item" style="border-left-color:var(--warn);">
            <div class="kv-label">Vehicle Losses</div>
            <div class="kv-val" id="lg-vloss">0</div>
          </div>
        </div>

        <div class="row">
          <button class="btn btn-sm" data-filter="all">ALL</button>
          <button class="btn btn-sm" data-filter="combat">COMBAT</button>
          <button class="btn btn-sm" data-filter="ship">SHIPS</button>
          <button class="btn btn-sm" data-filter="contract">CONTRACTS</button>
        </div>

        <div class="scroll-list" id="lg-events" style="max-height:420px;"></div>
      </div>

      <!-- Right: Active Contracts -->
      <div class="panel">
        <div class="panel-head">
          <span class="panel-title">Active Contracts &amp; Objectives</span>
          <span class="panel-sub" id="ct-count">0 active</span>
        </div>
        <div class="scroll-list" id="ct-list" style="max-height:500px;"></div>
      </div>
    </div>
  `;

  container._filter = "all";
  container.addEventListener("click", (e) => {
    const fbtn = e.target.closest("[data-filter]");
    if (!fbtn) return;
    container._filter = fbtn.dataset.filter;
    container._lastEventSig = "";
  });
}

export function updateLogs(container, state) {
  const log = state.log || {};
  const setText = (id, text) => {
    const el = container.querySelector(`#${id}`);
    if (el) el.textContent = text;
  };

  setText("lg-channel", `${log.channel || "—"} • ${log.shard_id || "—"}`);
  setText("lg-uptime", fmtUptime(log.session_uptime_sec));
  setText("lg-kd", `${log.kills || 0} / ${log.deaths || 0}`);
  setText("lg-vloss", `${log.vehicle_destructions || 0}`);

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
              <div class="list-item ${ev.kind}">
                <div class="kv-row">
                  <strong>${ev.title}</strong>
                  <span class="mono muted" style="font-size:0.72rem;">${ev.time}</span>
                </div>
                ${ev.detail ? `<div class="muted" style="font-size:0.76rem; margin-top:2px;">${ev.detail}</div>` : ""}
              </div>`
            )
            .join("")
        : `<div class="muted" style="font-size:0.82rem;">Waiting for Game.log events...</div>`;
    }
  }

  const contracts = (state.telemetry && state.telemetry.contracts) || [];
  const ctSig = JSON.stringify(contracts);
  if (container._lastCtSig !== ctSig) {
    container._lastCtSig = ctSig;
    setText("ct-count", `${contracts.length} active`);
    const ctEl = container.querySelector("#ct-list");
    if (ctEl) {
      ctEl.innerHTML = contracts.length
        ? contracts
            .map(
              (c) => `
              <div class="list-item contract">
                <div class="kv-row">
                  <strong style="color:var(--accent);">${c.title}</strong>
                  <span class="badge badge-live">${c.payout}</span>
                </div>
                <div class="muted" style="font-size:0.75rem; margin:2px 0 6px;">${c.issuer} • ${c.rep}</div>
                ${(c.steps || [])
                  .map(
                    (st) => `<div style="font-size:0.8rem; opacity:${st.done ? 0.55 : 1}; text-decoration:${st.done ? "line-through" : "none"};">
                      ${st.done ? "✓" : "▸"} ${st.text}
                    </div>`
                  )
                  .join("")}
              </div>`
            )
            .join("")
        : `<div class="muted" style="font-size:0.82rem;">No active contracts tracked yet.</div>`;
    }
  }
}
