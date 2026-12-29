import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {migrate} from './schema.mjs';
import worker from './worker.ts';
import {hash} from './auth.ts';

// Admin inventory PATCH/DELETE parity with the campaign scope of
// public/api/admin_routes.php: quantityDelta path, ledger validation with the
// exact Italian messages, assigned-item guards, section normalization, CAS on
// the bag token and audit receipts. Real worker entry point.
const sql=new DatabaseSync(':memory:');
migrate(sql);
const DB={
  prepare(text){
    const query=sql.prepare(text);
    let params=[];
    return {
      bind(...args){params=args;return this;},
      run(){const result=query.run(...params);return {...result,meta:{changes:result.changes}};},
      first(column){const row=query.get(...params);return (column?row?.[column]:row)??null;},
      all(){return {results:query.all(...params),meta:{changes:sql.prepare("SELECT changes() n").get().n}};}
    };
  },
  batch(items){
    sql.exec('SAVEPOINT d1_batch');
    try{const results=items.map(x=>x.all());sql.exec('RELEASE d1_batch');return results;}
    catch(e){sql.exec('ROLLBACK TO d1_batch; RELEASE d1_batch');throw e;}
  }
};
const env={DB,MEDIA:{get:key=>({body:key,size:key.length})},ROOMS:{idFromName:v=>v,get:id=>({fetch:async()=>{}})}};

sql.exec("INSERT INTO campaigns VALUES ('master','Demo','active','1')");
sql.exec("INSERT INTO campaigns VALUES ('other','Other','active','1')");
for(const id of ['1','2','3']){
  const role=id==='2'?'trainer':'master';
  sql.prepare("INSERT INTO accounts(id,email,google_sub,display_name,platform_role,revision,active) VALUES (?,?,?,?,'standard','1',1)").run(id,id,id,id);
  sql.prepare("INSERT INTO members(campaign,account,role,trainer,revision) VALUES ('master',?,?,?,'1')").run(id,role,id==='2'?id:null);
  sql.prepare("INSERT INTO sessions VALUES (?,?,'1',unixepoch()+500)").run(await hash(id.repeat(64)),id);
  if(id==='2')sql.prepare("INSERT INTO trainers VALUES ('master',?,?,'PG',NULL,NULL,1)").run(id,'PG2');
}
sql.exec("INSERT INTO members(campaign,account,role,trainer,revision) VALUES ('other','3','master',NULL,'1')");

// Trainer 5 owns the bag under test; trainer 14 stays untouched to prove
// campaign-scoped lookups never cross bags.
const owner=5;
sql.prepare("INSERT INTO trainers VALUES ('master',?,?,'PG',NULL,NULL,1)").run(owner,'PG5');
const state={trainer:{hpCurrent:10,hpMax:10,willCurrent:5,willMax:5,hungerPercent:100,publicNotes:null,porygonInsideIds:[]},modules:[],pokemon:[]};
sql.prepare('INSERT INTO roster VALUES (?,?,0,?)').run('master',owner,JSON.stringify(state));
sql.exec("INSERT INTO imports(name) VALUES ('trainerSheets')");
sql.prepare('INSERT INTO trainer_sheets VALUES (?,?,?,?,?)').run('master',owner,
  JSON.stringify({id:owner,name:'PG5'}),
  JSON.stringify({trainerId:owner,trainerStatus:{},members:[],pokelarConfig:{installedSlots:[]}}),null);
