import * as React from "react";
window.SP_REACT = React;
// (19d) Every dock has its own collapsible bar, the first one too. Opens the bar named `name` if it is shut
// (an open bar's arrow is turned 90 degrees); returns "opened", "open" or "missing".
window.__openBar = (name) => {
  const b = Array.from(document.querySelectorAll("#content button")).find((x) => x.textContent.replace("▸", "").trim() === name);
  if (!b) return "missing";
  const arrow = b.querySelector("span");
  if (arrow && /90deg/.test(arrow.style.transform)) return "open";
  b.click();
  return "opened";
};
