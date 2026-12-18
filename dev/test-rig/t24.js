const { chromium } = require("playwright");
(async () => {
  const ids = ["home","library","store","media","downloads","chat","settings","power","steammenu","q-notif","q-settings","q-perf","q-music","q-help","q-decky","q-mm","back"];
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript((ids) => { window.__settings = { customButtons: [...ids.map((a, i) => ({ id: "s" + i, label: "", keys: [], action: a })), { id: "k", label: "", keys: ["VOLUMEUP"] }] }; }, ids);
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => window.__mount()); await p.waitForTimeout(600);
  const btns = await p.evaluate(() => Array.from(document.querySelectorAll(".ma-custom")).map((b) => b.textContent));
  console.log("dock labels:", btns.join(" | "));
  const res = [];
  for (let i = 0; i < btns.length; i++) {
    await p.evaluate((i) => { window.__nav = []; window.__calls = []; document.querySelectorAll(".ma-custom")[i].click(); }, i);
    await p.waitForTimeout(50);
    res.push(btns[i] + " -> " + (await p.evaluate(() => (window.__nav || []).join(" + ") || (window.__calls || []).filter((c) => c[0] === "press_keys").map((c) => "press_keys " + JSON.stringify(c[1])).join(""))));
  }
  console.log(res.join("\n"));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
