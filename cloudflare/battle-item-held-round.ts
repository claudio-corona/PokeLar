/**
 * Pure TypeScript port of round/on-hit held-item planners from
 * public/api/item_held_events.php (lines 114-285):
 * - pokelar_battle_manual_damage_allowed (battle_routes.php:3035-3045)
 * - pokelar_item_held_round (lines 114-139)
 * - pokelar_item_held_on_hit (lines 141-172)
 * - pokelar_item_restore_lowered (lines 207-239)
 * - pokelar_item_leftovers (lines 241-284)
 *
 * Reuses heldIdentity (battle-held-event-helpers.ts), heldBonus /
 * itemMoveCategory (battle-held-passives.ts), heldItemFromCard /
 * splitScopedHeldUnit (battle-held-unit-split.ts), battleIsClosePhysical
 * (battle-protection.ts), computeBattleHpRoom (battle-wounds.ts), and
 * abilitySlugs (battle-held.ts).
 *
 * Zero D1/PDO/R2/network/filesystem/RNG/clock access. Never mutates inputs.
 */

import {heldIdentity} from './battle-held-event-helpers.ts';
import {
  heldBonus,
  itemMoveCategory,
  type HeldEffect,
  type HeldMoveRef,
  type HeldMoveRules,
} from './battle-held-passives.ts';
import {
  heldItemFromCard,
  splitScopedHeldUnit,
  type HeldItemRef,
  type ScopedHeldUnit,
} from './battle-held-unit-split.ts';
import {battleIsClosePhysical} from './battle-protection.ts';
import {computeBattleHpRoom} from './battle-wounds.ts';
import {abilitySlugs} from './battle-held.ts';

export type ManualDamageSource=
  |'direct'
  |'super-effective'
  |'ongoing'
  |'confusion'
  |'status'
  |'exception'
  |'indirect';

export type HeldRoundMember={
  key:string;
  name:string;
  team:string;
  pokemonId?:number|null;
  trainerId?:number|null;
  active?:boolean;
};

export type HeldRoundCard={
  dbId?:number|null;
  hpCurrent:number;
  hpMax:number;
  heldItemName?:string|null;
  heldItemId?:number|null;
  heldInventoryId?:number|null;
  inventoryOwner?:number|null;
  trainerId?:number|null;
  originalHolder?:number|null;
  lockedWounds?:number|null;
  healBlockedUntil?:number|null;
  campaignHealBlocked?:boolean;
  isMega?:boolean;
  abilities?:readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[];
  _heldEffects?:readonly HeldEffect[];
};

export type HeldRoundInventoryRow={
  id:number;
  quantity:number;
  used_count:number;
  max_uses:number|null;
  units_json:string|null;
};

export type HeldRoundState={
  round:number;
  participants?:Readonly<Record<string,HeldRoundMember>>;
  healing?:Readonly<Record<string,number>>;
  combatEffects?:Readonly<Record<string,{lethalHp?:number}&Record<string,unknown>>>;
  heldRoundResolved?:Readonly<Record<string,Record<string,boolean>>>;
  heldOverrides?:Readonly<Record<string,HeldItemRef|Record<string,never>>>;
  statEffects?:Readonly<Record<string,Record<string,{up?:Record<string,unknown>;down?:{amount?:number}&Record<string,unknown>}>>>;
};

/** Pure mirror of pokelar_battle_manual_damage_allowed (battle_routes.php:3035-3045). */
export function isManualDamageAllowed(
  abilities:HeldRoundCard['abilities'],
  source:ManualDamageSource
):boolean{
  const slugs=abilitySlugs(abilities);
  const magic=slugs.includes('magic-guard')||slugs.includes('magicscudo');
  const wonder=slugs.includes('wonder-guard')||slugs.includes('magidifesa');
  if(!magic&&!wonder)return true;
  if(magic&&!['direct','super-effective','ongoing','confusion','exception'].includes(source)){
    return false;
  }
  return !wonder||['super-effective','status','confusion'].includes(source);
}