const items=[
  {dbId:11,id:'db-inv-11',itemId:7,quantity:3,section:'BORSA',slotIndex:1,cellLocation:'DB #1',availableQuantity:3,equippedTo:[],isStackable:true,name:'Pozione',units:[],usedCount:0,maxUses:null},
  {dbId:12,id:'db-inv-12',itemId:8,quantity:1,section:'TASCA',slotIndex:1,cellLocation:'DB #1',availableQuantity:1,equippedTo:[],isStackable:false,name:'Lucarite',units:[],usedCount:0,maxUses:null},
  {dbId:13,id:'db-inv-13',itemId:9,quantity:2,section:'HEALING',slotIndex:1,cellLocation:'DB #1',availableQuantity:1,equippedTo:[{pokemonId:1,name:'Demo'}],isStackable:true,name:'Elisir',units:[],usedCount:0,maxUses:null},
  {dbId:14,id:'db-inv-14',itemId:10,quantity:2,section:'BORSA',slotIndex:2,cellLocation:'DB #2',availableQuantity:2,equippedTo:[],isStackable:true,name:'Attacco X',units:[],usedCount:0,maxUses:5},
  {dbId:15,id:'db-inv-15',itemId:11,quantity:2,section:'BORSA',slotIndex:3,cellLocation:'DB #3',availableQuantity:1,equippedTo:[],isStackable:true,name:'Cura',units:[],usedCount:0,maxUses:null},
  {dbId:16,id:'db-inv-16',itemId:20,quantity:1,section:'BORSA',slotIndex:4,cellLocation:'DB #4',availableQuantity:1,equippedTo:[],isStackable:true,name:'Vecchio',units:[],usedCount:0,maxUses:null}
];
const token=await hash(JSON.stringify([owner,items]));
sql.prepare('INSERT INTO bags VALUES (?,?,?,?)').run('master',owner,token,JSON.stringify(items));
sql.prepare('INSERT INTO reservations VALUES (?,?,?,?)').run('master',owner,15,1);

const call=(id,path,method='PATCH',body,revision='1:1:1',campaign='master')=>worker.fetch(new Request('https://example.test/api/'+path,{method,
  headers:{Authorization:'Bearer '+id.repeat(64),'X-Pokelar-Campaign':campaign,'X-Pokelar-Context-Revision':revision},
  body:typeof body==='string'?body:body===undefined?undefined:JSON.stringify(body)}),env,{waitUntil(){}});
const json=async response=>response.json();
const bagRow=()=>sql.prepare("SELECT items,token FROM bags WHERE campaign='master' AND trainer=5").get();
const itemOf=(dbId)=>JSON.parse(bagRow().items).find(i=>i.dbId===dbId);
const lockedError='Quantità non modificabile per questo strumento.';
const ledgerError='Registro dosi non valido.';
const assignedError='Rimuovi prima gli strumenti assegnati.';
const freeError='Quantità libera insufficiente: gli esemplari assegnati ai Pokémon restano equipaggiati.';

// Permissions: anonymous and trainer are refused; foreign campaigns see 404.
assert.equal((await call('','admin/inventory/11','PATCH',{quantityDelta:1})).status,401);
const forbidden=await call('2','admin/inventory/11','PATCH',{quantityDelta:1});
assert.equal(forbidden.status,403);
assert.equal((await json(forbidden)).code,'MASTER_REQUIRED');
const foreign=await call('3','admin/inventory/11','PATCH',{quantityDelta:1},'1:1:1','other');
assert.equal(foreign.status,404);
assert.equal((await json(foreign)).error,'Oggetto inventario non trovato.');

// Unknown ids: both methods answer with the PHP not-found message.
for(const method of ['PATCH','DELETE']){
  const missing=await call('1','admin/inventory/999',method);
  assert.equal(missing.status,404);
  assert.equal((await json(missing)).error,'Oggetto inventario non trovato.');
}

// Method and payload handling mirrors pocar_read_json_body.
assert.equal((await call('1','admin/inventory/11','GET')).status,405);
for(const raw of ['{bad','5','null','"x"']){
  const bad=await call('1','admin/inventory/11','PATCH',raw);
  assert.equal(bad.status,400,raw);
  const data=await json(bad);
  assert.equal(data.code,'INVALID_JSON');
  assert.equal(data.error,'Payload JSON non valido.');
}
// An array body passes PHP's is_array check and behaves like an empty object.
assert.equal((await call('1','admin/inventory/11','PATCH','[]')).status,200);
assert.equal(bagRow().token,token);
const empty=await json(await call('1','admin/inventory/11','PATCH'));
assert.equal(empty.ok,true);
assert.equal(empty.trainer.teamVersion,0);
assert.ok(Array.isArray(empty.trainer.borsaItems));
assert.equal(empty.trainer.borsaItems.find(i=>i.dbId===11).quantity,3);
assert.equal(empty.trainer.inventorySnapshotToken,token);

