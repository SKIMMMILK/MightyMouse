// Dock Scrolling on screen: sizes, all ways to scroll, both ends, edges, clicks, roll-out, and its settings.
const { run, dock } = require("./x-lib.js");
run(async ({ open, check, press, settings, saved, saves }) => {
  const S = { id: "a", dockAnchor: "topLeft", dockX: 300, dockY: 200, dockScroll: true, buttonOpacity: 60 };
  const rect = (p, sel) => p.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }, sel);
  const V = '[data-ma-dock="0"]', F = "[data-ma-frame]", TR = "[data-ma-track]";
  const vis = (p) => p.evaluate(() => { const d = document.querySelector('[data-ma-dock="0"]'), v = d.getBoundingClientRect(), col = d.hasAttribute("data-vertical"); return Array.from(d.querySelectorAll("button")).filter((b) => b.style.visibility !== "hidden").map((b) => { const r = b.getBoundingClientRect(); return { id: b.getAttribute("data-ma-b"), at: Math.round((col ? r.top - v.top : r.left - v.left) * 10) / 10, off: b.hasAttribute("data-ma-off") }; }).sort((a, b) => a.at - b.at); });
  const lead = async (p) => (await vis(p)).filter((x) => !x.off)[0]?.id;
  const ends = (p) => p.evaluate(() => Array.from(document.querySelectorAll(".ma-scroll-arrow")).map((a) => a.hasAttribute("data-end")));
  const mid = (r) => [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2]; const wait = (p, n = 700) => p.waitForTimeout(n);
  const nav = (p) => p.evaluate(() => (window.__nav || []).splice(0));
  let p;
  // the set length, in every look
  for (const o of [{}, { dockVertical: true }, { dockScale: 150 }, { dockBackdrop: true, scrollTrack: "after" }, { scrollArrows: false, scrollTrack: "none" }, { dockVertical: true, dockBackdrop: true, scrollLoop: true, scrollEdge: "shelf" }, { dockGap: 14, dockStroke: true, dockShade: "dark" }]) {
    for (const len of [120, 240, 390]) {
      p = await open([dock({ ...S, ...o, scrollLength: len }, 10)], { dpr: 1.46 }); const r = await rect(p, F); const v = o.dockVertical; const pad = o.dockBackdrop ? 16 : 0; const k = (o.dockScale || 100) / 100;
      check(`${JSON.stringify(o)} ${len}: exactly that long`, Math.abs((v ? r[3] - r[1] : r[2] - r[0]) - (len + pad) * k) < 1.5);
      const b = await rect(p, V); check(`... its buttons' area inside it`, b[0] >= r[0] && b[1] >= r[1] && b[2] <= r[2] + 0.1 && b[3] <= r[3] + 0.1 && (await vis(p)).length >= 1);
      await p.context().close();
    }
  }
  p = await open([dock({ ...S, scrollLength: 600 }, 4)]); check("everything fits: no arrows, no trackbar", await p.evaluate(() => document.querySelectorAll(".ma-scroll-arrow,[data-ma-track]").length), 0); await p.context().close();
  // start and end
  p = await open([dock(S, 10)]); let c = mid(await rect(p, V));
  check("at the start: back arrow off, forward on", await ends(p), [true, false]); check("starts with the first button", await lead(p), "home");
  const arrows = await p.evaluate(() => Array.from(document.querySelectorAll(".ma-scroll-arrow")).map((a) => { const r = a.getBoundingClientRect(); return [r.left + 13, r.top + 17]; }));
  const full = async () => (await vis(p)).filter((x) => !x.off).map((x) => x.id); const a0 = await full();
  await p.mouse.click(...arrows[1]); await wait(p); const a1 = await full(); check("arrow: on by a screenful, nothing skipped", a1[0] !== "home" && ["home", "library", "store", "media", "downloads", "chat", "settings", "power", "qam", "osk"].indexOf(a1[0]) <= a0.length);
  await p.mouse.click(...arrows[0]); await wait(p); check("arrow back: at the start again", [await lead(p), await ends(p)], ["home", [true, false]]);
  await p.mouse.move(...arrows[1]); await p.mouse.down(); await wait(p, 1900); await p.mouse.up(); await wait(p); check("arrow held: runs to the end and stops", [await ends(p), (await full()).pop()], [[false, true], "osk"]);
  check("no button was pressed by any of that", await nav(p), []);
  await p.mouse.move(...c); await p.mouse.wheel(0, -3000); await wait(p, 900); check("wheel: back to the start, not past it", [await lead(p), await ends(p)], ["home", [true, false]]);
  await p.mouse.wheel(0, 100); await wait(p); const w = await vis(p); check("wheel: one notch moves 80 px", w[0].at < 0 || w[0].id !== "home"); check("the page under it stays", await p.evaluate(() => document.getElementById("home").scrollTop), 0);
  await p.mouse.wheel(0, -900); await wait(p);
  // middle-mouse drag, flick, ends
  const at = async (id) => (await vis(p)).find((x) => x.id === id)?.at;
  const h0 = await at("home"); await p.mouse.move(c[0] + 60, c[1]); await p.mouse.down({ button: "middle" }); await p.mouse.move(c[0] + 50, c[1], { steps: 3 }); await p.mouse.move(c[0] + 20, c[1], { steps: 6 }); await p.waitForTimeout(150); const held = await at("home"); await p.mouse.up({ button: "middle" }); await wait(p, 300); const rest = await at("home");
  check("middle drag follows the mouse 1:1 and, held still first, stays there", [Math.abs(h0 - held - 34) <= 1.5, Math.abs(rest - held) <= 1], [true, true]);
  const flick = async (dx, touch) => { await p.mouse.move(c[0] - dx / 2, c[1]); await p.mouse.down({ button: "middle" }); for (let i = 1; i <= 6; i++) { await p.mouse.move(c[0] - dx / 2 + (dx * i) / 6, c[1]); await p.waitForTimeout(14); } await p.mouse.up({ button: "middle" }); };
  await p.mouse.wheel(0, -900); await wait(p); await flick(-70); await p.waitForTimeout(30); const f0 = await p.evaluate(() => document.querySelector('[data-ma-b="media"]').getBoundingClientRect().left); await wait(p, 900); const f1 = await p.evaluate(() => document.querySelector('[data-ma-b="media"]').getBoundingClientRect().left);
  check("a flick coasts on after letting go", f0 - f1 > 15); console.log(`  (coasted ${Math.round(f0 - f1)} px)`);
  check("Steam's row under the dock did not move", await p.evaluate(() => Array.from(document.querySelectorAll(".row")).every((r) => r.scrollLeft === 0)));
  await p.mouse.wheel(0, -2000); await wait(p, 900); await p.mouse.move(c[0], c[1]); await p.mouse.down({ button: "middle" }); await p.mouse.move(c[0] + 90, c[1], { steps: 8 }); const over = await at("home"); await p.mouse.up({ button: "middle" }); await wait(p); check("dragged past the start: gives a little, springs back", [over > 5 && over < 45, Math.round(await at("home"))], [true, 0]);
  // trackbar
  const t = await rect(p, TR); const dash = () => p.evaluate(() => { const d = Array.from(document.querySelectorAll("[data-dash]")).filter((x) => x.style.display !== "none").map((x) => x.getBoundingClientRect()); return [d[0].left, d[0].right, d.length]; }); const lines = () => p.evaluate(() => Array.from(document.querySelectorAll("[data-line]")).filter((x) => x.style.display !== "none").map((x) => Math.round(x.getBoundingClientRect().width)));
  let d = await dash(); check("trackbar at the start: dash at its left end, one line", [Math.round(d[0] - t[0]), (await lines()).length], [0, 1]);
  await p.mouse.move((d[0] + d[1]) / 2, mid(t)[1]); await p.mouse.down(); await p.mouse.move((d[0] + d[1]) / 2 + 40, mid(t)[1], { steps: 6 }); let d2 = await dash(); const l2 = await lines(); check("dash slides with the mouse, a line on each side", [Math.abs(d2[0] - d[0] - 40) < 1.5, l2.length], [true, 2]);
  await p.mouse.move((d[0] + d[1]) / 2 + 70, mid(t)[1] + 200, { steps: 6 }); const l3 = await lines(); check("left line grows as the right one shrinks (also with the mouse off the bar)", l3[0] > l2[0] && l3[1] < l2[1]);
  await p.mouse.move(2000, mid(t)[1], { steps: 4 }); await p.mouse.up(); await wait(p, 200); check("slid to the far end: the last button", [(await full()).pop(), await ends(p)], ["osk", [false, true]]);
  await p.mouse.click(t[0] + 4, mid(t)[1]); await wait(p, 900); check("pressing the line goes there", await lead(p), "home");
  // clicks
  await nav(p); await p.mouse.click(c[0], c[1]); await p.waitForTimeout(100); check("a button in view still works", (await nav(p)).length > 0);
  await p.mouse.click(c[0], c[1], { button: "middle" }); await p.waitForTimeout(80); check("a plain middle click does nothing", await nav(p), []);
  const v0 = await rect(p, V); const last = (await vis(p)).filter((x) => x.off).pop(); if (last) { await p.mouse.click(v0[2] - 3, c[1]); await p.waitForTimeout(80); check("a faded-out button cannot be clicked", await nav(p), []); }
  await p.context().close();
  // carousel
  p = await open([dock({ ...S, scrollLoop: true }, 7)]); c = mid(await rect(p, V)); check("carousel: both arrows on, first button in full view", [await ends(p), await lead(p)], [[false, false], "home"]);
  const round = []; const go = await p.evaluate(() => { const r = document.querySelectorAll(".ma-scroll-arrow")[1].getBoundingClientRect(); return [r.left + 13, r.top + 17]; });
  for (let i = 0; i < 12; i++) { await p.mouse.click(...go); await wait(p, 480); const x = await vis(p); round.push(x.every((b, j) => !j || Math.abs(b.at - x[j - 1].at) >= 40) && x[0].at <= 6 && x.length >= 3); }
  check("round and round: never a hole", round.every(Boolean)); await p.mouse.move(...c); await p.mouse.wheel(0, -4000); await wait(p, 1000); check("backwards too", (await vis(p)).length >= 3);
  let ok = true; const tb = await rect(p, TR); const dd = await dash(); await p.mouse.move((dd[0] + dd[1]) / 2, mid(tb)[1]); await p.mouse.down(); let two = false; for (let i = 0; i < 30; i++) { await p.mouse.move((dd[0] + dd[1]) / 2 + i * 12, mid(tb)[1]); const q = await dash(); two = two || q[2] === 2; ok = ok && q[0] >= tb[0] - 0.5 && q[1] <= tb[2] + 0.5; } await p.mouse.up(); check("carousel trackbar: runs off one end and in at the other", [ok, two], [true, true]); await p.context().close();
  p = await open([dock({ ...S, scrollLoop: true, scrollLength: 390 }, 9)]); check("carousel barely longer than the dock: still whole", (await vis(p)).every((b, j, x) => !j || b.at - x[j - 1].at >= 40)); await p.context().close();
  // edges
  for (const e of ["fade", "shelf"]) { p = await open([dock({ ...S, scrollEdge: e }, 10)]); await p.mouse.move(...mid(await rect(p, V))); await p.mouse.wheel(0, 100); await wait(p); const m = await p.evaluate(() => { const d = document.querySelector('[data-ma-dock="0"]'); return [/gradient/.test(d.style.webkitMaskImage || d.style.maskImage), document.querySelectorAll(".ma-shelf").length]; }); check(`edges: ${e}`, m, e === "fade" ? [true, 0] : [false, 2]);
    const vr = await rect(p, V); check(`... nothing of a button takes the mouse outside its area (${e})`, await p.evaluate(([x0, x1, y]) => [x0, x1].every((x) => !document.elementFromPoint(x, y)?.closest("[data-ma-b]")), [vr[0] - 3, vr[2] + 3, mid(vr)[1]])); await p.context().close(); }
  // touch
  p = await open([dock(S, 10)], { touch: true }); c = mid(await rect(p, V)); const s = await p.context().newCDPSession(p); const T = (type, x) => s.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y: c[1] }] });
  await T("touchStart", c[0] + 60); for (let i = 1; i <= 10; i++) { await T("touchMove", c[0] + 60 - i * 11); await p.waitForTimeout(12); } await T("touchEnd"); await wait(p); check("a finger slides it, pressing nothing", [(await lead(p)) !== "home", await nav(p)], [true, []]); await p.touchscreen.tap(...c); await p.waitForTimeout(150); check("a tap presses", (await nav(p)).length > 0); await p.context().close();
  // roll-out: rolls out, stays while on the arrows and trackbar, keeps its place
  p = await open([dock({ ...S, dockMode: "hover", rollDir: "down", dockX: 300, dockY: 100, zoneW: 120, zoneH: 40, rollDelay: 500, dockBackdrop: true, scrollTrack: "after" }, 10)]); const shown = () => p.evaluate(() => getComputedStyle(document.querySelector("[data-ma-frame]")).visibility + "/" + getComputedStyle(document.querySelector('[data-ma-dock="0"]')).visibility);
  check("roll-out: rolled in", await shown(), "hidden/hidden"); await p.mouse.move(360, 120); await wait(p, 400); check("rolled out", await shown(), "visible/visible"); await p.mouse.move(...mid(await rect(p, V)), { steps: 5 }); await p.mouse.wheel(0, 200); await wait(p); const l0 = await lead(p);
  await p.mouse.move(...mid(await rect(p, TR)), { steps: 4 }); await wait(p, 900); check("stays out on the trackbar", await shown(), "visible/visible"); await p.mouse.move(...(await p.evaluate(() => { const r = document.querySelectorAll(".ma-scroll-arrow")[1].getBoundingClientRect(); return [r.left + 13, r.top + 17]; })), { steps: 4 }); await wait(p, 900); check("and on an arrow", await shown(), "visible/visible");
  await p.mouse.move(900, 700); await wait(p, 1100); check("rolls back in", await shown(), "hidden/hidden"); await p.mouse.move(360, 120); await wait(p, 500); check("comes back where it was scrolled to", await lead(p), l0); await p.context().close();
  // settings
  p = await open([dock({ ...S, dockScroll: false }, 10)]); const plain = await rect(p, V); await settings(p, "Main Dock", "Dock Scrolling");
  const set = async (label, v) => { await p.evaluate(([label, v]) => { const el = Array.from(document.querySelectorAll("#content [data-label],#content [data-opts]")).find((x) => (x.hasAttribute("data-opts") ? x.textContent : x.getAttribute("data-label")).startsWith(label)); let f = el[Object.keys(el).find((k) => k.startsWith("__reactFiber"))]; while (f && !(f.memoizedProps && f.memoizedProps.onChange)) f = f.return; f.memoizedProps.onChange(v); }, [label, v]); await wait(p, 250); };
  const rows = () => p.evaluate(() => Array.from(document.querySelectorAll("#content [data-label],#content [data-opts]")).map((x) => x.getAttribute("data-label") || (x.hasAttribute("data-opts") ? x.textContent : "")).filter((x) => /Scrolling Dock|Dock Length|Reach the End|Dock Edges|Scroll Arrows|Trackbar/.test(x)));
  check("off: only its switch", await rows(), ["Scrolling Dock"]); await set("Scrolling Dock", true); check("on: all its options", await rows(), ["Scrolling Dock", "Dock Length", "When You Reach the End", "Dock Edges", "Scroll Arrows", "Trackbar"]);
  await set("Dock Length", 330); const r = await rect(p, F); check("length slider sizes the dock at once", Math.round(r[2] - r[0]), 330); await set("Trackbar", { data: "after" }); await set("Dock Edges", { data: "shelf" }); await set("When You Reach the End", { data: true }); await set("Scroll Arrows", false);
  const q = await saved(p); check("saved", [q.dockScroll, q.scrollLength, q.scrollLoop, q.scrollEdge, q.scrollArrows, q.scrollTrack], [true, 330, true, "shelf", false, "after"]);
  const ex = await p.evaluate(() => { const g = Array.from(document.querySelectorAll("#content button")).find((x) => x.textContent.endsWith("Dock Scrolling")); g.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })); return 1; }); await wait(p, 300); check("its extent is shown while its settings are pointed at", await p.evaluate(() => /rgba\(160, 200, 255/.test(document.querySelector("[data-ma-frame]").style.boxShadow)));
  await set("Scrolling Dock", false); check("off again: exactly the ordinary dock", await rect(p, V), plain); await p.context().close();
  // a button worked on in the settings scrolls into view
  p = await open([dock(S, 10)]); await settings(p, "Main Dock", "Custom Buttons"); await p.evaluate(() => { const g = document.querySelectorAll("#content [data-ma-custom-group] [data-opts]")[9]; g.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })); }); await wait(p, 900); check("the button being edited is brought into view", (await vis(p)).some((x) => x.id === "osk" && !x.off)); await p.context().close();
});
