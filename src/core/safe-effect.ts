// Steam recreates its windows now and then (when games start and stop, for example). Code that runs against a
// window that has just gone away must never throw, or it could take down the React tree it lives in, so every
// effect and its clean-up is guarded here, and the overlay and the settings panel sit inside error boundaries
// (ui/Boundary.tsx).
import { useEffect } from "react";

// Same as React's useEffect, but any error thrown by the effect or its clean-up is caught and
// logged instead of propagating. WHY: Steam recreates its windows at times (e.g. when a game starts);
// code touching a dead window must never crash the React tree that hosts the overlay.
export function useSafeEffect(effect: () => void | (() => void), deps: unknown[]) {
  useEffect(() => {
    let cleanup: void | (() => void);
    try {
      cleanup = effect();
    } catch (e) {
      console.warn("[MightyMouse] effect failed", e);
    }
    return () => {
      try {
        if (typeof cleanup === "function") cleanup();
      } catch {
        /* the window is already gone */
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
