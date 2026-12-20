const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 1600 } });
  const errs = []; p.on("pageerror", (e) => errs.push(String(e)));
  await p.goto("file://" + __dirname + "/page.html"); await p.waitForTimeout(300);
  await p.evaluate(() => { const c = document.getElementById("content"); c.style.top = "0px"; c.style.width = "400px"; window.__root = window.__R.createRoot(c); window.__root.render(window.__plugin.content); });
  await p.waitForTimeout(700);
  const measure = () => p.evaluate(() => {
    const tb = (el) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect(); };
    const titles = Array.from(document.querySelectorAll("#content .pst"));
    return titles.map((t, i) => {
      const sec = t.closest(".ps"); const btn = sec.querySelector(".dlg[aria-label^=\"Show \"], .dlg[aria-label^=\"Hide \"]");
      const out = { title: t.textContent };
      if (btn) out.titleToBar = Math.round(btn.getBoundingClientRect().top - tb(t).bottom);
      const nextT = titles[i + 1];
      if (nextT) { const line = btn ? btn.parentElement.getBoundingClientRect().bottom : null; if (line !== null) out.lineToNextTitle = Math.round(tb(nextT).top - line); }
      return out;
    });
  });
  console.log("closed:", JSON.stringify(await measure()));
  await p.evaluate(() => document.querySelector('#content .dlg[aria-label="Show Dock"]')?.click()); await p.waitForTimeout(700);
  const ind = await p.evaluate(() => { const bar = document.querySelector('#content .dlg[aria-label="Hide Dock"]'); const content = bar.parentElement.nextElementSibling; const inner = content && content.firstElementChild && content.firstElementChild.firstElementChild; return { barLeft: Math.round(bar.getBoundingClientRect().left), contentLeft: inner ? Math.round(inner.getBoundingClientRect().left) : null, pad: inner ? getComputedStyle(inner).paddingLeft : null }; });
  console.log("Dock open, indent:", JSON.stringify(ind));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
