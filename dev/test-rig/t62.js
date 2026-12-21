// 19h: the overlay's own tooltips (no browser "title" tooltips: those open a separate little window on Linux);
// "Hide Advanced Appearance Settings" between up arrows; shutting a dock's section (its bar, its own Collapse
// button or Collapse All Dock Sections) shuts the groups inside it, while Advanced Appearance Settings stay as chosen.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const errs = [];
  const p = await b.newPage({ viewport: { width: 1280, height: 800 } }); p.on("pageerror", (e) => errs.push(String(e)));
  const btns = [["home", ""], ["scroll-left", ""], ["qam", ""], ["osk", ""], ["", "Hi"], ["", ""]].map(([a, l], i) => ({ id: "b" + i, label: l, keys: a ? [] : ["MUTE"], ...(a ? { action: a } : {}) }));
  await p.addInitScript((c) => { window.__settings = { docksAll: true, clockButton: true, docks: [
    { id: "a", dockAnchor: "topRight", dockX: 390, dockY: 5, customButtons: c },
    { id: "v", dockAnchor: "bottomLeft", dockX: 240, dockY: 60, dockVertical: true, customButtons: c.slice(3, 4) }] }; }, btns);
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { window.__mount(); const c = document.getElementById("content"); c.style.top = "0px"; c.style.width = "360px"; window.__R.createRoot(c).render(window.__plugin.content); });
  await p.waitForTimeout(1500);
  console.log("title attributes in the overlay:", await p.evaluate(() => document.querySelectorAll("[data-ma-root] [title]").length));
  console.log("dock button names:", await p.evaluate(() => Array.from(document.querySelectorAll('[data-ma-dock="0"] .ma-btn')).map((x) => x.getAttribute("aria-label")).join(" | ")));
  const hoverTip = async (sel, i, wait) => {
    const r = await p.evaluate(([s, i]) => { const x = document.querySelectorAll(s)[i].getBoundingClientRect(); return [x.left + x.width / 2, x.top + x.height / 2, x.left, x.top, x.right, x.bottom]; }, [sel, i]);
    await p.mouse.move(r[0], r[1]); await p.waitForTimeout(wait);
    const t = await p.evaluate(() => { const x = document.querySelector("[data-ma-tip]"); if (!x) return null; const q = x.getBoundingClientRect(); return { text: x.textContent, l: q.left, t: q.top, r: q.right, b: q.bottom, vis: x.style.visibility }; });
    if (!t) return "no tooltip";
    const where = t.t >= r[5] ? "below" : t.b <= r[3] ? "above" : t.l >= r[4] ? "right of" : t.r <= r[2] ? "left of" : "over";
    return `"${t.text}" ${where} the button, ${t.vis}, inside the screen: ${t.l >= 0 && t.t >= 0 && t.r <= 1280 && t.b <= 800}`;
  };
  console.log("keyboard button, 0.2 s:", await hoverTip('[data-ma-dock="0"] .ma-btn', 3, 200));
  console.log("keyboard button, 0.8 s:", await hoverTip('[data-ma-dock="0"] .ma-btn', 3, 800));
  console.log("pointer away:", await (async () => { await p.mouse.move(640, 400); await p.waitForTimeout(100); return p.evaluate(() => document.querySelector("[data-ma-tip]") ? "tooltip still there" : "tooltip gone"); })());
  for (const [i, n] of [[0, "home"], [1, "scroll left"], [2, "QAM"], [4, "labelled Hi"], [5, "key press"]]) console.log(`${n} button:`, await hoverTip('[data-ma-dock="0"] .ma-btn', i, 800));
  console.log("column dock at the left (beside):", await hoverTip('[data-ma-dock="1"] .ma-btn', 0, 800));
  const r = await p.evaluate(() => { const x = document.querySelector('[data-ma-dock="0"] .ma-btn').getBoundingClientRect(); return [x.left + 10, x.top + 10]; });
  await p.mouse.move(r[0], r[1]); await p.waitForTimeout(800); await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(100);
  console.log("after a click:", await p.evaluate(() => document.querySelector("[data-ma-tip]") ? "tooltip still there" : "tooltip gone"));
  console.log("clock:", await (async () => { if (!(await p.evaluate(() => !!document.querySelector(".ma-clock")))) return "no clock on this page"; return hoverTip(".ma-clock", 0, 800); })());
  await p.mouse.move(640, 400);

  // settings
  const btn = (t) => p.evaluate((t) => Array.from(document.querySelectorAll("#content button")).find((x) => x.textContent.replace("▸", "").trim() === t), t);
  const has = (t) => p.evaluate((t) => Array.from(document.querySelectorAll("#content button")).some((x) => x.textContent.replace("▸", "").trim() === t), t);
  const click = (t) => p.evaluate((t) => Array.from(document.querySelectorAll("#content button")).find((x) => x.textContent.replace("▸", "").trim() === t).click(), t);
  const inner = () => p.evaluate(() => { const t = document.getElementById("content").textContent; return `Dock Location ${/Dock Corner|Hover Spot Corner/.test(t) ? "open" : "shut"}, Dock Appearance ${/Advanced Appearance Settings/.test(t) ? "open" : "shut"}, Custom Buttons ${/Add Another Custom Button|Add a Custom Button/.test(t) ? "open" : "shut"}`; });
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Dock"]').click()); await p.waitForTimeout(450);
  await p.evaluate(() => window.__openBar("Dock 1")); await p.waitForTimeout(450);
  await click("Dock Location"); await p.waitForTimeout(450);
  console.log("Dock Location opened:", await inner());
  await click("Dock Appearance"); await p.waitForTimeout(450);
  await click("Advanced Appearance Settings"); await p.waitForTimeout(300);
  console.log("Hide button:", await p.evaluate(() => { const x = Array.from(document.querySelectorAll("#content button")).find((x) => x.textContent.trim() === "Hide Advanced Appearance Settings"); return x ? `${x.querySelectorAll("svg").length} arrows, arrow then text then arrow: ${x.querySelector("span")?.firstElementChild?.tagName === "svg" && x.querySelector("span")?.lastElementChild?.tagName === "svg"}` : "missing"; }));
  console.log("before shutting Dock 1:", await inner());
  await click("Dock 1"); await p.waitForTimeout(500); await click("Dock 1"); await p.waitForTimeout(500);
  console.log("Dock 1 shut with its bar and opened again:", await inner());
  await click("Dock Appearance"); await p.waitForTimeout(450);
  console.log("Dock Appearance opened again: advanced settings", (await has("Hide Advanced Appearance Settings")) ? "still shown" : "hidden");
  await click("Collapse All Dock Sections"); await p.waitForTimeout(500);
  // (20j) it shuts the Dock section too, back to its title
  console.log("after Collapse All Dock Sections: Dock section", await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Dock"]') ? "shut" : "open"));
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Dock"]').click()); await p.waitForTimeout(450);
  await p.evaluate(() => window.__openBar("Dock 1")); await p.waitForTimeout(500);
  console.log("after Collapse All Dock Sections, Dock 1 opened again:", await inner());
  await click("Custom Buttons"); await p.waitForTimeout(450);
  console.log("Custom Buttons opened:", await inner());
  // (21a) no "Collapse <dock> Section" button any more: the dock's own bar shuts it (and its groups)
  console.log("Collapse Dock 1 Section offered:", await p.evaluate(() => Array.from(document.querySelectorAll("#content button")).some((x) => /Collapse Dock 1 Section/.test(x.textContent))));
  await click("Dock 1"); await p.waitForTimeout(500); await p.evaluate(() => window.__openBar("Dock 1")); await p.waitForTimeout(500);
  console.log("after shutting Dock 1 with its bar, opened again:", await inner());
  await click("Dock Appearance"); await p.waitForTimeout(450);
  console.log("advanced settings after all that:", (await has("Hide Advanced Appearance Settings")) ? "still shown" : "hidden");
  // 19i: one dock section open at a time
  const docksOpen = () => p.evaluate(() => Array.from(document.querySelectorAll("#content button")).filter((x) => /^▸Dock \d/.test(x.textContent.trim()) && x.querySelector("span")?.style.transform === "rotate(90deg)").map((x) => x.textContent.replace("▸", "").trim()).join(", ") || "none");
  await p.evaluate(() => window.__openBar("Dock 1")); await p.waitForTimeout(450);
  console.log("dock sections open:", await docksOpen());
  await click("Dock 2"); await p.waitForTimeout(500);
  console.log("after opening Dock 2:", await docksOpen());
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
