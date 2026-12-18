const { chromium } = require("playwright");
(async () => {
  for (const flush of [true, false]) {
    const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
    const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
    await p.addInitScript((f) => { window.__settings = { arrowFlush: f }; }, flush);
    await p.goto("file://" + __dirname + "/page3.html"); await p.waitForTimeout(300);
    await p.evaluate(() => { const r = document.getElementById("b"); r.style.left = "400px"; r.style.width = "800px"; window.__mount(); });
    await p.waitForTimeout(600);
    await p.mouse.move(700, 515); await p.mouse.move(700, 520); await p.waitForTimeout(700);
    console.log("flush", flush, await p.evaluate(() => Array.from(document.querySelectorAll(".ma-ra")).map((b) => { const v = b.querySelector(".ma-ra-vis").getBoundingClientRect(); return `${b.className.replace("ma-ra ", "")} x=${Math.round(v.left)}..${Math.round(v.right)} radius=${getComputedStyle(b.querySelector(".ma-ra-vis")).borderRadius}`; })), errs.length ? errs : "no errors");
    await b.close();
  }
})();
