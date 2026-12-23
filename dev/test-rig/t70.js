// 22a: Steam's keyboard over a game. A game has its own Steam window ("SP Overlay"), whose keyboard the main
// window's flag does not report. There every dock hides unless the Steam menu / Quick Access is open. Big
// Picture's own window keeps the usual rule (hidden only where covered), also while a game is loading.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const errs = [];
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } }); p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => {
    window.VirtualKeyboardManager = { IsShowingVirtualKeyboard: false };
    window.__settings = { docksAll: true, docks: [
      { id: "t", dockName: "Top", dockAnchor: "topRight", dockX: 390, dockY: 5, customButtons: [{ id: "a", label: "", keys: [], action: "home" }] },
      { id: "b", dockName: "Bottom", dockAnchor: "bottomLeft", dockX: 240, dockY: 1, customButtons: [{ id: "c", label: "", keys: [], action: "qam" }] }] };
  });
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => window.__mount()); await p.waitForTimeout(900);
  const kb = (on, how) => p.evaluate(([on, how]) => {
    const ws = window.__router.WindowStore;
    if (how === "main") window.VirtualKeyboardManager.IsShowingVirtualKeyboard = on;
    if (how === "own") ws.OverlayWindows[0].VirtualKeyboardManager.IsShowingVirtualKeyboard = on;
    if (on && how !== "own") { const k = document.createElement("div"); k.id = "kb"; k.style.cssText = "position:fixed;left:0;bottom:0;width:1280px;height:330px;background:#222";
      k.innerHTML = '<div class="Layout_qwerty" style="margin:20px 140px;height:280px;width:1000px"><div class="Row_1" style="height:50px"></div></div>'; document.body.appendChild(k); }
    if (!on) document.getElementById("kb")?.remove();
  }, [on, how]);
  const shown = () => p.evaluate(() => ["0", "1"].map((i) => (document.querySelector(`[data-ma-dock="${i}"]`) ? "on" : "gone")).join(" / "));
  const set = (game, over, menu) => p.evaluate(([game, over, menu]) => {
    window.__router.MainRunningApp = game ? { appid: game } : undefined;
    document.title = over ? "SP Overlay: 1/2/0" : "Steam Big Picture Mode";
    window.__router.WindowStore.OverlayWindows = over ? [{ BrowserWindow: window, MenuStore: { m_eOpenSideMenu: menu }, VirtualKeyboardManager: { IsShowingVirtualKeyboard: false } }] : [];
  }, [game, over, menu]);
  for (const [name, game, over, menu, how] of [
    ["Big Picture, no game", 0, false, 0, "main"],
    ["Big Picture, game loading", 413150, false, 0, "main"],
    ["game window, only its own flag says so", 413150, true, 0, "own"],
    ["game window, only the page shows it", 413150, true, 0, "page"],
    ["game window, Steam menu open", 413150, true, 1, "page"],
    ["game window, Quick Access open", 413150, true, 2, "page"]]) {
    await set(game, over, menu); await kb(true, how); await p.waitForTimeout(600);
    const up = await shown();
    await kb(false, how); await p.waitForTimeout(1000);
    console.log(`${name}: keyboard up -> top dock / bottom dock ${up}; keyboard gone -> ${await shown()}`);
  }
  // 23a: no flash of the docks. With a flag that can be followed (as on current Steam) they are gone at once;
  // when the keyboard goes they wait 0.7 s, unless the Steam menu opens meanwhile
  await p.evaluate(() => {
    const subs = new Set(); const flag = { Value: false, Subscribe: (f) => { subs.add(f); return { Unsubscribe: () => subs.delete(f) }; }, set: (v) => { flag.Value = v; subs.forEach((f) => f()); } };
    window.__flag = flag; window.__subs = subs;
    window.__router.WindowStore.OverlayWindows = [{ BrowserWindow: window, MenuStore: { m_eOpenSideMenu: 0 }, VirtualKeyboardManager: { IsShowingVirtualKeyboard: flag } }];
    window.__seen = () => ["0", "1"].some((i) => document.querySelector(`[data-ma-dock="${i}"]`)) && getComputedStyle(document.querySelector("[data-ma-root]")).opacity !== "0";
  });
  await p.waitForTimeout(400);
  const flash = await p.evaluate(async () => { let most = 0; for (let k = 0; k < 15; k++) { await new Promise((r) => setTimeout(r, 900 + k * 13)); window.__flag.set(true); let n = 0; for (let f = 0; f < 12; f++) { if (window.__seen()) n++; await new Promise((r) => requestAnimationFrame(r)); } most = Math.max(most, n); window.__flag.set(false); } return most; });
  console.log("followed flag, 15 openings: most frames with a dock still showing", flash, "(expect 0)");
  const gone = await p.evaluate(async () => { await new Promise((r) => setTimeout(r, 1000)); window.__flag.set(true); await new Promise((r) => setTimeout(r, 300)); window.__flag.set(false); const t = performance.now(); while (!window.__seen() && performance.now() - t < 3000) await new Promise((r) => requestAnimationFrame(r)); return performance.now() - t; });
  console.log("keyboard gone: docks back after 0.6 to 0.95 s:", gone > 580 && gone < 950, Math.round(gone));
  const menu = await p.evaluate(async () => { window.__flag.set(true); await new Promise((r) => setTimeout(r, 300)); window.__flag.set(false); window.__router.WindowStore.OverlayWindows[0].MenuStore.m_eOpenSideMenu = 1; const t = performance.now(); while (!window.__seen() && performance.now() - t < 3000) await new Promise((r) => requestAnimationFrame(r)); return performance.now() - t; });
  console.log("... but at once (under 0.2 s) when the Steam menu opens:", menu < 200, "| followed once:", await p.evaluate(() => window.__subs.size));
  const log = await p.evaluate(() => (window.__calls || []).filter((c) => c[0] === "log_debug" && /overlay kb up|game window/.test(c[1][0])).map((c) => c[1][0]));
  console.log("log:", JSON.stringify(log.slice(0, 20)));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
