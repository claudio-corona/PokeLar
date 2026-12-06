#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
for f in php/*.php tests/php_tests.php; do php -l "$f"; done
php tests/php_tests.php
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
# CommonJS outside repo, avoids Vite package type=module. No external dependencies for pure helpers.
tsc --strict --target ES2022 --module commonjs --resolveJsonModule --esModuleInterop --rootDir ../.. --outDir "$TMP" tests/ts_tests.ts
node "$TMP/combat-rework/level2/tests/ts_tests.js"