// Quantity delta path.
for(const delta of [0,2,-2,'1',1.5]){
  const bad=await call('1','admin/inventory/11','PATCH',{quantityDelta:delta});
  assert.equal(bad.status,400,String(delta));
  assert.equal((await json(bad)).error,'Variazione di quantità non valida.');
}
assert.equal((await call('1','admin/inventory/11','PATCH',{quantityDelta:1})).status,200);
assert.equal(itemOf(11).quantity,4);
assert.equal(itemOf(11).availableQuantity,4);
{
  const after=bagRow();
  assert.notEqual(after.token,token);
  assert.equal(after.token,await hash(JSON.stringify([owner,JSON.parse(after.items)])));
}
assert.ok(sql.prepare("SELECT 1 FROM audit WHERE campaign='master' AND account='1' AND action='update_inventory'").get());
assert.equal((await call('1','admin/inventory/11','PATCH',{quantityDelta:-1})).status,200);
assert.equal(itemOf(11).quantity,3);

// Delta guards: non-stackable, max-uses items and insufficient free quantity
// (equipped and reserved quantities both count as assigned).
assert.equal((await json(await call('1','admin/inventory/12','PATCH',{quantityDelta:1}))).error,lockedError);
assert.equal((await json(await call('1','admin/inventory/12','PATCH',{quantityDelta:-1}))).error,lockedError);
assert.equal((await json(await call('1','admin/inventory/14','PATCH',{quantityDelta:1}))).error,lockedError);
assert.equal((await call('1','admin/inventory/13','PATCH',{quantityDelta:-1})).status,200);
assert.equal(itemOf(13).quantity,1);
assert.equal(itemOf(13).availableQuantity,0);
assert.equal((await json(await call('1','admin/inventory/13','PATCH',{quantityDelta:-1}))).error,freeError);
assert.equal((await call('1','admin/inventory/15','PATCH',{quantityDelta:-1})).status,200);
assert.equal((await json(await call('1','admin/inventory/15','PATCH',{quantityDelta:-1}))).error,freeError);

// Full-field path: assigned items refuse ledger fields but keep section edits.
assert.equal((await json(await call('1','admin/inventory/13','PATCH',{quantity:5}))).error,assignedError);
assert.equal((await json(await call('1','admin/inventory/13','PATCH',{name:'Altro'}))).error,assignedError);
assert.equal((await call('1','admin/inventory/13','PATCH',{section:'tasca'})).status,200);
assert.equal(itemOf(13).section,'TASCA');
assert.equal((await call('1','admin/inventory/13','PATCH',{section:'ARENA'})).status,200);
assert.equal(itemOf(13).section,'TASCA');
assert.equal((await call('1','admin/inventory/13','PATCH',{section:123})).status,200);
assert.equal(itemOf(13).section,'TASCA');

