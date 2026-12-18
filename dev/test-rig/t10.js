const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = []; p.on("pageerror", (e) => errs.push(e.stack.slice(0,300)));
  await p.addInitScript(() => { window.__settings = { arrowFlush: false }; });
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  // make the page vertically scrollable: wrap content in a tall scroller
  await p.evaluate(() => {
    const sc = document.createElement("div"); sc.id = "page"; sc.style.cssText = "position:fixed;inset:0;overflow-y:auto";
    const inner = document.createElement("div"); inner.style.cssText = "position:relative;height:3000px";
    const row = document.getElementById("row"); inner.appendChild(row); sc.appendChild(inner); document.body.insertBefore(sc, document.body.firstChild);
    window.__mount();
  });
  await p.waitForTimeout(800);
  const st = () => p.evaluate(() => [document.getElementById("row").scrollLeft, document.getElementById("page").scrollTop]);
  const drag = async (dx, dy) => { await p.mouse.move(640, 320); await p.mouse.down({ button: "middle" }); for (let i = 1; i <= 10; i++) await p.mouse.move(640 + dx * i / 10, 320 + dy * i / 10); await p.waitForTimeout(150); await p.mouse.up({ button: "middle" }); await p.waitForTimeout(900); };
  console.log("start", await st());
  await drag(-200, -30); console.log("sideways drag (slightly diagonal)", await st());
  await drag(20, -250); console.log("up drag (slightly diagonal)", await st());
  await drag(0, 150); console.log("down drag", await st());
  // edge class
  await p.mouse.move(640, 320 - 0); await p.waitForTimeout(600);
  console.log("edge arrows:", await p.evaluate(() => Array.from(document.querySelectorAll(".ma-ra")).map(b => b.className + " " + getComputedStyle(b.querySelector(".ma-ra-vis")).borderRadius)));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
