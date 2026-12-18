const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  await p.addInitScript(() => { window.__settings = { dockX: 120 }; });
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => window.__mount()); await p.waitForTimeout(800);
  const left = () => p.evaluate(() => Math.round(document.querySelector("[data-ma-dock]").getBoundingClientRect().left));
  console.log("start:", await left());
  await p.evaluate(() => (window.__router.WindowStore.GamepadUIMainWindowInstance.MenuStore.m_eOpenSideMenu = 1));
  const o = []; for (let i = 0; i < 8; i++) { o.push(await left()); await p.waitForTimeout(50); }
  console.log("opening, every 50 ms:", o.join(" "));
  await p.evaluate(() => (window.__router.WindowStore.GamepadUIMainWindowInstance.MenuStore.m_eOpenSideMenu = 2));
  const pts = []; for (let i = 0; i < 12; i++) { pts.push(await left()); await p.waitForTimeout(50); }
  console.log("closing, sampled every 50 ms:", pts.join(" "));
  await b.close();
})();
