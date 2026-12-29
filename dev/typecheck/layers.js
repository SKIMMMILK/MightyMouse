// Checks the layout rules of src/ (see "Code map" in ARCHITECTURE.md): a file only imports from its own folder or a
// folder below it, features do not import each other (rows/, and experimental/ while it is tried out, are there for all of them), and no files import each
// other in a circle.
const fs = require("fs"), path = require("path");
const src = path.join(__dirname, "..", "..", "src");
const ORDER = ["core", "steam", "ui", "features", "overlay", "panel", "index.tsx"];
const SIDE_BY_SIDE = new Set(["overlay", "panel"]); // these two do not import each other
const files = fs.readdirSync(src, { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f));
const resolve = (from, to) => {
  const p = path.join(path.dirname(from), to);
  return [p, p + ".ts", p + ".tsx", path.join(p, "index.ts"), path.join(p, "index.tsx")].find((x) => files.includes(x));
};
const uses = {}, problems = [];
for (const f of files) {
  const text = fs.readFileSync(path.join(src, f), "utf8");
  uses[f] = [...text.matchAll(/^(?:import|export)\b[^;]*?from "(\.[^"]*)";/gms)].map((m) => resolve(f, m[1]) ?? problems.push(`${f}: cannot find ${m[1]}`));
}
const [top, feature] = [(f) => f.split(path.sep)[0], (f) => f.split(path.sep)[1]];
for (const f of files) for (const g of uses[f]) {
  if (typeof g !== "string") continue;
  const [a, b] = [top(f), top(g)];
  if (ORDER.indexOf(b) > ORDER.indexOf(a) || (a !== b && SIDE_BY_SIDE.has(a) && SIDE_BY_SIDE.has(b))) problems.push(`${f} imports from above it: ${g}`);
  if (a === "features" && b === "features" && feature(f) !== feature(g) && !["rows", "experimental"].includes(feature(g))) problems.push(`${f} imports another feature: ${g}`);
}
const state = {}, trail = [];
const walk = (f) => {
  if (state[f] === 2 || typeof f !== "string") return;
  if (state[f] === 1) return void problems.push("circle: " + trail.slice(trail.indexOf(f)).concat(f).join(" -> "));
  state[f] = 1; trail.push(f); uses[f].forEach(walk); trail.pop(); state[f] = 2;
};
files.forEach(walk);
problems.forEach((p) => console.log(p));
console.log(problems.length ? `layout: ${problems.length} problem(s)` : `layout OK (${files.length} files)`);
process.exit(problems.length ? 1 : 0);
