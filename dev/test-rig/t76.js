// 23b: docks follow the window's size. A window that starts small and grows (a game's Steam window at launch) used to
// leave a right- or bottom-anchored roll-out dock's spot where the old size put it, while hovering worked at the new.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const errs = [];
  const btn = [{ id: "a", label: "", keys: [], action: "home" }, { id: "b", label: "", keys: [], action: "qam" }];
  for (const [anchor, dir] of [["topRight", "down"], ["bottomRight", "up"], ["bottomLeft", "up"], ["topLeft", "down"]]) {
    const p = await b.newPage({ viewport: { width: 640, height: 400 } }); p.on("pageerror", (e) => errs.push(String(e)));
    await p.addInitScript(([anchor, dir, btn]) => { window.__settings = { docksAll: true, docks: [
      { id: "r", dockMode: "hover", dockAnchor: anchor, rollDir: dir, dockX: 100, dockY: 10, zoneW: 120, zoneH: 40, showZone: true, tabShow: true, customButtons: btn },
      { id: "s", dockAnchor: anchor, dockX: 300, dockY: 60, customButtons: btn }] }; }, [anchor, dir, btn]);
    await p.goto("file://" + __dirname + "/page.html"); await p.evaluate(() => window.__mount()); await p.waitForTimeout(700);
    const want = (W, H) => [anchor.endsWith("Right") ? W - 220 : 100, anchor.startsWith("bottom") ? H - 50 : 10];
    const tab = () => p.evaluate(() => { const r = document.querySelector("[data-ma-tab]").getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top)]; });
    const line = [anchor];
    for (const [W, H] of [[1280, 800], [1503, 847], [640, 400]]) {
      await p.mouse.move(W / 2, H / 2); await p.setViewportSize({ width: W, height: H }); await p.waitForTimeout(250);
      const t = await tab(), w = want(W, H); await p.mouse.move(t[0] + 60, t[1] + 20); await p.waitForTimeout(450);
      const out = await p.evaluate(() => { const e = document.querySelector('[data-ma-dock="0"]'); const r = e.getBoundingClientRect(); return [e.style.visibility, r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, Math.round(Math.abs((r.left + r.right) / 2 - (document.querySelector("[data-ma-tab]").getBoundingClientRect().left + 60)))]; });
      line.push(`${W}x${H}: spot right ${String(t) === String(w)}, rolls out there ${out[0] === "visible"}, dock on screen ${out[1]}, centred ${out[2] <= 1}`);
      await p.mouse.move(W / 2, H / 2); await p.waitForTimeout(1500);
    }
    console.log(line.join(" | ")); await p.close();
  }
  console.log("errors:", errs.length ? errs : "none"); await b.close();
})();
