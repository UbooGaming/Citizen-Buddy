/**
 * Citizen Buddy — Keybind Mapper & Safe Backup Manager
 * 1. Visual Interactive ANSI Keyboard Map (modifiers, categories, conflicts, free keys)
 * 2. Visual Joystick / HOTAS / HOSAS Button Layout (stick model picker + live Gamepad API press highlight)
 * 3. Searchable actionmaps.xml Editor + Automatic Timestamped Backups + Channel Copy + XML Import/Export
 */

const CATEGORIES = [
  { id: "all", label: "ALL", color: "#58b4ff" },
  { id: "flight", label: "FLIGHT", color: "#39d98a" },
  { id: "weapons", label: "WEAPONS", color: "#ff5c77" },
  { id: "power", label: "POWER / SHLD", color: "#ffb020" },
  { id: "turret", label: "TURRET", color: "#c084fc" },
  { id: "mining", label: "MINING", color: "#22d3ee" },
  { id: "onfoot", label: "ON FOOT", color: "#60a5fa" },
  { id: "camera", label: "CAMERA / HUD", color: "#f472b6" },
];

const CAT_COLOR = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.color]));

const MODIFIERS = [
  { id: "", label: "BASE" },
  { id: "lalt", label: "L-ALT" },
  { id: "ralt", label: "R-ALT" },
  { id: "lshift", label: "L-SHIFT" },
  { id: "lctrl", label: "L-CTRL" },
];

// Full ANSI Keyboard Rows: { k: normalized token, l: label, w: width units (1 = standard key) }
const KB_MAIN_ROWS = [
  [
    { k: "esc", l: "ESC", w: 1.1 }, { spacer: 0.5 },
    { k: "f1", l: "F1" }, { k: "f2", l: "F2" }, { k: "f3", l: "F3" }, { k: "f4", l: "F4" }, { spacer: 0.4 },
    { k: "f5", l: "F5" }, { k: "f6", l: "F6" }, { k: "f7", l: "F7" }, { k: "f8", l: "F8" }, { spacer: 0.4 },
    { k: "f9", l: "F9" }, { k: "f10", l: "F10" }, { k: "f11", l: "F11" }, { k: "f12", l: "F12" },
  ],
  [
    { k: "`", l: "`" }, { k: "1", l: "1" }, { k: "2", l: "2" }, { k: "3", l: "3" }, { k: "4", l: "4" },
    { k: "5", l: "5" }, { k: "6", l: "6" }, { k: "7", l: "7" }, { k: "8", l: "8" }, { k: "9", l: "9" },
    { k: "0", l: "0" }, { k: "-", l: "-" }, { k: "=", l: "=" }, { k: "backspace", l: "BKSP", w: 2.0 },
  ],
  [
    { k: "tab", l: "TAB", w: 1.5 }, { k: "q", l: "Q" }, { k: "w", l: "W" }, { k: "e", l: "E" }, { k: "r", l: "R" },
    { k: "t", l: "T" }, { k: "y", l: "Y" }, { k: "u", l: "U" }, { k: "i", l: "I" }, { k: "o", l: "O" },
    { k: "p", l: "P" }, { k: "[", l: "[" }, { k: "]", l: "]" }, { k: "\\", l: "\\", w: 1.5 },
  ],
  [
    { k: "capslock", l: "CAPS", w: 1.75 }, { k: "a", l: "A" }, { k: "s", l: "S" }, { k: "d", l: "D" }, { k: "f", l: "F" },
    { k: "g", l: "G" }, { k: "h", l: "H" }, { k: "j", l: "J" }, { k: "k", l: "K" }, { k: "l", l: "L" },
    { k: ";", l: ";" }, { k: "'", l: "'" }, { k: "enter", l: "ENTER", w: 2.25 },
  ],
  [
    { k: "lshift", l: "L-SHIFT", w: 2.25 }, { k: "z", l: "Z" }, { k: "x", l: "X" }, { k: "c", l: "C" }, { k: "v", l: "V" },
    { k: "b", l: "B" }, { k: "n", l: "N" }, { k: "m", l: "M" }, { k: ",", l: "," }, { k: ".", l: "." },
    { k: "/", l: "/" }, { k: "rshift", l: "R-SHIFT", w: 2.75 },
  ],
  [
    { k: "lctrl", l: "L-CTRL", w: 1.3 }, { spacer: 1.1 }, { k: "lalt", l: "L-ALT", w: 1.3 },
    { k: "space", l: "SPACE", w: 6.2 },
    { k: "ralt", l: "R-ALT", w: 1.3 }, { spacer: 1.1 }, { k: "rctrl", l: "R-CTRL", w: 1.3 },
  ],
];

const KB_NAV_ROWS = [
  [{ k: "prtsc", l: "PRTSC" }, { k: "scrolllock", l: "SCRLK" }, { k: "pause", l: "PAUSE" }],
  [{ k: "insert", l: "INS" }, { k: "home", l: "HOME" }, { k: "pgup", l: "PGUP" }],
  [{ k: "delete", l: "DEL" }, { k: "end", l: "END" }, { k: "pgdn", l: "PGDN" }],
  [{ spacer: 1 }, { spacer: 1 }, { spacer: 1 }],
  [{ spacer: 1 }, { k: "up", l: "▲" }, { spacer: 1 }],
  [{ k: "left", l: "◄" }, { k: "down", l: "▼" }, { k: "right", l: "►" }],
];

const KB_NUM_ROWS = [
  [{ k: "numlock", l: "NUM" }, { k: "num/", l: "/" }, { k: "num*", l: "*" }, { k: "num-", l: "-" }],
  [{ k: "num7", l: "7" }, { k: "num8", l: "8" }, { k: "num9", l: "9" }, { k: "num+", l: "+" }],
  [{ k: "num4", l: "4" }, { k: "num5", l: "5" }, { k: "num6", l: "6" }, { spacer: 1 }],
  [{ k: "num1", l: "1" }, { k: "num2", l: "2" }, { k: "num3", l: "3" }, { k: "enter", l: "ENT" }],
  [{ k: "num0", l: "0", w: 2 }, { k: "period", l: "." }, { spacer: 1 }],
];

