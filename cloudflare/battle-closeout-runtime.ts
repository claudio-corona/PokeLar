/**
 * Pure TypeScript port of remaining runtime planners from
 * public/api/battle_closeout_moves.php:
 * - pokelar_battle_closeout_counter_pool (lines 486-491)
 * - pokelar_battle_closeout_venom (lines 493-502)
 * - pokelar_battle_closeout_round Life Dew portion (lines 464-467)
 * - pokelar_battle_closeout_partner (lines 559-568)
 * - pokelar_battle_closeout_arm (lines 570-574)
 * - pokelar_battle_closeout_trigger (lines 576-610)
 * - pokelar_battle_closeout_encore (lines 612-624)
 * - pokelar_battle_closeout_enforce_encore (lines 626-637)
 * - pokelar_battle_closeout_sleep_options (lines 639-649, pure w/ injected indices)
 *
 * Reuses battleIsClosePhysical (battle-protection.ts), isSupportMove
 * (battle-held-passives.ts), battleStatusParts (battle-status.ts),
 * abilitySlugs (battle-held.ts), and applyTrait (battle-added-effects.ts).
 *
 * Zero D1/PDO/R2/network/filesystem/RNG/clock access. Never mutates inputs.
 */

import {battleIsClosePhysical} from './battle-protection.ts';
import {isSupportMove,type HeldMoveRef,type HeldMoveRules} from './battle-held-passives.ts';
import {battleStatusParts} from './battle-status.ts';
import {abilitySlugs} from './battle-held.ts';
import {applyTrait,type TraitEffects} from './battle-added-effects.ts';

export type CloseoutRuntimeMember={
  key:string;
  name:string;
  team:string;
  pokemonId?:number|null;
  active?:boolean;
};

export type CloseoutRuntimeMove=HeldMoveRef&{
  id?:number;
  moveId?:number;
  name?:string;
  isLearned?:boolean;
  closeoutRound?:boolean;
  closeoutSynchronized?:boolean;
  closeoutPreparation?:boolean;
  closeoutRelease?:boolean;
  closeoutBidePool?:number;
  [key:string]:unknown;
};

export type CloseoutRuntimePending={
  id:string;
  key:string;
  move?:CloseoutRuntimeMove|null;
  targets?:string[];
  originalTargets?:string[];
  damageByTarget?:Readonly<Record<string,unknown>>;
  responseByTarget?:unknown;
  responsesByTarget?:unknown;
  reactionTo?:unknown;
  counted?:boolean;
  accuracyLocked?:boolean;
  [key:string]:unknown;
};

export type CloseoutEncoreStep={
  kind:string;
  move:number|null;
  reaction:boolean;
};

export type CloseoutHeldMoveRecord={
  mode:'bide'|'shellTrap'|string;
  pending:CloseoutRuntimePending;
  generation:number;
  hits:number;
  loss:number;
};

export type CloseoutRuntimeRecord={
  venomDrench?:{round:number;source:string;rules?:Record<string,unknown>};
  lifeDew?:number;
  heldMove?:CloseoutHeldMoveRecord;
  encore?:{round:number;sequence:CloseoutEncoreStep[]};
  [key:string]:unknown;
};

export type CloseoutRuntimeState={
  round:number;
  participants?:Readonly<Record<string,CloseoutRuntimeMember>>;
  pending?:Readonly<Record<string,CloseoutRuntimePending>>;
  closeout?:Readonly<Record<string,CloseoutRuntimeRecord>>;
  combatEffects?:Readonly<Record<string,{switchGeneration?:number}&Record<string,unknown>>>;
  statEffects?:Readonly<Record<string,TraitEffects>>;
};

function cloneCloseout(raw:CloseoutRuntimeState['closeout']):Record<string,CloseoutRuntimeRecord>{
  const out:Record<string,CloseoutRuntimeRecord>={};
  for(const [k,v] of Object.entries(raw??{})){
    out[k]={
      ...v,
      ...(v.heldMove?{heldMove:{...v.heldMove,pending:{...v.heldMove.pending}}}:{}),
      ...(v.encore?{encore:{round:v.encore.round,sequence:v.encore.sequence.map((s)=>({...s}))}}:{}),
    };
  }
  return out;
}

