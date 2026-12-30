import {fail} from './auth.ts';
import type {ItemEffect} from './item-effects.ts';

export async function battleItemPayload(db:D1Database,itemId:number|null|undefined){
  if(!itemId)fail(409,'BATTLE_ITEM_MODEL_MISSING','Strumento da riconciliare nel catalogo.');
  const raw=await db.prepare('SELECT inventory FROM scene_loot_catalog WHERE item=?').bind(itemId).first<string>('inventory');
  if(!raw)fail(409,'BATTLE_ITEM_MODEL_MISSING','Definizione strumento non disponibile.');
  const model=JSON.parse(raw) as {consumable?:boolean;maxUses?:number|null;useProfile?:{effects?:ItemEffect[]}};
  const effects=model.useProfile?.effects;
  const maxUses=model.maxUses===null||model.maxUses===undefined?null:model.maxUses;
  if(!model.consumable||(maxUses!==null&&(!Number.isSafeInteger(maxUses)||maxUses<1||maxUses>100))||!effects?.length)
    fail(501,'BATTLE_ITEM_PROFILE_NOT_MIGRATED','Questo strumento richiede una risoluzione specifica.');
  const payload:{hpDelta?:number;willDelta?:number;cureCondition?:string;maxUses?:number}={};
  if(maxUses!==null&&maxUses>1)payload.maxUses=maxUses;
  for(const effect of effects){
    if(effect.delayHours||effect.durationHours||effect.outsideBattleOnly||effect.requiresRest)
      fail(501,'BATTLE_ITEM_PROFILE_NOT_MIGRATED');
    if(effect.type==='healing'&&Number.isSafeInteger(effect.amount)&&Number(effect.amount)>0)
      payload.hpDelta=(payload.hpDelta??0)+effect.amount!;
    else if(effect.type==='will'&&Number.isSafeInteger(effect.amount)&&Number(effect.amount)>0)
      payload.willDelta=(payload.willDelta??0)+effect.amount!;
    else if(effect.type==='cure'&&typeof effect.condition==='string'&&!payload.cureCondition)
      payload.cureCondition=effect.condition;
    else fail(501,'BATTLE_ITEM_PROFILE_NOT_MIGRATED','Effetto strumento da migrare nel combattimento.');
  }
  return payload;
}
