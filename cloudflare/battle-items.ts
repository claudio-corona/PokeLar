import {fail} from './auth.ts';
import type {ItemEffect} from './item-effects.ts';

export type BattleItemPayload={
  maxUses?:number;
  hpDelta?:number;
  requireConscious?:boolean;
  revive?:'oneHp'|'fullHp';
  willDelta?:number;
  cureCondition?:string;
};

export async function battleItemPayload(db:D1Database,itemId:number|null|undefined):Promise<BattleItemPayload>{
  if(!itemId)fail(409,'BATTLE_ITEM_MODEL_MISSING','Strumento da riconciliare nel catalogo.');
  const raw=await db.prepare('SELECT inventory FROM scene_loot_catalog WHERE item=?').bind(itemId).first<string>('inventory');
  if(!raw)fail(409,'BATTLE_ITEM_MODEL_MISSING','Definizione strumento non disponibile.');
  const model=JSON.parse(raw) as {consumable?:boolean;maxUses?:number|null;useProfile?:{effects?:ItemEffect[]}};
  const effects=model.useProfile?.effects;
  const maxUses=model.maxUses===null||model.maxUses===undefined?null:model.maxUses;
  if(!model.consumable||(maxUses!==null&&(!Number.isSafeInteger(maxUses)||maxUses<1||maxUses>100))||!effects?.length)
    fail(501,'BATTLE_ITEM_PROFILE_NOT_MIGRATED','Questo strumento richiede una risoluzione specifica.');
  let hpDelta:number|undefined;
  let requireConscious:boolean|undefined;
  let revive:'oneHp'|'fullHp'|undefined;
  let willDelta:number|undefined;
  let cureCondition:string|undefined;
  for(const effect of effects){
    if(effect.delayHours||effect.durationHours||effect.outsideBattleOnly||effect.requiresRest)
      fail(501,'BATTLE_ITEM_PROFILE_NOT_MIGRATED');
    if(effect.type==='healing'&&Number.isSafeInteger(effect.amount)&&Number(effect.amount)>0){
      if(revive||(effect.requireConscious!==undefined&&typeof effect.requireConscious!=='boolean'))
        fail(501,'BATTLE_ITEM_PROFILE_NOT_MIGRATED','Effetto strumento da migrare nel combattimento.');
      hpDelta=(hpDelta??0)+effect.amount!;
      if(effect.requireConscious===true)requireConscious=true;
    }else if(effect.type==='revive'&&(effect.mode==='oneHp'||effect.mode==='fullHp')&&!revive&&!hpDelta){
      revive=effect.mode;
    }else if(effect.type==='will'&&Number.isSafeInteger(effect.amount)&&Number(effect.amount)>0){
      willDelta=(willDelta??0)+effect.amount!;
    }else if(effect.type==='cure'&&typeof effect.condition==='string'&&!cureCondition){
      cureCondition=effect.condition;
    }else fail(501,'BATTLE_ITEM_PROFILE_NOT_MIGRATED','Effetto strumento da migrare nel combattimento.');
  }
  const payload:BattleItemPayload={};
  if(maxUses!==null&&maxUses>1)payload.maxUses=maxUses;
  if(hpDelta!==undefined)payload.hpDelta=hpDelta;
  if(requireConscious)payload.requireConscious=true;
  if(revive)payload.revive=revive;
  if(willDelta!==undefined)payload.willDelta=willDelta;
  if(cureCondition!==undefined)payload.cureCondition=cureCondition;
  return payload;
}
