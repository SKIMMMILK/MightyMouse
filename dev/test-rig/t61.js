// 19g: on a fractional screen scale (1.46, as on a Legion Go) every dock edge lands on a whole screen pixel: rows
// and columns, all corners, with a backdrop, rolled out; an opened dock group's bar stays put while the others close.
const { chromium } = require("playwright");
const DPR = 1.46;
(async () => {
  const b = await chromium.launch(); const errs = [];
  const keys = ["MUTE", "VOLUMEDOWN", "BRIGHTNESSUP", "NEXTSONG"].map((k, i) => ({ id: "k" + i, label: "", keys: [k] }));
  const docks = [
    { id: "a", dockAnchor: "topRight", dockX: 390, dockY: 5, customButtons: keys },
    { id: "b", dockAnchor: "bottomLeft", dockX: 240, dockY: 1, dockBackdrop: true, customButtons: keys },
    { id: "c", dockAnchor: "topLeft", dockX: 310, dockY: 120, dockVertical: true, dockGap: 3, customButtons: keys },
    { id: "d", dockAnchor: "bottomRight", dockX: 575, dockY: 1, dockMode: "hover", rollDir: "up", dockBackdrop: true, customButtons: keys },
  ];
  const p = await b.newPage({ viewport: { width: 1500, height: 850 }, deviceScaleFactor: DPR }); p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript((d) => { window.__settings = { docksAll: true, docks: d }; }, docks);
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { window.__mount(); const c = document.getElementById("content"); c.style.top = "0px"; c.style.width = "360px"; window.__R.createRoot(c).render(window.__plugin.content); });
  await p.waitForTimeout(700);
  // roll the hover dock out
  const z = await p.evaluate(() => [innerWidth - 575 - 60, innerHeight - 1 - 20]); await p.mouse.move(z[0], z[1]); await p.waitForTimeout(500);
  console.log(await p.evaluate((dpr) => Array.from(document.querySelectorAll("[data-ma-dock]")).map((d) => {
    const off = (v) => Math.abs(v * dpr - Math.round(v * dpr));
    const edges = []; for (const el of [d, ...d.querySelectorAll("button")]) { const r = el.getBoundingClientRect(); edges.push(r.left, r.top, r.right, r.bottom); }
    const worst = Math.max(...edges.map(off)); const r = d.querySelector("button").getBoundingClientRect();
    return `dock ${d.getAttribute("data-ma-dock")}: ${edges.length / 4 - 1} buttons, worst edge ${worst.toFixed(3)} screen px off a whole pixel | first button at ${r.left.toFixed(3)},${r.top.toFixed(3)} size ${r.width.toFixed(3)}x${r.height.toFixed(3)}`;
  }).join("\n"), DPR));
  // keep the bar in place
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Dock"]').click()); await p.waitForTimeout(450);
  await p.evaluate(() => window.__openBar("Dock 1")); await p.waitForTimeout(450);
  const barTop = (t) => p.evaluate((t) => Array.from(document.querySelectorAll("#content button")).find((x) => x.textContent.replace("▸", "").trim() === t).getBoundingClientRect().top, t);
  await p.evaluate(() => window.__openBar("Dock Appearance")); await p.waitForTimeout(450);
  await p.evaluate(() => Array.from(document.querySelectorAll("#content button")).find((x) => x.textContent.trim() === "Advanced Appearance Settings").click()); await p.waitForTimeout(400);
  const y0 = await barTop("Custom Buttons");
  await p.evaluate((y) => window.scrollTo(0, y - 300), y0 + await p.evaluate(() => scrollY)); await p.waitForTimeout(200);
  const before = await barTop("Custom Buttons");
  await p.evaluate(() => Array.from(document.querySelectorAll("#content button")).find((x) => x.textContent.replace("▸", "").trim() === "Custom Buttons").click()); await p.waitForTimeout(800);
  console.log(`Custom Buttons bar on screen before opening it: ${Math.round(before)} px, after Dock Appearance (above, tall) closed: ${Math.round(await barTop("Custom Buttons"))} px`);
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
