// 18g: a collapsible bar has Steam's divider under it only while shut.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 4000 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { window.__settings = { dockEnabled: true, extraDocks: [{ id: "x1", dockEnabled: true, dockArrows: false, qamButton: false, dockOsk: false, dockGhost: true, dockShade: "light", dockIntensity: 50, dockMode: "always", dockAnchor: "topRight", dockX: 355, dockY: 5, rollDir: "down", rollDelay: 2500, zoneW: 120, zoneH: 40, showZone: false, customButtons: [], dockName: "", dockVertical: false, dockAlign: "start", dockScale: 100 }] }; });
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { const c = document.getElementById("content"); c.style.top = "0px"; window.__root = window.__R.createRoot(c); window.__root.render(window.__plugin.content); });
  await p.waitForTimeout(500);
  await p.evaluate(() => document.querySelectorAll('#content .dlg[aria-label^="Show "]').forEach((b) => b.click())); await p.waitForTimeout(450);
  const sep = (t) => p.evaluate((t) => { const el = Array.from(document.querySelectorAll("#content button.bi")).find((x) => x.textContent.replace("▸", "").trim() === t); let f = el[Object.keys(el).find((x) => x.startsWith("__reactFiber"))]; while (f && !(f.memoizedProps && "bottomSeparator" in f.memoizedProps)) f = f.return; return f ? f.memoizedProps.bottomSeparator : "?"; }, t);
  const click = (t) => p.evaluate((t) => Array.from(document.querySelectorAll("#content button.bi")).find((x) => x.textContent.replace("▸", "").trim() === t).click(), t);
  for (const t of ["Arrow Appearance and Customization", "Chord Customization", "Main Dock", "Dock 2"]) {
    const shut = await sep(t); await click(t); await p.waitForTimeout(300); const open = await sep(t);
    console.log(`${t}: shut=${shut} open=${open}`);
  }
  const t = "Dock Appearance, Location and Customization";
  const shut = await sep(t); await click(t); await p.waitForTimeout(300);
  console.log(`${t}: shut=${shut} open=${await sep(t)}`);
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
