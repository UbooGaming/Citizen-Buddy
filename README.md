# Citizen Buddy

A lightweight (`~350 KB`), **zero-EXE**, multi-device live companion dashboard for **Star Citizen** — built to run seamlessly on **PC monitors**, **ultrawide touch displays**, **tablets/iPads**, **phones**, and **Elgato Stream Decks**.

No compiled `.exe` binaries, no SmartScreen warnings, and 100% readable scripts.

---

## Quick Start

### Option A — 1-Line PowerShell Install *(Recommended on Windows 11 — avoids Smart App Control block!)*

Open **PowerShell** (Start → type `PowerShell`) and paste:

```powershell
$d="$HOME\Documents\Citizen Buddy"; $r=Invoke-RestMethod "https://api.github.com/repos/UbooGaming/Citizen-Buddy/releases/latest"; $z="$env:TEMP\cb.zip"; Invoke-WebRequest ($r.assets|?{$_.name -like "*.zip"}|select -First 1).browser_download_url -OutFile $z; Expand-Archive $z "$env:TEMP\cb_ex" -Force; $src=(Get-ChildItem "$env:TEMP\cb_ex" -Directory|select -First 1).FullName; if(-not $src){$src="$env:TEMP\cb_ex"}; New-Item $d -ItemType Directory -Force|Out-Null; Copy-Item "$src\*" $d -Recurse -Force; Remove-Item $z,"$env:TEMP\cb_ex" -Recurse -Force; Start-Process "$d\Start Citizen Buddy.cmd"
```

*(Downloading via PowerShell does not attach the browser Mark of the Web tag, so Windows 11 Smart App Control lets it launch cleanly without turning off any security settings.)*

### Option B — Manual `.zip` Download

1. Download the latest **`Citizen-Buddy-*.zip`** from the [Releases](https://github.com/UbooGaming/Citizen-Buddy/releases) page.
2. **Windows 11 Smart App Control step (2 seconds):** Before unzipping, **right-click the `.zip` → Properties → check ☑ Unblock → Apply → OK**, then unzip it anywhere writable (e.g. `Documents\Citizen Buddy`). *(If you already unzipped it, right-click `Start Citizen Buddy.cmd` and `tools\first_time_setup.cmd` → Properties → ☑ Unblock.)*
3. Double-click **`Start Citizen Buddy.cmd`**.
   - On first run, it automatically sets up a local `.venv` (and offers a 1-click `winget` Python 3.12 install if Python isn't installed yet).
   - Launches cleanly with **no lingering console window** in a dark-themed desktop cockpit window (zero `.exe` and zero `.vbs` files).
4. **Star Citizen Alpha 5.0+**: In Star Citizen, open **`Options → Comms, FOIP & Head Tracking`**, turn **Telemetry ON**, copy your **Telemetry Passphrase**, and paste it into Citizen Buddy's Setup Wizard (or **SETUP → Game Connection**). *(On Alpha 4.x, use the 1-click `USER.cfg` toggle under **SETUP → Game Connection**.)*
5. *(Optional)* Open **SETUP → Tablet & Phone**, click **1-CLICK ALLOW TABLET ACCESS**, and scan the QR code on your iPad, Android tablet, or phone — then tap **Share → Add to Home Screen** for a full-screen wireless touch MFD!

---

## What Makes Citizen Buddy Different

- **Zero-EXE & Ultra-Lightweight**: Pure Python + zero-build Web UI (`~350 KB` zip, no 650 MB downloads, no unsigned `.exe`s).
- **Wireless Tablet & Phone PWA**: Run the full interactive cockpit on any tablet or phone on your home Wi-Fi with 1-click Firewall setup and QR pairing.
- **Elgato Stream Deck Auto-Switcher**: Built-in Stream Deck plugin builder (`SETUP → Stream Deck`) that automatically switches your physical Stream Deck between **In Ship**, **On Foot**, and **Ground Vehicle** profiles as you enter or exit seats.
- **Live `SERVER` Health Tab**: Optional local Windows OCR reader for Star Citizen's top-right `r_DisplayInfo` — graphs live **Server FPS (SFPS)** and **Ping (ms)** sparklines, **Players (Area / Shard)**, **Packet Loss**, **Bandwidth**, **Client FPS**, **RAM**, **Renderer**, and **Universe Time** (never saves or uploads screenshots).
- **Auto-Location Mining Command Center**:
  - **4.10.3 Ore & Location Suite** with **Auto-Follow Telemetry Location** (automatically updates as you travel between Stanton, Pyro, and Nyx moons, belts, and Lagrange points).
  - Live **Windows OCR Rock Scanner + Chime**, **Aaron's Halo** Band 5 drop calculator, **Rock Break Physics Solver**, persistent **Refinery Order Timers**, and a 1-click **Transparent In-Game Overlay** (`Alt+M` / `Ctrl+Shift+H`).
  - Automatic signed/encrypted `.cbdata` patch updates.
- **Flight HUD & Interactive MFD Controls**: Radial speed/SCM gauge, scrolling heading compass, holographic ship + 4 curved shield arcs, Master Caution annunciator lamps, segmented LED fuel/power bars, **Cockpit Lock** (double-tap to unlock), **Pin Always-On-Top**, and **Pop-Out** windows.
- **Live Kill Feed & Logs**: Dedicated color-coded **Kill Feed** (`YOU KILLED`, `KILLED YOU`, `SHIP Soft Death / Destruction`), `Game.log` event feed, shard region/number, and active contracts.
- **Accessible & Customizable**: 9 original themes including **Color-Blind Safe** palettes (Deuteranopia/Protanopia & Tritanopia) and **High Contrast**, plus Auto / 16:9 / 32:9 / Tablet / Phone layouts and a 1-click **Start silently with Windows** option.

---

*Unofficial fan-made companion app. Not affiliated with or endorsed by Cloud Imperium Games.*
