/**
 * Pure TypeScript port of berry & held-item ability planners from
 * public/api/battle_held_abilities.php:
 * - pokelar_battle_held_hit (lines 29-48)
 * - pokelar_battle_held_activation_reason (lines 60-85)
 * - pokelar_battle_use_held_berry (lines 102-143)
 * - pokelar_battle_berry_move_abilities (lines 198-232)
 * - pokelar_battle_eat_berry (lines 234-269)
 * - pokelar_battle_apply_berry (lines 271-286)
 * - pokelar_battle_harvest (lines 288-302)
 * - pokelar_battle_symbiosis (lines 318-357)
 * - pokelar_battle_transfer_symbiosis (lines 359-365)
 * - pokelar_battle_gluttony_options (lines 367-385)
 * - pokelar_battle_add_gluttony_berry (lines 387-395)
 *
 * Reuses canonicalBerryRule, abilitySlugs, isBerryBlockedByOpponent,
 * isHeldBlockedByAbility (battle-held.ts), heldItemFromCard / HeldItemRef
 * (battle-held-unit-split.ts), battleIsClosePhysical (battle-protection.ts),
 * battleStatusParts / battleStatusLabel (battle-status.ts), and
 * statusSlug (battle-rules.ts).
 *
 * Zero D1/PDO/R2/network/filesystem/RNG/clock access. Never mutates inputs.
 */

import {
  abilitySlugs,
  canonicalBerryRule,
  isBerryBlockedByOpponent,
  isHeldBlockedByAbility,
  type BerryRule,
} from './battle-held.ts';
import {heldItemFromCard,type HeldItemRef} from './battle-held-unit-split.ts';
import {battleIsClosePhysical} from './battle-protection.ts';
import {battleStatusLabel,battleStatusParts} from './battle-status.ts';
import {statusSlug} from './battle-rules.ts';
import type {HeldMoveRef,HeldMoveRules} from './battle-held-passives.ts';

export type BerryAbility=string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean};

export type BerryMember={
  key:string;
  name:string;
  team:string;
  pokemonId?:number|null;
  trainerId?:number|null;
  active?:boolean;
};

export type BerryCard={
  dbId?:number|null;
  hpCurrent:number;
  hpMax:number;
  statusCondition?:string|null;
  heldItemName?:string|null;
  heldItemId?:number|null;
  heldInventoryId?:number|null;
  inventoryOwner?:number|null;
  trainerId?:number|null;
  originalHolder?:number|null;
  abilities?:readonly BerryAbility[];
};

export type BerryCombatEffects={
  gluttonyLocked?:boolean;
  gluttonyBerries?:Record<string,HeldItemRef>;
  harvestedBerries?:HeldItemRef[];
  ripenHealing?:number;
  cudChew?:Array<{name:string;rule:BerryRule;healing:number}>;
  lethalHp?:number;
  heldItemObserved?:boolean;
  magicianChoices?:Record<string,string>;
  symbiosisOptions?:Record<string,string>;
  [key:string]:unknown;
};

export type BerryPlannerState={
  participants?:Readonly<Record<string,BerryMember>>;
  combatEffects?:Readonly<Record<string,BerryCombatEffects>>;
  healing?:Readonly<Record<string,number>>;
  heldOverrides?:Readonly<Record<string,HeldItemRef|Record<string,never>>>;
  usedBerries?:Readonly<Record<string,{name:string;rule:BerryRule}>>;
  itemRestriction?:boolean;
  darkAuraActive?:boolean;
};

function cloneCombatEffects(
  raw:BerryPlannerState['combatEffects']
):Record<string,BerryCombatEffects>{
  const out:Record<string,BerryCombatEffects>={};
  for(const [k,v] of Object.entries(raw??{})){
    out[k]={
      ...v,
      ...(v.gluttonyBerries?{gluttonyBerries:{...v.gluttonyBerries}}:{}),
      ...(v.harvestedBerries?{harvestedBerries:[...v.harvestedBerries]}:{}),
      ...(v.cudChew?{cudChew:[...v.cudChew]}:{}),
      ...(v.magicianChoices?{magicianChoices:{...v.magicianChoices}}:{}),
      ...(v.symbiosisOptions?{symbiosisOptions:{...v.symbiosisOptions}}:{}),
    };
  }
  return out;
}

