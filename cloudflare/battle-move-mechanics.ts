// Pure TypeScript port of the pure validation & resolution core of public/api/battle_move_profiles.php.
// Pure functions only: zero D1/PDO/network/filesystem/RNG access and zero input mutation.

import {BATTLE_CONDITIONS,statusKeyFromLabel,typeModifier} from './battle-rules.ts';
import {abilitySlugs} from './battle-held.ts';
import {logScaledDetail,type ScaledDetail} from './battle-log-details.ts';

export type MechanicParticipant={
  dbId?:number|null;
  hpCurrent?:number;
  hpMax?:number;
  willCurrent?:number;
  willMax?:number;
  happiness?:number|null;
  weightKg?:number|null;
  abilityWeight?:number|null;
  heldItemName?:string|null;
  statusCondition?:string|null;
  types?:string;
  stats?:Readonly<Record<string,number|undefined>>;
  abilities?:readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[];
  battleProfile?:{typeOverrides?:Readonly<Record<string,number|'immune'>>};
  battleRaisedAttributes?:number;
};

export type MechanicBattleState={
  round?:number;
  turnSequence?:number;
  weather?:string|null;
  terrainType?:string|null;
  participants?:Readonly<Record<string,{key:string;pokemonId?:number|null}>>;
  combatEffects?:Readonly<Record<string,{
    damageThisTurn?:Readonly<Record<string,{round?:number;turn?:number}>>;
  }>>;
  statEffects?:Readonly<Record<string,Readonly<Record<string,{
    up?:{amount?:number};
    down?:{amount?:number};
  }>>>>;
};

export type MechanicRule={
  kind?:string;
  when?:Readonly<Record<string,unknown>>;
  amount?:number;
  healClass?:string;
  source?:string;
  amountPerUnit?:number;
  maxMagnitude?:number;
  condition?:string;
  overrides?:readonly {when?:Readonly<Record<string,unknown>>;amount?:number;healClass?:string}[];
  [key:string]:unknown;
};

export type MoveMechanicsRules={
  mechanicsProfile?:{mechanics?:readonly MechanicRule[]};
};

const WEATHER_ALIASES:Record<string,string>={
  sun:'sole-cocente',
  rain:'pioggia',
  sandstorm:'tempesta-di-sabbia',
  hail:'grandine',
  snow:'neve',
};

const AILMENT_KEYS=new Set([
  'burn',
  'majorBurn',
  'severeBurn',
  'paralysis',
  'poison',
  'toxic',
  'freeze',
  'sleep',
]);

const ALLOWED_CONDITIONS=new Set([
  'burn',
  'majorBurn',
  'severeBurn',
  'paralysis',
  'poison',
  'toxic',
  'freeze',
  'sleep',
  'confusion',
  'flinch',
  'attraction',
  'disable',
]);

const HEAL_WEATHER=new Set(['sun','rain','sandstorm','hail','snow']);

function hasAbility(pokemon:MechanicParticipant,...slugs:string[]):boolean{
  const active=abilitySlugs(pokemon.abilities);
  return slugs.some((slug)=>active.includes(slug));
}

function statusKeys(raw:string|null|undefined):string[]{
  if(!raw) return [];
  return raw
    .split(/[,;/|]+/)
    .map((part)=>part.trim())
    .filter(Boolean)
    .map((part)=>statusKeyFromLabel(part));
}

export function listMoveMechanics(rules:MoveMechanicsRules|null|undefined,kind=''):MechanicRule[]{
  const all=rules?.mechanicsProfile?.mechanics??[];
  return kind===''?[...all]:all.filter((rule)=>rule.kind===kind);
}

export function mechanicWeight(pokemon:MechanicParticipant):{ok:true;weight:number}|{ok:false;reason:string}{
  const usesAbilityWeight=hasAbility(pokemon,'heavy-metal','metalpesante','light-metal','metalleggero');
  const raw=usesAbilityWeight?pokemon.abilityWeight:pokemon.weightKg;
  if(typeof raw!=='number'||!Number.isFinite(raw)||raw<0){
    return {ok:false,reason:'Manca il peso effettivo richiesto dalla mossa; il Master deve indicarlo.'};
  }
  return {ok:true,weight:raw};
}

