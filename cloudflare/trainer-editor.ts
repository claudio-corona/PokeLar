import {config,configureModules,initialAccess} from './devices.ts';
import {snapshot} from './inventory.ts';
import {skillValue} from '../src/data/pokeroleSkills.ts';
import {fail,membershipSQL,type Member} from './auth.ts';
import {rankIndex} from './battle-catalog-moves.ts';
import {socialKeys,trainerAttributeFields,type ItemProgression} from './item-progression.ts';
import {teamLockArgs,teamUnlockedSQL} from './team-scene.ts';
import {personalPortraitUrl} from './portrait-media.ts';
import {personalScreensaverUrl} from './screensaver-media.ts';
import type {State} from './roster.ts';

type Fields=Record<string,unknown>;
function object(v:unknown):Fields{
  if(!v||typeof v!=='object'||Array.isArray(v))fail(400,'INVALID_TRAINER_DATA');
  return v as Fields;
}
function text(v:unknown,max=100000){
  if(v==null)return '';
  if(typeof v!=='string'||v.length>max)fail(400,'INVALID_TRAINER_TEXT');
  return v.trim();
}
function points(v:unknown){
  if(typeof v!=='number'||!Number.isSafeInteger(v)||v<0)fail(400,'INVALID_TRAINER_VALUE');
  return v;
}
function traits(keys:string[],input:unknown,base:unknown){
  const values=input===undefined?{}:object(input),previous=object(base??{});
  return Object.fromEntries(keys.map(k=>[k,points(values[k]===undefined?previous[k]??1:values[k])]));
}
function skills(input:unknown){
  if(!Array.isArray(input))fail(400,'INVALID_SKILLS');
  const used=new Set<string>();
  const skillList=input.map(raw=>{
    const sk=object(raw),key=text(sk.key??sk.name,64);
    if(!key||used.has(key.toLowerCase()))fail(400,'INVALID_SKILL_KEY');
    used.add(key.toLowerCase());
    return {key,name:text(sk.name??key,128),category:text(sk.category??'EXTRA',64),
      baseAttrName:text(sk.baseAttrName,64),baseAttrVal:points(sk.baseAttrVal??0),value:points(sk.value)};
  });
  return {skillList,skills:Object.fromEntries(skillList.map(sk=>[sk.key,sk.value]))};
}

// Recompute from the effective traits after the shared item projection, never from submitted totals.
export function deriveTrainer(status:Fields,mode:string){
  const stats=status.stats as Record<string,number>|undefined;
  if(!stats||stats.vitality==null||stats.insight==null||stats.dexterity==null)return;
  const rank=rankIndex(status.rank as string|null),bonus=rank!==null&&rank>=6?3:0;
  const values=(status.skills??{}) as Fields;
  status.derived={defense:stats.vitality+bonus,specialDefense:(mode==='tabletop'?stats.vitality:stats.insight)+bonus,
    evasion:stats.dexterity+skillValue(values,'evasion')+(bonus?2:0),physicalClash:null,specialClash:null,
    initiative:stats.dexterity+skillValue(values,'alert')+bonus,maxWill:status.willMax,maxHp:status.hpMax,
    moveLimit:stats.insight+3,targetLimit:rank===null?null:[1,2,3,4,5,6,8,10][rank],skillBonus:bonus?2:0,defenseMode:mode};
}

function updateProgress(progress:ItemProgression,index:number|null,stats:Record<string,number>,socialStats:Record<string,number>){
  const delta=2*(Number(index===7)-Number(progress.rank===7));
  for(const k of ['str','dex','vit','ins']){
    progress.attributes[k]=stats[trainerAttributeFields[k]];
    if(delta&&progress.limits[k]!=null)progress.limits[k]+=delta;
  }
  progress.rank=index;
  progress.social=socialStats;
  const bonus=index!==null&&index>=6?3:0;
  const vitals=Object.fromEntries(['tabletop','separate','separate_hp_limit'].map(mode=>[mode,{
    hp:4+stats.vitality+bonus,will:3+stats.insight+bonus,hpAttribute:'vit'
  }]));
  Object.assign(progress,{vitals});
  return vitals.tabletop;
}
function specializations(input:unknown){
  if(!Array.isArray(input))fail(400,'INVALID_SPECIALIZATIONS');
  return input.map(value=>text(value,256));
}