function hasAnySlug(abilities:readonly BerryAbility[]|undefined,...targets:string[]):boolean{
  const slugs=abilitySlugs(abilities);
  return targets.some((t)=>slugs.includes(t));
}

function isBlockedByOpponentAbilities(
  opponentAbilities:readonly (readonly string[])[]|undefined,
  userTeam:string
):boolean{
  if(!opponentAbilities||opponentAbilities.length===0)return false;
  const map:Record<string,{active:boolean;team:string;abilities?:string[]}>={};
  opponentAbilities.forEach((abilities,i)=>{
    map[String(i)]={active:true,team:userTeam==='__opp__'?'__other__':'__opp__',abilities:[...abilities]};
  });
  return isBerryBlockedByOpponent(map,{team:userTeam});
}

function isSameBerryRule(a:BerryRule|null,b:BerryRule|null):boolean{
  if(!a||!b)return false;
  if((a.hp??0)!==(b.hp??0))return false;
  const ca=[...(a.conditions??[])].sort();
  const cb=[...(b.conditions??[])].sort();
  return ca.length===cb.length&&ca.every((v,i)=>v===cb[i]);
}

/** Pure mirror of pokelar_battle_held_hit (battle_held_abilities.php:29-48). */
export function planHeldHit(opts:{
  state:BerryPlannerState;
  source:BerryMember;
  victim:BerryMember;
  attacker:BerryCard;
  target:BerryCard;
  move:HeldMoveRef;
  rules:HeldMoveRules;
  isMegaEquipment?:boolean;
}):{
  message:string|null;
  transferred:boolean;
  nextHeldOverrides:Record<string,HeldItemRef|Record<string,never>>;
  nextCombatEffects:Record<string,BerryCombatEffects>;
}{
  const {state,source,victim,attacker,target,move,rules}=opts;
  const nextHeldOverrides:Record<string,HeldItemRef|Record<string,never>>={...(state.heldOverrides??{})};
  const nextCombatEffects=cloneCombatEffects(state.combatEffects);

  if(state.itemRestriction)return {message:null,transferred:false,nextHeldOverrides,nextCombatEffects};
  const item=heldItemFromCard(target);
  if(
    !item||
    hasAnySlug(target.abilities,'sticky-hold','antifurto')||
    opts.isMegaEquipment
  ){
    return {message:null,transferred:false,nextHeldOverrides,nextCombatEffects};
  }
  const magician=hasAnySlug(attacker.abilities,'magician','prestigiatore');
  const pickpocket=hasAnySlug(attacker.abilities,'pickpocket','arraffalesto')&&
    battleIsClosePhysical(move,rules,{abilities:abilitySlugs(attacker.abilities)});
  if(!magician&&!pickpocket){
    return {message:null,transferred:false,nextHeldOverrides,nextCombatEffects};
  }
  const own=heldItemFromCard(attacker);
  if(own){
    if(magician){
      nextCombatEffects[source.key]={
        ...(nextCombatEffects[source.key]??{}),
        magicianChoices:{
          ...(nextCombatEffects[source.key]?.magicianChoices??{}),
          [victim.key]:victim.name,
        },
      };
    }
    return {message:null,transferred:false,nextHeldOverrides,nextCombatEffects};
  }
  if(attacker.dbId!==undefined&&attacker.dbId!==null){
    nextHeldOverrides[String(attacker.dbId)]=item;
  }
  if(target.dbId!==undefined&&target.dbId!==null){
    nextHeldOverrides[String(target.dbId)]={};
  }
  return {
    message:`${magician?'Prestigiatore':'Arraffalesto'} · ${item.heldItemName??''}`,
    transferred:true,
    nextHeldOverrides,
    nextCombatEffects,
  };
}

