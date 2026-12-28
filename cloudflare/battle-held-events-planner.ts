/**
 * Pure TypeScript port of held-item event planners from
 * public/api/item_held_events.php (lines 286-387):
 * - pokelar_item_auto_berry (lines 286-303)
 * - pokelar_item_queue_switch (lines 305-319)
 * - pokelar_item_entry_condition (lines 321-336)
 * - pokelar_item_finish_sound_move (lines 341-367)
 * - pokelar_item_v5_trigger (lines 369-387)
 *
 * Reuses canonicalBerryRule / abilitySlugs / isBerryBlockedByOpponent
 * (battle-held.ts), heldIdentity (battle-held-event-helpers.ts),
 * computeBattleHpRoom (battle-wounds.ts), battleStatusParts
 * (battle-status.ts), applyTrait (battle-added-effects.ts), and
 * BATTLE_CONDITIONS / statusSlug (battle-rules.ts).
 *
 * Zero D1/PDO/R2/network/filesystem/RNG/clock access. Never mutates inputs.
 */

import {abilitySlugs,canonicalBerryRule} from './battle-held.ts';
import {heldIdentity} from './battle-held-event-helpers.ts';
import {computeBattleHpRoom} from './battle-wounds.ts';
import {battleStatusParts} from './battle-status.ts';
import {applyTrait,type TraitEffects} from './battle-added-effects.ts';
import {BATTLE_CONDITIONS,statusSlug} from './battle-rules.ts';

export type HeldEventMember={
  key:string;
  team:string;
  pokemonId?:number|null;
  active?:boolean;
};

export type HeldEventCard={
  dbId?:number|null;
  hpCurrent:number;
  hpMax:number;
  statusCondition?:string|null;
  heldItemId?:number|null;
  heldItemName?:string|null;
  inventoryId?:number|null;
  inventoryOwner?:number|null;
  originalHolder?:number|null;
  lockedWounds?:number|null;
  campaignHealBlocked?:boolean;
  isMega?:boolean;
  abilities?:readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[];
  _heldEffects?:readonly ({kind:string;condition?:string;recipient?:string;stats?:readonly string[];stat?:string;amount?:number}&Record<string,unknown>)[];
};

export type HeldEventState={
  round:number;
  healing?:Readonly<Record<string,number>>;
  combatEffects?:Readonly<Record<string,Record<string,unknown>>>;
  heldTriggers?:Readonly<Record<string,number>>;
  heldV5Activations?:Readonly<Record<string,Record<string,string>>>;
  heldSoundMoves?:Readonly<Record<string,{key:string;identity:string}>>;
  pending?:Readonly<Record<string,unknown>>;
  statEffects?:Readonly<Record<string,TraitEffects>>;
  participants?:Readonly<Record<string,HeldEventMember>>;
};

