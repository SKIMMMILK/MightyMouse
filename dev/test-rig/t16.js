const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  // (19d) the dock these tests click: the old default (‹ ··· › ⌨), with Quick Access second; a fresh install's
  // dock is now Home, Library, Quick Access, Keyboard
  await p.addInitScript(() => { window.__settings = window.__settings || { dockArrows: true, qamButton: true, dockOsk: true }; });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => {
    const sc = document.createElement("div"); sc.id = "pg"; sc.style.cssText = "position:fixed;inset:0;overflow-y:auto;z-index:0";
    const inner = document.createElement("div"); inner.style.cssText = "height:4000px"; sc.appendChild(inner); document.body.insertBefore(sc, document.body.firstChild);
    window.__mount();
  });
  await p.waitForTimeout(700);
  const top = () => p.evaluate(() => document.getElementById("pg").scrollTop);
  const store = (v) => p.evaluate((v) => (window.__router.WindowStore.GamepadUIMainWindowInstance.MenuStore.m_eOpenSideMenu = v), v);
  const setTop = async (v) => { await p.evaluate((v) => (document.getElementById("pg").scrollTop = v), v); await p.waitForTimeout(150); };
  const click = async () => { await p.evaluate(() => document.querySelectorAll("[data-ma-root] .ma-btn")[1].click()); await p.waitForTimeout(100); };
  await setTop(900); console.log("start", await top());
  // 1. our button opens, menu opens, controller closes, Steam throws the page to the top
  await click(); await store(2); await p.waitForTimeout(500); await store(0); await p.waitForTimeout(100);
  await setTop(0); console.log("1 open-by-button / close-elsewhere, Steam jump -> expect 900:", await top());
  await p.waitForTimeout(3000); await setTop(900);
  // 2. controller opens, our button closes
  await store(2); await p.waitForTimeout(300); await click(); await store(0); await setTop(0);
  console.log("2 open-elsewhere / close-by-button -> expect 900:", await top());
  await p.waitForTimeout(3000);
  // 3. later, a legitimate scroll to the top must stay
  await setTop(0); console.log("3 legit scroll long after -> expect 0:", await top());
  await setTop(900);
  // 4. both by button
  await click(); await store(2); await p.waitForTimeout(400); await click(); await store(0); await setTop(0);
  console.log("4 both by button -> expect 900:", await top());
  await p.waitForTimeout(3000);
  // 5. while the menu is open by our button, a normal small scroll is untouched
  await setTop(900); await click(); await store(2); await p.waitForTimeout(400); await setTop(700);
  console.log("5 small scroll while open -> expect 700:", await top());
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
