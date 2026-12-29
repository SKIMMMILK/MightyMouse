// Shared by the tests of src/features/experimental/ (t71-t74). These check themselves: every line starts PASS or FAIL.
const { chromium } = require("playwright");
const ACTIONS = ["home", "library", "store", "media", "downloads", "chat", "settings", "power", "qam", "osk"];
exports.dock = (o, n = 5) => ({ dockName: "Main Dock", customButtons: ACTIONS.slice(0, n).map((a) => ({ id: a, label: a === "store" ? "Store" : "", keys: [], action: a })), ...o });
exports.run = async (f) => {
  const b = await chromium.launch(); const errs = []; let bad = 0; let good = 0;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const check = (name, got, want = true) => { const ok = same(got, want); ok ? good++ : bad++; console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok ? "" : ` | got ${JSON.stringify(got)} want ${JSON.stringify(want)}`}`); };
  const open = async (docks, { dpr = 1, touch = false, w = 1280, h = 800 } = {}) => {
    const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: touch }); const p = await c.newPage(); p.on("pageerror", (e) => errs.push(String(e.stack || e)));
    await p.addInitScript((d) => { window.__settings = { docksAll: true, docks: d }; }, docks);
    await p.goto("file://" + __dirname + "/page6.html");
    await p.evaluate(() => { window.__steam = []; for (const t of ["click", "mousedown", "keydown", "vgp_onbuttondown"]) document.getElementById("home").addEventListener(t, () => window.__steam.push(t)); document.body.addEventListener("keydown", (e) => e.key !== "Shift" && window.__steam.push("keydown"));
      window.__router.WindowStore.GamepadUIMainWindowInstance.BrowserWindow = window;
      const c = document.createElement("div"); c.id = "content"; c.style.cssText = "position:fixed;left:3000px;top:0;width:360px"; document.body.appendChild(c); window.__mount(); window.__mountContent(); });
    await p.waitForTimeout(700); return p;
  };
  const press = (p, t) => p.evaluate((t) => { const b = Array.from(document.querySelectorAll("#content button")).filter((x) => x.textContent.replace("▸", "").trim() === t).pop(); if (!b) return false; b.click(); return true; }, t);
  const settings = async (p, name, group) => { await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Dock"]')?.click()); await p.waitForTimeout(380); await p.evaluate((n) => window.__openBar(n), name); await p.waitForTimeout(380); await press(p, group); await p.waitForTimeout(380); };
  const saved = (p, i = 0) => p.evaluate((i) => { const c = (window.__calls || []).filter((c) => c[0] === "set_settings" && c[1][0].docks); return c.length ? c[c.length - 1][1][0].docks[i] : null; }, i);
  const saves = (p) => p.evaluate(() => (window.__calls || []).filter((c) => c[0] === "set_settings").length);
  const act = (p, t) => p.evaluate((t) => { const b = Array.from(document.querySelectorAll("[data-ma-edit] .ma-act")).find((x) => x.textContent === t); if (!b) return false; b.click(); return true; }, t);
  const ui = (p) => p.evaluate(() => (document.querySelector(".ma-ask") ? "asking" : document.querySelector("[data-ma-edit]") ? "editing" : "closed"));
  await f({ open, check, press, settings, saved, saves, act, ui });
  console.log(`${good} passed, ${bad} failed`); console.log("errors:", errs.length ? errs : "none"); await b.close();
};
