/**
 * Dedicated NAV Tab — Live X/Y/Z GPS Guidance Arrow (powered by r_DisplayInfo 2+ OCR)
 * + Saved Spots & Quantum Route Estimator (Stanton & Pyro).
 */
import { createStarMap3D, legDistanceMeters, shortestStopOrder } from "./starmap3d.js";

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
  "Nyx: Nyx I": { sys: "Nyx", x: 18.0, y: -12.0 },
  "Nyx: Delamar (Levski)": { sys: "Nyx", x: -26.0, y: 14.0 },
  "Nyx: Glaciem Ring": { sys: "Nyx", x: 34.0, y: 26.0 },
};

const PLACE_QT_ALIASES = [
  { keys: ["hur-l1", "hur_l1", "green glade"], qtKey: "Stanton: HUR-L1 Green Glade" },
  { keys: ["cru-l1", "cru_l1", "ambitious dream"], qtKey: "Stanton: CRU-L1 Ambitious Dream" },
  { keys: ["arc-l1", "arc_l1", "wide forest"], qtKey: "Stanton: ARC-L1 Wide Forest" },
  { keys: ["mic-l1", "mic_l1", "shallow frontier"], qtKey: "Stanton: MIC-L1 Shallow Frontier" },
  { keys: ["pyro jump", "stanton-pyro"], qtKey: "Stanton: Pyro Jump Point" },
  { keys: ["stanton jump"], qtKey: "Pyro: Stanton Jump Point" },
  { keys: ["hurston", "lorville", "everus", "aberdeen", "klescher", "hdmo", "arial", "magda", "ita"], qtKey: "Stanton: Hurston (Lorville)" },
  { keys: ["grim hex", "grimhex", "daymar", "brio", "kudre", "flyssa", "javelin", "yela", "cellin", "crusader", "orison", "seraphim"], qtKey: "Stanton: Crusader (Orison)" },
  { keys: ["arccorp", "area18", "area 18", "baijini", "lyria", "wala"], qtKey: "Stanton: ArcCorp (Area18)" },
  { keys: ["microtech", "new babbage", "port tressler", "tressler", "smo-18", "smo18", "ghost hollow", "calliope", "clio", "euterpe"], qtKey: "Stanton: microTech (New Babbage)" },
  { keys: ["checkmate", "monox", "pyro ii", "pyr2", "gaslight"], qtKey: "Pyro: Monox (Pyro II)" },
  { keys: ["orbituary", "starlight", "pyr3-l1", "bloom", "pyro iii", "pyr3"], qtKey: "Pyro: Bloom (Pyro III)" },
  { keys: ["terminus", "ruin station", "ruin", "pyro vi", "pyr6"], qtKey: "Pyro: Terminus / Ruin Station" },
  { keys: ["pyro i", "pyr1"], qtKey: "Pyro: Pyro I" },
  { keys: ["pyro iv", "pyr4"], qtKey: "Pyro: Pyro IV" },
  { keys: ["pyro v", "pyr5", "ignis", "vatra", "adir", "fairo", "fuego"], qtKey: "Pyro: Pyro V" },
  { keys: ["delamar", "levski"], qtKey: "Nyx: Delamar (Levski)" },
  { keys: ["glaciem"], qtKey: "Nyx: Glaciem Ring" },
  { keys: ["nyx i", "nyx"], qtKey: "Nyx: Nyx I" },
];

function resolvePlaceQt(name = "", body = "", system = "") {
  const hay = `${name} ${body} ${system}`.toLowerCase();
  if (!hay.trim()) return null;
  for (const row of PLACE_QT_ALIASES) {
    const matched = row.keys.some((k) => {
      const esc = k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`\\b${esc}(?:\\b|\\d)`).test(hay);
    });
    if (matched && QT_LOCATIONS[row.qtKey]) {
      const loc = QT_LOCATIONS[row.qtKey];
      return { qtKey: row.qtKey, sys: loc.sys, qx: loc.x, qy: loc.y };
    }
  }
  return null;
}

const QT_DRIVES = [
  { label: "S1 Military / Fast (VK-00 • ~0.24 Mkm/s)", speed: 0.24 },
  { label: "S1 Balanced (Atlas • ~0.16 Mkm/s)", speed: 0.16 },
  { label: "S2 Military (XL-1 • ~0.26 Mkm/s)", speed: 0.26 },
  { label: "S2 Balanced (Hemera • ~0.19 Mkm/s)", speed: 0.19 },
  { label: "S3 Capital / Heavy (TS-2 • ~0.28 Mkm/s)", speed: 0.28 },
];

function escHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtTime(sec) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m > 0 ? `${m}m ${String(r).padStart(2, "0")}s` : `${r}s`;
}

