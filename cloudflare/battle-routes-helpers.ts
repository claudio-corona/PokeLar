/**
 * Pure TypeScript port of round-counting, defense-option & pending-response
 * helpers from public/api/battle_routes.php:
 * - pokelar_battle_count_resolution (lines 90-100)
 * - pokelar_battle_count_pending_actions (lines 102-122)
 * - pokelar_battle_defense_options (lines 2011-2029)
 * - pokelar_battle_pending_responses (lines 2044-2049)
 *
 * Reuses isSupportMove (battle-held-passives.ts), statusSlug (battle-rules.ts),
 * and closeoutMode / v6MoveSlug (battle-v6-helpers.ts).
 *
 * Zero D1/PDO/R2/network/filesystem/RNG/clock access. Never mutates inputs.
 */

import {isSupportMove} from './battle-held-passives.ts';
import {statusSlug} from './battle-rules.ts';
import {v6MoveSlug} from './battle-v6-helpers.ts';

function addCharges(counts:Record<string,number>,charges:Readonly<Record<string,number>>|undefined):void{
  for(const [k,v] of Object.entries(charges??{})){
    if(typeof v==='number'&&v>0){
      counts[k]=(counts[k]??0)+v;
    }
  }
}

export type RouteEvent={
  kind?:string;
  decision?:string;
  key?:string;
  actionKey?:string;
  countsAction?:boolean;
  actionCost?:number;
  actionCharges?:Readonly<Record<string,number>>;
};

export type RoutePendingAction={
  key:string;
  kind:string;
  counted?:boolean;
  freeDance?:boolean;
  roll?:unknown;
  module?:string;
  actionKey?:string;
  actionCharges?:Readonly<Record<string,number>>;
  reactionTo?:string|null;
  reactionRule?:{timing?:string;number?:number}|null;
};

export type RouteCountState={
  round?:number;
  pending?:Readonly<Record<string,RoutePendingAction>>;
  moduleRules?:Readonly<Record<string,string>>;
  switcherBudgets?:{round?:number;groups?:Readonly<Record<string,string>>}|null;
};

/**
 * Worker-only glue: the action ledger (battle_events.actionKind) and the move-usage
 * planner speak the PHP kind names, while Worker pending actions use short names.
 * PHP pending kinds are already ledger names, so this is an identity map there.
 */
export function ledgerKind(kind:string):string{
  return kind==='stabilize'?'stabilize-an-ally':kind==='help'?'help-another':kind==='cover'?'cover-an-ally':kind;
}

/** Pure mirror of pokelar_battle_count_resolution (battle_routes.php:90-100). */
export function countBattleResolution(
  counts:Readonly<Record<string,number>>,
  event:RouteEvent
):Record<string,number>{
  const next:Record<string,number>={...counts};
  const decision=event.decision??'';
  if(event.kind==='resolve'&&decision!==''&&decision!=='cancel'&&event.actionCharges){
    addCharges(next,event.actionCharges);
    return next;
  }
  const key=event.actionKey??event.key??'';
  if(key!==''&&event.kind==='resolve'&&event.countsAction&&decision!==''&&decision!=='cancel'){
    next[key]=(next[key]??0)+(event.actionCost??1);
  }
  return next;
}

/** Pure mirror of pokelar_battle_count_pending_actions (battle_routes.php:102-122). */
export function countBattlePendingActions(opts:{
  state:RouteCountState;
  counts:Readonly<Record<string,number>>;
  additionalCharges?:Readonly<Record<string,number>>;
  itemPayerKey?:(action:RoutePendingAction)=>string|null;
}):Record<string,number>{
  const {state,counts,additionalCharges,itemPayerKey}=opts;
  const next:Record<string,number>={...counts};
  for(const action of Object.values(state.pending??{})){
    if(action.counted)continue;
    if(action.actionCharges){
      addCharges(next,action.actionCharges);
      continue;
    }
    if(
      action.freeDance||
      ['deploy','ambush','held','noDefense'].includes(action.kind)||
      (action.kind==='move'&&action.roll===undefined)||
      action.kind==='pass'||
      (action.kind==='module'&&(state.moduleRules?.[action.module??'']??'approval')!=='action')
    ){
      continue;
    }
    const payer=action.kind==='item'&&itemPayerKey?itemPayerKey(action):null;
    const key=action.actionKey??payer??action.key;
    next[key]=(next[key]??0)+1;
  }
  addCharges(next,additionalCharges);
  if(state.switcherBudgets?.groups&&state.switcherBudgets.round===(state.round??0)){
    const groups=state.switcherBudgets.groups;
    const totals:Record<string,number>={};
    for(const [slot,group] of Object.entries(groups)){
      totals[group]=(totals[group]??0)+(next[slot]??0);
    }
    for(const [slot,group] of Object.entries(groups)){
      next[slot]=totals[group]??0;
    }
  }
  return next;
}

const FIELD_TARGETS=new Set([
  'campo-di-battaglia',
  'campo',
  'campo-di-lotta',
  'intero-campo',
  'lato-alleato-del-campo',
  'lato-avversario-del-campo',
  'battlefield',
  'the-battlefield',
]);

/** Pure mirror of pokelar_battle_defense_options (battle_routes.php:2011-2029). */
export function planDefenseOptions(opts:{
  move:{
    category?:string;
    accuracyFormula?:string;
    typelessManeuver?:boolean;
    abilityCannotEvade?:boolean;
  };
  rules:{
    slug?:string;
    properties_text?:string;
    target?:string;
    move_group?:string;
    immunityBypassMode?:string|null;
    v6Slug?:string|null;
  };
}):Array<'evade'|'clash'|'specialClash'>{
  const {move,rules}=opts;
  if(move.typelessManeuver)return ['evade'];
  const properties=statusSlug(rules.properties_text??'');
  const target=statusSlug(rules.target??'');
  const formula=statusSlug(move.accuracyFormula??'');
  const social=/(?:^|-)(tou|coo|bea|cut|cle|tough|cool|beauty|cute|clever|grinta|classe|bellezza|grazia|acume)(?:-|$)/.test(formula);
  const field=FIELD_TARGETS.has(target);
  const available:Array<'evade'|'clash'|'specialClash'>=[];
  if(!social&&!field&&!move.abilityCannotEvade&&!/infallibile|never-miss|non-schivabile|cannot-be-evaded/.test(properties)){
    available.push('evade');
  }
  const v6=rules.v6Slug!==undefined?rules.v6Slug:v6MoveSlug(rules as Parameters<typeof v6MoveSlug>[0]);
  if(
    !social&&
    !field&&
    rules.immunityBypassMode!=='all'&&
    !isSupportMove(move)&&
    v6!=='shadow-force'&&
    !/non-contrastabile|cannot-be-clashed|danno-fisso|fixed-damage|ignora.*difesa|ignore.*defen[cs]e/.test(properties)&&
    !/manovr|maneuver/i.test(rules.move_group??'')
  ){
    available.push('clash','specialClash');
  }
  return available;
}

/** Pure mirror of pokelar_battle_pending_responses (battle_routes.php:2044-2049). */
export function listPendingResponses(
  state:Pick<RouteCountState,'pending'>,
  attackId:string,
  defender:string,
  includeLate=true
):Record<string,RoutePendingAction>{
  const out:Record<string,RoutePendingAction>={};
  for(const [id,action] of Object.entries(state.pending??{})){
    if(
      (action.reactionTo??null)===attackId&&
      action.key===defender&&
      (includeLate||action.reactionRule?.timing!=='late')
    ){
      out[id]=action;
    }
  }
  return out;
}
