const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.goto("file://" + __dirname + "/page3.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { const a = document.getElementById("a"); for (let i = 0; i < 30; i++) a.appendChild(a.children[1].cloneNode(true)); window.__mount(); });
  await p.waitForTimeout(500);
  const sl = () => p.evaluate(() => Math.round(document.getElementById("a").scrollLeft));
  await p.mouse.move(640, 200); await p.waitForTimeout(700);
  const ra = async () => p.evaluate(() => { const r = document.querySelector(".ma-ra-r").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  let c = await ra();
  // quick click
  await p.mouse.move(c.x, c.y); await p.waitForTimeout(200);
  await p.mouse.down(); await p.waitForTimeout(80); await p.mouse.up(); await p.waitForTimeout(900);
  console.log("quick click ->", await sl(), "(expect ~0.75 x row width = 960)");
  // hold
  const s0 = await sl(); const samples = [];
  await p.mouse.down(); const t0 = Date.now();
  for (let i = 0; i < 14; i++) { await p.waitForTimeout(100); samples.push(`${Date.now() - t0}ms:${(await sl()) - s0}`); }
  await p.mouse.up(); const rel = await sl(); const tr = Date.now();
  let prev = rel, stopAt = null;
  for (let i = 0; i < 10; i++) { await p.waitForTimeout(50); const v = await sl(); if (v === prev && stopAt === null) stopAt = Date.now() - tr; prev = v; }
  console.log("hold:", samples.join(" "));
  console.log(`released at +${rel - s0}, coasted ${prev - rel}px, stopped within ~${stopAt}ms`);
  await p.waitForTimeout(400); console.log("no click fired after hold (still):", (await sl()) === prev);
  // hold to the end
  c = await ra(); await p.mouse.move(c.x, c.y); await p.mouse.down(); await p.waitForTimeout(9000); await p.mouse.up();
  const max = await p.evaluate(() => { const a = document.getElementById("a"); return Math.round(a.scrollWidth - a.clientWidth); });
  console.log("hold to end:", await sl(), "max", max);
  // hold left back, releasing outside the (faded) arrow
  const cl = await p.evaluate(() => { const r = document.querySelector(".ma-ra-l").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await p.mouse.move(cl.x, cl.y); await p.mouse.down(); await p.waitForTimeout(800); await p.mouse.move(640, 600); await p.mouse.up(); const a1 = await sl(); await p.waitForTimeout(600);
  console.log("left hold, released off the arrow: stopped:", Math.abs((await sl()) - a1) < 250, "moved:", max - (await sl()));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
