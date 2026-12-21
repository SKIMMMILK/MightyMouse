// 21b: Steam's keyboard up while a game runs and no Steam menu is open (Game Mode shows only the keyboard over
// the game): every dock hides, even one the keyboard does not cover. With the Steam menu or Quick Access open
// over the game, and outside games, the usual rule (hidden only where the keyboard covers it) is kept.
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
  const kb = (on) => p.evaluate((on) => {
    window.VirtualKeyboardManager.IsShowingVirtualKeyboard = on;
    if (on && !document.getElementById("kb")) { const k = document.createElement("div"); k.id = "kb"; k.style.cssText = "position:fixed;left:0;bottom:0;width:1280px;height:330px;background:#222";
      k.innerHTML = '<div class="Layout_qwerty" style="margin:20px 140px;height:280px;width:1000px"><div class="Row_1" style="height:50px"></div></div>'; document.body.appendChild(k); }
    if (!on) document.getElementById("kb")?.remove();
  }, on);
  const shown = () => p.evaluate(() => ["0", "1"].map((i) => (document.querySelector(`[data-ma-dock="${i}"]`) ? "on" : "gone")).join(" / "));
  const set = (game, menu) => p.evaluate(([game, menu]) => { window.__router.MainRunningApp = game ? { appid: game, display_name: "Game" } : undefined; window.__router.WindowStore.GamepadUIMainWindowInstance.MenuStore.m_eOpenSideMenu = menu; }, [game, menu]);
  for (const [name, game, menu] of [["no game", 0, 0], ["in a game, no Steam menu", 413150, 0], ["in a game, Steam menu open", 413150, 1], ["in a game, Quick Access open", 413150, 2]]) {
    await set(game, menu); await kb(true); await p.waitForTimeout(600);
    const up = await shown();
    await kb(false); await p.waitForTimeout(600);
    console.log(`${name}: keyboard up -> top dock / bottom dock ${up}; keyboard gone -> ${await shown()}`);
  }
  const log = await p.evaluate(() => (window.__calls || []).filter((c) => c[0] === "log_debug" && /overlay kb up/.test(c[1][0])).map((c) => c[1][0]));
  console.log("log:", JSON.stringify(log));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
