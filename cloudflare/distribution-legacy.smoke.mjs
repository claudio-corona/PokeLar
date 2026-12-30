import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {migrate} from './schema.mjs';
import worker from './worker.ts';
import {hash} from './auth.ts';

// Legacy distribution reconciliation (bind/associate) parity with
// public/api/campaign_distribution.php:52-126 and distribution_store.php:185-211,
// through the real worker entry point (auth + membership middleware included).
// Synthetic isolated fixtures, campaign 'master'.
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
for(const id of ['1','2']){
  sql.prepare("INSERT INTO accounts(id,email,google_sub,display_name,platform_role,revision,active) VALUES (?,?,?,?,'standard','1',1)").run(id,id,id,id);
  sql.prepare("INSERT INTO members(campaign,account,role,trainer,revision) VALUES ('master',?,?,?,'1')").run(id,id==='1'?'master':'trainer',id==='1'?null:id);
  sql.prepare("INSERT INTO sessions VALUES (?,?,'1',unixepoch()+500)").run(await hash(id.repeat(64)),id);
}
sql.exec("INSERT INTO scene_master_state VALUES ('master','{\"revision\":0}')");
sql.exec("INSERT INTO scene_loot_catalog (item,name,category) VALUES (91,'Ricambio standard',NULL)");
sql.exec("INSERT INTO scene_loot_catalog (item,name,category) VALUES (92,'Altro ricambio',NULL)");
const entity=(id,category,poi)=>JSON.stringify({id,category,revision:0,config:{},initialState:{},model_id:0,poi_id:poi,state:{integrity:'intact',power:'on',access:'free'}});
for(const [id,category,poi] of [[9001,'distribution',40],[9002,'terminal',40],[9003,'distribution',null],[9004,'distribution',40]])
  sql.prepare("INSERT INTO scene_entity_instances VALUES ('master',?,?)").run(id,entity(id,category,poi));
// Frozen import records: {legacy,fingerprint,issues,association} as written by history.php.
const legacyEntry=(id,item,stock,price,limit,avail,issues)=>JSON.stringify({legacy:{id,item_id:item,item_name:'Legacy '+id,stock_qty:stock,price,max_limit_per_trainer:limit,is_available:avail},fingerprint:'fp'+id,issues,association:null});
sql.exec("INSERT INTO legacy_distribution_sources VALUES ('master','warehouse',3)");
sql.prepare("INSERT INTO legacy_distribution_rows VALUES ('master','warehouse',11,?)").run(legacyEntry(11,91,5,'100',2,1,['confirm_price','duplicate_item']));
sql.prepare("INSERT INTO legacy_distribution_rows VALUES ('master','warehouse',12,?)").run(legacyEntry(12,null,null,null,null,0,['item_reconcile','confirm_unlimited']));
sql.prepare("INSERT INTO legacy_distribution_rows VALUES ('master','warehouse',13,?)").run(legacyEntry(13,91,3,'50',1,1,['confirm_price','duplicate_item']));

const call=(id,path,method='GET',body)=>worker.fetch(new Request('https://example.test/api/'+path,{method,
  headers:{Authorization:'Bearer '+id.repeat(64),'X-Pokelar-Campaign':'master','X-Pokelar-Context-Revision':'1:1:1'},
  body:body===undefined?undefined:JSON.stringify(body)}),env,{waitUntil(){}});
const admin=body=>call('1','admin/distribution','POST',body);
const json=async r=>r.json();
const stationRevision=id=>sql.prepare("SELECT revision FROM scene_distribution_stations WHERE campaign='master' AND entity_id=?").get(id).revision;

// (1) bind/associate are master-only actions.
{
  const r=await call('2','admin/distribution','POST',{action:'bind',stationId:9001,source:'warehouse',expectedRevision:0});
  assert.equal(r.status,403);
  assert.equal((await json(r)).code,'MASTER_ONLY');
}

// (2) preflight: frozen import entries pass through, association null before any bind.
{
  const b=await json(await admin({action:'preflight'}));
  const w=b.sources.warehouse;
  assert.equal(w.historyCount,3);
  assert.equal(w.rows.length,3);
  assert.equal(w.rows[0].legacy.id,11);
  assert.deepEqual(w.rows[0].issues,['confirm_price','duplicate_item']);
  assert.deepEqual(w.rows[1].issues,['item_reconcile','confirm_unlimited']);
  assert.equal(w.rows[0].association,null);
}

// (3) bind validation: source, entity, placement, revision CAS.
{
  const r=await admin({action:'bind',stationId:9001,source:'bogus',expectedRevision:0});
  assert.equal(r.status,400);
  const b=await json(r);
  assert.equal(b.code,'DISTRIBUTION_SOURCE_INVALID');
  assert.equal(b.error,'Origine non valida.');
  const unknown=await admin({action:'bind',stationId:9999,source:'warehouse',expectedRevision:0});
  assert.equal(unknown.status,404);
  assert.equal((await json(unknown)).error,'Risorsa non disponibile.');
  for(const id of [9002,9003]){
    const r2=await admin({action:'bind',stationId:id,source:'warehouse',expectedRevision:0});
    assert.equal(r2.status,409);
    assert.equal((await json(r2)).error,'Distribuzione non collocata.');
  }
  const stale=await admin({action:'bind',stationId:9001,source:'warehouse',expectedRevision:5});
  assert.equal(stale.status,409);
  const b2=await json(stale);
  assert.equal(b2.code,'ENTITY_CHANGED');
  assert.equal(b2.error,'Entità modificata. Aggiorna i dati.');
}

