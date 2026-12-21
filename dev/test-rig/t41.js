// 18e: new-dock spot (top right 355,5; +40 when taken; moved docks don't count), Copy an Existing Dock.
const { chromium } = require("playwright");
const run = async (init, steps) => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 5000 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(init);
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { window.__mount(); const c = document.getElementById("content"); c.style.top = "0px"; c.style.width = "320px"; window.__root = window.__R.createRoot(c); window.__root.render(window.__plugin.content); });
  await p.waitForTimeout(500);
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Dock"]').click() /* 20h: one main section open at a time */); await p.waitForTimeout(450);
  const api = {
    add: async (item, sub) => {
      await p.evaluate(() => { const b = Array.from(document.querySelectorAll("#content button.bi")).filter((x) => x.textContent.trim() === "Add Another Dock"); b[b.length - 1].click(); });
      await p.waitForTimeout(150);
      const title1 = await p.evaluate(() => document.querySelector("#ctxmenu .ctx-title")?.textContent);
      await p.evaluate((n) => Array.from(document.querySelectorAll("#ctxmenu .ctx-item")).find((x) => x.textContent === n).click(), item);
      await p.waitForTimeout(250);
      let title2 = null, list2 = null;
      // (19d) after a template comes the Location menu: Top Right, where new docks used to go
      if (!sub && await p.evaluate(() => document.querySelector("#ctxmenu .ctx-title")?.textContent === "Location")) sub = "Top Right";
      if (sub) {
        title2 = await p.evaluate(() => document.querySelector("#ctxmenu .ctx-title")?.textContent);
        list2 = await p.evaluate(() => Array.from(document.querySelectorAll("#ctxmenu .ctx-item")).map((x) => x.textContent));
        await p.evaluate((n) => Array.from(document.querySelectorAll("#ctxmenu .ctx-item")).find((x) => x.textContent === n).click(), sub);
        await p.waitForTimeout(250);
      }
      return { title1, title2, list2 };
    },
    docks: () => p.evaluate(() => (window.__calls || []).filter((c) => c[0] === "set_settings" && c[1][0].docks).pop()[1][0].docks.slice(1).map((d) => `${d.dockName || "(unnamed)"} ${d.dockAnchor} ${d.dockX},${d.dockY} ${d.dockShade} opacity=${d.buttonOpacity ?? (d.dockGhost !== false ? 0 : "old " + d.dockIntensity)} vert=${d.dockVertical} size=${d.dockScale} qam=${d.qamButton} osk=${d.dockOsk} [${d.customButtons.map((x) => x.action || x.keys.join("+")).join(",")}]`)),
    move: (i, y) => p.evaluate(([i, y]) => { window.__plugin; }, [i, y]),
  };
  await steps(p, api);
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
};
(async () => {
  await run(() => { window.__settings = { dockEnabled: true, qamButton: true, dockOsk: true, dockAnchor: "bottomLeft", dockX: 240, dockY: 4, customButtons: [{ id: "a", label: "", keys: ["MUTE"] }, { id: "b", label: "", keys: [], action: "home" }] }; }, async (p, api) => {
    console.log("menu:", JSON.stringify(await api.add("Custom (Make your Own)")));
    await api.add("Custom (Make your Own)");
    console.log("two new docks:", JSON.stringify(await api.docks(), null, 0));
    console.log("copy menus:", JSON.stringify(await api.add("Copy an Existing Dock", "Main Dock")));
    console.log("after copying Main Dock:", JSON.stringify((await api.docks()).slice(-1)));
    console.log("Add offered with 4 docks:", await p.evaluate(() => Array.from(document.querySelectorAll("#content button.bi")).some((x) => x.textContent.trim() === "Add Another Dock")));
  });
  // dock 2 moved by the user (y 10): the default spot is free again; copies count up (1), (2)...
  await run(() => { window.__settings = { dockEnabled: true, extraDocks: [
    { id: "x1", dockEnabled: true, dockArrows: false, qamButton: false, dockOsk: false, dockGhost: true, dockShade: "light", dockIntensity: 50, dockMode: "always", dockAnchor: "topRight", dockX: 390, dockY: 10, rollDir: "down", rollDelay: 2500, zoneW: 120, zoneH: 40, showZone: false, customButtons: [], dockName: "Main Dock (1)", dockVertical: false, dockAlign: "start", dockScale: 100 } ] }; }, async (p, api) => {
    await api.add("Media Control");
    await api.add("Copy an Existing Dock", "Main Dock");
    console.log("moved dock 2 -> new at default; copy named:", JSON.stringify(await api.docks()));
  });
})();
