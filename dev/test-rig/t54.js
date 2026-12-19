// 18t: a roll-out dock rolls out (no breathing) while any of its settings are hovered; lingers ~1 s.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 5000 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { window.__settings = { dockEnabled: true, extraDocks: [{ id: "r1", dockEnabled: true, dockArrows: false, qamButton: false, dockOsk: false, dockGhost: true, dockShade: "light", dockIntensity: 50, dockMode: "hover", dockAnchor: "topRight", dockX: 390, dockY: 4, rollDir: "down", rollDelay: 1000, zoneW: 120, zoneH: 40, showZone: false, customButtons: [{ id: "c", label: "", keys: ["MUTE"] }], dockName: "Roll", dockVertical: false, dockAlign: "start", dockScale: 100, dockBackdrop: true }] }; });
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { window.__mount(); const c = document.getElementById("content"); c.style.top = "0px"; c.style.width = "360px"; window.__root = window.__R.createRoot(c); window.__root.render(window.__plugin.content); });
  await p.waitForTimeout(500);
  const state = () => p.evaluate(() => { const d = document.querySelector('[data-ma-dock="1"]'); return `${getComputedStyle(d).visibility}${d.querySelector(".ma-breathe") ? " +breathing" : ""}`; });
  const bar = (t) => p.evaluate((t) => Array.from(document.querySelectorAll("#content button")).filter((x) => x.textContent.replace("▸", "").trim() === t).pop().click(), t);
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Dock"]').click()); await p.waitForTimeout(450);
  await bar("Main Dock"); await p.waitForTimeout(450); // (19i: one dock section open at a time)
  console.log("nothing hovered:", await state());
  const hoverRow = (dockIdx) => p.evaluate((dockIdx) => { const t = Array.from(document.querySelectorAll('#content [data-label="Show this Dock"]'))[dockIdx]; t.dispatchEvent(new MouseEvent("mouseover", { bubbles: true, relatedTarget: document.body })); }, dockIdx);
  const leaveRow = (dockIdx) => p.evaluate((dockIdx) => { const t = Array.from(document.querySelectorAll('#content [data-label="Show this Dock"]'))[dockIdx]; t.dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body })); }, dockIdx);
  await hoverRow(0); await p.waitForTimeout(400);
  console.log("Main Dock's settings hovered:", await state());
  await leaveRow(0); await bar("Roll"); await p.waitForTimeout(450); await hoverRow(0); await p.waitForTimeout(400);
  console.log("Roll's settings hovered:", await state());
  await leaveRow(0); await p.waitForTimeout(500);
  console.log("0.5 s after leaving:", await state());
  await p.waitForTimeout(1000);
  console.log("1.5 s after leaving:", await state());
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
