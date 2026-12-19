// 18d: slim nested bars (80% wide, no dividers), template fallback list, defaults.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 4000 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { window.__settings = { dockEnabled: true }; window.__noMenu = true; });
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { const c = document.getElementById("content"); c.style.top = "0px"; c.style.width = "400px"; window.__root = window.__R.createRoot(c); window.__root.render(window.__plugin.content); });
  await p.waitForTimeout(500);
  await p.evaluate(() => document.querySelectorAll('#content .dlg[aria-label^="Show "]').forEach((b) => b.click())); await p.waitForTimeout(450); await p.evaluate(() => window.__openBar("Main Dock")); await p.waitForTimeout(450); // (19d) every dock has its own bar
  const click = (t) => p.evaluate((t) => { const b = Array.from(document.querySelectorAll("#content button")).filter((x) => x.textContent.replace(/[▸]/g, "").trim() === t); b[b.length - 1].click(); }, t);
  await click("Dock Appearance, Location and Customization"); await p.waitForTimeout(400);
  const bars = await p.evaluate(() => Array.from(document.querySelectorAll("#content button")).filter((x) => /^▸(Dock Location|Dock Appearance|Custom Buttons)$/.test(x.textContent.trim())).map((x) => {
    const r = x.getBoundingClientRect(); const box = x.parentElement.getBoundingClientRect();
    return `${x.textContent.trim()} ${x.className || x.tagName} ${Math.round(r.width / box.width * 100)}% wide, left ${Math.round(r.left - box.left)}px, h=${Math.round(r.height)}`;
  }));
  console.log("nested bars:", JSON.stringify(bars));
  console.log("parent bar is still a full row button:", await p.evaluate(() => Array.from(document.querySelectorAll("#content button.bi")).some((x) => x.textContent.includes("Dock Appearance, Location and Customization"))));
  await click("Add Another Dock"); await p.waitForTimeout(300);
  console.log("fallback list:", JSON.stringify(await p.evaluate(() => Array.from(document.querySelectorAll("#content button.bi, #content div")).filter((x) => x.children.length === 0 && /Suggested Templates|Custom \(Make|Media Control|Steam Menu Shortcuts|Quick Access Menu Shortcuts|^Cancel$/.test(x.textContent.trim())).map((x) => x.textContent.trim()))));
  await click("Media Control"); await p.waitForTimeout(400);
  console.log("(19d) fallback Location list:", JSON.stringify(await p.evaluate(() => Array.from(document.querySelectorAll("#content button.bi, #content div")).filter((x) => x.children.length === 0 && /^(Location|Top Right|Top Left|Bottom Right|Bottom Left|Cancel)$/.test(x.textContent.trim())).map((x) => x.textContent.trim()))));
  await click("Top Right"); await p.waitForTimeout(400);
  console.log("added from fallback:", await p.evaluate(() => (window.__calls || []).filter((c) => c[0] === "set_settings" && c[1][0].docks).pop()[1][0].docks.slice(1).map((d) => d.dockName).join(",")));
  await click("Add Another Dock"); await p.waitForTimeout(300); await click("Copy an Existing Dock"); await p.waitForTimeout(300);
  console.log("fallback copy list:", JSON.stringify(await p.evaluate(() => Array.from(document.querySelectorAll("#content div, #content button.bi")).filter((x) => x.children.length === 0 && /Copy Which Dock\?|^Main Dock$|^Media Control$|^Cancel$/.test(x.textContent.trim())).map((x) => x.textContent.trim()))));
  await click("Main Dock"); await p.waitForTimeout(400);
  console.log("copied from fallback:", await p.evaluate(() => (window.__calls || []).filter((c) => c[0] === "set_settings" && c[1][0].docks).pop()[1][0].docks.slice(1).map((d) => d.dockName).join(",")));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
