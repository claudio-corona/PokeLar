import {disobedienceLevel} from './battle-disobedience-helpers.ts';
import {progressionRankIndex} from './battle-progression-helpers.ts';
import {planTeamScene,teamLockArgs,teamUnlockedSQL} from './team-scene.ts';
import {fail,membershipSQL,type Member} from './auth.ts';
import {changeEquipment,snapshot,type bag} from './inventory.ts';
import type {State} from './roster.ts';

type TeamRow={trainer:number;revision:number;state:string};
function available(state:State){
  const active=state.pokemon.filter(p=>!p.values.isReserve);
  if(active.length>=6)return [];
  const occupied=new Set(active.map(p=>p.values.slotNumber));
  return Array.from({length:12},(_,i)=>i+1).filter(slot=>!occupied.has(slot));
}
export async function slots(db:D1Database,c:string,t:string){
  const row=await db.prepare('SELECT state FROM roster WHERE campaign=? AND trainer=?').bind(c,t).first<TeamRow>();
  if(!row)fail(404,'UNKNOWN_TRAINER');
  return {available:available(JSON.parse(row.state))};
}
const LEGACY_BALL_ASSET_URL=/^\/api\/media\/asset\/[1-9]\d{0,14}$/;
// L'URL dell'icona della Ball salvato nel profilo può precedere il catalogo: gli asset legacy
// (/api/media/asset/:id) non sono più serviti da quella route se non referenziati dal catalogo.
// In quel caso l'icona canonica di catalog_metadata (per pokeballItemId) è la fonte autorevole.
async function normalizeBallIcons(db:D1Database,pokemon:Array<{pokeballItemId?:number;pokeballImageUrl?:string}>){
  const legacy=pokemon.filter(p=>typeof p.pokeballImageUrl==='string'&&LEGACY_BALL_ASSET_URL.test(p.pokeballImageUrl)&&Number.isSafeInteger(p.pokeballItemId));
  if(!legacy.length)return;
  const ids=[...new Set(legacy.map(p=>p.pokeballItemId))];
  const {results}=await db.prepare(`SELECT id,record->>'$.imageUrl' AS imageUrl FROM catalog_metadata
    WHERE kind='items' AND id IN (${ids.map(()=>'?').join(',')})`)
    .bind(...ids).all<{id:number;imageUrl:string|null}>();
  const canonical=new Map(results.map(r=>[r.id,r.imageUrl]));
  for(const p of legacy){
    const icon=p.pokeballItemId!==undefined?canonical.get(p.pokeballItemId):undefined;
    if(icon)p.pokeballImageUrl=icon;
  }
}
export async function members(db:D1Database,m:Member,t:string,state:State,inventory:Awaited<ReturnType<typeof bag>>){
  // Il rango del proprietario è la colonna autorevole trainers.rank (campo unico,
  // come in PHP rank_label); lo specchio team_settings resta solo per il dispositivo.
  const data=await db.prepare(`SELECT p.profile,p.pokemon,p.rank_index rank,p.porygon,tr.rank ownerRank,s.device,
    CASE WHEN ?='master' THEN p.master_notes END masterNotes
    FROM holders h JOIN profiles p ON h.campaign=p.campaign AND h.pokemon=p.pokemon
    JOIN team_settings s ON s.campaign=h.campaign AND s.trainer=h.trainer
    JOIN trainers tr ON tr.campaign=s.campaign AND tr.id=s.trainer WHERE h.campaign=? AND h.trainer=?`)
    .bind(m.role,m.campaignId,t).all<{profile:string;pokemon:number;rank:number|null;ownerRank:string|null;
      porygon:number;device:number|null;masterNotes:string|null}>();
  const profiles=new Map(data.results.map(r=>[r.pokemon,r]));
  if(state.pokemon.length!==profiles.size)fail(409,'ROSTER_STALE');
  const out=state.pokemon.map(({values})=>{
    const row=profiles.get(values.dbId);
    if(!row)fail(409,'ROSTER_STALE');
    const p={...JSON.parse(row.profile),...values,masterNotes:row.masterNotes};
    p.disobedience=disobedienceLevel(row.rank,progressionRankIndex(row.ownerRank));
    if(p.megaSummary){
      const device=inventory.items.find(i=>i.dbId===row.device&&i.quantity>0);
      p.megaSummary.deviceName=device?.name??null;
      p.megaSummary.invalidDevice=!!row.device&&!device;
      for(const form of p.megaSummary.forms)form.stoneEquipped=!!p.heldInventoryId&&!!form.stoneName&&p.heldItemName===form.stoneName;
    }
    return p;
  });
  await normalizeBallIcons(db,out);
  return out;
}
// Residuo di eliminazione parziale: scheda e stato squadra possono essere incoerenti, pertanto
// la squadra viene ricostruita da holders+profili (valori vivi dal roster se ancora presente),
// senza il controllo di coerenza squadra/roster di members().
export async function residualMembers(db:D1Database,m:Member,t:string,inventory:Awaited<ReturnType<typeof bag>>){
  const data=await db.prepare(`SELECT p.profile,p.pokemon,p.rank_index rank,p.porygon,tr.rank ownerRank,s.device,
    (SELECT j.value FROM json_each(r.state,'$.pokemon') j WHERE j.value->>'$.values.dbId'=p.pokemon) entry,
    CASE WHEN ?='master' THEN p.master_notes END masterNotes
    FROM holders h JOIN profiles p ON h.campaign=p.campaign AND h.pokemon=p.pokemon
    LEFT JOIN roster r ON r.campaign=h.campaign AND r.trainer=h.trainer
    LEFT JOIN team_settings s ON s.campaign=h.campaign AND s.trainer=h.trainer
    LEFT JOIN trainers tr ON tr.campaign=s.campaign AND tr.id=s.trainer WHERE h.campaign=? AND h.trainer=?`)
    .bind(m.role,m.campaignId,t).all<{profile:string;pokemon:number;rank:number|null;ownerRank:string|null;
      porygon:number;device:number|null;entry:string|null;masterNotes:string|null}>();
  const out=data.results.map((row)=>{
    const values=row.entry===null?null:(JSON.parse(row.entry) as {values:Record<string,unknown>}).values;
    const p={...JSON.parse(row.profile),...(values??{}),masterNotes:row.masterNotes};
    p.disobedience=disobedienceLevel(row.rank,progressionRankIndex(row.ownerRank));
    if(p.megaSummary){
      const device=inventory.items.find(i=>i.dbId===row.device&&i.quantity>0);
      p.megaSummary.deviceName=device?.name??null;
      p.megaSummary.invalidDevice=!!row.device&&!device;
      for(const form of p.megaSummary.forms)form.stoneEquipped=!!p.heldInventoryId&&!!form.stoneName&&p.heldItemName===form.stoneName;
    }
    return p;
  });
  await normalizeBallIcons(db,out);
  return out;
}
export async function gift(db:D1Database,m:Member,account:string,pid:number,req:Request){
  const source=Number(m.trainerId);
  if(m.role!=='trainer'||!source)fail(403,'TRAINER_REQUIRED');
  const body=await req.json<{targetTrainerId:number;slotNumber:number}>();
  const target=body?.targetTrainerId,slot=body?.slotNumber;
  if(!Number.isSafeInteger(target)||target<1||target===source||!Number.isInteger(slot)||slot<1||slot>12)fail(400,'INVALID_GIFT');
  return transfer(db,m,account,pid,source,target,false,slot);
}