// Popular Star Citizen Joystick / HOTAS / HOSAS Visual Presets
// Each control has: { id: SC suffix after jsN_ (e.g. 'button1', 'hat1_up', 'x'), label, zone: 'left'|'right'|'base'|'axes', gpBtn?: number }
const STICK_PRESETS = {
  vkb_nxt_evo: {
    name: "VKB Gladiator NXT EVO / Omni-Throttle",
    subtitle: "Dual-Stage Trigger • 3× 4-Way Hats • Mini-Stick • Rapid Fire • Base Encoders",
    controls: [
      { id: "button1", label: "Trigger Stage 1", zone: "left", gpBtn: 0 },
      { id: "button2", label: "Trigger Stage 2", zone: "left", gpBtn: 1 },
      { id: "button3", label: "Red Thumb (A2)", zone: "left", gpBtn: 2 },
      { id: "button4", label: "Pinky Button (B1)", zone: "left", gpBtn: 3 },
      { id: "button5", label: "Index Side (C1)", zone: "left", gpBtn: 4 },
      { id: "button21", label: "Rapid Trigger Pull", zone: "left", gpBtn: 20 },
      { id: "button22", label: "Rapid Trigger Push", zone: "left", gpBtn: 21 },
      { id: "hat1_up", label: "POV / A1 Up", zone: "right" },
      { id: "hat1_down", label: "POV / A1 Down", zone: "right" },
      { id: "hat1_left", label: "POV / A1 Left", zone: "right" },
      { id: "hat1_right", label: "POV / A1 Right", zone: "right" },
      { id: "button6", label: "A3 Hat Up", zone: "right", gpBtn: 5 },
      { id: "button7", label: "A3 Hat Right", zone: "right", gpBtn: 6 },
      { id: "button8", label: "A3 Hat Down", zone: "right", gpBtn: 7 },
      { id: "button9", label: "A3 Hat Left", zone: "right", gpBtn: 8 },
      { id: "button10", label: "A3 Hat Press", zone: "right", gpBtn: 9 },
      { id: "button11", label: "A4 Hat Up", zone: "right", gpBtn: 10 },
      { id: "button12", label: "A4 Hat Right", zone: "right", gpBtn: 11 },
      { id: "button13", label: "A4 Hat Down", zone: "right", gpBtn: 12 },
      { id: "button14", label: "A4 Hat Left", zone: "right", gpBtn: 13 },
      { id: "button15", label: "A4 Hat Press", zone: "right", gpBtn: 14 },
      { id: "button16", label: "Thumb C1 Up", zone: "base", gpBtn: 15 },
      { id: "button17", label: "Thumb C1 Right", zone: "base", gpBtn: 16 },
      { id: "button18", label: "Thumb C1 Down", zone: "base", gpBtn: 17 },
      { id: "button19", label: "Thumb C1 Left", zone: "base", gpBtn: 18 },
      { id: "button20", label: "Thumb C1 Press", zone: "base", gpBtn: 19 },
      { id: "button23", label: "Base F1", zone: "base", gpBtn: 22 },
      { id: "button24", label: "Base F2", zone: "base", gpBtn: 23 },
      { id: "button25", label: "Base F3", zone: "base", gpBtn: 24 },
      { id: "button26", label: "Encoder 1 Up", zone: "base", gpBtn: 25 },
      { id: "button27", label: "Encoder 1 Down", zone: "base", gpBtn: 26 },
      { id: "button28", label: "Switch Up", zone: "base", gpBtn: 27 },
      { id: "button29", label: "Switch Down", zone: "base", gpBtn: 28 },
      { id: "x", label: "Axis X (Left/Right)", zone: "axes" },
      { id: "y", label: "Axis Y (Fwd/Back)", zone: "axes" },
      { id: "rotz", label: "Axis Twist (Z-Rot)", zone: "axes" },
      { id: "slider1", label: "Base Throttle Wheel", zone: "axes" },
    ],
  },
  t16000m: {
    name: "Thrustmaster T.16000M FCS",
    subtitle: "Trigger • 3 Top Buttons • 8-Way Hat • 12 Base Buttons • Twist & Slider",
    controls: [
      { id: "button1", label: "Main Trigger", zone: "left", gpBtn: 0 },
      { id: "button2", label: "Top Center", zone: "left", gpBtn: 1 },
      { id: "button3", label: "Top Left", zone: "left", gpBtn: 2 },
      { id: "button4", label: "Top Right", zone: "left", gpBtn: 3 },
      { id: "hat1_up", label: "Hat Up", zone: "right" },
      { id: "hat1_down", label: "Hat Down", zone: "right" },
      { id: "hat1_left", label: "Hat Left", zone: "right" },
      { id: "hat1_right", label: "Hat Right", zone: "right" },
      { id: "button5", label: "Base L-Top 1", zone: "base", gpBtn: 4 },
      { id: "button6", label: "Base L-Top 2", zone: "base", gpBtn: 5 },
      { id: "button7", label: "Base L-Top 3", zone: "base", gpBtn: 6 },
      { id: "button8", label: "Base L-Bot 1", zone: "base", gpBtn: 7 },
      { id: "button9", label: "Base L-Bot 2", zone: "base", gpBtn: 8 },
      { id: "button10", label: "Base L-Bot 3", zone: "base", gpBtn: 9 },
      { id: "button11", label: "Base R-Top 1", zone: "base", gpBtn: 10 },
      { id: "button12", label: "Base R-Top 2", zone: "base", gpBtn: 11 },
      { id: "button13", label: "Base R-Top 3", zone: "base", gpBtn: 12 },
      { id: "button14", label: "Base R-Bot 1", zone: "base", gpBtn: 13 },
      { id: "button15", label: "Base R-Bot 2", zone: "base", gpBtn: 14 },
      { id: "button16", label: "Base R-Bot 3", zone: "base", gpBtn: 15 },
      { id: "x", label: "Axis X (Roll/Strafe)", zone: "axes" },
      { id: "y", label: "Axis Y (Pitch/Fwd)", zone: "axes" },
      { id: "rotz", label: "Axis Twist (Yaw/Up)", zone: "axes" },
      { id: "slider1", label: "Base Throttle Slider", zone: "axes" },
    ],
  },
  virpil_alpha: {
    name: "VIRPIL Constellation ALPHA / Prime",
    subtitle: "Flip Trigger • Dual-Stage • Scroll Wheel • 4× Hats • Analog Thumbstick • Brake Lever",
    controls: [
      { id: "button1", label: "Flip Trigger Down", zone: "left", gpBtn: 0 },
      { id: "button2", label: "Main Trigger Stage 1", zone: "left", gpBtn: 1 },
      { id: "button3", label: "Main Trigger Stage 2", zone: "left", gpBtn: 2 },
      { id: "button4", label: "Index Button", zone: "left", gpBtn: 3 },
      { id: "button5", label: "Red Top Button", zone: "left", gpBtn: 4 },
      { id: "button6", label: "Pinky Button", zone: "left", gpBtn: 5 },
      { id: "button29", label: "Brake Lever Button", zone: "left", gpBtn: 28 },
      { id: "button7", label: "Scroll Push", zone: "right", gpBtn: 6 },
      { id: "button8", label: "Scroll Up", zone: "right", gpBtn: 7 },
      { id: "button9", label: "Scroll Down", zone: "right", gpBtn: 8 },
      { id: "button10", label: "Top-L Hat Up", zone: "right", gpBtn: 9 },
      { id: "button11", label: "Top-L Hat Right", zone: "right", gpBtn: 10 },
      { id: "button12", label: "Top-L Hat Down", zone: "right", gpBtn: 11 },
      { id: "button13", label: "Top-L Hat Left", zone: "right", gpBtn: 12 },
      { id: "button14", label: "Top-L Hat Push", zone: "right", gpBtn: 13 },
      { id: "button15", label: "Top-R Hat Up", zone: "right", gpBtn: 14 },
      { id: "button16", label: "Top-R Hat Right", zone: "right", gpBtn: 15 },
      { id: "button17", label: "Top-R Hat Down", zone: "right", gpBtn: 16 },
      { id: "button18", label: "Top-R Hat Left", zone: "right", gpBtn: 17 },
      { id: "button19", label: "Top-R Hat Push", zone: "right", gpBtn: 18 },
      { id: "button20", label: "Center Hat Up", zone: "base", gpBtn: 19 },
      { id: "button21", label: "Center Hat Right", zone: "base", gpBtn: 20 },
      { id: "button22", label: "Center Hat Down", zone: "base", gpBtn: 21 },
      { id: "button23", label: "Center Hat Left", zone: "base", gpBtn: 22 },
      { id: "button24", label: "Center Hat Push", zone: "base", gpBtn: 23 },
      { id: "button25", label: "Thumb Hat Up", zone: "base", gpBtn: 24 },
      { id: "button26", label: "Thumb Hat Down", zone: "base", gpBtn: 25 },
      { id: "button27", label: "Thumb Hat Push", zone: "base", gpBtn: 26 },
      { id: "button28", label: "Mini-Stick Press", zone: "base", gpBtn: 27 },
      { id: "x", label: "Axis X", zone: "axes" },
      { id: "y", label: "Axis Y", zone: "axes" },
      { id: "rotz", label: "Axis Twist (Z-Rot)", zone: "axes" },
      { id: "z", label: "Analog Brake Lever", zone: "axes" },
    ],
  },
  logitech_x56: {
    name: "Logitech / Saitek X56 & X52 HOTAS",
    subtitle: "Trigger • Pickle • Pinky • Mini-Stick • 3× Hats • Throttle Toggles",
    controls: [
      { id: "button1", label: "Main Trigger", zone: "left", gpBtn: 0 },
      { id: "button2", label: "Button A (Top)", zone: "left", gpBtn: 1 },
      { id: "button3", label: "Button B (Side)", zone: "left", gpBtn: 2 },
      { id: "button4", label: "Button C (Thumb)", zone: "left", gpBtn: 3 },
      { id: "button5", label: "Button D (Pinky)", zone: "left", gpBtn: 4 },
      { id: "button6", label: "Pinky Paddle", zone: "left", gpBtn: 5 },
      { id: "hat1_up", label: "POV Hat Up", zone: "right" },
      { id: "hat1_down", label: "POV Hat Down", zone: "right" },
      { id: "hat1_left", label: "POV Hat Left", zone: "right" },
      { id: "hat1_right", label: "POV Hat Right", zone: "right" },
      { id: "button7", label: "H1 Up", zone: "right", gpBtn: 6 },
      { id: "button8", label: "H1 Right", zone: "right", gpBtn: 7 },
      { id: "button9", label: "H1 Down", zone: "right", gpBtn: 8 },
      { id: "button10", label: "H1 Left", zone: "right", gpBtn: 9 },
      { id: "button11", label: "H2 Up", zone: "base", gpBtn: 10 },
      { id: "button12", label: "H2 Right", zone: "base", gpBtn: 11 },
      { id: "button13", label: "H2 Down", zone: "base", gpBtn: 12 },
      { id: "button14", label: "H2 Left", zone: "base", gpBtn: 13 },
      { id: "button15", label: "Mini-Stick Push", zone: "base", gpBtn: 14 },
      { id: "button16", label: "Throttle E", zone: "base", gpBtn: 15 },
      { id: "button17", label: "Throttle F", zone: "base", gpBtn: 16 },
      { id: "button18", label: "Throttle G", zone: "base", gpBtn: 17 },
      { id: "button19", label: "Throttle I", zone: "base", gpBtn: 18 },
      { id: "button20", label: "Toggle SW1", zone: "base", gpBtn: 19 },
      { id: "x", label: "Axis X", zone: "axes" },
      { id: "y", label: "Axis Y", zone: "axes" },
      { id: "rotz", label: "Axis Twist", zone: "axes" },
      { id: "z", label: "Throttle Axis", zone: "axes" },
    ],
  },
  warthog: {
    name: "Thrustmaster Warthog / Sol-R",
    subtitle: "Dual-Stage Trigger • Weapon Release • CMS/TMS/DMS Hats • Trim • Pinky Paddle",
    controls: [
      { id: "button1", label: "Trigger Stage 1", zone: "left", gpBtn: 0 },
      { id: "button6", label: "Trigger Stage 2", zone: "left", gpBtn: 5 },
      { id: "button2", label: "Weapon Release", zone: "left", gpBtn: 1 },
      { id: "button3", label: "NWS / Pinky Button", zone: "left", gpBtn: 2 },
      { id: "button4", label: "Paddle Lever", zone: "left", gpBtn: 3 },
      { id: "button5", label: "Master Mode Button", zone: "left", gpBtn: 4 },
      { id: "hat1_up", label: "Trim Hat Up", zone: "right" },
      { id: "hat1_down", label: "Trim Hat Down", zone: "right" },
      { id: "hat1_left", label: "Trim Hat Left", zone: "right" },
      { id: "hat1_right", label: "Trim Hat Right", zone: "right" },
      { id: "button7", label: "TMS Up", zone: "right", gpBtn: 6 },
      { id: "button8", label: "TMS Right", zone: "right", gpBtn: 7 },
      { id: "button9", label: "TMS Down", zone: "right", gpBtn: 8 },
      { id: "button10", label: "TMS Left", zone: "right", gpBtn: 9 },
      { id: "button11", label: "DMS Up", zone: "base", gpBtn: 10 },
      { id: "button12", label: "DMS Right", zone: "base", gpBtn: 11 },
      { id: "button13", label: "DMS Down", zone: "base", gpBtn: 12 },
      { id: "button14", label: "DMS Left", zone: "base", gpBtn: 13 },
      { id: "button15", label: "CMS Up", zone: "base", gpBtn: 14 },
      { id: "button16", label: "CMS Right", zone: "base", gpBtn: 15 },
      { id: "button17", label: "CMS Down", zone: "base", gpBtn: 16 },
      { id: "button18", label: "CMS Left", zone: "base", gpBtn: 17 },
      { id: "button19", label: "CMS Push", zone: "base", gpBtn: 18 },
      { id: "x", label: "Axis X (Roll)", zone: "axes" },
      { id: "y", label: "Axis Y (Pitch)", zone: "axes" },
    ],
  },
  generic: {
    name: "Generic HOSAS / HOTAS (All 32 Buttons + Hats)",
    subtitle: "Universal layout compatible with any USB Flight Stick, Throttle, or Button Box",
    controls: [
      ...Array.from({ length: 8 }, (_, i) => ({ id: `button${i + 1}`, label: `Button ${i + 1}`, zone: "left", gpBtn: i })),
      { id: "hat1_up", label: "Hat 1 Up", zone: "right" },
      { id: "hat1_down", label: "Hat 1 Down", zone: "right" },
      { id: "hat1_left", label: "Hat 1 Left", zone: "right" },
      { id: "hat1_right", label: "Hat 1 Right", zone: "right" },
      ...Array.from({ length: 8 }, (_, i) => ({ id: `button${i + 9}`, label: `Button ${i + 9}`, zone: "right", gpBtn: i + 8 })),
      ...Array.from({ length: 16 }, (_, i) => ({ id: `button${i + 17}`, label: `Button ${i + 17}`, zone: "base", gpBtn: i + 16 })),
      { id: "x", label: "Axis X", zone: "axes" },
      { id: "y", label: "Axis Y", zone: "axes" },
      { id: "z", label: "Axis Z", zone: "axes" },
      { id: "rotx", label: "Rot X", zone: "axes" },
      { id: "roty", label: "Rot Y", zone: "axes" },
      { id: "rotz", label: "Rot Z (Twist)", zone: "axes" },
      { id: "slider1", label: "Slider 1", zone: "axes" },
    ],
  },
};

function guessPresetFromName(name) {
  const n = (name || "").toLowerCase();
  if (n.includes("vkb") || n.includes("gladiator") || n.includes("nxt") || n.includes("gunfighter")) return "vkb_nxt_evo";
  if (n.includes("16000") || n.includes("t.16000")) return "t16000m";
  if (n.includes("virpil") || n.includes("vpc") || n.includes("alpha")) return "virpil_alpha";
  if (n.includes("x56") || n.includes("x52") || n.includes("saitek") || n.includes("logitech")) return "logitech_x56";
  if (n.includes("warthog") || n.includes("sol-r") || n.includes("thrustmaster")) return "warthog";
  return "generic";
}

function escHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function splitKbBind(norm) {
  const raw = (norm || "").trim().toLowerCase();
  if (!raw) return { mod: "", key: "" };
  const parts = raw.split("+").map((p) => p.trim()).filter(Boolean);
  if (parts.length === 1) return { mod: "", key: parts[0] };
  const mod = parts[0];
  const key = parts[parts.length - 1];
  return { mod, key };
}

const heldRightMods = new Set();

