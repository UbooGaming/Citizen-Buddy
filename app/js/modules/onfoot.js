/**
 * On-Foot Vitals, Survival & Character Status Module.
 */

function vitalClass(val) {
  const v = Number(val) || 0;
  return v <= 25 ? "danger" : v <= 55 ? "warn" : "ok";
}

export function mountOnFoot(container) {
  container.innerHTML = `
    <div class="grid-2">
      <div class="panel">
        <div class="panel-head">
          <span class="panel-title">Biometrics &amp; Survival</span>
          <span class="panel-sub" id="of-posture">STANDING</span>
        </div>

        <div class="row" style="gap:6px; flex-wrap:wrap; margin-bottom:2px;">
          <span class="badge badge-live" id="of-atmo-badge">HELMET SAFE (BREATHABLE)</span>
          <span class="badge badge-demo" id="of-arm-badge">OPEN ZONE</span>
          <span class="badge badge-demo hidden" id="of-rad-badge">RAD 0.0</span>
          <span class="badge badge-off hidden" id="of-intox-badge">INTOXICATED</span>
        </div>

        <div class="grid-2" style="gap:10px;">
          <div class="list-item" style="border-left-color:var(--ok);">
            <div class="kv-label">Health</div>
            <div class="big-metric" style="font-size:2rem;" id="of-hp">100%</div>
          </div>
          <div class="list-item" style="border-left-color:var(--accent);">
            <div class="kv-label">Heart Rate</div>
            <div class="big-metric" style="font-size:2rem;" id="of-bpm">72 <span class="big-unit">BPM</span></div>
          </div>
        </div>

        <div class="bar-wrap">
          <div class="kv-row"><span class="kv-label">Suit Oxygen</span><span class="kv-val" id="of-o2-val">100%</span></div>
          <div class="bar-track"><div class="bar-fill ok" id="of-o2-bar" style="width:100%"></div></div>
        </div>
        <div class="bar-wrap">
          <div class="kv-row"><span class="kv-label">Hydration</span><span class="kv-val" id="of-hyd-val">100%</span></div>
          <div class="bar-track"><div class="bar-fill ok" id="of-hyd-bar" style="width:100%"></div></div>
        </div>
        <div class="bar-wrap">
          <div class="kv-row"><span class="kv-label">Nutrition / Hunger</span><span class="kv-val" id="of-hun-val">100%</span></div>
          <div class="bar-track"><div class="bar-fill ok" id="of-hun-bar" style="width:100%"></div></div>
        </div>
        <div class="bar-wrap">
          <div class="kv-row"><span class="kv-label">Stamina</span><span class="kv-val" id="of-sta-val">100%</span></div>
          <div class="bar-track"><div class="bar-fill" id="of-sta-bar" style="width:100%"></div></div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-head">
          <span class="panel-title">Environment, Wallet &amp; Status</span>
          <span class="badge badge-live" id="of-cs">CS 0</span>
        </div>

        <div class="grid-2" style="gap:10px;">
          <div class="list-item">
            <div class="kv-label">Body Temp</div>
            <div class="kv-val" style="font-size:1.3rem;" id="of-btemp">37.0 °C</div>
          </div>
          <div class="list-item">
            <div class="kv-label">Ambient Temp</div>
            <div class="kv-val" style="font-size:1.3rem;" id="of-atemp">21.0 °C</div>
          </div>
          <div class="list-item">
            <div class="kv-label">Local Gravity</div>
            <div class="kv-val" style="font-size:1.15rem;" id="of-grav">1.00 G</div>
          </div>
          <div class="list-item">
            <div class="kv-label">Atmo Pressure</div>
            <div class="kv-val" style="font-size:1.15rem;" id="of-press">1.00 atm</div>
          </div>
        </div>

        <div class="list-item">
          <div class="kv-label">Current Location / Zone</div>
          <div class="kv-val" style="font-size:1.05rem; margin-top:2px;" id="of-loc">—</div>
          <div class="muted" style="font-size:0.74rem; margin-top:2px;" id="of-juris"></div>
        </div>

        <div class="list-item" style="border-left-color:var(--warn);">
          <div class="kv-label">Wallet Balance</div>
          <div class="kv-val" style="font-size:1.35rem; color:var(--warn);" id="of-auec">0 aUEC</div>
        </div>

        <div class="list-item">
          <div class="kv-label">Citizen Handle &amp; Shard</div>
          <div class="kv-val" id="of-handle-shard">—</div>
        </div>
      </div>
    </div>
  `;
}

