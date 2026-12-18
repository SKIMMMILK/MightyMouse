// Arrows on All Rows Always Visible: arrows on every row, same arrows when hovered, hidden by keyboard/controller.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { window.__settings = { arrows: true, arrowsAll: true, dockEnabled: false, clockButton: false }; });
  await p.goto("file://" + __dirname + "/page4.html"); await p.waitForTimeout(300);
  await p.evaluate(() => window.__mount()); await p.waitForTimeout(1800);
  const arrows = () => p.evaluate(() => Array.from(document.querySelectorAll(".ma-ra")).map((a) => { const r = a.getBoundingClientRect(); return `${a.classList.contains("ma-ra-l") ? "L" : "R"}@${Math.round(r.top)}-${Math.round(r.bottom)} x${Math.round(r.left)} ${getComputedStyle(a).opacity === "1" ? "on" : "off"}`; }));
  console.log("no hover, all rows:", JSON.stringify(await arrows()));
  // click row 2's right arrow (not hovered) -> row 2 scrolls, its left arrow appears
  await p.evaluate(() => { const a = Array.from(document.querySelectorAll(".ma-ra-r")).find((x) => { const r = x.getBoundingClientRect(); return r.top > 290 && r.top < 500; }); a.dataset.mark = "r2r"; });
  const r2r = await p.evaluate(() => { const r = document.querySelector('[data-mark="r2r"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await p.mouse.move(r2r.x, r2r.y); await p.waitForTimeout(300); await p.mouse.down(); await p.waitForTimeout(60); await p.mouse.up(); await p.waitForTimeout(1200);
  console.log("row scroll after click:", JSON.stringify(await p.evaluate(() => ["r1", "r2", "r3"].map((id) => Math.round(document.getElementById(id).scrollLeft)))));
  console.log("after click:", JSON.stringify(await arrows()));
  // hover row 1: its right arrow stays the same element, same place
  await p.evaluate(() => { const a = Array.from(document.querySelectorAll(".ma-ra-r")).find((x) => x.getBoundingClientRect().top < 280); a.dataset.mark = "r1r"; window.__r1 = JSON.stringify(a.getBoundingClientRect()); });
  await p.mouse.move(640, 140); await p.waitForTimeout(800);
  console.log("hover row 1: same button kept:", await p.evaluate(() => !!document.querySelector('[data-mark="r1r"]')), "| same place:", await p.evaluate(() => { const a = document.querySelector('[data-mark="r1r"]'); return a && JSON.stringify(a.getBoundingClientRect()) === window.__r1; }));
  await p.mouse.move(640, 790); await p.waitForTimeout(800);
  console.log("mouse off rows, row 1 kept:", await p.evaluate(() => !!document.querySelector('[data-mark="r1r"]')), "| count:", (await arrows()).length);
  // keyboard navigation hides all, a real mouse move brings them back
  await p.keyboard.press("ArrowRight"); await p.waitForTimeout(500);
  console.log("after keyboard:", JSON.stringify((await arrows()).map((a) => a.split(" ").pop())));
  await p.evaluate(() => document.dispatchEvent(new MouseEvent("mousemove", { clientX: 640, clientY: 790, screenX: 640, screenY: 790 }))); await p.waitForTimeout(300);
  console.log("same-spot mouse event (scroll echo) keeps hidden:", JSON.stringify((await arrows()).map((a) => a.split(" ").pop())));
  await p.mouse.move(600, 780); await p.waitForTimeout(500);
  console.log("after real mouse move:", JSON.stringify((await arrows()).map((a) => a.split(" ").pop())));
  // controller (Steam gamepad event) hides too
  await p.evaluate(() => document.body.dispatchEvent(new CustomEvent("vgp_onbuttondown", { bubbles: true }))); await p.waitForTimeout(400);
  console.log("after controller:", JSON.stringify((await arrows()).map((a) => a.split(" ").pop())));
  await p.mouse.move(620, 785); await p.waitForTimeout(400);
  // focus moving tile to tile with no mouse use for a second
  await p.waitForTimeout(1100);
  await p.evaluate(() => { const t = document.querySelectorAll("#r3 .tile"); t[0].focus(); t[1].focus(); }); await p.waitForTimeout(400);
  console.log("after focus tile->tile:", JSON.stringify((await arrows()).map((a) => a.split(" ").pop())));
  await p.mouse.move(640, 790); await p.waitForTimeout(400);
  // switching the setting off: only the hovered row has arrows
  await p.evaluate(() => window.__setSettings ? 0 : 0);
  await p.evaluate(() => { window.__calls = []; });
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
