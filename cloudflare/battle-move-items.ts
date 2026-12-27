import {heldIdentity} from './battle-held-event-helpers.ts';
import {statusSlug} from './battle-rules.ts';
import {abilitySlugs} from './battle-held.ts';
import {battleMechanics,type ProtectionMechanic,type ProtectionMoveRules} from './battle-protection.ts';

/**
 * Pure TypeScript port of item-interaction move helpers from:
 * - public/api/battle_move_items.php
 * - pokelar_item_held_identity from public/api/item_held_events.php
 *
 * No D1, R2, network, filesystem or RNG access. Never mutates inputs.
 */

export type ItemMoveHeldRef={
  heldItemId?:number|null;
  heldInventoryId?:number|null;
  heldItemName?:string|null;
  originalHolder?:number|null;
  dbId?:number|null;
};

export type ItemMoveCard=ItemMoveHeldRef&{
  abilities?:readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[];
};

export type ItemMoveChoice={
  berryClass?:string|null;
  flavor?:string|null;
};

export type PrepareItemMoveResult=
  |{status:'ok';move:Record<string,unknown>}
  |{status:'decision_needed';code:'HELD_ITEM_REQUIRED'|'BERRY_CLASS_REQUIRED'|'BERRY_FLAVOR_REQUIRED';message:string};

const MANAGED_KINDS=['heldTransfer','heldLoss','eatHeldBerry','heldThrow','naturalGift','reuseSpentItem'] as const;
const PROTECTED_CATEGORY_PATTERN=/evolut|mega-(?:stone|pietr)|megapietr|z-crystal|cristall.*-z/;

/** Mirror of pokelar_item_held_identity from public/api/item_held_events.php. */
export function heldItemIdentity(card:ItemMoveHeldRef):string{
  return heldIdentity({...card,dbId:card.dbId??0});
}

/** Mirror of pokelar_battle_item_move_managed from public/api/battle_move_items.php. */
export function isItemMoveManaged(rules:ProtectionMoveRules|null|undefined):boolean{
  return MANAGED_KINDS.some(kind=>battleMechanics(rules,kind).length>0);
}

/** Mirror of pokelar_battle_is_berry from public/api/battle_move_items.php. */
export function isBerryItem(item:Pick<ItemMoveHeldRef,'heldItemName'>|null|undefined):boolean{
  return statusSlug(String(item?.heldItemName??'')).startsWith('bacca');
}

/** Pure port of pokelar_battle_item_move_protected. */
export function isItemMoveProtected(input:{
  card:Pick<ItemMoveCard,'abilities'>;
  item:Pick<ItemMoveHeldRef,'heldItemName'>;
  isMegaEquipment?:boolean;
  categories?:readonly string[];
  breaker?:boolean;
}):boolean{
  if(input.isMegaEquipment)return true;
  const slugs=abilitySlugs(input.card.abilities);
  if(!input.breaker&&(slugs.includes('sticky-hold')||slugs.includes('antifurto')))return true;
  const name=statusSlug(String(input.item.heldItemName??''));
  if(name.startsWith('lastra-')||name.startsWith('maschera-')||name.endsWith('-rom'))return true;
  return (input.categories??[]).some(cat=>PROTECTED_CATEGORY_PATTERN.test(statusSlug(cat)));
}

/** Mirror of pokelar_battle_held_move_dice from public/api/battle_move_items.php. */
export function heldMoveDamageDice(
  rules:ProtectionMoveRules|null|undefined,
  item:Pick<ItemMoveHeldRef,'heldItemName'>|null|undefined
):number{
  if(!item)return 0;
  let bonus=0;
  for(const raw of battleMechanics(rules,'heldDamageDice')){
    const rule=raw as ProtectionMechanic&{itemFilter?:string;amount?:number};
    if(typeof rule.amount!=='number'||!Number.isInteger(rule.amount))continue;
    if(rule.itemFilter==='any'||isBerryItem(item))bonus+=rule.amount;
  }
  return bonus;
}

/**
 * Pure port of pokelar_battle_prepare_item_move from public/api/battle_move_items.php.
 * Never mutates input move/card/choice and returns decision_needed when Master choice is missing.
 */
export function prepareItemMove(
  move:Readonly<Record<string,unknown>>,
  rules:ProtectionMoveRules,
  card:ItemMoveHeldRef,
  item:ItemMoveHeldRef|null|undefined,
  choice:ItemMoveChoice={}
):PrepareItemMoveResult{
  const throwRule=battleMechanics(rules,'heldThrow')[0] as (ProtectionMechanic&{
    damageDiceByClass?:Record<string,number>;
  })|undefined;
  const giftRule=battleMechanics(rules,'naturalGift')[0] as (ProtectionMechanic&{
    flavorTypes?:Record<string,string>;
  })|undefined;

  const nextMove:Record<string,unknown>={...move};
  if(!throwRule&&!giftRule)return {status:'ok',move:nextMove};

  if(!item||(giftRule&&!isBerryItem(item))){
    return {
      status:'decision_needed',
      code:'HELD_ITEM_REQUIRED',
      message:'La mossa richiede uno strumento tenuto adatto.'
    };
  }

  nextMove.moveHeldIdentity=heldItemIdentity(card);

  if(throwRule){
    const berry=isBerryItem(item);
    const cls=berry?(choice.berryClass??''):'heldItem';
    const byClass=throwRule.damageDiceByClass;
    if(typeof cls!=='string'||!cls||!byClass||!Object.hasOwn(byClass,cls)||(berry&&cls==='heldItem')){
      return {
        status:'decision_needed',
        code:'BERRY_CLASS_REQUIRED',
        message:'Il Master deve indicare la rarità della Bacca lanciata.'
      };
    }
    nextMove.throwDice=byClass[cls];
  }

  if(giftRule){
    const flavor=choice.flavor??'';
    const flavors=giftRule.flavorTypes;
    if(typeof flavor!=='string'||!flavor||!flavors||!Object.hasOwn(flavors,flavor)){
      return {
        status:'decision_needed',
        code:'BERRY_FLAVOR_REQUIRED',
        message:'Il Master deve indicare il sapore della Bacca.'
      };
    }
    nextMove.naturalGiftType=flavors[flavor];
  }

  return {status:'ok',move:nextMove};
}