// A Master upload stays private until a successful sheet save in the same campaign.
function portraitId(url:unknown){
  const found=typeof url==='string'&&/^\/api\/media\/portrait\/([1-9]\d{0,14})$/.exec(url);
  if(!found)fail(409,'INVALID_PERSONAL_MEDIA','Carica una nuova immagine allenatore.');
  return Number(found[1]);
}
const pendingPortraitSQL=`(? IS NULL OR EXISTS(SELECT 1 FROM uploads WHERE id=? AND campaign=? AND owner=? AND kind='trainer_avatar'))`;
function attachPortrait(db:D1Database,c:string,n:number,id:number){
  return [
    db.prepare(`INSERT INTO scene_portrait_overrides SELECT campaign,?,id,object_key,mime FROM uploads
      WHERE campaign=? AND id=? AND changes()=1
      ON CONFLICT(campaign,trainer) DO UPDATE SET asset=excluded.asset,object_key=excluded.object_key,mime=excluded.mime`).bind(n,c,id),
    db.prepare("UPDATE uploads SET kind='assigned_portrait' WHERE id=? AND changes()=1").bind(id)
  ];
}

export async function saveTrainer(db:D1Database,m:Member,account:string,id:string,revision:number,state:State,req:Request,skillsOnly:boolean){
  if(m.role!=='master')fail(403,'MASTER_REQUIRED');
  const body=object(await req.json()),form=skillsOnly?body:object(body.trainerStatus??body);
  const c=m.campaignId,n=Number(id);
  const row=await db.prepare(`SELECT s.master_sheet,s.player_sheet,t.name,t.trnrCode,t.trainerType,t.rank,
    g.profile,b.pokedollars,o.asset,o.trainer override,
    EXISTS(SELECT 1 FROM scene_portraits p WHERE p.campaign=s.campaign AND p.trainer=s.trainer) has_imported,
    sv.preset screensaver_preset,sv.asset screensaver_asset,sv.trainer screensaver_override FROM trainer_sheets s
    JOIN trainers t ON t.campaign=s.campaign AND t.id=s.trainer
    JOIN item_progression g ON g.campaign=s.campaign AND g.subject=s.trainer AND g.kind='trainer'
    JOIN trainer_balances b ON b.campaign=s.campaign AND b.trainer=s.trainer
    LEFT JOIN scene_portrait_overrides o ON o.campaign=s.campaign AND o.trainer=s.trainer
    LEFT JOIN scene_screensaver_overrides sv ON sv.campaign=s.campaign AND sv.trainer=s.trainer
    WHERE s.campaign=? AND s.trainer=? AND s.player_sheet IS NOT NULL AND EXISTS(SELECT 1 FROM imports WHERE name='trainerSheets')`)
    .bind(c,n).first<{master_sheet:string;player_sheet:string;name:string;trnrCode:string|null;trainerType:string;
      rank:string|null;profile:string;pokedollars:number;asset:number|null;override:number|null;has_imported:number;screensaver_preset:string|null;screensaver_asset:number|null;screensaver_override:number|null}>();
  if(!row)fail(503,'TRAINER_IMPORT_REQUIRED');
  const master=JSON.parse(row.master_sheet),player=JSON.parse(row.player_sheet);
  let portrait:number|null=null;
  const old=master.trainerStatus,patch:Fields={};
  let {name,trnrCode,trainerType,rank,pokedollars}=row;
  const progress=state.trainer.progression??JSON.parse(row.profile) as ItemProgression;
  let profileText=row.profile;
  if(skillsOnly){
    const known=skills(form.skillList);
    Object.assign(patch,known);
    // Le skill correnti seguono il profilo (fonte autorevole), non solo lo specchio.
    const dbProg=JSON.parse(row.profile) as ItemProgression;
    dbProg.skills={...known.skills};
    profileText=JSON.stringify(dbProg);
  }else{
    name=text(form.name,255);
    trnrCode=text(form.trnrCode??body.trnrCode,128).toUpperCase();
    if(!name||!trnrCode)fail(400,'INVALID_TRAINER_IDENTITY','Inserisci nome e codice TRNR.');
    if(form.trainerType!==undefined){
      if(form.trainerType!=='PG'&&form.trainerType!=='PNG')fail(400,'INVALID_TRAINER_TYPE');
      trainerType=form.trainerType;
    }
    if('rank' in form)rank=text(form.rank,64)||null;
    const index=rankIndex(rank);
    if(rank&&index===null&&rank!==row.rank)fail(400,'INVALID_RANK');
    if('pokedollars' in form)pokedollars=points(form.pokedollars);
    const stats=traits([...Object.values(trainerAttributeFields),'accuracy'],form.stats,old.baseStats??old.stats);
    const socialStats=traits(socialKeys,form.socialStats,old.baseSocialStats??old.socialStats);
    updateProgress(progress,index,stats,socialStats);
    if(state.trainer.progression)state.trainer.progression=progress;
    if('skillList' in form){
      const known=skills(form.skillList);
      Object.assign(patch,known);
      progress.skills={...known.skills};
    }
    profileText=JSON.stringify(progress);
    for(const k of ['hpCurrent','willCurrent'] as const)if(k in form)state.trainer[k]=points(form[k]);
    Object.assign(patch,{name,trnrCode,trainerType,rank,stats,baseStats:stats,socialStats,baseSocialStats:socialStats,pokedollars});
    for(const k of ['age','nature','concept','publicNotes'])if(k in form)
      patch[k]=text(k==='age'&&typeof form[k]==='number'?String(form[k]):form[k])||null;
    if('publicNotes' in patch)state.trainer.publicNotes=patch.publicNotes as string|null;
    if('masterNotes' in form)master.trainerStatus.masterNotes=text(form.masterNotes)||null;
    for(const k of ['imageUrl','screensaverUrl'])if(k in form){
      const before=k==='imageUrl'
        ? (row.override!==null?(row.asset===null?null:personalPortraitUrl(row.asset)):row.has_imported?'/api/media/admin/portrait/'+n:old[k]||null)
        : k==='screensaverUrl'&&row.screensaver_override!==null?(row.screensaver_asset===null?row.screensaver_preset:personalScreensaverUrl(row.screensaver_asset))
        : old[k]||null;
      const next=text(form[k],2048)||null;
      if(next===before)continue;
      if(k==='imageUrl'&&next){
        portrait=portraitId(next);
        continue;
      }
      if(next!==null||k==='imageUrl'&&row.asset!==null||k==='screensaverUrl'&&row.screensaver_asset!==null)fail(409,'INVALID_PERSONAL_MEDIA','Usa la gestione dei media personali per cambiare immagine.');
      patch[k]=null;
    }
  }
  if('specializations' in form)patch.specializations=specializations(form.specializations);
  for(const sheet of [master,player]){
    Object.assign(sheet,{trainerType,trnrCode});
    Object.assign(sheet.trainerStatus,patch);
  }
  const {stats,socialStats,skills:values,skillList}=player.trainerStatus;
  const roll=JSON.stringify({stats,socialStats,skills:values,skillList,rank});
  const changedType=trainerType!==row.trainerType;
  if(changedType&&trainerType==='PG'&&!state.modules.some(x=>x.moduleId==='ACCESS'))state.modules.push(initialAccess());
  const json=JSON.stringify;
  // Each mandatory statement matches one row or the initial CAS fails. Optional writes go last.
  const statements=[
    db.prepare(`UPDATE trainer_sheets SET master_sheet=?,player_sheet=?,
      summary=json_set(summary,'$.name',?,'$.trnr_code',?,'$.trainer_type',?,'$.rank_label',?,'$.age',?)
      WHERE campaign=? AND trainer=? AND master_sheet=? AND player_sheet=?
      AND EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE account=? AND campaignId=? AND revision=? AND role='master' AND status='active')
      AND EXISTS(SELECT 1 FROM roster WHERE campaign=? AND trainer=? AND revision=?)
      AND ${pendingPortraitSQL}
      AND (? IS NULL OR (SELECT asset FROM scene_portrait_overrides WHERE campaign=? AND trainer=?) IS ?)
      AND EXISTS(SELECT 1 FROM trainer_balances WHERE campaign=? AND trainer=? AND pokedollars=?)
      AND EXISTS(SELECT 1 FROM item_progression WHERE campaign=? AND kind='trainer' AND subject=? AND profile=?)
      AND NOT EXISTS(SELECT 1 FROM trainer_sheets WHERE campaign=? AND trainer<>? AND summary->>'$.trnr_code'=? COLLATE NOCASE)
      AND NOT EXISTS(SELECT 1 FROM trainers WHERE campaign=? AND id<>? AND trnrCode=? COLLATE NOCASE)
      AND (?=0 OR NOT EXISTS(SELECT 1 FROM members WHERE campaign=? AND trainer=?))
      AND ${teamUnlockedSQL}`).bind(json(master),json(player),name,trnrCode,trainerType,rank,master.trainerStatus.age??null,
      c,n,row.master_sheet,row.player_sheet,account,c,m.revision,c,n,revision,portrait,portrait,c,account,portrait,c,n,row.asset,c,n,row.pokedollars,c,n,row.profile,
      c,n,trnrCode,c,n,trnrCode,Number(changedType),c,id,...teamLockArgs(c,null,n,null)),
    db.prepare('UPDATE trainers SET name=?,trnrCode=?,trainerType=?,rank=?,powered=CASE WHEN ?=1 THEN ? ELSE powered END WHERE campaign=? AND id=? AND changes()=1')
      .bind(name,trnrCode,trainerType,rank,Number(changedType),Number(trainerType==='PG'),c,n),
    db.prepare("UPDATE item_progression SET profile=? WHERE campaign=? AND kind='trainer' AND subject=? AND changes()=1")
      .bind(profileText,c,n),
    db.prepare('UPDATE trainer_balances SET pokedollars=? WHERE campaign=? AND trainer=? AND changes()=1').bind(pokedollars,c,n),
    db.prepare(`INSERT INTO team_settings(campaign,trainer,rank_index) SELECT ?,?,? WHERE changes()=1
      ON CONFLICT(campaign,trainer) DO UPDATE SET rank_index=excluded.rank_index`).bind(c,n,rankIndex(rank)),
    db.prepare('UPDATE roster SET state=?,revision=revision+1 WHERE campaign=? AND trainer=? AND changes()=1').bind(json(state),c,n),
    db.prepare(`UPDATE roster SET state=json_set(state,
      '$.trainer.hpCurrent',min(state->>'$.trainer.hpCurrent',state->>'$.trainer.hpMax'),
      '$.trainer.willCurrent',min(state->>'$.trainer.willCurrent',state->>'$.trainer.willMax'))
      WHERE campaign=? AND trainer=? AND changes()=1`).bind(c,n),
    db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1')
      .bind(c,account,(skillsOnly?'update_trainer_skills/':'update_trainer/')+id)
  ];
  if(portrait)statements.push(...attachPortrait(db,c,n,portrait));
  if(trainerType==='PG'){
    statements.push(db.prepare(`INSERT INTO scene_trainer_roll_profiles SELECT ?,?,? WHERE changes()=1
      ON CONFLICT(campaign,trainer) DO UPDATE SET profile=excluded.profile`).bind(c,n,roll));
    if(changedType)statements.push(
      db.prepare(`INSERT INTO batteries SELECT ?,?,100 WHERE changes()=1
        ON CONFLICT(campaign,trainer) DO UPDATE SET charge=coalesce(charge,100)`).bind(c,n),
      db.prepare(`INSERT INTO scene_positions SELECT ?,?,NULL,1,NULL WHERE changes()=1
        ON CONFLICT(campaign,trainer) DO UPDATE SET revision=revision+1`).bind(c,n),
      db.prepare(`INSERT INTO audio_positions(campaign,trainer,location)
      SELECT ?,?,(SELECT location FROM scene_positions WHERE campaign=? AND trainer=?) WHERE changes()=1
      ON CONFLICT(campaign,trainer) DO UPDATE SET location=excluded.location`).bind(c,n,c,n));
  }
  if(portrait||changedType||name!==row.name)statements.push(db.prepare(`UPDATE scene_master_state SET data=json_set(data,'$.revision',coalesce(data->>'$.revision',0)+1,'$.trainers',
    json((SELECT json_group_array(json(CASE WHEN CAST(value->>'$.id' AS INTEGER)=? THEN json_set(value,'$.name',?,'$.trainer_type',?) ELSE value END))
      FROM json_each(data,'$.trainers')))) WHERE campaign=? AND changes()=1 AND json_type(data,'$.trainers')='array'`).bind(n,name,trainerType,c));
  if(changedType&&trainerType==='PNG')statements.push(db.prepare(
    'DELETE FROM batteries WHERE campaign=? AND trainer=? AND changes()=1').bind(c,n));
  const [result]=await db.batch(statements);
  if(!result.meta.changes)fail(409,'TRAINER_CONFLICT','Verifica codice TRNR, account collegati e incontri aperti. Ricarica la scheda prima di riprovare.');
}

