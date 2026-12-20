import {fail,hash,membershipSQL,type Member} from './auth.ts';
import {
  BATTLE_CONDITIONS,
  CONDITION_CATALOG,
  CORE_FIELD_PRESETS,
  computeDamageWithWeather,
  conditionBlockedByField,
  orderedTurnKeys,
  rollBattlePool,
  type BattleRoll
} from './battle-rules.ts';

export type BattleStatus='draft'|'active'|'paused'|'ended';

type FieldEffect={
  key:string;presetId?:string;name:string;kind:string;rounds:number|null;team:string;secret:boolean;description?:string;
};
type BattleConditionRecord={
  id:string;origin:string;appliedRound:number|null;successes:number;iceHp:number|null;expiresRound:number|null;
};
type BattleParticipant={
  key:string;team:string;kind:'trainer'|'pokemon';sourceId:number;isPlayer:boolean;isPokemon:boolean;
  trainerId:number|null;pokemonId:number|null;active:boolean;visible:boolean;publicName:string;name:string;
  owner?:string;photo?:string;appearance?:string;initiative:number|null;initiativeBase?:number;
  turnOrder?:number;inArena?:boolean;pendingArena?:boolean;coverTurnDeferred?:boolean;
  manualOutOfRange?:boolean;outOfRange?:string[];types?:string;hpCurrent?:number;hpMax?:number;
  willCurrent?:number;willMax?:number;defense?:number;specialDefense?:number;
};
type PendingAction={
  id:string;key:string;trainerId:number;kind:string;label:string;note:string;targets:string[];
  roll?:BattleRoll;actionKey?:string;actionCost?:number;countsAction?:boolean;
  move?:{name?:string;type?:string;category?:string;power?:number};
  damageByTarget?:Record<string,{damage:number;typeMod:number|null;beforeDefense:number;weatherMod:number;screenMod:number}>;
  condition?:string;createdAt:string;
};
type BattleState={
  round:number;activeKey:string|null;turnSequence:number;official:boolean;sceneEnded:boolean;
  allowNormal:boolean;description:string;notes:string;registerDex:boolean;location:string;outcome:string;
  moduleRules:Record<string,string>;
  combatRules:{actionLimit:number;autoPass:boolean;autoRoll:boolean;damageMode:'standard'|'average'|'maximum'|'lucky'};
  participants:Record<string,BattleParticipant>;
  effects:Record<string,FieldEffect>;
  pending:Record<string,PendingAction>;
  conditions:Record<string,Record<string,BattleConditionRecord>>;
  awards:Record<string,number>;
  roundActions:Record<string,number>;
  will:Record<string,{painIgnored:number;spentLast:boolean;roundMode:'reroll'|'fate'|null;round:number}>;
  obedience:Record<string,string>;
};
type BattleRow={id:number;campaign:string;name:string;status:BattleStatus;revision:number;state_json:string;created_at:string;updated_at:string};
type EventRow={id:number;round_number:number;data_json:string;created_at:string};
type RosterState={
  trainer:{hpCurrent:number;hpMax:number;willCurrent:number;willMax:number};
  pokemon:{values:{dbId:number;name?:string;species?:string;hpCurrent:number;hpMax:number;willCurrent:number;willMax:number;type1?:string;type2?:string;def?:number;spd?:number}}[];
};
type Body=Record<string,unknown>;

const UNMIGRATED_SUBMIT_KINDS=new Set(['capture','mega','item','held','switcher']);
const ALLOWED_STATUS_TRANSITIONS:Record<string,BattleStatus[]>={
  start:['draft'],
  pause:['active'],
  resume:['paused'],
  end:['active','paused','draft']
};

function defaultState():BattleState{
  return {
    round:1,activeKey:null,turnSequence:0,official:false,sceneEnded:false,
    allowNormal:true,description:'',notes:'',registerDex:true,location:'',outcome:'',
    moduleRules:{DEX:'approval',MED:'approval',SCAN:'approval',TRACE:'approval'},
    combatRules:{actionLimit:3,autoPass:false,autoRoll:false,damageMode:'standard'},
    participants:{},effects:{},pending:{},conditions:{},awards:{},roundActions:{},will:{},obedience:{}
  };
}

function activeWeather(state:BattleState):string|null{
  for(const eff of Object.values(state.effects)){
    if(eff.kind==='weather')return eff.presetId??eff.name.toLowerCase();
  }
  return null;
}
function activeTerrain(state:BattleState):string|null{
  for(const eff of Object.values(state.effects)){
    if(eff.kind==='terrain')return eff.presetId??eff.name.toLowerCase();
  }
  return null;
}
function isTrickRoom(state:BattleState):boolean{
  return Object.values(state.effects).some(eff=>eff.kind==='trick-room'||eff.presetId==='trick-room');
}
function hasScreen(state:BattleState,team:string,id:'reflect'|'light-screen'):boolean{
  return Object.values(state.effects).some(eff=>eff.presetId===id&&eff.team===team);
}

function cleanText(val:unknown,max=1000):string{
  return typeof val==='string'?val.trim().slice(0,max):'';
}
function reqInt(val:unknown,min:number,max:number,code='INVALID_NUMBER'):number{
  if(typeof val!=='number'||!Number.isSafeInteger(val)||val<min||val>max)fail(400,code);
  return val;
}
async function readJson(req:Request):Promise<Body>{
  const raw=await req.json<unknown>();
  if(!raw||typeof raw!=='object'||Array.isArray(raw))fail(400,'INVALID_BODY');
  return raw as Body;
}

function playerMemberIds(state:BattleState):number[]{
  const set=new Set<number>();
  for(const p of Object.values(state.participants)){
    if(p.isPlayer&&p.trainerId!==null)set.add(p.trainerId);
  }
  return [...set].sort((a,b)=>a-b);
}

