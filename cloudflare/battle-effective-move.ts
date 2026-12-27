// Pure TypeScript port of pokelar_battle_effective_move, pokelar_battle_weight_ability_dice
// and pokelar_battle_absorbs_damage from public/api/battle_effects.php.
// Zero DB/PDO/network/filesystem/RNG access and zero input mutation.

import {typeKey} from './battle-rules.ts';
import {abilitySlugs} from './battle-held.ts';
import {hasMoveProperty,isSupportMove,type HeldMoveRules} from './battle-held-passives.ts';
import {listMoveMechanics,type MoveMechanicsRules} from './battle-move-mechanics.ts';
import {V6_ENVIRONMENTS,v6MoveSlug} from './battle-v6-helpers.ts';
import {activeTerrainType} from './battle-combat-modifiers.ts';

export type EffectiveMoveInput={
  type?:string;
  category?:string;
  typelessManeuver?:boolean;
  v6Environment?:string;
  naturalGiftType?:string;
  closeoutElectrified?:boolean;
  weatherNeverMiss?:boolean;
  abilityTypeDice?:Record<string,number>;
  abilityRanged?:boolean;
  [key:string]:unknown;
};

export type EffectiveMoveAttacker={
  dbId?:number|null;
  types?:string|null;
  formName?:string|null;
  species?:string|null;
  weightKg?:number|null;
  abilityWeight?:number|null;
  abilities?:readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[];
  heldEffects?:readonly {kind?:string;moveSlug?:string;moveType?:string}[];
};

export type EffectiveMoveState={
  terrainSuppressed?:boolean;
  fieldHasDamageTypeConversion?:boolean;
  weather?:string|null;
  effects?:Readonly<Record<string,{kind?:string;name?:string}>>;
  closeout?:Readonly<Record<string,{normalElectric?:boolean}>>;
};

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

function typeList(rawTypes:string):string[]{
  const out:string[]=[];
  for(const token of rawTypes.split(/[\s/,;|]+/u).filter(Boolean)){
    const key=typeKey(token);
    if(key&&!out.includes(key)) out.push(key);
  }
  return out;
}

const WEATHER_FIELD_ALIASES:Record<string,string>={
  sun:'sole-cocente',
  rain:'pioggia',
  sandstorm:'tempesta-di-sabbia',
  hail:'grandine',
  snow:'neve',
};

const SKIN_ABILITIES:readonly [string,string,string][]=[
  ['flying','Pellecielo','aerilate'],
  ['fairy','Pellefolletto','pixilate'],
  ['ice','Pellegelo','refrigerate'],
  ['electric','Pellelettro','galvanize'],
];

const ABSORBING_LABELS=new Set([
  'Assorbacqua',
  'Assorbivolt',
  'Pellearsa',
  'Mangiaterra',
]);

