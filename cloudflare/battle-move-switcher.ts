import {abilitySlugs} from './battle-held.ts';
import {hasMoveProperty} from './battle-held-passives.ts';
import {battleMechanics,type ProtectionMechanic,type ProtectionMoveRules} from './battle-protection.ts';

/**
 * Pure TypeScript port of switcher eligibility, wild-end checks, and Pursuit
 * planning from public/api/battle_move_switcher.php.
 *
 * No D1, R2, network, filesystem or RNG access. Never mutates inputs.
 */

export type SwitcherRule={
  recipient:'user'|'resolved_target'|string;
  wildEndAllowed?:boolean;
  [key:string]:unknown;
};

export type SwitcherMember={
  key:string;
  trainerId?:number|null;
  pokemonId?:number|null;
  active?:boolean;
};

export type SwitcherCard={
  hpCurrent?:number|null;
  abilities?:readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[];
};

export type SwitcherState={
  round:number;
  official?:boolean;
  switcherRound?:Readonly<Record<string,number>>;
  pending?:Readonly<Record<string,{key?:string}>>;
  pursuitMarks?:Readonly<Record<string,boolean>>;
  pursuitEvents?:Readonly<Record<string,Readonly<Record<string,boolean>>>>;
};

export type PursuitPlan=
  |{trigger:false}
  |{trigger:true;delta:-2;pursuitEvents:Record<string,Record<string,boolean>>};

/** Mirror of pokelar_battle_switcher_rule from public/api/battle_move_switcher.php. */
export function switcherRule(rules:ProtectionMoveRules|null|undefined):SwitcherRule|null{
  const explicit=battleMechanics(rules,'switcher')[0] as (ProtectionMechanic&SwitcherRule)|undefined;
  if(explicit)return {...explicit};
  if(hasMoveProperty(rules,'cambio-del-nemico','cambio-forzato','forced-switch')){
    return {recipient:'resolved_target',wildEndAllowed:false};
  }
  return null;
}

/** Owner round-lock token matching pokelar_battle_switcher_options. */
export function switcherOwnerToken(member:Pick<SwitcherMember,'trainerId'|'pokemonId'>):string{
  return member.trainerId?`trainer:${member.trainerId}`:`pokemon:${member.pokemonId??0}`;
}

/** Pure port of the eligibility guards in pokelar_battle_switcher_options. */
export function canUseSwitcher(
  state:Pick<SwitcherState,'round'|'switcherRound'|'pending'>,
  member:SwitcherMember,
  card:SwitcherCard|null|undefined,
  options:{forced:boolean;breaker?:boolean;cannotSwitch?:boolean}
):boolean{
  const owner=switcherOwnerToken(member);
  const usedRound=state.switcherRound&&Object.hasOwn(state.switcherRound,owner)
    ?state.switcherRound[owner]
    :undefined;
  if(!member.active||usedRound===state.round)return false;
  if((card?.hpCurrent??0)<=0||options.cannotSwitch)return false;
  if(options.forced&&!options.breaker){
    const slugs=abilitySlugs(card?.abilities);
    if(slugs.includes('suction-cups')||slugs.includes('ventose')||
      slugs.includes('guard-dog')||slugs.includes('cane-da-guardia')){
      return false;
    }
  }
  for(const action of Object.values(state.pending??{})){
    if(action?.key===member.key)return false;
  }
  return true;
}

/** Mirror of pokelar_battle_switcher_wild_end. */
export function isSwitcherWildEndAllowed(
  state:Pick<SwitcherState,'official'>,
  member:Pick<SwitcherMember,'trainerId'|'active'>,
  card:Pick<SwitcherCard,'hpCurrent'>|null|undefined,
  rule:Pick<SwitcherRule,'wildEndAllowed'>|null|undefined,
  cannotSwitch=false
):boolean{
  if(!rule?.wildEndAllowed||member.trainerId||!member.active||state.official||cannotSwitch){
    return false;
  }
  return (card?.hpCurrent??0)>0;
}

/** Pure non-mutating port of pokelar_battle_pursuit_event. */
export function planPursuitEvent(
  state:Pick<SwitcherState,'pursuitMarks'|'pursuitEvents'>,
  member:Pick<SwitcherMember,'pokemonId'>,
  card:Pick<SwitcherCard,'hpCurrent'>|null|undefined,
  eventId:string
):PursuitPlan{
  const pid=member.pokemonId;
  if(!pid)return {trigger:false};
  const pidKey=String(pid);
  const marked=Boolean(state.pursuitMarks&&Object.hasOwn(state.pursuitMarks,pidKey)&&state.pursuitMarks[pidKey]);
  const already=Boolean(state.pursuitEvents&&Object.hasOwn(state.pursuitEvents,eventId)&&state.pursuitEvents[eventId]?.[pidKey]);
  if(!marked||already||(card?.hpCurrent??0)<=0){
    return {trigger:false};
  }
  const nextEvents:Record<string,Record<string,boolean>>={};
  for(const [ev,map] of Object.entries(state.pursuitEvents??{})){
    nextEvents[ev]={...map};
  }
  nextEvents[eventId]={...(nextEvents[eventId]??{}),[pidKey]:true};
  return {trigger:true,delta:-2,pursuitEvents:nextEvents};
}
