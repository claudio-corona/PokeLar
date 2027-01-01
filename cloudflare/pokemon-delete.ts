import {fail,membershipSQL,type Member} from './auth.ts';
import {changeEquipment,snapshot} from './inventory.ts';
import type {State} from './roster.ts';
import {teamLockArgs,teamUnlockedSQL} from './team-scene.ts';

type Scene={
  revision:number;
  positions:{id:number;pokemon_id?:number|null}[];
  visibility?:{position_id?:number|null}[];
  pokemon?:{id:number}[];
};

function removeToken(before:string,pid:number){
  const scene:Scene=JSON.parse(before);
  const ids=new Set(scene.positions.filter(p=>Number(p.pokemon_id)===pid).map(p=>Number(p.id)));
  scene.positions=scene.positions.filter(p=>!ids.has(Number(p.id)));
  scene.visibility=scene.visibility?.filter(p=>!ids.has(Number(p.position_id)));
  scene.pokemon=scene.pokemon?.filter(p=>Number(p.id)!==pid);
  scene.revision=Number(scene.revision)+1;
  if(!Number.isSafeInteger(scene.revision))fail(409,'INVALID_SCENE');
  return JSON.stringify(scene);
}

export async function deletePokemon(db:D1Database,m:Member,account:string,pid:number){
  if(m.role!=='master')fail(403,'MASTER_REQUIRED');
  if(!Number.isSafeInteger(pid))fail(404,'POKEMON_NOT_AVAILABLE');
  const c=m.campaignId;
  const row=await db.prepare(`SELECT a.card,h.trainer,r.revision,r.state,w.blocked,
      (SELECT data FROM scene_master_state WHERE campaign=a.campaign) scene,
      EXISTS(SELECT 1 FROM pokemon_training_locks l WHERE l.campaign=a.campaign AND l.pokemon=a.pokemon) training,
      (SELECT count(*) FROM imports WHERE name IN ('adminPokemon','wildProfiles','trainingLocks')) ready
    FROM admin_pokemon a LEFT JOIN holders h USING(campaign,pokemon)
    LEFT JOIN roster r ON r.campaign=a.campaign AND r.trainer=h.trainer
    LEFT JOIN wild_profiles w ON w.campaign=a.campaign AND w.pokemon=a.pokemon
    WHERE a.campaign=? AND a.pokemon=?`).bind(c,pid)
    .first<{card:string;trainer:number|null;revision:number|null;state:string|null;blocked:string|null;
      scene:string|null;training:number;ready:number}>();
  if(!row)fail(404,'POKEMON_NOT_AVAILABLE');
  if(row.ready!==3)fail(503,'ROSTER_IMPORT_REQUIRED');
  if(row.training)fail(409,'TRAINING_ACTIVE','Concludi l’allenamento prima di eliminare il Pokémon.');
  if(row.blocked)fail(409,'TRANSFER_BLOCKED',row.blocked);
  // holders è la sola fonte autorevole della proprietà: uno specchio card residuo non
  // blocca l'eliminazione di un Pokémon selvatico (il DELETE ricontrolla holders IS ?).
  const writes:D1PreparedStatement[]=[];
  let token:string|null=null;
  if(row.trainer!==null){
    if(!row.state)fail(409,'ROSTER_STALE');
    const state:State=JSON.parse(row.state);
    const index=state.pokemon.findIndex(p=>p.values.dbId===pid);
    if(index<0)fail(409,'ROSTER_STALE');
    const [entry]=state.pokemon.splice(index,1);
    if(entry.transferBlock||entry.mega)fail(409,'TRANSFER_BLOCKED',entry.transferBlock??'Trasformazione attiva.');
    state.trainer.porygonInsideIds=(state.trainer.porygonInsideIds??[]).filter(id=>id!=='db-pkmn-'+pid);
    const {layout}=await changeEquipment(db,c,String(row.trainer),pid,null);
    token=layout.token;
    const bag=await snapshot(layout);
    writes.push(
      db.prepare('UPDATE bags SET items=?,token=? WHERE campaign=? AND trainer=? AND changes()=1')
        .bind(bag.items,bag.token,c,row.trainer),
      db.prepare('UPDATE roster SET revision=revision+1,state=? WHERE campaign=? AND trainer=? AND changes()=1')
        .bind(JSON.stringify(state),c,row.trainer)
    );
  }
  if(row.scene)writes.push(db.prepare('UPDATE scene_master_state SET data=? WHERE campaign=? AND changes()=1')
    .bind(removeToken(row.scene,pid),c));
  const [deleted]=await db.batch([
    db.prepare(`DELETE FROM admin_pokemon WHERE campaign=? AND pokemon=? AND card=?
      AND EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE account=? AND campaignId=? AND role='master' AND revision=? AND status='active')
      AND (SELECT trainer FROM holders WHERE campaign=? AND pokemon=?) IS ?
      AND (? IS NULL OR EXISTS(SELECT 1 FROM roster r JOIN bags b USING(campaign,trainer)
        WHERE r.campaign=? AND r.trainer=? AND r.revision=? AND b.token=?))
      AND (SELECT data FROM scene_master_state WHERE campaign=?) IS ?
      AND NOT EXISTS(SELECT 1 FROM pokemon_training_locks WHERE campaign=? AND pokemon=?)
      AND NOT EXISTS(SELECT 1 FROM foraging_reviews WHERE campaign=? AND status IN ('pending','approved')
        AND command->>'$.support.pokemonId'=?)
      AND ${teamUnlockedSQL}`)
      .bind(c,pid,row.card,account,c,m.revision,c,pid,row.trainer,row.trainer,c,row.trainer,row.revision,token,c,row.scene,
        c,pid,c,pid,...teamLockArgs(c,null,row.trainer,pid)),
    ...writes,
    db.prepare("INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1")
      .bind(c,account,'delete_pokemon/'+pid)
  ]);
  if(!deleted.meta.changes)fail(409,'DELETE_CONFLICT','Verifica incontri e attività aperti, poi aggiorna la scheda.');
  return row.trainer===null?['master']:['master',String(row.trainer)];
}