function browserEventToNorm(e) {
  const code = e.code || "";
  const key = (e.key || "").toLowerCase();
  if (["ControlLeft", "ControlRight", "ShiftLeft", "ShiftRight", "AltLeft", "AltRight", "MetaLeft", "MetaRight"].includes(code)) {
    return null; // wait for non-modifier key
  }
  let base = "";
  if (code.startsWith("Key")) base = code.slice(3).toLowerCase();
  else if (code.startsWith("Digit")) base = code.slice(5);
  else if (code.startsWith("Numpad")) {
    const sub = code.slice(6);
    base = {
      Multiply: "num*", Subtract: "num-", Add: "num+", Divide: "num/", Enter: "enter", Decimal: "period",
    }[sub] || `num${sub}`;
  } else if (/^F\d{1,2}$/.test(code)) base = code.toLowerCase();
  else {
    base = {
      Space: "space", Escape: "esc", Tab: "tab", Backspace: "backspace", Enter: "enter",
      Minus: "-", Equal: "=", BracketLeft: "[", BracketRight: "]", Backslash: "\\",
      Semicolon: ";", Quote: "'", Backquote: "`", Comma: ",", Period: ".", Slash: "/",
      ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right",
      Insert: "insert", Delete: "delete", Home: "home", End: "end", PageUp: "pgup", PageDown: "pgdn",
      PrintScreen: "prtsc",
    }[code] || key;
  }
  if (!base) return null;
  let mod = "";
  if ((e.getModifierState && e.getModifierState("AltGraph")) || (e.altKey && heldRightMods.has("AltRight"))) mod = "ralt";
  else if (e.altKey) mod = "lalt";
  else if (e.ctrlKey && heldRightMods.has("ControlRight")) mod = "rctrl";
  else if (e.ctrlKey) mod = "lctrl";
  else if (e.shiftKey && heldRightMods.has("ShiftRight")) mod = "rshift";
  else if (e.shiftKey) mod = "lshift";
  return mod ? `${mod}+${base}` : base;
}

let containerEl = null;
let ctxRef = null;
let loaded = false;
let currentChannel = "LIVE";
let channelsList = [];
let detectedDevices = [];
let actionsData = [];
let backupsList = [];
let noticeText = "";

// Pending unsaved edits: key = `${map}|${action}|${device}` -> { map, action, device, value }
let pendingChanges = new Map();

// UI state
let subView = "keyboard"; // "keyboard" | "joysticks" | "table" | "cockpit"
let cheatMode = "flight";
let cheatAutoFollow = true;
let driftPadIdx = 0;
let knownPadsSig = "";
const _stickActivity = new Map();
let lastAxisSample = { x: 0, y: 0, z: 0, twist: 0, throttle: 0 };
let driftWarn = "";
let activeMod = "";
let activeCat = "all";
let showFreeKeys = false;
let conflictsOnly = false;
let selectedKey = null;
let searchText = "";
let customOnly = false;

// Joystick UI state — slot A (Left) & slot B (Right) can map to any SC instance (js1..js4)
let stickSlots = {
  left: { dev: localStorage.getItem("cb_stick_dev_left") || "js1", preset: localStorage.getItem("cb_stick_preset_left") || "vkb_nxt_evo" },
  right: { dev: localStorage.getItem("cb_stick_dev_right") || "js2", preset: localStorage.getItem("cb_stick_preset_right") || "vkb_nxt_evo" },
};
let stickHandView = "dual"; // "dual" | "left" | "right"
let selectedStickCtrl = null; // { dev: 'js1', ctrlId: 'button1', label: '...' }
let liveGamepadRaf = null;
let livePressedKeys = new Set(); // e.g. 'js1_button1'
let captureTarget = null; // { map, action, device, label }
let findMode = false; // T2-E: Read-only PRESS TO FIND listener
let findTokenExact = ""; // Exact token from PRESS TO FIND (prevents N matching Enter or button1 matching button10)

function getEffectiveValue(act, device) {
  const key = `${act.map}|${act.action}|${device}`;
  if (pendingChanges.has(key)) return pendingChanges.get(key).value;
  return act[device] || "";
}

function stageChange(map, action, device, value) {
  const key = `${map}|${action}|${device}`;
  pendingChanges.set(key, { map, action, device, value });
  renderAll();
}

async function fetchChannelData(channel) {
  try {
    const url = channel ? `/api/keybinds/load?channel=${encodeURIComponent(channel)}` : "/api/keybinds/load";
    const r = await fetch(url);
    const data = await r.json();
    if (!data.ok) {
      ctxRef?.toast(data.error || "Failed to load keybinds");
      return;
    }
    loaded = true;
    currentChannel = data.channel || "LIVE";
    channelsList = data.channels || [];
    detectedDevices = data.devices || [];
    actionsData = data.actions || [];
    backupsList = data.backups || [];
    noticeText = data.notice || "";
    pendingChanges.clear();

    // Auto-pick real physical sticks (e.g. VKB OT L on js2 + VKB R on js3) on first load
    const realJs = detectedDevices.filter((d) => /^js[1-4]$/.test(d.prefix) && !/virtual|joystick \d+/i.test(d.name));
    if (realJs.length >= 1 && !localStorage.getItem("cb_stick_dev_left")) {
      const leftStick = realJs.find((d) => /\b(l|left|ot l|throttle)\b/i.test(d.name)) || realJs[0];
      stickSlots.left.dev = leftStick.prefix;
      if (!localStorage.getItem("cb_stick_preset_left")) {
        stickSlots.left.preset = guessPresetFromName(leftStick.name);
      }
    }
    if (realJs.length >= 2 && !localStorage.getItem("cb_stick_dev_right")) {
      const rightStick = realJs.find((d) => d.prefix !== stickSlots.left.dev && /\b(r|right)\b/i.test(d.name))
        || realJs.find((d) => d.prefix !== stickSlots.left.dev)
        || realJs[1];
      stickSlots.right.dev = rightStick.prefix;
      if (!localStorage.getItem("cb_stick_preset_right")) {
        stickSlots.right.preset = guessPresetFromName(rightStick.name);
      }
    }
    renderAll();
  } catch (err) {
    ctxRef?.toast(`Keybind load error: ${err.message}`);
  }
}

async function savePendingChanges() {
  if (!pendingChanges.size) {
    ctxRef?.toast("No unsaved keybind changes.");
    return;
  }
  const hasChannelBackup = backupsList.some((b) => (b.channel || "").toUpperCase() === currentChannel.toUpperCase());
  const warnMsg = hasChannelBackup
    ? `Save ${pendingChanges.size} keybind change(s) to Star Citizen (${currentChannel})?\n\nCitizen Buddy will also save an automatic safety backup before writing.`
    : `⚠ WARNING: You haven't created a manual backup for ${currentChannel} yet!\n\nCitizen Buddy will automatically save a timestamped backup before writing your ${pendingChanges.size} change(s) to actionmaps.xml.\n\nProceed and save to Star Citizen (${currentChannel})?`;
  if (!confirm(warnMsg)) return;

  const changes = Array.from(pendingChanges.values());
  const r = await fetch("/api/keybinds/save", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ channel: currentChannel, changes }),
  });
  const res = await r.json();
  ctxRef?.toast(res.message || res.error || "Saved");
  if (res.ok) {
    await fetchChannelData(currentChannel);
  }
}

function buildKeyIndex() {
  // Maps base key token (under current activeMod + activeCat filter) -> list of actions
  const byKey = new Map();
  for (const act of actionsData) {
    if (activeCat !== "all" && act.category !== activeCat) continue;
    const val = getEffectiveValue(act, "kb");
    if (!val) continue;
    const { mod, key } = splitKbBind(val);
    if (mod !== activeMod) continue;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(act);
  }
  return byKey;
}

function renderKeycap(spec, byKey) {
  if (spec.spacer) {
    return `<div class="kb-spacer" style="flex:${spec.spacer};"></div>`;
  }
  const binds = byKey.get(spec.k) || [];
  const isConflict = binds.length > 1;
  const isFree = binds.length === 0;
  const isSelected = selectedKey === spec.k;
  const primary = binds[0];
  const color = primary ? (CAT_COLOR[primary.category] || "#58b4ff") : "";

  let cls = "kb-key";
  if (binds.length) cls += " bound";
  if (isConflict) cls += " conflict";
  if (showFreeKeys && isFree) cls += " free-hi";
  if (conflictsOnly && !isConflict) cls += " dimmed";
  if (isSelected) cls += " selected";

  const style = [
    spec.w ? `flex:${spec.w};` : "flex:1;",
    primary ? `--key-cat:${color};` : "",
  ].join("");

  const snippet = primary ? primary.label.replace(/Toggle|Mode|Preset:|Shields → /gi, "").trim().slice(0, 11) : "";
  return `
    <button class="${cls}" data-kb-key="${escHtml(spec.k)}" style="${style}" title="${escHtml(binds.map((b) => `${b.label} (${b.category})`).join(" • ") || "Unbound")}">
      <span class="kb-key-lbl">${escHtml(spec.l)}</span>
      ${snippet ? `<span class="kb-key-act">${escHtml(snippet)}</span>` : ""}
      ${isConflict ? `<span class="kb-key-badge">${binds.length}</span>` : ""}
    </button>
  `;
}

