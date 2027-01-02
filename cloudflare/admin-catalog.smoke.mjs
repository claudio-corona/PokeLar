import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {migrate} from './schema.mjs';
import worker from './worker.ts';
import {hash} from './auth.ts';

// Master catalog CRUD parity with the main PHP admin routes: every route goes
// through the real worker entry point (auth + membership middleware included).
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
  if(id!=='1')sql.prepare("INSERT INTO trainers VALUES ('master',?,?,'PG',NULL,NULL,1)").run(id,'PG'+id);
}
// Battle catalogue moves used by the learnset pipeline (name_it/name_en/slug).
sql.exec(`INSERT INTO battle_move_catalog(id,record) VALUES
  (101,'{"id":101,"slug":"bruciatura","name_it":"Bruciatura","name_en":"Ember"}'),
  (102,'{"id":102,"slug":"pistola-acqua","name_it":"Pistola Acqua","name_en":"Water Gun"}')`);
// Imported natures carry no name_en and the pool holds their own name: the first
// edit must not false-409 on it. A second known record exercises the update path.
sql.exec(`INSERT INTO catalog_metadata(kind,id,record) VALUES ('natures',1,'{"name":"Serena","temperament":"Calma","description":"Descrizione serena."}');
  INSERT INTO catalog_metadata(kind,id,record) VALUES ('natures',2,'{"name":"Gentile","name_en":"Gentle","temperament":"Calmo","description":"Descrizione gentile."}');
  INSERT INTO pokemon_natures(name) VALUES ('Serena'), ('Gentle')`);
// Imported move-properties carry no property_key either.
sql.exec(`INSERT INTO catalog_metadata(kind,id,record) VALUES ('move-properties',1,'{"name":"Bresa","description":"Può bruciare.","notes":null}')`);

const call=(id,path,method='GET',body,revision='1:1:1')=>worker.fetch(new Request('https://example.test/api/'+path,{method,
  headers:{Authorization:'Bearer '+id.repeat(64),'X-Pokelar-Campaign':'master','X-Pokelar-Context-Revision':revision},
  body:typeof body==='string'?body:body===undefined?undefined:JSON.stringify(body)}),env,{waitUntil(){}});
const json=async response=>response.json();

// Roles and payloads.
assert.equal((await call('','admin/species','POST',{name:'X'})).status,401);
for(const path of ['admin/species','admin/natures','admin/moves','admin/move-properties','admin/abilities','admin/items'])
  assert.equal((await call('2',path,'POST',{name:'X'})).status,403,'trainer must not write '+path);
for(const path of ['admin/species/1','admin/moves/1','admin/move-properties/1','admin/abilities/1','admin/items/1'])
  assert.equal((await call('2',path,'DELETE')).status,403,'trainer must not delete '+path);
const bad=await call('1','admin/species','POST','{bad json');
assert.equal(bad.status,400);
const badBody=await json(bad);
assert.equal(badBody.code,'INVALID_JSON');
assert.equal(badBody.error,'Payload JSON non valido.');

// Species POST.
const noName=await call('1','admin/species','POST',{});
assert.equal(noName.status,400);
assert.equal((await json(noName)).error,'Nome specie obbligatorio.');
const sp=await call('1','admin/species','POST',{name:'Testacea',dexNumber:'#999',gen:9,baseHp:45,
  categoryIt:'Testuggine',pokedexDescriptionIt:'Una tartaruga sintetica.',notes:'Nota',
  learnset:[{moves:['Ember','ember']},'Pistola Acqua']});
