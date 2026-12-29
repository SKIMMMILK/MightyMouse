// Settings of a dock's buttons.
import { ButtonItem, DialogButton, Focusable, PanelSectionRow, TextField } from "@decky/ui";
import { FC, useRef, useState } from "react";
import { useSafeEffect } from "../core/safe-effect";
import { CustomButton } from "../core/settings";
import { comboLabel, PRESETS } from "../core/keys";
import { SHORTCUTS } from "../features/docks/shortcuts";
import { BelowDropdown } from "./controls";
import { useKeyListen } from "./ChordRow";

// The "Custom Button N" title of one custom button, with ▲ ▼ buttons at the right edge that move it
// one place earlier or later in the dock (no confirmation). While the pointer (or controller focus)
// is on an arrow, the title shows what that arrow does.
export const CustomButtonHeader: FC<{ n: number; count: number; onMove: (dir: -1 | 1) => void }> = ({ n, count, onMove }) => {
  const arrow = (dir: -1 | 1) => {
    const label = dir < 0 ? "Move Custom Button up the row" : "Move Custom Button down the row";
    const off = dir < 0 ? n === 1 : n === count;
    return (
      <DialogButton
        {...({ title: label } as {})}
        aria-label={label}
        onClick={() => {
          if (!off) onMove(dir);
        }}
        style={{
          minWidth: 0, minHeight: 0, width: 32, height: 24, padding: 0,
          display: "flex", alignItems: "center", justifyContent: "center", opacity: off ? 0.3 : 1,
        }}
      >
        <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">
          <path d={dir < 0 ? "M4 16l8-8 8 8z" : "M4 8l8 8 8-8z"} fill="currentColor" />
        </svg>
      </DialogButton>
    );
  };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, paddingTop: 6, minHeight: 24 }}>
      <div style={{ flex: "1 1 auto", fontSize: 13, fontWeight: 600, opacity: 0.75, whiteSpace: "nowrap" }}>
        Custom Button {n}
      </div>
      {count > 1 && (
        // One group for controller / keyboard navigation: up/down steps onto ▲ (then on to the next
        // row), left/right moves between ▲ and ▼.
        <Focusable
          flow-children="horizontal"
          {...({ navEntryPreferPosition: 0 } as {})}
          style={{ display: "flex", gap: 6 }}
        >
          {arrow(-1)}
          {arrow(1)}
        </Focusable>
      )}
    </div>
  );
};

// The custom button waiting for its keys to be pressed. Kept outside the component because choosing
// "Custom Keys" closes the Action list window and Steam then rebuilds the panel; the rebuilt row picks
// the request up and keeps listening. Expires after 30 s so a forgotten request cannot linger.
let listenFor: { id: string; until: number } | null = null;
const wantsListen = (id: string) => !!listenFor && listenFor.id === id && Date.now() < listenFor.until;

// The custom button whose settings should be scrolled back into view after the panel is rebuilt.
let returnTo: string | null = null;
// One editable custom button: label, action (Steam shortcut or listened keys), remove.
// The "Action" list of a custom button (also the menu "Add a Custom Button" opens): Custom Keys, the key
// presets (with the audio output switch among the media keys), then Steam's shortcuts.
export const actionOptions = (): { data: string; label: string }[] => [
  { data: "custom", label: "Custom Keys (Listen)…" },
  ...PRESETS.flatMap((p) => [
    { data: p.id, label: p.label },
    ...(p.id === "prev" ? [{ data: "sc:audio-out", label: "Cycle Audio Source" }] : []),
  ]),
  ...SHORTCUTS.filter((x) => x.id !== "audio-out").map((x) => ({ data: `sc:${x.id}`, label: x.option })),
];
// A new custom button doing the chosen action ("custom": waits for keys to be pressed, see listenFor).
export function newCustomButton(choice: string): CustomButton {
  const id = Math.random().toString(36).slice(2, 8);
  returnTo = id; // its settings are brought into view once the panel shows it
  if (choice.startsWith("sc:")) return { id, label: "", keys: [], action: choice.slice(3) };
  const p = PRESETS.find((x) => x.id === choice);
  if (p) return { id, label: "", keys: p.keys };
  listenFor = { id, until: Date.now() + 30000 };
  return { id, label: "", keys: [], custom: true };
}