function renderKeyboardView() {
  const byKey = buildKeyIndex();
  const totalBound = Array.from(byKey.values()).reduce((a, b) => a + b.length, 0);
  const conflictKeys = Array.from(byKey.values()).filter((list) => list.length > 1).length;

  const renderRows = (rows) =>
    rows.map((r) => `<div class="kb-row">${r.map((k) => renderKeycap(k, byKey)).join("")}</div>`).join("");

  // Selected key inspector
  let inspectorHtml = `
    <div class="kb-inspector-empty muted">
      Click any key on the keyboard above to inspect its Star Citizen binds, rebind it, or assign a free key.
    </div>
  `;
  if (selectedKey) {
    const comboLabel = activeMod ? `${activeMod.toUpperCase()} + ${selectedKey.toUpperCase()}` : selectedKey.toUpperCase();
    const binds = byKey.get(selectedKey) || [];
    const unboundOpts = actionsData
      .filter((a) => !getEffectiveValue(a, "kb") || activeCat === "all" || a.category === activeCat)
      .slice(0, 120)
      .map((a) => `<option value="${escHtml(a.map)}|${escHtml(a.action)}">[${a.category.toUpperCase()}] ${escHtml(a.label)}</option>`)
      .join("");

    inspectorHtml = `
      <div class="kb-inspector">
        <div class="row" style="justify-content:space-between; align-items:center; margin-bottom:8px;">
          <div class="row" style="gap:8px; align-items:center;">
            <span class="kb-combo-pill">${escHtml(comboLabel)}</span>
            <span class="muted" style="font-size:0.78rem;">${binds.length} action(s) bound on this layer</span>
          </div>
          <div class="row" style="gap:6px;">
            <select class="select" id="kb-assign-select" style="max-width:260px; font-size:0.78rem;">
              <option value="">+ Assign an action to ${escHtml(comboLabel)}...</option>
              ${unboundOpts}
            </select>
            <button class="btn btn-ok btn-sm" id="kb-assign-btn">ASSIGN</button>
          </div>
        </div>
        ${
          binds.length
            ? `<div class="kb-bind-cards">${binds
                .map(
                  (b) => `
                <div class="list-item" style="border-left:3px solid ${CAT_COLOR[b.category] || "#58b4ff"}; padding:8px 10px;">
                  <div class="row" style="justify-content:space-between; align-items:center; gap:8px;">
                    <div>
                      <strong style="font-size:0.84rem;">${escHtml(b.label)}</strong>
                      <div class="muted mono" style="font-size:0.7rem;">${escHtml(b.map)} → ${escHtml(b.action)}</div>
                    </div>
                    <div class="row" style="gap:5px;">
                      <button class="btn btn-sm" data-rebind-map="${escHtml(b.map)}" data-rebind-act="${escHtml(b.action)}" data-rebind-dev="kb" data-rebind-lbl="${escHtml(b.label)}">✎ REBIND</button>
                      <button class="mini-btn" data-clear-map="${escHtml(b.map)}" data-clear-act="${escHtml(b.action)}" data-clear-dev="kb" title="Unbind this key">✕ CLEAR</button>
                    </div>
                  </div>
                </div>`
                )
                .join("")}</div>`
            : `<div class="muted" style="font-size:0.8rem; padding:6px 0;">✨ This key is <strong>FREE</strong> on the ${activeMod ? activeMod.toUpperCase() : "BASE"} layer! Pick an action above to bind it.</div>`
        }
      </div>
    `;
  }

  return `
    <div class="panel" style="margin-bottom:12px;">
      <div class="kb-toolbar">
        <div class="row" style="gap:5px; flex-wrap:wrap; align-items:center;">
          <span class="kv-label" style="margin-right:4px;">MODIFIER:</span>
          ${MODIFIERS.map((m) => `<button class="mini-btn ${activeMod === m.id ? "active" : ""}" data-kb-mod="${m.id}">${m.label}</button>`).join("")}
        </div>
        <div class="row" style="gap:5px; flex-wrap:wrap; align-items:center;">
          <span class="kv-label" style="margin-right:4px;">CATEGORY:</span>
          ${CATEGORIES.map((c) => `<button class="mini-btn ${activeCat === c.id ? "active" : ""}" data-kb-cat="${c.id}" style="${activeCat === c.id ? `border-color:${c.color}; color:${c.color};` : ""}">${c.label}</button>`).join("")}
        </div>
        <div class="row" style="gap:6px; align-items:center;">
          <button class="mini-btn ${showFreeKeys ? "active" : ""}" id="kb-toggle-free">✨ Free Keys</button>
          <button class="mini-btn ${conflictsOnly ? "active" : ""}" id="kb-toggle-conflicts">⚠ Conflicts (${conflictKeys})</button>
          <span class="muted mono" style="font-size:0.74rem;">${totalBound} binds</span>
        </div>
      </div>

      <div class="kb-board-wrap">
        <div class="kb-block-main">${renderRows(KB_MAIN_ROWS)}</div>
        <div class="kb-block-nav">${renderRows(KB_NAV_ROWS)}</div>
        <div class="kb-block-num">${renderRows(KB_NUM_ROWS)}</div>
      </div>

      <div class="kb-legend">
        ${CATEGORIES.filter((c) => c.id !== "all")
          .map((c) => `<span class="kb-leg-item"><i style="background:${c.color};"></i>${c.label}</span>`)
          .join("")}
        <span class="kb-leg-item"><i style="background:#ff4d6d;"></i>CONFLICT (2+ binds)</span>
      </div>
    </div>

    <div class="panel">
      <div class="panel-header"><span class="panel-title">KEY INSPECTOR</span></div>
      ${inspectorHtml}
    </div>
  `;
}

function buildStickIndex(devPrefix) {
  const map = new Map();
  for (const act of actionsData) {
    const raw = (getEffectiveValue(act, devPrefix) || "").toLowerCase();
    if (!raw) continue;
    const suffix = raw.startsWith(`${devPrefix}_`) ? raw.slice(devPrefix.length + 1) : raw;
    if (!suffix.trim()) continue;
    if (!map.has(suffix)) map.set(suffix, []);
    map.get(suffix).push(act);
  }
  return map;
}

function renderSingleStickCard(slotKey, title) {
  const slot = stickSlots[slotKey];
  const devPrefix = slot.dev || "js1";
  const presetId = slot.preset || "vkb_nxt_evo";
  const preset = STICK_PRESETS[presetId] || STICK_PRESETS.generic;
  const detected = detectedDevices.find((d) => d.prefix === devPrefix);
  const byCtrl = buildStickIndex(devPrefix);

  const devOptions = ["js1", "js2", "js3", "js4", "gp1"].map((p) => {
    const found = detectedDevices.find((d) => d.prefix === p);
    const lbl = found ? `${p.toUpperCase()} — ${found.name}` : `${p.toUpperCase()}`;
    return `<option value="${p}" ${p === devPrefix ? "selected" : ""}>${escHtml(lbl)}</option>`;
  }).join("");

  const renderZone = (zoneName, zoneTitle) => {
    const ctrls = preset.controls.filter((c) => c.zone === zoneName);
    if (!ctrls.length) return "";
    return `
      <div class="stick-zone">
        <div class="kv-label" style="margin-bottom:5px;">${zoneTitle}</div>
        <div class="stick-ctrl-list">
          ${ctrls
            .map((c) => {
              const binds = byCtrl.get(c.id) || [];
              const first = binds[0];
              const fullId = `${devPrefix}_${c.id}`;
              const isSel = selectedStickCtrl && selectedStickCtrl.dev === devPrefix && selectedStickCtrl.ctrlId === c.id;
              const isLive = livePressedKeys.has(fullId);
              const catCol = first ? (CAT_COLOR[first.category] || "#58b4ff") : "";
              return `
                <button class="stick-node ${first ? "bound" : ""} ${isSel ? "selected" : ""} ${isLive ? "live-pressed" : ""}"
                        data-stick-dev="${devPrefix}" data-stick-ctrl="${escHtml(c.id)}" data-stick-lbl="${escHtml(c.label)}"
                        style="${catCol ? `--key-cat:${catCol};` : ""}">
                  <span class="stick-node-id">${escHtml(c.label)}</span>
                  <span class="stick-node-bind">${first ? escHtml(first.label) + (binds.length > 1 ? ` (+${binds.length - 1})` : "") : "— Free —"}</span>
                </button>
              `;
            })
            .join("")}
        </div>
      </div>
    `;
  };

  return `
    <div class="panel stick-card">
      <div class="panel-header" style="flex-wrap:wrap; gap:8px;">
        <div>
          <span class="panel-title">${escHtml(title)}</span>
          <div class="muted" style="font-size:0.72rem; margin-top:2px;">
            ${detected ? `Detected in SC XML: <strong>${escHtml(detected.name)}</strong>` : "Pick your SC joystick slot &amp; model"}
          </div>
        </div>
        <div class="row" style="gap:6px; flex-wrap:wrap;">
          <select class="select stick-dev-sel" data-slot-key="${slotKey}" style="max-width:210px; font-size:0.74rem;" title="Which Star Citizen joystick instance (js1-js4)">
            ${devOptions}
          </select>
          <select class="select stick-preset-sel" data-slot-key="${slotKey}" style="max-width:220px; font-size:0.74rem;" title="Visual stick layout model">
            ${Object.entries(STICK_PRESETS)
              .map(([id, p]) => `<option value="${id}" ${id === presetId ? "selected" : ""}>${escHtml(p.name)}</option>`)
              .join("")}
          </select>
        </div>
      </div>

      <div class="stick-visual-grid">
        <div class="stick-col">${renderZone("left", "TRIGGER & GRIP")}</div>
        <div class="stick-center-svg">
          <svg viewBox="0 0 180 260" class="stick-svg" aria-hidden="true">
            <defs>
              <linearGradient id="stkBody-${devPrefix}" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="rgba(57,217,138,0.22)"/>
                <stop offset="100%" stop-color="rgba(16,28,44,0.85)"/>
              </linearGradient>
            </defs>
            <!-- Grip silhouette -->
            <path d="M68,26 C68,14 112,14 112,26 L122,74 C126,95 114,116 112,144 L118,186 L62,186 L68,144 C66,116 54,95 58,74 Z"
                  fill="url(#stkBody-${devPrefix})" stroke="var(--accent)" stroke-width="2"/>
            <!-- Head Hat Circles -->
            <circle cx="90" cy="46" r="14" fill="rgba(10,18,30,0.85)" stroke="var(--accent)" stroke-width="1.6"/>
            <circle cx="90" cy="46" r="4" fill="var(--accent)"/>
            <circle cx="72" cy="76" r="8" fill="rgba(10,18,30,0.85)" stroke="#58b4ff" stroke-width="1.3"/>
            <circle cx="108" cy="76" r="8" fill="rgba(10,18,30,0.85)" stroke="#ffb020" stroke-width="1.3"/>
            <!-- Trigger -->
            <path d="M62,62 L46,72 L52,88 L64,82" fill="none" stroke="#ff5c77" stroke-width="2.5" stroke-linecap="round"/>
            <!-- Base Plate -->
            <rect x="28" y="188" width="124" height="54" rx="10" fill="rgba(12,22,36,0.9)" stroke="var(--border)" stroke-width="2"/>
            <circle cx="52" cy="215" r="7" fill="rgba(88,180,255,0.2)" stroke="#58b4ff"/>
            <circle cx="90" cy="215" r="7" fill="rgba(88,180,255,0.2)" stroke="#58b4ff"/>
            <circle cx="128" cy="215" r="7" fill="rgba(88,180,255,0.2)" stroke="#58b4ff"/>
            <text x="90" y="254" text-anchor="middle" fill="var(--text-dim)" font-size="11" font-family="monospace">${devPrefix.toUpperCase()} • ${byCtrl.size} BOUND</text>
          </svg>
          <div class="muted" style="font-size:0.7rem; text-align:center; margin-top:4px;">
            Press any button on your physical stick to light it up live!
          </div>
        </div>
        <div class="stick-col">${renderZone("right", "HATS & TOP HEAD")}</div>
      </div>

      <div class="stick-bottom-zones">
        ${renderZone("base", "THUMB / BASE BUTTONS")}
        ${renderZone("axes", "AXES & SLIDERS")}
      </div>
    </div>
  `;
}

