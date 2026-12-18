// Test bundle entry: the real plugin source with Decky's packages replaced by stubs (see build.js).
import "./pre.js";
import * as React from "react";
import { createRoot } from "react-dom/client";
import plugin from "../../src/index.tsx";
window.__plugin = plugin;
window.__mount = () => { const el = document.getElementById("host"); createRoot(el).render(React.createElement(window.__overlay)); };
window.__content = () => plugin.content;
window.__R = { createRoot };
window.__mountContent = () => createRoot(document.getElementById("content")).render(plugin.content);
