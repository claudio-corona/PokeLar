/**
 * Pure TypeScript port of the remaining stateful planners in
 * public/api/battle_move_timing.php:
 * - pokelar_battle_chain_attempt (lines 23-30)
 * - pokelar_battle_chain_hit (lines 32-62)
 * - pokelar_battle_charge_prepare & pokelar_battle_charge_start_effects (lines 108-130)
 * - pokelar_battle_charge_on_hit (lines 132-144)
 * - pokelar_battle_timing_cleanup (lines 146-171)
 * - pokelar_battle_action_will_cost (lines 200-209)
 * - pokelar_battle_ongoing_tick (lines 228-242)
 *
 * Reuses chainContext and chargeActions (battle-move-timing.ts),
 * listMoveMechanics (battle-move-mechanics.ts), opportunityPoolSize
 * (battle-combat-modifiers.ts), battleIsClosePhysical (battle-protection.ts),
 * and typeKey (battle-rules.ts).
 *
 * Zero D1/PDO/R2/network/filesystem/RNG/clock access. Never mutates inputs.
 */

import {
  chainContext,
  chargeActions,
  type TimingChainRecord,
  type TimingChargeRecord,
  type TimingCombatEffects,
  type TimingMoveRef,
  type TimingMoveRules,
  type TimingOngoingDamageRecord,
  type TimingPendingAction,
  type TimingState,
} from './battle-move-timing.ts';
import {abilitySlugs} from './battle-held.ts';
import {opportunityPoolSize} from './battle-combat-modifiers.ts';
import {
  battleIsClosePhysical,
  battleMechanics,
  type ProtectionActor,
} from './battle-protection.ts';
import {typeKey} from './battle-rules.ts';

export type TimingRollInput=number|{faces?:readonly number[];successes?:number}|readonly number[];

export type TimingPendingFull=Omit<TimingPendingAction,'move'>&{
  move?:TimingMoveRef|null;
  targets?:string[];
  originalTargets?:string[];
  chargeActions?:number;
  roll?:unknown;
};

export type TimingStateFull=TimingState&{
  weather?:string|null;
  participants?:Readonly<Record<string,{key:string;team?:string;pokemonId?:number|null;active?:boolean}>>;
  sceneEnded?:boolean;
  batonLocks?:Readonly<Record<string,number>>;
  pursuitMarks?:Readonly<Record<string,boolean>>;
  pursuitEvents?:Readonly<Record<string,Record<string,boolean>>>;
  itemEmbargo?:Readonly<Record<string,unknown>>;
  itemHistory?:Readonly<Record<string,unknown>>;
  recycleUses?:Readonly<Record<string,unknown>>;
  teaActions?:Readonly<Record<string,unknown>>;
  rechargeDebts?:Readonly<Record<string,Record<string,number>>>;
  moveTypeChanges?:Readonly<Record<string,unknown>>;
  moveSoundLocks?:Readonly<Record<string,boolean>>;
  catalogMoveRounds?:Readonly<Record<string,Record<string,number>>>;
  catalogDelayedConditions?:Readonly<Record<string,unknown>>;
  firstPokemonRound?:Readonly<Record<string,number>>;
  effects?:Readonly<Record<string,Record<string,unknown>>>;
};

export type TimingExtendedChargeRecord=TimingChargeRecord&{
  remaining?:number;
  lastOpportunity?:string;
  name?:string|null;
  roll?:unknown;
};

export type TimingExtendedCombatEffects=Omit<TimingCombatEffects,'charge'>&{
  moveChains?:Record<string,TimingChainRecord&{conditionApplied?:boolean;rewarded?:boolean}>;
  recordedMoves?:Record<string,number>;
  highCriticalScene?:boolean;
  closePhysicalDice?:boolean;
  charge?:TimingExtendedChargeRecord|null;
  ongoingDamage?:TimingOngoingDamageRecord&{lastTickRound?:number}|null;
};

export type TimingCardSnapshot={
  hpCurrent:number;
  types?:string|null;
  abilities?:readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[];
  willCurrent?:number;
  battleChanceDice?:number;
  [key:string]:unknown;
};

