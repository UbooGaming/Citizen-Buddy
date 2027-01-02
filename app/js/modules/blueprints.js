/**
 * Citizen Buddy — Blueprints, Hunting List, Faction Rep & Wikelo Trades (T1-A)
 * Zero OCR required: tracks owned blueprints (manual + Game.log auto-tick),
 * recipe material checklists, hunting totals (linked into Mining → Where It Spawns),
 * faction reputation ranks, and optional local Data.p4k scan.
 */

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

let db = { factions: [], blueprints: [], wikelo_trades: [], patch: "5.0", source: "" };
let user = { owned: [], hunting: [], gathered: {}, reputation: {} };
let viewMode = "catalog"; // catalog | hunting | rep | wikelo
let searchQ = "";
let typeFilter = "ALL";
let chipOpenToMe = false;
let chipHideOwned = false;
let chipMyBps = false;
let chipNoMissionToo = true;
let factionFilter = "";
let focusBpId = "";
let catalogLimit = 80;
let ocrState = { ocr_available: true, live_scan: false, session_found_count: 0, last_event_ts: 0 };
let missionRewardOcr = true;
let lastOcrToastTs = 0;

async function persistUser(patch, api) {
  const res = await fetch("/api/blueprints/user", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  }).then((r) => r.json()).catch(() => ({}));
  if (res.ok && res.user) {
    user = res.user;
    window._cbBlueprintsUser = user;
  } else if (res.error) {
    api?.toast(res.error);
  }
}

export function mountBlueprints(container, api) {
  container._api = api;
  container._focusBlueprint = (bpId) => {
    viewMode = "catalog";
    focusBpId = bpId || "";
    const bp = (db.blueprints || []).find((b) => b.id === bpId);
    if (bp) searchQ = bp.name;
    render(container, api);
  };

  container.innerHTML = `<div class="panel"><div class="muted">Loading Blueprints database...</div></div>`;

  Promise.all([
    fetch("/api/blueprints/db").then((r) => r.json()).catch(() => ({})),
    fetch("/api/blueprints/user").then((r) => r.json()).catch(() => ({})),
  ]).then(([dbRes, uRes]) => {
    if (dbRes && dbRes.db) {
      db = dbRes.db;
      window._cbBlueprintsDb = db;
    }
    if (uRes && uRes.user) {
      user = uRes.user;
      window._cbBlueprintsUser = user;
    }
    render(container, api);
  });
}

function getRemainingMaterialsForHunting() {
  const totals = new Map();
  const huntingSet = new Set(user.hunting || []);
  for (const bp of db.blueprints || []) {
    if (!huntingSet.has(bp.id)) continue;
    const gath = new Set((user.gathered && user.gathered[bp.id]) || []);
    for (const mat of bp.materials || []) {
      if (gath.has(mat.name)) continue;
      const prev = totals.get(mat.name) || { name: mat.name, qty: 0, minable: !!mat.minable, bps: [] };
      prev.qty += Number(mat.qty) || 1;
      prev.bps.push(bp.name);
      totals.set(mat.name, prev);
    }
  }
  return Array.from(totals.values()).sort((a, b) => b.qty - a.qty);
}

