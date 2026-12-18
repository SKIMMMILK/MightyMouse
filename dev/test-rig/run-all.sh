#!/bin/bash
# Builds the test bundle and runs every test, saving each one's output in a folder (default: results/).
# Compare two runs with:  diff -r results-before results-after
# Timing lines (animation samples, pixels coasted) vary a little between runs; everything else should match.
cd "$(dirname "$0")"
out="${1:-results}"; mkdir -p "$out"
node build.js || exit 1
for t in $(ls t*.js | sort -V); do
  timeout 120 node "$t" > "$out/${t%.js}.txt" 2>&1; echo "exit $?" >> "$out/${t%.js}.txt"
done
echo "outputs in $out/"; grep -h "^errors:" "$out"/*.txt | sort | uniq -c
