const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { window.__settings = { dockEnabled: true, dockMode: "always", customButtons: [
    { id: "1", label: "", keys: [], action: "home" }, { id: "2", label: "", keys: [], action: "q-notif" }, { id: "3", label: "", keys: [], action: "q-perf" },
    { id: "4", label: "", keys: [], action: "store" }, { id: "5", label: "", keys: [], action: "q-mm" }, { id: "6", label: "Shop", keys: [], action: "store" }, { id: "7", label: "", keys: [], action: "back" }] }; });
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => {
    const mk = () => { const f = document.createElement("iframe"); f.style.cssText = "position:absolute;left:-9999px;width:300px;height:400px"; document.body.appendChild(f); return f.contentWindow; };
    const menu = mk(), qam = mk();
    // Steam Menu stand-in: label + one icon per entry (a distinctive "steam" icon: a red square)
    menu.document.body.innerHTML = '<div><div class="item"><svg data-steam="home" viewBox="0 0 10 10"><rect width="10" height="10" fill="red"/></svg><div>Home</div></div><div class="item"><svg data-steam="store" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" fill="lime"/></svg><div>Store</div></div></div>';
    // Quick Access stand-in, rendered by React with Steam's tab numbers as keys
    const R = window.SP_REACT; const root = window.__R.createRoot(qam.document.body.appendChild(qam.document.createElement("div")));
    root.render(R.createElement("div", null, [0, 5].map((k) => R.createElement("div", { key: String(k), className: "qamTab_x" }, R.createElement("svg", { "data-steam": "tab" + k, viewBox: "0 0 10 10" }, R.createElement("rect", { width: 10, height: 10, fill: k ? "orange" : "yellow" }))))));
    window.__router.WindowStore.SteamUIWindows = [{ BrowserWindow: menu }, { BrowserWindow: qam }];
  });
  await p.waitForTimeout(200);
  await p.evaluate(() => window.__mount()); await p.waitForTimeout(1200);
  const res = await p.evaluate(() => Array.from(document.querySelectorAll(".ma-custom")).map((x) => { const sv = x.querySelector("svg"); return sv ? (sv.getAttribute("data-steam") ? "steam:" + sv.getAttribute("data-steam") : "fallback-icon") : (x.textContent.includes("+") ? "mouse+plus" : "text:" + x.textContent); }));
  console.log("dock:", res.join(" | "));
  const r = await p.evaluate(() => { const bs = Array.from(document.querySelectorAll(".ma-custom")).map((b) => b.getBoundingClientRect()); return { x: Math.min(...bs.map((b) => b.left)) - 8, y: Math.min(...bs.map((b) => b.top)) - 8, w: Math.max(...bs.map((b) => b.right)) - Math.min(...bs.map((b) => b.left)) + 16, h: 52 }; });
  await p.screenshot({ path: "/tmp/dockicons.png", clip: { x: r.x, y: r.y, width: r.w, height: r.h } });
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
