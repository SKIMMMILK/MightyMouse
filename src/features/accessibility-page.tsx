// Steam gives plugins no clean way to add rows to its own settings pages, so on the
// Accessibility page a clearly labelled button floats near the bottom right instead.
import { staticClasses } from "@decky/ui";
import { FC, useState } from "react";
import { useSafeEffect } from "../core/safe-effect";
import { pluginName, useSettings } from "../core/settings";
import { currentPath } from "../steam/internals";
import { openPluginPanel } from "../steam/quick-access";

// Title shown at the top of the plugin's panel (follows the name in plugin.json).
export const PluginTitle: FC = () => {
  useSettings(); // re-render when the plugin name arrives
  return <div className={staticClasses.Title}>{pluginName}</div>;
};

// Button shown on Steam's Accessibility settings page that opens this plugin's panel.
export const AccessibilityShortcut: FC<{ doc: Document }> = ({ doc }) => {
  const s = useSettings();
  const [on, setOn] = useState(false);
  useSafeEffect(() => {
    const win = doc.defaultView;
    if (!win || !s.accessEntry) {
      setOn(false);
      return undefined;
    }
    let n = 0;
    const tick = () => {
      const path = currentPath(win);
      let found = /accessibility/i.test(path);
      // Fallback when the route isn't readable: the page heading in the right-hand pane
      // (the left-hand menu also says "Accessibility", so it has to be past the menu).
      if (!found && n++ % 6 === 0 && (path.trim() === "" || /settings|system/i.test(path))) {
        // XPath lets the browser find the text natively instead of looping over every element.
        const snap = doc.evaluate(
          "//*[self::div or self::span or self::h1 or self::h2][not(*)][translate(normalize-space(.),'ACCEIBILTY','acceibilty')='accessibility']",
          doc,
          null,
          7, // XPathResult.ORDERED_NODE_SNAPSHOT_TYPE
          null
        );
        for (let k = 0; k < snap.snapshotLength; k++) {
          const el = snap.snapshotItem(k) as HTMLElement;
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.left > win.innerWidth * 0.28 && r.top < 200) {
            found = true;
            break;
          }
        }
        if (!found) setOn(false);
      }
      if (found) setOn(true);
    };
    tick();
    const timer = win.setInterval(tick, 500);
    return () => win.clearInterval(timer);
  }, [doc, s.accessEntry]);

  if (!s.accessEntry || !on) return null;
  return (
    <button
      data-ma="1"
      className="ma-access"
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => openPluginPanel()}
      style={{ position: "fixed", right: 28, bottom: 72, zIndex: 2147483640 }}
    >
      ⚙  {pluginName} Plugin Settings
    </button>
  );
};
