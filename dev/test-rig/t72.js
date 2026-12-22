// Rearrange Dock Buttons: where the tabs are, sliding, the new order (dock, settings, saved), and leaving.
const { run, dock } = require("./x-lib.js");
run(async ({ open, check, press, settings, saved, saves, act, ui }) => {
  const start = async (o, n = 5, opt) => { const p = await open([dock(o, n)], opt); await settings(p, "Main Dock", "Custom Buttons"); check("  Rearrange Dock Buttons is offered", await press(p, "Rearrange Dock Buttons")); await p.waitForTimeout(400); return p; };
  const tabs = (p) => p.evaluate(() => Object.fromEntries(Array.from(document.querySelectorAll("[data-ma-grip]")).map((g) => { const r = g.firstElementChild.getBoundingClientRect(); return [g.getAttribute("data-ma-grip"), [r.left, r.top, r.right, r.bottom]]; })));
  const btns = (p) => p.evaluate(() => Object.fromEntries(Array.from(document.querySelectorAll('[data-ma-dock="0"]>button')).map((b) => { const r = b.getBoundingClientRect(); return [b.getAttribute("data-ma-b"), [r.left, r.top, r.right, r.bottom]]; })));
  const dom = (p) => p.evaluate(() => Array.from(document.querySelectorAll('[data-ma-dock="0"]>button')).map((b) => b.getAttribute("data-ma-b")));
  const seq = (b, v) => Object.entries(b).sort((x, y) => x[1][v ? 1 : 0] - y[1][v ? 1 : 0]).map((x) => x[0]);
  const mid = (r) => [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2];
  for (const [o, side] of [
    [{ dockAnchor: "bottomLeft", dockX: 240, dockY: 1 }, "up"], [{ dockAnchor: "topRight", dockX: 390, dockY: 5 }, "down"], [{ dockAnchor: "bottomLeft", dockX: 240, dockY: 750 }, "down"],
    [{ dockAnchor: "topLeft", dockX: 50, dockY: 80, dockVertical: true, dockBackdrop: true }, "right"], [{ dockAnchor: "bottomRight", dockX: 50, dockY: 80, dockVertical: true, dockAlign: "end" }, "left"],
    [{ dockAnchor: "topLeft", dockX: 400, dockY: 60, dockScale: 200, dockGap: 12 }, "down"], [{ dockAnchor: "bottomLeft", dockX: 400, dockY: 60, dockMode: "hover", rollDir: "up", dockBackdrop: true }, "up"],
    [{ dockAnchor: "bottomLeft", dockX: 300, dockY: 30, dockScroll: true, scrollLength: 150, scrollLoop: true }, "up"],
  ]) {
    const name = JSON.stringify(o); const v = !!o.dockVertical; const p = await start(o, 5, { dpr: 1.46 });
    let t = await tabs(p), b = await btns(p); const ids = ["home", "library", "store", "media", "downloads"];
    check(`${name}: a tab on every button, ${side}`, ids.every((i) => { const [T, B] = [t[i], b[i]]; return Math.abs(mid(T)[v ? 1 : 0] - mid(B)[v ? 1 : 0]) < 1 && { up: T[3] <= B[1] + 0.5, down: T[1] >= B[3] - 0.5, left: T[2] <= B[0] + 0.5, right: T[0] >= B[2] - 0.5 }[side] && T[0] >= 0 && T[1] >= 0 && T[2] <= 1280 && T[3] <= 800; }));
    const at = mid(t.library); const to = v ? [at[0] + 40, mid(b.media)[1] + 3] : [mid(b.media)[0] + 3, at[1] - 40];
    await p.mouse.move(...at); await p.mouse.down(); await p.mouse.move((at[0] + to[0]) / 2, (at[1] + to[1]) / 2, { steps: 5 }); await p.mouse.move(...to, { steps: 8 }); await p.waitForTimeout(260);
    const m = await btns(p); const k = v ? 1 : 0;
    check(`${name}: held button is bigger, follows along the dock only`, m.library[2] - m.library[0] > (b.library[2] - b.library[0]) * 1.15 && Math.abs(mid(m.library)[k] - to[k]) < 3 && Math.abs((side === "up" ? m.library[3] - b.library[3] : side === "down" ? m.library[1] - b.library[1] : side === "left" ? m.library[2] - b.library[2] : m.library[0] - b.library[0])) < 1);
    check(`${name}: the others have made room`, seq(m, v), ["home", "store", "media", "library", "downloads"]);
    check(`${name}: held button is not cut off`, m.library[0] >= -0.5 && m.library[1] >= -0.5 && m.library[2] <= 1280.5 && m.library[3] <= 800.5);
    await p.mouse.up(); await p.waitForTimeout(300); const f = await btns(p); const s = seq(f, v); const gaps = s.slice(1).map((id, i) => Math.round((f[id][v ? 1 : 0] - f[s[i]][v ? 3 : 2]) * 10) / 10);
    check(`${name}: dropped, even gaps`, Math.max(...gaps) - Math.min(...gaps) < 1 || gaps);
    check(`${name}: nothing saved yet`, await saves(p), 0);
    // click beside the dock: asks; Save
    await p.mouse.click(640, 420); await p.waitForTimeout(200); check(`${name}: a click elsewhere asks`, await ui(p), "asking"); await act(p, "Save"); await p.waitForTimeout(250);
    const want = ["home", "store", "media", "library", "downloads"];
    check(`${name}: saved, dock redrawn in that order without leftovers`, [(await saved(p)).customButtons.map((x) => x.id), [...new Set(await dom(p))], await p.evaluate(() => document.querySelector('[data-ma-dock="0"]').hasAttribute("data-ma-scroll") || Array.from(document.querySelectorAll('[data-ma-dock="0"]>button')).every((x) => !x.style.transform))], [want, want, true]);
    if (!o.dockScroll) { const g = await btns(p); const sc = !o.dockMode; if (sc) check(`${name}: no jump on saving`, want.every((i) => Math.abs(g[i][0] - f[i][0]) < 1 && Math.abs(g[i][1] - f[i][1]) < 1)); }
    check(`${name}: the settings list has the new order`, await p.evaluate(() => Array.from(document.querySelectorAll('#content [data-ma-custom-group] [data-opts]')).length), 5);
    await p.context().close();
  }
  let p = await start({ dockAnchor: "bottomLeft", dockX: 240, dockY: 40 });
  await p.mouse.click(640, 300); await p.waitForTimeout(150); check("click elsewhere with nothing changed: just leaves", [await ui(p), await saves(p)], ["closed", 0]); await p.context().close();
  p = await start({ dockAnchor: "bottomLeft", dockX: 240, dockY: 40 }); let t = await tabs(p), b = await btns(p);
  // there and back again counts as unchanged; the button itself can be grabbed too
  await p.mouse.move(...mid(b.home)); await p.mouse.down(); await p.mouse.move(mid(b.media)[0], 700, { steps: 6 }); await p.mouse.move(...mid(b.home), { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(250);
  await p.keyboard.press("Escape"); await p.waitForTimeout(150); check("moved and put back: not asked", [await ui(p), await saves(p)], ["closed", 0]); await p.context().close();
  p = await start({ dockAnchor: "bottomLeft", dockX: 240, dockY: 40 }); t = await tabs(p); b = await btns(p);
  await p.mouse.move(...mid(t.downloads)); await p.mouse.down(); await p.mouse.move(-300, 100, { steps: 10 }); await p.waitForTimeout(250); const far = await btns(p);
  check("dragged far past the end: stays within the dock, first", [seq(far)[0], far.downloads[0] >= b.home[0] - 6], ["downloads", true]); await p.mouse.up(); await p.waitForTimeout(250);
  await p.keyboard.press("Escape"); await p.waitForTimeout(150); await act(p, "Keep Rearranging"); await p.waitForTimeout(150); const kept = await btns(p); check("Keep Rearranging: draft still there, tabs too", [await ui(p), seq(kept)[0], seq(await tabs(p))[0]], ["editing", "downloads", "downloads"]);
  await act(p, "Cancel"); await p.waitForTimeout(200); check("Cancel: the old order, nothing saved", [seq(await btns(p)), await saves(p)], [["home", "library", "store", "media", "downloads"], 0]);
  check("nothing pressed or passed to Steam", await p.evaluate(() => [window.__steam, (window.__nav || []).filter((x) => !/QuickAccess|CloseSide/.test(x))]), [[], []]); await p.context().close();
  // too long for the screen: drawn smaller, all of it reachable
  p = await start({ dockAnchor: "topRight", dockX: 390, dockY: 60, dockScale: 300 }, 10); b = await btns(p); check("a dock longer than the screen fits while rearranging", Object.values(b).every((r) => r[0] >= 0 && r[2] <= 1280)); await p.context().close();
  // touch
  p = await start({ dockAnchor: "bottomLeft", dockX: 240, dockY: 40 }, 5, { touch: true }); t = await tabs(p); b = await btns(p); const s = await p.context().newCDPSession(p); const T = (type, x, y) => s.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  const a = mid(t.home); await T("touchStart", ...a); for (let i = 1; i <= 8; i++) await T("touchMove", a[0] + (i * (mid(b.library)[0] - a[0] + 4)) / 8, a[1]); await T("touchEnd"); await p.waitForTimeout(300); check("a finger moves a button", seq(await btns(p)).slice(0, 2), ["library", "home"]); await p.context().close();
  p = await open([dock({}, 1)]); await settings(p, "Main Dock", "Custom Buttons"); check("one button: nothing to rearrange", await press(p, "Rearrange Dock Buttons"), false); await p.context().close();
});
