/**
 * Pure TypeScript port of held-item move state planners from
 * public/api/battle_move_items.php:
 * - pokelar_battle_displace_item (lines 42-74)
 * - pokelar_battle_item_move_hit (lines 76-102)
 * - pokelar_battle_recover_field_item (lines 176-237)
 * - pokelar_battle_berry_move_hit (lines 239-280)
 *
 * Reuses heldItemIdentity, isBerryItem, isItemMoveProtected
 * (battle-move-items.ts), battleMechanics (battle-protection.ts),
 * heldItemFromCard / HeldItemRef (battle-held-unit-split.ts),
 * canonicalBerryRule, abilitySlugs, isHeldBlockedByAbility (battle-held.ts),
 * planEatBerry (battle-held-berries-planner.ts), and applyTrait
 * (battle-added-effects.ts).
 *
 * Zero D1/PDO/R2/network/filesystem/RNG/clock access. Never mutates inputs.
 */

import {
  heldItemIdentity,
  isBerryItem,
  isItemMoveProtected,
} from './battle-move-items.ts';
import {battleMechanics,type ProtectionMoveRules} from './battle-protection.ts';
import {heldItemFromCard,type HeldItemRef} from './battle-held-unit-split.ts';
import {
  abilitySlugs,
  canonicalBerryRule,
  isHeldBlockedByAbility,
  type BerryRule,
} from './battle-held.ts';
import {planEatBerry,type BerryCombatEffects,type BerryPlannerState} from './battle-held-berries-planner.ts';
import {applyTrait,type TraitEffects} from './battle-added-effects.ts';

export type MoveItemMember={
  key:string;
  name:string;
  team:string;
  pokemonId?:number|null;
  trainerId?:number|null;
  active?:boolean;
};

export type MoveItemCard={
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
  abilities?:readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[];
  categories?:readonly string[];
  isMegaEquipment?:boolean;
};

export type DisplacedHeldRecord={
  item:HeldItemRef;
  holder:number|null;
  team:string;
  disposition:'field'|'destroyed'|'lost'|'recovered';
  inventory?:Record<string,unknown>;
  unit?:Record<string,unknown>|null;
};

export type MoveItemState={
  heldOverrides?:Readonly<Record<string,HeldItemRef|Record<string,never>>>;
  displacedHeld?:Readonly<Record<string,DisplacedHeldRecord>>;
  combatEffects?:Readonly<Record<string,BerryCombatEffects>>;
  healing?:Readonly<Record<string,number>>;
  usedBerries?:Readonly<Record<string,{name:string;rule:BerryRule}>>;
  statEffects?:Readonly<Record<string,TraitEffects>>;
  itemRestriction?:boolean;
};

function cloneDisplaced(raw:MoveItemState['displacedHeld']):Record<string,DisplacedHeldRecord>{
  const out:Record<string,DisplacedHeldRecord>={};
  for(const [k,v] of Object.entries(raw??{})){
    out[k]={...v,item:{...v.item}};
  }
  return out;
}

/** Pure mirror of pokelar_battle_displace_item (battle_move_items.php:42-74). */
export function planDisplaceItem(opts:{
  state:MoveItemState;
  holder:MoveItemMember;
  item:HeldItemRef;
  disposition:'field'|'destroyed'|'lost';
  event:string;
  isMegaEquipment?:boolean;
  inventorySnapshot?:{inventory:Record<string,unknown>;unit?:Record<string,unknown>|null}|null;
}):
  |{status:'error';reason:string}
  |{
    status:'displaced';
    clearOriginalHolderSql:boolean;
    transferInventoryToNull:boolean;
    nextHeldOverrides:Record<string,HeldItemRef|Record<string,never>>;
    nextDisplacedHeld:Record<string,DisplacedHeldRecord>;
  }{
  const {state,holder,item,disposition,event}=opts;
  if(opts.isMegaEquipment){
    return {status:'error',reason:'L’equipaggiamento Mega non può lasciare il portatore.'};
  }
  if(state.displacedHeld&&Object.hasOwn(state.displacedHeld,event)){
    return {status:'error',reason:'Registro strumento non valido.'};
  }
  const nextHeldOverrides:Record<string,HeldItemRef|Record<string,never>>={...(state.heldOverrides??{})};
  if(holder.pokemonId!==undefined&&holder.pokemonId!==null){
    nextHeldOverrides[String(holder.pokemonId)]={};
  }
  const nextDisplacedHeld=cloneDisplaced(state.displacedHeld);
  nextDisplacedHeld[event]={
    item:{...item},
    holder:holder.pokemonId??null,
    team:holder.team,
    disposition,
    ...(opts.inventorySnapshot?{
      inventory:{...opts.inventorySnapshot.inventory},
      unit:opts.inventorySnapshot.unit?{...opts.inventorySnapshot.unit}:null,
    }:{}),
  };
  return {
    status:'displaced',
    clearOriginalHolderSql:true,
    transferInventoryToNull:disposition==='destroyed'||disposition==='field',
    nextHeldOverrides,
    nextDisplacedHeld,
  };
}

