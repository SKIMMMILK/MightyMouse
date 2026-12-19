// 19d: every dock alike. Fresh install (Main Dock: bottom left 240,1, Home / Library / Quick Access / Keyboard,
// no Quick Access / Keyboard toggles, removable); with no docks "Add a Dock"; a template asks for a Location
// (corner defaults, +40 when taken; Copy skips it); an empty dock's placeholder while its settings are hovered;
// wording (clock arrows, Dock "&", "Turn on Docks").
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 4000 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300); // no settings: a fresh install
  await p.evaluate(() => { window.__mount(); const c = document.getElementById("content"); c.style.top = "0px"; c.style.width = "360px"; window.__R.createRoot(c).render(window.__plugin.content); });
  await p.waitForTimeout(500);
  const texts = () => p.evaluate(() => Array.from(document.querySelectorAll("#content [data-label], #content button.bi")).map((x) => (x.getAttribute("data-label") || x.textContent).replace("▸", "").trim()).filter(Boolean));
  const docks = () => p.evaluate(() => Array.from(document.querySelectorAll("[data-ma-dock]")).map((d) => { const r = d.getBoundingClientRect(); return `#${d.getAttribute("data-ma-dock")} [${Array.from(d.children).map((x) => x.getAttribute("aria-label") || x.textContent).join(", ")}] at ${Math.round(r.left)},${Math.round(innerHeight - r.bottom)} from bottom-left`; }));
  const saved = () => p.evaluate(() => { const c = (window.__calls || []).filter((x) => x[0] === "set_settings" && x[1][0].docks).pop(); return c ? c[1][0].docks.map((d) => `${d.dockName || "(unnamed)"} ${d.dockAnchor} ${d.dockX},${d.dockY} [${d.customButtons.map((x) => x.action || x.keys.join("+")).join(",")}]`) : null; });
  console.log("descriptions:", JSON.stringify(await p.evaluate(() => Array.from(document.querySelectorAll("#content [data-ma-desc]")).filter((d) => /clock|panels/.test(d.textContent)).map((d) => d.textContent))));
  console.log("fresh install, on screen:", JSON.stringify(await docks()));
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Dock"]').click()); await p.waitForTimeout(450);
  console.log("Dock section:", JSON.stringify(await texts()));
  console.log("Turn on Docks description:", await p.evaluate(() => { const el = document.querySelector('#content [data-label="Turn on Docks"]'); let f = el[Object.keys(el).find((x) => x.startsWith("__reactFiber"))]; while (f && !(f.memoizedProps && f.memoizedProps.description)) f = f.return; return f && f.memoizedProps.description; }));
  await p.evaluate(() => window.__openBar("Main Dock")); await p.waitForTimeout(450);
  const t = await texts();
  console.log("Main Dock opened:", JSON.stringify(t.slice(t.indexOf("Main Dock"))), "| Quick Access / Keyboard toggles gone:", !t.includes("Quick Access Button") && !t.includes("On-Screen Keyboard Button"));
  // remove it (two clicks)
  for (let i = 0; i < 2; i++) { await p.evaluate(() => Array.from(document.querySelectorAll("#content button")).find((x) => /Remove This Dock|Click Again to Remove/.test(x.textContent)).click()); await p.waitForTimeout(200); }
  console.log("Main Dock removed -> saved:", JSON.stringify(await saved()), "| panel:", JSON.stringify(await texts()), "| on screen:", JSON.stringify(await docks()));
  // add docks: template -> Location
  const add = async (template, corner) => {
    await p.evaluate(() => Array.from(document.querySelectorAll("#content button.bi")).filter((x) => /^Add (a|Another) Dock$/.test(x.textContent.trim())).pop().click()); await p.waitForTimeout(150);
    await p.evaluate((n) => Array.from(document.querySelectorAll("#ctxmenu .ctx-item")).find((x) => x.textContent === n).click(), template); await p.waitForTimeout(250);
    const menu = await p.evaluate(() => ({ title: document.querySelector("#ctxmenu .ctx-title")?.textContent, items: Array.from(document.querySelectorAll("#ctxmenu .ctx-item")).map((x) => x.textContent) }));
    if (corner) { await p.evaluate((n) => Array.from(document.querySelectorAll("#ctxmenu .ctx-item")).find((x) => x.textContent === n).click(), corner); await p.waitForTimeout(300); }
    return menu;
  };
  console.log("after Media Control:", JSON.stringify(await add("Media Control", "Bottom Left")));
  await add("Audio Settings", "Bottom Left"); await add("Custom (Make your Own)", "Top Left");
  console.log("Copy menu (no Location):", JSON.stringify(await add("Copy an Existing Dock", "Media Control")));
  console.log("saved:", JSON.stringify(await saved()));
  console.log("on screen:", JSON.stringify(await docks()), "| add offered with 4:", JSON.stringify((await texts()).filter((x) => /^Add (a|Another) Dock$/.test(x))));
  // the empty Custom dock (Dock 3): nothing on screen until its settings are hovered
  const empty = () => p.evaluate(() => { const e = document.querySelector(".ma-empty"); if (!e) return "none"; const r = e.getBoundingClientRect(); return `"${e.textContent}" breathing=${e.classList.contains("ma-breathe")} at ${Math.round(r.left)},${Math.round(r.top)} (dock ${e.parentElement.getAttribute("data-ma-dock")})`; });
  console.log("empty dock, settings not hovered:", await empty());
  await p.evaluate(() => window.__openBar("Dock 3")); await p.waitForTimeout(450);
  const hoverOn = (on) => p.evaluate(([on]) => { const l = Array.from(document.querySelectorAll("#content [data-label='Show this Dock']"))[2]; let el = l; for (let i = 0; i < 6 && el; i++) el = el.parentElement; l.dispatchEvent(new MouseEvent(on ? "mouseover" : "mouseout", { bubbles: true })); }, [on]);
  await hoverOn(true); await p.waitForTimeout(300);
  console.log("empty dock, its settings hovered:", await empty());
  await hoverOn(false); await p.waitForTimeout(1400);
  console.log("pointer left its settings:", await empty());
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
