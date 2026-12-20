// 20c: every dock button is the dock's button height whatever is inside (oversized content is cut off at the
// button's edges); brightness buttons are 40 px wide like the other symbols; the temporary magnifier probe and
// client-settings watcher write to the log without errors.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const errs = [];
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } }); p.on("pageerror", (e) => errs.push(String(e)));
  const btns = [["BRIGHTNESSUP"], ["BRIGHTNESSDOWN"], ["MUTE"]].map((k, i) => ({ id: "k" + i, label: "", keys: k })).concat([{ id: "o", label: "", keys: [], action: "osk" }, { id: "t", label: "Long text here", keys: ["MUTE"] }]);
  await p.addInitScript((c) => { window.__settings = { docksAll: true, docks: [{ id: "a", dockAnchor: "topRight", dockX: 390, dockY: 5, customButtons: c }] };
    window.settingsStore = { m_ClientSettings: { accessibility_screen_reader_enabled: false, some_setting: 1 } }; }, btns);
  await p.goto("file://" + __dirname + "/page2.html"); await p.evaluate(() => window.__mount()); await p.waitForTimeout(1500);
  const sizes = () => p.evaluate(() => Array.from(document.querySelectorAll('[data-ma-dock="0"] .ma-btn')).map((x) => { const r = x.getBoundingClientRect(); return `${x.getAttribute("aria-label")} ${r.width.toFixed(0)}x${r.height.toFixed(0)}`; }).join(" | "));
  console.log("buttons:", await sizes());
  // something far too big inside a button (e.g. a huge Steam icon or font character)
  await p.evaluate(() => { const inn = document.querySelector('[data-ma-dock="0"] .ma-btn .ma-in'); const big = document.createElement("div"); big.id = "big"; big.style.cssText = "width:30px;height:90px;background:#fff;flex:none"; inn.appendChild(big); });
  await p.waitForTimeout(200);
  console.log("with 90 px tall content:", await sizes());
  console.log("content cut at the button's edges:", await p.evaluate(() => { const inn = document.getElementById("big").parentElement; const bt = inn.parentElement.getBoundingClientRect(); const top = document.elementFromPoint(bt.left + bt.width / 2, bt.top - 10); return getComputedStyle(inn).overflow === "hidden" && top?.id !== "big"; }));
  await p.evaluate(() => { window.settingsStore.m_ClientSettings.some_setting = 2; }); await p.waitForTimeout(3500);
  const log = await p.evaluate(() => (window.__calls || []).filter((c) => c[0] === "log_debug").map((c) => c[1][0]));
  console.log("log:", JSON.stringify(log.filter((l) => /magnifier probe|client setting changed|client settings:|SteamClient:|^globals|^window "/.test(l)).map((l) => l.slice(0, 90))));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
