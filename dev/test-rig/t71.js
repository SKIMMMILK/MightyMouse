// Move Dock on Screen: every corner, layout, size, backdrop and mode; mouse, touch, keys, controller; saving and leaving.
const { run, dock } = require("./x-lib.js");
run(async ({ open, check, press, settings, saved, saves, act, ui }) => {
  const box = (p) => p.evaluate(() => { const e = document.querySelector('[data-ma-dock="0"]'); const r = (e.closest("[data-ma-frame]") || e).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; });
  const grab = (p, which = "dock") => p.evaluate((w) => { const r = document.querySelector(`[data-ma-grab="${w}"]`).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, which);
  const num = (p) => p.evaluate(() => [+document.querySelector("[data-ma-x]").textContent, +document.querySelector("[data-ma-y]").textContent]);
  const axis = (p) => p.evaluate(() => ["h", "v"].map((k) => { const r = document.querySelector(`[data-ma-axis="${k}"]`).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }));
  const start = async (o, opt) => { const p = await open([dock(o)], opt); await settings(p, "Main Dock", "Dock Location"); check("  Move Dock on Screen is offered", await press(p, "Move Dock on Screen")); await p.waitForTimeout(350); return p; };
  for (const c of ["topLeft", "topRight", "bottomLeft", "bottomRight"])
    for (const o of [{}, { dockVertical: true, dockBackdrop: true }, { dockScale: 160 }, { dockMode: "hover", rollDir: c.startsWith("top") ? "down" : "up", dockBackdrop: true }, { dockScroll: true, scrollLength: 160 }]) {
      const name = `${c} ${JSON.stringify(o)}`; const R = c.endsWith("Right"), B = c.startsWith("bottom");
      const p = await start({ dockAnchor: c, dockX: 200, dockY: 60, ...o }, { dpr: 1.46 });
      const b0 = await box(p); const g = await grab(p);
      const before = await saves(p);
      await p.mouse.move(...g); await p.mouse.down(); await p.mouse.move(g[0] + (R ? -30 : 30), g[1] + (B ? -20 : 20), { steps: 4 }); await p.mouse.move(g[0] + (R ? -150 : 150), g[1] + (B ? -100 : 100), { steps: 6 });
      check(`${name}: numbers follow`, await num(p), [350, 160]);
      const b1 = await box(p);
      check(`${name}: dock follows the pointer`, Math.abs(b1[0] - b0[0] - (R ? -150 : 150)) < 1.2 && Math.abs(b1[1] - b0[1] - (B ? -100 : 100)) < 1.2);
      const [h, v] = await axis(p); const ref = o.dockMode ? await p.evaluate(() => { const r = document.querySelector('[data-ma-grab="spot"]').getBoundingClientRect(); return [r.left + 6, r.top + 6, r.right - 6, r.bottom - 6]; }) : b1;
      const X = (v[0] + v[2]) / 2, Y = (h[1] + h[3]) / 2;
      check(`${name}: lines cross at the ${c} corner`, Math.abs(X - (R ? ref[2] + 4 : ref[0] - 4)) < 1.5 && Math.abs(Y - (B ? ref[3] + 4 : ref[1] - 4)) < 1.5 && h[0] < X - 10 && h[2] > X + 10 && v[1] < Y - 10 && v[3] > Y + 10);
      await p.mouse.up();
      check(`${name}: nothing saved yet`, (await saves(p)) - before, 0);
      // far past every edge: stays on screen, 0 at its own edges
      for (const [tx, ty] of [[-500, -500], [2000, 1500]]) { const q = await grab(p); await p.mouse.move(...q); await p.mouse.down(); await p.mouse.move(tx, ty, { steps: 5 }); await p.mouse.up(); await p.waitForTimeout(60);
        const n = await num(p); const pr = o.dockMode ? await p.evaluate(() => { const r = document.querySelector('[data-ma-grab="spot"]').getBoundingClientRect(); return [r.left + 6, r.top + 6, r.right - 6, r.bottom - 6]; }) : await box(p); const slack = o.dockVertical ? 9.5 : 1.5;
        const l = R ? tx > 0 : tx < 0, t = B ? ty > 0 : ty < 0;
        check(`${name}: dragged past ${tx < 0 ? "top left" : "bottom right"}: on screen`, pr[0] >= -slack && pr[1] >= -slack && pr[2] <= 1280 + slack && pr[3] <= 800 + slack && (!l || n[0] === 0) && (!t || n[1] === 0));
        const w = await box(p); check(`${name}: and the dock itself`, w[0] >= -slack && w[1] >= -slack && w[2] <= 1280 + slack && w[3] <= 800 + slack); }
      const n = await num(p); check(`${name}: Save Position`, await act(p, "Save Position")); await p.waitForTimeout(150);
      const d = await saved(p); check(`${name}: saved as shown, corner kept`, [d.dockX, d.dockY, d.dockAnchor, await ui(p)], [...n, c, "closed"]);
      await p.context().close();
    }
  // leaving
  let p = await start({ dockAnchor: "bottomLeft", dockX: 240, dockY: 1 });
  check("panel closed on starting", await p.evaluate(() => window.__closed), 1);
  await p.keyboard.press("Escape"); await p.waitForTimeout(100);
  check("Esc with nothing changed: just leaves, nothing saved, panel back", [await ui(p), await saves(p), await p.evaluate(() => window.__nav.pop())], ["closed", 0, "OpenQuickAccessMenu(999)"]);
  await p.context().close();
  p = await start({ dockAnchor: "bottomLeft", dockX: 240, dockY: 1 }); await p.waitForTimeout(100);
  await p.keyboard.press("ArrowRight"); await p.keyboard.press("ArrowRight"); await p.keyboard.press("Shift+ArrowUp"); await p.keyboard.press("ArrowDown"); await p.waitForTimeout(80);
  check("arrow keys nudge (Shift: 10)", await num(p), [242, 10]);
  await p.keyboard.press("Escape"); await p.waitForTimeout(150); check("Esc after a change asks", await ui(p), "asking");
  await p.keyboard.press("Escape"); await p.waitForTimeout(150); check("Esc again: back to moving, draft kept", [await ui(p), await num(p)], ["editing", [242, 10]]);
  await p.keyboard.press("Escape"); await p.waitForTimeout(150); await act(p, "Don't Save"); await p.waitForTimeout(150);
  check("Don't Save: closed, nothing saved, dock back", [await ui(p), await saves(p), (await box(p))[0]], ["closed", 0, 240]);
  check("nothing reached Steam", await p.evaluate(() => window.__steam), []);
  await p.context().close();
  // a controller (Steam's own events), answering the question with it
  p = await start({ dockAnchor: "topRight", dockX: 300, dockY: 50 }); await p.waitForTimeout(100);
  const pad = async (n) => { await p.evaluate((n) => { for (const t of n >= 9 ? ["vgp_onbuttondown", "vgp_ondirection"] : n === 2 ? ["vgp_onbuttondown", "vgp_oncancel"] : ["vgp_onbuttondown", "vgp_onok"]) document.getElementById("home").dispatchEvent(new CustomEvent(t, { bubbles: true, cancelable: true, detail: { button: n } })); }, n); await p.waitForTimeout(150); };
  await pad(11); check("controller left: one step, not two (anchored right: number grows)", await num(p), [301, 50]);
  await pad(2); check("B asks", await ui(p), "asking"); await pad(12); await pad(12); await pad(12); await pad(12); await pad(1); await p.waitForTimeout(100);
  check("right x4 then A = Save", [await ui(p), (await saved(p)).dockX], ["closed", 301]);
  check("controller presses kept from Steam", await p.evaluate(() => window.__steam), []);
  await p.context().close();
  // the mouse's Back button
  p = await start({ dockAnchor: "topLeft", dockX: 300, dockY: 50 }); await p.waitForTimeout(100);
  await p.evaluate(() => { for (const t of ["mousedown", "mouseup"]) document.querySelector(".ma-scrim").dispatchEvent(new MouseEvent(t, { button: 3, bubbles: true, cancelable: true })); }); await p.waitForTimeout(100);
  check("mouse Back button leaves", await ui(p), "closed"); await p.context().close();
  // touch
  p = await start({ dockAnchor: "topLeft", dockX: 300, dockY: 50 }, { touch: true }); const s = await p.context().newCDPSession(p); const g = await grab(p);
  const t = (type, x, y) => s.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  await t("touchStart", ...g); for (let i = 1; i <= 8; i++) await t("touchMove", g[0] + i * 10, g[1] + i * 25); await t("touchEnd"); await p.waitForTimeout(80);
  check("a finger drags it", await num(p), [380, 250]); await p.context().close();
  // the real panel is taken away while editing and rebuilt afterwards: it opens at the button that was pressed
  p = await start({ dockAnchor: "topLeft", dockX: 300, dockY: 50 });
  await p.evaluate(() => { const c = document.getElementById("content"); c.remove(); const n = document.createElement("div"); n.id = "content"; n.style.cssText = "position:fixed;left:900px;top:0;width:360px;height:300px;overflow-y:auto"; document.body.appendChild(n); window.__new = n; });
  await p.keyboard.press("Escape"); await p.evaluate(() => window.__R.createRoot(window.__new).render(window.__plugin.content)); await p.waitForTimeout(700);
  check("the panel comes back at Move Dock on Screen", await p.evaluate(() => { const b = Array.from(document.querySelectorAll("#content button")).find((x) => x.textContent === "Move Dock on Screen"); const r = b?.getBoundingClientRect(); return !!r && r.top >= 0 && r.bottom <= 300 && window.__new.scrollTop > 0; }));
  await p.context().close();
  // other docks are under the dimmed screen and cannot be clicked; a dock's own buttons do nothing while moving
  p = await open([dock({ id: "a", dockAnchor: "topLeft", dockX: 300, dockY: 50 }), dock({ id: "b", dockName: "Two", dockAnchor: "topLeft", dockX: 300, dockY: 300 })]);
  await settings(p, "Main Dock", "Dock Location"); await press(p, "Move Dock on Screen"); await p.waitForTimeout(350); const nav = await p.evaluate(() => (window.__nav || []).length);
  await p.mouse.click(320, 317); await p.mouse.click(320, 67); await p.mouse.click(700, 600); await p.waitForTimeout(100);
  check("clicks on docks and the page do nothing", [await p.evaluate(() => (window.__nav || []).length) - nav, await p.evaluate(() => window.__steam), await ui(p)], [0, [], "editing"]);
  await p.context().close();
  // sliders: whole screen, and they show the new place; a place beyond this screen is drawn on screen
  p = await open([dock({ dockAnchor: "topLeft", dockX: 1000, dockY: 200 }, 8)], { w: 1000, h: 600 });
  const r = await box(p); check("a dock placed beyond this screen stays on it", r[2] <= 1000.5 && r[0] >= 0); await p.context().close();
  p = await start({ dockAnchor: "topLeft", dockX: 300, dockY: 50 }); await p.keyboard.press("Shift+ArrowRight"); await p.waitForTimeout(50); await act(p, "Save Position"); await p.waitForTimeout(200);
  const lim = await p.evaluate(() => Array.from(document.querySelectorAll("#content [data-label]")).filter((e) => /Distance from/.test(e.getAttribute("data-label")) || e.getAttribute("data-value") === "50").map((e) => e.getAttribute("data-value")));
  check("the sliders show the new numbers", lim, ["310", "50"]); await p.context().close();
});
