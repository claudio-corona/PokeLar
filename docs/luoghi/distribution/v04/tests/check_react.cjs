const fs=require('fs');const path=require('path');const ts=require('typescript');
const root=path.join(__dirname,'../react');let count=0;
for(const file of fs.readdirSync(root).filter(x=>x.endsWith('.tsx'))){const r=ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{fileName:file,reportDiagnostics:true,compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX,isolatedModules:true,strict:true}});const errors=(r.diagnostics??[]).filter(d=>d.category===ts.DiagnosticCategory.Error);if(errors.length){console.error(errors.map(e=>ts.flattenDiagnosticMessageText(e.messageText,'\n')).join('\n'));process.exit(1)}count++;}
console.log(`React TSX transpilation: ${count} files passed (not typecheck with React types or browser render)`);
