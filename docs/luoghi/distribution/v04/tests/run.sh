#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
build=$(mktemp -d); trap 'rm -rf "$build"' EXIT
tsc --strict --target ES2022 --module commonjs --outDir "$build" ts/player.ts ts/master.ts tests/ui_test.ts
node "$build/v04/tests/ui_test.js"
NODE_PATH="$(npm root -g)${NODE_PATH:+:$NODE_PATH}" node tests/check_react.cjs
