const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = []; p.on("pageerror", (e) => errs.push(e.stack.slice(0,300)));
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => {
    const sc = document.createElement("div"); sc.id = "lib"; sc.style.cssText = "position:fixed;inset:0;overflow-y:auto";
    sc.innerHTML = '<div style="height:3000px"><button id="game" style="margin-top:600px">game</button></div>'; document.body.insertBefore(sc, document.body.firstChild);
    window.__mount();
  });
  await p.waitForTimeout(800);
  await p.focus("#game");
  await p.mouse.move(640, 700); await p.mouse.wheel(0, -200); await p.waitForTimeout(200);
  console.log("after vertical wheel, focused:", await p.evaluate(() => document.activeElement.id || document.activeElement.tagName));
  await p.focus("#game"); await p.mouse.wheel(300, 0); await p.waitForTimeout(300);
  console.log("after sideways wheel, focused:", await p.evaluate(() => document.activeElement.id || document.activeElement.tagName));
  console.log("errors:", errs.length ? errs : "none"); await b.close();
})();