/** Pure mirror of pokelar_battle_held_activation_reason (battle_held_abilities.php:60-85). */
export function planHeldActivationReason(opts:{
  state:BerryPlannerState;
  member:BerryMember;
  card:BerryCard;
  opponentAbilities?:readonly (readonly string[])[];
  itemRestricted?:boolean;
  heldEffectsAllowed?:boolean;
  extraBerry?:number|null;
  extraBerryAvailable?:boolean;
  isMegaEquipment?:boolean;
}):string|null{
  const {state,member,card,extraBerry=null}=opts;
  if(!member.active||card.hpCurrent<=0){
    return 'Il Pokémon deve essere in campo e cosciente.';
  }
  if(opts.itemRestricted||state.itemRestriction){
    return 'Un effetto di lotta impedisce l’uso degli strumenti.';
  }
  const allowed=opts.heldEffectsAllowed??!isHeldBlockedByAbility(abilitySlugs(card.abilities));
  if(!allowed){
    return 'Impaccio impedisce l’uso dello strumento tenuto.';
  }
  if(extraBerry!==null&&!hasAnySlug(card.abilities,'gluttony','voracita')){
    return 'Voracità non è attiva.';
  }
  const item=extraBerry===null
    ?heldItemFromCard(card)
    :(state.combatEffects?.[member.key]?.gluttonyBerries?.[String(extraBerry)]??null);
  if(!item)return 'Nessuno strumento da attivare.';
  if(extraBerry!==null&&opts.extraBerryAvailable===false){
    return 'La Bacca non è più disponibile.';
  }
  if(opts.isMegaEquipment){
    return 'L’equipaggiamento Mega ha un comando dedicato.';
  }
  const rule=canonicalBerryRule(item.heldItemName);
  if(!rule){
    return 'Per questo strumento non è prevista un’attivazione manuale.';
  }
  if(isBlockedByOpponentAbilities(opts.opponentAbilities,member.team)){
    return 'Agitazione impedisce di consumare la Bacca.';
  }
  if(
    rule.hp!==undefined&&
    rule.hp>0&&
    hasAnySlug(card.abilities,'ripen','maturazione')&&
    (state.combatEffects?.[member.key]?.ripenHealing??0)<rule.hp
  ){
    return 'Il Master deve indicare la cura della Bacca con Maturazione.';
  }
  return null;
}

/** Pure mirror of pokelar_battle_apply_berry (battle_held_abilities.php:271-286). */
export function planApplyBerry(opts:{
  state:BerryPlannerState;
  participant:BerryMember;
  pokemon:BerryCard;
  rule:BerryRule;
  healing:number;
  name?:string;
}):{
  removedConditions:string[];
  nextStatusCondition:string;
  hpDelta:number;
  nextHealing:Record<string,number>;
}{
  const {state,participant,pokemon,rule,name=''}=opts;
  const key=participant.key;
  const {known}=battleStatusParts(pokemon.statusCondition);
  const removedConditions:string[]=[];
  const removeSet=new Set<string>();
  for(const c of rule.conditions??[]){
    if(known.has(c)){
      removedConditions.push(c);
      removeSet.add(c);
    }
  }
  const remaining=[...known].filter((k)=>!removeSet.has(k));
  const nextStatusCondition=removedConditions.length>0
    ?battleStatusLabel(remaining,pokemon.statusCondition)
    :(pokemon.statusCondition??'Sano');

  const missing=Math.max(0,pokemon.hpMax-pokemon.hpCurrent);
  const lethal=Math.min(missing,state.combatEffects?.[key]?.lethalHp??0);
  const baccacedroBonus=statusSlug(name)==='baccacedro'?Math.min(1,lethal):0;
  const cappedHealing=Math.min(opts.healing,missing-lethal+baccacedroBonus);
  const nextHealing:Record<string,number>={...(state.healing??{})};
  if(cappedHealing<=0){
    return {removedConditions,nextStatusCondition,hpDelta:0,nextHealing};
  }
  const hpDelta=Math.min(missing,cappedHealing,Math.max(0,3-(nextHealing[key]??0)));
  if(hpDelta>0){
    nextHealing[key]=(nextHealing[key]??0)+hpDelta;
  }
  return {removedConditions,nextStatusCondition,hpDelta,nextHealing};
}