/** Pure mirror of pokelar_item_leftovers (item_held_events.php:241-284). */
export function planItemLeftovers(opts:{
  state:HeldRoundState;
  member:HeldRoundMember;
  card:HeldRoundCard;
  inventoryRow?:HeldRoundInventoryRow|null;
}):{
  message:string|null;
  hpDelta:number;
  consumeItem:boolean;
  splitPlan:null|{
    remainingQuantity:number;
    remainingUsed:number;
    remainingUnits:ScopedHeldUnit[];
    movedUsed:number;
    movedUnit:ScopedHeldUnit[]|null;
  };
  nextUsedCount:number|null;
  nextHealing:Record<string,number>;
}{
  const {state,member,card,inventoryRow}=opts;
  const nextHealing={...(state.healing??{})};
  const rules=(card._heldEffects??[]).filter((e)=>e.kind==='roundEndHeal');
  if(rules.length===0){
    return {message:null,hpDelta:0,consumeItem:false,splitPlan:null,nextUsedCount:null,nextHealing};
  }
  const e=rules[0];
  const ruleAmount=typeof e.amount==='number'?e.amount:0;
  const limit=typeof e.lifetimeHealedLimit==='number'?e.lifetimeHealedLimit:0;
  const missing=Math.max(0,card.hpMax-card.hpCurrent);
  const lethal=state.combatEffects?.[member.key]?.lethalHp??0;
  const roundCap=Math.max(0,3-(nextHealing[member.key]??0));
  const room=computeBattleHpRoom({
    hpCurrent:card.hpCurrent,
    hpMax:card.hpMax,
    round:state.round,
    lockedWounds:card.lockedWounds??undefined,
    healBlockedUntil:card.healBlockedUntil??undefined,
    campaignHealBlocked:card.campaignHealBlocked,
    isMega:card.isMega,
  });
  const amount=Math.min(ruleAmount,missing-lethal,roundCap,room);
  if(amount<=0||card.hpCurrent<=0){
    return {message:null,hpDelta:0,consumeItem:false,splitPlan:null,nextUsedCount:null,nextHealing};
  }
  const item=heldItemFromCard(card);
  if(!item?.heldInventoryId||!item.inventoryOwner){
    return {
      message:`${member.name} · Avanzi: collega l’esemplare all’inventario; contatore manuale Master`,
      hpDelta:0,
      consumeItem:false,
      splitPlan:null,
      nextUsedCount:null,
      nextHealing,
    };
  }
  if(!inventoryRow){
    return {
      message:`${member.name} · Esemplare di Avanzi non disponibile.`,
      hpDelta:0,
      consumeItem:false,
      splitPlan:null,
      nextUsedCount:null,
      nextHealing,
    };
  }

  let splitPlan:null|{
    remainingQuantity:number;
    remainingUsed:number;
    remainingUnits:ScopedHeldUnit[];
    movedUsed:number;
    movedUnit:ScopedHeldUnit[]|null;
  }=null;
  let used=inventoryRow.used_count;

  if(inventoryRow.quantity>1){
    const split=splitScopedHeldUnit(inventoryRow);
    if(!split.ok){
      return {
        message:`${member.name} · Avanzi: utilizzi della pila ambigui, separazione da verificare con il Master`,
        hpDelta:0,
        consumeItem:false,
        splitPlan:null,
        nextUsedCount:null,
        nextHealing,
      };
    }
    splitPlan={
      remainingQuantity:inventoryRow.quantity-1,
      remainingUsed:split.remainingUsed,
      remainingUnits:split.remaining,
      movedUsed:split.movedUsed,
      movedUnit:split.unit,
    };
    used=split.movedUsed;
  }

  if(used>=limit){
    return {
      message:`${member.name} · Avanzi esauriti, risoluzione Master`,
      hpDelta:0,
      consumeItem:false,
      splitPlan,
      nextUsedCount:used,
      nextHealing,
    };
  }

  const actual=Math.min(amount,limit-used,missing);
  if(actual<=0){
    return {message:null,hpDelta:0,consumeItem:false,splitPlan,nextUsedCount:used,nextHealing};
  }
  const nextUsed=used+actual;
  nextHealing[member.key]=(nextHealing[member.key]??0)+actual;
  const consumeItem=nextUsed>=limit;
  return {
    message:`${member.name} · Avanzi · cura ${actual} · totale ${nextUsed}/${limit}`,
    hpDelta:actual,
    consumeItem,
    splitPlan,
    nextUsedCount:nextUsed,
    nextHealing,
  };
}

