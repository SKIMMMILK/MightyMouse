// Steam's screen magnifier, for the dock button.
import { callable } from "@decky/api";
import { logDebug } from "../core/backend";
import { isGameMode, Rec } from "./internals";

// Steam's magnifier (hold L1 in Game Mode) is gamescope zooming the screen while Steam puts a property on its
// X root window (see magnifier_toggle in main.py, found with a probe in build 20c). The dock button sets / removes
// that property, so here it is a real toggle: zoomed in until pressed again. Game Mode only; the zoom is
// Steam's "Magnifier Scale" setting (steamos_magnifier_scale, e.g. 300 = 3x).
const magnifierToggle = callable<[scale: number], string>("magnifier_toggle");
export async function toggleMagnifier() {
  try {
    if (!(await isGameMode())) {
      logDebug("magnifier: not in Game Mode, nothing done").catch(() => {});
      return;
    }
    const cs = (window as unknown as { settingsStore?: { m_ClientSettings?: Rec } }).settingsStore?.m_ClientSettings;
    const scale = typeof cs?.steamos_magnifier_scale === "number" ? cs.steamos_magnifier_scale : 300;
    logDebug(`magnifier: ${await magnifierToggle(scale)}`).catch(() => {});
  } catch (e) {
    logDebug(`magnifier failed: ${String(e)}`).catch(() => {});
  }
}
