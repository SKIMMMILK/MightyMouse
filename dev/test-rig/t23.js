const { chromium } = require("playwright");
(async () => {
  for (const [name, st] of [["default", {}], ["offset+30 height 120%", { gameArrowOffset: 30, gameArrowHeight: 120 }], ["fixed", { arrowFixed: true }], ["fixed + offset -20 + height 150 (ignored)", { arrowFixed: true, gameArrowOffset: -20, gameArrowHeight: 150 }]]) {
    const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
    const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
    await p.addInitScript((st) => { window.__settings = st; }, st);
    await p.goto("file://" + __dirname + "/page3.html"); await p.waitForTimeout(300);
    await p.evaluate(() => window.__mount()); await p.waitForTimeout(500);
    const out = [];
    for (const [id, y] of [["game", 200], ["news", 520]]) {
      await p.mouse.move(640, y - 3); await p.mouse.move(640, y); await p.waitForTimeout(700);
      out.push(id + " " + (await p.evaluate(() => { const v = document.querySelector(".ma-ra-r .ma-ra-vis").getBoundingClientRect(); return `y=${Math.round(v.top)}..${Math.round(v.bottom)} h=${Math.round(v.height)} mid=${Math.round((v.top + v.bottom) / 2)}`; })));
      await p.mouse.move(640, 790); await p.waitForTimeout(400);
    }
    console.log(name.padEnd(42), out.join(" | "), errs.length ? errs : "");
    await b.close();
  }
})();
