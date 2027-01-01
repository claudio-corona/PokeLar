import {campaignHealBlockMessage} from './battle-campaign-time.ts';
import {saveTrainer,deriveTrainer} from './trainer-editor.ts';
import {saveTrainerDex} from './trainer-sheets.ts';
import {planTeamScene,teamLockArgs,teamUnlockedSQL} from './team-scene.ts';
import {importedSelfPortraitUrl,personalPortraitUrl} from './portrait-media.ts';
import {changePersonalScreensaver,personalScreensaverUrl} from './screensaver-media.ts';
import {effectiveTrainerSkills,projectItemTraits,itemProgressionKeys,trainerAttributeFields,type ItemProgression} from './item-progression.ts';
import {defenseModeJoin,isDefensiveTrait,projectDefense,type DefensiveTraits} from './defensive-traits.ts';
import {config,type Module} from './devices.ts';
import {members,residualMembers} from './team.ts';
import {bag,reorder,snapshot,changeEquipment} from './inventory.ts';
import {entries} from './dex.ts';
import {fail,membershipSQL,type Env,type Member} from './auth.ts';

type Vitals={hpCurrent:number;willCurrent:number;hpMax:number;willMax:number};
type Pokemon=Vitals&{dbId:number;hpPercent:number;potionStabilized:boolean;isReserve:boolean;slotNumber:number;
  hungerPercent:number|null;happiness?:number;progression?:ItemProgression;notes:string|null;statusCondition:string};
