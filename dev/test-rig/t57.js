// 19c: Distance from Top/Bottom Edge Default marker follows the corner (top corners 5, bottom corners 1)
// without changing the distance, and the marker lands exactly on that value; a fresh Main Dock starts 1 from
// the bottom.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const errs = [];
  const panel = async (settings) => {
    const p = await b.newPage({ viewport: { width: 1280, height: 5000 } }); p.on("pageerror", (e) => errs.push(String(e)));
    if (settings) await p.addInitScript((s) => { window.__settings = s; }, settings);
    await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
    await p.evaluate(() => { window.__mount(); const c = document.getElementById("content"); c.style.top = "0px"; c.style.width = "360px"; window.__R.createRoot(c).render(window.__plugin.content);
      window.__fiber = (el) => el[Object.keys(el).find((x) => x.startsWith("__reactFiber"))]; });
    await p.waitForTimeout(500);
    await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Dock"]').click()); await p.waitForTimeout(450); await p.evaluate(() => window.__openBar("Main Dock")); await p.waitForTimeout(450); // (19d) every dock has its own bar
    for (const t of ["Dock Appearance, Location and Customization", "Dock Location"]) { await p.evaluate((t) => Array.from(document.querySelectorAll("#content button")).filter((x) => x.textContent.replace("▸", "").trim() === t)[0].click(), t); await p.waitForTimeout(450); }
    return p;
  };
  // the Top/Bottom slider: its value, its reset, and the value under its Default marker
  const edge = (p) => p.evaluate(() => {
    const el = Array.from(document.querySelectorAll("#content [data-value]")).find((x) => { let f = window.__fiber(x); while (f && !(f.memoizedProps && f.memoizedProps.notchLabels)) f = f.return; return f && f.memoizedProps.max === 200; });
    let f = window.__fiber(el); while (!(f.memoizedProps && f.memoizedProps.notchLabels)) f = f.return;
    // React keeps two copies; use the one matching the page (the stand-in writes its reset value as data-reset)
    if (f.alternate && String(f.memoizedProps.resetValue) !== el.getAttribute("data-reset")) f = f.alternate;
    const m = f.memoizedProps;
    const at = m.min + m.notchLabels[0].notchIndex * (m.max - m.min) / (m.notchCount - 1);
    return `value ${m.value} | reset ${m.resetValue} | marker sits on ${at} (${m.notchCount} notches)`;
  });
  const p = await panel({ dockEnabled: true, dockAnchor: "bottomLeft", dockY: 30 });
  const corner = (c) => p.evaluate((c) => { const el = Array.from(document.querySelectorAll("#content [data-opts]")).find((x) => x.textContent.startsWith("Dock Corner")); let f = window.__fiber(el); while (f && !(f.memoizedProps && f.memoizedProps.rgOptions)) f = f.return; f.memoizedProps.onChange({ data: c }); }, c);
  for (const c of ["bottomLeft", "topLeft", "topRight", "bottomRight"]) { await corner(c); await p.waitForTimeout(500); console.log(c.padEnd(11), await edge(p)); }
  await p.close();
  const fresh = await panel(null);
  console.log("fresh install, Main Dock:", await edge(fresh));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
