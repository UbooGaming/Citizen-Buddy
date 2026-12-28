/**
 * Dedicated PHOTO MODE Tab — Lossless 4K PNG Capture (ReShade Replacement)
 * + Cinematic Director Camera & HUD Controls + Recent Captures Gallery.
 */

function escHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const CAMERA_BUTTONS = [
  { label: "3RD PERSON / DIRECTOR", keybind: "F4", sub: "F4", tone: "active", toggle: true },
  { label: "FREE LOOK ORBIT", keybind: "Z", sub: "Z", tone: "", toggle: true },
  { label: "RESET CAMERA", keybind: "F4+NUM*", sub: "F4 + NUM*", tone: "warn" },
  { label: "HIDE / SHOW CHAT HUD", keybind: "F12", sub: "F12", tone: "", toggle: true },
  { label: "ZOOM IN", keybind: "F4+UP", sub: "F4 + UP", tone: "" },
  { label: "ZOOM OUT", keybind: "F4+DOWN", sub: "F4 + DOWN", tone: "" },
  { label: "FOV NARROW (TELE)", keybind: "F4+NUM-", sub: "F4 + NUM-", tone: "" },
  { label: "FOV WIDE", keybind: "F4+NUM+", sub: "F4 + NUM+", tone: "" },
  { label: "DOF BLUR +", keybind: "F4+HOME", sub: "F4 + HOME", tone: "" },
  { label: "DOF BLUR -", keybind: "F4+END", sub: "F4 + END", tone: "" },
  { label: "WIPE VISOR", keybind: "ALT+X", sub: "ALT+X", tone: "" },
  { label: "HELMET STORE / EQUIP", keybind: "ALT+H", sub: "ALT+H", tone: "warn", toggle: true },
  { label: "CAM PRESET 1", keybind: "F4+NUM1", sub: "F4 + NUM1", tone: "" },
  { label: "CAM PRESET 2", keybind: "F4+NUM2", sub: "F4 + NUM2", tone: "" },
  { label: "CAM PRESET 3", keybind: "F4+NUM3", sub: "F4 + NUM3", tone: "" },
  { label: "CAM PRESET 4", keybind: "F4+NUM4", sub: "F4 + NUM4", tone: "" },
];

