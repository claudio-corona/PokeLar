import {damageAfterType} from './battle-rules.ts';
import {battleCloseoutMode,type ProtectionMoveRules} from './battle-protection.ts';
import {hasMoveProperty} from './battle-held-passives.ts';

/**
 * Pure TypeScript port of:
 * - futureSight registration (public/api/battle_routes.php:2679-2680, 4423-4430)
 * - pokelar_battle_normalize_staged_damage (public/api/battle_routes.php:3047-3076)
 * - pokelar_battle_closeout_start_round (public/api/battle_closeout_moves.php:538-557)
 *
 * Handles delayed damage scheduling, trigger rounds, target replacement when
 * switched out or swapped, fainted targets, lethal damage flag, and duplicate
 * application prevention.
 *
 * No D1, R2, network, filesystem or RNG access. Never mutates inputs.
 */

export type CloseoutDelayedEntry={
  round:number;
  target:string;
  team:string;
  id:number;
  damage:number;
  name:string;
  lethal:boolean;
  actionId?:string;
};

export type CloseoutDelayedParticipant={
  key:string;
  team:string;
  name?:string;
  active?:boolean;
  pokemonId?:number|null;
};

export type CloseoutDelayedCard={
  hpCurrent?:number|null;
};

export type StagedDamageInput={
  damage?:number;
  details?:{
    damageRoll?:{
      successes:number;
      painPenalty?:number;
      conditionPenalty?:number;
    };
    effect?:number|null;
    luckyPower?:number;
    defense?:number;
    weatherReduction?:number;
    screenReduction?:number;
    shieldReduction?:number;
    abilityDamageAdjustments?:Readonly<Record<string,number>>|readonly number[];
    moldBreaker?:boolean;
    allyProtection?:boolean;
    maxDirectDamage?:number;
  };
};

export type RegisterFutureSightResult=
  |{status:'error';reason:string}
  |{status:'skipped';reason:'not_future_sight'|'missing_staged_damage'}
  |{
    status:'already_registered';
    actionId:string;
    nextCloseoutDelayed:CloseoutDelayedEntry[];
  }
  |{
    status:'registered';
    entry:CloseoutDelayedEntry;
    nextCloseoutDelayed:CloseoutDelayedEntry[];
    message:'Danno programmato per il prossimo round.';
  };

export type DelayedHpChange={
  participantKey:string;
  pokemonId:number;
  delta:number;
  lethal:boolean;
  ignoreDefense:true;
  hpBefore:number|null;
  hpAfter:number|null;
  fainted:boolean;
  name:string;
};

export type DelayedRoundOutcome={
  name:string;
  originalTargetKey:string;
  originalPokemonId:number;
  targetKey:string|null;
  pokemonId:number|null;
  replacedTarget:boolean;
  damage:number;
  lethal:boolean;
  status:'applied'|'skipped_no_target'|'skipped_zero_damage'|'skipped_duplicate';
  applied:DelayedHpChange|null;
};

export type CloseoutStartRoundResult={
  nextCloseoutDelayed:CloseoutDelayedEntry[];
  outcomes:DelayedRoundOutcome[];
  hpChanges:DelayedHpChange[];
  processedActionIds:string[];
};

function cloneDelayedList(
  raw:readonly CloseoutDelayedEntry[]|Readonly<Record<string,CloseoutDelayedEntry>>|undefined
):CloseoutDelayedEntry[]{
  if(!raw)return [];
  const items=Array.isArray(raw)?raw:Object.values(raw);
  return items.map((entry)=>({...entry}));
}

function sumAdjustments(
  adjustments:Readonly<Record<string,number>>|readonly number[]|undefined
):number{
  if(!adjustments)return 0;
  const list=Array.isArray(adjustments)?adjustments:Object.values(adjustments);
  let total=0;
  for(const v of list)total+=Number(v)||0;
  return total;
}

/** Pure port of pokelar_battle_damage_on_hit (battle_routes.php:3047-3054). */
function damageOnHit(
  roll:{successes:number;painPenalty?:number;conditionPenalty?:number},
  effect:number|null|undefined
):number{
  if(effect===null||effect===undefined)return 0;
  const successes=Math.max(
    0,
    roll.successes-(roll.painPenalty??0)-(roll.conditionPenalty??0)
  );
  // Minimum damage precedes resistance (Corebook pp. 52, 61).
  if(successes===0)return Math.max(0,1+Math.min(0,effect));
  return damageAfterType(successes,effect);
}

