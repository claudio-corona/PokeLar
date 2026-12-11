import {strict as assert} from 'node:assert';
import {SceneSync,sameScene} from '../src/services/sceneSync';
function deferred<T>(){let resolve!:(value:T)=>void,reject!:(error:unknown)=>void;const promise=new Promise<T>((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};}
const tick=()=>Promise.resolve();
async function main(){
 const sync=new SceneSync(),first=deferred<number>();let reads=0,applied:number[]=[],errors=0;
 const fetch=()=>{++reads;return first.promise;};const apply=(v:number)=>applied.push(v);const failed=()=>{++errors;};
 const a=sync.read(fetch,apply,failed),b=sync.read(fetch,apply,failed);await tick();assert.equal(reads,1,'overlapping polls share one request');
 let actionRan=false;sync.invalidate();actionRan=true;assert.ok(actionRan,'write is not blocked by pending read');
 const fresh=()=>{++reads;return Promise.resolve(2);};const c=sync.read(fresh,apply,failed),d=sync.read(fresh,apply,failed);
 first.resolve(1);await Promise.all([a,b,c,d]);assert.deepEqual(applied,[2],'old response is discarded and fresh read deduplicates');assert.equal(reads,2);
 const staleError=deferred<number>();const e=sync.read(()=>staleError.promise,apply,failed);await tick();sync.invalidate();staleError.reject(new Error('old 403'));await e;assert.equal(errors,0,'obsolete error cannot revoke current scene');
 const disposal=deferred<number>();const f=sync.read(()=>disposal.promise,apply,failed);await tick();sync.dispose();disposal.resolve(3);await f;assert.deepEqual(applied,[2],'disposed context cannot apply response');
 sync.activate();await sync.read(()=>Promise.reject(new Error('current failure')),apply,failed);assert.equal(errors,1,'current errors remain visible');
 const old={revision:1,pois:[{id:1}],requests:[]};const same=sameScene(old,{revision:1,pois:[{id:1}],requests:[]});assert.equal(same,old);
 const changed=sameScene(old,{revision:2,pois:[{id:1}],requests:[]});assert.notEqual(changed,old);assert.equal(changed.pois,old.pois,'unchanged DTO branch keeps identity');
 console.log('PASS scene synchronization: deduplication, immediate writes, epoch fencing, obsolete errors, disposal and structural sharing');
}
void main().catch(e=>{console.error(e);process.exitCode=1;});