export function validateHealMechanic(rule:Record<string,unknown>):{ok:true}|{ok:false;reason:string}{
  const validAmount=(value:Record<string,unknown>):boolean=>{
    if(typeof value.amount!=='number'||!Number.isInteger(value.amount)) return false;
    switch(value.healClass){
      case 'basic': return value.amount===3;
      case 'complete': return value.amount===5;
      case 'minor': return value.amount===1;
      default: return false;
    }
  };
  const allowed=new Set(['kind','recipient','amount','willCost','healClass','overrides','onActivationCondition']);
  if(
    Object.keys(rule).some((k)=>!allowed.has(k))||
    rule.recipient!=='resolved_target'||
    rule.willCost!==1||
    !validAmount(rule)||
    (Object.prototype.hasOwnProperty.call(rule,'onActivationCondition')&&rule.onActivationCondition!=='sleep')
  ){
    return {ok:false,reason:'Profilo cura non valido.'};
  }
  if(!Object.prototype.hasOwnProperty.call(rule,'overrides')) return {ok:true};
  if(!Array.isArray(rule.overrides)||rule.overrides.length>4){
    return {ok:false,reason:'Varianti cura non valide.'};
  }
  const overrideAllowed=new Set(['when','amount','healClass']);
  for(const raw of rule.overrides){
    if(!raw||typeof raw!=='object'||Array.isArray(raw)) return {ok:false,reason:'Variante cura incompleta.'};
    const override=raw as Record<string,unknown>;
    const when=override.when;
    if(
      Object.keys(override).some((k)=>!overrideAllowed.has(k))||
      !validAmount(override)||
      !when||typeof when!=='object'||Array.isArray(when)||
      Object.keys(when).length!==1
    ){
      return {ok:false,reason:'Variante cura incompleta.'};
    }
    const [key,value]=Object.entries(when)[0];
    let valid=false;
    if(key==='weather') valid=typeof value==='string'&&HEAL_WEATHER.has(value);
    else if(key==='weatherIn'){
      valid=Array.isArray(value)&&value.length>0&&value.length<=5&&value.every((v)=>typeof v==='string'&&HEAL_WEATHER.has(v));
    }else if(key==='terrain') valid=value==='grass';
    else if(key==='userAbility') valid=value==='mega-launcher';
    if(!valid) return {ok:false,reason:'Condizione cura non valida.'};
  }
  return {ok:true};
}

export function validateDamageWhen(when:unknown):{ok:true}|{ok:false;reason:string}{
  if(!when||typeof when!=='object'||Array.isArray(when)) return {ok:false,reason:'Condizione danno mancante.'};
  const entries=Object.entries(when as Record<string,unknown>);
  if(!entries.length||entries.length>4) return {ok:false,reason:'Condizione danno mancante.'};
  for(const [key,value] of entries){
    let valid=false;
    switch(key){
      case 'weather': valid=value==='snow'; break;
      case 'terrain': valid=typeof value==='string'&&['electric','grass','fairy','psychic'].includes(value); break;
      case 'userHasHeldItem':
      case 'targetHasStatusCondition':
      case 'userHasStatusAilment':
        valid=typeof value==='boolean'; break;
      case 'userWillEquals':
        valid=typeof value==='number'&&Number.isInteger(value)&&value>=0&&value<=100; break;
      case 'userWillAtMostFraction':
      case 'targetHpAtMostFraction':
        valid=Array.isArray(value)&&value.length===2&&
          Number.isInteger(value[0])&&Number.isInteger(value[1])&&
          value[0]>=0&&value[1]>0&&value[0]<=value[1]&&value[1]<=100;
        break;
      case 'targetConditionIn':
        valid=Array.isArray(value)&&value.length>0&&value.length<=12&&
          value.every((v)=>typeof v==='string'&&ALLOWED_CONDITIONS.has(v));
        break;
      case 'targetWeakToType':
        valid=value==='electric'||value==='fighting'; break;
      default:
        valid=false;
    }
    if(!valid) return {ok:false,reason:'Condizione danno non valida.'};
  }
  return {ok:true};
}