type Entry={values:Pokemon;mega:boolean;transferBlock:string|null;healingBlock:number|null;porygon:boolean};
export type State={
  trainer:Vitals&{publicNotes:string|null;porygonInsideIds:string[];progression?:ItemProgression;hungerPercent?:number|null};
  modules:Module[];
  pokemon:Entry[];
};
type Fields=Record<string,unknown>;
function only(fields:Fields,allowed:string[]){
  if(!fields||typeof fields!=='object'||Array.isArray(fields)||Object.keys(fields).some(key=>!allowed.includes(key)))
    fail(400,'INVALID_FIELDS');
}
function number(v:unknown){
  if(typeof v!=='number'||!Number.isSafeInteger(v))fail(400,'INVALID_VALUE');
  return v;
}
function text(value:unknown){
  if(value!==null&&(typeof value!=='string'||value.length>100000))fail(400,'INVALID_TEXT');
  return value||null;
}
function applyVitals(stats:Vitals,body:Fields){
  for(const key of ['hp','will'] as const){
    const current=`${key}Current` as const;
    const max=`${key}Max` as const;
    const delta=key+'Delta';
    if(!(delta in body||current in body))continue;
    if(delta in body&&(current in body||Math.abs(number(body[delta]))!==1))fail(400,'INVALID_DELTA');
    const next=current in body?number(body[current]):stats[current]+number(body[delta]);
    stats[current]=Math.min(stats[max],Math.max(0,next));
  }
}
function equip(state:State,slots:unknown){
  if(!Array.isArray(slots)||slots.length!==3)fail(400,'INVALID_SLOTS');
  for(const module of state.modules)module.equippedSlot=null;
  slots.forEach((value,i)=>{
    if(value===null||value==='')return;
    if(typeof value!=='string')fail(400,'INVALID_MODULE');
    const key=value.trim().toUpperCase();
    const available=state.modules.filter(m=>m.enabled&&m.moduleId!=='ACCESS');
    const module=(key==='NERO'?available.find(m=>m.moduleId==='ROCKET'):undefined)??available.find(m=>m.moduleId===key);
    if(!module||module.equippedSlot)fail(409,'MODULE_UNAVAILABLE','Modulo non posseduto, disabilitato o duplicato.');
    module.equippedSlot=i+1;
  });
}
function trainer(state:State,data:Fields,sync:boolean,trainerId:string){
  only(data,sync?['borsaItems','expectedInventoryToken','expectedTrainerId','installedSlots','trainerStatus','porygonInsideIds']:
    ['hpCurrent','willCurrent','hpMax','willMax','publicNotes','porygonInsideIds']);
  if('expectedTrainerId' in data&&data.expectedTrainerId!==Number(trainerId))fail(409,'INVALID_TRAINER');
  if('installedSlots' in data)equip(state,data.installedSlots);
  const fields=sync?(data.trainerStatus??{}) as Fields:data;
  if(sync)only(fields,['hpCurrent','willCurrent','hpMax','willMax']);
  applyVitals(state.trainer,fields);
  if('publicNotes' in fields)state.trainer.publicNotes=text(fields.publicNotes);
  if('porygonInsideIds' in data){
    const ids=data.porygonInsideIds;
    const allowed=state.pokemon.filter(p=>p.porygon&&!p.values.isReserve).map(p=>'db-pkmn-'+p.values.dbId);
    if(!Array.isArray(ids)||ids.length>6||new Set(ids).size!==ids.length||ids.some(id=>!allowed.includes(id)))fail(400,'INVALID_PORYGON');
    state.trainer.porygonInsideIds=ids;
  }
}
export function moveToSlot(state:State,entry:Entry,data:Fields){
  only(data,['isReserve','slotNumber']);
  const reserve=data.isReserve;
  if(typeof reserve!=='boolean')fail(400,'INVALID_DESTINATION');
  if(entry.transferBlock)fail(409,'TRANSFER_BLOCKED',entry.transferBlock);
  const group=state.pokemon.filter(p=>p.values.isReserve===reserve);
  const others=group.filter(p=>p!==entry);
  if(!reserve&&others.length>=6)fail(400,'TEAM_FULL','Squadra piena (max 6 Pokémon attivi).');
  const slot=data.slotNumber==null?Math.max(0,...group.map(p=>p.values.slotNumber))+1:number(data.slotNumber);
  if(slot<1||!Number.isSafeInteger(slot)||(!reserve&&slot>12)||others.some(p=>p.values.slotNumber===slot))
    fail(409,'INVALID_SLOT','Slot non disponibile.');
  entry.values.isReserve=reserve;
  entry.values.slotNumber=slot;
  if(reserve)state.trainer.porygonInsideIds=(state.trainer.porygonInsideIds??[]).filter(id=>id!=='db-pkmn-'+entry.values.dbId);
}
function orderTeam(state:State,data:Fields){
  only(data,['order']);
  if(!Array.isArray(data.order))fail(400,'INVALID_ORDER');
  const remaining=new Map(state.pokemon.map(entry=>[entry.values.dbId,entry]));
  let changed=false;
  for(const item of data.order){
    only(item,['id','slotNumber','isReserve']);
    const entry=remaining.get(number(item.id));
    if(!entry||number(item.slotNumber)<1||typeof item.isReserve!=='boolean')fail(409,'INVALID_ORDER','Ordine squadra non valido.');
    remaining.delete(item.id);
    if(entry.values.slotNumber===item.slotNumber&&entry.values.isReserve===item.isReserve)continue;
    if(entry.values.isReserve!==item.isReserve&&entry.transferBlock)fail(409,'TRANSFER_BLOCKED',entry.transferBlock);
    Object.assign(entry.values,{slotNumber:item.slotNumber,isReserve:item.isReserve});
    changed=true;
  }
  // Validate the final state, allowing slot swaps and accounting for omitted members.
  const used=new Set<string>(),active=new Set<string>();
  for(const {values} of state.pokemon){
    const key=Number(values.isReserve)+'/'+values.slotNumber;
    if(used.has(key))fail(409,'INVALID_SLOT','Slot duplicato.');
    used.add(key);
    if(!values.isReserve)active.add('db-pkmn-'+values.dbId);
  }
  if(active.size>6)fail(409,'TEAM_FULL','Squadra piena.');
  state.trainer.porygonInsideIds=(state.trainer.porygonInsideIds??[]).filter(id=>active.has(id));
  return changed;
}

