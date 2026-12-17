/**
 * Friendly, zero-jargon Tablet / Phone Wi-Fi pairing card with live
 * Windows Firewall status and a 1-click Allow Tablet Access button.
 */
export function renderLanConnectCard(lanUrl, firewall) {
  const safeUrl = String(lanUrl || "http://127.0.0.1:8765");
  const encoded = encodeURIComponent(safeUrl);
  const fwAllowed = !!(firewall && firewall.allowed);

  return `
    <div class="col" style="gap:10px;">
      <div class="row" style="align-items:center; justify-content:space-between; gap:14px;">
        <div class="col" style="flex:1; gap:6px;">
          <div class="row" style="gap:8px; align-items:center;">
            <span class="kv-label">Tablet / Phone Wi-Fi Address</span>
            <span class="badge ${fwAllowed ? "badge-live" : "badge-demo"}" id="fw-badge">
              ${fwAllowed ? "FIREWALL READY" : "FIREWALL CHECK NEEDED"}
            </span>
          </div>
          <div class="mono" style="font-size:1.08rem; color:var(--accent); word-break:break-all;">${safeUrl}</div>
          <div class="row" style="gap:6px; margin-top:2px;">
            <button class="btn btn-sm" id="btn-copy-lan">COPY ADDRESS</button>
            <button class="btn btn-sm ${fwAllowed ? "" : "btn-ok"}" id="btn-allow-fw">
              ${fwAllowed ? "RE-CHECK FIREWALL" : "1-CLICK ALLOW TABLET ACCESS"}
            </button>
          </div>
        </div>
        <div style="background:#fff; padding:6px; border-radius:8px; width:112px; height:112px; display:flex; align-items:center; justify-content:center; flex-shrink:0;">
          <img
            src="https://api.qrserver.com/v1/create-qr-code/?size=100x100&data=${encoded}"
            alt="Scan with Tablet or Phone"
            width="100"
            height="100"
            style="display:block;"
            onerror="this.parentElement.innerHTML='<span style=&quot;color:#111;font-size:11px;text-align:center;font-family:monospace;&quot;>OFFLINE<br>TYPE URL</span>'"
          />
        </div>
      </div>

      <div class="grid-3" style="gap:6px;">
        <div class="list-item" style="padding:7px 9px;">
          <div class="kv-label">1. Same Wi-Fi</div>
          <div class="muted" style="font-size:0.74rem;">Connect your tablet or phone to the same home Wi-Fi as this PC.</div>
        </div>
        <div class="list-item" style="padding:7px 9px;">
          <div class="kv-label">2. Scan QR Code</div>
          <div class="muted" style="font-size:0.74rem;">Point your camera at the QR code above and tap the link.</div>
        </div>
        <div class="list-item" style="padding:7px 9px; border-left-color:var(--ok);">
          <div class="kv-label">3. Full-Screen App</div>
          <div class="muted" style="font-size:0.74rem;">Tap <strong>Share → Add to Home Screen</strong> for a full-screen MFD!</div>
        </div>
      </div>
    </div>
  `;
}