assert.equal(sp.status,200);
const spBody=await json(sp);
assert.equal(spBody.ok,true);
assert.equal(spBody.id,1026);
{
  const species=sql.prepare('SELECT * FROM species WHERE id=1026').get();
  assert.equal(species.dex,'#999');assert.equal(species.name,'Testacea');assert.equal(species.base,1);assert.equal(species.gen,9);
  const profile=JSON.parse(sql.prepare('SELECT profile FROM dex_species WHERE species=1026').get().profile);
  assert.equal(profile.name,'Testacea');assert.equal(profile.dexNumber,'#999');assert.equal(profile.formName,null);
  // Dedup by slug: 'Ember' and 'ember' collapse into one entry, 'Pistola Acqua' resolves separately.
  assert.deepEqual(JSON.parse(sql.prepare('SELECT entries FROM species_moves WHERE species=1026').get().entries),[[101,null],[102,null]]);
  const meta=JSON.parse(sql.prepare("SELECT record FROM catalog_metadata WHERE kind='species' AND id=1026").get().record);
  assert.equal(meta.name,'Testacea');assert.equal(meta.category_it,'Testuggine');
  assert.equal(sql.prepare('SELECT custom,stage FROM battle_species WHERE species=1026').get().custom,0);
  assert.equal(sql.prepare('SELECT form_key FROM battle_form_keys WHERE species=1026').get().form_key,'');
  assert.ok(sql.prepare("SELECT 1 FROM audit WHERE action='save_species/1026'").get());
}
const spUpd=await call('1','admin/species','POST',{id:1026,name:'Testacea Alfa',gen:8});
assert.equal((await json(spUpd)).id,1026);
assert.equal(sql.prepare('SELECT name,gen FROM species WHERE id=1026').get().name,'Testacea Alfa');
// Form name drives base=0 and the manual form key; evolution stage lands on battle_species.
const spForm=await call('1','admin/species','POST',{id:1028,name:'Forma Alpha',formName:'Forma Alpha',evolution:{stage:2}});
assert.equal((await json(spForm)).id,1028);
assert.equal(sql.prepare('SELECT form_key FROM battle_form_keys WHERE species=1028').get().form_key,'manual-1028');
assert.equal(sql.prepare('SELECT base FROM species WHERE id=1028').get().base,0);
assert.equal(sql.prepare('SELECT stage FROM battle_species WHERE species=1028').get().stage,2);
// Rank pipeline: first-wins, lower rank replaces, unknown names resolve through name_it/name_en/slug.
const spRank=await call('1','admin/species','POST',{id:1030,name:'Graduale',
  learnset:[{rank:'Asso',moves:['Ember']},{rank:'Dilettante',moves:['Ember']},{rank:'Iniziale',moves:['Water Gun','sconosciuta']}]});
assert.equal((await json(spRank)).id,1030);
assert.deepEqual(JSON.parse(sql.prepare('SELECT entries FROM species_moves WHERE species=1030').get().entries),[[101,1],[102,0]]);

// Natures POST: pool fisso di nature ufficiali — la creazione è rifiutata,
// gli aggiornamenti delle voci esistenti continuano a funzionare.
const n0=await call('1','admin/natures','POST',{});
assert.equal(n0.status,400);
assert.equal((await json(n0)).error,'Inserisci entrambi i nomi della natura (massimo 80 caratteri).');
const n1=await call('1','admin/natures','POST',{name:'Gentile',nameEn:'Gentle'});
assert.equal(n1.status,409);
const n1Body=await json(n1);
assert.equal(n1Body.code,'NATURE_POOL_FIXED');
assert.equal(n1Body.error,'Il catalogo delle nature è un pool fisso: non è possibile creare nuove voci.');
// Imported nature without name_en: record-based check only, pool noise must not 409.
const imp=await call('1','admin/natures','POST',{id:1,name:'Serena',nameEn:'Serene'});
assert.equal(imp.status,200);
assert.equal(JSON.parse(sql.prepare("SELECT record FROM catalog_metadata WHERE kind='natures' AND id=1").get().record).name_en,'Serene');
assert.ok(sql.prepare("SELECT 1 FROM pokemon_natures WHERE name='Serene'").get());
// Unchanged name_en on a known record skips the pool check.
assert.equal((await call('1','admin/natures','POST',{id:2,name:'Gentile',nameEn:'Gentle'})).status,200);
// Rename moves the pool entry over.
const ren=await call('1','admin/natures','POST',{id:2,name:'Gentile Uno',nameEn:'Careful'});
assert.equal((await json(ren)).id,2);
assert.ok(sql.prepare("SELECT 1 FROM pokemon_natures WHERE name='Careful'").get());
assert.equal(sql.prepare("SELECT 1 FROM pokemon_natures WHERE name='Gentle'").get(),undefined);