function nearestOmLabel(dx, dy, dz) {
  // Standard Star Citizen Orbital Marker axes: OM-1 (+Z North), OM-2 (-Z South), OM-3 (+X), OM-4 (-X), OM-5 (+Y), OM-6 (-Y)
  const ax = Math.abs(dx), ay = Math.abs(dy), az = Math.abs(dz);
  if (az >= ax && az >= ay) return dz >= 0 ? "OM-1 (North)" : "OM-2 (South)";
  if (ax >= ay) return dx >= 0 ? "OM-3 (+X)" : "OM-4 (-X)";
  return dy >= 0 ? "OM-5 (+Y)" : "OM-6 (-Y)";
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

function encodeShareCode(wp) {
  const payload = {
    title: String(wp.title || "Saved Spot").slice(0, 80),
    kind: String(wp.kind || "waypoint"),
    location: String(wp.location || "").slice(0, 80),
    zone: String(wp.zone || "").slice(0, 80),
  };
  if (typeof wp.x === "number" && typeof wp.y === "number" && typeof wp.z === "number") {
    payload.x = Math.round(wp.x * 100) / 100;
    payload.y = Math.round(wp.y * 100) / 100;
    payload.z = Math.round(wp.z * 100) / 100;
  }
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  let bin = "";
  bytes.forEach((b) => { bin += String.fromCharCode(b); });
  return "CBWP1:" + btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeShareCode(raw) {
  const cleaned = String(raw || "").trim().replace(/^CBWP1:/i, "");
  if (!cleaned) throw new Error("Empty share code");
  const b64 = cleaned.replace(/-/g, "+").replace(/_/g, "/");
  const pad = b64.length % 4 ? "=".repeat(4 - (b64.length % 4)) : "";
  const bin = atob(b64 + pad);
  const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
  const obj = JSON.parse(new TextDecoder().decode(bytes));
  if (!obj || typeof obj !== "object" || !obj.title) {
    throw new Error("Missing spot title");
  }
  const allowedKinds = new Set(["waypoint", "mining", "squad", "medical"]);
  const out = {
    title: String(obj.title).trim().slice(0, 80),
    kind: allowedKinds.has(obj.kind) ? obj.kind : "waypoint",
    location: String(obj.location || obj.zone || "").trim().slice(0, 80),
    zone: String(obj.zone || obj.location || "").trim().slice(0, 80),
    notes: "Imported via Share Code",
  };
  if (obj.x !== undefined && obj.y !== undefined && obj.z !== undefined) {
    const x = Number(obj.x), y = Number(obj.y), z = Number(obj.z);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      throw new Error("Invalid X/Y/Z coordinates");
    }
    out.x = x;
    out.y = y;
    out.z = z;
  }
  return out;
}

function setGuidanceTarget(container, target, label) {
  container._navTarget = target;
  container.querySelector("#nav-stop-btn")?.classList.remove("hidden");
  const labelEl = container.querySelector("#nav-target-label");
  if (labelEl) labelEl.textContent = label;
  const card = container.querySelector("#nav-target-card");
  const titleEl = container.querySelector("#nav-target-title");
  const metaEl = container.querySelector("#nav-target-meta");
  if (card) card.classList.add("is-active");
  if (titleEl) titleEl.textContent = target?.title || "Active target";
  if (metaEl) {
    const hasXYZ = target && typeof target.x === "number";
    metaEl.textContent = hasXYZ
      ? `XYZ ${Math.round(target.x).toLocaleString()}, ${Math.round(target.y).toLocaleString()}, ${Math.round(target.z).toLocaleString()} m${target.location ? ` • ${target.location}` : ""}`
      : (target?.location || "Waiting for coordinates");
  }
}

function resetSatnavReadouts(container, noteText = "Start guidance and capture a /showlocation or OCR fix to arm dead reckoning.") {
  const setTxt = (id, val) => { const el = container.querySelector(id); if (el) el.textContent = val; };
  setTxt("#nav-dr-dist", "—");
  setTxt("#nav-dr-brg", "—");
  setTxt("#nav-dr-pitch", "—");
  setTxt("#nav-dr-turn", noteText);
  const fixEl = container.querySelector("#nav-satnav-fix");
  if (fixEl) {
    fixEl.textContent = "NO FIX";
    fixEl.className = "badge badge-demo";
  }
  container.querySelector("#nav-pullup")?.classList.add("hidden");
  container.querySelector("#nav-resync-btn")?.classList.add("hidden");
}

function clearGuidanceTarget(container) {
  container._navTarget = null;
  container.querySelector("#nav-stop-btn")?.classList.add("hidden");
  const labelEl = container.querySelector("#nav-target-label");
  if (labelEl) labelEl.textContent = "SELECT A SAVED SPOT OR PLACE TO START GUIDANCE";
  const card = container.querySelector("#nav-target-card");
  const titleEl = container.querySelector("#nav-target-title");
  const metaEl = container.querySelector("#nav-target-meta");
  const badge = container.querySelector("#nav-target-badge");
  if (card) card.classList.remove("is-active");
  if (badge) {
    badge.textContent = "STANDBY";
    badge.className = "badge badge-demo";
  }
  if (titleEl) titleEl.textContent = "No active target";
  if (metaEl) metaEl.textContent = "Choose a saved spot, place, or death marker to lock guidance.";
  const satEl = container.querySelector("#nav-satnav");
  if (satEl && !satEl.dataset.userToggled) satEl.open = false;
  resetSatnavReadouts(container);
}

function activateNavTarget(container, target, opts = {}) {
  if (!target) return;
  const hasXYZ = typeof target.x === "number" && typeof target.y === "number" && typeof target.z === "number";
  const title = target.title || target.name || "Active Target";
  const body = target.body || "";
  const system = target.system || "";
  const location = target.location || (body && system ? `${body} • ${system}` : (body || system || ""));
  const services = Array.isArray(target.services) ? target.services : [];

  if (hasXYZ) {
    setGuidanceTarget(container, { ...target, title, location, isNamedOnly: false }, `GUIDING TO: ${title.toUpperCase()}`);
    const badge = container.querySelector("#nav-target-badge");
    if (badge) {
      badge.textContent = "LOCKED";
      badge.className = "badge badge-live";
    }
    if (system && container._switchMapSystem) {
      container._switchMapSystem(system, title, body);
    }
    opts.onToast?.(`Navigating to "${title}"!`);
    return;
  }

  // Named place / QT target (no exact X/Y/Z yet)
  container._navTarget = { ...target, title, body, system, location, isNamedOnly: true };
  container.querySelector("#nav-stop-btn")?.classList.remove("hidden");
  const labelEl = container.querySelector("#nav-target-label");
  if (labelEl) labelEl.textContent = `QT / BODY TARGET: ${title.toUpperCase()}`;
  const card = container.querySelector("#nav-target-card");
  const badge = container.querySelector("#nav-target-badge");
  const titleEl = container.querySelector("#nav-target-title");
  const metaEl = container.querySelector("#nav-target-meta");
  if (card) card.classList.add("is-active");
  if (badge) {
    badge.textContent = "QT only";
    badge.className = "badge badge-demo";
  }
  if (titleEl) titleEl.textContent = title;
  if (metaEl) {
    metaEl.textContent = [location, services.slice(0, 3).join(", ")].filter(Boolean).join(" • ") || "Named destination";
  }

  const destQt = resolvePlaceQt(title, body, system);
  const srcQt = resolvePlaceQt(container._lastLiveLoc || "", "", "");
  const targetSys = system || destQt?.sys || container._mapSys || "Stanton";
  if (container._switchMapSystem) {
    container._switchMapSystem(targetSys, title, body);
  }
  const insp = container.querySelector("#nav-map-inspector");
  if (insp) {
    const qtSummary = container._updateQtPair?.(srcQt?.qtKey || "", destQt?.qtKey || "") || "";
    const isPlace = (container._placesDb || []).some((p) => p.id === target.id);
    const isWp = (container._waypoints || []).some((w) => w.id === target.id);
    const inspActions = isPlace
      ? `<div class="row" style="gap:6px; flex-wrap:wrap; margin-top:8px;">
           <button class="btn btn-sm btn-ok" data-place-go="${escHtml(target.id)}">NAVIGATE</button>
           <button class="mini-btn" data-place-route="${escHtml(target.id)}">ROUTE</button>
           <button class="mini-btn" data-place-pin="${escHtml(target.id)}">PIN SPOT</button>
         </div>`
      : isWp
        ? `<div class="row" style="gap:6px; flex-wrap:wrap; margin-top:8px;">
             <button class="btn btn-sm btn-ok" data-nav-go="${escHtml(target.id)}">NAVIGATE</button>
             <button class="mini-btn" data-nav-route="${escHtml(target.id)}">ROUTE</button>
           </div>`
        : "";
    insp.classList.remove("hidden");
    insp.innerHTML = `
      <div class="kv-row" style="margin-bottom:4px;">
        <strong style="color:var(--accent);">${escHtml(title)}</strong>
        <button class="mini-btn" id="nav-map-insp-close" title="Close inspector">✕</button>
      </div>
      ${location ? `<div class="muted" style="font-size:0.74rem; margin-bottom:3px;">${escHtml(location)}</div>` : ""}
      ${qtSummary ? `<div class="mono" style="font-size:0.74rem; color:var(--ok); margin-bottom:4px;">${escHtml(qtSummary)}</div>` : ""}
      ${services.length ? `<div class="nav-service-row">${services.map((sv) => `<span class="nav-service-chip">${escHtml(sv)}</span>`).join("")}</div>` : ""}
      ${target.notes ? `<div class="section-note" style="margin-top:4px;">${escHtml(target.notes)}</div>` : ""}
      <div class="section-note" style="margin-top:4px;">Tap <strong>PIN SPOT</strong> when you arrive to capture its exact X/Y/Z for 3D arrow guidance.</div>
      ${inspActions}
    `;
    insp.querySelector("#nav-map-insp-close")?.addEventListener("click", () => {
      container._selectedMapNode = null;
      container._lastMapSig = "";
      insp.classList.add("hidden");
      container._renderSysMap?.(container._lastLiveLoc, container._waypoints, container._lastAstro);
    });
  } else if (destQt?.qtKey) {
    container._updateQtPair?.(srcQt?.qtKey || "", destQt.qtKey);
  }

  const qtText = container.querySelector("#nav-qt-result")?.textContent || "";
  const steerEl = container.querySelector("#nav-steer-pill");
  const distEl = container.querySelector("#nav-dist-big");
  const vertEl = container.querySelector("#nav-vert-big");
  const hdgEl = container.querySelector("#nav-hdg-big");
  const omEl = container.querySelector("#nav-om-callout");
  const hintEl = container.querySelector("#nav-sub-hint");
  if (steerEl) {
    steerEl.textContent = body ? `QT TO ${body.toUpperCase()}` : `QT TO ${title.toUpperCase()}`;
    steerEl.className = "verdict-pill verdict-ok";
  }
  if (distEl) {
    const m = qtText.match(/([\d.]+\s*Mkm)/i);
    distEl.textContent = m ? m[1] : (body || "BODY");
  }
  if (vertEl) vertEl.textContent = system ? system.toUpperCase() : "—";
  if (hdgEl) hdgEl.textContent = "QT";
  if (omEl) omEl.textContent = qtText ? `QT Route: ${qtText}` : (body ? `Target body: ${body}` : "Named destination locked");
  if (hintEl) {
    hintEl.textContent = body
      ? `ON / NEAR ${body.toUpperCase()} — USE PIN SPOT TO SAVE EXACT XYZ FOR 3D ARROW GUIDANCE`
      : "Use PIN SPOT once you arrive to save exact X/Y/Z coordinates for the 3D arrow.";
  }
  resetSatnavReadouts(container, `QT target locked (${body || title}). Capture exact X/Y/Z to arm dead-reckoning arrow.`);
  if (window.innerWidth <= 1279 && card) {
    card.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  opts.onToast?.(`Targeted "${title}"${qtText ? ` • ${qtText}` : ""}`);
}

export function mountNav(container, api) {
  const locOptions = Object.keys(QT_LOCATIONS)
    .map((k) => `<option value="${k}">${k}</option>`)
    .join("");
  const driveOptions = QT_DRIVES.map((d) => `<option value="${d.speed}">${d.label}</option>`).join("");

  container.innerHTML = `
    <div class="nav-console">
      <header class="nav-command">
        <div class="nav-command-main">
          <div class="nav-command-kicker">
            <span class="nav-kicker-label">Navigation Computer</span>
            <span class="badge badge-demo" id="nav-gps-badge">REQUIRES r_DisplayInfo 2+</span>
          </div>
          <div class="nav-live-xyz" id="nav-live-xyz">Waiting for live Pos X / Y / Z from Star Citizen...</div>
        </div>
        <div class="nav-command-actions">
          <button class="btn btn-sm" id="nav-showloc-btn" title="On-demand /showlocation command (posts once in SC Global Chat and copies coordinates to clipboard)">/showlocation</button>
          <button class="btn btn-sm btn-ok" id="nav-enable-ocr">ENABLE LIVE OCR</button>
        </div>
        <div class="nav-req-banner" id="nav-req-banner">
          <strong>Requires Display Info ON:</strong> In Star Citizen press <code>~</code> and type <code>r_DisplayInfo 2</code> (or <code>3</code>) so Citizen Buddy can read your live <strong>X / Y / Z</strong> position and guide you with the arrow.
        </div>
      </header>

      <div class="nav-alert-row">
        <div class="nav-target-card" id="nav-target-card">
          <div class="nav-card-kicker">
            <span class="nav-kicker-label">Active Target</span>
            <span class="badge badge-demo" id="nav-target-badge">STANDBY</span>
          </div>
          <div class="nav-card-title" id="nav-target-title">No active target</div>
          <div class="nav-card-meta" id="nav-target-meta">Choose a saved spot, place, or death marker to lock guidance.</div>
        </div>
        <div class="nav-death-card is-empty" id="nav-death-card">
          <div class="nav-card-kicker">
            <span class="nav-kicker-label">Last Known Death</span>
            <span class="badge badge-off" id="nav-death-badge">NONE</span>
          </div>
          <div class="nav-card-title" id="nav-death-title">No death marker yet</div>
          <div class="nav-card-meta" id="nav-death-meta">Citizen Buddy stores the last death location automatically when coordinates are available.</div>
          <button class="btn btn-sm btn-danger hidden" id="nav-death-guide-btn">GUIDE TO DEATH MARKER</button>
        </div>
      </div>

      <div class="nav-hero">
        <section class="panel nav-map-panel">
          <div class="panel-head">
            <span class="panel-title">System Map</span>
            <div class="chip-bar">
              <button class="mini-btn active" data-map-mode="3d">3D</button>
              <button class="mini-btn" data-map-mode="2d">2D</button>
              <button class="mini-btn active" data-map-sys="Stanton">STANTON</button>
              <button class="mini-btn" data-map-sys="Pyro">PYRO</button>
              <button class="mini-btn" data-map-sys="Nyx">NYX</button>
            </div>
          </div>
          <div class="nav-map-stage">
            <canvas id="nav-sys-map-3d" class="sys-map-3d" aria-label="Interactive 3D star map"></canvas>
            <svg id="nav-sys-map" viewBox="0 0 360 210" class="sys-map-svg hidden" role="img" aria-label="Interactive 2D system map"></svg>
          </div>
          <div class="nav-map-legend" id="nav-map-legend">
            <span class="nav-legend-item"><span class="nav-legend-dot live"></span>Live body</span>
            <span class="nav-legend-item"><span class="nav-legend-dot"></span>Daylight</span>
            <span class="nav-legend-item"><span class="nav-legend-dot death"></span>Death</span>
            <span class="nav-legend-item"><span class="nav-legend-dot spot"></span>Saved spots</span>
            <span class="section-note">Tap a planet, moon, or station to inspect spots, services, and QT estimate.</span>
          </div>
          <div id="nav-map-inspector" class="list-item ship hidden nav-map-inspector"></div>

          <div class="nav-qt-block">
            <div class="panel-head">
              <span class="panel-title">Quantum Route</span>
              <span class="panel-sub">STANTON, PYRO &amp; NYX</span>
            </div>
            <div class="nav-qt-grid">
              <div>
                <div class="kv-label">From</div>
                <select class="select" id="nav-qt-from">${locOptions}</select>
              </div>
              <div>
                <div class="kv-label">To</div>
                <select class="select" id="nav-qt-to">${locOptions}</select>
              </div>
            </div>
            <div class="row" style="gap:8px; align-items:flex-end; flex-wrap:wrap;">
              <div style="flex:1; min-width:180px;">
                <div class="kv-label">Quantum Drive Class</div>
                <select class="select" id="nav-qt-drive">${driveOptions}</select>
              </div>
              <div class="verdict-pill verdict-ok" id="nav-qt-result" style="min-width:170px;">0.0 Mkm • 0s</div>
            </div>
          </div>
        </section>

        <section class="panel nav-hud-panel">
          <div class="panel-head">
            <span class="panel-title">Guidance HUD</span>
            <button class="btn btn-sm btn-danger hidden" id="nav-stop-btn">STOP NAV</button>
          </div>

          <div class="nav-hud-target" id="nav-target-label">SELECT A SAVED SPOT OR PLACE TO START GUIDANCE</div>

          <div class="nav3d-stage" style="margin:0 auto;">
            <div class="nav3d-ring">
              <svg viewBox="0 0 220 220" width="220" height="220" class="nav3d-grid-svg">
                <defs>
                  <radialGradient id="navHoloBg" cx="50%" cy="45%" r="55%">
                    <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.22" />
                    <stop offset="65%" stop-color="#071322" stop-opacity="0.72" />
                    <stop offset="100%" stop-color="#040a12" stop-opacity="0.96" />
                  </radialGradient>
                </defs>
                <circle cx="110" cy="110" r="102" fill="url(#navHoloBg)" stroke="var(--accent)" stroke-opacity="0.65" stroke-width="2" />
                <circle cx="110" cy="110" r="84" fill="none" stroke="var(--accent)" stroke-opacity="0.32" stroke-width="1.4" stroke-dasharray="5 5" />
                <ellipse cx="110" cy="110" rx="84" ry="30" fill="none" stroke="var(--accent)" stroke-opacity="0.22" stroke-width="1" />
                <ellipse cx="110" cy="110" rx="30" ry="84" fill="none" stroke="var(--accent)" stroke-opacity="0.18" stroke-width="1" />
                <circle cx="110" cy="110" r="42" fill="none" stroke="var(--panel-border)" stroke-width="1" />
                <text x="110" y="21" text-anchor="middle" fill="var(--accent)" font-size="11" font-weight="800" font-family="monospace">FWD</text>
                <text x="202" y="114" text-anchor="middle" fill="var(--muted)" font-size="10" font-family="monospace">R</text>
                <text x="110" y="207" text-anchor="middle" fill="var(--muted)" font-size="10" font-family="monospace">BACK</text>
                <text x="18" y="114" text-anchor="middle" fill="var(--muted)" font-size="10" font-family="monospace">L</text>
              </svg>
              <div class="nav3d-shadow" id="nav-arrow-shadow"></div>
              <div class="nav3d-arrow-wrap" id="nav-arrow-3d">
                <svg viewBox="0 0 140 160" width="136" height="156" class="nav3d-arrow-svg">
                  <defs>
                    <linearGradient id="facetLeft" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.95" />
                      <stop offset="32%" stop-color="var(--accent)" stop-opacity="1" />
                      <stop offset="100%" stop-color="#0f2942" stop-opacity="0.95" />
                    </linearGradient>
                    <linearGradient id="facetRight" x1="100%" y1="0%" x2="0%" y2="100%">
                      <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.92" />
                      <stop offset="55%" stop-color="#0b1d30" stop-opacity="0.96" />
                      <stop offset="100%" stop-color="#050d17" stop-opacity="1" />
                    </linearGradient>
                    <linearGradient id="facetBase" x1="0%" y1="0%" x2="0%" y2="100%">
                      <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.85" />
                      <stop offset="100%" stop-color="#040910" stop-opacity="0.95" />
                    </linearGradient>
                  </defs>
                  <polygon points="70,18 118,136 70,114 22,136" transform="translate(0,10)" fill="rgba(4,10,18,0.88)" stroke="var(--accent)" stroke-opacity="0.45" stroke-width="1.2" />
                  <polygon points="70,12 70,108 22,132" fill="url(#facetLeft)" stroke="rgba(255,255,255,0.85)" stroke-width="1.4" stroke-linejoin="round" />
                  <polygon points="70,12 118,132 70,108" fill="url(#facetRight)" stroke="var(--accent)" stroke-width="1.4" stroke-linejoin="round" />
                  <polygon points="70,108 118,132 70,122 22,132" fill="url(#facetBase)" stroke="rgba(255,255,255,0.4)" stroke-width="1" />
                  <line x1="70" y1="14" x2="70" y2="108" stroke="#ffffff" stroke-width="2.2" stroke-linecap="round" opacity="0.9" />
                  <circle cx="70" cy="84" r="7" fill="#07101c" stroke="#ffffff" stroke-width="2" />
                  <circle cx="70" cy="84" r="3" fill="var(--accent)" />
                </svg>
              </div>
            </div>
          </div>

          <div class="verdict-pill verdict-ok" id="nav-steer-pill" style="min-width:220px; font-size:1rem; align-self:center;">
            READY FOR TARGET
          </div>

          <div class="nav-metric-row">
            <div class="nav-metric">
              <div class="kv-label">DISTANCE</div>
              <div class="metric-val metric-val-ok" id="nav-dist-big">—</div>
            </div>
            <div class="nav-metric">
              <div class="kv-label">VERTICAL</div>
              <div class="metric-val" id="nav-vert-big">—</div>
            </div>
            <div class="nav-metric">
              <div class="kv-label">BEARING</div>
              <div class="metric-val metric-val-accent" id="nav-hdg-big">—</div>
            </div>
          </div>

          <div class="mono muted" id="nav-om-callout" style="font-size:0.78rem; text-align:center; color:var(--accent); font-weight:700;"></div>
          <div class="mono muted" id="nav-sub-hint" style="font-size:0.74rem; text-align:center;">
            Fly forward at least 15 m after starting navigation so the arrow locks onto your ship's live direction.
          </div>

          <div class="panel-head" id="nav-astro-panel">
            <span class="panel-title">Local Solar Time</span>
            <span class="badge badge-demo" id="nav-astro-phase">WAITING FOR BODY</span>
          </div>
          <div class="nav-astro-strip">
            <div class="nav-metric">
              <div class="kv-label" id="nav-astro-body">LOCAL TIME</div>
              <div class="metric-val metric-val-accent" id="nav-astro-time">—</div>
            </div>
            <div class="nav-metric">
              <div class="kv-label">SUNRISE IN</div>
              <div class="metric-val metric-val-ok" id="nav-astro-sunrise">—</div>
            </div>
            <div class="nav-metric">
              <div class="kv-label">SUNSET IN</div>
              <div class="metric-val metric-val-warn" id="nav-astro-sunset">—</div>
            </div>
          </div>
          <div class="section-note" id="nav-astro-note">
            Land on or orbit a Stanton, Pyro, or Nyx planet/moon for live local time &amp; sunrise/sunset countdowns.
          </div>

          <details class="nav-satnav" id="nav-satnav">
            <summary class="panel-head" style="list-style:none; cursor:pointer; margin:0;">
              <span class="panel-title"><span class="nav-chevron" aria-hidden="true"></span>Dead-Reckoning Satnav</span>
              <span class="badge badge-demo" id="nav-satnav-fix">NO FIX</span>
            </summary>
            <div class="col" style="gap:8px; margin-top:8px;">
              <div class="nav-metric-row">
                <div class="nav-metric"><div class="kv-label">DR DIST</div><div class="metric-val" id="nav-dr-dist">—</div></div>
                <div class="nav-metric"><div class="kv-label">DR BEARING</div><div class="metric-val metric-val-accent" id="nav-dr-brg">—</div></div>
                <div class="nav-metric"><div class="kv-label">PITCH / ALT</div><div class="metric-val" id="nav-dr-pitch">—</div></div>
              </div>
              <div class="section-note" id="nav-dr-turn">Start guidance and capture a /showlocation or OCR fix to arm dead reckoning.</div>
              <div class="warning-strip hidden" id="nav-pullup" style="position:static; transform:none; pointer-events:none;">⚠ LOW-ALTITUDE PULL UP</div>
              <button class="btn btn-sm btn-warn hidden" id="nav-resync-btn">RE-SYNC FIX</button>
            </div>
          </details>
        </section>
      </div>

      <details class="panel nav-collapsible" id="nav-route-panel">
        <summary class="panel-head" style="list-style:none; cursor:pointer; margin:0;">
          <span class="panel-title"><span class="nav-chevron" aria-hidden="true"></span>Multi-Stop Route Planner</span>
          <span class="panel-sub nav-route-count" id="nav-route-total">0 stops</span>
        </summary>
        <div class="col" style="gap:8px; margin-top:8px;">
          <div class="row" style="gap:8px; flex-wrap:wrap;">
            <button class="btn btn-sm" id="nav-route-add-target">ADD ACTIVE TARGET</button>
            <button class="btn btn-sm" id="nav-route-add-contracts">ADD CONTRACTS</button>
            <button class="btn btn-ok btn-sm" id="nav-route-plan">PLAN SHORTEST ORDER</button>
            <button class="btn btn-sm" id="nav-route-next">NEXT LEG</button>
            <button class="btn btn-sm btn-danger" id="nav-route-clear">CLEAR</button>
          </div>
          <div class="scroll-list" id="nav-route-list" style="max-height:180px;"></div>
        </div>
      </details>

      <div class="nav-work-tabs chip-bar" id="nav-work-tabs">
        <button class="mini-btn active" data-nav-work="spots">SAVED SPOTS</button>
        <button class="mini-btn" data-nav-work="places">PLACES &amp; POIs</button>
      </div>

      <div class="nav-workspace">
        <section class="panel nav-work-pane is-active" id="nav-spots-pane" data-nav-pane="spots">
          <div class="panel-head">
            <span class="panel-title">Saved Spots</span>
            <div class="row" style="gap:6px; flex-wrap:wrap;">
              <button class="btn btn-sm" id="nav-import-toggle" title="Import a shared spot code">IMPORT CODE</button>
              <button class="btn btn-sm" id="nav-capture-xyz">CAPTURE LIVE X/Y/Z</button>
            </div>
          </div>

          <div class="nav-import-row hidden" id="nav-import-row">
            <input class="input mono" id="nav-import-input" placeholder="Paste CBWP1:... share code here" style="flex:1;" />
            <button class="btn btn-sm btn-ok" id="nav-import-go">IMPORT</button>
            <button class="mini-btn" id="nav-import-cancel" title="Cancel import">✕</button>
          </div>

          <div class="nav-save-grid">
            <select class="select" id="nav-wp-kind">
              <option value="mining">Mining Spot</option>
              <option value="waypoint">Waypoint</option>
              <option value="squad">Squadmate</option>
              <option value="medical">Medical / Rescue</option>
            </select>
            <input class="input" id="nav-wp-title" placeholder="Spot Name (e.g. Quant Rock, Wreck, Cave)" />
          </div>
          <div class="kv-label" style="margin-bottom:-4px;">Your current position (X / Y / Z meters)</div>
          <div class="nav-xyz-grid">
            <input class="input" id="nav-wp-x" type="number" step="any" placeholder="X (m)" />
            <input class="input" id="nav-wp-y" type="number" step="any" placeholder="Y (m)" />
            <input class="input" id="nav-wp-z" type="number" step="any" placeholder="Z (m)" />
          </div>
          <div class="nav-note-grid">
            <input class="input" id="nav-wp-loc" placeholder="Zone / Moon" />
            <input class="input" id="nav-wp-notes" placeholder="Notes (ore %, ship, callsign...)" />
            <div class="nav-note-actions">
              <button class="btn btn-sm" id="nav-use-live-xyz" type="button" title="Fill X/Y/Z with your current live position">USE LIVE XYZ</button>
              <button class="btn btn-ok" id="nav-wp-save">+ SAVE</button>
            </div>
          </div>

          <div class="chip-bar" id="nav-wp-filters">
            ${[
              ["all", "ALL"],
              ["death", "DEATH"],
              ["mining", "MINING"],
              ["waypoint", "WAYPOINT"],
              ["squad", "SQUAD"],
              ["medical", "MEDICAL"],
            ].map(([k, lbl], i) => `<button class="mini-btn ${i === 0 ? "active" : ""}" data-wp-filter="${k}">${lbl}</button>`).join("")}
          </div>

          <div class="scroll-list" id="nav-wp-list"></div>
        </section>

        <section class="panel nav-work-pane" id="nav-places-panel" data-nav-pane="places">
          <div class="panel-head">
            <span class="panel-title">Places, Outposts, Caves &amp; POIs</span>
            <span class="panel-sub" id="nav-places-count">Loading...</span>
          </div>
          <input class="input" id="nav-place-search" placeholder="Search place, moon, cave, wreck, or service (e.g. Daymar, Refinery, Cave, Grim HEX)..." />
          <div class="chip-bar" id="nav-place-chips">
            ${[
              ["all", "ALL"],
              ["saved", "BOOKMARKS"],
              ["city", "CITIES"],
              ["station", "STATIONS"],
              ["lagrange", "LAGRANGE"],
              ["outpost", "OUTPOSTS"],
              ["cave", "CAVES"],
              ["wreck", "WRECKS"],
              ["poi", "POIs"],
            ].map(([k, lbl], i) => `<button class="mini-btn ${i === 0 ? "active" : ""}" data-place-type="${k}">${lbl}</button>`).join("")}
          </div>
          <div class="nav-places-list" id="nav-places-list"></div>
        </section>
      </div>
    </div>
  `;

  container._livePos = null;
  container._moveHeadingDeg = null;
  container._navTarget = null;
  container._waypoints = [];
  container._lastLiveLoc = "";
  container._navWorkTab = "spots";

  const qtFrom = container.querySelector("#nav-qt-from");
  const qtTo = container.querySelector("#nav-qt-to");
  const qtDrive = container.querySelector("#nav-qt-drive");
  if (qtTo && qtTo.options.length > 1) qtTo.selectedIndex = 1;
  const calcQt = () => {
    const a = QT_LOCATIONS[qtFrom.value];
    const b = QT_LOCATIONS[qtTo.value];
    const speed = Number(qtDrive.value) || 0.2;
    const resEl = container.querySelector("#nav-qt-result");
    if (!a || !b || !resEl) return "";
    const fromShort = (qtFrom.value.split(": ")[1] || qtFrom.value).replace(/\s*\([^)]*\)$/, "").trim();
    if (a.sys !== b.sys) {
      const txt = `JUMP GATE REQUIRED (${a.sys} ↔ ${b.sys} • from ${fromShort})`;
      resEl.textContent = txt;
      resEl.className = "verdict-pill verdict-warn";
      return txt;
    }
    const dist = Math.hypot(a.x - b.x, a.y - b.y);
    const secs = dist > 0 ? dist / speed + 14 : 0;
    const txt = `${dist.toFixed(1)} Mkm • ~${fmtTime(secs)} • from ${fromShort}`;
    resEl.textContent = txt;
    resEl.className = "verdict-pill verdict-ok";
    return txt;
  };
  container._updateQtPair = (fromKey, toKey) => {
    if (fromKey && QT_LOCATIONS[fromKey] && qtFrom) qtFrom.value = fromKey;
    if (toKey && QT_LOCATIONS[toKey] && qtTo) qtTo.value = toKey;
    return calcQt();
  };
  [qtFrom, qtTo, qtDrive].forEach((el) => el?.addEventListener("change", calcQt));
  calcQt();

  container.querySelector("#nav-showloc-btn")?.addEventListener("click", async () => {
    if (api.getSettings?.().cockpit_lock) {
      api.toast("Cockpit is LOCKED — double-tap 🔒 Locked to unlock");
      return;
    }
    if (!confirm("Send /showlocation once in Star Citizen chat?\n\nNote: This posts in your active Star Citizen chat channel (Global Chat if open) and reads the coordinates Star Citizen copies to your clipboard.")) {
      return;
    }
    const btn = container.querySelector("#nav-showloc-btn");
    if (btn) { btn.disabled = true; btn.textContent = "Reading..."; }
    try {
      const res = await fetch("/api/nav/showlocation", { method: "POST" }).then((r) => r.json()).catch(() => ({}));
      if (res.found && typeof res.x === "number") {
        container._livePos = { x: res.x, y: res.y, z: res.z, zone: container._lastLiveLoc || "" };
        const xEl = container.querySelector("#nav-wp-x");
        const yEl = container.querySelector("#nav-wp-y");
        const zEl = container.querySelector("#nav-wp-z");
        const lEl = container.querySelector("#nav-wp-loc");
        if (xEl) xEl.value = res.x;
        if (yEl) yEl.value = res.y;
        if (zEl) zEl.value = res.z;
        if (lEl && !lEl.value) lEl.value = container._lastLiveLoc || "";
        const liveEl = container.querySelector("#nav-live-xyz");
        if (liveEl) {
          liveEl.textContent = `Snapshot (/showlocation): X ${Math.round(res.x).toLocaleString()} • Y ${Math.round(res.y).toLocaleString()} • Z ${Math.round(res.z).toLocaleString()} m`;
        }
        api.toast(`📍 ${res.message} — ready to Save Spot!`);
      } else {
        api.toast(res.message || res.error || "No coordinates received");
      }
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = "/showlocation"; }
    }
  });

  container._mapSys = "Stanton";
  container._selectedMapNode = null;
  container._placesDb = [];
  container._bookmarks = new Set();

  const renderPlacesList = () => {
    const listEl = container.querySelector("#nav-places-list");
    const cntEl = container.querySelector("#nav-places-count");
    if (!listEl) return;
    const q = (container.querySelector("#nav-place-search")?.value || "").trim().toLowerCase();
    const pType = container._placeTypeFilter || "all";
    const filtered = (container._placesDb || []).filter((p) => {
      if (pType === "saved" && !container._bookmarks.has(p.id)) return false;
      if (pType !== "all" && pType !== "saved" && p.type !== pType) return false;
      if (q) {
        const hay = `${p.name} ${p.body} ${p.system} ${p.type} ${(p.services || []).join(" ")} ${p.notes || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    if (cntEl) cntEl.textContent = `${filtered.length} of ${(container._placesDb || []).length} places`;
    listEl.innerHTML = filtered.length
      ? filtered
          .map((p) => {
            const hasXYZ = typeof p.x === "number" && typeof p.y === "number" && typeof p.z === "number";
            const isBm = container._bookmarks.has(p.id);
            const links = (p.links || []).filter((u) => /^https?:\/\//i.test(u));
            return `
              <div class="list-item nav-place-card ${p.type === "cave" || p.type === "wreck" ? "combat" : p.type === "lagrange" || p.type === "station" ? "ship" : "contract"}">
                <div class="nav-place-top">
                  <div style="min-width:0; flex:1;">
                    <div class="row" style="gap:8px; align-items:center; flex-wrap:wrap;">
                      <span class="nav-type-pill">${escHtml((p.type || "poi").toUpperCase())}</span>
                      <span class="nav-place-name">${escHtml(p.name)}</span>
                      ${!hasXYZ ? `<span class="badge badge-demo">QT only</span>` : ""}
                    </div>
                    <div class="nav-place-sub">${escHtml(p.body ? `${p.body} • ${p.system}` : p.system)}</div>
                  </div>
                  <button class="btn btn-ok nav-place-primary-btn" data-place-go="${escHtml(p.id)}">NAVIGATE</button>
                </div>
                <div class="nav-place-subactions">
                  <button class="mini-btn" data-place-route="${escHtml(p.id)}" title="Add to Multi-Stop Route Planner">ROUTE</button>
                  <button class="mini-btn" data-place-pin="${escHtml(p.id)}" title="Pre-fill Saved Spots with this place and live X/Y/Z">PIN SPOT</button>
                  <button class="mini-btn ${isBm ? "active" : ""}" data-place-bm="${escHtml(p.id)}" title="Bookmark place">${isBm ? "★" : "☆"}</button>
                </div>
                ${(p.services || []).length ? `<div class="nav-service-row">${p.services.map((sv) => `<span class="nav-service-chip">${escHtml(sv)}</span>`).join("")}</div>` : ""}
                ${p.notes ? `<div class="section-note" style="margin-top:6px;">${escHtml(p.notes)}</div>` : ""}
                ${links.length ? `<div style="margin-top:6px;"><a href="${escHtml(links[0])}" target="_blank" rel="noopener noreferrer" style="font-size:0.74rem; color:var(--accent);">Reference Guide</a></div>` : ""}
              </div>
            `;
          })
          .join("")
      : `<div class="nav-empty">No places matched your filter. Expand with <code>tools/build_locations.py</code>.</div>`;
  };
  container._renderPlacesList = renderPlacesList;

  fetch("/api/locations/db")
    .then((r) => r.json())
    .then((d) => {
      if (d && d.db && Array.isArray(d.db.places)) container._placesDb = d.db.places;
      if (d && Array.isArray(d.bookmarks)) container._bookmarks = new Set(d.bookmarks);
      renderPlacesList();
    })
    .catch(() => {});

  container.querySelector("#nav-place-search")?.addEventListener("input", renderPlacesList);
  container.querySelectorAll("[data-place-type]").forEach((btn) => {
    btn.addEventListener("click", () => {
      container._placeTypeFilter = btn.dataset.placeType;
      container.querySelectorAll("[data-place-type]").forEach((b) => b.classList.toggle("active", b === btn));
      renderPlacesList();
    });
  });

  container.querySelectorAll("[data-nav-work]").forEach((btn) => {
    btn.addEventListener("click", () => {
      container._navWorkTab = btn.dataset.navWork || "spots";
      container.querySelectorAll("[data-nav-work]").forEach((b) => b.classList.toggle("active", b === btn));
      container.querySelectorAll("[data-nav-pane]").forEach((pane) => {
        pane.classList.toggle("is-active", pane.dataset.navPane === container._navWorkTab);
      });
    });
  });

  const renderSysMap = (locStr = "", wps = [], astro = null) => {
    const svg = container.querySelector("#nav-sys-map");
    if (!svg) return;
    const sys = container._mapSys || "Stanton";
    const MAPS = {
      Stanton: [
        { name: "Stanton Star", keys: [], x: 180, y: 105, r: 9, col: "#ffb020", star: true },
        { name: "Hurston", qt: "Stanton: Hurston (Lorville)", keys: ["hurston", "lorville", "arial", "aberdeen", "magda", "ita"], x: 232, y: 108, r: 6, col: "#d97706" },
        { name: "HUR-L1", qt: "Stanton: HUR-L1 Green Glade", keys: ["hur-l1", "hur_l1"], x: 198, y: 78, r: 3.2, col: "#94a3b8", small: true },
        { name: "Aberdeen", qt: "Stanton: Hurston (Lorville)", keys: ["aberdeen", "klescher"], x: 262, y: 86, r: 3.2, col: "#f59e0b", small: true },
        { name: "Crusader", qt: "Stanton: Crusader (Orison)", keys: ["crusader", "orison", "seraphim"], x: 112, y: 100, r: 7, col: "#60a5fa" },
        { name: "Daymar", qt: "Stanton: Crusader (Orison)", keys: ["daymar", "brio"], x: 74, y: 68, r: 3.4, col: "#fbbf24", small: true },
        { name: "Yela", qt: "Stanton: Crusader (Orison)", keys: ["yela", "grim hex", "grimhex"], x: 74, y: 128, r: 3.4, col: "#93c5fd", small: true },
        { name: "CRU-L1", qt: "Stanton: CRU-L1 Ambitious Dream", keys: ["cru-l1", "cru_l1"], x: 148, y: 72, r: 3.2, col: "#94a3b8", small: true },
        { name: "ArcCorp", qt: "Stanton: ArcCorp (Area18)", keys: ["arccorp", "area18", "area 18", "lyria", "wala", "baijini"], x: 245, y: 160, r: 6, col: "#f43f5e" },
        { name: "ARC-L1", qt: "Stanton: ARC-L1 Wide Forest", keys: ["arc-l1", "arc_l1"], x: 222, y: 146, r: 3.2, col: "#94a3b8", small: true },
        { name: "microTech", qt: "Stanton: microTech (New Babbage)", keys: ["microtech", "new babbage", "calliope", "clio", "euterpe", "tressler"], x: 264, y: 42, r: 6, col: "#38bdf8" },
        { name: "MIC-L1", qt: "Stanton: MIC-L1 Shallow Frontier", keys: ["mic-l1", "mic_l1"], x: 240, y: 58, r: 3.2, col: "#94a3b8", small: true },
        { name: "Pyro Jump", qt: "Stanton: Pyro Jump Point", keys: ["pyro jump", "stanton-pyro"], x: 56, y: 152, r: 4.5, col: "#a855f7" },
      ],
      Pyro: [
        { name: "Pyro Star", keys: [], x: 180, y: 105, r: 10, col: "#ef4444", star: true },
        { name: "Pyro I", qt: "Pyro: Pyro I", keys: ["pyro i", "pyr1"], x: 210, y: 100, r: 4.5, col: "#f97316" },
        { name: "Monox", qt: "Pyro: Monox (Pyro II)", keys: ["monox", "pyro ii", "pyr2", "checkmate", "gaslight"], x: 132, y: 82, r: 5.5, col: "#fb923c" },
        { name: "Bloom", qt: "Pyro: Bloom (Pyro III)", keys: ["bloom", "pyro iii", "pyr3", "orbituary", "starlight"], x: 244, y: 138, r: 6, col: "#34d399" },
        { name: "Pyro V", qt: "Pyro: Pyro V", keys: ["pyro v", "pyr5", "ignis", "vatra", "adir", "fairo", "fuego"], x: 282, y: 56, r: 6.5, col: "#fbbf24" },
        { name: "Terminus / Ruin", qt: "Pyro: Terminus / Ruin Station", keys: ["terminus", "ruin station", "pyro vi", "pyr6"], x: 64, y: 48, r: 6, col: "#f43f5e" },
        { name: "Stanton Jump", qt: "Pyro: Stanton Jump Point", keys: ["stanton jump"], x: 278, y: 168, r: 4.5, col: "#38bdf8" },
      ],
      Nyx: [
        { name: "Nyx Star", keys: [], x: 180, y: 105, r: 8, col: "#fde047", star: true },
        { name: "Nyx I", keys: ["nyx i"], x: 228, y: 92, r: 5.5, col: "#94a3b8" },
        { name: "Delamar / Levski", keys: ["delamar", "levski"], x: 112, y: 126, r: 6.5, col: "#38bdf8" },
        { name: "Glaciem Ring", keys: ["glaciem"], x: 256, y: 148, r: 5, col: "#22d3ee" },
      ],
    };
    const matchNode = (text, keys) => {
      const low = (text || "").toLowerCase();
      if (!low || !keys || !keys.length) return false;
      return keys.some((k) => new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\b|\\d)`).test(low));
    };
    const nodes = MAPS[sys] || MAPS.Stanton;
    container._currentMapNodes = nodes;
    const deathWp = (wps || []).find((w) => w.id === "wp_last_death") || (wps || []).find((w) => w.kind === "death");
    const deathTxt = (deathWp && (deathWp.location || deathWp.zone)) || "";
    const normalWps = (wps || []).filter((w) => w.kind !== "death");
    const mapSig = `${sys}|${container._selectedMapNode || ""}|${locStr}|${deathTxt}|${astro && astro.known ? `${astro.phase}:${astro.body}` : ""}|${normalWps.map((w) => `${w.id}:${w.location || ""}:${w.zone || ""}`).join(",")}`;
    if (container._lastMapSig === mapSig && svg.childNodes.length) return;
    container._lastMapSig = mapSig;

    const grid = [];
    for (let x = 20; x < 360; x += 20) {
      grid.push(`<line x1="${x}" y1="0" x2="${x}" y2="210" stroke="rgba(56,189,248,0.07)" />`);
    }
    for (let y = 15; y < 210; y += 20) {
      grid.push(`<line x1="0" y1="${y}" x2="360" y2="${y}" stroke="rgba(56,189,248,0.07)" />`);
    }
    const rings = [42, 82, 126]
      .map((r) => `<circle cx="180" cy="105" r="${r}" fill="none" stroke="rgba(56,189,248,0.18)" stroke-dasharray="3 4" />`)
      .join("");
    const star = nodes.find((n) => n.star);
    const starGlow = star
      ? `<circle cx="${star.x}" cy="${star.y}" r="${star.r + 16}" fill="${star.col}" opacity="0.16" />
         <circle cx="${star.x}" cy="${star.y}" r="${star.r + 8}" fill="${star.col}" opacity="0.22" />`
      : "";
    const dots = nodes
      .map((n, idx) => {
        const isHere = !n.star && matchNode(locStr, n.keys);
        const isDeath = !n.star && matchNode(deathTxt, n.keys);
        const isSel = container._selectedMapNode === n.name;
        const spotCount = !n.star ? normalWps.filter((w) => matchNode(`${w.location || ""} ${w.zone || ""}`, n.keys)).length : 0;
        const dayBadge = isHere && astro && astro.known ? (astro.phase === "NIGHT" ? "N" : "D") : "";
        return `
          <g data-map-node-idx="${idx}" style="cursor:${n.star ? "default" : "pointer"};">
            ${n.star ? "" : `<circle cx="${n.x}" cy="${n.y}" r="${n.small ? 7 : 9}" fill="transparent" />`}
            ${isSel ? `<circle cx="${n.x}" cy="${n.y}" r="${n.r + 9}" fill="none" stroke="var(--accent)" stroke-width="1.5" stroke-dasharray="3 2" />` : ""}
            ${isHere ? `<circle cx="${n.x}" cy="${n.y}" r="${n.r + 6}" fill="none" stroke="#39d98a" stroke-width="2" />` : ""}
            ${dayBadge ? `<text x="${n.x + n.r + 5}" y="${n.y + 4}" fill="#fde68a" font-size="8" font-family="monospace" font-weight="800">${dayBadge}</text>` : ""}
            ${isDeath ? `<circle cx="${n.x + 10}" cy="${n.y - 8}" r="3.2" fill="#ff4d6d" />` : ""}
            ${spotCount > 0 ? `<text x="${n.x - 14}" y="${n.y - 6}" fill="#38bdf8" font-size="9" font-weight="700">${spotCount}</text>` : ""}
            <circle cx="${n.x}" cy="${n.y}" r="${n.r}" fill="${n.col}" />
            <text x="${n.x}" y="${n.y + n.r + (n.small ? 9 : 11)}" text-anchor="middle" fill="${isHere ? "#39d98a" : (n.small ? "#94a3b8" : "#cbd5e1")}" font-size="${n.small ? 7.5 : 9}" font-family="monospace">${n.name}</text>
          </g>
        `;
      })
      .join("");
    svg.innerHTML = `<rect width="360" height="210" fill="transparent" />${grid.join("")}${starGlow}${rings}${dots}`;
  };
  container._renderSysMap = renderSysMap;

  container.querySelector("#nav-sys-map")?.addEventListener("click", (e) => {
    const g = e.target.closest("[data-map-node-idx]");
    if (!g) return;
    const node = (container._currentMapNodes || [])[Number(g.dataset.mapNodeIdx)];
    if (!node || node.star) return;
    container._selectedMapNode = node.name;
    const insp = container.querySelector("#nav-map-inspector");
    if (!insp) return;
    const matchNode = (text) => {
      const low = (text || "").toLowerCase();
      return (node.keys || []).some((k) => new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\b|\\d)`).test(low));
    };
    const spots = (container._waypoints || []).filter((w) => matchNode(`${w.location || ""} ${w.zone || ""} ${w.title || ""}`));
    const pois = (container._placesDb || []).filter((p) => matchNode(`${p.body || ""} ${p.name || ""}`));
    let qtText = "";
    if (node.qt && QT_LOCATIONS[node.qt]) {
      const curLocNode = (container._currentMapNodes || []).find((m) => !m.star && m.qt && matchNode.length && (m.keys || []).some((k) => (container._lastLiveLoc || "").toLowerCase().includes(k)));
      const fromKey = (curLocNode && curLocNode.qt) || qtFrom?.value || Object.keys(QT_LOCATIONS)[0];
      const a = QT_LOCATIONS[fromKey], b = QT_LOCATIONS[node.qt];
      if (a && b && a.sys === b.sys) {
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const speed = Number(qtDrive?.value) || 0.24;
        qtText = `QT from ${fromKey.split(": ")[1] || fromKey}: ${dist.toFixed(1)} Mkm (~${fmtTime(dist > 0 ? dist / speed + 14 : 0)})`;
      }
    }
    insp.classList.remove("hidden");
    insp.innerHTML = `
      <div class="kv-row" style="margin-bottom:4px;">
        <strong style="color:var(--accent);">${escHtml(node.name)}</strong>
        <button class="mini-btn" id="nav-map-insp-close" title="Close inspector">✕</button>
      </div>
      ${qtText ? `<div class="mono" style="font-size:0.74rem; color:var(--ok); margin-bottom:4px;">${escHtml(qtText)}</div>` : ""}
      <div class="muted" style="font-size:0.74rem;">
        <strong>Saved Spots (${spots.length}):</strong> ${spots.length ? spots.map((s) => escHtml(s.title)).join(", ") : "None"}
      </div>
      <div class="muted" style="font-size:0.74rem; margin-top:3px;">
        <strong>Known POIs (${pois.length}):</strong> ${pois.length ? pois.slice(0, 5).map((p) => escHtml(p.name)).join(", ") : "None"}
      </div>
    `;
    insp.querySelector("#nav-map-insp-close")?.addEventListener("click", () => {
      container._selectedMapNode = null;
      container._lastMapSig = "";
      insp.classList.add("hidden");
      renderSysMap(container._lastLiveLoc, container._waypoints, container._lastAstro);
    });
    container._lastMapSig = "";
    renderSysMap(container._lastLiveLoc, container._waypoints, container._lastAstro);
  });

  const switchMapSystem = (sys, focusPrimary = "", focusFallback = "") => {
    const cleanSys = ["Stanton", "Pyro", "Nyx"].includes(sys) ? sys : "Stanton";
    container._mapSys = cleanSys;
    container._selectedMapNode = focusFallback || focusPrimary || null;
    container._lastMapSig = "";
    container.querySelectorAll("[data-map-sys]").forEach((b) => b.classList.toggle("active", b.dataset.mapSys === cleanSys));
    renderSysMap(container._lastLiveLoc, container._waypoints, container._lastAstro);
    if (container._starMap3d) {
      container._starMap3d.setSystem(cleanSys);
      container._starMap3d.setData({ loc: container._lastLiveLoc, waypoints: container._waypoints, places: container._placesDb || [] });
      if (focusPrimary || focusFallback) container._starMap3d.focusBody(focusPrimary, focusFallback);
    }
  };
  container._switchMapSystem = switchMapSystem;

  container.querySelectorAll("[data-map-sys]").forEach((btn) => {
    btn.addEventListener("click", () => {
      container.querySelector("#nav-map-inspector")?.classList.add("hidden");
      switchMapSystem(btn.dataset.mapSys, "");
    });
  });
  renderSysMap("", [], null);

  container._mapMode = "3d";
  container._routeStops = [];
  container._routePlan = [];
  container._routeLeg = -1;
  const canvas3d = container.querySelector("#nav-sys-map-3d");
  if (canvas3d) {
    container._starMap3d = createStarMap3D(canvas3d, (hit) => {
      const insp = container.querySelector("#nav-map-inspector");
      if (!insp || !hit) return;
      insp.classList.remove("hidden");
      if (hit.kind === "body") {
        container._selectedMapNode = hit.body.name;
        insp.innerHTML = `<div class="kv-row"><strong style="color:var(--accent);">${escHtml(hit.body.name)}</strong><button class="mini-btn" id="nav-map-insp-close">✕</button></div>
          <div class="muted" style="font-size:0.74rem;">${escHtml(hit.body.kind.toUpperCase())} • OM markers shown around the focused body</div>`;
      } else if (hit.kind === "om") {
        insp.innerHTML = `<div class="kv-row"><strong style="color:var(--accent);">${escHtml(hit.om.label)} • ${escHtml(hit.body.name)}</strong><button class="mini-btn" id="nav-map-insp-close">✕</button></div>
          <div class="muted" style="font-size:0.74rem;">Orbital marker around the selected body. Use it as a visual alignment cue.</div>`;
      } else if (hit.kind === "spot" || hit.kind === "death") {
        const wp = hit.wp;
        insp.innerHTML = `<div class="kv-row"><strong>${escHtml(wp.title)}</strong><button class="mini-btn" id="nav-map-insp-close">✕</button></div>
          <div class="muted" style="font-size:0.74rem; margin-bottom:6px;">${escHtml(wp.location || wp.zone || "")}</div>
          <div class="row" style="gap:6px; flex-wrap:wrap;">
            <button class="btn btn-sm btn-ok" data-nav-go="${escHtml(wp.id)}">NAVIGATE</button>
            <button class="mini-btn" data-nav-route="${escHtml(wp.id)}">ROUTE</button>
          </div>`;
      } else if (hit.kind === "poi") {
        const pl = hit.place;
        insp.innerHTML = `<div class="kv-row"><strong>${escHtml(pl.name)}</strong><button class="mini-btn" id="nav-map-insp-close">✕</button></div>
          <div class="muted" style="font-size:0.74rem; margin-bottom:6px;">${escHtml(pl.body || "")} • ${escHtml(pl.system || "")}</div>
          <div class="row" style="gap:6px; flex-wrap:wrap;">
            <button class="btn btn-sm btn-ok" data-place-go="${escHtml(pl.id)}">NAVIGATE</button>
            <button class="mini-btn" data-place-route="${escHtml(pl.id)}">ROUTE</button>
            <button class="mini-btn" data-place-pin="${escHtml(pl.id)}">PIN SPOT</button>
          </div>`;
      }
      insp.querySelector("#nav-map-insp-close")?.addEventListener("click", () => insp.classList.add("hidden"));
    });
    container._starMap3d.resize();
  }

  const setMapMode = (mode) => {
    container._mapMode = mode === "2d" ? "2d" : "3d";
    container.querySelector("#nav-sys-map")?.classList.toggle("hidden", container._mapMode !== "2d");
    container.querySelector("#nav-sys-map-3d")?.classList.toggle("hidden", container._mapMode !== "3d");
    container.querySelectorAll("[data-map-mode]").forEach((b) => b.classList.toggle("active", b.dataset.mapMode === container._mapMode));
    if (container._mapMode === "3d") {
      container._starMap3d?.setData({ loc: container._lastLiveLoc, waypoints: container._waypoints, places: container._placesDb || [] });
      container._starMap3d?.resize();
    }
  };
  container.querySelectorAll("[data-map-mode]").forEach((btn) => {
    btn.addEventListener("click", () => setMapMode(btn.dataset.mapMode));
  });
  setMapMode("3d");

  const pulseRouteCount = () => {
    const el = container.querySelector("#nav-route-total");
    if (!el) return;
    el.classList.remove("nav-route-pulse");
    void el.offsetWidth;
    el.classList.add("nav-route-pulse");
  };

  const renderRoute = () => {
    const list = container.querySelector("#nav-route-list");
    const totalEl = container.querySelector("#nav-route-total");
    const plan = container._routePlan.length ? container._routePlan : container._routeStops;
    if (totalEl) totalEl.textContent = `${plan.length} ${plan.length === 1 ? "stop" : "stops"}`;
    if (!list) return;
    if (!plan.length) {
      list.innerHTML = `<div class="nav-empty">Queue saved spots, POIs, or contracts, then plan the shortest stop order.</div>`;
      return;
    }
    let total = 0;
    let hasValidDist = false;
    let hasUnknown = false;
    list.innerHTML = plan.map((s, i) => {
      let leg = "";
      if (i > 0) {
        const a = plan[i - 1], b = s;
        const d = legDistanceMeters(a, b);
        if (d === null) {
          hasUnknown = true;
          const crossSys = a.system && b.system && a.system !== b.system;
          leg = crossSys ? " • jump gate" : " • leg —";
        } else {
          total += d;
          hasValidDist = true;
          leg = ` • leg ${fmtDist(d)}`;
        }
      }
      const active = i === container._routeLeg ? " card-focus" : "";
      return `<div class="list-item${active}"><strong>${i + 1}. ${escHtml(s.title)}</strong><div class="muted" style="font-size:0.74rem;">${escHtml(s.location || s.kind || "")}${leg}</div></div>`;
    }).join("") + `<div class="section-note">Total route ${hasValidDist ? fmtDist(total) : "—"}${hasUnknown && hasValidDist ? " (+ unmapped legs)" : ""}</div>`;
  };
  container._renderRoute = renderRoute;
  renderRoute();

  const addRouteStop = (stop) => {
    if (!stop || !stop.id) return false;
    if (container._routeStops.some((s) => s.id === stop.id)) return false;
    container._routeStops.push(stop);
    container._routePlan = [];
    const rp = container.querySelector("#nav-route-panel");
    if (rp) rp.open = true;
    renderRoute();
    pulseRouteCount();
    return true;
  };

  container.querySelector("#nav-satnav > summary")?.addEventListener("click", () => {
    const satEl = container.querySelector("#nav-satnav");
    if (satEl) satEl.dataset.userToggled = "1";
  });

  container.querySelector("#nav-route-add-target")?.addEventListener("click", () => {
    const t = container._navTarget;
    if (!t) return api.toast("Lock a guidance target first");
    const qt = (typeof t.qx === "number" && typeof t.qy === "number")
      ? { qx: t.qx, qy: t.qy, sys: t.system }
      : resolvePlaceQt(t.title || t.name || "", t.body || t.location || "", t.system || "");
    const added = addRouteStop({
      id: t.id || t.title,
      title: t.title || t.name,
      kind: t.kind || "target",
      location: t.location || "",
      body: t.body || "",
      system: t.system || qt?.sys || "",
      x: t.x,
      y: t.y,
      z: t.z,
      qx: qt?.qx,
      qy: qt?.qy,
    });
    api.toast(added ? `Added "${t.title || t.name}" to route` : "Already in route");
  });
  container.querySelector("#nav-route-add-contracts")?.addEventListener("click", () => {
    const contracts = (api.getLastState?.()?.telemetry?.contracts) || (api.getLastState?.()?.log?.contracts) || [];
    if (!contracts.length) return api.toast("No active contracts to queue");
    let addedCnt = 0;
    contracts.forEach((c, i) => {
      const stepsTxt = Array.isArray(c.steps) ? c.steps.map((s) => s.text || s).join(" ") : (Array.isArray(c.objectives) ? c.objectives.join(" ") : "");
      const hay = `${c.title || ""} ${c.issuer || c.giver || ""} ${stepsTxt}`.trim();
      const matchedPlace = (container._placesDb || []).find((pl) => pl.name && hay.toLowerCase().includes(pl.name.toLowerCase()));
      const qt = resolvePlaceQt(hay, matchedPlace?.body || "", matchedPlace?.system || "");
      const ok = addRouteStop({
        id: c.id || `contract_${i}`,
        title: c.title || "Contract",
        kind: "contract",
        location: matchedPlace ? `${matchedPlace.name} (${matchedPlace.body})` : (c.issuer || c.giver || ""),
        body: matchedPlace?.body || "",
        system: matchedPlace?.system || qt?.sys || "",
        x: typeof matchedPlace?.x === "number" ? matchedPlace.x : undefined,
        y: typeof matchedPlace?.y === "number" ? matchedPlace.y : undefined,
        z: typeof matchedPlace?.z === "number" ? matchedPlace.z : undefined,
        qx: qt?.qx,
        qy: qt?.qy,
      });
      if (ok) addedCnt += 1;
    });
    api.toast(addedCnt > 0 ? `Queued ${addedCnt} contract stop(s)` : "All active contracts are already in route");
  });
  container.querySelector("#nav-route-plan")?.addEventListener("click", () => {
    if (container._routeStops.length < 2) return api.toast("Add at least two stops");
    container._routePlan = shortestStopOrder(container._routeStops);
    container._routeLeg = -1;
    renderRoute();
    api.toast("Shortest-order route planned — press NEXT LEG to start Stop 1");
  });
  container.querySelector("#nav-route-next")?.addEventListener("click", () => {
    const plan = container._routePlan.length ? container._routePlan : container._routeStops;
    if (!plan.length) return;
    container._routeLeg = Math.min(plan.length - 1, (container._routeLeg ?? -1) + 1);
    const stop = plan[container._routeLeg];
    if (stop) {
      activateNavTarget(container, stop, { onToast: (msg) => api.toast(msg) });
    }
    renderRoute();
  });
  container.querySelector("#nav-route-clear")?.addEventListener("click", () => {
    container._routeStops = [];
    container._routePlan = [];
    container._routeLeg = -1;
    renderRoute();
  });
  container.querySelector("#nav-resync-btn")?.addEventListener("click", async () => {
    const ocrOn = !!api.getLastState?.()?.server_stats?.enabled;
    if (ocrOn) {
      const res = await fetch("/api/server-stats/read-once", { method: "POST" }).then((r) => r.json()).catch(() => ({}));
      const p = res.parsed || {};
      if (typeof p.pos_x === "number" && typeof p.pos_y === "number" && typeof p.pos_z === "number") {
        const nowSec = Date.now() / 1000;
        container._livePos = { x: p.pos_x, y: p.pos_y, z: p.pos_z, zone: p.pos_zone || container._lastLiveLoc || "" };
        container._fixSource = "ocr";
        container._fixTs = nowSec;
        container._drState = { x: p.pos_x, y: p.pos_y, z: p.pos_z, lastTickTs: nowSec, anchorTs: nowSec };
        api.toast(`Satnav fix refreshed via OCR (${Math.round(p.pos_x)}, ${Math.round(p.pos_y)}, ${Math.round(p.pos_z)})`);
      } else {
        api.toast("OCR did not see X/Y/Z — ensure r_DisplayInfo 2 or 3 is visible");
      }
      return;
    }
    container.querySelector("#nav-showloc-btn")?.click();
  });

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
    clearGuidanceTarget(container);
    container.querySelector("#nav-steer-pill").textContent = "READY FOR TARGET";
    container.querySelector("#nav-dist-big").textContent = "—";
    container.querySelector("#nav-vert-big").textContent = "—";
    container.querySelector("#nav-hdg-big").textContent = "—";
    const a3d = container.querySelector("#nav-arrow-3d");
    if (a3d) a3d.style.transform = "rotateX(28deg) rotateZ(0deg) translateZ(14px)";
    const sh = container.querySelector("#nav-arrow-shadow");
    if (sh) sh.style.transform = "rotateZ(0deg)";
    const badge = container.querySelector("#nav-target-badge");
    if (badge) {
      badge.textContent = "STANDBY";
      badge.className = "badge badge-demo";
    }
    api.toast("Navigation stopped");
  });

  container.querySelector("#nav-death-guide-btn")?.addEventListener("click", () => {
    container._startDeathNav?.();
  });

  const fillLiveXYZ = () => {
    if (container._livePos) {
      container.querySelector("#nav-wp-x").value = container._livePos.x;
      container.querySelector("#nav-wp-y").value = container._livePos.y;
      container.querySelector("#nav-wp-z").value = container._livePos.z;
      const locEl = container.querySelector("#nav-wp-loc");
      if (locEl && !locEl.value.trim()) locEl.value = container._livePos.zone || container._lastLiveLoc || "";
      api.toast(`Filled live X/Y/Z (${Math.round(container._livePos.x)}, ${Math.round(container._livePos.y)}, ${Math.round(container._livePos.z)})`);
    } else {
      api.toast("No live fix yet — turn ON r_DisplayInfo 2+ or run /showlocation first!");
    }
  };
  container.querySelector("#nav-capture-xyz")?.addEventListener("click", fillLiveXYZ);
  container.querySelector("#nav-use-live-xyz")?.addEventListener("click", fillLiveXYZ);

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

  container._startDeathNav = () => {
    const wps = container._waypoints || [];
    const wp = wps.find((w) => w.id === "wp_last_death") || wps.find((w) => w.kind === "death");
    if (!wp) {
      api.toast("No death marker saved yet.");
      return { ok: false, spoken: "No death marker saved yet." };
    }
    const hasXYZ = typeof wp.x === "number" && typeof wp.y === "number" && typeof wp.z === "number";
    if (hasXYZ) {
      setGuidanceTarget(container, wp, `GUIDING TO: ${wp.title.toUpperCase()}`);
      const badge = container.querySelector("#nav-target-badge");
      if (badge) {
        badge.textContent = "LOCKED";
        badge.className = "badge badge-live";
      }
      api.toast(`☠ Guiding you to Last Known Death (${wp.location || "exact coordinates"})!`);
      return { ok: true, spoken: `Guiding you to your last known death at ${wp.location || "saved coordinates"}.` };
    }
    const loc = wp.location || "an unknown location";
    api.toast(`☠ Last Known Death was at ${loc} (named place only — no X/Y/Z captured)`);
    return { ok: false, spoken: `Your last known death was at ${loc}. Exact coordinates were not captured.` };
  };

  const impRow = container.querySelector("#nav-import-row");
  const impIn = container.querySelector("#nav-import-input");
  const doImportCode = async () => {
    const raw = (impIn?.value || "").trim();
    if (!raw) return api.toast("Paste a share code first");
    try {
      const payload = decodeShareCode(raw);
      const res = await fetch("/api/waypoints", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }).then((r) => r.json());
      if (res.ok) {
        if (impIn) impIn.value = "";
        impRow?.classList.add("hidden");
        api.toast(`Imported spot "${payload.title}"!`);
      } else {
        api.toast(res.error || "Could not save imported spot");
      }
    } catch (err) {
      api.toast(`Invalid share code: ${err.message}`);
    }
  };
  container.querySelector("#nav-import-toggle")?.addEventListener("click", () => {
    impRow?.classList.toggle("hidden");
    if (impRow && !impRow.classList.contains("hidden")) impIn?.focus();
  });
  container.querySelector("#nav-import-cancel")?.addEventListener("click", () => impRow?.classList.add("hidden"));
  container.querySelector("#nav-import-go")?.addEventListener("click", doImportCode);
  impIn?.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); doImportCode(); } });

  container._wpKindFilter = "all";
  container._editingNoteWpId = null;

  container.querySelectorAll("[data-wp-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      container._wpKindFilter = btn.dataset.wpFilter || "all";
      container.querySelectorAll("[data-wp-filter]").forEach((b) => b.classList.toggle("active", b === btn));
      container._lastWpSig = "";
      if (api.getLastState?.()) updateNav(container, api.getLastState());
    });
  });

  container.addEventListener("click", async (e) => {
    const editNoteBtn = e.target.closest("[data-nav-edit-note]");
    if (editNoteBtn) {
      container._editingNoteWpId = editNoteBtn.dataset.navEditNote;
      container._lastWpSig = "";
      if (api.getLastState?.()) updateNav(container, api.getLastState());
      setTimeout(() => container.querySelector("#nav-inline-note-input")?.focus(), 0);
      return;
    }
    const saveNoteBtn = e.target.closest("[data-nav-save-note]");
    if (saveNoteBtn) {
      const wid = saveNoteBtn.dataset.navSaveNote;
      const notes = (container.querySelector("#nav-inline-note-input")?.value || "").trim();
      const res = await fetch(`/api/waypoints/${encodeURIComponent(wid)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notes }),
      }).then((r) => r.json()).catch(() => ({}));
      container._editingNoteWpId = null;
      container._lastWpSig = "";
      api.toast(res.ok ? "Note saved!" : (res.error || "Could not update note"));
      return;
    }
    const cancelNoteBtn = e.target.closest("[data-nav-cancel-note]");
    if (cancelNoteBtn) {
      container._editingNoteWpId = null;
      container._lastWpSig = "";
      if (api.getLastState?.()) updateNav(container, api.getLastState());
      return;
    }
    const bmBtn = e.target.closest("[data-place-bm]");
    if (bmBtn) {
      const pid = bmBtn.dataset.placeBm;
      const res = await fetch("/api/locations/bookmark", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: pid }),
      }).then((r) => r.json()).catch(() => ({}));
      if (res.ok && Array.isArray(res.bookmarks)) {
        container._bookmarks = new Set(res.bookmarks);
        container._renderPlacesList?.();
      }
      return;
    }
    const placeGo = e.target.closest("[data-place-go]");
    if (placeGo) {
      const pl = (container._placesDb || []).find((p) => p.id === placeGo.dataset.placeGo);
      if (pl) {
        activateNavTarget(container, pl, { onToast: (msg) => api.toast(msg) });
      }
      return;
    }
    const placeRoute = e.target.closest("[data-place-route]");
    if (placeRoute) {
      const pl = (container._placesDb || []).find((p) => p.id === placeRoute.dataset.placeRoute);
      if (pl) {
        const qt = resolvePlaceQt(pl.name, pl.body, pl.system);
        const added = addRouteStop({
          id: pl.id,
          title: pl.name,
          kind: pl.type || "poi",
          location: pl.body ? `${pl.body} • ${pl.system}` : pl.system,
          body: pl.body,
          system: pl.system,
          x: typeof pl.x === "number" ? pl.x : undefined,
          y: typeof pl.y === "number" ? pl.y : undefined,
          z: typeof pl.z === "number" ? pl.z : undefined,
          qx: qt?.qx,
          qy: qt?.qy,
        });
        api.toast(added ? `Added "${pl.name}" to route planner!` : "Already in route");
      }
      return;
    }
    const placePin = e.target.closest("[data-place-pin]");
    if (placePin) {
      const pl = (container._placesDb || []).find((p) => p.id === placePin.dataset.placePin);
      if (pl) {
        const setVal = (sel, val) => { const el = container.querySelector(sel); if (el) el.value = val; };
        setVal("#nav-wp-kind", pl.type === "cave" ? "mining" : "waypoint");
        setVal("#nav-wp-title", pl.name || "");
        setVal("#nav-wp-loc", pl.body ? `${pl.body} • ${pl.system}` : (pl.system || ""));
        setVal("#nav-wp-notes", pl.notes || (pl.services || []).join(", "));
        if (container._livePos) {
          setVal("#nav-wp-x", container._livePos.x);
          setVal("#nav-wp-y", container._livePos.y);
          setVal("#nav-wp-z", container._livePos.z);
        } else {
          // Clear stale X/Y/Z so pilots don't save old coordinates from elsewhere
          setVal("#nav-wp-x", "");
          setVal("#nav-wp-y", "");
          setVal("#nav-wp-z", "");
        }
        container.querySelector('[data-nav-work="spots"]')?.click();
        container.querySelector("#nav-wp-title")?.focus();
        api.toast(container._livePos ? `Pre-filled "${pl.name}" with live X/Y/Z — tap + SAVE` : `Pre-filled "${pl.name}" — X/Y/Z cleared (no live fix yet). Tap USE LIVE XYZ on arrival!`);
      }
      return;
    }
    const routeBtn = e.target.closest("[data-nav-route]");
    if (routeBtn) {
      const wp = (container._waypoints || []).find((w) => w.id === routeBtn.dataset.navRoute);
      if (wp) {
        const qt = resolvePlaceQt(wp.title, wp.location || wp.zone, "");
        const added = addRouteStop({
          id: wp.id,
          title: wp.title,
          kind: wp.kind,
          location: wp.location,
          system: qt?.sys || "",
          x: wp.x,
          y: wp.y,
          z: wp.z,
          qx: qt?.qx,
          qy: qt?.qy,
        });
        api.toast(added ? `Queued "${wp.title}"` : "Already in route");
      }
      return;
    }
    const discordBtn = e.target.closest("[data-nav-discord]");
    if (discordBtn) {
      const wp = (container._waypoints || []).find((w) => w.id === discordBtn.dataset.navDiscord);
      if (!wp) return;
      const detail = [wp.location || wp.zone || "", typeof wp.x === "number" ? `XYZ ${Math.round(wp.x)}, ${Math.round(wp.y)}, ${Math.round(wp.z)}` : "", wp.notes || ""].filter(Boolean).join(" • ");
      const res = await fetch("/api/discord/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "poi", title: wp.title, detail }),
      }).then((r) => r.json()).catch(() => ({}));
      api.toast(res.ok ? `Shared "${wp.title}" to Discord` : (res.error || "Discord share failed"));
      return;
    }
    const shareBtn = e.target.closest("[data-nav-share]");
    if (shareBtn) {
      const wp = (container._waypoints || []).find((w) => w.id === shareBtn.dataset.navShare);
      if (wp) {
        const code = encodeShareCode(wp);
        try {
          await navigator.clipboard.writeText(code);
          api.toast(`Copied share code for "${wp.title}"!`);
        } catch {
          api.toast(`Share code: ${code}`);
        }
      }
      return;
    }
    const navBtn = e.target.closest("[data-nav-go]");
    if (navBtn) {
      const wp = (container._waypoints || []).find((w) => w.id === navBtn.dataset.navGo);
      if (wp) {
        activateNavTarget(container, wp, { onToast: (msg) => api.toast(msg) });
      }
      return;
    }
    const delBtn = e.target.closest("[data-nav-del]");
    if (delBtn) {
      const wid = delBtn.dataset.navDel;
      const card = delBtn.closest(".list-item");
      if (card) card.style.display = "none";
      api.undoToast(
        "Saved spot removed",
        async () => {
          if (container._navTarget && container._navTarget.id === wid) {
            container.querySelector("#nav-stop-btn")?.click();
          }
          await fetch(`/api/waypoints/${encodeURIComponent(wid)}`, { method: "DELETE", keepalive: true });
        },
        () => { if (card) card.style.display = ""; }
      );
    }
  });
}

