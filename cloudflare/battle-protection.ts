import {abilitySlugs} from './battle-held.ts';
import {hasMoveProperty,itemMoveCategory,type HeldMoveRef,type HeldMoveRules} from './battle-held-passives.ts';

/**
 * Pure TypeScript port of battle protection, bypass, and Substitute helpers from:
 * - public/api/battle_protection.php
 * - Pure predicates referenced from battle_effects.php, battle_catalog_moves.php,
 *   battle_closeout_moves.php, and battle_move_profiles.php
 *
 * No D1, R2, network, filesystem or RNG access. Never mutates inputs.
 */

export type ProtectionMechanic={kind:string;mode?:string|number;layers?:readonly string[];ignoreProtection?:boolean}&Record<string,unknown>;

export type ProtectionMoveRules=HeldMoveRules&{
  mechanicsProfile?:{mechanics?:readonly ProtectionMechanic[]}|null;
};

export type ProtectionMoveRef=HeldMoveRef&{
  chargeRelease?:boolean;
};

export type ProtectionActor={
  key:string;
  team:string;
  pokemonId?:number|null;
  abilities?:readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[];
};

export type ProtectionFieldEffect={
  key?:string;
  kind:string;
  name:string;
  team:string;
  protectionStage?:string|null;
  protectedKey?:string|null;
  targetPokemonId?:number|null;
  hp?:number;
  defenses?:{defense?:number;specialDefense?:number};
  [key:string]:unknown;
};

export type ProtectionFieldState={
  terrainSuppressed?:boolean;
  effects?:Readonly<Record<string,ProtectionFieldEffect>>;
};

export type SubstituteDamageResult={
  effects:Record<string,ProtectionFieldEffect>;
  before:number;
  after:number;
  delta:number;
  broken:boolean;
};

export type SubstituteTransferResult={
  effects:Record<string,ProtectionFieldEffect>;
  transferred:boolean;
  key:string|null;
};

const BYPASSABLE_KINDS=new Set<string>(['Barriera','Copertura','Sostituto']);

function cloneEffects(effects:Readonly<Record<string,ProtectionFieldEffect>>|undefined):Record<string,ProtectionFieldEffect>{
  const out:Record<string,ProtectionFieldEffect>={};
  if(!effects)return out;
  for(const [k,v] of Object.entries(effects)){
    out[k]={...v,...(v.defenses?{defenses:{...v.defenses}}:{})};
  }
  return out;
}

/** Mirror of pokelar_battle_mechanics from public/api/battle_move_profiles.php. */
export function battleMechanics(rules:ProtectionMoveRules|null|undefined,kind=''):ProtectionMechanic[]{
  const all=rules?.mechanicsProfile?.mechanics??[];
  if(!Array.isArray(all))return [];
  if(!kind)return all.map(m=>({...m}));
  return all.filter(m=>m?.kind===kind).map(m=>({...m}));
}

/** Mirror of pokelar_battle_closeout_mode from public/api/battle_closeout_moves.php. */
export function battleCloseoutMode(rules:ProtectionMoveRules|null|undefined,kind:string):string|number|null{
  const mode=battleMechanics(rules,kind)[0]?.mode;
  return typeof mode==='string'||typeof mode==='number'?mode:null;
}

/** Mirror of pokelar_battle_pierces_layer from public/api/battle_catalog_moves.php. */
export function battlePiercesLayer(rules:ProtectionMoveRules|null|undefined,layer:string):boolean{
  const layers=battleMechanics(rules,'pierceBattleProtection')[0]?.layers;
  return Array.isArray(layers)&&layers.includes(layer);
}

/** Mirror of pokelar_battle_breaks_effects from public/api/battle_effects.php. */
export function battleBreaksEffects(attacker:Pick<ProtectionActor,'abilities'>|null|undefined):boolean{
  const slugs=abilitySlugs(attacker?.abilities);
  return slugs.includes('teravolt')||slugs.includes('turboblaze')||slugs.includes('piroturbina');
}

/** Mirror of pokelar_battle_is_close_physical from public/api/battle_effects.php. */
export function battleIsClosePhysical(
  move:HeldMoveRef|null|undefined,
  rules:HeldMoveRules|null|undefined,
  attacker:Pick<ProtectionActor,'abilities'>|null|undefined
):boolean{
  if(itemMoveCategory(move)!=='physical')return false;
  if(hasMoveProperty(rules,'a-distanza','ranged'))return false;
  const slugs=abilitySlugs(attacker?.abilities);
  return !slugs.includes('long-reach')&&!slugs.includes('distacco');
}