export function mountPhoto(container, api) {
  container.innerHTML = `
    <div class="grid-2">
      <!-- Left: Lossless PNG Capture, Folder/Prefix Picker & Gallery -->
      <div class="panel">
        <div class="panel-head">
          <span class="panel-title">Lossless PNG Capture (ReShade Replacement)</span>
          <span class="badge badge-live">LOSSLESS RGB PNG</span>
        </div>
        <div class="muted" style="font-size:0.8rem;">
          Captures full native resolution (4K / 1440p / 1080p) lossless PNGs — zero JPEG compression.
        </div>

        <div class="col" style="gap:8px;">
          <div>
            <div class="kv-label">Save Folder</div>
            <div class="row" style="gap:6px; flex-wrap:nowrap;">
              <input class="input" id="ph-folder" placeholder="Pictures\\Citizen Buddy Shots" style="flex:1;" />
              <button class="btn btn-sm" id="ph-btn-browse">BROWSE</button>
            </div>
          </div>
          <div class="row" style="gap:6px; align-items:flex-end;">
            <div style="flex:1.3;">
              <div class="kv-label">Filename Prefix (Optional)</div>
              <input class="input" id="ph-prefix" placeholder="e.g. Uboo_SC  →  Uboo_SC_2026-12-17_PYR3-L1.png" />
            </div>
            <div style="width:130px;">
              <div class="kv-label">Capture Hotkey</div>
              <input class="input" id="ph-hotkey" value="PRTSC" placeholder="PRTSC, F9, ALT+P" />
            </div>
            <button class="btn btn-sm btn-ok" id="ph-btn-save-cfg">SAVE</button>
          </div>
          <div class="row" style="gap:8px; align-items:center; margin-top:4px;">
            <label class="row" style="font-size:0.78rem; cursor:pointer; gap:5px;">
              <input type="checkbox" id="ph-wm-on" />
              <span>Corner Stamp / Watermark</span>
            </label>
            <input class="input" id="ph-wm-text" placeholder="e.g. UBOO - I LOVE RAMP (auto-adds location & date)" style="flex:1; font-size:0.76rem;" />
          </div>
        </div>

        <div class="row" style="gap:8px;">
          <button class="btn btn-ok" id="ph-btn-capture">CAPTURE LOSSLESS PNG</button>
          <button class="btn" id="ph-btn-prtsc">PRTSC HOTKEY: OFF</button>
          <button class="btn btn-sm" id="ph-btn-folder">OPEN FOLDER</button>
        </div>

        <div class="mono muted" id="ph-last-info" style="font-size:0.75rem;">
          Ready — turn on PrtSc Hotkey to snap lossless PNGs directly in-game!
        </div>

        <div class="panel-head" style="margin-top:4px;">
          <span class="panel-title">Recent Lossless Captures</span>
          <button class="mini-btn" id="ph-refresh-gal">REFRESH</button>
        </div>
        <div id="ph-gallery" style="display:grid; grid-template-columns:repeat(auto-fill, minmax(128px, 1fr)); gap:8px; max-height:260px; overflow-y:auto;"></div>
      </div>

      <!-- Right: Cinematic Director Camera & HUD Controls -->
      <div class="panel">
        <div class="panel-head">
          <span class="panel-title">Cinematic Camera &amp; HUD Controls</span>
          <span class="panel-sub">CLICK ✎ TO REBIND</span>
        </div>
        <div class="mfd-grid" id="ph-cam-grid"></div>
      </div>
    </div>
  `;

  async function refreshGallery() {
    const res = await fetch("/api/photo/gallery").then((r) => r.json()).catch(() => ({ shots: [] }));
    const gal = container.querySelector("#ph-gallery");
    if (!gal) return;
    const shots = res.shots || [];
    gal.innerHTML = shots.length
      ? shots
          .map(
            (s) => `
          <a href="${escHtml(s.url)}" target="_blank" rel="noopener noreferrer" title="${escHtml(s.filename)} (${escHtml(s.size_mb)} MB)"
             style="display:block; border:1px solid var(--panel-border); border-radius:6px; overflow:hidden; background:#050a12; text-decoration:none;">
            <img src="${escHtml(s.url)}" alt="${escHtml(s.filename)}" style="width:100%; height:76px; object-fit:cover; display:block;" loading="lazy" />
            <div class="mono muted" style="font-size:0.65rem; padding:3px 5px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escHtml(s.size_mb)} MB • ${escHtml(s.time)}</div>
          </a>`
          )
          .join("")
      : `<div class="muted" style="grid-column:1/-1; font-size:0.8rem;">No screenshots yet — click Capture Lossless PNG or press PrtSc in-game!</div>`;
  }

  container.querySelector("#ph-btn-capture").addEventListener("click", async () => {
    api.toast("Capturing lossless PNG...");
    const res = await fetch("/api/photo/capture", { method: "POST" }).then((r) => r.json());
    api.toast(res.message || res.error || "Captured");
    refreshGallery();
  });

  container.querySelector("#ph-refresh-gal").addEventListener("click", refreshGallery);

  container.querySelector("#ph-btn-folder").addEventListener("click", async () => {
    const res = await fetch("/api/photo/open-folder", { method: "POST" }).then((r) => r.json());
    api.toast(res.message || res.error || "Opened folder");
  });

  container.querySelector("#ph-btn-browse").addEventListener("click", async () => {
    api.toast("Choose a screenshots folder in the Windows dialog...");
    const res = await fetch("/api/photo/browse-folder", { method: "POST" }).then((r) => r.json());
    if (res.ok && res.folder) {
      container.querySelector("#ph-folder").value = res.folder;
      api.toast(res.message || "Folder updated");
      refreshGallery();
    }
  });

  // Render editable Cinematic Camera & HUD buttons
  let customCamKeys = {};
  try { customCamKeys = JSON.parse(localStorage.getItem("cb_photo_cam_keys") || "{}"); } catch {}
  let camToggleState = {};
  try { camToggleState = JSON.parse(sessionStorage.getItem("cb_photo_cam_on") || "{}"); } catch {}
  const renderCamGrid = () => {
    const g = container.querySelector("#ph-cam-grid");
    if (!g) return;
    g.innerHTML = CAMERA_BUTTONS.map((c, idx) => {
      const k = customCamKeys[idx] || c.keybind;
      const baseSub = customCamKeys[idx] ? k : c.sub;
      const isOn = !!(c.toggle && camToggleState[idx]);
      const cls = c.toggle ? (isOn ? "active" : "") : c.tone;
      const subText = c.toggle ? `${isOn ? "ON" : "OFF"} • ${baseSub}` : baseSub;
      return `
        <div class="mfd-btn ${cls}" data-photo-keybind="${escHtml(k)}" data-cam-idx="${idx}" style="position:relative; padding-right:44px;">
          <button data-edit-cam="${idx}" title="Change keybind for ${escHtml(c.label)}"
            style="position:absolute; top:0; right:0; background:transparent; border:none; color:var(--muted); cursor:pointer; font-size:0.82rem; min-width:44px; min-height:44px; display:inline-flex; align-items:center; justify-content:center; padding:0;">✎</button>
          <span>${escHtml(c.label)}</span>
          <span class="mfd-sub">${escHtml(subText)}</span>
        </div>`;
    }).join("");
  };
  renderCamGrid();

  container.querySelector("#ph-btn-save-cfg").addEventListener("click", async () => {
    const folder = container.querySelector("#ph-folder").value.trim();
    const prefix = container.querySelector("#ph-prefix").value.trim();
    const hotkey = (container.querySelector("#ph-hotkey")?.value || "PRTSC").trim().toUpperCase();
    const watermark_enabled = !!container.querySelector("#ph-wm-on")?.checked;
    const watermark_text = (container.querySelector("#ph-wm-text")?.value || "").trim();
    const res = await fetch("/api/photo/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, prefix, hotkey, watermark_enabled, watermark_text }),
    }).then((r) => r.json());
    api.toast(res.message || "Photo Mode settings saved");
    refreshGallery();
  });

  container.querySelector("#ph-wm-on")?.addEventListener("change", () => {
    container.querySelector("#ph-btn-save-cfg")?.click();
  });

  container._prtscEnabled = false;
  container.querySelector("#ph-btn-prtsc").addEventListener("click", async () => {
    const next = !container._prtscEnabled;
    const res = await fetch("/api/photo/prtsc", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: next }),
    }).then((r) => r.json());
    container._prtscEnabled = !!(res.photo_studio && res.photo_studio.prtsc_enabled);
    api.toast(container._prtscEnabled ? "Global PrtSc Lossless PNG capture ON!" : "Global PrtSc capture OFF");
  });

  container.addEventListener("click", async (e) => {
    const editCam = e.target.closest("[data-edit-cam]");
    if (editCam) {
      e.stopPropagation();
      const idx = Number(editCam.dataset.editCam);
      const item = CAMERA_BUTTONS[idx];
      const cur = customCamKeys[idx] || item?.keybind || "";
      const next = await api.captureKeybindModal({
        title: item?.label || "Camera",
        currentKey: cur,
        defaultKey: item?.keybind || "",
      });
      if (next && next.trim()) {
        customCamKeys[idx] = next.trim().toUpperCase();
        localStorage.setItem("cb_photo_cam_keys", JSON.stringify(customCamKeys));
        renderCamGrid();
        api.toast(`${item?.label} rebound to [${customCamKeys[idx]}]`);
      }
      container.querySelector(`[data-edit-cam="${idx}"]`)?.focus();
      return;
    }

    const camBtn = e.target.closest("[data-photo-keybind]");
    if (!camBtn) return;
    if (api.getSettings().cockpit_lock) {
      api.toast("Cockpit is LOCKED — double-tap 🔒 Locked to unlock");
      return;
    }
    const res = await fetch("/api/action", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action_id: "custom", keybind: camBtn.dataset.photoKeybind }),
    }).then((r) => r.json());
    if (res.ok !== false) {
      const idx = Number(camBtn.dataset.camIdx);
      const item = CAMERA_BUTTONS[idx];
      if (item && item.toggle) {
        const nowOn = !camToggleState[idx];
        camToggleState[idx] = nowOn;
        try { sessionStorage.setItem("cb_photo_cam_on", JSON.stringify(camToggleState)); } catch {}
        camBtn.classList.toggle("active", nowOn);
        const sub = camBtn.querySelector(".mfd-sub");
        if (sub) {
          const baseSub = customCamKeys[idx] ? customCamKeys[idx] : item.sub;
          sub.textContent = `${nowOn ? "ON" : "OFF"} • ${baseSub}`;
        }
      } else {
        camBtn.classList.remove("tap-flash");
        void camBtn.offsetWidth;
        camBtn.classList.add("tap-flash");
        setTimeout(() => camBtn.classList.remove("tap-flash"), 260);
      }
    }
    api.toast(res.message || res.error || "Camera command sent");
  });

  refreshGallery();
}

