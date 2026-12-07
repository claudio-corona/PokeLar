#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
tsc --strict --target ES2022 --module commonjs --resolveJsonModule --esModuleInterop --rootDir . --outDir "$TMP" tests/field_preview_tests.ts
node "$TMP/tests/field_preview_tests.js"
NODE_PATH="${NODE_PATH:-}:$(npm root -g)" node - <<'JS'
const fs=require('node:fs');const ts=require('typescript');
const file='ts/FieldEffectPreview.tsx';
const result=ts.transpileModule(fs.readFileSync(file,'utf8'),{fileName:file,reportDiagnostics:true,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,isolatedModules:true}});
if(result.diagnostics.some(d=>d.category===ts.DiagnosticCategory.Error)){console.error(result.diagnostics);process.exit(1)}
console.log('FieldEffectPreview TSX: transpile syntax check passed (no React typecheck/render)');
JS
