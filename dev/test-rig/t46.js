// 18k: "Collapse All Sections" only while a section is open on screen; a group open inside a shut one does not count.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 4000 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.addInitScript(() => { window.__settings = { dockEnabled: true }; });
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { const c = document.getElementById("content"); c.style.top = "0px"; window.__root = window.__R.createRoot(c); window.__root.render(window.__plugin.content); });
  await p.waitForTimeout(500);
  const shown = () => p.evaluate(() => Array.from(document.querySelectorAll("#content button.bi")).some((x) => x.textContent.trim() === "Collapse All Sections"));
  const bar = (t) => p.evaluate((t) => Array.from(document.querySelectorAll("#content button")).filter((x) => x.textContent.replace("▸", "").trim() === t).pop().click(), t);
  console.log("nothing open:", await shown());
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Dock"]').click()); await p.waitForTimeout(450); await p.evaluate(() => window.__openBar("Main Dock")); await p.waitForTimeout(450); // (19d) every dock has its own bar
  console.log("Dock open:", await shown());
  await bar("Dock Appearance, Location and Customization"); await p.waitForTimeout(450);
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Hide Dock"]').click()); await p.waitForTimeout(500);
  console.log("Dock shut again (a subsection inside was left open):", await shown());
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Dock"]').click()); await p.waitForTimeout(500); await p.evaluate(() => window.__openBar("Main Dock")); await p.waitForTimeout(450); // (19d) every dock has its own bar
  console.log("Dock reopened, its open subsection back too:", await p.evaluate(() => !!document.querySelector('#content [data-label="Rename Dock"]')), "| button:", await shown());
  await p.evaluate(() => Array.from(document.querySelectorAll("#content button.bi")).find((x) => x.textContent.trim() === "Collapse All Sections").click()); await p.waitForTimeout(500);
  console.log("after Collapse All:", await shown());
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
