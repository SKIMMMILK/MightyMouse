// 18g: a collapsible bar has Steam's divider under it only while shut.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 4000 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { window.__settings = { dockEnabled: true, extraDocks: [{ id: "x1", dockEnabled: true, dockArrows: false, qamButton: false, dockOsk: false, dockGhost: true, dockShade: "light", dockIntensity: 50, dockMode: "always", dockAnchor: "topRight", dockX: 355, dockY: 5, rollDir: "down", rollDelay: 2500, zoneW: 120, zoneH: 40, showZone: false, customButtons: [], dockName: "", dockVertical: false, dockAlign: "start", dockScale: 100 }] }; });
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { const c = document.getElementById("content"); c.style.top = "0px"; window.__root = window.__R.createRoot(c); window.__root.render(window.__plugin.content); });
  await p.waitForTimeout(500);
  const sep = (t) => p.evaluate((t) => { const el = Array.from(document.querySelectorAll("#content button.bi")).find((x) => x.textContent.replace("▸", "").trim() === t); let f = el[Object.keys(el).find((x) => x.startsWith("__reactFiber"))]; while (f && !(f.memoizedProps && "bottomSeparator" in f.memoizedProps)) f = f.return; return f ? f.memoizedProps.bottomSeparator : "?"; }, t);
  const click = (t) => p.evaluate((t) => Array.from(document.querySelectorAll("#content button.bi")).find((x) => x.textContent.replace("▸", "").trim() === t).click(), t);
  // (20h) one main section open at a time; Chord Customization is gone
  for (const [sec, t] of [["Mouse Navigation", "Arrow Appearance and Customization"], ["Dock", "Main Dock"], ["Dock", "Dock 2"]]) {
    if (await p.evaluate((sec) => !!document.querySelector(`#content .dlg[aria-label="Show ${sec}"]`), sec)) { await p.evaluate((sec) => document.querySelector(`#content .dlg[aria-label="Show ${sec}"]`).click(), sec); await p.waitForTimeout(450); }
    const shut = await sep(t); await click(t); await p.waitForTimeout(300); const open = await sep(t);
    console.log(`${t}: shut=${shut} open=${open}`);
  }
  // (19e) the "Dock Appearance, Location and Customization" group is gone (its groups sit in the dock's section)
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
