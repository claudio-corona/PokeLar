#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
for f in php/*.php tests/*.php; do php -l "$f" >/dev/null; done
php tests/service_test.php
build=$(mktemp -d); trap 'rm -rf "$build"' EXIT
tsc --strict --target ES2020 --module commonjs --outDir "$build" ts/distribution.ts tests/client_test.ts
node "$build/tests/client_test.js"
