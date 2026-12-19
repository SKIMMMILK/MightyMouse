const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { window.__settings = { dockArrows: false, qamButton: false, dockOsk: false, /* (19d) only this test's own buttons */ dockEnabled: true, customButtons: [
    { id: "a", label: "", keys: ["VOLUMEUP"] }, { id: "b", label: "Louder", keys: ["VOLUMEUP"] }, { id: "c", label: "", keys: ["MUTE"] },
    { id: "d", label: "", keys: ["BRIGHTNESSUP"] }, { id: "e", label: "", keys: ["PLAYPAUSE"] }, { id: "f", label: "", keys: [], action: "store" }, { id: "g", label: "", keys: ["LEFTALT", "F4"] }] }; });
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  const mountPanel = () => p.evaluate(() => { if (window.__root) window.__root.unmount(); window.__root = window.__R.createRoot(document.getElementById("content")); window.__root.render(window.__plugin.content); });
  await p.evaluate(() => window.__mount());
  await mountPanel(); await p.waitForTimeout(400);
  const btns = () => p.evaluate(() => Array.from(document.querySelectorAll("#content button.bi")).map((x) => x.textContent.replace("▸", "").trim()));
  console.log("closed panel text:", JSON.stringify(await p.evaluate(() => document.querySelector("#content").innerText.split("\n").filter(Boolean).slice(0, 14))));
  console.log("closed panel bars:", JSON.stringify(await p.evaluate(() => Array.from(document.querySelectorAll("#content .dlg")).map((f) => f.getAttribute("aria-label")))), "other buttons:", JSON.stringify(await btns()));
  const click = (t) => p.evaluate((t) => { const b = Array.from(document.querySelectorAll("#content button.bi")).filter((x) => x.textContent.includes(t)); b[b.length - 1].click(); }, t);
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Dock"]')?.click()); await p.waitForTimeout(400); await p.evaluate(() => window.__openBar("Main Dock")); await p.waitForTimeout(450); // (19d) every dock has its own bar
  console.log("Dock bar now:", await p.evaluate(() => Array.from(document.querySelectorAll("#content .dlg")).map((f) => f.getAttribute("aria-label")).find((x) => /Dock/.test(x)))); await click("Appearance, Location and Customization"); await p.waitForTimeout(400);
  const all = await btns(); const order = all.filter((x) => /Remove This Button|Add a Custom Button/.test(x));
  console.log("button order (last should be Add):", order.length, order[order.length - 1]);
  await mountPanel(); await p.waitForTimeout(100);
  console.log("after leaving and returning, Dock still open:", (await btns()).includes("Add a Custom Button"));
  console.log("dock buttons:", JSON.stringify(await p.evaluate(() => Array.from(document.querySelectorAll(".ma-custom")).map((b) => b.querySelector("svg") ? "[symbol]" : b.textContent))));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
