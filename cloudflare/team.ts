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
export async function members(db:D1Database,m:Member,t:string,state:State,inventory:Awaited<ReturnType<typeof bag>>){
  const data=await db.prepare(`SELECT p.profile,p.pokemon,p.rank_index rank,p.porygon,s.rank_index ownerRank,s.device,
    CASE WHEN ?='master' THEN p.master_notes END masterNotes
    FROM holders h JOIN profiles p ON h.campaign=p.campaign AND h.pokemon=p.pokemon
    JOIN team_settings s ON s.campaign=h.campaign AND s.trainer=h.trainer WHERE h.campaign=? AND h.trainer=?`)
    .bind(m.role,m.campaignId,t).all<{profile:string;pokemon:number;rank:number|null;ownerRank:number|null;
      porygon:number;device:number|null;masterNotes:string|null}>();
  const profiles=new Map(data.results.map(r=>[r.pokemon,r]));
  if(state.pokemon.length!==profiles.size)fail(409,'ROSTER_STALE');
  return state.pokemon.map(({values})=>{
    const row=profiles.get(values.dbId);
    if(!row)fail(409,'ROSTER_STALE');
    const p={...JSON.parse(row.profile),...values,masterNotes:row.masterNotes};
    const delta=row.rank===null||row.ownerRank===null?null:row.rank-row.ownerRank;
    p.disobedience=delta===null?null:delta<=0?'none':delta===1?'low':'high';
    if(p.megaSummary){
      const device=inventory.items.find(i=>i.dbId===row.device&&i.quantity>0);
      p.megaSummary.deviceName=device?.name??null;
      p.megaSummary.invalidDevice=!!row.device&&!device;
      for(const form of p.megaSummary.forms)form.stoneEquipped=!!p.heldInventoryId&&!!form.stoneName&&p.heldItemName===form.stoneName;
    }
    return p;
  });
}
export async function gift(db:D1Database,m:Member,account:string,pid:number,req:Request){
  const c=m.campaignId,source=Number(m.trainerId);
  if(m.role!=='trainer'||!source)fail(403,'TRAINER_REQUIRED');
  const body=await req.json<{targetTrainerId:number;slotNumber:number}>();
  const target=body?.targetTrainerId,slot=body?.slotNumber;
  if(!Number.isSafeInteger(target)||target<1||target===source||!Number.isInteger(slot)||slot<1||slot>12)fail(400,'INVALID_GIFT');
  const rows=await db.prepare('SELECT trainer,revision,state FROM roster WHERE campaign=? AND trainer IN (?,?)')
    .bind(c,source,target).all<TeamRow>();
  const from=rows.results.find(r=>r.trainer===source),to=rows.results.find(r=>r.trainer===target);
  if(!from||!to)fail(404,'UNKNOWN_TRAINER');
  const a:State=JSON.parse(from.state),b:State=JSON.parse(to.state);
  const index=a.pokemon.findIndex(p=>p.values.dbId===pid);
  if(index<0)fail(404,'POKEMON_NOT_AVAILABLE');
  if(!available(b).includes(slot)||b.pokemon.some(p=>p.values.dbId===pid))fail(409,'SLOT_TAKEN','Slot occupato o squadra piena.');
  const [entry]=a.pokemon.splice(index,1);
  if(entry.transferBlock)fail(409,'TRANSFER_BLOCKED',entry.transferBlock);
  const base=await db.prepare('SELECT porygon FROM profiles WHERE campaign=? AND pokemon=?').bind(c,pid).first<{porygon:number}>();
  if(!base)fail(409,'ROSTER_STALE');
  const {layout,fields}=await changeEquipment(db,c,String(source),pid,null);
  const next=await snapshot(layout);
  entry.porygon=!!base.porygon;
  Object.assign(entry.values,fields,{slotNumber:slot,isReserve:false});
  b.pokemon.push(entry);
  for(const team of [a,b]){
    const allowed=new Set(team.pokemon.filter(p=>p.porygon&&!p.values.isReserve).map(p=>'db-pkmn-'+p.values.dbId));
    team.trainer.porygonInsideIds=(team.trainer.porygonInsideIds??[]).filter(id=>allowed.has(id));
  }
  // Acquire both revisions and the source bag in one conditional write. The remaining
  // statements in the same D1 transaction only run when the ownership change succeeded.
  const [changed]=await db.batch([
    db.prepare(`UPDATE holders SET trainer=? WHERE campaign=? AND trainer=? AND pokemon=? AND blocked IS NULL
      AND EXISTS(SELECT 1 FROM roster WHERE campaign=? AND trainer=? AND revision=?)
      AND EXISTS(SELECT 1 FROM roster WHERE campaign=? AND trainer=? AND revision=?)
      AND EXISTS(SELECT 1 FROM bags WHERE campaign=? AND trainer=? AND token=?)
      AND EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE account=? AND campaignId=? AND revision=? AND trainerId=? AND status='active')`)
      .bind(target,c,source,pid,c,source,from.revision,c,target,to.revision,c,source,layout.token,account,c,m.revision,m.trainerId),
    db.prepare('UPDATE bags SET items=?,token=? WHERE campaign=? AND trainer=? AND changes()=1').bind(next.items,next.token,c,source),
    db.prepare(`UPDATE roster SET revision=revision+1,state=CASE trainer WHEN ? THEN ? ELSE ? END
      WHERE campaign=? AND trainer IN (?,?) AND changes()=1`).bind(source,JSON.stringify(a),JSON.stringify(b),c,source,target),
    db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=2')
      .bind(c,account,'gift/'+pid+'/'+source+'/'+target)
  ]);
  if(!changed.meta.changes)fail(409,'ROSTER_STALE','Squadra modificata. Aggiorna prima del trasferimento.');
  return [String(source),String(target),'master'];
}
