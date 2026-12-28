# Citizen Buddy — Antigravity Workspace Rules

These rules apply to every task in this repository.

## 1. Stack & Architecture
- **Backend:** Python FastAPI + `uvicorn` (`server/main.py`, `server/storage.py`, `server/voice_listener.py`, `server/astro.py`, `server/uex.py`, `server/alert_overlay.py`, `server/mining_overlay_bridge.py`).
- **Frontend:** Plain ES modules (`app/index.html`, `app/js/app.js`, `app/js/modules/*.js`, `app/css/style.css`). **No bundler, no Node build step, no unsigned desktop EXE installers** (target PC runs Windows Smart App Control).
- **Persistence:** JSON files under `data/`. Every new user-configurable setting MUST be added to `DEFAULT_SETTINGS` in `server/storage.py` so it survives server restarts.

## 2. Hard Safety & Legal Guardrails
- **Zero EAC risk:** Never inject DLLs, hook DirectX, read game memory, or modify Star Citizen files. Stay strictly read-only (`Game.log`, clipboard `/showlocation`, screenshots + Windows OCR, public APIs like UEX, and local user-run extractors).
- **No copied third-party data:** Never copy proprietary JSON databases, 3D models, or assets from other Star Citizen companion apps (such as Spooner Systems). Only use original data, public APIs, or user-extracted game data.
- **XSS safety:** Always HTML-escape any external or user-derived string (UEX trade data, `Game.log` text, contract titles, share codes, search/hunt chips) before rendering with `innerHTML`.

## 3. UI & Accessibility Standards (Carpal-Tunnel Friendly)
- **Low-effort controls:** Favor hands-free voice commands, one-tap actions, and keyboard shortcuts (`Ctrl+K` palette) over multi-step typing.
- **Touch targets:** Keep interactive buttons and rail/deck controls at least `44x44px` with clear active states.
- **Cockpit Shell layout:** Preserve the single-row top bar, 90px desktop left rail, collapsible right Quick Bar, tablet 60px bottom bar + `MORE` sheet, and StarDeck `CONTROLS` tab. Keep floating popovers (`#more-menu-popover`, dropdowns) using `position: fixed` or outside `overflow-x: auto` containers so they never clip.
- **Respect Cockpit Lock:** Guard destructive or accidental-tap controls when Cockpit Lock is active.

## 4. Common Pitfalls to Avoid
- **Exact matching over substrings:** Use exact tokens or word boundaries when matching keybinds (`N` vs `Enter`, `button1` vs `button10`), celestial body names (`Ita`), and blueprint names.
- **Global key listeners:** Always scope tab-specific key listeners (such as `PRESS TO FIND` or keybind capture) to when that tab is `.active` so they never swallow keys on other tabs.
- **Live updates:** When backend WebSocket/poll state changes, ensure active modules re-render cleanly without losing focused inputs or dropping the first command after page load.
- **No silent stubs:** If a UI card or parser exists (e.g., OCR capture, alert banners), wire the actual trigger/loop end-to-end and verify it fires.

## 5. Collaboration Workflow (`NEXT_TASKS.md`)
- Citizen Buddy's companion reviewer (Grok Bot) writes prioritized fix lists and feature specs into `NEXT_TASKS.md` at the repo root.
- When the user says **"do `NEXT_TASKS.md`"** (or similar):
  1. Read `NEXT_TASKS.md` and work through unchecked `[ ]` items in priority order.
  2. Mark completed items `[x]` with a brief note of what changed.
  3. Run `python -m py_compile server/*.py` (and verify no JS syntax errors) before finishing.
  4. Summarize what was completed and any blockers or follow-ups left.