/** Pure mirror of pokelar_battle_eat_berry (battle_held_abilities.php:234-269). */
export function planEatBerry(opts:{
  state:BerryPlannerState;
  participant:BerryMember;
  pokemon:BerryCard;
  name:string;
  rule:BerryRule;
  healing:number;
  originalHealing:number;
  record?:boolean;
  consumed?:boolean;
}):{
  usedItem:string;
  healing:number;
  removedConditions:string[];
  nextStatusCondition:string;
  nextHealing:Record<string,number>;
  nextUsedBerries:Record<string,{name:string;rule:BerryRule}>;
  nextCombatEffects:Record<string,BerryCombatEffects>;
}{
  const {state,participant,pokemon,name,rule,originalHealing}=opts;
  const record=opts.record??true;
  const key=participant.key;
  const nextUsedBerries={...(state.usedBerries??{}),[statusSlug(name)]:{name,rule}};
  const nextCombatEffects=cloneCombatEffects(state.combatEffects);
  if(record&&hasAnySlug(pokemon.abilities,'cud-chew','ruminante')){
    const prior=nextCombatEffects[key]?.cudChew??[];
    nextCombatEffects[key]={
      ...(nextCombatEffects[key]??{}),
      cudChew:[...prior,{name,rule,healing:opts.healing}],
    };
  }
  const totalHealing=originalHealing===0&&hasAnySlug(pokemon.abilities,'cheek-pouch','guancegonfie')
    ?opts.healing+2
    :opts.healing;
  const applied=planApplyBerry({
    state,
    participant,
    pokemon,
    rule,
    healing:totalHealing,
    name,
  });
  return {
    usedItem:name,
    healing:applied.hpDelta,
    removedConditions:applied.removedConditions,
    nextStatusCondition:applied.nextStatusCondition,
    nextHealing:applied.nextHealing,
    nextUsedBerries,
    nextCombatEffects,
  };
}

/** Pure mirror of pokelar_battle_use_held_berry (battle_held_abilities.php:102-143). */
export function planUseHeldBerry(opts:{
  state:BerryPlannerState;
  participant:BerryMember;
  pokemon:BerryCard;
  extraBerry?:number|null;
  opponentAbilities?:readonly (readonly string[])[];
}):
  |{status:'error';reason:string}
  |{
    status:'used';
    usedItem:string;
    consumedItem:HeldItemRef;
    healing:number;
    removedConditions:string[];
    nextStatusCondition:string;
    nextHealing:Record<string,number>;
    nextUsedBerries:Record<string,{name:string;rule:BerryRule}>;
    nextHeldOverrides:Record<string,HeldItemRef|Record<string,never>>;
    nextCombatEffects:Record<string,BerryCombatEffects>;
  }{
  const {state,participant,pokemon,extraBerry=null}=opts;
  const key=participant.key;
  if(extraBerry!==null&&!hasAnySlug(pokemon.abilities,'gluttony','voracita')){
    return {status:'error',reason:'Voracità non è attiva.'};
  }
  const item=extraBerry===null
    ?heldItemFromCard(pokemon)
    :(state.combatEffects?.[key]?.gluttonyBerries?.[String(extraBerry)]??null);
  const name=item?.heldItemName??null;
  const rule=canonicalBerryRule(name);
  if(!item||!name||!rule){
    return {status:'error',reason:'Il Pokémon non tiene una Bacca con un effetto registrato.'};
  }
  if(isBlockedByOpponentAbilities(opts.opponentAbilities,participant.team)){
    return {status:'error',reason:'Agitazione impedisce di consumare la Bacca tenuta.'};
  }
  if(hasAnySlug(pokemon.abilities,'klutz','impaccio')){
    return {status:'error',reason:'Impaccio impedisce l’uso della Bacca tenuta.'};
  }
  const nextCombatEffects=cloneCombatEffects(state.combatEffects);
  nextCombatEffects[key]={...(nextCombatEffects[key]??{}),gluttonyLocked:true};
  const originalHealing=rule.hp??0;
  let healing=originalHealing;
  if(healing>0&&hasAnySlug(pokemon.abilities,'ripen','maturazione')){
    const ripen=nextCombatEffects[key]?.ripenHealing;
    if(ripen===undefined||ripen<healing){
      return {status:'error',reason:'Il Master deve indicare la cura della Bacca con Maturazione.'};
    }
    healing=ripen;
    delete nextCombatEffects[key].ripenHealing;
  }
  const nextHeldOverrides:Record<string,HeldItemRef|Record<string,never>>={...(state.heldOverrides??{})};
  if(extraBerry!==null){
    const copy={...(nextCombatEffects[key]?.gluttonyBerries??{})};
    delete copy[String(extraBerry)];
    nextCombatEffects[key].gluttonyBerries=copy;
  }else if(pokemon.dbId!==undefined&&pokemon.dbId!==null){
    nextHeldOverrides[String(pokemon.dbId)]={};
  }
  if(hasAnySlug(pokemon.abilities,'harvest','coglibacche')){
    nextCombatEffects[key].harvestedBerries=[...(nextCombatEffects[key].harvestedBerries??[]),item];
  }
  const eaten=planEatBerry({
    state:{...state,combatEffects:nextCombatEffects},
    participant,
    pokemon,
    name,
    rule,
    healing,
    originalHealing,
    record:true,
    consumed:true,
  });
  return {
    status:'used',
    usedItem:eaten.usedItem,
    consumedItem:item,
    healing:eaten.healing,
    removedConditions:eaten.removedConditions,
    nextStatusCondition:eaten.nextStatusCondition,
    nextHealing:eaten.nextHealing,
    nextUsedBerries:eaten.nextUsedBerries,
    nextHeldOverrides,
    nextCombatEffects:eaten.nextCombatEffects,
  };
}