/** Pure mirror of pokelar_battle_closeout_counter_pool (battle_closeout_moves.php:486-491). */
export function closeoutCounterPool(
  last:{pool?:number;special?:boolean}|null|undefined,
  mode:'lastPhysical'|'lastSpecial'|string
):number|null{
  if(!last||last.pool===undefined)return null;
  if(mode==='lastPhysical'&&last.special)return null;
  if(mode==='lastSpecial'&&!last.special)return null;
  return last.pool+2;
}

/** Pure mirror of pokelar_battle_closeout_venom (battle_closeout_moves.php:493-502). */
export function planCloseoutVenomDrench(opts:{
  state:CloseoutRuntimeState;
  member:CloseoutRuntimeMember;
  card:{statusCondition?:string|null;abilities?:readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[]};
}):{
  triggered:boolean;
  statChanges:Array<{stat:string;label:string;applied:number}>;
  nextCloseout:Record<string,CloseoutRuntimeRecord>;
  nextStatEffects:Record<string,TraitEffects>;
}{
  const {state,member,card}=opts;
  const nextCloseout=cloneCloseout(state.closeout);
  const nextStatEffects:Record<string,TraitEffects>={};
  for(const [k,stats] of Object.entries(state.statEffects??{})){
    nextStatEffects[k]=Object.fromEntries(Object.entries(stats).map(([s,d])=>[s,{...d}]));
  }
  const pidKey=String(member.pokemonId??0);
  const record=nextCloseout[pidKey]?.venomDrench;
  if(!record||record.round!==state.round){
    return {triggered:false,statChanges:[],nextCloseout,nextStatEffects};
  }
  const {known}=battleStatusParts(card.statusCondition);
  if(!known.has('poison')&&!known.has('toxic')){
    return {triggered:false,statChanges:[],nextCloseout,nextStatEffects};
  }
  delete nextCloseout[pidKey].venomDrench;
  const targetStats=nextStatEffects[member.key]??(nextStatEffects[member.key]={});
  const slugs=abilitySlugs(card.abilities);
  const statChanges:Array<{stat:string;label:string;applied:number}>=[];
  for(const [stat,label] of [['str','Forza'],['spe','Speciale'],['dex','Destrezza']] as const){
    const applied=applyTrait(targetStats,stat,-1,false,slugs);
    statChanges.push({stat,label,applied});
  }
  return {triggered:true,statChanges,nextCloseout,nextStatEffects};
}

/** Pure mirror of the Life Dew portion of pokelar_battle_closeout_round (lines 464-467). */
export function planCloseoutLifeDewRound(state:CloseoutRuntimeState):{
  healTargets:Array<{key:string;pokemonId:number;amount:1}>;
  nextCloseout:Record<string,CloseoutRuntimeRecord>;
}{
  const nextCloseout=cloneCloseout(state.closeout);
  const healTargets:Array<{key:string;pokemonId:number;amount:1}>=[];
  const membersByPid=new Map<string,CloseoutRuntimeMember>();
  for(const member of Object.values(state.participants??{})){
    if(member.pokemonId)membersByPid.set(String(member.pokemonId),member);
  }
  for(const [pidKey,effects] of Object.entries(nextCloseout)){
    if(effects.lifeDew===undefined)continue;
    const member=membersByPid.get(pidKey);
    if(effects.lifeDew>=state.round&&member?.active&&member.pokemonId){
      healTargets.push({key:member.key,pokemonId:member.pokemonId,amount:1});
    }
    if(effects.lifeDew<=state.round){
      delete effects.lifeDew;
    }
  }
  return {healTargets,nextCloseout};
}

/** Pure mirror of pokelar_battle_closeout_partner (battle_closeout_moves.php:559-568). */
export function findCloseoutPartner(
  state:CloseoutRuntimeState,
  member:CloseoutRuntimeMember
):string|null{
  for(const [id,action] of Object.entries(state.pending??{})){
    const other=state.participants?.[action.key];
    if(
      action.key!==member.key&&
      other?.team===member.team&&
      Boolean(action.move?.closeoutRound)&&
      !action.move?.closeoutSynchronized&&
      (!action.damageByTarget||Object.keys(action.damageByTarget).length===0)
    ){
      return id;
    }
  }
  return null;
}

