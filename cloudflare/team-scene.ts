import {fail} from './auth.ts';

// Recheck inside the write transaction, including draft encounters not yet in Regia.
export const teamUnlockedSQL=`NOT EXISTS(
    SELECT 1 FROM scene_battle_subjects WHERE campaign=?
      AND ((kind='trainer' AND subject IN (?,?)) OR (kind='pokemon' AND subject=?))
  ) AND NOT EXISTS(
    SELECT 1 FROM battle_encounters e,json_each(e.state_json,'$.participants') p
    WHERE e.campaign=? AND e.status IN ('draft','active','paused') AND (
      p.value->>'$.trainerId' IN (?,?) OR p.value->>'$.pokemonId'=? OR
      (p.value->>'$.kind'='trainer' AND p.value->>'$.sourceId' IN (?,?)) OR
      (p.value->>'$.kind'='pokemon' AND p.value->>'$.sourceId'=?))
  )`;
export function teamLockArgs(c:string,from:number|null,to:number|null,pid:number|null){
  return [c,from,to,pid,c,from,to,pid,from,to,pid];
}

type SceneMember={id:number;name:string;trainer_id:number|null};
type ScenePosition={pokemon_id:number|null;revision:number;pokemon_mode:string|null};
type Scene={revision:number;pokemon?:SceneMember[];positions?:ScenePosition[]};
export type TeamChange={id:number;name:string;trainer:number|null;reserve:boolean};

// Keep token identities and visibility. A reserve member leaves the map. A Pokémon
// following its previous owner stays in place until the new owner gives an order.
export async function planTeamScene(db:D1Database,c:string,changes:TeamChange[]){
  const before=await db.prepare('SELECT data FROM scene_master_state WHERE campaign=?').bind(c).first<string>('data');
  const scene:Scene|null=before?JSON.parse(before):null;
  if(scene){
    const members=scene.pokemon??=[];
    for(const {id,name,trainer,reserve} of changes){
      const index=members.findIndex(p=>Number(p.id)===id);
      const old=members[index];
      const position=scene.positions?.find(p=>Number(p.pokemon_id)===id);
      if(reserve){
        if(old)members.splice(index,1);
        if(position&&position.pokemon_mode!=='ball'){
          Object.assign(position,{pokemon_mode:'ball',location_id:null,map_id:null,x:null,y:null,revision:Number(position.revision)+1});
        }
      }else{
        if(old&&old.trainer_id!==trainer&&position?.pokemon_mode==='follow'){
          position.pokemon_mode='stay';
          position.revision=Number(position.revision)+1;
        }
        if(old)Object.assign(old,{trainer_id:trainer,name});
        else members.push({id,name,trainer_id:trainer});
      }
    }
    scene.revision=Number(scene.revision)+1;
    if(!Number.isSafeInteger(scene.revision))fail(409,'INVALID_SCENE');
  }
  return {
    guard:'(SELECT data FROM scene_master_state WHERE campaign=?) IS ?',
    params:[c,before],
    // Called directly after the single audit insert, which is conditional on the roster write.
    writes:[
      ...(scene?[db.prepare('UPDATE scene_master_state SET data=? WHERE campaign=? AND changes()=1')
        .bind(JSON.stringify(scene),c)]:[]),
      db.prepare(`UPDATE scene_move_receipts SET status='cancelled' WHERE changes()=1 AND campaign=? AND status='pending'
        AND pokemon_id IN (SELECT value FROM json_each(?))`).bind(c,JSON.stringify(changes.map(p=>p.id)))
    ]
  };
}
