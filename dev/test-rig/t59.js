// 19e/19f: with Button Gaps at 0 an always-visible dock's gaps belong to its buttons (each reaches halfway into the
// gap), so sliding across never touches Steam underneath; wider gaps let the mouse through to Steam; a backdrop takes
// the mouse over the whole capsule, except while a button gives way to Steam's bottom bar; just outside the dock
// still reaches Steam; a click in a small gap presses the nearer button.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const errs = [];
  const keys = ["MUTE", "VOLUMEDOWN", "VOLUMEUP"].map((k, i) => ({ id: "k" + i, label: "", keys: [k] }));
  const check = async (page, name, dock) => {
    const p = await b.newPage({ viewport: { width: 1280, height: 800 } }); p.on("pageerror", (e) => errs.push(String(e)));
    await p.addInitScript((d) => { window.__settings = { docks: [d], docksAll: true }; window.VirtualKeyboardManager = { IsShowingVirtualKeyboard: false }; }, dock);
    await p.goto("file://" + __dirname + "/" + page); await p.waitForTimeout(300); await p.evaluate(() => window.__mount()); await p.waitForTimeout(1500);
    const res = await p.evaluate((vertical) => {
      const bs = Array.from(document.querySelectorAll('[data-ma-dock="0"] > button')).map((x) => x.getBoundingClientRect());
      const what = (x, y) => { const e = document.elementFromPoint(x, y); const btn = e && e.closest('[data-ma-dock] > button'); return btn ? "button " + (Array.from(btn.parentElement.children).indexOf(btn) + 1) : e && e.closest("[data-ma-dock]") ? "dock backdrop" : "Steam"; };
      const gaps = []; for (let i = 1; i < bs.length; i++) { const a = bs[i - 1], c = bs[i];
        gaps.push(vertical ? what(a.left + a.width / 2, (a.bottom + c.top) / 2) : what((a.right + c.left) / 2, a.top + a.height / 2)); }
      const f = bs[0], l = bs[bs.length - 1];
      const before = vertical ? what(f.left + f.width / 2, f.top - 3) : what(f.left - 3, f.top + f.height / 2);
      const after = vertical ? what(l.left + l.width / 2, l.bottom + 3) : what(l.right + 3, l.top + l.height / 2);
      const giving = Array.from(document.querySelectorAll('[data-ma-dock="0"] > button')).map((x) => (x.hasAttribute("data-yield") ? "Y" : ".")).join("");
      return { gaps, before, after, giving, pos: [bs[0].left, bs[0].top, bs[1].left, bs[1].top].map(Math.round) };
    }, !!dock.dockVertical);
    console.log(name.padEnd(34), "gap middles:", res.gaps.join(" / "), "| just outside:", res.before, "/", res.after, "| giving way:", res.giving);
    return { p, res };
  };
  await (await check("page.html", "row, always visible", { id: "a", dockAnchor: "topRight", dockX: 390, dockY: 5, customButtons: keys })).p.close();
  await (await check("page.html", "row, Button Gaps +12", { id: "a", dockAnchor: "topRight", dockX: 390, dockY: 5, dockGap: 12, customButtons: keys })).p.close();
  await (await check("page.html", "row, Button Gaps +12, backdrop", { id: "a", dockAnchor: "topRight", dockX: 390, dockY: 5, dockGap: 12, dockBackdrop: true, customButtons: keys })).p.close();
  await (await check("page.html", "column, always visible", { id: "a", dockAnchor: "topLeft", dockX: 240, dockY: 60, dockVertical: true, customButtons: keys })).p.close();
  await (await check("page5.html", "backdrop over Steam's bottom bar", { id: "a", dockAnchor: "bottomLeft", dockX: 10, dockY: 4, dockBackdrop: true, customButtons: [...keys, { id: "k3", label: "", keys: ["PLAYPAUSE"] }, { id: "k4", label: "", keys: ["NEXTSONG"] }] })).p.close();
  await (await check("page5.html", "row over Steam's bottom bar", { id: "a", dockAnchor: "bottomLeft", dockX: 10, dockY: 4, customButtons: [...keys, { id: "k3", label: "", keys: ["PLAYPAUSE"] }, { id: "k4", label: "", keys: ["NEXTSONG"] }] })).p.close();
  // a click in a gap presses the nearer button
  const { p, res } = await check("page.html", "row: click in a gap", { id: "a", dockAnchor: "topRight", dockX: 390, dockY: 5, customButtons: keys });
  await p.evaluate(() => { window.__calls = []; });
  const [x1, y1, x2] = res.pos; const gapL = x1 + 40, gapR = x2; // between button 1 and 2
  await p.mouse.click(gapL + 1, y1 + 17); await p.mouse.click(gapR - 1, y1 + 17);
  console.log("clicks just inside the gap, left then right:", JSON.stringify(await p.evaluate(() => (window.__calls || []).filter((c) => c[0] === "press_keys").map((c) => c[1][0].join("+")))));
  await p.close();
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
