const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { window.__settings = { arrowFlush: false }; });
  await p.goto("file://" + __dirname + "/page3.html"); await p.waitForTimeout(300);
  await p.evaluate(() => window.__mount()); await p.waitForTimeout(500);
  const arrow = () => p.evaluate(() => { const v = (window.__side==="r" ? document.querySelector(".ma-ra-r .ma-ra-vis") : (document.querySelector(".ma-ra-l .ma-ra-vis") || document.querySelector(".ma-ra-r .ma-ra-vis"))); if (!v) return "none"; const r = v.getBoundingClientRect(); return `x=${Math.round(r.left)} y=${Math.round(r.top)}..${Math.round(r.bottom)} op=${getComputedStyle(v.closest(".ma-ra")).opacity}`; });
  // #2: enter at start, scroll right, leave, the visible tiles change (simulate a lower, smaller group), re-enter
  await p.mouse.move(640, 200); await p.waitForTimeout(600); const a0 = await arrow();
  await p.evaluate(() => { const a = document.getElementById("a"); a.scrollLeft = 900; });
  await p.mouse.move(640, 790); await p.waitForTimeout(500);
  await p.evaluate(() => document.querySelectorAll("#a img").forEach((im) => { im.style.height = "150px"; im.style.marginTop = "60px"; im.style.width = im.width + "px"; }));
  await p.mouse.move(640, 250); await p.waitForTimeout(700); const a1 = await arrow();
  console.log("#2 start:", a0, "| re-entered after scroll:", a1, "(expect same y)");
  // #5: row slides in from the left (page transition), non-flush
  await p.mouse.move(640, 790); await p.waitForTimeout(500);
  await p.evaluate(() => { const b = document.getElementById("b"); b.style.transition = "left .3s linear"; b.style.left = "-200px"; });
  await p.waitForTimeout(50);
  const xs = [];
  await p.evaluate(() => { window.__side="r"; document.getElementById("b").style.left = "55px"; });
  await p.mouse.move(640, 520);
  for (let i = 0; i < 12; i++) { xs.push(await arrow()); await p.mouse.move(640 + (i % 2), 520); await p.waitForTimeout(40); }
  await p.waitForTimeout(400); xs.push(await arrow());
  console.log("#5 during slide:\n " + xs.join("\n "));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