function pokemon(entry:Entry,data:Fields){
  only(data,['hpCurrent','hpDelta','willCurrent','willDelta','statusCondition','hungerPercent','notes']);
  if(entry.mega&&Object.keys(data).some(k=>k!=='notes'&&k!=='hungerPercent'))fail(409,'MEGA_ACTIVE');
  const p=entry.values;
  const before=p.hpCurrent;
  applyVitals(p,data);
  if(entry.healingBlock!==null&&p.hpCurrent>before)fail(409,'HEAL_BLOCK',campaignHealBlockMessage(entry.healingBlock));
  if((before>0)!==(p.hpCurrent>0))p.potionStabilized=false;
  p.hpPercent=Math.round(100*p.hpCurrent/p.hpMax);
  if('notes' in data)p.notes=text(data.notes);
  if('hungerPercent' in data)p.hungerPercent=data.hungerPercent===null?null:Math.max(0,Math.min(100,number(data.hungerPercent)));
  if('statusCondition' in data){
    if(typeof data.statusCondition!=='string'||data.statusCondition.length>255)fail(400,'INVALID_CONDITION');
    p.statusCondition=data.statusCondition;
  }
  return {hpCurrent:p.hpCurrent,hpMax:p.hpMax,willCurrent:p.willCurrent,willMax:p.willMax,healingOverride:null};
}

export const rosterEffectsSQL=`SELECT CAST(j.value->>'$.id' AS INTEGER) id,CAST(j.value->>'$.pokemon_id' AS INTEGER) pokemon,
    j.value->>'$.item_name' item,j.value->>'$.effect_json' effect,CAST(j.value->>'$.expire_hour' AS INTEGER) expires
    FROM campaign_clock k,json_each(k.effects) j WHERE k.campaign=? AND (json_extract(j.value->>'$.effect_json','$.type') IN ('satiety','healingBlock','campaignFlag')
      OR json_extract(j.value->>'$.effect_json','$.type') IN ('campaignTrait','rareCandy')
        AND json_extract(j.value->>'$.effect_json','$.stat') IN ('defense','specialDefense','baseHp','willMax','tough','cool','beauty','cute','clever','str','dex','spe','vit','ins'))
    AND j.value->>'$.state'='active' AND (k.hour IS NULL OR j.value->>'$.expire_hour' IS NULL OR CAST(j.value->>'$.expire_hour' AS INTEGER)>k.hour)`;
export type RosterEffect={id:number;pokemon:number|null;item:string;effect:string;expires:number|null};
export type RosterProgression={kind:string;subject:number;profile:string};
export type RosterDefense=DefensiveTraits & {pokemon:number};

