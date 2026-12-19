const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  // (19d) the dock these tests click: the old default (‹ ··· › ⌨), with Quick Access second; a fresh install's
  // dock is now Home, Library, Quick Access, Keyboard
  await p.addInitScript(() => { window.__settings = window.__settings || { dockArrows: true, qamButton: true, dockOsk: true }; });
  const errs = []; p.on("pageerror", (e) => errs.push(e.stack.slice(0,300)));
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => window.__mount()); await p.waitForTimeout(800);
  const dockBtn = (i) => p.evaluate((i) => { const r = document.querySelectorAll("[data-ma-root] .ma-btn")[i].getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, i);
  const topAt = (pt) => p.evaluate((b) => { const e = document.elementFromPoint(b.x, b.y); return e.className || e.id || e.tagName; }, pt);
  console.log("root is popover-open:", await p.evaluate(() => document.querySelector("[data-ma-root]").matches(":popover-open")));
  const q = await dockBtn(1);
  // (a) normal panel, z-index max, later in DOM
  await p.evaluate(() => { const d = document.createElement("div"); d.id = "panelA"; d.style.cssText = "position:fixed;left:0;top:0;width:320px;height:100%;background:rgba(40,40,60,.9);z-index:2147483647"; document.body.appendChild(d); });
  console.log("(a) top at dock:", await topAt(q));
  await p.evaluate(() => document.getElementById("panelA").remove());
  // (b) panel in the top layer shown AFTER ours
  await p.evaluate(() => { const d = document.createElement("div"); d.id = "panelB"; d.setAttribute("popover", "manual"); d.style.cssText = "position:fixed;left:0;top:0;width:320px;height:100%;margin:0;background:rgba(40,40,60,.9);"; document.body.appendChild(d); d.showPopover(); });
  console.log("(b) right after:", await topAt(q));
  await p.waitForTimeout(900);
  console.log("(b) after probe:", await topAt(q));
  await p.mouse.move(q.x - 20, q.y); await p.mouse.move(q.x, q.y); await p.mouse.click(q.x, q.y); await p.waitForTimeout(100);
  console.log("(b) qam opened:", await p.evaluate(() => window.__qam || 0));
  await p.evaluate(() => document.getElementById("panelB").remove());
  // (d) QAM toggle: closed -> opens; open -> closes
  await p.evaluate(() => (window.__router.WindowStore.GamepadUIMainWindowInstance.MenuStore.m_eOpenSideMenu = 2));
  await p.mouse.click(q.x, q.y); await p.waitForTimeout(100);
  console.log("(d) while open: closed calls:", await p.evaluate(() => window.__closed || 0), "opened total:", await p.evaluate(() => window.__qam || 0));
  // (e) keyboard rect: not covering the dock -> dock stays, row arrows/clock hide
  await p.evaluate(() => { const k = document.createElement("div"); k.className = "virtualkeyboard_Keyboard_x"; k.id = "kbd"; k.style.cssText = "position:fixed;left:500px;bottom:0;width:700px;height:300px;background:#222"; document.body.appendChild(k); });
  await p.waitForTimeout(900);
  console.log("(e) keyboard right of dock -> dock buttons:", await p.evaluate(() => document.querySelectorAll("[data-ma-root] .ma-btn").length));
  await p.evaluate(() => (document.getElementById("kbd").style.left = "50px"));
  await p.waitForTimeout(900);
  console.log("(e) keyboard over dock -> dock buttons:", await p.evaluate(() => document.querySelectorAll("[data-ma-root] .ma-btn").length));
  await p.evaluate(() => document.getElementById("kbd").remove());
  await p.waitForTimeout(900);
  console.log("(e) keyboard gone -> dock buttons:", await p.evaluate(() => document.querySelectorAll("[data-ma-root] .ma-btn").length));
  const logs = await p.evaluate(() => (window.__calls || []).filter((c) => c[0] === "log_debug").map((c) => c[1][0].slice(0, 110)));
  console.log("log:", JSON.stringify(logs, null, 1));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