/** Pure mirror of pokelar_item_auto_berry (item_held_events.php:286-303). */
export function planAutoBerry(opts:{
  state:HeldEventState;
  member:HeldEventMember;
  card:HeldEventCard|null|undefined;
  conditionPhase:boolean;
  itemRestricted?:boolean;
  berryBlocked?:boolean;
  heldEffectsAllowed?:boolean;
}):{trigger:false;reason:string}|{trigger:true;berryName:string;kind:'hp'|'condition'}{
  const {state,member,card,conditionPhase}=opts;
  if(opts.itemRestricted)return {trigger:false,reason:'item_restricted'};
  if(!card||card.hpCurrent<=0||opts.berryBlocked||opts.heldEffectsAllowed===false){
    return {trigger:false,reason:'blocked_or_fainted'};
  }
  const berryName=card.heldItemName??'';
  const rule=canonicalBerryRule(berryName);
  if(!rule)return {trigger:false,reason:'no_berry_rule'};
  const fx=state.combatEffects?.[member.key];
  const slugs=abilitySlugs(card.abilities);

  if(rule.hp){
    if(conditionPhase)return {trigger:false,reason:'wrong_phase'};
    if(card.hpCurrent>=Math.floor(card.hpMax/2))return {trigger:false,reason:'above_half_hp'};
    const room=computeBattleHpRoom({
      round:state.round,
      healBlockedUntil:typeof fx?.healBlockedUntil==='number'?fx.healBlockedUntil:null,
      campaignHealBlocked:Boolean(card.campaignHealBlocked),
      isMega:Boolean(card.isMega),
      hpCurrent:card.hpCurrent,
      hpMax:card.hpMax,
      lockedWounds:card.lockedWounds??0,
    });
    if(room<=0)return {trigger:false,reason:'no_hp_room'};
    const lethal=typeof fx?.lethalHp==='number'?fx.lethalHp:0;
    const sitrusBonus=statusSlug(berryName)==='baccacedro'?Math.min(1,lethal):0;
    const available=Math.min(
      3-(state.healing?.[member.key]??0),
      card.hpMax-card.hpCurrent-lethal+sitrusBonus
    );
    if(available<=0)return {trigger:false,reason:'no_heal_budget'};
    if((slugs.includes('ripen')||slugs.includes('maturazione'))&&fx?.ripenHealing===undefined){
      return {trigger:false,reason:'awaiting_ripen_choice'};
    }
    return {trigger:true,berryName,kind:'hp'};
  }

  if(!conditionPhase)return {trigger:false,reason:'wrong_phase'};
  const known=battleStatusParts(card.statusCondition).known;
  const matched=(rule.conditions??[]).some((c)=>known.has(c));
  if(!matched)return {trigger:false,reason:'no_matching_condition'};
  return {trigger:true,berryName,kind:'condition'};
}

/** Pure mirror of pokelar_item_queue_switch (item_held_events.php:305-319). */
export function planItemQueueSwitch(opts:{
  state:HeldEventState;
  holder:HeldEventMember;
  card:HeldEventCard;
  effect:{recipient:'attacker'|'holder'};
  origin?:HeldEventMember|null;
  recipientCard?:HeldEventCard|null;
  cannotSwitch?:boolean;
  replacements:Readonly<Record<string,unknown>>;
}):
  |{queued:false}
  |{
    queued:true;
    label:string;
    nextHeldTriggers:Record<string,number>;
    nextCombatEffects:Record<string,Record<string,unknown>>;
  }{
  const {state,holder,card,effect,origin,recipientCard,replacements}=opts;
  const member=effect.recipient==='attacker'?origin:holder;
  if(!member||!member.pokemonId||(effect.recipient==='attacker'&&member.team===holder.team)){
    return {queued:false};
  }
  const token=`${heldIdentity({
    heldItemId:card.heldItemId??undefined,
    heldInventoryId:card.inventoryId??undefined,
    originalHolder:card.originalHolder??undefined,
    dbId:card.dbId??undefined,
  })}:${effect.recipient}`;
  if(state.heldTriggers?.[token]===state.round||opts.cannotSwitch){
    return {queued:false};
  }
  if(!recipientCard||recipientCard.hpCurrent<=0)return {queued:false};
  if(effect.recipient==='attacker'){
    const slugs=abilitySlugs(recipientCard.abilities);
    if(
      slugs.includes('suction-cups')||
      slugs.includes('ventose')||
      slugs.includes('guard-dog')||
      slugs.includes('cane-da-guardia')||
      Boolean(state.combatEffects?.[member.key]?.commanderBlocked)
    ){
      return {queued:false};
    }
  }
  if(Object.keys(replacements).length===0)return {queued:false};
  const nextHeldTriggers={...(state.heldTriggers??{}),[token]:state.round};
  const nextCombatEffects:Record<string,Record<string,unknown>>=Object.fromEntries(
    Object.entries(state.combatEffects??{}).map(([k,v])=>[k,{...v}])
  );
  nextCombatEffects[member.key]={
    ...(nextCombatEffects[member.key]??{}),
    escapeOptions:{...replacements},
  };
  return {
    queued:true,
    label:`${card.heldItemName??'Strumento'} · scegli il sostituto`,
    nextHeldTriggers,
    nextCombatEffects,
  };
}