export function projectRoster(trainerStatus:Fields|null,pokemonCards:Fields[],clock:{hour:number|null}|null,
  effects:RosterEffect[],defenses:RosterDefense[],progressions:RosterProgression[]){
  const byId=new Map(pokemonCards.map(card=>[card.dbId,card]));
  const targets=trainerStatus?[trainerStatus,...pokemonCards]:pokemonCards;
  const bySubject=new Map<unknown,RosterProgression>(progressions.map(row=>[row.kind==='trainer'?'trainer':row.subject,row]));
  if(clock){
    if(trainerStatus)trainerStatus.campaignHour=clock.hour;
    for(const target of targets){
      if(Array.isArray(target.campaignEffects)){
        target.campaignEffects=target.campaignEffects.filter(record=>
          !['satiety','healingBlock','campaignFlag'].includes(record.effect?.type) && !isDefensiveTrait(record.effect??{})
          && !(['campaignTrait','rareCandy'].includes(record.effect?.type)&&['baseHp','willMax',...itemProgressionKeys].includes(record.effect?.stat)));
      }
    }
  }
  for(const effect of effects){
    const target=effect.pokemon===null?trainerStatus:byId.get(effect.pokemon);
    if(!target)continue;
    const existing=Array.isArray(target.campaignEffects)?target.campaignEffects:[];
    target.campaignEffects=[...existing,{id:effect.id,item:effect.item,effect:JSON.parse(effect.effect),expires:effect.expires}];
  }
  for(const base of defenses){
    const target=byId.get(base.pokemon);
    if(!target)continue;
    const active=Array.isArray(target.campaignEffects)?target.campaignEffects.map(record=>record.effect):[];
    target.derived={...target.derived as Fields,...projectDefense(base,active)};
  }
  for(const target of targets){
    const baseline=bySubject.get(target===trainerStatus?'trainer':target.dbId);
    const progression=(target.progression??(baseline?JSON.parse(baseline.profile):undefined)) as ItemProgression|undefined;
    if(!progression)continue;
    const active=Array.isArray(target.campaignEffects)?target.campaignEffects.map(record=>record.effect):[];
    const pokemon=target!==trainerStatus;
    target.socialStats={...target.socialStats as Fields,...projectItemTraits(progression,active,'social',pokemon)};
    const attributes=projectItemTraits(progression,active,'attributes',pokemon);
    const stats={...target.stats as Fields},baseStats={...target.baseStats as Fields};
    const derived={...target.derived as Fields};
    for(const [key,related] of [['str',['physicalClash']],['dex',['initiative','evasion']],['spe',['specialClash']],['vit',[]],['ins',['moveLimit']]] as const){
      const field=pokemon?key:trainerAttributeFields[key],value=attributes[key];
      if(typeof value!=='number')continue;
      const previous=typeof stats[field]==='number'?stats[field]:value;
      stats[field]=value;
      baseStats[field]=progression.attributes[key];
      for(const name of related){
        if(typeof derived[name]==='number')derived[name]+=value-previous;
      }
    }
    target.stats=stats;
    target.baseStats=baseStats;
    if(typeof target.hpMax==='number')derived.maxHp=target.hpMax;
    if(typeof target.willMax==='number')derived.maxWill=target.willMax;
    target.derived=derived;
    target.baseSocialStats={...target.baseSocialStats as Fields,...progression.social};
    target.pendingProgression=progression.pending;
    delete target.progression;
  }
}