export function updatePhoto(container, state) {
  const ps = state.photo_studio || {};
  container._prtscEnabled = !!ps.prtsc_enabled;
  if (!container._phSynced && ps.folder) {
    container._phSynced = true;
    const fInp = container.querySelector("#ph-folder");
    const pInp = container.querySelector("#ph-prefix");
    const hkInp = container.querySelector("#ph-hotkey");
    const wmOn = container.querySelector("#ph-wm-on");
    const wmTxt = container.querySelector("#ph-wm-text");
    if (fInp && document.activeElement !== fInp) fInp.value = ps.folder || "";
    if (pInp && document.activeElement !== pInp) pInp.value = ps.prefix || "";
    if (hkInp && document.activeElement !== hkInp) hkInp.value = ps.hotkey || "PRTSC";
    if (wmOn) wmOn.checked = !!ps.watermark_enabled;
    if (wmTxt && document.activeElement !== wmTxt) wmTxt.value = ps.watermark_text || "";
  }
  const prtBtn = container.querySelector("#ph-btn-prtsc");
  if (prtBtn) {
    const hk = ps.hotkey || "PRTSC";
    prtBtn.textContent = ps.prtsc_enabled ? `${hk} HOTKEY: ON` : `${hk} HOTKEY: OFF`;
    prtBtn.className = `btn ${ps.prtsc_enabled ? "btn-danger" : ""}`;
  }
  const lastEl = container.querySelector("#ph-last-info");
  if (lastEl && ps.last_capture) {
    lastEl.textContent = `Last shot: ${ps.last_capture.filename} (${ps.last_capture.width}x${ps.last_capture.height}, ${ps.last_capture.size_mb} MB in ${ps.last_capture.elapsed_ms}ms)`;
  }
}
