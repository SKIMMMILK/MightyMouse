// Key names: the Linux names the backend uses, how they are shown, and the ready-made key combinations.

// Modifier keys: a modifier pressed alone is accepted only when released (see useKeyListen).
export const MODS = new Set(["LEFTCTRL", "RIGHTCTRL", "LEFTALT", "RIGHTALT", "LEFTSHIFT", "RIGHTSHIFT", "LEFTMETA"]);

// Browser KeyboardEvent.code -> Linux key name understood by the backend's KEYMAP.
const CODE_TO_KEY: Record<string, string> = {
  Escape: "ESC", Tab: "TAB", Enter: "ENTER", NumpadEnter: "ENTER", Space: "SPACE",
  Backspace: "BACKSPACE", Delete: "DELETE", Insert: "INSERT", Home: "HOME", End: "END",
  PageUp: "PAGEUP", PageDown: "PAGEDOWN", ArrowUp: "UP", ArrowDown: "DOWN",
  ArrowLeft: "LEFT", ArrowRight: "RIGHT", CapsLock: "CAPSLOCK", PrintScreen: "SYSRQ",
  ShiftLeft: "LEFTSHIFT", ShiftRight: "RIGHTSHIFT", ControlLeft: "LEFTCTRL",
  ControlRight: "RIGHTCTRL", AltLeft: "LEFTALT", AltRight: "RIGHTALT",
  MetaLeft: "LEFTMETA", MetaRight: "LEFTMETA", Minus: "MINUS", Equal: "EQUAL",
  BracketLeft: "LEFTBRACE", BracketRight: "RIGHTBRACE", Semicolon: "SEMICOLON",
  Quote: "APOSTROPHE", Backquote: "GRAVE", Backslash: "BACKSLASH", Comma: "COMMA",
  Period: "DOT", Slash: "SLASH", AudioVolumeUp: "VOLUMEUP", VolumeUp: "VOLUMEUP",
  AudioVolumeDown: "VOLUMEDOWN", VolumeDown: "VOLUMEDOWN", AudioVolumeMute: "MUTE",
  VolumeMute: "MUTE", MediaPlayPause: "PLAYPAUSE", MediaTrackNext: "NEXTSONG",
  MediaTrackPrevious: "PREVIOUSSONG",
};

// Converts a browser key code into the backend's key name (null = unsupported key).
export function codeToKey(code: string): string | null {
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^F([1-9]|1[0-2])$/.test(code)) return code;
  return CODE_TO_KEY[code] ?? null;
}

// Short readable names for key names, used on buttons (e.g. LEFTCTRL -> Ctrl).
const KEY_LABEL: Record<string, string> = {
  LEFTCTRL: "Ctrl", RIGHTCTRL: "Ctrl", LEFTALT: "Alt", RIGHTALT: "Alt",
  LEFTSHIFT: "Shift", RIGHTSHIFT: "Shift", LEFTMETA: "Super", TAB: "Tab", ESC: "Esc",
  ENTER: "Enter", SPACE: "Space", BACKSPACE: "Bksp", DELETE: "Del", INSERT: "Ins",
  PAGEUP: "PgUp", PAGEDOWN: "PgDn", SYSRQ: "PrtSc", VOLUMEUP: "Vol+", VOLUMEDOWN: "Vol-",
  MUTE: "Mute", PLAYPAUSE: "Play", NEXTSONG: "Next", PREVIOUSSONG: "Prev",
  BRIGHTNESSUP: "Bri+", BRIGHTNESSDOWN: "Bri-", UP: "Up", DOWN: "Down", LEFT: "Left", RIGHT: "Right",
};

// Readable text for a key combo, e.g. [LEFTALT, F4] -> "Alt+F4".
export function comboLabel(keys: string[]): string {
  return keys.map((k) => KEY_LABEL[k] ?? k).join("+");
}

// Ready-made key actions offered for custom dock buttons.
// System and media keys offered in a custom button's Action list (ordinary keyboard keys are set
// with "Custom Keys (Listen)" instead).
export const PRESETS: { id: string; label: string; keys: string[] }[] = [
  { id: "vol_up", label: "Volume Up", keys: ["VOLUMEUP"] },
  { id: "vol_down", label: "Volume Down", keys: ["VOLUMEDOWN"] },
  { id: "mute", label: "Mute", keys: ["MUTE"] },
  { id: "play", label: "Play / Pause", keys: ["PLAYPAUSE"] },
  { id: "next", label: "Next Track", keys: ["NEXTSONG"] },
  { id: "prev", label: "Previous Track", keys: ["PREVIOUSSONG"] },
  { id: "bri_up", label: "Brightness Up", keys: ["BRIGHTNESSUP"] },
  { id: "bri_down", label: "Brightness Down", keys: ["BRIGHTNESSDOWN"] },
];
