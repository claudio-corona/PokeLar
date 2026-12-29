// Pokémon Training (S01) core: single-subject validation and training pool.
// Mirrors pokelar_as_training_subject() and pokelar_as_training_test() +
// pokelar_training_pool() from public/api/campaign_activity_training.php and
// public/api/progression.php. D1 has no FOR UPDATE, so the guards run without
// row locks; the trainer archive state is not checked (no Cloudflare flow
// sets it — activity-day.ts precedent). The session engine, Willpower, TP
// history and the request/decide/start endpoints land in later tasks (see
// TRAINING_IMPLEMENTATION_STATUS.md §6).

import {fail} from './auth.ts';
import {trainerInBattle} from './locations.ts';
import {trainerRollSheet,profileColumns,profileJoins,type RollProfile} from './entity-rolls.ts';
import {skillValue,trainerSkillEntries,type SkillKey} from '../src/data/pokeroleSkills.ts';
import {pokemonAttributes,trainerAttributes,pokemonSkillKeys,trainerSkillKeys} from './training-catalog.ts';
import {TRAINING_ERRORS,TRAINING_MODIFIER_MAX,TRAINING_POOL_MAX,TRAINING_RANK_BONUS,TRAINING_RANK_BONUS_THRESHOLD,type TrainingObedience,type TrainingTest} from './training-types.ts';

function err(key:keyof typeof TRAINING_ERRORS):never{
  return fail(TRAINING_ERRORS[key][0],key.toUpperCase(),TRAINING_ERRORS[key][1]);
}

export type TrainingSubject={
  trainer:{id:number;rank:number|null};
  pokemon:{id:number;rank:number|null};
  obedience:TrainingObedience;
};

// pokelar_as_training_subject: PG trainer and an active, non-reserve pokemon
// with hp, both in battle-free positions at the same location (follow/stay
// mode), with a defined rank and no extreme disobedience. The species row PHP
// returns is not needed here: Cloudflare traits come from the projected card
// profile (no species base_stats fallback, see status doc §6).
export async function trainingSubject(db:D1Database,campaign:string,trainerId:number,pokemonId:number):Promise<TrainingSubject>{
  const trainer=await db.prepare(`SELECT t.id FROM trainers t WHERE t.campaign=? AND t.id=? AND t.trainerType='PG'`)
    .bind(campaign,trainerId).first();
  const pokemon=await db.prepare(`SELECT p.value FROM roster r,json_each(r.state,'$.pokemon') p
    WHERE r.campaign=? AND r.trainer=? AND CAST(p.value->>'$.values.dbId' AS INTEGER)=?
      AND (p.value->>'$.values.isReserve' IS NULL OR p.value->>'$.values.isReserve' IN ('false','0'))
      AND CAST(p.value->>'$.values.hpCurrent' AS INTEGER)>0`)
    .bind(campaign,trainerId,pokemonId).first();
  if(!trainer||!pokemon)err('pokemonUnavailable');
  const trainerPosition=await db.prepare('SELECT location FROM scene_positions WHERE campaign=? AND trainer=?')
    .bind(campaign,trainerId).first<{location:number|null}>();
  const pokemonPosition=await db.prepare(`SELECT pos.value->>'$.location_id' location,pos.value->>'$.pokemon_mode' mode
    FROM scene_master_state ms,json_each(ms.data,'$.positions') pos
    WHERE ms.campaign=? AND CAST(pos.value->>'$.pokemon_id' AS INTEGER)=? LIMIT 1`)
    .bind(campaign,pokemonId).first<{location:string;mode:string}>();
  if(!trainerPosition?.location||!pokemonPosition||Number(pokemonPosition.location)!==trainerPosition.location||
    !['follow','stay'].includes(pokemonPosition.mode))err('pokemonAbsent');
  // trainerInBattle contributes two positional binds (campaign, trainer);
  // scene_battle_subjects covers the pokemon side of the PHP check.
  const battle=await db.prepare(`SELECT 1 WHERE ${trainerInBattle}
    OR EXISTS(SELECT 1 FROM scene_battle_subjects sbs
      WHERE sbs.campaign=? AND sbs.kind='pokemon' AND sbs.subject=?) LIMIT 1`)
    .bind(campaign,trainerId,campaign,pokemonId).first();
  if(battle)err('trainerInBattle');
  const ranks=await db.prepare(`SELECT pf.rank_index pokemonRank,s.rank_index ownerRank
    FROM profiles pf JOIN team_settings s ON s.campaign=pf.campaign AND s.trainer=?
    WHERE pf.campaign=? AND pf.pokemon=?`)
    .bind(campaign,trainerId,campaign,pokemonId).first<{pokemonRank:number|null;ownerRank:number|null}>();
  // pokelar_disobedience: diff 0 → none, 1 → low, higher → high; undefined
  // ranks mean undefined obedience. Only none/low pass.
  if(!ranks||ranks.pokemonRank===null||ranks.ownerRank===null)err('obedienceUndefined');
  const diff=Math.max(0,ranks.pokemonRank-ranks.ownerRank);
  if(diff>1)err('obedienceUndefined');
  return {trainer:{id:trainerId,rank:ranks.ownerRank},pokemon:{id:pokemonId,rank:ranks.pokemonRank},
    obedience:diff===0?'none':'low'};
}

