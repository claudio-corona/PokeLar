/**
 * Pure TypeScript port of condition planners from
 * public/api/battle_conditions.php:
 * - pokelar_battle_new_condition_blocked (lines 13-35)
 * - pokelar_battle_condition_cards (lines 37-53)
 * - pokelar_battle_edit_condition (lines 93-161)
 * - pokelar_battle_confusion_penalty (lines 163-170)
 * - pokelar_battle_infatuated (lines 172-178) — re-exported via battle-conditions-helpers.ts
 * - pokelar_battle_round_confusion (lines 187-201)
 * - pokelar_battle_ice_break (lines 203-221)
 * - pokelar_battle_register_flinch (lines 255-261) — delegates to applyFlinchState
 *
 * Reuses BATTLE_CONDITIONS, confusionPenaltyByRank, escalateCondition,
 * typeModifier (battle-rules.ts), battleStatusParts / battleStatusLabel
 * (battle-status.ts), battleConditionImmune (battle-condition-immunity.ts),
 * applyFlinchState / isInfatuatedAgainst (battle-conditions-helpers.ts),
 * activeTerrainType (battle-combat-modifiers.ts), fieldRecords /
 * fieldWeatherSlug (battle-field-profiles.ts), and abilitySlugs
 * (battle-held.ts).
 *
 * Zero D1/PDO/R2/network/filesystem/RNG/clock access. Never mutates inputs.
 */

import {
  BATTLE_CONDITIONS,
  confusionPenaltyByRank,
  escalateCondition,
  statusSlug,
  typeModifier,
} from './battle-rules.ts';
import {battleStatusLabel,battleStatusParts} from './battle-status.ts';
import {battleConditionImmune} from './battle-condition-immunity.ts';
import {
  applyFlinchState,
  isInfatuatedAgainst,
  type ConditionsHelperState,
} from './battle-conditions-helpers.ts';
import {activeTerrainType} from './battle-combat-modifiers.ts';
import {fieldRecords,fieldWeatherSlug} from './battle-field-profiles.ts';
import {abilitySlugs} from './battle-held.ts';

export type ConditionPlannerAbility=string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean};

export type ConditionPlannerMove={
  id:number;
  isLearned?:boolean;
};

export type ConditionPlannerPokemon={
  dbId?:number|null;
  hpCurrent:number;
  statusCondition?:string|null;
  types?:string;
  species?:string;
  rank?:string|null;
  abilities?:readonly ConditionPlannerAbility[];
  moves?:readonly ConditionPlannerMove[];
  ignoreStatusImmunity?:boolean;
  _battleIgnoreForceFields?:boolean;
};

export type ConditionPlannerParticipant={
  key:string;
  name:string;
  team:string;
  pokemonId?:number|null;
  active?:boolean;
};

export type ConditionPlannerState={
  round:number;
  turnSequence?:number;
  weather?:string|null;
  terrainSuppressed?:boolean;
  participants?:Readonly<Record<string,ConditionPlannerParticipant>>;
  effects?:Readonly<Record<string,{
    kind?:string;
    name?:string;
    presetId?:string;
    team?:string;
    protectedKey?:string;
    fieldRule?:{effect?:string;preventNewConditions?:boolean}&Record<string,unknown>;
  }&Record<string,unknown>>>;
  conditions?:Readonly<Record<string,Record<string,Record<string,unknown>>>>;
  flinchRound?:Readonly<Record<string,number>>;
  combatEffects?:Readonly<Record<string,{abilityStats?:Readonly<Record<string,Record<string,number>>>}&Record<string,unknown>>>;
  closeoutField?:{uproar?:number}|null;
};

export type ConditionCard={
  id:string;
  label:string;
  category:'fissa'|'aggravante'|'volatile';
  grade:number;
  damage:number;
  growth:number;
  recovery:number;
  origin:string;
  round:number|null;
  successes:number;
  iceHp:number|null;
  expiresRound?:number|null;
};

export {isInfatuatedAgainst};

function cloneConditions(
  raw:ConditionPlannerState['conditions']
):Record<string,Record<string,Record<string,unknown>>>{
  const out:Record<string,Record<string,Record<string,unknown>>>={};
  for(const [k,byKind] of Object.entries(raw??{})){
    const inner:Record<string,Record<string,unknown>>={};
    for(const [kind,rec] of Object.entries(byKind??{})){
      inner[kind]={...(rec??{})};
    }
    out[k]=inner;
  }
  return out;
}