function cloneCombatMap(
  raw:Readonly<Record<string,TimingCombatEffects>>|undefined
):Record<string,TimingExtendedCombatEffects>{
  const out:Record<string,TimingExtendedCombatEffects>={};
  for(const [k,v] of Object.entries(raw??{})){
    const copy:TimingExtendedCombatEffects={...v} as TimingExtendedCombatEffects;
    if(v.moveChains){
      copy.moveChains=Object.fromEntries(
        Object.entries(v.moveChains).map(([tk,tv])=>[tk,{...tv}])
      );
    }
    if(copy.recordedMoves)copy.recordedMoves={...copy.recordedMoves};
    if(v.charge)copy.charge={...v.charge} as TimingExtendedCombatEffects['charge'];
    if(v.ongoingDamage)copy.ongoingDamage={...v.ongoingDamage} as TimingExtendedCombatEffects['ongoingDamage'];
    if(v.actionWillCost)copy.actionWillCost={...v.actionWillCost};
    out[k]=copy;
  }
  return out;
}

function resolveRollSuccesses(roll:TimingRollInput):number{
  if(typeof roll==='number')return Math.max(0,Math.trunc(roll));
  if(Array.isArray(roll))return roll.filter((f)=>typeof f==='number'&&f>=4).length;
  const obj=roll as {faces?:readonly number[];successes?:number};
  if(typeof obj.successes==='number')return Math.max(0,Math.trunc(obj.successes));
  if(Array.isArray(obj.faces))return obj.faces.filter((f)=>typeof f==='number'&&f>=4).length;
  return 0;
}

function hasCardType(types:string|null|undefined,wanted:string):boolean{
  const key=typeKey(wanted);
  if(!key)return false;
  return String(types??'')
    .split(/[\s/,;|]+/u)
    .map((t)=>typeKey(t))
    .includes(key);
}

/** Pure mirror of pokelar_battle_chain_attempt (battle_move_timing.php:23-30). */
export function planChainAttempt(opts:{
  state:TimingState;
  pending:TimingPendingFull;
  rules:TimingMoveRules;
}):{
  applied:boolean;
  nextPending:TimingPendingFull;
  nextCombatEffects:Record<string,TimingExtendedCombatEffects>;
}{
  const {state,pending,rules}=opts;
  const relevant=['repeatModifiers','repeatHitEffect','repeatConditionLimit','chainReward'];
  const all=battleMechanics(rules);
  const nextCombatEffects=cloneCombatMap(state.combatEffects);
  if(!all.some((m)=>relevant.includes(String(m.kind??'')))){
    return {applied:false,nextPending:{...pending},nextCombatEffects};
  }
  const key=pending.key??'';
  const move:TimingMoveRef={...(pending.move??{})};
  const targets=pending.originalTargets??pending.targets??[];
  const ctx=chainContext(state,key,move,targets);
  const nextPending:TimingPendingFull={
    ...pending,
    move:{...move,chainKey:ctx.chainKey,repeatAttempt:ctx.repeatAttempt,priorSuccessfulHits:ctx.priorSuccessfulHits},
  };
  const eff=nextCombatEffects[key]??(nextCombatEffects[key]={});
  const chains=eff.moveChains??(eff.moveChains={});
  chains[ctx.chainKey]={...(chains[ctx.chainKey]??{}),attempts:ctx.repeatAttempt};
  return {applied:true,nextPending,nextCombatEffects};
}

export type ChainHitEvent=
  |{
    kind:'repeatConditionLimit';
    condition:'Tentennamento';
    chanceDice:number;
    pool:number;
    opportunity:readonly number[];
    applied:boolean;
    pendingRoll?:boolean;
  }
  |{kind:'chainReward';rewardKind:'grantMoveProperty';label:'Critico facilitato · scena'}
  |{kind:'chainReward';rewardKind:'profile';effects:readonly Record<string,unknown>[]};

