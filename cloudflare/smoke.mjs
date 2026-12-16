import {DatabaseSync} from 'node:sqlite';
import {migrate} from './schema.mjs';
import assert from 'node:assert/strict';
import worker from './worker.ts';
import {hash} from './auth.ts';

const sql=new DatabaseSync(':memory:');
migrate(sql);
const DB={
  prepare(text){
    const query=sql.prepare(text);
    let params=[];
    return {
      bind(...args){params=args;return this;},
      first(){return query.get(...params)??null;},
      all(){return {results:query.all(...params),meta:{changes:sql.prepare("SELECT changes() n").get().n}};}
    };
  },
  batch(items){
    sql.exec('BEGIN');
    try{const results=items.map(x=>x.all());sql.exec('COMMIT');return results;}
    catch(e){sql.exec('ROLLBACK');throw e;}
  }
};
const events=[];
const env={DB,MEDIA:{get:key=>({body:key,size:key.length})},ROOMS:{idFromName:v=>v,get:id=>({fetch:async(url,init)=>events.push([id,JSON.parse(init.body)])})}};
sql.exec("INSERT INTO campaigns VALUES ('master','Demo','active','1')");
for(const id of ['1','2','3']){
  sql.prepare("INSERT INTO accounts VALUES (?,?,?,?,'standard','1',1)").run(id,id,id,id);
  sql.prepare("INSERT INTO members VALUES ('master',?,?,?,'1')").run(id,id==='1'?'master':'trainer',id==='1'?null:id);
  sql.prepare("INSERT INTO sessions VALUES (?,?,'1',unixepoch()+500)").run(await hash(id.repeat(64)),id);
  if(id!=='1')sql.prepare("INSERT INTO trainers VALUES ('master',?,?,'PG',NULL,NULL,1)").run(id,'PG'+id);
}
function call(id,path,method='GET',body,revision='1:1:1'){
  return worker.fetch(new Request('https://example.test/api/'+path,{method,headers:{
    Authorization:'Bearer '+id.repeat(64),'X-Pokelar-Campaign':'master','X-Pokelar-Context-Revision':revision
  },body:JSON.stringify(body)}),env,{waitUntil(){}});
}
assert.equal((await call('4','auth/me')).status,401);
assert.equal((await call('2','archive/notes','GET',undefined,'1:1:2')).status,409);
const note=await (await call('2','archive/notes')).json();
assert.equal((await call('2','archive/notes','PUT',{version:note.version,text:'a'})).status,200);
assert.equal((await call('2','archive/notes','PUT',{version:note.version,text:'b'})).status,409);
assert.equal((await (await call('3','archive/notes')).json()).text,'');
assert.equal((await call('2','admin/com/messages')).status,403);
assert.equal((await call('1','admin/com/messages','POST',{message:'test',recipientTrainerIds:[2,99]})).status,404);
assert.equal(sql.prepare('SELECT count(*) n FROM messages').get().n,0);
assert.equal((await call('2','com/messages','POST',{message:'test',recipientTrainerId:3})).status,201);
assert.equal((await (await call('3','com/unread')).json()).direct,1);
assert.deepEqual(events,[['master',['master','2','3']]]);
assert.equal((await call('3','com/messages/read','POST',{messageIds:[1,2]})).status,404);
assert.equal((await call('3','com/messages/read','POST',{messageIds:[1]})).status,200);
assert.equal((await (await call('3','com/unread')).json()).direct,0);
assert.equal((await call('1','admin/com/messages/1','DELETE')).status,200);
assert.equal((await call('2','sync/ticket')).status,200);
sql.exec("INSERT INTO resources VALUES ('master','2','1:1:1','/media/asset/2','test','text/plain')");
assert.equal(await (await call('2','media/asset/2')).text(),'test');
assert.notEqual((await call('3','media/asset/2')).status,200);
const state={trainer:{hpCurrent:3,hpMax:6,willCurrent:3,willMax:4},modules:[{moduleId:'ROCKET',enabled:true,equippedSlot:null}],
  pokemon:[{mega:false,healingBlock:40,values:{dbId:7,hpCurrent:2,hpMax:4,willCurrent:1,willMax:2}}]};
sql.prepare("INSERT INTO roster VALUES ('master',2,0,?)").run(JSON.stringify(state));
assert.equal((await call('2','trainers/me/vitals','PATCH',{hpCurrent:20,hpMax:20})).status,200);
assert.equal(JSON.parse(sql.prepare("SELECT state FROM roster").get().state).trainer.hpCurrent,6);
assert.equal((await call('2','trainers/me/pokemon/7/vitals','PATCH',{hpDelta:1})).status,409);
assert.equal((await call('2','trainers/me/pokemon/7/vitals','PATCH',{willDelta:1})).status,200);
assert.equal((await call('2','trainers/me/sync','POST',{installedSlots:['NERO','ROCKET','']})).status,409);
assert.equal((await call('2','trainers/me/sync','POST',{installedSlots:['NERO','','']})).status,200);
assert.equal((await (await call('2','trainers/me/modules')).json()).modules[0].equippedSlot,1);
assert.equal((await call('3','trainers/me/vitals','PATCH',{hpCurrent:2})).status,404);
const item={dbId:7,itemId:4,section:'TASCA',quantity:2,availableQuantity:1,equippedTo:[1],units:[],usedCount:0,slotIndex:1};
const seed=sql.prepare("INSERT INTO bags VALUES ('master',?,'v1',?)");
seed.run(2,JSON.stringify([item]));
seed.run(3,'[]');
const send=quantity=>call('2','trainers/me/inventory/7/transfer','POST',{quantity,targetTrainerId:3});
assert.equal((await send(1)).status,200);
assert.equal((await send(1)).status,409);
assert.equal((await (await call('3','trainers/me/inventory')).json()).items[0].quantity,1);
sql.prepare("INSERT INTO roster VALUES ('master',3,0,?)").run(JSON.stringify({...state,pokemon:[]}));
sql.exec("INSERT INTO holders VALUES ('master',2,7,'Demo',NULL)");
sql.exec("INSERT INTO profiles VALUES ('master',7,1,0,'{}','private')");
const give=()=>call('2','trainers/me/pokemon/7/gift','POST',{targetTrainerId:3,slotNumber:2});
assert.equal((await give()).status,200);
assert.equal((await give()).status,404);
assert.equal(sql.prepare('SELECT trainer FROM holders WHERE pokemon=7').get().trainer,3);
assert.equal((await (await call('2','trainers/peers/3/slots')).json()).available.includes(2),false);
sql.exec("UPDATE accounts SET active=0 WHERE id='1'");
assert.equal((await call('2','media/asset/2')).status,403);
console.log('Cloudflare Worker + SQLite OK');
