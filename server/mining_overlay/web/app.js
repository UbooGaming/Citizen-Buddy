const DATA = window.MINING;
const APP_NAME = "Uboo's Mining Overlay";
const APP_VERSION = "1.0.1";
const SELFTEST = new URLSearchParams(location.search).has("selftest");
const HIGH = new Set(["legendary", "epic", "rare"]);
const DEFAULT_KEY = { ctrl: true, shift: true, alt: false, vk: 77, label: "M" };
const DEFAULT_PRESET_KEY = { ctrl: true, shift: true, alt: false, vk: 80, label: "P" };
const TELL_COLOR = {
  hadanite: "#ff96be",
  aphorite: "#be78ff",
  dolivine: "#78c878",
  janalite: "#f5dc5a",
  feynmaline: "#50beff",
  beradom: "#5a8cff",
  glacosite: "#dcebff",
};

const state = {
  system: "stanton",
  place: "stanton-aaron-halo",
  method: "ship",
  selected: { ship: [], roc: [], fps: [] },
  showRoute: false,
  haloFrom: "HUR-L1",
  haloTo: "ARC-L4",
  haloBand: 5,
  haloMode: "hud",
  scale: 100,
  scan: "",
  menuOpen: false,
  menuKey: { ...DEFAULT_KEY },
  tags: "all",
  hudSide: "top",
  monitor: "game",
  readSignature: false,
  scanChime: false,
  scanVolume: 45,
  findOre: "quantainium",
  findAll: false,
  presets: [],
  activePreset: "",
  presetKey: { ...DEFAULT_PRESET_KEY },
};

const $ = (id) => document.getElementById(id);

function comma(n) {
  return Math.round(n).toLocaleString("en-US");
}

function clampVolume(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 45;
  return Math.max(0, Math.min(100, Math.round(number)));
}

function placeById(id) {
  return DATA.places.find((place) => place.id === id) || null;
}

function oresHere() {
  return DATA.ores.filter((ore) => {
    if (ore.method !== state.method) return false;
    return ore.spots.some((spot) => {
      const place = placeById(spot.place);
      if (!place || place.system !== state.system) return false;
      return state.place === "any" || place.id === state.place;
    });
  });
}

function chanceFor(ore) {
  if (state.place === "any") return null;
  const spot = ore.spots.find((item) => item.place === state.place);
  return spot ? spot.chance : null;
}

function formatChance(chance) {
  if (chance == null) return "";
  const text = Number.isInteger(chance) ? String(chance) : String(Math.round(chance * 10) / 10);
  return text + "%";
}

function clusterLimit(ore) {
  if (state.tags === "base") return 1;
  if (state.tags === "pair") return Math.min(2, ore.max);
  return ore.max;
}

function oreById(id) {
  return DATA.ores.find((ore) => ore.id === id) || null;
}

function spotsFor(ore) {
  return ore.spots
    .map((spot) => ({ place: placeById(spot.place), chance: spot.chance }))
    .filter((item) => item.place)
    .sort((a, b) => (b.chance || 0) - (a.chance || 0) || a.place.name.localeCompare(b.place.name));
}

function bestPlaces() {
  const ids = new Set(selectedIds());
  const ores = DATA.ores.filter((ore) => ore.method === state.method && ids.has(ore.id));
  const byPlace = new Map();
  for (const ore of ores) {
    for (const spot of ore.spots) {
      const place = placeById(spot.place);
      if (!place || place.system !== state.system) continue;
      let row = byPlace.get(place.id);
      if (!row) {
        row = { place, hits: [], sum: 0 };
        byPlace.set(place.id, row);
      }
      row.hits.push({ ore, chance: spot.chance });
      row.sum += spot.chance || 0;
    }
  }
  return [...byPlace.values()].sort(
    (a, b) => b.hits.length - a.hits.length || b.sum - a.sum || a.place.name.localeCompare(b.place.name),
  );
}

