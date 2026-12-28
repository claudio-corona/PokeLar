/**
 * Pure TypeScript port of the remaining stateful planners in
 * public/api/battle_move_switcher.php:
 * - pokelar_battle_switcher_options (lines 11-22)
 * - pokelar_battle_switcher_hit (lines 42-144)
 * - pokelar_battle_switcher_inherit (lines 146-163)
 *
 * Reuses switcherRule, switcherOwnerToken, isSwitcherWildEndAllowed,
 * planPursuitEvent (battle-move-switcher.ts), listMoveMechanics
 * (battle-move-mechanics.ts), abilitySlugs (battle-held.ts), and
 * applyTrait (battle-added-effects.ts).
 *
 * Zero D1/PDO/R2/network/filesystem/RNG/clock access. Never mutates inputs.
 */

import {
  isSwitcherWildEndAllowed,
  planPursuitEvent,
  switcherOwnerToken,
  switcherRule,
  type PursuitPlan,
  type SwitcherCard,
  type SwitcherMember,
  type SwitcherState,
} from './battle-move-switcher.ts';
import {battleMechanics} from './battle-protection.ts';
import {abilitySlugs} from './battle-held.ts';
import {applyTrait,type TraitEffects} from './battle-added-effects.ts';
import type {ProtectionMoveRules} from './battle-protection.ts';

const ATTRIBUTES=new Set(['str','dex','vit','spe','ins']);

export type SwitcherParticipantFull=SwitcherMember&{
  initiative?:number;
  initiativeBase?:number;
  turnOrder?:number;
  abilityInitiative?:number;
  readyRound?:number;
  [key:string]:unknown;
};

export type SwitcherPendingFull={
  id:string;
  key:string;
  counted?:boolean;
  reactionTo?:string|null;
  targets:string[];
  originalTargets?:string[];
  damageByTarget?:Readonly<Record<string,unknown>>;
  responsesByTarget?:Readonly<Record<string,unknown>>;
  shields?:Readonly<Record<string,unknown>>;
  move?:{targetAccuracyPenalties?:Readonly<Record<string,unknown>>;[key:string]:unknown};
  [key:string]:unknown;
};

export type SwitcherStateFull=SwitcherState&{
  activeKey?:string;
  official?:boolean;
  participants:Readonly<Record<string,SwitcherParticipantFull>>;
  pending?:Readonly<Record<string,SwitcherPendingFull>>;
  switcherActions?:Readonly<Record<string,Record<string,boolean>>>;
  switcherBudgets?:{round:number;groups:Readonly<Record<string,string>>};
  statEffects?:Readonly<Record<string,TraitEffects>>;
  batonLocks?:Readonly<Record<string,number>>;
  pursuitMarks?:Readonly<Record<string,boolean>>;
  pursuitEvents?:Readonly<Record<string,Record<string,boolean>>>;
};

export type SwitcherCardFull=SwitcherCard&{
  abilities?:readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[];
  derived?:Readonly<Record<string,number>>;
};

function cloneParticipants(
  raw:Readonly<Record<string,SwitcherParticipantFull>>
):Record<string,SwitcherParticipantFull>{
  return Object.fromEntries(Object.entries(raw).map(([k,v])=>[k,{...v}]));
}

function cloneStatEffects(
  raw:Readonly<Record<string,TraitEffects>>|undefined
):Record<string,TraitEffects>{
  const out:Record<string,TraitEffects>={};
  for(const [k,stats] of Object.entries(raw??{})){
    const inner:TraitEffects={};
    for(const [s,dirs] of Object.entries(stats)){
      inner[s]={...dirs};
    }
    out[k]=inner;
  }
  return out;
}

/** Pure mirror of pokelar_battle_switcher_options (battle_move_switcher.php:11-22). */
export function planSwitcherOptions(opts:{
  state:SwitcherStateFull;
  member:SwitcherParticipantFull;
  card:SwitcherCardFull|null|undefined;
  forced:boolean;
  breaker:boolean;
  cannotSwitch?:boolean;
  replacements:Readonly<Record<string,unknown>>;
}):Record<string,unknown>{
  const {state,member,card,forced,breaker,cannotSwitch=false,replacements}=opts;
  const owner=switcherOwnerToken(member);
  if(!member.active||state.switcherRound?.[owner]===state.round)return {};
  if((card?.hpCurrent??0)<=0||cannotSwitch)return {};
  if(forced&&!breaker){
    const slugs=abilitySlugs(card?.abilities);
    if(
      slugs.includes('suction-cups')||
      slugs.includes('ventose')||
      slugs.includes('guard-dog')||
      slugs.includes('cane-da-guardia')
    ){
      return {};
    }
  }
  for(const action of Object.values(state.pending??{})){
    if(action.key===member.key)return {};
  }
  return {...replacements};
}