// pokelar_as_training_unused: a pokemon already charged today, scheduled for
// execution today, or locked in a started operation cannot be trained again.
export async function trainingUnused(db:D1Database,campaign:string,pokemonId:number,day:number){
  const row=await db.prepare(`SELECT e.id FROM as_training_entries e
    LEFT JOIN as_operations o ON o.campaign=e.campaign AND o.id=e.operation
    LEFT JOIN as_session_control ctl ON ctl.campaign=e.campaign AND ctl.operation=e.operation
    WHERE e.campaign=? AND e.pokemon=? AND (e.charged_day=? OR ctl.execution_day=? OR o.status='started') LIMIT 1`)
    .bind(campaign,pokemonId,day,day).first();
  if(row)err('pokemonBusy');
}

// pokelar_as_training_test + pokelar_training_pool: the test keys must stay
// inside attribute/skill/modifier with an integer modifier within ±50, the
// subject must hold the requested attribute and a skill of its progression
// list (strict, canonical keys only), and the pool (projected attribute +
// skill value + rank bonus + modifier) must stay within 0..50.
export async function trainingTest(db:D1Database,campaign:string,subject:TrainingSubject,test:unknown,pokemon:boolean){
  if(!test||typeof test!=='object'||Array.isArray(test)||
    Object.keys(test).some(key=>!['attribute','skill','modifier'].includes(key)))err('invalidTest');
  const shape=test as TrainingTest;
  const modifier=shape.modifier;
  if(typeof modifier!=='number'||!Number.isInteger(modifier)||
    modifier<-TRAINING_MODIFIER_MAX||modifier>TRAINING_MODIFIER_MAX)err('invalidTest');
  const allowed=pokemon?pokemonSkillKeys:trainerSkillKeys;
  let attributes:Record<string,number>,points:number,rank:number|null;
  if(pokemon){
    const row=await db.prepare(`SELECT p.profile,g.profile progression,k.effects,k.hour
      FROM profiles p
      LEFT JOIN item_progression g ON g.campaign=p.campaign AND g.subject=p.pokemon AND g.kind='pokemon'
      LEFT JOIN campaign_clock k ON k.campaign=p.campaign
      WHERE p.campaign=? AND p.pokemon=?`)
      .bind(campaign,subject.pokemon.id).first<{profile:string;progression:string|null;effects:string|null;hour:number|null}>();
    // A pokemon without a card profile cannot build traits: PHP would reject
    // the attribute lookup (skillNotAllowed) on the broken projection.
    if(!row)err('skillNotAllowed');
    attributes=pokemonAttributes(row,subject.pokemon.id);
    const profile=JSON.parse(row.profile) as {skills?:Record<string,unknown>};
    points=skillValue(profile.skills??{},shape.skill as SkillKey);
    rank=subject.pokemon.rank;
  }else{
    const device=await db.prepare(`SELECT ${profileColumns} FROM roster r ${profileJoins}
      WHERE r.campaign=? AND r.trainer=?`).bind(campaign,subject.trainer.id).first<RollProfile>();
    const sheet=device?trainerRollSheet(device,String(subject.trainer.id)):null;
    if(!sheet)err('skillNotAllowed');
    attributes=trainerAttributes(sheet);
    points=trainerSkillEntries(sheet).find(entry=>entry.key===shape.skill)?.value??0;
    rank=subject.trainer.rank;
  }
  if(typeof shape.attribute!=='string'||!Object.hasOwn(attributes,shape.attribute)||
    typeof shape.skill!=='string'||!allowed.includes(shape.skill as SkillKey))err('skillNotAllowed');
  const bonus=rank!==null&&rank>=TRAINING_RANK_BONUS_THRESHOLD?TRAINING_RANK_BONUS:0;
  const pool=attributes[shape.attribute]+points+bonus+modifier;
  if(pool<0||pool>TRAINING_POOL_MAX)err('invalidReserve');
  return pool;
}