import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {migrate} from './schema.mjs';
import worker from './worker.ts';
import {hash} from './auth.ts';

// Master private workspace parity with public/api/master_private_workspace.php:
// notes CAS with exact-retry, idempotent rolls by requestId, newest-first
// history capped at 100, per-account isolation. Real worker entry point.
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
for(const id of ['1','2','3']){
  const role=id==='2'?'trainer':'master';
  sql.prepare("INSERT INTO accounts(id,email,google_sub,display_name,platform_role,revision,active) VALUES (?,?,?,?,'standard','1',1)").run(id,id,id,id);
  sql.prepare("INSERT INTO members(campaign,account,role,trainer,revision) VALUES ('master',?,?,?,'1')").run(id,role,id==='2'?id:null);
  sql.prepare("INSERT INTO sessions VALUES (?,?,'1',unixepoch()+500)").run(await hash(id.repeat(64)),id);
  if(id==='2')sql.prepare("INSERT INTO trainers VALUES ('master',?,?,'PG',NULL,NULL,1)").run(id,'PG2');
}

const call=(id,path,method='GET',body,revision='1:1:1')=>worker.fetch(new Request('https://example.test/api/'+path,{method,
  headers:{Authorization:'Bearer '+id.repeat(64),'X-Pokelar-Campaign':'master','X-Pokelar-Context-Revision':revision},
  body:typeof body==='string'?body:body===undefined?undefined:JSON.stringify(body)}),env,{waitUntil(){}});
const json=async response=>response.json();
const rollBody=(over={})=>({requestId:'test-request-id-0001',label:'Prova',mode:'test',base:3,modifier:1,difficulty:4,...over});

// Permissions: anonymous and trainer are rejected everywhere.
assert.equal((await call('','admin/private-workspace')).status,401);
assert.equal((await call('2','admin/private-workspace')).status,403);
assert.equal((await call('2','admin/private-workspace/notes','PUT',{notes:'x',expectedRevision:0})).status,403);
assert.equal((await call('2','admin/private-workspace/roll','POST',rollBody())).status,403);

// A read never creates the row.
const fresh=await json(await call('1','admin/private-workspace'));
assert.deepEqual(fresh,{ok:true,notes:'',revision:0,rolls:[]});
assert.equal(sql.prepare('SELECT count(*) c FROM master_private_workspace').get().c,0);

// Notes validation shares one message, like the PHP contract.
const invalidNotesError='Appunti non validi (massimo 20.000 caratteri).';
for(const bad of [{notes:'x',expectedRevision:0,extra:1},{notes:'a'.repeat(20001),expectedRevision:0},
  {notes:5,expectedRevision:0},{notes:'x',expectedRevision:'0'},{notes:'x',expectedRevision:-1}])
  assert.equal((await json(await call('1','admin/private-workspace/notes','PUT',bad))).error,invalidNotesError,JSON.stringify(bad));

// Notes CAS: write, stale-different 409, stale-identical safe retry, no-op keep.
const conflictError='Appunti modificati in un’altra sessione. Conserva la bozza e ricarica la versione server.';
const n1=await json(await call('1','admin/private-workspace/notes','PUT',{notes:'Appunti iniziali',expectedRevision:0}));
assert.deepEqual(n1,{ok:true,notes:'Appunti iniziali',revision:1});
assert.equal(sql.prepare("SELECT notes,notes_revision FROM master_private_workspace WHERE user_account='1'").get().notes_revision,1);
const stale=await json(await call('1','admin/private-workspace/notes','PUT',{notes:'Altro',expectedRevision:0}));
assert.equal(stale.error,conflictError);
const retry=await json(await call('1','admin/private-workspace/notes','PUT',{notes:'Appunti iniziali',expectedRevision:0}));
assert.deepEqual(retry,{ok:true,notes:'Appunti iniziali',revision:1});
const n2=await json(await call('1','admin/private-workspace/notes','PUT',{notes:'Appunti finali',expectedRevision:1}));
assert.deepEqual(n2,{ok:true,notes:'Appunti finali',revision:2});
const noOp=await json(await call('1','admin/private-workspace/notes','PUT',{notes:'Appunti finali',expectedRevision:2}));
assert.deepEqual(noOp,{ok:true,notes:'Appunti finali',revision:2});
assert.equal(sql.prepare("SELECT notes_revision v FROM master_private_workspace WHERE user_account='1'").get().v,2);

// Roll validation: extra keys get one message, everything else another.
assert.equal((await json(await call('1','admin/private-workspace/roll','POST',rollBody({extra:1})))).error,'Parametri tiro non validi.');
const rangeError='Riserva, modificatore o difficoltà non validi (1–50 dadi finali).';
for(const bad of [{base:0},{base:51},{modifier:50,base:3},{modifier:-50},{base:50,modifier:5},{difficulty:0},{difficulty:51},
  {requestId:'short'},{requestId:'0123456789abc!ef'},{label:'a'.repeat(161)},{mode:'luck'},{base:1.5},{base:'3'}])
  assert.equal((await json(await call('1','admin/private-workspace/roll','POST',rollBody(bad)))).error,rangeError,JSON.stringify(bad));

