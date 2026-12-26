import {battleMechanics,type ProtectionMechanic,type ProtectionMoveRules} from './battle-protection.ts';

/**
 * Pure TypeScript port of move timing, chains, charge/range reach, recharge debts,
 * and ongoing-damage setup from public/api/battle_move_timing.php.
 *
 * No D1, R2, network, filesystem or RNG access. Never mutates inputs.
 */

export type TimingMoveRef={
  id?:number|string|null;
  randomEnemyTarget?:boolean;
  repeatAttempt?:number;
  priorSuccessfulHits?:number;
  chainKey?:string;
};

export type TimingParticipant={
  key:string;
  team:string;
  pokemonId?:number|null;
  outOfRange?:readonly string[];
  manualOutOfRange?:boolean;
};

export type TimingChainRecord={
  attempts?:number;
  hits?:number;
  conditionApplied?:boolean;
  rewarded?:boolean;
};

export type TimingChargeRecord={
  slug?:string|null;
  moveId?:number|string|null;
  targets?:readonly string[];
  rule?:{
    outOfRange?:{
      allowedMoves?:readonly string[];
      vulnerable?:boolean;
    }|null;
  }|null;
};

export type TimingOngoingDamageRecord={
  sourceKey:string;
  move:string;
  dice:number;
  remaining:number;
  damageType:string;
  extraFlatDamage:unknown;
  lastTickRound?:number;
};

export type TimingActionWillCost={
  amount:number;
  untilRound:number;
  origin:string;
};

export type TimingCombatEffects={
  moveChains?:Readonly<Record<string,TimingChainRecord>>;
  charge?:TimingChargeRecord|null;
  ongoingDamage?:TimingOngoingDamageRecord|null;
  actionWillCost?:TimingActionWillCost|null;
  [key:string]:unknown;
};

export type TimingPendingAction={
  key?:string|null;
  kind?:string|null;
  chargeRelease?:boolean;
  move?:{id?:number|string|null}|null;
  rechargeRecorded?:boolean;
};

export type TimingBlockEffect={
  key:string;
  kind:'Blocco';
  name:string;
  rounds:number;
  team:string;
  protectedKey:string;
  linkedTarget:string;
  timingBlock:true;
  untilRound:number;
  secret:false;
};

export type TimingState={
  round:number;
  turnSequence?:number;
  combatEffects?:Readonly<Record<string,TimingCombatEffects>>;
  pending?:Readonly<Record<string,TimingPendingAction>>;
  effects?:Readonly<Record<string,Record<string,unknown>>>;
  rechargeDebts?:Readonly<Record<string,Readonly<Record<string,number>>>>;
};

export type TimingMoveRules=ProtectionMoveRules&{
  name_it?:string|null;
};

export type ChainContextResult={
  chainKey:string;
  repeatAttempt:number;
  priorSuccessfulHits:number;
};

export type RepeatModifierResult={
  damageDice:number;
  accuracyPenalty:number;
};

export type AccessResult=
  |{status:'ok';vulnerable:boolean}
  |{status:'blocked';reason:string};

export type ConsumeRechargeResult=
  |{status:'ok';rechargeDebts:Record<string,Record<string,number>>;remaining:number}
  |{status:'none';reason:string};

const WEATHER_ALIASES:Readonly<Record<string,string>>={
  sun:'sole-cocente',
  rain:'pioggia',
  sandstorm:'tempesta-di-sabbia',
  hail:'grandine',
  snow:'neve'
};

function isStrictInt(value:unknown):value is number{
  return typeof value==='number'&&Number.isInteger(value)&&Number.isSafeInteger(value);
}

function cloneDebts(debts:TimingState['rechargeDebts']):Record<string,Record<string,number>>{
  const out:Record<string,Record<string,number>>={};
  if(!debts)return out;
  for(const [id,rounds] of Object.entries(debts)){
    out[id]={...rounds};
  }
  return out;
}