function syncSideEffectStatements(
  db:D1Database,
  campaign:string,
  battleId:number,
  name:string,
  status:BattleStatus,
  state:BattleState,
  guardNonce?:string
):D1PreparedStatement[]{
  const guard=guardNonce?' AND EXISTS(SELECT 1 FROM battle_encounters WHERE campaign=? AND id=? AND last_nonce=?)':'';
  const guardArgs=guardNonce?[campaign,battleId,guardNonce]:[];
  const insertGuard=guardNonce?' WHERE EXISTS(SELECT 1 FROM battle_encounters WHERE campaign=? AND id=? AND last_nonce=?)':'';
  const members=playerMemberIds(state);
  const ops:D1PreparedStatement[]=[
    db.prepare(`DELETE FROM battle_memberships WHERE campaign=? AND battle=?${guard}`).bind(campaign,battleId,...guardArgs),
    ...members.map(tid=>db.prepare(`INSERT INTO battle_memberships(campaign,battle,trainer) SELECT ?,?,?${insertGuard}`).bind(campaign,battleId,tid,...guardArgs)),
    guardNonce
      ?db.prepare(`INSERT INTO audio_encounters(campaign,id,name,status,started,ended,ending)
        SELECT ?,?,?,?,CASE WHEN ?='active' THEN unixepoch() ELSE NULL END,CASE WHEN ?='ended' THEN unixepoch() ELSE NULL END,NULL
        WHERE EXISTS(SELECT 1 FROM battle_encounters WHERE campaign=? AND id=? AND last_nonce=?)
        ON CONFLICT(campaign,id) DO UPDATE SET name=excluded.name,status=excluded.status,
          started=coalesce(audio_encounters.started,excluded.started),
          ended=CASE WHEN excluded.status='ended' THEN unixepoch() ELSE NULL END`)
        .bind(campaign,battleId,name,status,status,status,campaign,battleId,guardNonce)
      :db.prepare(`INSERT INTO audio_encounters(campaign,id,name,status,started,ended,ending)
        VALUES(?,?,?,?,CASE WHEN ?='active' THEN unixepoch() ELSE NULL END,CASE WHEN ?='ended' THEN unixepoch() ELSE NULL END,NULL)
        ON CONFLICT(campaign,id) DO UPDATE SET name=excluded.name,status=excluded.status,
          started=coalesce(audio_encounters.started,excluded.started),
          ended=CASE WHEN excluded.status='ended' THEN unixepoch() ELSE NULL END`)
        .bind(campaign,battleId,name,status,status,status),
    db.prepare(`DELETE FROM audio_participants WHERE campaign=? AND battle=?${guard}`).bind(campaign,battleId,...guardArgs),
    ...members.map(tid=>db.prepare(`INSERT INTO audio_participants(campaign,battle,trainer) SELECT ?,?,?${insertGuard}`).bind(campaign,battleId,tid,...guardArgs)),
    db.prepare(`DELETE FROM scene_battle_subjects WHERE campaign=? AND battle=?${guard}`).bind(campaign,battleId,...guardArgs)
  ];
  if(status==='active'||status==='paused'||(status==='ended'&&!state.sceneEnded)){
    const seen=new Set<string>();
    for(const p of Object.values(state.participants)){
      if(p.sourceId>0&&!p.key.startsWith('npc:')){
        const k=`${p.kind}:${p.sourceId}`;
        if(!seen.has(k)){
          seen.add(k);
          ops.push(db.prepare(`INSERT OR IGNORE INTO scene_battle_subjects(campaign,battle,kind,subject) SELECT ?,?,?,?${insertGuard}`)
            .bind(campaign,battleId,p.kind,p.sourceId,...guardArgs));
        }
      }
      if(p.trainerId!==null&&p.trainerId>0){
        const k=`trainer:${p.trainerId}`;
        if(!seen.has(k)){
          seen.add(k);
          ops.push(db.prepare(`INSERT OR IGNORE INTO scene_battle_subjects(campaign,battle,kind,subject) SELECT ?,?,?,?${insertGuard}`)
            .bind(campaign,battleId,'trainer',p.trainerId,...guardArgs));
        }
      }
    }
  }
  return ops;
}

