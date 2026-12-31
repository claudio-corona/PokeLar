import {readTarget} from './target.ts';
import {fail,membershipSQL,type Member} from './auth.ts';
import {contextualDexSubject} from './locations.ts';
import {dexEquipment} from './devices.ts';

export async function entries(db:D1Database,c:string,t:string,id?:number){
  const rows=await db.prepare(`SELECT species speciesId,dex dexNumber,coalesce(nullif(catalog,''),name) name,
    gen,seen,caught,notes FROM pokedex JOIN species ON species.id=pokedex.species
    WHERE campaign=? AND trainer=? AND (? IS NULL OR species=?) ORDER BY species`)
    .bind(c,t,id??null,id??null).all();
  return rows.results.map(row=>({...row,seen:!!row.seen,caught:!!row.caught,types:'Normale'}));
}
export async function modules(db:D1Database,m:Member,email:string,req:Request,path:string){
  const c=m.campaignId,t=m.trainerId;
  if(req.method!=='GET'&&req.method!=='POST')fail(405,'METHOD');
  const get=req.method==='GET';
  const b=get?{}:await req.json<Record<string,unknown>>();
  if(!b||typeof b!=='object')fail(400,'INVALID_BODY');
  if(path==='/dice/logs'){
    if(get)return {logs:(await db.prepare(`SELECT * FROM dice_rolls WHERE campaign_id=? AND (?='master' OR trainer_id=?)
      ORDER BY id DESC LIMIT 50`).bind(c,m.role,t).all()).results};
    const module=b.moduleId==null?null:String(b.moduleId).toUpperCase();
    if(t&&module&&!await db.prepare('SELECT 1 FROM trainers WHERE campaign=? AND id=? AND powered=1').bind(c,t).first())fail(403,'DEVICE_OFF');
    const faces=b.results??[],n=b.diceCount,s=b.successes;
    if(!Array.isArray(faces)||faces.length>100||faces.some(v=>!Number.isInteger(v)||v<1||v>6)||
      typeof n!=='number'||!Number.isInteger(n)||n<1||n>100||typeof s!=='number'||!Number.isInteger(s)||s<0||s>100||
      module!==null&&!/^[A-Z0-9_+-]{1,32}$/.test(module))fail(400,'INVALID_ROLL');
    return db.prepare(`INSERT INTO dice_rolls(campaign_id,trainer_id,user_email,module_id,action_name,dice_count,results_json,successes,outcome)
      VALUES(?,?,?,?,?,?,?,?,?) RETURNING id`).bind(c,t,email,module,String(b.actionName??'Tiro D6').slice(0,190),n,
      JSON.stringify(faces),s,b.outcome==null?null:String(b.outcome).slice(0,4000)).first();
  }
  if(!t)fail(403,'TRAINER_REQUIRED');
  if(get)return {entries:await entries(db,c,t)};
  const dex=String(b.dexNumber??'').replace(/^#/,'');
  const name=String(b.name??'').trim();
  if(b.speciesId==null&&(!name&&!dex||dex&&!/^\d+$/.test(dex)))fail(400,'INVALID_SPECIES');
  const id=b.speciesId==null?await db.prepare(`SELECT id FROM species
    WHERE (?='' OR CAST(ltrim(dex,'#') AS INTEGER)=?) AND
    (catalog=? COLLATE NOCASE OR name=? COLLATE NOCASE OR (?='' AND base=1))
    ORDER BY catalog=? COLLATE NOCASE DESC,base DESC,id LIMIT 1`)
    .bind(dex,Number(dex),name,name,name,name).first<number>('id'):b.speciesId;
  if(typeof id!=='number'||!await db.prepare('SELECT 1 FROM species WHERE id=?').bind(id).first())fail(404,'UNKNOWN_SPECIES');
  const f=b.field;
  if((f==null?typeof b.seen!=='boolean'||typeof b.caught!=='boolean':(f!=='seen'&&f!=='caught')||typeof b.value!=='boolean')||
    b.notes!=null&&(typeof b.notes!=='string'||b.notes.length>50000))fail(400,'INVALID_ENTRY');
  const update=f==='seen'?'seen=max(excluded.seen,caught)':f==='caught'?'seen=max(excluded.caught,seen),caught=excluded.caught':
    'seen=excluded.seen,caught=excluded.caught,notes=coalesce(excluded.notes,notes)';
  await db.prepare('INSERT INTO pokedex VALUES(?,?,?,?,?,?) ON CONFLICT(campaign,trainer,species) DO UPDATE SET '+update)
    .bind(c,t,id,Number(f==null?b.seen||b.caught:b.value),Number(f==null?b.caught:f==='caught'&&b.value),b.notes??null).run();
  return {trainerId:Number(t),entry:(await entries(db,c,t,id))[0]};
}

export async function dexView(db:D1Database,m:Member,req?:Request,account?:string){
  const c=m.campaignId,t=m.trainerId;
  if(!req){
    const {dexTarget:d}=await readTarget(db,m);
    return {moduleId:'DEX',dexTarget:d,lastUpdated:d?.lastUpdated??''};
  }
  if(!t||m.role!=='trainer')fail(403,'TRAINER_REQUIRED');
  // pokelar_read_json_body parity: an empty body reads as {} — the trainer scans
  // the Master's default target — while malformed JSON still answers 400.
  const text=await req.text().catch(()=>null);
  const b:Record<string,unknown>=text!==null&&text.trim()!==''?JSON.parse(text):{};
  if(!b||typeof b!=='object'||Array.isArray(b))fail(400,'INVALID_SCAN');
  const equipment=await dexEquipment(db,m);
  if(!equipment)fail(403,'DEVICE_OFF');
  if(!equipment.level)fail(403,'DEX_NOT_EQUIPPED','Equipaggia il modulo DEX per scansionare.');
  const subject='presenceKey' in b?await contextualDexSubject(db,m,b.presenceKey):null;
  const {dexTarget:d,revision}=await readTarget(db,m,subject?.pokemonId,equipment);
  if(!d)fail(409,'NO_ACCESSIBLE_TARGET','Verifica il modulo DEX e il bersaglio.');
  if((b.pokemonName??d.pokemonName)!==d.pokemonName||(b.speciesId??d.speciesId)!==d.speciesId||
    (b.lastUpdated??d.lastUpdated)!==d.lastUpdated)fail(409,'TARGET_CHANGED');

  const source=subject?`EXISTS(SELECT 1 FROM scene_master_state WHERE campaign=? AND data=?)
    AND NOT EXISTS(SELECT 1 FROM audio_encounters b WHERE b.campaign=? AND b.status IN ('active','paused') AND (
      EXISTS(SELECT 1 FROM audio_participants a WHERE a.campaign=b.campaign AND a.battle=b.id AND
        (a.trainer=? OR a.trainer IN (SELECT h.trainer FROM holders h WHERE h.campaign=b.campaign AND h.pokemon=?)))
      OR NOT EXISTS(SELECT 1 FROM holders h WHERE h.campaign=b.campaign AND h.pokemon=?)))`
    :`EXISTS(SELECT 1 FROM dex_targets WHERE campaign=? AND target->>'$.lastUpdated'=?)`;
  const sourceParams=subject?[c,subject.snapshot,c,t,subject.pokemonId,subject.pokemonId]:[c,d.lastUpdated];
  const ops=[db.prepare(`INSERT INTO dex_scans(campaign,trainer,species,name,level)
    SELECT ?,?,?,?,? FROM roster WHERE campaign=? AND trainer=? AND revision=?
      AND ${source}
      AND EXISTS(SELECT 1 FROM trainers WHERE campaign=? AND id=? AND powered=1)
      AND EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND trainerId=?
        AND role='trainer' AND status='active' AND revision=?)`)
    .bind(c,t,d.speciesId,d.pokemonName,d.authorizedDexLevel,c,t,revision,...sourceParams,c,t,c,account,t,m.revision)];
  if(d.speciesId!=null)ops.push(db.prepare(`INSERT INTO pokedex(campaign,trainer,species,seen,caught)
    SELECT ?,?,?,1,0 WHERE changes()=1 ON CONFLICT(campaign,trainer,species) DO UPDATE SET seen=1`).bind(c,t,d.speciesId));
  if(!(await db.batch(ops))[0].meta.changes)fail(409,subject?'SCENE_NOT_AVAILABLE':'ROSTER_STALE');
  return {dexTarget:d,trainerId:Number(t),speciesId:d.speciesId,entry:d.speciesId?(await entries(db,c,t,d.speciesId))[0]:null};
}