/** Pure mirror of pokelar_battle_chain_hit (battle_move_timing.php:32-62). */
export function planChainHit(opts:{
  state:TimingState;
  pending:TimingPendingFull;
  rules:TimingMoveRules;
  sourceCard?:TimingCardSnapshot;
  targetCard?:TimingCardSnapshot;
  targetEffects?:boolean;
  faces?:readonly number[];
  roller?:(dice:number)=>readonly number[];
  conditionAppliedByCaller?:boolean;
}):{
  events:ChainHitEvent[];
  nextCombatEffects:Record<string,TimingExtendedCombatEffects>;
}{
  const {state,pending,rules}=opts;
  const targetEffects=opts.targetEffects??true;
  const key=pending.key??'';
  const token=typeof pending.move?.chainKey==='string'?pending.move.chainKey:null;
  const nextCombatEffects=cloneCombatMap(state.combatEffects);
  const events:ChainHitEvent[]=[];

  if(battleMechanics(rules,'recordMoveSuccess').length>0&&rules.slug){
    const eff=nextCombatEffects[key]??(nextCombatEffects[key]={});
    eff.recordedMoves={...(eff.recordedMoves??{}),[rules.slug]:state.round};
  }
  if(!token||!nextCombatEffects[key]?.moveChains?.[token]){
    return {events,nextCombatEffects};
  }

  const chain=nextCombatEffects[key].moveChains![token];
  chain.hits=(chain.hits??0)+1;

  if(targetEffects){
    for(const rule of battleMechanics(rules,'repeatConditionLimit')){
      const chanceDice=typeof rule.chanceDice==='number'?rule.chanceDice:0;
      const pool=opportunityPoolSize({
        baseDice:chanceDice,
        source:{battleChanceDice:opts.sourceCard?.battleChanceDice,abilities:abilitySlugs(opts.sourceCard?.abilities)},
        target:{abilities:abilitySlugs(opts.targetCard?.abilities)},
        enemy:true,
        isMove:true,
      });
      const faces=opts.faces??(opts.roller&&pool>0?opts.roller(pool):undefined);
      if(pool>0&&faces===undefined){
        events.push({
          kind:'repeatConditionLimit',
          condition:'Tentennamento',
          chanceDice,
          pool,
          opportunity:[],
          applied:false,
          pendingRoll:true,
        });
        continue;
      }
      const rolled=faces??[];
      const canProc=chanceDice===0||rolled.includes(6);
      const already=Boolean(chain.conditionApplied);
      const applied=!already&&canProc&&(opts.conditionAppliedByCaller??true);
      if(applied)chain.conditionApplied=true;
      events.push({
        kind:'repeatConditionLimit',
        condition:'Tentennamento',
        chanceDice,
        pool,
        opportunity:rolled,
        applied,
      });
    }
  }

  for(const reward of battleMechanics(rules,'chainReward')){
    if(chain.hits!==reward.successfulHits||chain.rewarded)continue;
    chain.rewarded=true;
    const effect=reward.effect as {kind?:string;effects?:readonly Record<string,unknown>[]}|undefined;
    if(effect?.kind==='grantMoveProperty'){
      nextCombatEffects[key].highCriticalScene=true;
      events.push({kind:'chainReward',rewardKind:'grantMoveProperty',label:'Critico facilitato · scena'});
    }else if(effect?.effects){
      events.push({kind:'chainReward',rewardKind:'profile',effects:effect.effects});
    }
  }

  return {events,nextCombatEffects};
}

/**
 * Pure mirror of pokelar_battle_charge_prepare &
 * pokelar_battle_charge_start_effects (battle_move_timing.php:108-130).
 */
export function planChargePrepare(opts:{
  state:TimingStateFull;
  pending:TimingPendingFull;
  sourceKey:string;
  rules:TimingMoveRules&{name_it?:string};
}):{
  nextCombatEffects:Record<string,TimingExtendedCombatEffects>;
  messages:string[];
  startEffects:readonly Record<string,unknown>[];
}{
  const {state,pending,sourceKey,rules}=opts;
  const nextCombatEffects=cloneCombatMap(state.combatEffects);
  const eff=nextCombatEffects[sourceKey]??(nextCombatEffects[sourceKey]={});
  const previous=eff.charge;
  const rule=battleMechanics(rules,'charge')[0] as {
    onChargeStart?:{effects?:readonly Record<string,unknown>[]};
    [key:string]:unknown;
  }|undefined;
  const remaining=previous
    ?(previous.remaining??0)
    :(pending.chargeActions??chargeActions(rules,state.weather));
  eff.charge={
    moveId:typeof pending.move?.id==='number'?pending.move.id:undefined,
    roll:pending.roll,
    slug:rules.slug,
    name:rules.name_it,
    targets:pending.originalTargets??pending.targets??[],
    remaining:Math.max(0,remaining-1),
    lastOpportunity:`${state.round}:${state.turnSequence??0}`,
    rule:rule as TimingChargeRecord['rule'],
  };
  const messages=['Carica · precisione conservata'];
  const startEffects=!previous&&Array.isArray(rule?.onChargeStart?.effects)
    ?rule.onChargeStart.effects
    :[];
  return {nextCombatEffects,messages,startEffects};
}