/** Mirror of pokelar_battle_chain_context from public/api/battle_move_timing.php. */
export function chainContext(
  state:Pick<TimingState,'round'|'turnSequence'|'combatEffects'>,
  key:string,
  move:TimingMoveRef,
  targets:readonly string[]
):ChainContextResult{
  const targetPart=move.randomEnemyTarget?'':targets.join(',');
  const chainKey=[state.round,state.turnSequence??0,move.id??'',targetPart].join(':');
  const chain=state.combatEffects?.[key]?.moveChains?.[chainKey];
  return {
    chainKey,
    repeatAttempt:(chain?.attempts??0)+1,
    priorSuccessfulHits:chain?.hits??0
  };
}

/** Mirror of pokelar_battle_repeat_modifier from public/api/battle_move_timing.php. */
export function repeatModifier(
  rules:TimingMoveRules|null|undefined,
  move:Pick<TimingMoveRef,'repeatAttempt'|'priorSuccessfulHits'>
):RepeatModifierResult{
  const result:RepeatModifierResult={damageDice:0,accuracyPenalty:0};
  const attempt=move.repeatAttempt??1;
  const priorHits=move.priorSuccessfulHits??0;
  for(const rule of battleMechanics(rules,'repeatModifiers')){
    const hits=Array.isArray(rule.hits)?rule.hits:[];
    for(const rawHit of hits){
      if(!rawHit||typeof rawHit!=='object')continue;
      const hit=rawHit as Record<string,unknown>;
      if(hit.attempt!==attempt)continue;
      if(Object.hasOwn(hit,'priorSuccessfulHits')&&hit.priorSuccessfulHits!==undefined&&hit.priorSuccessfulHits!==priorHits)continue;
      if(isStrictInt(hit.damageDice))result.damageDice+=hit.damageDice;
      if(isStrictInt(hit.accuracyPenalty))result.accuracyPenalty+=hit.accuracyPenalty;
    }
  }
  return result;
}

/** Mirror of pokelar_battle_charge_actions from public/api/battle_move_timing.php. */
export function chargeActions(
  rules:TimingMoveRules|null|undefined,
  weather:string|null|undefined
):number{
  const charge=battleMechanics(rules,'charge')[0] as (ProtectionMechanic&{
    chargeActions?:number;
    weatherOverrides?:Record<string,number>;
  })|undefined;
  if(!charge)return 0;
  const overrides=charge.weatherOverrides;
  if(overrides&&typeof overrides==='object'&&weather){
    for(const [name,actions] of Object.entries(overrides)){
      const canonical=Object.hasOwn(WEATHER_ALIASES,name)?WEATHER_ALIASES[name]:name;
      if(canonical===weather&&isStrictInt(actions))return actions;
    }
  }
  return isStrictInt(charge.chargeActions)?charge.chargeActions:0;
}

/** Pure port of pokelar_battle_manual_range_access from public/api/battle_move_timing.php. */
export function manualRangeAccess(
  source:Pick<TimingParticipant,'key'|'outOfRange'>,
  target:Pick<TimingParticipant,'key'|'manualOutOfRange'>,
  grant:string|null=null
):AccessResult{
  if(source.key===target.key)return {status:'ok',vulnerable:false};
  const excluded=Array.isArray(source.outOfRange)&&source.outOfRange.includes(target.key);
  if(excluded||(target.manualOutOfRange&&grant!==target.key)){
    return {status:'blocked',reason:'Bersaglio fuori portata.'};
  }
  return {status:'ok',vulnerable:false};
}

