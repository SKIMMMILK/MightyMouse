// 20a: the Dock Backdrop's corners follow the buttons' rounding: the space between an end button and the backdrop
// edge changes smoothly around the corner (from the end padding to the side padding), never closer than the smaller
// of the two. Measured on the shapes' own geometry (border radii and boxes), for a row and a column.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const errs = [];
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } }); p.on("pageerror", (e) => errs.push(String(e)));
  const keys = ["MUTE", "VOLUMEDOWN", "VOLUMEUP"].map((k, i) => ({ id: "k" + i, label: "", keys: [k] }));
  await p.addInitScript((k) => { window.__settings = { docksAll: true, arrows: false, clockButton: false, docks: [
    { id: "a", dockAnchor: "topRight", dockX: 390, dockY: 5, dockBackdrop: true, customButtons: k },
    { id: "v", dockAnchor: "bottomLeft", dockX: 240, dockY: 60, dockVertical: true, dockBackdrop: true, customButtons: k }] }; }, keys);
  await p.goto("file://" + __dirname + "/page2.html"); await p.evaluate(() => window.__mount()); await p.waitForTimeout(1500);
  for (const dock of [0, 1]) {
    const g = await p.evaluate((dock) => {
      const d = document.querySelector(`[data-ma-dock="${dock}"]`);
      const cap = Array.from(d.querySelectorAll("*")).concat([d]).find((x) => getComputedStyle(x).boxShadow.includes("inset") && getComputedStyle(x).borderTopLeftRadius !== "0px");
      const btn = d.querySelector(".ma-btn");
      const c = cap.getBoundingClientRect(), q = btn.getBoundingClientRect();
      const rr = getComputedStyle(cap).borderTopLeftRadius.split(" ").map(parseFloat); const ra = rr[0], rb = rr[1] ?? rr[0];
      const r = parseFloat(getComputedStyle(btn).borderTopLeftRadius);
      // walk the button's top-left corner arc and measure the shortest distance to the backdrop's corner curve
      const capPt = (t) => [c.left + ra - ra * Math.cos(t), c.top + rb - rb * Math.sin(t)];
      let mn = 1e9, mx = 0;
      for (let i = 0; i <= 90; i++) { const t = i / 90 * Math.PI / 2; const bx = q.left + r - r * Math.cos(t), by = q.top + r - r * Math.sin(t);
        let m = 1e9; for (let j = 0; j <= 720; j++) { const [x, y] = capPt(j / 720 * Math.PI / 2); m = Math.min(m, Math.hypot(x - bx, y - by)); }
        mn = Math.min(mn, m); mx = Math.max(mx, m); }
      return { side: (q.top - c.top).toFixed(1), end: (q.left - c.left).toFixed(1), radius: `${ra}/${rb}`, mn: mn.toFixed(1), mx: mx.toFixed(1) };
    }, dock);
    console.log(`${dock ? "column" : "row"}: padding top ${g.side} px, left ${g.end} px; backdrop corner ${g.radius} px; gap around the first button's corner: ${g.mn} to ${g.mx} px`);
  }
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