function sameIds(left, right) {
  const a = [...(left || [])].sort();
  const b = [...(right || [])].sort();
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

function presetMatches(preset) {
  if (!preset) return false;
  const selected = preset.selected || {};
  return preset.system === state.system
    && preset.place === state.place
    && preset.method === state.method
    && !!preset.showRoute === !!state.showRoute
    && (preset.haloFrom || "HUR-L1") === state.haloFrom
    && (preset.haloTo || "ARC-L4") === state.haloTo
    && Number(preset.haloBand || 5) === Number(state.haloBand)
    && (preset.haloMode || "hud") === state.haloMode
    && sameIds(selected.ship, state.selected.ship)
    && sameIds(selected.roc, state.selected.roc)
    && sameIds(selected.fps, state.selected.fps);
}

function cleanPreset(raw) {
  if (!raw || typeof raw !== "object" || !raw.id || !raw.name) return null;
  const selected = raw.selected || {};
  const system = DATA.systems.some((item) => item.id === raw.system) ? raw.system : "stanton";
  return {
    id: String(raw.id).slice(0, 40),
    name: String(raw.name).trim().slice(0, 24) || "Hunt",
    system,
    place: String(raw.place || "any"),
    method: ["ship", "roc", "fps"].includes(raw.method) ? raw.method : "ship",
    selected: {
      ship: [...(selected.ship || [])].map(String).slice(0, 40),
      roc: [...(selected.roc || [])].map(String).slice(0, 40),
      fps: [...(selected.fps || [])].map(String).slice(0, 40),
    },
    showRoute: !!raw.showRoute,
    haloFrom: String(raw.haloFrom || "HUR-L1"),
    haloTo: String(raw.haloTo || "ARC-L4"),
    haloBand: Math.min(10, Math.max(1, Number(raw.haloBand) || 5)),
    haloMode: raw.haloMode === "star" ? "star" : "hud",
  };
}

function capturePreset(name) {
  return cleanPreset({
    id: "hunt-" + Date.now().toString(36),
    name,
    system: state.system,
    place: state.place,
    method: state.method,
    selected: {
      ship: [...state.selected.ship],
      roc: [...state.selected.roc],
      fps: [...state.selected.fps],
    },
    showRoute: state.showRoute,
    haloFrom: state.haloFrom,
    haloTo: state.haloTo,
    haloBand: state.haloBand,
    haloMode: state.haloMode,
  });
}

function goToPlace(system, placeId, oreId) {
  state.system = system;
  state.place = placeId;
  const present = new Set(oresHere().map((ore) => ore.id));
  const kept = selectedIds().filter((id) => present.has(id));
  if (oreId && present.has(oreId) && !kept.includes(oreId)) kept.push(oreId);
  setSelected(kept.length ? kept : (oreId && present.has(oreId) ? [oreId] : highValueIds()));
}

function identify(raw) {
  const mass = Number(String(raw).replace(/[^\d.]/g, ""));
  if (!Number.isFinite(mass) || mass <= 0) return { mass: 0, hits: [] };
  const local = new Set(oresHere().map((ore) => ore.id));
  const hits = [];
  for (const ore of DATA.ores) {
    if (ore.method !== state.method) continue;
    for (let count = 1; count <= ore.max; count += 1) {
      const value = ore.base * count;
      hits.push({
        ore,
        count,
        value,
        delta: Math.abs(value - mass),
        local: local.has(ore.id),
      });
    }
  }
  hits.sort((a, b) => a.delta - b.delta || a.value - b.value);
  const exact = hits.filter((hit) => hit.delta === 0);
  const shown = exact.length ? exact : hits.filter((hit) => hit.delta <= 60).slice(0, 3);
  return { mass, hits: shown.length ? shown : hits.slice(0, 1), loose: !shown.length };
}

function placesForSystem() {
  return DATA.places.filter((place) => {
    if (place.system !== state.system) return false;
    return DATA.ores.some((ore) => ore.method === state.method && ore.spots.some((spot) => spot.place === place.id));
  });
}

function selectedIds() {
  return state.selected[state.method] || [];
}

function setSelected(ids) {
  state.selected[state.method] = ids;
}

function highValueIds() {
  return oresHere().filter((ore) => HIGH.has(ore.rarity)).map((ore) => ore.id);
}

function haloDrop() {
  if (state.haloMode === "star") {
    const band = DATA.halo.stantonMarker.bands.find((item) => item.band === state.haloBand);
    return {
      title: `Band ${band.band} from the Stanton star`,
      km: band.densest,
      detail: band.note || "Dense point of the band",
      window: `${comma(band.inner)}–${comma(band.outer)} km`,
    };
  }
  const forward = DATA.halo.routes.find((route) => route.from === state.haloFrom && route.to === state.haloTo);
  if (!forward) return null;
  const km = forward.out[state.haloBand - 1];
  const band = DATA.halo.stantonMarker.bands.find((item) => item.band === state.haloBand);
  return {
    title: `${state.haloFrom} toward ${state.haloTo}`,
    km,
    detail: band && band.note ? band.note : `Band ${state.haloBand}`,
    window: null,
  };
}

function hotkeyLabel(key) {
  const parts = [];
  if (key.ctrl) parts.push("Ctrl");
  if (key.alt) parts.push("Alt");
  if (key.shift) parts.push("Shift");
  parts.push(key.label || "M");
  return parts.join(" + ");
}

function normalizeKey(raw, fallback) {
  const base = fallback || DEFAULT_KEY;
  if (!raw || !raw.vk || !(raw.ctrl || raw.alt || raw.shift)) return { ...base };
  return {
    ctrl: !!raw.ctrl,
    shift: !!raw.shift,
    alt: !!raw.alt,
    vk: Number(raw.vk),
    label: String(raw.label || base.label).slice(0, 16),
  };
}

function hidesOverlay(key) {
  return key.ctrl && key.shift && !key.alt && key.vk === 72;
}

function keyName(event) {
  if (event.code.startsWith("Key")) return event.code.slice(3);
  if (event.code.startsWith("Digit")) return event.code.slice(5);
  if (event.code.startsWith("Numpad")) return "Num " + event.code.slice(6);
  if (event.code === "Space") return "Space";
  return event.code;
}

function fillSelect(select, options, current) {
  select.innerHTML = "";
  for (const option of options) {
    const node = document.createElement("option");
    node.value = option.value;
    node.textContent = option.label;
    select.appendChild(node);
  }
  if (options.some((option) => option.value === current)) select.value = current;
}

function renderWhere() {
  fillSelect($("system"), DATA.systems.map((system) => ({ value: system.id, label: system.name })), state.system);
  const places = [{ value: "any", label: "Anywhere in this system" }].concat(
    placesForSystem().map((place) => ({ value: place.id, label: `${place.name} — ${place.detail}` })),
  );
  if (state.place !== "any" && !places.some((place) => place.value === state.place)) state.place = "any";
  fillSelect($("place"), places, state.place);
  document.querySelectorAll(".methods [data-method]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.method === state.method));
  });
}

function renderMatch() {
  const box = $("match");
  const scan = $("scan").value.trim();
  if (!scan) {
    box.className = "match empty";
    box.textContent = "Type the number on the rock.";
    return;
  }
  const result = identify(scan);
  box.className = "match";
  if (!result.hits.length) {
    box.textContent = "No signature in this list.";
    return;
  }
  const shared = result.hits.filter((hit) => hit.delta === 0).length > 1;
  box.innerHTML = result.hits.map((hit) => {
    const bits = [];
    if (shared && hit.delta === 0) bits.push("same scan mass");
    bits.push(hit.local ? "at this place" : "not found in this system");
    const where = bits.join(" · ");
    const look = hit.ore.tell ? ` · ${hit.ore.tell}` : "";
    if (hit.delta === 0) {
      const cluster = hit.ore.max > 1 ? ` ×${hit.count}` : "";
      return `<strong class="exact">Exact · ${hit.ore.name}${cluster}${look}</strong><span>${where}</span>`;
    }
    const way = hit.value > result.mass ? "low" : "high";
    const tone = result.loose ? "away" : "close";
    const cluster = hit.ore.max > 1 ? ` ×${hit.count}` : "";
    return `<strong class="${tone}">${hit.ore.name}${cluster}${look} is ${comma(hit.value)}</strong><span class="${tone}">${comma(hit.delta)} ${way} · ${where}</span>`;
  }).join("");
}

