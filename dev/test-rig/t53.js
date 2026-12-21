// 18s (updated 19a: advanced view, opacity slider): Dock Backdrop (always-visible and roll-out), tint/transparency options, uniform width, rename.
const { chromium } = require("playwright");
const openRoll = (p) => p.evaluate(() => { const b = Array.from(document.querySelectorAll("#content button")).find((x) => x.textContent.trim() === "Rollout Advanced Settings"); if (b) b.click(); }); // (21b) roll-out options sit under this

(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 5000 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { window.__settings = { dockEnabled: true, dockArrows: false, qamButton: true, dockOsk: false, dockAnchor: "bottomLeft", dockX: 240, dockY: 4, customButtons: [{ id: "a", label: "Alt+Tab", keys: ["LEFTALT", "TAB"] }, { id: "b", label: "", keys: ["MUTE"] }] }; });
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { window.__mount(); const c = document.getElementById("content"); c.style.top = "0px"; c.style.width = "360px"; window.__root = window.__R.createRoot(c); window.__root.render(window.__plugin.content); });
  await p.waitForTimeout(500);
  const look = () => p.evaluate(() => { const d = document.querySelector('[data-ma-dock="0"]'); const cs = getComputedStyle(d); const btns = Array.from(d.querySelectorAll("button")).map((x) => { const r = x.getBoundingClientRect(); return `${Math.round(r.left)},${Math.round(r.top)} w${Math.round(r.width)}`; }); return `bg=${cs.backgroundColor} radius=${cs.borderRadius} capsuleClass=${d.classList.contains("ma-capsule")} buttons=[${btns.join(" | ")}]`; });
  const upd = (patch) => p.evaluate((patch) => { const el = Array.from(document.querySelectorAll("#content [data-label]")).find((x) => x.getAttribute("data-label") === "Show this Dock"); let f = el[Object.keys(el).find((x) => x.startsWith("__reactFiber"))].return; f.memoizedProps.onChange; window.__upd = patch; }, patch);
  // drive settings straight through the panel's update path: toggle components' onChange
  const setToggle = (label, v) => p.evaluate(([label, v]) => { const el = Array.from(document.querySelectorAll("#content [data-label]")).find((x) => x.getAttribute("data-label") === label); let f = el[Object.keys(el).find((x) => x.startsWith("__reactFiber"))]; while (f && !(f.memoizedProps && f.memoizedProps.label === label)) f = f.return; f.memoizedProps.onChange(v); }, [label, v]);
  const setDrop = (label, data) => p.evaluate(([label, data]) => { const el = Array.from(document.querySelectorAll("#content [data-opts]")).find((x) => x.textContent.startsWith(label)); let f = el[Object.keys(el).find((x) => x.startsWith("__reactFiber"))]; while (f && !(f.memoizedProps && f.memoizedProps.rgOptions)) f = f.return; f.memoizedProps.onChange({ data }); }, [label, data]);
  const labels = () => p.evaluate(() => { const l = Array.from(document.querySelectorAll("#content [data-label], #content [data-opts]")).map((x) => x.getAttribute("data-label") || x.textContent).filter(Boolean); const i = l.findIndex((x) => x.startsWith("Dock Rolls Out")); return l.slice(i, i + 1).concat(l.filter((x) => /Backdrop|Uniform/.test(x))); });
  const bar = (t) => p.evaluate((t) => Array.from(document.querySelectorAll("#content button")).filter((x) => x.textContent.replace("▸", "").trim() === t).pop().click(), t);
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Dock"]').click()); await p.waitForTimeout(450); await p.evaluate(() => window.__openBar("Main Dock")); await p.waitForTimeout(450); // (19d) every dock has its own bar
  await bar("Dock Appearance"); await p.waitForTimeout(400);
  await bar("Advanced Appearance Settings"); await p.waitForTimeout(300); // (19a) the options below are advanced
  console.log("labels, backdrop off:", JSON.stringify(await labels()));
  console.log("always, no backdrop:", await look());
  await setToggle("Dock Backdrop", true); await p.waitForTimeout(300);
  console.log("labels, backdrop on:", JSON.stringify(await labels()));
  console.log("always, backdrop:   ", await look());
  await setDrop("Backdrop Tint", "light"); await p.waitForTimeout(200);
  await p.evaluate(() => { const el = Array.from(document.querySelectorAll("#content [data-label]")).find((x) => x.getAttribute("data-label") === "Backdrop Opacity"); let f = el[Object.keys(el).find((x) => x.startsWith("__reactFiber"))].return; f.memoizedProps.onChange(40); }); await p.waitForTimeout(300);
  console.log("light, 60% transparent:", await look());
  await setDrop("Button Layout", "column"); await p.waitForTimeout(300);
  console.log("column:", await look(), "| uniform toggle:", JSON.stringify(await labels()));
  await setToggle("All Buttons Uniform Width", true); await p.waitForTimeout(300);
  console.log("column, uniform:", await look());
  await setToggle("Dock Backdrop", false); await p.waitForTimeout(300);
  await setDrop("Dock Rolls Out or Always On", "hover"); await p.waitForTimeout(300); await openRoll(p); await p.waitForTimeout(150);
  console.log("roll-out, no backdrop:", await p.evaluate(() => getComputedStyle(document.querySelector('[data-ma-dock="0"]')).backgroundColor));
  console.log("roll-back delay default:", await p.evaluate(() => Array.from(document.querySelectorAll("#content [data-label]")).find((x) => x.getAttribute("data-label") === "Roll Back Up After (ms)")?.getAttribute("data-value")));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