// Test-mode roll: shape, trimming and outcome consistency.
const r1=await json(await call('1','admin/private-workspace/roll','POST',rollBody({label:' Prova '})));
assert.equal(r1.ok,true);
{
  const roll=r1.roll;
  assert.equal(roll.label,'Prova');
  assert.equal(roll.pool,4);
  assert.equal(roll.dice.length,4);
  assert.ok(roll.dice.every(d=>Number.isInteger(d)&&d>=1&&d<=6));
  assert.equal(roll.successes,roll.dice.filter(d=>d>=4).length);
  assert.equal(roll.outcome,roll.successes>=4?'success':(roll.successes===0&&roll.dice.includes(1)?'critical_failure':'failure'));
  assert.match(roll.createdAt,/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+00:00$/);
  assert.equal(r1.rolls.length,1);
  assert.deepEqual(r1.rolls[0],roll);
}

// Idempotent replay by requestId; reuse with other parameters is refused.
const replay=await json(await call('1','admin/private-workspace/roll','POST',rollBody({label:'Prova'})));
assert.equal(replay.ok,true);
assert.deepEqual(replay.roll,r1.roll);
assert.equal(replay.rolls.length,1);
const reuse=await json(await call('1','admin/private-workspace/roll','POST',rollBody({base:2})));
assert.equal(reuse.error,'Identificativo tiro già usato per altri parametri.');

// Chance and damage modes; a blank label falls back to 'Tiro libero'.
const chance=await json(await call('1','admin/private-workspace/roll','POST',rollBody({requestId:'chance-request-id-001',label:'  ',mode:'chance',base:2,modifier:0,difficulty:1})));
{
  const roll=chance.roll;
  assert.equal(roll.label,'Tiro libero');
  assert.equal(roll.chanceTriggered,roll.dice.includes(6));
  assert.equal(roll.outcome,roll.dice.includes(6)?'triggered':'not_triggered');
}
const damage=await json(await call('1','admin/private-workspace/roll','POST',rollBody({requestId:'damage-request-id-001',label:'Danno',mode:'damage',base:6,modifier:0,difficulty:1})));
assert.equal(damage.roll.outcome,'raw_successes');

// History: newest first, capped at 100 with the oldest evicted.
const seed=Array.from({length:100},(_,i)=>({requestId:'seedroll'+String(i).padStart(17,'0'),label:'s',mode:'test',
  base:1,modifier:0,difficulty:1,pool:1,dice:[1],successes:0,chanceTriggered:false,outcome:'failure',createdAt:'2026-01-01T00:00:00+00:00'}));
sql.prepare('UPDATE master_private_workspace SET rolls_json=? WHERE user_account=?').run(JSON.stringify(seed),'1');
const capped=await json(await call('1','admin/private-workspace/roll','POST',rollBody({requestId:'cap-request-id-000001',label:'Cap',base:1,modifier:0,difficulty:1})));
assert.equal(capped.rolls.length,100);
assert.equal(capped.rolls[0].requestId,'cap-request-id-000001');
assert.equal(capped.rolls[99].requestId,seed[98].requestId);

// Workspaces are per account: master 3 never sees master 1's notes or rolls.
const iso=await json(await call('3','admin/private-workspace'));
assert.deepEqual(iso,{ok:true,notes:'',revision:0,rolls:[]});
await call('3','admin/private-workspace/notes','PUT',{notes:'Bozza master 3',expectedRevision:0});

// A non-list history is refused instead of breaking the route.
sql.prepare('UPDATE master_private_workspace SET rolls_json=? WHERE user_account=?').run('{"not":"a list"}','3');
assert.equal((await json(await call('3','admin/private-workspace'))).error,'Storico privato da verificare.');
sql.prepare("UPDATE master_private_workspace SET rolls_json='[]' WHERE user_account='3'");

const back=await json(await call('1','admin/private-workspace'));
assert.equal(back.notes,'Appunti finali');
assert.equal(back.revision,2);

// Archived campaign: reads stay available (master_read), writes are refused.
sql.exec("UPDATE campaigns SET status='archived' WHERE id='master'");
assert.equal((await call('1','admin/private-workspace')).status,200);
assert.equal((await call('1','admin/private-workspace/notes','PUT',{notes:'x',expectedRevision:2})).status,403);
assert.equal((await call('1','admin/private-workspace/roll','POST',rollBody({requestId:'archived-roll-id-0001'}))).status,403);
sql.exec("UPDATE campaigns SET status='active' WHERE id='master'");
assert.equal((await call('1','admin/private-workspace/notes','PUT',{notes:'Appunti finali',expectedRevision:2})).status,200);