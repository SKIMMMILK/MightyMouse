const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = []; p.on("pageerror", (e) => errs.push(e.stack.slice(0,300)));
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { window.__ev = []; const r = document.getElementById("row"); for (const t of ["mousedown","mouseup","auxclick"]) r.addEventListener(t, (e) => window.__ev.push(t)); window.__mount(); });
  await p.waitForTimeout(800);
  // middle click with 7 px wobble: should pass through now
  await p.mouse.move(640, 320); await p.mouse.down({ button: "middle" }); await p.mouse.move(647, 321); await p.mouse.up({ button: "middle" }); await p.waitForTimeout(300);
  console.log("wobbly middle click events:", await p.evaluate(() => window.__ev.join(",")), "row scroll", await p.evaluate(() => document.getElementById("row").scrollLeft));
  await p.evaluate(() => (window.__ev = []));
  await p.mouse.down({ button: "middle" }); for (let i=1;i<=8;i++) await p.mouse.move(647 - i*25, 321); await p.mouse.up({ button: "middle" }); await p.waitForTimeout(900);
  console.log("drag: events", await p.evaluate(() => window.__ev.join(",")), "row scroll", await p.evaluate(() => document.getElementById("row").scrollLeft));
  console.log("log:", JSON.stringify(await p.evaluate(() => (window.__calls||[]).filter(c=>c[0]==="log_debug").map(c=>c[1][0]).filter(x=>x.startsWith("mclick")))));
  console.log("vertical toggle text:", await p.evaluate(() => document.body.textContent.includes("Up and Down")), "errors:", errs.length ? errs : "none");
  await b.close();
})();