export function resolveEffectiveMove(opts:{
  state:EffectiveMoveState;
  move:EffectiveMoveInput;
  rules:HeldMoveRules&MoveMechanicsRules&{slug?:string};
  attacker?:EffectiveMoveAttacker;
}):EffectiveMoveInput{
  const {state,rules,attacker={}}=opts;
  const move:EffectiveMoveInput={...opts.move};
  if(move.typelessManeuver) return move;

  const typeRule=listMoveMechanics(rules,'damageMoveType')[0]?.source;
  if(typeRule==='typeless'){
    move.type='';
    return move;
  }
  if(typeof typeRule==='string'){
    const types=typeList(attacker.types??'');
    move.type=(typeRule==='secondary'?types[1]:undefined)??types[0]??'';
  }

  const v6Slug=v6MoveSlug(rules);
  if(v6Slug==='nature-s-power'&&move.v6Environment){
    const envType=V6_ENVIRONMENTS[move.v6Environment]?.[0];
    if(envType) move.type=envType;
  }

  const currentWeather=state.weather??'';
  for(const weatherRule of listMoveMechanics(rules,'weatherAccuracy')){
    const list=weatherRule.neverMissWeather;
    if(Array.isArray(list)){
      const normalized=list.map((w)=>WEATHER_FIELD_ALIASES[String(w)]??String(w));
      if(normalized.includes(currentWeather)) move.weatherNeverMiss=true;
    }
  }

  if(listMoveMechanics(rules,'terrainMoveType').length>0){
    const terrain=activeTerrainType(state);
    if(terrain) move.type=terrain;
  }
  if(move.naturalGiftType!==undefined) move.type=move.naturalGiftType;

  if(
    rules.slug==='aura-wheel'&&
    /panciavuota|hangry/.test(slugText(`${attacker.formName??''} ${attacker.species??''}`))
  ){
    move.type='dark';
  }

  if(rules.slug==='weather-ball'){
    switch(currentWeather){
      case 'sole-cocente':
      case 'desertico': move.type='fire'; break;
      case 'pioggia':
      case 'temporale': move.type='water'; break;
      case 'bufera':
      case 'grandine':
      case 'neve': move.type='ice'; break;
      case 'tempesta-di-sabbia': move.type='rock'; break;
      case 'vento-misterioso': move.type='flying'; break;
      default:
        move.type=move.type??'normal';
    }
  }

  for(const held of attacker.heldEffects??[]){
    if(held.kind==='changeMoveType'&&held.moveSlug&&held.moveSlug===rules.slug&&held.moveType){
      move.type=held.moveType;
    }
  }

  const original=typeKey(String(move.type??''));
  if(hasAbility(attacker,'normalize','normalita')){
    move.type='normal';
    move.abilityTypeDice={Normalità:1};
  }else if(
    hasMoveProperty(rules,'sonora','sound','sound-based')&&
    hasAbility(attacker,'liquid-voice','idrovoce')
  ){
    move.type='water';
  }else{
    for(const [targetType,label,slug] of SKIN_ABILITIES){
      if(
        (original!=='normal'&&original!==targetType)||
        !hasAbility(attacker,slug,slugText(label))
      ){
        continue;
      }
      move.type=targetType;
      if(original===targetType) move.abilityTypeDice={[label]:1};
      break;
    }
  }

  if(v6Slug==='secret-power') move.type='normal';

  const dbKey=String(attacker.dbId??0);
  if(
    state.fieldHasDamageTypeConversion&&
    !isSupportMove(move)&&
    typeKey(String(move.type??''))==='normal'&&
    v6Slug!=='secret-power'
  ){
    move.type='electric';
  }
  if(
    !isSupportMove(move)&&
    state.closeout?.[dbKey]?.normalElectric&&
    typeKey(String(move.type??''))==='normal'
  ){
    move.type='electric';
  }
  if(move.closeoutElectrified) move.type='electric';
  if(hasAbility(attacker,'long-reach','distacco')) move.abilityRanged=true;

  return move;
}

export function weightAbilityDice(
  rules:MoveMechanicsRules&{slug?:string},
  attacker:EffectiveMoveAttacker,
  target:EffectiveMoveAttacker
):{ok:true;dice:number}|{ok:false;reason:string}{
  for(const rule of listMoveMechanics(rules,'damageDiceScaled')){
    if(rule.source==='targetWeight50kg'||rule.source==='userWeightAboveTarget50kg'){
      return {ok:true,dice:0};
    }
  }
  const slug=rules.slug??'';
  const relative=slug==='heat-crash'||slug==='heavy-slam';
  if(!relative&&slug!=='grass-knot'&&slug!=='low-kick'){
    return {ok:true,dice:0};
  }
  const affected=relative?[attacker,target]:[target];
  const weights:number[]=[];
  let changed=false;
  for(const card of affected){
    let weight=card.weightKg??null;
    if(hasAbility(card,'heavy-metal','metalpesante','light-metal','metalleggero')){
      if(card.abilityWeight===null||card.abilityWeight===undefined){
        return {ok:false,reason:'Il Master deve indicare il peso effettivo con la scelta dell’abilità.'};
      }
      weight=card.abilityWeight;
      changed=true;
    }
    if(weight===null) return {ok:true,dice:0};
    weights.push(weight);
  }
  if(!changed) return {ok:true,dice:0};
  const diff=relative?weights[0]-weights[1]:weights[0];
  return {ok:true,dice:Math.min(4,Math.floor(Math.max(0,diff)/50))};
}

export function absorbsDamageByAbility(abilityLabel:string|null|undefined):boolean{
  return typeof abilityLabel==='string'&&ABSORBING_LABELS.has(abilityLabel);
}
