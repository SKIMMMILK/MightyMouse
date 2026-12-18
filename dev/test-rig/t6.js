const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => window.__mount()); await p.waitForTimeout(800);
  await p.evaluate(() => { const k = document.createElement("div"); k.id = "kb"; k.style.cssText = "position:fixed;left:0;bottom:0;width:1280px;height:330px"; k.innerHTML = '<div class="Layout_qwerty" style="height:300px"><div class="Row_1" style="height:40px"></div></div>'; document.body.appendChild(k); });
  await p.waitForTimeout(800);
  const t = [];
  for (let i = 0; i < 5; i++) {
    await p.evaluate(() => document.getElementById("kb").style.display = "block"); await p.waitForTimeout(700);
    const ms = await p.evaluate(() => new Promise((res) => { document.getElementById("kb").style.display = "none"; const t0 = performance.now(); const f = () => document.querySelector("[data-ma-dock]") ? res(performance.now() - t0) : requestAnimationFrame(f); f(); }));
    t.push(Math.round(ms));
  }
  console.log("dock back after keyboard closes (ms):", t.join(", "));
  await b.close();
})();
