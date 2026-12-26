import {abilitySlugs} from './battle-held.ts';

/**
 * Pure TypeScript port of infatuation, flinch/Steadfast, and condition-turn guards
 * from public/api/battle_conditions.php.
 *
 * No D1, R2, network, filesystem or RNG access. Never mutates inputs.
 */

export type ConditionParticipant={
  key:string;
  team:string;
  active?:boolean;
};

export type ConditionEntry={
  sourceKey?:string|null;
  clearTurn?:number|null;
  lastTest?:string|null;
  [key:string]:unknown;
};

export type ConditionsHelperState={
  round:number;
  turnSequence?:number;
  participants?:Readonly<Record<string,ConditionParticipant>>;
  conditions?:Readonly<Record<string,Readonly<Record<string,ConditionEntry>>>>;
  flinchRound?:Readonly<Record<string,number>>;
  combatEffects?:Readonly<Record<string,{abilityStats?:Readonly<Record<string,Readonly<Record<string,number>>>>;[key:string]:unknown}>>;
};

export type FlinchRegistrationResult={
  flinchRound:Record<string,number>;
  steadfastBoosted:boolean;
  abilityStats:Record<string,Record<string,number>>;
};

/** Mirror of pokelar_battle_infatuated from public/api/battle_conditions.php. */
export function isInfatuatedAgainst(
  state:Pick<ConditionsHelperState,'turnSequence'|'participants'|'conditions'>,
  sourceKey:string,
  targetKey:string
):boolean{
  const sourceConds=state.conditions&&Object.hasOwn(state.conditions,sourceKey)
    ?state.conditions[sourceKey]
    :undefined;
  const attraction=sourceConds?.attraction;
  const lovedKey=typeof attraction?.sourceKey==='string'?attraction.sourceKey:'';
  if(!lovedKey)return false;

  const loved=state.participants&&Object.hasOwn(state.participants,lovedKey)
    ?state.participants[lovedKey]
    :undefined;
  const target=state.participants&&Object.hasOwn(state.participants,targetKey)
    ?state.participants[targetKey]
    :undefined;
  if(!loved?.active||!target)return false;
  if((attraction?.clearTurn??null)===(state.turnSequence??0))return false;
  return target.team===loved.team;
}

/** Pure non-mutating port of pokelar_battle_register_flinch. */
export function applyFlinchState(
  state:Pick<ConditionsHelperState,'round'|'flinchRound'|'combatEffects'>,
  key:string,
  abilities:readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[]|undefined
):FlinchRegistrationResult{
  const flinchRound:Record<string,number>={...(state.flinchRound??{}),[key]:state.round};
  const existingAbilityStats=state.combatEffects&&Object.hasOwn(state.combatEffects,key)
    ?state.combatEffects[key]?.abilityStats
    :undefined;
  const abilityStats:Record<string,Record<string,number>>={};
  if(existingAbilityStats){
    for(const [k,v] of Object.entries(existingAbilityStats))abilityStats[k]={...v};
  }
  const slugs=abilitySlugs(abilities);
  const steadfastBoosted=slugs.includes('steadfast')||slugs.includes('cuordeciso');
  if(steadfastBoosted){
    abilityStats.steadfast={dex:1};
  }
  return {flinchRound,steadfastBoosted,abilityStats};
}

/** Pure check whether an active condition blocks ordinary move/evade/react actions. */
export function isConditionBlockingAction(
  state:Pick<ConditionsHelperState,'conditions'>,
  key:string,
  actionKind:string,
  isImmune:(kind:string)=>boolean
):string|null{
  if(!['move','evade','react'].includes(actionKind))return null;
  const conds=state.conditions&&Object.hasOwn(state.conditions,key)?state.conditions[key]:undefined;
  if(!conds)return null;
  for(const kind of ['sleep','freeze'] as const){
    if(Object.hasOwn(conds,kind)&&conds[kind]&&!isImmune(kind)){
      return kind;
    }
  }
  return null;
}

/** Pure check whether attraction recovery can be attempted on the current turn. */
export function canAttemptAttractionRecovery(
  state:Pick<ConditionsHelperState,'round'|'turnSequence'|'conditions'>,
  key:string
):{allowed:boolean;token:string;reason?:string}{
  const token=`${state.round}:${state.turnSequence??0}`;
  const attraction=state.conditions&&Object.hasOwn(state.conditions,key)
    ?state.conditions[key]?.attraction
    :undefined;
  if(!attraction)return {allowed:false,token,reason:'CONDITION_NOT_PRESENT'};
  if(attraction.lastTest===token)return {allowed:false,token,reason:'CONDITION_ALREADY_TESTED'};
  return {allowed:true,token};
}
