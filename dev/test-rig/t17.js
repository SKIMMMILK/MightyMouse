const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  // (19d) the dock these tests click: the old default (‹ ··· › ⌨), with Quick Access second; a fresh install's
  // dock is now Home, Library, Quick Access, Keyboard
  await p.addInitScript(() => { window.__settings = window.__settings || { dockArrows: true, qamButton: true, dockOsk: true }; });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => {
    const sc = document.createElement("div"); sc.id = "pg"; sc.className = "pageScroller_x1"; sc.style.cssText = "position:fixed;inset:0;overflow-y:auto;z-index:0";
    const inner = document.createElement("div"); inner.style.cssText = "height:4000px;position:relative";
    for (let i = 0; i < 6; i++) { const t = document.createElement("div"); t.id = "tile" + i; t.setAttribute("tabindex", "-1"); t.style.cssText = `position:absolute;left:${100 + i * 180}px;top:${900 + (i % 2) * 150}px;width:160px;height:120px;background:#345`; inner.appendChild(t); }
    sc.appendChild(inner); document.body.insertBefore(sc, document.body.firstChild);
    window.__mount();
  });
  await p.waitForTimeout(700);
  const top = () => p.evaluate(() => document.getElementById("pg").scrollTop);
  const store = (v) => p.evaluate((v) => (window.__router.WindowStore.GamepadUIMainWindowInstance.MenuStore.m_eOpenSideMenu = v), v);
  const setTop = async (v) => { await p.evaluate((v) => (document.getElementById("pg").scrollTop = v), v); await p.waitForTimeout(150); };
  const click = async () => { await p.evaluate(() => document.querySelectorAll("[data-ma-root] .ma-btn")[1].click()); await p.waitForTimeout(100); };
  const active = () => p.evaluate(() => document.activeElement && (document.activeElement.id || document.activeElement.tagName));
  const logs = () => p.evaluate(() => (window.__calls || []).filter((c) => c[0] === "log_debug").map((c) => c[1][0]).filter((x) => /scroll-guard/.test(x)));
  await setTop(800); console.log("start", await top(), "active:", await active());
  await click(); console.log("after open click: active =", await active(), "scrollTop", await top());
  await store(2); await p.waitForTimeout(400);
  // Steam closes the menu, then slowly scrolls the page toward the top, in steps
  await store(0); await p.waitForTimeout(100);
  for (const v of [700, 500, 300, 100, 0]) { await setTop(v); await p.waitForTimeout(300); }
  console.log("slow slide to top after close -> expect ~800:", await top());
  await p.waitForTimeout(2000);
  await setTop(800); await click(); await store(2); await p.waitForTimeout(400);
  await store(0); await setTop(0);
  console.log("instant jump at close (controller close) -> expect 800:", await top());
  await p.waitForTimeout(200); await p.mouse.move(640, 400); await p.mouse.wheel(0, -500); await p.waitForTimeout(300);
  console.log("user wheels up right after -> expect < 800:", await top());
  await p.waitForTimeout(2000);
  // the page is rebuilt (new element, same class) and starts at 0
  await setTop(800); await click(); await store(2); await p.waitForTimeout(400); await store(0); await p.waitForTimeout(100);
  await p.evaluate(() => { const old = document.getElementById("pg"); const n = old.cloneNode(true); n.id = "pg"; old.id = "old"; old.remove(); document.body.insertBefore(n, document.body.firstChild); n.scrollTop = 0; });
  await p.waitForTimeout(1200);
  console.log("page rebuilt at 0 -> expect 800:", await top());
  await p.waitForTimeout(2000);
  // legitimate scroll long after is left alone
  await setTop(0); console.log("legit scroll after window -> expect 0:", await top());
  // when something is already selected, nothing is changed
  await p.evaluate(() => document.getElementById("tile2").focus()); await setTop(800); await click();
  console.log("already focused tile2 -> still:", await active());
  console.log((await logs()).slice(0, 8).join("\n"));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
