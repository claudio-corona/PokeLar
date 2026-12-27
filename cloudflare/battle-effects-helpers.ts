// Pure TypeScript port of remaining pure helpers from public/api/battle_effects.php.
// Zero DB/PDO/network/filesystem/RNG access and zero input mutation.

import {effectiveBattleSuccesses,statusKeyFromLabel,typeKey,type BattleRoll} from './battle-rules.ts';
import {abilitySlugs} from './battle-held.ts';
import {hasMoveProperty,isSupportMove,type HeldMoveRules} from './battle-held-passives.ts';
import {listMoveMechanics,type MoveMechanicsRules} from './battle-move-mechanics.ts';
import {isCriticalBlocked,type AbilityCombatPokemon} from './battle-ability-combat.ts';

function slugText(raw:string):string{
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g,'')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g,'-')
    .replace(/^-+|-+$/g,'');
}

function hasAbility(
  pokemon:{abilities?:readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[]},
  ...slugs:string[]
):boolean{
  const active=abilitySlugs(pokemon.abilities);
  return slugs.some((s)=>active.includes(s));
}

function statusKeys(raw:string|null|undefined):string[]{
  if(!raw) return [];
  return raw
    .split(/[,;/|]+/)
    .map((part)=>part.trim())
    .filter(Boolean)
    .map((part)=>statusKeyFromLabel(part));
}

export function isClosePhysicalMove(
  move:{category?:string},
  rules:HeldMoveRules,
  attacker:AbilityCombatPokemon
):boolean{
  const cat=slugText(String(move.category??''));
  return (
    (cat==='physical'||cat==='fisico'||cat==='fisica')&&
    !hasMoveProperty(rules,'a-distanza','ranged')&&
    !hasAbility(attacker,'long-reach','distacco')
  );
}

export function analyticBonus(opts:{
  attacker:AbilityCombatPokemon;
  sourceInitiative?:number|null;
  victimInitiative?:number|null;
  move:{category?:string};
}):number{
  const {attacker,sourceInitiative,victimInitiative,move}=opts;
  if(
    isSupportMove(move)||
    sourceInitiative===null||sourceInitiative===undefined||
    victimInitiative===null||victimInitiative===undefined
  ){
    return 0;
  }
  return sourceInitiative<victimInitiative&&hasAbility(attacker,'analytic','ponderazione')?1:0;
}

export function forcedCriticalBonus(opts:{
  attacker:AbilityCombatPokemon;
  target:AbilityCombatPokemon;
  sourceTeam?:string;
  victimTeam?:string;
  move:{category?:string;declineCritical?:boolean};
  rules?:MoveMechanicsRules;
}):number{
  const {attacker,target,sourceTeam,victimTeam,move,rules={}}=opts;
  if(isSupportMove(move)||move.declineCritical||isCriticalBlocked(target)) return 0;
  const intrinsic=listMoveMechanics(rules,'forcedCritical').length>0;
  const targetStatuses=statusKeys(target.statusCondition);
  const merciless=
    sourceTeam!==victimTeam&&
    hasAbility(attacker,'merciless','spietatezza')&&
    (targetStatuses.includes('poison')||targetStatuses.includes('toxic'));
  if(!intrinsic&&!merciless) return 0;
  return hasAbility(attacker,'sniper','cecchino')?3:2;
}

export function applyUnawareTarget<T extends {
  stats?:Readonly<Record<string,number|undefined>>;
  derived?:Readonly<Record<string,unknown>>;
}>(live:T,base:{stats?:Readonly<Record<string,number|undefined>>}):T{
  const derived:Record<string,unknown>={...(live.derived??{})};
  const specialAttr=(derived.defenseMode??'tabletop')==='tabletop'?'vit':'ins';
  const pairs:readonly [string,string][]=[['defense','vit'],['specialDefense',specialAttr]];
  for(const [defKey,attrKey] of pairs){
    const curDef=derived[defKey];
    const liveAttr=live.stats?.[attrKey];
    const baseAttr=base.stats?.[attrKey];
    if(typeof curDef==='number'&&typeof liveAttr==='number'&&typeof baseAttr==='number'){
      derived[defKey]=Math.max(0,curDef+baseAttr-liveAttr);
    }
  }
  return {
    ...live,
    derived,
    stats:{...(base.stats??{})},
  };
}

