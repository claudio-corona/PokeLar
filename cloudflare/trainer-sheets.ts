import {personalPortraitUrl} from './portrait-media.ts';
import {fail,membershipSQL,type Member} from './auth.ts';
import {teamLockArgs,teamUnlockedSQL} from './team-scene.ts';

export async function trainerIndex(db:D1Database,m:Member){
  if(m.role!=='master')fail(403,'MASTER_REQUIRED');
  if(!await db.prepare("SELECT 1 FROM imports WHERE name='trainerSheets'").first())fail(503,'TRAINER_IMPORT_REQUIRED');
  const rows=await db.prepare(`SELECT s.summary,o.trainer override_id,o.asset,p.trainer imported,t.name,t.trnrCode,t.trainerType,t.rank,
    r.state->>'$.trainer.hpCurrent' hp,r.state->>'$.trainer.hpMax' hpMax,
    r.state->>'$.trainer.willCurrent' will,r.state->>'$.trainer.willMax' willMax,
    (SELECT count(*) FROM json_each(r.state,'$.pokemon') WHERE value->>'$.values.isReserve'=0) active,
    (SELECT count(*) FROM json_each(r.state,'$.pokemon') WHERE value->>'$.values.isReserve'=1) reserve,
    (SELECT count(*) FROM pokedex d WHERE d.campaign=s.campaign AND d.trainer=s.trainer AND d.caught=1) caught,
    json_array_length(b.items) inventory,bal.pokedollars
    FROM trainer_sheets s
    LEFT JOIN scene_portrait_overrides o ON o.campaign=s.campaign AND o.trainer=s.trainer
    LEFT JOIN scene_portraits p ON p.campaign=s.campaign AND p.trainer=s.trainer
    LEFT JOIN trainers t ON t.campaign=s.campaign AND t.id=s.trainer
    LEFT JOIN roster r ON r.campaign=s.campaign AND r.trainer=s.trainer
    LEFT JOIN bags b ON b.campaign=s.campaign AND b.trainer=s.trainer
    LEFT JOIN trainer_balances bal ON bal.campaign=s.campaign AND bal.trainer=s.trainer
    WHERE s.campaign=? ORDER BY s.summary->>'$.is_archived',s.summary->>'$.trainer_type',s.summary->>'$.name' COLLATE NOCASE,s.trainer`)
    .bind(m.campaignId).all<{summary:string;override_id:number|null;asset:number|null;imported:number|null;name:string|null;trnrCode:string|null;trainerType:string;rank:string|null;
      hp:number|null;hpMax:number;will:number;willMax:number;active:number;reserve:number;caught:number;inventory:number|null;pokedollars:number|null}>();
  const mapped=rows.results.map(r=>{
    const summary=JSON.parse(r.summary);
    if(r.override_id)summary.image_url=r.asset?personalPortraitUrl(r.asset):null;
    else if(r.imported)summary.image_url='/api/media/admin/portrait/'+r.imported;
    if(r.name===null)return summary;
    Object.assign(summary,{name:r.name,trnr_code:r.trnrCode,trainer_type:r.trainerType,rank_label:r.rank,
      dex_caught_count:r.caught,inventory_count:r.inventory??summary.inventory_count,pokedollars:r.pokedollars??summary.pokedollars});
    if(r.hp!==null)Object.assign(summary,{hp_current:r.hp,hp_max:r.hpMax,will_current:r.will,will_max:r.willMax,
      team_count:r.active,reserve_count:r.reserve});
    return summary;
  });
  // Residui di eliminazioni parziali: allenatori senza scheda restano visibili (ed eliminabili)
  // dal Master, marcati come residuali.
  const leftover=await db.prepare(`SELECT t.id,t.name,t.trnrCode,t.trainerType,t.rank,
    r.state->>'$.trainer.hpCurrent' hp,r.state->>'$.trainer.hpMax' hpMax,
    r.state->>'$.trainer.willCurrent' will,r.state->>'$.trainer.willMax' willMax,
    (SELECT count(*) FROM json_each(r.state,'$.pokemon') WHERE value->>'$.values.isReserve'=0) active,
    (SELECT count(*) FROM json_each(r.state,'$.pokemon') WHERE value->>'$.values.isReserve'=1) reserve,
    (SELECT count(*) FROM pokedex d WHERE d.campaign=t.campaign AND d.trainer=t.id AND d.caught=1) caught,
    json_array_length(b.items) inventory,bal.pokedollars,o.trainer override_id,o.asset,p.trainer imported
    FROM trainers t
    LEFT JOIN scene_portrait_overrides o ON o.campaign=t.campaign AND o.trainer=t.id
    LEFT JOIN scene_portraits p ON p.campaign=t.campaign AND p.trainer=t.id
    LEFT JOIN roster r ON r.campaign=t.campaign AND r.trainer=t.id
    LEFT JOIN bags b ON b.campaign=t.campaign AND b.trainer=t.id
    LEFT JOIN trainer_balances bal ON bal.campaign=t.campaign AND bal.trainer=t.id
    WHERE t.campaign=? AND NOT EXISTS(SELECT 1 FROM trainer_sheets s WHERE s.campaign=t.campaign AND s.trainer=t.id)
    ORDER BY t.name COLLATE NOCASE,t.id`).bind(m.campaignId).all<{id:number;name:string;trnrCode:string|null;trainerType:string;rank:string|null;
      hp:number|null;hpMax:number;will:number;willMax:number;active:number;reserve:number;caught:number;inventory:number|null;pokedollars:number|null;
      override_id:number|null;asset:number|null;imported:number|null}>();
  return {trainers:[...mapped,...leftover.results.map(r=>({
    id:r.id,name:r.name,trnr_code:r.trnrCode??'',trainer_type:r.trainerType,rank_label:r.rank,age:null,nature:null,
    image_url:r.override_id?(r.asset?personalPortraitUrl(r.asset):null):(r.imported?'/api/media/admin/portrait/'+r.imported:null),
    hp_current:r.hp,hp_max:r.hpMax,will_current:r.will,will_max:r.willMax,pokedollars:r.pokedollars,
    is_archived:0,team_count:r.active,reserve_count:r.reserve,inventory_count:r.inventory,dex_caught_count:r.caught,
    linked_emails:null,residual:1}))]};
}