async function copySource(db:D1Database,c:string,id:number){
  const source=await db.prepare(`SELECT t.name,t.trnrCode,t.trainerType,s.master_sheet,r.revision,r.state,b.pokedollars
    FROM trainers t JOIN trainer_sheets s ON s.campaign=t.campaign AND s.trainer=t.id
    JOIN roster r ON r.campaign=t.campaign AND r.trainer=t.id
    JOIN trainer_balances b ON b.campaign=t.campaign AND b.trainer=t.id
    WHERE t.campaign=? AND t.id=? AND s.player_sheet IS NOT NULL`).bind(c,id)
    .first<{name:string;trnrCode:string|null;trainerType:string;master_sheet:string;state:string;revision:number;pokedollars:number}>();
  if(!source)fail(404,'TRAINER_NOT_AVAILABLE');
  const status=JSON.parse(source.master_sheet).trainerStatus;
  const {trainer,modules}=JSON.parse(source.state) as State;
  const stats={...status.baseStats??status.stats};
  for(const [k,value] of Object.entries(trainer.progression?.attributes??{}))stats[trainerAttributeFields[k]]=value;
  const settings=config(modules);
  if(source.trainerType==='PNG')delete settings.accessLevel;
  const form:Fields={...status,stats,socialStats:trainer.progression?.social??status.baseSocialStats??status.socialStats,
    publicNotes:trainer.publicNotes,pokedollars:source.pokedollars,pokelarConfig:settings,
    name:source.name.slice(0,247)+' (Copia)',trainerType:source.trainerType,
    trnrCode:(source.trnrCode??'TRNR').slice(0,56)+'-COPY-'+(10+crypto.getRandomValues(new Uint32Array(1))[0]%90),
    imageUrl:null,screensaverUrl:null};
  const srcSkills=trainer.progression?.skills;
  if(srcSkills&&Array.isArray(form.skillList))
    form.skillList=(form.skillList as Fields[]).map((entry)=>{
      const key=typeof entry.key==='string'?entry.key:'';
      return key in srcSkills?{...entry,value:srcSkills[key]}:entry;
    });
  return {form,revision:source.revision};
}

