// Docks: Main Dock, size scaling, template pop-up ("Suggested Templates"), screen reader / magnifier, audio.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 4000 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => {
    window.__settings = {
      dockEnabled: true, dockArrows: false, qamButton: true, dockOsk: true, dockAnchor: "bottomLeft", dockScale: 150,
      customButtons: [{ id: "l", label: "", keys: [], action: "scroll-left" }, { id: "r", label: "", keys: [], action: "scroll-right" }],
    };
    window.__ret = { cycle_audio_output: { ok: true, name: "Legion Go Speakers", error: "" }, is_game_mode: false };
  });
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { window.__mount(); const c = document.getElementById("content"); c.style.top = "0px"; c.style.width = "320px"; window.__root = window.__R.createRoot(c); window.__root.render(window.__plugin.content); });
  await p.waitForTimeout(500);
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Dock"]').click() /* 20h: one main section open at a time */); await p.waitForTimeout(450);
  const dock0 = await p.evaluate(() => { const d = document.querySelector('[data-ma-dock="0"]'); return d && { t: d.style.transform, o: d.style.transformOrigin, n: d.querySelectorAll("button").length }; });
  console.log("main dock style:", JSON.stringify(dock0));
  const t1 = await p.evaluate(() => document.querySelector("#content").textContent);
  console.log("Main Dock title:", t1.includes("Main Dock"), "| scroll toggle gone:", !t1.includes("Scroll Left / Right Buttons"));
  const clickBtn = (t) => p.evaluate((t) => { const b = Array.from(document.querySelectorAll("#content button.bi")).filter((x) => x.textContent.trim() === t); b[b.length - 1].click(); }, t);
  await clickBtn("Add Another Dock"); await p.waitForTimeout(300);
  console.log("menu:", JSON.stringify(await p.evaluate(() => ({ title: document.querySelector("#ctxmenu .ctx-title")?.textContent, items: Array.from(document.querySelectorAll("#ctxmenu .ctx-item")).map((x) => x.textContent), dropdownArrowStyle: !!document.querySelector('#content [data-opts*="Media Control"]') }))));
  const pickMenu = (name) => p.evaluate((name) => Array.from(document.querySelectorAll("#ctxmenu .ctx-item")).find((x) => x.textContent === name).click(), name);
  await pickMenu("Audio Settings"); await p.waitForTimeout(250);
  console.log("(19d) then:", JSON.stringify(await p.evaluate(() => ({ title: document.querySelector("#ctxmenu .ctx-title")?.textContent, items: Array.from(document.querySelectorAll("#ctxmenu .ctx-item")).map((x) => x.textContent) }))));
  await pickMenu("Top Right"); await p.waitForTimeout(400);
  await clickBtn("Add Another Dock"); await p.waitForTimeout(300); await pickMenu("Accessibility"); await p.waitForTimeout(250); await pickMenu("Top Right"); await p.waitForTimeout(400);
  const saved = await p.evaluate(() => (window.__calls || []).filter((c) => c[0] === "set_settings" && c[1][0].docks).pop()[1][0].docks.slice(1).map((d) => `${d.dockName} @${d.dockAnchor} ${d.dockX},${d.dockY}: ` + d.customButtons.map((x) => x.action || x.keys.join("+")).join(",")));
  console.log("saved:", JSON.stringify(saved));
  const press = (dock, i) => p.evaluate(([dock, i]) => { window.__nav = []; window.__toasts = []; window.__calls = []; window.__sets = []; document.querySelectorAll(`[data-ma-dock="${dock}"] button`)[i].click(); }, [dock, i]);
  const after = () => p.evaluate(() => ({ nav: window.__nav, toasts: window.__toasts, sets: window.__sets, log: (window.__calls || []).filter((c) => c[0] === "log_debug").map((c) => c[1][0]).filter((l) => !l.startsWith("shortcut")) }));
  // not in Game Mode: nothing happens (no Accessibility page, no message)
  await p.evaluate(() => { window.settingsStore = { m_ClientSettings: { accessibility_screen_reader_enabled: false } }; window.SteamClient = { Settings: { SetSetting: (m) => window.__sets.push(m) } }; });
  await press(2, 0); await p.waitForTimeout(300);
  console.log("screen reader outside Game Mode:", JSON.stringify(await after()));
  await p.evaluate(() => { window.__ret.is_game_mode = true; });
  await press(2, 0); await p.waitForTimeout(300);
  console.log("screen reader in Game Mode (off -> on):", JSON.stringify(await after()));
  await p.evaluate(() => { window.settingsStore.m_ClientSettings.accessibility_screen_reader_enabled = true; });
  await press(2, 0); await p.waitForTimeout(300);
  console.log("screen reader in Game Mode (on -> off):", JSON.stringify(await after()));
  await press(2, 2); await p.waitForTimeout(300);
  console.log("magnifier:", JSON.stringify(await after()));
  await press(1, 3); await p.waitForTimeout(300);
  console.log("audio:", JSON.stringify(await p.evaluate(() => ({ calls: window.__calls.map((c) => c[0]), toasts: window.__toasts }))));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