/** Pure mirror of pokelar_battle_closeout_arm (battle_closeout_moves.php:570-574). */
export function planCloseoutArm(opts:{
  state:CloseoutRuntimeState;
  source:CloseoutRuntimeMember;
  pending:CloseoutRuntimePending;
  mode:'bide'|'shellTrap'|string;
}):Record<string,CloseoutRuntimeRecord>{
  const {state,source,pending,mode}=opts;
  const nextCloseout=cloneCloseout(state.closeout);
  const pidKey=String(source.pokemonId??0);
  const entry=nextCloseout[pidKey]??(nextCloseout[pidKey]={});
  if(!entry.heldMove){
    entry.heldMove={
      mode,
      pending:{...pending,move:pending.move?{...pending.move}:pending.move},
      generation:state.combatEffects?.[source.key]?.switchGeneration??0,
      hits:0,
      loss:0,
    };
  }
  return nextCloseout;
}

/** Pure mirror of pokelar_battle_closeout_trigger (battle_closeout_moves.php:576-610). */
export function planCloseoutTrigger(opts:{
  state:CloseoutRuntimeState;
  source:CloseoutRuntimeMember;
  victim:CloseoutRuntimeMember;
  impact:CloseoutRuntimePending;
  rules:HeldMoveRules;
  attackerAbilities?:readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[];
  loss:number;
  hpByKey?:Readonly<Record<string,number>>;
}):{
  triggered:boolean;
  releasedPendingId:string|null;
  nextCloseout:Record<string,CloseoutRuntimeRecord>;
  nextPending:Record<string,CloseoutRuntimePending>;
}{
  const {state,source,victim,impact,rules,loss}=opts;
  const nextCloseout=cloneCloseout(state.closeout);
  const nextPending:Record<string,CloseoutRuntimePending>={...(state.pending??{})};
  const pidKey=String(victim.pokemonId??0);
  const record=nextCloseout[pidKey]?.heldMove;
  if(!record||isSupportMove(impact.move??{})||impact.id===record.pending.id){
    return {triggered:false,releasedPendingId:null,nextCloseout,nextPending};
  }
  const currentGen=state.combatEffects?.[victim.key]?.switchGeneration??0;
  if(currentGen!==record.generation){
    delete nextCloseout[pidKey].heldMove;
    return {triggered:false,releasedPendingId:null,nextCloseout,nextPending};
  }
  if(record.mode==='shellTrap'){
    if(!battleIsClosePhysical(impact.move??{},rules,{abilities:abilitySlugs(opts.attackerAbilities)})){
      return {triggered:false,releasedPendingId:null,nextCloseout,nextPending};
    }
  }else{
    record.hits+=1;
    record.loss+=loss;
    if(record.hits<2){
      return {triggered:false,releasedPendingId:null,nextCloseout,nextPending};
    }
  }
  delete nextCloseout[pidKey].heldMove;

  const victimHp=opts.hpByKey?.[victim.key]??1;
  if(victimHp<=0){
    return {triggered:false,releasedPendingId:null,nextCloseout,nextPending};
  }
  const pending:CloseoutRuntimePending={...record.pending};
  const firstTargetKey=pending.targets?.[0]??'';
  const chosen=state.participants?.[firstTargetKey];
  const chosenAlive=Boolean(chosen?.active)&&((opts.hpByKey?.[firstTargetKey]??1)>0);
  const targetKey=chosenAlive&&chosen?chosen.key:source.key;
  pending.targets=[targetKey];
  pending.originalTargets=[targetKey];
  delete pending.responseByTarget;
  delete pending.responsesByTarget;
  delete pending.reactionTo;
  const nextMove:CloseoutRuntimeMove={...(pending.move??{})};
  delete nextMove.closeoutPreparation;
  nextMove.closeoutRelease=true;
  if(record.mode==='bide'){
    nextMove.closeoutBidePool=Math.min(100,2*record.loss);
  }
  pending.move=nextMove;
  pending.counted=true;
  pending.accuracyLocked=true;
  const releasedPendingId=`${pending.id}-rilascio`;
  nextPending[releasedPendingId]={...pending,id:releasedPendingId};
  return {triggered:true,releasedPendingId,nextCloseout,nextPending};
}

