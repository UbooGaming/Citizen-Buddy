/**
 * Live Server & Performance Tab — reads Star Citizen's top-right `r_DisplayInfo`
 * via local Windows OCR (no screenshots saved) and combines it with Game.log shard data.
 */

function renderSparkline(values, stroke, minVal = 0, maxVal = null) {
  if (!values || values.length < 2) {
    return `<svg viewBox="0 0 240 48" style="width:100%; height:48px;"><line x1="0" y1="24" x2="240" y2="24" stroke="rgba(255,255,255,0.1)" stroke-dasharray="4 4"/></svg>`;
  }
  const hi = maxVal !== null ? Math.max(maxVal, ...values) : Math.max(...values, minVal + 1);
  const lo = Math.min(minVal, ...values);
  const span = Math.max(1, hi - lo);
  const step = 240 / Math.max(1, values.length - 1);
  const pts = values
    .map((v, i) => {
      const x = (i * step).toFixed(1);
      const y = (44 - ((v - lo) / span) * 38).toFixed(1);
      return `${x},${y}`;
    })
    .join(" ");
  return `
    <svg viewBox="0 0 240 48" style="width:100%; height:48px; display:block;">
      <polyline fill="none" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" points="${pts}" />
    </svg>
  `;
}

function renderDualSparkline(sfps, cfps) {
  const a = Array.isArray(sfps) ? sfps : [];
  const b = Array.isArray(cfps) ? cfps : [];
  const maxLen = Math.max(a.length, b.length);
  if (maxLen < 2) {
    return `<svg viewBox="0 0 480 64" style="width:100%; height:64px; display:block;"><line x1="0" y1="32" x2="480" y2="32" stroke="rgba(255,255,255,0.1)" stroke-dasharray="4 4"/></svg>`;
  }
  const hi = Math.max(60, ...a, ...b, 1);
  const step = 480 / Math.max(1, maxLen - 1);
  const toPts = (arr, color) => {
    if (arr.length < 2) return "";
    const offset = maxLen - arr.length;
    const pts = arr.map((v, i) => `${((offset + i) * step).toFixed(1)},${(58 - (Math.max(0, v) / hi) * 52).toFixed(1)}`).join(" ");
    return `<polyline fill="none" stroke="${color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" points="${pts}" />`;
  };
  return `
    <svg viewBox="0 0 480 64" style="width:100%; height:64px; display:block;">
      <line x1="0" y1="32" x2="480" y2="32" stroke="rgba(255,255,255,0.08)" stroke-dasharray="4 4"/>
      ${toPts(b, "#38bdf8")}
      ${toPts(a, "#4ade80")}
    </svg>
  `;
}

