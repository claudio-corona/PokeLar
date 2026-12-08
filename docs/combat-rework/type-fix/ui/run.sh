#!/usr/bin/env bash
set -euo pipefail
repo=$(realpath "${1:-.}")
here=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/src/data" "$tmp/src/components/battle" "$tmp/public/api"
cp "$repo/src/data/typeEffectiveness.ts" "$tmp/src/data/"
cp "$repo/public/api/type-effectiveness.json" "$tmp/public/api/"
cp "$here/typeMatchupView.ts" "$tmp/src/components/"
cp "$here/combatLogView.ts" "$tmp/src/components/battle/"
cp "$here/verify.ts" "$tmp/"
cd "$tmp"
tsc --strict --resolveJsonModule --esModuleInterop --module commonjs --target es2020 --outDir out verify.ts
node out/verify.js
