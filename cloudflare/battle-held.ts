import {statusSlug} from './battle-rules.ts';

export type BerryRule={hp?:number;conditions?:readonly string[]};

const ALL_V6_AILMENTS:readonly string[]=[
  'burn','majorBurn','severeBurn','freeze','paralysis','poison','toxic','sleep','confusion','flinch','attraction','disable'
];

/** Canonical berry rules mirrored from public/api/battle_held_abilities.php */
export function canonicalBerryRule(name:string|null|undefined):BerryRule|null{
  if(!name)return null;
  switch(statusSlug(name)){
    case 'baccarancia': return {hp:1};
    case 'baccacedro': return {hp:3};
    case 'baccafrangia': return {conditions:['freeze']};
    case 'baccaliegia': return {conditions:['paralysis']};
    case 'baccacastagna': return {conditions:['sleep']};
    case 'baccapesca': return {conditions:['poison']};
    case 'baccakaki': return {conditions:['confusion']};
    case 'baccapera': return {conditions:['burn','majorBurn']};
    case 'baccalum': return {conditions:ALL_V6_AILMENTS};
    default: return null;
  }
}

export function berryRuleToHeldPayload(rule:BerryRule):{hpDelta?:number;cureCondition?:string;cureConditions?:string[]}{
  const out:{hpDelta?:number;cureCondition?:string;cureConditions?:string[]}={};
  if(rule.hp!==undefined&&rule.hp>0)out.hpDelta=rule.hp;
  if(rule.conditions?.length){
    if(rule.conditions===ALL_V6_AILMENTS)out.cureCondition='all';
    else if(rule.conditions.length===1)out.cureCondition=rule.conditions[0];
    else out.cureConditions=[...rule.conditions];
  }
  return out;
}

export function abilitySlugs(abilities:readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[]|undefined):string[]{
  if(!Array.isArray(abilities))return [];
  const out:string[]=[];
  for(const entry of abilities){
    if(typeof entry==='string'){
      const s=statusSlug(entry);
      if(s)out.push(s);
    }else if(entry&&typeof entry==='object'&&entry.isActive!==false){
      for(const raw of [entry.slug,entry.name,entry.nameEn]){
        if(typeof raw==='string'){
          const s=statusSlug(raw);
          if(s)out.push(s);
        }
      }
    }
  }
  return [...new Set(out)];
}

export function isHeldBlockedByAbility(abilities:readonly string[]|undefined):boolean{
  const slugs=abilitySlugs(abilities);
  return slugs.includes('klutz')||slugs.includes('impaccio');
}

export function isBerryBlockedByOpponent(
  participants:Record<string,{active:boolean;team:string;abilities?:string[]}>,
  user:{team:string}
):boolean{
  for(const p of Object.values(participants)){
    if(!p.active||p.team===user.team)continue;
    const slugs=abilitySlugs(p.abilities);
    if(slugs.includes('unnerve')||slugs.includes('agitazione'))return true;
  }
  return false;
}

export function isRipenHealingBerry(rule:BerryRule|null,abilities:readonly string[]|undefined):boolean{
  if(!rule?.hp||rule.hp<=0)return false;
  const slugs=abilitySlugs(abilities);
  return slugs.includes('ripen')||slugs.includes('maturazione');
}

export type PassiveHeldKind='leftovers'|'black-sludge'|'rocky-helmet'|'focus-sash';

/** Canonical non-berry passive held item identifiers */
export function canonicalPassiveHeldRule(name:string|null|undefined):PassiveHeldKind|null{
  if(!name)return null;
  switch(statusSlug(name)){
    case 'avanzi':
    case 'leftovers': return 'leftovers';
    case 'fangopece':
    case 'black-sludge': return 'black-sludge';
    case 'bitorzolelmo':
    case 'rocky-helmet': return 'rocky-helmet';
    case 'focalnastro':
    case 'focus-sash': return 'focus-sash';
    default: return null;
  }
}
