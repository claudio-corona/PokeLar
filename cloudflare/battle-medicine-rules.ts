// Pure TypeScript port of public/api/item_use_rules.php and the pure core of public/api/item_medicine.php.
// Pure functions only: zero D1/PDO/network/filesystem/RNG access and zero input mutation.

export const V6_AILMENTS=[
  'burn',
  'majorBurn',
  'severeBurn',
  'freeze',
  'paralysis',
  'poison',
  'toxic',
  'sleep',
] as const;

export type V6Ailment=(typeof V6_AILMENTS)[number];

export type HealingItemRule={
  conditions?:readonly V6Ailment[];
  full?:boolean;
  blocksCampaignHealing?:boolean;
  revive?:boolean;
  healingUnits?:boolean;
  unofficial?:boolean;
};

export type MedicineProfile=
  |{kind:'potion';capacity:number;target:'either'}
  |{kind:'drink';target:'either';note:string}
  |{kind:'full';target:'pokemon';note:string}
  |{kind:'cure';target:'pokemon'};

export type GuardedEffectResult=
  |{status:'none'}
  |{status:'valid';effect:Record<string,unknown>}
  |{status:'invalid';reason:string};

export type PotionUnit={
  usedCount:number;
  maxUses?:number;
  [key:string]:unknown;
};

export type PotionStockInput={
  quantity:number;
  usedCount?:number;
  units?:readonly PotionUnit[];
  reservedCount?:number;
};

export type SpendPotionResult=
  |{ok:true;quantity:number;usedCount:number;maxUses:number;units:PotionUnit[]|null;depleted:boolean}
  |{ok:false;reason:string};

function slugText(raw:string):string{
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g,'')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g,'-')
    .replace(/^-+|-+$/g,'');
}

function hasExtraKeys(obj:Record<string,unknown>,allowed:readonly string[]):boolean{
  const allow=new Set(allowed);
  return Object.keys(obj).some((key)=>!allow.has(key));
}

export function battleHealingRule(itemName:string):HealingItemRule{
  switch(slugText(itemName)){
    case 'antidoto': return {conditions:['poison','toxic']};
    case 'antigelo': return {conditions:['freeze']};
    case 'antiparalisi': return {conditions:['paralysis']};
    case 'sveglia':
    case 'antisoporifero':
    case 'risveglio': return {conditions:['sleep']};
    case 'antiscottatura':
    case 'antiscottature': return {conditions:['burn','majorBurn','severeBurn']};
    case 'cura-totale':
    case 'polvocura': return {conditions:[...V6_AILMENTS]};
    case 'pozione-max': return {full:true,blocksCampaignHealing:true,conditions:[],unofficial:true};
    case 'ricarica-totale': return {full:true,blocksCampaignHealing:true,conditions:[...V6_AILMENTS],unofficial:true};
    case 'revitalizzante': return {revive:true};
    case 'revitalizzante-max': return {revive:true,full:true};
    case 'pozione':
    case 'superpozione':
    case 'iperpozione':
    case 'super-pozione':
    case 'iper-pozione':
    case 'radicenergia':
    case 'rimedio':
    case 'preparato': return {healingUnits:true};
    default: return {};
  }
}

export function guardedItemEffect(effect:Record<string,unknown>):GuardedEffectResult{
  const type=effect.type??'';
  if(type==='campaignFlag'){
    if(
      effect.flag!=='repelWildPokemon'||
      effect.durationHours!==8||
      (effect.delayHours??0)!==0||
      hasExtraKeys(effect,['type','flag','delayHours','durationHours'])
    ){
      return {status:'invalid',reason:'Promemoria di campagna non supportato.'};
    }
    return {status:'valid',effect:{...effect}};
  }
  if(type==='healingUnits'){
    if(
      (effect.capacity!==4&&effect.capacity!==14)||
      hasExtraKeys(effect,['type','capacity'])
    ){
      return {status:'invalid',reason:'Dosi non supportate.'};
    }
    return {status:'valid',effect:{...effect}};
  }
  if(type==='revive'){
    if(
      (effect.mode!=='oneHp'&&effect.mode!=='fullHp')||
      typeof effect.outsideBattleOnly!=='boolean'||
      hasExtraKeys(effect,['type','mode','outsideBattleOnly'])
    ){
      return {status:'invalid',reason:'Risveglio non supportato.'};
    }
    return {status:'valid',effect:{...effect}};
  }
  const guardKeys=['requiresRest','normalDamageOnly','outsideBattleOnly','requireConscious','maxLethalDamageHealed'];
  if(type!=='healing'||!guardKeys.some((k)=>Object.prototype.hasOwnProperty.call(effect,k))){
    return {status:'none'};
  }
  if(
    typeof effect.amount!=='number'||
    !Number.isInteger(effect.amount)||
    effect.amount<1||
    effect.amount>8||
    hasExtraKeys(effect,['type','amount','delayHours',...guardKeys])
  ){
    return {status:'invalid',reason:'Guarigione protetta non valida.'};
  }
  for(const key of ['requiresRest','normalDamageOnly','outsideBattleOnly','requireConscious']){
    if(Object.prototype.hasOwnProperty.call(effect,key)&&effect[key]!==undefined&&typeof effect[key]!=='boolean'){
      return {status:'invalid',reason:'Vincolo di guarigione non valido.'};
    }
  }
  if(Object.prototype.hasOwnProperty.call(effect,'maxLethalDamageHealed')&&effect.maxLethalDamageHealed!==undefined&&effect.maxLethalDamageHealed!==1){
    return {status:'invalid',reason:'Ferite letali non supportate.'};
  }
  if(
    Boolean(effect.requiresRest)&&
    (effect.delayHours!==1||!effect.normalDamageOnly||!effect.outsideBattleOnly||!effect.requireConscious)
  ){
    return {status:'invalid',reason:'Configura tutti i vincoli del riposo.'};
  }
  return {status:'valid',effect:{...effect}};
}