export async function sheet(env:Env,m:Member,state:State,id:string,teamVersion:number){
  const column=m.role==='master'?'master_sheet':'player_sheet';
  let base=await env.DB.prepare(`SELECT ${column},
    (SELECT rank FROM trainers t WHERE t.campaign=trainer_sheets.campaign AND t.id=trainer_sheets.trainer) liveRank,
    (SELECT charge FROM batteries b WHERE b.campaign=trainer_sheets.campaign AND b.trainer=trainer_sheets.trainer) charge,
    (SELECT settings->>'$.defenseMode' FROM rules WHERE campaign=trainer_sheets.campaign) mode FROM trainer_sheets WHERE campaign=? AND trainer=?
    AND EXISTS(SELECT 1 FROM imports WHERE name='trainerSheets')`).bind(m.campaignId,id).first<Record<string,string>>();
  let residual=false;
  if(!base?.[column]){
    // Residuo di eliminazione parziale: la scheda è sparita ma la riga allenatore e il roster
    // restano. Il Master può comunque aprire la vista (sola lettura ed eliminazione); lo specchio
    // viene ricostruito dalla riga trainers, i valori vivi dal roster.
    if(m.role!=='master')fail(503,'TRAINER_IMPORT_REQUIRED');
    const live=await env.DB.prepare('SELECT name,trnrCode,trainerType,rank FROM trainers WHERE campaign=? AND id=?')
      .bind(m.campaignId,id).first<{name:string;trnrCode:string|null;trainerType:string;rank:string}>();
    if(!live)fail(404,'TRAINER_NOT_AVAILABLE');
    base={[column]:JSON.stringify({trainerId:Number(id),trnrCode:live.trnrCode,trainerType:live.trainerType,trainerStatus:{name:live.name,trnrCode:live.trnrCode,trainerType:live.trainerType,rank:live.rank},members:[],pokelarConfig:{installedSlots:[]}})};
    residual=true;
  }
  const trainer=JSON.parse(base[column]) as {trainerStatus:Fields;members:Pokemon[];pokelarConfig:{installedSlots:string[]}};
  // Il rango vivo (colonna trainers, come rank_label in PHP) prevale sullo specchio della scheda.
  if(typeof base.liveRank==='string')trainer.trainerStatus.rank=base.liveRank;
  const [inventory,pokedexUpdates,clock,effects,defenses,progressions,balance,portrait,screensaver]=await Promise.all([
    bag(env.DB,m.campaignId,id),entries(env.DB,m.campaignId,id),
    env.DB.prepare('SELECT hour FROM campaign_clock WHERE campaign=?').bind(m.campaignId).first<{hour:number|null}>(),
    env.DB.prepare(`${rosterEffectsSQL}
    AND ((j.value->>'$.pokemon_id' IS NULL AND CAST(j.value->>'$.trainer_id' AS INTEGER)=CAST(? AS INTEGER))
      OR EXISTS(SELECT 1 FROM holders h WHERE h.campaign=k.campaign AND h.trainer=? AND h.pokemon=CAST(j.value->>'$.pokemon_id' AS INTEGER)))`)
    .bind(m.campaignId,id,id).all<RosterEffect>(),
    env.DB.prepare(`SELECT d.* FROM defensive_traits d ${defenseModeJoin}
      JOIN holders h ON h.campaign=d.campaign AND h.pokemon=d.pokemon WHERE d.campaign=? AND h.trainer=?`)
      .bind(m.campaignId,id).all<RosterDefense>(),
    env.DB.prepare(`SELECT kind,subject,profile FROM item_progression p WHERE p.campaign=? AND
      ((p.kind='trainer' AND p.subject=?) OR (p.kind='pokemon' AND EXISTS(
         SELECT 1 FROM holders h WHERE h.campaign=p.campaign AND h.trainer=? AND h.pokemon=p.subject)))`)
      .bind(m.campaignId,id,id).all<RosterProgression>(),
    env.DB.prepare('SELECT pokedollars FROM trainer_balances WHERE campaign=? AND trainer=?')
      .bind(m.campaignId,id).first<number>('pokedollars'),
    env.DB.prepare(`SELECT asset,1 has_override FROM scene_portrait_overrides WHERE campaign=? AND trainer=?
      UNION ALL
      SELECT NULL asset,0 has_override FROM scene_portraits p WHERE p.campaign=? AND p.trainer=?
        AND NOT EXISTS(SELECT 1 FROM scene_portrait_overrides o WHERE o.campaign=p.campaign AND o.trainer=p.trainer)
      LIMIT 1`)
      .bind(m.campaignId,id,m.campaignId,id).first<{asset:number|null;has_override:number}>(),
    env.DB.prepare('SELECT asset,preset FROM scene_screensaver_overrides WHERE campaign=? AND trainer=?')
      .bind(m.campaignId,id).first<{asset:number|null;preset:string|null}>()
  ]);
  Object.assign(trainer,{teamVersion,pokedexUpdates,borsaItems:inventory.items,inventorySnapshotToken:inventory.token});
  Object.assign(trainer.trainerStatus,state.trainer);
  // Il profilo è la fonte autorevole di attributi, statistiche sociali e skill:
  // lo specchio della scheda (master e player) viene derivato da qui, così le due
  // viste leggono sempre gli stessi valori senza azzerare quelli storici.
  const trainerProg=progressions.results.find((p)=>p.kind==='trainer');
  if(trainerProg){
    try{
      const prog=JSON.parse(trainerProg.profile) as ItemProgression;
      const status=trainer.trainerStatus;
      const stats={...(status.stats as Record<string,number>??{})};
      for(const [key,value] of Object.entries(prog.attributes??{})){
        const field=trainerAttributeFields[key];
        if(field)stats[field]=value;
      }
      status.stats=stats;
      status.socialStats={...(status.socialStats as Record<string,number>??{}),...(prog.social??{})};
      const sheetSkills=status.skills&&typeof status.skills==='object'&&!Array.isArray(status.skills)
        ?status.skills as Record<string,number> : {};
      const skills=effectiveTrainerSkills(prog.skills,sheetSkills);
      status.skills=skills;
      if(Array.isArray(status.skillList))status.skillList=(status.skillList as Fields[]).map((entry)=>{
        const key=typeof entry.key==='string'?entry.key:'';
        return key in skills?{...entry,value:skills[key]}:entry;
      });
    }catch{}
  }
  trainer.trainerStatus.batteryPercent=base.charge==null?null:Number(base.charge);
  if(balance!==null)trainer.trainerStatus.pokedollars=balance;
  if(portrait){
    trainer.trainerStatus.imageUrl=portrait.has_override
      ? (portrait.asset===null?null:personalPortraitUrl(portrait.asset))
      : (m.role==='master'?'/api/media/admin/portrait/'+id:importedSelfPortraitUrl);
  }
  if(screensaver)trainer.trainerStatus.screensaverUrl=screensaver.asset===null?screensaver.preset:personalScreensaverUrl(screensaver.asset);
  trainer.pokelarConfig=config(state.modules);
  trainer.members=residual?await residualMembers(env.DB,m,id,inventory):await members(env.DB,m,id,state,inventory);
  projectRoster(trainer.trainerStatus,trainer.members,clock,effects.results,defenses.results,progressions.results);
  deriveTrainer(trainer.trainerStatus,base.mode??'tabletop');
  trainer.members.sort((a,b)=>Number(a.isReserve)-Number(b.isReserve)||a.slotNumber-b.slotNumber);
  return {trainer};
}