export const KeyRow: FC<{
  b: CustomButton;
  onChange: (b: CustomButton) => void;
  onRemove: () => void;
}> = ({ b, onChange, onRemove }) => {
  const [listening, setListeningState] = useState(() => wantsListen(b.id));
  const setListening = (f: boolean | ((l: boolean) => boolean)) =>
    setListeningState((l) => {
      const n = typeof f === "function" ? f(l) : f;
      listenFor = n ? { id: b.id, until: Date.now() + 30000 } : null;
      return n;
    });
  const anchor = useRef<HTMLDivElement>(null);
  const latest = useRef(b);
  latest.current = b;
  const actionRow = useRef<HTMLDivElement>(null);
  // After choosing an action the panel is rebuilt: bring this button's settings back into view.
  useSafeEffect(() => {
    if (returnTo !== b.id) return undefined;
    returnTo = null;
    const t = window.setTimeout(() => {
      const el = actionRow.current;
      if (!el) return;
      el.scrollIntoView({ block: "center" });
      const f = el.querySelector<HTMLElement>("button, [tabindex]");
      f?.focus({ preventScroll: true });
    }, 60);
    return () => window.clearTimeout(t);
  }, []);

  // "Listen for input": the next key (or combo) pressed on a physical keyboard is captured.
  useKeyListen(anchor, listening, (keys) => {
    setListening(false);
    onChange({ ...latest.current, action: undefined, custom: true, keys });
  });

  const presetId =
    b.action && SHORTCUTS.some((x) => x.id === b.action)
      ? `sc:${b.action}`
      : b.custom
        ? "custom"
        : PRESETS.find((p) => p.keys.join("+") === b.keys.join("+"))?.id ?? "custom";
  // Rows inside one custom button sit together without dividers; only the last (Remove) keeps one.
  const noSep = { bottomSeparator: "none" } as {};
  return (
    <>
      <PanelSectionRow>
        <div ref={anchor} style={{ display: "none" }} />
        <div ref={actionRow}>
        <BelowDropdown
          {...noSep}
          label="Action"
          rgOptions={actionOptions()}
          selectedOption={presetId}
          onChange={(o) => {
            const d = String(o.data);
            returnTo = b.id;
            if (d.startsWith("sc:")) {
              setListening(false);
              onChange({ ...b, action: d.slice(3), custom: false });
              return;
            }
            const p = PRESETS.find((x) => x.id === d);
            if (p) {
              setListening(false);
              onChange({ ...b, action: undefined, custom: false, keys: p.keys });
              return;
            }
            // Custom Keys: show the Keys row and wait for a key press (this survives the panel rebuild)
            onChange({ ...b, action: undefined, custom: true });
            setListening(true);
          }}
        />
        </div>
      </PanelSectionRow>
      {presetId === "custom" && (
        <PanelSectionRow>
          <ButtonItem {...noSep} layout="below" onClick={() => setListening((l) => !l)}>
            {listening ? "Press the Keys Now… (Click to Cancel)" : `Keys: ${comboLabel(b.keys)}  •  Click to Change`}
          </ButtonItem>
        </PanelSectionRow>
      )}
      <PanelSectionRow>
        <TextField
          {...noSep}
          label="Button Text (Optional)"
          value={b.label}
          onChange={(e) => onChange({ ...b, label: e.target.value })}
        />
      </PanelSectionRow>
      <PanelSectionRow>
        <div style={{ display: "flex", justifyContent: "flex-end", paddingBottom: 10, borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
          <DialogButton
            onClick={onRemove}
            style={{ width: "auto", minWidth: 0, paddingLeft: 16, paddingRight: 16, display: "flex", alignItems: "center", gap: 8 }}
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
              strokeLinecap="round" aria-hidden="true" style={{ flex: "none" }}>
              <circle cx="12" cy="12" r="9" />
              <path d="M9 9l6 6M15 9l-6 6" />
            </svg>
            Remove This Button
          </DialogButton>
        </div>
      </PanelSectionRow>
    </>
  );
};