function render(container, api) {
  const ownedSet = new Set(user.owned || []);
  const huntingSet = new Set(user.hunting || []);
  const repMap = user.reputation || {};
  const factionsById = Object.fromEntries((db.factions || []).map((f) => [f.id, f]));
  const types = ["ALL", ...Array.from(new Set((db.blueprints || []).map((b) => b.type).filter(Boolean)))];

  const isOpenToMe = (bp) => {
    if (!bp.faction_req) return true;
    const myRank = Number(repMap[bp.faction_req.faction] || 0);
    return myRank >= Number(bp.faction_req.rank || 0);
  };

  const q = searchQ.trim().toLowerCase();
  const filtered = (db.blueprints || []).filter((bp) => {
    // P1-6: Search ignores chip filters (so typing any blueprint name always finds it!)
    if (q) {
      const hay = [
        bp.name,
        bp.maker,
        bp.type,
        bp.kind,
        bp.size,
        ...(bp.missions || []),
        ...(bp.materials || []).map((m) => m.name),
      ].join(" ").toLowerCase();
      return hay.includes(q);
    }
    if (typeFilter !== "ALL" && bp.type !== typeFilter) return false;
    if (factionFilter && (!bp.faction_req || bp.faction_req.faction !== factionFilter)) return false;
    if (!chipNoMissionToo && !(bp.missions && bp.missions.length)) return false;
    if (chipOpenToMe && !isOpenToMe(bp)) return false;
    if (chipHideOwned && ownedSet.has(bp.id)) return false;
    if (chipMyBps && !ownedSet.has(bp.id)) return false;
    return true;
  });

  const huntTotals = getRemainingMaterialsForHunting();

  let bodyHtml = "";
  if (viewMode === "catalog") {
    bodyHtml = `
      <div class="panel" style="margin-bottom:10px;">
        <div class="row" style="gap:8px; flex-wrap:wrap; align-items:center;">
          <input class="input" id="bp-search" placeholder="Search item, maker, mission, or material (e.g. Quantanium, Behring, XL-1)..." value="${esc(searchQ)}" style="flex:1; min-width:220px;" />
          <button class="btn btn-sm ${chipOpenToMe ? "btn-ok" : ""}" id="bp-chip-open" style="min-height:48px;">✓ OPEN TO ME</button>
          <button class="btn btn-sm ${chipHideOwned ? "btn-ok" : ""}" id="bp-chip-hide-owned" style="min-height:48px;">HIDE WHAT I HAVE</button>
          <button class="btn btn-sm ${chipMyBps ? "btn-ok" : ""}" id="bp-chip-my" style="min-height:48px;">★ MY BLUEPRINTS (${ownedSet.size})</button>
          <button class="btn btn-sm ${chipNoMissionToo ? "btn-ok" : ""}" id="bp-chip-nomiss" style="min-height:48px;">NO MISSION TOO</button>
          ${factionFilter ? `<button class="btn btn-sm btn-warn" id="bp-clear-fac" style="min-height:48px;">✕ Faction: ${esc(factionsById[factionFilter]?.name || factionFilter)}</button>` : ""}
        </div>
        <div class="chip-bar" style="margin-top:8px;">
          ${types.map((t) => `<button class="mini-btn ${typeFilter === t ? "active" : ""}" data-bp-type="${esc(t)}">${esc(t)}</button>`).join("")}
        </div>
      </div>

      <div class="grid-2" style="gap:10px;">
        ${
          filtered.length
            ? filtered.slice(0, catalogLimit).map((bp) => {
                const owned = ownedSet.has(bp.id);
                const hunting = huntingSet.has(bp.id);
                const gath = new Set((user.gathered && user.gathered[bp.id]) || []);
                const req = bp.faction_req;
                const fac = req ? factionsById[req.faction] : null;
                const myRank = req ? Number(repMap[req.faction] || 0) : 0;
                const reqOk = !req || myRank >= req.rank;
                const mats = bp.materials || [];
                return `
                  <div class="panel ${bp.id === focusBpId ? "card-focus" : ""}" style="padding:12px;">
                    <div class="kv-row" style="align-items:flex-start; gap:8px;">
                      <div>
                        <div class="row" style="gap:6px; flex-wrap:wrap; align-items:center;">
                          <strong style="font-size:0.95rem; color:var(--accent);">${esc(bp.name)}</strong>
                          <span class="badge badge-demo">${esc(bp.type)}</span>
                          ${bp.size ? `<span class="badge badge-off">${esc(bp.size)}</span>` : ""}
                        </div>
                        <div class="muted" style="font-size:0.75rem; margin-top:2px;">${esc(bp.maker || "—")} • ${esc(bp.kind || "")}</div>
                      </div>
                      <div class="row" style="gap:6px;">
                        <button class="btn btn-sm ${owned ? "btn-ok" : ""}" data-bp-own="${esc(bp.id)}" style="min-height:48px;">
                          ${owned ? "✓ I HAVE IT" : "DON'T HAVE IT"}
                        </button>
                        <button class="btn btn-sm ${hunting ? "btn-warn" : ""}" data-bp-hunt="${esc(bp.id)}" style="min-height:48px;">
                          ${hunting ? "🎯 HUNTING" : "+ HUNT"}
                        </button>
                      </div>
                    </div>

                    ${
                      req
                        ? `<div style="margin-top:8px; font-size:0.76rem;">
                             <span class="badge ${reqOk ? "badge-live" : "badge-off"}">
                               ${reqOk ? "✓" : "🔒"} ${esc(fac ? fac.name : req.faction)} Rank ${req.rank} (You: ${myRank})
                             </span>
                           </div>`
                        : ""
                    }

                    ${
                      (bp.missions || []).length
                        ? `<div style="margin-top:8px;">
                             <div class="kv-label" style="margin-bottom:4px;">MISSIONS THAT GIVE IT</div>
                             <div class="row" style="gap:5px; flex-wrap:wrap;">
                               ${bp.missions.map((m) => `<span class="badge badge-demo" style="font-size:0.7rem;">📜 ${esc(m)}</span>`).join("")}
                             </div>
                           </div>`
                        : ""
                    }

                    ${
                      mats.length
                        ? `<div style="margin-top:10px;">
                             <div class="kv-label" style="margin-bottom:4px;">RECIPE CHECKLIST (TAP TO CHECK OFF)</div>
                             <div class="row" style="gap:6px; flex-wrap:wrap;">
                               ${mats
                                 .map((m) => {
                                   const done = gath.has(m.name);
                                   return `
                                     <div class="row" style="gap:4px; align-items:center;">
                                       <button class="btn btn-sm ${done ? "btn-ok" : ""}" data-bp-mat-id="${esc(bp.id)}" data-bp-mat-name="${esc(m.name)}" style="opacity:${done ? 0.72 : 1}; text-decoration:${done ? "line-through" : "none"};">
                                         ${done ? "✓" : "☐"} ${esc(m.name)} ×${m.qty}
                                       </button>
                                       ${m.minable ? `<button class="mini-btn" data-bp-mine-ore="${esc(m.name)}" title="Open Mining → Where ${esc(m.name)} Spawns">⛏</button>` : ""}
                                     </div>
                                   `;
                                 })
                                 .join("")}
                             </div>
                           </div>`
                        : ""
                    }
                  </div>
                `;
              }).join("")
            : `<div class="panel"><div class="muted">No blueprints match your current filter.</div></div>`
        }
      </div>
      ${
        filtered.length > catalogLimit
          ? `<div class="row" style="justify-content:center; margin-top:10px;">
               <button class="btn btn-ok" id="bp-show-more" style="min-height:48px;">SHOW MORE (${filtered.length - catalogLimit} remaining of ${filtered.length})</button>
             </div>`
          : ""
      }
    `;
  } else if (viewMode === "hunting") {
    const bpById = Object.fromEntries((db.blueprints || []).map((b) => [b.id, b]));
    const wkById = Object.fromEntries((db.wikelo_trades || []).map((w) => [w.id, w]));
    const huntedItems = (user.hunting || []).map((id) => bpById[id] || wkById[id]).filter(Boolean);
    bodyHtml = `
      <div class="panel" style="margin-bottom:10px;">
        <div class="panel-head">
          <span class="panel-title">🎯 HUNTED BLUEPRINTS &amp; TRADES (${huntedItems.length})</span>
          <button class="btn btn-sm" id="bp-open-mining">⛏ OPEN MINING SPAWNS</button>
        </div>
        ${
          huntedItems.length
            ? `<div class="col" style="gap:6px;">
                ${huntedItems
                  .map((it, idx) => `
                  <div class="list-item contract" style="padding:8px 10px;">
                    <div class="kv-row" style="align-items:center; gap:8px;">
                      <strong>${esc(it.name || it.receive || it.id)}</strong>
                      <div class="row" style="gap:4px;">
                        <button class="mini-btn" data-hunt-move="${idx}" data-hunt-dir="-1" ${idx === 0 ? "disabled" : ""} title="Move up">▲</button>
                        <button class="mini-btn" data-hunt-move="${idx}" data-hunt-dir="1" ${idx === huntedItems.length - 1 ? "disabled" : ""} title="Move down">▼</button>
                        <button class="mini-btn" data-bp-hunt="${esc(it.id)}" title="Remove from hunting">✕</button>
                      </div>
                    </div>
                  </div>`)
                  .join("")}
              </div>`
            : `<div class="muted" style="font-size:0.84rem;">No blueprints hunted yet — click <strong>+ HUNT</strong> on any blueprint or Wikelo trade!</div>`
        }
      </div>

      <div class="panel">
        <div class="panel-head">
          <span class="panel-title">⛏ TOTAL REMAINING MATERIALS TO GATHER</span>
          <span class="panel-sub">${huntTotals.length} MATERIALS</span>
        </div>
        <p class="section-note" style="margin-bottom:10px;">
          Every minable material remaining on your Hunting list also appears as a clickable <strong>🎯 TARGETS</strong> chip at the top of <strong>MINING → Where It Spawns</strong>.
        </p>
        ${
          huntTotals.length
            ? `<div class="grid-3" style="gap:8px;">
                ${huntTotals
                  .map(
                    (m) => `
                  <div class="list-item ${m.minable ? "ship" : "contract"}" style="padding:10px;">
                    <div class="kv-row">
                      <strong style="font-size:0.92rem;">${esc(m.name)} ${m.minable ? "⛏" : ""}</strong>
                      <span class="badge badge-live">×${m.qty} NEEDED</span>
                    </div>
                    <div class="muted" style="font-size:0.72rem; margin-top:4px;">For: ${esc(m.bps.join(", "))}</div>
                    ${m.minable ? `<button class="mini-btn" data-bp-mine-ore="${esc(m.name)}" style="margin-top:6px;">⛏ FIND SPAWNS</button>` : ""}
                  </div>`
                  )
                  .join("")}
              </div>`
            : `<div class="muted" style="font-size:0.84rem;">All hunted blueprint materials are gathered!</div>`
        }
      </div>
      ${
        filtered.length > catalogLimit
          ? `<div class="row" style="justify-content:center; margin-top:10px;">
               <button class="btn btn-ok" id="bp-show-more" style="min-height:48px;">SHOW MORE (${filtered.length - catalogLimit} remaining of ${filtered.length})</button>
             </div>`
          : ""
      }
    `;
  } else if (viewMode === "rep") {
    bodyHtml = `
      <div class="panel">
        <div class="panel-head">
          <span class="panel-title">🎖 FACTION REPUTATION RANKS</span>
          <span class="panel-sub">TAP FACTION TO FILTER CATALOG</span>
        </div>
        <div class="grid-2" style="gap:10px;">
          ${(db.factions || [])
            .map((f) => {
              const rank = Number(repMap[f.id] || 0);
              return `
                <div class="list-item contract" style="padding:10px 12px;">
                  <div class="kv-row" style="align-items:center;">
                    <button class="mini-btn" data-rep-filter="${esc(f.id)}" style="text-align:left; background:transparent; border:none; padding:4px 0;">
                      <strong style="color:var(--accent);">${esc(f.name)} ▸</strong>
                      <div class="muted mono" style="font-size:0.74rem;">Rank ${rank} / ${f.max_rank || 5}</div>
                    </button>
                    <div class="row" style="gap:6px;">
                      <button class="btn btn-sm" data-rep-fac="${esc(f.id)}" data-rep-delta="-1" style="min-width:48px; min-height:48px; font-size:1.1rem;">−</button>
                      <button class="btn btn-sm btn-ok" data-rep-fac="${esc(f.id)}" data-rep-delta="1" style="min-width:48px; min-height:48px; font-size:1.1rem;">+</button>
                    </div>
                  </div>
                </div>
              `;
            })
            .join("")}
        </div>
      </div>
    `;
  } else if (viewMode === "wikelo") {
    bodyHtml = `
      <div class="panel">
        <div class="panel-head">
          <span class="panel-title">👽 WIKELO EMPORIUM TRADES</span>
          <span class="panel-sub">CHECKLIST &amp; HUNTING ENABLED</span>
        </div>
        <div class="col" style="gap:8px;">
          ${(db.wikelo_trades || [])
            .map((w) => {
              const hunting = huntingSet.has(w.id);
              const gath = new Set((user.gathered && user.gathered[w.id]) || []);
              const parts = String(w.give || "").split("+").map((p) => p.trim()).filter(Boolean);
              return `
              <div class="list-item ship" style="padding:10px 12px;">
                <div class="kv-row" style="align-items:center; gap:8px;">
                  <div>
                    <strong style="color:var(--accent);">${esc(w.give)} → ${esc(w.receive)}</strong>
                    <div class="muted" style="font-size:0.74rem;">${esc(w.location)}</div>
                  </div>
                  <button class="btn btn-sm ${hunting ? "btn-warn" : ""}" data-bp-hunt="${esc(w.id)}">
                    ${hunting ? "🎯 HUNTING" : "+ HUNT"}
                  </button>
                </div>
                <div class="chip-bar" style="margin-top:8px;">
                  ${parts
                    .map((p) => {
                      const done = gath.has(p);
                      return `<button class="btn btn-sm ${done ? "btn-ok" : ""}" data-bp-mat-id="${esc(w.id)}" data-bp-mat-name="${esc(p)}" style="opacity:${done ? 0.72 : 1}; text-decoration:${done ? "line-through" : "none"};">${done ? "✓" : "☐"} ${esc(p)}</button>`;
                    })
                    .join("")}
                </div>
                ${w.notes ? `<div class="muted" style="font-size:0.78rem; margin-top:6px;">${esc(w.notes)}</div>` : ""}
              </div>`;
            })
            .join("")}
        </div>
      </div>
    `;
  }

  container.innerHTML = `
    <div class="col" style="gap:10px;">
      <div class="panel" style="padding:10px 14px;">
        <div class="row" style="justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div class="subtab-bar">
            <button class="btn btn-sm ${viewMode === "catalog" ? "btn-ok" : ""}" data-bp-view="catalog" style="min-height:48px;">🧬 CATALOG (${(db.blueprints || []).length})</button>
            <button class="btn btn-sm ${viewMode === "hunting" ? "btn-ok" : ""}" data-bp-view="hunting" style="min-height:48px;">🎯 HUNTING (${huntingSet.size})</button>
            <button class="btn btn-sm ${viewMode === "rep" ? "btn-ok" : ""}" data-bp-view="rep" style="min-height:48px;">🎖 FACTION REP</button>
            <button class="btn btn-sm ${viewMode === "wikelo" ? "btn-ok" : ""}" data-bp-view="wikelo" style="min-height:48px;">👽 WIKELO</button>
          </div>
          <div class="row" style="gap:6px; align-items:center; flex-wrap:wrap;">
            <span class="muted" style="font-size:0.72rem;">Patch ${esc(db.patch || "5.0")}</span>
            <button class="btn btn-sm" id="bp-ocr-scan" style="min-height:44px;" title="OCR your Star Citizen screen now (Blueprints list or Mission Reward popup) to auto-mark owned blueprints">📷 SCAN SCREEN</button>
            <button class="btn btn-sm ${ocrState.live_scan ? "btn-ok" : ""}" id="bp-ocr-live" style="min-height:44px;" title="Continuously scan Star Citizen every 1.5s while focused — just scroll your Blueprints list and they check off automatically">${ocrState.live_scan ? "👁 LIVE SCAN: ON" : "👁 LIVE SCAN"}${ocrState.session_found_count ? ` (+${ocrState.session_found_count})` : ""}</button>
            <button class="btn btn-sm ${missionRewardOcr ? "btn-ok" : ""}" id="bp-ocr-mission" style="min-height:44px;" title="Automatically OCR mission completion reward popups for blueprint drops">🏆 MISSION OCR: ${missionRewardOcr ? "ON" : "OFF"}</button>
            <button class="btn btn-sm btn-ok" id="bp-update-feed" style="min-height:44px;" title="Pull latest signed Blueprints, Wikelo &amp; Contract Rewards from SC Data Index (uboogaming.com)">🔄 UPDATE DATA</button>
            <button class="btn btn-sm" id="bp-import-btn" style="min-height:44px;" title="Import an open-licensed or custom JSON bundle (blueprints, factions, Wikelo trades, contract rewards)">📥 IMPORT JSON</button>
            <input type="file" id="bp-import-file" accept=".json,application/json" class="hidden" />
          </div>
        </div>
      </div>

      ${bodyHtml}
    </div>
  `;

  // Wire events
  container.querySelectorAll("[data-bp-view]").forEach((b) => {
    b.addEventListener("click", () => {
      viewMode = b.dataset.bpView;
      render(container, api);
    });
  });

  const searchEl = container.querySelector("#bp-search");
  if (searchEl) {
    searchEl.addEventListener("input", () => {
      searchQ = searchEl.value;
      render(container, api);
      const ref = container.querySelector("#bp-search");
      if (ref) {
        ref.focus();
        ref.setSelectionRange(searchQ.length, searchQ.length);
      }
    });
  }

  container.querySelector("#bp-chip-open")?.addEventListener("click", () => { chipOpenToMe = !chipOpenToMe; render(container, api); });
  container.querySelector("#bp-chip-hide-owned")?.addEventListener("click", () => { chipHideOwned = !chipHideOwned; render(container, api); });
  container.querySelector("#bp-chip-my")?.addEventListener("click", () => { chipMyBps = !chipMyBps; render(container, api); });
  container.querySelector("#bp-chip-nomiss")?.addEventListener("click", () => { chipNoMissionToo = !chipNoMissionToo; render(container, api); });
  container.querySelector("#bp-clear-fac")?.addEventListener("click", () => { factionFilter = ""; render(container, api); });
  container.querySelectorAll("[data-bp-type]").forEach((b) => {
    b.addEventListener("click", () => { typeFilter = b.dataset.bpType; render(container, api); });
  });
  container.querySelectorAll("[data-bp-mine-ore]").forEach((b) => {
    b.addEventListener("click", () => api?.openMiningOre?.(b.dataset.bpMineOre));
  });
  container.querySelectorAll("[data-rep-filter]").forEach((b) => {
    b.addEventListener("click", () => {
      factionFilter = b.dataset.repFilter;
      viewMode = "catalog";
      searchQ = "";
      render(container, api);
    });
  });
  container.querySelectorAll("[data-hunt-move]").forEach((b) => {
    b.addEventListener("click", async () => {
      const idx = Number(b.dataset.huntMove);
      const dir = Number(b.dataset.huntDir);
      const arr = [...(user.hunting || [])];
      const next = idx + dir;
      if (next < 0 || next >= arr.length) return;
      [arr[idx], arr[next]] = [arr[next], arr[idx]];
      await persistUser({ hunting: arr }, api);
      render(container, api);
    });
  });

  container.querySelectorAll("[data-bp-own]").forEach((b) => {
    b.addEventListener("click", async () => {
      const id = b.dataset.bpOwn;
      const cur = new Set(user.owned || []);
      if (cur.has(id)) cur.delete(id);
      else cur.add(id);
      await persistUser({ owned: Array.from(cur) }, api);
      render(container, api);
    });
  });

  container.querySelectorAll("[data-bp-hunt]").forEach((b) => {
    b.addEventListener("click", async () => {
      const id = b.dataset.bpHunt;
      const cur = new Set(user.hunting || []);
      if (cur.has(id)) cur.delete(id);
      else cur.add(id);
      await persistUser({ hunting: Array.from(cur) }, api);
      render(container, api);
    });
  });

  container.querySelectorAll("[data-bp-mat-id]").forEach((b) => {
    b.addEventListener("click", async () => {
      const bid = b.dataset.bpMatId;
      const mname = b.dataset.bpMatName;
      const gath = { ...(user.gathered || {}) };
      const arr = new Set(gath[bid] || []);
      if (arr.has(mname)) arr.delete(mname);
      else arr.add(mname);
      gath[bid] = Array.from(arr);
      await persistUser({ gathered: gath }, api);
      render(container, api);
    });
  });

  container.querySelectorAll("[data-rep-fac]").forEach((b) => {
    b.addEventListener("click", async () => {
      const fid = b.dataset.repFac;
      const delta = Number(b.dataset.repDelta || 0);
      const maxR = Number((factionsById[fid] && factionsById[fid].max_rank) || 5);
      const rep = { ...(user.reputation || {}) };
      rep[fid] = Math.max(0, Math.min(maxR, Number(rep[fid] || 0) + delta));
      await persistUser({ reputation: rep }, api);
      render(container, api);
    });
  });

  container.querySelector("#bp-open-mining")?.addEventListener("click", () => {
    api.setActiveTab("mining");
  });

  const bpImpFile = container.querySelector("#bp-import-file");
  container.querySelector("#bp-import-btn")?.addEventListener("click", () => bpImpFile?.click());
  bpImpFile?.addEventListener("change", async () => {
    const file = bpImpFile.files?.[0];
    if (!file) return;
    try {
      const txt = await file.text();
      const parsed = JSON.parse(txt);
      const res = await fetch("/api/blueprints/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed),
      }).then((r) => r.json());
      if (res.ok && res.db) {
        db = res.db;
        window._cbBlueprintsDb = db;
      }
      api.toast(res.message || res.error || "Import complete");
      render(container, api);
    } catch (err) {
      api.toast(`Invalid JSON file: ${err.message}`);
    } finally {
      bpImpFile.value = "";
    }
  });

  container.querySelector("#bp-show-more")?.addEventListener("click", () => {
    catalogLimit += 80;
    render(container, api);
  });

  container.querySelector("#bp-ocr-scan")?.addEventListener("click", async () => {
    const btn = container.querySelector("#bp-ocr-scan");
    if (btn) { btn.disabled = true; btn.textContent = "⏳ Scanning..."; }
    const res = await fetch("/api/blueprints/ocr/scan", { method: "POST" }).then((r) => r.json()).catch((e) => ({ ok: false, error: e.message }));
    if (res.user) {
      user = res.user;
      window._cbBlueprintsUser = user;
    }
    if (res.ocr) ocrState = res.ocr;
    if (!res.ok) {
      api.toast(res.error || "OCR scan failed");
    } else {
      const added = res.newly_owned || [];
      if (added.length) {
        lastOcrToastTs = ocrState.last_event_ts || Date.now();
        const names = added.slice(0, 3).map((x) => x.name).join(", ") + (added.length > 3 ? ` +${added.length - 3}` : "");
        const addedIds = added.map((x) => x.id);
        api.undoToast(
          `🧬 OCR added ${added.length} blueprint${added.length > 1 ? "s" : ""}: ${names}`,
          () => {},
          async () => {
            const u = await fetch("/api/blueprints/ocr/undo", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ ids: addedIds }),
            }).then((r) => r.json()).catch(() => ({}));
            if (u.user) { user = u.user; window._cbBlueprintsUser = user; render(container, api); }
          }
        );
      } else if ((res.already_owned || []).length) {
        api.toast(`🧬 Found ${res.already_owned.length} blueprint(s) on screen — all already marked owned`);
      } else {
        api.toast("🧬 No blueprint names matched on Star Citizen's screen");
      }
    }
    render(container, api);
  });

  container.querySelector("#bp-ocr-live")?.addEventListener("click", async () => {
    const next = !ocrState.live_scan;
    const res = await fetch("/api/blueprints/ocr/live", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: next }),
    }).then((r) => r.json()).catch(() => ({}));
    if (res.ocr) ocrState = res.ocr;
    else ocrState.live_scan = next;
    api.toast(ocrState.live_scan ? "👁 Live Blueprint Scan ON — scroll your in-game Blueprints list" : "👁 Live Blueprint Scan OFF");
    render(container, api);
  });

  container.querySelector("#bp-ocr-mission")?.addEventListener("click", async () => {
    missionRewardOcr = !missionRewardOcr;
    await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bp_mission_reward_ocr: missionRewardOcr }),
    }).catch(() => {});
    api.toast(missionRewardOcr ? "🏆 Mission Reward Blueprint OCR enabled" : "🏆 Mission Reward Blueprint OCR disabled");
    render(container, api);
  });

  container.querySelector("#bp-update-feed")?.addEventListener("click", async () => {
    const btn = container.querySelector("#bp-update-feed");
    if (btn) { btn.disabled = true; btn.textContent = "⏳ Updating..."; }
    const res = await fetch("/api/blueprints/update", { method: "POST" }).then((r) => r.json()).catch((e) => ({ ok: false, error: e.message }));
    if (res.ok && res.db) {
      db = res.db;
      window._cbBlueprintsDb = db;
      catalogLimit = 80;
    }
    api.toast(res.message || res.error || "Update check complete");
    render(container, api);
  });
}

