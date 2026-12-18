const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  await p.addInitScript(() => { window.__settings = { dockEnabled: true, dockMode: "always", customButtons: ["VOLUMEUP","VOLUMEDOWN","MUTE","PLAYPAUSE","PREVIOUSSONG","NEXTSONG","BRIGHTNESSUP","BRIGHTNESSDOWN"].map((k, i) => ({ id: "k" + i, label: "", keys: [k] })) }; });
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => window.__mount()); await p.waitForTimeout(800);
  const r = await p.evaluate(() => { const bs = Array.from(document.querySelectorAll(".ma-custom")).map((b) => b.getBoundingClientRect()); return { x: Math.min(...bs.map((b) => b.left)) - 10, y: Math.min(...bs.map((b) => b.top)) - 10, w: Math.max(...bs.map((b) => b.right)) - Math.min(...bs.map((b) => b.left)) + 20, h: 60 }; });
  await p.screenshot({ path: "/tmp/glyphs.png", clip: { x: r.x, y: r.y, width: r.w, height: r.h } });
  await b.close();
})();
