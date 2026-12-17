# Citizen Buddy — Live Cockpit Dashboard for Star Citizen

A zero-EXE, open, script-launched live cockpit dashboard for **Star Citizen** powered by CIG's native local **gRPC Telemetry & Control API** (`127.0.0.1:2942`) and live `Game.log` tracking.

Works seamlessly on **PC monitors**, **32:9 ultrawide touchscreens** (e.g. Corsair Xeneon Edge), **tablets/iPads**, and **phones** over local Wi-Fi — with zero unsigned `.exe` binaries.

## Quick Start (Zero-EXE)

1. Double-click **`Start Citizen Buddy.vbs`** (no black console window!).
   - On first run, it automatically creates a local `.venv` and installs the lightweight Python packages (`fastapi`, `uvicorn`, `grpcio`).
   - It launches Citizen Buddy in a clean, frameless Edge/Chrome `--app` cockpit window.
2. Open the **SETUP** tab:
   - Your Star Citizen channels (`LIVE`, `PTU`, `HOTFIX`, etc.) are **auto-detected across all drives**.
   - Click **ENABLE TELEMETRY** next to your channel (backs up `USER.cfg` automatically), then restart Star Citizen.
   - Scan the **QR code** (or type the LAN URL) on any tablet or phone on your Wi-Fi to use it as a wireless touch MFD!
3. Whenever Star Citizen isn't running, Citizen Buddy automatically runs in **DEMO** mode so you can test every gauge and button anytime.

## Features

- **Flight HUD**: Velocity, SCM/NAV Master Mode, Altitude, Heading, G-Load, Hydrogen/Quantum Fuel, Boost, 4-quadrant Shields & Hull, Power Triangle presets, Master Warnings, and Quick Cockpit Controls.
- **Interactive MFD Controls**: Touch-friendly ship buttons backed by Star Citizen's native gRPC `TriggerGameActions` (auto-discovers all actions from `ListTriggerableActions` when live), plus **Cockpit Lock** (hold 1s to unlock).
- **On-Foot & Survival**: Health, Heart Rate, Suit Oxygen, Hydration, Hunger, Stamina, Body/Ambient Temperature, Location, Crimestat, and aUEC balance.
- **Mining & Refinery Helper**: RS Signature Keypad (auto-detects Space vs. Surface from telemetry), Rock Break Physics Solver (Prospector/MOLE lasers & gadgets), and persistent Refinery Order countdown timers.
- **Logs & Contracts**: Live `Game.log` event feed (combat, ship losses, contracts, spawns), session uptime, shard ID, K/D stats, and active contract objectives.
- **Multi-Screen & Customizable**: Pop-out any tab into its own window, switch between 5 Manufacturer Themes (Aegis, RSI, Drake, Anvil, Crusader), and pick Auto / 16:9 / 32:9 Ultrawide / Tablet / Compact layouts.