// (4) bind: station with all operations disabled, duplicate idempotence, source exclusivity.
{
  assert.deepEqual(await json(await admin({action:'bind',stationId:9001,source:'warehouse',expectedRevision:0})),{ok:true});
  const station=sql.prepare("SELECT * FROM scene_distribution_stations WHERE campaign='master' AND entity_id=9001").get();
  assert.equal(station.legacy_source,'warehouse');
  assert.equal(station.revision,0);
  assert.equal(station.accept_unlisted,0);
  assert.deepEqual(JSON.parse(station.operations_json),{withdraw:'disabled',deposit:'disabled',purchase:'disabled',sell:'disabled'});
  assert.deepEqual(await json(await admin({action:'bind',stationId:9001,source:'warehouse',expectedRevision:0})),{ok:true,duplicate:true});
  const taken=await admin({action:'bind',stationId:9004,source:'warehouse',expectedRevision:0});
  assert.equal(taken.status,409);
  assert.equal((await json(taken)).error,'Origine già associata.');
  const mensa=await admin({action:'bind',stationId:9001,source:'mensa',expectedRevision:0});
  assert.equal(mensa.status,409);
  assert.equal((await json(mensa)).error,'Origine già associata.');
}

// (5) associate request validation: exact keys, types, prices.
const associate=(over={})=>({action:'associate',stationId:9001,legacyId:11,fingerprint:'fp11',itemId:91,buyPrice:100,sellPrice:null,confirmUnlimited:false,...over});
{
  const extra=await admin({...associate(),extra:1});
  assert.equal(extra.status,400);
  assert.equal((await json(extra)).error,'Riconciliazione non valida.');
  const missing=await admin({action:'associate',stationId:9001,legacyId:11,itemId:91,buyPrice:100,sellPrice:null,confirmUnlimited:false});
  assert.equal(missing.status,400);
  const wrongType=await admin({...associate(),legacyId:'11'});
  assert.equal(wrongType.status,400);
  const negative=await admin({...associate(),buyPrice:-1});
  assert.equal(negative.status,400);
  assert.equal((await json(negative)).error,'Prezzo non valido.');
  const stringPrice=await admin({...associate(),sellPrice:'150'});
  assert.equal(stringPrice.status,400);
}

// (6) associate gates: bound station, known legacy row, current fingerprint.
{
  const unbound=await admin({...associate(),stationId:9004});
  assert.equal(unbound.status,409);
  assert.equal((await json(unbound)).error,'Origine non associata.');
  const missing=await admin({...associate(),legacyId:99});
  assert.equal(missing.status,404);
  assert.equal((await json(missing)).error,'Riga non disponibile.');
  const stale=await admin({...associate(),fingerprint:'fpXX'});
  assert.equal(stale.status,409);
  assert.equal((await json(stale)).error,'Scorte legacy cambiate: riconcilia nuovamente.');
}

// (7) PHP contract order (campaign_distribution.php:105-108): fingerprint → unlimited-stock
// confirmation → catalog access → LegacyNormalize technical keys.
{
  const unlimited=await admin({...associate(),legacyId:12,fingerprint:'fp12',itemId:91});
  assert.equal(unlimited.status,409);
  const b=await json(unlimited);
  assert.equal(b.code,'CONFIRM_UNLIMITED_STOCK');
  assert.equal(b.error,'Conferma scorta illimitata.');
  const warehouseNull=await admin({...associate(),legacyId:12,fingerprint:'fp12',itemId:91,confirmUnlimited:true});
  assert.equal(warehouseNull.status,409);
  assert.equal((await json(warehouseNull)).error,'stock_reconcile');
  const unknownItem=await admin({...associate(),itemId:999});
  assert.equal(unknownItem.status,404);
  assert.equal((await json(unknownItem)).error,'Articolo non disponibile.');
  const mismatch=await admin({...associate(),itemId:92});
  assert.equal(mismatch.status,409);
  assert.equal((await json(mismatch)).error,'item_reconcile');
}

// (8) happy associate: snapshot row without a second balance, station revision bumps once,
// exact repeat is a duplicate and leaves the station untouched.
let stockId;
{
  const b=await json(await admin({...associate(),sellPrice:150}));
  assert.equal(b.ok,true);
  stockId=b.id;
  const row=sql.prepare("SELECT * FROM scene_distribution_stock WHERE campaign='master' AND id=?").get(stockId);
  assert.equal(row.legacy_source,'warehouse');
  assert.equal(row.legacy_id,11);
  assert.equal(row.legacy_fingerprint,'fp11');
  assert.equal(row.stock_qty,null);
  assert.equal(row.available,1);
  assert.equal(row.buy_price,100);
  assert.equal(row.sell_price,150);
  assert.equal(row.delivery,'bag');
  assert.equal(JSON.parse(row.legacy_snapshot_json).stock_qty,5);
  assert.equal(stationRevision(9001),1);
  const again=await json(await admin({...associate(),sellPrice:150}));
  assert.equal(again.duplicate,true);
  assert.equal(again.id,stockId);
  assert.equal(stationRevision(9001),1);
}

