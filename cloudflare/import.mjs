import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';

import {checkSource,auditStaging} from './reconcile.mjs';
import {validateAudioPackage,planAudioResume,auditAudioStaging} from './audio-reconcile.mjs';
import {groups,migrate} from './schema.mjs';
const stock=Object.values(groups).flat();
let pending=Object.keys(groups);
const [, ,dir,mode='--check']=process.argv;
if(!dir||!['--content','--check','--audit-staging','--audit-audio','--apply-staging','--append-media','--stock'].includes(mode))throw Error('Indica la directory e --check o --apply-staging');
const hash=data=>createHash('sha256').update(data).digest('hex');
const rawRows=readFileSync(join(dir,'rows.jsonl'),'utf8').trim();
const rows=rawRows?rawRows.split('\n').filter(Boolean).map(line=>JSON.parse(line)):[];
const audioOnly=existsSync(join(dir,'audio-only'));
if(!rows.length&&!audioOnly)throw Error('Pacchetto dati vuoto');
// Older snapshots must leave newly added incremental groups pending.
for(const [group,marker] of Object.entries({battleForms:'battle-forms',excludedEffects:'excluded-effects',campaignHistory:'campaign-history',catalogMetadata:'catalog-metadata',battleCapture:'battle-capture',pokemonCreation:'pokemon-creation',battleSpecies:'battle-species',trainerSheets:'trainer-sheets',trainingLocks:'training-locks',wildProfiles:'wild-profiles',speciesMoves:'species-moves',adminPokemon:'admin-pokemon',battleCatalogue:'battle-catalogue',battleConditionState:'battle-condition-state'})){
  if(existsSync(join(dir,marker)))continue;
  if(rows.some(([table])=>groups[group].includes(table)))throw Error('Pacchetto '+group+' incompleto');
  pending=pending.filter(name=>name!==group);
}
const objects=new Set();
const tables=['accounts','campaigns','trainers','members','notes','messages','resources','audio_files','soundboards','audio_places','audio_positions','audio_encounters','audio_participants','roster','species','pokedex','dice_rolls','folders','nero','documents','archive_files',...stock];
const db=new DatabaseSync(':memory:');
migrate(db);
const commands=[];
for(const [table,params] of rows){
  if(!tables.includes(table)||!Array.isArray(params))throw Error('Tabella o campi non validi');
  // Older exports serialized the campaign revision as a JSON number.
  if(table==='campaigns'&&typeof params[3]==='number'){
    if(!Number.isSafeInteger(params[3])||params[3]<0)throw Error('Revisione campagna non valida');
    params[3]=String(params[3]);
  }
  if(audioOnly){
    if(table!=='audio_files')throw Error('Pacchetto audio non valido');
    db.prepare("INSERT OR IGNORE INTO campaigns VALUES (?,'Audio','active','1')").run(params[0]);
  }
  const columns=table==='members'?' (campaign,account,role,trainer,revision)':
    table==='accounts'?' (id,email,google_sub,display_name,platform_role,revision,active)':'';
  const sql='INSERT INTO '+table+columns+' VALUES ('+params.map(()=>'?').join(',')+')';
  db.prepare(sql).run(...params);
  if(['resources','audio_files','archive_files','scene_map_assets','scene_player_maps','scene_machinery_media','scene_portraits'].includes(table))objects.add(params.at(-2));
  if(table==='camera_location_assets')objects.add(params[3]);
  if(table==='notes'&&hash(params[3])!==params[4])throw Error('Versione NOTE incoerente');
  commands.push({sql,params});
}
if(!audioOnly&&pending.includes('trainerSheets')&&db.prepare(`SELECT 1 FROM trainers t
    LEFT JOIN trainer_sheets s ON s.campaign=t.campaign AND s.trainer=t.id WHERE s.player_sheet IS NULL LIMIT 1`).get())
  throw Error('Schede allenatore incomplete');
if(!audioOnly&&pending.includes('adminPokemon')&&db.prepare(`SELECT 1 FROM holders h
    LEFT JOIN admin_pokemon a ON a.campaign=h.campaign AND a.pokemon=h.pokemon
    WHERE a.card IS NULL OR a.card->>'$.trainerId' IS NOT h.trainer LIMIT 1`).get())
  throw Error('Schede Pokémon incomplete o non coerenti con i proprietari');