export function updateOnFoot(container, state) {
  const c = state.telemetry.character;
  const log = state.log || {};

  const setText = (id, text) => {
    const el = container.querySelector(`#${id}`);
    if (el) el.textContent = text;
  };
  const setBar = (id, pct, cls) => {
    const el = container.querySelector(`#${id}`);
    if (!el) return;
    el.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    if (cls) el.className = `bar-fill ${cls}`;
  };

  setText("of-posture", (c.posture || "STANDING").toUpperCase());
  setText("of-hp", `${Math.round(c.health)}%`);
  const bpmEl = container.querySelector("#of-bpm");
  if (bpmEl) bpmEl.innerHTML = `${c.heart_rate} <span class="big-unit">BPM</span>`;

  setText("of-o2-val", `${c.oxygen}%`);
  setBar("of-o2-bar", c.oxygen, vitalClass(c.oxygen));
  setText("of-hyd-val", `${c.hydration}%`);
  setBar("of-hyd-bar", c.hydration, vitalClass(c.hydration));
  setText("of-hun-val", `${c.hunger}%`);
  setBar("of-hun-bar", c.hunger, vitalClass(c.hunger));
  setText("of-sta-val", `${c.stamina}%`);
  setBar("of-sta-bar", c.stamina, "");

  setText("of-btemp", `${c.body_temp_c} °C`);
  setText("of-atemp", `${c.ambient_temp_c} °C`);
  setText("of-grav", typeof c.gravity === "number" ? `${c.gravity.toFixed(2)} G` : "—");
  setText("of-press", typeof c.pressure_atm === "number" ? `${c.pressure_atm.toFixed(2)} atm` : "—");
  const detLoc = state.mining_overlay && state.mining_overlay.detected_location;
  const rawZone = (c.location && c.location !== "—" ? c.location : "") || (log.last_zone && log.last_zone !== "—" ? log.last_zone : "");
  const isFriendlyZone = rawZone && !/^RR_/i.test(rawZone);
  const friendlyLoc = isFriendlyZone
    ? rawZone
    : (detLoc && detLoc.place_name)
      ? `${detLoc.place_name} (${(detLoc.system || "").toUpperCase()})`
      : (rawZone || "—");
  setText("of-loc", friendlyLoc);
  setText("of-juris", c.jurisdiction ? `Jurisdiction: ${c.jurisdiction}` : "");

  // Alpha 5.0 Survival Badges (Breathable Atmo, Armistice, Radiation, Intoxication)
  const atmoEl = container.querySelector("#of-atmo-badge");
  if (atmoEl) {
    const safe = c.breathable_atmosphere !== false;
    atmoEl.textContent = safe ? "✓ HELMET SAFE (BREATHABLE)" : "⚠ VACUUM — KEEP HELMET ON";
    atmoEl.className = `badge ${safe ? "badge-live" : "badge-off"}`;
  }
  const armEl = container.querySelector("#of-arm-badge");
  if (armEl) {
    armEl.textContent = c.armistice_zone ? "🛡 ARMISTICE ZONE" : "⚔ OPEN ZONE";
    armEl.className = `badge ${c.armistice_zone ? "badge-live" : "badge-demo"}`;
  }
  const radEl = container.querySelector("#of-rad-badge");
  if (radEl) {
    const rad = Number(c.radiation_rate || 0);
    radEl.classList.toggle("hidden", rad <= 0);
    if (rad > 0) {
      radEl.textContent = `☢ RADIATION ${rad.toFixed(1)}`;
      radEl.className = `badge ${rad > 2 ? "badge-off" : "badge-demo"}`;
    }
  }
  const intoxEl = container.querySelector("#of-intox-badge");
  if (intoxEl) {
    const lvl = Number(c.intoxication_level || 0);
    intoxEl.classList.toggle("hidden", lvl <= 0);
    if (lvl > 0) {
      const names = { 1: "MILDLY INTOXICATED", 2: "INTOXICATED", 3: "OVERDOSED" };
      intoxEl.textContent = `⚠ ${names[lvl] || "INTOXICATED"}`;
    }
  }
  setText("of-auec", `${Number(c.auec || 0).toLocaleString()} aUEC`);
  const shardDisp = log.shard_label && log.shard_label !== "—" ? `${log.shard_label} (${log.shard_id})` : (log.shard_id || "—");
  setText("of-handle-shard", `${log.player_handle || "Citizen"}  •  ${shardDisp}`);

  const csBadge = container.querySelector("#of-cs");
  if (csBadge) {
    csBadge.textContent = `CS ${c.crimestat || 0}`;
    csBadge.className = `badge ${c.crimestat > 0 ? "badge-off" : "badge-live"}`;
  }
}