/** Pure mirror of pokelar_battle_new_condition_blocked (battle_conditions.php:13-35). */
export function isNewConditionBlocked(
  state:ConditionPlannerState,
  pokemon:ConditionPlannerPokemon,
  kind:string,
  weatherOverride?:string|null
):boolean{
  if(pokemon.ignoreStatusImmunity)return false;
  const rawWeather=weatherOverride!==undefined?weatherOverride:(state.weather??null);
  const weather=rawWeather?statusSlug(fieldWeatherSlug(rawWeather)):null;
  const slugs=abilitySlugs(pokemon.abilities);
  if(
    battleConditionImmune(
      {types:pokemon.types,species:pokemon.species,abilities:slugs},
      kind,
      weather,
      true
    )
  ){
    return true;
  }
  if(kind==='sleep'&&state.closeoutField?.uproar===state.round)return true;
  if(weather==='temporale'&&(kind==='burn'||kind==='majorBurn'||kind==='severeBurn')){
    return true;
  }
  if((weather==='desertico'||weather==='sole-cocente')&&kind==='freeze'){
    return true;
  }
  if(weather==='pioggia'&&(kind==='majorBurn'||kind==='severeBurn')){
    return true;
  }
  if(activeTerrainType(state)==='fairy')return true;
  if(!pokemon._battleIgnoreForceFields){
    for(const member of Object.values(state.participants??{})){
      if((member.pokemonId??null)!==(pokemon.dbId??undefined))continue;
      const records=fieldRecords(
        {
          terrainSuppressed:state.terrainSuppressed,
          effects:state.effects as Parameters<typeof fieldRecords>[0]['effects'],
        },
        'forceField',
        member
      );
      for(const rec of records){
        if(rec.fieldRule?.preventNewConditions)return true;
      }
    }
  }
  return false;
}

/** Pure mirror of pokelar_battle_condition_cards (battle_conditions.php:37-53). */
export function buildConditionCards(
  state:ConditionPlannerState,
  key:string,
  pokemon:ConditionPlannerPokemon
):ConditionCard[]{
  const slugs=abilitySlugs(pokemon.abilities);
  if(slugs.includes('comatose')||slugs.includes('sonno-assoluto')){
    return [{
      id:'comatose',
      label:'Sonno Assoluto',
      category:'fissa',
      grade:1,
      damage:0,
      growth:0,
      recovery:0,
      origin:'Sonno Assoluto',
      round:null,
      successes:0,
      iceHp:null,
    }];
  }
  const {known}=battleStatusParts(pokemon.statusCondition);
  const cards:ConditionCard[]=[];
  for(const kind of known){
    const spec=BATTLE_CONDITIONS[kind];
    if(!spec)continue;
    const saved=state.conditions?.[key]?.[kind]??{};
    cards.push({
      id:kind,
      label:spec.label,
      category:spec.category,
      grade:spec.grade,
      damage:spec.damage,
      growth:spec.growth,
      recovery:spec.recovery,
      origin:typeof saved.origin==='string'?saved.origin:'Scheda Pokémon',
      round:typeof saved.appliedRound==='number'?saved.appliedRound:null,
      successes:typeof saved.successes==='number'?saved.successes:0,
      iceHp:typeof saved.iceHp==='number'?saved.iceHp:null,
      expiresRound:typeof saved.expiresRound==='number'?saved.expiresRound:null,
    });
  }
  return cards;
}

/** Pure mirror of pokelar_battle_confusion_penalty (battle_conditions.php:163-170). */
export function getConfusionPenalty(
  state:ConditionPlannerState,
  key:string,
  pokemon:ConditionPlannerPokemon
):number{
  if(state.conditions?.[key]?.confusion?.clearRound===state.round)return 0;
  const {known}=battleStatusParts(pokemon.statusCondition);
  if(!known.has('confusion'))return 0;
  const slugs=abilitySlugs(pokemon.abilities);
  if(battleConditionImmune({types:pokemon.types,species:pokemon.species,abilities:slugs},'confusion',null,false)){
    return 0;
  }
  return confusionPenaltyByRank(pokemon.rank??undefined);
}

export type EditConditionResult=
  |{status:'error';reason:string}
  |{
    status:'removed';
    label:string;
    removedKind:string;
    nextStatusCondition:string;
  }
  |{
    status:'applied';
    label:string;
    finalKind:string;
    nextStatusCondition:string;
    params:Record<string,unknown>;
    audit:Record<string,unknown>;
    nextConditions:Record<string,Record<string,Record<string,unknown>>>;
    nextFlinchRound:Record<string,number>;
    nextCombatEffects:Record<string,{abilityStats?:Record<string,Record<string,number>>}&Record<string,unknown>>;
    synchronizeTarget:string|null;
  };

