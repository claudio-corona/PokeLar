export type DefensiveTraits={
  defense:number|null;special_defense:number|null;defense_limit:number|null;special_defense_limit:number|null;
};
type Effect={type?:string;stat?:string;amount?:number;respectAttributeLimit?:boolean};

export function isDefensiveTrait(effect:Effect){
  return (effect.type==='campaignTrait'||effect.type==='rareCandy')&&(effect.stat==='defense'||effect.stat==='specialDefense');
}

export function projectDefense(base:DefensiveTraits,effects:Effect[]){
  const derived:Record<string,number>={};
  for(const [stat,value,limit] of [
    ['defense',base.defense,base.defense_limit],
    ['specialDefense',base.special_defense,base.special_defense_limit]
  ] as const){
    if(value===null)continue;
    let limited=0,unlimited=0;
    for(const effect of effects){
      if(effect.stat!==stat||!isDefensiveTrait(effect)||typeof effect.amount!=='number')continue;
      if(effect.respectAttributeLimit)limited+=effect.amount;
      else unlimited+=effect.amount;
    }
    derived[stat]=value+unlimited+(limit===null?0:Math.min(limited,Math.max(0,limit-value)));
  }
  return derived;
}

export const defenseModeJoin=`JOIN rules rule ON rule.campaign=d.campaign AND d.mode=
  CASE WHEN json_extract(rule.settings,'$.defenseMode')='tabletop' THEN 'tabletop' ELSE 'separate' END`;