function renderBoard() {
  const board = $("board");
  const chosen = new Set(selectedIds());
  const rows = oresHere()
    .filter((ore) => chosen.has(ore.id))
    .sort((a, b) => a.base - b.base || a.name.localeCompare(b.name));
  const scan = $("scan").value.trim();
  const result = scan ? identify(scan) : null;
  const hits = new Set();
  if (result) {
    for (const hit of result.hits) {
      if (hit.delta === 0) hits.add(`${hit.ore.id}:${hit.count}`);
    }
  }
  if (!rows.length) {
    board.innerHTML = "";
  } else {
    board.innerHTML = rows.map((ore) => {
      const tags = [];
      const limit = clusterLimit(ore);
      let oreHit = false;
      for (let count = 1; count <= limit; count += 1) {
        const matched = hits.has(`${ore.id}:${count}`);
        if (matched) oreHit = true;
        const mult = ore.max > 1 ? `<small>×${count}</small>` : "";
        tags.push(`<span class="tag${matched ? " hit" : ""}"><i></i><b>${comma(ore.base * count)}</b>${mult}</span>`);
      }
      if (!oreHit) {
        for (let count = limit + 1; count <= ore.max; count += 1) {
          if (hits.has(`${ore.id}:${count}`)) oreHit = true;
        }
      }
      const flag = ore.volatile ? "<em>VOL</em>" : "";
      const tell = ore.tell ? `<em class="tell">${ore.tell}</em>` : "";
      const named = oreHit ? " hit" : "";
      return `<div class="group ${ore.rarity}"><span class="gname${named}" style="--tell:${TELL_COLOR[ore.id] || "#e8d6aa"}">${ore.name}${tell}${flag}</span>${tags.join("")}</div>`;
    }).join("");
  }
  const note = $("board-note");
  if (state.method === "ship") {
    note.textContent = "The number on the rock is the base mass times the rocks in that cluster. 6,340 is two Quantainium. 21,350 is five Iron.";
  } else {
    note.textContent = "Hand and ROC gems that share a mass are marked by color. Pink, purple, and dull green all scan as 3,000. The ROC gems all scan as 4,000.";
  }
  const route = $("route-chip");
  if (state.showRoute && state.system === "stanton") {
    const drop = haloDrop();
    route.hidden = !drop;
    if (drop) route.innerHTML = `<b>${comma(drop.km)}</b><span>km left · ${drop.title}</span>`;
  } else {
    route.hidden = true;
    route.innerHTML = "";
  }
  const place = placeById(state.place);
  const where = state.place === "any" ? "Anywhere" : (place ? place.name : "");
  $("hud-hint").textContent = `${where} · ${hotkeyLabel(state.menuKey)}`;
  publishRegionSoon();
}

function renderOres() {
  const list = $("ore-list");
  const chosen = new Set(selectedIds());
  const ores = oresHere().slice().sort((a, b) => a.base - b.base);
  list.innerHTML = "";
  if (!ores.length) {
    list.innerHTML = '<p class="note">Nothing of this mining type is listed here.</p>';
    return;
  }
  for (const ore of ores) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `chip ${ore.rarity}`;
    button.setAttribute("aria-pressed", String(chosen.has(ore.id)));
    const chance = formatChance(chanceFor(ore));
    const look = ore.tell ? ` · ${ore.tell}` : "";
    button.textContent = `${ore.name}${look}${chance ? " " + chance : ""}`;
    button.addEventListener("click", () => {
      const next = new Set(selectedIds());
      if (next.has(ore.id)) next.delete(ore.id);
      else next.add(ore.id);
      setSelected([...next]);
      render();
      save();
    });
    list.appendChild(button);
  }
}

function renderHalo() {
  const halo = $("halo");
  const inStanton = state.system === "stanton";
  halo.hidden = !inStanton;
  if (!inStanton) return;
  const stations = DATA.halo.stations.map((station) => ({
    value: station.id,
    label: `${station.id} · ${station.name}`,
  }));
  fillSelect($("halo-from"), stations, state.haloFrom);
  const destinations = DATA.halo.routes
    .filter((route) => route.from === state.haloFrom)
    .map((route) => ({ value: route.to, label: route.to }));
  if (!destinations.some((item) => item.value === state.haloTo) && destinations.length) {
    state.haloTo = destinations[0].value;
  }
  fillSelect($("halo-to"), destinations, state.haloTo);
  document.querySelectorAll("#halo-mode button").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.halo === state.haloMode));
  });
  $("halo-hud").hidden = state.haloMode !== "hud";
  $("halo-star").hidden = state.haloMode !== "star";
  $("show-route").checked = state.showRoute;

  const bands = $("halo-bands");
  bands.innerHTML = "";
  for (const band of DATA.halo.stantonMarker.bands) {
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-pressed", String(band.band === state.haloBand));
    const tag = band.band === 5 ? "Quant" : band.band === 7 ? "Quant 2" : "";
    button.innerHTML = `Band ${band.band}${tag ? `<small>${tag}</small>` : ""}`;
    button.addEventListener("click", () => {
      state.haloBand = band.band;
      render();
      save();
    });
    bands.appendChild(button);
  }
  const drop = haloDrop();
  const readout = $("halo-readout");
  if (!drop) {
    readout.innerHTML = '<p class="note">That pair is not on the refinery charts. Try the Stanton-star method.</p>';
    return;
  }
  const extra = drop.window ? `<div class="drop-sub">Band spans ${drop.window}</div>` : "";
  readout.innerHTML = `<div>${drop.title}</div><div class="drop">${comma(drop.km)} km</div><div class="drop-sub">${(drop.km / 1e6).toFixed(2)} Gm · ${drop.detail}</div>${extra}`;
}