/** Pure port of pokelar_battle_normalize_staged_damage (battle_routes.php:3056-3076). */
export function normalizeStagedDamage(staged:StagedDamageInput):{damage:number}{
  const details=staged.details??{};
  let computed=Number(staged.damage??0);
  if(details.damageRoll&&Object.hasOwn(details,'effect')){
    const roll=details.damageRoll;
    const effect=details.effect??null;
    let base:number;
    if(details.luckyPower!==undefined){
      const successes=Math.max(
        0,
        roll.successes-(roll.painPenalty??0)-(roll.conditionPenalty??0)
      );
      base=effect===null
        ?0
        :Math.max(0,details.luckyPower+successes-(details.defense??0)+effect);
    }else{
      base=damageOnHit(roll,effect);
    }
    base=base>0?Math.max(1,base-(details.weatherReduction??0)):0;
    const unadjusted=Math.max(
      0,
      base-(details.screenReduction??0)-(details.shieldReduction??0)
    );
    computed=Math.max(
      0,
      unadjusted+(effect===null?0:sumAdjustments(details.abilityDamageAdjustments))
    );
    if(details.moldBreaker&&unadjusted>0&&computed===0){
      computed=unadjusted;
    }
  }
  if(details.allyProtection)computed=0;
  if(details.maxDirectDamage!==undefined){
    computed=Math.min(computed,details.maxDirectDamage);
  }
  return {damage:Math.max(0,Math.trunc(computed))};
}

/**
 * Pure port of futureSight validation + registration
 * (public/api/battle_routes.php:2679-2680 and 4423-4430).
 */
export function planRegisterFutureSight(opts:{
  round:number;
  closeoutDelayed?:readonly CloseoutDelayedEntry[]|Readonly<Record<string,CloseoutDelayedEntry>>;
  victim:CloseoutDelayedParticipant|null|undefined;
  moveRules:ProtectionMoveRules&{name_it?:string;properties_text?:string|null};
  stagedDamage:StagedDamageInput|null|undefined;
  actionId?:string|null;
}):RegisterFutureSightResult{
  const {round,victim,moveRules,stagedDamage}=opts;
  const nextCloseoutDelayed=cloneDelayedList(opts.closeoutDelayed);
  const isFutureSight=battleCloseoutMode(moveRules,'closeoutHit')==='futureSight';
  if(!isFutureSight){
    return {status:'skipped',reason:'not_future_sight'};
  }
  if(!victim?.pokemonId){
    return {
      status:'error',
      reason:'Danno differito su Allenatore da gestire al tavolo.'
    };
  }
  if(!stagedDamage){
    return {status:'skipped',reason:'missing_staged_damage'};
  }
  const actionId=opts.actionId?String(opts.actionId):undefined;
  if(actionId&&nextCloseoutDelayed.some((e)=>e.actionId===actionId)){
    return {status:'already_registered',actionId,nextCloseoutDelayed};
  }

  const normalized=normalizeStagedDamage(stagedDamage);
  const entry:CloseoutDelayedEntry={
    round:round+1,
    target:victim.key,
    team:victim.team,
    id:victim.pokemonId,
    damage:normalized.damage,
    name:String(moveRules.name_it??'Divinazione'),
    lethal:hasMoveProperty(moveRules,'letale','lethal'),
    ...(actionId?{actionId}:{})
  };
  nextCloseoutDelayed.push(entry);

  return {
    status:'registered',
    entry,
    nextCloseoutDelayed,
    message:'Danno programmato per il prossimo round.'
  };
}

/**
 * Pure port of pokelar_battle_closeout_start_round
 * (public/api/battle_closeout_moves.php:538-557).
 *
 * Tracks processed `actionId`s and maintains a virtual HP map across entries
 * triggered in the same round so replacements reflect prior hits accurately
 * and no delayed entry is applied twice.
 */
