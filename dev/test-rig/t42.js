// 18f: "Show Any/All Docks" (only with 2+ docks) and the Main Dock's own collapsible bar (only with 2+ docks).
const { chromium } = require("playwright");
const extra = { id: "x1", dockEnabled: true, dockArrows: false, qamButton: false, dockOsk: false, dockGhost: true, dockShade: "light", dockIntensity: 50, dockMode: "always", dockAnchor: "topRight", dockX: 355, dockY: 5, rollDir: "down", rollDelay: 2500, zoneW: 120, zoneH: 40, showZone: false, customButtons: [{ id: "c", label: "", keys: ["MUTE"] }], dockName: "", dockVertical: false, dockAlign: "start", dockScale: 100 };
const run = async (settings, steps) => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 4000 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript((st) => { window.__settings = st; }, settings);
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { window.__mount(); const c = document.getElementById("content"); c.style.top = "0px"; c.style.width = "320px"; window.__root = window.__R.createRoot(c); window.__root.render(window.__plugin.content); });
  await p.waitForTimeout(500);
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Dock"]').click() /* 20h: one main section open at a time */); await p.waitForTimeout(450);
  const look = () => p.evaluate(() => {
    const sec = Array.from(document.querySelectorAll("#content .pst")).find((t) => t.textContent === "Dock").closest(".ps");
    const labels = Array.from(sec.querySelectorAll("[data-label], button.bi, button.dlg")).map((e) => e.getAttribute("data-label") || e.textContent.trim()).filter((t) => t && !/^$/.test(t));
    return { panel: labels.slice(0, 7), docksOnScreen: document.querySelectorAll("[data-ma-dock]").length };
  });
  await steps(p, look);
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
};
(async () => {
  await run({ dockEnabled: true }, async (p, look) => console.log("only Main Dock:", JSON.stringify(await look())));
  await run({ dockEnabled: true, extraDocks: [extra] }, async (p, look) => {
    console.log("two docks:", JSON.stringify(await look()));
    // (20g) the Dock section's own switch, next to its title, replaced "Turn on Docks"
    const toggle = (v) => p.evaluate((v) => { const sw = Array.from(document.querySelectorAll("#content button.tgl")).find((b) => b.parentElement.textContent.trim() === "Dock"); if ((sw.getAttribute("aria-pressed") === "true") !== v) sw.click(); }, v);
    await toggle(false); await p.waitForTimeout(400);
    console.log("all docks off:", JSON.stringify(await look()));
    await toggle(true); await p.waitForTimeout(400);
    console.log("back on:", JSON.stringify(await look()));
    await p.evaluate(() => { const b = Array.from(document.querySelectorAll("#content button.bi")).find((x) => x.textContent.replace("▸", "").trim() === "Main Dock"); b.click(); }); await p.waitForTimeout(400);
    console.log("Main Dock opened:", JSON.stringify(await look()));
  });
  // switch left off, then back to one dock: the Main Dock still shows (the switch only counts with 2+ docks)
  await run({ dockEnabled: true, docksAll: false }, async (p, look) => console.log("one dock, switch saved off:", JSON.stringify(await look())));
})();
