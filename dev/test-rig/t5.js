const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = []; p.on("pageerror", (e) => errs.push(e.stack.slice(0,300)));
  await p.addInitScript(() => {
    window.__shows = 0; window.__hidden = 0;
    const flag = { m_x: 1 }; // unknown shape on purpose
    window.__flag = flag;
    window.VirtualKeyboardManager = { IsShowingVirtualKeyboard: flag,
      SetActiveVirtualKeyboardTarget() {}, ShowVirtualKeyboard() { window.__shows++; window.__kbOn(); },
      SetVirtualKeyboardHidden() { window.__hidden++; window.__kbOff(); }, SetVirtualKeyboardDone() {} };
    window.__kbOn = () => { if (document.getElementById("kb")) return; const k = document.createElement("div"); k.id = "kb"; k.className = "DefaultTheme abc"; k.style.cssText = "position:fixed;left:0;bottom:0;width:1280px;height:330px;background:#222";
      k.innerHTML = '<div class="_45rH Layout_qwerty" style="margin:20px 140px;height:280px;width:1000px"><div class="d-x Row_1 Panel" style="height:50px"></div><div class="d-x Row_4 Panel" style="height:50px"></div></div>'; document.body.appendChild(k); };
    window.__kbOff = () => document.getElementById("kb")?.remove();
  });
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { const i = document.createElement("input"); i.id = "txt"; i.style.cssText = "position:fixed;left:600px;top:60px;width:200px"; document.body.appendChild(i); window.__mount(); });
  await p.waitForTimeout(800);
  const nBtn = () => p.evaluate(() => document.querySelectorAll("[data-ma-dock] .ma-btn").length);
  const clock = () => p.evaluate(() => !!document.querySelector(".ma-clock, [data-ma-root] [title='Quick Access Menu']:not(.ma-btn)"));
  await p.click("#txt"); await p.waitForTimeout(1500);
  console.log("text click: show calls", await p.evaluate(() => window.__shows), "dock buttons", await nBtn(), "clock present", await clock());
  await p.evaluate(() => window.__kbOff()); await p.waitForTimeout(700);
  console.log("keyboard closed (field still focused): dock buttons", await nBtn());
  // open from the dock, then close with the dock icon (keyboard at bottom but leave dock uncovered? it covers -> use a narrower keyboard)
  await p.evaluate(() => { window.__kbOn = ((orig) => () => { orig(); document.getElementById("kb").style.cssText = "position:fixed;left:500px;bottom:0;width:700px;height:330px"; document.querySelector("#kb .Layout_qwerty").style.cssText = "margin:20px;height:280px;width:600px"; })(window.__kbOn); });
  await p.evaluate(() => document.activeElement.blur());
  const kbBtn = await p.evaluate(() => { const r = document.querySelectorAll("[data-ma-dock] .ma-btn")[3].getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await p.mouse.click(kbBtn.x, kbBtn.y); await p.waitForTimeout(900);
  console.log("dock icon opened keyboard:", await p.evaluate(() => !!document.getElementById("kb")), "dock buttons (not covered):", await nBtn());
  await p.mouse.click(kbBtn.x, kbBtn.y); await p.waitForTimeout(900);
  console.log("dock icon again -> keyboard gone:", await p.evaluate(() => !document.getElementById("kb")), "hide calls", await p.evaluate(() => window.__hidden));
  // Steam left menu open -> dock slides right
  const x0 = await p.evaluate(() => document.querySelector("[data-ma-dock]").getBoundingClientRect().left);
  await p.evaluate(() => (window.__router.WindowStore.GamepadUIMainWindowInstance.MenuStore.m_eOpenSideMenu = 1)); await p.waitForTimeout(900);
  const x1 = await p.evaluate(() => document.querySelector("[data-ma-dock]").getBoundingClientRect().left);
  await p.evaluate(() => (window.__router.WindowStore.GamepadUIMainWindowInstance.MenuStore.m_eOpenSideMenu = 0)); await p.waitForTimeout(900);
  const x2 = await p.evaluate(() => document.querySelector("[data-ma-dock]").getBoundingClientRect().left);
  console.log("dock left: normal / Steam menu open / closed:", Math.round(x0), Math.round(x1), Math.round(x2));
  const logs = await p.evaluate(() => (window.__calls || []).filter((c) => c[0] === "log_debug").map((c) => c[1][0].slice(0, 140)));
  console.log("log:", JSON.stringify(logs, null, 1));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
