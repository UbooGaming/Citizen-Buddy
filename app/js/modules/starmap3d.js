/**
 * Self-contained 3D Star Map — pure Canvas projection, zero CDN / WebGL libs.
 * Stanton / Pyro / Nyx orbital bodies, moons, Lagrange nodes, OM markers,
 * saved-spot pins, death marker, and live player indicator.
 */

const SYSTEMS = {
  Stanton: {
    star: { name: "Stanton", col: "#ffb020", r: 16 },
    bodies: [
      { id: "hurston", name: "Hurston", kind: "planet", orbit: 78, phase: 0.15, r: 9, col: "#d97706", keys: ["hurston", "lorville", "arial", "aberdeen", "magda", "ita"], qt: "Stanton: Hurston (Lorville)" },
      { id: "crusader", name: "Crusader", kind: "planet", orbit: 112, phase: 2.4, r: 11, col: "#60a5fa", keys: ["crusader", "orison", "seraphim", "daymar", "yela"], qt: "Stanton: Crusader (Orison)" },
      { id: "arccorp", name: "ArcCorp", kind: "planet", orbit: 148, phase: 4.1, r: 9, col: "#f43f5e", keys: ["arccorp", "area18", "area 18", "lyria", "wala"], qt: "Stanton: ArcCorp (Area18)" },
      { id: "microtech", name: "microTech", kind: "planet", orbit: 186, phase: 5.4, r: 9, col: "#38bdf8", keys: ["microtech", "new babbage", "calliope", "clio", "euterpe"], qt: "Stanton: microTech (New Babbage)" },
      { id: "hur-l1", name: "HUR-L1", kind: "lagrange", orbit: 62, phase: 0.15, r: 4, col: "#94a3b8", keys: ["hur-l1", "hur_l1"], qt: "Stanton: HUR-L1 Green Glade" },
      { id: "cru-l1", name: "CRU-L1", kind: "lagrange", orbit: 96, phase: 2.4, r: 4, col: "#94a3b8", keys: ["cru-l1", "cru_l1"], qt: "Stanton: CRU-L1 Ambitious Dream" },
      { id: "arc-l1", name: "ARC-L1", kind: "lagrange", orbit: 132, phase: 4.1, r: 4, col: "#94a3b8", keys: ["arc-l1", "arc_l1"], qt: "Stanton: ARC-L1 Wide Forest" },
      { id: "mic-l1", name: "MIC-L1", kind: "lagrange", orbit: 168, phase: 5.4, r: 4, col: "#94a3b8", keys: ["mic-l1", "mic_l1"], qt: "Stanton: MIC-L1 Shallow Frontier" },
      { id: "daymar", name: "Daymar", kind: "moon", parent: "crusader", orbit: 18, phase: 0.8, r: 4, col: "#fbbf24", keys: ["daymar"] },
      { id: "yela", name: "Yela", kind: "moon", parent: "crusader", orbit: 24, phase: 3.4, r: 4, col: "#93c5fd", keys: ["yela", "grim hex"] },
      { id: "aberdeen", name: "Aberdeen", kind: "moon", parent: "hurston", orbit: 16, phase: 1.6, r: 3.5, col: "#f59e0b", keys: ["aberdeen", "klescher"] },
      { id: "pyro-jump", name: "Pyro Jump", kind: "jump", orbit: 210, phase: 3.6, r: 5, col: "#a855f7", keys: ["pyro jump"], qt: "Stanton: Pyro Jump Point" },
    ],
  },
  Pyro: {
    star: { name: "Pyro", col: "#ef4444", r: 17 },
    bodies: [
      { id: "pyro1", name: "Pyro I", kind: "planet", orbit: 52, phase: 0.4, r: 6, col: "#f97316", keys: ["pyro i"], qt: "Pyro: Pyro I" },
      { id: "monox", name: "Monox", kind: "planet", orbit: 84, phase: 2.1, r: 8, col: "#fb923c", keys: ["monox", "checkmate"], qt: "Pyro: Monox (Pyro II)" },
      { id: "bloom", name: "Bloom", kind: "planet", orbit: 118, phase: 3.7, r: 8, col: "#34d399", keys: ["bloom", "pyro iii", "pyr3", "orbituary", "starlight"], qt: "Pyro: Bloom (Pyro III)" },
      { id: "pyro4", name: "Pyro IV", kind: "planet", orbit: 144, phase: 4.5, r: 6.5, col: "#e2b07e", keys: ["pyro iv", "pyr4"], qt: "Pyro: Pyro IV" },
      { id: "pyro5", name: "Pyro V", kind: "planet", orbit: 168, phase: 5.2, r: 9, col: "#fbbf24", keys: ["pyro v", "pyr5"], qt: "Pyro: Pyro V" },
      { id: "terminus", name: "Terminus", kind: "planet", orbit: 208, phase: 1.2, r: 8, col: "#f43f5e", keys: ["terminus", "ruin"], qt: "Pyro: Terminus / Ruin Station" },
      { id: "stanton-jump", name: "Stanton Jump", kind: "jump", orbit: 220, phase: 4.6, r: 5, col: "#38bdf8", keys: ["stanton jump"], qt: "Pyro: Stanton Jump Point" },
    ],
  },
  Nyx: {
    star: { name: "Nyx", col: "#fde047", r: 14 },
    bodies: [
      { id: "nyx1", name: "Nyx I", kind: "planet", orbit: 70, phase: 0.6, r: 7, col: "#94a3b8", keys: ["nyx i"] },
      { id: "delamar", name: "Delamar", kind: "planet", orbit: 118, phase: 3.1, r: 8, col: "#38bdf8", keys: ["delamar", "levski"] },
      { id: "glaciem", name: "Glaciem Ring", kind: "belt", orbit: 168, phase: 5.0, r: 6, col: "#22d3ee", keys: ["glaciem"] },
    ],
  },
};

