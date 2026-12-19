// 19g: on a fractional screen scale (1.46, as on a Legion Go) every dock edge lands on a whole screen pixel: rows
// and columns, all corners, with a backdrop, rolled out.
// 19h/19i: an opened dock group's bar moves up with the panel as the group above it closes, but stops two bar heights below the top
// of the screen (19i; 19h stopped at the very top) (it used to stay put).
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
  // opening a group under a tall open one: the panel moves up, the opened bar stops at the top of the screen
  // (room below the panel, as in Steam's long Quick Access panel, so the page can scroll freely)
  await p.evaluate(() => document.body.appendChild(Object.assign(document.createElement("div"), { style: "height:4000px" })));
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Dock"]').click()); await p.waitForTimeout(450);
  await p.evaluate(() => window.__openBar("Dock 1")); await p.waitForTimeout(450);
  const barTop = (t) => p.evaluate((t) => Array.from(document.querySelectorAll("#content button")).find((x) => x.textContent.replace("▸", "").trim() === t).getBoundingClientRect().top, t);
  const clickBar = (t) => p.evaluate((t) => Array.from(document.querySelectorAll("#content button")).find((x) => x.textContent.replace("▸", "").trim() === t).click(), t);
  const scrollBarTo = async (t, y) => { const y0 = await barTop(t); await p.evaluate((v) => window.scrollTo(0, v), y0 + await p.evaluate(() => scrollY) - y); await p.waitForTimeout(200); };
  await p.evaluate(() => window.__openBar("Dock Appearance")); await p.waitForTimeout(450);
  await p.evaluate(() => Array.from(document.querySelectorAll("#content button")).find((x) => x.textContent.trim() === "Advanced Appearance Settings").click()); await p.waitForTimeout(400);
  await scrollBarTo("Custom Buttons", 130); // near the top: the closing group above would take it past its stopping point
  let before = await barTop("Custom Buttons");
  await clickBar("Custom Buttons"); await p.waitForTimeout(900);
  console.log(`Custom Buttons bar on screen before opening it: ${Math.round(before)} px, after Dock Appearance (above, tall) closed: ${Math.round(await barTop("Custom Buttons"))} px (stops two bar heights below the top of the screen)`);
  // a short group above closing: the opened bar just moves up with the panel, as before 19g
  await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(200);
  await clickBar("Dock Location"); await p.waitForTimeout(600);
  await scrollBarTo("Dock Appearance", 600);
  before = await barTop("Dock Appearance");
  const locH = await p.evaluate(() => { const bars = Array.from(document.querySelectorAll("#content button")); const a = bars.find((x) => x.textContent.replace("▸", "").trim() === "Dock Location").getBoundingClientRect(); const b2 = bars.find((x) => x.textContent.replace("▸", "").trim() === "Dock Appearance").getBoundingClientRect(); return b2.top - a.bottom; });
  await clickBar("Dock Appearance"); await p.waitForTimeout(900);
  console.log(`Dock Appearance bar before opening it: ${Math.round(before)} px (Dock Location above it open, ${Math.round(locH)} px of settings), after Dock Location closed: ${Math.round(await barTop("Dock Appearance"))} px`);
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