type DexEntry={speciesId:number;seen:boolean;caught:boolean;notes?:string|null};
export async function saveTrainerDex(db:D1Database,m:Member,account:string,id:string,revision:number,req:Request){
  if(m.role!=='master')fail(403,'MASTER_REQUIRED');
  const body=await req.json<{entries:DexEntry[]}>();
  if(!Array.isArray(body?.entries))fail(400,'INVALID_POKEDEX');
  const seen=new Set<number>();
  const entries=body.entries.map(entry=>{
    if(!Number.isSafeInteger(entry?.speciesId)||entry.speciesId<1||seen.has(entry.speciesId)||
      typeof entry.seen!=='boolean'||typeof entry.caught!=='boolean'||entry.notes!=null&&typeof entry.notes!=='string')
      fail(400,'INVALID_POKEDEX_ENTRY');
    seen.add(entry.speciesId);
    return [entry.speciesId,Number(entry.seen),Number(entry.caught),entry.notes?.trim()||null];
  });
  if(!entries.length)return false;
  const data=JSON.stringify(entries),c=m.campaignId;
  const [result]=await db.batch([
    db.prepare(`UPDATE roster SET revision=revision+1 WHERE campaign=? AND trainer=? AND revision=?
      AND EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE account=? AND campaignId=? AND revision=? AND role='master' AND status='active')
      AND NOT EXISTS(SELECT 1 FROM json_each(?) j LEFT JOIN species s ON s.id=j.value->>0 WHERE s.id IS NULL)
      AND ${teamUnlockedSQL}`).bind(c,id,revision,account,c,m.revision,data,...teamLockArgs(c,null,Number(id),null)),
    db.prepare(`INSERT INTO pokedex(campaign,trainer,species,seen,caught,notes)
      SELECT ?,?,value->>0,value->>1,value->>2,value->>3 FROM json_each(?) WHERE changes()=1
      ON CONFLICT(campaign,trainer,species) DO UPDATE SET seen=excluded.seen,caught=excluded.caught,notes=excluded.notes`)
      .bind(c,id,data),
    db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()>0')
      .bind(c,account,'update_trainer_pokedex/'+id)
  ]);
  if(!result.meta.changes)fail(409,'POKEDEX_CONFLICT','Verifica le specie, la scheda e gli incontri aperti.');
  return true;
}
