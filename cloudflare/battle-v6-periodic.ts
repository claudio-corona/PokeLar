/**
 * Pure TypeScript port of V6 regeneration and periodic tick effects from
 * public/api/battle_moves_v6.php:
 * - pokelar_battle_v6_apply branches for aqua-ring, ingrain (lines 189-193)
 *   and magma-storm, sappy-seed (lines 223-233)
 * - pokelar_battle_v6_block (lines 250-254)
 * - pokelar_battle_v6_round (lines 286-320)
 *
 * Reuses v6BlockEffect (battle-v6-helpers.ts), attackEffectiveness
 * (battle-attack-effectiveness.ts), abilitySlugs (battle-held.ts), and
 * planV6Heal / planV6WillSpend (battle-v6-healing.ts).
 *
 * Zero D1/PDO/R2/network/filesystem/RNG/clock access. Never mutates inputs.
 * Dice rolls are supplied via `roller` or `rollsByEffectId`.
 */

import {v6BlockEffect} from './battle-v6-helpers.ts';
import {
  attackEffectiveness,
  type EffectivenessPokemon,
} from './battle-attack-effectiveness.ts';
import {abilitySlugs} from './battle-held.ts';
import {
  planV6Heal,
  planV6WillSpend,
  type V6HealPlan,
  type V6HealingCard,
  type V6HealingCombatEffect,
  type V6HealingParticipant,
  type V6WillSpend,
} from './battle-v6-healing.ts';

export type V6TickSpec={
  source:string;
  dice:number;
  type:string;
  drain:boolean;
};

export type V6PeriodicEffectRecord={
  key?:string;
  kind?:string;
  name?:string;
  protectedKey?:string;
  team?:string;
  secret?:boolean;
  rounds?:number|null;
  owner?:string;
  v6Temporary?:boolean;
  timingBlock?:boolean;
  linkedTarget?:string;
  v6Tick?:V6TickSpec;
  lastTickRound?:number;
  [key:string]:unknown;
};

export type V6PeriodicCombatEffect=V6HealingCombatEffect&{
  v6Regeneration?:Record<string,boolean>;
  v6RegenerationTick?:number;
};

export type V6PeriodicCard=V6HealingCard&EffectivenessPokemon&{
  abilities?:readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[];
  types?:string|null;
};

export type V6PeriodicState={
  round:number;
  weather?:string|null;
  terrainSuppressed?:boolean;
  participants:Readonly<Record<string,V6HealingParticipant>>;
  combatEffects?:Readonly<Record<string,V6PeriodicCombatEffect>>;
  effects?:Readonly<Record<string,V6PeriodicEffectRecord>>;
  healing?:Readonly<Record<string,number>>;
  battleForms?:Readonly<Record<string,{mega?:unknown}>>;
};

export type V6TickRollInput=number|{faces?:readonly number[];successes?:number}|readonly number[];

export type V6PeriodicRollRequest={
  effectId:string;
  name:string;
  dice:number;
  targetKey:string;
};

export type V6RoundJournalEntry=
  |{
    kind:'regeneration';
    key:string;
    name:'Radicamento'|'Acquanello';
    slug:string;
    healing:V6HealPlan;
  }
  |{
    kind:'tick';
    effectId:string;
    name:string;
    key:string;
    roll:V6TickRollInput;
    successes:number;
    typeModifier:number;
    applied:{
      participantKey:string;
      pokemonId:number|null;
      before:number;
      after:number;
      delta:number;
    };
    healing?:V6HealPlan;
  };

function cloneCombatEffects(
  raw:Readonly<Record<string,V6PeriodicCombatEffect>>|undefined
):Record<string,V6PeriodicCombatEffect>{
  const out:Record<string,V6PeriodicCombatEffect>={};
  for(const [k,v] of Object.entries(raw??{})){
    out[k]={
      ...v,
      ...(v.v6Regeneration?{v6Regeneration:{...v.v6Regeneration}}:{}),
    };
  }
  return out;
}

