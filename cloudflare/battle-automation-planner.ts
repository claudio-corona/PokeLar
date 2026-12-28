/**
 * Pure TypeScript port of automation helpers & step planners from
 * public/api/battle_automation.php:
 * - pokelar_action_limit (lines 10-12)
 * - pokelar_digital_command (lines 20-30)
 * - pokelar_battle_carried (lines 70-76)
 * - pokelar_auto_defenses (lines 78-125)
 * - pokelar_fate_outcome (lines 128-163)
 * - pokelar_auto_fate (lines 165-174)
 * - pokelar_auto_move_step (lines 176-243)
 *
 * Reuses applyFateRoll, readWillState (battle-will-helpers.ts),
 * rechargeDue (battle-move-timing.ts), battleStatusParts (battle-status.ts),
 * abilitySlugs (battle-held.ts), isSupportMove (battle-held-passives.ts),
 * battleMechanics (battle-protection.ts), and checkReactionRule /
 * BattleRoll / ReactionRule (battle-rules.ts).
 *
 * Zero D1/PDO/R2/network/filesystem/RNG/clock access. Never mutates inputs.
 */

import {applyFateRoll,readWillState,type WillHelperState} from './battle-will-helpers.ts';
import {rechargeDue,type TimingState} from './battle-move-timing.ts';
import {battleStatusParts} from './battle-status.ts';
import {abilitySlugs} from './battle-held.ts';
import {isSupportMove,type HeldMoveRef} from './battle-held-passives.ts';
import {battleMechanics,type ProtectionMoveRules} from './battle-protection.ts';
import {checkReactionRule,type BattleRoll,type ReactionRule} from './battle-rules.ts';

export type AutoMember={
  key:string;
  team:string;
  pokemonId?:number|null;
  active?:boolean;
  readyRound?:number;
};

export type AutoMoveEntry=HeldMoveRef&{
  id?:number;
  slug?:string;
  isLearned?:boolean;
  category?:string;
};

export type AutoCard={
  hpCurrent:number;
  willCurrent?:number;
  statusCondition?:string|null;
  abilities?:readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[];
  moves?:readonly AutoMoveEntry[];
};

export type AutoPending={
  id:string;
  key:string;
  kind:string;
  targets?:readonly string[];
  move?:AutoMoveEntry|null;
  roll?:BattleRoll|null;
  reactionRule?:ReactionRule|null;
  chargePreparation?:boolean;
  freeDance?:boolean;
  declinedFate?:boolean;
  accuracyLocked?:boolean;
  counted?:boolean;
  fatePrompt?:boolean;
  autoResponded?:Readonly<Record<string,boolean>>;
  responsesByTarget?:Readonly<Record<string,{passed?:boolean;move?:AutoMoveEntry|null}>>;
  damageByTarget?:Readonly<Record<string,unknown>>;
  damageLadder?:readonly unknown[];
  sleepTalkChoice?:unknown;
};

export type AutoState={
  round:number;
  participants:Readonly<Record<string,AutoMember>>;
  pending:Readonly<Record<string,AutoPending>>;
  finishedActions?:Readonly<Record<string,unknown>>;
  combatRules?:{actionLimit?:number;autoRoll?:boolean;autoPass?:boolean};
  ambush?:{target?:string}|null;
  combatEffects?:Readonly<Record<string,{
    noGuardRound?:number;
    v6LuckyChant?:boolean;
    charge?:{slug?:string;targets?:readonly string[]};
    [key:string]:unknown;
  }>>;
  closeout?:Readonly<Record<string,{heldMove?:{mode?:string}}>>;
  will?:WillHelperState['will'];
  rechargeDebts?:TimingState['rechargeDebts'];
};

import {battleActionLimit as actionLimitForKey,normalizeDigitalCommand as sanitizeDigitalCommand} from './battle-automation-helpers.ts';
export {actionLimitForKey,sanitizeDigitalCommand};

/** Pure mirror of pokelar_battle_carried (battle_automation.php:70-76). */
export function isBattleCarried(state:Pick<AutoState,'combatEffects'>,key:string):boolean{
  for(const effect of Object.values(state.combatEffects??{})){
    const charge=effect.charge;
    if(charge?.slug==='sky-drop'&&Array.isArray(charge.targets)&&charge.targets.includes(key)){
      return true;
    }
  }
  return false;
}

function canPassReaction(rule:ReactionRule,parent:ReactionRule|null|undefined):boolean{
  try{
    checkReactionRule(rule,parent??null);
    return true;
  }catch{
    return false;
  }
}

