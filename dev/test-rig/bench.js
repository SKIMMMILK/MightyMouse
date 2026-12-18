const { chromium } = require("playwright");
const OFF = { arrows: false, middleDrag: false, clockButton: false, dockEnabled: false, autoOsk: false, accessEntry: false, chordEnabled: false };
const CASES = {
  "page alone (no plugin)": null,
  "plugin, every feature off": OFF,
  "+ row arrows only": { ...OFF, arrows: true },
  "+ middle-drag only": { ...OFF, middleDrag: true },
  "+ clock button only": { ...OFF, clockButton: true },
  "+ dock only": { ...OFF, dockEnabled: true },
  "+ click-to-keyboard only": { ...OFF, autoOsk: true },
  "+ accessibility shortcut only": { ...OFF, accessEntry: true },
  "+ arrows on all rows": { ...OFF, arrows: true, arrowsAll: true },
  "+ four docks (roll-out, backdrop)": { ...OFF, dockEnabled: true, customButtons: [{ id: "a", label: "", keys: ["MUTE"] }], extraDocks: ["d1", "d2", "d3"].map((id, i) => ({ id, dockEnabled: true, dockArrows: false, qamButton: false, dockOsk: false, dockGhost: true, dockShade: "light", dockIntensity: 50, dockMode: i === 0 ? "hover" : "always", dockAnchor: "topRight", dockX: 390, dockY: 4 + 40 * i, rollDir: "down", rollDelay: 1000, zoneW: 120, zoneH: 40, showZone: false, customButtons: [{ id: id + "b", label: "", keys: ["PLAYPAUSE"] }, { id: id + "c", label: "", keys: [], action: "home" }], dockName: "", dockVertical: false, dockAlign: "start", dockScale: 100, dockGap: 0, dockBackdrop: true, backdropShade: "dark", backdropTransparency: 8, dockUniform: false, dockStroke: false })) },
  "everything on (defaults)": {},
};
async function run(settings, mode) {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  // as on a real Steam: its "keyboard showing" flag can be read (and says no)
  await p.addInitScript(() => { window.VirtualKeyboardManager = { IsShowingVirtualKeyboard: false }; });
  if (settings) await p.addInitScript((s) => { window.__settings = s; }, settings);
  await p.goto("file://" + __dirname + "/page2.html");
  if (settings) await p.evaluate(() => window.__mount());
  await p.waitForTimeout(1500);
  const cdp = await p.context().newCDPSession(p); await cdp.send("Performance.enable");
  const get = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value]));
  const m0 = await get(); const t0 = Date.now();
  if (mode === "idle") await p.waitForTimeout(8000);
  else { const end = Date.now() + 8000; let x = 50, d = 1; while (Date.now() < end) { for (let k = 0; k < 4; k++) { x += d * 12; if (x > 1230 || x < 50) d = -d; await p.mouse.move(x, 100 + (Math.floor((Date.now() - t0) / 1500) % 3) * 230 + 60); } await p.waitForTimeout(16); } }
  const m1 = await get(); const wall = (Date.now() - t0) / 1000;
  await b.close();
  const pct = (k) => (((m1[k] - m0[k]) / wall) * 100);
  return { script: pct("ScriptDuration"), layout: pct("LayoutDuration"), task: pct("TaskDuration") };
}
(async () => {
  for (const mode of ["idle", "mouse"]) {
    console.log(`\n== ${mode} (8 s, % of one core) ==`);
    for (const [name, s] of Object.entries(CASES)) {
      const r = await run(s, mode);
      console.log(name.padEnd(34), `script ${r.script.toFixed(2)}%  layout ${r.layout.toFixed(2)}%  all-tasks ${r.task.toFixed(2)}%`);
    }
  }
})();
