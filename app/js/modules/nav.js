/**
 * Dedicated NAV Tab — Live X/Y/Z GPS Guidance Arrow (powered by r_DisplayInfo 2+ OCR)
 * + Saved Spots & Quantum Route Estimator (Stanton & Pyro).
 */

const QT_LOCATIONS = {
  "Stanton: Hurston (Lorville)": { sys: "Stanton", x: 12.8, y: 0.0 },
  "Stanton: Crusader (Orison)": { sys: "Stanton", x: -18.9, y: -2.6 },
  "Stanton: ArcCorp (Area18)": { sys: "Stanton", x: 18.6, y: -22.1 },
  "Stanton: microTech (New Babbage)": { sys: "Stanton", x: 22.5, y: 37.1 },
  "Stanton: CRU-L1 Ambitious Dream": { sys: "Stanton", x: -17.0, y: -2.4 },
  "Stanton: HUR-L1 Green Glade": { sys: "Stanton", x: 11.5, y: 0.0 },
  "Stanton: ARC-L1 Wide Forest": { sys: "Stanton", x: 16.7, y: -19.9 },
  "Stanton: MIC-L1 Shallow Frontier": { sys: "Stanton", x: 20.2, y: 33.4 },
  "Stanton: Pyro Jump Point": { sys: "Stanton", x: -34.2, y: -18.5 },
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

const QT_DRIVES = [
  { label: "S1 Military / Fast (VK-00 • ~0.24 Mkm/s)", speed: 0.24 },
  { label: "S1 Balanced (Atlas • ~0.16 Mkm/s)", speed: 0.16 },
  { label: "S2 Military (XL-1 • ~0.26 Mkm/s)", speed: 0.26 },
  { label: "S2 Balanced (Hemera • ~0.19 Mkm/s)", speed: 0.19 },
  { label: "S3 Capital / Heavy (TS-2 • ~0.28 Mkm/s)", speed: 0.28 },
];

function fmtTime(sec) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m > 0 ? `${m}m ${String(r).padStart(2, "0")}s` : `${r}s`;
}

function fmtDist(meters) {
  const m = Math.abs(Number(meters) || 0);
  if (m >= 1_000_000_000) return `${(m / 1_000_000_000).toFixed(2)} Mkm`;
  if (m >= 1000) return `${(m / 1000).toFixed(2)} km`;
  return `${Math.round(m)} m`;
}

function steerCallout(relDeg) {
  const d = ((relDeg % 360) + 360) % 360;
  if (d <= 15 || d >= 345) return "↑ FLY STRAIGHT";
  if (d > 15 && d <= 75) return `↗ TURN RIGHT ${Math.round(d)}°`;
  if (d > 75 && d <= 120) return `→ HARD RIGHT ${Math.round(d)}°`;
  if (d > 120 && d < 240) return "↓ TURN AROUND";
  if (d >= 240 && d < 285) return `← HARD LEFT ${Math.round(360 - d)}°`;
  return `↖ TURN LEFT ${Math.round(360 - d)}°`;
}