/** Pure port of pokelar_battle_charge_access from public/api/battle_move_timing.php. */
export function chargeAccess(
  state:Pick<TimingState,'combatEffects'|'pending'>,
  target:Pick<TimingParticipant,'key'>,
  rules:TimingMoveRules={}
):AccessResult{
  let charge:TimingChargeRecord|null=state.combatEffects?.[target.key]?.charge??null;
  let carrier=target.key;
  if(!charge){
    for(const [key,effects] of Object.entries(state.combatEffects??{})){
      const other=effects?.charge;
      if(other?.slug==='sky-drop'&&Array.isArray(other.targets)&&other.targets.includes(target.key)){
        charge=other;
        carrier=key;
        break;
      }
    }
  }
  const range=charge?.rule?.outOfRange;
  if(!range)return {status:'ok',vulnerable:false};

  for(const action of Object.values(state.pending??{})){
    if(action?.key===carrier&&action.kind==='move'&&action.chargeRelease&&action.move?.id===charge?.moveId){
      return {status:'ok',vulnerable:false};
    }
  }
  if(rules.slug==='sonic-boom'||battleMechanics(rules,'unrestrictedReach').length>0){
    return {status:'ok',vulnerable:false};
  }
  const allowedMoves=Array.isArray(range.allowedMoves)?range.allowedMoves:[];
  if(!allowedMoves.includes(String(rules.slug??''))){
    return {status:'blocked',reason:'Il bersaglio è fuori portata durante la carica.'};
  }
  return {status:'ok',vulnerable:Boolean(range.vulnerable)};
}

/** Pure port of pokelar_battle_target_access from public/api/battle_move_timing.php. */
export function targetAccess(
  state:Pick<TimingState,'combatEffects'|'pending'>,
  source:Pick<TimingParticipant,'key'|'outOfRange'>,
  target:Pick<TimingParticipant,'key'|'manualOutOfRange'>,
  rules:TimingMoveRules={},
  grant:string|null=null
):AccessResult{
  const manual=manualRangeAccess(source,target,grant);
  if(manual.status==='blocked')return manual;
  return chargeAccess(state,target,rules);
}

/** Mirror of pokelar_battle_recharge_due from public/api/battle_move_timing.php. */
export function rechargeDue(
  rechargeDebts:TimingState['rechargeDebts'],
  pokemonId:number|string|null|undefined,
  round:number
):number{
  const key=String(pokemonId??0);
  const byRound=rechargeDebts&&Object.hasOwn(rechargeDebts,key)?rechargeDebts[key]:undefined;
  if(!byRound)return 0;
  let total=0;
  for(const [dueRound,count] of Object.entries(byRound)){
    if(Number(dueRound)<=round&&isStrictInt(count))total+=count;
  }
  return total;
}

/** Pure non-mutating port of pokelar_battle_recharge_consume. */
export function consumeRecharge(
  rechargeDebts:TimingState['rechargeDebts'],
  pokemonId:number|string|null|undefined,
  round:number
):ConsumeRechargeResult{
  const next=cloneDebts(rechargeDebts);
  const key=String(pokemonId??0);
  const byRound=Object.hasOwn(next,key)?next[key]:undefined;
  if(!byRound)return {status:'none',reason:'Nessuna ricarica dovuta in questo round.'};

  const sortedRounds=Object.keys(byRound).map(Number).filter(Number.isFinite).sort((a,b)=>a-b);
  for(const dueRound of sortedRounds){
    const rKey=String(dueRound);
    const count=byRound[rKey]??0;
    if(dueRound<=round&&count>0){
      if(count-1===0)delete byRound[rKey];
      else byRound[rKey]=count-1;
      return {status:'ok',rechargeDebts:next,remaining:rechargeDue(next,pokemonId,round)};
    }
  }
  return {status:'none',reason:'Nessuna ricarica dovuta in questo round.'};
}

