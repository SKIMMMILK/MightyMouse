// 20j/21a: simple view = Button Tint, Button Opacity, Stroke, Dock Backdrop (+ Backdrop Tint); the rest (Backdrop Opacity, Button
// Layout...) advanced. 19a: button tint inside the backdrop; Backdrop Opacity (flipped); simple / advanced appearance view and
// its order; Uniform Width for a column in the simple view; roll-out direction from the corner; section
// descriptions under the top-level titles.
const { chromium } = require("playwright");
const openRoll = (p) => p.evaluate(() => { const b = Array.from(document.querySelectorAll("#content button")).find((x) => x.textContent.trim() === "Rollout Advanced Settings"); if (b) b.click(); }); // (21b) roll-out options sit under this

(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 6000 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { window.__settings = { dockEnabled: true, dockArrows: false, qamButton: true, dockOsk: false, dockAnchor: "bottomLeft", dockX: 240, dockY: 4, dockGhost: false, customButtons: [{ id: "a", label: "Alt+Tab", keys: ["LEFTALT", "TAB"] }] }; });
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { window.__mount(); const c = document.getElementById("content"); c.style.top = "0px"; c.style.width = "360px"; window.__root = window.__R.createRoot(c); window.__root.render(window.__plugin.content); });
  await p.waitForTimeout(500);
  const fiberCall = (sel, match, find, arg) => p.evaluate(([sel, match, find, arg]) => { const el = Array.from(document.querySelectorAll(sel)).find((x) => (x.getAttribute("data-label") || x.textContent).startsWith(match)); let f = el[Object.keys(el).find((x) => x.startsWith("__reactFiber"))]; while (f && !(f.memoizedProps && f.memoizedProps[find] !== undefined && f.memoizedProps.onChange)) f = f.return;
    // React keeps two copies of each component; use the one matching what is on screen (data-sel), not a stale one
    if (find === "rgOptions" && f.alternate && String(f.memoizedProps.selectedOption) !== el.getAttribute("data-sel") && String(f.alternate.memoizedProps.selectedOption) === el.getAttribute("data-sel")) f = f.alternate;
    f.memoizedProps.onChange(arg); }, [sel, match, find, arg]);
  const setToggle = (label, v) => fiberCall("#content [data-label]", label, "checked", v);
  const setDrop = (label, data) => fiberCall("#content [data-opts]", label, "rgOptions", { data });
  const setSlider = (label, v) => fiberCall("#content [data-label]", label, "value", v);
  const bar = (t) => p.evaluate((t) => Array.from(document.querySelectorAll("#content button")).filter((x) => x.textContent.replace("▸", "").trim() === t).pop().click(), t);
  // the settings shown inside "Dock Appearance", in order (labels of toggles/sliders/dropdowns, and buttons)
  const appearance = () => p.evaluate(() => { const all = Array.from(document.querySelectorAll("#content [data-label], #content [data-opts], #content button")); const names = all.map((x) => x.tagName === "BUTTON" ? "[" + x.textContent.replace("▸", "").trim() + "]" : (x.getAttribute("data-label") || x.textContent)).filter((x) => x && x !== "[]"); const i = names.indexOf("[Dock Appearance]"); const j = names.indexOf("[Custom Buttons]"); return names.slice(i + 1, j); });
  const sent = () => p.evaluate(() => { const c = (window.__calls || []).filter((x) => x[0] === "set_settings").pop(); return c ? JSON.stringify(c[1][0]) : "-"; });
  // (19j) the button's colour is drawn by its shape layer at rest and its highlight layer when hovered
  const btn = () => p.evaluate(() => { const x = document.querySelector('[data-ma-dock="0"] .ma-custom'); const hov = x.matches(":hover") || x.hasAttribute("data-hot"); return getComputedStyle(x.querySelector(hov ? ".ma-hl" : ".ma-bgl")).backgroundColor; });
  const hoverBtn = async () => { const r = await p.evaluate(() => { const x = document.querySelector('[data-ma-dock="0"] .ma-custom').getBoundingClientRect(); return [x.left + x.width / 2, x.top + x.height / 2]; }); await p.mouse.move(r[0], r[1]); await p.waitForTimeout(250); const c = await btn(); await p.mouse.move(700, 100); await p.waitForTimeout(250); return c; };

  // section descriptions
  const descs = () => p.evaluate(() => Array.from(document.querySelectorAll("#content [data-ma-desc]")).map((d) => `${Math.round(d.getBoundingClientRect().height)}px "${d.textContent.slice(0, 32)}"`));
  console.log("descriptions, all shut:", JSON.stringify(await descs()));
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Dock"]').click()); await p.waitForTimeout(500); await p.evaluate(() => window.__openBar("Main Dock")); await p.waitForTimeout(450); // (19d) every dock has its own bar
  console.log("descriptions, Dock open (19b: still shown):", JSON.stringify(await descs()));

  await bar("Dock Appearance"); await p.waitForTimeout(400);
  console.log("simple view:", JSON.stringify(await appearance()));
  await setToggle("Dock Backdrop", true); await p.waitForTimeout(250);
  console.log("simple view, backdrop on:", JSON.stringify(await appearance()));
  await bar("Advanced Appearance Settings"); await p.waitForTimeout(300);
  console.log("advanced view:", JSON.stringify(await appearance()));
  // (20j) Button Layout, Alignment and Uniform Width are advanced now
  await setDrop("Button Layout", "column"); await p.waitForTimeout(250);
  console.log("advanced view, column:", JSON.stringify(await appearance()));
  await setDrop("Button Layout", "row"); await p.waitForTimeout(250);

  // button tint with the backdrop on (shape always shown: dockGhost off)
  for (const shade of ["dark", "light"]) {
    await setDrop("Button Tint", shade); await p.waitForTimeout(200);
    console.log(`backdrop on, button tint ${shade}: rest=${await btn()} hover=${await hoverBtn()}`);
  }
  await setDrop("Backdrop Tint", "light"); await p.waitForTimeout(200);
  console.log(`  (backdrop tint light, button tint light): rest=${await btn()}`);
  await setToggle("Dock Backdrop", false); await p.waitForTimeout(200);
  console.log(`backdrop off, button tint light: rest=${await btn()} hover=${await hoverBtn()}`);
  await setToggle("Dock Backdrop", true); await p.waitForTimeout(200);

  // Backdrop Opacity: shown flipped, stored as transparency
  const op = () => p.evaluate(() => { const el = Array.from(document.querySelectorAll("#content [data-label]")).find((x) => x.getAttribute("data-label") === "Backdrop Opacity"); return `value=${el.getAttribute("data-value")} reset=${el.getAttribute("data-reset")}`; });
  console.log("opacity slider at default:", await op(), "| dock bg:", await p.evaluate(() => getComputedStyle(document.querySelector('[data-ma-dock="0"]')).backgroundColor));
  await setSlider("Backdrop Opacity", 25); await p.waitForTimeout(250);
  console.log("opacity set to 25:", await op(), "| saved:", await sent(), "| dock bg:", await p.evaluate(() => getComputedStyle(document.querySelector('[data-ma-dock="0"]')).backgroundColor));

  // roll-out direction follows the corner each time the dock is switched to roll-out
  await bar("Dock Location"); await p.waitForTimeout(400);
  for (const [corner, before] of [["bottomLeft", "down"], ["topRight", "up"], ["bottomRight", "left"]]) {
    // (19f) one of the dock's groups at a time: Dock Appearance for the roll-out setting, Dock Location for the corner
    await p.evaluate(() => window.__openBar("Dock Appearance")); await p.waitForTimeout(450);
    await setDrop("Dock Rolls Out or Always On", "always"); await p.waitForTimeout(250); // let the panel redraw ("Hover Spot Corner" -> "Dock Corner")
    await p.evaluate(() => window.__openBar("Dock Location")); await p.waitForTimeout(450);
    await setDrop(await p.evaluate(() => Array.from(document.querySelectorAll("#content [data-opts]")).some((x) => x.textContent.startsWith("Dock Corner")) ? "Dock Corner" : "Hover Spot Corner"), corner); await p.waitForTimeout(150);
    await p.evaluate(() => window.__openBar("Dock Appearance")); await p.waitForTimeout(450);
    if (before) { await setDrop("Dock Rolls Out or Always On", "hover"); await p.waitForTimeout(150); await openRoll(p); await p.waitForTimeout(150); await setDrop("Roll Out Direction", before); await setDrop("Dock Rolls Out or Always On", "always"); await p.waitForTimeout(150); }
    await setDrop("Dock Rolls Out or Always On", "hover"); await p.waitForTimeout(250); await openRoll(p); await p.waitForTimeout(150);
    console.log(`switched to roll-out at ${corner} (direction was ${before}), sent ${await sent()} ->`, await p.evaluate(() => Array.from(document.querySelectorAll("#content [data-opts]")).find((x) => x.textContent.startsWith("Roll Out Direction")).getAttribute("data-sel")));
  }
  await setDrop("Roll Out Direction", "right"); await p.waitForTimeout(150);
  await setDrop("Dock Rolls Out or Always On", "hover"); await p.waitForTimeout(150); await openRoll(p); await p.waitForTimeout(150); // choosing roll-out again while already roll-out: kept
  console.log("roll-out chosen again while already roll-out: direction", await p.evaluate(() => Array.from(document.querySelectorAll("#content [data-opts]")).find((x) => x.textContent.startsWith("Roll Out Direction")).getAttribute("data-sel")));
  console.log("advanced view, roll-out:", JSON.stringify(await appearance()));
  await bar("Hide All Advanced Appearance Settings"); await p.waitForTimeout(250);
  console.log("hidden again:", JSON.stringify(await appearance()));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