function renderBest() {
  const box = $("best-spots");
  const ranked = bestPlaces();
  if (!selectedIds().length) {
    box.innerHTML = '<p class="note">Tick ores to rank the places that have them.</p>';
    return;
  }
  if (!ranked.length) {
    box.innerHTML = '<p class="note">None of the ticked ores spawn in this system.</p>';
    return;
  }
  const shown = ranked.slice(0, 5);
  box.innerHTML = '<p class="best-head">Best spots</p>';
  for (const row of shown) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "spot";
    button.setAttribute("aria-pressed", String(row.place.id === state.place));
    const sum = Math.round(row.sum * 10) / 10;
    button.innerHTML = `<span><b>${row.place.name}</b><small>${row.place.detail}</small></span><small>${row.hits.length} of ${selectedIds().length} · ${sum}%</small>`;
    button.addEventListener("click", () => {
      goToPlace(row.place.system, row.place.id);
      render();
      save();
    });
    box.appendChild(button);
  }
}

function renderFinder() {
  const ores = DATA.ores.filter((ore) => ore.method === state.method);
  if (!ores.some((ore) => ore.id === state.findOre) && ores.length) state.findOre = ores[0].id;
  fillSelect($("find-ore"), ores.map((ore) => ({
    value: ore.id,
    label: ore.tell ? `${ore.name} · ${ore.tell}` : ore.name,
  })), state.findOre);
  const ore = oreById(state.findOre);
  const list = $("find-list");
  list.innerHTML = "";
  if (!ore) return;
  const order = [state.system, ...DATA.systems.map((item) => item.id).filter((id) => id !== state.system)];
  const grouped = order.map((system) => ({
    system,
    name: (DATA.systems.find((item) => item.id === system) || {}).name || system,
    spots: spotsFor(ore).filter((item) => item.place.system === system),
  })).filter((group) => group.spots.length);
  const flat = grouped.flatMap((group) => group.spots.map((spot) => ({ ...spot, systemName: group.name })));
  const shown = state.findAll ? flat : flat.slice(0, 8);
  let lastSystem = "";
  for (const spot of shown) {
    if (spot.place.system !== lastSystem) {
      lastSystem = spot.place.system;
      const label = document.createElement("p");
      label.className = "sys-label";
      label.textContent = spot.systemName;
      list.appendChild(label);
    }
    const button = document.createElement("button");
    button.type = "button";
    button.className = "spot";
    button.setAttribute("aria-pressed", String(spot.place.id === state.place && state.system === spot.place.system));
    const chance = formatChance(spot.chance);
    button.innerHTML = `<span><b>${spot.place.name}</b><small>${spot.place.detail}</small></span><small>${chance || "listed"}</small>`;
    button.addEventListener("click", () => {
      goToPlace(spot.place.system, spot.place.id, ore.id);
      render();
      save();
    });
    list.appendChild(button);
  }
  if (flat.length > 8) {
    const more = document.createElement("button");
    more.type = "button";
    more.textContent = state.findAll ? "Show the best 8" : `Show all ${flat.length}`;
    more.addEventListener("click", () => {
      state.findAll = !state.findAll;
      renderFinder();
    });
    list.appendChild(more);
  }
}

function renderPresets() {
  const list = $("preset-list");
  list.innerHTML = "";
  if (!state.presets.length) {
    list.innerHTML = '<p class="note">No hunts saved yet.</p>';
  }
  for (const preset of state.presets) {
    const row = document.createElement("div");
    row.className = "preset-save";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "preset-row";
    button.setAttribute("aria-pressed", String(preset.id === state.activePreset && presetMatches(preset)));
    const place = placeById(preset.place);
    const where = preset.place === "any" ? "Anywhere" : (place ? place.name : preset.place);
    button.innerHTML = `<span><b>${preset.name}</b><small>${where}</small></span>`;
    button.addEventListener("click", () => {
      applyPreset(preset);
      render();
      save();
    });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "kill";
    remove.textContent = "Remove";
    remove.addEventListener("click", () => {
      state.presets = state.presets.filter((item) => item.id !== preset.id);
      if (state.activePreset === preset.id) state.activePreset = "";
      renderPresets();
      save();
    });
    row.appendChild(button);
    row.appendChild(remove);
    list.appendChild(row);
  }
  const key = $("preset-key");
  if (!key.classList.contains("armed")) key.textContent = hotkeyLabel(state.presetKey);
}

function applyPreset(preset) {
  const clean = cleanPreset(preset);
  if (!clean) return;
  state.system = clean.system;
  state.place = clean.place;
  state.method = clean.method;
  state.selected = {
    ship: [...clean.selected.ship],
    roc: [...clean.selected.roc],
    fps: [...clean.selected.fps],
  };
  state.showRoute = clean.showRoute;
  state.haloFrom = clean.haloFrom;
  state.haloTo = clean.haloTo;
  state.haloBand = clean.haloBand;
  state.haloMode = clean.haloMode;
  state.activePreset = clean.id;
  if (!selectedIds().length) setSelected(highValueIds());
}

function saveHunt() {
  const typed = $("preset-name").value.trim();
  const place = placeById(state.place);
  const fallback = state.place === "any" ? "Anywhere" : (place ? place.name : "Hunt");
  const name = (typed || fallback).slice(0, 24);
  const existing = state.presets.find((item) => item.name.toLowerCase() === name.toLowerCase());
  const captured = capturePreset(name);
  if (existing) {
    captured.id = existing.id;
    state.presets = state.presets.map((item) => (item.id === existing.id ? captured : item));
  } else {
    state.presets = [...state.presets, captured].slice(-12);
  }
  state.activePreset = captured.id;
  $("preset-name").value = "";
}

let screenInfo = { monitors: [], monitor: "", monitorSaved: "game", gameMonitor: "" };

function cleanMonitorId(raw) {
  const text = String(raw || "").trim();
  if (!text.startsWith("\\\\.\\") || text.length > 64) return "";
  return text;
}

