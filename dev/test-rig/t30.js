const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 3000 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { window.__settings = { dockArrows: false, qamButton: false, dockOsk: false, /* (19d) only this test's own buttons */ dockEnabled: true, customButtons: [{ id: "a", label: "A", keys: ["ESC"] }, { id: "b", label: "B", keys: ["VOLUMEUP"] }, { id: "c", label: "C", keys: [], action: "store" }] }; });
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { window.__mount(); const c = document.getElementById("content"); c.style.top = "0px"; c.style.width = "320px"; window.__root = window.__R.createRoot(c); window.__root.render(window.__plugin.content); });
  await p.waitForTimeout(500);
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Dock"]')?.click()); await p.waitForTimeout(400); await p.evaluate(() => window.__openBar("Main Dock")); await p.waitForTimeout(450); // (19d) every dock has its own bar
  await p.evaluate(() => { const b = Array.from(document.querySelectorAll("#content button.bi, #content button.dlg")).filter((x) => x.textContent.includes("Appearance, Location and Customization")); b[b.length - 1].click(); }); await p.waitForTimeout(400); await p.evaluate(() => { const b = Array.from(document.querySelectorAll("#content button.bi, #content button.dlg")).filter((x) => x.textContent.includes("Custom Buttons")); b[b.length - 1].click(); }); await p.waitForTimeout(400);
  const dock = () => p.evaluate(() => Array.from(document.querySelectorAll(".ma-custom")).map((x) => x.textContent).join(""));
  const heads = () => p.evaluate(() => Array.from(document.querySelectorAll('#content .dlg[aria-label^="Move"]')).length);
  console.log("dock before:", await dock(), "| arrow buttons:", await heads());
  // move the first button down
  await p.evaluate(() => document.querySelectorAll('#content .dlg[aria-label="Move Custom Button down the row"]')[0].click()); await p.waitForTimeout(200);
  console.log("after #1 down:", await dock());
  // move the last button up
  await p.evaluate(() => { const u = document.querySelectorAll('#content .dlg[aria-label="Move Custom Button up the row"]'); u[u.length - 1].click(); }); await p.waitForTimeout(200);
  console.log("after #3 up:", await dock());
  // disabled ends: up on first, down on last do nothing
  await p.evaluate(() => { document.querySelectorAll('#content .dlg[aria-label="Move Custom Button up the row"]')[0].click(); const d = document.querySelectorAll('#content .dlg[aria-label="Move Custom Button down the row"]'); d[d.length - 1].click(); }); await p.waitForTimeout(200);
  console.log("ends unchanged:", await dock());
  // hover hint
  const up = await p.evaluate(() => { const r = document.querySelectorAll('#content .dlg[aria-label="Move Custom Button up the row"]')[1].getBoundingClientRect(); return { x: r.left + 5, y: r.top + 5 }; });
  await p.mouse.move(up.x, up.y); await p.waitForTimeout(150);
  console.log("hover hint:", await p.evaluate(() => Array.from(document.querySelectorAll("#content div")).map((d) => d.textContent).find((t) => /^Move Custom Button/.test(t))));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
