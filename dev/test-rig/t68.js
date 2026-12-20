// 20g: each main section's title has an on/off switch. Off: title, switch and description stay, the bar and
// everything inside go; the settings inside keep their values. Mouse Navigation off stops its arrows and drag.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const errs = [];
  const p = await b.newPage({ viewport: { width: 1280, height: 1600 } }); p.on("pageerror", (e) => errs.push(String(e)));
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { window.__mount(); const c = document.getElementById("content"); c.style.top = "0px"; c.style.width = "360px"; window.__R.createRoot(c).render(window.__plugin.content); });
  await p.waitForTimeout(800);
  const sec = (t) => p.evaluate((t) => { const title = Array.from(document.querySelectorAll("#content .pst")).find((x) => x.textContent === t); const s = title.closest(".ps"); const sw = s.querySelector("button.tgl"); return { switch: sw ? sw.getAttribute("aria-pressed") : "none", bar: !!s.querySelector('.dlg[aria-label^="Show "], .dlg[aria-label^="Hide "]'), description: !!s.querySelector("[data-ma-desc]"), rows: s.querySelectorAll("[data-label], button.bi").length }; }, t);
  const flip = (t) => p.evaluate((t) => { const title = Array.from(document.querySelectorAll("#content .pst")).find((x) => x.textContent === t); title.closest(".ps").querySelector("button.tgl").click(); }, t);
  const saved = () => p.evaluate(() => { const c = (window.__calls || []).filter((x) => x[0] === "set_settings").map((x) => x[1][0]); return JSON.stringify(Object.assign({}, ...c)); });
  for (const t of ["QAM Clock Shortcut", "Mouse Navigation", "In-Game Steam Menu", "Auto On-Screen Keyboard", "Dock"]) console.log(`${t}:`, JSON.stringify(await sec(t)));
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Mouse Navigation"]').click()); await p.waitForTimeout(450);
  console.log("Mouse Navigation open:", JSON.stringify(await sec("Mouse Navigation")));
  for (const t of ["Mouse Navigation", "Auto On-Screen Keyboard", "In-Game Steam Menu", "Dock", "QAM Clock Shortcut"]) { await flip(t); await p.waitForTimeout(300); }
  for (const t of ["QAM Clock Shortcut", "Mouse Navigation", "In-Game Steam Menu", "Auto On-Screen Keyboard", "Dock"]) console.log(`${t} switched off:`, JSON.stringify(await sec(t)));
  console.log("saved:", await saved(), "| docks on screen:", await p.evaluate(() => document.querySelectorAll("[data-ma-dock]").length));
  await flip("Mouse Navigation"); await p.waitForTimeout(450);
  console.log("Mouse Navigation back on:", JSON.stringify(await sec("Mouse Navigation")), "| arrows and drag settings untouched:", !/"arrows"|"middleDrag"/.test(await saved()));
  // 20h: one main section open at a time; clock hover setting; title look copied from Steam's (Help) title
  const openSecs = () => p.evaluate(() => Array.from(document.querySelectorAll('#content .dlg[aria-label^="Hide "]')).map((b) => b.getAttribute("aria-label").slice(5)));
  for (const t of ["Auto On-Screen Keyboard", "In-Game Steam Menu", "Dock", "QAM Clock Shortcut"]) { await flip(t); await p.waitForTimeout(200); }
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Dock"]').click()); await p.waitForTimeout(450);
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show QAM Clock Shortcut"]').click()); await p.waitForTimeout(450);
  console.log("open sections after opening Dock, then QAM Clock Shortcut:", JSON.stringify(await openSecs()));
  console.log("clock section rows:", JSON.stringify(await p.evaluate(() => Array.from(document.querySelectorAll("#content [data-label]")).map((x) => x.getAttribute("data-label")).filter((x) => /Hover/.test(x)))));
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show In-Game Steam Menu"]').click()); await p.waitForTimeout(450);
  console.log("In-Game Steam Menu rows (no Chord Customization bar):", JSON.stringify(await p.evaluate(() => Array.from(document.querySelectorAll("#content [data-label], #content button.bi")).map((x) => x.getAttribute("data-label") || x.textContent.trim()).filter((x) => /Chord|Click|Side|Hold/.test(x)))));
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Auto On-Screen Keyboard"]').click()); await p.waitForTimeout(450);
  console.log("line after Open in Web Pages Too:", await p.evaluate(() => { const s = Array.from(document.querySelectorAll("#content .pst")).find((x) => x.textContent === "Auto On-Screen Keyboard").closest(".ps"); return Array.from(s.querySelectorAll("div")).some((d) => d.style.height === "1px"); }));
  console.log("title look:", await p.evaluate(() => { const t = document.querySelector("#content [data-ma-title]"); const c = getComputedStyle(t); return `${c.fontWeight} ${c.textTransform} ${c.color} ${c.fontSize}`; }), "| Help title:", await p.evaluate(() => { const t = Array.from(document.querySelectorAll("#content .pst")).find((x) => !x.hasAttribute("data-ma-title")); const c = getComputedStyle(t); return `${c.fontWeight} ${c.textTransform} ${c.color} ${c.fontSize}`; }));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
