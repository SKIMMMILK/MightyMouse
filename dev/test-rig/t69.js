// 20j: roll-out tab (visible button on the hover spot, its look and content, Roll Out Requires Click), roll-out
// shown once when switching to roll-out, whole dock breathing while its settings are worked on, Add a Custom
// Button opens the Action menu first (closing it adds nothing), Reset All Settings asks first, Mouse
// Navigation's Collapse This Section shuts the whole section, one divider after the keyboard section's last row,
// plus icons on the Add buttons.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const errs = [];
  const p = await b.newPage({ viewport: { width: 1280, height: 3000 } }); p.on("pageerror", (e) => errs.push(String(e)));
  const btns = ["home", "library", "qam"].map((a) => ({ id: a, label: "", keys: [], action: a }));
  await p.addInitScript((c) => { window.__settings = { docksAll: true, docks: [{ id: "r", dockName: "Roller", dockAnchor: "topLeft", dockX: 300, dockY: 20, dockMode: "hover", rollDir: "down", zoneW: 120, zoneH: 40, rollDelay: 600, buttonOpacity: 0, customButtons: c }] }; }, btns);
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { window.__mount(); const c = document.getElementById("content"); c.style.top = "0px"; c.style.left = "900px"; c.style.width = "360px"; window.__root = window.__R.createRoot(c); window.__root.render(window.__plugin.content); });
  await p.waitForTimeout(800);
  const fiberCall = (sel, match, find, arg) => p.evaluate(([sel, match, find, arg]) => { const el = Array.from(document.querySelectorAll(sel)).find((x) => (x.getAttribute("data-label") || x.textContent).startsWith(match)); let f = el[Object.keys(el).find((k) => k.startsWith("__reactFiber"))]; while (f && !(f.memoizedProps && find in f.memoizedProps)) f = f.return;
    if (find === "rgOptions" && f.alternate && String(f.memoizedProps.selectedOption) !== el.getAttribute("data-sel") && String(f.alternate.memoizedProps.selectedOption) === el.getAttribute("data-sel")) f = f.alternate;
    f.memoizedProps.onChange(arg); }, [sel, match, find, arg]);
  const setToggle = (label, v) => fiberCall("#content [data-label]", label, "checked", v);
  const setDrop = (label, data) => fiberCall("#content [data-opts]", label, "rgOptions", { data });
  const click = (t) => p.evaluate((t) => Array.from(document.querySelectorAll("#content button")).filter((x) => x.textContent.replace("▸", "").trim() === t).pop().click(), t);
  const dockState = () => p.evaluate(() => { const d = document.querySelector('[data-ma-dock="0"]'); const cs = getComputedStyle(d); return `${cs.visibility} clip=${d.style.clipPath}`; });
  const tab = () => p.evaluate(() => { const t = document.querySelector("[data-ma-tab]"); if (!t) return "no tab"; const r = t.getBoundingClientRect(); return `tab ${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)} shows ${t.querySelector("svg") ? "an arrow" : JSON.stringify(t.textContent)} bg ${getComputedStyle(t.querySelector(".ma-bgl")).backgroundColor}`; });

  // settings: open the dock's Dock Appearance with advanced settings
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Dock"]').click()); await p.waitForTimeout(450);
  await p.evaluate(() => window.__openBar("Roller")); await p.waitForTimeout(450);
  await click("Dock Appearance"); await p.waitForTimeout(450); await click("Advanced Appearance Settings"); await p.waitForTimeout(300);
  console.log("roll-out options:", JSON.stringify(await p.evaluate(() => Array.from(document.querySelectorAll("#content [data-label], #content [data-opts]")).map((x) => x.getAttribute("data-label") || x.textContent.split(/[▾\n]/)[0]).filter((t) => /Hover|Rollout|Roll Out Requires|Outline|Custom Text/.test(t)))));
  const opMark = () => p.evaluate(() => { const el = Array.from(document.querySelectorAll("#content [data-label]")).find((x) => x.getAttribute("data-label") === "Button Opacity"); return `value ${el.getAttribute("data-value")}, default mark ${el.getAttribute("data-reset")}`; });
  console.log("Button Opacity on a roll-out dock:", await opMark(), "| simple view starts:", JSON.stringify(await p.evaluate(() => Array.from(document.querySelectorAll("#content [data-label], #content [data-opts]")).map((x) => x.getAttribute("data-label") || x.textContent.split(/[▾\n]/)[0]).filter((t) => /Button Tint|Button Opacity|Stroke|Dock Backdrop|Backdrop Tint/.test(t)).slice(0, 6))));
  // (21b) the roll-out options sit under "Rollout Advanced Settings"
  console.log("roll-out options before Rollout Advanced Settings:", JSON.stringify(await p.evaluate(() => Array.from(document.querySelectorAll("#content [data-label], #content [data-opts], #content button.bi")).map((x) => x.getAttribute("data-label") || x.textContent.split(/[▾\n]/)[0].trim()).filter((t) => /Roll|Hover Spot|Rollout/.test(t)))));
  await click("Rollout Advanced Settings"); await p.waitForTimeout(300);
  console.log("before:", await tab());
  await setToggle("Visible Rollout Button", true); await p.waitForTimeout(300);
  console.log("tab on:", await tab());
  await setDrop("Rollout Button Shows", "dock"); await p.waitForTimeout(300);
  console.log("tab shows the dock name:", await tab());
  await setDrop("Rollout Button Shows", "name"); await p.waitForTimeout(300);
  console.log("custom text, still empty:", await tab());
  console.log("lines: under Rollout Button Shows", await p.evaluate(() => { const el = Array.from(document.querySelectorAll("#content [data-opts]")).find((x) => x.textContent.startsWith("Rollout Button Shows")); let f = el[Object.keys(el).find((k) => k.startsWith("__reactFiber"))]; while (f && !(f.memoizedProps && "rgOptions" in f.memoizedProps)) f = f.return; return f.memoizedProps.bottomSeparator ?? "standard"; }), "| after Custom Text:", await p.evaluate(() => { const t = document.querySelector("#content [data-label='Custom Text']"); const row = t.closest(".psr") || t.parentElement; let n = row; for (let i = 0; i < 4 && n && !(n.nextElementSibling && n.nextElementSibling.hasAttribute("data-ma-line")); i++) n = n.parentElement; return !!n; }));
  await p.evaluate(() => { const el = document.querySelector("#content [data-label='Custom Text']"); let f = el[Object.keys(el).find((x) => x.startsWith("__reactFiber"))]; while (f && !(f.memoizedProps && f.memoizedProps.onChange && "value" in f.memoizedProps)) f = f.return; f.memoizedProps.onChange({ target: { value: "Media" } }); });
  await p.waitForTimeout(300);
  console.log("custom text Media:", await tab(), "| options:", JSON.stringify(await p.evaluate(() => Array.from(document.querySelectorAll("#content [data-label], #content [data-opts]")).map((x) => x.getAttribute("data-label") || x.textContent.split(/[▾\n]/)[0]).filter((t) => /Rollout|Roll Out Requires|Outline|Custom Text/.test(t)))));
  await setDrop("Rollout Button Shows", "none"); await p.waitForTimeout(300);
  console.log("blank:", await tab());
  // (21a) its own tint and opacity
  await setDrop("Rollout Button Tint", "light"); await p.waitForTimeout(200);
  await fiberCall("#content [data-label]", "Rollout Button Opacity", "value", 90); await p.waitForTimeout(300);
  console.log("light, 90 %:", await tab(), "| dock's own buttons:", await p.evaluate(() => getComputedStyle(document.querySelector('[data-ma-dock="0"] .ma-bgl')).backgroundColor));
  console.log("dropdown choices:", JSON.stringify(await p.evaluate(() => { const el = Array.from(document.querySelectorAll("#content [data-opts]")).find((x) => x.textContent.startsWith("Rollout Button Shows")); return JSON.parse(el.getAttribute("data-opts")).map((o) => o.label ?? o); })));
  await setDrop("Rollout Button Shows", "arrow"); await setToggle("Roll Out Requires Click", true); await p.waitForTimeout(300);

  // leave the settings (no peeking), then: hovering the tab does nothing, a click rolls out, leaving rolls back
  await p.mouse.move(10, 700); await p.waitForTimeout(1500);
  console.log("away from everything:", await dockState());
  const tr = await p.evaluate(() => { const r = document.querySelector("[data-ma-tab]").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  await p.mouse.move(tr[0] - 5, tr[1]); await p.mouse.move(tr[0], tr[1]); await p.waitForTimeout(500);
  console.log("pointer on the tab (click needed):", await dockState());
  await p.mouse.click(tr[0], tr[1]); await p.waitForTimeout(400);
  console.log("after a click on the tab:", await dockState());
  await p.mouse.move(10, 700); await p.mouse.move(12, 700); await p.waitForTimeout(1200);
  console.log("pointer away for longer than Roll Back Up After:", await dockState());
  // click not needed: hovering the tab rolls out
  await p.evaluate(() => window.__openBar("Roller")); // (panel still open: no change)
  await p.mouse.move(1000, 100); await p.waitForTimeout(100);
  await setToggle("Roll Out Requires Click", false); await p.mouse.move(10, 700); await p.waitForTimeout(1500);
  await p.mouse.move(tr[0] - 5, tr[1]); await p.mouse.move(tr[0], tr[1]); await p.waitForTimeout(500);
  console.log("Requires Click off, pointer on the tab:", await dockState());
  await p.mouse.move(10, 700); await p.mouse.move(12, 700); await p.waitForTimeout(1200);

  // switching to roll-out shows the roll-out once
  await setDrop("Dock Rolls Out or Always On", "always"); await p.waitForTimeout(400);
  await p.evaluate(() => { window.__seen = []; const d = () => document.querySelector('[data-ma-dock="0"]'); const t0 = performance.now(); const f = () => { const el = d(); if (el) window.__seen.push(`${Math.round(performance.now() - t0)}:${getComputedStyle(el).clipPath}`); if (performance.now() - t0 < 1000) requestAnimationFrame(f); }; window.__go = () => requestAnimationFrame(f); });
  await p.evaluate(() => window.__go()); await setDrop("Dock Rolls Out or Always On", "hover"); await p.waitForTimeout(1200);
  const seen = await p.evaluate(() => window.__seen);
  await setDrop("Dock Rolls Out or Always On", "always"); await p.waitForTimeout(300);
  console.log("Button Opacity on an always-visible dock:", await opMark());
  await setDrop("Dock Rolls Out or Always On", "hover"); await p.waitForTimeout(900);
  console.log("switched to roll-out (settings hovered): rolled in until", JSON.stringify(seen.filter((x) => /100%/.test(x)).pop() || "never rolled in"), "then", JSON.stringify(seen[seen.length - 1]));

  // (21b) hiding the advanced view also hides Rollout Advanced Settings
  const rollBtn = () => p.evaluate(() => Array.from(document.querySelectorAll("#content button")).map((x) => x.textContent.trim()).filter((t) => /Rollout Advanced Settings/.test(t)).join(" | ") || "none");
  console.log("rollout button now:", await rollBtn());
  await click("Hide All Advanced Appearance Settings"); await p.waitForTimeout(300);
  console.log("advanced hidden:", await rollBtn());
  await click("Advanced Appearance Settings"); await p.waitForTimeout(300);
  console.log("advanced shown again:", await rollBtn(), "| roll-out options shown:", await p.evaluate(() => !!document.querySelector("#content [data-label='Visible Rollout Button']")));
  // whole dock breathing while working in Dock Appearance / Location; one button in Custom Buttons
  const breathing = () => p.evaluate(() => Array.from(document.querySelectorAll('[data-ma-dock="0"] .ma-btn')).map((x) => x.classList.contains("ma-breathe") ? "B" : "-").join(""));
  const over = (label) => p.evaluate((label) => { const el = Array.from(document.querySelectorAll("#content [data-label], #content [data-opts]")).find((x) => (x.getAttribute("data-label") || x.textContent).startsWith(label)); el.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })); }, label);
  await over("Button Opacity"); await p.waitForTimeout(700);
  console.log("pointer on Button Opacity:", await breathing());
  await click("Custom Buttons"); await p.waitForTimeout(500);
  await p.evaluate(() => { const el = Array.from(document.querySelectorAll("#content [data-ma-custom-group] [data-opts]"))[1]; el.closest("[data-ma-custom-group] > div > div div") ; const row = el.parentElement.parentElement.parentElement; el.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })); row.dispatchEvent(new MouseEvent("mouseenter", { bubbles: false })); });
  await p.waitForTimeout(700);
  console.log("pointer on the second custom button's Action:", await breathing());

  // Add a Custom Button: the Action menu first; closing it adds nothing; choosing adds that button
  const count = () => p.evaluate(() => document.querySelectorAll('[data-ma-dock="0"] .ma-btn').length);
  console.log("plus icons:", JSON.stringify(await p.evaluate(() => Array.from(document.querySelectorAll("#content button.bi")).filter((x) => /^Add /.test(x.textContent.trim())).map((x) => `${x.textContent.trim()}: ${x.querySelector("svg circle") ? "plus" : "none"}`))));
  await click("Add Another Custom Button"); await p.waitForTimeout(300);
  const menu = await p.evaluate(() => ({ title: document.querySelector("#ctxmenu .ctx-title")?.textContent, items: Array.from(document.querySelectorAll("#ctxmenu .ctx-item")).length, first: Array.from(document.querySelectorAll("#ctxmenu .ctx-item")).slice(0, 3).map((x) => x.textContent) }));
  console.log("menu:", JSON.stringify(menu), "| buttons before choosing:", await count());
  await p.evaluate(() => window.__closeMenu()); await p.waitForTimeout(300);
  console.log("menu closed without choosing: buttons", await count());
  await click("Add Another Custom Button"); await p.waitForTimeout(300);
  await p.evaluate(() => Array.from(document.querySelectorAll("#ctxmenu .ctx-item")).find((x) => x.textContent === "Volume Up").click()); await p.waitForTimeout(400);
  console.log("chose Volume Up: buttons", await count(), "| last:", await p.evaluate(() => [...document.querySelectorAll('[data-ma-dock="0"] .ma-btn')].pop().getAttribute("aria-label")));

  // Mouse Navigation: Collapse This Section (inside Arrow Appearance) shuts the whole section
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Mouse Navigation"]').click()); await p.waitForTimeout(500);
  await click("Arrow Appearance and Customization"); await p.waitForTimeout(500);
  await click("Collapse This Section"); await p.waitForTimeout(600);
  console.log("after Collapse This Section: Mouse Navigation", await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Mouse Navigation"]') ? "shut" : "open"));
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Mouse Navigation"]').click()); await p.waitForTimeout(500);
  console.log("opened again: Arrow Appearance", await p.evaluate(() => /Game Row Arrow Position/.test(document.getElementById("content").textContent) ? "open" : "shut"));

  // keyboard section: exactly one line after its last row
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Auto On-Screen Keyboard"]').click()); await p.waitForTimeout(500);
  console.log("lines after Open in Web Pages Too:", await p.evaluate(() => { const row = document.querySelector('#content [data-label="Open in Web Pages Too"]'); let f = row[Object.keys(row).find((k) => k.startsWith("__reactFiber"))]; while (f && !(f.memoizedProps && "label" in f.memoizedProps)) f = f.return; const own = f ? (f.memoizedProps.bottomSeparator ?? "standard") : "?"; const sec = row.closest(".ps"); const extra = Array.from(sec.querySelectorAll("div")).filter((d) => d.style.height === "1px").length; return `row's own line: ${own ?? "?"}, section line: ${extra}`; }));

  // Reset All Settings: asks first
  await click("Reset All Settings to Default"); await p.waitForTimeout(300);
  console.log("dialog:", JSON.stringify(await p.evaluate(() => ({ title: document.querySelector(".modal-title")?.textContent, text: document.querySelector(".modal-desc")?.textContent, buttons: Array.from(document.querySelectorAll(".modal button")).map((x) => x.textContent) }))));
  await p.evaluate(() => document.querySelector(".modal-cancel").click()); await p.waitForTimeout(300);
  console.log("cancelled: docks", await p.evaluate(() => document.querySelectorAll("[data-ma-dock]").length), "| reset called:", await p.evaluate(() => (window.__calls || []).some((c) => c[0] === "reset_settings")));
  await click("Reset All Settings to Default"); await p.waitForTimeout(300);
  await p.evaluate(() => document.querySelector(".modal-ok").click()); await p.waitForTimeout(600);
  console.log("Yes: reset called:", await p.evaluate(() => (window.__calls || []).some((c) => c[0] === "reset_settings")), "| dock on screen now:", await p.evaluate(() => Array.from(document.querySelectorAll('[data-ma-dock="0"] .ma-btn')).map((x) => x.getAttribute("aria-label")).join(", ")));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