export function evaluateMechanicCondition(
  when:Readonly<Record<string,unknown>>,
  state:MechanicBattleState,
  user:MechanicParticipant,
  target:MechanicParticipant
):boolean{
  const weather=state.weather??null;
  const terrain=state.terrainType??null;
  for(const [key,value] of Object.entries(when)){
    let ok=false;
    switch(key){
      case 'weather':
        ok=weather===(typeof value==='string'?(WEATHER_ALIASES[value]??value):null);
        break;
      case 'weatherIn':
        ok=Array.isArray(value)&&value.some((v)=>weather===(typeof v==='string'?(WEATHER_ALIASES[v]??v):null));
        break;
      case 'terrain':
        ok=terrain===value;
        break;
      case 'userAbility':
        ok=typeof value==='string'&&hasAbility(user,value);
        break;
      case 'userHasHeldItem':
        ok=Boolean(user.heldItemName)===Boolean(value);
        break;
      case 'userWillEquals':
        ok=(user.willCurrent??-1)===value;
        break;
      case 'userWillAtMostFraction':
        if(Array.isArray(value)&&value.length===2){
          ok=(user.willCurrent??Number.MAX_SAFE_INTEGER)*Number(value[1])<=(user.willMax??0)*Number(value[0]);
        }
        break;
      case 'targetHpAtMostFraction':
        if(Array.isArray(value)&&value.length===2){
          ok=(target.hpCurrent??Number.MAX_SAFE_INTEGER)*Number(value[1])<=(target.hpMax??0)*Number(value[0]);
        }
        break;
      case 'targetConditionIn':{
        const known=statusKeys(target.statusCondition);
        ok=Array.isArray(value)&&value.some((v)=>typeof v==='string'&&known.includes(v));
        break;
      }
      case 'targetHasStatusCondition':{
        const known=statusKeys(target.statusCondition);
        const has=known.some((s)=>Object.prototype.hasOwnProperty.call(BATTLE_CONDITIONS,s));
        ok=has===value;
        break;
      }
      case 'userHasStatusAilment':{
        const known=statusKeys(user.statusCondition);
        const has=known.some((s)=>AILMENT_KEYS.has(s));
        ok=has===value;
        break;
      }
      case 'targetWeakToType':{
        const mod=typeModifier(
          String(value),
          target.types??'',
          {...(target.battleProfile?.typeOverrides??{})},
          true,
          false
        );
        ok=mod!==null&&mod>0;
        break;
      }
      default:
        ok=false;
    }
    if(!ok) return false;
  }
  return true;
}

