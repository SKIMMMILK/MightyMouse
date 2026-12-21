// 18j: dividers by position, Collapse Custom Buttons / Collapse All, Help layout, tick sliders, dock-wide breathing.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 6000 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { window.__settings = { dockEnabled: true, qamButton: true, dockOsk: true, gameArrowOffset: 0, customButtons: [{ id: "a", label: "", keys: ["MUTE"] }, { id: "b", label: "", keys: [], action: "home" }], extraDocks: [{ id: "x1", dockEnabled: true, dockArrows: false, qamButton: false, dockOsk: false, dockGhost: true, dockShade: "light", dockIntensity: 50, dockMode: "always", dockAnchor: "topRight", dockX: 390, dockY: 4, rollDir: "down", rollDelay: 2500, zoneW: 120, zoneH: 40, showZone: false, customButtons: [{ id: "c", label: "", keys: ["PLAYPAUSE"] }], dockName: "", dockVertical: false, dockAlign: "start", dockScale: 100 }] }; });
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { window.__mount(); const c = document.getElementById("content"); c.style.top = "0px"; c.style.width = "360px"; window.__root = window.__R.createRoot(c); window.__root.render(window.__plugin.content); });
  await p.waitForTimeout(500);
  const H = `
    window.__fiber = (el) => el[Object.keys(el).find((x) => x.startsWith("__reactFiber"))];
    window.__sepOf = (el) => { let f = window.__fiber(el).return; return f && f.memoizedProps ? (f.memoizedProps.bottomSeparator ?? "standard") : "?"; };
    window.__bar = (t) => Array.from(document.querySelectorAll("#content button")).filter((x) => x.textContent.replace("▸", "").trim() === t).pop();
  `;
  await p.evaluate(H);
  const click = (t) => p.evaluate((t) => window.__bar(t).click(), t);
  const sepLabel = (l) => p.evaluate((l) => { const el = Array.from(document.querySelectorAll("#content [data-label]")).filter((x) => x.getAttribute("data-label") === l).pop(); return el ? window.__sepOf(el) : "missing"; }, l);
  const sepBtn = (t) => p.evaluate((t) => { const el = window.__bar(t); return el ? window.__sepOf(el) : "missing"; }, t);
  // (20h) one main section open at a time (each measured while open); Chord Customization's rows sit in the section
  const showSec = async (sec) => { await p.evaluate((sec) => document.querySelector(`#content .dlg[aria-label="Show ${sec}"]`).click(), sec); await p.waitForTimeout(500); };
  await showSec("Mouse Navigation"); await click("Arrow Appearance and Customization"); await p.waitForTimeout(400);
  const arrowLast = await sepLabel("Game Row Arrow Position"), arrowMiddle = await sepLabel("Fixed Button Size");
  await showSec("In-Game Steam Menu");
  const chordLast = await sepLabel("Hold Time Required (ms)");
  await showSec("Dock"); await click("Main Dock"); await p.waitForTimeout(500);
  // (19f) only one of a dock's three groups is open at a time: each is opened where it is measured
  const group = async (t) => { await p.evaluate((t) => { const b = Array.from(document.querySelectorAll("#content button")).find((x) => x.textContent.replace("▸", "").trim() === t); if (b && !/90deg/.test(b.querySelector("span")?.style.transform || "")) b.click(); }, t); await p.waitForTimeout(500); };
  await group("Dock Location");
  console.log("last rows lose their line:", JSON.stringify({
    arrowLast, arrowMiddle,
    chordLast,
    dockLocationLast: await p.evaluate(() => { const els = Array.from(document.querySelectorAll("#content [data-label]")).filter((x) => x.getAttribute("data-label") === "Distance from Side Edge"); return window.__sepOf(els[0].parentElement.nextElementSibling?.querySelector("[data-label]") || els[0]); }),
    dockAppearanceShapeOnHover: await (async () => { await group("Dock Appearance"); await click("Advanced Appearance Settings"); await p.waitForTimeout(300); return sepLabel("Button Shape Only on Hover"); })(), // no longer last: keeps its line
    dockAppearanceLast: await sepBtn("Hide Advanced Appearance Settings"), // (19a) the last row: no line
    addButton: await (async () => { await group("Custom Buttons"); return sepBtn("Add Another Custom Button"); })(), collapseButton: await sepBtn("Collapse this Custom Buttons List"),
  }));
  await group("Dock Location");
  console.log("top/bottom slider:", await p.evaluate(() => { const el = Array.from(document.querySelectorAll("#content [data-label]")).find((x) => { const f = window.__fiber(x).return; return f.memoizedProps.tick === undefined && f.memoizedProps.max === 200 && f.memoizedProps.step === 1; }); const f = window.__fiber(el).return; return JSON.stringify({ count: f.memoizedProps.notchCount, labels: f.memoizedProps.notchLabels, reset: f.memoizedProps.resetValue, ticks: f.memoizedProps.notchTicksVisible }); }));
  await group("Dock Appearance");
  console.log("dock size shows its number:", await p.evaluate(() => { const el = Array.from(document.querySelectorAll("#content [data-label]")).find((x) => x.getAttribute("data-label") === "Dock Size (%)"); return window.__fiber(el).return.memoizedProps.showValue === true; }));
  const size = await p.evaluate(() => { const el = Array.from(document.querySelectorAll("#content [data-label]")).find((x) => x.getAttribute("data-label") === "Dock Size (%)"); const f = window.__fiber(el).return; f.memoizedProps.onChange(105); return JSON.stringify({ max: f.memoizedProps.max, count: f.memoizedProps.notchCount, labels: f.memoizedProps.notchLabels }); });
  await p.waitForTimeout(200);
  console.log("dock size:", size, "| saved after moving to 105:", await p.evaluate(() => (window.__calls || []).filter((c) => c[0] === "set_settings" && c[1][0].docks).pop()[1][0].docks[0].dockScale));
  // whole-dock breathing
  const breath = () => p.evaluate(() => ["0", "1"].map((i) => Array.from(document.querySelectorAll(`[data-ma-dock="${i}"] button`)).map((b) => b.classList.contains("ma-breathe") ? "*" : ".").join("")).join(" | "));
  await p.evaluate(() => { const bar = window.__bar("Main Dock"); bar.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })); }); await p.waitForTimeout(250);
  console.log("hover Main Dock bar, after 0.25 s:", await breath()); await p.waitForTimeout(450);
  console.log("hover Main Dock bar, after 0.7 s:", await breath());
  await p.evaluate(() => { window.__bar("Main Dock").dispatchEvent(new MouseEvent("mouseout", { bubbles: true })); window.__bar("Dock 2").dispatchEvent(new MouseEvent("mouseover", { bubbles: true })); }); await p.waitForTimeout(700);
  console.log("hover Dock 2 bar:", await breath());
  await p.evaluate(() => window.__bar("Dock 2").dispatchEvent(new MouseEvent("mouseout", { bubbles: true }))); await p.waitForTimeout(300);
  console.log("pointer off:", await breath());
  // Collapse this Custom Buttons List
  await group("Custom Buttons");
  await click("Collapse this Custom Buttons List"); await p.waitForTimeout(500);
  console.log("custom buttons list collapsed:", await p.evaluate(() => !window.__bar("Add Another Custom Button")));
  // Help
  console.log("Help section:", await p.evaluate(() => { const t = Array.from(document.querySelectorAll("#content .pst")).map((x) => x.textContent); const help = Array.from(document.querySelectorAll("#content .pst")).find((x) => x.textContent === "Help").parentElement; return JSON.stringify({ titles: t, helpRows: Array.from(help.querySelectorAll("[data-label], button.bi")).map((x) => x.getAttribute("data-label") || x.textContent.trim()) }); }));
  // Collapse All
  console.log("collapse-all button while sections are open:", await p.evaluate(() => { const b = window.__bar("Collapse All Sections"); return b ? b.closest(".ps").querySelector(".pst")?.textContent + " section, last button: " + (Array.from(document.querySelectorAll("#content button.bi")).pop() === b) : "missing"; }));
  await click("Collapse All Sections"); await p.waitForTimeout(600);
  console.log("after Collapse All:", await p.evaluate(() => JSON.stringify({ headers: Array.from(document.querySelectorAll("#content .dlg[aria-label]")).map((x) => x.getAttribute("aria-label").split(" ")[0]), collapseAllStillShown: !!window.__bar("Collapse All Sections") })));
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Dock"]').click()); await p.waitForTimeout(500);
  console.log("Dock reopened, docks inside closed:", await p.evaluate(() => !document.querySelector('#content [data-label="Show this Dock"]')));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