function cloneEffects(
  raw:Readonly<Record<string,V6PeriodicEffectRecord>>|undefined
):Record<string,V6PeriodicEffectRecord>{
  const out:Record<string,V6PeriodicEffectRecord>={};
  for(const [k,v] of Object.entries(raw??{})){
    out[k]={
      ...v,
      ...(v.v6Tick?{v6Tick:{...v.v6Tick}}:{}),
    };
  }
  return out;
}

function resolveSuccesses(roll:V6TickRollInput):number{
  if(typeof roll==='number')return Math.max(0,Math.trunc(roll));
  if(Array.isArray(roll)){
    return roll.filter((face)=>typeof face==='number'&&face>=4).length;
  }
  const obj=roll as {faces?:readonly number[];successes?:number};
  if(typeof obj.successes==='number')return Math.max(0,Math.trunc(obj.successes));
  if(Array.isArray(obj.faces)){
    return obj.faces.filter((face)=>typeof face==='number'&&face>=4).length;
  }
  return 0;
}

function hasMagicGuard(card:V6PeriodicCard):boolean{
  const slugs=abilitySlugs(card.abilities);
  return slugs.includes('magic-guard')||slugs.includes('magicscudo');
}

/**
 * Pure mirror of aqua-ring / ingrain activation in pokelar_battle_v6_apply
 * (public/api/battle_moves_v6.php:189-193).
 */
export function planV6RegenerationApply(opts:{
  slug:'aqua-ring'|'ingrain';
  state:V6PeriodicState;
  source:V6HealingParticipant;
  sourceCard:Pick<V6HealingCard,'hpCurrent'|'willCurrent'>|null|undefined;
  moveNameIt:string;
  activateHealing:boolean;
}):
  |{status:'noop';nextCombatEffects:Record<string,V6PeriodicCombatEffect>;nextEffects:Record<string,V6PeriodicEffectRecord>}
  |{status:'error';reason:string}
  |{
    status:'applied';
    willSpend:V6WillSpend;
    nextCombatEffects:Record<string,V6PeriodicCombatEffect>;
    nextEffects:Record<string,V6PeriodicEffectRecord>;
  }{
  const {slug,state,source,sourceCard,moveNameIt,activateHealing}=opts;
  const nextCombatEffects=cloneCombatEffects(state.combatEffects);
  const nextEffects=cloneEffects(state.effects);
  if(!activateHealing||nextCombatEffects[source.key]?.v6Regeneration?.[slug]){
    return {status:'noop',nextCombatEffects,nextEffects};
  }
  if(!sourceCard){
    return {status:'error',reason:'Scheda Pokémon non disponibile.'};
  }
  const spend=planV6WillSpend({
    source,
    hpCurrent:sourceCard.hpCurrent,
    willCurrent:sourceCard.willCurrent??0,
  });
  if(!spend.ok)return {status:'error',reason:spend.reason};

  const eff=nextCombatEffects[source.key]??{};
  nextCombatEffects[source.key]={
    ...eff,
    v6Regeneration:{...(eff.v6Regeneration??{}),[slug]:true},
  };
  if(slug==='ingrain'){
    const blockId=`ingrain:${source.key}`;
    if(!nextEffects[blockId]){
      nextEffects[blockId]=v6BlockEffect(blockId,source,moveNameIt,null,'Blocco') as V6PeriodicEffectRecord;
    }
  }
  return {
    status:'applied',
    willSpend:spend.spend,
    nextCombatEffects,
    nextEffects,
  };
}

/**
 * Pure mirror of magma-storm / sappy-seed activation in pokelar_battle_v6_apply
 * (public/api/battle_moves_v6.php:223-233).
 */