function projectBattle(row:BattleRow,events:EventRow[],member:Member){
  const master=member.role==='master';
  const myTrainer=member.trainerId?Number(member.trainerId):null;
  const state=JSON.parse(row.state_json) as BattleState;
  const participants=Object.values(state.participants)
    .filter(p=>master||p.visible||p.trainerId===myTrainer)
    .map(p=>{
      const own=myTrainer!==null&&p.trainerId===myTrainer;
      const conds=Object.entries(state.conditions[p.key]??{}).map(([cid,rec])=>{
        const spec=BATTLE_CONDITIONS[cid];
        return {
          id:cid,label:spec?.label??cid,category:spec?.category??'volatile',grade:spec?.grade??1,
          damage:spec?.damage??0,growth:spec?.growth??0,recovery:spec?.recovery??0,
          origin:rec.origin,round:rec.appliedRound,successes:rec.successes,iceHp:rec.iceHp
        };
      });
      return {
        key:p.key,team:p.team,trainerId:p.trainerId??undefined,pokemonId:p.pokemonId??undefined,
        isPlayer:p.isPlayer,isPokemon:p.isPokemon,active:p.active,initiative:p.initiative,
        initiativeBase:p.initiativeBase,turnOrder:p.turnOrder,inArena:p.inArena,pendingArena:p.pendingArena,
        coverTurnDeferred:p.coverTurnDeferred,manualOutOfRange:p.manualOutOfRange,outOfRange:p.outOfRange,
        publicName:p.publicName,owner:p.owner,photo:p.photo,appearance:p.appearance,visible:p.visible,own,
        ...(master||own?{name:p.name,hp:{current:p.hpCurrent??0,max:p.hpMax??0},roundActions:state.roundActions[p.key]??0}:{}),
        conditions:conds,
        ...(p.willMax!==undefined&&(master||own)?{
          will:{
            current:p.willCurrent??0,max:p.willMax,pain:0,
            painIgnored:state.will[p.key]?.painIgnored??0,
            spentLast:state.will[p.key]?.spentLast??false,
            able:(p.hpCurrent??0)>0&&(p.willCurrent??0)>0,
            roundMode:state.will[p.key]?.round===state.round?state.will[p.key]?.roundMode??null:null
          }
        }:{})
      };
    });

  const effects=Object.values(state.effects).filter(e=>master||!e.secret);
  const pending=Object.values(state.pending).filter(p=>master||p.trainerId===myTrainer);
  const projectedEvents=events
    .map(e=>({round:e.round_number,time:e.created_at,...(JSON.parse(e.data_json) as Record<string,unknown>)}) as Record<string,unknown>&{round:number;time:string})
    .filter(e=>master||e.public!==false&&(
      typeof e.key!=='string'||state.participants[e.key]?.visible||state.participants[e.key]?.trainerId===myTrainer))
    .map(event=>{
      if(master)return event;
      const {details,applied,...publicEvent}=event;
      return publicEvent;
    });

  return {
    id:row.id,name:row.name,status:row.status,revision:row.revision,events:projectedEvents,
    state:{
      round:state.round,activeKey:state.activeKey,official:state.official,sceneEnded:state.sceneEnded,
      allowNormal:state.allowNormal,description:state.description,registerDex:state.registerDex,
      location:state.location,outcome:state.outcome,moduleRules:state.moduleRules,
      combatRules:state.combatRules,conditionCatalog:CONDITION_CATALOG,
      fieldPresets:CORE_FIELD_PRESETS,participants,effects,pending,
      ...(master?{notes:state.notes,awards:state.awards}:{})
    }
  };
}

async function loadRoster(db:D1Database,campaign:string,trainerId:number){
  const row=await db.prepare('SELECT revision,state FROM roster WHERE campaign=? AND trainer=?')
    .bind(campaign,trainerId).first<{revision:number;state:string}>();
  return row?{revision:row.revision,state:JSON.parse(row.state) as RosterState}:null;
}

async function applyRosterVitalDelta(
  db:D1Database,
  campaign:string,
  p:BattleParticipant,
  hpDelta:number,
  willDelta:number,
  requireWill?:number,
  changes=new Map<number,NonNullable<Awaited<ReturnType<typeof loadRoster>>>>()
):Promise<{before:number;after:number;delta:number;willBefore?:number;willAfter?:number}|null>{
  if(!p.trainerId||(!hpDelta&&!willDelta))return null;
  const loaded=changes.get(p.trainerId)??await loadRoster(db,campaign,p.trainerId);
  if(!loaded)return null;
  let before=0,after=0,willBefore=0,willAfter=0;
  if(p.kind==='pokemon'&&p.pokemonId!==null){
    const mon=loaded.state.pokemon.find(m=>m.values.dbId===p.pokemonId);
    if(!mon)return null;
    before=mon.values.hpCurrent;
    after=Math.max(0,Math.min(mon.values.hpMax,before+hpDelta));
    willBefore=mon.values.willCurrent;
    if(requireWill!==undefined&&willBefore<requireWill)fail(409,'WILL_UNAVAILABLE','Volontà insufficiente.');
    willAfter=Math.max(0,Math.min(mon.values.willMax,willBefore+willDelta));
    mon.values.hpCurrent=after;
    mon.values.willCurrent=willAfter;
    p.hpCurrent=after;p.hpMax=mon.values.hpMax;p.willCurrent=willAfter;p.willMax=mon.values.willMax;
  }else{
    before=loaded.state.trainer.hpCurrent;
    after=Math.max(0,Math.min(loaded.state.trainer.hpMax,before+hpDelta));
    willBefore=loaded.state.trainer.willCurrent;
    if(requireWill!==undefined&&willBefore<requireWill)fail(409,'WILL_UNAVAILABLE','Volontà insufficiente.');
    willAfter=Math.max(0,Math.min(loaded.state.trainer.willMax,willBefore+willDelta));
    loaded.state.trainer.hpCurrent=after;
    loaded.state.trainer.willCurrent=willAfter;
    p.hpCurrent=after;p.hpMax=loaded.state.trainer.hpMax;p.willCurrent=willAfter;p.willMax=loaded.state.trainer.willMax;
  }
  changes.set(p.trainerId,loaded);
  return {before,after,delta:after-before,willBefore,willAfter};
}

export async function listBattles(db:D1Database,member:Member){
  if(member.role!=='master')fail(403,'MASTER_ONLY');
  const {results}=await db.prepare('SELECT id,name,status FROM battle_encounters WHERE campaign=? ORDER BY id DESC LIMIT 100')
    .bind(member.campaignId).all();
  return {battles:results};
}

export async function createBattle(db:D1Database,member:Member,accountId:string,req:Request){
  if(member.role!=='master')fail(403,'MASTER_ONLY');
  const body=await readJson(req);
  const name=cleanText(body.name,160);
  if(!name)fail(400,'INVALID_BATTLE_NAME','Inserisci il nome dello scontro.');
  const state=defaultState();
  const inserted=await db.prepare(`INSERT INTO battle_encounters(id,campaign,name,status,revision,state_json)
    SELECT 1+max(coalesce((SELECT max(id) FROM battle_encounters),0),
      coalesce((SELECT max(id) FROM audio_encounters),0)),?,?,'draft',1,?
    WHERE EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role='master' AND status='active' AND revision=?)
    RETURNING id`)
    .bind(member.campaignId,name,JSON.stringify(state),member.campaignId,accountId,member.revision).first<{id:number}>();
  if(!inserted)fail(500,'BATTLE_CREATE_FAILED');
  await db.batch([
    ...syncSideEffectStatements(db,member.campaignId,inserted.id,name,'draft',state),
    db.prepare('INSERT INTO audit(campaign,account,action) VALUES(?,?,?)')
      .bind(member.campaignId,accountId,`battle_create:${inserted.id}`)
  ]);
  return {id:inserted.id};
}