/** Pure mirror of pokelar_battle_switcher_inherit (battle_move_switcher.php:146-163). */
export function planSwitcherInherit(opts:{
  state:Pick<SwitcherStateFull,'round'|'activeKey'|'participants'|'switcherBudgets'>;
  member:SwitcherParticipantFull;
  enteringKey:string;
}):{
  nextParticipants:Record<string,SwitcherParticipantFull>;
  nextActiveKey:string|undefined;
  nextSwitcherBudgets:{round:number;groups:Record<string,string>};
}{
  const {state,member,enteringKey}=opts;
  const nextParticipants=cloneParticipants(state.participants);
  const entering:SwitcherParticipantFull={...(nextParticipants[enteringKey]??{key:enteringKey,team:member.team,pokemonId:null})};
  for(const field of ['initiative','initiativeBase','turnOrder','abilityInitiative'] as const){
    if(Object.hasOwn(member,field)&&member[field]!==undefined){
      entering[field]=member[field];
    }else{
      delete entering[field];
    }
  }
  entering.readyRound=state.round;
  nextParticipants[enteringKey]=entering;

  const nextActiveKey=state.activeKey===member.key?enteringKey:state.activeKey;
  const round=state.round;
  const prevBudgets=state.switcherBudgets?.round===round?state.switcherBudgets.groups:{};
  const nextGroups:Record<string,string>={...prevBudgets};
  const group=nextGroups[member.key]??member.key;
  const previous=nextGroups[enteringKey]??enteringKey;
  for(const [slot,current] of Object.entries(nextGroups)){
    if(current===previous)nextGroups[slot]=group;
  }
  nextGroups[member.key]=group;
  nextGroups[enteringKey]=group;

  return {
    nextParticipants,
    nextActiveKey,
    nextSwitcherBudgets:{round,groups:nextGroups},
  };
}

export type SwitcherHitResult={
  applied:boolean;
  setWeatherSnow:boolean;
  independentStatChanges:Array<{stat:string;requested:number;applied:number}>;
  pursuitUser:PursuitPlan|null;
  pursuitMember:PursuitPlan|null;
  switcherEnd:boolean;
  switcher:null|{out:string;in:string};
  locationExits:Array<{key:string;outcome:'fled'|'recalled'}>;
  locationEntries:Array<{key:string}>;
  refundCountsAction:boolean|null;
  refundActionCost:number|null;
  createSubstitute:null|{payerKey:string;recipientKey:string;cost:number;decoyHp:number;exception:boolean};
  effectMessages:string[];
  nextPursuitMarks:Record<string,boolean>;
  nextPursuitEvents:Record<string,Record<string,boolean>>;
  nextSwitcherActions:Record<string,Record<string,boolean>>;
  nextSwitcherRound:Record<string,number>;
  nextStatEffects:Record<string,TraitEffects>;
  nextBatonLocks:Record<string,number>;
  nextPending:Record<string,SwitcherPendingFull>;
  nextParticipants:Record<string,SwitcherParticipantFull>;
  nextActiveKey:string|undefined;
  nextSwitcherBudgets:{round:number;groups:Record<string,string>}|undefined;
};