/** Pure mirror of pokelar_battle_charge_on_hit (battle_move_timing.php:132-144). */
export function planChargeOnHit(opts:{
  state:Pick<TimingState,'combatEffects'>;
  targetKey:string;
  move:Record<string,unknown>;
  rules:TimingMoveRules;
  attacker:ProtectionActor;
}):
  |{apply:false}
  |{apply:true;recipient:'target'|'attacker';condition:'Tentennamento'|'Scottatura II';chanceDice:0;sourceName:string;sourceSlug:string}{
  const record=opts.state.combatEffects?.[opts.targetKey]?.charge as {
    slug?:string;
    name?:string;
    rule?:{whileCharging?:{kind?:string}};
  }|undefined;
  const charging=record?.rule?.whileCharging;
  if(!charging?.kind)return {apply:false};
  const sourceName=record?.name??'Carica';
  const sourceSlug=record?.slug??'';
  if(charging.kind==='onHitCondition'){
    return {apply:true,recipient:'target',condition:'Tentennamento',chanceDice:0,sourceName,sourceSlug};
  }
  if(charging.kind==='contactRetaliation'){
    if(battleIsClosePhysical(opts.move,opts.rules,opts.attacker)){
      return {apply:true,recipient:'attacker',condition:'Scottatura II',chanceDice:0,sourceName,sourceSlug};
    }
  }
  return {apply:false};
}

/** Pure mirror of pokelar_battle_timing_cleanup (battle_move_timing.php:146-171). */
export function planTimingCleanup(opts:{
  state:TimingStateFull;
  cardsByPokemonId:Readonly<Record<string,Pick<TimingCardSnapshot,'hpCurrent'>>>;
  trainerHpByKey?:Readonly<Record<string,number>>;
}):{
  nextCombatEffects:Record<string,TimingExtendedCombatEffects>;
  nextEffects:Record<string,Record<string,unknown>>;
  nextBatonLocks:Record<string,number>;
  clearSceneKeys:string[];
  clearedDelayedConditionKeys:string[];
}{
  const {state,cardsByPokemonId,trainerHpByKey={}}=opts;
  const ended=Boolean(state.sceneEnded);
  const clearSceneKeys=ended
    ?[
      'batonLocks','pursuitMarks','pursuitEvents','itemEmbargo','itemHistory','recycleUses','teaActions',
      'rechargeDebts','moveTypeChanges','moveSoundLocks','catalogMoveRounds','catalogDelayedConditions','firstPokemonRound',
    ]
    :[];

  const nextBatonLocks:Record<string,number>={};
  if(!ended){
    for(const [donor,receiver] of Object.entries(state.batonLocks??{})){
      if((cardsByPokemonId[String(receiver)]?.hpCurrent??0)>0){
        nextBatonLocks[donor]=receiver;
      }
    }
  }

  const nextCombatEffects=cloneCombatMap(state.combatEffects);
  const inactive=new Set<string>();
  const clearedDelayedConditionKeys:string[]=[];

  for(const [key,participant] of Object.entries(state.participants??{})){
    const hp=participant.pokemonId
      ?(cardsByPokemonId[String(participant.pokemonId)]?.hpCurrent??0)
      :(trainerHpByKey[key]??0);
    const eff=nextCombatEffects[key];
    if(ended||!participant.active||hp<=0){
      inactive.add(key);
      if(eff){
        delete eff.charge;
        delete eff.ongoingDamage;
      }
      if(state.catalogDelayedConditions&&Object.hasOwn(state.catalogDelayedConditions,key)){
        clearedDelayedConditionKeys.push(key);
      }
    }
    if(eff){
      if(ended){
        delete eff.moveChains;
        delete eff.recordedMoves;
        delete eff.highCriticalScene;
        delete eff.actionWillCost;
        delete eff.closePhysicalDice;
      }else{
        const awc=eff.actionWillCost as {untilRound?:number}|null|undefined;
        if(awc&&typeof awc.untilRound==='number'&&awc.untilRound<state.round){
          delete eff.actionWillCost;
        }
        if(eff.moveChains){
          const prefix=`${state.round}:`;
          for(const token of Object.keys(eff.moveChains)){
            if(!token.startsWith(prefix))delete eff.moveChains[token];
          }
        }
      }
    }
  }

  const nextEffects:Record<string,Record<string,unknown>>={};
  for(const [id,effect] of Object.entries(state.effects??{})){
    const until=typeof effect.untilRound==='number'?effect.untilRound:Number.MAX_SAFE_INTEGER;
    const linked=typeof effect.linkedTarget==='string'?effect.linkedTarget:undefined;
    const prot=typeof effect.protectedKey==='string'?effect.protectedKey:undefined;
    if(
      effect.timingBlock&&
      (ended||
        until<state.round||
        (linked!==undefined&&inactive.has(linked))||
        (prot!==undefined&&inactive.has(prot)))
    ){
      continue;
    }
    nextEffects[id]={...effect};
  }

  return {
    nextCombatEffects,
    nextEffects,
    nextBatonLocks,
    clearSceneKeys,
    clearedDelayedConditionKeys,
  };
}