export async function masterTransfer(db:D1Database,m:Member,account:string,pid:number,req:Request){
  if(m.role!=='master')fail(403,'MASTER_REQUIRED');
  const body=await req.json<{targetTrainerId:number;isReserve?:boolean}>();
  if(!Number.isSafeInteger(pid)||!Number.isSafeInteger(body?.targetTrainerId)||body.targetTrainerId<1||
      (body.isReserve!==undefined&&typeof body.isReserve!=='boolean'))fail(400,'INVALID_DESTINATION');
  // holders è l'unica fonte autorevole della proprietà: un card specchio con un allenatore
  // ormai inesistente (residuo) non blocca il trasferimento, che parte dal pool selvatico.
  const row=await db.prepare(`SELECT h.trainer FROM admin_pokemon a
    LEFT JOIN holders h ON h.campaign=a.campaign AND h.pokemon=a.pokemon
    WHERE a.campaign=? AND a.pokemon=? AND EXISTS(SELECT 1 FROM imports WHERE name='adminPokemon')`)
    .bind(m.campaignId,pid).first<{trainer:number|null}>();
  if(!row)fail(404,'POKEMON_NOT_AVAILABLE');
  return transfer(db,m,account,pid,row.trainer,body.targetTrainerId,body.isReserve??false,null);
}