export function computeMechanicDamageDice(
  rules:MoveMechanicsRules,
  state:MechanicBattleState,
  user:MechanicParticipant,
  target:MechanicParticipant
):{ok:true;dice:Record<string,number>;trace:ScaledDetail[]}|{ok:false;reason:string}{
  const dice:Record<string,number>={};
  const trace:ScaledDetail[]=[];
  for(const rule of listMoveMechanics(rules)){
    if(rule.kind==='damageDice'){
      if(!evaluateMechanicCondition(rule.when??{},state,user,target)) continue;
      let amount=rule.amount??0;
      for(const override of rule.overrides??[]){
        if(evaluateMechanicCondition(override.when??{},state,user,target)){
          amount=override.amount??amount;
        }
      }
      dice['Meccanica mossa']=(dice['Meccanica mossa']??0)+amount;
    }
    if(rule.kind==='damageReceivedThisTurn'){
      for(const member of Object.values(state.participants??{})){
        if((member.pokemonId??null)!==(user.dbId??null)) continue;
        const received=state.combatEffects?.[member.key]?.damageThisTurn?.[String(target.dbId??0)];
        if(received&&received.round===state.round&&received.turn===(state.turnSequence??0)){
          dice['Meccanica mossa']=(dice['Meccanica mossa']??0)+(rule.amount??0);
        }
      }
    }
    if(rule.kind==='damageDiceScaled'){
      const source=rule.source??'';
      if(
        (source==='userMissingHappiness'||source==='userHappiness')&&
        (typeof user.happiness!=='number'||!Number.isFinite(user.happiness)||user.happiness<0||user.happiness>5)
      ){
        return {ok:false,reason:'Manca il valore Felicità richiesto dalla mossa; il Master deve indicarlo.'};
      }
      let value=0;
      switch(source){
        case 'userMissingHp': value=Math.max(0,(user.hpMax??0)-(user.hpCurrent??0)); break;
        case 'targetMissingHp': value=Math.max(0,(target.hpMax??0)-(target.hpCurrent??0)); break;
        case 'userDexAboveTarget': value=Math.max(0,(user.stats?.dex??0)-(target.stats?.dex??0)); break;
        case 'targetDexAboveUser': value=Math.max(0,(target.stats?.dex??0)-(user.stats?.dex??0)); break;
        case 'userHappiness': value=Math.trunc(user.happiness as number); break;
        case 'userRaisedAttributes': value=user.battleRaisedAttributes??0; break;
        case 'targetRaisedAttributes': value=target.battleRaisedAttributes??0; break;
        case 'userMissingHappiness': value=Math.max(0,5-Math.trunc(user.happiness as number)); break;
        case 'targetHpAboveFour': value=Math.max(0,(target.hpCurrent??0)-4); break;
        case 'targetWeight50kg':{
          const w=mechanicWeight(target);
          if(!w.ok) return w;
          value=Math.floor(w.weight/50);
          break;
        }
        case 'userWeightAboveTarget50kg':{
          const uw=mechanicWeight(user);
          if(!uw.ok) return uw;
          const tw=mechanicWeight(target);
          if(!tw.ok) return tw;
          value=Math.floor(Math.max(0,uw.weight-tw.weight)/50);
          break;
        }
        default:
          value=0;
      }
      const perUnit=Math.trunc(rule.amountPerUnit??0);
      const maxMag=Math.trunc(rule.maxMagnitude??0);
      const amount=Math.min(maxMag,value*Math.abs(perUnit))*(perUnit<0?-1:1);
      dice['Meccanica mossa']=(dice['Meccanica mossa']??0)+amount;
      const line=logScaledDetail(source,amount);
      if(line) trace.push(line);
    }
  }
  return {ok:true,dice,trace};
}

export function computeMechanicHeal(
  rules:MoveMechanicsRules,
  state:MechanicBattleState,
  user:MechanicParticipant
):MechanicRule|null{
  const base=listMoveMechanics(rules,'heal')[0];
  if(!base) return null;
  let result:MechanicRule={...base};
  for(const override of base.overrides??[]){
    if(evaluateMechanicCondition(override.when??{},state,user,user)){
      result={
        ...result,
        ...(override.amount!==undefined?{amount:override.amount}:{}),
        ...(override.healClass!==undefined?{healClass:override.healClass}:{}),
      };
    }
  }
  return result;
}

export function mechanicRequiresCondition(rules:MoveMechanicsRules,target:MechanicParticipant):boolean{
  const known=statusKeys(target.statusCondition);
  for(const rule of listMoveMechanics(rules,'requiresCondition')){
    const condition=rule.condition??'';
    if(condition==='sleep'&&hasAbility(target,'comatose','sonno-assoluto')) continue;
    if(!known.includes(condition)) return false;
  }
  return true;
}

export function accuracyTraitModifier(state:MechanicBattleState,key:string,stat:string):number{
  const directions=state.statEffects?.[key]?.[stat];
  return (directions?.up?.amount??0)+(directions?.down?.amount??0);
}

export function contractEquals(expected:unknown,value:unknown):boolean{
  if(Array.isArray(expected)||Array.isArray(value)){
    if(!Array.isArray(expected)||!Array.isArray(value)||expected.length!==value.length) return false;
    return expected.every((part,index)=>contractEquals(part,value[index]));
  }
  if(expected&&typeof expected==='object'&&value&&typeof value==='object'){
    const eKeys=Object.keys(expected as Record<string,unknown>);
    const vKeys=Object.keys(value as Record<string,unknown>);
    if(eKeys.length!==vKeys.length) return false;
    for(const key of eKeys){
      if(!Object.prototype.hasOwnProperty.call(value,key)) return false;
      if(!contractEquals((expected as Record<string,unknown>)[key],(value as Record<string,unknown>)[key])){
        return false;
      }
    }
    return true;
  }
  return expected===value;
}
