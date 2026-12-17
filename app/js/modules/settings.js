/**
 * Clean, Sidebar-Organized Setup & Settings Module:
 *  1. General & Look (Themes, Color-Blind, Layout, Connection Mode, Startup)
 *  2. Game Connection (Primary SC install front-and-center + collapsible extra channels)
 *  3. Tablet & Phone (QR Code, 1-Click Firewall Allow, 3-step guide)
 *  4. Stream Deck (Elgato Stream Deck Auto-Switcher)
 *  5. Updates & Advanced (Mining Data Updates + Live Telemetry Diagnostics)
 */
import { renderLanConnectCard } from "../qr.js";

export function mountSettings(container, api, bootstrap) {
  const s = bootstrap.settings || {};

  container.innerHTML = `
    <div class="settings-shell">
      <!-- Left Settings Navigation -->
      <nav class="settings-nav" id="set-nav">
        <button class="settings-nav-btn active" data-sec="general">
          <span>GENERAL &amp; LOOK</span>
        </button>
        <button class="settings-nav-btn" data-sec="game">
          <span>GAME CONNECTION</span>
          <span class="dot-mini" id="nav-dot-game"></span>
        </button>
        <button class="settings-nav-btn" data-sec="tablet">
          <span>TABLET &amp; PHONE</span>
          <span class="dot-mini" id="nav-dot-tablet"></span>
        </button>
        <button class="settings-nav-btn" data-sec="streamdeck">
          <span>STREAM DECK</span>
          <span class="dot-mini" id="nav-dot-sd"></span>
        </button>
        <button class="settings-nav-btn" data-sec="updates">
          <span>UPDATES &amp; ADVANCED</span>
        </button>
      </nav>

      <!-- Right Content Area -->
      <div class="col" style="gap:12px;">
        <!-- 1. GENERAL & LOOK -->
        <section class="settings-section active" id="sec-general">
          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Display, Theme &amp; Automation</span>
              <span class="panel-sub">INSTANT PREVIEW</span>
            </div>

            <div class="grid-2" style="gap:12px;">
              <div>
                <div class="kv-label">Color Theme</div>
                <select class="select" id="set-theme">
                  <optgroup label="Signature Themes">
                    <option value="ramp">★ I Love RAMP (Animated Midnight &amp; Orange)</option>
                  </optgroup>
                  <optgroup label="Standard Themes">
                    <option value="aegis">Deep Space Cyan</option>
                    <option value="rsi">Cobalt Night</option>
                    <option value="drake">Industrial Amber</option>
                    <option value="anvil">Tactical Emerald</option>
                    <option value="crusader">Nebula Violet</option>
                    <option value="stealth">Stealth Monochrome</option>
                  </optgroup>
                  <optgroup label="Accessibility &amp; Color-Blind">
                    <option value="cb-rg">Color-Blind: Red-Green Safe (Deuteranopia / Protanopia)</option>
                    <option value="cb-by">Color-Blind: Blue-Yellow Safe (Tritanopia)</option>
                    <option value="cb-hc">High Contrast (Pure Black &amp; Vivid)</option>
                  </optgroup>
                </select>
              </div>

              <div>
                <div class="kv-label">Screen Layout Preset</div>
                <select class="select" id="set-layout">
                  <option value="auto">Auto-Responsive (Recommended)</option>
                  <option value="desktop">PC Monitor (16:9)</option>
                  <option value="ultrawide">Ultrawide / Touch Bar (32:9)</option>
                  <option value="tablet">Tablet Touch (Large Buttons)</option>
                  <option value="compact">Phone / Vertical Compact</option>
                </select>
              </div>

              <div style="grid-column: 1 / -1;">
                <div class="kv-label">Connection Mode</div>
                <select class="select" id="set-demo-mode">
                  <option value="auto">Auto — Live when Star Citizen is running, Demo when closed (Recommended)</option>
                  <option value="force_demo">Demo Mode — Practice &amp; test layouts without the game</option>
                  <option value="live_only">Live Game Only — Show Offline when Star Citizen is closed</option>
                </select>
              </div>
            </div>

            <div class="row" style="justify-content:space-between; align-items:center; margin-top:6px;">
              <label class="row" style="font-size:0.82rem; cursor:pointer;">
                <input type="checkbox" id="set-win-startup" ${(bootstrap.startup && bootstrap.startup.enabled) ? "checked" : ""} />
                <span>Start silently with Windows (always ready for tablet &amp; PC)</span>
              </label>
              <button class="btn btn-ok" id="set-save-prefs">SAVE SETTINGS</button>
            </div>
          </div>
        </section>

        <!-- 2. GAME CONNECTION -->
        <section class="settings-section" id="sec-game">
          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Star Citizen Live Telemetry</span>
              <button class="btn btn-sm" id="set-rescan">RESCAN DRIVES</button>
            </div>
            <div class="muted" style="font-size:0.8rem;">
              Turn on Star Citizen's built-in live telemetry with one click. Citizen Buddy always backs up your <code>USER.cfg</code> first. Restart Star Citizen after enabling.
            </div>
            <div class="col" id="set-installs" style="gap:8px;"></div>
            <div class="row" style="margin-top:6px;">
              <input class="input" id="set-add-root" placeholder="Missing a folder? Paste your StarCitizen path here..." style="flex:1;" />
              <button class="btn btn-sm" id="set-add-root-btn">ADD FOLDER</button>
            </div>
          </div>
        </section>

        <!-- 3. TABLET & PHONE -->
        <section class="settings-section" id="sec-tablet">
          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Tablet, Phone &amp; 2nd Screen Connect</span>
              <span class="badge badge-live">ZERO INSTALL</span>
            </div>
            <div id="set-lan-card">${renderLanConnectCard(bootstrap.lan_url, bootstrap.firewall)}</div>
          </div>
        </section>

        <!-- 4. STREAM DECK -->
        <section class="settings-section" id="sec-streamdeck">
          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Elgato Stream Deck Auto-Switcher</span>
              <span class="badge badge-demo" id="sd-badge">WAITING FOR PLUGIN</span>
            </div>
            <div class="muted" style="font-size:0.8rem;">
              Automatically switches your physical Stream Deck between <strong>In Ship</strong>, <strong>On Foot</strong>, and <strong>Ground</strong> profiles when you enter or exit a seat.
            </div>
            <label class="row" style="font-size:0.82rem; cursor:pointer;">
              <input type="checkbox" id="sd-auto-switch" ${(bootstrap.streamdeck && bootstrap.streamdeck.auto_switch !== false) ? "checked" : ""} />
              <span>Auto-switch Stream Deck profiles with game state</span>
            </label>
            <div class="col" style="gap:8px;" id="sd-slots">
              ${[
                ["flight", "In Ship Profile"],
                ["onfoot", "On Foot Profile"],
                ["ground", "Ground Vehicle (Optional)"],
              ]
                .map(([slot, label]) => {
                  const prof = bootstrap.streamdeck && bootstrap.streamdeck.profiles && bootstrap.streamdeck.profiles[slot];
                  return `
                    <div class="list-item" style="padding:9px 12px;">
                      <div class="kv-row" style="gap:8px; flex-wrap:wrap;">
                        <div>
                          <strong>${label}</strong>
                          <span class="mono muted" id="sd-slot-name-${slot}" style="font-size:0.76rem; margin-left:8px;">
                            ${prof ? prof.original_name : "Not uploaded"}
                          </span>
                        </div>
                        <div class="row" style="gap:6px;">
                          <label class="btn btn-sm" style="cursor:pointer;">
                            UPLOAD .streamDeckProfile
                            <input type="file" accept=".streamDeckProfile" data-sd-upload="${slot}" style="display:none;" />
                          </label>
                          <button class="btn btn-sm" data-sd-test="${slot}">TEST</button>
                        </div>
                      </div>
                    </div>
                  `;
                })
                .join("")}
            </div>
            <div class="row" style="gap:8px;">
              <button class="btn btn-ok btn-sm" id="sd-install">1. INSTALL STREAM DECK PLUGIN</button>
              <button class="btn btn-sm" id="sd-restart">2. RESTART STREAM DECK</button>
            </div>
            <div class="muted" style="font-size:0.76rem;">
              Tip: In Elgato Stream Deck, go to <em>Settings → Profiles → ▼ → Export</em> to save each <code>.streamDeckProfile</code> file.
            </div>
          </div>
        </section>

        <!-- 5. UPDATES & ADVANCED -->
        <section class="settings-section" id="sec-updates">
          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Mining Data Updates</span>
              <span class="badge badge-live" id="set-mn-patch">PATCH ${(bootstrap.mining_db && bootstrap.mining_db.patch) || "4.10.3"}</span>
            </div>
            <div class="muted" style="font-size:0.8rem;">
              Keeps your ore scan-masses, spawn locations, and Aaron's Halo routes synced with the latest Star Citizen patch.
            </div>
            <label class="row" style="font-size:0.82rem; cursor:pointer;">
              <input type="checkbox" id="set-mn-auto" ${s.mining_auto_update !== false ? "checked" : ""} />
              <span>Auto-check for mining updates on startup</span>
            </label>
            <div class="row" style="gap:8px;">
              <button class="btn btn-ok btn-sm" id="set-mn-pull">CHECK FOR UPDATE</button>
              <button class="btn btn-sm btn-danger" id="set-mn-reset">RESET TO BUNDLED</button>
            </div>
            <div class="mono muted" id="set-mn-status" style="font-size:0.76rem;">
              ${(bootstrap.mining_overlay && bootstrap.mining_overlay.last_pull_status) || "Using bundled database"}
            </div>
          </div>

          <details class="panel">
            <summary class="panel-head" style="list-style:none; cursor:pointer; margin:0; padding-bottom:4px;">
              <span class="panel-title">▸ Advanced &amp; Live Data Diagnostics</span>
              <span class="panel-sub" id="set-grpc-status">Waiting for Star Citizen</span>
            </summary>
            <div class="col" style="gap:10px; margin-top:10px;">
              <div class="muted" style="font-size:0.78rem;">
                Most players never need to touch this. Star Citizen streams live ship &amp; character telemetry locally on <code>127.0.0.1:2942</code>.
              </div>
              <div class="row" style="gap:8px; align-items:flex-end;">
                <div style="flex:1;">
                  <div class="kv-label">Local Telemetry Address</div>
                  <input class="input" id="set-grpc-addr" value="${s.grpc_address || "127.0.0.1:2942"}" />
                </div>
                <button class="btn btn-sm" id="set-refresh-raw">INSPECT LIVE DATA</button>
              </div>
              <pre class="raw-pre" id="set-raw-json">Click "INSPECT LIVE DATA" while Star Citizen is running to view the raw telemetry fields sent by the game.</pre>
            </div>
          </details>
        </section>
      </div>
    </div>
  `;

  container.querySelector("#set-theme").value = s.theme || "aegis";
  container.querySelector("#set-layout").value = s.layout || "auto";
  container.querySelector("#set-demo-mode").value = s.demo_mode_override || "auto";

  // Sidebar navigation switching
  const switchSection = (sec) => {
    container.querySelectorAll(".settings-nav-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.sec === sec);
    });
    container.querySelectorAll(".settings-section").forEach((el) => {
      el.classList.toggle("active", el.id === `sec-${sec}`);
    });
  };
  container.querySelector("#set-nav").addEventListener("click", (e) => {
    const btn = e.target.closest(".settings-nav-btn");
    if (!btn) return;
    switchSection(btn.dataset.sec);
  });
  container._switchSection = switchSection;

  renderInstallations(container, bootstrap.installations || [], s.active_channel_path || "");

  // Copy LAN URL & 1-Click Firewall Allow
  const copyBtn = container.querySelector("#btn-copy-lan");
  if (copyBtn) {
    copyBtn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(bootstrap.lan_url);
        api.toast(`Copied ${bootstrap.lan_url}`);
      } catch {
        api.toast(bootstrap.lan_url);
      }
    });
  }

  const fwBtn = container.querySelector("#btn-allow-fw");
  if (fwBtn) {
    fwBtn.addEventListener("click", async () => {
      const badge = container.querySelector("#fw-badge");
      const cur = await fetch("/api/network/firewall-status").then((r) => r.json()).catch(() => ({ allowed: false }));
      if (!cur.allowed) {
        api.toast("Click 'Yes' on the Windows permission prompt to allow tablet Wi-Fi access");
        await fetch("/api/network/allow-firewall", { method: "POST" }).catch(() => {});
      }
      setTimeout(async () => {
        const after = await fetch("/api/network/firewall-status").then((r) => r.json()).catch(() => ({ allowed: false }));
        if (badge) {
          badge.textContent = after.allowed ? "FIREWALL READY" : "FIREWALL CHECK NEEDED";
          badge.className = `badge ${after.allowed ? "badge-live" : "badge-demo"}`;
        }
        fwBtn.textContent = after.allowed ? "RE-CHECK FIREWALL" : "1-CLICK ALLOW TABLET ACCESS";
        fwBtn.className = `btn btn-sm ${after.allowed ? "" : "btn-ok"}`;
        if (after.allowed) api.toast("Tablet Wi-Fi access is enabled and ready!");
      }, 2500);
    });
  }

  // Star Citizen folder detection & USER.cfg toggle
  container.querySelector("#set-rescan").addEventListener("click", async () => {
    const res = await fetch("/api/installations").then((r) => r.json());
    renderInstallations(container, res.installations || [], api.getSettings().active_channel_path || "");
    api.toast(`Found ${(res.installations || []).length} Star Citizen channel(s)`);
  });

  container.querySelector("#set-add-root-btn").addEventListener("click", async () => {
    const inp = container.querySelector("#set-add-root");
    if (!inp.value.trim()) return;
    const res = await fetch("/api/installations/add-root", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ path: inp.value.trim() }),
    }).then((r) => r.json());
    inp.value = "";
    renderInstallations(container, res.installations || [], api.getSettings().active_channel_path || "");
    api.toast("Added Star Citizen folder and rescanned");
  });

  container.querySelector("#set-installs").addEventListener("click", async (e) => {
    const toggleBtn = e.target.closest("[data-toggle-telem]");
    if (toggleBtn) {
      const channelPath = toggleBtn.dataset.toggleTelem;
      const enable = toggleBtn.dataset.enable === "true";
      const res = await fetch("/api/telemetry/toggle", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel_path: channelPath, enable }),
      }).then((r) => r.json());
      if (res.ok) {
        renderInstallations(container, res.installations || [], api.getSettings().active_channel_path || "");
        api.toast(enable ? "Telemetry ENABLED in USER.cfg (backup saved). Restart Star Citizen." : "Telemetry disabled in USER.cfg");
      }
      return;
    }

    const useBtn = e.target.closest("[data-use-channel]");
    if (useBtn) {
      const chPath = useBtn.dataset.useChannel;
      await api.updateSettings({ active_channel_path: chPath });
      const res = await fetch("/api/installations").then((r) => r.json());
      renderInstallations(container, res.installations || [], chPath);
      api.toast("Switched active Game.log channel");
    }
  });

  // Theme & Layout live preview + Save
  const applyLiveVisuals = () => {
    const theme = container.querySelector("#set-theme").value;
    const layout = container.querySelector("#set-layout").value;
    document.documentElement.setAttribute("data-theme", theme);
    document.documentElement.setAttribute("data-layout", layout);
  };
  container.querySelector("#set-theme").addEventListener("change", applyLiveVisuals);
  container.querySelector("#set-layout").addEventListener("change", applyLiveVisuals);

  container.querySelector("#set-save-prefs").addEventListener("click", async () => {
    await api.updateSettings({
      theme: container.querySelector("#set-theme").value,
      layout: container.querySelector("#set-layout").value,
      demo_mode_override: container.querySelector("#set-demo-mode").value,
      grpc_address: container.querySelector("#set-grpc-addr").value.trim() || "127.0.0.1:2942",
    });
    api.toast("Settings saved");
  });

  container.querySelector("#set-win-startup")?.addEventListener("change", async (e) => {
    const res = await fetch("/api/system/startup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: !!e.target.checked }),
    }).then((r) => r.json());
    api.toast(res.message || res.error || "Startup preference updated");
  });

  // Diagnostics
  container.querySelector("#set-refresh-raw").addEventListener("click", async () => {
    const data = await fetch("/api/telemetry/raw").then((r) => r.json());
    container.querySelector("#set-raw-json").textContent = JSON.stringify(data, null, 2);
  });

  // Mining Data Updates
  container.querySelector("#set-mn-auto").addEventListener("change", (e) => {
    api.updateSettings({ mining_auto_update: !!e.target.checked });
  });

  container.querySelector("#set-mn-pull").addEventListener("click", async () => {
    const statusEl = container.querySelector("#set-mn-status");
    statusEl.textContent = "Checking for signed mining data update...";
    const res = await fetch("/api/mining/update", { method: "POST" }).then((r) => r.json());
    if (res.ok) {
      statusEl.textContent = res.message;
      api.toast(res.message);
    } else {
      statusEl.textContent = res.error;
      api.toast(res.error);
    }
  });

  container.querySelector("#set-mn-reset").addEventListener("click", async () => {
    const res = await fetch("/api/mining/reset-bundled", { method: "POST" }).then((r) => r.json());
    container.querySelector("#set-mn-status").textContent = res.message || "Reverted to bundled data";
    api.toast(res.message || "Reverted to bundled data");
  });

  // Stream Deck
  container.querySelector("#sd-auto-switch")?.addEventListener("change", async (e) => {
    const res = await fetch("/api/streamdeck/auto-switch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: !!e.target.checked }),
    }).then((r) => r.json());
    api.toast(res.auto_switch ? "Stream Deck auto-switch ON" : "Stream Deck auto-switch OFF");
  });

  container.querySelector("#sd-slots")?.addEventListener("change", async (e) => {
    const inp = e.target.closest("[data-sd-upload]");
    if (!inp || !inp.files || !inp.files[0]) return;
    const slot = inp.dataset.sdUpload;
    const file = inp.files[0];
    const buf = await file.arrayBuffer();
    const res = await fetch(`/api/streamdeck/upload/${encodeURIComponent(slot)}`, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream", "X-Filename": file.name },
      body: buf,
    }).then((r) => r.json());
    if (res.ok) {
      const nameEl = container.querySelector(`#sd-slot-name-${slot}`);
      if (nameEl) nameEl.textContent = res.profile.original_name;
      api.toast(`Loaded "${res.profile.original_name}" — now click Install Stream Deck Plugin!`);
    } else {
      api.toast(res.error || "Upload failed");
    }
    inp.value = "";
  });

  container.querySelector("#sd-slots")?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-sd-test]");
    if (!btn) return;
    const slot = btn.dataset.sdTest;
    const res = await fetch(`/api/streamdeck/test/${encodeURIComponent(slot)}`, { method: "POST" }).then((r) => r.json());
    api.toast(res.message || res.error || "Switch sent");
  });

  container.querySelector("#sd-install")?.addEventListener("click", async () => {
    const res = await fetch("/api/streamdeck/install", { method: "POST" }).then((r) => r.json());
    api.toast(res.message || res.error || "Plugin installed");
  });

  container.querySelector("#sd-restart")?.addEventListener("click", async () => {
    const res = await fetch("/api/streamdeck/restart", { method: "POST" }).then((r) => r.json());
    api.toast(res.message || res.error || "Stream Deck restarted");
  });
}