export function hasActiveIceFace(pokemon:{
  dexNumber?:string|number|null;
  species?:string|null;
  abilities?:readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[];
}):boolean{
  const dex=Number.parseInt(String(pokemon.dexNumber??'').replace(/^#+/,''),10);
  if(dex!==875) return false;
  if(!hasAbility(pokemon,'ice-face','gelofaccia')) return false;
  return !slugText(String(pokemon.species??'')).includes('no-ice');
}

export type CopyableAbility={
  slug?:string;
  name?:string;
  nameEn?:string;
  type?:string|null;
  isActive?:boolean;
  [key:string]:unknown;
};

export function firstCopyableAbility(pokemon:{
  abilities?:readonly CopyableAbility[];
}):CopyableAbility|null{
  for(const ability of pokemon.abilities??[]){
    if(!ability.isActive) continue;
    const typeSlug=slugText(String(ability.type??''));
    if(typeSlug==='unica'||typeSlug==='unique') continue;
    const slugs=abilitySlugs([ability]);
    if(slugs.includes('multitype')||slugs.includes('multitipo')) continue;
    return {...ability};
  }
  return null;
}

export function contactDamageAbility(
  move:{category?:string},
  rules:HeldMoveRules,
  attacker:AbilityCombatPokemon,
  target:AbilityCombatPokemon
):'Cartavetro'|'Spineferrate'|null{
  if(!isClosePhysicalMove(move,rules,attacker)) return null;
  if(hasAbility(target,'rough-skin','cartavetro')) return 'Cartavetro';
  if(hasAbility(target,'iron-barbs','spineferrate')) return 'Spineferrate';
  return null;
}

export function targetEffectiveAccuracy(action:{
  roll:BattleRoll;
  targets:readonly string[];
  originalTargets?:readonly string[];
  move?:{targetAccuracyPenalties?:Readonly<Record<string,number>>};
},targetKey:string):number{
  const successes=effectiveBattleSuccesses(action.roll);
  const original=action.originalTargets??action.targets;
  if(original.length<=1) return successes;
  const penalty=action.move?.targetAccuracyPenalties?.[targetKey]??0;
  return Math.max(0,successes-penalty);
}

export function isBattleNight(effects:Readonly<Record<string,{name?:string}>>|undefined):boolean{
  for(const effect of Object.values(effects??{})){
    const s=slugText(String(effect.name??''));
    if(s==='notte'||s==='night') return true;
  }
  return false;
}

export function canTriggerStakeout(opts:{
  sourceKey:string;
  sourceTeam:string;
  victimKey:string;
  victimTeam:string;
  attacker:AbilityCombatPokemon;
  switchGeneration?:number;
  stakeoutUsed?:number;
}):boolean{
  if(opts.sourceTeam===opts.victimTeam||!hasAbility(opts.attacker,'stakeout','sorveglianza')){
    return false;
  }
  return (opts.switchGeneration??0)>(opts.stakeoutUsed??0);
}

export function filterTargetDefenseOptions(
  move:{abilityCannotEvadeTargets?:readonly string[]},
  targetKey:string,
  options:readonly string[]
):string[]{
  if(move.abilityCannotEvadeTargets?.includes(targetKey)){
    return options.filter((opt)=>opt!=='evade');
  }
  return [...options];
}

export function applyDefeatistStats<T extends {
  stats?:Readonly<Record<string,number|undefined>>;
  derived?:Readonly<Record<string,unknown>>;
}>(pokemon:T):T{
  const stats:Record<string,number|undefined>={...(pokemon.stats??{})};
  const derived:Record<string,unknown>={...(pokemon.derived??{})};
  for(const stat of ['str','spe'] as const){
    const before=stats[stat];
    if(before===undefined) continue;
    const after=Math.max(1,before-2);
    stats[stat]=after;
    const clashKey=stat==='str'?'physicalClash':'specialClash';
    if(typeof derived[clashKey]==='number'){
      derived[clashKey]=Math.max(0,(derived[clashKey] as number)+after-before);
    }
  }
  return {...pokemon,stats,derived};
}

export function planDrawInBoost(opts:{
  hpCurrent:number;
  abilities?:readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[];
  moveType?:string;
  existingAbilityStats?:Readonly<Record<string,unknown>>;
}):{label:string;abilityKey:string;statPatch:{spe:1}}|null{
  if(opts.hpCurrent<=0) return null;
  const moveType=typeKey(String(opts.moveType??''));
  let entry:[string,string,string]|null=null;
  if(moveType==='electric') entry=['lightning-rod','parafulmine','Parafulmine'];
  else if(moveType==='water') entry=['storm-drain','acquascolo','Acquascolo'];
  if(!entry) return null;
  const [ability,alias,label]=entry;
  if(!hasAbility({abilities:opts.abilities},ability,alias)) return null;
  if(opts.existingAbilityStats&&Object.prototype.hasOwnProperty.call(opts.existingAbilityStats,ability)){
    return null;
  }
  return {label,abilityKey:ability,statPatch:{spe:1}};
}

export function applyTerrainEffect<T extends {kind?:string;name?:string;[key:string]:unknown}>(opts:{
  terrainSuppressed?:boolean;
  effects?:Readonly<Record<string,T>>;
  name:string;
  rounds:number|null;
  team?:string;
  owner?:string|null;
}):{changed:boolean;nextEffects:Record<string,T|Record<string,unknown>>}{
  const prev={...(opts.effects??{})};
  if(opts.terrainSuppressed) return {changed:false,nextEffects:prev};
  const nextSlug=slugText(opts.name);
  for(const existing of Object.values(prev)){
    if(existing.kind==='Terreno'&&slugText(String(existing.name??''))===nextSlug){
      return {changed:false,nextEffects:prev};
    }
  }
  const next:Record<string,T|Record<string,unknown>>={};
  for(const [k,v] of Object.entries(prev)){
    if(v.kind!=='Terreno') next[k]={...v};
  }
  next['managed-terrain']={
    key:'managed-terrain',
    kind:'Terreno',
    name:opts.name,
    rounds:opts.rounds,
    team:opts.team??'',
    secret:false,
    owner:opts.owner??null,
  };
  return {changed:true,nextEffects:next};
}