// Moves POST.
const m0=await call('1','admin/moves','POST',{});
assert.equal(m0.status,400);
assert.equal((await json(m0)).error,'Nome mossa obbligatorio.');
const m1=await call('1','admin/moves','POST',{name:'Fuocobomba',nameEn:'Fire Blast',type:'Fuoco',category:'Speciale',power:'110',accuracy:'85',pp:5,effect:'Può bruciare.'});
assert.equal(m1.status,200);
assert.equal((await json(m1)).dbId,103);
{
  const rec=JSON.parse(sql.prepare('SELECT record FROM battle_move_catalog WHERE id=103').get().record);
  assert.equal(rec.slug,'fuocobomba');assert.equal(rec.name_it,'Fuocobomba');assert.equal(rec.pp,5);
  assert.equal(rec.move_type,'Fuoco');assert.equal(rec.category,'Speciale');assert.equal(rec.is_custom,0);
}
// Slug collision updates the existing row (ODKU parity), it never inserts a twin.
const m2=await call('1','admin/moves','POST',{name:'Fuocobomba!',nameEn:'Fire Blast Due'});
assert.equal(m2.status,200);
assert.equal((await json(m2)).dbId,103);
assert.equal(JSON.parse(sql.prepare('SELECT record FROM battle_move_catalog WHERE id=103').get().record).name_it,'Fuocobomba!');
assert.equal(sql.prepare('SELECT count(*) c FROM battle_move_catalog').get().c,3);
assert.equal((await call('1','admin/moves','POST',{dbId:103,name:'Fuocobomba Tre'})).status,200);
const m4=await call('1','admin/moves','POST',{dbId:9999,name:'Fantasma'});
assert.equal(m4.status,404);
assert.equal((await json(m4)).code,'MOVE_NOT_FOUND');

// Move-properties POST.
const p0=await call('1','admin/move-properties','POST',{});
assert.equal(p0.status,400);
assert.equal((await json(p0)).error,'Etichetta proprietà mossa obbligatoria.');
const p1=await call('1','admin/move-properties','POST',{label:'Colpo Critico',comment:'Può colpire un punto debole.'});
assert.equal(p1.status,200);
{
  const rec=JSON.parse(sql.prepare("SELECT record FROM catalog_metadata WHERE kind='move-properties' AND id=2").get().record);
  assert.equal(rec.property_key,'colpo-critico');assert.equal(rec.description,'Può colpire un punto debole.');
}
// Imported record without property_key: matched by label, updated in place.
const auditBefore=sql.prepare('SELECT count(*) c FROM audit').get().c;
const p2=await call('1','admin/move-properties','POST',{label:'Bresa',comment:'Brucia il bersaglio.'});
assert.equal(p2.status,200);
assert.equal(JSON.parse(sql.prepare("SELECT record FROM catalog_metadata WHERE kind='move-properties' AND id=1").get().record).property_key,'bresa');
assert.equal(sql.prepare("SELECT count(*) c FROM catalog_metadata WHERE kind='move-properties'").get().c,2);
assert.equal(sql.prepare('SELECT count(*) c FROM audit').get().c,auditBefore+1);
assert.ok(sql.prepare("SELECT 1 FROM audit WHERE action='save_move_property/1'").get());