function monitorChoice(raw) {
  const text = String(raw || "").trim();
  if (!text || text.toLowerCase() === "game") return "game";
  return cleanMonitorId(text) || "game";
}

function renderMonitors() {
  const box = $("monitor-list");
  const note = $("monitor-note");
  if (!box || !note) return;
  const monitors = screenInfo.monitors || [];
  if (!monitors.length) {
    box.replaceChildren();
    return;
  }
  const choice = monitorChoice(state.monitor);
  const buttons = [{ id: "game", label: "Game" }, ...monitors.map((item) => ({ id: item.id, label: item.label || "Screen" }))];
  box.replaceChildren(...buttons.map((item) => {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.monitor = item.id;
    button.textContent = item.label;
    button.setAttribute("aria-pressed", String(item.id === choice));
    return button;
  }));
  const game = monitors.find((item) => item.id === screenInfo.gameMonitor);
  const here = monitors.find((item) => item.id === screenInfo.monitor);
  const savedHere = monitors.some((item) => item.id === choice);
  if (choice === "game") {
    if (game) note.textContent = `Tags follow Star Citizen on ${game.label}.`;
    else if (here) note.textContent = `Star Citizen isn't open. Tags are on ${here.label} until it is.`;
    else note.textContent = "Tags follow the screen Star Citizen is using.";
  } else if (!savedHere) {
    note.textContent = here
      ? `The saved screen is unplugged. Tags are on ${here.label} until it is back.`
      : "The saved screen is unplugged.";
  } else {
    note.textContent = "Tags and this menu stay on the screen you pick.";
  }
}

function renderChrome() {
  document.body.classList.toggle("menu-open", state.menuOpen);
  $("scale").value = String(state.scale);
  $("scale-value").textContent = state.scale + "%";
  document.documentElement.style.fontSize = (15 * state.scale) / 100 + "px";
  document.title = APP_NAME;
  $("app-name").textContent = "Uboo's";
  $("patch-line").textContent = `${APP_VERSION} · signatures ${DATA.patch}`;
  $("read-signature").checked = !!state.readSignature;
  $("scan-chime").checked = !!state.scanChime;
  state.scanVolume = clampVolume(state.scanVolume);
  $("chime-volume").value = String(state.scanVolume);
  $("chime-volume-value").textContent = state.scanVolume + "%";
  const readerOn = !!state.readSignature;
  $("scan-chime").disabled = !readerOn;
  $("chime-volume").disabled = !readerOn;
  $("chime-box").classList.toggle("is-off", !readerOn);
  const hotkey = $("hotkey");
  if (!hotkey.classList.contains("armed")) hotkey.textContent = hotkeyLabel(state.menuKey);
  document.querySelectorAll("#tag-mode button").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.tags === state.tags));
  });
  document.querySelectorAll("#hud-side button").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.side === state.hudSide));
  });
  renderMonitors();
}

function render() {
  renderWhere();
  renderMatch();
  renderBoard();
  renderOres();
  renderBest();
  renderFinder();
  renderHalo();
  renderPresets();
  renderChrome();
}

function snapshot() {
  const body = {
    system: state.system,
    place: state.place,
    method: state.method,
    selected: state.selected,
    showRoute: state.showRoute,
    haloFrom: state.haloFrom,
    haloTo: state.haloTo,
    haloBand: state.haloBand,
    haloMode: state.haloMode,
    scale: state.scale,
    scan: state.scan || "",
    menuKey: state.menuKey,
    tags: state.tags,
    hudSide: state.hudSide,
    findOre: state.findOre,
    presets: state.presets,
    activePreset: state.activePreset,
    presetKey: state.presetKey,
    monitor: state.monitor || "game",
    readSignature: !!state.readSignature,
    scanChime: !!state.scanChime,
    scanVolume: clampVolume(state.scanVolume),
  };
  return body;
}

let saveTimer = 0;
function save() {
  if (SELFTEST) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(snapshot()),
    }).catch(() => {});
  }, 150);
}

function applySaved(saved, keepMenu) {
  const menuOpen = state.menuOpen;
  const findAll = state.findAll;
  Object.assign(state, saved);
  state.readSignature = !!saved.readSignature;
  state.scanChime = !!saved.scanChime;
  state.scanVolume = clampVolume(saved.scanVolume);
  state.menuKey = normalizeKey(saved.menuKey, DEFAULT_KEY);
  state.presetKey = normalizeKey(saved.presetKey, DEFAULT_PRESET_KEY);
  state.menuOpen = keepMenu ? menuOpen : false;
  state.findAll = findAll;
  delete state.opacity;
  delete state.glass;
  delete state.bounds;
  delete state.compact;
  state.scan = String(state.scan || "");
  state.tags = ["all", "pair", "base"].includes(state.tags) ? state.tags : "all";
  state.hudSide = ["top", "left", "right"].includes(state.hudSide) ? state.hudSide : "top";
  state.monitor = monitorChoice(saved.monitor);
  state.presets = (Array.isArray(saved.presets) ? saved.presets : []).map(cleanPreset).filter(Boolean).slice(0, 12);
  state.activePreset = String(saved.activePreset || "");
  state.findOre = String(saved.findOre || state.findOre || "quantainium");
  $("scan").value = state.scan;
  if (!state.selected || !state.selected.ship) {
    state.selected = { ship: [], roc: [], fps: [] };
  }
}

async function loadSettings(keepMenu) {
  if (SELFTEST) return;
  try {
    const response = await fetch("/api/settings");
    if (!response.ok) return;
    applySaved(await response.json(), keepMenu);
  } catch (_error) {
    /* opened outside the host */
  }
}

function keepSelection() {
  const present = new Set(oresHere().map((ore) => ore.id));
  const kept = selectedIds().filter((id) => present.has(id));
  if (kept.length) setSelected(kept);
  else setSelected(highValueIds());
}

function postCommand(cmd) {
  fetch("/api/command", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ cmd }),
  }).catch(() => {});
}

