const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  const logs = []; 
  await p.goto("file://" + __dirname + "/page3.html" + (process.argv[2] || "")); await p.waitForTimeout(300);
  await p.evaluate(() => window.__mount()); await p.waitForTimeout(600);
  const arrows = () => p.evaluate(() => Array.from(document.querySelectorAll(".ma-ra")).map((b) => { const r = b.getBoundingClientRect(); const v = b.querySelector(".ma-ra-vis").getBoundingClientRect(); return `${b.className.replace("ma-ra ","")} x=${Math.round(v.left)}..${Math.round(v.right)} y=${Math.round(r.top)}..${Math.round(r.bottom)} radius=${getComputedStyle(b.querySelector(".ma-ra-vis")).borderRadius}`; }));
  const art = (id) => p.evaluate((id) => { const im = document.querySelector("#" + id + " img, #" + id + " .bgart").getBoundingClientRect(); const row = document.getElementById(id).getBoundingClientRect(); return `art y=${Math.round(im.top)}..${Math.round(im.bottom)} row y=${Math.round(row.top)}..${Math.round(row.bottom)} rowx=${Math.round(row.left)}..${Math.round(row.right)}`; }, id);
  for (const [id, y] of [["a", 200], ["b", 520]]) {
    await p.mouse.move(640, y - 5); await p.mouse.move(640, y); await p.waitForTimeout(700);
    console.log(id, await art(id)); console.log(" idle:", await arrows());
    // hover a tile (caption pops up, tile lifts)
    await p.mouse.move(700, y); await p.waitForTimeout(500); console.log(" hover:", await arrows());
    // move onto the left arrow
    const a0 = await p.evaluate(() => { const r = document.querySelector(".ma-ra-l")?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; });
    if (a0) { await p.mouse.move(a0.x + 40, a0.y); await p.mouse.move(a0.x, a0.y, { steps: 5 }); await p.waitForTimeout(500); console.log(" on-left-arrow, arrows present:", (await arrows()).length); }
    await p.mouse.move(640, 790); await p.waitForTimeout(500);
  }
  console.log("LOG:", (await p.evaluate(() => (window.__calls||[]).filter(c=>c[0]==="log_debug").map(c=>c[1][0].slice(0,200)).filter(x=>/arrow-row/.test(x)))));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