/** Pure mirror of pokelar_battle_switcher_hit (battle_move_switcher.php:42-144). */
export function planSwitcherHit(opts:{
  state:SwitcherStateFull;
  pending:SwitcherPendingFull;
  rules:ProtectionMoveRules;
  source:SwitcherParticipantFull;
  victim:SwitcherParticipantFull;
  sourceCard?:SwitcherCardFull|null;
  victimCard?:SwitcherCardFull|null;
  options:Readonly<Record<string,unknown>>;
  switcherChoice?:string;
  switcherDecoyException?:boolean;
  enteringKey?:string|null;
  breaker:boolean;
  cannotSwitch?:boolean;
  countsActionIn?:boolean;
}):SwitcherHitResult{
  const {state,pending,rules,source,victim,sourceCard,victimCard,options,breaker}=opts;
  const id=pending.id;
  const nextPursuitMarks={...(state.pursuitMarks??{})};
  const nextPursuitEvents:Record<string,Record<string,boolean>>={};
  for(const [k,v] of Object.entries(state.pursuitEvents??{})){
    nextPursuitEvents[k]={...v};
  }
  const nextSwitcherActions:Record<string,Record<string,boolean>>={};
  for(const [k,v] of Object.entries(state.switcherActions??{})){
    nextSwitcherActions[k]={...v};
  }
  const nextSwitcherRound={...(state.switcherRound??{})};
  const nextStatEffects=cloneStatEffects(state.statEffects);
  const nextBatonLocks={...(state.batonLocks??{})};
  const nextPending:Record<string,SwitcherPendingFull>={};
  for(const [k,v] of Object.entries(state.pending??{})){
    nextPending[k]={...v,targets:[...v.targets],...(v.originalTargets?{originalTargets:[...v.originalTargets]}:{})};
  }
  let nextParticipants=cloneParticipants(state.participants);
  let nextActiveKey=state.activeKey;
  let nextSwitcherBudgets=state.switcherBudgets
    ?{round:state.switcherBudgets.round,groups:{...state.switcherBudgets.groups}}
    :undefined;

  const result:SwitcherHitResult={
    applied:false,
    setWeatherSnow:false,
    independentStatChanges:[],
    pursuitUser:null,
    pursuitMember:null,
    switcherEnd:false,
    switcher:null,
    locationExits:[],
    locationEntries:[],
    refundCountsAction:null,
    refundActionCost:null,
    createSubstitute:null,
    effectMessages:[],
    nextPursuitMarks,
    nextPursuitEvents,
    nextSwitcherActions,
    nextSwitcherRound,
    nextStatEffects,
    nextBatonLocks,
    nextPending,
    nextParticipants,
    nextActiveKey,
    nextSwitcherBudgets,
  };

  if(battleMechanics(rules,'pursuitMark').length>0&&victim.pokemonId!=null){
    nextPursuitMarks[String(victim.pokemonId)]=true;
  }
  const rule=switcherRule(rules);
  if(!rule)return result;

  const forced=rule.recipient==='resolved_target';
  const member=forced?victim:source;
  const key=member.key;
  if(nextSwitcherActions[id]?.[key])return result;

  if(battleMechanics(rules,'switcherWeather').length>0){
    result.setWeatherSnow=true;
  }

  const victimSlugs=abilitySlugs(victimCard?.abilities);
  for(const indep of battleMechanics(rules,'switcherIndependentStat')){
    const stats=Array.isArray(indep.stats)?indep.stats as Array<{stat:string;amount:number}>:[];
    const targetEffects=nextStatEffects[victim.key]??(nextStatEffects[victim.key]={});
    for(const st of stats){
      const applied=applyTrait(targetEffects,st.stat,st.amount,true,victimSlugs);
      result.independentStatChanges.push({stat:st.stat,requested:st.amount,applied});
    }
  }

  if(!forced&&Object.hasOwn(state.pending??{},id)){
    return result;
  }

  const runPursuit=(m:SwitcherParticipantFull,c:SwitcherCardFull|null|undefined):PursuitPlan|null=>{
    const res=planPursuitEvent(
      {pursuitMarks:nextPursuitMarks,pursuitEvents:nextPursuitEvents},
      m,
      c??{hpCurrent:0},
      id
    );
    if(res.trigger){
      const ev=nextPursuitEvents[id]??(nextPursuitEvents[id]={});
      ev[String(m.pokemonId??'')]=true;
    }
    return res;
  };

  if(forced&&source.pokemonId!==member.pokemonId){
    result.pursuitUser=runPursuit(source,sourceCard);
  }
  nextSwitcherActions[id]={...(nextSwitcherActions[id]??{}),[key]:true};
  const memberCard=forced?victimCard:sourceCard;
  result.pursuitMember=runPursuit(member,memberCard);
  if(result.pursuitMember&&result.pursuitMember.trigger&&(memberCard?.hpCurrent??0)+result.pursuitMember.delta<=0){
    return result;
  }

  const choice=typeof opts.switcherChoice==='string'?opts.switcherChoice:'';
  const hasOptions=Object.keys(options).length>0;
  if(
    choice==='end-wild'&&
    !hasOptions&&
    isSwitcherWildEndAllowed(state,member,memberCard??{hpCurrent:0},rule,Boolean(opts.cannotSwitch))&&
    Object.keys(state.pending??{}).length===0
  ){
    result.switcherEnd=true;
    result.locationExits.push({key,outcome:'fled'});
    result.applied=true;
    return result;
  }
  if(!choice||!Object.hasOwn(options,choice)){
    result.effectMessages.push('Nessuna sostituzione applicata.');
    return result;
  }

  const cost=typeof rule.selfDamage==='number'?rule.selfDamage:0;
  const exception=opts.switcherDecoyException===true;
  if(cost>0&&(memberCard?.hpCurrent??0)<=cost&&!exception){
    result.effectMessages.push('Tagliacoda richiede la conferma del Master per il costo che causa KO.');
    return result;
  }

  const entering=opts.enteringKey??choice;
  const inherited=planSwitcherInherit({
    state:{round:state.round,activeKey:nextActiveKey,participants:nextParticipants,switcherBudgets:nextSwitcherBudgets},
    member,
    enteringKey:entering,
  });
  result.nextParticipants=inherited.nextParticipants;
  result.nextActiveKey=inherited.nextActiveKey;
  result.nextSwitcherBudgets=inherited.nextSwitcherBudgets;
  nextParticipants=inherited.nextParticipants;
  nextActiveKey=inherited.nextActiveKey;
  nextSwitcherBudgets=inherited.nextSwitcherBudgets;

  const parentId=pending.reactionTo??null;
  if(rule.allowEntryReaction&&parentId&&nextPending[parentId]){
    const parent=nextPending[parentId];
    if(parent.targets.includes(key)&&!Object.hasOwn(parent.damageByTarget??{},key)){
      parent.targets=[...new Set(parent.targets.map((t)=>t===key?entering:t))];
      if(parent.originalTargets){
        parent.originalTargets=[...new Set(parent.originalTargets.map((t)=>t===key?entering:t))];
      }
      if(parent.responsesByTarget){
        const rCopy={...parent.responsesByTarget};
        delete rCopy[key];
        parent.responsesByTarget=rCopy;
      }
      if(parent.shields){
        const sCopy={...parent.shields};
        delete sCopy[key];
        parent.shields=sCopy;
      }
      if(parent.move?.targetAccuracyPenalties){
        const pCopy={...parent.move.targetAccuracyPenalties};
        delete pCopy[key];
        parent.move={...parent.move,targetAccuracyPenalties:pCopy};
      }
    }
  }

  const owner=switcherOwnerToken(member);
  nextSwitcherRound[owner]=state.round;

  if(rule.refundAction){
    if(opts.countsActionIn){
      result.refundCountsAction=false;
    }else if(pending.counted){
      result.refundCountsAction=true;
      result.refundActionCost=-1;
    }
  }

  if(rule.transferAttributeIncreases&&member.pokemonId!=null){
    const fromStats=nextStatEffects[key]??{};
    const toStats=nextStatEffects[entering]??(nextStatEffects[entering]={});
    for(const stat of ATTRIBUTES){
      const inc=fromStats[stat]?.up;
      if(typeof inc!=='number'||inc<=0)continue;
      const prior=typeof toStats[stat]?.up==='number'?toStats[stat].up:0;
      if(inc>prior)toStats[stat]={...(toStats[stat]??{}),up:inc};
      delete fromStats[stat].up;
    }
    const enteringPokemonId=nextParticipants[entering]?.pokemonId;
    if(typeof enteringPokemonId==='number'){
      nextBatonLocks[String(member.pokemonId)]=enteringPokemonId;
    }
  }

  if(cost>0){
    result.createSubstitute={
      payerKey:key,
      recipientKey:entering,
      cost,
      decoyHp:typeof rule.decoyHp==='number'?rule.decoyHp:2,
      exception,
    };
  }

  result.switcher={out:key,in:entering};
  result.applied=true;
  if(member.trainerId){
    result.locationExits.push({key,outcome:'recalled'});
    result.locationEntries.push({key:entering});
  }
  return result;
}