export function updateBlueprints(container, state) {
  let needsRender = false;
  if (state && state.settings && typeof state.settings.bp_mission_reward_ocr === "boolean") {
    if (missionRewardOcr !== state.settings.bp_mission_reward_ocr) {
      missionRewardOcr = state.settings.bp_mission_reward_ocr;
      needsRender = true;
    }
  }
  if (state && state.blueprint_ocr) {
    const prevLive = ocrState.live_scan;
    const prevCount = ocrState.session_found_count;
    ocrState = state.blueprint_ocr;
    if (prevLive !== ocrState.live_scan || prevCount !== ocrState.session_found_count) {
      needsRender = true;
    }
    if (ocrState.last_event_ts && ocrState.last_event_ts !== lastOcrToastTs) {
      const isFresh = (Date.now() / 1000 - Number(ocrState.last_event_ts)) < 8.0;
      const added = ocrState.last_newly_owned || [];
      if (isFresh && added.length && ocrState.last_source !== "manual") {
        const srcLbl = ocrState.last_source === "mission_reward" ? "🏆 Mission Reward OCR" : "👁 Live OCR";
        const names = added.slice(0, 3).map((x) => x.name).join(", ") + (added.length > 3 ? ` +${added.length - 3}` : "");
        const addedIds = added.map((x) => x.id);
        container._api?.undoToast?.(
          `${srcLbl} added ${added.length} blueprint${added.length > 1 ? "s" : ""}: ${names}`,
          () => {},
          async () => {
            const u = await fetch("/api/blueprints/ocr/undo", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ ids: addedIds }),
            }).then((r) => r.json()).catch(() => ({}));
            if (u.user) { user = u.user; window._cbBlueprintsUser = user; render(container, container._api); }
          }
        );
      }
      lastOcrToastTs = ocrState.last_event_ts;
    }
  }
  if (state && state.blueprints_user) {
    const sig = JSON.stringify(state.blueprints_user);
    if (container._lastUserSig !== sig) {
      container._lastUserSig = sig;
      user = state.blueprints_user;
      window._cbBlueprintsUser = user;
      needsRender = true;
    }
  }
  if (needsRender) {
    const searchEl = container.querySelector("#bp-search");
    if (document.activeElement !== searchEl && db && Array.isArray(db.blueprints) && db.blueprints.length) {
      render(container, container._api);
    }
  }
}