export async function getBattle(db:D1Database,member:Member,battleId:number){
  const row=await db.prepare('SELECT * FROM battle_encounters WHERE campaign=? AND id=?')
    .bind(member.campaignId,battleId).first<BattleRow>();
  if(!row)fail(404,'BATTLE_NOT_AVAILABLE');
  if(member.role!=='master'){
    const mem=await db.prepare('SELECT 1 FROM battle_memberships WHERE campaign=? AND battle=? AND trainer=?')
      .bind(member.campaignId,battleId,Number(member.trainerId??0)).first();
    if(!mem)fail(404,'BATTLE_NOT_AVAILABLE');
  }
  const {results:events}=await db.prepare('SELECT id,round_number,data_json,created_at FROM battle_events WHERE campaign=? AND battle=? ORDER BY id')
    .bind(member.campaignId,battleId).all<EventRow>();
  return {battle:projectBattle(row,events,member)};
}

export async function getMyBattle(db:D1Database,member:Member,req:Request){
  if(member.role!=='trainer'||!member.trainerId)return {battle:null};
  const row=await db.prepare(`SELECT b.* FROM battle_encounters b
    JOIN battle_memberships m ON m.campaign=b.campaign AND m.battle=b.id
    WHERE b.campaign=? AND m.trainer=? AND b.status IN ('active','paused')
    ORDER BY b.id DESC LIMIT 1`)
    .bind(member.campaignId,Number(member.trainerId)).first<BattleRow>();
  if(!row)return {battle:null};
  const version=new URL(req.url).searchParams.get('version')??'';
  if(version===`${row.id}-${row.revision}`)return {unchanged:true};
  const {results:events}=await db.prepare('SELECT id,round_number,data_json,created_at FROM battle_events WHERE campaign=? AND battle=? ORDER BY id')
    .bind(member.campaignId,row.id).all<EventRow>();
  return {battle:projectBattle(row,events,member)};
}

