#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
for f in php/*.php tests/*.php; do php -l "$f" >/dev/null; done
php tests/distribution_test.php
php tests/legacy_test.php
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
tsc --strict --target ES2020 --module commonjs --outDir "$out" ts/distribution.ts tests/client_test.ts
node "$out/tests/client_test.js"
