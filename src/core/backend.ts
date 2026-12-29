// Calls to the backend (main.py) used in more than one place; the names in quotes are its method names. Loading and
// saving settings is in settings.ts; the audio, magnifier and Game Mode calls are beside what uses them in steam/.
import { callable } from "@decky/api";

export const getPluginName = callable<[], string>("get_plugin_name");
export const pressKeys = callable<[keys: string[]], boolean>("press_keys");

// Writes a line to the plugin's log file via the backend. Used sparingly for diagnosing behaviour that
// can only be observed on the real device (keyboard attempts, hidden overlay, blocked dock).
export const logDebug = callable<[msg: string], boolean>("log_debug");
export const saveLog = callable<[], string>("save_log");
