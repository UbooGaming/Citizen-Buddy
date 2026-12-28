/**
 * Clean, Sidebar-Organized Setup & Settings Module:
 *  1. General & Look (Themes, Color-Blind, Layout, Connection Mode, Startup)
 *  2. Game Connection (Primary SC install front-and-center + collapsible extra channels)
 *  3. Tablet & Phone (QR Code, 1-Click Firewall Allow, 3-step guide)
 *  4. Stream Deck (Elgato Stream Deck Auto-Switcher)
 *  5. Updates & Advanced (Mining Data Updates + Live Telemetry Diagnostics)
 */
import { renderLanConnectCard } from "../qr.js";

function escHtmlSafe(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
import {
  isVoiceControlListening,
  listAudioDevices,
  playChime,
  setAudioOutputDevice,
  setVoiceCallbacks,
  speakCoPilot,
  startVoiceControl,
  stopVoiceControl,
} from "../voice.js";

export function mountSettings(container, api, bootstrap) {
  const s = bootstrap.settings || {};

  container.innerHTML = `
    <div class="settings-shell">
      <!-- Left Settings Navigation -->
      <nav class="settings-nav" id="set-nav">
        <button class="settings-nav-btn active" data-sec="general">
          <span>GENERAL &amp; LOOK</span>
        </button>
        <button class="settings-nav-btn" data-sec="profiles">
          <span>PROFILES &amp; CUSTOMIZE</span>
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
        <!-- T3-D: Settings Search Filter -->
        <div class="panel" style="padding:8px 12px;">
          <div class="row" style="gap:8px; align-items:center;">
            <span class="kv-label" style="white-space:nowrap;">🔍 FIND A SETTING</span>
            <input class="input" id="set-find-input" placeholder="Filter settings (e.g. theme, voice, OBS, banner, firewall, stream deck, update)..." style="flex:1; padding:8px 12px; font-size:0.82rem;" />
            <button class="mini-btn hidden" id="set-find-clear">✕ CLEAR</button>
          </div>
        </div>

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
            </div>

            <div class="row" style="justify-content:space-between; align-items:center; margin-top:6px;">
              <label class="row" style="font-size:0.82rem; cursor:pointer;">
                <input type="checkbox" id="set-win-startup" ${(bootstrap.startup && bootstrap.startup.enabled) ? "checked" : ""} />
                <span>Start silently with Windows (always ready for tablet &amp; PC)</span>
              </label>
              <button class="btn btn-ok" id="set-save-prefs">SAVE SETTINGS</button>
            </div>
          </div>

          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Voice Control, Co-Pilot &amp; Audio Devices</span>
              <span class="badge badge-demo" id="vc-status-badge">MIC OFF</span>
            </div>
            <div class="muted" style="font-size:0.8rem;">
              Control your ship hands-free with your voice (e.g. <em>"Flight ready"</em>, <em>"Request landing"</em>, <em>"Shields front"</em>, <em>"Next sub target"</em>, <em>"Take photo"</em>) and choose which microphone and speaker/headset Citizen Buddy uses.
            </div>

            <div class="row" style="justify-content:space-between; align-items:center; gap:10px; margin-top:6px;">
              <label class="row" style="font-size:0.84rem; cursor:pointer;">
                <input type="checkbox" id="set-voice-control" ${isVoiceControlListening() ? "checked" : ""} />
                <span><strong>Enable Hands-Free Voice Control</strong></span>
              </label>
              <div class="row" style="gap:6px; align-items:center;">
                <span class="kv-label">Optional Wake Word</span>
                <input class="input" id="set-wake-word" value="${s.voice_wake_word || ""}" placeholder="e.g. Buddy (blank = always)" style="width:190px; font-size:0.78rem;" />
              </div>
            </div>

            <div class="mono muted" id="vc-last-heard" style="font-size:0.74rem; margin-top:4px;">
              Voice Control ready — turn ON above to start listening.
            </div>

            <div class="grid-2" style="gap:10px; margin-top:8px;">
              <div>
                <div class="kv-label">Microphone (Audio Input)</div>
                <select class="select" id="set-audio-in" style="margin-top:4px;">
                  <option value="">System Default Microphone</option>
                </select>
                <div class="muted" style="font-size:0.68rem; margin-top:3px;">Windows Native Voice listens to your <strong>Windows Default Recording Device</strong>.</div>
              </div>
              <div>
                <div class="kv-label">Speakers / Headset (Audio Output)</div>
                <select class="select" id="set-audio-out" style="margin-top:4px;">
                  <option value="">System Default Output</option>
                </select>
              </div>
            </div>

            <div class="row" style="justify-content:space-between; align-items:center; gap:10px; margin-top:8px; padding-top:8px; border-top:1px solid var(--panel-border);">
              <label class="row" style="font-size:0.82rem; cursor:pointer;">
                <input type="checkbox" id="set-voice-alerts" ${s.voice_alerts ? "checked" : ""} />
                <span>Family-Friendly Co-Pilot Voice alerts</span>
              </label>
              <div class="row" style="gap:8px; align-items:center;">
                <span class="kv-label">Vol</span>
                <input type="range" id="set-voice-vol" min="0.2" max="1" step="0.1" value="${s.voice_volume ?? 0.8}" style="width:80px;" />
                <button class="mini-btn" id="set-refresh-audio">🔄 REFRESH DEVICES</button>
                <button class="mini-btn" id="set-voice-test">🔊 TEST</button>
              </div>
            </div>

            <details style="margin-top:6px;">
              <summary class="muted" style="cursor:pointer; font-size:0.76rem;">▸ View Supported Voice Commands</summary>
              <div class="muted" style="font-size:0.74rem; margin-top:5px; line-height:1.5;">
                <strong>Ship:</strong> "Flight ready", "Toggle power", "Engines", "Toggle shields", "Weapons", "Master mode", "Landing gear", "Request landing", "VTOL", "Lights", "Open doors", "Lock ports", "Coupled", "Cruise", "Quantum", "Ping", "Decoy", "Noise"<br/>
                <strong>Shields &amp; Combat:</strong> "Shields front / back / left / right", "Balance shields", "Next sub target", "Reset hull", "Cycle hostiles", "Lock target", "Power weapons / engines / shields", "Reset power"<br/>
                <strong>Extra:</strong> "Take photo", "Accept", "Decline", "Salute", "Wave", "Dance"
              </div>
            </details>
          </div>

          <!-- Configurable Low-Vitals, Fuel & Hazard Alerts (F7) -->
          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Low-Vitals, Fuel &amp; Hazard Alerts</span>
              <span class="panel-sub">WORKS EVEN WITH VOICE OFF</span>
            </div>
            <label class="row" style="font-size:0.82rem; cursor:pointer; gap:8px; margin-bottom:8px;">
              <input type="checkbox" id="set-alert-chime" ${(s.alert_config && s.alert_config.chime_on_alert === false) ? "" : "checked"} />
              <span><strong>Play gentle chime on alerts</strong> <span class="muted">(visual toast always triggers; Voice speaks too if enabled)</span></span>
            </label>
            <div class="grid-2" id="set-alert-grid" style="gap:8px;">
              ${[
                ["oxygen", "Suit Oxygen <", "%", 30, 5, 95, 5],
                ["hydration", "Hydration <", "%", 25, 5, 95, 5],
                ["hunger", "Nutrition / Hunger <", "%", 25, 5, 95, 5],
                ["radiation", "Radiation ≥", " rad", 1.5, 0.2, 20, 0.1],
                ["hydrogen", "Hydrogen Fuel <", "%", 20, 5, 90, 5],
                ["quantum", "Quantum Fuel <", "%", 15, 5, 90, 5],
                ["shields", "Ship Shields <", "%", 25, 5, 90, 5],
                ["hull", "Ship Hull <", "%", 35, 5, 90, 5],
              ]
                .map(([key, label, unit, defVal, minV, maxV, stepV]) => {
                  const cfg = (s.alert_config && s.alert_config[key]) || { enabled: true, threshold: defVal };
                  return `
                  <div class="list-item" style="padding:6px 9px;">
                    <div class="row" style="justify-content:space-between; align-items:center; gap:6px;">
                      <label class="row" style="font-size:0.78rem; cursor:pointer; gap:6px;">
                        <input type="checkbox" data-alert-en="${key}" ${cfg.enabled !== false ? "checked" : ""} />
                        <span>${label}</span>
                      </label>
                      <div class="row" style="gap:4px; align-items:center;">
                        <input class="input mono" type="number" data-alert-th="${key}" value="${cfg.threshold ?? defVal}" min="${minV}" max="${maxV}" step="${stepV}" style="width:66px; padding:3px 6px; font-size:0.76rem;" />
                        <span class="muted" style="font-size:0.72rem;">${unit}</span>
                      </div>
                    </div>
                  </div>`;
                })
                .join("")}
            </div>
          </div>

          <!-- Cockpit Alerts, Satnav & Discord -->
          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Cockpit Alerts, Satnav &amp; Discord</span>
              <span class="panel-sub">AUTO-SAVES</span>
            </div>
            <div class="col" style="gap:8px;">
              <label class="row" style="font-size:0.82rem; cursor:pointer;">
                <input type="checkbox" id="set-clip-watch" ${s.showlocation_clipboard_watch ? "checked" : ""} />
                <span>Silent /showlocation clipboard watcher</span>
              </label>
              <label class="row" style="font-size:0.82rem; cursor:pointer;">
                <input type="checkbox" id="set-satnav" ${s.dead_reckoning_satnav !== false ? "checked" : ""} />
                <span>Dead-reckoning satnav between coordinate fixes</span>
              </label>
              <label class="row" style="font-size:0.82rem; cursor:pointer;">
                <input type="checkbox" id="set-inhibit" ${s.flight_inhibit_alert !== false ? "checked" : ""} />
                <span>Flight-inhibit banner when sticks move but the ship cannot</span>
              </label>
              <label class="row" style="font-size:0.82rem; cursor:pointer;">
                <input type="checkbox" id="set-inhibit-chime" ${s.flight_inhibit_chime !== false ? "checked" : ""} />
                <span>Chime / spoken flight-inhibit alert</span>
              </label>
              <label class="row" style="font-size:0.82rem; cursor:pointer;">
                <input type="checkbox" id="set-juris" ${s.jurisdiction_alerts !== false ? "checked" : ""} />
                <span>Border-crossing jurisdiction alerts</span>
              </label>
              <div>
                <div class="kv-label">Stick deadzone (<span id="set-deadzone-val">${Number(s.stick_deadzone ?? 0.08).toFixed(2)}</span>)</div>
                <input type="range" id="set-deadzone" min="0.02" max="0.25" step="0.01" value="${s.stick_deadzone ?? 0.08}" />
              </div>
              <div>
                <div class="kv-label">Discord webhook URL (manual posts only)</div>
                <input class="input" id="set-discord-hook" type="password" placeholder="https://discord.com/api/webhooks/..." value="${escHtmlSafe(s.discord_webhook_url || "")}" />
              </div>
            </div>
          </div>

          <!-- Optional Alpha 5.0 Niche Telemetry Features -->
          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Optional Telemetry 5.0 Extras</span>
              <span class="panel-sub">TOGGLE ANYTIME</span>
            </div>
            <div class="col" style="gap:7px;">
              <label class="row" style="font-size:0.82rem; cursor:pointer; gap:8px;">
                <input type="checkbox" id="set-niche-stall" ${s.niche_stall_haptics !== false ? "checked" : ""} />
                <span><strong>Stall / Stick-Shaker Alert &amp; Tablet Haptics</strong> <span class="muted">(flashes STALL badge + vibrates tablets on ForceFeedback stick shaker)</span></span>
              </label>
              <label class="row" style="font-size:0.82rem; cursor:pointer; gap:8px;">
                <input type="checkbox" id="set-niche-events" ${s.niche_event_toasts !== false ? "checked" : ""} />
                <span><strong>Instant Game Event Toasts</strong> <span class="muted">(instant EventsFrame alerts for Downed, Death, Spawn &amp; Seat Enter/Leave)</span></span>
              </label>
              <label class="row" style="font-size:0.82rem; cursor:pointer; gap:8px;">
                <input type="checkbox" id="set-niche-picker" ${s.niche_native_action_picker !== false ? "checked" : ""} />
                <span><strong>Native CIG Action Browser</strong> <span class="muted">(show live ListTriggerableActions picker in Controls → Custom Buttons)</span></span>
              </label>
            </div>
          </div>

          <!-- T2-D: Click-Through On-Screen Alert Banners (No Injection) -->
          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">🔔 On-Screen Alert Banners (Click-Through Overlay)</span>
              <button class="btn btn-sm btn-ok" id="set-banner-test">🔔 TEST BANNER</button>
            </div>
            <div class="muted" style="font-size:0.78rem; margin-bottom:8px;">
              Separate EAC-safe click-through window (zero DLL/DirectX injection). Requires Star Citizen in <strong>Borderless</strong> or <strong>Windowed</strong> mode.
            </div>
            <div class="grid-2" style="gap:8px;">
              <label class="row" style="font-size:0.82rem; cursor:pointer; gap:8px;">
                <input type="checkbox" id="set-banner-en" ${(s.alert_banner_cfg && s.alert_banner_cfg.enabled) ? "checked" : ""} />
                <span><strong>Enable On-Screen Alert Banners</strong></span>
              </label>
              <label class="row" style="font-size:0.82rem; cursor:pointer; gap:8px;">
                <input type="checkbox" id="set-banner-obs" ${(s.alert_banner_cfg && s.alert_banner_cfg.hide_from_obs) ? "checked" : ""} />
                <span><strong>Hide Personal Alerts from OBS</strong> <span class="muted">(SetWindowDisplayAffinity)</span></span>
              </label>
            </div>
            <div class="row" style="gap:10px; margin-top:8px; flex-wrap:wrap; align-items:center;">
              <div>
                <span class="kv-label">Position</span>
                <select class="select" id="set-banner-pos" style="width:145px; margin-left:6px;">
                  <option value="top-center" ${(s.alert_banner_cfg?.position || "top-center") === "top-center" ? "selected" : ""}>Top Center</option>
                  <option value="top-right" ${s.alert_banner_cfg?.position === "top-right" ? "selected" : ""}>Top Right</option>
                  <option value="bottom-center" ${s.alert_banner_cfg?.position === "bottom-center" ? "selected" : ""}>Bottom Center</option>
                </select>
              </div>
              <div>
                <span class="kv-label">Size</span>
                <select class="select" id="set-banner-size" style="width:110px; margin-left:6px;">
                  <option value="small" ${s.alert_banner_cfg?.size === "small" ? "selected" : ""}>Small</option>
                  <option value="medium" ${(s.alert_banner_cfg?.size || "medium") === "medium" ? "selected" : ""}>Medium</option>
                  <option value="large" ${s.alert_banner_cfg?.size === "large" ? "selected" : ""}>Large</option>
                </select>
              </div>
              <div class="row" style="gap:6px; align-items:center;">
                <span class="kv-label">Opacity</span>
                <input type="range" id="set-banner-op" min="0.4" max="1" step="0.05" value="${s.alert_banner_cfg?.opacity ?? 0.9}" style="width:90px;" />
              </div>
            </div>
            <div class="row" style="gap:10px; margin-top:8px; flex-wrap:wrap; font-size:0.78rem;">
              <label class="row" style="gap:5px; cursor:pointer;"><input type="checkbox" id="set-bn-ref" ${s.alert_banner_cfg?.alerts?.refinery_ready !== false ? "checked" : ""} /> Refinery Ready</label>
              <label class="row" style="gap:5px; cursor:pointer;"><input type="checkbox" id="set-bn-ref-sticky" ${s.alert_banner_cfg?.refinery_sticky ? "checked" : ""} /> Longer Refinery Banner</label>
              <label class="row" style="gap:5px; cursor:pointer;"><input type="checkbox" id="set-bn-scan" ${s.alert_banner_cfg?.alerts?.mining_scan !== false ? "checked" : ""} /> Mining Ore Scan</label>
              <label class="row" style="gap:5px; cursor:pointer;"><input type="checkbox" id="set-bn-min" ${s.alert_banner_cfg?.alerts?.mining_verdict !== false ? "checked" : ""} /> Mining Verdict</label>
              <label class="row" style="gap:5px; cursor:pointer;"><input type="checkbox" id="set-bn-mis" ${s.alert_banner_cfg?.alerts?.missile_lock !== false ? "checked" : ""} /> Missile / Radar Lock</label>
              <label class="row" style="gap:5px; cursor:pointer;"><input type="checkbox" id="set-bn-dth" ${s.alert_banner_cfg?.alerts?.death_saved !== false ? "checked" : ""} /> Last Known Death</label>
            </div>
          </div>

          <!-- T3-C / P1-10: OBS Stick-Input Overlay Browser Source -->
          <div class="panel">
            <div class="panel-head" style="flex-wrap:wrap; gap:6px;">
              <span class="panel-title">🎥 OBS Stick-Input Overlay (Flight-Mapped)</span>
              <div class="row" style="gap:6px;">
                <button class="btn btn-sm" id="set-obs-cal" title="Re-center stick zero-point">🎯 CALIBRATE</button>
                <button class="btn btn-sm btn-ok" id="set-obs-copy">📋 COPY OBS URL</button>
              </div>
            </div>
            <div class="muted" style="font-size:0.78rem;">
              Add as an <strong>OBS Browser Source</strong> (440×220) to display <strong>STRAFE</strong>, <strong>PITCH/YAW</strong>, <strong>ROLL</strong>, <strong>UP/DOWN</strong>, <strong>BOOST</strong>, and pressed Star Citizen actions from your <code>actionmaps.xml</code>:
            </div>
            <div class="row" style="gap:10px; margin-top:6px; flex-wrap:wrap; align-items:center;">
              <div>
                <span class="kv-label">Size</span>
                <select class="select" id="set-obs-size" style="width:110px; margin-left:5px;">
                  <option value="small">Small</option>
                  <option value="medium" selected>Medium</option>
                  <option value="large">Large</option>
                </select>
              </div>
              <div>
                <span class="kv-label">Background</span>
                <select class="select" id="set-obs-bg" style="width:130px; margin-left:5px;">
                  <option value="transparent" selected>Transparent</option>
                  <option value="solid">Solid Dark</option>
                </select>
              </div>
            </div>
            <div class="mono" id="set-obs-url" style="margin-top:6px; padding:6px 10px; border-radius:6px; background:rgba(0,0,0,0.28); font-size:0.8rem; color:var(--accent);">
              ${window.location.origin}/overlay/sticks?size=medium&amp;bg=transparent
            </div>
          </div>
        </section>

        <!-- 2. PROFILES & CUSTOMIZE -->
        <section class="settings-section" id="sec-profiles">
          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">User Profiles (Save, Switch &amp; Share)</span>
              <div class="row" style="gap:6px;">
                <button class="btn btn-sm" id="prof-import-btn">IMPORT .JSON</button>
                <input type="file" id="prof-import-file" accept=".json,application/json" style="display:none;" />
              </div>
            </div>
            <div class="muted" style="font-size:0.8rem;">
              Save your complete cockpit setup — theme, custom color, visible tabs, Combat/Mode macros, custom MFD buttons, emotes order, and Photo Studio settings — into named profiles you can swap in 1 click from the top bar or share with friends.
            </div>

            <div class="row" style="gap:8px; margin-top:4px;">
              <input class="input" id="prof-new-name" placeholder="New profile name (e.g. PvP Combat, Mining Rig, Hauler)" style="flex:1;" />
              <button class="btn btn-ok" id="prof-save-new">+ SAVE CURRENT AS PROFILE</button>
            </div>

            <div class="col" id="prof-list" style="gap:8px; margin-top:6px;"></div>
          </div>

          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Context-Based Automatic Profile Switching</span>
              <span class="panel-sub">OFF BY DEFAULT</span>
            </div>
            <label class="row" style="font-size:0.82rem; cursor:pointer; gap:8px; margin-bottom:8px;">
              <input type="checkbox" id="set-auto-prof-en" ${s.auto_profile_switch ? "checked" : ""} />
              <span><strong>Auto-switch profile when changing Star Citizen activity</strong> <span class="muted">(2s debounce + 1-click Undo toast)</span></span>
            </label>
            <div class="grid-3" id="set-ctx-prof-grid" style="gap:8px;">
              ${[
                ["flight", "✈ Flight / Pilot"],
                ["combat", "⚔ Combat / Gunnery"],
                ["mining", "⛏ Mining Mode"],
                ["salvage", "♻ Salvage Mode"],
                ["turret", "🎯 Manned Turret"],
                ["onfoot", "🚶 On Foot"],
              ]
                .map(([ck, clbl]) => `
                <div class="list-item" style="padding:6px 8px;">
                  <div class="kv-label" style="margin-bottom:4px;">${clbl}</div>
                  <select class="select" data-ctx-prof="${ck}" style="font-size:0.78rem;">
                    <option value="">— No auto-switch —</option>
                  </select>
                </div>`)
                .join("")}
            </div>
          </div>

          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Make It Yours — Custom Overrides</span>
              <span class="panel-sub">APPLIES INSTANTLY</span>
            </div>

            <div class="grid-2" style="gap:12px;">
              <div>
                <div class="kv-label">Custom Accent Color</div>
                <div class="row" style="gap:8px; margin-top:4px; align-items:center;">
                  <input type="color" id="set-accent-color" value="${s.custom_accent || "#38bdf8"}" style="width:44px; height:34px; border:1px solid var(--panel-border); border-radius:6px; background:transparent; cursor:pointer;" />
                  <span class="mono muted" id="set-accent-hex" style="font-size:0.8rem;">${s.custom_accent || "Theme default"}</span>
                  <button class="mini-btn" id="set-accent-reset">RESET TO THEME</button>
                </div>
              </div>

              <div>
                <div class="kv-label">UI Size / Text Scale</div>
                <select class="select" id="set-ui-scale" style="margin-top:4px;">
                  <option value="90" ${Number(s.ui_scale) === 90 ? "selected" : ""}>Compact (90%)</option>
                  <option value="100" ${!s.ui_scale || Number(s.ui_scale) === 100 ? "selected" : ""}>Normal (100%)</option>
                  <option value="112" ${Number(s.ui_scale) === 112 ? "selected" : ""}>Large / Tablet (112%)</option>
                  <option value="125" ${Number(s.ui_scale) === 125 ? "selected" : ""}>Extra Large (125%)</option>
                </select>
              </div>
            </div>

            <div style="margin-top:8px;">
              <div class="kv-label" style="margin-bottom:6px;">Show / Hide Top Navigation Tabs (hide anything you don't use)</div>
              <div class="row" id="set-tab-toggles" style="gap:12px; flex-wrap:wrap;">
                ${[
                  ["flight", "FLIGHT"],
                  ["onfoot", "ON FOOT"],
                  ["mfd", "CONTROLS"],
                  ["keybinds", "KEYBINDS"],
                  ["mining", "MINING"],
                  ["nav", "NAV"],
                  ["ops", "OPS & TRADE"],
                  ["photo", "PHOTO MODE"],
                  ["server", "SERVER"],
                  ["logs", "LOGS & CONTRACTS"],
                ]
                  .map(([tid, tlabel]) => {
                    const isHidden = (s.hidden_tabs || []).includes(tid);
                    return `
                      <label class="row" style="font-size:0.8rem; cursor:pointer; gap:5px;">
                        <input type="checkbox" data-tab-vis="${tid}" ${isHidden ? "" : "checked"} />
                        <span>${tlabel}</span>
                      </label>`;
                  })
                  .join("")}
              </div>
            </div>
          </div>
        </section>

        <!-- 3. GAME CONNECTION -->
        <section class="settings-section" id="sec-game">
          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Quick Telemetry Setup Tutorial (3 Steps)</span>
              <button class="btn btn-sm btn-ok" id="set-open-wizard">🧭 OPEN SETUP WIZARD</button>
            </div>
            <div class="col" style="gap:6px; font-size:0.8rem;">
              <div class="list-item contract" style="padding:7px 10px;">
                <strong>1. Enable Telemetry in Star Citizen (Alpha 5.0+):</strong> In-game, open <strong>Options → Comms, FOIP &amp; Head Tracking</strong>, turn <strong>Telemetry ON</strong>, and copy your <strong>Telemetry Passphrase</strong>.
              </div>
              <div class="list-item" style="padding:7px 10px;">
                <strong>2. Paste Passphrase below &amp; Click SAVE PASSPHRASE:</strong> Citizen Buddy connects live immediately and uses Alpha 5.0's native <code>TriggerGameAction</code> API for ship controls!
              </div>
              <div class="list-item ship" style="padding:7px 10px;">
                <strong>3. Sync Keybinds / Fallback Controls:</strong> Click <strong>SYNC MY SC KEYBINDS</strong> below for macros/emotes (if SC runs as Admin, click <strong>🛡 Enable Controls</strong> in the top bar).
              </div>
            </div>
          </div>

          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Star Citizen Live Telemetry</span>
              <button class="btn btn-sm" id="set-rescan">RESCAN DRIVES</button>
            </div>
            <div class="muted" style="font-size:0.8rem;">
              Select your active Star Citizen 5.0 channel for Kill Feed (<code>Game.log</code>), Keybind Mapper (<code>actionmaps.xml</code>), and optional telemetry debug CVARs.
            </div>
            <div class="col" id="set-installs" style="gap:8px;"></div>
            <div class="row" style="margin-top:6px;">
              <input class="input" id="set-add-root" placeholder="Missing a folder? Paste your StarCitizen path here..." style="flex:1;" />
              <button class="btn btn-sm" id="set-add-root-btn">ADD FOLDER</button>
            </div>
            <div class="row" style="margin-top:8px; padding-top:8px; border-top:1px solid var(--panel-border); gap:8px; align-items:flex-end;">
              <div style="flex:1;">
                <div class="kv-label">Telemetry Passphrase (Star Citizen 5.0 — Options → Comms, FOIP &amp; Head Tracking)</div>
                <input class="input" id="set-telem-pass" type="password" value="${s.telemetry_passphrase || ""}" placeholder="Paste your Telemetry Passphrase from SC Comms settings..." style="margin-top:3px;" />
              </div>
              <button class="btn btn-sm btn-ok" id="set-save-pass">SAVE PASSPHRASE</button>
            </div>
          </div>

          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Star Citizen Keybinds Auto-Sync (actionmaps.xml)</span>
              <button class="btn btn-sm btn-ok" id="set-sync-kb">🔄 SYNC MY SC KEYBINDS</button>
            </div>
            <div class="muted" style="font-size:0.8rem;">
              Automatically reads your custom keyboard binds from Star Citizen's <code>actionmaps.xml</code> so every button in Citizen Buddy matches your exact in-game bindings.
            </div>
            <div class="mono muted" id="set-kb-status" style="font-size:0.76rem; margin-top:4px;">
              ${(bootstrap.keybinds && bootstrap.keybinds.imported_count)
                ? `Synced ${bootstrap.keybinds.imported_count} custom keybind(s) from Star Citizen`
                : "Using default Star Citizen keybinds (click Sync after changing binds in-game)"}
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
          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Static Stream Deck HTTP Endpoints</span>
            </div>
            <div class="section-note">
              Optional local endpoints for static Stream Deck buttons. These never hijack your Stream Deck profiles.
              Use a Website / HTTP request action pointed at this PC:
              <code>POST http://127.0.0.1:8765/api/deck/page/nav</code> to open a tab,
              or <code>POST http://127.0.0.1:8765/api/deck/action/toggle_landing_gear</code> to trigger a mapped action.
            </div>
          </div>
        </section>

        <!-- 5. UPDATES & ADVANCED -->
        <section class="settings-section" id="sec-updates">
          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Citizen Buddy App Updates (GitHub)</span>
              <span class="badge badge-live" id="app-upd-badge">v${bootstrap.version || "0.1.0"}</span>
            </div>
            <div class="muted" style="font-size:0.8rem;">
              Automatically checks <strong>GitHub Releases</strong> for newer versions of Citizen Buddy. Updating downloads, unzips, and restarts in 1 click while keeping all your profiles, settings, custom buttons, emotes, and screenshots untouched.
            </div>
            <div class="row" style="gap:8px; margin-top:4px;">
              <button class="btn btn-sm" id="app-upd-check">CHECK GITHUB</button>
              <button class="btn btn-ok btn-sm hidden" id="app-upd-apply">⬇ 1-CLICK UPDATE &amp; RESTART</button>
              <a class="mini-btn" id="app-upd-link" href="https://github.com/UbooGaming/Citizen-Buddy/releases" target="_blank" rel="noopener" style="text-decoration:none;">VIEW RELEASES ↗</a>
            </div>
            <div class="mono muted" id="app-upd-status" style="font-size:0.76rem; margin-top:4px;">
              ${(bootstrap.updater && bootstrap.updater.status) || "Ready to check GitHub"}
            </div>
            <pre class="raw-pre hidden" id="app-upd-notes" style="max-height:130px; margin-top:4px;"></pre>
          </div>

          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Mining Data Updates</span>
              <span class="badge badge-live" id="set-mn-patch">PATCH ${(bootstrap.mining_db && bootstrap.mining_db.patch) || "5.0"}</span>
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
              ${escHtmlSafe((bootstrap.mining_overlay && bootstrap.mining_overlay.last_pull_status) || "Using bundled database")}
            </div>
          </div>

          <div class="panel">
            <div class="panel-head">
              <span class="panel-title">Blueprints &amp; Contract Data Updates</span>
              <span class="badge badge-live" id="set-bp-patch">PATCH ${escHtmlSafe((bootstrap.blueprints_feed && bootstrap.blueprints_feed.patch) || "5.0")}</span>
            </div>
            <div class="muted" style="font-size:0.8rem;">
              Pulls encrypted, HMAC-signed Star Citizen blueprints, Wikelo trades, and contract reward rules from your SC Data Index (uboogaming.com).
            </div>
            <label class="row" style="font-size:0.82rem; cursor:pointer;">
              <input type="checkbox" id="set-bp-auto" ${s.blueprints_auto_update !== false ? "checked" : ""} />
              <span>Auto-check for blueprint updates on startup</span>
            </label>
            <div class="row" style="gap:8px;">
              <button class="btn btn-ok btn-sm" id="set-bp-pull">CHECK FOR UPDATE</button>
              <button class="btn btn-sm btn-danger" id="set-bp-reset">RESET TO BUNDLED</button>
            </div>
            <div class="mono muted" id="set-bp-status" style="font-size:0.76rem;">
              ${escHtmlSafe((bootstrap.blueprints_feed && bootstrap.blueprints_feed.last_pull_status) || "Using bundled database")}
            </div>
          </div>

          <details class="panel" id="set-diag-details" ${s.debug_mode ? "open" : ""}>
            <summary class="panel-head" style="list-style:none; cursor:pointer; margin:0; padding-bottom:4px;">
              <span class="panel-title">▸ Advanced, Debug Mode &amp; Diagnostics</span>
              <span class="panel-sub" id="set-grpc-status">Waiting for Star Citizen</span>
            </summary>
            <div class="col" style="gap:10px; margin-top:10px;">
              <label class="row" style="font-size:0.82rem; cursor:pointer;">
                <input type="checkbox" id="set-debug-mode" ${s.debug_mode ? "checked" : ""} />
                <span><strong>Enable Debug Mode</strong> — verbose server logging, live log viewer &amp; 1-click Diagnostic Report</span>
              </label>

              <div id="dbg-tools-box" class="${s.debug_mode ? "" : "hidden"} col" style="gap:8px; padding:10px; border:1px solid var(--panel-border); border-radius:6px; background:rgba(0,0,0,0.22);">
                <div class="row" style="gap:6px; flex-wrap:wrap;">
                  <button class="btn btn-sm" id="dbg-refresh-log">REFRESH LOG</button>
                  <button class="btn btn-sm btn-ok" id="dbg-copy-report">📋 COPY DIAGNOSTIC REPORT</button>
                  <button class="btn btn-sm" id="dbg-open-folder">OPEN DATA FOLDER</button>
                  <button class="btn btn-sm btn-danger" id="dbg-clear-log">CLEAR LOG</button>
                </div>
                <pre class="raw-pre" id="dbg-log-view" style="max-height:190px;">Click "REFRESH LOG" to view recent server.log entries...</pre>
              </div>

              <div class="muted" style="font-size:0.78rem;">
                Most players never need to touch this. Star Citizen streams live ship &amp; character telemetry locally on <code>127.0.0.1:2942</code>.
              </div>
              <button class="btn btn-sm" id="set-export-snap">EXPORT FRAME SNAPSHOT</button>
              <div class="row" style="gap:8px; align-items:flex-end;">
                <div style="flex:1;">
                  <div class="kv-label">Local Telemetry Address</div>
                  <input class="input" id="set-grpc-addr" value="${escHtmlSafe(s.grpc_address || "127.0.0.1:2942")}" />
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

  container.querySelector("#set-open-wizard")?.addEventListener("click", () => {
    api.openOnboarding?.();
  });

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

  // Theme & Layout auto-save immediately on change so previews are never silently lost
  const saveLiveVisuals = async () => {
    const theme = container.querySelector("#set-theme").value;
    const layout = container.querySelector("#set-layout").value;
    document.documentElement.setAttribute("data-theme", theme);
    document.documentElement.setAttribute("data-layout", layout);
    await api.updateSettings({ theme, layout });
    api.toast("Theme & layout saved");
  };
  container.querySelector("#set-theme").addEventListener("change", saveLiveVisuals);
  container.querySelector("#set-layout").addEventListener("change", saveLiveVisuals);

  container.querySelector("#set-save-prefs").addEventListener("click", async () => {
    await api.updateSettings({
      theme: container.querySelector("#set-theme").value,
      layout: container.querySelector("#set-layout").value,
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

  // Blueprints & Contract Data Updates
  container.querySelector("#set-bp-auto")?.addEventListener("change", (e) => {
    api.updateSettings({ blueprints_auto_update: !!e.target.checked });
  });
  container.querySelector("#set-bp-pull")?.addEventListener("click", async () => {
    const statusEl = container.querySelector("#set-bp-status");
    if (statusEl) statusEl.textContent = "Checking SC Data Index for signed blueprints update...";
    const res = await fetch("/api/blueprints/update", { method: "POST" }).then((r) => r.json()).catch((e) => ({ ok: false, error: e.message }));
    if (res.ok) {
      if (statusEl) statusEl.textContent = res.message;
      api.toast(res.message);
    } else {
      if (statusEl) statusEl.textContent = res.error || "Update failed";
      api.toast(res.error || "Update failed");
    }
  });
  container.querySelector("#set-bp-reset")?.addEventListener("click", async () => {
    const res = await fetch("/api/blueprints/reset-bundled", { method: "POST" }).then((r) => r.json()).catch(() => ({}));
    const statusEl = container.querySelector("#set-bp-status");
    if (statusEl) statusEl.textContent = res.message || "Reverted to bundled data";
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

  container.querySelector("#set-save-pass")?.addEventListener("click", async () => {
    const val = (container.querySelector("#set-telem-pass")?.value || "").trim();
    await api.updateSettings({ telemetry_passphrase: val });
    api.toast(val ? "Telemetry Passphrase saved — reconnecting..." : "Telemetry Passphrase cleared");
  });

  container.querySelector("#set-niche-stall")?.addEventListener("change", (e) => {
    api.updateSettings({ niche_stall_haptics: e.target.checked });
  });
  container.querySelector("#set-niche-events")?.addEventListener("change", (e) => {
    api.updateSettings({ niche_event_toasts: e.target.checked });
  });
  container.querySelector("#set-niche-picker")?.addEventListener("change", (e) => {
    api.updateSettings({ niche_native_action_picker: e.target.checked });
  });

  // F7: Configurable Alerts auto-save
  const saveAlertConfig = () => {
    const cur = { ...(api.getSettings().alert_config || {}) };
    cur.chime_on_alert = !!container.querySelector("#set-alert-chime")?.checked;
    container.querySelectorAll("[data-alert-en]").forEach((cb) => {
      const k = cb.dataset.alertEn;
      const thInp = container.querySelector(`[data-alert-th="${k}"]`);
      cur[k] = { enabled: !!cb.checked, threshold: Number(thInp?.value || 25) };
    });
    api.updateSettings({ alert_config: cur });
  };
  container.querySelector("#set-alert-chime")?.addEventListener("change", saveAlertConfig);
  container.querySelector("#set-alert-grid")?.addEventListener("change", saveAlertConfig);

  // F8: Context-Based Automatic Profile Switching auto-save
  container.querySelector("#set-auto-prof-en")?.addEventListener("change", (e) => {
    api.updateSettings({ auto_profile_switch: !!e.target.checked });
    api.toast(e.target.checked ? "Context-based auto profile switching ON" : "Context-based auto profile switching OFF");
  });
  container.querySelector("#set-ctx-prof-grid")?.addEventListener("change", () => {
    const map = {};
    container.querySelectorAll("[data-ctx-prof]").forEach((sel) => {
      map[sel.dataset.ctxProf] = sel.value || "";
    });
    api.updateSettings({ context_profiles: map });
    api.toast("Context profile mapping saved");
  });

  container.querySelector("#set-sync-kb")?.addEventListener("click", async () => {
    const res = await fetch("/api/keybinds/sync", { method: "POST" }).then((r) => r.json());
    const st = container.querySelector("#set-kb-status");
    if (st) {
      if (res.ok) {
        const pairs = Object.entries(res.imported_map || {}).map(([k, v]) => `${k}=${v}`).join(", ");
        st.textContent = `Synced ${res.imported_count} custom bind(s)${pairs ? `: ${pairs}` : ""}`;
      } else {
        st.textContent = res.error || "Could not read actionmaps.xml";
      }
    }
    api.toast(res.message || res.error || "Keybinds synced!");
  });

  // --- User Profiles & Custom Overrides ---
  const renderProfilesList = (profiles, activeId) => {
    const listEl = container.querySelector("#prof-list");
    if (!listEl) return;
    const list = Array.isArray(profiles) ? profiles : [];
    container._profiles = list;
    container._activeProfileId = activeId;

    listEl.innerHTML = list
      .map((p) => {
        const isActive = p.id === activeId;
        const ps = p.settings || {};
        const btnCount = (p.custom_buttons || []).length;
        const emCount = (p.emotes || []).length;
        return `
          <div class="list-item ${isActive ? "contract" : ""}" style="padding:10px 12px;">
            <div class="kv-row" style="gap:8px; flex-wrap:wrap;">
              <div>
                <strong style="color:var(--accent); font-size:0.95rem;">${escHtmlSafe(p.name)}</strong>
                ${isActive ? `<span class="badge badge-live" style="margin-left:6px;">ACTIVE</span>` : ""}
                <div class="muted" style="font-size:0.74rem; margin-top:2px;">
                  Theme: <span class="mono">${escHtmlSafe(ps.theme || "default")}</span> • ${btnCount} custom btn${btnCount === 1 ? "" : "s"} • ${emCount} emotes
                  ${ps.custom_accent ? ` • Accent <span class="mono">${escHtmlSafe(ps.custom_accent)}</span>` : ""}
                </div>
              </div>
              <div class="row" style="gap:5px;">
                ${!isActive ? `<button class="btn btn-sm btn-ok" data-prof-load="${p.id}">LOAD</button>` : ""}
                <button class="btn btn-sm" data-prof-update="${p.id}" title="Save current setup into this profile">SAVE</button>
                <button class="mini-btn" data-prof-rename="${p.id}">RENAME</button>
                <button class="mini-btn" data-prof-export="${p.id}">EXPORT</button>
                ${list.length > 1 ? `<button class="mini-btn" data-prof-del="${p.id}" style="color:var(--danger);">✕</button>` : ""}
              </div>
            </div>
          </div>`;
      })
      .join("");
  };
  const syncContextProfileDropdowns = (list) => {
    const ctxMap = (api.getSettings().context_profiles) || {};
    container.querySelectorAll("[data-ctx-prof]").forEach((sel) => {
      const ck = sel.dataset.ctxProf;
      const curVal = ctxMap[ck] || "";
      sel.innerHTML = `<option value="">— No auto-switch —</option>` +
        (list || []).map((p) => `<option value="${escHtmlSafe(p.id)}" ${p.id === curVal ? "selected" : ""}>${escHtmlSafe(p.name)}</option>`).join("");
    });
  };
  container._renderProfilesList = (list, activeId) => {
    renderProfilesList(list, activeId);
    syncContextProfileDropdowns(list);
  };
  container._renderProfilesList(bootstrap.profiles || [], s.active_profile || "default");

  const syncCustomControls = (st) => {
    const themeSel = container.querySelector("#set-theme");
    if (themeSel && st.theme) themeSel.value = st.theme;
    const layoutSel = container.querySelector("#set-layout");
    if (layoutSel && st.layout) layoutSel.value = st.layout;
    const accInput = container.querySelector("#set-accent-color");
    const accHex = container.querySelector("#set-accent-hex");
    if (accInput && st.custom_accent) accInput.value = st.custom_accent;
    if (accHex) accHex.textContent = st.custom_accent || "Theme default";
    const scaleSel = container.querySelector("#set-ui-scale");
    if (scaleSel) scaleSel.value = String(st.ui_scale || 100);
    const hidden = new Set(st.hidden_tabs || []);
    container.querySelectorAll("[data-tab-vis]").forEach((cb) => {
      cb.checked = !hidden.has(cb.dataset.tabVis);
    });
    const setChk = (sel, val) => { const el = container.querySelector(sel); if (el) el.checked = !!val; };
    setChk("#set-clip-watch", st.showlocation_clipboard_watch);
    setChk("#set-satnav", st.dead_reckoning_satnav !== false);
    setChk("#set-inhibit", st.flight_inhibit_alert !== false);
    setChk("#set-inhibit-chime", st.flight_inhibit_chime !== false);
    setChk("#set-juris", st.jurisdiction_alerts !== false);
    const dzVal = Number(st.stick_deadzone ?? 0.08);
    const dzInp = container.querySelector("#set-deadzone");
    const dzLab = container.querySelector("#set-deadzone-val");
    if (dzInp && document.activeElement !== dzInp) dzInp.value = String(dzVal);
    if (dzLab && document.activeElement !== dzInp) dzLab.textContent = dzVal.toFixed(2);
    const hookInp = container.querySelector("#set-discord-hook");
    if (hookInp && document.activeElement !== hookInp) hookInp.value = String(st.discord_webhook_url || "");
  };
  container._syncCustomControls = syncCustomControls;

  container.querySelector("#prof-save-new")?.addEventListener("click", async () => {
    const inp = container.querySelector("#prof-new-name");
    const name = (inp?.value || "").trim();
    if (!name) {
      api.toast("Enter a name for your new profile first");
      return;
    }
    const res = await fetch("/api/profiles/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    }).then((r) => r.json());
    if (res.ok) {
      inp.value = "";
      renderProfilesList(res.profiles, res.profile.id);
      api.toast(`Saved new profile "${res.profile.name}"!`);
    }
  });

  container.querySelector("#prof-list")?.addEventListener("click", async (e) => {
    const loadBtn = e.target.closest("[data-prof-load]");
    if (loadBtn) {
      const pid = loadBtn.dataset.profLoad;
      const res = await fetch("/api/profiles/activate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile_id: pid }),
      }).then((r) => r.json());
      if (res.ok) {
        api.applyRemoteSettings(res.settings);
        syncCustomControls(res.settings);
        renderProfilesList(res.profiles, pid);
        api.toast(`Loaded profile "${res.profile.name}"!`);
      }
      return;
    }

    const updBtn = e.target.closest("[data-prof-update]");
    if (updBtn) {
      const pid = updBtn.dataset.profUpdate;
      const existing = (container._profiles || []).find((x) => x.id === pid);
      const res = await fetch("/api/profiles/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile_id: pid, name: existing?.name || "" }),
      }).then((r) => r.json());
      if (res.ok) {
        renderProfilesList(res.profiles, res.profile.id);
        api.toast(`Updated profile "${res.profile.name}" with current setup!`);
      }
      return;
    }

    const renBtn = e.target.closest("[data-prof-rename]");
    if (renBtn) {
      const pid = renBtn.dataset.profRename;
      const existing = (container._profiles || []).find((x) => x.id === pid);
      const newName = await api.promptTextModal({
        title: "Rename Profile",
        label: "Profile Name",
        value: existing?.name || "",
        placeholder: "e.g. Mining Rig, PvP Combat",
        confirmText: "RENAME",
      });
      if (!newName || !newName.trim()) return;
      const res = await fetch("/api/profiles/rename", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile_id: pid, name: newName.trim() }),
      }).then((r) => r.json());
      if (res.ok) {
        renderProfilesList(res.profiles, container._activeProfileId);
        api.toast(`Renamed profile to "${res.profile.name}"`);
      }
      return;
    }

    const expBtn = e.target.closest("[data-prof-export]");
    if (expBtn) {
      const pid = expBtn.dataset.profExport;
      const prof = (container._profiles || []).find((x) => x.id === pid);
      if (!prof) return;
      const blob = new Blob([JSON.stringify(prof, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `citizen-buddy-profile-${prof.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.json`;
      a.click();
      URL.revokeObjectURL(url);
      api.toast(`Exported "${prof.name}" as JSON!`);
      return;
    }

    const delBtn = e.target.closest("[data-prof-del]");
    if (delBtn) {
      const pid = delBtn.dataset.profDel;
      const existing = (container._profiles || []).find((x) => x.id === pid);
      if (!confirm(`Delete profile "${existing?.name || pid}"?`)) return;
      const res = await fetch(`/api/profiles/${encodeURIComponent(pid)}`, { method: "DELETE" }).then((r) => r.json());
      if (res.ok) {
        renderProfilesList(res.profiles, res.settings?.active_profile || res.profiles[0]?.id);
        api.toast("Profile deleted");
      } else {
        api.toast(res.error || "Could not delete profile");
      }
    }
  });

  const importInput = container.querySelector("#prof-import-file");
  container.querySelector("#prof-import-btn")?.addEventListener("click", () => importInput?.click());
  importInput?.addEventListener("change", async () => {
    const file = importInput.files?.[0];
    importInput.value = "";
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const res = await fetch("/api/profiles/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile: parsed, activate: true }),
      }).then((r) => r.json());
      if (res.ok) {
        api.applyRemoteSettings(res.settings);
        syncCustomControls(res.settings);
        renderProfilesList(res.profiles, res.profile.id);
        api.toast(`Imported & loaded "${res.profile.name}"!`);
      } else {
        api.toast(res.error || "Import failed");
      }
    } catch {
      api.toast("Invalid JSON profile file");
    }
  });

  // --- Voice Control & Audio Input/Output Device Pickers ---
  const populateAudioDevices = async (askPerm = false) => {
    const res = await listAudioDevices(askPerm);
    if (res.error) {
      if (askPerm) api.toast(res.error);
      return;
    }
    const cur = api.getSettings();
    const inSel = container.querySelector("#set-audio-in");
    const outSel = container.querySelector("#set-audio-out");
    if (inSel) {
      inSel.innerHTML = `<option value="">System Default Microphone</option>` +
        res.inputs.map((d) => `<option value="${d.id}" ${d.id === cur.audio_input_id ? "selected" : ""}>${d.label}</option>`).join("");
    }
    if (outSel) {
      outSel.innerHTML = `<option value="">System Default Output</option>` +
        res.outputs.map((d) => `<option value="${d.id}" ${d.id === cur.audio_output_id ? "selected" : ""}>${d.label}</option>`).join("");
    }
  };
  populateAudioDevices(false);

  setVoiceCallbacks({
    onHeard: (text, matched) => {
      const el = container.querySelector("#vc-last-heard");
      if (el) {
        el.textContent = matched
          ? `Heard: "${text}" → ${matched.reply}`
          : `Heard: "${text}" (no matching command)`;
      }
    },
    onStatus: (listening, msg) => {
      const b = container.querySelector("#vc-status-badge");
      const cb = container.querySelector("#set-voice-control");
      const topBtn = document.getElementById("btn-voice-pill");
      if (b) {
        b.textContent = listening ? "🎙 LISTENING" : (msg || "MIC OFF").toUpperCase();
        b.className = `badge ${listening ? "badge-live" : "badge-demo"}`;
      }
      if (cb) cb.checked = !!listening;
      if (topBtn) {
        topBtn.classList.toggle("on", !!listening);
        topBtn.textContent = listening ? "🎙 Listening" : "🎙 Voice";
      }
    },
  });

  container.querySelector("#set-refresh-audio")?.addEventListener("click", async () => {
    await populateAudioDevices(true);
    api.toast("Audio input & output devices refreshed!");
  });

  container.querySelector("#set-audio-in")?.addEventListener("change", async (e) => {
    await api.updateSettings({ audio_input_id: e.target.value });
    api.toast("Microphone input saved!");
    if (isVoiceControlListening()) {
      await startVoiceControl(api, api.getSettings);
    }
  });

  container.querySelector("#set-audio-out")?.addEventListener("change", async (e) => {
    setAudioOutputDevice(e.target.value);
    await api.updateSettings({ audio_output_id: e.target.value });
    api.toast("Audio output device saved!");
  });

  container.querySelector("#set-wake-word")?.addEventListener("change", (e) => {
    api.updateSettings({ voice_wake_word: e.target.value.trim() });
    api.toast(e.target.value.trim() ? `Wake word set to "${e.target.value.trim()}"` : "Wake word cleared (instant commands)");
  });

  container.querySelector("#set-voice-control")?.addEventListener("change", async (e) => {
    if (e.target.checked) {
      await populateAudioDevices(true);
      const ok = await startVoiceControl(api, api.getSettings);
      if (ok) api.toast("Voice Control ON — speak any ship command!");
      else e.target.checked = false;
    } else {
      stopVoiceControl();
      api.toast("Voice Control OFF");
    }
  });

  container.querySelector("#set-voice-alerts")?.addEventListener("change", (e) => {
    api.updateSettings({ voice_alerts: e.target.checked });
    api.toast(e.target.checked ? "Co-Pilot Voice alerts ON" : "Co-Pilot Voice alerts OFF");
  });

  container.querySelector("#set-voice-vol")?.addEventListener("change", (e) => {
    api.updateSettings({ voice_volume: Number(e.target.value) || 0.8 });
  });

  container.querySelector("#set-voice-test")?.addEventListener("click", () => {
    const vol = Number(container.querySelector("#set-voice-vol")?.value || 0.8);
    playChime(vol);
    speakCoPilot("Citizen Buddy Co-Pilot online. All ship systems nominal. Fly safe!", vol);
  });

  // T3-D: Settings Search Filter across all sections
  const findInp = container.querySelector("#set-find-input");
  const findClr = container.querySelector("#set-find-clear");
  const applySettingsSearch = () => {
    const q = (findInp?.value || "").trim().toLowerCase();
    findClr?.classList.toggle("hidden", !q);
    const sections = container.querySelectorAll(".settings-section");
    if (!q) {
      sections.forEach((sec) => {
        sec.querySelectorAll(".panel").forEach((p) => { p.style.display = ""; });
        sec.style.display = "";
      });
      return;
    }
    sections.forEach((sec) => {
      let anyMatch = false;
      sec.querySelectorAll(".panel").forEach((p) => {
        const hit = (p.textContent || "").toLowerCase().includes(q);
        p.style.display = hit ? "" : "none";
        if (hit) anyMatch = true;
      });
      sec.style.display = anyMatch ? "flex" : "none";
    });
  };
  findInp?.addEventListener("input", applySettingsSearch);
  findClr?.addEventListener("click", () => {
    if (findInp) findInp.value = "";
    applySettingsSearch();
  });

  // T2-D / P1-9: Click-Through Alert Banner Controls
  const saveBannerCfg = async () => {
    const payload = {
      enabled: !!container.querySelector("#set-banner-en")?.checked,
      hide_from_obs: !!container.querySelector("#set-banner-obs")?.checked,
      position: container.querySelector("#set-banner-pos")?.value || "top-center",
      size: container.querySelector("#set-banner-size")?.value || "medium",
      opacity: Number(container.querySelector("#set-banner-op")?.value || 0.9),
      refinery_sticky: !!container.querySelector("#set-bn-ref-sticky")?.checked,
      alerts: {
        refinery_ready: !!container.querySelector("#set-bn-ref")?.checked,
        mining_scan: !!container.querySelector("#set-bn-scan")?.checked,
        mining_verdict: !!container.querySelector("#set-bn-min")?.checked,
        missile_lock: !!container.querySelector("#set-bn-mis")?.checked,
        death_saved: !!container.querySelector("#set-bn-dth")?.checked,
      },
    };
    const res = await fetch("/api/alerts/banner/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then((r) => r.json()).catch(() => ({}));
    if (res.ok) api.toast(payload.enabled ? "On-Screen Alert Banners saved!" : "On-Screen Alert Banners disabled");
  };
  ["#set-banner-en", "#set-banner-obs", "#set-banner-pos", "#set-banner-size", "#set-banner-op", "#set-bn-ref", "#set-bn-ref-sticky", "#set-bn-scan", "#set-bn-min", "#set-bn-mis", "#set-bn-dth"].forEach((id) => {
    container.querySelector(id)?.addEventListener("change", saveBannerCfg);
  });
  container.querySelector("#set-banner-test")?.addEventListener("click", async () => {
    const res = await fetch("/api/alerts/banner/test", { method: "POST" }).then((r) => r.json()).catch(() => ({}));
    api.toast(res.message || "Sent test banner!");
  });

  // T3-C / P1-10: OBS Stick-Input Overlay URL builder & Calibrate
  const buildObsUrl = () => {
    const sz = container.querySelector("#set-obs-size")?.value || "medium";
    const bg = container.querySelector("#set-obs-bg")?.value || "transparent";
    const url = `${window.location.origin}/overlay/sticks?size=${encodeURIComponent(sz)}&bg=${encodeURIComponent(bg)}`;
    const el = container.querySelector("#set-obs-url");
    if (el) el.textContent = url;
    return url;
  };
  ["#set-obs-size", "#set-obs-bg"].forEach((id) => container.querySelector(id)?.addEventListener("change", buildObsUrl));
  container.querySelector("#set-obs-cal")?.addEventListener("click", () => {
    localStorage.setItem("cb_stick_cal_req", String(Date.now()));
    api.toast("🎯 Sent re-center calibration to OBS Stick Overlay!");
  });
  container.querySelector("#set-obs-copy")?.addEventListener("click", async () => {
    const url = buildObsUrl();
    try {
      await navigator.clipboard.writeText(url);
      api.toast("📋 Copied OBS Stick-Input Overlay URL!");
    } catch {
      api.toast(url);
    }
  });

  // --- 1-Click GitHub App Auto-Updater ---
  const syncUpdaterUI = (u) => {
    if (!u) return;
    const badge = container.querySelector("#app-upd-badge");
    const status = container.querySelector("#app-upd-status");
    const applyBtn = container.querySelector("#app-upd-apply");
    const notes = container.querySelector("#app-upd-notes");
    const link = container.querySelector("#app-upd-link");

    if (badge) {
      if (u.update_available) {
        badge.textContent = `NEW: v${u.latest_version} (HAVE v${u.current_version})`;
        badge.className = "badge badge-demo";
      } else {
        badge.textContent = `UP TO DATE • v${u.current_version}`;
        badge.className = "badge badge-live";
      }
    }
    if (status) status.textContent = u.status || "";
    if (link && u.release_url) link.href = u.release_url;
    if (applyBtn) {
      applyBtn.classList.toggle("hidden", !u.update_available);
      applyBtn.disabled = !!u.updating;
      applyBtn.textContent = u.updating
        ? "UPDATING & RESTARTING..."
        : `⬇ 1-CLICK UPDATE TO v${u.latest_version} & RESTART`;
    }
    if (notes) {
      if (u.update_available && u.release_notes) {
        notes.classList.remove("hidden");
        notes.textContent = u.release_notes;
      } else {
        notes.classList.add("hidden");
      }
    }
  };
  container._syncUpdaterUI = syncUpdaterUI;
  syncUpdaterUI(bootstrap.updater);

  container.querySelector("#app-upd-check")?.addEventListener("click", async () => {
    const st = container.querySelector("#app-upd-status");
    if (st) st.textContent = "Checking GitHub for updates...";
    const res = await fetch("/api/app/check-update", { method: "POST" }).then((r) => r.json());
    if (res.updater) syncUpdaterUI(res.updater);
    api.toast(res.updater?.status || res.error || "Check complete");
  });

  container.querySelector("#app-upd-apply")?.addEventListener("click", async () => {
    const applyBtn = container.querySelector("#app-upd-apply");
    const st = container.querySelector("#app-upd-status");
    if (applyBtn) {
      applyBtn.disabled = true;
      applyBtn.textContent = "DOWNLOADING & INSTALLING...";
    }
    if (st) st.textContent = "Downloading release from GitHub, extracting, and restarting...";
    api.toast("Downloading update from GitHub — Citizen Buddy will restart automatically!");
    const res = await fetch("/api/app/apply-update", { method: "POST" }).then((r) => r.json()).catch(() => ({ ok: true, restarting: true }));
    if (res.ok) {
      if (st) st.textContent = res.message || "Restarting into new version — waiting for server...";
      // Poll until the updated server comes back online, then reload cleanly
      const poll = setInterval(async () => {
        try {
          const b = await fetch("/api/bootstrap", { cache: "no-store" }).then((r) => r.json());
          if (b && b.version) {
            clearInterval(poll);
            window.location.reload();
          }
        } catch {
          // still restarting
        }
      }, 1500);
    } else {
      if (applyBtn) applyBtn.disabled = false;
      if (res.updater) syncUpdaterUI(res.updater);
      api.toast(res.error || "Update failed");
    }
  });

  // --- Debug Mode Toggle & Diagnostic Tools ---
  const loadDebugLogs = async () => {
    const view = container.querySelector("#dbg-log-view");
    if (view) view.textContent = "Loading server.log...";
    const res = await fetch("/api/debug/logs?lines=150").then((r) => r.json()).catch(() => null);
    if (view && res) {
      view.textContent = res.logs || "(empty)";
      view.scrollTop = view.scrollHeight;
    }
  };

  const saveFlag = (id, key) => {
    container.querySelector(id)?.addEventListener("change", async (e) => {
      await api.updateSettings({ [key]: !!e.target.checked });
    });
  };
  saveFlag("#set-clip-watch", "showlocation_clipboard_watch");
  saveFlag("#set-satnav", "dead_reckoning_satnav");
  saveFlag("#set-inhibit", "flight_inhibit_alert");
  saveFlag("#set-inhibit-chime", "flight_inhibit_chime");
  saveFlag("#set-juris", "jurisdiction_alerts");
  container.querySelector("#set-deadzone")?.addEventListener("input", (e) => {
    const val = Number(e.target.value) || 0.08;
    const lab = container.querySelector("#set-deadzone-val");
    if (lab) lab.textContent = val.toFixed(2);
  });
  container.querySelector("#set-deadzone")?.addEventListener("change", async (e) => {
    const val = Number(e.target.value) || 0.08;
    const lab = container.querySelector("#set-deadzone-val");
    if (lab) lab.textContent = val.toFixed(2);
    await api.updateSettings({ stick_deadzone: val });
  });
  container.querySelector("#set-discord-hook")?.addEventListener("change", async (e) => {
    await api.updateSettings({ discord_webhook_url: String(e.target.value || "").trim() });
  });
  container.querySelector("#set-export-snap")?.addEventListener("click", async () => {
    const data = await fetch("/api/diagnostics/snapshot").then((r) => r.json()).catch(() => null);
    if (!data) return api.toast("Could not export snapshot");
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `citizen-buddy-snapshot-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  container.querySelector("#set-debug-mode")?.addEventListener("change", async (e) => {
    const enabled = e.target.checked;
    await api.updateSettings({ debug_mode: enabled });
    container.querySelector("#dbg-tools-box")?.classList.toggle("hidden", !enabled);
    api.toast(enabled ? "Debug Mode ON — verbose logging & diagnostics enabled" : "Debug Mode OFF");
    if (enabled) loadDebugLogs();
  });

  container.querySelector("#dbg-refresh-log")?.addEventListener("click", loadDebugLogs);

  container.querySelector("#dbg-clear-log")?.addEventListener("click", async () => {
    const res = await fetch("/api/debug/clear-logs", { method: "POST" }).then((r) => r.json());
    api.toast(res.message || res.error || "Log cleared");
    loadDebugLogs();
  });

  container.querySelector("#dbg-open-folder")?.addEventListener("click", async () => {
    const res = await fetch("/api/debug/open-data-folder", { method: "POST" }).then((r) => r.json());
    if (!res.ok) api.toast(res.error || "Could not open folder");
  });

  container.querySelector("#dbg-copy-report")?.addEventListener("click", async () => {
    const res = await fetch("/api/debug/report").then((r) => r.json()).catch(() => null);
    if (!res || !res.report) {
      api.toast("Could not build diagnostic report");
      return;
    }
    const text = JSON.stringify(res.report, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      api.toast("Diagnostic report copied to clipboard! Paste it in Discord to troubleshoot.");
    } catch {
      const view = container.querySelector("#dbg-log-view");
      if (view) view.textContent = text;
      api.toast("Diagnostic report shown below (clipboard unavailable over HTTP)");
    }
  });

  // Custom Accent Color, UI Scale, and Show/Hide Tabs
  container.querySelector("#set-accent-color")?.addEventListener("input", (e) => {
    const hex = e.target.value;
    const hexEl = container.querySelector("#set-accent-hex");
    if (hexEl) hexEl.textContent = hex;
    api.updateSettings({ custom_accent: hex });
  });

  container.querySelector("#set-accent-reset")?.addEventListener("click", () => {
    const hexEl = container.querySelector("#set-accent-hex");
    if (hexEl) hexEl.textContent = "Theme default";
    api.updateSettings({ custom_accent: "" });
    api.toast("Accent color reset to theme default");
  });

  container.querySelector("#set-ui-scale")?.addEventListener("change", (e) => {
    api.updateSettings({ ui_scale: Number(e.target.value) || 100 });
    api.toast(`UI scale set to ${e.target.value}%`);
  });

  container.querySelector("#set-tab-toggles")?.addEventListener("change", () => {
    const hidden = [];
    container.querySelectorAll("[data-tab-vis]").forEach((cb) => {
      if (!cb.checked) hidden.push(cb.dataset.tabVis);
    });
    api.updateSettings({ hidden_tabs: hidden });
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

  const bf = state.blueprints_feed || {};
  const bpPatchEl = container.querySelector("#set-bp-patch");
  if (bpPatchEl && bf.patch) {
    bpPatchEl.textContent = `PATCH ${bf.patch} (${bf.blueprint_count || 0} BPs • ${bf.db_source === "remote_cache" ? "REMOTE" : "BUNDLED"})`;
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

  if (state.updater) {
    const uSig = JSON.stringify([state.updater.update_available, state.updater.latest_version, state.updater.status, state.updater.updating]);
    if (container._lastUpdSig !== uSig) {
      container._lastUpdSig = uSig;
      container._syncUpdaterUI?.(state.updater);
    }
  }

  if (state.settings) {
    const advSig = JSON.stringify([
      state.settings.showlocation_clipboard_watch,
      state.settings.dead_reckoning_satnav,
      state.settings.flight_inhibit_alert,
      state.settings.flight_inhibit_chime,
      state.settings.jurisdiction_alerts,
      state.settings.stick_deadzone,
      state.settings.discord_webhook_url,
    ]);
    if (container._lastAdvSig !== advSig) {
      container._lastAdvSig = advSig;
      container._syncCustomControls?.(state.settings);
    }
  }

  if (state.profiles) {
    const activeId = state.active_profile || (state.settings && state.settings.active_profile) || "default";
    const pSig = JSON.stringify(state.profiles.map((p) => [p.id, p.name, p.updated_at])) + "|" + activeId;
    if (container._lastProfSig !== pSig) {
      container._lastProfSig = pSig;
      container._renderProfilesList?.(state.profiles, activeId);
      if (state.settings) container._syncCustomControls?.(state.settings);
    }
  }
}
