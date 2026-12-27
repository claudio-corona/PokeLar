// Pure TypeScript port of pokelar_battle_breaks_effects, pokelar_battle_attack_effect
// and pokelar_battle_ground_immune from public/api/battle_effects.php.
// Zero DB/PDO/network/filesystem/RNG access and zero input mutation.

import {typeKey,typeModifier} from './battle-rules.ts';
import {abilitySlugs} from './battle-held.ts';
import {hasMoveProperty,isSupportMove,heldBonus,type HeldCarrier,type HeldMoveRules} from './battle-held-passives.ts';
import {logTypeTrace,type TypeTrace} from './battle-log-details.ts';
import {listMoveMechanics,type MoveMechanicsRules} from './battle-move-mechanics.ts';

export type EffectivenessMove={
  type?:string;
  category?:string;
  typelessManeuver?:boolean;
  closeoutIdentified?:boolean;
  closeoutMiracleEye?:boolean;
  [key:string]:unknown;
};

export type EffectivenessPokemon=HeldCarrier&{
  dexNumber?:string|number|null;
  species?:string|null;
  types?:string|null;
  hpCurrent?:number;
  hpMax?:number;
  abilities?:readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[];
  battleProfile?:{typeOverrides?:Readonly<Record<string,number|'immune'>>};
  battleGroundVulnerable?:boolean;
  battleAirborne?:boolean;
  battleGravity?:boolean;
  battleGrounded?:boolean;
  battleFireWeakness?:boolean;
};

export type EffectivenessRules=HeldMoveRules&MoveMechanicsRules&{
  slug?:string;
  closeoutMode?:Readonly<Record<string,string>>;
};

export type AttackEffectivenessResult={
  modifier:number|null;
  immunity:string|null;
  typeTrace?:TypeTrace;
};

const TYPE_ABILITY_IMMUNITIES:Readonly<Record<string,readonly [string,string][]>>={
  electric:[
    ['Parafulmine','lightning-rod'],
    ['Elettrorapid','motor-drive'],
    ['Assorbivolt','volt-absorb'],
  ],
  grass:[['Mangiaerba','sap-sipper']],
  ground:[['Mangiaterra','earth-eater']],
  fire:[['Bentostato','well-baked-body']],
  water:[
    ['Acquascolo','storm-drain'],
    ['Idrorinforzo','water-compaction'],
    ['Assorbacqua','water-absorb'],
    ['Pellearsa','dry-skin'],
  ],
};

function slugText(raw:string):string{
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g,'')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g,'-')
    .replace(/^-+|-+$/g,'');
}