/** Pure mirror of pokelar_battle_edit_condition (battle_conditions.php:93-161). */
export function planEditCondition(opts:{
  state:ConditionPlannerState;
  participant:ConditionPlannerParticipant;
  pokemon:ConditionPlannerPokemon|null|undefined;
  body:{
    condition?:unknown;
    remove?:boolean;
    loved?:unknown;
    moveId?:unknown;
    retainDisabledMoves?:boolean;
  };
  origin?:string;
  applier?:string|null;
  bypass?:boolean;
  teamSweetVeilBlocked?:boolean;
  weatherOverride?:string|null;
}):EditConditionResult{
  const {state,participant,pokemon,body}=opts;
  const origin=opts.origin??'Master';
  const applier=opts.applier??null;
  const bypass=opts.bypass??false;
  const key=participant.key;
  const rawKind=body.condition;
  if(typeof rawKind!=='string'||!Object.hasOwn(BATTLE_CONDITIONS,rawKind)){
    return {status:'error',reason:'Condizione non valida.'};
  }
  if(!pokemon){
    return {status:'error',reason:'Pokémon non disponibile.'};
  }
  const effectivePokemon:ConditionPlannerPokemon=bypass
    ?{...pokemon,ignoreStatusImmunity:true}
    :pokemon;
  const {known}=battleStatusParts(effectivePokemon.statusCondition);

  if(body.remove){
    const remaining=[...known].filter((k)=>k!==rawKind);
    return {
      status:'removed',
      label:`Rimossa · ${BATTLE_CONDITIONS[rawKind].label}`,
      removedKind:rawKind,
      nextStatusCondition:battleStatusLabel(remaining,effectivePokemon.statusCondition),
    };
  }

  if(
    effectivePokemon.hpCurrent<=0||
    isNewConditionBlocked(state,effectivePokemon,rawKind,opts.weatherOverride)||
    (!bypass&&rawKind==='sleep'&&Boolean(opts.teamSweetVeilBlocked))
  ){
    return {status:'error',reason:'Il Pokémon non può ricevere questa condizione.'};
  }

  let nextConditions=cloneConditions(state.conditions);
  let nextFlinchRound:Record<string,number>={...(state.flinchRound??{})};
  const nextCombatEffects:Record<string,{abilityStats?:Record<string,Record<string,number>>}&Record<string,unknown>>={};
  for(const [k,v] of Object.entries(state.combatEffects??{})){
    nextCombatEffects[k]={...v};
    if(v.abilityStats){
      nextCombatEffects[k].abilityStats=Object.fromEntries(
        Object.entries(v.abilityStats).map(([ak,av])=>[ak,{...av}])
      );
    }
  }

  const params:Record<string,unknown>={};
  if(rawKind==='attraction'){
    const lovedKey=typeof body.loved==='string'?body.loved:null;
    const loved=lovedKey?state.participants?.[lovedKey]:undefined;
    if(!loved||loved.key===key){
      return {status:'error',reason:'Seleziona il soggetto amato.'};
    }
    params.sourceKey=loved.key;
  }

  if(rawKind==='disable'){
    const moveId=body.moveId;
    const learned=typeof moveId==='number'&&Number.isInteger(moveId)&&(effectivePokemon.moves??[]).some(
      (m)=>m.id===moveId&&Boolean(m.isLearned)
    );
    if(!learned){
      return {status:'error',reason:'Seleziona una mossa appresa da inibire.'};
    }
    const priorRaw=body.retainDisabledMoves&&origin==='Corpofunesto'
      ?nextConditions[key]?.disable?.moveIds
      :undefined;
    const prior=Array.isArray(priorRaw)?priorRaw.filter((id):id is number=>typeof id==='number'):[];
    params.moveIds=[...new Set([...prior,moveId])];
    params.moveId=moveId;
  }

  if(rawKind==='flinch'){
    if(nextFlinchRound[key]===state.round){
      return {status:'error',reason:'Il Pokémon ha già tentennato in questo round.'};
    }
    const flinchRes=applyFlinchState(
      {
        round:state.round,
        flinchRound:nextFlinchRound,
        combatEffects:nextCombatEffects as ConditionsHelperState['combatEffects'],
      },
      key,
      effectivePokemon.abilities
    );
    nextFlinchRound=flinchRes.flinchRound;
    if(flinchRes.steadfastBoosted){
      nextCombatEffects[key]={
        ...(nextCombatEffects[key]??{}),
        abilityStats:flinchRes.abilityStats,
      };
    }
  }

  const escalated=escalateCondition([...known],rawKind);
  const finalKind=escalated.final;
  const removeSet=new Set(escalated.remove);
  const nextKnown=[...known].filter((k)=>k!==finalKind&&!removeSet.has(k));
  nextKnown.push(finalKind);
  const label=BATTLE_CONDITIONS[finalKind].label;
  const nextStatusCondition=battleStatusLabel(nextKnown,effectivePokemon.statusCondition);

  if(Object.keys(params).length>0){
    const prev=nextConditions[key]?.[finalKind]??{};
    nextConditions={
      ...nextConditions,
      [key]:{
        ...(nextConditions[key]??{}),
        [finalKind]:{...prev,...params},
      },
    };
  }

  const slugs=abilitySlugs(effectivePokemon.abilities);
  const applierParticipant=applier?state.participants?.[applier]:undefined;
  const synchronizeTarget=(
    applier!==null&&
    applier!==key&&
    applierParticipant!==undefined&&
    applierParticipant.team!==participant.team&&
    (slugs.includes('synchronize')||slugs.includes('sincronismo'))
  )?applier:null;

  return {
    status:'applied',
    label:`Applicata · ${label}`,
    finalKind,
    nextStatusCondition,
    params,
    audit:{...params,origin,applier,bypassedImmunity:bypass},
    nextConditions,
    nextFlinchRound,
    nextCombatEffects,
    synchronizeTarget,
  };
}

