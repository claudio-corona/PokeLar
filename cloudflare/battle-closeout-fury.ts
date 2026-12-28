import {battleConditionImmune} from './battle-condition-immunity.ts';
import {activeTerrainType} from './battle-combat-modifiers.ts';
import {fieldRecords,type FieldEffectRecord} from './battle-field-profiles.ts';
import {abilitySlugs} from './battle-held.ts';

/**
 * Pure TypeScript port of:
 * - pokelar_battle_closeout_end_fury (public/api/battle_closeout_moves.php:504-520)
 * - pokelar_battle_closeout_fury_use (public/api/battle_closeout_moves.php:522-536)
 * - Rancore (grudgeDifficulty) portion of pokelar_battle_closeout_round
 *   (public/api/battle_closeout_moves.php:435-463)
 *
 * Handles consecutive fury attempts, clashes, automatic end-of-chain Confusion
 * (with status/field/KO immunity checks), Loyalty rolls, and progressive Rancore
 * difficulty.
 *
 * No D1, R2, network, filesystem or implicit RNG access. Never mutates inputs.
 */

type AbilityRef=string|{
  slug?:string;
  name?:string;
  nameEn?:string;
  isActive?:boolean;
};

export type CloseoutFuryMember={
  key:string;
  team:string;
  name?:string;
  active?:boolean;
  pokemonId?:number|null;
};

export type CloseoutFuryCard={
  hpCurrent?:number|null;
  loyalty?:number|null;
  species?:string|null;
  types?:string|null;
  abilities?:readonly AbilityRef[];
  ignoreStatusImmunity?:boolean;
  battleIgnoreForceFields?:boolean;
};

export type CloseoutFuryRecord={
  fury?:string;
  furyAttempts?:number;
  furyAttemptMove?:string;
  furyEnded?:Readonly<Record<string,number>>;
  grudgeDifficulty?:number;
  [key:string]:unknown;
};

export type CloseoutFuryFieldEffect=FieldEffectRecord&{
  kind?:string;
  name?:string;
  presetId?:string;
};

export type CloseoutFuryState={
  round:number;
  terrainSuppressed?:boolean;
  airLock?:boolean;
  effects?:Readonly<Record<string,CloseoutFuryFieldEffect>>;
  participants?:Readonly<Record<string,CloseoutFuryMember>>;
  closeout?:Readonly<Record<string,CloseoutFuryRecord>>;
};

export type FuryConfusionEdit={
  recipientKey:string;
  originKey:string;
  label:'Furia';
  payload:{condition:'confusion'};
  replaceAll:false;
};

export type FuryConfusionBlockedReason=
  |'ko'
  |'condition_immune'
  |'fairy_terrain'
  |'force_field'
  |'override'
  |null;

export type EndFuryResult={
  ended:boolean;
  pokemonId:number|null;
  fury:string|null;
  nextCloseout:Record<string,CloseoutFuryRecord>;
  confusionEdit:FuryConfusionEdit|null;
  confusionBlockedReason:FuryConfusionBlockedReason;
};

export type FuryUseResult={
  ignored:boolean;
  ignoredReason:'clash_without_active_fury'|'no_pokemon_id'|'missing_slug'|null;
  pokemonId:number|null;
  slug:string|null;
  furyActive:string|null;
  furyAttempts:number;
  endedResult:EndFuryResult|null;
  nextCloseout:Record<string,CloseoutFuryRecord>;
  nextRecord:CloseoutFuryRecord|null;
};

export type GrudgeRollInput={
  passed:boolean;
  successes?:number;
  faces?:readonly number[];
  pool?:number;
  difficulty?:number;
  formula?:string;
};

export type GrudgePendingRoll={
  participantKey:string;
  pokemonId:number;
  pool:number;
  difficulty:number;
  formula:'Rancore · Lealtà';
};

export type GrudgeSacrifice={
  participantKey:string;
  pokemonId:number;
  delta:number;
  hpBefore:number;
  hpAfter:0;
  reason:'Rancore';
};

export type GrudgeRoundEntry={
  name:'Rancore';
  key:string;
  pokemonId:number;
  roll:GrudgeRollInput;
  passed:boolean;
  difficultyBefore:number;
  difficultyAfter:number|null;
  sacrifice:GrudgeSacrifice|null;
};

export type GrudgeRoundResult={
  nextCloseout:Record<string,CloseoutFuryRecord>;
  results:GrudgeRoundEntry[];
  sacrifices:GrudgeSacrifice[];
  pendingRolls:GrudgePendingRoll[];
};

function slugText(raw:string):string{
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g,'')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g,'-')
    .replace(/^-|-$/g,'');
}

function activeWeatherSlug(
  state:Pick<CloseoutFuryState,'airLock'|'effects'>
):string|null{
  if(state.airLock)return null;
  const entries=Object.values(state.effects??{}).reverse();
  for(const effect of entries){
    if(effect?.kind==='Meteo'){
      const name=slugText(String(effect.name??''));
      return name||null;
    }
  }
  return null;
}