export function mountNav(container, api) {
  const locOptions = Object.keys(QT_LOCATIONS)
    .map((k) => `<option value="${k}">${k}</option>`)
    .join("");
  const driveOptions = QT_DRIVES.map((d) => `<option value="${d.speed}">${d.label}</option>`).join("");

  container.innerHTML = `
    <div class="col" style="gap:10px;">
      <!-- Top Requirement / Live GPS Status Bar -->
      <div class="panel" style="padding:10px 14px;">
        <div class="row" style="justify-content:space-between; align-items:center; gap:8px;">
          <div class="row" style="gap:10px; align-items:center;">
            <span class="badge badge-demo" id="nav-gps-badge">REQUIRES r_DisplayInfo 2+</span>
            <span class="mono muted" id="nav-live-xyz" style="font-size:0.78rem;">
              Waiting for live Pos X / Y / Z from Star Citizen...
            </span>
          </div>
          <div class="row" style="gap:6px;">
            <button class="btn btn-sm btn-ok" id="nav-enable-ocr">ENABLE LIVE OCR</button>
          </div>
        </div>
        <div class="muted" id="nav-req-banner" style="font-size:0.76rem; margin-top:6px;">
          <strong>Requires Display Info ON:</strong> In Star Citizen press <code>~</code> and type <code>r_DisplayInfo 2</code> (or <code>3</code>) so Citizen Buddy can read your live <strong>X / Y / Z</strong> position and guide you with the arrow.
        </div>
      </div>

      <div class="grid-2" style="gap:12px; align-items:start;">
        <!-- LEFT: Big Live Guidance Arrow & Distance HUD -->
        <div class="col" style="gap:10px;">
          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Live Guidance Compass</span>
              <button class="btn btn-sm btn-danger hidden" id="nav-stop-btn">STOP NAV</button>
            </div>

            <div style="display:flex; flex-direction:column; align-items:center; gap:10px; padding:6px 0;">
              <div class="kv-label" id="nav-target-label">SELECT A SAVED SPOT ON THE RIGHT TO START GUIDANCE</div>

              <svg id="nav-compass-svg" width="210" height="210" viewBox="0 0 210 210">
                <circle cx="105" cy="105" r="94" fill="rgba(6, 16, 28, 0.85)" stroke="var(--panel-border)" stroke-width="2" />
                <circle cx="105" cy="105" r="82" fill="none" stroke="var(--accent)" stroke-opacity="0.35" stroke-width="1.5" stroke-dasharray="5 5" />
                <circle cx="105" cy="105" r="44" fill="none" stroke="var(--panel-border)" stroke-width="1" />
                <text x="105" y="23" text-anchor="middle" fill="var(--accent)" font-size="11" font-weight="800" font-family="monospace">FWD</text>
                <text x="191" y="109" text-anchor="middle" fill="var(--muted)" font-size="10" font-family="monospace">R</text>
                <text x="105" y="196" text-anchor="middle" fill="var(--muted)" font-size="10" font-family="monospace">BACK</text>
                <text x="19" y="109" text-anchor="middle" fill="var(--muted)" font-size="10" font-family="monospace">L</text>

                <g id="nav-arrow-rot" transform="rotate(0 105 105)" style="transition: transform 0.22s ease-out;">
                  <polygon points="105,30 132,146 105,124 78,146" fill="var(--accent)" stroke="#ffffff" stroke-width="2" />
                  <circle cx="105" cy="105" r="7" fill="#070d15" stroke="#ffffff" stroke-width="2" />
                </g>
              </svg>

              <div class="verdict-pill verdict-ok" id="nav-steer-pill" style="min-width:220px; font-size:1rem;">
                READY FOR TARGET
              </div>

              <div class="grid-3" style="width:100%; gap:8px; margin-top:2px;">
                <div class="list-item contract" style="padding:8px; text-align:center;">
                  <div class="kv-label">DISTANCE</div>
                  <div class="mono" id="nav-dist-big" style="font-size:1.25rem; font-weight:800; color:var(--ok);">—</div>
                </div>
                <div class="list-item ship" style="padding:8px; text-align:center;">
                  <div class="kv-label">VERTICAL</div>
                  <div class="mono" id="nav-vert-big" style="font-size:1.05rem; font-weight:800;">—</div>
                </div>
                <div class="list-item" style="padding:8px; text-align:center;">
                  <div class="kv-label">BEARING</div>
                  <div class="mono" id="nav-hdg-big" style="font-size:1.15rem; font-weight:800; color:var(--accent);">—</div>
                </div>
              </div>

              <div class="mono muted" id="nav-sub-hint" style="font-size:0.74rem; text-align:center;">
                Fly forward at least 15 m after starting navigation so the arrow locks onto your ship's live direction.
              </div>
            </div>
          </div>

          <!-- Quantum Route & Jump Estimator -->
          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Quantum Route &amp; Jump Estimator</span>
              <span class="panel-sub">STANTON &amp; PYRO</span>
            </div>
            <div class="grid-2" style="gap:8px;">
              <div>
                <div class="kv-label">From</div>
                <select class="select" id="nav-qt-from">${locOptions}</select>
              </div>
              <div>
                <div class="kv-label">To</div>
                <select class="select" id="nav-qt-to">${locOptions}</select>
              </div>
            </div>
            <div class="row" style="gap:8px; margin-top:6px; align-items:flex-end;">
              <div style="flex:1;">
                <div class="kv-label">Quantum Drive Class</div>
                <select class="select" id="nav-qt-drive">${driveOptions}</select>
              </div>
              <div class="verdict-pill verdict-ok" id="nav-qt-result" style="min-width:170px;">0.0 Mkm • 0s</div>
            </div>
          </div>
        </div>

        <!-- RIGHT: Save Current Spot & Waypoints List -->
        <div class="panel">
          <div class="panel-head">
            <span class="panel-title">Saved Spots, Mining Rocks &amp; Squad</span>
            <button class="btn btn-sm" id="nav-capture-xyz">📍 CAPTURE LIVE X/Y/Z</button>
          </div>

          <div class="row" style="gap:6px;">
            <select class="select" id="nav-wp-kind" style="width:130px;">
              <option value="mining">Mining Spot</option>
              <option value="waypoint">Waypoint</option>
              <option value="squad">Squadmate</option>
              <option value="medical">Medical / Rescue</option>
            </select>
            <input class="input" id="nav-wp-title" placeholder="Spot Name (e.g. Quant Rock, Wreck, Cave)" style="flex:1;" />
          </div>
          <div class="row" style="gap:6px; margin-top:6px;">
            <input class="input" id="nav-wp-x" type="number" step="any" placeholder="X (m)" style="flex:1;" />
            <input class="input" id="nav-wp-y" type="number" step="any" placeholder="Y (m)" style="flex:1;" />
            <input class="input" id="nav-wp-z" type="number" step="any" placeholder="Z (m)" style="flex:1;" />
          </div>
          <div class="row" style="gap:6px; margin-top:6px;">
            <input class="input" id="nav-wp-loc" placeholder="Zone / Moon" style="flex:1;" />
            <input class="input" id="nav-wp-notes" placeholder="Notes (ore %, ship, callsign...)" style="flex:1.2;" />
            <button class="btn btn-ok" id="nav-wp-save">+ SAVE</button>
          </div>

          <div class="scroll-list" id="nav-wp-list" style="max-height:390px; margin-top:8px;"></div>
        </div>
      </div>
    </div>
  `;

  container._livePos = null;
  container._moveHeadingDeg = null;
  container._navTarget = null;
  container._waypoints = [];
  container._lastLiveLoc = "";

  // QT Calculator
  const qtFrom = container.querySelector("#nav-qt-from");
  const qtTo = container.querySelector("#nav-qt-to");
  const qtDrive = container.querySelector("#nav-qt-drive");
  if (qtTo && qtTo.options.length > 1) qtTo.selectedIndex = 1;
  const calcQt = () => {
    const a = QT_LOCATIONS[qtFrom.value];
    const b = QT_LOCATIONS[qtTo.value];
    const speed = Number(qtDrive.value) || 0.2;
    const resEl = container.querySelector("#nav-qt-result");
    if (!a || !b || !resEl) return;
    if (a.sys !== b.sys) {
      resEl.textContent = "JUMP GATE REQUIRED (Stanton ↔ Pyro)";
      resEl.className = "verdict-pill verdict-warn";
      return;
    }
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    const secs = dist > 0 ? dist / speed + 14 : 0;
    resEl.textContent = `${dist.toFixed(1)} Mkm • ~${fmtTime(secs)}`;
    resEl.className = "verdict-pill verdict-ok";
  };
  [qtFrom, qtTo, qtDrive].forEach((el) => el?.addEventListener("change", calcQt));
  calcQt();

  container.querySelector("#nav-enable-ocr")?.addEventListener("click", async () => {
    const res = await fetch("/api/server-stats/toggle", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: true }),
    }).then((r) => r.json());
    if (res.ok) {
      api.toast("Live r_DisplayInfo OCR enabled! Make sure r_DisplayInfo 2 or 3 is ON in Star Citizen.");
    }
  });

  container.querySelector("#nav-stop-btn")?.addEventListener("click", () => {
    container._navTarget = null;
    container.querySelector("#nav-stop-btn")?.classList.add("hidden");
    container.querySelector("#nav-target-label").textContent = "SELECT A SAVED SPOT ON THE RIGHT TO START GUIDANCE";
    container.querySelector("#nav-steer-pill").textContent = "READY FOR TARGET";
    container.querySelector("#nav-dist-big").textContent = "—";
    container.querySelector("#nav-vert-big").textContent = "—";
    container.querySelector("#nav-hdg-big").textContent = "—";
    container.querySelector("#nav-arrow-rot")?.setAttribute("transform", "rotate(0 105 105)");
    api.toast("Navigation stopped");
  });

  container.querySelector("#nav-capture-xyz")?.addEventListener("click", () => {
    if (container._livePos) {
      container.querySelector("#nav-wp-x").value = container._livePos.x;
      container.querySelector("#nav-wp-y").value = container._livePos.y;
      container.querySelector("#nav-wp-z").value = container._livePos.z;
      container.querySelector("#nav-wp-loc").value = container._livePos.zone || container._lastLiveLoc || "";
      api.toast(`Captured live X/Y/Z (${container._livePos.x}, ${container._livePos.y}, ${container._livePos.z})`);
    } else {
      api.toast("Turn ON r_DisplayInfo 2+ in Star Citizen and click ENABLE LIVE OCR first!");
    }
  });

  container.querySelector("#nav-wp-save")?.addEventListener("click", async () => {
    const title = container.querySelector("#nav-wp-title").value.trim();
    if (!title) {
      api.toast("Enter a spot name first");
      return;
    }
    const kind = container.querySelector("#nav-wp-kind").value;
    const location = container.querySelector("#nav-wp-loc").value.trim();
    const notes = container.querySelector("#nav-wp-notes").value.trim();
    const xRaw = container.querySelector("#nav-wp-x").value.trim();
    const yRaw = container.querySelector("#nav-wp-y").value.trim();
    const zRaw = container.querySelector("#nav-wp-z").value.trim();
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
      ["#nav-wp-title", "#nav-wp-loc", "#nav-wp-notes", "#nav-wp-x", "#nav-wp-y", "#nav-wp-z"].forEach((s) => {
        const el = container.querySelector(s);
        if (el) el.value = "";
      });
      api.toast(`Saved "${title}"!`);
    }
  });

  container.addEventListener("click", async (e) => {
    const navBtn = e.target.closest("[data-nav-go]");
    if (navBtn) {
      const wp = (container._waypoints || []).find((w) => w.id === navBtn.dataset.navGo);
      if (wp && typeof wp.x === "number") {
        container._navTarget = wp;
        container.querySelector("#nav-stop-btn")?.classList.remove("hidden");
        container.querySelector("#nav-target-label").textContent = `GUIDING TO: ${wp.title.toUpperCase()}`;
        api.toast(`Navigating to "${wp.title}"!`);
      }
      return;
    }
    const delBtn = e.target.closest("[data-nav-del]");
    if (delBtn) {
      if (container._navTarget && container._navTarget.id === delBtn.dataset.navDel) {
        container.querySelector("#nav-stop-btn")?.click();
      }
      await fetch(`/api/waypoints/${encodeURIComponent(delBtn.dataset.navDel)}`, { method: "DELETE" });
      api.toast("Spot removed");
    }
  });
}

