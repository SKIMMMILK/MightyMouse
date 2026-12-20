// 19j: hovering dock buttons redraws nothing (shape and highlight are layers that only fade), ghost and breathing
// still work; a group's bottom "Collapse ..." button brings its bar back on screen near the top; an open inner
// dock group leaves some room after its last row.
const { chromium } = require("playwright"); const fs = require("fs");
(async () => {
  const b = await chromium.launch(); const errs = [];
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } }); p.on("pageerror", (e) => errs.push(String(e)));
  const keys = ["MUTE", "VOLUMEDOWN", "VOLUMEUP", "PLAYPAUSE"].map((k, i) => ({ id: "k" + i, label: "", keys: [k] }));
  await p.addInitScript((k) => { window.__settings = { docksAll: true, arrows: true, clockButton: false, docks: [
    { id: "a", dockAnchor: "topRight", dockX: 390, dockY: 5, dockGap: 6, customButtons: k },
    { id: "g", dockAnchor: "bottomRight", dockX: 390, dockY: 1, dockGhost: true, customButtons: k.slice(0, 2) }] }; }, keys);
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { window.__mount(); const c = document.getElementById("content"); c.style.top = "0px"; c.style.width = "360px"; window.__R.createRoot(c).render(window.__plugin.content); });
  await p.waitForTimeout(1500);
  const r = await p.evaluate(() => { const x = document.querySelector('[data-ma-dock="0"]').getBoundingClientRect(); return [x.left - 10, x.right + 10, x.top + x.height / 2]; });
  await b.startTracing(p, { path: "/tmp/t63-trace.json", categories: ["devtools.timeline", "disabled-by-default-devtools.timeline"] });
  let x = r[0], d = 1; const end = Date.now() + 2000; while (Date.now() < end) { x += d * 3; if (x > r[1] || x < r[0]) d = -d; await p.mouse.move(x, r[2]); await p.waitForTimeout(8); }
  await b.stopTracing(); const tr = JSON.parse(fs.readFileSync("/tmp/t63-trace.json")).traceEvents; fs.unlinkSync("/tmp/t63-trace.json");
  console.log("paints while sweeping across a dock for 2 s:", tr.filter((e) => e.name === "Paint" && e.ph === "X").length);
  const look = (dock) => p.evaluate((dock) => { const bt = document.querySelector(`[data-ma-dock="${dock}"] .ma-btn`); const o = (c) => getComputedStyle(bt.querySelector(c)); return `shape ${o(".ma-bgl").opacity} (${o(".ma-bgl").backgroundColor}), highlight ${o(".ma-hl").opacity} (${o(".ma-hl").backgroundColor})`; }, dock);
  const hover = async (dock) => { const q = await p.evaluate((dock) => { const x = document.querySelector(`[data-ma-dock="${dock}"] .ma-btn`).getBoundingClientRect(); return [x.left + 5, x.top + 5]; }, dock); await p.mouse.move(q[0], q[1]); await p.waitForTimeout(300); };
  await p.mouse.move(640, 400); await p.waitForTimeout(300);
  console.log("dock at rest:", await look(0)); await hover(0); console.log("dock hovered:", await look(0));
  await p.mouse.move(640, 400); await p.waitForTimeout(300);
  console.log("ghost dock at rest:", await look(1)); await hover(1); console.log("ghost dock hovered:", await look(1));
  await p.mouse.move(640, 400);
  // settings: bottom Collapse button and room after an open inner group
  const click = (t) => p.evaluate((t) => Array.from(document.querySelectorAll("#content button")).find((x) => x.textContent.replace("▸", "").trim() === t).click(), t);
  const top = (t) => p.evaluate((t) => Array.from(document.querySelectorAll("#content button")).find((x) => x.textContent.replace("▸", "").trim() === t).getBoundingClientRect().top, t);
  await p.evaluate(() => document.body.appendChild(Object.assign(document.createElement("div"), { style: "height:4000px" })));
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Dock"]').click()); await p.waitForTimeout(450);
  await p.evaluate(() => window.__openBar("Dock 1")); await p.waitForTimeout(450);
  await click("Custom Buttons"); await p.waitForTimeout(800);
  console.log("room after the last row of the open inner groups:", await p.evaluate(() => Array.from(document.querySelectorAll("#content div")).filter((x) => x.style.paddingBottom === "12px").length), "group(s) with 12 px");
  // the inner group's own bottom Collapse button, scrolled far down
  const closer = await p.evaluate(() => { const b2 = Array.from(document.querySelectorAll("#content button")).filter((x) => /^Collapse this Custom Buttons List|^Collapse Custom Buttons/.test(x.textContent.trim())); return b2.length ? b2[0].textContent.trim() : null; });
  if (closer) {
    const y = await p.evaluate((t) => Array.from(document.querySelectorAll("#content button")).find((x) => x.textContent.trim() === t).getBoundingClientRect().top + scrollY, closer);
    const barY = await top("Custom Buttons") + await p.evaluate(() => scrollY);
    await p.evaluate((v) => window.scrollTo(0, v), barY + 150); await p.waitForTimeout(200); // bar off the top
    console.log(`Custom Buttons bar before "${closer}": ${Math.round(await top("Custom Buttons"))} px`);
    await p.evaluate((t) => Array.from(document.querySelectorAll("#content button")).find((x) => x.textContent.trim() === t).click(), closer); await p.waitForTimeout(900);
    console.log("after it:", Math.round(await top("Custom Buttons")), "px (on screen, two bar heights down)");
  } else console.log("no bottom Collapse button in Custom Buttons on this page");
  // 19k: no outline on buttons unless Stroke is on; hiding advanced settings brings Dock Appearance's bar near the top
  console.log("outline on a dark button (Stroke off):", await p.evaluate(() => { const bt = document.querySelector('[data-ma-dock="0"] .ma-btn'); return [".ma-bgl", ".ma-hl"].map((c) => getComputedStyle(bt.querySelector(c)).boxShadow).join(" / "); }));
  await click("Dock Appearance"); await p.waitForTimeout(800);
  await click("Advanced Appearance Settings"); await p.waitForTimeout(300);
  for (const y of [500, -100]) {
    if (!(await p.evaluate(() => Array.from(document.querySelectorAll("#content button")).some((x) => x.textContent.trim() === "Hide Advanced Appearance Settings")))) { await click("Advanced Appearance Settings"); await p.waitForTimeout(300); }
    const ay = await top("Dock Appearance") + await p.evaluate(() => scrollY);
    await p.evaluate((v) => window.scrollTo(0, v), ay - y); await p.waitForTimeout(200);
    const before = await top("Dock Appearance");
    await p.evaluate(() => Array.from(document.querySelectorAll("#content button")).find((x) => x.textContent.trim() === "Hide Advanced Appearance Settings").click()); await p.waitForTimeout(800);
    console.log(`Dock Appearance bar at ${Math.round(before)} px, after Hide Advanced Appearance Settings: ${Math.round(await top("Dock Appearance"))} px`);
  }
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