function renderJoysticksView() {
  const pads = (navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean) : []);
  let inspector = `<div class="muted" style="font-size:0.8rem;">Click any button, hat, or axis on JS1 or JS2 to inspect or assign a Star Citizen action.</div>`;

  if (selectedStickCtrl) {
    const { dev, ctrlId, label } = selectedStickCtrl;
    const fullToken = `${dev}_${ctrlId}`;
    const byCtrl = buildStickIndex(dev);
    const binds = byCtrl.get(ctrlId) || [];
    const actionOpts = actionsData
      .map((a) => `<option value="${escHtml(a.map)}|${escHtml(a.action)}">[${a.category.toUpperCase()}] ${escHtml(a.label)}</option>`)
      .join("");

    inspector = `
      <div class="row" style="justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
        <div class="row" style="gap:8px; align-items:center;">
          <span class="kb-combo-pill">${escHtml(dev.toUpperCase())} • ${escHtml(label)}</span>
          <span class="mono muted" style="font-size:0.74rem;">SC XML: ${escHtml(fullToken)}</span>
        </div>
        <div class="row" style="gap:6px;">
          <select class="select" id="stick-assign-select" style="max-width:270px; font-size:0.78rem;">
            <option value="">+ Bind a Star Citizen action here...</option>
            ${actionOpts}
          </select>
          <button class="btn btn-ok btn-sm" id="stick-assign-btn">ASSIGN TO ${escHtml(dev.toUpperCase())}</button>
        </div>
      </div>
      ${
        binds.length
          ? `<div class="kb-bind-cards">${binds
              .map(
                (b) => `
              <div class="list-item" style="border-left:3px solid ${CAT_COLOR[b.category] || "#58b4ff"}; padding:8px 10px;">
                <div class="row" style="justify-content:space-between; align-items:center;">
                  <div>
                    <strong>${escHtml(b.label)}</strong>
                    <div class="muted mono" style="font-size:0.7rem;">${escHtml(b.map)} → ${escHtml(b.action)}</div>
                  </div>
                  <button class="mini-btn" data-clear-map="${escHtml(b.map)}" data-clear-act="${escHtml(b.action)}" data-clear-dev="${dev}">✕ UNBIND</button>
                </div>
              </div>`
              )
              .join("")}</div>`
          : `<div class="muted" style="font-size:0.8rem;">This stick input is currently unbound. Pick an action above to map it!</div>`
      }
    `;
  }

  return `
    <div class="panel" style="margin-bottom:12px;">
      <div class="row" style="justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
        <div class="row" style="gap:6px; align-items:center;">
          <span class="kv-label">LAYOUT VIEW:</span>
          <button class="mini-btn ${stickHandView === "dual" ? "active" : ""}" data-stick-view="dual">🕹🕹 Dual Stick (HOSAS)</button>
          <button class="mini-btn ${stickHandView === "left" ? "active" : ""}" data-stick-view="left">🕹 Left Stick (${stickSlots.left.dev.toUpperCase()})</button>
          <button class="mini-btn ${stickHandView === "right" ? "active" : ""}" data-stick-view="right">🕹 Right Stick (${stickSlots.right.dev.toUpperCase()})</button>
        </div>
        <div class="muted" style="font-size:0.76rem;">
          USB Live Monitor: ${
            pads.length
              ? `<span style="color:var(--ok);">● ${pads.length} stick(s) active</span> (${escHtml(pads.map((p) => p.id.slice(0, 24)).join(", "))})`
              : "Move or press a button on your USB stick to activate live highlighting"
          }
        </div>
      </div>
    </div>

    <div class="${stickHandView === "dual" ? "stick-dual-wrap" : ""}" style="margin-bottom:12px;">
      ${stickHandView !== "right" ? renderSingleStickCard("left", `LEFT STICK (${stickSlots.left.dev.toUpperCase()})`) : ""}
      ${stickHandView !== "left" ? renderSingleStickCard("right", `RIGHT STICK (${stickSlots.right.dev.toUpperCase()})`) : ""}
    </div>

    <div class="panel">
      <div class="panel-header"><span class="panel-title">STICK BUTTON INSPECTOR</span></div>
      ${inspector}
    </div>
  `;
}

