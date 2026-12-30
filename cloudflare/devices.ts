import {fail,type Member} from './auth.ts';

export type Module={id:number;moduleId:string;level:number;name:string;enabled:boolean;equippedSlot:number|null};
type Definition={moduleId:string;displayName:string;description:string;isEnabled:boolean;isSecret:boolean;sortOrder:number;config:Record<string,unknown>};
type Body=Record<string,unknown>;
type Device={trainer:number;revision:number;modules:string;powered:number};
type Tier={id:number;module_id:string;trainer_scope_id:number;successes:number;success_label:string;title:string;
  description:string|null;notes:string|null;telemetry:string|null;is_secret:number;is_active:number;updated_at:string};
const canonical=(id:string)=>id==='NERO'?'ROCKET':id;
const normalize=(value:unknown)=>{
  if(typeof value!=='string'||!value.trim())fail(400,'INVALID_MODULE');
  return canonical(value.trim().toUpperCase());
};
function level(value:unknown){
  if(typeof value!=='number'||![1,2,3].includes(value))fail(400,'INVALID_LEVEL');
  return value;
}
const loadDevices=`SELECT r.trainer,r.revision,r.state->'modules' modules,t.powered,t.name,t.trnrCode trnr_code
 FROM roster r JOIN trainers t ON t.campaign=r.campaign AND t.id=r.trainer WHERE r.campaign=?`;
export function equippedModuleLevel(modules:Module[],id:string){
  return modules.find(m=>m.moduleId===id&&m.enabled&&m.equippedSlot!==null&&
    [1,2,3].includes(m.equippedSlot)&&[1,2,3].includes(m.level))?.level??0;
}

export async function dexEquipment(db:D1Database,member:Member){
  if(member.role!=='trainer'||!member.trainerId)return null;
  const row=await db.prepare(loadDevices+' AND r.trainer=?').bind(member.campaignId,member.trainerId).first<Device>();
  if(!row?.powered)return null;
  const modules=JSON.parse(row.modules??'[]') as Module[];
  const equipped=(id:string)=>equippedModuleLevel(modules,id);
  const level=equipped('DEX');
  return {revision:row.revision,level,med:level>0&&equipped('MED')>0};
}
export async function equippedModule(db:D1Database,member:Member,moduleId:string){
  if(member.role!=='trainer'||!member.trainerId)return null;
  const row=await db.prepare(loadDevices+' AND r.trainer=?').bind(member.campaignId,member.trainerId).first<Device>();
  if(!row?.powered)return null;
  const modules=JSON.parse(row.modules??'[]') as Module[];
  const key=normalize(moduleId);
  const level=equippedModuleLevel(modules,key)||(key==='ROCKET'?equippedModuleLevel(modules,'NERO'):0);
  return {revision:row.revision,module:key,level};
}

async function definitions(db:D1Database,c:string){
  const rows=await db.prepare("SELECT definition FROM module_defs WHERE campaign=? ORDER BY definition->>'sortOrder',code")
    .bind(c).all<{definition:string}>();
  return rows.results.map(r=>JSON.parse(r.definition) as Definition);
}

export function config(mods:Module[]){
  const installedSlots=['','',''],installableModuleIds:string[]=[],moduleLevels:Record<string,number>={};
  let blackModuleLevel=1,hasBlackModule=false,accessLevel:number|undefined;
  for(const mod of mods){
    const key=canonical(mod.moduleId);
    if(key==='ACCESS'){accessLevel=mod.level;continue;}
    if(key==='ROCKET'){hasBlackModule=true;blackModuleLevel=mod.level;}
    else{installableModuleIds.push(key);moduleLevels[key]=mod.level;}
    if(mod.equippedSlot)installedSlots[mod.equippedSlot-1]=key==='ROCKET'?'NERO':key;
  }
  return {installedSlots,installableModuleIds,moduleLevels,dexLevel:moduleLevels.DEX??1,hasBlackModule,blackModuleLevel,accessLevel};
}

