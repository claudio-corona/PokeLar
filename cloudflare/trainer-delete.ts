import {fail,membershipSQL,type Member} from './auth.ts';
import {teamLockArgs,teamUnlockedSQL} from './team-scene.ts';

type BagItem={quantity:number;equippedTo?:{pokemonId:number}[]};
type Scene={revision:number;pokemon?:{trainer_id:number|null}[];positions?:{pokemon_id:number|null;revision:number;pokemon_mode:string|null}[]};

// Trainer deletion mirrors pokelar_delete_trainer() from public/api (PHP spec): confirm the sheet
// with name/pokemonIds/inventoryToken, block on started activities, equipment linked to another
// trainer, ARCHIVE links from other campaigns, training locks and battles; then release the team
// to the wild (profiles move to wild_profiles, holders are dropped) and remove every trainer row
// in one guarded batch. The guard re-checks membership, name, bag token, roster revision, scene
// data, training locks and battle state inside the batch, so any concurrent change turns the
// whole batch into a no-op and the audit insert stays empty (409 DELETE_CONFLICT).
const guardSQL=`EXISTS(SELECT 1 FROM trainers t WHERE t.campaign=? AND t.id=? AND t.name=?
  AND EXISTS(SELECT 1 FROM (${membershipSQL}) x WHERE x.account=? AND x.campaignId=? AND x.role='master' AND x.revision=? AND x.status='active')
  AND EXISTS(SELECT 1 FROM bags b WHERE b.campaign=? AND b.trainer=? AND b.token=?)
  AND EXISTS(SELECT 1 FROM roster r WHERE r.campaign=? AND r.trainer=? AND r.revision=?)
  AND (SELECT data FROM scene_master_state WHERE campaign=?) IS ?
  AND NOT EXISTS(SELECT 1 FROM pokemon_training_locks l WHERE l.campaign=t.campaign AND l.pokemon IN (SELECT CAST(value AS INTEGER) FROM json_each(?)))
  AND ${teamUnlockedSQL})`;

// A released Pokémon leaving the team keeps its map place: following its owner becomes staying in
// place, like planTeamScene's non-reserve path (team-scene.ts).
function releaseScene(before:string,tid:number,ids:number[]){
  const scene:Scene=JSON.parse(before);
  for(const member of scene.pokemon??[])if(Number(member.trainer_id)===tid)member.trainer_id=null;
  for(const position of scene.positions??[]){
    if(position.pokemon_id!==null&&ids.includes(Number(position.pokemon_id))&&position.pokemon_mode==='follow'){
      position.pokemon_mode='stay';
      position.revision=Number(position.revision)+1;
    }
  }
  scene.revision=Number(scene.revision)+1;
  if(!Number.isSafeInteger(scene.revision))fail(409,'INVALID_SCENE');
  return JSON.stringify(scene);
}