function renderTableAndBackupsView() {
  const leftDev = stickSlots.left.dev || "js1";
  const rightDev = stickSlots.right.dev || "js2";
  const hasGamepad = actionsData.some((a) => Boolean(getEffectiveValue(a, "gp1")));
  const q = searchText.trim().toLowerCase();
  const exactTok = findTokenExact.trim().toLowerCase();
  const filtered = actionsData.filter((a) => {
    if (activeCat !== "all" && a.category !== activeCat) return false;
    if (customOnly && !a.kb_is_custom && !a[leftDev] && !a[rightDev] && !a.gp1) return false;
    if (exactTok) {
      const kbVal = (getEffectiveValue(a, "kb") || "").trim().toLowerCase();
      const jsMatch = exactTok.match(/^(js[1-4])_(.+)$/);
      if (jsMatch) {
        const [, dev, suf] = jsMatch;
        const val = (getEffectiveValue(a, dev) || "").trim().toLowerCase();
        return val === exactTok || val === suf;
      }
      if (exactTok.startsWith("mo1_")) {
        const suf = exactTok.slice(4);
        const moVal = (getEffectiveValue(a, "mouse") || getEffectiveValue(a, "mo1") || kbVal).trim().toLowerCase();
        return moVal === exactTok || moVal === suf;
      }
      return kbVal === exactTok;
    }
    if (q) {
      const hay = `${a.label} ${a.action} ${a.map} ${getEffectiveValue(a, "kb")} ${getEffectiveValue(a, leftDev)} ${getEffectiveValue(a, rightDev)} ${getEffectiveValue(a, "gp1")}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const channelOptsSrc = channelsList.map((c, idx) => `<option value="${escHtml(c.channel)}" ${idx === 0 ? "selected" : ""}>${escHtml(c.channel)}</option>`).join("");
  const channelOptsDst = channelsList.map((c, idx) => `<option value="${escHtml(c.channel)}" ${idx === 1 ? "selected" : ""}>${escHtml(c.channel)}</option>`).join("");
  const cleanStickVal = (val, dev) => (val || "").replace(new RegExp(`^${dev}_`, "i"), "").trim();

  return `
    <div class="kb-split-grid">
      <!-- Left: Searchable Actionmaps Table -->
      <div class="panel">
        <div class="panel-header" style="flex-wrap:wrap; gap:8px;">
          <span class="panel-title">ALL STAR CITIZEN BINDS (${filtered.length})</span>
          <div class="row" style="gap:6px; flex-wrap:wrap;">
            <input class="input" id="kb-search-input" placeholder="Search action, key, or js1..." value="${escHtml(searchText)}" style="width:210px; padding:5px 9px; font-size:0.8rem;" />
            <button class="mini-btn ${customOnly ? "active" : ""}" id="kb-custom-only">Custom Only</button>
          </div>
        </div>
        <div class="row" style="gap:4px; flex-wrap:wrap; margin-bottom:8px;">
          ${CATEGORIES.map((c) => `<button class="mini-btn ${activeCat === c.id ? "active" : ""}" data-kb-cat="${c.id}">${c.label}</button>`).join("")}
        </div>
        <div class="kb-table-scroll">
          <table class="kb-table">
            <thead>
              <tr>
                <th>ACTION</th>
                <th>KEYBOARD</th>
                <th>${leftDev.toUpperCase()}</th>
                <th>${rightDev.toUpperCase()}</th>
                ${hasGamepad ? `<th>GAMEPAD (GP1)</th>` : ""}
              </tr>
            </thead>
            <tbody>
              ${filtered
                .slice(0, 200)
                .map((a) => {
                  const kb = (getEffectiveValue(a, "kb") || "").trim();
                  const sLeft = cleanStickVal(getEffectiveValue(a, leftDev), leftDev);
                  const sRight = cleanStickVal(getEffectiveValue(a, rightDev), rightDev);
                  const gpVal = cleanStickVal(getEffectiveValue(a, "gp1"), "gp1");
                  const catCol = CAT_COLOR[a.category] || "#58b4ff";
                  return `
                    <tr>
                      <td>
                        <div style="display:flex; align-items:center; gap:6px;">
                          <span style="width:7px; height:7px; border-radius:50%; background:${catCol}; flex-shrink:0;"></span>
                          <div>
                            <div style="font-weight:600; font-size:0.8rem;">${escHtml(a.label)}</div>
                            <div class="muted mono" style="font-size:0.66rem;">${escHtml(a.action)}</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <button class="mini-btn mono" data-rebind-map="${escHtml(a.map)}" data-rebind-act="${escHtml(a.action)}" data-rebind-dev="kb" data-rebind-lbl="${escHtml(a.label)}">
                          ${kb ? escHtml(kb.toUpperCase()) : "<span class='muted'>—</span>"}
                        </button>
                      </td>
                      <td>
                        <button class="mini-btn mono" data-rebind-map="${escHtml(a.map)}" data-rebind-act="${escHtml(a.action)}" data-rebind-dev="${leftDev}" data-rebind-lbl="${escHtml(a.label)}">
                          ${sLeft ? escHtml(sLeft) : "<span class='muted'>—</span>"}
                        </button>
                      </td>
                      <td>
                        <button class="mini-btn mono" data-rebind-map="${escHtml(a.map)}" data-rebind-act="${escHtml(a.action)}" data-rebind-dev="${rightDev}" data-rebind-lbl="${escHtml(a.label)}">
                          ${sRight ? escHtml(sRight) : "<span class='muted'>—</span>"}
                        </button>
                      </td>
                      ${
                        hasGamepad
                          ? `<td>
                              <button class="mini-btn mono" data-rebind-map="${escHtml(a.map)}" data-rebind-act="${escHtml(a.action)}" data-rebind-dev="gp1" data-rebind-lbl="${escHtml(a.label)}">
                                ${gpVal ? escHtml(gpVal) : "<span class='muted'>—</span>"}
                              </button>
                            </td>`
                          : ""
                      }
                    </tr>
                  `;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      </div>

      <!-- Right: Safe Backup Vault & Channel Copy -->
      <div class="col" style="gap:12px;">
        <div class="panel">
          <div class="panel-header">
            <span class="panel-title">🛡 SAFE BACKUP VAULT</span>
            <button class="mini-btn" id="kb-open-backups">📂 OPEN FOLDER</button>
          </div>
          <p class="muted" style="font-size:0.76rem; margin-bottom:8px;">
            Citizen Buddy <strong>automatically saves a timestamped backup</strong> before every edit, restore, import, or channel copy — your binds can never be lost to a Star Citizen patch!
          </p>
          <div class="row" style="gap:6px; margin-bottom:10px;">
            <input class="input" id="kb-backup-label" placeholder="Optional label (e.g. Before 5.0 Patch)" style="flex:1; font-size:0.8rem;" />
            <button class="btn btn-ok btn-sm" id="kb-create-backup">🛡 BACKUP NOW</button>
          </div>
          <div class="kb-backup-list">
            ${
              backupsList.length
                ? backupsList
                    .map(
                      (b) => `
                  <div class="list-item" style="padding:7px 9px;">
                    <div class="row" style="justify-content:space-between; align-items:center; gap:6px;">
                      <div>
                        <strong style="font-size:0.78rem;">${escHtml(b.channel)}${b.label ? ` — ${escHtml(b.label)}` : ""}</strong>
                        <div class="muted mono" style="font-size:0.68rem;">${escHtml(b.timestamp)} • ${b.rebind_count} binds • ${b.size_kb} KB</div>
                      </div>
                      <div class="row" style="gap:4px;">
                        <button class="btn btn-sm" data-restore-bk="${escHtml(b.filename)}">↩ RESTORE</button>
                        <button class="mini-btn" data-delete-bk="${escHtml(b.filename)}" title="Delete backup">🗑</button>
                      </div>
                    </div>
                  </div>`
                    )
                    .join("")
                : `<div class="muted" style="font-size:0.78rem;">No backups saved yet — click <strong>BACKUP NOW</strong> above!</div>`
            }
          </div>
        </div>

        <div class="panel">
          <div class="panel-header"><span class="panel-title">📦 EXPORT, IMPORT &amp; CHANNEL COPY</span></div>
          <div class="row" style="gap:6px; flex-wrap:wrap; margin-bottom:10px;">
            <button class="btn btn-sm" id="kb-export-xml">⬇ EXPORT .XML</button>
            <button class="btn btn-sm" id="kb-import-xml">⬆ IMPORT .XML</button>
            <input type="file" id="kb-import-file" accept=".xml" class="hidden" />
            <button class="btn btn-sm" id="kb-export-json" title="Read-only export of your current binds as a shareable JSON profile">⬇ EXPORT PROFILE (.JSON)</button>
            <button class="btn btn-sm" id="kb-import-json" title="Stage binds from a JSON profile (backup first, game closed)">⬆ IMPORT PROFILE (.JSON)</button>
            <input type="file" id="kb-import-json-file" accept=".json,application/json" class="hidden" />
          </div>
          ${
            channelsList.length > 1
              ? `
            <div class="kv-label" style="margin-bottom:5px;">COPY BINDS BETWEEN CHANNELS (LIVE ↔ PTU / EPTU)</div>
            <div class="row" style="gap:6px; align-items:center; flex-wrap:wrap;">
              <select class="select" id="kb-copy-src" style="width:105px;">${channelOptsSrc}</select>
              <span class="muted">→</span>
              <select class="select" id="kb-copy-dst" style="width:105px;">${channelOptsDst}</select>
              <button class="btn btn-ok btn-sm" id="kb-copy-go">COPY BINDS</button>
            </div>`
              : `<div class="muted" style="font-size:0.74rem;">Install PTU/EPTU alongside LIVE to copy your keybinds between channels in 1 click.</div>`
          }
        </div>
      </div>
    </div>
  `;
}

function renderCaptureOverlay() {
  if (findMode) {
    return `
      <div class="kb-capture-modal" id="kb-capture-modal">
        <div class="kb-capture-card">
          <span class="badge badge-live">🔍 PRESS TO FIND (READ-ONLY)</span>
          <h3 style="margin:10px 0 4px;">Press Any Key, Mouse Button, or Stick Button</h3>
          <p class="muted" style="font-size:0.82rem; margin-bottom:14px;">
            Press any keyboard key/combo (including R-Ctrl / R-Shift / R-Alt), mouse button, or connected USB joystick button to filter the table to every Star Citizen action bound to it.
            <br/>Nothing will be modified. Press <strong>ESC</strong> to cancel.
          </p>
          <div class="row" style="gap:8px; justify-content:center;">
            <button class="mini-btn" id="kb-find-cancel">CANCEL</button>
          </div>
        </div>
      </div>
    `;
  }
  if (!captureTarget) return "";
  const isKb = captureTarget.device === "kb";
  return `
    <div class="kb-capture-modal" id="kb-capture-modal">
      <div class="kb-capture-card">
        <span class="badge badge-live">${isKb ? "LISTENING FOR KEYBOARD" : `LISTENING FOR ${captureTarget.device.toUpperCase()}`}</span>
        <h3 style="margin:10px 0 4px;">${escHtml(captureTarget.label)}</h3>
        <p class="muted" style="font-size:0.82rem; margin-bottom:12px;">
          ${
            isKb
              ? "Press any key or modifier combo (e.g. RAlt + K, F5, N) — or press ESC to cancel."
              : "Press any button on your connected USB joystick, or type a manual SC stick input below (e.g. button4, hat1_up, rotz)."
          }
        </p>
        ${
          !isKb
            ? `<div class="row" style="gap:6px; justify-content:center; margin-bottom:10px;">
                <input class="input mono" id="kb-manual-stick-in" placeholder="e.g. button4 or hat1_up" style="width:200px;" />
                <button class="btn btn-ok btn-sm" id="kb-manual-stick-ok">SET</button>
              </div>`
            : ""
        }
        <div class="row" style="gap:8px; justify-content:center;">
          <button class="btn btn-sm" id="kb-capture-clear">UNBIND / CLEAR</button>
          <button class="mini-btn" id="kb-capture-cancel">CANCEL</button>
        </div>
      </div>
    </div>
  `;
}

const CHEAT_MODES = [
  { id: "flight", label: "FLIGHT", maps: ["spaceship_movement", "spaceship_general", "spaceship_view"] },
  { id: "mining", label: "MINING", maps: ["spaceship_mining"] },
  { id: "salvage", label: "SALVAGE", maps: ["spaceship_salvage"] },
  { id: "scanning", label: "SCANNING", maps: ["spaceship_scanning", "spaceship_radar"] },
  { id: "turret", label: "TURRET", maps: ["turret_movement", "turret_advanced"] },
  { id: "quantum", label: "QUANTUM", maps: ["spaceship_quantum"] },
  { id: "onfoot", label: "ON-FOOT", maps: ["player", "player_choice"] },
];

function modeFromState(state) {
  const t = state?.telemetry || {};
  const op = Number(t.operator_mode || 0);
  const qt = t.ship?.quantum_travel?.state;
  if (t.context_mode === "onfoot") return "onfoot";
  if (t.context_mode === "turret" || op === 4) return "turret";
  if (op === 7) return "mining";
  if (op === 11) return "salvage";
  if (qt && qt !== "OFF" && qt !== "IDLE") return "quantum";
  return "flight";
}

function renderCockpitToolsView() {
  const mode = CHEAT_MODES.find((m) => m.id === cheatMode) || CHEAT_MODES[0];
  const rows = actionsData.filter((a) => {
    const map = String(a.map || "");
    const hasStick = ["js1", "js2", "js3", "js4", "gp1"].some((d) => a[d]);
    if (!hasStick) return false;
    return mode.maps.some((m) => map === m || map.startsWith(m));
  }).slice(0, 40);
  return `
    <div class="panel">
      <div class="panel-head">
        <span class="panel-title">Mode-Aware Stick Cheat-Sheet</span>
        <label class="row" style="gap:6px; cursor:pointer;">
          <input type="checkbox" id="kb-cheat-auto" ${cheatAutoFollow ? "checked" : ""} />
          <span>AUTO-FOLLOW MODE</span>
        </label>
      </div>
      <div class="chip-bar">
        ${CHEAT_MODES.map((m) => `<button class="mini-btn ${cheatMode === m.id ? "active" : ""}" data-cheat-mode="${m.id}">${m.label}</button>`).join("")}
      </div>
      <div class="scroll-list" style="max-height:240px;">
        ${rows.length ? rows.map((a) => {
          const stick = ["js1", "js2", "js3", "js4", "gp1"].map((d) => a[d] ? `${d.toUpperCase()} ${escHtml(a[d])}` : "").filter(Boolean).join(" • ");
          return `<div class="list-item"><strong>${escHtml(a.label || a.action)}</strong><div class="mono muted" style="font-size:0.74rem;">${stick || "—"}</div></div>`;
        }).join("") : `<div class="nav-empty">No stick binds found for ${escHtml(mode.label)}. Open ALL BINDS or reload actionmaps.xml.</div>`}
      </div>
    </div>
    <div class="panel">
      <div class="panel-head" style="flex-wrap:wrap; gap:8px;">
        <span class="panel-title">Axis Health &amp; Drift Monitor</span>
        <div class="row" style="gap:8px; align-items:center;">
          <select class="select" id="kb-drift-pad" style="max-width:260px; font-size:0.76rem;" title="Select joystick / throttle to monitor">
            ${(() => {
              const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean) : [];
              if (!pads.length) return `<option value="0">Stick 1 (Connect USB stick)</option>`;
              return pads.map((p, i) => `<option value="${i}" ${i === driftPadIdx ? "selected" : ""}>JS${i + 1}: ${escHtml((p.id || `Controller ${i + 1}`).slice(0, 32))}</option>`).join("");
            })()}
          </select>
          <span class="badge ${driftWarn ? "badge-off" : "badge-live"}" id="kb-drift-badge">${driftWarn ? "DRIFT" : "LIVE"}</span>
        </div>
      </div>
      <div class="section-note">Live Gamepad API axes at ~60 Hz. Deadzone is configurable in SETUP. Drift warnings check centering axes (X, Y, Z, Twist) and ignore non-centering throttles.</div>
      ${["X", "Y", "Z", "TWIST", "THROTTLE (non-centering)"].map((lbl, i) => `
        <div class="kb-axis-row">
          <span class="kv-label">${lbl}</span>
          <div class="kb-axis-track"><div class="kb-axis-fill" id="kb-axis-${i}"></div><div class="kb-axis-dead" id="kb-dead-${i}"></div></div>
          <span class="mono" id="kb-axis-val-${i}">0.00</span>
        </div>`).join("")}
      <div class="warning-strip ${driftWarn ? "" : "hidden"}" id="kb-drift-warn" style="position:static; transform:none;">${escHtml(driftWarn || "")}</div>
    </div>
  `;
}

function renderAll() {
  if (!containerEl) return;
  const chOpts = channelsList.length
    ? channelsList.map((c) => `<option value="${escHtml(c.channel)}" ${c.channel === currentChannel ? "selected" : ""}>${escHtml(c.channel)}</option>`).join("")
    : `<option value="${escHtml(currentChannel)}">${escHtml(currentChannel)}</option>`;

  let bodyHtml = "";
  if (subView === "keyboard") bodyHtml = renderKeyboardView();
  else if (subView === "joysticks") bodyHtml = renderJoysticksView();
  else if (subView === "cockpit") bodyHtml = renderCockpitToolsView();
  else bodyHtml = renderTableAndBackupsView();

  containerEl.innerHTML = `
    <div class="kb-shell">
      <div class="panel kb-top-header">
        <div class="kb-top-row">
          <div class="row" style="gap:8px; align-items:center; flex-wrap:wrap;">
            <span class="panel-title">⌨ KEYBIND MAPPER &amp; BACKUPS</span>
            <select class="select" id="kb-channel-sel" style="width:110px; font-size:0.78rem;">${chOpts}</select>
            <button class="mini-btn" id="kb-reload-btn" title="Reload from Star Citizen actionmaps.xml">🔄 RELOAD</button>
            <button class="btn btn-sm" id="kb-press-find-btn" title="Read-only: press any key or joystick button to see every action bound to it">🔍 PRESS TO FIND</button>
          </div>
          <div class="row" style="gap:6px; align-items:center;">
            <button class="btn btn-sm" id="kb-quick-backup" title="Create instant timestamped backup of actionmaps.xml">🛡 BACKUP NOW</button>
            <button class="btn btn-sm ${pendingChanges.size ? "btn-ok" : ""}" id="kb-save-btn" ${pendingChanges.size ? "" : "disabled"}>
              💾 ${pendingChanges.size ? `SAVE ${pendingChanges.size} CHANGE${pendingChanges.size > 1 ? "S" : ""}` : "SAVED"}
            </button>
          </div>
        </div>
        <div class="kb-subtab-bar">
          <button class="btn btn-sm ${subView === "keyboard" ? "btn-ok" : ""}" data-kb-sub="keyboard">⌨ KEYBOARD MAP</button>
          <button class="btn btn-sm ${subView === "joysticks" ? "btn-ok" : ""}" data-kb-sub="joysticks">🕹 JOYSTICKS / HOSAS</button>
          <button class="btn btn-sm ${subView === "table" ? "btn-ok" : ""}" data-kb-sub="table">📋 ALL BINDS &amp; BACKUPS (${backupsList.length})</button>
          <button class="btn btn-sm ${subView === "cockpit" ? "btn-ok" : ""}" data-kb-sub="cockpit">CHEAT-SHEET &amp; DRIFT</button>
        </div>
      </div>

      ${
        !backupsList.some((b) => (b.channel || "").toUpperCase() === currentChannel.toUpperCase())
          ? `<div class="panel" style="padding:10px 14px; border-color:var(--warn); background:rgba(245, 158, 11, 0.12);">
              <div class="row" style="justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
                <div style="font-size:0.82rem;">
                  <strong style="color:var(--warn);">⚠ BACK UP YOUR KEYBINDS FIRST!</strong>
                  <span style="margin-left:6px;">You don't have a saved backup for <strong>${escHtml(currentChannel)}</strong> yet. Create a clean baseline backup before making any changes to your Star Citizen binds.</span>
                </div>
                <button class="btn btn-ok btn-sm" id="kb-banner-backup">🛡 CREATE BACKUP NOW</button>
              </div>
            </div>`
          : ""
      }

      ${noticeText ? `<div class="list-item contract" style="margin-bottom:10px; padding:8px 12px; font-size:0.8rem;">ℹ ${escHtml(noticeText)}</div>` : ""}

      ${bodyHtml}
      ${renderCaptureOverlay()}
    </div>
  `;

  wireEvents();
}

function wireEvents() {
  if (!containerEl) return;

  containerEl.querySelector("#kb-channel-sel")?.addEventListener("change", (e) => {
    fetchChannelData(e.target.value);
  });
  containerEl.querySelector("#kb-reload-btn")?.addEventListener("click", () => fetchChannelData(currentChannel));
  containerEl.querySelector("#kb-press-find-btn")?.addEventListener("click", () => {
    captureTarget = null;
    findMode = true;
    renderAll();
  });
  containerEl.querySelector("#kb-find-cancel")?.addEventListener("click", () => {
    findMode = false;
    renderAll();
  });
  containerEl.querySelector("#kb-save-btn")?.addEventListener("click", savePendingChanges);
  const doQuickBackup = async () => {
    const r = await fetch("/api/keybinds/backup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel: currentChannel, label: "baseline_backup" }),
    });
    const res = await r.json();
    ctxRef?.toast(res.message || res.error || "Backup done");
    if (res.backups) {
      backupsList = res.backups;
      renderAll();
    }
  };
  containerEl.querySelector("#kb-quick-backup")?.addEventListener("click", doQuickBackup);
  containerEl.querySelector("#kb-banner-backup")?.addEventListener("click", doQuickBackup);

  containerEl.querySelectorAll("[data-kb-sub]").forEach((btn) => {
    btn.addEventListener("click", () => {
      subView = btn.dataset.kbSub;
      renderAll();
    });
  });
  containerEl.querySelectorAll("[data-cheat-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      cheatAutoFollow = false;
      cheatMode = btn.dataset.cheatMode;
      renderAll();
    });
  });
  containerEl.querySelector("#kb-cheat-auto")?.addEventListener("change", (e) => {
    cheatAutoFollow = !!e.target.checked;
  });
  containerEl.querySelector("#kb-drift-pad")?.addEventListener("change", (e) => {
    driftPadIdx = Number(e.target.value) || 0;
    driftWarn = "";
    const warn = containerEl.querySelector("#kb-drift-warn");
    const badge = containerEl.querySelector("#kb-drift-badge");
    if (warn) { warn.textContent = ""; warn.classList.add("hidden"); }
    if (badge) { badge.textContent = "LIVE"; badge.className = "badge badge-live"; }
  });

  // Keyboard view filters
  containerEl.querySelectorAll("[data-kb-mod]").forEach((b) => {
    b.addEventListener("click", () => {
      activeMod = b.dataset.kbMod;
      renderAll();
    });
  });
  containerEl.querySelectorAll("[data-kb-cat]").forEach((b) => {
    b.addEventListener("click", () => {
      activeCat = b.dataset.kbCat;
      renderAll();
    });
  });
  containerEl.querySelector("#kb-toggle-free")?.addEventListener("click", () => {
    showFreeKeys = !showFreeKeys;
    renderAll();
  });
  containerEl.querySelector("#kb-toggle-conflicts")?.addEventListener("click", () => {
    conflictsOnly = !conflictsOnly;
    renderAll();
  });
  containerEl.querySelectorAll("[data-kb-key]").forEach((b) => {
    b.addEventListener("click", () => {
      selectedKey = b.dataset.kbKey;
      renderAll();
    });
  });
  containerEl.querySelector("#kb-assign-btn")?.addEventListener("click", () => {
    const val = containerEl.querySelector("#kb-assign-select")?.value;
    if (!val || !selectedKey) return;
    const [map, action] = val.split("|");
    const combo = activeMod ? `${activeMod}+${selectedKey}` : selectedKey;
    stageChange(map, action, "kb", combo);
    ctxRef?.toast(`Staged ${combo.toUpperCase()} — click SAVE to write to Star Citizen`);
  });

  // Joystick view controls
  containerEl.querySelectorAll("[data-stick-view]").forEach((b) => {
    b.addEventListener("click", () => {
      stickHandView = b.dataset.stickView;
      renderAll();
    });
  });
  containerEl.querySelectorAll(".stick-dev-sel").forEach((sel) => {
    sel.addEventListener("change", () => {
      const sk = sel.dataset.slotKey;
      stickSlots[sk].dev = sel.value;
      localStorage.setItem(`cb_stick_dev_${sk}`, sel.value);
      const found = detectedDevices.find((d) => d.prefix === sel.value);
      if (found) {
        stickSlots[sk].preset = guessPresetFromName(found.name);
        localStorage.setItem(`cb_stick_preset_${sk}`, stickSlots[sk].preset);
      }
      renderAll();
    });
  });
  containerEl.querySelectorAll(".stick-preset-sel").forEach((sel) => {
    sel.addEventListener("change", () => {
      const sk = sel.dataset.slotKey;
      stickSlots[sk].preset = sel.value;
      localStorage.setItem(`cb_stick_preset_${sk}`, sel.value);
      renderAll();
    });
  });
  containerEl.querySelectorAll("[data-stick-ctrl]").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedStickCtrl = {
        dev: btn.dataset.stickDev,
        ctrlId: btn.dataset.stickCtrl,
        label: btn.dataset.stickLbl,
      };
      renderAll();
    });
  });
  containerEl.querySelector("#stick-assign-btn")?.addEventListener("click", () => {
    const val = containerEl.querySelector("#stick-assign-select")?.value;
    if (!val || !selectedStickCtrl) return;
    const [map, action] = val.split("|");
    const token = `${selectedStickCtrl.dev}_${selectedStickCtrl.ctrlId}`;
    stageChange(map, action, selectedStickCtrl.dev, token);
    ctxRef?.toast(`Staged ${token} — click SAVE to write to Star Citizen`);
  });

  // Rebind & Clear buttons (shared across views)
  containerEl.querySelectorAll("[data-rebind-act]").forEach((btn) => {
    btn.addEventListener("click", () => {
      captureTarget = {
        map: btn.dataset.rebindMap,
        action: btn.dataset.rebindAct,
        device: btn.dataset.rebindDev,
        label: btn.dataset.rebindLbl,
      };
      renderAll();
    });
  });
  containerEl.querySelectorAll("[data-clear-act]").forEach((btn) => {
    btn.addEventListener("click", () => {
      stageChange(btn.dataset.clearMap, btn.dataset.clearAct, btn.dataset.clearDev, "");
    });
  });

  // Capture overlay buttons
  containerEl.querySelector("#kb-capture-cancel")?.addEventListener("click", () => {
    captureTarget = null;
    renderAll();
  });
  containerEl.querySelector("#kb-capture-clear")?.addEventListener("click", () => {
    if (!captureTarget) return;
    const t = captureTarget;
    captureTarget = null;
    stageChange(t.map, t.action, t.device, "");
  });
  containerEl.querySelector("#kb-manual-stick-ok")?.addEventListener("click", () => {
    if (!captureTarget) return;
    const v = (containerEl.querySelector("#kb-manual-stick-in")?.value || "").trim().toLowerCase();
    if (!v) return;
    const t = captureTarget;
    captureTarget = null;
    stageChange(t.map, t.action, t.device, v.startsWith(`${t.device}_`) ? v : `${t.device}_${v}`);
  });

  // Table & Backups view
  const searchEl = containerEl.querySelector("#kb-search-input");
  if (searchEl) {
    searchEl.addEventListener("input", () => {
      searchText = searchEl.value;
      findTokenExact = "";
      renderAll();
      const refocused = containerEl.querySelector("#kb-search-input");
      if (refocused) {
        refocused.focus();
        refocused.setSelectionRange(searchText.length, searchText.length);
      }
    });
  }
  containerEl.querySelector("#kb-custom-only")?.addEventListener("click", () => {
    customOnly = !customOnly;
    renderAll();
  });
  containerEl.querySelector("#kb-create-backup")?.addEventListener("click", async () => {
    const label = containerEl.querySelector("#kb-backup-label")?.value || "";
    const r = await fetch("/api/keybinds/backup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel: currentChannel, label }),
    });
    const res = await r.json();
    ctxRef?.toast(res.message || res.error || "Backup saved");
    if (res.backups) {
      backupsList = res.backups;
      renderAll();
    }
  });
  containerEl.querySelector("#kb-open-backups")?.addEventListener("click", async () => {
    await fetch("/api/keybinds/open-backups-folder", { method: "POST" });
  });
  containerEl.querySelectorAll("[data-restore-bk]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const fn = btn.dataset.restoreBk;
      if (!confirm(`Restore backup "${fn}" into ${currentChannel}? (Your current file will be auto-backed up first.)`)) return;
      const r = await fetch("/api/keybinds/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename: fn, channel: currentChannel }),
      });
      const res = await r.json();
      ctxRef?.toast(res.message || res.error || "Restored");
      if (res.ok) await fetchChannelData(currentChannel);
    });
  });
  containerEl.querySelectorAll("[data-delete-bk]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const fn = btn.dataset.deleteBk;
      if (!confirm(`Permanently delete backup "${fn}"?`)) return;
      const r = await fetch("/api/keybinds/delete-backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filename: fn }),
      });
      const res = await r.json();
      ctxRef?.toast(res.message || res.error || "Deleted");
      if (res.backups) {
        backupsList = res.backups;
        renderAll();
      }
    });
  });
  containerEl.querySelector("#kb-export-xml")?.addEventListener("click", async () => {
    const r = await fetch(`/api/keybinds/export?channel=${encodeURIComponent(currentChannel)}`);
    const res = await r.json();
    if (!res.ok) return ctxRef?.toast(res.error || "Export failed");
    const blob = new Blob([res.xml], { type: "application/xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = res.filename || "CitizenBuddy_Keybinds.xml";
    a.click();
    URL.revokeObjectURL(url);
    ctxRef?.toast(`Exported ${a.download}`);
  });
  const importInput = containerEl.querySelector("#kb-import-file");
  containerEl.querySelector("#kb-import-xml")?.addEventListener("click", () => {
    if (!confirm("Make sure Star Citizen is CLOSED before importing keybinds.\n\nCitizen Buddy will create an automatic backup first. Continue?")) return;
    importInput?.click();
  });
  importInput?.addEventListener("change", async () => {
    const file = importInput.files?.[0];
    if (!file) return;
    const xml = await file.text();
    const r = await fetch("/api/keybinds/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel: currentChannel, xml }),
    });
    const res = await r.json();
    ctxRef?.toast(res.message || res.error || "Imported");
    if (res.ok) await fetchChannelData(currentChannel);
  });

  // P2-4: Read-only JSON profile export & safe staged import
  containerEl.querySelector("#kb-export-json")?.addEventListener("click", () => {
    const devs = ["kb", "js1", "js2", "js3", "js4", "gp1"];
    const outActions = [];
    for (const a of actionsData) {
      const binds = {};
      let any = false;
      for (const d of devs) {
        const val = (getEffectiveValue(a, d) || "").trim();
        if (val) {
          binds[d] = val;
          any = true;
        }
      }
      if (any) outActions.push({ map: a.map, action: a.action, label: a.label, binds });
    }
    const profile = {
      format: "citizen_buddy_keybinds_v1",
      channel: currentChannel,
      exported_at: new Date().toISOString(),
      actions: outActions,
    };
    const blob = new Blob([JSON.stringify(profile, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const aEl = document.createElement("a");
    aEl.href = url;
    aEl.download = `CitizenBuddy_Keybinds_${currentChannel}.json`;
    aEl.click();
    URL.revokeObjectURL(url);
    ctxRef?.toast(`Exported ${outActions.length} bound action(s) to ${aEl.download}`);
  });

  const importJsonInput = containerEl.querySelector("#kb-import-json-file");
  containerEl.querySelector("#kb-import-json")?.addEventListener("click", () => {
    if (!confirm("Make sure Star Citizen is CLOSED before importing a keybind profile.\n\nChanges will be staged for review, and Citizen Buddy will auto-backup your current actionmaps.xml before saving. Continue?")) return;
    importJsonInput?.click();
  });
  importJsonInput?.addEventListener("change", async () => {
    const file = importJsonInput.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!data || !Array.isArray(data.actions)) {
        ctxRef?.toast("Invalid keybind profile JSON (missing 'actions' array).");
        return;
      }
      const allowedDevs = new Set(["kb", "js1", "js2", "js3", "js4", "gp1"]);
      let staged = 0;
      for (const entry of data.actions) {
        if (!entry || !entry.map || !entry.action || !entry.binds || typeof entry.binds !== "object") continue;
        for (const [dev, val] of Object.entries(entry.binds)) {
          if (!allowedDevs.has(dev)) continue;
          const key = `${entry.map}|${entry.action}|${dev}`;
          pendingChanges.set(key, { map: String(entry.map), action: String(entry.action), device: dev, value: String(val ?? "") });
          staged += 1;
        }
      }
      renderAll();
      ctxRef?.toast(staged ? `Staged ${staged} bind(s) from profile — click SAVE to apply (auto-backup runs first).` : "No valid binds found in JSON profile.");
    } catch (err) {
      ctxRef?.toast(`Invalid JSON profile: ${err.message}`);
    } finally {
      importJsonInput.value = "";
    }
  });
  containerEl.querySelector("#kb-copy-go")?.addEventListener("click", async () => {
    const src = containerEl.querySelector("#kb-copy-src")?.value;
    const dst = containerEl.querySelector("#kb-copy-dst")?.value;
    if (!src || !dst || src === dst) return ctxRef?.toast("Pick two different channels.");
    const r = await fetch("/api/keybinds/copy-channel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ src_channel: src, dst_channel: dst }),
    });
    const res = await r.json();
    ctxRef?.toast(res.message || res.error || "Copied");
    if (res.ok) await fetchChannelData(dst);
  });
}

// Track right-side modifiers so R-Ctrl / R-Shift / R-Alt distinguish cleanly from Left
function onGlobalKeyUp(e) {
  if (e.code === "ControlRight" || e.code === "ShiftRight" || e.code === "AltRight") {
    heldRightMods.delete(e.code);
  }
}

// Mouse button listener for PRESS TO FIND (active ONLY while findMode && KEYBINDS tab is active)
function onGlobalMouseDown(e) {
  if (!findMode || !containerEl || !containerEl.classList.contains("active")) return;
  if (e.target && e.target.closest && e.target.closest("#kb-find-cancel")) return;
  e.preventDefault();
  e.stopPropagation();
  const mapBtn = { 0: "mouse1", 1: "mouse3", 2: "mouse2", 3: "mouse4", 4: "mouse5" };
  const mTok = mapBtn[e.button];
  if (!mTok) return;
  findMode = false;
  subView = "table";
  activeCat = "all";
  customOnly = false;
  searchText = `mo1_${mTok}`;
  findTokenExact = `mo1_${mTok}`;
  renderAll();
  ctxRef?.toast(`🔍 Showing exact binds for "${mTok.toUpperCase()}"`);
}

// Global keyboard listener for keybind capture modal & PRESS TO FIND (T2-E / P0-6)
function onGlobalKeyDown(e) {
  if (e.code === "ControlRight" || e.code === "ShiftRight" || e.code === "AltRight") {
    heldRightMods.add(e.code);
  }
  if (!containerEl || !containerEl.classList.contains("active")) {
    if (findMode || captureTarget) {
      findMode = false;
      captureTarget = null;
    }
    return;
  }
  if (findMode) {
    e.preventDefault();
    e.stopPropagation();
    if (e.code === "Escape") {
      findMode = false;
      renderAll();
      return;
    }
    const norm = browserEventToNorm(e);
    if (!norm) return;
    findMode = false;
    subView = "table";
    activeCat = "all";
    customOnly = false;
    searchText = norm;
    findTokenExact = norm;
    renderAll();
    ctxRef?.toast(`🔍 Showing exact binds for "${norm.toUpperCase()}"`);
    return;
  }
  if (!captureTarget || captureTarget.device !== "kb") return;
  e.preventDefault();
  e.stopPropagation();
  if (e.code === "Escape") {
    captureTarget = null;
    renderAll();
    return;
  }
  const norm = browserEventToNorm(e);
  if (!norm) return;
  const t = captureTarget;
  captureTarget = null;
  stageChange(t.map, t.action, "kb", norm);
  ctxRef?.toast(`Staged ${t.label} → ${norm.toUpperCase()} (click SAVE to apply)`);
}

// Live USB Joystick / Gamepad polling for visual press-to-highlight, capture & PRESS TO FIND
function pollGamepads() {
  if (containerEl && containerEl.classList.contains("active") && (subView === "joysticks" || subView === "cockpit" || captureTarget || findMode)) {
    const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean) : [];
    const nextPressed = new Set();
    pads.forEach((pad, idx) => {
      const dev = `js${idx + 1}`;
      pad.buttons.forEach((b, bIdx) => {
        if (b && b.pressed) {
          const token = `${dev}_button${bIdx + 1}`;
          nextPressed.add(token);
          if (findMode) {
            findMode = false;
            subView = "table";
            activeCat = "all";
            customOnly = false;
            searchText = token;
            findTokenExact = token;
            renderAll();
            ctxRef?.toast(`🔍 Showing exact binds for "${token}"`);
          } else if (captureTarget && captureTarget.device !== "kb") {
            const t = captureTarget;
            captureTarget = null;
            stageChange(t.map, t.action, t.device, `${t.device}_button${bIdx + 1}`);
            ctxRef?.toast(`Captured ${t.device}_button${bIdx + 1} for ${t.label}`);
          }
        }
      });
    });

    // Update live glow classes directly without full re-render for 60fps smoothness
    const changed =
      nextPressed.size !== livePressedKeys.size ||
      Array.from(nextPressed).some((k) => !livePressedKeys.has(k));
    if (changed) {
      livePressedKeys = nextPressed;
      containerEl.querySelectorAll(".stick-node").forEach((el) => {
        const key = `${el.dataset.stickDev}_${el.dataset.stickCtrl}`;
        el.classList.toggle("live-pressed", livePressedKeys.has(key));
      });
    }
    if (subView === "cockpit") updateAxisMonitor(pads);
  }
  liveGamepadRaf = requestAnimationFrame(pollGamepads);
}

export function mountKeybinds(container, ctx) {
  containerEl = container;
  ctxRef = ctx;
  window.addEventListener("keydown", onGlobalKeyDown, true);
  window.addEventListener("keyup", onGlobalKeyUp, true);
  window.addEventListener("mousedown", onGlobalMouseDown, true);
  if (!liveGamepadRaf) liveGamepadRaf = requestAnimationFrame(pollGamepads);
  fetchChannelData("LIVE");
}

function updateAxisMonitor(pads) {
  const list = pads || [];
  const padSig = list.map((p, i) => `${i}:${p.id || ""}`).join("|");
  const sel = containerEl?.querySelector("#kb-drift-pad");
  if (sel && padSig !== knownPadsSig && document.activeElement !== sel) {
    knownPadsSig = padSig;
    if (driftPadIdx >= list.length) driftPadIdx = 0;
    sel.innerHTML = list.length
      ? list.map((p, i) => `<option value="${i}" ${i === driftPadIdx ? "selected" : ""}>JS${i + 1}: ${escHtml((p.id || `Controller ${i + 1}`).slice(0, 32))}</option>`).join("")
      : `<option value="0">Stick 1 (Connect USB stick)</option>`;
  }
  const pad = list[driftPadIdx] || list[0];
  const axes = pad?.axes || [];
  const vals = [axes[0] || 0, axes[1] || 0, axes[2] || 0, axes[3] || 0, axes[4] || 0];
  lastAxisSample = { x: vals[0], y: vals[1], z: vals[2], twist: vals[3], throttle: vals[4] };
  const dz = Number(ctxRef?.getSettings?.()?.stick_deadzone ?? 0.08);
  vals.forEach((v, i) => {
    const fill = containerEl.querySelector(`#kb-axis-${i}`);
    const dead = containerEl.querySelector(`#kb-dead-${i}`);
    const lab = containerEl.querySelector(`#kb-axis-val-${i}`);
    if (fill) {
      const pct = Math.max(-1, Math.min(1, v));
      fill.style.width = `${Math.abs(pct) * 50}%`;
      fill.style.left = pct >= 0 ? "50%" : `${50 - Math.abs(pct) * 50}%`;
    }
    if (dead) {
      dead.style.left = `${50 - dz * 50}%`;
      dead.style.width = `${dz * 100}%`;
    }
    if (lab) lab.textContent = Number(v).toFixed(2);
  });
  // Only check centering axes (X, Y, Z, TWIST) — exclude index 4 (non-centering throttle/slider)
  const resting = vals.slice(0, 4).some((v) => Math.abs(v) > dz && Math.abs(v) < 0.22);
  const nextWarn = resting ? "Stick drift detected — a resting centering axis is sitting outside the deadzone." : "";
  if (nextWarn !== driftWarn) {
    driftWarn = nextWarn;
    const warn = containerEl.querySelector("#kb-drift-warn");
    const badge = containerEl.querySelector("#kb-drift-badge");
    if (warn) {
      warn.textContent = driftWarn;
      warn.classList.toggle("hidden", !driftWarn);
    }
    if (badge) {
      badge.textContent = driftWarn ? "DRIFT" : "LIVE";
      badge.className = `badge ${driftWarn ? "badge-off" : "badge-live"}`;
    }
  }
}

export function getLiveStickDeflection() {
  const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(Boolean) : [];
  let max = 0;
  pads.forEach((p) => {
    const key = `${p.id || "pad"}#${p.index ?? 0}`;
    const axes = p.axes || [];
    let st = _stickActivity.get(key);
    if (!st) {
      st = {
        start: axes.map((a) => Number(a) || 0),
        anchor: axes.map((a) => Number(a) || 0),
        moved: axes.map(() => false),
      };
      _stickActivity.set(key, st);
      return;
    }
    axes.forEach((raw, i) => {
      const v = Number(raw) || 0;
      if (st.start[i] === undefined) st.start[i] = v;
      if (st.anchor[i] === undefined) st.anchor[i] = v;
      if (!st.moved[i] && Math.abs(v - st.start[i]) >= 0.08) {
        st.moved[i] = true;
      }
      if (i <= 2) {
        // Centering axes: stay active continuously while held away from resting start
        if (st.moved[i] && Math.abs(v) >= 0.25 && Math.abs(v - st.start[i]) >= 0.12) {
          max = Math.max(max, Math.abs(v));
        }
      } else {
        // Throttles / sliders / pedals: no time limit; reset only when returned near anchor
        const delta = Math.abs(v - st.anchor[i]);
        if (st.moved[i] && delta < 0.10) {
          st.moved[i] = false;
        } else if (st.moved[i] && delta >= 0.25) {
          max = Math.max(max, delta);
        }
      }
    });
  });
  return max;
}

export function updateKeybinds(state) {
  // Lazy-load if tab becomes active and wasn't loaded yet
  if (!loaded && containerEl && containerEl.classList.contains("active")) {
    fetchChannelData(currentChannel);
  }
  if (cheatAutoFollow && state) {
    const next = modeFromState(state);
    if (next !== cheatMode) {
      cheatMode = next;
      if (subView === "cockpit" && containerEl?.classList.contains("active")) renderAll();
    }
  }
}
