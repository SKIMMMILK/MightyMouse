const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 3000 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { window.__settings = { dockArrows: false, qamButton: false, dockOsk: false, /* (19d) only this test's own buttons */ dockEnabled: true, customButtons: [{ id: "a", label: "", keys: ["VOLUMEUP"] }] }; });
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  const mountPanel = () => p.evaluate(() => { if (window.__root) window.__root.unmount(); const c = document.getElementById("content"); c.style.top = "0px"; window.__root = window.__R.createRoot(c); window.__root.render(window.__plugin.content); });
  await p.evaluate(() => window.__mount()); await mountPanel(); await p.waitForTimeout(400);
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Dock"]')?.click()); await p.waitForTimeout(300); await p.evaluate(() => window.__openBar("Main Dock")); await p.waitForTimeout(450); // (19d) every dock has its own bar
  await p.evaluate(() => { const b = Array.from(document.querySelectorAll("#content button.bi, #content button.dlg")).filter((x) => x.textContent.includes("Appearance, Location and Customization")); b[b.length - 1].click(); }); await p.waitForTimeout(400); await p.evaluate(() => { const b = Array.from(document.querySelectorAll("#content button.bi, #content button.dlg")).filter((x) => x.textContent.includes("Custom Buttons")); b[b.length - 1].click(); }); await p.waitForTimeout(300);
  const state = () => p.evaluate(() => {
    const dd = Array.from(document.querySelectorAll("#content [data-opts]")).find((d) => d.textContent === "Action");
    let f = dd[Object.keys(dd).find((x) => x.startsWith("__reactFiber"))]; while (f && !(f.memoizedProps && f.memoizedProps.rgOptions)) f = f.return;
    const keysBtn = Array.from(document.querySelectorAll("#content button.bi, #content button.dlg")).map((x) => x.textContent).find((t) => /^Keys:|Press the Keys/.test(t));
    return { action: f.memoizedProps.selectedOption, keysRow: keysBtn || "(hidden)", dock: Array.from(document.querySelectorAll(".ma-custom")).map((x) => x.querySelector("svg") ? "[symbol]" : x.textContent).join(",") };
  });
  console.log("start:", JSON.stringify(await state()));
  // choose Custom Keys in the Action list
  await p.evaluate(() => { const dd = Array.from(document.querySelectorAll("#content [data-opts]")).find((d) => d.textContent === "Action"); let f = dd[Object.keys(dd).find((x) => x.startsWith("__reactFiber"))]; while (f && !(f.memoizedProps && f.memoizedProps.rgOptions)) f = f.return; f.memoizedProps.onChange({ data: "custom" }); });
  await p.waitForTimeout(100);
  // Steam rebuilds the panel when the list window closes
  await mountPanel(); await p.waitForTimeout(300);
  console.log("after choosing Custom Keys + rebuild:", JSON.stringify(await state()));
  await p.keyboard.press("Escape"); await p.waitForTimeout(200);
  console.log("after pressing Esc:", JSON.stringify(await state()));
  const saved = await p.evaluate(() => (window.__calls || []).filter((c) => c[0] === "set_settings").map((c) => JSON.stringify(c[1][0].docks ? c[1][0].docks[0].customButtons : undefined)).pop());
  console.log("saved:", saved);
  await mountPanel(); await p.waitForTimeout(300);
  console.log("panel reopened later:", JSON.stringify(await state()));
  // switching back to a listed key clears the custom flag
  await p.evaluate(() => { const dd = Array.from(document.querySelectorAll("#content [data-opts]")).find((d) => d.textContent === "Action"); let f = dd[Object.keys(dd).find((x) => x.startsWith("__reactFiber"))]; while (f && !(f.memoizedProps && f.memoizedProps.rgOptions)) f = f.return; f.memoizedProps.onChange({ data: "mute" }); });
  await mountPanel(); await p.waitForTimeout(300);
  console.log("after choosing Mute:", JSON.stringify(await state()));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