export function mountServer(container, api) {
  container.innerHTML = `
    <div class="col" style="gap:10px;">
      <!-- Top Control Strip -->
      <div class="panel" style="padding:10px 14px;">
        <div class="row" style="justify-content:space-between; align-items:center; gap:10px;">
          <div class="row" style="gap:10px; align-items:center;">
            <span class="panel-title">LIVE SERVER &amp; SHARD TELEMETRY</span>
            <span class="badge badge-demo" id="srv-health">WAITING</span>
            <span class="mono muted" id="srv-shard-top" style="font-size:0.78rem;">—</span>
          </div>
          <div class="row" style="gap:8px; flex-wrap:wrap;">
            <button class="btn btn-sm" id="srv-export-snap" title="Download sanitized diagnostics snapshot JSON">EXPORT SNAPSHOT</button>
            <button class="btn btn-sm" id="srv-btn-once">SCAN ONCE</button>
            <button class="btn btn-sm btn-ok" id="srv-btn-toggle">AUTO-READ DISPLAYINFO: OFF</button>
          </div>
        </div>
        <div class="muted" style="font-size:0.74rem; margin-top:4px;">
          In Star Citizen, press <code>~</code> and type <code>r_DisplayInfo 1</code> (or <code>2</code> / <code>3</code>) to show server stats in the top-right corner, then turn Auto-Read ON. Nothing is saved or uploaded.
        </div>
      </div>

      <div class="panel" style="padding:10px 14px;">
        <div class="panel-head" style="flex-wrap:wrap; gap:8px;">
          <span class="panel-title">Server FPS vs Client FPS</span>
          <div class="row" style="gap:12px; align-items:center;">
            <span class="mono" style="font-size:0.74rem; color:#4ade80;">● Server FPS</span>
            <span class="mono" style="font-size:0.74rem; color:#38bdf8;">● Client FPS</span>
            <span class="panel-sub">LAST 2 MINUTES</span>
          </div>
        </div>
        <div id="srv-fps-compare" style="background:rgba(4,10,18,0.65); border:1px solid var(--panel-border); border-radius:5px; padding:6px;"></div>
        <div class="section-note" style="margin-top:4px;">If cyan (Client) drops while green (Server) stays flat, the stutter is local GPU/CPU.</div>
      </div>

      <div class="grid-3">
        <!-- Column 1: Server Health & Population -->
        <div class="panel">
          <div class="panel-head">
            <span class="panel-title">Server Health (SFPS)</span>
            <span class="panel-sub" id="srv-age">—</span>
          </div>

          <div class="row" style="justify-content:space-between; align-items:baseline;">
            <div>
              <span class="big-metric" id="srv-sfps">—</span>
              <span class="big-unit">SFPS</span>
            </div>
            <span class="badge badge-demo" id="srv-sfps-badge">—</span>
          </div>

          <div id="srv-sfps-graph" style="background:rgba(4,10,18,0.65); border:1px solid var(--panel-border); border-radius:5px; padding:4px 6px;"></div>

          <div class="grid-2" style="gap:8px;">
            <div class="list-item" style="border-left-color:var(--accent);">
              <div class="kv-label">Players (Area / Shard)</div>
              <div class="kv-val" style="font-size:1.15rem;" id="srv-players">—</div>
            </div>
            <div class="list-item">
              <div class="kv-label">Server Hitches / Entities</div>
              <div class="kv-val" style="font-size:1.05rem;" id="srv-entities">—</div>
            </div>
          </div>
          <div class="list-item" style="margin-top:6px;">
            <div class="kv-row">
              <span class="kv-label">Server Frame Min / Max</span>
              <span class="kv-val mono" id="srv-frame-minmax">—</span>
            </div>
          </div>
        </div>

        <!-- Column 2: Network & Client Performance -->
        <div class="panel">
          <div class="panel-head">
            <span class="panel-title">Network &amp; Client</span>
            <span class="panel-sub" id="srv-renderer">—</span>
          </div>

          <div class="row" style="justify-content:space-between; align-items:baseline;">
            <div>
              <span class="big-metric" id="srv-ping">—</span>
              <span class="big-unit">ms</span>
            </div>
            <div class="col" style="text-align:right; gap:2px;">
              <span class="kv-label">Packet Loss</span>
              <span class="kv-val" id="srv-loss">0.0%</span>
            </div>
          </div>

          <div id="srv-ping-graph" style="background:rgba(4,10,18,0.65); border:1px solid var(--panel-border); border-radius:5px; padding:4px 6px;"></div>

          <div class="grid-2" style="gap:8px;">
            <div class="list-item">
              <div class="kv-label">Client FPS</div>
              <div class="kv-val" style="font-size:1.15rem;" id="srv-cfps">—</div>
            </div>
            <div class="list-item">
              <div class="kv-label">Bandwidth In / Out</div>
              <div class="kv-val" style="font-size:0.86rem;" id="srv-bw">—</div>
            </div>
          </div>

          <div class="list-item">
            <div class="kv-row">
              <span class="kv-label">VRAM / RAM Working</span>
              <span class="kv-val" id="srv-ram">—</span>
            </div>
          </div>
          <div class="list-item" style="margin-top:6px;">
            <div class="kv-row">
              <span class="kv-label">CPU Main / Render / GPU</span>
              <span class="kv-val mono" id="srv-frametimes">—</span>
            </div>
          </div>
        </div>

        <!-- Column 3: Shard Identity, Location & Raw OCR -->
        <div class="panel">
          <div class="panel-head">
            <span class="panel-title">Shard &amp; World Info</span>
            <span class="panel-sub" id="srv-region">—</span>
          </div>

          <div class="list-item">
            <div class="kv-label">Shard ID</div>
            <div class="kv-val" id="srv-shard-id" style="word-break:break-all;">—</div>
          </div>
          <div class="list-item">
            <div class="kv-label">Location &amp; Planet</div>
            <div class="kv-val" id="srv-loc">—</div>
          </div>
          <div class="list-item">
            <div class="kv-label">Universe Time</div>
            <div class="kv-val" id="srv-utime">—</div>
          </div>

          <details style="margin-top:auto;">
            <summary class="muted" style="cursor:pointer; font-size:0.76rem;">▸ Raw Top-Right OCR Lines</summary>
            <pre class="raw-pre" id="srv-raw" style="max-height:150px; margin-top:6px;">Turn on Auto-Read or click Scan Once while r_DisplayInfo is visible.</pre>
          </details>
        </div>
      </div>
    </div>
  `;

  container._enabled = false;
  container.querySelector("#srv-btn-toggle").addEventListener("click", async () => {
    const next = !container._enabled;
    const res = await fetch("/api/server-stats/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: next }),
    }).then((r) => r.json());
    container._enabled = !!(res.server_stats && res.server_stats.enabled);
    api.toast(container._enabled ? "Live DisplayInfo Server Reader ON" : "Live DisplayInfo Server Reader OFF");
  });

  container.querySelector("#srv-export-snap")?.addEventListener("click", async () => {
    const data = await fetch("/api/diagnostics/snapshot").then((r) => r.json()).catch(() => null);
    if (!data) return api.toast("Could not export snapshot");
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `citizen-buddy-snapshot-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    api.toast("Sanitized diagnostics snapshot downloaded");
  });

  container.querySelector("#srv-btn-once").addEventListener("click", async () => {
    const res = await fetch("/api/server-stats/read-once", { method: "POST" }).then((r) => r.json());
    const count = res.parsed ? Object.keys(res.parsed).length : 0;
    api.toast(count > 0 ? `Read ${count} live server stats from r_DisplayInfo!` : "No r_DisplayInfo text detected in top-right corner");
  });
}

export function updateServer(container, state) {
  const ss = state.server_stats || {};
  const m = ss.metrics || {};
  const log = state.log || {};

  container._enabled = !!ss.enabled;
  const setText = (id, txt) => {
    const el = container.querySelector(`#${id}`);
    if (el) el.textContent = txt;
  };

  const togBtn = container.querySelector("#srv-btn-toggle");
  if (togBtn) {
    togBtn.textContent = ss.enabled
      ? "OCR READER (POP / NAV): ON"
      : ss.status === "native"
        ? "OCR (OPTIONAL FOR POP/NAV): OFF"
        : "AUTO-READ DISPLAYINFO: OFF";
    togBtn.className = `btn btn-sm ${ss.enabled ? "btn-danger" : "btn-ok"}`;
  }

  const health = ss.health || "UNKNOWN";
  const hCls =
    health === "HEALTHY" ? "badge-live" : health === "PLAYABLE" ? "badge-demo" : health === "UNKNOWN" ? "badge-demo" : "badge-off";
  const hBadge = container.querySelector("#srv-health");
  if (hBadge) { hBadge.textContent = health; hBadge.className = `badge ${hCls}`; }
  const sBadge = container.querySelector("#srv-sfps-badge");
  if (sBadge) { sBadge.textContent = health; sBadge.className = `badge ${hCls}`; }

  const srcTag = ss.status === "native" ? "NATIVE TELEMETRY • " : "";
  setText("srv-age", ss.last_update_age_sec !== null && ss.last_update_age_sec !== undefined ? `${srcTag}${ss.last_update_age_sec}s ago` : (ss.status || "OFF").toUpperCase());
  setText("srv-sfps", m.server_fps !== undefined ? `${m.server_fps}` : "—");
  setText("srv-cfps", m.client_fps !== undefined ? `${m.client_fps} FPS` : "—");
  setText("srv-ping", m.ping_ms !== undefined ? `${m.ping_ms}` : "—");
  setText("srv-loss", m.packet_loss_pct !== undefined ? `${m.packet_loss_pct}%` : "—");
  setText("srv-bw", m.bw_in_kbps !== undefined ? `${m.bw_in_kbps} / ${m.bw_out_kbps ?? "—"} kbps` : "—");
  const hitchesTxt = m.server_hitches !== undefined ? `${m.server_hitches} hitches` : "";
  const entTxt = m.entities !== undefined ? Number(m.entities).toLocaleString() : "";
  setText("srv-entities", [hitchesTxt, entTxt].filter(Boolean).join(" • ") || "—");
  setText("srv-frame-minmax", m.server_min_ms !== undefined ? `${m.server_min_ms} ms / ${m.server_max_ms ?? "—"} ms` : "—");
  setText("srv-ram", m.ram_working_gb !== undefined ? `${m.ram_working_gb} / ${m.ram_committed_gb ?? "—"} GiB` : "—");
  setText("srv-frametimes", m.main_thread_ms !== undefined ? `${m.main_thread_ms} / ${m.render_thread_ms ?? "—"} / ${m.gpu_ms ?? "—"} ms` : "—");
  setText("srv-renderer", m.renderer || "—");

  const playersText =
    m.local_players !== undefined && m.shard_players !== undefined
      ? `${m.local_players} / ${m.shard_players}`
      : m.local_players !== undefined
      ? `${m.local_players}`
      : "—";
  setText("srv-players", playersText);

  const shardId = m.shard_id || (log.shard_id && log.shard_id !== "—" ? log.shard_id : "—");
  setText("srv-shard-id", shardId);
  setText("srv-shard-top", log.shard_label && log.shard_label !== "—" ? log.shard_label : shardId);
  setText("srv-region", log.shard_region || "PU");
  setText("srv-loc", [m.location || log.last_zone || "—", m.planet ? `(${m.planet})` : ""].filter(Boolean).join(" "));
  setText("srv-utime", m.universe_time || "—");

  const sfpsGraph = container.querySelector("#srv-sfps-graph");
  if (sfpsGraph) sfpsGraph.innerHTML = renderSparkline(ss.sfps_history || [], "#4ade80", 0, 30);
  const pingGraph = container.querySelector("#srv-ping-graph");
  if (pingGraph) pingGraph.innerHTML = renderSparkline(ss.ping_history || [], "#38bdf8", 0, 120);
  const cmp = container.querySelector("#srv-fps-compare");
  if (cmp) {
    cmp.innerHTML = renderDualSparkline(ss.sfps_history || [], ss.cfps_history || []);
  }

  const rawEl = container.querySelector("#srv-raw");
  if (rawEl && ss.raw_lines && ss.raw_lines.length) {
    rawEl.textContent = ss.raw_lines.join("\n");
  }
}