/** Pure mirror of pokelar_battle_round_confusion (battle_conditions.php:187-201). */
export function planRoundConfusion(opts:{
  state:ConditionPlannerState;
  cardsByPokemonId:Readonly<Record<string,ConditionPlannerPokemon>>;
  rollsByKey:Readonly<Record<string,number|{successes:number}>>;
}):{
  entries:string[];
  clearedKeys:string[];
  nextConditions:Record<string,Record<string,Record<string,unknown>>>;
}{
  const {state,cardsByPokemonId,rollsByKey}=opts;
  const nextConditions=cloneConditions(state.conditions);
  const entries:string[]=[];
  const clearedKeys:string[]=[];

  for(const participant of Object.values(state.participants??{})){
    if(!participant.active||!participant.pokemonId)continue;
    const pokemon=cardsByPokemonId[String(participant.pokemonId)];
    if(!pokemon||pokemon.hpCurrent<=0)continue;
    const penalty=getConfusionPenalty(state,participant.key,pokemon);
    if(!penalty)continue;
    const rawRoll=rollsByKey[participant.key];
    if(rawRoll===undefined)continue;
    const rawSuccesses=typeof rawRoll==='number'?rawRoll:rawRoll.successes;
    const successes=Math.max(0,rawSuccesses-penalty);
    if(successes>=2){
      nextConditions[participant.key]={
        ...(nextConditions[participant.key]??{}),
        confusion:{
          ...(nextConditions[participant.key]?.confusion??{}),
          clearRound:state.round,
        },
      };
      clearedKeys.push(participant.key);
    }
    entries.push(`${participant.name} · Confusione · ${successes}/2 successi`);
  }

  return {entries,clearedKeys,nextConditions};
}

/** Pure mirror of pokelar_battle_ice_break (battle_conditions.php:203-221). */
export function planIceBreak(opts:{
  state:ConditionPlannerState;
  participant:ConditionPlannerParticipant;
  pokemon:ConditionPlannerPokemon|null|undefined;
  attackType?:string|null;
  damage?:number;
}):
  |{status:'error';reason:string}
  |{
    status:'resolved';
    iceHp:number;
    broken:boolean;
    label:string;
    nextStatusCondition:string;
    nextConditions:Record<string,Record<string,Record<string,unknown>>>;
  }{
  const {state,participant,pokemon}=opts;
  if(!pokemon){
    return {status:'error',reason:'Il Pokémon non è congelato.'};
  }
  const {known}=battleStatusParts(pokemon.statusCondition);
  if(!known.has('freeze')){
    return {status:'error',reason:'Il Pokémon non è congelato.'};
  }
  const key=participant.key;
  const ice=state.conditions?.[key]?.freeze??{};
  if(ice.lastAttempt===state.round){
    return {status:'error',reason:'Tentativo già registrato in questo round.'};
  }
  const cold=statusSlug(fieldWeatherSlug(state.weather??''))==='neve';
  const attackType=typeof opts.attackType==='string'?opts.attackType:'';
  const effective=attackType?(typeModifier(attackType,'ice')??0):0;
  const startHp=typeof ice.iceHp==='number'?ice.iceHp:(cold?7:5);
  const clampedDmg=Math.max(0,Math.min(100,Math.trunc(opts.damage??0)));
  const iceHp=effective>0?0:Math.max(0,startHp-clampedDmg);

  const nextConditions=cloneConditions(state.conditions);
  nextConditions[key]={
    ...(nextConditions[key]??{}),
    freeze:{
      ...(nextConditions[key]?.freeze??{}),
      iceHp,
      lastAttempt:state.round,
    },
  };
  const broken=iceHp===0;
  const nextStatusCondition=broken
    ?battleStatusLabel([...known].filter((k)=>k!=='freeze'),pokemon.statusCondition)
    :(pokemon.statusCondition??'Congelamento');

  return {
    status:'resolved',
    iceHp,
    broken,
    label:broken?'Blocco di ghiaccio spezzato':`Blocco di ghiaccio · ${iceHp} PS`,
    nextStatusCondition,
    nextConditions,
  };
}