export function updateNav(container, state) {
  const t = state.telemetry || {};
  const c = t.character || {};
  container._lastLiveLoc = c.location || (state.log && state.log.last_zone) || "";

  const ss = state.server_stats || {};
  const sm = ss.metrics || {};
  const hasPos = typeof sm.pos_x === "number" && typeof sm.pos_y === "number" && typeof sm.pos_z === "number";

  const badge = container.querySelector("#nav-gps-badge");
  const banner = container.querySelector("#nav-req-banner");
  const liveEl = container.querySelector("#nav-live-xyz");
  const ocrBtn = container.querySelector("#nav-enable-ocr");

  if (ocrBtn) ocrBtn.classList.toggle("hidden", !!ss.enabled);

  if (hasPos) {
    const nextPos = { x: sm.pos_x, y: sm.pos_y, z: sm.pos_z, zone: sm.pos_zone || sm.location || "" };
    if (container._livePos) {
      const mx = nextPos.x - container._livePos.x;
      const my = nextPos.y - container._livePos.y;
      if (Math.hypot(mx, my) >= 15) {
        container._moveHeadingDeg = (Math.atan2(mx, my) * 180 / Math.PI + 360) % 360;
      }
    }
    container._livePos = nextPos;
    if (badge) {
      badge.textContent = "GPS LOCKED (r_DisplayInfo)";
      badge.className = "badge badge-live";
    }
    if (banner) banner.classList.add("hidden");
    if (liveEl) {
      liveEl.textContent = `Live Pos: X ${Math.round(nextPos.x).toLocaleString()} • Y ${Math.round(nextPos.y).toLocaleString()} • Z ${Math.round(nextPos.z).toLocaleString()} m${nextPos.zone ? ` (${nextPos.zone})` : ""}`;
    }
  } else {
    if (badge) {
      badge.textContent = ss.enabled ? "WAITING FOR r_DisplayInfo 2+" : "REQUIRES r_DisplayInfo 2+";
      badge.className = "badge badge-demo";
    }
    if (banner) banner.classList.remove("hidden");
    if (liveEl) {
      liveEl.textContent = ss.enabled
        ? "Live OCR ON — waiting for Pos: X Y Z in Star Citizen (r_DisplayInfo 2 or 3)"
        : "Click ENABLE LIVE OCR and turn ON r_DisplayInfo 2 in Star Citizen";
    }
  }

  // Update Big Live Guidance Arrow + Distance + Vertical + Bearing
  if (container._navTarget) {
    const tgt = container._navTarget;
    const arrowRot = container.querySelector("#nav-arrow-rot");
    const steerEl = container.querySelector("#nav-steer-pill");
    const distEl = container.querySelector("#nav-dist-big");
    const vertEl = container.querySelector("#nav-vert-big");
    const hdgEl = container.querySelector("#nav-hdg-big");
    const hintEl = container.querySelector("#nav-sub-hint");

    if (container._livePos) {
      const dx = tgt.x - container._livePos.x;
      const dy = tgt.y - container._livePos.y;
      const dz = tgt.z - container._livePos.z;
      const dist3d = Math.hypot(dx, dy, dz);
      const targetBearing = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
      const hasVec = container._moveHeadingDeg !== null;
      const arrowDeg = hasVec ? (targetBearing - container._moveHeadingDeg + 360) % 360 : targetBearing;

      if (arrowRot) arrowRot.setAttribute("transform", `rotate(${Math.round(arrowDeg)} 105 105)`);
      if (distEl) distEl.textContent = dist3d < 150 ? "ARRIVED!" : fmtDist(dist3d);
      if (vertEl) {
        vertEl.textContent = Math.abs(dz) < 35 ? "● LEVEL" : dz > 0 ? `▲ +${fmtDist(dz)}` : `▼ -${fmtDist(dz)}`;
      }
      if (hdgEl) hdgEl.textContent = `${Math.round(targetBearing)}°`;

      if (steerEl) {
        if (dist3d < 150) {
          steerEl.textContent = `★ ARRIVED (${Math.round(dist3d)} m)`;
          steerEl.className = "verdict-pill verdict-ok";
        } else if (hasVec) {
          steerEl.textContent = steerCallout(arrowDeg);
          steerEl.className =
            arrowDeg <= 20 || arrowDeg >= 340
              ? "verdict-pill verdict-ok"
              : arrowDeg >= 120 && arrowDeg <= 240
                ? "verdict-pill verdict-danger"
                : "verdict-pill verdict-warn";
        } else {
          steerEl.textContent = `HEADING ${Math.round(targetBearing)}° (FLY TO LOCK)`;
          steerEl.className = "verdict-pill verdict-warn";
        }
      }
      if (hintEl) {
        hintEl.textContent = hasVec
          ? `Arrow is locked to your live flight direction • Target XYZ: ${Math.round(tgt.x)}, ${Math.round(tgt.y)}, ${Math.round(tgt.z)}`
          : `Fly forward >15 m so the arrow rotates relative to your nose • Target XYZ: ${Math.round(tgt.x)}, ${Math.round(tgt.y)}, ${Math.round(tgt.z)}`;
      }
    } else {
      if (steerEl) {
        steerEl.textContent = "WAITING FOR r_DisplayInfo 2+";
        steerEl.className = "verdict-pill verdict-warn";
      }
      if (distEl) distEl.textContent = "—";
    }
  }

  // Render saved spots list
  const wps = state.waypoints || [];
  container._waypoints = wps;
  const wpSig = JSON.stringify(wps);
  if (container._lastWpSig !== wpSig) {
    container._lastWpSig = wpSig;
    const list = container.querySelector("#nav-wp-list");
    const kindTag = { waypoint: "📍 WAYPOINT", mining: "⛏ MINING", squad: "👥 SQUAD", medical: "✚ MEDICAL" };
    if (list) {
      list.innerHTML = wps.length
        ? wps
            .map((w) => {
              const hasXYZ = typeof w.x === "number" && typeof w.y === "number" && typeof w.z === "number";
              return `
              <div class="list-item ${w.kind === "medical" ? "combat" : w.kind === "mining" ? "ship" : ""}" style="padding:8px 10px;">
                <div class="kv-row">
                  <div>
                    <span class="badge badge-demo" style="font-size:0.65rem; margin-right:6px;">${kindTag[w.kind] || "SPOT"}</span>
                    <strong>${w.title}</strong>
                  </div>
                  <div class="row" style="gap:5px;">
                    ${hasXYZ ? `<button class="btn btn-sm btn-ok" data-nav-go="${w.id}">🧭 NAVIGATE</button>` : ""}
                    <button class="mini-btn" data-nav-del="${w.id}">✕</button>
                  </div>
                </div>
                ${w.location ? `<div class="mono" style="font-size:0.74rem; color:var(--accent); margin-top:3px;">${w.location}</div>` : ""}
                ${hasXYZ ? `<div class="mono muted" style="font-size:0.72rem;">XYZ: ${Math.round(w.x).toLocaleString()}, ${Math.round(w.y).toLocaleString()}, ${Math.round(w.z).toLocaleString()} m</div>` : ""}
                ${w.notes ? `<div class="muted" style="font-size:0.75rem; margin-top:2px;">${w.notes}</div>` : ""}
              </div>`;
            })
            .join("")
        : `<div class="muted" style="font-size:0.82rem;">Click <strong>📍 CAPTURE LIVE X/Y/Z</strong> to save your current spot, then click <strong>🧭 NAVIGATE</strong> to guide yourself back with the live arrow!</div>`;
    }
  }
}
