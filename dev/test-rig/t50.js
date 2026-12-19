// 18p: "Collapse This Section" in Arrow Appearance; dock closers only while that dock's settings group is open; 17-char names.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 6000 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { window.__settings = { dockEnabled: true, extraDocks: [{ id: "x1", dockEnabled: true, dockArrows: false, qamButton: false, dockOsk: false, dockGhost: true, dockShade: "light", dockIntensity: 50, dockMode: "always", dockAnchor: "topRight", dockX: 390, dockY: 4, rollDir: "down", rollDelay: 2500, zoneW: 120, zoneH: 40, showZone: false, customButtons: [], dockName: "A Very Long Dock Name Here", dockVertical: false, dockAlign: "start", dockScale: 100 }] }; });
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { const c = document.getElementById("content"); c.style.top = "0px"; c.style.width = "360px"; window.__root = window.__R.createRoot(c); window.__root.render(window.__plugin.content); });
  await p.waitForTimeout(500);
  const btns = () => p.evaluate(() => Array.from(document.querySelectorAll("#content button.bi")).map((x) => x.textContent.replace("▸", "").trim()).filter((t) => /^Collapse|Long|Main Dock$/.test(t)));
  const bar = (t, first) => p.evaluate(([t, first]) => { const b = Array.from(document.querySelectorAll("#content button")).filter((x) => x.textContent.replace("▸", "").trim() === t); (first ? b[0] : b[b.length - 1]).click(); }, [t, first]);
  const hdr = (n) => p.evaluate((n) => document.querySelector(`#content .dlg[aria-label="Show ${n}"]`).click(), n);
  await hdr("Mouse Navigation"); await p.waitForTimeout(450); await bar("Arrow Appearance and Customization"); await p.waitForTimeout(450);
  console.log("arrows open:", JSON.stringify(await btns()));
  await bar("Collapse This Section"); await p.waitForTimeout(450);
  console.log("after it: arrows shut", await p.evaluate(() => !document.querySelector('#content [data-label="Arrow Tint Intensity"]')), "| Mouse Navigation still open", await p.evaluate(() => !!document.querySelector('#content .dlg[aria-label="Hide Mouse Navigation"]')));
  await hdr("Dock"); await p.waitForTimeout(450); await bar("Main Dock", true); await p.waitForTimeout(450);
  console.log("Main Dock open, its settings group shut:", JSON.stringify(await btns()));
    await bar("Dock Location", true); await p.waitForTimeout(450); // (19e) one of the dock's own groups
    console.log("its settings group open:", JSON.stringify(await btns()));
  console.log("long name shown as:", JSON.stringify(await p.evaluate(() => Array.from(document.querySelectorAll("#content button.bi")).map((x) => x.textContent.replace("▸", "").trim()).find((t) => t.startsWith("A Very")))));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
