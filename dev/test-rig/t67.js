// 20e: while the page scrolls up / down the row arrows are hidden and nothing is measured; a moment after it
// stops, the row under the (still) pointer gets its arrows. Measured: script time during the scroll.
const { chromium } = require("playwright");
(async () => {
  for (const all of [false, true]) {
    const b = await chromium.launch(); const errs = [];
    const p = await b.newPage({ viewport: { width: 1280, height: 800 } }); p.on("pageerror", (e) => errs.push(String(e)));
    await p.addInitScript((all) => { window.__settings = { docksAll: false, arrows: true, arrowsAll: all, clockButton: false, docks: [] }; }, all);
    await p.goto("file://" + __dirname + "/page6.html"); await p.evaluate(() => window.__mount()); await p.waitForTimeout(1500);
    const shown = () => p.evaluate(() => { const root = Array.from(document.querySelectorAll("div")).find((d) => d.style.zIndex === "2147483646"); return root ? Array.from(root.querySelectorAll("*")).filter((e) => e.children.length === 0 || e.tagName === "BUTTON").filter((e) => parseFloat(getComputedStyle(e).opacity) > 0.5 && getComputedStyle(e).visibility !== "hidden" && e.getBoundingClientRect().width > 0).length : -1; });
    await p.mouse.move(640, 415); await p.waitForTimeout(300);
    const cdp = await p.context().newCDPSession(p); await cdp.send("Performance.enable");
    const m0 = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value])); const t0 = Date.now();
    let during = 0;
    for (let i = 0; i < 40; i++) { await p.mouse.wheel(0, i < 20 ? 60 : -40); await p.mouse.move(640, 415); await p.waitForTimeout(16); if (i === 30) during = await shown(); }
    const m1 = Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((m) => [m.name, m.value])); const sec = (Date.now() - t0) / 1000;
    await p.waitForTimeout(700);
    console.log(`all rows ${all ? "on " : "off"}: script while scrolling ${((m1.ScriptDuration - m0.ScriptDuration) / sec * 100).toFixed(1)} % | arrow parts showing mid-scroll: ${during} | after it stopped: ${await shown()}`);
    console.log("errors:", errs.length ? errs : "none");
    await b.close();
  }
})();