export async function createTrainer(db:D1Database,m:Member,account:string,req:Request,sourceId?:number){
  if(m.role!=='master')fail(403,'MASTER_REQUIRED');
  const c=m.campaignId,source=sourceId?await copySource(db,c,sourceId):null;
  const form=source?.form??object(await req.json());
  const name=text(form.name,255),trainerType=form.trainerType??'PG';
  if(!name||trainerType!=='PG'&&trainerType!=='PNG')fail(400,'INVALID_TRAINER_IDENTITY');
  const portrait=form.imageUrl?portraitId(form.imageUrl):null;
  if(form.screensaverUrl)fail(409,'INVALID_PERSONAL_MEDIA','Crea la scheda prima di associare immagini personali.');
  const slug=name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,'-').slice(0,12);
  const trnrCode=text(form.trnrCode,128).toUpperCase()||'TRNR-'+(slug||'AG')+'-'+(100+crypto.getRandomValues(new Uint32Array(1))[0]%900);
  const rank=text(form.rank,64)||'Principiante',index=rankIndex(rank);
  if(index===null)fail(400,'INVALID_RANK');
  const pg=trainerType==='PG';
  const stats=traits([...Object.values(trainerAttributeFields),'accuracy'],form.stats,{});
  const socialStats=traits(socialKeys,form.socialStats,{});
  for(const values of [stats,socialStats])for(const k of Object.keys(values))values[k]=Math.max(1,values[k]);
  const progress:ItemProgression={rank:null,attributes:{},social:{},pending:{attributes:0,social:0,skills:0},
    allocated:{},limits:{str:5,dex:5,vit:5,ins:5}};
  const {hp,will}=updateProgress(progress,index,stats,socialStats);
  const pokedollars=points(form.pokedollars??0),age=text(typeof form.age==='number'?String(form.age):form.age,64)||null;
  // New campaigns start without a module catalog and DEX is the module every trainer config needs: seed it here.
  await db.prepare(`INSERT INTO module_defs(campaign,code,definition) VALUES (?,?,?)
    ON CONFLICT(campaign,code) DO NOTHING`).bind(c,'DEX',JSON.stringify({moduleId:'DEX',displayName:'DEX',description:'',isEnabled:true,isSecret:false,sortOrder:10,config:{}})).run();
  const modules=await configureModules(db,c,pg?[initialAccess()]:[],object(form.pokelarConfig??{
    installableModuleIds:['DEX'],installedSlots:['DEX','',''],dexLevel:1
  }));
  const n=await db.prepare(`SELECT max(last)+1 id FROM (
    SELECT coalesce(max(trainer),0) last FROM trainer_sheets UNION ALL SELECT coalesce(max(id),0) FROM trainers)
    HAVING EXISTS(SELECT 1 FROM imports WHERE name='trainerSheets')`).first<number>('id');
  if(!n||!Number.isSafeInteger(n))fail(503,'TRAINER_IMPORT_REQUIRED');
  const state:State={trainer:{hpCurrent:source?hp:Math.min(hp,points(form.hpCurrent??4)),willCurrent:source?will:Math.min(will,points(form.willCurrent??4)),
    hpMax:hp,willMax:will,hungerPercent:100,publicNotes:text(form.publicNotes)||null,porygonInsideIds:[]},modules,pokemon:[]};
  const known=skills(form.skillList??[]);
  const trainerStatus={id:n,trnrCode,name,trainerType,rank,age,nature:text(form.nature)||null,concept:text(form.concept)||null,
    stats,socialStats,baseStats:stats,baseSocialStats:socialStats,...known,specializations:specializations(form.specializations??[]),
    pokedollars,isArchived:false,batteryPercent:pg?100:null,campaignEffects:[],...state.trainer};
  const player={trainerId:n,trnrCode,trainerType,trainerStatus,unavailableDomains:['archiveBundle','media']};
  const master={...player,linkedUsers:[],trainerStatus:{...trainerStatus,masterNotes:text(form.masterNotes)||null}};
  const summary={id:n,trnr_code:trnrCode,name,trainer_type:trainerType,age,rank_label:rank,is_archived:0,linked_emails:null};
  const bag=await snapshot({trainer:n,token:'',items:[]}),json=JSON.stringify;
  // The ID and TRNR code are rechecked in the same D1 batch as all dependent rows.
  const statements=[
    db.prepare(`INSERT INTO trainers SELECT ?,?,?,?,?,?,?
      WHERE EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE account=? AND campaignId=? AND revision=? AND role='master' AND status='active')
      AND ${pendingPortraitSQL}
      AND (? IS NULL OR EXISTS(SELECT 1 FROM roster WHERE campaign=? AND trainer=? AND revision=?))
      AND NOT EXISTS(SELECT 1 FROM trainers WHERE id=? OR (campaign=? AND trnrCode=? COLLATE NOCASE))
      AND NOT EXISTS(SELECT 1 FROM trainer_sheets WHERE trainer=? OR (campaign=? AND summary->>'$.trnr_code'=? COLLATE NOCASE))`)
      .bind(c,n,name,trainerType,trnrCode,rank,Number(pg),account,c,m.revision,portrait,portrait,c,account,sourceId??null,c,sourceId??null,source?.revision??null,n,c,trnrCode,n,c,trnrCode),
    db.prepare('INSERT INTO trainer_sheets SELECT ?,?,?,?,? WHERE changes()=1').bind(c,n,json(summary),json(master),json(player)),
    db.prepare("INSERT INTO item_progression SELECT ?,'trainer',?,? WHERE changes()=1").bind(c,n,json(progress)),
    db.prepare('INSERT INTO trainer_balances SELECT ?,?,? WHERE changes()=1').bind(c,n,pokedollars),
    db.prepare('INSERT INTO trainer_hunger_baseline SELECT ?,?,100 WHERE changes()=1').bind(c,n),
    db.prepare('INSERT INTO bags SELECT ?,?,?,? WHERE changes()=1').bind(c,n,bag.token,bag.items),
    db.prepare('INSERT INTO team_settings SELECT ?,?,?,NULL WHERE changes()=1').bind(c,n,index),
    db.prepare('INSERT INTO roster SELECT ?,?,0,? WHERE changes()=1').bind(c,n,json(state))
  ];
  if(portrait)statements.push(...attachPortrait(db,c,n,portrait));
  if(pg)statements.push(
    db.prepare('INSERT INTO batteries SELECT ?,?,100 WHERE changes()=1').bind(c,n),
    db.prepare('INSERT INTO scene_positions SELECT ?,?,NULL,1,NULL WHERE changes()=1').bind(c,n),
    db.prepare('INSERT INTO audio_positions(campaign,trainer) SELECT ?,? WHERE changes()=1').bind(c,n),
    db.prepare('INSERT INTO scene_trainer_roll_profiles SELECT ?,?,? WHERE changes()=1')
      .bind(c,n,json({stats,socialStats,rank,...known}))
  );
  statements.push(
    db.prepare("INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1").bind(c,account,(source?'duplicate_trainer/'+sourceId+'/':'create_trainer/')+n),
    db.prepare(`UPDATE scene_master_state SET data=json_set(data,'$.revision',coalesce(data->>'$.revision',0)+1,
      '$.trainers',json_insert(coalesce(data->'$.trainers','[]'),'$[#]',json(?)))
      WHERE campaign=? AND changes()=1`).bind(json({id:n,name,trainer_type:trainerType}),c)
  );
  const [result]=await db.batch(statements);
  if(!result.meta.changes)fail(409,'TRAINER_CONFLICT','Codice TRNR già utilizzato o elenco aggiornato. Riprova.');
  return {id:String(n),state};
}