// Abilities POST.
const a0=await call('1','admin/abilities','POST',{});
assert.equal(a0.status,400);
assert.equal((await json(a0)).error,'Nome abilità obbligatorio.');
const a1=await call('1','admin/abilities','POST',{name:'Sole Interno',nameEn:'Inner Focus',type:'Passiva',description:'Evita l\'ansia.'});
assert.equal(a1.status,200);
assert.equal((await json(a1)).dbId,1);
{
  const rec=JSON.parse(sql.prepare('SELECT record FROM battle_ability_catalog WHERE id=1').get().record);
  assert.equal(rec.slug,'sole-interno');assert.equal(rec.ability_type,'Passiva');assert.equal(rec.is_custom,0);
}
const a2=await call('1','admin/abilities','POST',{name:'Sole Interno!',nameEn:'Inner Focus Due'});
assert.equal((await json(a2)).dbId,1);
assert.equal(JSON.parse(sql.prepare('SELECT record FROM battle_ability_catalog WHERE id=1').get().record).name_it,'Sole Interno!');

// Items POST.
const i0=await call('1','admin/items','POST',{});
assert.equal(i0.status,400);
assert.equal((await json(i0)).error,'Nome strumento obbligatorio.');
// A medicine keeps the official Pokérole effects: 422 before any write.
const i1=await call('1','admin/items','POST',{name:'Pozione',category:'Cura',useProfile:{target:'pokemon',effects:[{type:'healingUnits',capacity:2}]}});
assert.equal(i1.status,422);
const i1Body=await json(i1);
assert.equal(i1Body.code,'ITEM_MEDICINE_PROFILE_CONFLICT');
assert.equal(i1Body.error,'Questo medicinale usa gli effetti ufficiali Pokérole.');
assert.equal(sql.prepare("SELECT count(*) c FROM catalog_metadata WHERE kind='items'").get().c,0);
assert.equal(sql.prepare('SELECT count(*) c FROM scene_loot_catalog').get().c,0);
const i2=await call('1','admin/items','POST',{name:'Bacche',category:'Dolci',effect:"Recupera un po' di PS.",
  imageUrl:'https://example.test/bacche.png',useProfile:{target:'pokemon',effects:[{type:'healingUnits',capacity:1}]}});
assert.equal(i2.status,200);
assert.equal((await json(i2)).dbId,1);
{
  const rec=JSON.parse(sql.prepare("SELECT record FROM catalog_metadata WHERE kind='items' AND id=1").get().record);
  assert.equal(rec.id,'bacche');assert.equal(rec.name,'Bacche');assert.equal(rec.imageUrl,'https://example.test/bacche.png');
  assert.deepEqual(rec.useProfile,{target:'pokemon',effects:[{type:'healingUnits',capacity:1}]});
  const loot=sql.prepare('SELECT * FROM scene_loot_catalog WHERE item=1').get();
  assert.equal(loot.name,'Bacche');
  const model=JSON.parse(loot.inventory);
  assert.equal(model.useAction,'Mangia');assert.equal(model.medicine.capacity,1);
  assert.ok(sql.prepare('SELECT 1 FROM teaching_items WHERE id=1').get());
  assert.ok(sql.prepare("SELECT 1 FROM audit WHERE action='save_item/1'").get());
}
// A custom slug (body.id) names a newly created item.
const i3=await call('1','admin/items','POST',{id:'bacca-speciale',name:'Bacche Speciali',category:'Dolci'});
assert.equal((await json(i3)).dbId,2);
assert.equal(JSON.parse(sql.prepare("SELECT record FROM catalog_metadata WHERE kind='items' AND id=2").get().record).id,'bacca-speciale');
// Same slug again: conflict instead of a silent twin.
const i4=await call('1','admin/items','POST',{name:'Bacche',category:'Dolci'});
assert.equal(i4.status,409);
assert.equal((await json(i4)).code,'ITEM_CONFLICT');
// Edit through dbId: the route injects the stored model revision.
const i5=await call('1','admin/items','POST',{dbId:1,name:'Bacche Rosse',category:'Dolci',effectDefinitions:[{id:'heal',label:'Cura'}]});
assert.equal(i5.status,200);
assert.equal((await json(i5)).dbId,1);
{
  const rec=JSON.parse(sql.prepare("SELECT record FROM catalog_metadata WHERE kind='items' AND id=1").get().record);
  assert.equal(rec.name,'Bacche Rosse');assert.equal(rec.id,'bacche');
  assert.deepEqual(rec.effectDefinitions,[{id:'heal',label:'Cura'}]);
}