export async function projection(db:D1Database,m:Member,code?:string){
  const master=m.role==='master',c=m.campaignId;
  const defs=await definitions(db,c);
  let black=false;
  if(!master){
    const device=await db.prepare(loadDevices+' AND r.trainer=?').bind(c,m.trainerId).first<Device>();
    if(!device?.powered)fail(403,'DEVICE_OFF');
    black=defs.some(d=>d.moduleId==='ROCKET'&&d.isEnabled)&&config(JSON.parse(device.modules)).hasBlackModule;
  }
  const visible=defs.filter(d=>master||(canonical(d.moduleId)==='ROCKET'?black:!d.isSecret));
  const allowed=new Set(visible.map(d=>d.moduleId));
  const rows=await db.prepare(`SELECT * FROM responses WHERE campaign=? AND (? IS NULL OR module_id=?)
    AND (?=1 OR (is_secret=0 AND is_active=1 AND trainer_scope_id IN (0,?)))
    ORDER BY module_id,trainer_scope_id,successes`).bind(c,code??null,code??null,Number(master),m.trainerId).all<Tier>();
  const moduleResponses:Record<string,{tiers:Record<number,object>;lastUpdated:string}>=Object.create(null);
  for(const r of rows.results){
    if(!allowed.has(r.module_id))continue;
    const mod=moduleResponses[r.module_id]??={tiers:{},lastUpdated:''};
    mod.tiers[r.successes]={id:r.id,successes:r.successes,successLabel:r.success_label,title:r.title,description:r.description??'',
      telemetry:r.telemetry,notes:master?r.notes:null,trainerId:r.trainer_scope_id||null,isActive:!!r.is_active,isSecret:!!r.is_secret};
    if(r.updated_at>mod.lastUpdated)mod.lastUpdated=r.updated_at;
  }
  return {moduleDefinitions:visible,moduleResponses};
}

async function assign(db:D1Database,c:string,t:number,body:Body){
  const row=await db.prepare(loadDevices+' AND r.trainer=?').bind(c,t).first<Device>();
  if(!row)fail(404,'UNKNOWN_TRAINER');
  const current:Module[]=JSON.parse(row.modules);
  const mods=await configureModules(db,c,current,body);
  const saved=await db.prepare(`UPDATE roster SET revision=revision+1,state=json_set(state,'$.modules',json(?))
    WHERE campaign=? AND trainer=? AND revision=? RETURNING trainer`).bind(JSON.stringify(mods),c,t,row.revision).first();
  if(!saved)fail(409,'ROSTER_STALE');
}

export function initialAccess():Module{
  return {id:1000000000+crypto.getRandomValues(new Uint32Array(1))[0]%1000000000,
    moduleId:'ACCESS',name:'ACCESS',enabled:true,level:1,equippedSlot:null};
}

export async function configureModules(db:D1Database,c:string,current:Module[],body:Body){
  const defs=await definitions(db,c);
  const input=(body.pokelarConfig??body) as Body;
  const slots=input.installedSlots??[],unlocked=input.installableModuleIds??[];
  if(!Array.isArray(slots)||slots.length>3||!Array.isArray(unlocked)||
    !('installedSlots' in input||'installableModuleIds' in input))fail(400,'INVALID_CONFIGURATION');
  const keys=new Set(unlocked.map(normalize)),equipped=new Map<string,number>();
  slots.forEach((v,i)=>{
    if(v===null||v==='')return;
    const key=normalize(v);
    if(equipped.has(key))fail(409,'DUPLICATE_SLOT');
    keys.add(key);equipped.set(key,i+1);
  });
  if(input.hasBlackModule===true)keys.add('ROCKET');
  if(keys.has('ACCESS'))fail(400,'ACCESS_FIXED');
  const mods=current.filter(mod=>mod.moduleId==='ACCESS');
  if(input.accessLevel!==undefined){
    if(!mods.length)fail(409,'ACCESS_UNAVAILABLE');
    mods[0].level=level(input.accessLevel);
  }
  const levels=input.moduleLevels as Body|undefined;
  for(const key of keys){
    const def=defs.find(d=>d.moduleId===key);
    if(!def||(!def.isEnabled&&equipped.has(key)))fail(409,'MODULE_UNAVAILABLE');
    const lvl=key==='DEX'?input.dexLevel??levels?.DEX:key==='ROCKET'?input.blackModuleLevel:levels?.[key];
    const id=current.find(mod=>canonical(mod.moduleId)===key)?.id??(1000000000+crypto.getRandomValues(new Uint32Array(1))[0]%1000000000);
    if(mods.some(mod=>mod.id===id))fail(409,'MODULE_CONFLICT');
    mods.push({id,moduleId:key,name:def.displayName,enabled:def.isEnabled,level:level(lvl??1),equippedSlot:equipped.get(key)??null});
  }
  return mods;
}

