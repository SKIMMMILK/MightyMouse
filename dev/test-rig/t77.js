// 23c: an open dock, and an open group inside a dock, is followed by the same clear space (31 px) as an open main
// section; shut ones keep the normal spacing, also after another one was opened, and nothing jumps on the way.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const errs = [];
  for (const pad of [0, 10]) { // Steam's own rows have padding around their buttons, the stand-ins here do not: try both
    const p = await b.newPage({ viewport: { width: 420, height: 4000 } }); p.on("pageerror", (e) => errs.push(String(e)));
    const btn = [{ id: "a", label: "", keys: [], action: "home" }];
    await p.addInitScript((btn) => { window.__settings = { docksAll: true, docks: ["Main Dock", "Side Dock", "Third Dock"].map((n, i) => ({ id: "d" + i, dockName: n, customButtons: btn })) }; }, btn);
    await p.goto("file://" + __dirname + "/page.html"); await p.addStyleTag({ content: `.psr{padding:${pad}px 0}` });
    await p.evaluate(() => { window.__mount(); window.__mountContent(); }); await p.waitForTimeout(700);
    const click = async (t, wait = 900) => { const ok = await p.evaluate((t) => { const x = Array.from(document.querySelectorAll("#content button")).find((x) => x.textContent.replace("▸", "").trim() === t); x?.click(); return !!x; }, t); if (!ok) console.log("NOT FOUND", t); await p.waitForTimeout(wait); };
    // from the nearest thing drawn above a button (a line, a button, or text) to the button
    const above = (t) => p.evaluate((t) => { const x = Array.from(document.querySelectorAll("#content button")).find((x) => x.textContent.replace("▸", "").trim() === t); const y = x.getBoundingClientRect().top; let m = -1e9;
      for (const e of document.querySelectorAll("#content *")) { if (e.children.length && e.tagName !== "BUTTON") continue; if (e.hasAttribute("data-ma-room") || x.contains(e) || e.contains(x)) continue; const r = e.getBoundingClientRect(); if (r.width < 1 || r.height < 1 || r.bottom > y + 0.5) continue; let shown = true; for (let q = e.parentElement; q && q.id !== "content"; q = q.parentElement) { const c = q.getBoundingClientRect(); if (getComputedStyle(q).overflow === "hidden" && r.top >= c.bottom - 0.5) shown = false; } if (shown) m = Math.max(m, r.bottom); }
      return Math.round((y - m) * 10) / 10; }, t);
    const all = async (names) => { const o = {}; for (const n of names) o[n] = await above(n); return o; };
    await p.evaluate(() => document.querySelector('#content [aria-label="Show Dock"]').click()); await p.waitForTimeout(700);
    const D = ["Side Dock", "Third Dock", "Add Another Dock"]; const shut = await all(D); console.log(`-- row padding ${pad}\ndocks, all shut:`, JSON.stringify(shut));
    for (const n of ["Main Dock", "Side Dock", "Third Dock"]) { await click(n); console.log(`${n} open:`, JSON.stringify(await all(D))); }
    await click("Third Dock"); console.log("shut again, back to normal:", JSON.stringify(await all(D)) === JSON.stringify(shut));
    await click("Main Dock"); const G = ["Dock Appearance", "Custom Buttons", "Remove This Dock"]; const g0 = await all(G); console.log("groups in Main Dock, all shut:", JSON.stringify(g0));
    // 23d: closing lines showing now, how far the line is above the next bar, and whether the last row still has a line of its own
    const lines = () => p.evaluate(() => { const l = Array.from(document.querySelectorAll("#content [data-ma-groupline]")); if (!l.length) return "closing lines: 0"; const r = l[0].getBoundingClientRect(); const next = Math.min(...Array.from(document.querySelectorAll("#content button")).map((x) => x.getBoundingClientRect().top).filter((y) => y > r.bottom));
      const c = document.getElementById("content"); const root = c[Object.keys(c).find((k) => k.startsWith("__reactContainer"))].stateNode.current; let last = null; const box = l[0].parentElement; const walk = (f, inside) => { for (; f; f = f.sibling) { const now = inside || f.stateNode === box; if (inside && f.memoizedProps && typeof f.memoizedProps === "object" && typeof f.type !== "string" && "bottomSeparator" in f.memoizedProps) last = String(f.memoizedProps.bottomSeparator); walk(f.child, now); } }; walk(root.child, false);
      return `closing lines: ${l.length}, ${r.width > 60 && r.height === 1 ? "drawn" : "NOT DRAWN"}, ${Math.round((next - r.bottom) * 10) / 10} px above the next bar, last row's own line: ${last}`; });
    console.log("all shut:", await lines());
    for (const n of ["Dock Location", "Dock Appearance", "Custom Buttons"]) { await click(n); console.log(`${n} open:`, JSON.stringify(await all(G)), "|", await lines()); }
    await click("Dock Appearance"); await click("Advanced Appearance Settings"); console.log("Dock Appearance with the advanced settings:", JSON.stringify(await all(G)), "|", await lines());
    const steps = await p.evaluate(async () => { const f = (t) => Array.from(document.querySelectorAll("#content button")).find((x) => x.textContent.replace("▸", "").trim() === t); const c = f("Custom Buttons"), y = []; f("Dock Appearance").click(); const t0 = performance.now(); while (performance.now() - t0 < 900) { await new Promise((r) => requestAnimationFrame(r)); y.push(c.getBoundingClientRect().top); } return y; });
    console.log("closing it: the next bar only moves up:", steps.every((y, i) => !i || y <= steps[i - 1] + 0.6)); console.log("shut again, back to normal:", JSON.stringify(await all(G)) === JSON.stringify(g0), "|", await lines());
    if (!pad) { await click("Dock Appearance"); await p.addStyleTag({ content: "#content{background:#0e141b;color:#fff}" }); await (await p.$("#content")).screenshot({ path: "/tmp/t77.png" }); }
    await p.close();
  }
  console.log("errors:", errs.length ? errs : "none"); await b.close();
})();
