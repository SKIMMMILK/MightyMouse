// 23a: (1) the space before the next section's title is doubled while the section above is expanded, and only then;
// (2) Rollout Advanced Settings' button gives way to its options, and "Hide All ..." shuts both levels.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const errs = [];
  const p = await b.newPage({ viewport: { width: 420, height: 2600 } }); p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { window.__settings = { chordEnabled: true, autoOsk: true, navAll: true, docksAll: true, docks: [{ id: "d", dockName: "Main Dock", dockMode: "hover", dockAnchor: "topLeft", dockX: 200, dockY: 0, customButtons: [{ id: "a", label: "", keys: [], action: "home" }] }] }; });
  await p.goto("file://" + __dirname + "/page.html"); await p.evaluate(() => { window.__mount(); window.__mountContent(); }); await p.waitForTimeout(900);
  // from the last divider line above a title to that title's text
  const gap = (title) => p.evaluate((title) => {
    const box = (e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); };
    const t = Array.from(document.querySelectorAll("#content *")).find((e) => Array.from(e.childNodes).some((n) => n.nodeType === 3) && e.textContent.trim().toLowerCase() === title.toLowerCase()); if (!t) throw new Error("no title " + title); const y = box(t).top;
    const lines = Array.from(document.querySelectorAll("#content *")).map((e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width < 100 ? -1 : r.height === 1 && c.backgroundColor !== "rgba(0, 0, 0, 0)" ? r.bottom : c.borderBottomWidth === "1px" && c.borderBottomStyle === "solid" ? r.bottom : -1; }).filter((l) => l > 0 && l <= y + 1);
    return Math.round((y - Math.max(...lines)) * 10) / 10;
  }, title);
  const press = async (label) => { await p.evaluate((l) => document.querySelector(`#content [aria-label="${l}"]`).click(), label); await p.waitForTimeout(900); };
  const names = ["QAM Clock Shortcut", "Mouse Navigation", "In-Game Steam Menu", "Auto On-Screen Keyboard", "Dock", "Help"];
  const all = async () => { const o = {}; for (let i = 1; i < names.length; i++) o[names[i]] = await gap(names[i]); return o; };
  const base = await all(); console.log("gaps, all shut:", JSON.stringify(base));
  for (let i = 0; i < 5; i++) {
    const has = await p.evaluate((n) => !!document.querySelector(`#content [aria-label="Show ${n}"]`), names[i]); if (!has) { console.log(`${names[i]}: no bar`); continue; }
    await press("Show " + names[i]); const o = await all(); const next = names[i + 1];
    const others = names.slice(1).filter((n) => n !== next).every((n) => Math.abs(o[n] - base[n]) < 1);
    console.log(`${names[i]} open: gap to ${next} ${o[next]} (was ${base[next]}, at least double: ${o[next] >= base[next] * 2 - 1}), other gaps unchanged: ${others}`);
  }
  await press("Show In-Game Steam Menu"); await press("Hide In-Game Steam Menu"); console.log("shut by its bar: back to normal", Math.abs((await gap(names[3])) - base[names[3]]) < 1);
  await press("Show In-Game Steam Menu"); await press("Show QAM Clock Shortcut").catch(() => press("Show Mouse Navigation")); console.log("shut by opening another: back to normal", Math.abs((await gap(names[3])) - base[names[3]]) < 1);
  await press("Show In-Game Steam Menu"); const open = await gap(names[3]);
  const sw = (on) => p.evaluate((on) => { const t = Array.from(document.querySelectorAll("#content *")).find((e) => e.children.length === 0 && e.textContent.trim() === "In-Game Steam Menu"); let f = t[Object.keys(t).find((k) => k.startsWith("__reactFiber"))]; while (f && !f.memoizedProps?.master) f = f.return; f.memoizedProps.master.set(on); }, on);
  await sw(false); await p.waitForTimeout(900); console.log("switched off while open: like a shut section", Math.abs((await gap(names[3])) - base[names[3]]) < 1.5, "| bar gone:", await p.evaluate(() => !document.querySelector('#content [aria-label$="In-Game Steam Menu"]')));
  await sw(true); await p.waitForTimeout(900); console.log("switched on again: as it was", Math.abs((await gap(names[3])) - open) < 1);
  // no jump on the way
  const steps = await p.evaluate(async () => { const t = Array.from(document.querySelectorAll("#content *")).find((e) => e.children.length === 0 && e.textContent.trim() === "Auto On-Screen Keyboard"); const y = []; document.querySelector('#content [aria-label="Hide In-Game Steam Menu"]').click(); const t0 = performance.now(); while (performance.now() - t0 < 700) { await new Promise((r) => requestAnimationFrame(r)); y.push(t.getBoundingClientRect().top); } return y; });
  console.log("closing: the next title only moves up:", steps.every((y, i) => !i || y <= steps[i - 1] + 0.6), "| biggest step", Math.max(...steps.slice(1).map((y, i) => steps[i] - y)) < 60 ? "small" : "JUMP");

  // Rollout Advanced Settings
  const click = async (t) => { const ok = await p.evaluate((t) => { const b = Array.from(document.querySelectorAll("#content button")).find((x) => x.textContent.replace("\u25b8", "").trim() === t); b?.click(); return !!b; }, t); await p.waitForTimeout(600); return ok; };
  const state = () => p.evaluate(() => { const t = Array.from(document.querySelectorAll("#content button")).map((x) => x.textContent.trim()).filter((x) => /Advanced/.test(x)); return JSON.stringify(t) + " roll-out options: " + !!document.querySelector("#content [data-label='Visible Rollout Button']"); });
  await press("Show Dock"); await click("Main Dock"); await click("Dock Appearance"); console.log("appearance:", await state());
  // (from the live tree: an element can point at React's previous copy of its row)
  const line = () => p.evaluate(() => { const c = document.getElementById("content"); const root = c[Object.keys(c).find((k) => k.startsWith("__reactContainer"))].stateNode.current; const seen = []; const walk = (f) => { for (; f; f = f.sibling) { const m = f.memoizedProps; if (m && m.label === "Dock Rolls Out or Always On" && m.rgOptions) seen.push(String(m.bottomSeparator)); walk(f.child); } }; walk(root.child); return seen[0]; });
  await click("Advanced Appearance Settings"); console.log("advanced:", await state(), "| line under Dock Rolls Out or Always On:", await line());
  await click("Rollout Advanced Settings"); console.log("rollout:", await state(), "| line:", await line());
  await click("Hide All Advanced Appearance Settings"); console.log("hide all:", await state());
  await click("Advanced Appearance Settings"); console.log("advanced again:", await state());
  await click("Hide Advanced Appearance Settings"); console.log("plain hide:", await state());
  console.log("errors:", errs.length ? errs : "none"); await b.close();
})();
