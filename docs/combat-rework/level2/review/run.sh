#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
php review/edge_php.php
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
tsc --strict --target ES2022 --module commonjs --resolveJsonModule --esModuleInterop --rootDir ../.. --outDir "$TMP" review/edge_ts.ts
node "$TMP/combat-rework/level2/review/edge_ts.js"
