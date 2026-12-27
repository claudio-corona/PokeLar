// Pure TypeScript port of pure helpers from public/api/item_use_rules.php.
// Zero DB/PDO/network/filesystem/RNG access and zero input mutation.

export type GuardedItemEffectResult=
  |{ok:true;effect:Readonly<Record<string,unknown>>|null}
  |{ok:false;reason:string};

const CAMPAIGN_FLAG_KEYS=new Set(['type','flag','delayHours','durationHours']);
const HEALING_UNITS_KEYS=new Set(['type','capacity']);
const REVIVE_KEYS=new Set(['type','mode','outsideBattleOnly']);
const GUARDED_HEALING_TRIGGERS=['requiresRest','normalDamageOnly','outsideBattleOnly','requireConscious','maxLethalDamageHealed'] as const;
const GUARDED_HEALING_KEYS=new Set([
  'type','amount','delayHours',...GUARDED_HEALING_TRIGGERS,
]);
const GUARDED_HEALING_BOOL_KEYS=['requiresRest','normalDamageOnly','outsideBattleOnly','requireConscious'] as const;

function hasOnlyKeys(obj:Readonly<Record<string,unknown>>,allowed:ReadonlySet<string>):boolean{
  for(const key of Object.keys(obj)){
    if(!allowed.has(key)) return false;
  }
  return true;
}

/** Mirror of pokelar_item_guarded_effect (returns structured result instead of throwing). */
export function guardedItemEffect(
  effect:Readonly<Record<string,unknown>>
):GuardedItemEffectResult{
  const type=typeof effect.type==='string'?effect.type:'';
  if(type==='campaignFlag'){
    const delay=Object.hasOwn(effect,'delayHours')?effect.delayHours:0;
    if(
      effect.flag!=='repelWildPokemon'
      ||effect.durationHours!==8
      ||delay!==0
      ||!hasOnlyKeys(effect,CAMPAIGN_FLAG_KEYS)
    ){
      return {ok:false,reason:'Promemoria di campagna non supportato.'};
    }
    return {ok:true,effect:{...effect}};
  }
  if(type==='healingUnits'){
    if(
      (effect.capacity!==4&&effect.capacity!==14)
      ||!hasOnlyKeys(effect,HEALING_UNITS_KEYS)
    ){
      return {ok:false,reason:'Dosi non supportate.'};
    }
    return {ok:true,effect:{...effect}};
  }
  if(type==='revive'){
    if(
      (effect.mode!=='oneHp'&&effect.mode!=='fullHp')
      ||typeof effect.outsideBattleOnly!=='boolean'
      ||!hasOnlyKeys(effect,REVIVE_KEYS)
    ){
      return {ok:false,reason:'Risveglio non supportato.'};
    }
    return {ok:true,effect:{...effect}};
  }
  if(type!=='healing'||!GUARDED_HEALING_TRIGGERS.some(k=>Object.hasOwn(effect,k))){
    return {ok:true,effect:null};
  }
  const amount=effect.amount;
  if(
    typeof amount!=='number'
    ||!Number.isInteger(amount)
    ||amount<1
    ||amount>8
    ||!hasOnlyKeys(effect,GUARDED_HEALING_KEYS)
  ){
    return {ok:false,reason:'Guarigione protetta non valida.'};
  }
  for(const key of GUARDED_HEALING_BOOL_KEYS){
    if(Object.hasOwn(effect,key)&&typeof effect[key]!=='boolean'){
      return {ok:false,reason:'Vincolo di guarigione non valido.'};
    }
  }
  if(Object.hasOwn(effect,'maxLethalDamageHealed')&&effect.maxLethalDamageHealed!==1){
    return {ok:false,reason:'Ferite letali non supportate.'};
  }
  if(
    effect.requiresRest
    &&(effect.delayHours!==1||!effect.normalDamageOnly||!effect.outsideBattleOnly||!effect.requireConscious)
  ){
    return {ok:false,reason:'Configura tutti i vincoli del riposo.'};
  }
  return {ok:true,effect:{...effect}};
}

export type DoseMedicineSpec={
  kind:'potion';
  capacity:number;
  target:unknown;
};

/** Mirror of pokelar_item_dose_medicine. */
export function doseMedicine(
  profile:{effects?:readonly Readonly<Record<string,unknown>>[];target?:unknown}|null|undefined
):DoseMedicineSpec|null{
  const effects=profile?.effects;
  if(!Array.isArray(effects)||effects.length!==1) return null;
  const first=effects[0];
  if(!first||first.type!=='healingUnits'||typeof first.capacity!=='number'||!Number.isInteger(first.capacity)){
    return null;
  }
  return {
    kind:'potion',
    capacity:first.capacity,
    target:profile?.target,
  };
}