/** Pure mirror of pokelar_battle_item_move_hit (battle_move_items.php:76-102). */
export function planItemMoveHit(opts:{
  state:MoveItemState;
  pendingId:string;
  rules:ProtectionMoveRules&{name_it?:string};
  source:MoveItemMember;
  victim:MoveItemMember;
  attacker:MoveItemCard;
  target:MoveItemCard;
  lostItemOnField?:boolean;
  breaker?:boolean;
}):
  |{status:'noop'}
  |{status:'error';reason:string}
  |{
    status:'transferred';
    message:string;
    nextHeldOverrides:Record<string,HeldItemRef|Record<string,never>>;
  }
  |{
    status:'displaced';
    message:string;
    disposition:'field'|'destroyed'|'lost';
    nextHeldOverrides:Record<string,HeldItemRef|Record<string,never>>;
    nextDisplacedHeld:Record<string,DisplacedHeldRecord>;
  }{
  const {state,pendingId,rules,source,victim,attacker,target}=opts;
  const breaker=opts.breaker??false;
  const transfer=battleMechanics(rules,'heldTransfer')[0]??null;
  const loss=battleMechanics(rules,'heldLoss')[0]??null;
  if(!transfer&&!loss)return {status:'noop'};
  const own=heldItemFromCard(attacker);
  const other=heldItemFromCard(target);
  const nextHeldOverrides:Record<string,HeldItemRef|Record<string,never>>={...(state.heldOverrides??{})};

  if(transfer){
    if(source.pokemonId===victim.pokemonId)return {status:'noop'};
    const mode=String(transfer.mode??'swap');
    if((mode==='steal'&&(own||!other))||(mode==='give'&&(!own||other))||(!own&&!other)){
      return {status:'noop'};
    }
    const ownProtected=own&&isItemMoveProtected({
      card:{abilities:abilitySlugs(attacker.abilities)},
      item:own,
      isMegaEquipment:attacker.isMegaEquipment,
      categories:attacker.categories,
      breaker:false,
    });
    const otherProtected=other&&isItemMoveProtected({
      card:{abilities:abilitySlugs(target.abilities)},
      item:other,
      isMegaEquipment:target.isMegaEquipment,
      categories:target.categories,
      breaker,
    });
    if(ownProtected||otherProtected)return {status:'noop'};
    if(source.pokemonId!==undefined&&source.pokemonId!==null){
      nextHeldOverrides[String(source.pokemonId)]=other??{};
    }
    if(victim.pokemonId!==undefined&&victim.pokemonId!==null){
      nextHeldOverrides[String(victim.pokemonId)]=own??{};
    }
    return {
      status:'transferred',
      message:`${rules.name_it??'Mossa'} · strumenti tenuti trasferiti`,
      nextHeldOverrides,
    };
  }

  if(!other)return {status:'noop'};
  const protectedOther=isItemMoveProtected({
    card:{abilities:abilitySlugs(target.abilities)},
    item:other,
    isMegaEquipment:target.isMegaEquipment,
    categories:target.categories,
    breaker,
  });
  if(protectedOther)return {status:'noop'};
  let disposition=(String(loss?.disposition??'lost')) as 'field'|'destroyed'|'lost';
  if(disposition==='lost'&&opts.lostItemOnField===true){
    disposition='field';
  }
  const displaced=planDisplaceItem({
    state,
    holder:victim,
    item:other,
    disposition,
    event:`${pendingId}:${victim.key}`,
    isMegaEquipment:target.isMegaEquipment,
  });
  if(displaced.status==='error')return displaced;
  const suffix=disposition==='destroyed'
    ?' · distrutto'
    :(disposition==='field'?' · recuperabile sul campo':' · perso, unità conservata');
  return {
    status:'displaced',
    message:`${other.heldItemName??''}${suffix}`,
    disposition,
    nextHeldOverrides:displaced.nextHeldOverrides,
    nextDisplacedHeld:displaced.nextDisplacedHeld,
  };
}