function apiSafeSettings(state) {
  return (state && state.settings) || {};
}

export function updateNav(container, state) {
  const t = state.telemetry || {};
  const c = t.character || {};
  container._lastLiveLoc = c.location || (state.log && state.log.last_zone) || "";

  const ss = state.server_stats || {};
  const sm = ss.metrics || {};
  const hasPos = typeof sm.pos_x === "number" && typeof sm.pos_y === "number" && typeof sm.pos_z === "number";
  const nowSec = Date.now() / 1000;
  const clip = state.clipboard_fix && state.clipboard_fix.fix;
  const hasNewClip = !!(clip && typeof clip.x === "number" && (!container._fixTs || (clip.ts && clip.ts > container._fixTs)));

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
    container._fixSource = "ocr";
    container._fixTs = nowSec;
    container._drState = { x: nextPos.x, y: nextPos.y, z: nextPos.z, lastTickTs: nowSec, anchorTs: nowSec };
    if (badge) {
      badge.textContent = "GPS LOCKED (r_DisplayInfo)";
      badge.className = "badge badge-live";
    }
    if (banner) banner.classList.add("hidden");
    if (liveEl) {
      liveEl.textContent = `Live Pos: X ${Math.round(nextPos.x).toLocaleString()} • Y ${Math.round(nextPos.y).toLocaleString()} • Z ${Math.round(nextPos.z).toLocaleString()} m${nextPos.zone ? ` (${nextPos.zone})` : ""}`;
    }
  } else if (hasNewClip) {
    const nextPos = { x: clip.x, y: clip.y, z: clip.z, zone: clip.location || container._lastLiveLoc || "" };
    container._livePos = nextPos;
    container._fixSource = "clipboard";
    container._fixTs = clip.ts || nowSec;
    container._drState = { x: nextPos.x, y: nextPos.y, z: nextPos.z, lastTickTs: nowSec, anchorTs: container._fixTs };
    if (badge) {
      badge.textContent = "CLIPBOARD FIX (/showlocation)";
      badge.className = "badge badge-live";
    }
    if (banner) banner.classList.add("hidden");
    if (liveEl) {
      liveEl.textContent = `Fix (/showlocation): X ${Math.round(nextPos.x).toLocaleString()} • Y ${Math.round(nextPos.y).toLocaleString()} • Z ${Math.round(nextPos.z).toLocaleString()} m${nextPos.zone ? ` (${nextPos.zone})` : ""}`;
    }
  } else if (container._livePos && container._fixSource === "clipboard") {
    if (badge) {
      badge.textContent = "CLIPBOARD FIX (/showlocation)";
      badge.className = "badge badge-live";
    }
    if (banner) banner.classList.add("hidden");
    if (liveEl) {
      const lp = container._livePos;
      liveEl.textContent = `Fix (/showlocation): X ${Math.round(lp.x).toLocaleString()} • Y ${Math.round(lp.y).toLocaleString()} • Z ${Math.round(lp.z).toLocaleString()} m${lp.zone ? ` (${lp.zone})` : ""}`;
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

  if (container._navTarget && !container._navTarget.isNamedOnly && typeof container._navTarget.x === "number") {
    const tgt = container._navTarget;
    const arrow3d = container.querySelector("#nav-arrow-3d");
    const arrowShadow = container.querySelector("#nav-arrow-shadow");
    const steerEl = container.querySelector("#nav-steer-pill");
    const distEl = container.querySelector("#nav-dist-big");
    const vertEl = container.querySelector("#nav-vert-big");
    const hdgEl = container.querySelector("#nav-hdg-big");
    const hintEl = container.querySelector("#nav-sub-hint");

    if (container._livePos) {
      const dx = tgt.x - container._livePos.x;
      const dy = tgt.y - container._livePos.y;
      const dz = tgt.z - container._livePos.z;
      const horiz = Math.hypot(dx, dy);
      const dist3d = Math.hypot(horiz, dz);
      const targetBearing = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
      const hasVec = container._moveHeadingDeg !== null;
      const arrowDeg = hasVec ? (targetBearing - container._moveHeadingDeg + 360) % 360 : targetBearing;
      const pitchAngle = Math.max(-42, Math.min(42, Math.atan2(dz, Math.max(1, horiz)) * 180 / Math.PI));
      const tiltX = Math.round(28 - pitchAngle * 0.85);

      if (arrow3d) {
        arrow3d.style.transform = `rotateX(${tiltX}deg) rotateZ(${Math.round(arrowDeg)}deg) translateZ(${Math.round(14 + pitchAngle * 0.3)}px)`;
      }
      if (arrowShadow) {
        arrowShadow.style.transform = `rotateZ(${Math.round(arrowDeg)}deg)`;
      }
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
      const omEl = container.querySelector("#nav-om-callout");
      if (omEl) {
        const hdgStr = String(Math.round(targetBearing)).padStart(3, "0");
        const omName = nearestOmLabel(tgt.x, tgt.y, tgt.z);
        omEl.textContent = `Heading ${hdgStr}° • ${fmtDist(horiz)} surface • nearest ${omName}`;
      }
      if (hintEl) {
        hintEl.textContent = hasVec
          ? `Arrow is locked to your live flight direction • Target XYZ: ${Math.round(tgt.x)}, ${Math.round(tgt.y)}, ${Math.round(tgt.z)}`
          : `Fly forward >15 m so the arrow rotates relative to your nose • Target XYZ: ${Math.round(tgt.x)}, ${Math.round(tgt.y)}, ${Math.round(tgt.z)}`;
      }
    } else {
      const omEl = container.querySelector("#nav-om-callout");
      if (omEl) omEl.textContent = "Surface bearing & nearest OM require live X/Y/Z (r_DisplayInfo 2 or /showlocation)";
      if (steerEl) {
        steerEl.textContent = "WAITING FOR r_DisplayInfo 2+";
        steerEl.className = "verdict-pill verdict-warn";
      }
      if (distEl) distEl.textContent = "—";
    }
  }

  const astro = state.astro || {};
  const aPhase = container.querySelector("#nav-astro-phase");
  const aBody = container.querySelector("#nav-astro-body");
  const aTime = container.querySelector("#nav-astro-time");
  const aRise = container.querySelector("#nav-astro-sunrise");
  const aSet = container.querySelector("#nav-astro-sunset");
  const aNote = container.querySelector("#nav-astro-note");
  if (astro.known) {
    const phaseIcon = astro.phase === "DAY" ? "DAY" : astro.phase === "NIGHT" ? "NIGHT" : astro.phase === "DAWN" ? "DAWN" : "DUSK";
    if (aPhase) {
      aPhase.textContent = `${phaseIcon} • ${astro.body.toUpperCase()}`;
      aPhase.className = `badge ${astro.phase === "DAY" ? "badge-live" : astro.phase === "NIGHT" ? "badge-off" : "badge-demo"}`;
    }
    if (aBody) aBody.textContent = `${astro.body.toUpperCase()} (${astro.system})`;
    if (aTime) aTime.textContent = astro.local_time || "—";
    if (aRise) aRise.textContent = astro.sunrise_in || "—";
    if (aSet) aSet.textContent = astro.sunset_in || "—";
    if (aNote) {
      const src = astro.has_coords ? "Exact surface longitude (live X/Y)" : "Body meridian estimate (turn on r_DisplayInfo 2 for exact longitude)";
      const clk = astro.time_source === "universe_time" ? "SC universe clock" : "PC clock approx.";
      aNote.textContent = `${src} • ${clk} • Day length: ${astro.day_length_hrs}h • Solar elevation: ${astro.sun_elevation_deg}°`;
    }
  } else {
    if (aPhase) {
      aPhase.textContent = "DEEP SPACE / STATION";
      aPhase.className = "badge badge-off";
    }
    if (aBody) aBody.textContent = "LOCAL TIME";
    if (aTime) aTime.textContent = "—";
    if (aRise) aRise.textContent = "—";
    if (aSet) aSet.textContent = "—";
    if (aNote) aNote.textContent = "Approach or land on a Stanton, Pyro, or Nyx planet/moon for live local solar time & sunrise/sunset countdowns.";
  }

  const wps = state.waypoints || [];
  container._waypoints = wps;
  container._lastAstro = astro;
  container._renderSysMap?.(container._lastLiveLoc, wps, astro);
  if (container.classList.contains("active") && container._mapMode === "3d") {
    container._starMap3d?.setData({ loc: container._lastLiveLoc, waypoints: wps, places: container._placesDb || [] });
  }

  const settings = apiSafeSettings(state);
  const satnavOn = settings.dead_reckoning_satnav !== false;
  const ship = t.ship || {};
  if (satnavOn && container._navTarget && !container._navTarget.isNamedOnly && typeof container._navTarget.x === "number" && container._drState) {
    const satEl = container.querySelector("#nav-satnav");
    if (satEl && !satEl.dataset.userToggled) satEl.open = true;
    const dr = container._drState;
    const stepDt = Math.max(0, Math.min(2.0, nowSec - (dr.lastTickTs || nowSec)));
    dr.lastTickTs = nowSec;
    const hdgDeg = Number(ship.heading) || 0;
    const hdg = (hdgDeg * Math.PI) / 180;
    const spd = Number(ship.speed) || 0;
    const vsi = Number(ship.vsi) || 0;
    if (t.source === "LIVE" && ship.in_ship && spd > 0.2) {
      dr.x += Math.sin(hdg) * spd * stepDt;
      dr.y += Math.cos(hdg) * spd * stepDt;
      dr.z += vsi * stepDt;
    }
    const fixAge = Math.max(0, nowSec - (dr.anchorTs || nowSec));
    const tgt = container._navTarget;
    const dx = tgt.x - dr.x, dy = tgt.y - dr.y, dz = tgt.z - dr.z;
    const dist = Math.hypot(dx, dy, dz);
    const bearing = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
    const rel = (bearing - hdgDeg + 360) % 360;
    const pitchEst = Math.atan2(vsi, Math.max(1, spd)) * 180 / Math.PI;
    const pitchNeed = Math.atan2(dz, Math.max(1, Math.hypot(dx, dy))) * 180 / Math.PI;
    const setTxt = (id, val) => { const el = container.querySelector(id); if (el) el.textContent = val; };
    setTxt("#nav-dr-dist", fmtDist(dist));
    setTxt("#nav-dr-brg", `${Math.round(bearing)}°`);
    setTxt("#nav-dr-pitch", `${pitchNeed >= 0 ? "+" : ""}${Math.round(pitchNeed - pitchEst)}° / ${dz >= 0 ? "+" : ""}${fmtDist(dz)}`);
    setTxt("#nav-dr-turn", steerCallout(rel));
    const fixEl = container.querySelector("#nav-satnav-fix");
    if (fixEl) {
      fixEl.textContent = fixAge < 8 ? "FIX FRESH" : `DR ${Math.round(fixAge)}s`;
      fixEl.className = `badge ${fixAge < 8 ? "badge-live" : "badge-demo"}`;
    }
    const alt = Number(ship.radar_alt ?? ship.altitude) || 0;
    const pull = container.querySelector("#nav-pullup");
    const steepDown = vsi < -35 && pitchEst < -12;
    pull?.classList.toggle("hidden", !(alt > 0 && alt < 900 && steepDown));
    const resync = container.querySelector("#nav-resync-btn");
    resync?.classList.toggle("hidden", !(dist < 2500 && fixAge > 12));
  }

  const deathWp = wps.find((w) => w.id === "wp_last_death") || wps.find((w) => w.kind === "death");
  const deathCard = container.querySelector("#nav-death-card");
  const deathTitle = container.querySelector("#nav-death-title");
  const deathMeta = container.querySelector("#nav-death-meta");
  const deathBadge = container.querySelector("#nav-death-badge");
  const deathBtn = container.querySelector("#nav-death-guide-btn");
  if (deathCard && deathTitle && deathMeta && deathBadge) {
    if (!deathWp) {
      deathCard.classList.add("is-empty");
      deathTitle.textContent = "No death marker yet";
      deathMeta.textContent = "Citizen Buddy stores the last death location automatically when coordinates are available.";
      deathBadge.textContent = "NONE";
      deathBadge.className = "badge badge-off";
      deathBtn?.classList.add("hidden");
    } else {
      const hasXYZ = typeof deathWp.x === "number" && typeof deathWp.y === "number" && typeof deathWp.z === "number";
      deathCard.classList.remove("is-empty");
      deathTitle.textContent = deathWp.title || "Last Known Death";
      deathMeta.textContent = [
        deathWp.location || deathWp.zone || "Unknown location",
        hasXYZ ? `XYZ ${Math.round(deathWp.x).toLocaleString()}, ${Math.round(deathWp.y).toLocaleString()}, ${Math.round(deathWp.z).toLocaleString()} m` : "Named place only",
      ].join(" • ");
      deathBadge.textContent = hasXYZ ? "EXACT SPOT" : "NAMED PLACE";
      deathBadge.className = `badge ${hasXYZ ? "badge-live" : "badge-demo"}`;
      deathBtn?.classList.toggle("hidden", !hasXYZ);
    }
  }

  const wpFilter = container._wpKindFilter || "all";
  const editingNoteId = container._editingNoteWpId || null;
  const visibleWps = wpFilter === "all" ? wps : wps.filter((w) => w.kind === wpFilter);
  const wpSig = `${wpFilter}:${editingNoteId || ""}:${JSON.stringify(wps)}`;
  if (container._lastWpSig !== wpSig) {
    container._lastWpSig = wpSig;
    const list = container.querySelector("#nav-wp-list");
    const kindTag = { death: "LAST DEATH", waypoint: "WAYPOINT", mining: "MINING", squad: "SQUAD", medical: "MEDICAL" };
    if (list) {
      list.innerHTML = visibleWps.length
        ? visibleWps
            .map((w) => {
              const hasXYZ = typeof w.x === "number" && typeof w.y === "number" && typeof w.z === "number";
              const isDeath = w.kind === "death";
              const accBadge = isDeath
                ? `<span class="badge ${hasXYZ ? "badge-live" : "badge-demo"}">${hasXYZ ? "EXACT SPOT" : "NAMED PLACE ONLY"}</span>`
                : (!hasXYZ ? `<span class="badge badge-demo">QT only</span>` : "");
              const wid = escHtml(w.id);
              const isEditing = editingNoteId === w.id;
              return `
              <div class="list-item nav-spot-card ${isDeath ? "card-death" : (w.kind === "medical" ? "combat" : w.kind === "mining" ? "ship" : "")}">
                <div class="nav-spot-top">
                  <div>
                    <div class="row" style="gap:8px; align-items:center; flex-wrap:wrap;">
                      <span class="nav-type-pill">${kindTag[w.kind] || "SPOT"}</span>
                      <span class="nav-spot-name">${escHtml(w.title)}</span>
                      ${accBadge}
                    </div>
                    ${w.location ? `<div class="nav-spot-sub">${escHtml(w.location)}</div>` : ""}
                    ${hasXYZ ? `<div class="nav-card-meta">XYZ ${Math.round(w.x).toLocaleString()}, ${Math.round(w.y).toLocaleString()}, ${Math.round(w.z).toLocaleString()} m</div>` : ""}
                  </div>
                </div>
                <div class="nav-spot-actions">
                  <button class="btn btn-sm btn-ok" data-nav-go="${wid}">NAVIGATE</button>
                  <button class="mini-btn" data-nav-edit-note="${wid}" title="Edit note">NOTE</button>
                    <button class="mini-btn" data-nav-share="${wid}" title="Copy shareable spot code">CODE</button>
                    <button class="mini-btn" data-nav-route="${wid}" title="Add this spot to the route planner">ROUTE</button>
                    <button class="mini-btn" data-nav-discord="${wid}" title="Manually share this POI to Discord">SHARE</button>
                  <button class="mini-btn" data-nav-del="${wid}" title="Delete saved spot">✕</button>
                </div>
                ${
                  isEditing
                    ? `<div class="row" style="gap:6px; margin-top:8px; flex-wrap:wrap;">
                         <input class="input" id="nav-inline-note-input" value="${escHtml(w.notes || "")}" placeholder="Add note (ore %, ship, callsign...)" style="flex:1; min-width:160px;" />
                         <button class="btn btn-sm btn-ok" data-nav-save-note="${wid}">SAVE</button>
                         <button class="mini-btn" data-nav-cancel-note="1" title="Cancel note edit">✕</button>
                       </div>`
                    : (w.notes ? `<div class="muted" style="font-size:0.75rem; margin-top:6px;">${escHtml(w.notes)}</div>` : "")
                }
              </div>`;
            })
            .join("")
        : `<div class="nav-empty">${wpFilter === "all" ? "Capture live X/Y/Z to save your current spot, or import a squadmate share code." : `No ${escHtml(wpFilter)} spots saved yet.`}</div>`;
    }
  }
}