function renderInstallCard(inst, isActive) {
  const enabled = inst.telemetry && inst.telemetry.enabled;
  return `
    <div class="list-item ${enabled ? "contract" : ""}" style="padding:10px 12px;">
      <div class="kv-row" style="gap:8px; flex-wrap:wrap;">
        <div>
          <strong style="color:var(--accent); font-size:0.95rem;">${inst.channel}</strong>
          ${isActive ? `<span class="badge badge-live" style="margin-left:6px;">ACTIVE</span>` : ""}
          <span class="badge ${enabled ? "badge-live" : "badge-demo"}" style="margin-left:6px;">
            ${enabled ? "TELEMETRY ON" : "TELEMETRY OFF"}
          </span>
        </div>
        <div class="row">
          ${!isActive ? `<button class="btn btn-sm" data-use-channel="${inst.path}">USE THIS</button>` : ""}
          <button class="btn btn-sm ${enabled ? "btn-danger" : "btn-ok"}"
            data-toggle-telem="${inst.path}"
            data-enable="${enabled ? "false" : "true"}">
            ${enabled ? "DISABLE TELEMETRY" : "ENABLE TELEMETRY"}
          </button>
        </div>
      </div>
      <div class="mono muted" style="font-size:0.72rem; margin-top:4px; word-break:break-all;">${inst.path}</div>
      <div class="muted" style="font-size:0.72rem; margin-top:2px;">Last played: ${inst.log_last_played}</div>
    </div>
  `;
}

