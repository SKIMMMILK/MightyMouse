const { chromium } = require("playwright"); const fs = require("fs");
const SET = { qamButton: true, dockOsk: true, dockArrows: false, dockAnchor: "topRight", dockX: 390, dockY: 5,
  customButtons: [["scroll-left"], ["scroll-right"], [null, "NEXTSONG"], [null, "BRIGHTNESSUP"], [null, "BRIGHTNESSDOWN"], ["screenreader"]].map(([a, k], i) => ({ id: "b" + i, label: "", keys: k ? [k] : [], ...(a ? { action: a } : {}) })) };
(async () => {
  const b = await chromium.launch();
  for (const build of ["19c", "19d"]) {
    fs.copyFileSync(`/tmp/out-${build}.js`, __dirname + "/out.js");
    const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
    await p.addInitScript((s) => { window.__settings = s; }, SET);
    await p.goto("file://" + __dirname + "/page.html"); await p.evaluate(() => window.__mount()); await p.waitForTimeout(800);
    const rows = await p.evaluate(() => Array.from(document.querySelectorAll('[data-ma-dock="0"] > *')).map((x, i, all) => {
      const r = x.getBoundingClientRect(); const prev = i ? all[i - 1].getBoundingClientRect() : null; const cs = getComputedStyle(x);
      const g = x.querySelector("svg, span") ; const gr = g ? g.getBoundingClientRect() : null;
      return `${(x.title || x.textContent).padEnd(22).slice(0, 22)} x=${r.left.toFixed(1).padStart(6)} w=${r.width.toFixed(1).padStart(5)} gap=${prev ? (r.left - prev.right).toFixed(1).padStart(4) : "   -"} font=${cs.fontSize} glyph=${gr ? `${g.tagName} ${gr.width.toFixed(1)}x${gr.height.toFixed(1)} centre-offset ${((gr.left + gr.width / 2) - (r.left + r.width / 2)).toFixed(1)}` : "text"}`;
    }));
    console.log(`--- ${build}\n` + rows.join("\n"));
    await p.close();
  }
  await b.close();
})();
