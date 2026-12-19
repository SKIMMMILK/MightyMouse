const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 3000 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { window.__settings = { dockArrows: false, qamButton: false, dockOsk: false, /* (19d) only this test's own buttons */ dockEnabled: true, dockMode: "hover", customButtons: ["A","B","C","D"].map((l) => ({ id: l.toLowerCase(), label: l, keys: ["ESC"], custom: true })) }; });
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { window.__mount(); const c = document.getElementById("content"); c.style.top = "0px"; c.style.width = "320px"; window.__root = window.__R.createRoot(c); window.__root.render(window.__plugin.content); });
  await p.waitForTimeout(500);
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Dock"]')?.click()); await p.waitForTimeout(300); await p.evaluate(() => window.__openBar("Main Dock")); await p.waitForTimeout(450); // (19d) every dock has its own bar
  await p.evaluate(() => { const b = Array.from(document.querySelectorAll("#content button.bi, #content button.dlg")).filter((x) => x.textContent.includes("Appearance, Location and Customization")); b[b.length - 1].click(); }); await p.waitForTimeout(400); await p.evaluate(() => { const b = Array.from(document.querySelectorAll("#content button.bi, #content button.dlg")).filter((x) => x.textContent.includes("Custom Buttons")); b[b.length - 1].click(); }); await p.waitForTimeout(400);
  const dock = () => p.evaluate(() => Array.from(document.querySelectorAll(".ma-custom")).map((x) => x.textContent + (x.classList.contains("ma-breathe") ? "*" : "")).join(" "));
  const sections = () => p.evaluate(() => Array.from(document.querySelectorAll("#content div")).map((d) => d.textContent).filter((t) => /^Custom Button \d$/.test(t)).join(" | "));
  const dockVisible = () => p.evaluate(() => { const c = document.querySelector(".ma-custom"); let e = c; while (e && e !== document.body) { const cs = getComputedStyle(e); if (cs.visibility === "hidden" || cs.opacity === "0") return false; e = e.parentElement; } return true; });
  console.log("start dock:", await dock(), "| visible (hover mode):", await dockVisible());
  // hover the section of D (4th)
  const secBox = (n) => p.evaluate((n) => { const h = Array.from(document.querySelectorAll("#content div")).filter((d) => /^Custom Button \d$/.test(d.textContent))[n]; const r = h.getBoundingClientRect(); return { x: r.left + 40, y: r.top + 5 }; }, n);
  let bx = await secBox(3); await p.mouse.move(bx.x, bx.y); await p.waitForTimeout(400);
  console.log("hovering section 4 -> dock:", await dock(), "| dock rolled out:", await dockVisible());
  // press up twice on that section
  for (let k = 0; k < 2; k++) {
    const up = await p.evaluate(() => { const hs = Array.from(document.querySelectorAll("#content div")).filter((d) => /^Custom Button \d$/.test(d.textContent)); const row = hs[3].parentElement; const r = row.querySelector('.dlg[aria-label="Move Custom Button up the row"]').getBoundingClientRect(); return { x: r.left + 8, y: r.top + 8 }; });
    await p.mouse.move(up.x, up.y); await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(250);
  }
  console.log("after 2x up -> dock:", await dock(), "| sections (still in place):", await sections());
  await p.mouse.move(900, 2900); await p.waitForTimeout(300);
  console.log("pointer left -> sections:", await sections(), "| dock:", await dock(), "| rolled back:", !(await dockVisible()));
  // remove button
  const rm = await p.evaluate(() => Array.from(document.querySelectorAll("#content .dlg")).filter((x) => x.textContent.includes("Remove This Button")).length);
  await p.evaluate(() => Array.from(document.querySelectorAll("#content .dlg")).find((x) => x.textContent.includes("Remove This Button")).click()); await p.waitForTimeout(200);
  console.log("remove buttons:", rm, "| after removing the first:", await dock());
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
