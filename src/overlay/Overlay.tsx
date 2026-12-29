// Everything the plugin draws over Steam, put together.
import { FC, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { edit, EditLayer } from "../features/experimental";
import { useSafeEffect } from "../core/safe-effect";
import { BUILD } from "../core/build";
import { logDebug } from "../core/backend";
import { useSettings } from "../core/settings";
import { promoteToTopLayer } from "../steam/windows";
import { useMiddleDrag, useWheelRelease } from "../features/rows/middle-drag";
import { HoverArrows } from "../features/row-arrows/HoverArrows";
import { CSS } from "../features/docks/styles";
import { Dock } from "../features/docks/Dock";
import { ClockButton } from "../features/clock/ClockButton";
import { useAutoOsk } from "../features/auto-keyboard";
import { AccessibilityShortcut } from "../features/accessibility-page";
import { useOverlayHidden } from "./use-overlay-hidden";

// Rendered into the main window's <body> so it sits above the top bar,
// whatever CSS Loader theme is active.
export const Overlay: FC = () => {
  const s = useSettings();
  const busy = !!edit.use(); // [features] a dock is being edited on screen: the arrows and clock button wait
  const anchor = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<Document | null>(null);
  useAutoOsk(doc, s.autoOsk);
  useMiddleDrag(doc, s.navAll && s.middleDrag);
  useWheelRelease(doc); // always on: a fix for Steam's snap-back, not an option
  const { hidden, dockHidden } = useOverlayHidden(doc);
  useSafeEffect(() => {
    setDoc(anchor.current?.ownerDocument ?? null);
    logDebug(`frontend build ${BUILD}`).catch(() => {});
  }, []);
  // Move the whole overlay into the browser's top layer once it exists (see promoteToTopLayer)
  useSafeEffect(() => {
    const root = rootRef.current;
    if (!doc || !root) return undefined;
    promoteToTopLayer(root);
    return () => {
      try {
        (root as HTMLElement & { hidePopover?: () => void }).hidePopover?.();
      } catch {
        /* already gone */
      }
    };
  }, [doc]);
  return (
    <>
      <div ref={anchor} style={{ display: "none" }} />
      {doc &&
        createPortal(
          <div data-ma-root="1" ref={rootRef}>
            <style>{CSS}</style>
            {!busy && <ClockButton doc={doc} />}
            <AccessibilityShortcut doc={doc} />
            {!hidden && !busy && <HoverArrows doc={doc} />}
            {s.docks.map((d, i) => (dockHidden[i] && !busy ? null : <Dock key={`dock-${d.id}`} doc={doc} index={i} />))}
            <EditLayer doc={doc} />
          </div>,
          doc.body
        )}
    </>
  );
};