const OM_MARKERS = [
  { id: "OM-1", label: "OM-1", x: 0, y: 0, z: 1 },
  { id: "OM-2", label: "OM-2", x: 0, y: 0, z: -1 },
  { id: "OM-3", label: "OM-3", x: 1, y: 0, z: 0 },
  { id: "OM-4", label: "OM-4", x: -1, y: 0, z: 0 },
  { id: "OM-5", label: "OM-5", x: 0, y: 1, z: 0 },
  { id: "OM-6", label: "OM-6", x: 0, y: -1, z: 0 },
];

function matchKeys(text, keys) {
  const low = String(text || "").toLowerCase();
  if (!low || !keys || !keys.length) return false;
  return keys.some((k) => new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\b|\\d)`).test(low));
}

export function createStarMap3D(canvas, onPick) {
  const ctx = canvas.getContext("2d");
  const state = {
    sys: "Stanton",
    yaw: 0.42,
    pitch: 0.78,
    zoom: 1,
    selected: null,
    loc: "",
    waypoints: [],
    places: [],
    dragging: false,
    movedDist: 0,
    lastDataSig: "",
    lastX: 0,
    lastY: 0,
    hits: [],
  };

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(320, Math.floor(rect.width * dpr));
    canvas.height = Math.max(240, Math.floor(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function project(x, y, z) {
    const cy = Math.cos(state.yaw), sy = Math.sin(state.yaw);
    const cp = Math.cos(state.pitch), sp = Math.sin(state.pitch);
    const x1 = x * cy - y * sy;
    const y1 = x * sy + y * cy;
    const y2 = y1 * cp - z * sp;
    const z2 = y1 * sp + z * cp;
    const span = state.sys === "Pyro" ? 340 : 300;
    const scale = (Math.min(canvas.clientWidth, canvas.clientHeight) / span) * state.zoom;
    return {
      sx: canvas.clientWidth / 2 + x1 * scale,
      sy: canvas.clientHeight / 2 + y2 * scale,
      depth: z2,
      scale,
    };
  }

  function bodyPos(body, bodies) {
    if (body.parent) {
      const parent = bodies.find((b) => b.id === body.parent);
      const p = parent ? bodyPos(parent, bodies) : { x: 0, y: 0, z: 0 };
      return {
        x: p.x + Math.cos(body.phase) * body.orbit,
        y: p.y + Math.sin(body.phase) * body.orbit,
        z: Math.sin(body.phase * 1.3) * 8,
      };
    }
    return {
      x: Math.cos(body.phase) * body.orbit,
      y: Math.sin(body.phase) * body.orbit,
      z: Math.sin(body.phase) * 10,
    };
  }

  function draw() {
    if (!ctx) return;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    ctx.clearRect(0, 0, w, h);
    const grd = ctx.createRadialGradient(w / 2, h / 2, 20, w / 2, h / 2, Math.max(w, h) * 0.55);
    grd.addColorStop(0, "rgba(18, 48, 78, 0.55)");
    grd.addColorStop(1, "rgba(3, 8, 14, 0.96)");
    ctx.fillStyle = grd;
    ctx.fillRect(0, 0, w, h);

    const sys = SYSTEMS[state.sys] || SYSTEMS.Stanton;
    state.hits = [];

    // orbital rings
    sys.bodies.filter((b) => b.kind === "planet" || b.kind === "jump" || b.kind === "belt").forEach((b) => {
      ctx.beginPath();
      for (let i = 0; i <= 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        const p = project(Math.cos(a) * b.orbit, Math.sin(a) * b.orbit, 0);
        if (i === 0) ctx.moveTo(p.sx, p.sy);
        else ctx.lineTo(p.sx, p.sy);
      }
      ctx.strokeStyle = "rgba(56,189,248,0.16)";
      ctx.stroke();
    });

    const starP = project(0, 0, 0);
    ctx.beginPath();
    ctx.fillStyle = sys.star.col;
    ctx.shadowColor = sys.star.col;
    ctx.shadowBlur = 22;
    ctx.arc(starP.sx, starP.sy, sys.star.r * (starP.scale * 0.9), 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;

    const death = (state.waypoints || []).find((w) => w.id === "wp_last_death" || w.kind === "death");
    const deathTxt = death ? `${death.location || ""} ${death.zone || ""}` : "";
    const liveBody = sys.bodies.find((b) => matchKeys(state.loc, b.keys));

    const drawn = sys.bodies
      .map((b) => ({ body: b, pos: bodyPos(b, sys.bodies) }))
      .sort((a, b) => project(a.pos.x, a.pos.y, a.pos.z).depth - project(b.pos.x, b.pos.y, b.pos.z).depth);

    drawn.forEach(({ body, pos }) => {
      const p = project(pos.x, pos.y, pos.z);
      const isHere = liveBody && liveBody.id === body.id;
      const isSel = state.selected === body.id;
      const isDeath = matchKeys(deathTxt, body.keys);
      ctx.beginPath();
      ctx.fillStyle = body.col;
      ctx.arc(p.sx, p.sy, body.r, 0, Math.PI * 2);
      ctx.fill();
      if (isSel || isHere) {
        ctx.beginPath();
        ctx.strokeStyle = isHere ? "#39d98a" : "#38bdf8";
        ctx.lineWidth = 2;
        ctx.arc(p.sx, p.sy, body.r + 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = 1;
      }
      if (isDeath) {
        ctx.fillStyle = "#ff4d6d";
        ctx.beginPath();
        ctx.arc(p.sx + 10, p.sy - 10, 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = isHere ? "#39d98a" : "#cbd5e1";
      ctx.font = "11px Consolas, monospace";
      ctx.textAlign = "center";
      ctx.fillText(body.name, p.sx, p.sy + body.r + 14);
      state.hits.push({ kind: "body", id: body.id, body, x: p.sx, y: p.sy, r: Math.max(16, body.r + 10) });
    });

    if (liveBody) {
      const pos = bodyPos(liveBody, sys.bodies);
      const p = project(pos.x, pos.y, pos.z + 14);
      ctx.fillStyle = "#39d98a";
      ctx.beginPath();
      ctx.moveTo(p.sx, p.sy - 8);
      ctx.lineTo(p.sx + 6, p.sy + 5);
      ctx.lineTo(p.sx - 6, p.sy + 5);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#bbf7d0";
      ctx.font = "10px Consolas, monospace";
      ctx.fillText("YOU", p.sx, p.sy - 12);
    }

    const focus = sys.bodies.find((b) => b.id === state.selected) || liveBody;
    if (focus) {
      const pos = bodyPos(focus, sys.bodies);
      OM_MARKERS.forEach((om) => {
        const p = project(pos.x + om.x * 28, pos.y + om.y * 28, pos.z + om.z * 28);
        ctx.fillStyle = "#7dd3fc";
        ctx.fillRect(p.sx - 3, p.sy - 3, 6, 6);
        ctx.fillStyle = "#bae6fd";
        ctx.font = "9px Consolas, monospace";
        ctx.fillText(om.label, p.sx, p.sy - 7);
        state.hits.push({ kind: "om", id: om.id, body: focus, om, x: p.sx, y: p.sy, r: 14 });
      });
    }

    (state.waypoints || []).forEach((wp, idx) => {
      const host = sys.bodies.find((b) => matchKeys(`${wp.location || ""} ${wp.zone || ""} ${wp.title || ""}`, b.keys));
      if (!host) return;
      const pos = bodyPos(host, sys.bodies);
      const p = project(pos.x + 10, pos.y - 8 - (idx % 3) * 4, pos.z + 6);
      ctx.fillStyle = wp.kind === "death" ? "#ff4d6d" : "#38bdf8";
      ctx.beginPath();
      ctx.arc(p.sx, p.sy, 3.5, 0, Math.PI * 2);
      ctx.fill();
      state.hits.push({ kind: wp.kind === "death" ? "death" : "spot", id: wp.id, wp, x: p.sx, y: p.sy, r: 12 });
    });

    (state.places || []).slice(0, 40).forEach((pl) => {
      const host = sys.bodies.find((b) => matchKeys(`${pl.body || ""} ${pl.name || ""}`, b.keys) || String(pl.system || "") === state.sys && matchKeys(pl.body || "", b.keys));
      if (!host) return;
      const pos = bodyPos(host, sys.bodies);
      const p = project(pos.x - 12, pos.y + 10, pos.z);
      ctx.fillStyle = "rgba(226,232,240,0.7)";
      ctx.fillRect(p.sx - 2, p.sy - 2, 4, 4);
      state.hits.push({ kind: "poi", id: pl.id, place: pl, x: p.sx, y: p.sy, r: 11 });
    });
  }

  function pick(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    let best = null;
    let bestD = 18;
    state.hits.forEach((h) => {
      const d = Math.hypot(h.x - x, h.y - y);
      if (d < Math.max(bestD, h.r) && d < (best ? Math.hypot(best.x - x, best.y - y) : 999)) {
        best = h;
        bestD = d;
      }
    });
    return best;
  }

  canvas.addEventListener("pointerdown", (e) => {
    state.dragging = true;
    state.movedDist = 0;
    state.lastX = e.clientX;
    state.lastY = e.clientY;
    canvas.setPointerCapture?.(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!state.dragging) return;
    const dx = e.clientX - state.lastX;
    const dy = e.clientY - state.lastY;
    const step = Math.hypot(dx, dy);
    if (step < 1) return;
    state.movedDist += step;
    state.yaw += dx * 0.008;
    state.pitch = Math.max(0.18, Math.min(1.35, state.pitch + dy * 0.008));
    state.lastX = e.clientX;
    state.lastY = e.clientY;
    draw();
  });
  canvas.addEventListener("pointerup", (e) => {
    const wasClick = state.movedDist < 6;
    state.dragging = false;
    state.movedDist = 0;
    if (wasClick) {
      const hit = pick(e.clientX, e.clientY);
      if (hit) {
        if (hit.kind === "body") state.selected = hit.id;
        onPick?.(hit);
        draw();
      }
    }
  });
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    state.zoom = Math.max(0.55, Math.min(2.4, state.zoom + (e.deltaY > 0 ? -0.08 : 0.08)));
    draw();
  }, { passive: false });

  const api = {
    setSystem(sys) {
      state.sys = SYSTEMS[sys] ? sys : "Stanton";
      state.selected = null;
      state.lastDataSig = "";
      draw();
    },
    focusBody(primaryQuery, fallbackQuery = "") {
      const sys = SYSTEMS[state.sys] || SYSTEMS.Stanton;
      const findBody = (raw) => {
        const q = String(raw || "").trim().toLowerCase();
        if (!q) return null;
        // 1. Exact id or name match across all bodies first
        const exact = sys.bodies.find((b) => b.id.toLowerCase() === q || b.name.toLowerCase() === q);
        if (exact) return exact;
        // 2. Keys match preferring moons / lagrange / jump / belt over parent planets
        const nonPlanet = sys.bodies.find((b) => b.kind !== "planet" && matchKeys(q, b.keys));
        if (nonPlanet) return nonPlanet;
        // 3. Keys match on parent planets last
        return sys.bodies.find((b) => b.kind === "planet" && matchKeys(q, b.keys)) || null;
      };
      const found = findBody(primaryQuery) || findBody(fallbackQuery);
      if (!found) return false;
      state.selected = found.id;
      draw();
      return true;
    },
    setData({ loc, waypoints, places }) {
      const wps = waypoints || [];
      const pls = places || [];
      const sig = `${state.sys}|${loc || ""}|${wps.length}:${wps.map((w) => `${w.id}:${w.location || ""}:${w.zone || ""}`).join(",")}|${pls.length}`;
      state.loc = loc || "";
      state.waypoints = wps;
      state.places = pls;
      if (sig === state.lastDataSig) return;
      state.lastDataSig = sig;
      if (!canvas.clientWidth || !canvas.clientHeight) return;
      draw();
    },
    resize() {
      resize();
      draw();
    },
    draw,
  };
  resize();
  draw();
  if (typeof ResizeObserver !== "undefined") {
    const ro = new ResizeObserver(() => {
      resize();
      draw();
    });
    ro.observe(canvas);
  }
  requestAnimationFrame(() => {
    resize();
    draw();
  });
  return api;
}

export function legDistanceMeters(a, b) {
  if (!a || !b) return null;
  if ([a.x, a.y, a.z, b.x, b.y, b.z].every((n) => typeof n === "number" && Number.isFinite(n))) {
    return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  }
  if (a.system && b.system && a.system !== b.system) {
    return null;
  }
  if ([a.qx, a.qy, b.qx, b.qy].every((n) => typeof n === "number" && Number.isFinite(n))) {
    // QT coords are in Mkm; convert to meters for fmtDist()
    return Math.hypot(a.qx - b.qx, a.qy - b.qy) * 1_000_000_000;
  }
  return null;
}

export function shortestStopOrder(stops) {
  const items = (stops || []).filter(Boolean);
  if (items.length <= 1) return items.slice();
  const dist = (a, b) => {
    const d = legDistanceMeters(a, b);
    if (d !== null) return d;
    if (a.system && b.system && a.system !== b.system) return 1e15;
    return 1e16;
  };
  if (items.length <= 8) {
    const start = items[0];
    const rest = items.slice(1);
    let best = null;
    let bestCost = Infinity;
    const permute = (arr, prefix) => {
      if (!arr.length) {
        const route = [start, ...prefix];
        let cost = 0;
        for (let i = 1; i < route.length; i++) cost += dist(route[i - 1], route[i]);
        if (cost < bestCost) {
          bestCost = cost;
          best = route;
        }
        return;
      }
      for (let i = 0; i < arr.length; i++) {
        permute(arr.slice(0, i).concat(arr.slice(i + 1)), prefix.concat(arr[i]));
      }
    };
    permute(rest, []);
    return best || items;
  }
  const left = items.slice(1);
  const route = [items[0]];
  while (left.length) {
    let bi = 0;
    let bd = Infinity;
    left.forEach((s, i) => {
      const d = dist(route[route.length - 1], s);
      if (d < bd) {
        bd = d;
        bi = i;
      }
    });
    route.push(left.splice(bi, 1)[0]);
  }
  return route;
}
