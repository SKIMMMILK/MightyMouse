// Steam's screen reader exists only when Steam runs as SteamOS (Game Mode); outside it the dock button
// does nothing. Its on/off state is the client setting accessibility_screen_reader_enabled, and Steam's
// own Accessibility switch changes it by sending Steam a settings message holding just that one field
// (field number 26001), seen in a log: SteamClient.Settings.SetSetting("iNkMAQ==") turned it on. The
// dock button sends the same message, so it does exactly what Steam's switch does.
import { logDebug } from "../core/backend";
import { isGameMode, settingBool } from "./internals";

const SCREEN_READER_FIELD = 26001;
export async function toggleScreenReader() {
  try {
    const w = window as unknown as {
      settingsStore?: { m_ClientSettings?: Record<string, unknown> };
      SteamClient?: { Settings?: { SetSetting?: (msg: string) => unknown } };
    };
    const cs = w.settingsStore?.m_ClientSettings;
    const settings = w.SteamClient?.Settings;
    if (!cs || typeof cs.accessibility_screen_reader_enabled !== "boolean" || typeof settings?.SetSetting !== "function") {
      logDebug("screen reader: Steam's setting is not there, nothing done").catch(() => {});
      return;
    }
    if (!(await isGameMode())) {
      logDebug("screen reader: not in Game Mode, nothing done").catch(() => {});
      return;
    }
    const next = !cs.accessibility_screen_reader_enabled;
    settings.SetSetting(settingBool(SCREEN_READER_FIELD, next));
    logDebug(`screen reader: turned ${next ? "on" : "off"}`).catch(() => {});
  } catch (e) {
    logDebug(`screen reader failed: ${String(e)}`).catch(() => {});
  }
}