export function doseMedicineFromProfile(
  profile:{target?:unknown;effects?:readonly Record<string,unknown>[]}|null|undefined
):{kind:'potion';capacity:number;target:unknown}|null{
  const effects=profile?.effects??[];
  if(effects.length!==1||effects[0]?.type!=='healingUnits') return null;
  const capacity=effects[0].capacity;
  if(typeof capacity!=='number'||!Number.isInteger(capacity)) return null;
  return {kind:'potion',capacity,target:profile?.target};
}

export function potionCapacity(name:string):number{
  switch(slugText(name)){
    case 'pozione': return 2;
    case 'superpozione':
    case 'super-pozione': return 4;
    case 'iperpozione':
    case 'iper-pozione': return 14;
    default: return 0;
  }
}

export function itemMedicine(name:string):MedicineProfile|null{
  const capacity=potionCapacity(name);
  if(capacity) return {kind:'potion',capacity,target:'either'};
  let hp=0;
  switch(slugText(name)){
    case 'succo-di-bacca': hp=2; break;
    case 'acqua-fresca': hp=4; break;
    case 'gassosa': hp=5; break;
    case 'lemonsucco':
    case 'lemonsoda': hp=6; break;
    case 'latte-mumu':
    case 'latte-momu': hp=8; break;
    default: hp=0;
  }
  if(hp){
    return {
      kind:'drink',
      target:'either',
      note:`Monouso. Dopo circa un’ora di riposo in gioco il Master può ripristinare fino a ${hp} HP di danno normale.`,
    };
  }
  const rule=battleHealingRule(name);
  if(rule.revive) return null;
  if(rule.full){
    return {
      kind:'full',
      target:'pokemon',
      note:'Monouso. Blocca ulteriori cure dei PS fino all’inizio del prossimo giorno di campagna.',
    };
  }
  if(rule.conditions!==undefined) return {kind:'cure',target:'pokemon'};
  return null;
}

export function isItemOutsideOnly(name:string,category:string):boolean{
  const medicine=itemMedicine(name);
  if(medicine?.kind==='drink') return true;
  const slug=slugText(category);
  return ['sweets','dessert','desserts','dolci','energy-drinks','bevande-energetiche'].includes(slug);
}

export function itemActionCategory(category:string):'Mangia'|'Bevi'|null{
  const slug=slugText(category);
  if(['sweets','dolci','food','alimenti','berries','bacche'].includes(slug)) return 'Mangia';
  if(['energy-drinks','bevande-energetiche'].includes(slug)) return 'Bevi';
  return null;
}

export function planSpendPotion(stock:PotionStockInput,count:number,capacity:number):SpendPotionResult{
  if(!Number.isInteger(stock.quantity)||stock.quantity<1||!Number.isInteger(count)||count<1){
    return {ok:false,reason:'Flacone non disponibile.'};
  }
  if(!Number.isInteger(capacity)||capacity<1){
    return {ok:false,reason:'Capacità flacone non valida.'};
  }
  let quantity=stock.quantity;
  let used=0;
  let nextUnits:PotionUnit[]|null=null;

  if(stock.units&&stock.units.length>0){
    let left=count;
    const updated:PotionUnit[]=[];
    for(const unit of stock.units){
      const currentUsed=Math.trunc(Number(unit.usedCount??0));
      const available=Math.max(0,capacity-currentUsed);
      const take=Math.min(left,available);
      const newUsed=currentUsed+take;
      left-=take;
      if(newUsed<capacity){
        updated.push({...unit,usedCount:newUsed,maxUses:capacity});
      }
    }
    if(left>0) return {ok:false,reason:'Unità insufficienti.'};
    nextUnits=updated;
    quantity=updated.length;
    used=updated.reduce((acc,u)=>acc+u.usedCount,0);
  }else{
    used=Math.trunc(Number(stock.usedCount??0))+count;
    if(used>capacity*quantity) return {ok:false,reason:'Unità insufficienti.'};
    quantity-=Math.trunc(used/capacity);
    used%=capacity;
  }

  const reserved=stock.reservedCount??0;
  if(reserved>0&&quantity<reserved){
    return {ok:false,reason:'Le dosi consumerebbero uno strumento equipaggiato.'};
  }

  return {
    ok:true,
    quantity,
    usedCount:used,
    maxUses:capacity,
    units:nextUnits,
    depleted:quantity===0,
  };
}