/** Pure mirror of pokelar_item_held_round (item_held_events.php:114-139). */
export function planItemHeldRound(opts:{
  state:HeldRoundState;
  cardsByPokemonId:Readonly<Record<string,HeldRoundCard>>;
  inventoryById?:Readonly<Record<string,HeldRoundInventoryRow>>;
  requireHeldItem?:boolean;
}):{
  messages:string[];
  hpDeltas:Array<{key:string;pokemonId:number;delta:number;reason:string}>;
  consumedItems:Array<{key:string;pokemonId:number;item:HeldItemRef}>;
  leftoversUpdates:Array<{key:string;pokemonId:number;inventoryId:number;nextUsedCount:number;splitPlan:ReturnType<typeof planItemLeftovers>['splitPlan']}>;
  nextHeldRoundResolved:Record<string,Record<string,boolean>>;
  nextHealing:Record<string,number>;
}{
  const {state,cardsByPokemonId,inventoryById={}}=opts;
  const roundKey=String(state.round);
  const nextHeldRoundResolved:Record<string,Record<string,boolean>>={};
  for(const [k,v] of Object.entries(state.heldRoundResolved??{})){
    nextHeldRoundResolved[k]={...v};
  }
  nextHeldRoundResolved[roundKey]={...(nextHeldRoundResolved[roundKey]??{})};
  let nextHealing={...(state.healing??{})};
  const messages:string[]=[];
  const hpDeltas:Array<{key:string;pokemonId:number;delta:number;reason:string}>=[];
  const consumedItems:Array<{key:string;pokemonId:number;item:HeldItemRef}>=[];
  const leftoversUpdates:Array<{key:string;pokemonId:number;inventoryId:number;nextUsedCount:number;splitPlan:ReturnType<typeof planItemLeftovers>['splitPlan']}>=[];

  for(const member of Object.values(state.participants??{})){
    if(!member.active||!member.pokemonId)continue;
    const card=cardsByPokemonId[String(member.pokemonId)];
    if(!card||card.hpCurrent<=0)continue;
    const held=heldItemFromCard(card);
    if(opts.requireHeldItem&&!held)continue;
    const token=heldIdentity({
      heldItemId:card.heldItemId??undefined,
      heldInventoryId:card.heldInventoryId??undefined,
      originalHolder:card.originalHolder??undefined,
      dbId:card.dbId??undefined,
    });
    if(nextHeldRoundResolved[roundKey][token])continue;
    nextHeldRoundResolved[roundKey][token]=true;

    const invRow=card.heldInventoryId?inventoryById[String(card.heldInventoryId)]:undefined;
    const left=planItemLeftovers({
      state:{...state,healing:nextHealing},
      member,
      card,
      inventoryRow:invRow,
    });
    nextHealing=left.nextHealing;
    if(left.message)messages.push(left.message);
    if(left.hpDelta>0){
      hpDeltas.push({key:member.key,pokemonId:member.pokemonId,delta:left.hpDelta,reason:'leftovers'});
    }
    if(left.nextUsedCount!==null&&card.heldInventoryId){
      leftoversUpdates.push({
        key:member.key,
        pokemonId:member.pokemonId,
        inventoryId:card.heldInventoryId,
        nextUsedCount:left.nextUsedCount,
        splitPlan:left.splitPlan,
      });
    }
    if(left.consumeItem&&held){
      consumedItems.push({key:member.key,pokemonId:member.pokemonId,item:held});
    }

    const dmg=heldBonus(card._heldEffects??[],'roundEndDamage');
    if(dmg>0&&isManualDamageAllowed(card.abilities,'indirect')){
      hpDeltas.push({key:member.key,pokemonId:member.pokemonId,delta:-dmg,reason:'roundEndDamage'});
      messages.push(`${member.name} · ${card.heldItemName??''} · ${dmg} danni`);
    }
  }

  return {messages,hpDeltas,consumedItems,leftoversUpdates,nextHeldRoundResolved,nextHealing};
}