// DELETE species cascades children and nulls dex_scans.
sql.exec(`INSERT INTO pokedex(campaign,trainer,species,seen,caught,notes) VALUES ('master','2',1026,1,0,NULL);
  INSERT INTO dex_scans(campaign,trainer,species,name,level) VALUES ('master','2',1026,'Scan',5)`);
const delSp=await call('1','admin/species/1026','DELETE');
assert.equal(delSp.status,200);
assert.equal(sql.prepare('SELECT 1 FROM species WHERE id=1026').get(),undefined);
assert.equal(sql.prepare('SELECT 1 FROM species_moves WHERE species=1026').get(),undefined);
assert.equal(sql.prepare('SELECT 1 FROM pokedex WHERE species=1026').get(),undefined);
assert.equal(sql.prepare("SELECT species FROM dex_scans WHERE name='Scan'").get().species,null);
assert.ok(sql.prepare("SELECT 1 FROM audit WHERE action='delete_species/1026'").get());

// DELETE move strips it from every learnset.
await call('1','admin/species','POST',{id:1027,name:'Idromante',learnset:[{moves:['Water Gun']}]});
assert.deepEqual(JSON.parse(sql.prepare('SELECT entries FROM species_moves WHERE species=1027').get().entries),[[102,null]]);
const delMv=await call('1','admin/moves/102','DELETE');
assert.equal(delMv.status,200);
assert.equal(sql.prepare('SELECT 1 FROM battle_move_catalog WHERE id=102').get(),undefined);
assert.deepEqual(JSON.parse(sql.prepare('SELECT entries FROM species_moves WHERE species=1027').get().entries),[]);
assert.deepEqual(JSON.parse(sql.prepare('SELECT entries FROM species_moves WHERE species=1030').get().entries),[[101,1]]);
assert.ok(sql.prepare("SELECT 1 FROM audit WHERE action='delete_move/102'").get());

// DELETE move-property: parity with main writes no audit row.
const auditBefore2=sql.prepare('SELECT count(*) c FROM audit').get().c;
const delP=await call('1','admin/move-properties/2','DELETE');
assert.equal(delP.status,200);
assert.equal(sql.prepare("SELECT 1 FROM catalog_metadata WHERE kind='move-properties' AND id=2").get(),undefined);
assert.equal(sql.prepare('SELECT count(*) c FROM audit').get().c,auditBefore2);

// DELETE ability.
const delA=await call('1','admin/abilities/1','DELETE');
assert.equal(delA.status,200);
assert.equal(sql.prepare('SELECT 1 FROM battle_ability_catalog WHERE id=1').get(),undefined);
assert.ok(sql.prepare("SELECT 1 FROM audit WHERE action='delete_ability/1'").get());

// DELETE item: refused while referenced, then clean; repeats are harmless.
sql.exec(`INSERT INTO activity_materials(campaign,slug,item) VALUES ('master','mela',1)`);
const delI1=await call('1','admin/items/1','DELETE');
assert.equal(delI1.status,409);
assert.equal((await json(delI1)).code,'ITEM_IN_USE');
sql.exec('DELETE FROM activity_materials');
const delI2=await call('1','admin/items/1','DELETE');
assert.equal(delI2.status,200);
assert.equal(sql.prepare("SELECT 1 FROM catalog_metadata WHERE kind='items' AND id=1").get(),undefined);
assert.equal(sql.prepare('SELECT 1 FROM scene_loot_catalog WHERE item=1').get(),undefined);
assert.equal(sql.prepare('SELECT 1 FROM teaching_items WHERE id=1').get(),undefined);
assert.ok(sql.prepare("SELECT 1 FROM audit WHERE action='delete_item/1'").get());
assert.equal((await call('1','admin/items/1','DELETE')).status,200);
assert.equal((await call('1','admin/species/abc','DELETE')).status,404);