if(!audioOnly&&pending.includes('wildProfiles')&&db.prepare(`SELECT 1 FROM admin_pokemon a
    LEFT JOIN wild_profiles w USING(campaign,pokemon)
    WHERE (a.card->>'$.trainerId' IS NULL)<>(w.pokemon IS NOT NULL) LIMIT 1`).get())
  throw Error('Profili selvatici incompleti o con proprietario');
if(!audioOnly&&pending.includes('speciesMoves')&&db.prepare(`SELECT 1 FROM species s
    LEFT JOIN species_moves sm ON sm.species=s.id LEFT JOIN json_each(sm.entries) e ON true
    LEFT JOIN battle_move_catalog c ON c.id=e.value->>0
    WHERE sm.species IS NULL OR (e.key IS NOT NULL AND c.id IS NULL) LIMIT 1`).get())
  throw Error('Catalogo mosse per specie incompleto');
if(!audioOnly&&pending.includes('battleForms')&&db.prepare(`SELECT 1 FROM species s LEFT JOIN battle_form_keys f ON f.species=s.id
    WHERE f.species IS NULL OR (f.form_key='') IS NOT s.base LIMIT 1`).get())
  throw Error('Forme di battaglia mancanti o incoerenti');
if(!audioOnly&&pending.includes('battleSpecies')&&db.prepare('SELECT 1 FROM species s LEFT JOIN battle_species b ON b.species=s.id WHERE b.species IS NULL LIMIT 1').get())
  throw Error('Catalogo stadi evolutivi incompleto');
if(!audioOnly&&pending.includes('pokemonCreation')&&(!db.prepare('SELECT 1 FROM pokemon_natures LIMIT 1').get()||
    db.prepare('SELECT 1 FROM species s LEFT JOIN pokemon_templates t ON t.species=s.id WHERE t.species IS NULL LIMIT 1').get()))
  throw Error('Modelli Pokémon o Nature incompleti');
const bytes=key=>readFileSync(join(dir,'objects',key.slice(-64)));
for(const key of objects){
  if(!/^pokelar\/v1\/[a-f0-9]{64}$/.test(key)||hash(bytes(key))!==key.slice(-64))throw Error('Oggetto mancante o corrotto');
}
if(db.prepare('PRAGMA foreign_key_check').get())throw Error('Riferimenti locali incoerenti');
const audioManifestPath=join(dir,'audio-manifest.json');
const audioManifest=audioOnly&&existsSync(audioManifestPath)?JSON.parse(readFileSync(audioManifestPath,'utf8')):null;
if(audioOnly){
  const summary=validateAudioPackage(rows,bytes,hash,audioManifest);
  if(summary.orphanCount)console.warn('Parti audio orfane escluse dal manifest: '+summary.orphanCount);
}
if(mode==='--audit-audio'&&(!audioOnly||!audioManifest))throw Error('Il confronto audio richiede --audio-only e audio-manifest.json.');
console.log(rows.length+' righe verificate, '+objects.size+' oggetti verificati.');
const source=join(dir,'source-counts.json');
const matched=!audioOnly&&existsSync(source)&&checkSource(db,JSON.parse(readFileSync(source,'utf8')));
if(mode==='--audit-staging'&&(audioOnly||!existsSync(source)||existsSync(join(dir,'deferred'))||pending.length!==Object.keys(groups).length))
  throw Error('Il confronto richiede un estratto completo con file, conteggi e marcatori.');