export async function deleteTrainer(db:D1Database,m:Member,account:string,id:string,req:Request){
  if(m.role!=='master')fail(403,'MASTER_REQUIRED');
  let body:Record<string,unknown>={};
  const text=await req.text().catch(()=>'');
  if(text.trim()){
    let parsed:unknown=null;
    try{parsed=JSON.parse(text);}catch{fail(400,'INVALID_JSON','Payload JSON non valido.');}
    if(parsed===null||typeof parsed!=='object')fail(400,'INVALID_JSON','Payload JSON non valido.');
    body=parsed as Record<string,unknown>;
  }
  if(!/^[1-9][0-9]*$/.test(id)||!Number.isSafeInteger(Number(id)))fail(404,'TRAINER_NOT_AVAILABLE');
  const tid=Number(id),c=m.campaignId;
  const row=await db.prepare(`SELECT t.name,
      (SELECT b.token FROM bags b WHERE b.campaign=t.campaign AND b.trainer=t.id) bagToken,
      (SELECT b.items FROM bags b WHERE b.campaign=t.campaign AND b.trainer=t.id) bagItems,
      (SELECT r.revision FROM roster r WHERE r.campaign=t.campaign AND r.trainer=t.id) rosterRev,
      (SELECT s.data FROM scene_master_state s WHERE s.campaign=t.campaign) scene
    FROM trainers t WHERE t.campaign=? AND t.id=?`).bind(c,tid)
    .first<{name:string;bagToken:string|null;bagItems:string|null;rosterRev:number|null;scene:string|null}>();
  if(!row)fail(404,'TRAINER_NOT_AVAILABLE');
  if(row.rosterRev===null)fail(409,'ROSTER_STALE');
  const ids=(await db.prepare('SELECT pokemon FROM holders WHERE campaign=? AND trainer=? ORDER BY pokemon').bind(c,tid).all<{pokemon:number}>()).results.map(r=>r.pokemon);
  // Sheet confirmation: same trainer, same team in the same order, same name (PHP parity).
  const pids=body.pokemonIds;
  if(body.confirmTrainerId!==tid||typeof body.name!=='string'||body.name!==row.name
    ||!Array.isArray(pids)||pids.length!==ids.length||pids.some((v,i)=>v!==ids[i]))
    fail(409,'SCHEDA_CAMBIATA','Scheda cambiata. Riapri l’allenatore e verifica la squadra prima di eliminare.');
  if(row.bagToken!==body.inventoryToken)fail(409,'INVENTORY_CHANGED','Borsa modificata. Aggiorna la scheda.');
  const items:BagItem[]=row.bagItems?JSON.parse(row.bagItems):[];
  const equipped=[...new Set(items.flatMap(i=>(i.equippedTo??[]).map(e=>e.pokemonId)))];
  if(equipped.length){
    const held=await db.prepare(`SELECT pokemon,trainer FROM holders WHERE campaign=? AND pokemon IN (SELECT CAST(value AS INTEGER) FROM json_each(?))`).bind(c,JSON.stringify(equipped)).all<{pokemon:number;trainer:number}>();
    const owner=new Map(held.results.map(h=>[h.pokemon,h.trainer]));
    if(equipped.some(p=>owner.get(p)!==tid))fail(409,'EQUIPMENT_LINKED','Equipaggiamento collegato a un altro personaggio. Controlla la Borsa.');
  }
  const locked=await db.prepare(`SELECT 1 FROM pokemon_training_locks l JOIN holders h ON h.campaign=l.campaign AND h.pokemon=l.pokemon WHERE l.campaign=? AND h.trainer=? LIMIT 1`).bind(c,tid).first();
  if(locked)fail(409,'TRAINING_ACTIVE','Concludi l’allenamento prima di eliminare il Pokémon.');
  const started=await db.prepare(`SELECT 1 FROM as_operations o LEFT JOIN as_participants pp ON pp.campaign=o.campaign AND pp.operation=o.id AND pp.canonical_day=o.canonical_day WHERE o.campaign=? AND o.status='started' AND (o.trainer=? OR pp.trainer=?) LIMIT 1`).bind(c,tid,tid).first();
  if(started)fail(409,'ACTIVITY_STARTED','Concludi le attività in corso del personaggio prima di eliminarlo.');
  const foreign=await db.prepare(`SELECT 1 FROM documents WHERE CAST(metadata->>'$.ownerTrainerId' AS INTEGER)=? AND (campaign IS NULL OR campaign<>?) LIMIT 1`).bind(tid,c).first();
  if(foreign)fail(409,'ARCHIVE_LINKED','Collegamenti ARCHIVE da verificare.');
  const ops=(await db.prepare('SELECT id FROM as_operations WHERE campaign=? AND trainer=?').bind(c,tid).all<{id:string}>()).results.map(o=>o.id);
  const batches=(await db.prepare('SELECT id FROM as_training_batches WHERE campaign=? AND trainer=?').bind(c,tid).all<{id:string}>()).results.map(o=>o.id);
  const idsJson=JSON.stringify(ids),opsJson=JSON.stringify(ops),batchesJson=JSON.stringify(batches);
  const gArgs=[c,tid,row.name,account,c,m.revision,c,tid,row.bagToken,c,tid,row.rosterRev,c,row.scene,idsJson,...teamLockArgs(c,tid,null,null)];
  const stmt=(sql:string,args:unknown[])=>db.prepare(`${sql} AND ${guardSQL}`).bind(...args,...gArgs);
  // Children first: every statement shares the guard, so a failed guard leaves the batch a no-op.
  const writes=[
    stmt('DELETE FROM foraging_history_index WHERE campaign=? AND trainer=?',[c,tid]),
    stmt('DELETE FROM foraging_reviews WHERE campaign=? AND trainer=?',[c,tid]),
    stmt('DELETE FROM foraging_invites WHERE campaign=? AND (principal=? OR helper=?)',[c,tid,tid]),
    stmt('DELETE FROM foraging_receipts WHERE campaign=? AND trainer=?',[c,tid]),
    stmt('DELETE FROM crafting_history_index WHERE campaign=? AND trainer=?',[c,tid]),
    stmt('DELETE FROM crafting_reviews WHERE campaign=? AND trainer=?',[c,tid]),
    stmt('DELETE FROM crafting_invites WHERE campaign=? AND (principal=? OR helper=?)',[c,tid,tid]),
    stmt('DELETE FROM crafting_receipts WHERE campaign=? AND trainer=?',[c,tid]),
    stmt('DELETE FROM as_repair_links WHERE campaign=? AND operation_id IN (SELECT value FROM json_each(?))',[c,opsJson]),
    stmt('DELETE FROM as_session_steps WHERE campaign=? AND operation IN (SELECT value FROM json_each(?))',[c,opsJson]),
    stmt('DELETE FROM as_session_control WHERE campaign=? AND operation IN (SELECT value FROM json_each(?))',[c,opsJson]),
    stmt('DELETE FROM as_participants WHERE campaign=? AND trainer=?',[c,tid]),
    stmt('DELETE FROM as_training_entries WHERE campaign=? AND (batch IN (SELECT value FROM json_each(?)) OR operation IN (SELECT value FROM json_each(?)))',[c,batchesJson,opsJson]),
    stmt('DELETE FROM as_training_batches WHERE campaign=? AND trainer=?',[c,tid]),
    stmt('DELETE FROM as_operations WHERE campaign=? AND trainer=?',[c,tid]),
    stmt(`UPDATE scene_entity_operations SET status='cancelled' WHERE campaign=? AND trainer_id=? AND status='pending'`,[c,tid]),
    stmt('DELETE FROM synergy_request_replays WHERE campaign=? AND trainer_id=?',[c,tid]),
    stmt('DELETE FROM synergy_operations WHERE campaign=? AND trainer_id=?',[c,tid]),
    stmt('DELETE FROM archive_camera_captures WHERE campaign=? AND trainer_id=?',[c,tid]),
    stmt('DELETE FROM responses WHERE campaign=? AND trainer_scope_id=?',[c,tid]),
    stmt('DELETE FROM synergy_responses WHERE campaign=? AND trainer_scope_id=?',[c,tid]),
    stmt('DELETE FROM pokedex WHERE campaign=? AND trainer=?',[c,tid]),
    stmt('DELETE FROM dex_scans WHERE campaign=? AND trainer=?',[c,tid]),
    stmt('DELETE FROM worker_item_use_receipts WHERE campaign=? AND trainer=?',[c,tid]),
    stmt('DELETE FROM batteries WHERE campaign=? AND trainer=?',[c,tid]),
    stmt('DELETE FROM trainer_hunger_baseline WHERE campaign=? AND trainer=?',[c,tid]),
    stmt('DELETE FROM trainer_balances WHERE campaign=? AND trainer=?',[c,tid]),
    stmt('DELETE FROM scene_trainer_roll_profiles WHERE campaign=? AND trainer=?',[c,tid]),
    stmt('DELETE FROM scene_portraits WHERE campaign=? AND trainer=?',[c,tid]),
    stmt('DELETE FROM scene_portrait_overrides WHERE campaign=? AND trainer=?',[c,tid]),
    stmt('DELETE FROM activity_skill_rolls WHERE campaign=? AND trainer=?',[c,tid]),
    stmt('DELETE FROM scene_screensaver_overrides WHERE campaign=? AND trainer=?',[c,tid]),
    stmt('DELETE FROM activity_budgets WHERE campaign=? AND trainer=?',[c,tid]),
    stmt('DELETE FROM scene_move_receipts WHERE campaign=? AND trainer=?',[c,tid]),
    stmt(`UPDATE scene_move_receipts SET status='cancelled' WHERE campaign=? AND status='pending' AND pokemon_id IN (SELECT CAST(value AS INTEGER) FROM json_each(?))`,[c,idsJson]),
    stmt('DELETE FROM scene_location_acl WHERE campaign=? AND trainer=?',[c,tid]),
    stmt('DELETE FROM scene_positions WHERE campaign=? AND trainer=?',[c,tid]),
    stmt('DELETE FROM battle_memberships WHERE campaign=? AND trainer=?',[c,tid]),
    db.prepare(`INSERT INTO wild_profiles(campaign,pokemon,rank_index,porygon,profile,blocked)
      SELECT p.campaign,p.pokemon,p.rank_index,p.porygon,json_remove(p.profile,'$.masterNotes','$.battleProfile'),NULL
      FROM profiles p WHERE p.campaign=? AND p.pokemon IN (SELECT CAST(value AS INTEGER) FROM json_each(?)) AND ${guardSQL}
      ON CONFLICT(campaign,pokemon) DO UPDATE SET rank_index=excluded.rank_index,porygon=excluded.porygon,profile=excluded.profile,blocked=NULL`)
      .bind(c,idsJson,...gArgs),
    stmt('DELETE FROM profiles WHERE campaign=? AND pokemon IN (SELECT CAST(value AS INTEGER) FROM json_each(?))',[c,idsJson]),
    stmt('DELETE FROM holders WHERE campaign=? AND trainer=?',[c,tid]),
    stmt('DELETE FROM reservations WHERE campaign=? AND trainer=?',[c,tid]),
    stmt('DELETE FROM team_settings WHERE campaign=? AND trainer=?',[c,tid]),
    stmt('DELETE FROM trainer_sheets WHERE campaign=? AND trainer=?',[c,tid]),
    stmt(`DELETE FROM item_progression WHERE campaign=? AND kind='trainer' AND subject=?`,[c,tid]),
    stmt('DELETE FROM roster WHERE campaign=? AND trainer=?',[c,tid]),
    stmt('DELETE FROM bags WHERE campaign=? AND trainer=?',[c,tid]),
    stmt(`UPDATE members SET trainer=NULL,revision=revision+1 WHERE campaign=? AND trainer=? AND role='trainer' AND pending=1`,[c,String(tid)]),
    stmt(`UPDATE members SET trainer=NULL,revoked=1,revision=revision+1 WHERE campaign=? AND trainer=? AND role='trainer' AND pending=0`,[c,String(tid)]),
    stmt(`UPDATE documents SET metadata=json_set(metadata,'$.ownerTrainerId',json_null,'$.visibility',json('"restricted"')),rev=rev+1 WHERE campaign=? AND CAST(metadata->>'$.ownerTrainerId' AS INTEGER)=?`,[c,tid]),
    stmt(`UPDATE campaign_clock SET revision=revision+1,effects=(SELECT json_group_array(json(value)) FROM json_each(effects) WHERE CAST(value->>'$.trainer_id' AS INTEGER) IS NOT ?) WHERE campaign=? AND EXISTS(SELECT 1 FROM json_each(effects) WHERE CAST(value->>'$.trainer_id' AS INTEGER)=?)`,[tid,c,tid]),
  ];
  if(row.scene)writes.push(stmt('UPDATE scene_master_state SET data=? WHERE campaign=?',[releaseScene(row.scene,tid,ids),c]));
  writes.push(
    stmt('DELETE FROM trainers WHERE campaign=? AND id=?',[c,tid]),
    db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1').bind(c,account,'delete_trainer/'+tid)
  );
  const results=await db.batch(writes);
  if(!results[results.length-1].meta.changes)fail(409,'DELETE_CONFLICT','Verifica incontri e attività aperti, poi aggiorna la scheda.');
  return {released:ids.length,removedItems:items.reduce((sum,item)=>sum+Number(item.quantity||0),0)};
}