// Switching the audio output, for the dock button, with a message naming the new one.
import { callable } from "@decky/api";
import { toast } from "./internals";

// Switches to the next audio output (speakers, headphones, HDMI, Bluetooth...) and shows its name.
const cycleAudioOutput = callable<[], { ok: boolean; name: string; error: string }>("cycle_audio_output");
// Pressing the button several times quickly switches each time, but Steam would show every
// notification one after the other. So while one is on screen no other is sent; when it has gone,
// a single one shows the output it is set to NOW (none if that is what the last one said).
const AUDIO_TOAST_MS = 2500;
let audioToastUntil = 0;
let audioToastTimer = 0;
let audioShown = "";
let audioLatest = "";
function audioToast(text: string) {
  audioLatest = text;
  const show = () => {
    audioShown = audioLatest;
    audioToastUntil = Date.now() + AUDIO_TOAST_MS + 400; // + Steam's slide in / out
    toast("Audio Output", audioLatest);
  };
  const now = Date.now();
  if (now >= audioToastUntil) show();
  else if (!audioToastTimer) {
    audioToastTimer = window.setTimeout(() => {
      audioToastTimer = 0;
      if (audioLatest !== audioShown) show();
    }, audioToastUntil - now + 150);
  }
}
export async function cycleAudio() {
  try {
    const r = await cycleAudioOutput();
    audioToast(r.ok ? r.name : `Couldn't switch: ${r.error}`);
  } catch (e) {
    audioToast(`Couldn't switch: ${String(e)}`);
  }
}