/** Pure mirror of pokelar_item_entry_condition (item_held_events.php:321-336). */
export function planItemEntryCondition(opts:{
  state:HeldEventState;
  member:HeldEventMember;
  card:HeldEventCard;
  flowerVeilProtected?:boolean;
}):
  |{apply:false}
  |{
    apply:true;
    condition:string;
    conditionLabel:string;
    itemName:string;
    label:string;
    nextHeldV5Activations:Record<string,Record<string,string>>;
  }{
  const {state,member,card}=opts;
  const known=battleStatusParts(card.statusCondition).known;
  const nextHeldV5Activations:Record<string,Record<string,string>>=Object.fromEntries(
    Object.entries(state.heldV5Activations??{}).map(([k,v])=>[k,{...v}])
  );
  for(const effect of card._heldEffects??[]){
    if(effect.kind!=='entryCondition'||typeof effect.condition!=='string')continue;
    const condition=effect.condition;
    const family=condition==='burn'?['burn','majorBurn','severeBurn']:['poison','toxic'];
    if(family.some((c)=>known.has(c))||opts.flowerVeilProtected)continue;
    const itemName=card.heldItemName??'Strumento';
    const label=BATTLE_CONDITIONS[condition]?.label??condition;
    const pidKey=String(member.pokemonId??'');
    nextHeldV5Activations[pidKey]={
      ...(nextHeldV5Activations[pidKey]??{}),
      entryCondition:itemName,
    };
    return {
      apply:true,
      condition,
      conditionLabel:label,
      itemName,
      label:`${itemName} · ${label}`,
      nextHeldV5Activations,
    };
  }
  return {apply:false};
}

/** Pure mirror of pokelar_item_v5_trigger (item_held_events.php:369-387). */
export function planItemV5Trigger(opts:{
  state:HeldEventState;
  member:HeldEventMember;
  card:HeldEventCard;
  kind:string;
}):
  |{triggered:false;nextHeldV5Activations:Record<string,Record<string,string>>;nextStatEffects:Record<string,TraitEffects>}
  |{
    triggered:true;
    itemName:string;
    consumeItem:true;
    statChanges:Array<{stat:string;requested:number;applied:number}>;
    nextHeldV5Activations:Record<string,Record<string,string>>;
    nextStatEffects:Record<string,TraitEffects>;
  }{
  const {state,member,card,kind}=opts;
  const pidKey=String(member.pokemonId??'');
  const nextHeldV5Activations:Record<string,Record<string,string>>=Object.fromEntries(
    Object.entries(state.heldV5Activations??{}).map(([k,v])=>[k,{...v}])
  );
  const nextStatEffects:Record<string,TraitEffects>={};
  for(const [k,stats] of Object.entries(state.statEffects??{})){
    nextStatEffects[k]=Object.fromEntries(Object.entries(stats).map(([s,d])=>[s,{...d}]));
  }
  if(!member.pokemonId||nextHeldV5Activations[pidKey]?.[kind]){
    return {triggered:false,nextHeldV5Activations,nextStatEffects};
  }
  const slugs=abilitySlugs(card.abilities);
  for(const effect of card._heldEffects??[]){
    if(effect.kind!==kind)continue;
    const itemName=card.heldItemName??'';
    if(!itemName)return {triggered:false,nextHeldV5Activations,nextStatEffects};
    const stats=Array.isArray(effect.stats)
      ?effect.stats.map(String)
      :(typeof effect.stat==='string'?[effect.stat]:[]);
    const amount=typeof effect.amount==='number'?effect.amount:0;
    const targetStats=nextStatEffects[member.key]??(nextStatEffects[member.key]={});
    const statChanges:Array<{stat:string;requested:number;applied:number}>=[];
    for(const stat of stats){
      const applied=applyTrait(targetStats,stat,amount,false,slugs);
      statChanges.push({stat,requested:amount,applied});
    }
    nextHeldV5Activations[pidKey]={
      ...(nextHeldV5Activations[pidKey]??{}),
      [kind]:itemName,
    };
    return {
      triggered:true,
      itemName,
      consumeItem:true,
      statChanges,
      nextHeldV5Activations,
      nextStatEffects,
    };
  }
  return {triggered:false,nextHeldV5Activations,nextStatEffects};
}

