#!/bin/bash
# Type-checks src/ against small type stand-ins (stubs.d.ts), with no installed packages needed.
# Also reports unused variables and parameters. (With the real packages installed, `pnpm tsc --noEmit`
# in the repository root checks against Decky's real types instead.)
cd "$(dirname "$0")"
cp ../../src/index.tsx index.tsx && cp -r ../../src/features features && npx --no-install tsc -p tsconfig.json; s=$?; rm -rf index.tsx features
[ $s -eq 0 ] && echo "type check OK"; exit $s
