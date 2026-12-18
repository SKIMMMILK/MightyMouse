// Audit: the bottom-bar check finds Steam's bar once per check. Cases: normal bar; bar whose middle lets
// the mouse through (only its buttons catch it); no bar; dock above the bar. Also counts lookups/second.
const { chromium } = require("playwright");
const SET = { dockEnabled: true, qamButton: true, dockOsk: true, dockAnchor: "bottomLeft", dockX: 10, dockY: 4, customButtons: [{ id: "a", label: "", keys: ["MUTE"] }, { id: "b", label: "", keys: ["VOLUMEUP"] }, { id: "c", label: "", keys: ["PLAYPAUSE"] }] };
(async () => {
  const b = await chromium.launch(); const errs = [];
  for (const [name, prep, extra] of [
    ["normal bar", () => {}, {}],
    ["bar lets mouse through in the middle", () => { document.getElementById("foot").style.pointerEvents = "none"; for (const id of ["fsel", "fback", "fmenu"]) document.getElementById(id).style.pointerEvents = "auto"; }, {}],
    ["no bar", () => document.getElementById("foot").remove(), {}],
    ["dock above the bar", () => {}, { dockY: 80 }],
  ]) {
    const p = await b.newPage({ viewport: { width: 1280, height: 800 } }); p.on("pageerror", (e) => errs.push(String(e)));
    await p.addInitScript((s) => { window.__settings = s; window.__n = 0; const o = Document.prototype.elementsFromPoint; Document.prototype.elementsFromPoint = function (...a) { window.__n++; return o.apply(this, a); }; window.VirtualKeyboardManager = { IsShowingVirtualKeyboard: false }; }, { ...SET, ...extra });
    await p.goto("file://" + __dirname + "/page5.html"); await p.waitForTimeout(300);
    await p.evaluate(`(${prep})()`); await p.evaluate(() => window.__mount()); await p.waitForTimeout(1200);
    await p.evaluate(() => { window.__n = 0; }); await p.waitForTimeout(2000);
    const n = await p.evaluate(() => window.__n / 2);
    const st = await p.evaluate(() => Array.from(document.querySelectorAll('[data-ma-dock="0"] button')).map((x) => (x.hasAttribute("data-yield") ? "Y" : ".")).join(""));
    console.log(name.padEnd(38), "buttons giving way:", st, " lookups/s:", n);
    await p.close();
  }
  console.log("errors:", errs.length ? errs : "none"); await b.close();
})();