/** Pure mirror of pokelar_battle_berry_move_abilities (battle_held_abilities.php:198-232). */
export function planBerryMoveAbilities(opts:{
  state:BerryPlannerState;
  source:BerryMember;
  victim:BerryMember;
  sourceCard:BerryCard;
  victimCard:BerryCard;
  moveSlug:string;
}):
  |{status:'noop'}
  |{status:'error';reason:string}
  |{
    status:'consumed';
    usedItem:string;
    holderKey:string;
    healing:number;
    nextHeldOverrides:Record<string,HeldItemRef|Record<string,never>>;
    nextCombatEffects:Record<string,BerryCombatEffects>;
    nextUsedBerries:Record<string,{name:string;rule:BerryRule}>;
    nextHealing:Record<string,number>;
    nextStatusCondition:string|null;
  }{
  const {state,source,victim,sourceCard,victimCard,moveSlug}=opts;
  if(!['natural-gift','fling','bug-bite','pluck'].includes(moveSlug)||source.key===victim.key){
    return {status:'noop'};
  }
  const nextHeldOverrides:Record<string,HeldItemRef|Record<string,never>>={...(state.heldOverrides??{})};
  const nextCombatEffects=cloneCombatEffects(state.combatEffects);

  if(moveSlug==='natural-gift'){
    const item=heldItemFromCard(sourceCard);
    if(
      item&&
      hasAnySlug(sourceCard.abilities,'ripen','maturazione')&&
      canonicalBerryRule(item.heldItemName)&&
      !hasAnySlug(sourceCard.abilities,'sticky-hold','antifurto')
    ){
      if(sourceCard.dbId!==undefined&&sourceCard.dbId!==null){
        nextHeldOverrides[String(sourceCard.dbId)]={};
      }
      if(hasAnySlug(sourceCard.abilities,'harvest','coglibacche')){
        nextCombatEffects[source.key]={
          ...(nextCombatEffects[source.key]??{}),
          harvestedBerries:[...(nextCombatEffects[source.key]?.harvestedBerries??[]),item],
        };
      }
      return {
        status:'consumed',
        usedItem:item.heldItemName??'',
        holderKey:source.key,
        healing:0,
        nextHeldOverrides,
        nextCombatEffects,
        nextUsedBerries:{...(state.usedBerries??{})},
        nextHealing:{...(state.healing??{})},
        nextStatusCondition:null,
      };
    }
    return {status:'noop'};
  }

  const fling=moveSlug==='fling';
  const holderMember=fling?source:victim;
  const holderCard=fling?sourceCard:victimCard;
  const recipientMember=fling?victim:source;
  const recipientCard=fling?victimCard:sourceCard;
  if(recipientCard.hpCurrent<=0)return {status:'noop'};
  const allowed=fling
    ?['cud-chew','ruminante']
    :['cud-chew','ruminante','cheek-pouch','guancegonfie','ripen','maturazione'];
  if(!hasAnySlug(recipientCard.abilities,...allowed))return {status:'noop'};
  if(hasAnySlug(holderCard.abilities,'sticky-hold','antifurto'))return {status:'noop'};
  const item=heldItemFromCard(holderCard);
  const name=item?.heldItemName??null;
  const rule=canonicalBerryRule(name);
  if(!item||!name||!rule)return {status:'noop'};
  const baseHp=rule.hp??0;
  let healing=baseHp;
  if(baseHp>0&&hasAnySlug(recipientCard.abilities,'ripen','maturazione')){
    const ripen=nextCombatEffects[recipientMember.key]?.ripenHealing??0;
    if(ripen<baseHp){
      return {status:'error',reason:'Indica la cura stabilita per la Bacca con Maturazione.'};
    }
    healing=ripen;
    delete nextCombatEffects[recipientMember.key].ripenHealing;
  }
  if(holderCard.dbId!==undefined&&holderCard.dbId!==null){
    nextHeldOverrides[String(holderCard.dbId)]={};
  }
  if(hasAnySlug(holderCard.abilities,'harvest','coglibacche')){
    nextCombatEffects[holderMember.key]={
      ...(nextCombatEffects[holderMember.key]??{}),
      harvestedBerries:[...(nextCombatEffects[holderMember.key]?.harvestedBerries??[]),item],
    };
  }
  const eaten=planEatBerry({
    state:{...state,combatEffects:nextCombatEffects},
    participant:recipientMember,
    pokemon:recipientCard,
    name,
    rule,
    healing,
    originalHealing:baseHp,
  });
  return {
    status:'consumed',
    usedItem:eaten.usedItem,
    holderKey:holderMember.key,
    healing:eaten.healing,
    nextHeldOverrides,
    nextCombatEffects:eaten.nextCombatEffects,
    nextUsedBerries:eaten.nextUsedBerries,
    nextHealing:eaten.nextHealing,
    nextStatusCondition:eaten.nextStatusCondition,
  };
}