/** Pure mirror of pokelar_item_held_on_hit (item_held_events.php:141-172). */
export function planItemHeldOnHit(opts:{
  state:HeldRoundState;
  source:HeldRoundMember;
  victim:HeldRoundMember;
  attacker:HeldRoundCard;
  target:HeldRoundCard;
  move:HeldMoveRef;
  rules:HeldMoveRules;
  appliedDelta:number;
  isMegaEquipment?:boolean;
}):{
  messages:string[];
  attackerDamage:number;
  queuedSwitchEffects:HeldEffect[];
  nextHeldOverrides:Record<string,HeldItemRef|Record<string,never>>;
}{
  const {state,source,victim,attacker,target,move,rules,appliedDelta}=opts;
  const nextHeldOverrides:Record<string,HeldItemRef|Record<string,never>>={...(state.heldOverrides??{})};
  const messages:string[]=[];
  const queuedSwitchEffects:HeldEffect[]=[];
  let attackerDamage=0;
  const moveCat=itemMoveCategory(move);

  for(const e of target._heldEffects??[]){
    if(Array.isArray(e.moveCategories)&&(!moveCat||!e.moveCategories.includes(moveCat)))continue;
    if(e.requiresNonRanged&&!battleIsClosePhysical(move,rules,{abilities:abilitySlugs(attacker.abilities)}))continue;
    if(e.event==='damage_received'&&appliedDelta>=0)continue;

    if(e.kind==='reactiveDamage'){
      const amt=typeof e.amount==='number'?e.amount:0;
      if(amt>0&&isManualDamageAllowed(attacker.abilities,'indirect')){
        attackerDamage+=amt;
        messages.push(`${target.heldItemName??''} · ${amt} danni alla fonte`);
      }
    }else if(e.kind==='transferHeldOnHit'){
      if(source.team===victim.team)continue;
      if(
        heldItemFromCard(attacker)||
        abilitySlugs(target.abilities).some((s)=>s==='sticky-hold'||s==='antifurto')||
        opts.isMegaEquipment
      ){
        messages.push(`${target.heldItemName??''} · trasferimento non possibile, risoluzione Master`);
        continue;
      }
      const held=heldItemFromCard(target);
      if(held&&attacker.dbId!==undefined&&attacker.dbId!==null&&target.dbId!==undefined&&target.dbId!==null){
        nextHeldOverrides[String(attacker.dbId)]=held;
        nextHeldOverrides[String(target.dbId)]={};
        messages.push(`${target.heldItemName??''} · trasferito`);
      }
    }else if(e.kind==='switcher'){
      queuedSwitchEffects.push(e);
    }
  }

  return {messages,attackerDamage,queuedSwitchEffects,nextHeldOverrides};
}

/** Pure mirror of pokelar_item_restore_lowered (item_held_events.php:207-239). */
export function planItemRestoreLowered(opts:{
  state:HeldRoundState;
  member:HeldRoundMember;
  card:HeldRoundCard|null|undefined;
  itemRestricted?:boolean;
  heldEffectsAllowed?:boolean;
}):{
  restored:boolean;
  restoredStats:string[];
  consumedItem:HeldItemRef|null;
  nextStatEffects:Record<string,Record<string,{up?:Record<string,unknown>;down?:{amount?:number}&Record<string,unknown>}>>;
}{
  const {state,member,card}=opts;
  const nextStatEffects:Record<string,Record<string,{up?:Record<string,unknown>;down?:{amount?:number}&Record<string,unknown>}>>={};
  for(const [k,stats] of Object.entries(state.statEffects??{})){
    nextStatEffects[k]=Object.fromEntries(
      Object.entries(stats).map(([s,d])=>[s,{
        ...(d.up?{up:{...d.up}}:{}),
        ...(d.down?{down:{...d.down}}:{}),
      }])
    );
  }
  if(
    !card||
    card.hpCurrent<=0||
    opts.itemRestricted||
    opts.heldEffectsAllowed===false||
    !heldBonus(card._heldEffects??[],'restoreLoweredTraits')
  ){
    return {restored:false,restoredStats:[],consumedItem:null,nextStatEffects};
  }
  const held=heldItemFromCard(card);
  if(!held){
    return {restored:false,restoredStats:[],consumedItem:null,nextStatEffects};
  }
  const stats=nextStatEffects[member.key];
  if(!stats){
    return {restored:false,restoredStats:[],consumedItem:null,nextStatEffects};
  }
  const restoredStats:string[]=[];
  for(const [stat,dirs] of Object.entries(stats)){
    if(dirs.down?.amount){
      restoredStats.push(stat);
      delete dirs.down;
    }
  }
  if(restoredStats.length===0){
    return {restored:false,restoredStats:[],consumedItem:null,nextStatEffects};
  }
  return {restored:true,restoredStats,consumedItem:held,nextStatEffects};
}
