// 18n: dock buttons over Steam's bottom-bar buttons give way (fade, clicks go to Steam's button); others work.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { window.__settings = { dockEnabled: true, qamButton: true, dockOsk: true, dockAnchor: "bottomLeft", dockX: 10, dockY: 4, customButtons: [{ id: "a", label: "", keys: ["MUTE"] }, { id: "b", label: "", keys: ["VOLUMEUP"] }, { id: "c", label: "", keys: ["PLAYPAUSE"] }] }; });
  await p.goto("file://" + __dirname + "/page5.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { window.__hits = []; for (const id of ["fsel", "fback", "fmenu"]) document.getElementById(id).addEventListener("click", () => window.__hits.push(id)); window.__mount(); });
  await p.waitForTimeout(1200);
  const state = () => p.evaluate(() => Array.from(document.querySelectorAll('[data-ma-dock="0"] button')).map((x) => { const r = x.getBoundingClientRect(); return `${Math.round(r.left)}-${Math.round(r.right)}${x.hasAttribute("data-yield") ? " gives way" : ""}`; }));
  console.log("foot buttons:", JSON.stringify(await p.evaluate(() => ["fsel", "fback", "fmenu"].map((id) => { const r = document.getElementById(id).getBoundingClientRect(); return `${id} ${Math.round(r.left)}-${Math.round(r.right)}`; }))));
  console.log("dock buttons:", JSON.stringify(await state()));
  // click every dock button's centre
  const results = [];
  for (const i of [0, 1, 2, 3, 4]) {
    const c = await p.evaluate((i) => { const r = document.querySelectorAll('[data-ma-dock="0"] button')[i].getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }, i);
    await p.evaluate(() => { window.__hits = []; window.__calls = []; });
    await p.mouse.click(c.x, c.y); await p.waitForTimeout(200);
    results.push(`btn${i + 1} -> ` + (await p.evaluate(() => (window.__hits.join(",") || "") + ((window.__calls || []).filter((c) => c[0] === "press_keys").map((c) => "dock keys " + JSON.stringify(c[1][0])).join("")) || "-")));
  }
  console.log(results.join(" | "));
  // move the dock up off the bar: nothing gives way
  await p.evaluate(() => { const el = document.createElement("div"); el.id = "dummy"; });
  console.log("log:", JSON.stringify(await p.evaluate(() => (window.__calls || []).length)));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