/** Pure mirror of pokelar_battle_recover_field_item (battle_move_items.php:176-237). */
export function planRecoverFieldItem(opts:{
  state:MoveItemState;
  event:string;
  holderCard?:MoveItemCard|null;
}):
  |{status:'noop'}
  |{
    status:'recovered';
    itemName:string;
    restoreToOwnerInventory:boolean;
    ownerId:number|null;
    holderPokemonId:number|null;
    item:HeldItemRef;
    nextHeldOverrides:Record<string,HeldItemRef|Record<string,never>>;
    nextDisplacedHeld:Record<string,DisplacedHeldRecord>;
  }{
  const {state,event,holderCard}=opts;
  const record=state.displacedHeld?.[event];
  if(!record||record.disposition!=='field')return {status:'noop'};
  const item=record.item;
  const owner=item.inventoryOwner??null;
  const nextHeldOverrides:Record<string,HeldItemRef|Record<string,never>>={...(state.heldOverrides??{})};
  const nextDisplacedHeld=cloneDisplaced(state.displacedHeld);

  if(!owner){
    if(holderCard&&heldItemFromCard(holderCard)){
      return {status:'noop'};
    }
    if(record.holder!==null){
      nextHeldOverrides[String(record.holder)]={...item};
    }
  }
  nextDisplacedHeld[event]={...nextDisplacedHeld[event],disposition:'recovered'};
  return {
    status:'recovered',
    itemName:item.heldItemName??'',
    restoreToOwnerInventory:Boolean(owner),
    ownerId:owner,
    holderPokemonId:record.holder,
    item:{...item},
    nextHeldOverrides,
    nextDisplacedHeld,
  };
}

