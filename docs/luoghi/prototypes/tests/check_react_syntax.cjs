// Run with TypeScript available via NODE_PATH. This is syntax/transpilation ONLY.
const ts=require('typescript'),fs=require('fs'),path=require('path');
const dir=path.join(__dirname,'../react');let n=0;
for(const f of fs.readdirSync(dir)){if(!/\.tsx?$/.test(f))continue;const r=ts.transpileModule(fs.readFileSync(path.join(dir,f),'utf8'),{fileName:f,compilerOptions:{target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX,isolatedModules:true,strict:true},reportDiagnostics:true});const errors=(r.diagnostics??[]).filter(d=>d.category===ts.DiagnosticCategory.Error);if(errors.length){console.error(errors);process.exitCode=1;}else{console.log('Syntax/transpile OK:',f);n++;}}
console.log(n+' React files syntax/transpile checked (NOT typechecked against React)');
