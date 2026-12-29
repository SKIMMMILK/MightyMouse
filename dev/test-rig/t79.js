// The four values that one file keeps and another file changes (setPluginName, setCurrent, setLastScroller,
// setHaltMomentum; build 2026-12-28b): each change must reach the code that reads the value. Checks itself.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  const check = (what, ok, saw) => console.log(ok ? "PASS" : "FAIL", what, ok ? "" : JSON.stringify(saw));
  await p.addInitScript(() => {
    const btn = (action) => ({ id: action, label: "", keys: [], action });
    window.__pluginName = "Renamed Mouse";
    window.__settings = { arrows: true, arrowsAll: false, clockButton: false, docksAll: true, middleDrag: true, docks: [{
      id: "d1", dockEnabled: true, dockAnchor: "bottomLeft", dockX: 240, dockY: 1, dockName: "Saved Dock",
      customButtons: [btn("scroll-left"), btn("scroll-right"), btn("home")] }] };
  });
  await p.goto("file://" + __dirname + "/page4.html"); await p.waitForTimeout(300);
  await p.evaluate(() => {
    window.__mount();
    const t = document.createElement("div"); t.id = "title"; document.body.appendChild(t);
    window.__R.createRoot(t).render(window.__plugin.titleView);
  });
  await p.waitForTimeout(1200);
  const pos = () => p.evaluate(() => ["r1", "r2", "r3"].map((id) => Math.round(document.getElementById(id).scrollLeft)));
  const mid = (id) => p.evaluate((i) => { const r = document.getElementById(i).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, id);
  const clickAt = async (sel, n = 0) => {
    const r = await p.evaluate(([s, i]) => { const x = document.querySelectorAll(s)[i].getBoundingClientRect(); return { x: x.left + x.width / 2, y: x.top + x.height / 2 }; }, [sel, n]);
    await p.mouse.move(r.x, r.y); await p.waitForTimeout(150); await p.mouse.down(); await p.waitForTimeout(50); await p.mouse.up();
  };

  // setPluginName: the backend's answer reaches the panel's title
  const title = await p.evaluate(() => document.getElementById("title").textContent);
  check("plugin name from the backend is shown", title === "Renamed Mouse", title);

  // setCurrent: the saved settings reach the overlay (the saved dock has three buttons; the default one has four)
  const count = await p.evaluate(() => document.querySelectorAll("[data-ma-root] .ma-btn").length);
  check("saved settings are drawn", count === 3, count);

  // setLastScroller: the dock's scroll buttons move the row used last, not simply the top one
  for (const id of ["r2", "r3", "r1"]) {
    const m = await mid(id); const was = await pos();
    await p.mouse.move(m.x, m.y); await p.mouse.move(m.x + 5, m.y); await p.waitForTimeout(500);
    await clickAt("[data-ma-root] .ma-btn", 1); await p.waitForTimeout(1200);
    const now = await pos(); const moved = ["r1", "r2", "r3"].filter((_, i) => Math.abs(now[i] - was[i]) > 20);
    check(`dock scrolls the row hovered last (${id})`, moved.join() === id, { was, now });
  }

  // setHaltMomentum: a row still coasting from a middle-drag stops for a row arrow's click
  await p.evaluate(() => { for (const id of ["r1", "r2", "r3"]) document.getElementById(id).scrollLeft = 0; });
  const m = await mid("r2");
  const fling = async () => {
    await p.mouse.move(m.x + 200, m.y); await p.waitForTimeout(400);
    await p.mouse.down({ button: "middle" });
    for (let i = 1; i <= 8; i++) { await p.mouse.move(m.x + 200 - i * 30, m.y); await p.waitForTimeout(12); }
    await p.mouse.up({ button: "middle" });
  };
  await fling(); const c1 = (await pos())[1]; await p.waitForTimeout(150); const c2 = (await pos())[1];
  check("a flung row coasts", c2 > c1 + 5, { c1, c2 });
  await p.waitForTimeout(1500);
  await p.evaluate(() => (document.getElementById("r2").scrollLeft = 300)); await p.waitForTimeout(600);
  await fling(); await p.waitForTimeout(280); // (Steam's row is held still for 250 ms after a drag)
  // the left arrow, pressed while the row coasts to the right: from then on the row only goes left
  const track = p.evaluate(() => new Promise((done) => {
    const el = document.getElementById("r2"), seen = []; let after = false;
    document.addEventListener("mousedown", () => (after = true), { capture: true, once: true });
    document.addEventListener("pointerdown", () => (after = true), { capture: true, once: true });
    const t0 = performance.now(); const f = () => { if (after) seen.push(Math.round(el.scrollLeft)); performance.now() - t0 < 1500 ? requestAnimationFrame(f) : done(seen); }; f();
  }));
  const arrow = await p.evaluate(() => { const a = document.querySelector(".ma-ra-l"); if (!a) return null; const r = a.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  check("the coasting row has its left arrow", !!arrow, arrow);
  if (arrow) { await p.mouse.move(arrow.x, arrow.y); await p.mouse.down(); await p.waitForTimeout(40); await p.mouse.up(); }
  const seen = await track; const back = seen.slice(3).some((v, i, a) => i && v > a[i - 1] + 3);
  check("an arrow's click stops the coasting row and scrolls it back", seen.length > 10 && !back && seen.at(-1) < seen[0] - 100, seen.filter((_, i) => i % 6 === 0));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