/** Pure mirror of pokelar_auto_defenses (battle_automation.php:78-125). */
export function planAutoDefenses(opts:{
  state:AutoState;
  attack:AutoPending;
  attackRules:ProtectionMoveRules&{target?:string};
  key:string;
  card:AutoCard|null|undefined;
  defenseOptions:readonly string[];
  chargeAccessBlocked?:boolean;
  maneuverGuarded?:boolean;
  clashScopeAllowed?:(move:AutoMoveEntry)=>boolean;
  canUseAction?:(kind:string,move:AutoMoveEntry|null)=>boolean;
  moveReactionRule?:(move:AutoMoveEntry)=>ReactionRule|null;
  moveHasCureCondition?:(move:AutoMoveEntry)=>boolean;
  moveSlug?:(move:AutoMoveEntry)=>string;
}):string[]{
  const {state,attack,attackRules,key,card,defenseOptions}=opts;
  if(attack.autoResponded?.[key])return [];
  const member=state.participants[key];
  if(!member?.active||key===attack.key||attack.chargePreparation)return [];
  if(state.ambush?.target===key)return [];
  if(rechargeDue(state.rechargeDebts,member.pokemonId,state.round)>0)return [];
  if(state.combatEffects?.[key]?.noGuardRound===state.round)return [];
  if(opts.chargeAccessBlocked)return [];
  if(!card||card.hpCurrent<=0||opts.maneuverGuarded)return [];
  if((member.readyRound??0)>state.round||isBattleCarried(state,key))return [];

  const {known}=battleStatusParts(card.statusCondition);
  if(known.has('flinch'))return [];
  const slugs=abilitySlugs(card.abilities);
  const asleep=known.has('sleep')&&!slugs.includes('comatose')&&!slugs.includes('sonno-assoluto');
  const frozen=known.has('freeze');
  const available:string[]=[];
  const bideMode=state.closeout?.[String(member.pokemonId??0)]?.heldMove?.mode==='bide';

  for(const kind of defenseOptions){
    if(asleep||frozen)break;
    if(!canPassReaction({timing:'early',number:6},attack.reactionRule))break;
    if(bideMode&&!isSupportMove(attack.move??{}))break;
    const candidates:readonly (AutoMoveEntry|null)[]=kind==='evade'?[null]:(card.moves??[]);
    for(const move of candidates){
      if(kind!=='evade'){
        if(!move||!move.isLearned)continue;
        const cat=(move.category??'').toLowerCase();
        const want=kind==='clash'?['physical','fisico','fisica']:['special','speciale'];
        if(!want.includes(cat))continue;
        if(opts.clashScopeAllowed&&!opts.clashScopeAllowed(move))continue;
      }
      if(opts.canUseAction&&!opts.canUseAction(kind,move))continue;
      available.push(kind);
      break;
    }
  }

  for(const move of card.moves??[]){
    if(!move.isLearned)continue;
    const slug=opts.moveSlug?opts.moveSlug(move):(move.slug??'');
    if(asleep&&slug!=='snore'&&slug!=='sleep-talk')continue;
    if(frozen&&!(opts.moveHasCureCondition?.(move)))continue;
    const reaction=opts.moveReactionRule?opts.moveReactionRule(move):null;
    if(!reaction)continue;
    if(!canPassReaction(reaction,attack.reactionRule))continue;
    if(opts.canUseAction&&!opts.canUseAction('move',move))continue;
    available.push('move');
    break;
  }

  void attackRules;
  return available;
}

/** Pure mirror of pokelar_fate_outcome (battle_automation.php:128-163). */
export function previewFateOutcome(opts:{
  pending:AutoPending;
  targetAccuracy:(p:AutoPending,key:string)=>number;
  isFixedDamage?:boolean;
  isCritical?:(roll:BattleRoll)=>boolean;
  canTargetReceiveCritical?:(key:string)=>boolean;
}):string|null{
  const {pending,targetAccuracy}=opts;
  const roll=pending.roll;
  if(!roll)return null;
  const boosted=applyFateRoll(roll);
  if(pending.kind!=='move'){
    return !roll.passed&&boosted.passed?'Reazione riuscita':null;
  }
  const preview:AutoPending={...pending,roll:boosted};
  const hits:string[]=[];
  for(const key of pending.targets??[]){
    if(targetAccuracy(preview,key)<roll.difficulty)continue;
    if(targetAccuracy(pending,key)<roll.difficulty)return 'Precisione riuscita';
    hits.push(key);
  }
  if(hits.length===0||pending.chargePreparation)return null;
  if(opts.isFixedDamage||!opts.isCritical)return null;
  if(opts.isCritical(roll)||!opts.isCritical(boosted))return null;
  for(const key of hits){
    if(opts.canTargetReceiveCritical&&!opts.canTargetReceiveCritical(key))continue;
    return 'Colpo critico';
  }
  return null;
}

