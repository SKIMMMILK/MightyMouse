// Dock Scrolling: its arithmetic, on many random docks (src/features/experimental/scroll-math.ts by itself, no page).
const path = require("path"); const esbuild = require("esbuild"); const Module = require("module");
const code = esbuild.buildSync({ entryPoints: [path.join(__dirname, "../../src/features/experimental/scroll-math.ts")], bundle: true, format: "cjs", write: false }).outputFiles[0].text;
const m = new Module("m"); m._compile(code, "m.js"); const M = m.exports;
let seed = 7; const rnd = (a, b) => { seed = (seed * 16807) % 2147483647; return a + (seed / 2147483647) * (b - a); };
const bad = {}; let runs = 0; const must = (n, ok, info) => { bad[n] ??= []; if (!ok) bad[n].push(info); };
for (let k = 0; k < 4000; k++) {
  const n = Math.floor(rnd(1, 51)), gap = rnd(0, 46), view = rnd(56, 900), loop = rnd(0, 1) > 0.5, fade = rnd(0, 1) > 0.5;
  const sizes = Array.from({ length: n }, () => (rnd(0, 1) > 0.3 ? 40 : rnd(40, 210))); const s = M.makeStrip(sizes, gap, view, loop, fade);
  for (let j = 0; j < 6; j++) {
    runs++; const off = s.loop ? rnd(-5000, 5000) : rnd(0, s.max); const info = JSON.stringify({ n, gap, view, loop, off });
    const at = []; for (let c = 0; c < s.copies; c++) sizes.forEach((z, i) => { const p = M.placeOf(s, i, c, off); if (p < view && p + z > 0) at.push([p, z, i]); });
    at.sort((a, b) => a[0] - b[0]);
    must("shown buttons follow one another at the set gap", at.every((x, i) => !i || Math.abs(x[0] - at[i - 1][0] - at[i - 1][1] - gap) < 1e-6), info);
    if (s.loop) must("carousel: no hole at either end", at[0][0] <= gap + 1e-6 && at[at.length - 1][0] + at[at.length - 1][1] >= view - gap - 1e-6, info);
    if (s.loop) must("carousel: order goes round", at.every((x, i) => !i || x[2] === (at[i - 1][2] + 1) % n), info);
    for (const d of [-1, 1]) { const t = M.pageFrom(s, off, d); const end = !s.loop && (d > 0 ? off >= s.max - 1 : off <= 1); must("an arrow always moves on, by at most about a screenful", end || ((t - off) * d > 0 && Math.abs(t - off) <= view * 1.21), info); must("an arrow never leaves the ends", s.loop || (t >= 0 && t <= s.max), info); }
    { let o = s.loop ? 0 : 0; const got = new Set(); for (let q = 0; q < 200; q++) { sizes.forEach((z, i) => { for (let c = 0; c < s.copies; c++) if (M.seen(s, M.placeOf(s, i, c, o), z, M.fadeEnds(s, o)) >= 0.5) got.add(i); }); const t = M.pageFrom(s, o, 1); if (t === o) break; o = t; } if (j === 0) must("arrows alone reach every button", got.size === n, info); }
    const L = rnd(100, 900); const b = M.trackBits(s, off, L); const all = [...b.dash, ...b.line];
    must("trackbar pieces stay on the bar, dash and lines apart", all.every(([a, w]) => a >= -1e-6 && a + w <= L + 1e-6) && b.dash.every(([a, w]) => b.line.every(([c, x]) => c + x <= a - 5.9 || c >= a + w + 5.9 || w <= 1)), info);
    if (!s.loop) must("start and end are exactly at the bar's ends", Math.abs(M.trackBits(s, 0, L).dash[0][0]) < 1e-6 && (s.max === 0 || Math.abs(M.trackBits(s, s.max, L).dash[0][0] + b.size - L) < 1e-6), info);
    const i = Math.floor(rnd(0, n)); const c = M.centreOn(s, i, off); must("a button can be brought into view", Array.from({ length: s.copies }, (_, q) => M.seen(s, M.placeOf(s, i, q, c), sizes[i], M.fadeEnds(s, c))).some((x) => x >= 0.5), info);
    if (s.loop) must("... by the shorter way round", Math.abs(c - off) <= s.period / 2 + 1e-6, info);
  }
}
for (const [n, l] of Object.entries(bad)) console.log(`${l.length ? "FAIL" : "PASS"} ${n}${l.length ? ` (${l.length}) e.g. ${l[0]}` : ""}`);
console.log(`${runs} cases`); console.log("errors: none");