export function planV6PeriodicTrapApply(opts:{
  slug:'magma-storm'|'sappy-seed';
  state:V6PeriodicState;
  source:V6HealingParticipant;
  sourceCard:Pick<V6HealingCard,'hpCurrent'|'willCurrent'>|null|undefined;
  target:V6HealingParticipant;
  moveNameIt:string;
  activateHealing:boolean;
}):
  |{status:'noop';effectId:string;nextEffects:Record<string,V6PeriodicEffectRecord>}
  |{status:'error';reason:string}
  |{
    status:'applied';
    effectId:string;
    willSpend:V6WillSpend|null;
    nextEffects:Record<string,V6PeriodicEffectRecord>;
  }{
  const {slug,state,source,sourceCard,target,moveNameIt,activateHealing}=opts;
  const effectId=`${slug}:${target.key}`;
  const nextEffects=cloneEffects(state.effects);
  if(nextEffects[effectId]||(slug==='sappy-seed'&&!activateHealing)){
    return {status:'noop',effectId,nextEffects};
  }
  let willSpend:V6WillSpend|null=null;
  if(slug==='sappy-seed'){
    if(!sourceCard)return {status:'error',reason:'Scheda Pokémon non disponibile.'};
    const spend=planV6WillSpend({
      source,
      hpCurrent:sourceCard.hpCurrent,
      willCurrent:sourceCard.willCurrent??0,
    });
    if(!spend.ok)return {status:'error',reason:spend.reason};
    willSpend=spend.spend;
  }
  const rounds=slug==='magma-storm'?4:1;
  const kind=slug==='magma-storm'?'Blocco':'Altro';
  const base=v6BlockEffect(effectId,target,moveNameIt,rounds,kind) as V6PeriodicEffectRecord;
  nextEffects[effectId]={
    ...base,
    ...(slug==='magma-storm'?{timingBlock:true,linkedTarget:target.key}:{}),
    v6Tick:{
      source:source.key,
      dice:slug==='magma-storm'?3:2,
      type:slug==='magma-storm'?'fire':'',
      drain:slug==='sappy-seed',
    },
  };
  return {status:'applied',effectId,willSpend,nextEffects};
}

/**
 * Pure mirror of pokelar_battle_v6_round (public/api/battle_moves_v6.php:286-320).
 *
 * Guarantees at-most-once execution per round using `v6RegenerationTick` and
 * `lastTickRound`. When a periodic tick needs a dice roll that is neither
 * supplied by `roller` nor present in `rollsByEffectId`, the tick is returned
 * in `pendingRolls` and its `lastTickRound` is left unset so the caller can
 * re-run once the roll is provided without skipping or double-applying.
 */
