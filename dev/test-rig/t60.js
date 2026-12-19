// 19f: matching Home icons on two docks (Steam-like stand-in house); Top Left side default 310; one of a dock's
// three groups open at a time; docks come back on top when something covers the middle of the screen (not a true
// full-screen cover); the "blocked by" diagnostic line.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const errs = [];
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } }); p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { const h = (id) => ({ id, label: "", keys: [], action: "home" }); window.__settings = { docksAll: true, docks: [
    { id: "a", dockAnchor: "topRight", dockX: 390, dockY: 5, customButtons: [h("h1"), { id: "m", label: "", keys: ["MUTE"] }] },
    { id: "b", dockAnchor: "topLeft", dockX: 310, dockY: 300, customButtons: [h("h2"), { id: "v", label: "", keys: ["VOLUMEUP"] }] }] }; });
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { window.__mount(); const c = document.getElementById("content"); c.style.top = "0px"; c.style.width = "360px"; window.__R.createRoot(c).render(window.__plugin.content); });
  await p.waitForTimeout(800);
  const icons = await p.evaluate(() => Array.from(document.querySelectorAll('[data-ma-dock] > button:first-child svg path')).map((x) => x.getAttribute("d")));
  console.log("Home icon on both docks the same:", icons.length === 2 && icons[0] === icons[1], "| Steam-like house (no overhang):", icons[0] === "M12 3l9 7.2V21h-6.5v-6.5h-5V21H3V10.2z");
  // the docks' groups: one open at a time
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Dock"]').click()); await p.waitForTimeout(450);
  await p.evaluate(() => window.__openBar("Dock 1")); await p.waitForTimeout(450);
  const bar = (t) => p.evaluate((t) => Array.from(document.querySelectorAll("#content button")).filter((x) => x.textContent.replace("▸", "").trim() === t)[0].click(), t);
  const open = () => p.evaluate(() => Array.from(document.querySelectorAll("#content button")).filter((x) => /^(Dock Location|Dock Appearance|Custom Buttons)$/.test(x.textContent.replace("▸", "").trim()) && /90deg/.test(x.querySelector("span")?.style.transform || "")).map((x) => x.textContent.replace("▸", "").trim()));
  for (const g of ["Dock Location", "Dock Appearance", "Custom Buttons", "Dock Location"]) { await bar(g); await p.waitForTimeout(450); console.log(`opened ${g}: open now ${JSON.stringify(await open())}`); }
  await bar("Dock Location"); await p.waitForTimeout(450); console.log("closed it again: open now", JSON.stringify(await open()));
  // Top Left side default
  await bar("Dock Location"); await p.waitForTimeout(450);
  console.log("side edge marker for Top Left:", await p.evaluate(() => { const el = Array.from(document.querySelectorAll("#content [data-label='Distance from Side Edge']"))[0]; return el.getAttribute("data-reset"); }), "(dock 1 is Top Right; checking the table through dock 2)");
  await p.evaluate(() => window.__openBar("Dock 2")); await p.waitForTimeout(450);
  await p.evaluate(() => Array.from(document.querySelectorAll("#content button")).filter((x) => x.textContent.replace("▸", "").trim() === "Dock Location").pop().click()); await p.waitForTimeout(450);
  console.log("dock 2 (Top Left) side edge marker:", await p.evaluate(() => Array.from(document.querySelectorAll("#content [data-label='Distance from Side Edge']")).pop().getAttribute("data-reset")));
  // something goes to the top layer over the middle of the screen (not the whole screen)
  const onTop = () => p.evaluate(() => { const x = document.querySelector('[data-ma-dock="1"] button').getBoundingClientRect(); const e = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2); return e && e.closest("[data-ma-root]") ? "dock" : "cover"; });
  await p.evaluate(() => { const d = document.createElement("div"); d.id = "cover"; d.setAttribute("popover", "manual"); d.style.cssText = "position:fixed;inset:60px 0 60px 0;margin:0;width:100vw;height:calc(100vh - 120px);max-width:none;max-height:none;border:0;background:#123;z-index:2147483647"; document.body.appendChild(d); d.showPopover(); });
  await p.waitForTimeout(100);
  console.log("middle cover just opened, dock 2 (in the middle):", await onTop());
  await p.waitForTimeout(2600);
  console.log("2.6 s later:", await onTop());
  await p.evaluate(() => { document.getElementById("cover").style.inset = "0"; document.getElementById("cover").style.height = "100vh"; document.getElementById("cover").hidePopover(); document.getElementById("cover").showPopover(); });
  await p.waitForTimeout(4200);
  console.log("a true full-screen cover (screen saver) is left alone:", await onTop());
  const logs = await p.evaluate(() => (window.__calls || []).filter((c) => c[0] === "log_debug").map((c) => c[1][0]).filter((x) => /covered by|blocked by/.test(x)));
  console.log("log:", JSON.stringify(logs));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