if(mode==='--check')process.exit(0);
if(existsSync(join(dir,"incomplete")))throw Error("Esportazione di sola prova");
const {CLOUDFLARE_API_TOKEN:token}=process.env;
const config=JSON.parse(readFileSync(new URL('../wrangler.jsonc',import.meta.url),'utf8'));
const account=config.account_id,id=config.d1_databases[0].database_id,bucket=config.r2_buckets[0].bucket_name;
if(!token||!/^[a-f0-9]{32}$/.test(account)||!/^[-a-f0-9]{36}$/.test(id))throw Error('Configurazione Cloudflare incompleta');
async function api(path,method='GET',body){
  const res=await fetch('https://api.cloudflare.com/client/v4/accounts/'+account+path,{
    method,redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':Buffer.isBuffer(body)?'application/octet-stream':'application/json'},body});
  if(!res.ok)throw Error('Cloudflare HTTP '+res.status);
  return res;
}
const dest='/d1/database/'+id;
if((await (await api(dest)).json()).result?.uuid!==id)throw Error('Database inatteso');
async function query(sql,params=[]){
  const data=await (await api(dest+'/query','POST',JSON.stringify({sql,params}))).json();
  if(!data.success||!data.result?.[0]?.success)throw Error('Importazione D1 interrotta');
  return data.result[0].results;
}
async function checkPrivateBucket(){
  const managed=await (await api('/r2/buckets/'+bucket+'/domains/managed')).json();
  const custom=await (await api('/r2/buckets/'+bucket+'/domains/custom')).json();
  if(managed.result?.enabled!==false||!Array.isArray(custom.result?.domains)||custom.result.domains.some(d=>d.enabled!==false))
    throw Error('Verificare che il bucket R2 sia privato');
}
if(mode==='--content'){
  await checkPrivateBucket();
  const baseline=readFileSync(process.argv[4],'utf8').trim().split('\n').map(line=>JSON.parse(line));
  const {syncContent}=await import('./staging-content.mjs');
  await syncContent(db,baseline,query,async key=>{
    const path='/r2/buckets/'+bucket+'/objects/'+key;
    await api(path,'PUT',bytes(key));
    if(hash(Buffer.from(await (await api(path)).arrayBuffer()))!==key.slice(-64))throw Error('Verifica R2 fallita');
  });
  process.exit(0);
}
if(mode==='--audit-staging'){
  await checkPrivateBucket();
  await auditStaging(db,query,tables,pending,objects,async key=>
    Buffer.from(await (await api('/r2/buckets/'+bucket+'/objects/'+key)).arrayBuffer()),hash);
  if(!matched)throw Error('Confronto remoto terminato con differenze storiche da riconciliare.');
  process.exit(0);
}
if(mode==='--audit-audio'){
  await checkPrivateBucket();
  const report=await auditAudioStaging(audioManifest,rows,query,async key=>
    Buffer.from(await (await api('/r2/buckets/'+bucket+'/objects/'+key)).arrayBuffer()),hash);
  console.log('Confronto audio completato in sola lettura: '+report.verifiedTracks+' tracce verificate, '+report.extraRemoteTracks+' extra remote, '+report.orphanSourceTracks+' parti orfane sorgente.');
  process.exit(0);
}
const existingObjects=new Set();
const appendMedia=mode==='--append-media';
if(appendMedia&&(audioOnly||existsSync(join(dir,'deferred'))))throw Error('Serve un estratto completo con i file');
if(appendMedia){
  // Match every grant against the original membership, account and campaign revision.
  const grants=commands.filter(c=>c.sql.startsWith('INSERT INTO resources ')&&c.params[3].startsWith('/media/'));
  const verified=new Set();
  for(const {params:[campaign,account,revision]} of grants){
    const key=JSON.stringify([campaign,account,revision]);
    if(verified.has(key))continue;
    const user=db.prepare('SELECT google_sub FROM accounts WHERE id=?').get(account);
    const member=db.prepare('SELECT role,trainer FROM members WHERE campaign=? AND account=?').get(campaign,account);
    const match=await query(`SELECT 1 FROM accounts a JOIN active_members m ON m.account=a.id JOIN campaigns c ON c.id=m.campaign
      WHERE c.id=? AND a.id=? AND a.google_sub=? AND m.role=? AND m.trainer IS ?
      AND a.active=1 AND c.status='active'
      AND a.revision||':'||m.revision||':'||CASE WHEN c.revision LIKE '%.0'
        THEN substr(c.revision,1,length(c.revision)-2) ELSE c.revision END=?`,[campaign,account,user.google_sub,member.role,member.trainer,revision]);
    if(!match.length)throw Error('Permessi variati. Ripetere la verifica.');
    verified.add(key);
  }
  for(const file of commands.filter(c=>c.sql.startsWith('INSERT INTO archive_files '))){
    const [campaign,ref]=file.params;
    if(!(await query('SELECT 1 FROM documents WHERE campaign=? AND file_ref=?',[campaign,ref])).length)
      throw Error('Riferimento ARCHIVE non più valido');
    grants.push(file);
  }
  // Compare every use of an original, including covers and maps sharing the same asset.
  const uses=`SELECT 'map' kind,map id,location,data FROM scene_maps WHERE campaign=? AND asset=?
    UNION ALL SELECT 'cover',location,location,NULL FROM location_directory
    WHERE campaign=? AND CAST(master_view->>'$.cover_asset_id' AS INTEGER)=? ORDER BY kind,id`;
  const checked=new Set(),skipped=new Set();
  let skippedAssets=0;
  for(const file of commands.filter(c=>c.sql.startsWith('INSERT INTO scene_map_assets '))){
    const [campaign,asset]=file.params;
    const args=[campaign,asset,campaign,asset];
    const target=await query(uses,args);
    // A removed cover never gets reattached. Restore the unchanged map independently.
    const source=db.prepare(uses).all(...args).filter(row=>row.kind!=='cover'||
      target.some(use=>use.kind==='cover'&&use.id===row.id));
    if(!source.length||source.length!==target.length||source.some(({kind,id,location,data},i)=>
      kind!==target[i].kind||id!==target[i].id||location!==target[i].location||data!==target[i].data)){
      // Preserve manual replacements without blocking unrelated maps.
      if(!process.argv.includes('--skip-changed-maps'))
        throw Error('Planimetria o copertina modificata in staging. Riconciliare prima del caricamento.');
      for(const row of source)if(row.kind==='map')skipped.add(JSON.stringify([campaign,row.id]));
      skippedAssets++;
      continue;
    }
    for(const row of source)if(row.kind==='map')checked.add(JSON.stringify([campaign,row.id]));
    grants.push(file);
  }
  for(const file of commands.filter(c=>c.sql.startsWith('INSERT INTO scene_player_maps '))){
    const [campaign,map]=file.params;
    const identity=JSON.stringify([campaign,Number(map)]);
    if(skipped.has(identity))continue;
    if(!checked.has(identity))
      throw Error('Planimetria giocatore senza originale verificato');
    grants.push(file);
  }
  if(skippedAssets)console.log('Originali esclusi per modifiche in staging:',skippedAssets,'Mappe associate escluse:',skipped.size);
  for(const file of commands.filter(c=>c.sql.startsWith('INSERT INTO scene_machinery_media '))){
    const [campaign,asset]=file.params;
    const url='/api/media/asset/'+asset;
    const attached=await query(`SELECT 1 FROM scene_entity_models WHERE campaign=? AND record->>'$.config.machinery.backgroundImageUrl'=?
      UNION ALL SELECT 1 FROM scene_entity_instances WHERE campaign=? AND record->>'$.config.machinery.backgroundImageUrl'=? LIMIT 1`,
    [campaign,url,campaign,url]);
    if(attached.length)grants.push(file);
  }
  for(const file of commands.filter(c=>c.sql.startsWith('INSERT INTO scene_portraits '))){
    const [campaign,trainer]=file.params;
    const source=db.prepare('SELECT name,trainerType,trnrCode FROM trainers WHERE campaign=? AND id=?').get(campaign,trainer);
    if(!(await query('SELECT 1 FROM trainers WHERE campaign=? AND id=? AND name=? AND trainerType=? AND trnrCode IS ?',
      [campaign,trainer,source.name,source.trainerType,source.trnrCode])).length)throw Error('Allenatore del ritratto non corrispondente');
    grants.push(file);
  }
  objects.clear();
  commands.length=0;
  // Resume a partial upload without overwriting a changed D1 grant.
  for(const grant of grants){
    const table=grant.sql.split(' ')[2];
    const keys=grant.params.slice(0,-2);
    const columns=table==='resources'?['campaign','account','context','route']:
      ['campaign',({archive_files:'ref',scene_map_assets:'asset',scene_player_maps:'map',
        scene_machinery_media:'asset',scene_portraits:'trainer'})[table]];
    if(!columns.at(-1)||columns.length!==keys.length)throw Error('Formato riferimento media inatteso');
    const where=columns.map(name=>name+'=?').join(' AND ');
    const [existing]=await query('SELECT object_key,mime FROM '+table+' WHERE '+where,keys);
    const key=grant.params.at(-2);
    if(existing&&(existing.object_key!==key||existing.mime!==grant.params.at(-1)))
      throw Error('Riferimento media già presente con contenuto diverso in '+table);
    objects.add(key);
    if(existing)existingObjects.add(key);
    else commands.push(grant);
  }
  // Deferred exports omit both CAMERA tables. Check identity before restoring either.
  for(const [table,params] of rows){
    if(table!=='camera_location_assets'&&table!=='archive_camera_captures')continue;
    const [campaign,id]=params;
    let prior;
    if(table==='camera_location_assets'){
      const [,,asset,key,,,size]=params;
      const location='SELECT master_view FROM location_directory WHERE campaign=? AND location=?';
      const source=db.prepare(location).get(campaign,id);
      const [target]=await query(location,[campaign,id]);
      if(!target||target.master_view!==source.master_view||bytes(key).length!==Number(size))
        throw Error('Luogo o dimensione immagine CAMERA da riconciliare');
      prior=await query('SELECT * FROM camera_location_assets WHERE campaign=? AND (location=? OR asset=?)',[campaign,id,asset]);
      objects.add(key);
      if(prior.length)existingObjects.add(key);
    }else{
      const [,,trainer,,,request,storage,content]=params;
      const file=db.prepare(`SELECT f.object_key,d.file_ref FROM documents d JOIN archive_files f
        ON f.campaign=d.campaign AND f.ref=d.file_ref WHERE d.campaign=? AND d.id=?`).get(campaign,id);
      const owner=db.prepare('SELECT trnrCode FROM trainers WHERE campaign=? AND id=?').get(campaign,trainer);
      if(!owner||!file||file.object_key!=='pokelar/v1/'+content||hash(file.object_key)!==storage||
        !(await query(`SELECT 1 FROM documents d JOIN trainers t ON t.campaign=d.campaign
          AND t.id=d.metadata->>'$.ownerTrainerId' WHERE d.campaign=? AND d.id=? AND t.id=? AND d.file_ref=? AND t.trnrCode IS ?`,
          [campaign,id,trainer,file.file_ref,owner.trnrCode])).length)throw Error('Documento o proprietario CAMERA da riconciliare');
      prior=await query(`SELECT * FROM archive_camera_captures WHERE campaign=? AND
        (document_id=? OR (trainer_id=? AND request_key=?))`,[campaign,id,trainer,request]);
    }
    const idColumn=table==='camera_location_assets'?'location':'document_id';
    const local=db.prepare('SELECT * FROM '+table+' WHERE campaign=? AND '+idColumn+'=?').get(campaign,id);
    if(prior.length>1||(prior.length===1&&Object.keys(local).some(name=>prior[0][name]!==local[name])))
      throw Error('Identità CAMERA già associata a dati diversi');
    if(!prior.length)commands.push({sql:'INSERT INTO '+table+' VALUES ('+params.map(()=>'?').join(',')+')',params});
  }
}
const extension=mode==='--stock';
if(extension){
  if(audioOnly||!(await query("SELECT 1 FROM accounts WHERE active=1 LIMIT 1")).length)throw Error('Manca la base di staging');
  const done=new Set((await query('SELECT name FROM imports')).map(r=>r.name));
  pending=pending.filter(name=>!done.has(name));
  if(!pending.length)process.exit(0);
  const remote=await query('SELECT campaign,id,trnrCode FROM trainers ORDER BY campaign,id');
  const local=db.prepare('SELECT campaign,id,trnrCode FROM trainers ORDER BY campaign,id').all();
  const identity=rows=>JSON.stringify(rows.map(r=>[r.campaign,r.id,r.trnrCode]));
  if(identity(remote)!==identity(local))throw Error('Identità allenatori cambiate');
  if(pending.includes('adminPokemon')&&done.has('equipment')){
    // Owners can change in staging. Match identities only and preserve the live assignments.
    const keys='SELECT campaign,pokemon FROM holders ORDER BY campaign,pokemon';
    const ids=rows=>JSON.stringify(rows.map(r=>[r.campaign,r.pokemon]));
    if(ids(await query(keys))!==ids(db.prepare(keys).all()))throw Error('Identità Pokémon cambiate');
  }
  const tablesToAdd=new Set(pending.flatMap(name=>groups[name]));
  // The earlier baseline exports contained owned Pokémon only. Add the missing wild rows
  // on upgrade, without replacing anything already changed in the staging campaign.
  const wild=new Set(pending.includes('wildProfiles')?db.prepare('SELECT campaign,pokemon FROM wild_profiles').all()
    .map(r=>JSON.stringify([r.campaign,r.pokemon])):[]);
  const subset=commands.filter(({sql,params})=>{
    const table=sql.split(' ')[2];
    if(tablesToAdd.has(table))return true;
    if(table==='item_progression')return params[1]==='pokemon'&&wild.has(JSON.stringify([params[0],params[2]]));
    return ['pokemon_happiness_baseline','defensive_traits','vital_traits'].includes(table)&&wild.has(JSON.stringify(params.slice(0,2)));
  });
  commands.length=0;
  commands.push(...subset);
  objects.clear();
  for(const command of subset){
    if(command.sql.startsWith('INSERT INTO camera_location_assets '))objects.add(command.params[3]);
    if(command.sql.startsWith('INSERT INTO scene_map_assets ')||command.sql.startsWith('INSERT INTO scene_player_maps ')||command.sql.startsWith('INSERT INTO scene_machinery_media ')||command.sql.startsWith('INSERT INTO scene_portraits '))objects.add(command.params.at(-2));
  }
}
const importing=appendMedia||audioOnly?[]:extension?pending.flatMap(name=>groups[name]):tables;
if(audioOnly){
  if(audioManifest){
    for(const item of audioManifest.campaigns){
      const [board]=await query('SELECT revision,config FROM soundboards WHERE campaign=?',[item.campaign]);
      if(!board||Number(board.revision)!==item.revision||hash(Buffer.from(String(board.config??''),'utf8'))!==item.configSha256)
        throw Error('Configurazione regia audio di destinazione diversa dal manifest: '+item.campaign);
    }
  }
  for(const {params:[campaign,track]} of commands){
    if(!(await query("SELECT 1 FROM soundboards s,json_each(s.config,'$.tracks') t WHERE s.campaign=? AND t.key=?",[campaign,track])).length)
      throw Error('Traccia non presente nella configurazione di destinazione');
  }
  const resumed=await planAudioResume(commands,async (campaign,track)=>{
    const [existing]=await query('SELECT object_key,mime FROM audio_files WHERE campaign=? AND track=?',[campaign,track]);
    return existing??null;
  });
  for(const key of resumed.existingObjects)existingObjects.add(key);
  commands.length=0;
  commands.push(...resumed.pendingCommands);
}
for(const table of importing)if(!extension&&(await query('SELECT 1 FROM '+table+' LIMIT 1')).length)throw Error('Usa un database di staging vuoto');
await checkPrivateBucket();
for(const key of objects){
  const path='/r2/buckets/'+bucket+'/objects/'+key;
  if(!existingObjects.has(key))await api(path,'PUT',bytes(key));
  if(hash(Buffer.from(await (await api(path)).arrayBuffer()))!==key.slice(-64))throw Error('Verifica R2 fallita');
}
// Keep credentials disabled until all rows have been verified.
for(let i=0;i<commands.length;){
  const {sql,params}=commands[i];
  const table=sql.split(' ')[2];
  const group=[];
  let size=0;
  while(commands[i]?.sql===sql&&group.length<200){
    const row=commands[i].params;
    if(table==='accounts')row[6]=0;
    const length=Buffer.byteLength(JSON.stringify(row))+1;
    if(group.length&&size+length>70000)break;
    size+=length;
    group.push(row);
    i++;
  }
  const verb=extension?'INSERT OR IGNORE INTO ':'INSERT INTO ';
  if(group.length===1)await query(sql.replace('INSERT INTO ',verb),params);
  else{
    const fields=params.map((_,j)=>"json_extract(value,'$["+j+"]')");
    await query(sql.split(' VALUES')[0].replace('INSERT INTO ',verb)+' SELECT '+fields.join(',')+' FROM json_each(?)',[JSON.stringify(group)]);
  }
}
for(const table of importing){
  const sql='SELECT count(*) n FROM '+table;
  if((await query(sql))[0].n!==db.prepare(sql).get().n)throw Error('Conteggio D1 errato');
}
if(audioOnly){
  for(const [,params] of rows){
    const [campaign,track,objectKey,mime]=params;
    const [saved]=await query('SELECT object_key,mime FROM audio_files WHERE campaign=? AND track=?',[campaign,track]);
    if(!saved||saved.object_key!==objectKey||saved.mime!==mime)throw Error('Verifica D1 traccia audio fallita: '+track);
  }
}
if(!audioOnly&&!appendMedia)for(const name of pending)await query("INSERT INTO imports(name) VALUES(?)",[name]);
if(!audioOnly&&!appendMedia&&!extension)await query('UPDATE accounts SET active=1 WHERE active=0');
console.log('Importazione in staging completata.');
