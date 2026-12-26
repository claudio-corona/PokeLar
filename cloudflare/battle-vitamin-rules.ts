// Pure TypeScript port of public/api/item_vitamins.php.
// Pure limit, validation, projection and expiry clamp helpers without DB access.

export const VITAMIN_TRAITS=['defense','specialDefense','baseHp','willMax'] as const;
export type VitaminTrait=(typeof VITAMIN_TRAITS)[number];

export type DefenseMode='tabletop'|'classic'|string;

export type VitaminRowData={
  attributes?:Readonly<Record<string,number|undefined>>;
  social?:Readonly<Record<string,number|undefined>>;
  derived?:Readonly<Record<string,number|undefined>>;
  limits?:Readonly<Record<string,number|undefined>>;
  baseHp?:number|null;
  willMax?:number|null;
  battleMega?:boolean;
};

export type VitaminEffectInput={
  type:string;
  stat:string;
  amount:number;
  respectAttributeLimit?:boolean;
};

export type VitaminValidationResult=
  |{ok:true;current:number;limit:number|null}
  |{ok:false;reason:string};

export function vitaminLimit(row:VitaminRowData,stat:string,defenseMode:DefenseMode='classic'):number|null{
  const limits=row.limits??{};
  if(limits[stat]!==undefined) return limits[stat] as number;
  if(stat==='defense'||stat==='specialDefense'){
    const attribute=stat==='defense'||defenseMode==='tabletop'?'vit':'ins';
    const attrLimit=limits[attribute];
    const attrValue=row.attributes?.[attribute];
    const derivedValue=row.derived?.[stat];
    if(attrLimit===undefined||attrValue===undefined||derivedValue===undefined) return null;
    return attrLimit+derivedValue-attrValue;
  }
  return null;
}

export function validateVitaminEffect(
  row:VitaminRowData,
  effect:VitaminEffectInput,
  defenseMode:DefenseMode='classic'
):VitaminValidationResult{
  const stat=effect.stat;
  let value:number|null|undefined=
    row.attributes?.[stat]??row.social?.[stat]??row.derived?.[stat]??null;
  if(stat==='willMax') value=row.willMax??row.derived?.maxWill??null;
  if(stat==='baseHp') value=row.baseHp??null;
  if(value===null||value===undefined){
    return {ok:false,reason:'Parametro non disponibile per questo Pokémon.'};
  }
  const limit=vitaminLimit(row,stat,defenseMode);
  if(effect.respectAttributeLimit){
    if(limit===null){
      return {ok:false,reason:'Configura il limite del parametro prima di usare la vitamina.'};
    }
    if(value+effect.amount>limit){
      return {ok:false,reason:'La vitamina supererebbe il limite del parametro.'};
    }
  }
  return {ok:true,current:value,limit};
}

export function projectVitaminBonuses(
  row:VitaminRowData,
  effects:readonly {effect:VitaminEffectInput}[],
  defenseMode:DefenseMode='classic'
):Record<string,number>{
  const bonuses:Record<string,number>={};
  const limited:Record<string,number>={};
  const allowed=new Set<string>(VITAMIN_TRAITS);
  for(const record of effects){
    const e=record.effect;
    if(e.type!=='campaignTrait'&&e.type!=='rareCandy') continue;
    if(!allowed.has(e.stat)) continue;
    if(e.respectAttributeLimit) limited[e.stat]=(limited[e.stat]??0)+e.amount;
    else bonuses[e.stat]=(bonuses[e.stat]??0)+e.amount;
  }
  for(const [stat,rawAmount] of Object.entries(limited)){
    const limit=vitaminLimit(row,stat,defenseMode);
    let amount=rawAmount;
    if(!row.battleMega){
      const current=row.derived?.[stat]??0;
      amount=limit===null?0:Math.min(rawAmount,Math.max(0,limit-current));
    }
    bonuses[stat]=(bonuses[stat]??0)+amount;
  }
  return bonuses;
}

export function vitaminExpiryClamp(
  stat:string,
  currentValue:number,
  recomputedMax:number|null
):{field:'hp_current'|'will_current';nextValue:number}|null{
  if((stat!=='baseHp'&&stat!=='willMax')||recomputedMax===null) return null;
  return {
    field:stat==='baseHp'?'hp_current':'will_current',
    nextValue:Math.min(currentValue,recomputedMax),
  };
}