function renderInstallations(container, installs, activePath) {
  const el = container.querySelector("#set-installs");
  if (!el) return;
  if (!installs.length) {
    el.innerHTML = `<div class="list-item warn">No Star Citizen folders auto-detected. Add your StarCitizen folder path below.</div>`;
    return;
  }

  let primaryIdx = 0;
  if (activePath) {
    const idx = installs.findIndex((i) => i.path.toLowerCase() === activePath.toLowerCase());
    if (idx >= 0) primaryIdx = idx;
  }
  const primary = installs[primaryIdx];
  const others = installs.filter((_, i) => i !== primaryIdx);

  let html = renderInstallCard(primary, true);
  if (others.length) {
    html += `
      <details style="margin-top:4px;">
        <summary class="muted" style="cursor:pointer; font-size:0.78rem; padding:4px 2px;">
          ▸ Other detected channels (${others.length}: ${others.map((o) => o.channel).join(", ")})
        </summary>
        <div class="col" style="gap:6px; margin-top:6px;">
          ${others.map((inst) => renderInstallCard(inst, false)).join("")}
        </div>
      </details>
    `;
  }
  el.innerHTML = html;

  const gameDot = container.querySelector("#nav-dot-game");
  if (gameDot) {
    gameDot.style.color = primary.telemetry && primary.telemetry.enabled ? "var(--ok)" : "var(--warn)";
  }
}