/** Pure mirror of pokelar_battle_harvest (battle_held_abilities.php:288-302). */
export function planHarvestRound(state:BerryPlannerState):Array<{
  key:string;
  item:HeldItemRef;
  restoreInventory:boolean;
}>{
  const restores:Array<{key:string;item:HeldItemRef;restoreInventory:boolean}>=[];
  for(const key of Object.keys(state.participants??{})){
    for(const item of state.combatEffects?.[key]?.harvestedBerries??[]){
      restores.push({
        key,
        item,
        restoreInventory:Boolean(item.heldInventoryId&&item.inventoryOwner),
      });
    }
  }
  return restores;
}

/** Pure mirror of pokelar_battle_symbiosis & transfer (battle_held_abilities.php:318-365). */
export function planSymbiosisRound(opts:{
  state:BerryPlannerState;
  cardsByPokemonId:Readonly<Record<string,BerryCard>>;
  megaEquipmentByPokemonId?:Readonly<Record<string,boolean>>;
}):{
  messages:string[];
  nextHeldOverrides:Record<string,HeldItemRef|Record<string,never>>;
  nextCombatEffects:Record<string,BerryCombatEffects>;
}{
  const {state,cardsByPokemonId}=opts;
  const nextHeldOverrides:Record<string,HeldItemRef|Record<string,never>>={...(state.heldOverrides??{})};
  const nextCombatEffects=cloneCombatEffects(state.combatEffects);
  const messages:string[]=[];
  if(state.itemRestriction||state.darkAuraActive){
    return {messages,nextHeldOverrides,nextCombatEffects};
  }
  for(const [key,giver] of Object.entries(state.participants??{})){
    if(!giver.pokemonId)continue;
    const card=cardsByPokemonId[String(giver.pokemonId)];
    if(!card||!hasAnySlug(card.abilities,'symbiosis','simbiosi'))continue;
    const item=heldItemFromCard(card);
    if(
      !item||
      hasAnySlug(card.abilities,'sticky-hold','antifurto')||
      opts.megaEquipmentByPokemonId?.[String(giver.pokemonId)]
    ){
      continue;
    }
    const options:Record<string,string>={};
    for(const [allyKey,ally] of Object.entries(state.participants??{})){
      if(
        allyKey===key||
        ally.team!==giver.team||
        !ally.active||
        !ally.pokemonId||
        !state.combatEffects?.[allyKey]?.heldItemObserved
      ){
        continue;
      }
      const recipient=cardsByPokemonId[String(ally.pokemonId)];
      if(!recipient||recipient.hpCurrent<=0||heldItemFromCard(recipient))continue;
      options[allyKey]=ally.name;
    }
    const keys=Object.keys(options);
    if(keys.length===1){
      const allyKey=keys[0];
      const recipient=state.participants?.[allyKey];
      if(recipient?.pokemonId){
        nextHeldOverrides[String(giver.pokemonId)]={};
        nextHeldOverrides[String(recipient.pokemonId)]=item;
        if(nextCombatEffects[key])delete nextCombatEffects[key].symbiosisOptions;
        messages.push(`${giver.name} · Simbiosi · ${options[allyKey]}`);
      }
    }else if(keys.length>1){
      nextCombatEffects[key]={...(nextCombatEffects[key]??{}),symbiosisOptions:options};
    }
  }
  return {messages,nextHeldOverrides,nextCombatEffects};
}