export async function deleteBattle(db:D1Database,member:Member,accountId:string,battleId:number,sceneChanged:()=>void){
  if(member.role!=='master')fail(403,'MASTER_ONLY');
  const row=await db.prepare('SELECT * FROM battle_encounters WHERE campaign=? AND id=?')
    .bind(member.campaignId,battleId).first<BattleRow>();
  if(!row)fail(404,'BATTLE_NOT_AVAILABLE');
  if(row.status==='active'||row.status==='paused')fail(409,'BATTLE_ACTIVE','Concludi lo scontro prima di eliminarlo.');
  const nonce=crypto.randomUUID(),campaign=member.campaignId;
  const guard='EXISTS(SELECT 1 FROM battle_encounters WHERE campaign=? AND id=? AND last_nonce=?)';
  const args=[campaign,battleId,nonce];
  const [claimed]=await db.batch<{id:number}>([
    db.prepare(`UPDATE battle_encounters SET last_nonce=? WHERE campaign=? AND id=? AND revision=?
      AND status IN ('draft','ended') AND EXISTS(SELECT 1 FROM (${membershipSQL})
        WHERE campaignId=? AND account=? AND role='master' AND status='active' AND revision=?) RETURNING id`)
      .bind(nonce,campaign,battleId,row.revision,campaign,accountId,member.revision),
    db.prepare(`DELETE FROM scene_battle_subjects WHERE campaign=? AND battle=? AND ${guard}`).bind(campaign,battleId,...args),
    db.prepare(`DELETE FROM audio_participants WHERE campaign=? AND battle=? AND ${guard}`).bind(campaign,battleId,...args),
    db.prepare(`DELETE FROM audio_encounters WHERE campaign=? AND id=? AND ${guard}`).bind(campaign,battleId,...args),
    db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE ${guard}`)
      .bind(campaign,accountId,`battle_delete:${battleId}`,...args),
    db.prepare('DELETE FROM battle_encounters WHERE campaign=? AND id=? AND last_nonce=?').bind(...args)
  ]);
  if(!claimed.results.length)fail(409,'BATTLE_STALE','Incontro modificato. Aggiorna i dati.');
  sceneChanged();
  return {};
}

export async function mutateBattle(
  db:D1Database,
  member:Member,
  accountId:string,
  battleId:number,
  req:Request,
  notify:(tags:string[])=>void,
  sceneChanged:()=>void
){
  const campaign=member.campaignId;
  const master=member.role==='master';
  const body=await readJson(req);
  const rosterChanges=new Map<number,NonNullable<Awaited<ReturnType<typeof loadRoster>>>>();
  const fingerprint=await hash(JSON.stringify(Object.entries(body).sort(([a],[b])=>a.localeCompare(b))));
  const action=typeof body.action==='string'?body.action:'';
  const requestId=typeof body.requestId==='string'&&/^[A-Za-z0-9_-]{8,80}$/.test(body.requestId)?body.requestId:null;

  if(requestId){
    const receipt=await db.prepare('SELECT response_json,actor_account,fingerprint FROM battle_request_receipts WHERE campaign=? AND battle=? AND request_id=?')
      .bind(campaign,battleId,requestId).first<{response_json:string;actor_account:string;fingerprint:string}>();
    if(receipt){
      if(receipt.actor_account!==accountId||receipt.fingerprint!==fingerprint)fail(409,'BATTLE_REQUEST_CONFLICT');
      return JSON.parse(receipt.response_json) as Record<string,unknown>;
    }
  }

  const row=await db.prepare('SELECT * FROM battle_encounters WHERE campaign=? AND id=?')
    .bind(campaign,battleId).first<BattleRow>();
  if(!row)fail(404,'BATTLE_NOT_AVAILABLE');
  if(!master){
    const mem=await db.prepare('SELECT 1 FROM battle_memberships WHERE campaign=? AND battle=? AND trainer=?')
      .bind(campaign,battleId,Number(member.trainerId??0)).first();
    if(!mem)fail(404,'BATTLE_NOT_AVAILABLE');
  }
  if(body.expectedRevision!==undefined&&body.expectedRevision!==row.revision){
    fail(409,'BATTLE_STALE','Incontro aggiornato in un’altra finestra.');
  }

  const state=JSON.parse(row.state_json) as BattleState;
  let status:BattleStatus=row.status;
  let name=row.name;
  const newEvents:Record<string,unknown>[]=[];
  let syncScene=false;
  let responsePayload:Record<string,unknown>={};

  if(Object.hasOwn(ALLOWED_STATUS_TRANSITIONS,action)){
    if(!master)fail(403,'MASTER_ONLY');
    if(!ALLOWED_STATUS_TRANSITIONS[action].includes(status))fail(409,'INVALID_STATUS_TRANSITION');
    status=action==='start'||action==='resume'?'active':action==='pause'?'paused':'ended';
    if(status==='active'&&!state.activeKey){
      state.activeKey=orderedTurnKeys(Object.values(state.participants),isTrickRoom(state))[0]??null;
    }
    if(status==='ended'){
      state.sceneEnded=true;
      if(typeof body.outcome==='string')state.outcome=cleanText(body.outcome,500);
    }
    newEvents.push({kind:'status',label:`Incontro: ${status}`,public:true});
    syncScene=true;
  }else if(action==='add'){
    if(!master)fail(403,'MASTER_ONLY');
    const kind=body.kind==='pokemon'?'pokemon':'trainer';
    const team=cleanText(body.team,40)||'squadra-a';
    const rawId=typeof body.sourceId==='number'?body.sourceId:typeof body.pokemonId==='number'?body.pokemonId:typeof body.trainerId==='number'?body.trainerId:0;
    let participant:BattleParticipant;
    if(rawId>0&&!body.custom){
      if(kind==='trainer'){
        const tr=await db.prepare('SELECT id,name,trainerType FROM trainers WHERE campaign=? AND id=?')
          .bind(campaign,rawId).first<{id:number;name:string;trainerType:string}>();
        if(!tr)fail(404,'TRAINER_NOT_FOUND');
        const key=`t:${tr.id}`;
        if(state.participants[key])fail(409,'PARTICIPANT_DUPLICATE');
        const r=await loadRoster(db,campaign,tr.id);
        participant={
          key,team,kind:'trainer',sourceId:tr.id,isPlayer:tr.trainerType==='PG',isPokemon:false,
          trainerId:tr.id,pokemonId:null,active:true,visible:body.visible!==false,
          publicName:cleanText(body.publicName,120)||tr.name,name:tr.name,
          initiative:typeof body.initiative==='number'?body.initiative:null,
          inArena:Boolean(body.inArena),hpCurrent:r?.state.trainer.hpCurrent??6,hpMax:r?.state.trainer.hpMax??6,
          willCurrent:r?.state.trainer.willCurrent??4,willMax:r?.state.trainer.willMax??4
        };
      }else{
        const ownerId=typeof body.trainerId==='number'&&body.trainerId>0?body.trainerId:null;
        const r=ownerId?await loadRoster(db,campaign,ownerId):null;
        const mon=r?.state.pokemon.find(m=>m.values.dbId===rawId);
        if(!mon)fail(404,'POKEMON_NOT_FOUND');
        const key=`p:${rawId}`;
        if(state.participants[key])fail(409,'PARTICIPANT_DUPLICATE');
        const tr=ownerId?await db.prepare('SELECT name,trainerType FROM trainers WHERE campaign=? AND id=?')
          .bind(campaign,ownerId).first<{name:string;trainerType:string}>():null;
        const monName=mon.values.name||mon.values.species||'Pokémon';
        participant={
          key,team,kind:'pokemon',sourceId:rawId,isPlayer:tr?.trainerType==='PG',isPokemon:true,
          trainerId:ownerId,pokemonId:rawId,active:body.active!==false,visible:body.visible!==false,
          publicName:cleanText(body.publicName,120)||monName,name:monName,owner:tr?.name,
          initiative:typeof body.initiative==='number'?body.initiative:null,
          types:[mon.values.type1,mon.values.type2].filter(Boolean).join('/'),
          hpCurrent:mon.values.hpCurrent,hpMax:mon.values.hpMax,
          willCurrent:mon.values.willCurrent,willMax:mon.values.willMax,
          defense:mon.values.def??1,specialDefense:mon.values.spd??1
        };
      }
    }else{
      // Custom wild/NPC participant managed directly inside encounter state
      const cid=crypto.randomUUID().slice(0,8);
      const key=`npc:${cid}`;
      const label=cleanText(body.name||body.publicName,120);
      if(!label)fail(400,'INVALID_PARTICIPANT_NAME');
      const hpMax=typeof body.hpMax==='number'&&Number.isInteger(body.hpMax)&&body.hpMax>0?body.hpMax:6;
      const willMax=typeof body.willMax==='number'&&Number.isInteger(body.willMax)&&body.willMax>=0?body.willMax:4;
      participant={
        key,team,kind,sourceId:0,isPlayer:false,isPokemon:kind==='pokemon',
        trainerId:null,pokemonId:null,active:body.active!==false,visible:body.visible!==false,
        publicName:cleanText(body.publicName,120)||label,name:label,
        initiative:typeof body.initiative==='number'?body.initiative:null,
        types:cleanText(body.types,80),hpCurrent:hpMax,hpMax,willCurrent:willMax,willMax,
        defense:typeof body.defense==='number'?body.defense:1,
        specialDefense:typeof body.specialDefense==='number'?body.specialDefense:1
      };
    }
    state.participants[participant.key]=participant;
    newEvents.push({kind:'add',label:`Ingresso: ${participant.publicName}`,key:participant.key,public:participant.visible});
    syncScene=true;
  }else if(action==='participant'){
    if(!master)fail(403,'MASTER_ONLY');
    const key=cleanText(body.key,80);
    const p=state.participants[key];
    if(!p)fail(404,'PARTICIPANT_NOT_FOUND');
    if(body.remove===true){
      delete state.participants[key];
      delete state.conditions[key];
      if(state.activeKey===key)state.activeKey=orderedTurnKeys(Object.values(state.participants),isTrickRoom(state))[0]??null;
      syncScene=true;
    }else{
      if(typeof body.team==='string')p.team=cleanText(body.team,40)||p.team;
      if(typeof body.visible==='boolean')p.visible=body.visible;
      if(typeof body.publicName==='string')p.publicName=cleanText(body.publicName,120)||p.publicName;
      if(typeof body.active==='boolean')p.active=body.active;
      if(typeof body.initiative==='number'||body.initiative===null)p.initiative=body.initiative;
      if(typeof body.turnOrder==='number')p.turnOrder=body.turnOrder;
      if(typeof body.inArena==='boolean')p.inArena=body.inArena;
      if(typeof body.manualOutOfRange==='boolean')p.manualOutOfRange=body.manualOutOfRange;
      if(typeof body.hpDelta==='number'||typeof body.willDelta==='number'){
        const hpDelta=typeof body.hpDelta==='number'&&Number.isInteger(body.hpDelta)?body.hpDelta:0;
        const willDelta=typeof body.willDelta==='number'&&Number.isInteger(body.willDelta)?body.willDelta:0;
        const applied=await applyRosterVitalDelta(db,campaign,p,hpDelta,willDelta,undefined,rosterChanges);
        if(!applied){
          const before=p.hpCurrent??0;
          p.hpCurrent=Math.max(0,Math.min(p.hpMax??0,before+hpDelta));
          p.willCurrent=Math.max(0,Math.min(p.willMax??0,(p.willCurrent??0)+willDelta));
          newEvents.push({kind:'vitals',label:`${p.publicName}: ${hpDelta>=0?'+':''}${hpDelta} PS`,key,applied:{before,after:p.hpCurrent,delta:p.hpCurrent-before}});
        }else{
          newEvents.push({kind:'vitals',label:`${p.publicName}: ${applied.delta>=0?'+':''}${applied.delta} PS`,key,applied});
        }
      }
      if(typeof body.addCondition==='string'){
        const cond=body.addCondition;
        if(!Object.hasOwn(BATTLE_CONDITIONS,cond))fail(400,'INVALID_CONDITION');
        if(conditionBlockedByField(cond,activeWeather(state),activeTerrain(state))){
          fail(409,'CONDITION_BLOCKED','Condizione impedita dal meteo o terreno attivo.');
        }
        state.conditions[key]??={};
        state.conditions[key][cond]={id:cond,origin:cleanText(body.origin,120)||'Master',appliedRound:state.round,successes:0,iceHp:cond==='freeze'?(activeWeather(state)==='neve'?7:5):null,expiresRound:null};
        newEvents.push({kind:'condition',label:`${p.publicName}: ${BATTLE_CONDITIONS[cond].label}`,key});
      }
      if(typeof body.removeCondition==='string'&&state.conditions[key]){
        delete state.conditions[key][body.removeCondition];
        newEvents.push({kind:'condition',label:`${p.publicName}: rimossa ${body.removeCondition}`,key});
      }
    }
  }else if(action==='reorder'){
    if(!master)fail(403,'MASTER_ONLY');
    if(!Array.isArray(body.order))fail(400,'INVALID_ORDER');
    body.order.forEach((k,idx)=>{
      if(typeof k==='string'&&state.participants[k])state.participants[k].turnOrder=idx;
    });
  }else if(action==='settings'){
    if(!master)fail(403,'MASTER_ONLY');
    if(typeof body.name==='string'&&cleanText(body.name,160))name=cleanText(body.name,160);
    if(typeof body.description==='string')state.description=cleanText(body.description,2000);
    if(typeof body.notes==='string')state.notes=cleanText(body.notes,4000);
    if(typeof body.location==='string')state.location=cleanText(body.location,200);
    if(typeof body.allowNormal==='boolean')state.allowNormal=body.allowNormal;
    if(typeof body.official==='boolean')state.official=body.official;
    if(typeof body.registerDex==='boolean')state.registerDex=body.registerDex;
    if(body.moduleRules&&typeof body.moduleRules==='object'&&!Array.isArray(body.moduleRules)){
      state.moduleRules={...state.moduleRules,...(body.moduleRules as Record<string,string>)};
    }
    if(body.combatRules&&typeof body.combatRules==='object'&&!Array.isArray(body.combatRules)){
      const r=body.combatRules as Record<string,unknown>;
      if(typeof r.actionLimit==='number'&&Number.isInteger(r.actionLimit)&&r.actionLimit>=1&&r.actionLimit<=10){
        state.combatRules.actionLimit=r.actionLimit;
      }
      if(typeof r.autoPass==='boolean')state.combatRules.autoPass=r.autoPass;
      if(typeof r.autoRoll==='boolean')state.combatRules.autoRoll=r.autoRoll;
    }
  }else if(action==='field'){
    if(!master)fail(403,'MASTER_ONLY');
    if(body.remove===true&&typeof body.key==='string'){
      delete state.effects[body.key];
      newEvents.push({kind:'field',label:`Rimosso effetto campo: ${body.key}`});
    }else{
      const key=typeof body.key==='string'&&body.key.trim()?body.key.trim().slice(0,60):crypto.randomUUID().slice(0,10);
      const presetId=typeof body.presetId==='string'?body.presetId:undefined;
      const preset=presetId?CORE_FIELD_PRESETS.find(p=>p.id===presetId):undefined;
      const eff:FieldEffect={
        key,presetId,
        name:cleanText(body.name,120)||preset?.label||key,
        kind:cleanText(body.kind,40)||preset?.adapter||'annotation',
        rounds:typeof body.rounds==='number'&&Number.isInteger(body.rounds)&&body.rounds>=0?body.rounds:null,
        team:cleanText(body.team,40),
        secret:Boolean(body.secret),
        description:cleanText(body.description,500)||preset?.description
      };
      // Enforce single global weather/terrain when setting a weather or terrain preset
      if(eff.kind==='weather'||eff.kind==='terrain'){
        for(const [existingKey,existing] of Object.entries(state.effects)){
          if(existing.kind===eff.kind&&existingKey!==key)delete state.effects[existingKey];
        }
      }
      state.effects[key]=eff;
      newEvents.push({kind:'field',label:`Campo: ${eff.name}`,public:!eff.secret});
    }
  }else if(action==='next'){
    if(!master)fail(403,'MASTER_ONLY');
    if(status!=='active')fail(409,'BATTLE_NOT_ACTIVE');
    const order=orderedTurnKeys(Object.values(state.participants),isTrickRoom(state));
    if(!order.length){
      state.activeKey=null;
    }else{
      const idx=state.activeKey?order.indexOf(state.activeKey):-1;
      if(idx===-1||idx>=order.length-1){
        state.round+=1;
        state.roundActions={};
        state.activeKey=order[0];
        for(const [ek,eff] of Object.entries(state.effects)){
          if(eff.rounds!==null){
            eff.rounds-=1;
            if(eff.rounds<=0){
              delete state.effects[ek];
              newEvents.push({kind:'field',label:`Effetto terminato: ${eff.name}`,public:!eff.secret});
            }
          }
        }
        newEvents.push({kind:'round',label:`Round ${state.round}`});
      }else{
        state.activeKey=order[idx+1];
      }
      state.turnSequence+=1;
    }
  }else if(action==='submit'){
    const kind=cleanText(body.kind,40)||'move';
    if(UNMIGRATED_SUBMIT_KINDS.has(kind)){
      fail(501,'BATTLE_ACTION_NOT_MIGRATED',`Azione '${kind}' prevista nei blocchi 7C/7D.`);
    }
    const key=cleanText(body.key,80);
    const p=state.participants[key];
    if(!p||!p.active)fail(404,'PARTICIPANT_NOT_FOUND');
    if(!master&&(p.trainerId!==Number(member.trainerId??0)))fail(403,'FORBIDDEN_PARTICIPANT');
    if(status!=='active')fail(409,'BATTLE_NOT_ACTIVE');
    const used=state.roundActions[key]??0;
    const isFree=kind==='pass';
    if(!isFree&&used>=state.combatRules.actionLimit)fail(409,'ACTION_LIMIT_REACHED','Azioni del round esaurite.');
    const useWillFate=body.willFate===true;
    let roll:BattleRoll|undefined;
    if(body.roll&&typeof body.roll==='object'&&!Array.isArray(body.roll)){
      roll=rollBattlePool(body.roll as Record<string,unknown>,useWillFate);
    }
    if(useWillFate){
      if(p.willCurrent!==undefined&&p.willCurrent<1)fail(409,'WILL_UNAVAILABLE','Volontà insufficiente.');
      const applied=await applyRosterVitalDelta(db,campaign,p,0,-1,1,rosterChanges);
      if(!applied&&p.willCurrent!==undefined){
        p.willCurrent-=1;
      }
      state.will[key]={painIgnored:state.will[key]?.painIgnored??0,spentLast:true,roundMode:'fate',round:state.round};
    }
    const id=crypto.randomUUID().slice(0,12);
    const targets=Array.isArray(body.targets)?body.targets.filter((t):t is string=>typeof t==='string'&&!!state.participants[t]):[];
    const pendingItem:PendingAction={
      id,key,trainerId:p.trainerId??0,kind,label:cleanText(body.label,120)||kind,note:cleanText(body.note,500),
      targets,roll,actionKey:key,actionCost:isFree?0:1,countsAction:!isFree,
      move:body.move&&typeof body.move==='object'?body.move as PendingAction['move']:undefined,
      condition:typeof body.condition==='string'?body.condition:undefined,
      createdAt:new Date().toISOString()
    };
    state.pending[id]=pendingItem;
    newEvents.push({kind:'submit',label:`${p.publicName}: ${pendingItem.label}`,key,roll});
    responsePayload={pendingId:id,roll};
  }else if(action==='resolve'){
    if(!master)fail(403,'MASTER_ONLY');
    const id=cleanText(body.id,60);
    const pending=state.pending[id];
    if(!pending)fail(404,'PENDING_NOT_FOUND');
    const decision=cleanText(body.decision,40)||'apply';
    const counts=decision!=='cancel'&&pending.countsAction;
    if(counts){
      const payer=pending.actionKey??pending.key;
      state.roundActions[payer]=(state.roundActions[payer]??0)+(pending.actionCost??1);
    }
    const weather=activeWeather(state),terrain=activeTerrain(state);
    const appliedByTarget:Record<string,unknown>={};
    if(decision==='apply'||decision==='hit'){
      const successes=typeof body.successes==='number'?body.successes:(pending.roll?.effectiveSuccesses??pending.roll?.successes??0);
      const atkType=cleanText(body.attackType||pending.move?.type,40);
      const category=(body.category||pending.move?.category||'physical') as 'physical'|'special'|'support';
      const damaging=category!=='support'&&body.damaging!==false;
      for(const tkey of pending.targets){
        const target=state.participants[tkey];
        if(!target)continue;
        const defense=typeof body.defense==='number'?body.defense:(category==='special'?(target.specialDefense??0):(target.defense??0));
        const calc=computeDamageWithWeather({
          rawSuccesses:successes,attackType:atkType,defenderTypes:target.types??'',
          damaging,defense,weather,terrain,category,
          hasReflect:hasScreen(state,target.team,'reflect'),
          hasLightScreen:hasScreen(state,target.team,'light-screen')
        });
        if(calc.damage>0){
          const applied=await applyRosterVitalDelta(db,campaign,target,-calc.damage,0,undefined,rosterChanges);
          if(applied){
            appliedByTarget[tkey]={...applied,typeMod:calc.typeMod,weatherMod:calc.weatherMod,screenMod:calc.screenMod};
          }else{
            const before=target.hpCurrent??0;
            target.hpCurrent=Math.max(0,before-calc.damage);
            appliedByTarget[tkey]={before,after:target.hpCurrent,delta:target.hpCurrent-before,typeMod:calc.typeMod,weatherMod:calc.weatherMod,screenMod:calc.screenMod};
          }
        }else{
          appliedByTarget[tkey]={delta:0,typeMod:calc.typeMod,weatherMod:calc.weatherMod,screenMod:calc.screenMod};
        }
      }
      const applyCond=body.applyCondition===true?(cleanText(body.condition,40)||pending.condition||''):'';
      if(applyCond){
        if(!Object.hasOwn(BATTLE_CONDITIONS,applyCond))fail(400,'INVALID_CONDITION');
        if(conditionBlockedByField(applyCond,weather,terrain)){
          fail(409,'CONDITION_BLOCKED','Condizione impedita dal meteo o terreno attivo.');
        }
        for(const tkey of pending.targets){
          if(!state.participants[tkey])continue;
          state.conditions[tkey]??={};
          state.conditions[tkey][applyCond]={id:applyCond,origin:pending.label,appliedRound:state.round,successes:0,iceHp:applyCond==='freeze'?(weather==='neve'?7:5):null,expiresRound:null};
        }
      }
    }
    delete state.pending[id];
    newEvents.push({kind:'resolve',label:`Risolta: ${pending.label}`,key:pending.key,decision,countsAction:counts,actionCost:pending.actionCost??0,details:appliedByTarget});
    responsePayload={applied:appliedByTarget};
  }else if(action==='obedience'){
    if(!master)fail(403,'MASTER_ONLY');
    const key=cleanText(body.key,80);
    if(!state.participants[key])fail(404,'PARTICIPANT_NOT_FOUND');
    state.obedience[key]=cleanText(body.decision,40)||'ok';
    newEvents.push({kind:'obedience',label:`Obbedienza (${key}): ${state.obedience[key]}`,key});
  }else if(action==='award'){
    if(!master)fail(403,'MASTER_ONLY');
    if(body.awards&&typeof body.awards==='object'&&!Array.isArray(body.awards)){
      state.awards={...state.awards,...(body.awards as Record<string,number>)};
    }
  }else{
    fail(501,'BATTLE_ACTION_NOT_MIGRATED',`Azione '${action}' non ancora migrata.`);
  }

  const nextRev=row.revision+1;
  const nonce=crypto.randomUUID();
  const guardSql='EXISTS(SELECT 1 FROM battle_encounters WHERE campaign=? AND id=? AND last_nonce=?)';
  const statements:D1PreparedStatement[]=[
    db.prepare(`UPDATE battle_encounters SET name=?,status=?,revision=?,last_nonce=?,state_json=?,updated_at=CURRENT_TIMESTAMP
      WHERE campaign=? AND id=? AND revision=?
        AND EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role=? AND trainerId IS ? AND status='active' AND revision=?)
        AND NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(
          SELECT 1 FROM roster WHERE campaign=? AND trainer=CAST(j.key AS INTEGER) AND revision=j.value))
        ${requestId?'AND NOT EXISTS(SELECT 1 FROM battle_request_receipts WHERE campaign=? AND battle=? AND request_id=?)':''}
        RETURNING id`)
      .bind(name,status,nextRev,nonce,JSON.stringify(state),campaign,battleId,row.revision,
        campaign,accountId,member.role,member.trainerId,member.revision,
        JSON.stringify(Object.fromEntries([...rosterChanges].map(([id,row])=>[id,row.revision]))),campaign,
        ...(requestId?[campaign,battleId,requestId]:[])),
    ...newEvents.map(ev=>db.prepare(`INSERT INTO battle_events(campaign,battle,round_number,data_json)
      SELECT ?,?,?,? WHERE ${guardSql}`)
      .bind(campaign,battleId,state.round,JSON.stringify(ev),campaign,battleId,nonce)),
    db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE ${guardSql}`)
      .bind(campaign,accountId,`battle_${action}:${battleId}`,campaign,battleId,nonce)
  ];
  if(requestId){
    statements.push(db.prepare(`INSERT OR IGNORE INTO battle_request_receipts(campaign,battle,request_id,actor_account,revision,response_json,fingerprint)
      SELECT ?,?,?,?,?,?,? WHERE ${guardSql}`)
      .bind(campaign,battleId,requestId,accountId,nextRev,JSON.stringify({revision:nextRev,...responsePayload}),fingerprint,campaign,battleId,nonce));
  }
  if(syncScene){
    statements.push(...syncSideEffectStatements(db,campaign,battleId,name,status,state,nonce));
  }
  for(const [trainer,loaded] of rosterChanges)statements.push(db.prepare(
    `UPDATE roster SET state=?,revision=revision+1 WHERE campaign=? AND trainer=? AND ${guardSql}`)
    .bind(JSON.stringify(loaded.state),campaign,trainer,campaign,battleId,nonce));
  const results=await db.batch<{id:number}>(statements);
  if(!results[0]?.results[0])fail(409,'BATTLE_STALE','Incontro aggiornato in un’altra finestra.');
  if(syncScene)sceneChanged();
  notify(['master',...playerMemberIds(state).map(String)]);
  return {revision:nextRev,...responsePayload};
}