/** Pure mirror of pokelar_item_finish_sound_move (item_held_events.php:341-367). */
export function planFinishSoundMove(opts:{
  state:HeldEventState;
  actionId:string;
  decision?:string|null;
  cardsByPokemonId:Readonly<Record<string,HeldEventCard>>;
  itemRestrictedByKey?:Readonly<Record<string,boolean>>;
  heldEffectsAllowedByPokemonId?:Readonly<Record<string,boolean>>;
}):{
  message:string|null;
  consumeItem:boolean;
  nextHeldSoundMoves:Record<string,{key:string;identity:string}>;
  nextHeldV5Activations:Record<string,Record<string,string>>;
  nextStatEffects:Record<string,TraitEffects>;
}{
  const {state,actionId,decision,cardsByPokemonId}=opts;
  const nextHeldSoundMoves={...(state.heldSoundMoves??{})};
  const nextHeldV5Activations:Record<string,Record<string,string>>=Object.fromEntries(
    Object.entries(state.heldV5Activations??{}).map(([k,v])=>[k,{...v}])
  );
  const nextStatEffects:Record<string,TraitEffects>={};
  for(const [k,stats] of Object.entries(state.statEffects??{})){
    nextStatEffects[k]=Object.fromEntries(Object.entries(stats).map(([s,d])=>[s,{...d}]));
  }
  if(Object.hasOwn(state.pending??{},actionId)||!Object.hasOwn(nextHeldSoundMoves,actionId)){
    return {message:null,consumeItem:false,nextHeldSoundMoves,nextHeldV5Activations,nextStatEffects};
  }
  const candidate=nextHeldSoundMoves[actionId];
  delete nextHeldSoundMoves[actionId];
  if(decision==='cancel'){
    return {message:null,consumeItem:false,nextHeldSoundMoves,nextHeldV5Activations,nextStatEffects};
  }
  const member=state.participants?.[candidate.key];
  const card=member?.active&&member.pokemonId?cardsByPokemonId[String(member.pokemonId)]:undefined;
  const cardIdentity=card
    ?heldIdentity({
      heldItemId:card.heldItemId??undefined,
      heldInventoryId:card.inventoryId??undefined,
      originalHolder:card.originalHolder??undefined,
      dbId:card.dbId??undefined,
    })
    :'';
  if(
    !member||
    !card||
    card.hpCurrent<=0||
    cardIdentity!==candidate.identity||
    opts.itemRestrictedByKey?.[member.key]||
    opts.heldEffectsAllowedByPokemonId?.[String(member.pokemonId??'')]===false
  ){
    return {message:null,consumeItem:false,nextHeldSoundMoves,nextHeldV5Activations,nextStatEffects};
  }
  const triggered=planItemV5Trigger({
    state:{...state,heldV5Activations:nextHeldV5Activations,statEffects:nextStatEffects},
    member,
    card,
    kind:'afterSoundMoveStat',
  });
  if(!triggered.triggered){
    return {message:null,consumeItem:false,nextHeldSoundMoves,nextHeldV5Activations,nextStatEffects};
  }
  return {
    message:`${triggered.itemName} · Speciale aumenta`,
    consumeItem:true,
    nextHeldSoundMoves,
    nextHeldV5Activations:triggered.nextHeldV5Activations,
    nextStatEffects:triggered.nextStatEffects,
  };
}