export function updateSettings(container, state) {
  const g = state.grpc || {};
  const statusEl = container.querySelector("#set-grpc-status");
  if (statusEl) {
    statusEl.textContent = g.connected
      ? `LIVE CONNECTED • ${g.triggerable_action_count || 0} game actions`
      : "Waiting for Star Citizen";
    statusEl.style.color = g.connected ? "var(--ok)" : "var(--muted)";
  }

  const mo = state.mining_overlay || {};
  const patchEl = container.querySelector("#set-mn-patch");
  if (patchEl && mo.patch) {
    patchEl.textContent = `PATCH ${mo.patch} (${mo.db_source === "remote_cache" ? "REMOTE" : "BUNDLED"})`;
  }

  const sd = state.streamdeck || {};
  const sdBadge = container.querySelector("#sd-badge");
  const sdDot = container.querySelector("#nav-dot-sd");
  if (sdBadge) {
    if (sd.connected) {
      const devCount = (sd.devices || []).length;
      sdBadge.textContent = `CONNECTED${devCount ? ` (${devCount} DECK)` : ""}`;
      sdBadge.className = "badge badge-live";
    } else {
      sdBadge.textContent = sd.streamdeck_installed ? "READY TO INSTALL" : "STREAM DECK NOT DETECTED";
      sdBadge.className = "badge badge-demo";
    }
  }
  if (sdDot) {
    sdDot.style.color = sd.connected ? "var(--ok)" : "var(--muted)";
  }
}