/** Pure mirror of pokelar_auto_fate (battle_automation.php:165-174). */
export function planAutoFate(opts:{
  state:AutoState;
  pending:AutoPending;
  vitals:{hpCurrent?:number;willCurrent?:number}|null|undefined;
  fateOutcome:string|null;
}):boolean{
  const {state,pending,vitals,fateOutcome}=opts;
  if(
    pending.declinedFate||
    !pending.roll||
    pending.roll.willFate||
    pending.roll.chanceDie||
    pending.accuracyLocked||
    (pending.damageByTarget&&Object.keys(pending.damageByTarget).length>0)||
    pending.counted||
    pending.fatePrompt===false
  ){
    return false;
  }
  if(readWillState(state as WillHelperState,pending.key).roundMode==='reroll')return false;
  if(fateOutcome===null)return false;
  return (vitals?.willCurrent??0)>0&&(vitals?.hpCurrent??0)>0;
}

export type AutoMoveStepResult=
  |{action:'none'}
  |{action:'ask_fate';pendingId:string;fateOutcome:string}
  |{action:'resolve';pendingId:string;targetKey?:string;decision:'confirm'|'fail'}
  |{action:'roll_damage';pendingId:string;targetKey:string;roll:{mode:'digital'}};

/** Pure mirror of pokelar_auto_move_step (battle_automation.php:176-243). */
export function planAutoMoveStep(opts:{
  state:AutoState;
  inspectPending:(pid:string,p:AutoPending)=>{
    reactionOrderReady?:boolean;
    autoFateOutcome?:string|null;
    targetAccuracy?:(key:string)=>number;
    moveRules?:ProtectionMoveRules;
    targetDefenses?:(key:string)=>readonly string[];
    hasPendingResponse?:(key:string)=>boolean;
    damageOrderDefense?:(key:string)=>number;
    blockedByImmunityOrAbility?:(key:string)=>boolean;
    requiresManualChoice?:boolean;
    sheerForceAvailable?:boolean;
    hasComputableDamage?:boolean;
  };
}):AutoMoveStepResult{
  const {state,inspectPending}=opts;
  const entries=Object.entries(state.pending).reverse();
  for(const [pid,p] of entries){
    const info=inspectPending(pid,p);
    if(p.reactionRule&&info.reactionOrderReady===false)continue;
    if(p.freeDance)return {action:'none'};
    if(p.kind==='pass'||p.kind==='recharge'){
      return {action:'resolve',pendingId:pid,decision:'confirm'};
    }
    if(!['move','evade','clash','specialClash'].includes(p.kind)||!p.roll){
      return {action:'none'};
    }
    if(info.autoFateOutcome){
      return {action:'ask_fate',pendingId:pid,fateOutcome:info.autoFateOutcome};
    }
    if(p.kind!=='move'){
      return {action:'resolve',pendingId:pid,decision:'confirm'};
    }
    const targets=p.targets??[];
    if(targets.length===0)return {action:'none'};
    const rules=info.moveRules;
    const isHeldThrow=Boolean(rules&&battleMechanics(rules,'heldThrow').length>0);
    const order:Array<{key:string;score:number}>=[];
    for(const key of targets){
      const acc=info.targetAccuracy?info.targetAccuracy(key):p.roll.successes;
      const hit=p.roll.passed&&acc>=p.roll.difficulty;
      if(!hit&&isHeldThrow)return {action:'none'};
      if(!hit)return {action:'resolve',pendingId:pid,targetKey:key,decision:'fail'};
      if(!p.responsesByTarget?.[key]&&!p.damageByTarget?.[key]){
        const defs=info.targetDefenses?info.targetDefenses(key):[];
        if(defs.length>0&&!(info.hasPendingResponse?.(key)))return {action:'none'};
      }
      const score=p.responsesByTarget?.[key]?.passed
        ?Number.MIN_SAFE_INTEGER
        :(info.damageOrderDefense?info.damageOrderDefense(key):0);
      order.push({key,score});
    }
    order.sort((a,b)=>b.score-a.score);
    const targetKey=order[0].key;
    if(info.blockedByImmunityOrAbility?.(targetKey))return {action:'none'};
    if(info.requiresManualChoice)return {action:'none'};
    if(
      !p.responsesByTarget?.[targetKey]?.passed&&
      !p.damageByTarget?.[targetKey]&&
      !isSupportMove(p.move??{})&&
      !p.chargePreparation
    ){
      if((!p.damageLadder||p.damageLadder.length===0)&&info.sheerForceAvailable){
        return {action:'none'};
      }
      if(info.hasComputableDamage===false)return {action:'none'};
      return {action:'roll_damage',pendingId:pid,targetKey,roll:{mode:'digital'}};
    }
    return {action:'resolve',pendingId:pid,targetKey,decision:'confirm'};
  }
  return {action:'none'};
}
