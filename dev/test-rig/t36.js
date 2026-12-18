const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { window.__settings = { dockEnabled: true, dockMode: "hover", dockAnchor: "topLeft", dockX: 40, dockY: 100, rollDir: "down", dockVertical: true, dockAlign: "center", dockArrows: true, qamButton: true, dockOsk: true, showZone: true,
    customButtons: [{ id: "a", label: "Center me", keys: ["MUTE"] }, { id: "q", label: "", keys: [], action: "q-mm" }] }; });
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => window.__mount()); await p.waitForTimeout(500);
  await p.mouse.move(100, 120); await p.waitForTimeout(600);
  const d = await p.evaluate(() => { const e = document.querySelector('[data-ma-dock="0"]'); const r = e.getBoundingClientRect(); return { vis: getComputedStyle(e).visibility, box: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], centres: Array.from(e.querySelectorAll("button")).map((x) => { const q = x.getBoundingClientRect(); return Math.round(q.left + q.width / 2); }) }; });
  console.log("hover vertical capsule:", JSON.stringify(d));
  await p.screenshot({ path: "/tmp/vcap.png", clip: { x: 0, y: 80, width: 260, height: 400 } });
  // plugin icon
  await p.evaluate(() => { const c = document.getElementById("content"); c.innerHTML = ""; c.style.cssText = "position:absolute;left:600px;top:300px;color:#fff;background:#222;padding:24px"; window.__R.createRoot(c).render(window.__plugin.icon); });
  await p.waitForTimeout(200);
  await p.screenshot({ path: "/tmp/plugicon.png", clip: { x: 590, y: 290, width: 90, height: 80 } });
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