/** Pure mirror of pokelar_battle_closeout_encore (battle_closeout_moves.php:612-624). */
export function planCloseoutEncore(opts:{
  state:CloseoutRuntimeState;
  target:CloseoutRuntimeMember;
  previousRoundEvents:readonly {
    key?:string;
    countsAction?:boolean;
    decision?:string;
    actionKind?:string;
    actionMoveId?:number|null;
    actionReaction?:boolean;
  }[];
}):{
  applied:boolean;
  nextCloseout:Record<string,CloseoutRuntimeRecord>;
}{
  const {state,target,previousRoundEvents}=opts;
  const nextCloseout=cloneCloseout(state.closeout);
  const pidKey=String(target.pokemonId??0);
  if(nextCloseout[pidKey]?.encore?.round===state.round){
    return {applied:true,nextCloseout};
  }
  const sequence:CloseoutEncoreStep[]=[];
  for(const ev of previousRoundEvents){
    if(ev.key!==target.key||!ev.countsAction||ev.decision==='cancel'||!ev.actionKind)continue;
    sequence.push({
      kind:ev.actionKind,
      move:ev.actionMoveId??null,
      reaction:Boolean(ev.actionReaction),
    });
  }
  if(sequence.length===0){
    return {applied:false,nextCloseout};
  }
  nextCloseout[pidKey]={
    ...(nextCloseout[pidKey]??{}),
    encore:{round:state.round,sequence},
  };
  return {applied:true,nextCloseout};
}

/** Pure mirror of pokelar_battle_closeout_enforce_encore (battle_closeout_moves.php:626-637). */
export function enforceCloseoutEncore(opts:{
  state:CloseoutRuntimeState;
  member:CloseoutRuntimeMember;
  kind:string;
  moveId:number|null;
  reaction:boolean;
  override?:boolean;
}):
  |{ok:true;enforced:boolean}
  |{ok:false;reason:string}{
  const {state,member,kind,moveId,reaction,override=false}=opts;
  const record=state.closeout?.[String(member.pokemonId??0)]?.encore;
  if(!record||record.round!==state.round||record.sequence.length===0){
    return {ok:true,enforced:false};
  }
  if(kind==='noDefense')return {ok:true,enforced:false};
  if(override)return {ok:true,enforced:true};
  const next=record.sequence[0];
  if(kind!==next.kind||moveId!==next.move||Boolean(reaction)!==next.reaction){
    return {
      ok:false,
      reason:'Ripeti impone la prossima azione del round precedente. Il Master può annotare un’azione divenuta impossibile.',
    };
  }
  return {ok:true,enforced:true};
}

/** Pure mirror of pokelar_battle_closeout_sleep_options (lines 639-649) with injected indices. */
export function planCloseoutSleepTalk(opts:{
  state:CloseoutRuntimeState;
  member:CloseoutRuntimeMember;
  card:{moves?:readonly CloseoutRuntimeMove[]};
  sleepTalkMoveId:number;
  hpByKey:Readonly<Record<string,number>>;
  moveIndex:number;
  targetIndex:number;
}):
  |{status:'error';reason:string}
  |{status:'selected';move:string;target:string}{
  const {state,member,card,sleepTalkMoveId,hpByKey,moveIndex,targetIndex}=opts;
  const moves=(card.moves??[]).filter((m)=>
    Boolean(m.isLearned)&&Number(m.moveId??m.id)!==sleepTalkMoveId
  );
  const enemies=Object.values(state.participants??{}).filter((t)=>
    Boolean(t.active)&&Boolean(t.pokemonId)&&t.team!==member.team&&(hpByKey[t.key]??0)>0
  );
  if(moves.length===0||enemies.length===0){
    return {status:'error',reason:'Sonnolalia richiede una mossa conosciuta e un nemico disponibile.'};
  }
  const m=moves[Math.abs(Math.trunc(moveIndex))%moves.length];
  const e=enemies[Math.abs(Math.trunc(targetIndex))%enemies.length];
  return {status:'selected',move:String(m.name??''),target:e.name};
}