function cloneRecord(record:CloseoutFuryRecord|undefined):CloseoutFuryRecord{
  if(!record)return {};
  const copy:CloseoutFuryRecord={...record};
  if(record.furyEnded!==undefined){
    copy.furyEnded={...record.furyEnded};
  }
  return copy;
}

function cloneCloseout(
  source:Readonly<Record<string,CloseoutFuryRecord>>|undefined
):Record<string,CloseoutFuryRecord>{
  const out:Record<string,CloseoutFuryRecord>={};
  for(const [k,v] of Object.entries(source??{})){
    out[k]=cloneRecord(v);
  }
  return out;
}

function confusionBlockReason(
  state:CloseoutFuryState,
  member:CloseoutFuryMember,
  card:CloseoutFuryCard|null|undefined,
  confusionBlockedOverride?:boolean
):FuryConfusionBlockedReason{
  if((card?.hpCurrent??0)<=0)return 'ko';
  if(confusionBlockedOverride)return 'override';
  if(card?.ignoreStatusImmunity)return null;
  const weather=activeWeatherSlug(state);
  const slugs=abilitySlugs(card?.abilities);
  const immune=battleConditionImmune(
    {
      types:card?.types??undefined,
      species:card?.species??undefined,
      abilities:slugs
    },
    'confusion',
    weather,
    true
  );
  if(immune)return 'condition_immune';
  if(activeTerrainType(state)==='fairy')return 'fairy_terrain';
  if(!card?.battleIgnoreForceFields){
    const records=fieldRecords(state,'forceField',{key:member.key,team:member.team});
    if(records.some((r)=>Boolean(r.fieldRule?.preventNewConditions))){
      return 'force_field';
    }
  }
  return null;
}

/**
 * Pure port of pokelar_battle_closeout_end_fury
 * (public/api/battle_closeout_moves.php:504-520).
 */
export function planEndFury(opts:{
  state:CloseoutFuryState;
  member:CloseoutFuryMember;
  card:CloseoutFuryCard|null|undefined;
  confusionBlockedOverride?:boolean;
}):EndFuryResult{
  const {state,member,card,confusionBlockedOverride}=opts;
  const nextCloseout=cloneCloseout(state.closeout);
  const pid=member.pokemonId??0;
  if(!pid){
    return {
      ended:false,
      pokemonId:null,
      fury:null,
      nextCloseout,
      confusionEdit:null,
      confusionBlockedReason:null
    };
  }
  const idKey=String(pid);
  const entry=nextCloseout[idKey];
  const fury=entry?.fury??null;
  if(entry){
    delete entry.fury;
    delete entry.furyAttempts;
    delete entry.furyAttemptMove;
  }
  if(!fury){
    return {
      ended:false,
      pokemonId:pid,
      fury:null,
      nextCloseout,
      confusionEdit:null,
      confusionBlockedReason:null
    };
  }

  const updated:CloseoutFuryRecord=entry??{};
  updated.furyEnded={...(updated.furyEnded??{}),[fury]:state.round};
  nextCloseout[idKey]=updated;

  const blockedReason=confusionBlockReason(state,member,card,confusionBlockedOverride);
  if(blockedReason){
    return {
      ended:true,
      pokemonId:pid,
      fury,
      nextCloseout,
      confusionEdit:null,
      confusionBlockedReason:blockedReason
    };
  }

  return {
    ended:true,
    pokemonId:pid,
    fury,
    nextCloseout,
    confusionEdit:{
      recipientKey:member.key,
      originKey:member.key,
      label:'Furia',
      payload:{condition:'confusion'},
      replaceAll:false
    },
    confusionBlockedReason:null
  };
}

/**
 * Pure port of pokelar_battle_closeout_fury_use
 * (public/api/battle_closeout_moves.php:522-536).
 */