function hasAbility(pokemon:EffectivenessPokemon,...slugs:string[]):boolean{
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

function hasType(pokemon:EffectivenessPokemon,expected:string):boolean{
  const key=typeKey(expected)??expected.toLowerCase();
  return typeList(pokemon.types??'').includes(key);
}

function closeoutMode(rules:EffectivenessRules,key:string):string|null{
  if(rules.closeoutMode&&typeof rules.closeoutMode[key]==='string'){
    return rules.closeoutMode[key];
  }
  const entry=listMoveMechanics(rules,key)[0];
  return typeof entry?.mode==='string'?entry.mode:null;
}

export function breaksAbilityEffects(pokemon:EffectivenessPokemon):boolean{
  return hasAbility(pokemon,'teravolt','turboblaze','piroturbina');
}

export function isGroundImmune(pokemon:EffectivenessPokemon):boolean{
  if(pokemon.battleGroundVulnerable||pokemon.battleGravity) return false;
  if(heldBonus(pokemon,'removeTypeImmunity',{type:'ground'})) return false;
  if(heldBonus(pokemon,'typeImmunity',{type:'ground'})) return true;
  if(hasAbility(pokemon,'levitate','levitazione','earth-eater','mangiaterra')) return true;
  const overrides={...(pokemon.battleProfile?.typeOverrides??{})};
  return typeModifier('ground',pokemon.types??'',overrides)===null;
}

export function attackEffectiveness(opts:{
  move:EffectivenessMove;
  target:EffectivenessPokemon;
  attacker:EffectivenessPokemon;
  rules?:EffectivenessRules;
  hostile?:boolean;
  captureTrace?:boolean;
}):AttackEffectivenessResult{
  const {move,target,attacker,rules={},hostile=true,captureTrace=false}=opts;
  const breaker=hostile&&breaksAbilityEffects(attacker);

  if(closeoutMode(rules,'immunityBypass')==='all'){
    return {modifier:0,immunity:null};
  }
  if(
    !breaker&&
    hasMoveProperty(rules,'sonora','sound','sound-based')&&
    hasAbility(target,'soundproof','antisuono')&&
    (isSupportMove(move)||!hostile||!hasAbility(attacker,'mold-breaker','rompiforma'))
  ){
    return {modifier:null,immunity:'Antisuono'};
  }
  if(isSupportMove(move)||move.typelessManeuver){
    return {modifier:0,immunity:null};
  }

  const attackTypeRaw=String(move.type??'');
  const type=typeKey(attackTypeRaw);
  const bypass=closeoutMode(rules,'immunityBypass');
  const roostGround=type==='ground'&&(Boolean(target.battleGroundVulnerable)||bypass==='type');

  if(type==='ground'&&!roostGround&&target.battleAirborne){
    return {modifier:null,immunity:'Sospensione'};
  }
  if(!roostGround&&heldBonus(target,'typeImmunity',move,rules)){
    return {modifier:null,immunity:'Strumento tenuto'};
  }

  let types=String(target.types??'');
  if(type==='ground'&&(target.battleGravity||target.battleGrounded||bypass==='type')){
    types=types
      .split(/[\s/,;|]+/u)
      .filter((name)=>Boolean(name)&&typeKey(name)!=='flying')
      .join('/');
  }

  const overrides={...(target.battleProfile?.typeOverrides??{})};
  const ignoreChartImmunities=heldBonus(target,'removeTypeImmunities',move,rules)>0;
  let modifier:number|null=typeModifier(attackTypeRaw,types,overrides,true,ignoreChartImmunities);
  const typeTrace=captureTrace
    ?logTypeTrace(attackTypeRaw,types,overrides,ignoreChartImmunities,modifier)
    :undefined;

  for(const timed of listMoveMechanics(rules,'ongoingDamage')){
    const direct=timed.directTypeRule as {types?:readonly string[]}|undefined;
    if(modifier!==null&&direct?.types){
      for(const targetType of direct.types){
        if(hasType(target,targetType)){
          modifier=1;
          break;
        }
      }
    }
  }

  if(rules.slug==='flying-press'){
    const second=typeModifier('flying',types,overrides,true,ignoreChartImmunities);
    modifier=modifier===null||second===null?null:Math.max(-2,Math.min(2,modifier+second));
  }

  if(modifier===null&&move.closeoutIdentified&&type){
    const tList=typeList(types);
    if(
      (type==='ghost'&&(tList.includes('normal')||tList.includes('fighting')))||
      ((type==='normal'||type==='fighting')&&hasType(target,'ghost'))
    ){
      const filtered=tList.filter((t)=>
        type==='ghost'?(t!=='normal'&&t!=='fighting'):t!=='ghost'
      );
      modifier=typeModifier(type,filtered.join('/'));
    }
  }

  if(modifier===null&&type==='psychic'&&move.closeoutMiracleEye){
    const filtered=typeList(types).filter((t)=>t!=='dark');
    modifier=typeModifier('psychic',filtered.join('/'));
  }

  if(
    modifier===null&&
    (type==='normal'||type==='fighting')&&
    hasAbility(attacker,'scrappy','nervisaldi','mind-s-eye','occhio-interiore')&&
    hasType(target,'ghost')
  ){
    if(hasAbility(attacker,'mind-s-eye','occhio-interiore')){
      modifier=0;
    }else{
      const other=types
        .split(/[\s/,;|]+/u)
        .filter((name)=>Boolean(name)&&typeKey(name)!=='ghost');
      modifier=typeModifier(type,other.join('/'),overrides,true,ignoreChartImmunities);
    }
  }

  if(modifier===null&&bypass==='type') modifier=0;
  if(modifier!==null&&type==='fire'&&target.battleFireWeakness) modifier=Math.max(1,modifier);

  if(modifier!==null&&closeoutMode(rules,'closeoutHit')==='freezeDry'&&hasType(target,'water')){
    const other=typeList(types).filter((t)=>t!=='water');
    modifier=Math.min(2,1+(typeModifier('ice',other.join('/'),{},true,ignoreChartImmunities)??0));
  }

  if(modifier!==null&&closeoutMode(rules,'closeoutPool')==='superEffective'){
    modifier=Math.max(1,modifier);
  }

  const remove=roostGround||heldBonus(target,'removeTypeImmunity',move,rules)>0;
  if(remove&&modifier===null) modifier=0;

  if(modifier===null&&type==='poison'&&hasAbility(attacker,'corrosion','corrosione')) modifier=0;
  if(modifier!==null&&modifier<0&&hasAbility(attacker,'tinted-lens','lentifume')) modifier++;
  if(hasAbility(attacker,'corrosion','corrosione')&&type==='poison'){
    return {modifier,immunity:null,...(typeTrace?{typeTrace}:{})};
  }

  if(breaker||(hostile&&hasAbility(attacker,'mold-breaker','rompiforma'))){
    return {modifier:modifier??0,immunity:null,...(typeTrace?{typeTrace}:{})};
  }

  let immunity:string|null=null;
  if(!remove&&type==='ground'&&hasAbility(target,'levitate','levitazione')) immunity='Levitazione';
  if(type==='fire'&&hasAbility(target,'flash-fire','fuocardore')) immunity='Fuocardore';

  const abilEntries=type?TYPE_ABILITY_IMMUNITIES[type]??[]:[];
  for(const [label,slug] of abilEntries){
    if(
      bypass!=='type'&&
      (!remove||(slug==='earth-eater'&&Boolean(target.battleGravity)))&&
      hasAbility(target,slug,slugText(label))
    ){
      immunity=label;
      break;
    }
  }

  if(immunity===null&&modifier!==null&&modifier<=0&&hasAbility(target,'wonder-guard','magidifesa')){
    immunity='Magidifesa';
  }

  if(
    immunity===null&&
    (target.hpCurrent??-1)===(target.hpMax??0)&&
    hasAbility(target,'tera-shell','teraguscio')&&
    (
      Number.parseInt(String(target.dexNumber??'').replace(/^#+/,''),10)===1024||
      slugText(String(target.species??'')).startsWith('terapagos')
    )
  ){
    return {modifier:-1,immunity:null,...(typeTrace?{typeTrace}:{})};
  }

  return {
    modifier:immunity!==null?null:modifier,
    immunity,
    ...(typeTrace?{typeTrace}:{}),
  };
}
