// 20b: the "Default Dock" template makes a dock like a fresh install's (taken from MAIN_DOCK); the row-scroll
// chevrons are drawn symbols, centred and as tall as the media symbols.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 4000 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { window.__settings = { docksAll: true, docks: [{ id: "x", dockName: "Main Dock", dockAnchor: "topRight", dockX: 390, dockY: 5,
    customButtons: [{ id: "l", label: "", keys: [], action: "scroll-left" }, { id: "r", label: "", keys: [], action: "scroll-right" }, { id: "p", label: "", keys: ["PLAYPAUSE"] }] }] }; });
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { window.__mount(); const c = document.getElementById("content"); c.style.top = "0px"; c.style.width = "320px"; window.__root = window.__R.createRoot(c); window.__root.render(window.__plugin.content); });
  await p.waitForTimeout(800);
  // chevrons: drawn box inside the button
  console.log("scroll buttons:", JSON.stringify(await p.evaluate(() => Array.from(document.querySelectorAll('[data-ma-dock="0"] .ma-btn')).slice(0, 2).map((bt) => { const s = bt.querySelector("svg"); if (!s) return `text "${bt.textContent}"`; const q = bt.getBoundingClientRect(); const r = s.querySelector("path:last-child").getBoundingClientRect(); return `${bt.getAttribute("aria-label")}: symbol ${r.width.toFixed(1)}x${r.height.toFixed(1)}, centre off by x ${(r.left + r.width / 2 - q.left - q.width / 2).toFixed(1)} y ${(r.top + r.height / 2 - q.top - q.height / 2).toFixed(1)}`; }))));
  const clickBtn = (t) => p.evaluate((t) => { const b = Array.from(document.querySelectorAll("#content button.bi")).filter((x) => x.textContent.trim() === t); b[b.length - 1].click(); }, t);
  const pickMenu = (name) => p.evaluate((name) => Array.from(document.querySelectorAll("#ctxmenu .ctx-item")).find((x) => x.textContent === name).click(), name);
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Dock"]').click() /* 20h: one main section open at a time */); await p.waitForTimeout(450);
  await clickBtn("Add Another Dock"); await p.waitForTimeout(300);
  console.log("templates:", JSON.stringify(await p.evaluate(() => Array.from(document.querySelectorAll("#ctxmenu .ctx-item")).map((x) => x.textContent))));
  await pickMenu("Default Dock"); await p.waitForTimeout(250); await pickMenu("Bottom Left"); await p.waitForTimeout(400);
  await clickBtn("Add Another Dock"); await p.waitForTimeout(300); await pickMenu("Default Dock"); await p.waitForTimeout(250); await pickMenu("Top Left"); await p.waitForTimeout(400);
  const saved = await p.evaluate(() => (window.__calls || []).filter((c) => c[0] === "set_settings" && c[1][0].docks).pop()[1][0].docks.slice(1).map((d) => `${d.dockName} @${d.dockAnchor} ${d.dockX},${d.dockY} ${d.dockShade} opacity ${d.buttonOpacity} ${d.dockMode}: ` + d.customButtons.map((x) => x.action || x.keys.join("+")).join(",")));
  console.log("made:", JSON.stringify(saved));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
