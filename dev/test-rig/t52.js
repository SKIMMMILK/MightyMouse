// 18r: a dock saved before Button Gaps existed shows 0 (not null) and keeps the normal gap; Default marker at 0.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 5000 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { window.__settings = { dockEnabled: true, dockVertical: true, extraDocks: [{ id: "old", dockEnabled: true, dockArrows: false, qamButton: false, dockOsk: false, dockGhost: true, dockShade: "light", dockIntensity: 50, dockMode: "always", dockAnchor: "topRight", dockX: 390, dockY: 4, rollDir: "down", rollDelay: 2500, zoneW: 120, zoneH: 40, showZone: false, customButtons: [{ id: "c", label: "", keys: ["MUTE"] }, { id: "d", label: "", keys: ["PLAYPAUSE"] }], dockName: "", dockVertical: false, dockAlign: "start" }] }; });
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { window.__mount(); const c = document.getElementById("content"); c.style.top = "0px"; c.style.width = "360px"; window.__root = window.__R.createRoot(c); window.__root.render(window.__plugin.content); });
  await p.waitForTimeout(500);
  console.log("old dock's gap on screen:", await p.evaluate(() => { const r = Array.from(document.querySelectorAll('[data-ma-dock="1"] button')).map((x) => x.getBoundingClientRect()); return Math.round(r[1].left - r[0].right); }));
  const bar = (t, first) => p.evaluate(([t, first]) => { const b = Array.from(document.querySelectorAll("#content button")).filter((x) => x.textContent.replace("▸", "").trim() === t); (first ? b[0] : b[b.length - 1]).click(); }, [t, first]);
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Dock"]').click()); await p.waitForTimeout(450);
  await bar("Main Dock", true); await p.waitForTimeout(400); await bar("Dock Appearance", true); await p.waitForTimeout(400); await bar("Advanced Appearance Settings", true); await p.waitForTimeout(300);
  // (19i) one dock section open at a time: read the Main Dock now, Dock 2 after opening it
  const gaps1 = await p.evaluate(() => Array.from(document.querySelectorAll("#content [data-label]")).filter((x) => x.getAttribute("data-label") === "Button Gaps").map((x) => `${x.getAttribute("data-value")} / ${x.getAttribute("data-reset")}`));
  const align1 = await p.evaluate(() => Array.from(document.querySelectorAll("#content [data-opts]")).some((x) => x.textContent.startsWith("Button Alignment")));
  await bar("Dock 2"); await p.waitForTimeout(400); await bar("Dock Appearance"); await p.waitForTimeout(400); await bar("Advanced Appearance Settings"); await p.waitForTimeout(300); // (19a) advanced
  console.log("Button Gaps sliders (value / reset):", JSON.stringify([...gaps1, ...await p.evaluate(() => Array.from(document.querySelectorAll("#content [data-label]")).filter((x) => x.getAttribute("data-label") === "Button Gaps").map((x) => `${x.getAttribute("data-value")} / ${x.getAttribute("data-reset")}`))]));
  console.log("Button Alignment is a dropdown again:", align1 || await p.evaluate(() => Array.from(document.querySelectorAll("#content [data-opts]")).some((x) => x.textContent.startsWith("Button Alignment"))));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