/** Mirror of pokelar_battle_bypasses_protection from public/api/battle_protection.php. */
export function bypassesProtection(
  attacker:Pick<ProtectionActor,'abilities'>|null|undefined,
  move:ProtectionMoveRef|null|undefined,
  rules:ProtectionMoveRules|null|undefined,
  hostile:boolean
):boolean{
  if(rules?.slug==='sonic-boom')return true;
  if(battleCloseoutMode(rules,'immunityBypass')==='all'||battleCloseoutMode(rules,'closeoutHit')==='futureSight')return true;
  if(hasMoveProperty(rules,'sonora','sound','sound-based'))return true;
  const charge=battleMechanics(rules,'charge')[0];
  if(move?.chargeRelease&&charge?.ignoreProtection)return true;
  if(!hostile)return false;
  if(battleBreaksEffects(attacker))return true;
  const slugs=abilitySlugs(attacker?.abilities);
  if(slugs.includes('infiltrator')||slugs.includes('intrapasso'))return true;
  return (slugs.includes('unseen-fist')||slugs.includes('pugni-invisibili'))&&battleIsClosePhysical(move,rules,attacker);
}

/** Mirror of pokelar_battle_field_protection from public/api/battle_protection.php. */
export function fieldProtection(
  state:ProtectionFieldState,
  target:Pick<ProtectionActor,'key'|'team'>,
  attacker:Pick<ProtectionActor,'abilities'>,
  move:ProtectionMoveRef,
  rules:ProtectionMoveRules,
  stage:string
):string|null{
  if(state.terrainSuppressed||battleBreaksEffects(attacker))return null;
  const bypass=bypassesProtection(attacker,move,rules,true);
  for(const effect of Object.values(state.effects??{})){
    if((effect.protectionStage??null)!==stage||effect.team!==target.team)continue;
    if(effect.protectedKey&&effect.protectedKey!==target.key)continue;
    if(bypass&&BYPASSABLE_KINDS.has(effect.kind))continue;
    if(effect.kind==='Barriera'&&battlePiercesLayer(rules,'forceField'))continue;
    return effect.name;
  }
  return null;
}

/** Mirror of pokelar_battle_substitute_key from public/api/battle_protection.php. */
export function substituteKey(
  state:ProtectionFieldState,
  target:Pick<ProtectionActor,'key'>
):string|null{
  if(state.terrainSuppressed)return null;
  for(const [id,effect] of Object.entries(state.effects??{})){
    if(effect.kind==='Sostituto'&&effect.protectedKey===target.key&&(effect.hp??0)>0){
      return id;
    }
  }
  return null;
}

/** Pure non-mutating port of pokelar_battle_damage_substitute. */
export function damageSubstitute(
  effects:Readonly<Record<string,ProtectionFieldEffect>>,
  key:string,
  damage:number
):SubstituteDamageResult{
  const next=cloneEffects(effects);
  const current=Object.hasOwn(next,key)?next[key]:undefined;
  const before=typeof current?.hp==='number'?current.hp:0;
  if(!current){
    return {effects:next,before:0,after:0,delta:0,broken:false};
  }
  const after=Math.max(0,before-damage);
  const broken=after===0;
  if(broken)delete next[key];
  else next[key]={...current,hp:after};
  return {effects:next,before,after,delta:after-before,broken};
}

/** Pure non-mutating port of pokelar_battle_transfer_substitute. */
export function transferSubstitute(
  state:ProtectionFieldState,
  from:Pick<ProtectionActor,'key'>,
  to:Pick<ProtectionActor,'key'|'team'|'pokemonId'>,
  liveDefenses:{defense?:number;specialDefense?:number}={}
):SubstituteTransferResult{
  const next=cloneEffects(state.effects);
  const previousKey=substituteKey(state,from);
  if(previousKey===null){
    return {effects:next,transferred:false,key:null};
  }
  const record=next[previousKey];
  const replacedKey=substituteKey(state,to);
  delete next[previousKey];
  if(replacedKey!==null)delete next[replacedKey];
  const key=`substitute:${to.key}`;
  const defenses:{defense?:number;specialDefense?:number}={};
  if(typeof liveDefenses.defense==='number')defenses.defense=liveDefenses.defense;
  if(typeof liveDefenses.specialDefense==='number')defenses.specialDefense=liveDefenses.specialDefense;
  next[key]={
    ...record,
    key,
    protectedKey:to.key,
    targetPokemonId:to.pokemonId??null,
    team:to.team,
    defenses
  };
  return {effects:next,transferred:true,key};
}
