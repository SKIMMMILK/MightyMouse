const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  // (19d) the dock these tests click: the old default (‹ ··· › ⌨), with Quick Access second; a fresh install's
  // dock is now Home, Library, Quick Access, Keyboard
  await p.addInitScript(() => { window.__settings = window.__settings || { dockArrows: true, qamButton: true, dockOsk: true }; });
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { const sc = document.createElement("div"); sc.id = "pg"; sc.style.cssText = "position:fixed;inset:0;overflow-y:auto;z-index:5"; const i = document.createElement("div"); i.style.height = "4000px"; sc.appendChild(i); document.body.appendChild(sc); window.__mount(); });
  await p.waitForTimeout(600);
  const top = () => p.evaluate(() => document.getElementById("pg").scrollTop);
  const store = (v) => p.evaluate((v) => (window.__router.WindowStore.GamepadUIMainWindowInstance.MenuStore.m_eOpenSideMenu = v), v);
  await p.evaluate(() => (document.getElementById("pg").scrollTop = 800)); await p.waitForTimeout(150);
  await p.evaluate(() => document.querySelectorAll("[data-ma-root] .ma-btn")[1].click()); await store(2); await p.waitForTimeout(400);
  await store(0); await p.evaluate(() => (document.getElementById("pg").scrollTop = 0)); await p.waitForTimeout(100);
  console.log("instant jump -> expect 800:", await top());
  await p.mouse.move(640, 400); await p.mouse.wheel(0, -500); await p.waitForTimeout(400);
  console.log("user wheel up right after -> expect ~300:", await top());
  await b.close();
})();
