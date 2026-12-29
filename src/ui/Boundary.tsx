// Error boundary: a part of the interface that fails is left out instead of taking everything down with it.
import { Component, ReactNode } from "react";
import { logDebug } from "../core/backend";

// Error boundary: if anything inside throws while rendering, show nothing for 5 seconds and then
// retry, rather than letting the error unmount the whole overlay or the settings panel.
// WHY: Decky's plugin menus once vanished after games started/stopped; this limits the blast radius.
export class Boundary extends Component<{ children?: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(e: unknown) {
    console.warn("[MightyMouse] component error", e);
    logDebug(`component error: ${String(e)}`).catch(() => {});
    window.setTimeout(() => this.setState({ failed: false }), 5000); // try again a little later
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
