#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
php -v | head -1
node --version
tsc --version
for f in php/*.php tests/php_tests.php; do php -l "$f"; done
php tests/php_tests.php
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
tsc --strict --target ES2022 --module commonjs --resolveJsonModule --esModuleInterop --rootDir . --outDir "$TMP" tests/ts_tests.ts
node "$TMP/tests/ts_tests.js"
# Resolve global tsc install if project-local TypeScript is not present.
NODE_PATH="${NODE_PATH:-}:$(npm root -g)" node tests/check_tsx.cjs
