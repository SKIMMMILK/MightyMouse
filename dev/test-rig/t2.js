const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = []; p.on("pageerror", (e) => errs.push(e.stack.slice(0,300)));
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { window.__mount(); window.__mountContent(); });
  await p.waitForTimeout(800);
  await p.mouse.move(600, 280); await p.mouse.move(640, 300, { steps: 5 }); await p.waitForTimeout(700);
  console.log("row arrows:", await p.evaluate(() => document.querySelectorAll(".ma-ra").length));
  console.log("calls:", JSON.stringify(await p.evaluate(() => (window.__calls||[]).filter(c=>c[0]==="log_debug").map(c=>c[1][0].slice(0,120)).slice(0,6))));
  console.log("dropdowns:", await p.evaluate(() => Array.from(document.querySelectorAll("[data-dd]")).map(d => d.dataset.dd + "/" + d.dataset.w + ":" + d.textContent).join(" | ")));
  console.log("hide-on-load text present:", await p.evaluate(() => document.body.textContent.includes("Loading Screen")));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
