const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  // (19d) the dock these tests click: the old default (‹ ··· › ⌨), with Quick Access second; a fresh install's
  // dock is now Home, Library, Quick Access, Keyboard
  await p.addInitScript(() => { window.__settings = window.__settings || { dockArrows: true, qamButton: true, dockOsk: true }; });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.goto("file://" + __dirname + "/page.html");
  await p.waitForTimeout(300);
  await p.evaluate(() => window.__mount());
  await p.waitForTimeout(600);
  const btns = () => p.evaluate(() => document.querySelectorAll("[data-ma-root] .ma-btn").length);
  console.log("dock buttons:", await btns());
  // keyboard flag
  await p.evaluate(() => (window.VirtualKeyboardManager = { IsShowingVirtualKeyboard: true }));
  await p.waitForTimeout(600); console.log("flag up -> buttons:", await btns());
  await p.evaluate(() => (window.VirtualKeyboardManager.IsShowingVirtualKeyboard = false));
  await p.waitForTimeout(600); console.log("flag down -> buttons:", await btns());
  // DOM-only keyboard
  await p.evaluate(() => { const k = document.createElement("div"); k.className = "virtualkeyboard_Keyboard_x1y2"; k.id = "kbd"; k.style.cssText = "position:fixed;left:200px;bottom:0;width:800px;height:300px;background:#222"; document.body.appendChild(k); });
  await p.waitForTimeout(900); console.log("dom keyboard -> buttons:", await btns());
  await p.evaluate(() => document.getElementById("kbd").remove());
  await p.waitForTimeout(900); console.log("dom keyboard gone -> buttons:", await btns());
  // blocked dock: a panel painted on top of the dock, as the Steam menu is
  await p.evaluate(() => { window.__downs = 0; const d = document.createElement("div"); d.id = "panel"; d.style.cssText = "position:fixed;left:0;top:0;width:320px;height:100%;background:rgba(40,40,60,.9);z-index:2147483647"; d.addEventListener("mousedown", () => window.__downs++); document.body.appendChild(d); });
  const box = await p.evaluate(() => { const r = document.querySelectorAll("[data-ma-root] .ma-btn")[1].getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  console.log("element at dock spot:", await p.evaluate((b) => document.elementFromPoint(b.x, b.y).id || document.elementFromPoint(b.x, b.y).className, box));
  await p.mouse.move(box.x - 30, box.y); await p.mouse.move(box.x, box.y); await p.waitForTimeout(100);
  console.log("hot attr:", await p.evaluate(() => document.querySelectorAll("[data-ma-root] .ma-btn[data-hot]").length));
  await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(100);
  console.log("qam opened:", await p.evaluate(() => window.__qam || 0), "panel saw mousedown:", await p.evaluate(() => window.__downs));
  // panel gone: normal path still works, no double fire
  await p.evaluate(() => document.getElementById("panel").remove());
  await p.mouse.move(box.x - 30, box.y); await p.mouse.move(box.x, box.y); await p.mouse.click(box.x, box.y); await p.waitForTimeout(100);
  console.log("qam after normal click (expect 2):", await p.evaluate(() => window.__qam || 0), "hot:", await p.evaluate(() => document.querySelectorAll("[data-hot]").length));
  // arrows on row
  await p.mouse.move(640, 300); await p.waitForTimeout(500);
  console.log("row arrows:", await p.evaluate(() => document.querySelectorAll(".ma-ra").length));
  // dropdowns
  await p.evaluate(() => { const c = window.__content(); const { createRoot } = window.__R; });
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