// Ledger validation keeps the PHP messages, including the max-uses null rule.
assert.equal((await json(await call('1','admin/inventory/12','PATCH',{quantity:0,usedCount:2}))).error,ledgerError);
assert.equal((await json(await call('1','admin/inventory/12','PATCH',{maxUses:null,usedCount:1}))).error,ledgerError);
assert.equal((await json(await call('1','admin/inventory/12','PATCH',{quantity:3,units:[{unitIndex:1,usedCount:0,maxUses:2}]}))).error,ledgerError);
assert.equal((await json(await call('1','admin/inventory/12','PATCH',{quantity:1,usedCount:0,units:[{unitIndex:2,usedCount:0,maxUses:5}]}))).error,ledgerError);
assert.equal((await json(await call('1','admin/inventory/12','PATCH',{quantity:1,usedCount:0,units:[{unitIndex:1,usedCount:0,maxUses:5}]}))).error,ledgerError);
assert.equal((await json(await call('1','admin/inventory/12','PATCH',{quantity:3,usedCount:0,maxUses:2,units:[{unitIndex:1,usedCount:0,maxUses:2}]}))).error,'Numero esemplari e dosi incoerente.');
assert.equal((await json(await call('1','admin/inventory/12','PATCH',{quantity:1,usedCount:1,maxUses:2,units:[{unitIndex:1,usedCount:0,maxUses:2}]}))).error,'Totale dosi incoerente.');
assert.equal((await json(await call('1','admin/inventory/12','PATCH',{quantity:2}))).error,'Strumento non impilabile.');

// Accepted full-field edits on the unassigned, stackable item 16.
const full=await json(await call('1','admin/inventory/16','PATCH',{quantity:5,name:'  Nuovo  ',section:'tasca',category:'Cura',description:'Descrizione'}));
assert.equal(full.ok,true);
assert.equal(itemOf(16).quantity,5);
assert.equal(itemOf(16).name,'Nuovo');
assert.equal(itemOf(16).section,'TASCA');
assert.equal(itemOf(16).category,'Cura');
assert.equal(itemOf(16).description,'Descrizione');
assert.equal(itemOf(16).availableQuantity,5);
assert.equal((await call('1','admin/inventory/16','PATCH',{maxUses:3})).status,200);
assert.equal(itemOf(16).maxUses,3);
assert.equal((await call('1','admin/inventory/16','PATCH',{quantity:2,usedCount:1,maxUses:3,units:[{unitIndex:1,usedCount:1,maxUses:3},{unitIndex:2,usedCount:0,maxUses:3}]})).status,200);
assert.deepEqual(itemOf(16).units,[{unitIndex:1,usedCount:1,maxUses:3},{unitIndex:2,usedCount:0,maxUses:3}]);
assert.equal(itemOf(16).usedCount,1);
assert.equal((await json(await call('1','admin/inventory/16','PATCH',{quantityDelta:1}))).error,lockedError);
assert.equal((await call('1','admin/inventory/16','PATCH',{maxUses:null,usedCount:0,units:[]})).status,200);
assert.equal(itemOf(16).maxUses,null);
assert.deepEqual(itemOf(16).units,[]);

// DELETE: assigned items are protected, unassigned ones disappear and are
// audited; a second DELETE answers 404.
const deleteError='Rimuovi l’assegnazione prima di eliminare lo strumento.';
assert.equal((await json(await call('1','admin/inventory/13','DELETE'))).error,deleteError);
assert.equal((await json(await call('1','admin/inventory/15','DELETE'))).error,deleteError);
const deleted=await json(await call('1','admin/inventory/12','DELETE'));
assert.equal(deleted.ok,true);
assert.ok(!deleted.trainer.borsaItems.find(i=>i.dbId===12));
assert.ok(!itemOf(12));
assert.ok(sql.prepare("SELECT 1 FROM audit WHERE campaign='master' AND account='1' AND action='delete_inventory'").get());
const again=await call('1','admin/inventory/12','DELETE');
assert.equal(again.status,404);
assert.equal((await json(again)).error,'Oggetto inventario non trovato.');

// Archived campaign: writes are refused by the membership middleware.
sql.exec("UPDATE campaigns SET status='archived' WHERE id='master'");
const archived=await call('1','admin/inventory/11','PATCH',{quantityDelta:1});
assert.equal(archived.status,403);
assert.equal((await json(archived)).code,'CAMPAIGN_ARCHIVED');
sql.exec("UPDATE campaigns SET status='active' WHERE id='master'");
assert.equal((await call('1','admin/inventory/11','PATCH',{quantityDelta:1})).status,200);