async function transfer(db:D1Database,m:Member,id:number,target:unknown){
  const source=Number(m.trainerId),c=m.campaignId;
  if(!source||typeof target!=='number'||!Number.isSafeInteger(target)||target<1||target===source)fail(400,'INVALID_TARGET');
  const rows=await db.prepare(loadDevices+' AND r.trainer IN (?,?)').bind(c,source,target).all<Device>();
  const a=rows.results.find(r=>r.trainer===source),b=rows.results.find(r=>r.trainer===target);
  if(!a?.powered||!b)fail(403,'DEVICE_UNAVAILABLE');
  const from:Module[]=JSON.parse(a.modules),to:Module[]=JSON.parse(b.modules);
  const mod=from.find(x=>x.id===id);
  if(!mod||mod.moduleId==='ACCESS')fail(403,'MODULE_NOT_TRANSFERABLE');
  if(to.some(x=>x.id===id||canonical(x.moduleId)===canonical(mod.moduleId)))fail(409,'MODULE_ALREADY_OWNED','Il destinatario possiede già il modulo.');
  to.push({...mod,equippedSlot:null});
  const result=await db.prepare(`WITH valid AS MATERIALIZED (
    SELECT count(*) n FROM roster WHERE campaign=? AND ((trainer=? AND revision=?) OR (trainer=? AND revision=?))
  ) UPDATE roster SET revision=revision+1,state=json_set(state,'$.modules',json(CASE trainer WHEN ? THEN ? ELSE ? END))
    WHERE campaign=? AND trainer IN (?,?) AND (SELECT n FROM valid)=2 RETURNING trainer`)
    .bind(c,source,a.revision,target,b.revision,source,JSON.stringify(from.filter(x=>x.id!==id)),JSON.stringify(to),c,source,target).all();
  if(result.results.length!==2)fail(409,'ROSTER_STALE');
  return [String(source),String(target),'master'];
}

async function saveDefinition(db:D1Database,c:string,b:Body){
  const key=normalize(b.moduleId);
  const old=await db.prepare('SELECT definition FROM module_defs WHERE campaign=? AND code=?').bind(c,key).first<{definition:string}>();
  if(!old)fail(404,'UNKNOWN_MODULE');
  const d:Definition=JSON.parse(old.definition);
  for(const field of ['iconName','category','behaviorType','isSecret','sortOrder'] as const){
    if(field in b&&b[field]!==d[field as keyof Definition])fail(403,'PLATFORM_METADATA');
  }
  for(const field of ['displayName','description'] as const)if(field in b){
    const value=b[field];
    if(typeof value!=='string'||value.length>10000)fail(400,'INVALID_TEXT');
    d[field]=value;
  }
  if('isEnabled' in b){
    if(typeof b.isEnabled!=='boolean')fail(400,'INVALID_FLAG');
    d.isEnabled=b.isEnabled;
  }
  let folder:string|null|undefined;
  if('config' in b){
    if(!b.config||typeof b.config!=='object'||JSON.stringify(b.config).length>60000)fail(400,'INVALID_CONFIG');
    const cfg=b.config as Body;
    if('scanFolder' in cfg){
      if(key!=='ROCKET'||typeof cfg.scanFolder!=='string'||cfg.scanFolder&&!/^PC-\S/i.test(cfg.scanFolder))
        fail(400,'INVALID_FOLDER');
      folder=cfg.scanFolder||null;
      if(folder&&!await db.prepare('SELECT 1 FROM folders WHERE campaign=? AND label=?').bind(c,folder).first())
        fail(404,'INVALID_FOLDER','Seleziona una cartella ARCHIVE esistente.');
      delete cfg.scanFolder;
    }
    d.config=cfg;
  }
  const [saved]=await db.batch([
    db.prepare('UPDATE module_defs SET definition=? WHERE campaign=? AND code=? AND definition=?')
      .bind(JSON.stringify(d),c,key,old.definition),
    db.prepare(`UPDATE roster SET revision=revision+1,state=json_set(state,'$.modules',json((
      SELECT json_group_array(json(CASE WHEN value->>'moduleId'=? THEN json_set(value,'$.name',?,'$.enabled',json(?)) ELSE value END))
      FROM json_each(state,'$.modules')))) WHERE campaign=? AND changes()=1
      AND EXISTS(SELECT 1 FROM json_each(state,'$.modules') WHERE value->>'moduleId'=?)`)
      .bind(key,d.displayName,JSON.stringify(d.isEnabled),c,key),
    ...(folder===undefined?[]:[db.prepare(`UPDATE nero SET folder=? WHERE campaign=? AND
      EXISTS(SELECT 1 FROM module_defs WHERE campaign=? AND code=? AND definition=?)`).bind(folder,c,c,key,JSON.stringify(d))])
  ]);
  if(!saved.meta.changes)fail(409,'MODULE_CHANGED');
}