function previewChime() {
  if (SELFTEST) return;
  fetch("/api/command", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ cmd: "chime-preview", volume: state.scanVolume }),
  }).catch(() => {});
}

function setMenu(open) {
  state.menuOpen = open;
  document.body.classList.toggle("menu-open", open);
  publishRegionSoon();
  postCommand(open ? "menu-open" : "menu-close");
}

let capturing = "";

function bind() {
  $("system").addEventListener("change", () => {
    state.system = $("system").value;
    state.place = "any";
    keepSelection();
    render();
    save();
  });
  $("place").addEventListener("change", () => {
    state.place = $("place").value;
    keepSelection();
    render();
    save();
  });
  document.querySelectorAll(".methods [data-method]").forEach((button) => {
    button.addEventListener("click", () => {
      state.method = button.dataset.method;
      if (state.place !== "any" && !placesForSystem().some((place) => place.id === state.place)) {
        state.place = "any";
      }
      if (!selectedIds().length) setSelected(highValueIds());
      render();
      save();
    });
  });
  $("scan").addEventListener("input", () => {
    state.scan = $("scan").value.trim();
    renderMatch();
    renderBoard();
    save();
  });
  $("pick-value").addEventListener("click", () => { setSelected(highValueIds()); render(); save(); });
  $("pick-all").addEventListener("click", () => { setSelected(oresHere().map((ore) => ore.id)); render(); save(); });
  $("pick-none").addEventListener("click", () => { setSelected([]); render(); save(); });
  $("btn-close").addEventListener("click", () => {
    postCommand("shutdown");
    setTimeout(() => window.close(), 150);
  });
  $("halo-from").addEventListener("change", () => {
    state.haloFrom = $("halo-from").value;
    render();
    save();
  });
  $("halo-to").addEventListener("change", () => {
    state.haloTo = $("halo-to").value;
    render();
    save();
  });
  document.querySelectorAll("#halo-mode button").forEach((button) => {
    button.addEventListener("click", () => {
      state.haloMode = button.dataset.halo;
      render();
      save();
    });
  });
  $("show-route").addEventListener("change", () => {
    state.showRoute = $("show-route").checked;
    render();
    save();
  });
  $("scale").addEventListener("input", () => {
    state.scale = Number($("scale").value);
    renderChrome();
    publishRegionSoon();
    save();
  });
  $("read-signature").addEventListener("change", () => {
    state.readSignature = $("read-signature").checked;
    renderChrome();
    save();
  });
  $("scan-chime").addEventListener("change", () => {
    state.scanChime = $("scan-chime").checked;
    save();
    if (state.scanChime && state.readSignature) previewChime();
  });
  $("chime-volume").addEventListener("input", () => {
    state.scanVolume = clampVolume($("chime-volume").value);
    $("chime-volume-value").textContent = state.scanVolume + "%";
    save();
  });
  $("chime-volume").addEventListener("change", () => {
    if (state.readSignature) previewChime();
  });
  document.querySelectorAll("#tag-mode button").forEach((button) => {
    button.addEventListener("click", () => {
      state.tags = button.dataset.tags;
      render();
      save();
    });
  });
  document.querySelectorAll("#hud-side button").forEach((button) => {
    button.addEventListener("click", () => {
      state.hudSide = button.dataset.side;
      render();
      save();
    });
  });
  $("monitor-list").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-monitor]");
    if (!button) return;
    const monitor = button.dataset.monitor === "game" ? "game" : cleanMonitorId(button.dataset.monitor);
    if (!monitor || monitor === state.monitor) return;
    state.monitor = monitor;
    renderMonitors();
    save();
  });
  $("find-ore").addEventListener("change", () => {
    state.findOre = $("find-ore").value;
    state.findAll = false;
    renderFinder();
    save();
  });
  $("preset-save").addEventListener("click", () => {
    saveHunt();
    renderPresets();
    save();
  });
  $("preset-name").addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      saveHunt();
      renderPresets();
      save();
    }
  });
  $("preset-key").addEventListener("click", () => armKey("preset"));
  $("hotkey").addEventListener("click", () => armKey("menu"));
}

function armKey(which) {
  const button = $(which === "menu" ? "hotkey" : "preset-key");
  if (capturing === which) {
    capturing = "";
    button.classList.remove("armed");
    renderChrome();
    renderPresets();
    postCommand("resumehotkey");
    return;
  }
  capturing = which;
  button.classList.add("armed");
  button.textContent = "Press a key…";
  postCommand("pausehotkey");
}

function bindKeys() {
  window.addEventListener("keydown", (event) => {
    if (SELFTEST) return;
    if (capturing) {
      event.preventDefault();
      event.stopPropagation();
      const button = $(capturing === "menu" ? "hotkey" : "preset-key");
      if (event.key === "Escape") {
        capturing = "";
        button.classList.remove("armed");
        renderChrome();
        renderPresets();
        postCommand("resumehotkey");
        return;
      }
      if (["Control", "Shift", "Alt", "Meta"].includes(event.key)) return;
      if (!event.ctrlKey && !event.altKey && !event.shiftKey) {
        button.textContent = "Hold Ctrl, Alt, or Shift";
        return;
      }
      if (event.keyCode < 8 || event.keyCode > 255) return;
      const next = {
        ctrl: event.ctrlKey,
        alt: event.altKey,
        shift: event.shiftKey,
        vk: event.keyCode,
        label: keyName(event),
      };
      if (hidesOverlay(next)) {
        button.textContent = "That key hides the overlay";
        return;
      }
      if (capturing === "menu") state.menuKey = next;
      else state.presetKey = next;
      capturing = "";
      button.classList.remove("armed");
      render();
      save();
      return;
    }
    if (event.key === "Escape" && state.menuOpen) {
      event.preventDefault();
      setMenu(false);
    }
  }, true);
}

let regionTimer = 0;
function publishRegionSoon() {
  if (SELFTEST) return;
  clearTimeout(regionTimer);
  regionTimer = setTimeout(() => requestAnimationFrame(publishRegion), 40);
}

