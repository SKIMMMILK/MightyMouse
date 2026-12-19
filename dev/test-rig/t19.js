const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  // (19d) the dock these tests click: the old default (‹ ··· › ⌨), with Quick Access second; a fresh install's
  // dock is now Home, Library, Quick Access, Keyboard
  await p.addInitScript(() => { window.__settings = window.__settings || { dockArrows: true, qamButton: true, dockOsk: true }; });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => {
    const sc = document.createElement("div"); sc.id = "pg"; sc.style.cssText = "position:fixed;inset:0;overflow-y:auto;z-index:5";
    const inner = document.createElement("div"); inner.style.cssText = "height:4000px;position:relative";
    const g = document.createElement("div"); g.id = "game"; g.tabIndex = -1; g.style.cssText = "position:absolute;left:100px;top:150px;width:150px;height:200px;background:#567"; inner.appendChild(g);
    // a horizontal row low on the page, with a tile half off the right edge
    const row = document.createElement("div"); row.id = "hrow"; row.style.cssText = "position:absolute;left:0;top:1500px;width:1280px;height:220px;overflow-x:auto;display:flex;gap:10px;scrollbar-width:none";
    for (let i = 0; i < 20; i++) { const t = document.createElement("div"); t.tabIndex = -1; t.className = "tile"; t.id = "t" + i; t.style.cssText = "flex:0 0 200px;height:200px;background:#456"; row.appendChild(t); }
    inner.appendChild(row); sc.appendChild(inner); document.body.appendChild(sc);
    // "Steam": a pressed tile is selected and pulled into view (smooth, both ways)
    row.addEventListener("pointerdown", (e) => { const t = e.target.closest(".tile"); if (t) { t.focus(); t.scrollIntoView({ block: "center", inline: "nearest" }); } });
    window.__mount();
  });
  await p.waitForTimeout(700);
  const top = () => p.evaluate(() => Math.round(document.getElementById("pg").scrollTop));
  const store = (v) => p.evaluate((v) => (window.__router.WindowStore.GamepadUIMainWindowInstance.MenuStore.m_eOpenSideMenu = v), v);
  const click = () => p.evaluate(() => document.querySelectorAll("[data-ma-root] .ma-btn")[1].click());
  const steamReturns = () => p.evaluate(() => { const g = document.getElementById("game"); g.focus(); g.scrollIntoView(); document.getElementById("pg").scrollTop = 100; });
  const logs = () => p.evaluate(() => (window.__calls || []).filter((c) => c[0] === "log_debug").map((c) => c[1][0]).filter((x) => /scroll-guard/.test(x)));
  // QAM: open by button, close by button, Steam returns to the remembered game
  await p.evaluate(() => (document.getElementById("pg").scrollTop = 1200)); await p.waitForTimeout(100);
  await click(); await store(2); await p.waitForTimeout(300); await click(); await store(0); await steamReturns(); await p.waitForTimeout(200);
  console.log("button/button, Steam returns to game -> expect 1200:", await top(), "focused:", await p.evaluate(() => document.activeElement.id));
  await p.waitForTimeout(1700);
  // open by button, close by controller
  await click(); await store(2); await p.waitForTimeout(300); await store(0); await steamReturns(); await p.waitForTimeout(200);
  console.log("button/controller -> expect 1200:", await top());
  await p.waitForTimeout(1700);
  await steamReturns(); console.log("no menu involved, Steam scrolls -> expect moved:", await top());
  console.log("restores (freeze missed):", (await logs()).filter((x) => /restore/.test(x)).length);
  // middle press: page at 1200 shows row top at 300; tile t5 half off screen
  await p.evaluate(() => { document.getElementById("pg").scrollTop = 1250; document.getElementById("hrow").scrollLeft = 0; }); await p.waitForTimeout(200);
  const r0 = await p.evaluate(() => [Math.round(document.getElementById("pg").scrollTop), document.getElementById("hrow").scrollLeft]);
  await p.mouse.move(1200, 350); await p.mouse.down({ button: "middle" }); await p.waitForTimeout(150);
  const r1 = await p.evaluate(() => [Math.round(document.getElementById("pg").scrollTop), document.getElementById("hrow").scrollLeft]);
  for (let i = 1; i <= 10; i++) await p.mouse.move(1200 - 30 * i, 350); await p.mouse.up({ button: "middle" }); await p.waitForTimeout(600);
  const r2 = await p.evaluate(() => [Math.round(document.getElementById("pg").scrollTop), document.getElementById("hrow").scrollLeft]);
  console.log("middle press: before", r0, "on press (expect same)", r1, "after drag (page same, row moved ~300)", r2);
  // freeze is lifted afterwards: page scroll works again
  await p.waitForTimeout(400); await p.evaluate(() => (document.getElementById("pg").scrollTop = 500)); console.log("afterwards normal scroll -> 500:", await top());
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
