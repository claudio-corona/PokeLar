#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "${1:-.}" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
php -l "$here/battle_log_details.php"
php "$here/verify.php" "$root"
tsc --strict --target ES2020 --module commonjs --outDir "$tmp" "$here/combatLogView.ts" "$here/verify.ts"
node "$tmp/verify.js"
# These expect COM31/35 already applied to the supplied checkout.
bash "$here/../run.sh" "$root"
bash "$here/../ui/run.sh" "$root"
