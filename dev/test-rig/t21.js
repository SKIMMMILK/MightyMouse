const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => {
    const sc = document.createElement("div"); sc.id = "pg"; sc.tabIndex = -1; sc.style.cssText = "position:fixed;inset:0;overflow-y:auto;z-index:5;background:#123";
    const inner = document.createElement("div"); inner.style.cssText = "height:4000px;position:relative";
    for (let i = 0; i < 30; i++) { const g = document.createElement("div"); g.className = "game Focusable"; g.tabIndex = -1; g.id = "g" + i; g.style.cssText = `position:absolute;left:${60 + (i % 5) * 220}px;top:${100 + Math.floor(i / 5) * 320}px;width:180px;height:260px;background:#567`; inner.appendChild(g); }
    sc.appendChild(inner); document.body.appendChild(sc);
    // "Steam": focus leaving to nothing -> re-select the remembered game and bring it into view
    let remembered = null;
    sc.addEventListener("focusin", (e) => { if (e.target.classList.contains("game")) remembered = e.target; });
    sc.addEventListener("pointerdown", (e) => { if (!e.target.closest(".game") && remembered) { setTimeout(() => { remembered.focus(); remembered.scrollIntoView({ block: "center" }); }, 10); } });
    window.__mount();
  });
  await p.waitForTimeout(600);
  const top = () => p.evaluate(() => Math.round(document.getElementById("pg").scrollTop));
  await p.mouse.click(150, 230); // select game g0
  await p.mouse.move(640, 400); await p.mouse.wheel(0, 1500); await p.waitForTimeout(500);
  const t0 = await top();
  for (const button of ["left", "middle", "right"]) {
    await p.mouse.click(1240, 450, { button }); await p.waitForTimeout(300);
    console.log(`${button} click on background: before ${t0} after ${await top()} (expect same) selected=${await p.evaluate(() => document.activeElement.id)}`);
  }
  // clicking a half-visible game still lets Steam pull it into view
  await p.waitForTimeout(600); await p.evaluate(() => (document.getElementById("pg").scrollTop = 1050)); await p.waitForTimeout(100);
  console.log("after set 1640:", await top(), await p.evaluate(() => Object.getOwnPropertyNames(document.getElementById("pg"))));
  const gid = await p.evaluate(() => Array.from(document.querySelectorAll(".game")).find((g) => { const r = g.getBoundingClientRect(); return r.top < 780 && r.bottom > 800; }).id);
  await p.evaluate((gid) => { const g = document.getElementById(gid); g.addEventListener("pointerdown", () => setTimeout(() => g.scrollIntoView({ block: "center" }), 10), { once: true }); }, gid);
  const g10 = await p.evaluate((gid) => { const r = document.getElementById(gid).getBoundingClientRect(); return { x: r.left + 50, y: 760 }; }, gid);
  const b4 = await top(); await p.mouse.click(g10.x, g10.y); await p.waitForTimeout(300);
  console.log("click on a game: page moved by Steam as usual:", b4 !== (await top()));
  await p.waitForTimeout(600); await p.mouse.move(640, 400); await p.mouse.wheel(0, -500); await p.waitForTimeout(300); console.log("wheel still scrolls:", await top());
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
