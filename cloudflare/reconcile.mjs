import {readdirSync} from 'node:fs';

const ownerSQL="SELECT campaign,pokemon,card->>'$.trainerId' owner FROM admin_pokemon";
const asId=value=>value===null?null:String(value);

export function checkSource(db,manifest){
  const remaining=new Set(db.prepare('SELECT id FROM campaigns').all().map(row=>row.id));
  const differences=new Set();
  let excluded=0,uncovered=0,totalMedia=0;
  const keys=db.prepare(`SELECT object_key FROM resources WHERE campaign=? AND route LIKE '/media/%'
    UNION SELECT object_key FROM scene_map_assets WHERE campaign=?
    UNION SELECT object_key FROM scene_machinery_media WHERE campaign=?
    UNION SELECT object_key FROM scene_portraits WHERE campaign=?
    UNION SELECT object_key FROM camera_location_assets WHERE campaign=?
    UNION SELECT object_key FROM archive_files WHERE campaign=?`);
  for(const {campaign,activeTrainers,owners,historical,excludedEffects=[],media=[]} of manifest){
    if(!remaining.delete(campaign))throw Error('Campagna di origine inattesa o duplicata');
    const count=table=>db.prepare('SELECT count(*) n FROM '+table+' WHERE campaign=?').get(campaign).n;
    if(count('trainers')!==activeTrainers||count('location_directory')!==historical.locations)
      throw Error('Numero di allenatori attivi o luoghi diverso dalla sorgente');
    const cards=db.prepare(ownerSQL+' WHERE campaign=? ORDER BY pokemon').all(campaign);
    if(cards.length!==historical.trainer_pokemon||cards.length!==owners.length||
      cards.some(({pokemon,owner},i)=>String(pokemon)!==String(owners[i][0])||asId(owner)!==asId(owners[i][1])))
      throw Error('Identità o proprietari Pokémon diversi dalla sorgente');
    // These projections intentionally exclude some history or use a different model.
    for(const [source,target] of Object.entries({campaign_memberships:'members',
      archive_documents:'documents',com_messages:'messages',battle_encounters:'battle_encounters',operation_logs:'legacy_operations'})){
      if(historical[source]!==undefined&&historical[source]!==count(target))differences.add(source);
    }
    const archived=db.prepare('SELECT archived_trainers n FROM legacy_campaign_summary WHERE campaign=?').get(campaign)?.n??0;
    if(activeTrainers+archived!==historical.trainers)differences.add('trainers');
    const live=db.prepare('SELECT json_array_length(effects) n FROM campaign_clock WHERE campaign=?').get(campaign)?.n??0;
    excluded+=excludedEffects.length;
    const stored=db.prepare('SELECT id,reason FROM legacy_excluded_effects WHERE campaign=?').all(campaign);
    const ids=new Set(stored.map(row=>String(row.id)));
    for(const reason of ['trainer_missing','pokemon_missing','owner_missing']){
      const n=stored.filter(row=>row.reason===reason).length;
      if(n)console.log('Effetti esclusi · '+reason+': '+n);
    }
    if(stored.length!==excludedEffects.length||excludedEffects.some(id=>!ids.delete(String(id)))||live+stored.length+count('legacy_closed_effects')!==historical.campaign_item_effects)
      differences.add('campaign_item_effects');
    for(const source of ['warehouse','mensa']){
      const rows=db.prepare('SELECT count(*) n FROM legacy_distribution_rows WHERE campaign=? AND source=?').get(campaign,source);
      if(rows.n!==historical[source+'_items'])differences.add(source+'_items');
    }
    const references=new Set(keys.all(...Array(6).fill(campaign)).map(r=>r.object_key));
    const missing=media.filter(file=>!file.digest||!references.has('pokelar/v1/'+file.digest)).length;
    totalMedia+=media.length;
    uncovered+=missing;
    if(missing||historical.media_assets!==media.length)differences.add('media_assets');
  }
  if(remaining.size)throw Error('Campagna assente dai conteggi di origine');
  console.log('Effetti esclusi dalla proiezione: '+excluded+'. Media senza riscontro: '+uncovered+' su '+totalMedia+'.');
  if(differences.size)console.warn('Storico da riconciliare separatamente: '+[...differences].sort().join(', '));
  return differences.size===0;
}

// Read-only comparison against an isolated, quiescent staging copy. All identifiers
// in SQL come from the checked-in schema, never from the export directory.
export async function auditStaging(db,query,tables,groups,objects,readObject,hash){
  const migrations=readdirSync(new URL('./migrations/',import.meta.url)).filter(n=>/^\d+_\w+\.sql$/.test(n));
  const remote=new Set((await query('SELECT name FROM d1_migrations')).map(row=>row.name));
  if(remote.size!==migrations.length||migrations.some(n=>!remote.has(n)))throw Error('Migrazioni D1 non allineate');
  const markers=new Set((await query('SELECT name FROM imports')).map(row=>row.name));
  if(groups.some(g=>!markers.has(g)))throw Error('Gruppi di importazione mancanti');
  if((await query('PRAGMA foreign_key_check')).length)throw Error('Riferimenti D1 incoerenti');
  for(const table of tables){
    const count='SELECT count(*) n FROM '+table;
    const n=db.prepare(count).get().n;
    if((await query(count))[0]?.n!==n)throw Error('Conteggio D1 diverso: '+table);
    const schema=db.prepare('PRAGMA table_info('+table+')').all();
    const keys=schema.filter(f=>f.pk).sort((a,b)=>a.pk-b.pk).map(f=>f.name);
    const columns=schema.map(f=>f.name).filter(k=>keys.includes(k)||[
      'campaign','campaign_id','account','trainer','trainer_id','object_key','mime','file_ref','revision',
      'active','revoked','pending','role','platform_role','google_sub','email','trnrCode','status','content_hash'
    ].includes(k));
    if(table==='admin_pokemon')columns.push("card->>'$.trainerId' AS owner");
    if(!columns.length||!n)continue;
    const sql='SELECT '+columns.join(',')+' FROM '+table+' ORDER BY '+columns.map((_,i)=>i+1).join(',')+' LIMIT 250 OFFSET ?';
    const local=db.prepare(sql);
    for(let offset=0;offset<n;offset+=250){
      const expected=local.all(offset),actual=await query(sql,[offset]);
      if(expected.length!==actual.length||expected.some((row,i)=>Object.keys(row).some(k=>row[k]!==actual[i][k])))
        throw Error('Identità, accessi o riferimenti D1 diversi: '+table);
    }
  }
  for(const key of objects)if(hash(await readObject(key))!==key.slice(-64))throw Error('Contenuto R2 diverso dalla sorgente');
  console.log('Confronto D1 e R2 completato in sola lettura.');
}
