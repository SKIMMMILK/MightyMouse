// Builds out.js: the plugin's real frontend (src/index.tsx) with @decky/api and @decky/ui replaced by the
// small stand-ins in stub_api.js / stub_ui.js, so it runs in a plain browser page. React comes from dev/.
const path = require("path");
const esbuild = require("esbuild");
const own = (p) => require.resolve(p, { paths: [__dirname] });
esbuild.build({
  entryPoints: [path.join(__dirname, "entry.js")], bundle: true, outfile: path.join(__dirname, "out.js"),
  format: "iife", jsx: "automatic", platform: "browser", loader: { ".tsx": "tsx" },
  nodePaths: [path.join(__dirname, "..", "node_modules")],
  plugins: [{ name: "stub", setup(b) {
    b.onResolve({ filter: /^@decky\/api$/ }, () => ({ path: path.join(__dirname, "stub_api.js") }));
    b.onResolve({ filter: /^@decky\/ui$/ }, () => ({ path: path.join(__dirname, "stub_ui.js") }));
    // one copy of React for the stubs and the plugin alike
    b.onResolve({ filter: /^react(-dom)?(\/.*)?$/ }, (a) => ({ path: own(a.path) }));
  }}],
}).then(() => console.log("built"));
