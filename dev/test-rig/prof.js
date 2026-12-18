// CPU profile of one benchmark case: self time by function, top entries.
const { chromium } = require("playwright");
const OFF = { arrows: false, middleDrag: false, clockButton: false, dockEnabled: false, autoOsk: false, accessEntry: false, chordEnabled: false };
const CASES = { off: OFF, dock: { ...OFF, dockEnabled: true }, all: {}, allrows: { ...OFF, arrows: true, arrowsAll: true } };
(async () => {
  const which = process.argv[2]; const mode = process.argv[3] || "idle";
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  await p.addInitScript(() => { window.VirtualKeyboardManager = { IsShowingVirtualKeyboard: false }; });
  await p.addInitScript((s) => { window.__settings = s; }, CASES[which]);
  await p.goto("file://" + __dirname + "/page2.html"); await p.evaluate(() => window.__mount()); await p.waitForTimeout(1500);
  const cdp = await p.context().newCDPSession(p); await cdp.send("Profiler.enable"); await cdp.send("Profiler.setSamplingInterval", { interval: 200 }); await cdp.send("Profiler.start");
  const t0 = Date.now();
  if (mode === "idle") await p.waitForTimeout(6000);
  else { const end = Date.now() + 6000; let x = 50, d = 1; while (Date.now() < end) { for (let k = 0; k < 4; k++) { x += d * 12; if (x > 1230 || x < 50) d = -d; await p.mouse.move(x, 100 + (Math.floor((Date.now() - t0) / 1500) % 3) * 230 + 60); } await p.waitForTimeout(16); } }
  const { profile } = await cdp.send("Profiler.stop");
  const dt = profile.timeDeltas; const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const self = new Map(); let total = 0;
  profile.samples.forEach((id, i) => { const n = byId.get(id); const f = n.callFrame; const k = `${f.functionName || "(anon)"} :${f.lineNumber + 1}`; if (/\(idle\)|\(program\)|\(garbage collector\)/.test(f.functionName)) return; const t = (dt[i] || 0) / 1000; self.set(k, (self.get(k) || 0) + t); total += t; });
  const wall = Date.now() - t0;
  const parent = new Map(); profile.nodes.forEach((n) => (n.children || []).forEach((c) => parent.set(c, n.id)));
  const callers = new Map();
  profile.samples.forEach((id, i) => { const n = byId.get(id); if (!/elementsFromPoint|elementFromPoint|querySelectorAll|getComputedStyle/.test(n.callFrame.functionName)) return; let chain = []; let q = parent.get(id); for (let j = 0; q && j < 3; j++) { const f = byId.get(q).callFrame; chain.push(`${f.functionName || "(anon)"}:${f.lineNumber + 1}`); q = parent.get(q); } const k = n.callFrame.functionName + " <- " + chain.join(" <- "); callers.set(k, (callers.get(k) || 0) + (dt[i] || 0) / 1000); });
  console.log(`${which}/${mode}: JS self ${(total / wall * 100).toFixed(2)}% of a core`);
  [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14).forEach(([k, t]) => console.log(`  ${(t / wall * 100).toFixed(2)}%  ${k}`));
  [...callers.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).forEach(([k, t]) => console.log(`  caller ${(t / wall * 100).toFixed(2)}%  ${k}`));
  await b.close();
})();
