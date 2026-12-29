// Settings of one mouse chord, and catching the keys pressed for a custom key.
import { ButtonItem, PanelSectionRow } from "@decky/ui";
import { FC, useRef, useState } from "react";
import { useSafeEffect } from "../core/safe-effect";
import { ChordAction } from "../core/settings";
import { codeToKey, comboLabel, MODS } from "../core/keys";
import { BelowDropdown } from "./controls";

// Captures the next key (or combo) pressed on a physical keyboard while `listening` is true.
export function useKeyListen(
  anchor: { current: HTMLElement | null },
  listening: boolean,
  onDone: (keys: string[]) => void
) {
  const cb = useRef(onDone);
  cb.current = onDone;
  useSafeEffect(() => {
    if (!listening) return undefined;
    const doc = anchor.current?.ownerDocument;
    if (!doc) return undefined;
    let pending: string | null = null;
    const finish = (keys: string[]) => cb.current(keys);
    const down = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const k = codeToKey(e.code);
      if (!k) return;
      if (MODS.has(k)) {
        pending = k; // a modifier on its own is accepted when released
        return;
      }
      const mods: string[] = [];
      if (e.ctrlKey) mods.push("LEFTCTRL");
      if (e.altKey) mods.push("LEFTALT");
      if (e.shiftKey) mods.push("LEFTSHIFT");
      if (e.metaKey) mods.push("LEFTMETA");
      finish([...mods, k]);
    };
    const up = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (pending) finish([pending]);
    };
    doc.addEventListener("keydown", down, true);
    doc.addEventListener("keyup", up, true);
    return () => {
      doc.removeEventListener("keydown", down, true);
      doc.removeEventListener("keyup", up, true);
    };
  }, [listening, anchor]);
}

// One chord: which mouse buttons, and a dropdown for what holding them does.
const CHORD_ACTIONS = [
  { data: "menu", label: "Steam Menu" },
  { data: "qam", label: "Quick Access" },
  { data: "esc", label: "Escape" },
  { data: "custom", label: "Custom Keys (Listen)..." },
  { data: "empty", label: "Empty" },
];

// One mouse-chord setting: a dropdown of actions plus, for custom keys, a listen button.
export const ChordRow: FC<{
  label: string;
  action: ChordAction;
  keys: string[];
  onChange: (action: ChordAction, keys: string[]) => void;
}> = ({ label, action, keys, onChange }) => {
  const [listening, setListening] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  useKeyListen(anchor, listening, (k) => {
    setListening(false);
    onChange("custom", k);
  });
  return (
    <>
      <PanelSectionRow>
        <div ref={anchor} style={{ display: "none" }} />
        <BelowDropdown
          label={label}
          rgOptions={CHORD_ACTIONS}
          selectedOption={action}
          onChange={(o) => {
            const a = o.data as ChordAction;
            onChange(a, keys);
            setListening(a === "custom"); // choosing Custom starts listening straight away
          }}
        />
      </PanelSectionRow>
      {action === "custom" && (
        <PanelSectionRow>
          <ButtonItem layout="below" onClick={() => setListening((l) => !l)}>
            {listening
              ? "Press the Keys Now… (Click to Cancel)"
              : keys.length
                ? `Keys: ${comboLabel(keys)}  ·  Listen for New`
                : "Listen for Keys"}
          </ButtonItem>
        </PanelSectionRow>
      )}
    </>
  );
};
