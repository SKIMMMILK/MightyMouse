#!/bin/bash
# Type-checks everything in src/ against small type stand-ins (stubs.d.ts), with no installed packages needed.
# Also reports unused variables, parameters and imports, and checks which folders import which (layers.js).
# (With the real packages installed, `pnpm tsc --noEmit` in the repository root checks against Decky's real types.)
cd "$(dirname "$0")"
npx --no-install tsc -p tsconfig.json; s=$?
[ $s -eq 0 ] && echo "type check OK"
node layers.js || s=1
exit $s
