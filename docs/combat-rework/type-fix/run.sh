#!/usr/bin/env bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "${1:-.}" && pwd)
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/public/api" "$tmp/src/data"
cp "$root/public/api/"{type_effectiveness.php,type-effectiveness.json} "$tmp/public/api/"
cp "$root/src/data/typeEffectiveness.ts" "$tmp/src/data/"
# Extract exactly the two top-level functions, without initializing application or database.
python3 - "$root/public/api/battle_routes.php" "$tmp/hit-extract.php" <<'PY'
import pathlib,re,sys
s=pathlib.Path(sys.argv[1]).read_text()
parts=[]
for name in ['pokelar_battle_damage_on_hit','pokelar_battle_normalize_staged_damage']:
    m=re.search(r'^function '+name+r'\([^\n]*\n\{\n.*?^\}',s,re.M|re.S)
    if not m: raise SystemExit('Missing function '+name)
    parts.append(m.group())
pathlib.Path(sys.argv[2]).write_text('<?php\ndeclare(strict_types=1);\n'+'\n\n'.join(parts)+'\n')
PY
php "$here/verify.php" "$tmp"
cp "$here/"{verify.ts,manual-types.json} "$tmp/"
(cd "$tmp"; tsc --strict --skipLibCheck --esModuleInterop --resolveJsonModule --target ES2020 --module commonjs --outDir out verify.ts; node out/verify.js)
