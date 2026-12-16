import {fail,type Member} from './auth.ts';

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

type Target={authorizedDexLevel:number;speciesId:number|null;pokemonName:string;lastUpdated:string;currentHp?:number};
type Bootstrap={dexTarget:Target|null;lastUpdated?:string;moduleId?:string};
export async function dexView(db:D1Database,m:Member,file:R2ObjectBody,req?:Request){
  const c=m.campaignId,t=m.trainerId;
  if(!t)fail(403,'TRAINER_REQUIRED');
  const data=await file.json<Bootstrap>();
  const row=await db.prepare(`SELECT revision,json_extract(state,'$.modules') modules FROM roster r
    JOIN trainers t ON t.id=r.trainer AND t.campaign=r.campaign WHERE r.campaign=? AND r.trainer=? AND t.powered=1`)
    .bind(c,t).first<{revision:number;modules:string}>();
  if(!row)fail(403,'DEVICE_OFF');
  const installed:{moduleId:string;enabled:boolean;equippedSlot:number|null;level:number}[]=JSON.parse(row.modules);
  const level=(key:string)=>installed.find(mod=>mod.moduleId===key&&mod.enabled&&mod.equippedSlot)?.level??0;
  const d=data.dexTarget;
  if(!d||!Number.isInteger(d.authorizedDexLevel)||d.authorizedDexLevel<1||d.authorizedDexLevel>level('DEX')){
    if(req)fail(409,'NO_ACCESSIBLE_TARGET','Verifica il modulo DEX e il bersaglio del Master.');
    data.dexTarget=null;
    if(data.moduleId==='DEX')data.lastUpdated='';
    return data;
  }
  if(!level('MED'))delete d.currentHp;
  if(!req)return data;
  const b=await req.json<Record<string,unknown>>();
  if(!b||typeof b!=='object')fail(400,'INVALID_SCAN');
  if('presenceKey' in b)fail(409,'LOCATION_REQUIRED','Scansione contestuale non ancora disponibile.');
  if((b.pokemonName??d.pokemonName)!==d.pokemonName||(b.speciesId??d.speciesId)!==d.speciesId||
    (b.lastUpdated??d.lastUpdated)!==d.lastUpdated)fail(409,'TARGET_CHANGED');
  const ops=[db.prepare(`INSERT INTO dex_scans(campaign,trainer,species,name,level)
    SELECT ?,?,?,?,? FROM roster WHERE campaign=? AND trainer=? AND revision=?`)
    .bind(c,t,d.speciesId,d.pokemonName,d.authorizedDexLevel,c,t,row.revision)];
  if(d.speciesId!=null)ops.push(db.prepare(`INSERT INTO pokedex(campaign,trainer,species,seen,caught)
    SELECT ?,?,?,1,0 WHERE changes()=1 ON CONFLICT(campaign,trainer,species) DO UPDATE SET seen=1`).bind(c,t,d.speciesId));
  if(!(await db.batch(ops))[0].meta.changes)fail(409,'ROSTER_STALE');
  return {dexTarget:d,trainerId:Number(t),speciesId:d.speciesId,entry:d.speciesId?(await entries(db,c,t,d.speciesId))[0]:null};
}