/** Pure mirror of pokelar_battle_berry_move_hit (battle_move_items.php:239-280). */
export function planBerryMoveHit(opts:{
  state:MoveItemState;
  pendingId:string;
  moveHeldIdentity?:string|null;
  rules:ProtectionMoveRules&{name_it?:string};
  source:MoveItemMember;
  victim:MoveItemMember;
  sourceCard:MoveItemCard;
  victimCard:MoveItemCard;
  manualBerry?:boolean;
  berryBlockedByOpponent?:boolean;
  breaker?:boolean;
}):
  |{status:'noop'}
  |{status:'error';reason:string}
  |{status:'manual';message:string}
  |{
    status:'field';
    usedItem:string;
    disposition:'field';
    nextHeldOverrides:Record<string,HeldItemRef|Record<string,never>>;
    nextDisplacedHeld:Record<string,DisplacedHeldRecord>;
  }
  |{
    status:'spent';
    usedItem:string;
    disposition:'spent';
    nextHeldOverrides:Record<string,HeldItemRef|Record<string,never>>;
    nextCombatEffects:Record<string,BerryCombatEffects>;
  }
  |{
    status:'eaten';
    usedItem:string;
    healing:number;
    manual:boolean;
    nextStatusCondition:string|null;
    nextHealing:Record<string,number>;
    nextUsedBerries:Record<string,{name:string;rule:BerryRule}>;
    nextHeldOverrides:Record<string,HeldItemRef|Record<string,never>>;
    nextCombatEffects:Record<string,BerryCombatEffects>;
    nextStatEffects:Record<string,TraitEffects>;
  }{
  const {state,pendingId,rules,source,victim,sourceCard,victimCard}=opts;
  const breaker=opts.breaker??false;
  const eat=battleMechanics(rules,'eatHeldBerry')[0]??null;
  const throwMech=battleMechanics(rules,'heldThrow')[0]??null;
  const gift=battleMechanics(rules,'naturalGift')[0]??null;
  if((!eat&&!throwMech&&!gift)||state.itemRestriction)return {status:'noop'};

  const holder=eat?.holder==='resolved_target'?victim:source;
  const holderCard=eat?.holder==='resolved_target'?victimCard:sourceCard;
  const consumer=throwMech?victim:source;
  const receiver=throwMech?victimCard:sourceCard;

  const item=heldItemFromCard(holderCard);
  if(
    !item||
    isItemMoveProtected({
      card:{abilities:abilitySlugs(holderCard.abilities)},
      item,
      isMegaEquipment:holderCard.isMegaEquipment,
      categories:holderCard.categories,
      breaker:breaker&&holder.key!==source.key,
    })
  ){
    return {status:'noop'};
  }
  if(
    (throwMech||gift)&&
    (opts.moveHeldIdentity??null)!==heldItemIdentity({
      heldItemId:holderCard.heldItemId,
      heldInventoryId:holderCard.heldInventoryId,
      originalHolder:holderCard.originalHolder,
      dbId:holderCard.dbId,
    })
  ){
    return {status:'noop'};
  }
  const berry=isBerryItem(item);
  if((eat||gift)&&!berry)return {status:'noop'};

  const name=item.heldItemName??'';
  const receiverSlugs=abilitySlugs(receiver.abilities);
  const canEat=receiver.hpCurrent>0&&
    !isHeldBlockedByAbility(receiverSlugs)&&
    !opts.berryBlockedByOpponent;
  const berryRule=canonicalBerryRule(name);
  const eatThrown=Boolean(
    throwMech&&berry&&berryRule&&canEat&&
    (receiverSlugs.includes('cud-chew')||receiverSlugs.includes('ruminante'))
  );

  if(throwMech&&!eatThrown){
    const displaced=planDisplaceItem({
      state,
      holder,
      item,
      disposition:'field',
      event:`${pendingId}-throw`,
      isMegaEquipment:holderCard.isMegaEquipment,
    });
    if(displaced.status==='error')return displaced;
    return {
      status:'field',
      usedItem:name,
      disposition:'field',
      nextHeldOverrides:displaced.nextHeldOverrides,
      nextDisplacedHeld:displaced.nextDisplacedHeld,
    };
  }
  if(!canEat&&!gift)return {status:'noop'};
  if(!berryRule&&eat&&opts.manualBerry!==true){
    return {status:'manual',message:'Conferma la risoluzione manuale della Bacca.'};
  }

  const nextCombatEffects:Record<string,BerryCombatEffects>={};
  for(const [k,v] of Object.entries(state.combatEffects??{})){
    nextCombatEffects[k]={...v};
  }
  const nextHeldOverrides:Record<string,HeldItemRef|Record<string,never>>={...(state.heldOverrides??{})};
  const nextStatEffects:Record<string,TraitEffects>={};
  for(const [k,stats] of Object.entries(state.statEffects??{})){
    nextStatEffects[k]=Object.fromEntries(Object.entries(stats).map(([s,d])=>[s,{...d}]));
  }

  const originalHealing=berryRule?.hp??0;
  let healing=originalHealing;
  if(!gift&&healing>0&&(receiverSlugs.includes('ripen')||receiverSlugs.includes('maturazione'))){
    healing=nextCombatEffects[consumer.key]?.ripenHealing??0;
    if(healing<originalHealing){
      return {status:'error',reason:'Indica la cura della Bacca con Maturazione.'};
    }
    delete nextCombatEffects[consumer.key].ripenHealing;
  }
  const consume=Boolean(gift||eatThrown||eat?.consume);
  if(consume){
    if(holderCard.dbId!==undefined&&holderCard.dbId!==null){
      nextHeldOverrides[String(holderCard.dbId)]={};
    }
    const holderSlugs=abilitySlugs(holderCard.abilities);
    if(holderSlugs.includes('harvest')||holderSlugs.includes('coglibacche')){
      nextCombatEffects[holder.key]={
        ...(nextCombatEffects[holder.key]??{}),
        harvestedBerries:[...(nextCombatEffects[holder.key]?.harvestedBerries??[]),item],
      };
    }
  }
  if(gift){
    return {
      status:'spent',
      usedItem:name,
      disposition:'spent',
      nextHeldOverrides,
      nextCombatEffects,
    };
  }

  let nextHealing:Record<string,number>={...(state.healing??{})};
  let nextUsedBerries:Record<string,{name:string;rule:BerryRule}>={...(state.usedBerries??{})};
  let nextStatusCondition:string|null=receiver.statusCondition??null;
  let outCombat=nextCombatEffects;
  let healed=0;
  let manual=false;

  if(berryRule){
    const eaten=planEatBerry({
      state:{
        combatEffects:nextCombatEffects,
        healing:nextHealing,
        usedBerries:nextUsedBerries,
      } as BerryPlannerState,
      participant:consumer,
      pokemon:receiver,
      name,
      rule:berryRule,
      healing,
      originalHealing,
      record:true,
      consumed:consume,
    });
    healed=eaten.healing;
    nextHealing=eaten.nextHealing;
    nextUsedBerries=eaten.nextUsedBerries;
    nextStatusCondition=eaten.nextStatusCondition;
    outCombat=eaten.nextCombatEffects;
  }else{
    manual=true;
  }

  if(eat?.afterStat&&typeof eat.afterStat==='object'){
    const stat=eat.afterStat as {stat?:string;amount?:number};
    if(typeof stat.stat==='string'&&typeof stat.amount==='number'){
      const targetStats=nextStatEffects[consumer.key]??(nextStatEffects[consumer.key]={});
      applyTrait(targetStats,stat.stat,stat.amount,false,receiverSlugs);
    }
  }

  return {
    status:'eaten',
    usedItem:name,
    healing:healed,
    manual,
    nextStatusCondition,
    nextHealing,
    nextUsedBerries,
    nextHeldOverrides,
    nextCombatEffects:outCombat,
    nextStatEffects,
  };
}