function publishRegion() {
  if (SELFTEST) return;
  const nodes = [...document.querySelectorAll("#hud .gname, #hud .tag, #hud .hint, #route-chip")];
  const rects = [];
  for (const node of nodes) {
    if (node.hidden) continue;
    const rect = node.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) continue;
    rects.push({ x: rect.x, y: rect.y, w: rect.width, h: rect.height, radius: 10 });
  }
  if (state.menuOpen) {
    const menu = $("menu").getBoundingClientRect();
    rects.push({ x: menu.x, y: menu.y, w: menu.width, h: menu.height, radius: 18 });
  }
  fetch("/api/region", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      dpr: window.devicePixelRatio || 1,
      outerWidth: window.outerWidth,
      outerHeight: window.outerHeight,
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      rects,
    }),
  }).catch(() => {});
}

function hitReadingLabel(hit) {
  const name = hit && hit.name != null ? String(hit.name) : "";
  const count = Number(hit && hit.count);
  return count > 1 ? name + " ×" + count : name;
}

function showReading(reading) {
  const line = $("reading-line");
  if (!line) return;
  if (!reading || reading.status === "off") {
    line.textContent = "Reader is off.";
    return;
  }
  if (reading.status === "missing") {
    line.textContent = "Windows OCR is not available on this PC.";
    return;
  }
  if (reading.status === "error") {
    line.textContent = reading.error || "The reader hit an error.";
    return;
  }
  if (reading.status === "watching") {
    line.textContent = "Watching the rock. Look at the signature number.";
    return;
  }
  if (reading.status !== "found") return;
  const hits = Array.isArray(reading.hits) ? reading.hits : [];
  if (!hits.length) return;
  const mass = reading.detail == null || reading.detail === "" ? "" : String(reading.detail);
  if (hits.length === 1) {
    const place = hits[0].local === false ? "not at this place" : "at this place";
    const parts = [hitReadingLabel(hits[0])];
    if (mass) parts.push(mass);
    parts.push(place);
    line.textContent = parts.filter(Boolean).join(" · ");
    return;
  }
  const parts = [hits.map(hitReadingLabel).join(" · "), "same scan mass"];
  if (mass) parts.push(mass);
  if (hits.every((hit) => hit.local === false)) parts.push("not at this place");
  line.textContent = parts.join(" · ");
}

let presetStamp = null;
async function pollHost() {
  if (SELFTEST) return;
  try {
    const response = await fetch("/api/state");
    if (response.ok) {
      const host = await response.json();
      const stamp = Number(host.presetStamp) || 0;
      if (presetStamp === null) presetStamp = stamp;
      else if (stamp !== presetStamp && !capturing) {
        presetStamp = stamp;
        await loadSettings(true);
        render();
        publishRegionSoon();
      }
      if (!!host.menuOpen !== state.menuOpen && !capturing) {
        state.menuOpen = !!host.menuOpen;
        document.body.classList.toggle("menu-open", state.menuOpen);
        publishRegionSoon();
      }
      const nextScreens = {
        monitors: Array.isArray(host.monitors) ? host.monitors : [],
        monitor: String(host.monitor || ""),
        monitorSaved: monitorChoice(host.monitorSaved),
        gameMonitor: String(host.gameMonitor || ""),
      };
      if (JSON.stringify(screenInfo) !== JSON.stringify(nextScreens)) {
        screenInfo = nextScreens;
        renderMonitors();
      }
    }
  } catch (_error) {
    /* host is closing */
  }
  try {
    const response = await fetch("/api/reading");
    if (!response.ok) return;
    showReading(await response.json());
  } catch (_error) {
    /* leave the last line alone */
  }
}