export function wildEntry(raw:string,porygon:boolean):State['pokemon'][number]{
  const {dbId,hpCurrent,hpMax,willCurrent,willMax,hpPercent,statusCondition,hungerPercent,notes,potionStabilized}=JSON.parse(raw);
  return {mega:false,transferBlock:null,healingBlock:null,porygon,values:{
    dbId,hpCurrent,hpMax,willCurrent,willMax,hpPercent,statusCondition,hungerPercent,notes,potionStabilized,
    slotNumber:1,isReserve:false
  }};
}

async function transfer(db:D1Database,m:Member,account:string,pid:number,source:number|null,target:number,
  reserve:boolean,requestedSlot:number|null){
  const c=m.campaignId,master=m.role==='master';
  const rows=await db.prepare('SELECT trainer,revision,state FROM roster WHERE campaign=? AND trainer IN (?,?)')
    .bind(c,source,target).all<TeamRow>();
  const from=rows.results.find(r=>r.trainer===source),to=rows.results.find(r=>r.trainer===target);
  if(!to||source!==null&&!from)fail(404,'UNKNOWN_TRAINER');
  const a:State|null=from?JSON.parse(from.state):null;
  const b:State=source===target&&a?a:JSON.parse(to.state);
  const sceneArgs=teamLockArgs(c,source,target,pid);
  const saved: D1PreparedStatement[]=[];
  let entry:State['pokemon'][number],name:string;
  let bagToken:string|null=null;
  if(a&&from){
    const index=a.pokemon.findIndex(p=>p.values.dbId===pid);
    if(index<0)fail(404,'POKEMON_NOT_AVAILABLE');
    [entry]=a.pokemon.splice(index,1);
    if(source===target&&entry.values.isReserve===reserve)return [];
    if(entry.transferBlock||entry.mega)fail(409,'TRANSFER_BLOCKED',entry.transferBlock??'Trasformazione attiva.');
    const base=await db.prepare(`SELECT p.porygon,h.name FROM profiles p JOIN holders h USING(campaign,pokemon)
      WHERE p.campaign=? AND p.pokemon=? AND h.trainer=?`).bind(c,pid,source).first<{porygon:number;name:string}>();
    if(!base)fail(409,'ROSTER_STALE');
    name=base.name;
    const {layout,fields}=await changeEquipment(db,c,String(source),pid,null);
    const next=await snapshot(layout);
    bagToken=layout.token;
    entry.porygon=!!base.porygon;
    Object.assign(entry.values,fields);
    saved.push(db.prepare('UPDATE bags SET items=?,token=? WHERE campaign=? AND trainer=? AND changes()=1')
      .bind(next.items,next.token,c,source));
  }else{
    if(!master)fail(403,'MASTER_REQUIRED');
    const wild=await db.prepare(`SELECT p.profile,p.porygon,p.blocked FROM wild_profiles p
      WHERE p.campaign=? AND p.pokemon=? AND EXISTS(SELECT 1 FROM imports WHERE name='wildProfiles')`)
      .bind(c,pid).first<{profile:string;porygon:number;blocked:string|null}>();
    if(!wild)fail(503,'WILD_PROFILES_IMPORT_REQUIRED');
    if(wild.blocked)fail(409,'TRANSFER_BLOCKED',wild.blocked);
    entry=wildEntry(wild.profile,!!wild.porygon);
    name=JSON.parse(wild.profile).name;
    Object.assign(entry.values,{heldInventoryId:null,heldItemId:null,heldItemName:null,heldEquipment:null});
    saved.push(db.prepare(`INSERT INTO profiles(campaign,pokemon,rank_index,porygon,profile,master_notes)
      SELECT w.campaign,w.pokemon,w.rank_index,w.porygon,w.profile,a.card->>'$.masterNotes'
      FROM wild_profiles w JOIN admin_pokemon a USING(campaign,pokemon)
      WHERE w.campaign=? AND w.pokemon=? AND changes()=1`).bind(c,pid));
    // Il claim toglie il Pokémon dal pool selvatico: la riga wild_profiles va rimossa nella stessa
    // catena (changes()=1), altrimenti un possessedore resterebbe elencato due volte.
    saved.push(db.prepare('DELETE FROM wild_profiles WHERE campaign=? AND pokemon=? AND changes()=1').bind(c,pid));
  }
  if(b.pokemon.some(p=>p.values.dbId===pid))fail(409,'ROSTER_STALE');
  const group=b.pokemon.filter(p=>p.values.isReserve===reserve);
  if(!reserve&&group.length>=6)fail(409,'TEAM_FULL','Squadra piena.');
  const slot=requestedSlot??Math.max(0,...group.map(p=>p.values.slotNumber))+1;
  if(!Number.isSafeInteger(slot)||requestedSlot!==null&&!available(b).includes(slot))fail(409,'SLOT_TAKEN','Slot occupato.');
  Object.assign(entry.values,{slotNumber:slot,isReserve:reserve});
  b.pokemon.push(entry);
  for(const team of new Set([a,b])){
    if(!team)continue;
    const allowed=new Set(team.pokemon.filter(p=>p.porygon&&!p.values.isReserve).map(p=>'db-pkmn-'+p.values.dbId));
    team.trainer.porygonInsideIds=(team.trainer.porygonInsideIds??[]).filter(id=>allowed.has(id));
  }
  const scene=await planTeamScene(db,c,[{id:pid,name,trainer:target,reserve}]);
  const guard=`AND EXISTS(SELECT 1 FROM roster WHERE campaign=? AND trainer=? AND revision=?)
    AND EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE account=? AND campaignId=? AND revision=? AND status='active'
      AND role=? AND (role='master' OR trainerId=?))
    AND ${teamUnlockedSQL} AND ${scene.guard}`;
  const args=[c,target,to.revision,account,c,m.revision,m.role,m.trainerId,...sceneArgs,...scene.params];
  const claim=from?db.prepare(`UPDATE holders SET trainer=? WHERE campaign=? AND trainer=? AND pokemon=? AND blocked IS NULL
      AND EXISTS(SELECT 1 FROM roster WHERE campaign=? AND trainer=? AND revision=?)
      AND EXISTS(SELECT 1 FROM bags WHERE campaign=? AND trainer=? AND token=?) ${guard}`)
      .bind(target,c,source,pid,c,source,from.revision,c,source,bagToken,...args)
    :db.prepare(`INSERT INTO holders(campaign,trainer,pokemon,name,blocked)
      SELECT ?,?,?,?,NULL FROM wild_profiles w WHERE w.campaign=? AND w.pokemon=? AND w.blocked IS NULL
      AND NOT EXISTS(SELECT 1 FROM holders WHERE campaign=? AND pokemon=?) ${guard}`)
      .bind(c,target,pid,name,c,pid,c,pid,...args);
  const count=source===null||source===target?1:2;
  const [changed]=await db.batch([
    claim,...saved,
    db.prepare(`UPDATE roster SET revision=revision+1,state=CASE trainer WHEN ? THEN ? ELSE ? END
      WHERE campaign=? AND trainer IN (?,?) AND changes()=1`).bind(source,JSON.stringify(a),JSON.stringify(b),c,source,target),
    db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=?')
      .bind(c,account,(master?'transfer_pokemon/':'gift/')+pid+'/'+(source??'wild')+'/'+target,count),
    ...scene.writes
  ]);
  if(!changed.meta.changes)fail(409,'TRANSFER_CONFLICT','Verifica gli incontri aperti e aggiorna la squadra prima del trasferimento.');
  return [...new Set([String(target),'master',...(source?[String(source)]:[])])];
}
