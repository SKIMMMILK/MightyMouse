// Values kept outside React that components follow.
// A value lives in a plain variable (so non-React code reads it too); its signal tells the components that use
// it to draw again when it changes. One helper for what used to be five hand-written copies of the same "set of
// listeners" pattern (settings, breathing, peeking, open groups, Steam icons).
import { useRef, useState } from "react";
import { useSafeEffect } from "./safe-effect";

type Signal = { version: number; notify: () => void; subscribe: (f: () => void) => () => void };
export function makeSignal(): Signal {
  const subs = new Set<() => void>();
  const sig: Signal = {
    version: 0,
    notify: () => {
      sig.version++;
      subs.forEach((f) => f());
    },
    subscribe: (f) => {
      subs.add(f);
      return () => {
        subs.delete(f);
      };
    },
  };
  return sig;
}
// Follows `sig`: returns read() (always the latest value) and draws the component again when the signal
// fires and read() gives something new (an unchanged value draws nothing).
export function useSignal<T>(sig: Signal, read: () => T = () => sig.version as unknown as T): T {
  const r = useRef(read);
  r.current = read;
  const [, setV] = useState<T>(read);
  useSafeEffect(() => {
    const f = () => setV(() => r.current());
    f(); // anything that changed between drawing and subscribing
    return sig.subscribe(f);
  }, []);
  return read();
}