function runSelfTest() {
  const lines = [];
  const check = (name, ok) => lines.push((ok ? "PASS " : "FAIL ") + name);
  state.system = "stanton";
  state.place = "stanton-aaron-halo";
  state.method = "ship";
  setSelected(highValueIds());
  const quant = DATA.ores.find((ore) => ore.id === "quantainium");
  check("quant base", quant.base === 3170 && quant.base * 2 === 6340);
  check("aaron halo has quant", oresHere().some((ore) => ore.id === "quantainium"));
  check("aaron halo has no stileron", !oresHere().some((ore) => ore.id === "stileron"));
  const shipMasses = new Map();
  let collision = false;
  for (const ore of DATA.ores.filter((item) => item.method === "ship")) {
    for (let count = 1; count <= ore.max; count += 1) {
      const mass = ore.base * count;
      if (shipMasses.has(mass)) collision = true;
      shipMasses.set(mass, ore.id);
    }
  }
  check("ship signatures are unique", !collision);
  const exact = identify("6340");
  check("6340 is quant x2", exact.hits.length === 1 && exact.hits[0].ore.id === "quantainium" && exact.hits[0].count === 2 && exact.hits[0].delta === 0 && exact.hits[0].local);
  const stileron = identify("3185");
  check("3185 is stileron and not on Aaron Halo", stileron.hits[0].ore.id === "stileron" && stileron.hits[0].local === false);
  const iron = identify("21350");
  check("21350 is iron x5", iron.hits.length === 1 && iron.hits[0].ore.id === "iron" && iron.hits[0].count === 5 && iron.hits[0].delta === 0);
  state.system = "pyro";
  state.place = "any";
  const pyro = oresHere().map((ore) => ore.id);
  check("pyro has stileron", pyro.includes("stileron") && pyro.includes("riccite"));
  check("pyro has no quant", !pyro.includes("quantainium"));
  state.system = "nyx";
  const nyx = oresHere().map((ore) => ore.id);
  check("nyx has savrilium", nyx.includes("savrilium") && nyx.includes("lindinium") && !nyx.includes("quantainium"));
  const route = DATA.halo.routes.find((item) => item.from === "HUR-L1" && item.to === "ARC-L4");
  check("HUR-L1 to ARC-L4 band 5", route.out[4] === 8678114);
  const arc = DATA.halo.routes.find((item) => item.from === "ARC-L1" && item.to === "CRU-L4");
  check("ARC-L1 to CRU-L4 band 5", arc.out[4] === 14292609);
  state.system = "pyro";
  render();
  check("halo hidden in pyro", $("halo").hidden === true);
  state.system = "nyx";
  render();
  check("halo hidden in nyx", $("halo").hidden === true);
  state.system = "stanton";
  state.place = "stanton-aaron-halo";
  state.method = "ship";
  setSelected(["quantainium", "beryl"]);
  render();
  check("halo shown in stanton", $("halo").hidden === false);
  const text = $("board").textContent;
  check("board shows quant masses", text.includes("3,170") && text.includes("6,340"));
  check("board shows beryl", text.includes("3,540") && text.includes("14,160"));
  state.tags = "base";
  render();
  check("base row hides the second quant rock", $("board").textContent.includes("3,170") && !$("board").textContent.includes("6,340"));
  state.tags = "pair";
  render();
  const pairText = $("board").textContent;
  check("pair row keeps two quant rocks", pairText.includes("3,170") && pairText.includes("6,340") && !pairText.includes("14,160"));
  state.tags = "all";
  state.method = "fps";
  state.system = "stanton";
  state.place = "any";
  const gems = identify("3000");
  const gemIds = gems.hits.filter((hit) => hit.delta === 0).map((hit) => hit.ore.id).sort();
  check("3000 is the three hand gems", gemIds.join() === "aphorite,dolivine,hadanite");
  check("hadanite is pink", oreById("hadanite").tell === "Pink" && oreById("feynmaline").tell === "Bright blue spikes");
  setSelected(["hadanite", "aphorite", "dolivine"]);
  render();
  check("board shows the gem colors", $("board").textContent.includes("Pink") && $("board").textContent.includes("Purple") && $("board").textContent.includes("Dull green"));
  const quantSpots = spotsFor(oreById("quantainium"));
  check("quant finder includes the halo", quantSpots.some((spot) => spot.place.id === "stanton-aaron-halo"));
  state.method = "ship";
  state.system = "stanton";
  state.place = "any";
  setSelected(["quantainium"]);
  const ranked = bestPlaces();
  check("quant ranks aaron halo", ranked.some((row) => row.place.id === "stanton-aaron-halo") && ranked.every((row) => row.place.system === "stanton"));
  state.place = "stanton-aaron-halo";
  state.haloFrom = "HUR-L1";
  state.haloTo = "ARC-L4";
  state.haloBand = 5;
  state.haloMode = "hud";
  state.showRoute = true;
  const hunt = capturePreset("Halo Quant");
  state.presets = [hunt];
  state.activePreset = hunt.id;
  check("saved hunt matches the current setup", presetMatches(hunt));
  state.system = "pyro";
  check("a changed system leaves the hunt", !presetMatches(hunt));
  applyPreset(hunt);
  check("loading the hunt returns to the halo", state.system === "stanton" && state.place === "stanton-aaron-halo" && state.showRoute === true);
  state.hudSide = "right";
  state.tags = "all";
  render();
  check("position control is pressed", $("hud-side").querySelector('[data-side="right"]').getAttribute("aria-pressed") === "true");
  check("screen picker is in the look section", !!$("monitor-list") && !!$("monitor-note"));
  check("signature reader toggle exists", !!$("read-signature") && $("read-signature").type === "checkbox" && state.readSignature === false);
  check("scan chime stays off until the reader is on", !!$("scan-chime") && !$("scan-chime").checked && $("scan-chime").disabled && state.scanChime === false);
  check("chime volume defaults quiet", $("chime-volume").type === "range" && $("chime-volume").disabled && Number($("chime-volume").value) === 45 && $("chime-volume-value").textContent === "45%");
  screenInfo = {
    monitors: [
      { id: "\\\\.\\DISPLAY1", label: "Primary · 2560×1440", primary: true },
      { id: "\\\\.\\DISPLAY2", label: "Left · 1920×1080", primary: false },
    ],
    monitor: "\\\\.\\DISPLAY1",
    monitorSaved: "game",
    gameMonitor: "\\\\.\\DISPLAY2",
  };
  state.monitor = "game";
  renderMonitors();
  const screenButtons = [...$("monitor-list").querySelectorAll("button")];
  const gameButton = screenButtons.find((button) => button.dataset.monitor === "game");
  const otherScreen = screenButtons.find((button) => String(button.dataset.monitor).endsWith("DISPLAY2"));
  check("both screens are listed", screenButtons.length === 3 && $("monitor-list").textContent.includes("Left · 1920×1080"));
  check("the game screen is the default", gameButton?.getAttribute("aria-pressed") === "true");
  check("the note names the game screen", $("monitor-note").textContent.includes("Star Citizen") && $("monitor-note").textContent.includes("Left"));
  bind();
  if (otherScreen) otherScreen.click();
  check("picking a screen is remembered in the page", state.monitor.endsWith("DISPLAY2"));
  check("where list has the halo", $("find-list").textContent.includes("Aaron Halo"));
  check("app is Uboo's Mining Overlay 1.0.1", document.title === "Uboo's Mining Overlay" && $("patch-line").textContent.startsWith("1.0.1"));
  const ok = lines.every((line) => line.startsWith("PASS"));
  const node = document.createElement("pre");
  node.id = "selftest";
  node.textContent = (ok ? "SELFTEST OK\n" : "SELFTEST FAIL\n") + lines.join("\n");
  document.body.appendChild(node);
}

async function main() {
  bind();
  bindKeys();
  await loadSettings();
  if (!selectedIds().length) setSelected(highValueIds());
  render();
  setInterval(pollHost, 200);
  window.addEventListener("resize", publishRegionSoon);
  let ticks = 0;
  const boot = setInterval(() => {
    publishRegion();
    ticks += 1;
    if (ticks > 8) clearInterval(boot);
  }, 300);
}

if (SELFTEST) {
  runSelfTest();
} else {
  main();
}