/** Pure mirror of pokelar_battle_action_will_cost (battle_move_timing.php:200-209). */
export function planActionWillCost(opts:{
  state:Pick<TimingState,'round'|'combatEffects'>;
  participantKey:string;
  pokemonId?:number|null;
  actionKind:string;
  willCurrent:number;
}):
  |{status:'noop'}
  |{status:'error';reason:string}
  |{status:'spend';amount:number;willBefore:number;willAfter:number;spentLast:boolean}{
  const {state,participantKey,pokemonId,actionKind,willCurrent}=opts;
  const cost=state.combatEffects?.[participantKey]?.actionWillCost;
  if(!cost||cost.untilRound<state.round||actionKind==='noDefense'||actionKind==='pass'||!pokemonId){
    return {status:'noop'};
  }
  const amount=cost.amount;
  if(willCurrent<amount){
    return {status:'error',reason:'Volontà insufficiente per il costo di Fragortempo.'};
  }
  const after=willCurrent-amount;
  return {status:'spend',amount,willBefore:willCurrent,willAfter:after,spentLast:after===0};
}

/** Pure mirror of pokelar_battle_ongoing_tick (battle_move_timing.php:228-242). */
export function planOngoingTick(opts:{
  state:Pick<TimingState,'round'|'combatEffects'>;
  participantKey:string;
  pokemonTypes?:string|null;
  damageAllowed?:boolean;
  roll?:TimingRollInput;
  roller?:(dice:number)=>TimingRollInput;
}):
  |{status:'noop'}
  |{status:'pending_roll';dice:number}
  |{
    status:'applied';
    amount:number;
    successes:number;
    roll:TimingRollInput;
    nextCombatEffects:Record<string,TimingExtendedCombatEffects>;
  }{
  const {state,participantKey,pokemonTypes}=opts;
  const nextCombatEffects=cloneCombatMap(state.combatEffects);
  const record=nextCombatEffects[participantKey]?.ongoingDamage as (TimingOngoingDamageRecord&{
    lastTickRound?:number;
    extraFlatDamage?:{types?:readonly string[];amount?:number}|null;
  })|undefined;
  if(!record||record.remaining<=0||record.lastTickRound===state.round){
    return {status:'noop'};
  }
  const dice=record.dice;
  const roll=opts.roll??(opts.roller?opts.roller(dice):undefined);
  if(roll===undefined){
    return {status:'pending_roll',dice};
  }
  record.lastTickRound=state.round;
  const successes=resolveRollSuccesses(roll);
  let amount=0;
  if(opts.damageAllowed??true){
    amount=successes;
    const extra=record.extraFlatDamage;
    if(extra?.types&&typeof extra.amount==='number'){
      if(extra.types.some((t)=>hasCardType(pokemonTypes,t))){
        amount+=extra.amount;
      }
    }
  }
  record.remaining-=1;
  if(record.remaining<=0){
    delete nextCombatEffects[participantKey].ongoingDamage;
  }
  return {status:'applied',amount,successes,roll,nextCombatEffects};
}
