// Exercise actual TypeScript service in a mocked VM, without browser, React, network or real credentials.
// NODE_PATH=$(npm root -g) node --experimental-vm-modules r00-location-media.mjs /path/to/checkout
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),ts=require('typescript');
const src=fs.readFileSync(path.join(process.argv[2],'src/services/locationMedia.ts'),'utf8');
const compiled=ts.transpileModule(src,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
let session='fixture-session-A',calls=[],response={},blobs=0;
const okResponse=()=>({ok:true,status:200,headers:{get:()=> 'image/png'},blob:async()=>({fixture:true})});
response=okResponse();
const context=vm.createContext({console,AbortController,URL:{createObjectURL:()=>`blob:fixture-${++blobs}`},fetch:async(url,opts)=>{calls.push({url,opts});return response;}});
const auth=new vm.SyntheticModule(['getBackendSessionToken'],function(){this.setExport('getBackendSessionToken',()=>session);},{context});
const mod=new vm.SourceTextModule(compiled,{context,initializeImportMeta(meta){meta.env={VITE_API_BASE_URL:'https://fixture.invalid'};}});
await mod.link(async spec=>{if(spec!=='./googleAuth')throw Error('Unexpected import');return auth;});await mod.evaluate();
const {fetchLocationMedia,isProtectedLocationAsset}=mod.namespace;let count=0;
function ck(value,label){if(!value)throw Error(label);count++;console.log('PASS '+label);}
async function denied(fn,label){let failed=false;try{await fn()}catch{failed=true}ck(failed,label);}
const sig=()=>new AbortController().signal;
for(const [url,yes] of [['/api/media/asset/12',true],['/api/media/asset/0',false],['/api/media/asset/12?foo=x',false],['//fixture.invalid/api/media/asset/12',false],['https://fixture.invalid/api/media/asset/12',false],['/api/media/archive/12',false],['/uploads/maps/private.png',false],['/api/media/asset/12/other',false]])ck(isProtectedLocationAsset(url)===yes,'route whitelist '+url);
const valid=await fetchLocationMedia('/api/media/asset/12',session,sig());ck(valid.url==='blob:fixture-1'&&valid.owned,'authorized response gets owned URL');
ck(calls[0].url==='https://fixture.invalid/api/media/asset/12'&&calls[0].opts.headers.Authorization==='Bearer fixture-session-A','token only on whitelisted route');
ck(calls[0].opts.redirect==='error'&&calls[0].opts.cache==='no-store','no redirect / no store');
const before=calls.length;const ext=await fetchLocationMedia('https://external.invalid/a.png',session,sig());ck(!ext.owned&&ext.url==='https://external.invalid/a.png'&&calls.length===before,'external reference does not send bearer or proxy');
await denied(()=>fetchLocationMedia('//external.invalid/a.png',session,sig()),'reject protocol-relative reference');
await denied(()=>fetchLocationMedia('/uploads/secret.png',session,sig()),'reject direct upload path');
await denied(()=>fetchLocationMedia('/api/media/archive/12',session,sig()),'reject alternate API route');
await denied(()=>fetchLocationMedia('/api/media/asset/12','other',sig()),'reject wrong session');
response={...okResponse(),ok:false,status:404};await denied(()=>fetchLocationMedia('/api/media/asset/12',session,sig()),'denied server response');
response={...okResponse(),headers:{get:()=> 'text/html'}};await denied(()=>fetchLocationMedia('/api/media/asset/12',session,sig()),'non-image response rejected');
const controller=new AbortController();response={...okResponse(),blob:async()=>{controller.abort();return {};}};await denied(()=>fetchLocationMedia('/api/media/asset/12',session,controller.signal),'aborted before blob creation');
const prior=session;response={...okResponse(),blob:async()=>{session='fixture-session-B';return {};}};await denied(()=>fetchLocationMedia('/api/media/asset/12',prior,sig()),'session changes while downloading');
ck(blobs===1,'no blob produced on rejection');
console.log(`OK ${count} checks (real service, mocked fetch/session; no browser test)`);