// (9) preflight association is live state on top of the frozen record.
{
  const b=await json(await admin({action:'preflight'}));
  const a=b.sources.warehouse.rows[0].association;
  assert.equal(a.id,stockId);
  assert.equal(a.entityId,9001);
  assert.equal(a.stale,false);
  assert.equal(a.previousFingerprint,'fp11');
  assert.equal(b.sources.warehouse.rows[1].association,null);
}

// (10) source change: stale association, then explicit re-reconciliation refreshes the snapshot.
{
  const changed=JSON.parse(legacyEntry(11,91,7,'100',2,1,['confirm_price','duplicate_item']));
  changed.fingerprint='fp11b';
  sql.prepare("UPDATE legacy_distribution_rows SET record=? WHERE campaign='master' AND source='warehouse' AND id=11").run(JSON.stringify(changed));
  const b=await json(await admin({action:'preflight'}));
  const a=b.sources.warehouse.rows[0].association;
  assert.equal(a.stale,true);
  assert.equal(a.previousFingerprint,'fp11');
  const re=await json(await admin({...associate(),fingerprint:'fp11b',previousFingerprint:'fp11',sellPrice:150}));
  assert.equal(re.ok,true);
  assert.equal(re.id,stockId);
  assert.equal(re.duplicate,undefined);
  const row=sql.prepare("SELECT * FROM scene_distribution_stock WHERE campaign='master' AND id=?").get(stockId);
  assert.equal(row.legacy_fingerprint,'fp11b');
  assert.equal(JSON.parse(row.legacy_snapshot_json).stock_qty,7);
  assert.equal(stationRevision(9001),2);
}

// (11) different origin on the same item: explicit conflict, no silent overwrite.
{
  const r=await admin({...associate(),legacyId:13,fingerprint:'fp13',buyPrice:50});
  assert.equal(r.status,409);
  const b=await json(r);
  assert.equal(b.code,'RECONCILIATION_CONFLICT');
  assert.equal(b.error,'Conflitto origine/articolo: riconciliazione esplicita necessaria.');
}

// (12) legacy stations stay read-only for admin writes; inspect still answers.
{
  const r=await admin({action:'add_row',stationId:9001,itemId:92,stock:1,buyPrice:null,sellPrice:null,delivery:'bag'});
  assert.equal(r.status,409);
  const b=await json(r);
  assert.equal(b.code,'LEGACY_DISTRIBUTION_READ_ONLY');
  assert.equal(b.error,'Migrazione legacy non completata.');
  const inspect=await json(await admin({action:'inspect',stationId:9001}));
  assert.equal(inspect.legacySource,'warehouse');
  assert.equal(inspect.rows.length,1);
  assert.equal(inspect.rows[0].legacy_id,11);
  assert.deepEqual(inspect.legacyHistory,[]);
}

// (13) player path excludes legacy stations (stationContext filters legacy_source IS NULL).
{
  const catalog=await call('2','distribution','POST',{stationId:9001,action:'catalog'});
  assert.equal(catalog.status,404);
  assert.equal((await json(catalog)).code,'DISTRIBUTION_NOT_FOUND');
  const submit=await call('2','distribution','POST',{stationId:9001,action:'submit',operation:'withdraw',rowId:stockId,delivery:'bag',quantity:1,expectedUnitPrice:0,requestKey:'req_legacy_00001'});
  assert.equal(submit.status,404);
}

// (14) bind/associate write no audit and no history (PHP parity: reconciliation is not audited).
{
  assert.equal(sql.prepare("SELECT COUNT(*) n FROM audit WHERE campaign='master' AND action LIKE 'distribution.%'").get().n,0);
  assert.equal(sql.prepare("SELECT COUNT(*) n FROM scene_distribution_history WHERE campaign='master'").get().n,0);
}

// (15) storage-layer guarantees: unique origin indexes and the legacy delete guard.
{
  assert.throws(()=>sql.prepare("INSERT INTO scene_distribution_stock(id,campaign,entity_id,item_id,legacy_source,legacy_id,legacy_snapshot_json,legacy_fingerprint,available,buy_price,sell_price,delivery) VALUES (50,'master',9004,92,'warehouse',11,'{}','fpX',1,1,1,'bag')").run(),/UNIQUE/i);
  assert.throws(()=>sql.prepare("INSERT INTO scene_distribution_stations(campaign,entity_id,legacy_source,operations_json,accept_unlisted) VALUES ('master',9004,'warehouse','{}',0)").run(),/UNIQUE/i);
  assert.throws(()=>sql.prepare("DELETE FROM scene_entity_instances WHERE campaign='master' AND entity=9001").run(),/legacy_distribution_read_only/i);
}

console.log('distribution-legacy: OK');