export type GluttonyInventoryRow={
  id:number;
  item_id?:number|null;
  item_name:string;
  quantity:number;
  reserved?:number;
};

/** Pure mirror of pokelar_battle_gluttony_options (battle_held_abilities.php:367-385). */
export function planGluttonyOptions(opts:{
  state:BerryPlannerState;
  participant:BerryMember;
  pokemon:BerryCard;
  inventory:readonly GluttonyInventoryRow[];
}):Record<string,GluttonyInventoryRow>{
  const {state,participant,pokemon,inventory}=opts;
  if(!participant.trainerId||!hasAnySlug(pokemon.abilities,'gluttony','voracita'))return {};
  const existing=Object.values(state.combatEffects?.[participant.key]?.gluttonyBerries??{});
  const primary=heldItemFromCard(pokemon);
  if(existing.length+(primary?1:0)>=3)return {};
  if(primary&&!canonicalBerryRule(primary.heldItemName))return {};
  const usedRules:BerryRule[]=[];
  for(const item of existing){
    const r=canonicalBerryRule(item.heldItemName);
    if(r)usedRules.push(r);
  }
  if(primary){
    const r=canonicalBerryRule(primary.heldItemName);
    if(r)usedRules.push(r);
  }
  const options:Record<string,GluttonyInventoryRow>={};
  for(const row of inventory){
    if(row.quantity<=(row.reserved??0))continue;
    const rule=canonicalBerryRule(row.item_name);
    if(!rule||usedRules.some((u)=>isSameBerryRule(u,rule)))continue;
    options[String(row.id)]=row;
  }
  return options;
}

/** Pure mirror of pokelar_battle_add_gluttony_berry (battle_held_abilities.php:387-395). */
export function planAddGluttonyBerry(opts:{
  state:BerryPlannerState;
  participant:BerryMember;
  pokemon:BerryCard;
  inventory:readonly GluttonyInventoryRow[];
  choice:string;
}):
  |{status:'error';reason:string}
  |{status:'added';nextCombatEffects:Record<string,BerryCombatEffects>}{
  const options=planGluttonyOptions(opts);
  const item=options[opts.choice];
  if(!item){
    return {status:'error',reason:'La Bacca non è disponibile o il suo effetto è già presente.'};
  }
  const nextCombatEffects=cloneCombatEffects(opts.state.combatEffects);
  const key=opts.participant.key;
  nextCombatEffects[key]={
    ...(nextCombatEffects[key]??{}),
    gluttonyBerries:{
      ...(nextCombatEffects[key]?.gluttonyBerries??{}),
      [opts.choice]:{
        heldInventoryId:item.id,
        heldItemId:item.item_id??null,
        heldItemName:item.item_name,
        inventoryOwner:opts.participant.trainerId??null,
        originalHolder:opts.pokemon.dbId??null,
      },
    },
  };
  return {status:'added',nextCombatEffects};
}