/** Pure non-mutating port of pokelar_battle_recharge_hit. */
export function recordRechargeHit(
  state:Pick<TimingState,'round'|'rechargeDebts'|'combatEffects'>,
  pending:TimingPendingAction,
  rules:TimingMoveRules,
  source:Pick<TimingParticipant,'pokemonId'>,
  target:Pick<TimingParticipant,'key'>
):{
  rechargeDebts:Record<string,Record<string,number>>;
  rechargeRecorded:boolean;
  actionWillCost:TimingActionWillCost|null;
}{
  const nextDebts=cloneDebts(state.rechargeDebts);
  let rechargeRecorded=Boolean(pending.rechargeRecorded);
  if(battleMechanics(rules,'recharge').length>0&&!rechargeRecorded&&source.pokemonId!==undefined&&source.pokemonId!==null){
    const id=String(source.pokemonId);
    const due=String(state.round+1);
    nextDebts[id]={...(nextDebts[id]??{}),[due]:(nextDebts[id]?.[due]??0)+1};
    rechargeRecorded=true;
  }
  let actionWillCost:TimingActionWillCost|null=state.combatEffects?.[target.key]?.actionWillCost??null;
  for(const rawCost of battleMechanics(rules,'actionWillCost')){
    const amount=isStrictInt(rawCost.amount)?rawCost.amount:0;
    const duration=isStrictInt(rawCost.durationRounds)?rawCost.durationRounds:1;
    actionWillCost={
      amount,
      untilRound:state.round+duration-1,
      origin:String(rules.name_it??'')
    };
  }
  return {rechargeDebts:nextDebts,rechargeRecorded,actionWillCost};
}

/**
 * Pure non-mutating port of pokelar_battle_ongoing_hit.
 * Preserves the first-source ongoingDamage record while registering independent timing blocks.
 */
export function recordOngoingHit(
  state:Pick<TimingState,'round'|'combatEffects'|'effects'>,
  rules:TimingMoveRules,
  source:Pick<TimingParticipant,'key'|'team'>,
  target:Pick<TimingParticipant,'key'|'team'>
):{
  ongoingDamage:TimingOngoingDamageRecord|null;
  effects:Record<string,Record<string,unknown>>;
  addedBlocks:TimingBlockEffect[];
  message:string;
}{
  const nextEffects:Record<string,Record<string,unknown>>={};
  for(const [k,v] of Object.entries(state.effects??{}))nextEffects[k]={...v};
  const existingOngoing=state.combatEffects?.[target.key]?.ongoingDamage??null;
  const rule=battleMechanics(rules,'ongoingDamage')[0] as (ProtectionMechanic&{
    dice?:number;
    durationRounds?:number;
    damageType?:string;
    extraFlatDamage?:unknown;
    block?:{recipients?:readonly string[];durationRounds?:number};
  })|undefined;
  if(!rule){
    return {ongoingDamage:existingOngoing?{...existingOngoing}:null,effects:nextEffects,addedBlocks:[],message:''};
  }
  const ongoingDamage:TimingOngoingDamageRecord=existingOngoing
    ?{...existingOngoing}
    :{
      sourceKey:source.key,
      move:String(rules.slug??''),
      dice:isStrictInt(rule.dice)?rule.dice:0,
      remaining:isStrictInt(rule.durationRounds)?rule.durationRounds:0,
      damageType:String(rule.damageType??''),
      extraFlatDamage:rule.extraFlatDamage??null
    };
  const addedBlocks:TimingBlockEffect[]=[];
  const recipients=Array.isArray(rule.block?.recipients)?rule.block.recipients:[];
  const blockDuration=isStrictInt(rule.block?.durationRounds)?rule.block.durationRounds:1;
  for(const recipient of recipients){
    const blocked=recipient==='user'?source:target;
    const id=`ongoing-block:${blocked.key}:${source.key}:${String(rules.slug??'')}`;
    if(!Object.hasOwn(nextEffects,id)){
      const block:TimingBlockEffect={
        key:id,
        kind:'Blocco',
        name:String(rules.name_it??''),
        rounds:blockDuration,
        team:blocked.team,
        protectedKey:blocked.key,
        linkedTarget:target.key,
        timingBlock:true,
        untilRound:state.round+blockDuration-1,
        secret:false
      };
      nextEffects[id]=block;
      addedBlocks.push(block);
    }
  }
  return {
    ongoingDamage,
    effects:nextEffects,
    addedBlocks,
    message:'Danno continuato · prima fonte conservata; Blocco indipendente'
  };
}
