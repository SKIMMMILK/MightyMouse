const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = []; p.on("pageerror", (e) => errs.push(e.stack.slice(0,300)));
  // slow keyboard manager: flag turns true 350 ms after Show is called
  await p.addInitScript(() => {
    window.__shows = 0;
    window.VirtualKeyboardManager = { IsShowingVirtualKeyboard: false,
      SetActiveVirtualKeyboardTarget() {}, ShowVirtualKeyboard() { window.__shows++; setTimeout(() => (window.VirtualKeyboardManager.IsShowingVirtualKeyboard = true), 350); },
      HideVirtualKeyboard() { window.VirtualKeyboardManager.IsShowingVirtualKeyboard = false; }, CloseSessionForever() { window.__bad = 1; } };
  });
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { const i = document.createElement("input"); i.id = "txt"; i.style.cssText = "position:fixed;left:600px;top:60px;width:200px"; document.body.appendChild(i); window.__mount(); });
  await p.waitForTimeout(800);
  await p.click("#txt"); await p.waitForTimeout(2500);
  console.log("show calls after one click (expect 1):", await p.evaluate(() => window.__shows));
  // dock keyboard icon while up -> hides via HideVirtualKeyboard only
  const k = await p.evaluate(() => { const r = document.querySelectorAll("[data-ma-root] .ma-btn")[3]?.getBoundingClientRect(); return r && { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  console.log("dock visible while kb flag up (no rect known -> hidden):", !k);
  await p.evaluate(() => (window.VirtualKeyboardManager.IsShowingVirtualKeyboard = false));
  // probe detection: a bottom-wide element with "keyboard" in its class
  await p.evaluate(() => { const d = document.createElement("div"); d.className = "kbmod_KeyboardRoot_ab12"; d.id = "kb2"; d.style.cssText = "position:fixed;left:200px;bottom:0;width:880px;height:320px;background:#222"; d.innerHTML = '<div class="kbmod_Key_x" style="width:60px;height:50px;margin:200px 400px"></div>'; document.body.appendChild(d); });
  await p.waitForTimeout(900);
  console.log("probe-detected keyboard over dock? dock buttons:", await p.evaluate(() => document.querySelectorAll("[data-ma-root] .ma-btn").length), "arrows/clock hidden:", await p.evaluate(() => !document.querySelector(".ma-clock")));
  await p.evaluate(() => document.getElementById("kb2").remove()); await p.waitForTimeout(900);
  // edge leave: arrows survive a leave reported at the edge
  await p.mouse.move(600, 300); await p.mouse.move(1270, 300, { steps: 10 }); await p.waitForTimeout(500);
  const before = await p.evaluate(() => document.querySelectorAll(".ma-ra").length);
  await p.evaluate(() => document.documentElement.dispatchEvent(new MouseEvent("mouseleave", { clientX: 1279, clientY: 300 })));
  await p.waitForTimeout(300);
  const after = await p.evaluate(() => document.querySelectorAll(".ma-ra").length);
  await p.mouse.move(1275, 300); await p.waitForTimeout(1600);
  console.log("arrows before/after edge-leave/after 1.6s with movement:", before, after, await p.evaluate(() => document.querySelectorAll(".ma-ra").length));
  console.log("dangerous method called:", await p.evaluate(() => !!window.__bad));
  const logs = await p.evaluate(() => (window.__calls || []).filter((c) => c[0] === "log_debug").map((c) => c[1][0].slice(0, 160)));
  console.log("log:", JSON.stringify(logs, null, 1));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
