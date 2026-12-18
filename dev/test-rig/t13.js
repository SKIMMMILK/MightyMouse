const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = []; p.on("pageerror", (e) => errs.push(e.stack.slice(0,300)));
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => window.__mount()); await p.waitForTimeout(800);
  await p.evaluate(() => { window.dispatchEvent(new Event("blur")); window.dispatchEvent(new Event("focus")); });
  // full-screen cover: should NOT keep re-promoting
  await p.evaluate(() => { const d = document.createElement("div"); d.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:#000"; d.setAttribute("popover","manual"); document.body.appendChild(d); d.showPopover(); });
  await p.waitForTimeout(4500);
  const logs = await p.evaluate(() => (window.__calls||[]).filter(c=>c[0]==="log_debug").map(c=>c[1][0].slice(0,150)).filter(x=>/steam window|covered/.test(x)));
  console.log(JSON.stringify(logs,null,1));
  console.log("errors:", errs.length ? errs : "none"); await b.close();
})();