async function saveResponse(db:D1Database,c:string,b:Body){
  const key=normalize(b.moduleId),scope=b.trainerId??0,tier=b.successes;
  if(typeof tier!=='number'||!Number.isInteger(tier)||tier<0||tier>10)fail(400,'INVALID_TIER');
  if(typeof scope!=='number'||!Number.isSafeInteger(scope)||scope<0||scope===0&&b.trainerId!=null)fail(400,'INVALID_TRAINER');
  if(scope&&!await db.prepare('SELECT 1 FROM trainers WHERE campaign=? AND id=?').bind(c,scope).first())fail(404,'UNKNOWN_TRAINER');
  if(!await db.prepare('SELECT 1 FROM module_defs WHERE campaign=? AND code=?').bind(c,key).first())fail(404,'UNKNOWN_MODULE');
  if(b.id!=null&&!Number.isSafeInteger(b.id))fail(400,'INVALID_ID');
  const fields=[b.successLabel??tier+' Successi',b.title??'',b.description??null,b.telemetry??null,b.notes??null];
  if(fields.some(v=>v!=null&&(typeof v!=='string'||v.length>60000)))fail(400,'INVALID_TEXT');
  const saved=await db.prepare(`INSERT INTO responses(campaign,module_id,trainer_scope_id,successes,success_label,title,description,telemetry,notes,is_secret,is_active)
    SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE ? IS NULL OR EXISTS(
      SELECT 1 FROM responses WHERE campaign=? AND module_id=? AND trainer_scope_id=? AND successes=? AND id=?)
    ON CONFLICT(campaign,module_id,trainer_scope_id,successes) DO UPDATE SET success_label=excluded.success_label,
    title=excluded.title,description=excluded.description,telemetry=excluded.telemetry,notes=excluded.notes,is_secret=excluded.is_secret,
    is_active=excluded.is_active,updated_at=CURRENT_TIMESTAMP WHERE ?=0 RETURNING id`)
    .bind(c,key,scope,tier,...fields,Number(!!b.isSecret),Number(b.isActive!==false&&b.isActive!==0),
      b.id??null,c,key,scope,tier,b.id??null,Number(!!b.createOnly)).first();
  if(!saved)fail(409,'RESPONSE_CHANGED','Risposta già presente o modificata.');
}

