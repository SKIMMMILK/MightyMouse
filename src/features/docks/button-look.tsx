// What one dock button shows: its symbol, its text, its tooltip and its width.
import { ReactNode } from "react";
import { CustomButton } from "../../core/settings";
import { comboLabel, PRESETS } from "../../core/keys";
import { ShortcutIcon, SHORTCUTS } from "./shortcuts";
import { BTN_W } from "./styles";
import { KEY_GLYPHS } from "./glyphs";

// The symbol for a one-key system / media button without its own text, else null.
export const customGlyph = (b: CustomButton): ReactNode => {
  if (b.label.trim()) return null; // the user's own text wins
  if (b.action) return SHORTCUTS.some((x) => x.id === b.action) ? <ShortcutIcon id={b.action} /> : null;
  return b.keys.length === 1 ? KEY_GLYPHS[b.keys[0]] ?? null : null;
};

// Text on a custom button: the user's label, else the key combo.
export const customLabel = (b: CustomButton) =>
  b.label.trim() || (b.action ? SHORTCUTS.find((x) => x.id === b.action)?.label ?? "?" : comboLabel(b.keys));
// A button's tooltip: what it does, never the user's own label (already on the button): a Steam shortcut's
// readable name (its option text when it shows only a symbol, such as ⌨ -> On-Screen Keyboard), a key
// preset's name (Volume Up), else the keys it presses.
export const customTip = (b: CustomButton) => {
  if (!b.action) {
    const pre = PRESETS.find((x) => x.keys.length === b.keys.length && x.keys.every((k, i) => k === b.keys[i]));
    return pre ? pre.label : comboLabel(b.keys);
  }
  const sc = SHORTCUTS.find((x) => x.id === b.action);
  if (!sc) return "?";
  return /[A-Za-z]/.test(sc.label) ? sc.label : sc.option.replace(/\s*\(.*\)$/, "");
};

// Width of a custom button, grown to fit its text.
export const customW = (b: CustomButton) => (customGlyph(b) ? BTN_W : Math.max(BTN_W, 18 + customLabel(b).length * 8));