export async function roster(env:Env,m:Member,account:string,req:Request,path:string,notify:(id:string,scene:boolean)=>void){
  const admin=/^\/admin\/trainers\/(\d+)$/.exec(path);
  const skillAdmin=/^\/admin\/trainers\/([1-9]\d*)\/skills$/.exec(path);
  const dexAdmin=/^\/admin\/trainers\/([1-9]\d*)\/pokedex$/.exec(path);
  const equipAdmin=/^\/admin\/inventory\/([1-9]\d*)\/equip$/.exec(path);
  const orderAdmin=/^\/admin\/trainers\/([1-9]\d*)\/pokemon\/reorder$/.exec(path);
  if((admin||skillAdmin||equipAdmin||orderAdmin||dexAdmin)&&m.role!=='master')fail(403,'MASTER_REQUIRED');
  if(orderAdmin&&req.method!=='PATCH')fail(405,'METHOD');
  if((skillAdmin||dexAdmin)&&req.method!=='PUT')fail(405,'METHOD');
  let id=admin?.[1]??skillAdmin?.[1]??dexAdmin?.[1]??orderAdmin?.[1]??m.trainerId;
  let pid:number|undefined;
  if(equipAdmin){
    if(req.method!=='POST')fail(405,'METHOD');
    pid=number((await req.json<Fields>()).pokemonId);
    const owner=await env.DB.prepare('SELECT trainer FROM holders WHERE campaign=? AND pokemon=?')
      .bind(m.campaignId,pid).first<{trainer:number}>();
    if(!owner)fail(404,'POKEMON_NOT_AVAILABLE');
    id=String(owner.trainer);
  }
  if(!id){
    if(req.method==='GET'&&path==='/trainers/me')return {trainer:null};
    fail(403,'TRAINER_REQUIRED');
  }
  const row=await env.DB.prepare('SELECT revision,state FROM roster WHERE campaign=? AND trainer=?')
    .bind(m.campaignId,id).first<{revision:number;state:string}>();
  if(!row&&admin&&req.method==='GET'){
    const archived=await env.DB.prepare(`SELECT master_sheet FROM trainer_sheets WHERE campaign=? AND trainer=?
      AND player_sheet IS NULL AND EXISTS(SELECT 1 FROM imports WHERE name='trainerSheets')`)
      .bind(m.campaignId,id).first<string>('master_sheet');
    if(archived)return {trainer:JSON.parse(archived)};
  }
  if(!row)fail(404,'TRAINER_NOT_AVAILABLE');
  const state:State=JSON.parse(row.state);
  if(req.method==='GET'){
    if(path==='/trainers/me/modules')return {modules:state.modules};
    if(admin||path==='/trainers/me')return sheet(env,m,state,id,row.revision);
  }
  if(dexAdmin){
    const result=await sheet(env,m,state,id,row.revision);
    if(await saveTrainerDex(env.DB,m,account,id,row.revision,req)){
      notify(id,false);
      Object.assign(result.trainer,{teamVersion:row.revision+1,pokedexUpdates:await entries(env.DB,m.campaignId,id)});
    }
    return result;
  }
  if(admin||skillAdmin){
    if(req.method!=='PUT')fail(405,'METHOD');
    await saveTrainer(env.DB,m,account,id,row.revision,state,req,!!skillAdmin);
    notify(id,true);
    const saved=await env.DB.prepare('SELECT revision,state FROM roster WHERE campaign=? AND trainer=?')
      .bind(m.campaignId,id).first<{revision:number;state:string}>();
    if(!saved)fail(404,'TRAINER_NOT_AVAILABLE');
    return sheet(env,m,JSON.parse(saved.state),id,saved.revision);
  }
  const match=/^\/trainers\/me\/pokemon\/([1-9]\d*)\/(vitals|transfer)$/.exec(path);
  let layout:Awaited<ReturnType<typeof reorder>>|undefined;
  let result:object={trainerId:Number(id)};
  const transfer=match?.[2]==='transfer';
  const previous=new Map((transfer||orderAdmin?state.pokemon:[]).map(({values})=>[values.dbId,values.isReserve]));
  if(orderAdmin){
    if(!orderTeam(state,await req.json<Fields>()))return {};
    result={};
  }else if(equipAdmin||match&&req.method===(transfer?'POST':'PATCH')){
    const entry=state.pokemon.find(p=>p.values.dbId===(pid??Number(match?.[1])));
    if(!entry)fail(404,'POKEMON_NOT_AVAILABLE');
    if(transfer){
      moveToSlot(state,entry,await req.json<Fields>());
      const profile=await env.DB.prepare('SELECT porygon FROM profiles WHERE campaign=? AND pokemon=?')
        .bind(m.campaignId,entry.values.dbId).first<{porygon:number}>();
      entry.porygon=!!profile?.porygon;
      result=await sheet(env,m,state,id,row.revision+1);
    }else{
      const data:Fields=equipAdmin?{heldInventoryId:Number(equipAdmin[1])}:await req.json<Fields>();
      if(data&&typeof data==='object'&&'heldInventoryId' in data){
        const equipment=await changeEquipment(env.DB,m.campaignId,id,entry.values.dbId,data.heldInventoryId);
        layout=equipment.layout;
        Object.assign(entry.values,equipment.fields);
        delete data.heldInventoryId;
        delete data.heldItemName;
        delete data.heldItemId;
      }
      if(data&&typeof data==='object'&&('hpCurrent' in data||'hpDelta' in data)){
        const block=await env.DB.prepare(`SELECT max(CAST(e.value->>'$.expire_hour' AS INTEGER)) expiry
          FROM campaign_clock k,json_each(k.effects) e WHERE k.campaign=?
            AND CAST(e.value->>'$.pokemon_id' AS INTEGER)=? AND e.value->>'$.state'='active'
            AND json_extract(e.value->>'$.effect_json','$.type')='healingBlock'
            AND (k.hour IS NULL OR CAST(e.value->>'$.expire_hour' AS INTEGER)>k.hour)`)
          .bind(m.campaignId,entry.values.dbId).first<{expiry:number|null}>();
        entry.healingBlock=block?.expiry??null;
      }
      result=pokemon(entry,data);
    }
  }else if((req.method==='POST'&&path==='/trainers/me/sync')||(req.method==='PATCH'&&path==='/trainers/me/vitals')){
    const data=await req.json<Fields>();
    if(path.endsWith('/sync')&&data&&Object.keys(data).length===1&&'screensaverUrl' in data)
      return changePersonalScreensaver(env,m,account,req,()=>notify(id,false),true,data.screensaverUrl);
    trainer(state,data,path.endsWith('/sync'),id);
    if('borsaItems' in data)layout=await reorder(env.DB,m.campaignId,id,data);
  }else fail(501,'NOT_MIGRATED');
  const changes:D1PreparedStatement[]=[];
  if(layout){
    const value=await snapshot(layout);
    changes.push(env.DB.prepare('UPDATE bags SET items=?,token=? WHERE campaign=? AND trainer=? AND changes()=1')
      .bind(value.items,value.token,m.campaignId,id));
  }
  const moved=state.pokemon.filter(({values:p})=>previous.has(p.dbId)&&p.isReserve!==previous.get(p.dbId));
  let scene:Awaited<ReturnType<typeof planTeamScene>>|undefined;
  if(moved.length){
    const holders=await env.DB.prepare('SELECT pokemon,name FROM holders WHERE campaign=? AND trainer=? AND blocked IS NULL')
      .bind(m.campaignId,id).all<{pokemon:number;name:string}>();
    const names=new Map(holders.results.map(h=>[h.pokemon,h.name]));
    scene=await planTeamScene(env.DB,m.campaignId,moved.map(({values:p})=>{
      const name=names.get(p.dbId);
      if(!name)fail(409,'POKEMON_NOT_AVAILABLE');
      return {id:p.dbId,name,trainer:Number(id),reserve:p.isReserve};
    }));
  }
  const lock=transfer||orderAdmin;
  const [saved]=await env.DB.batch([
    env.DB.prepare(`UPDATE roster SET revision=revision+1,state=? WHERE campaign=? AND trainer=? AND revision=?
      AND (? IS NULL OR EXISTS(SELECT 1 FROM bags WHERE campaign=? AND trainer=? AND token=?))
      ${lock?'AND '+teamUnlockedSQL:''} ${scene?'AND '+scene.guard:''}
      AND EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE account=? AND campaignId=? AND revision=? AND ((role='master' AND ?=1) OR trainerId=?) AND status='active')`)
      .bind(JSON.stringify(state),m.campaignId,id,row.revision,layout?.token??null,m.campaignId,id,layout?.token??null,
        ...(lock?teamLockArgs(m.campaignId,null,Number(id),transfer?Number(match?.[1]):null):[]),...(scene?.params??[]),
        account,m.campaignId,m.revision,Number(!!(equipAdmin||orderAdmin)),id),
    ...changes,
    env.DB.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()>0').bind(m.campaignId,account,path),
    ...(scene?.writes??[])
  ]);
  if(!saved.meta.changes)fail(409,'ROSTER_STALE','Scheda modificata. Riaprila prima di salvare.');
  if(layout||transfer||orderAdmin)notify(id,!!scene);
  if(equipAdmin)return sheet(env,m,state,id,row.revision+1);
  return result;
}
