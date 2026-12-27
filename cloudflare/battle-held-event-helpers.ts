// Pure TypeScript port of unported pure helpers from public/api/item_held_events.php
// (lines 22-25, 43-77). Reuses itemMoveCategory from battle-held-passives.ts.
// Zero DB/PDO/network/filesystem/RNG access and zero input mutation.

import {itemMoveCategory,type HeldEffect,type HeldMoveRef} from './battle-held-passives.ts';

/** Mirror of pokelar_item_held_identity. */
export function heldIdentity(card:{
  heldItemId?:number|string|null;
  heldInventoryId?:number|string|null;
  originalHolder?:number|string|null;
  dbId?:number|string|null;
}):string{
  return [
    card.heldItemId??0,
    card.heldInventoryId??0,
    card.originalHolder??card.dbId??'',
  ].join(':');
}

const DERIVED_BONUS_KEYS:Readonly<Record<string,readonly string[]>>={
  str:['physicalClash'],
  spe:['specialClash'],
  dex:['evasion','initiative'],
};

/** Non-mutating mirror of pokelar_item_unproject_held. */
export function unprojectHeldStats<T extends {
  _heldStatBonuses?:Readonly<Record<string,number>>;
  stats?:Readonly<Record<string,number>>;
  socialStats?:Readonly<Record<string,number>>;
  derived?:Readonly<Record<string,number>>;
}>(card:T):T{
  const bonuses=card._heldStatBonuses;
  if(!bonuses||Object.keys(bonuses).length===0){
    return {...card,_heldStatBonuses:{}};
  }
  const stats=card.stats?{...card.stats}:undefined;
  const socialStats=card.socialStats?{...card.socialStats}:undefined;
  const derived=card.derived?{...card.derived}:undefined;
  for(const [stat,amount] of Object.entries(bonuses)){
    if(stats&&Object.hasOwn(stats,stat)&&typeof stats[stat]==='number'){
      stats[stat]-=amount;
    }else if(socialStats&&Object.hasOwn(socialStats,stat)&&typeof socialStats[stat]==='number'){
      socialStats[stat]-=amount;
    }else if(derived&&Object.hasOwn(derived,stat)&&typeof derived[stat]==='number'){
      derived[stat]-=amount;
    }
    if(derived){
      for(const key of DERIVED_BONUS_KEYS[stat]??[]){
        if(Object.hasOwn(derived,key)&&typeof derived[key]==='number'){
          derived[key]-=amount;
        }
      }
    }
  }
  return {
    ...card,
    ...(stats?{stats}:{}),
    ...(socialStats?{socialStats}:{}),
    ...(derived?{derived}:{}),
    _heldStatBonuses:{},
  };
}

const HELD_CHOICE_STAT_LABELS:Readonly<Record<string,string>>={
  str:'Forza',
  dex:'Destrezza',
  vit:'Vitalità',
  spe:'Speciale',
  ins:'Intuito',
  tough:'Grinta',
  cool:'Classe',
  beauty:'Bellezza',
  cute:'Grazia',
  clever:'Acume',
  defense:'Difesa',
  specialDefense:'Difesa speciale',
};

export type HeldChoiceMenu={
  label:string;
  options:Record<string,string>;
};

export type HeldChoiceMove=HeldMoveRef&{
  id?:number|string;
  name?:string;
  isLearned?:boolean;
};

/** Mirror of pokelar_item_held_choices. */
export function heldItemChoices(card:{
  heldItemName?:string;
  _heldChargeMoves?:Readonly<Record<string,string>>;
  _heldEffects?:readonly HeldEffect[];
  moves?:readonly HeldChoiceMove[];
  stats?:Readonly<Record<string,unknown>>;
  socialStats?:Readonly<Record<string,unknown>>;
  derived?:Readonly<Record<string,unknown>>;
}):Record<string,HeldChoiceMenu>{
  const choices:Record<string,HeldChoiceMenu>={};
  const itemName=card.heldItemName??'';
  if(card._heldChargeMoves&&Object.keys(card._heldChargeMoves).length>0){
    choices['held-charge']={
      label:'Vigorerba · conferma Carica necessaria e non già saltata',
      options:{...card._heldChargeMoves},
    };
  }
  for(const effect of card._heldEffects??[]){
    if(effect.kind==='chosenMovePower'||effect.kind==='chosenMoveReaction'){
      const options:Record<string,string>={};
      const requiredCategory=typeof effect.choiceCategory==='string'?effect.choiceCategory:undefined;
      for(const move of card.moves??[]){
        if(!move.isLearned||move.id===undefined) continue;
        const category=itemMoveCategory(move);
        if(!requiredCategory||category===requiredCategory){
          options[String(move.id)]=move.name??'';
        }
      }
      if(Object.keys(options).length>0){
        const suffix=effect.kind==='chosenMoveReaction'
          ?` · scegli la mossa e conferma Reazione ${String(effect.reaction??'')} al posto di un’eventuale Reazione preesistente`
          :' · scegli la mossa';
        choices['held-move']={label:`${itemName}${suffix}`,options};
      }
    }
    if(effect.kind==='chosenStat'){
      const excluded=new Set<string>(
        Array.isArray(effect.excludeStats)
          ?effect.excludeStats.filter((s):s is string=>typeof s==='string')
          :[]
      );
      const available:Record<string,unknown>={
        ...(card.derived??{}),
        ...(card.socialStats??{}),
        ...(card.stats??{}),
      };
      const options:Record<string,string>={};
      for(const [statKey,label] of Object.entries(HELD_CHOICE_STAT_LABELS)){
        if(excluded.has(statKey)) continue;
        const value=available[statKey];
        const numeric=typeof value==='number'
          ?Number.isFinite(value)
          :(typeof value==='string'&&value.trim()!==''&&Number.isFinite(Number(value)));
        if(numeric){
          options[statKey]=label;
        }
      }
      if(Object.keys(options).length>0){
        choices['held-stat']={
          label:`${itemName} · scegli il parametro`,
          options,
        };
      }
    }
  }
  return choices;
}