export function planV6Round(opts:{
  state:V6PeriodicState;
  cardsByPokemonId:Readonly<Record<string,V6PeriodicCard>>;
  roller?:(dice:number,record:V6PeriodicEffectRecord)=>V6TickRollInput;
  rollsByEffectId?:Readonly<Record<string,V6TickRollInput>>;
}):{
  journal:V6RoundJournalEntry[];
  pendingRolls:V6PeriodicRollRequest[];
  nextCombatEffects:Record<string,V6PeriodicCombatEffect>;
  nextEffects:Record<string,V6PeriodicEffectRecord>;
  nextHealing:Record<string,number>;
  nextCardsByPokemonId:Record<string,V6PeriodicCard>;
}{
  const {state,roller,rollsByEffectId}=opts;
  const nextCombatEffects=cloneCombatEffects(state.combatEffects);
  const nextEffects=cloneEffects(state.effects);
  let nextHealing={...(state.healing??{})};
  const nextCardsByPokemonId:Record<string,V6PeriodicCard>={};
  for(const [k,v] of Object.entries(opts.cardsByPokemonId)){
    nextCardsByPokemonId[k]={...v};
  }
  const journal:V6RoundJournalEntry[]=[];
  const pendingRolls:V6PeriodicRollRequest[]=[];

  // Phase 1: Aqua Ring & Ingrain regeneration (once per round per participant)
  for(const [key,member] of Object.entries(state.participants)){
    if(!member.active||!member.pokemonId)continue;
    const eff=nextCombatEffects[key];
    if(!eff?.v6Regeneration||eff.v6RegenerationTick===state.round)continue;
    eff.v6RegenerationTick=state.round;
    const cardKey=String(member.pokemonId);
    for(const [slug,isActive] of Object.entries(eff.v6Regeneration)){
      if(!isActive)continue;
      const card=nextCardsByPokemonId[cardKey];
      const heal=planV6Heal({
        state:{...state,combatEffects:nextCombatEffects,healing:nextHealing},
        member,
        card,
        amount:1,
        complete:false,
        revive:false,
      });
      nextHealing=heal.nextHealing;
      if(card&&heal.delta!==0){
        nextCardsByPokemonId[cardKey]={...card,hpCurrent:heal.after};
      }
      journal.push({
        kind:'regeneration',
        key,
        name:slug==='ingrain'?'Radicamento':'Acquanello',
        slug,
        healing:heal,
      });
    }
  }

  // Phase 2: Periodic damage ticks (magma-storm, sappy-seed)
  for(const [id,record] of Object.entries(nextEffects)){
    const tick=record.v6Tick;
    if(!tick||record.lastTickRound===state.round)continue;
    const protectedKey=record.protectedKey??'';
    const member=state.participants[protectedKey];
    if(!member?.active||!member.pokemonId){
      record.lastTickRound=state.round;
      continue;
    }
    const cardKey=String(member.pokemonId);
    const card=nextCardsByPokemonId[cardKey];
    if(!card||card.hpCurrent<=0||hasMagicGuard(card)){
      record.lastTickRound=state.round;
      continue;
    }
    let effectMod=0;
    if(tick.type!==''){
      const effRes=attackEffectiveness({
        move:{type:tick.type,category:'Speciale'},
        rules:{},
        attacker:{},
        target:card,
      });
      if(effRes.modifier===null){
        record.lastTickRound=state.round;
        continue;
      }
      effectMod=effRes.modifier;
    }

    const roll=rollsByEffectId&&Object.hasOwn(rollsByEffectId,id)
      ?rollsByEffectId[id]
      :roller
        ?roller(tick.dice,record)
        :undefined;

    if(roll===undefined){
      pendingRolls.push({
        effectId:id,
        name:record.name??id,
        dice:tick.dice,
        targetKey:member.key,
      });
      continue;
    }

    record.lastTickRound=state.round;
    const successes=resolveSuccesses(roll);
    const rawDamage=Math.max(0,successes+effectMod);
    const before=card.hpCurrent;
    const after=Math.max(0,before-rawDamage);
    const delta=after-before;
    nextCardsByPokemonId[cardKey]={...card,hpCurrent:after};

    const entry:V6RoundJournalEntry={
      kind:'tick',
      effectId:id,
      name:record.name??id,
      key:member.key,
      roll,
      successes,
      typeModifier:effectMod,
      applied:{
        participantKey:member.key,
        pokemonId:member.pokemonId??null,
        before,
        after,
        delta,
      },
    };

    const source=state.participants[tick.source];
    if(tick.drain&&source?.active&&source.pokemonId){
      const srcKey=String(source.pokemonId);
      const srcCard=nextCardsByPokemonId[srcKey];
      const heal=planV6Heal({
        state:{...state,combatEffects:nextCombatEffects,healing:nextHealing},
        member:source,
        card:srcCard,
        amount:Math.max(0,-delta),
        complete:false,
        revive:false,
      });
      nextHealing=heal.nextHealing;
      if(srcCard&&heal.delta!==0){
        nextCardsByPokemonId[srcKey]={...srcCard,hpCurrent:heal.after};
      }
      entry.healing=heal;
    }
    journal.push(entry);
  }

  return {
    journal,
    pendingRolls,
    nextCombatEffects,
    nextEffects,
    nextHealing,
    nextCardsByPokemonId,
  };
}
