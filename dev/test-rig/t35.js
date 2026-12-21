const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 4000 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { window.__settings = { dockEnabled: true }; });
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { window.__mount(); const c = document.getElementById("content"); c.style.top = "0px"; c.style.width = "320px"; window.__root = window.__R.createRoot(c); window.__root.render(window.__plugin.content); });
  await p.waitForTimeout(400);
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Dock"]')?.click()); await p.waitForTimeout(300); await p.evaluate(() => window.__openBar("Main Dock")); await p.waitForTimeout(450); // (19d) every dock has its own bar
  const texts = () => p.evaluate(() => Array.from(document.querySelectorAll("#content button.bi, #content .dlg")).map((x) => x.textContent.replace("▸", "").trim()).filter((t) => /Dock|Media|Gaming/.test(t)));
  const pickTemplate = async (name) => { await p.evaluate(() => { const b = Array.from(document.querySelectorAll("#content button.bi")).filter((x) => x.textContent.trim() === "Add Another Dock"); b[b.length - 1].click(); }); await p.waitForTimeout(200); await p.evaluate((name) => Array.from(document.querySelectorAll("#ctxmenu .ctx-item")).find((x) => x.textContent.startsWith(name)).click(), name); await p.waitForTimeout(250); await p.evaluate(() => { const loc = Array.from(document.querySelectorAll("#ctxmenu .ctx-item")).find((x) => x.textContent === "Top Right"); if (loc) loc.click(); }); /* (19d) Location step: Top Right, where new docks used to go */ };
  const click = (t) => p.evaluate((t) => { const b = Array.from(document.querySelectorAll("#content button.bi, #content .dlg")).filter((x) => x.textContent.includes(t)); b[b.length - 1].click(); }, t);
  console.log("start:", JSON.stringify(await texts()), "| add button:", await p.evaluate(() => Array.from(document.querySelectorAll("#content button.bi")).some((x) => x.textContent.trim() === "Add Another Dock")));
  await pickTemplate("Custom"); await p.waitForTimeout(700); // (20j) the other dock sections finish closing
  const has = (s) => p.evaluate((s) => document.querySelector("#content").textContent.includes(s), s);
  console.log("after add #1:", JSON.stringify(await texts()), "| Dock 2 opened straight away (shows Show This Dock):", await has("Remove This Dock"));
  for (let i = 0; i < 2; i++) { await pickTemplate("Custom"); await p.waitForTimeout(700); }
  console.log("after 3 adds:", JSON.stringify(await texts()), "| Add still offered:", await p.evaluate(() => Array.from(document.querySelectorAll("#content button.bi")).some((x) => x.textContent.trim() === "Add Another Dock")));
    await p.evaluate(() => window.__openBar("Dock 2")); await p.waitForTimeout(450); // (20j) one dock section open at a time
    // rename dock 2 via its Rename Dock text field (stub TextField: call onChange through React props)
  await p.evaluate(() => { const fields = Array.from(document.querySelectorAll("#content [data-label='Rename Dock']")); const el = fields[0]; /* (20j) one dock section open: Dock 2's, opened just before */ let f = el[Object.keys(el).find((x) => x.startsWith("__reactFiber"))]; while (f && !(f.memoizedProps && f.memoizedProps.label === "Rename Dock")) f = f.return; f.memoizedProps.onChange({ target: { value: "Media keys" } }); });
  await p.waitForTimeout(300);
  console.log("after rename:", JSON.stringify(await texts()));
  // remove dock 3: needs two clicks
  // (20j) one dock section open at a time: open Dock 3's, its Remove is the only one shown
  await p.evaluate(() => window.__openBar("Dock 3")); await p.waitForTimeout(700);
  const removeLast = () => p.evaluate(() => { const b = Array.from(document.querySelectorAll("#content .dlg")).filter((x) => /Remove This Dock|Click Again to Remove/.test(x.textContent)); b[0].click(); });
  await removeLast(); await p.waitForTimeout(200);
  console.log("after 1 click:", JSON.stringify(await texts()));
  await removeLast(); await p.waitForTimeout(300);
  console.log("after 2nd click:", JSON.stringify(await texts()), "| Add offered again:", await p.evaluate(() => Array.from(document.querySelectorAll("#content button.bi")).some((x) => x.textContent.trim() === "Add Another Dock")));
  const saved = await p.evaluate(() => (window.__calls || []).filter((c) => c[0] === "set_settings" && c[1][0].docks).map((c) => c[1][0].docks.slice(1).map((d) => d.dockName || "(unnamed)").join(",")).pop());
  console.log("saved docks:", saved);
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