export const devicePath=/^\/(?:admin\/(?:modules(?:\/operations)?|responses(?:\/[1-9]\d*)?|dex-logs|trainers\/[1-9]\d*\/modules)|trainers\/me\/modules\/[1-9]\d*\/transfer)$/;
export async function devices(db:D1Database,m:Member,account:string,path:string,req:Request,notify:(tags:string[])=>void){
  const method=req.method,c=m.campaignId;
  const give=/^\/trainers\/me\/modules\/(\d+)\/transfer$/.exec(path);
  if(!give&&m.role!=='master')fail(403,'MASTER_REQUIRED');
  if(method==='GET'){
    if(path==='/admin/modules'){
      const defs=await definitions(db,c),owners:Record<string,number>={};
      const rocket=defs.find(d=>d.moduleId==='ROCKET');
      if(rocket){
        const folder=await db.prepare('SELECT folder FROM nero WHERE campaign=?').bind(c).first<{folder:string|null}>();
        rocket.config={...rocket.config,scanFolder:folder?.folder??''};
      }
      const rows=await db.prepare(loadDevices+" AND t.trainerType='PG' ORDER BY t.name,t.id").bind(c)
        .all<Device&{name:string;trnr_code:string}>();
      const devices=rows.results.map(r=>{
        const mods:Module[]=JSON.parse(r.modules);
        for(const key of new Set(mods.map(mod=>canonical(mod.moduleId))))owners[key]=(owners[key]??0)+1;
        return {id:r.trainer,name:r.name,trnr_code:r.trnr_code,config:config(mods)};
      });
      return {devices,definitions:defs,owners};
    }
    if(path==='/admin/responses')return {responses:(await db.prepare(`SELECT r.*,nullif(r.trainer_scope_id,0) trainer_id,
      t.name trainer_name,t.trnrCode trnr_code FROM responses r LEFT JOIN trainers t ON t.id=r.trainer_scope_id AND t.campaign=r.campaign
      WHERE r.campaign=? ORDER BY r.module_id,r.trainer_scope_id,r.successes`).bind(c).all()).results};
    if(path==='/admin/dex-logs')return {logs:(await db.prepare(`SELECT l.id,l.trainer trainer_id,l.species species_id,l.name pokemon_name,
      s.dex dex_number,l.level dex_level_used,l.created_at,t.name trainer_name,t.trnrCode trnr_code
      FROM dex_scans l JOIN trainers t ON t.campaign=l.campaign AND t.id=l.trainer LEFT JOIN species s ON s.id=l.species
      WHERE l.campaign=? ORDER BY l.id DESC LIMIT 100`).bind(c).all()).results};
    if(path==='/admin/modules/operations'){
      const before=Number(new URL(req.url).searchParams.get('before')??Number.MAX_SAFE_INTEGER);
      if(!Number.isSafeInteger(before)||before<1)fail(400,'INVALID_CURSOR');
      const {results}=await db.prepare(`SELECT l.id,l.trainer_id,t.name trainer_name,t.trnrCode trnr_code,l.module_id,
        l.action_name,l.dice_count,l.successes,l.outcome,l.created_at FROM dice_rolls l
        LEFT JOIN trainers t ON t.id=l.trainer_id AND t.campaign=l.campaign_id WHERE l.campaign_id=? AND l.id<?
        AND (l.module_id IN ('ACCESS','STATUS','COM','ARCHIVE','INTERFACE','SCAN','MAP','RADAR','SONAR','TRACE','DEX','CAMERA','MED','REPAIR','SPETTROSONDA','ROCKET','NERO')
        OR EXISTS(SELECT 1 FROM module_defs d WHERE d.campaign=l.campaign_id AND d.code=l.module_id))
        ORDER BY l.id DESC LIMIT 51`).bind(c,before).all();
      return {operations:results.slice(0,50),nextBefore:results.length>50?results[49].id:null};
    }
    fail(405,'METHOD');
  }
  const trainer=/^\/admin\/trainers\/(\d+)\/modules$/.exec(path);
  const remove=/^\/admin\/responses\/(\d+)$/.exec(path);
  const body=method==='DELETE'?{}:await req.json<Body>();
  if(!body||typeof body!=='object'||Array.isArray(body))fail(400,'INVALID_BODY');
  let tags:string[]=[];
  if(method==='POST'&&give)tags=await transfer(db,m,Number(give[1]),body.targetTrainerId);
  else if(method==='PUT'&&trainer){
    await assign(db,c,Number(trainer[1]),body);
    tags=[trainer[1],'master'];
  }else if(method==='POST'&&path==='/admin/modules'){
    await saveDefinition(db,c,body);
    tags=(await db.prepare('SELECT trainer FROM roster WHERE campaign=?').bind(c).all()).results.map(r=>String(r.trainer));
  }else if(method==='POST'&&path==='/admin/responses')await saveResponse(db,c,body);
  else if(method==='DELETE'&&remove){
    if(!await db.prepare('DELETE FROM responses WHERE campaign=? AND id=? RETURNING id').bind(c,remove[1]).first())fail(404,'NOT_FOUND');
  }else fail(405,'METHOD');
  if(tags.length)notify(tags);
  await db.prepare('INSERT INTO audit(campaign,account,action) VALUES(?,?,?)').bind(c,account,method+' '+path).run();
  return {};
}