export function planCloseoutStartRound(opts:{
  round:number;
  closeoutDelayed?:readonly CloseoutDelayedEntry[]|Readonly<Record<string,CloseoutDelayedEntry>>;
  participants:Readonly<Record<string,CloseoutDelayedParticipant>>;
  cardsByPokemonId?:Readonly<Record<string,CloseoutDelayedCard|null|undefined>>;
  cardsByKey?:Readonly<Record<string,CloseoutDelayedCard|null|undefined>>;
  alreadyProcessedActionIds?:readonly string[];
}):CloseoutStartRoundResult{
  const {round,participants,cardsByPokemonId,cardsByKey}=opts;
  const rawList=cloneDelayedList(opts.closeoutDelayed);
  const nextCloseoutDelayed:CloseoutDelayedEntry[]=[];
  const outcomes:DelayedRoundOutcome[]=[];
  const hpChanges:DelayedHpChange[]=[];
  const processedSet=new Set<string>(opts.alreadyProcessedActionIds??[]);
  const processedActionIds:string[]=[];
  const virtualHp=new Map<number,number>();

  const readHp=(member:CloseoutDelayedParticipant):number|null=>{
    const pid=member.pokemonId??0;
    if(!pid)return null;
    if(virtualHp.has(pid))return virtualHp.get(pid)!;
    const card=
      (cardsByPokemonId&&Object.hasOwn(cardsByPokemonId,String(pid))
        ?cardsByPokemonId[String(pid)]
        :undefined)
      ??(cardsByKey&&Object.hasOwn(cardsByKey,member.key)
        ?cardsByKey[member.key]
        :undefined);
    if(card?.hpCurrent===undefined||card?.hpCurrent===null)return null;
    virtualHp.set(pid,card.hpCurrent);
    return card.hpCurrent;
  };

  for(const effect of rawList){
    if(effect.round>round){
      nextCloseoutDelayed.push(effect);
      continue;
    }

    if(effect.actionId&&processedSet.has(effect.actionId)){
      outcomes.push({
        name:effect.name,
        originalTargetKey:effect.target,
        originalPokemonId:effect.id,
        targetKey:null,
        pokemonId:null,
        replacedTarget:false,
        damage:effect.damage,
        lethal:Boolean(effect.lethal),
        status:'skipped_duplicate',
        applied:null
      });
      continue;
    }
    if(effect.actionId){
      processedSet.add(effect.actionId);
      processedActionIds.push(effect.actionId);
    }

    const original=Object.hasOwn(participants,effect.target)
      ?participants[effect.target]
      :undefined;
    let chosen:CloseoutDelayedParticipant|null=null;
    let replacedTarget=false;

    if(original?.active&&original.pokemonId===effect.id){
      chosen=original;
    }else{
      replacedTarget=true;
      for(const other of Object.values(participants)){
        if(!other?.active||!other.pokemonId||other.team!==effect.team)continue;
        const hp=readHp(other);
        if(hp!==null&&hp>0){
          chosen=other;
          break;
        }
      }
    }

    if(!chosen||!chosen.pokemonId){
      outcomes.push({
        name:effect.name,
        originalTargetKey:effect.target,
        originalPokemonId:effect.id,
        targetKey:null,
        pokemonId:null,
        replacedTarget,
        damage:effect.damage,
        lethal:Boolean(effect.lethal),
        status:'skipped_no_target',
        applied:null
      });
      continue;
    }

    if(!effect.damage||effect.damage<=0){
      outcomes.push({
        name:effect.name,
        originalTargetKey:effect.target,
        originalPokemonId:effect.id,
        targetKey:chosen.key,
        pokemonId:chosen.pokemonId,
        replacedTarget,
        damage:0,
        lethal:Boolean(effect.lethal),
        status:'skipped_zero_damage',
        applied:null
      });
      continue;
    }

    const hpBefore=readHp(chosen);
    const hpAfter=hpBefore!==null?Math.max(0,hpBefore-effect.damage):null;
    if(hpAfter!==null){
      virtualHp.set(chosen.pokemonId,hpAfter);
    }
    const applied:DelayedHpChange={
      participantKey:chosen.key,
      pokemonId:chosen.pokemonId,
      delta:-effect.damage,
      lethal:Boolean(effect.lethal),
      ignoreDefense:true,
      hpBefore,
      hpAfter,
      fainted:hpAfter!==null?hpAfter===0:false,
      name:effect.name
    };
    hpChanges.push(applied);
    outcomes.push({
      name:effect.name,
      originalTargetKey:effect.target,
      originalPokemonId:effect.id,
      targetKey:chosen.key,
      pokemonId:chosen.pokemonId,
      replacedTarget,
      damage:effect.damage,
      lethal:Boolean(effect.lethal),
      status:'applied',
      applied
    });
  }

  return {
    nextCloseoutDelayed,
    outcomes,
    hpChanges,
    processedActionIds
  };
}
