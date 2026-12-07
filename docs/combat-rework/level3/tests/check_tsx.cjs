const fs=require('node:fs');const ts=require('typescript');
const file='ts/PlayerCommandDock.tsx';
const out=ts.transpileModule(fs.readFileSync(file,'utf8'),{fileName:file,reportDiagnostics:true,compilerOptions:{jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,isolatedModules:true}});
if(out.diagnostics.some(d=>d.category===ts.DiagnosticCategory.Error)){console.error(out.diagnostics);process.exit(1)}
console.log('TSX: transpile syntax check passed (no React typecheck/render)');
