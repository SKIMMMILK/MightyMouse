// 18i: everything starts closed; endLine groups draw one divider (under the bar shut, below the contents open).
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 5000 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { window.__settings = { dockEnabled: true, customButtons: [{ id: "a", label: "", keys: ["MUTE"] }], extraDocks: [{ id: "x1", dockEnabled: true, dockArrows: false, qamButton: false, dockOsk: false, dockGhost: true, dockShade: "light", dockIntensity: 50, dockMode: "always", dockAnchor: "topRight", dockX: 390, dockY: 4, rollDir: "down", rollDelay: 2500, zoneW: 120, zoneH: 40, showZone: false, customButtons: [], dockName: "", dockVertical: false, dockAlign: "start", dockScale: 100 }] }; });
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { const c = document.getElementById("content"); c.style.top = "0px"; c.style.width = "360px"; window.__root = window.__R.createRoot(c); window.__root.render(window.__plugin.content); });
  await p.waitForTimeout(500);
  console.log("sections at start:", JSON.stringify(await p.evaluate(() => Array.from(document.querySelectorAll("#content .dlg[aria-label]")).map((x) => x.getAttribute("aria-label")))));
  // our lines: 1px divs with the divider colour
  const lineAfter = (t) => p.evaluate((t) => {
    const bar = Array.from(document.querySelectorAll("#content button.bi")).find((x) => x.textContent.replace("▸", "").trim() === t);
    const lines = Array.from(document.querySelectorAll("#content div")).filter((d) => d.style.height === "1px" && d.style.background.includes("0.1"));
    const br = bar.getBoundingClientRect();
    const below = lines.map((l) => l.getBoundingClientRect().top).filter((y) => y >= br.bottom - 1).sort((a, b) => a - b);
    return below.length ? Math.round(below[0] - br.bottom) : null;
  }, t);
  const click = (sel) => p.evaluate((sel) => document.querySelector(sel).click(), sel);
  const clickBar = (t) => p.evaluate((t) => Array.from(document.querySelectorAll("#content button.bi")).find((x) => x.textContent.replace("▸", "").trim() === t).click(), t);
  await click('#content .dlg[aria-label="Show Mouse Navigation"]'); await click('#content .dlg[aria-label="Show In-Game Steam Menu"]'); await click('#content .dlg[aria-label="Show Dock"]'); await p.waitForTimeout(500);
  for (const t of ["Arrow Appearance and Customization", "Chord Customization", "Dock 2"]) {
    const shut = await lineAfter(t); await clickBar(t); await p.waitForTimeout(500); const open = await lineAfter(t);
    console.log(`${t}: line ${shut}px under the bar when shut, ${open}px below the bar when open (after its contents)`);
  }
  await clickBar("Main Dock"); await p.waitForTimeout(400);
  const t = "Dock Appearance, Location and Customization";
  const shut = await p.evaluate(() => 0); await p.evaluate((t) => { const b = Array.from(document.querySelectorAll("#content button.bi")).filter((x) => x.textContent.replace("▸", "").trim() === t); b[0].click(); }, t); await p.waitForTimeout(500);
  console.log("lines in the panel now:", await p.evaluate(() => Array.from(document.querySelectorAll("#content div")).filter((d) => d.style.height === "1px" && d.style.background.includes("0.1")).length));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
