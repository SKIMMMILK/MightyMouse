#!/bin/bash
# Type-checks everything in src/ against small type stand-ins (stubs.d.ts), with no installed packages needed.
# Also reports unused variables, parameters and imports. (With the real packages installed, `pnpm tsc --noEmit`
# in the repository root checks against Decky's real types instead.)
cd "$(dirname "$0")"
npx --no-install tsc -p tsconfig.json; s=$?
[ $s -eq 0 ] && echo "type check OK"; exit $s
