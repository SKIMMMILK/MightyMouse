#!/bin/bash
# Type-checks src/index.tsx against small type stand-ins (stubs.d.ts), with no installed packages needed.
# Also reports unused variables and parameters. (With the real packages installed, `pnpm tsc --noEmit`
# in the repository root checks against Decky's real types instead.)
cd "$(dirname "$0")"
cp ../../src/index.tsx index.tsx && npx --no-install tsc -p tsconfig.json; s=$?; rm -f index.tsx
[ $s -eq 0 ] && echo "type check OK"; exit $s
