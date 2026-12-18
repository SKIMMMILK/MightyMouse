const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  const btn = (id, extra) => ({ id, label: "", keys: ["MUTE"], ...extra });
  await p.addInitScript((d) => { window.__settings = { dockEnabled: true, dockMode: "always", dockAnchor: "bottomLeft", dockX: 240, dockY: 1,
    extraDocks: [
      { id: "d2", dockEnabled: true, dockArrows: false, qamButton: false, dockOsk: false, dockGhost: false, dockShade: "dark", dockIntensity: 60, dockMode: "always", dockAnchor: "topLeft", dockX: 20, dockY: 80, rollDir: "down", rollDelay: 2500, zoneW: 120, zoneH: 40, showZone: false, dockName: "Media", dockVertical: true, dockAlign: "start",
        customButtons: [{ id: "v1", label: "", keys: ["VOLUMEUP"] }, { id: "v2", label: "Longer text", keys: ["MUTE"] }, { id: "v3", label: "", keys: [], action: "scroll-right" }] },
      { id: "d3", dockEnabled: true, dockArrows: false, qamButton: false, dockOsk: false, dockGhost: false, dockShade: "light", dockIntensity: 60, dockMode: "always", dockAnchor: "topRight", dockX: 20, dockY: 80, rollDir: "down", rollDelay: 2500, zoneW: 120, zoneH: 40, showZone: false, dockName: "", dockVertical: true, dockAlign: "end",
        customButtons: [{ id: "w1", label: "", keys: ["MUTE"] }, { id: "w2", label: "Wide one", keys: ["MUTE"] }, { id: "w3", label: "", keys: [], action: "qam" }, { id: "w4", label: "", keys: [], action: "osk" }] },
    ] }; });
  await p.goto("file://" + __dirname + "/page3.html"); await p.waitForTimeout(300);
  await p.evaluate(() => window.__mount()); await p.waitForTimeout(800);
  const info = await p.evaluate(() => Array.from(document.querySelectorAll("[data-ma-dock]")).map((d) => {
    const r = d.getBoundingClientRect(); const bs = Array.from(d.querySelectorAll("button")).map((x) => x.getBoundingClientRect());
    return { dock: d.getAttribute("data-ma-dock"), dir: getComputedStyle(d).flexDirection, box: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], lefts: bs.map((x) => Math.round(x.left)), rights: bs.map((x) => Math.round(x.right)) };
  }));
  for (const i of info) console.log(JSON.stringify(i));
  // Dock 2's "Scroll Row Right" button scrolls a row
  const before = await p.evaluate(() => document.getElementById("a").scrollLeft);
  await p.evaluate(() => { const d = document.querySelector('[data-ma-dock="1"]'); d.querySelectorAll("button")[2].click(); });
  await p.waitForTimeout(800);
  console.log("dock 2 scroll-right button: row scrolled", before, "->", await p.evaluate(() => document.getElementById("a").scrollLeft));
  await p.screenshot({ path: "/tmp/docks.png" });
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