export function planFuryUse(opts:{
  state:CloseoutFuryState;
  member:CloseoutFuryMember;
  card:CloseoutFuryCard|null|undefined;
  rules:{slug?:string|null};
  clash:boolean;
  accuracyPassed:boolean;
  confusionBlockedOverride?:boolean;
}):FuryUseResult{
  const {state,member,card,rules,clash,accuracyPassed,confusionBlockedOverride}=opts;
  const nextCloseout=cloneCloseout(state.closeout);
  const pid=member.pokemonId??0;
  const slug=rules.slug?String(rules.slug):'';

  if(!pid){
    return {
      ignored:true,
      ignoredReason:'no_pokemon_id',
      pokemonId:null,
      slug:slug||null,
      furyActive:null,
      furyAttempts:0,
      endedResult:null,
      nextCloseout,
      nextRecord:null
    };
  }
  if(!slug){
    const existing=nextCloseout[String(pid)]??null;
    return {
      ignored:true,
      ignoredReason:'missing_slug',
      pokemonId:pid,
      slug:null,
      furyActive:existing?.fury??null,
      furyAttempts:existing?.furyAttempts??0,
      endedResult:null,
      nextCloseout,
      nextRecord:existing
    };
  }

  const idKey=String(pid);
  const chain:CloseoutFuryRecord=nextCloseout[idKey]??{};

  // PHP line 530: clash while no matching active fury does nothing.
  if(clash&&(chain.fury??null)!==slug){
    return {
      ignored:true,
      ignoredReason:'clash_without_active_fury',
      pokemonId:pid,
      slug,
      furyActive:chain.fury??null,
      furyAttempts:chain.furyAttempts??0,
      endedResult:null,
      nextCloseout,
      nextRecord:nextCloseout[idKey]??null
    };
  }

  if((chain.furyAttemptMove??null)!==slug){
    chain.furyAttempts=0;
  }
  chain.furyAttemptMove=slug;
  if(!clash&&accuracyPassed){
    chain.fury=slug;
  }
  chain.furyAttempts=(chain.furyAttempts??0)+1;
  nextCloseout[idKey]=chain;

  if(chain.furyAttempts>=3){
    const endedResult=planEndFury({
      state:{...state,closeout:nextCloseout},
      member,
      card,
      confusionBlockedOverride
    });
    return {
      ignored:false,
      ignoredReason:null,
      pokemonId:pid,
      slug,
      furyActive:null,
      furyAttempts:0,
      endedResult,
      nextCloseout:endedResult.nextCloseout,
      nextRecord:endedResult.nextCloseout[idKey]??null
    };
  }

  return {
    ignored:false,
    ignoredReason:null,
    pokemonId:pid,
    slug,
    furyActive:chain.fury??null,
    furyAttempts:chain.furyAttempts,
    endedResult:null,
    nextCloseout,
    nextRecord:chain
  };
}

/**
 * Pure port of the Rancore (grudgeDifficulty) portion of
 * pokelar_battle_closeout_round (public/api/battle_closeout_moves.php:435-463).
 */
export function planGrudgeRound(opts:{
  state:CloseoutFuryState;
  cardsByPokemonId?:Readonly<Record<string,CloseoutFuryCard|null|undefined>>;
  cardsByKey?:Readonly<Record<string,CloseoutFuryCard|null|undefined>>;
  rollResults?:Readonly<Record<string,GrudgeRollInput|undefined>>;
}):GrudgeRoundResult{
  const {state,cardsByPokemonId,cardsByKey,rollResults}=opts;
  const nextCloseout=cloneCloseout(state.closeout);
  const results:GrudgeRoundEntry[]=[];
  const sacrifices:GrudgeSacrifice[]=[];
  const pendingRolls:GrudgePendingRoll[]=[];

  for(const [memberKey,member] of Object.entries(state.participants??{})){
    const pid=member?.pokemonId??0;
    if(!pid)continue;
    const idKey=String(pid);
    if(!Object.hasOwn(nextCloseout,idKey))continue;
    const effects=nextCloseout[idKey];
    const difficulty=effects.grudgeDifficulty??0;
    if(!difficulty||!member.active)continue;

    const card=
      (cardsByPokemonId&&Object.hasOwn(cardsByPokemonId,idKey)?cardsByPokemonId[idKey]:undefined)
      ??(cardsByKey&&Object.hasOwn(cardsByKey,memberKey)?cardsByKey[memberKey]:undefined);
    const hpCurrent=card?.hpCurrent??0;
    if(hpCurrent<=0)continue;

    const pool=Math.max(0,Math.trunc(Number(card?.loyalty??0)));
    const key=member.key??memberKey;
    const suppliedRoll=
      (rollResults&&Object.hasOwn(rollResults,key)?rollResults[key]:undefined)
      ??(rollResults&&Object.hasOwn(rollResults,idKey)?rollResults[idKey]:undefined);

    if(!suppliedRoll){
      pendingRolls.push({
        participantKey:key,
        pokemonId:pid,
        pool,
        difficulty,
        formula:'Rancore · Lealtà'
      });
      continue;
    }

    const roll:GrudgeRollInput={
      ...suppliedRoll,
      pool:suppliedRoll.pool??pool,
      difficulty:suppliedRoll.difficulty??difficulty,
      formula:suppliedRoll.formula??'Rancore · Lealtà'
    };

    if(!roll.passed){
      const sacrifice:GrudgeSacrifice={
        participantKey:key,
        pokemonId:pid,
        delta:-hpCurrent,
        hpBefore:hpCurrent,
        hpAfter:0,
        reason:'Rancore'
      };
      delete effects.grudgeDifficulty;
      sacrifices.push(sacrifice);
      results.push({
        name:'Rancore',
        key,
        pokemonId:pid,
        roll,
        passed:false,
        difficultyBefore:difficulty,
        difficultyAfter:null,
        sacrifice
      });
    }else{
      const nextDifficulty=difficulty+1;
      effects.grudgeDifficulty=nextDifficulty;
      results.push({
        name:'Rancore',
        key,
        pokemonId:pid,
        roll,
        passed:true,
        difficultyBefore:difficulty,
        difficultyAfter:nextDifficulty,
        sacrifice:null
      });
    }
  }

  return {nextCloseout,results,sacrifices,pendingRolls};
}
