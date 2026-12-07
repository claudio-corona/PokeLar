#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
for f in php/*.php tests/*.php; do php -l "$f"; done
php tests/rules_test.php
php tests/api_test.php
php tests/redaction_test.php
php tests/media_test.php
php tests/write_test.php
build="$(mktemp -d)"
trap 'rm -rf "$build"' EXIT
tsc --strict --noEmitOnError --target ES2022 --module commonjs --outDir "$build" ts/contracts.ts ts/viewport.ts ts/client.ts tests/viewport_test.ts tests/client_test.ts ts/editor.ts ts/master.ts tests/editor_master_test.ts
node "$build/tests/viewport_test.js"
node "$build/tests/client_test.js"
node "$build/tests/editor_master_test.js"
# No SQL, DB connection, repository writes, or network.
