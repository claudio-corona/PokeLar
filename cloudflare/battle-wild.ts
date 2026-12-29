import {fail} from './auth.ts';
import {planTeamScene} from './team-scene.ts';
import {wildEntry} from './team.ts';

type Row={pokemon:number;profile:string;card:string;porygon:number;blocked:string|null};
export type WildCards=Map<number,Row>;
type Subject={stanceHp?:{extra:number;remaining:number};pokemonId:number|null;trainerId:number|null;captured?:boolean;hpCurrent?:number;willCurrent?:number;
  statusCondition?:string|null;hpMax?:number;willMax?:number};
type Write={sql:string;args:(string|number|null)[]};

// Keep the private admin card out of the participant, projection and capture receipts.
export async function wildCards(db:D1Database,campaign:string,ids:number[]){
  const cards:WildCards=new Map();
  if(!ids.length)return cards;
  const {results}=await db.prepare(`SELECT w.pokemon,w.profile,w.porygon,w.blocked,a.card
    FROM wild_profiles w JOIN admin_pokemon a USING(campaign,pokemon)
    WHERE w.campaign=? AND w.pokemon IN (SELECT value FROM json_each(?))
      AND a.card->>'$.trainerId' IS NULL
      AND NOT EXISTS(SELECT 1 FROM holders h WHERE h.campaign=w.campaign AND h.pokemon=w.pokemon)
      AND NOT EXISTS(SELECT 1 FROM profiles p WHERE p.campaign=w.campaign AND p.pokemon=w.pokemon)`)
    .bind(campaign,JSON.stringify(ids)).all<Row>();
  for(const row of results){
    const profile=JSON.parse(row.profile);
    if(profile.dbId!==row.pokemon||!Number.isInteger(profile.hpCurrent)||!Number.isInteger(profile.hpMax)||
        !Number.isInteger(profile.willCurrent)||!Number.isInteger(profile.willMax))fail(409,'INVALID_WILD_PROFILE');
    cards.set(row.pokemon,row);
  }
  return cards;
}

export function wildIds(participants:Record<string,Subject>){
  return Object.values(participants).flatMap(p=>p.pokemonId&&!p.trainerId&&!p.captured?[p.pokemonId]:[]);
}

// Checked by the first statement of the same D1 batch as the battle and roster.
export const wildGuard=`AND NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(
  SELECT 1 FROM wild_profiles w JOIN admin_pokemon a USING(campaign,pokemon)
  WHERE w.campaign=? AND w.pokemon=CAST(j.key AS INTEGER)
    AND w.profile=(j.value->>'$.profile') AND a.card=(j.value->>'$.card')
    AND w.blocked IS (j.value->>'$.blocked') AND w.porygon=(j.value->>'$.porygon')
    AND NOT EXISTS(SELECT 1 FROM holders h WHERE h.campaign=w.campaign AND h.pokemon=w.pokemon)
    AND NOT EXISTS(SELECT 1 FROM profiles p WHERE p.campaign=w.campaign AND p.pokemon=w.pokemon)
    AND NOT EXISTS(SELECT 1 FROM battle_encounters e,json_each(e.state_json,'$.participants') t
      WHERE e.campaign=w.campaign AND e.id<>? AND e.status IN ('draft','active','paused')
        AND (t.value->>'$.pokemonId')=w.pokemon)))`;

export function wildVitals(cards:WildCards,campaign:string,participants:Record<string,Subject>,writes?:Write[]){
  for(const raw of Object.values(participants)){
    const p=raw.stanceHp?{...raw,hpCurrent:raw.hpCurrent!-raw.stanceHp.remaining,hpMax:raw.hpMax!-raw.stanceHp.extra}:raw;
    if(!p.pokemonId||p.trainerId||p.captured)continue;
    const row=cards.get(p.pokemonId);
    if(!row)fail(409,'WILD_POKEMON_UNAVAILABLE');
    const card=JSON.parse(row.profile);
    if(card.hpCurrent===p.hpCurrent&&card.willCurrent===p.willCurrent&&card.hpMax===p.hpMax&&
      card.willMax===p.willMax&&(card.statusCondition??null)===(p.statusCondition??null))continue;
    if(!writes)fail(409,'WILD_POKEMON_CHANGED','La scheda del selvatico è cambiata fuori dallo scontro.');
    const vitals=JSON.stringify({hpCurrent:p.hpCurrent,hpPercent:Math.round(100*p.hpCurrent!/Math.max(1,p.hpMax!)),
      willCurrent:p.willCurrent,statusCondition:p.statusCondition??''});
    for(const [table,column] of [['wild_profiles','profile'],['admin_pokemon','card']]){
      writes.push({sql:`UPDATE ${table} SET ${column}=json_patch(${column},?) WHERE campaign=? AND pokemon=?`,
        args:[vitals,campaign,p.pokemonId]});
    }
  }
}

export function requireCapturable(row:Row|undefined){
  if(!row)fail(409,'WILD_POKEMON_UNAVAILABLE');
  const admin=JSON.parse(row.card);
  let flags=admin.battleProfile;
  if(typeof flags==='string'&&flags.trim()){
    try{flags=JSON.parse(flags);}catch{fail(409,'INVALID_BATTLE_PROFILE');}
  }
  if(row.blocked||flags?.capturable===false||admin.capturable===false)fail(409,'CAPTURE_FORBIDDEN','Questo esemplare non può essere catturato.');
  return row;
}

export async function planWildCapture(db:D1Database,campaign:string,row:Row,trainer:number,reserve:boolean,writes:Write[]){
  const entry=wildEntry(row.profile,!!row.porygon);
  const name=JSON.parse(row.profile).name||JSON.parse(row.card).name||'Pokémon';
  const id=row.pokemon;
  const owner=await db.prepare('SELECT name,trainerType FROM trainers WHERE campaign=? AND id=?')
    .bind(campaign,trainer).first<{name:string;trainerType:string}>();
  if(!owner)fail(409,'CAPTURE_TRAINER_UNAVAILABLE');
  const scene=await planTeamScene(db,campaign,[{id,name,trainer,reserve}]);
  writes.push({sql:`INSERT INTO holders(campaign,trainer,pokemon,name,blocked)
    SELECT ?,?,?,?,NULL WHERE 1`,args:[campaign,trainer,id,name]},
    {sql:`INSERT INTO profiles(campaign,pokemon,rank_index,porygon,profile,master_notes)
    SELECT w.campaign,w.pokemon,w.rank_index,w.porygon,w.profile,a.card->>'$.masterNotes'
    FROM wild_profiles w JOIN admin_pokemon a USING(campaign,pokemon)
    WHERE w.campaign=? AND w.pokemon=?`,args:[campaign,id]});
  return {entry,owner,scene};
}
