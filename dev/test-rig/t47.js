// 18m: Side Edge default marker follows the corner (240 left, 390 top right, 575 bottom right) without
// changing the distance; hovering Remove This Dock makes that dock breathe after 0.5 s.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 5000 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { window.__settings = { dockEnabled: true, dockAnchor: "bottomLeft", dockX: 300, extraDocks: [{ id: "x1", dockEnabled: true, dockArrows: false, qamButton: false, dockOsk: false, dockGhost: true, dockShade: "light", dockIntensity: 50, dockMode: "always", dockAnchor: "topRight", dockX: 390, dockY: 4, rollDir: "down", rollDelay: 2500, zoneW: 120, zoneH: 40, showZone: false, customButtons: [{ id: "c", label: "", keys: ["PLAYPAUSE"] }, { id: "d", label: "", keys: ["MUTE"] }], dockName: "", dockVertical: false, dockAlign: "start", dockScale: 100 }] }; });
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { window.__mount(); const c = document.getElementById("content"); c.style.top = "0px"; c.style.width = "360px"; window.__root = window.__R.createRoot(c); window.__root.render(window.__plugin.content); });
  await p.waitForTimeout(500);
  await p.evaluate(() => {
    window.__fiber = (el) => el[Object.keys(el).find((x) => x.startsWith("__reactFiber"))];
    window.__bar = (t) => Array.from(document.querySelectorAll("#content button")).filter((x) => x.textContent.replace("▸", "").trim() === t).pop();
    document.querySelector('#content .dlg[aria-label="Show Dock"]').click();
  }); await p.waitForTimeout(450);
  const open = async (t, first) => { await p.evaluate(([t, first]) => { const b = Array.from(document.querySelectorAll("#content button")).filter((x) => x.textContent.replace("▸", "").trim() === t); (first ? b[0] : b[b.length - 1]).click(); }, [t, first]); await p.waitForTimeout(450); };
  await open("Main Dock", true); await open("Dock Appearance, Location and Customization", true); await open("Dock Location", true);
  const side = () => p.evaluate(() => { const el = Array.from(document.querySelectorAll("#content [data-label]")).find((x) => x.getAttribute("data-label") === "Distance from Side Edge"); const dd = Array.from(document.querySelectorAll("#content [data-opts]")).find((x) => x.textContent.startsWith("Dock Corner")); return `value ${el.getAttribute("data-value")}, default ${el.getAttribute("data-reset")} (corner shown: ${dd.getAttribute("data-sel")})`; });
  const corner = (c) => p.evaluate((c) => { const el = Array.from(document.querySelectorAll("#content [data-opts]")).find((x) => x.textContent.startsWith("Dock Corner")); let f = window.__fiber(el); while (f && !(f.memoizedProps && f.memoizedProps.rgOptions)) f = f.return; f.memoizedProps.onChange({ data: c }); }, c);
  for (const c of ["bottomLeft", "topLeft", "topRight", "bottomRight"]) { await corner(c); await p.waitForTimeout(600); console.log(c.padEnd(11), await side()); }
  // Remove This Dock hover
  await open("Dock 2", false);
  const breath = () => p.evaluate(() => Array.from(document.querySelectorAll('[data-ma-dock="1"] button')).map((b) => b.classList.contains("ma-breathe") ? "*" : ".").join(""));
  await p.evaluate(() => { const b = Array.from(document.querySelectorAll("#content button")).filter((x) => x.textContent.includes("Remove This Dock")).pop() /* (19d) Dock 2's: every dock has one now */; b.parentElement.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })); }); await p.waitForTimeout(250);
  const early = await breath(); await p.waitForTimeout(450);
  console.log("hover Remove This Dock: after 0.25 s", early, "| after 0.7 s", await breath());
  await p.evaluate(() => { const b = Array.from(document.querySelectorAll("#content button")).filter((x) => x.textContent.includes("Remove This Dock")).pop() /* (19d) Dock 2's: every dock has one now */; b.parentElement.dispatchEvent(new MouseEvent("mouseout", { bubbles: true })); }); await p.waitForTimeout(300);
  console.log("pointer off:", await breath());
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
