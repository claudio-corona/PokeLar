import {typeKey} from './battle-rules.ts';
import {hasMoveProperty} from './battle-held-passives.ts';
import {battleMechanics,type ProtectionMoveRules} from './battle-protection.ts';

/**
 * Pure TypeScript port of move extension validation, type list helpers, user guards,
 * and recipient filtering from public/api/battle_move_extensions.php.
 *
 * No D1, R2, network, filesystem or RNG access. Never mutates inputs.
 */

export const MOVE_EXTENSION_KINDS=[
  'otherAllies','clearAilments','recipientTypes','moveSelfDamage',
  'forbidUserType','stackStat','sceneMoveBoost','cureTargetOnHit',
  'damageDefense','damageHpFloor','sunWaterDamage','damageMoveType',
  'sceneType','sceneBlock'
] as const;

export type MoveExtensionKind=(typeof MOVE_EXTENSION_KINDS)[number];

export type MoveExtensionValidationResult=
  |{status:'ok'}
  |{status:'invalid';reason:string};

export type MoveExtensionAccessResult=
  |{status:'ok'}
  |{status:'blocked';reason:string};

export type ExtensionCard={
  dbId?:number|null;
  types?:string|null;
};

export type ExtensionMember={
  key:string;
  team:string;
  pokemonId?:number|null;
};

export type ExtensionState={
  moveTypeChanges?:Readonly<Record<string,{add?:string;replace?:string}>>;
  moveSoundLocks?:Readonly<Record<string,boolean>>;
  participants?:Readonly<Record<string,Pick<ExtensionMember,'key'|'team'>>>;
};

const EXTENSION_PARAMETERS:Readonly<Record<MoveExtensionKind,readonly string[]>>={
  otherAllies:[],
  clearAilments:[],
  sunWaterDamage:[],
  recipientTypes:['types','allActive','includeUser'],
  moveSelfDamage:['amount'],
  forbidUserType:['type'],
  stackStat:['limit'],
  sceneMoveBoost:['effect'],
  cureTargetOnHit:['condition'],
  damageDefense:['defense'],
  damageHpFloor:['minimum'],
  damageMoveType:['source'],
  sceneType:['mode','type'],
  sceneBlock:['recipients']
};

function isPlainObject(value:unknown):value is Record<string,unknown>{
  if(value===null||typeof value!=='object'||Array.isArray(value))return false;
  const proto=Object.getPrototypeOf(value);
  return proto===Object.prototype||proto===null;
}

function stringListEquals(value:unknown,expected:readonly string[]):boolean{
  if(!Array.isArray(value)||value.length!==expected.length)return false;
  for(let i=0;i<expected.length;i++)if(value[i]!==expected[i])return false;
  return true;
}

/** Pure port of pokelar_battle_validate_move_extension. */
export function validateMoveExtension(rule:unknown):MoveExtensionValidationResult{
  if(!isPlainObject(rule)||typeof rule.kind!=='string'||!Object.hasOwn(EXTENSION_PARAMETERS,rule.kind)){
    return {status:'invalid',reason:'Profilo delle mosse aggiuntive non valido.'};
  }
  const kind=rule.kind as MoveExtensionKind;
  const allowedKeys=new Set<string>(['kind',...EXTENSION_PARAMETERS[kind]]);
  if(Object.keys(rule).some(k=>!allowedKeys.has(k))){
    return {status:'invalid',reason:'Profilo delle mosse aggiuntive non valido.'};
  }

  let valid=false;
  switch(kind){
    case 'otherAllies':
    case 'clearAilments':
    case 'sunWaterDamage':
      valid=true;
      break;
    case 'recipientTypes':{
      const typesOk=stringListEquals(rule.types,['grass'])||
        stringListEquals(rule.types,['electric','steel'])||
        stringListEquals(rule.types,['dragon']);
      const allActiveOk=!Object.hasOwn(rule,'allActive')||
        (rule.allActive===true&&stringListEquals(rule.types,['grass']));
      const includeUserOk=!Object.hasOwn(rule,'includeUser')||
        (rule.includeUser===true&&stringListEquals(rule.types,['electric','steel']));
      valid=typesOk&&allActiveOk&&includeUserOk;
      break;
    }
    case 'moveSelfDamage':
      valid=rule.amount===2;
      break;
    case 'forbidUserType':
      valid=rule.type==='ghost';
      break;
    case 'stackStat':
      valid=rule.limit===3;
      break;
    case 'sceneMoveBoost':
      valid=rule.effect==='highCritical'||rule.effect==='closePhysicalDice'||rule.effect==='soundLock';
      break;
    case 'cureTargetOnHit':
      valid=rule.condition==='sleep'||rule.condition==='paralysis';
      break;
    case 'damageDefense':
      valid=rule.defense==='physical';
      break;
    case 'damageHpFloor':
      valid=rule.minimum===1;
      break;
    case 'damageMoveType':
      valid=rule.source==='primary'||rule.source==='secondary'||rule.source==='typeless';
      break;
    case 'sceneType':
      valid=(rule.mode==='replace'&&(rule.type==='water'||rule.type==='psychic'))||
        (rule.mode==='add'&&(rule.type==='grass'||rule.type==='ghost'));
      break;
    case 'sceneBlock':
      valid=stringListEquals(rule.recipients,['resolved_target'])||
        stringListEquals(rule.recipients,['user'])||
        stringListEquals(rule.recipients,['user','resolved_target']);
      break;
  }

  return valid
    ?{status:'ok'}
    :{status:'invalid',reason:'Profilo delle mosse aggiuntive non valido.'};
}

/** Mirror of pokelar_battle_type_list from public/api/battle_move_extensions.php. */
export function battleTypeList(typeString:string|null|undefined):string[]{
  if(typeof typeString!=='string'||!typeString)return [];
  const out:string[]=[];
  const seen=new Set<string>();
  for(const part of typeString.split(/[\s/,;|]+/u)){
    if(!part)continue;
    const key=typeKey(part);
    if(key&&!seen.has(key)){
      seen.add(key);
      out.push(key);
    }
  }
  return out;
}

/** Pure non-mutating port of pokelar_battle_add_battle_type. */
export function addBattleType<T extends ExtensionCard>(
  state:Pick<ExtensionState,'moveTypeChanges'>,
  pokemon:T
):T{
  const id=String(pokemon.dbId??0);
  const extra=state.moveTypeChanges&&Object.hasOwn(state.moveTypeChanges,id)
    ?state.moveTypeChanges[id]?.add
    :undefined;
  if(!extra)return {...pokemon};
  const base=battleTypeList(pokemon.types).slice(0,2);
  if(!base.includes(extra))base.push(extra);
  return {...pokemon,types:base.join('/')};
}

/** Pure port of pokelar_battle_extension_user. */
export function checkExtensionUser(
  state:Pick<ExtensionState,'moveSoundLocks'>,
  member:Pick<ExtensionMember,'pokemonId'>,
  card:Pick<ExtensionCard,'types'>,
  rules:ProtectionMoveRules
):MoveExtensionAccessResult{
  const forbidden=battleMechanics(rules,'forbidUserType')[0]?.type;
  if(typeof forbidden==='string'&&battleTypeList(card.types).includes(forbidden)){
    return {status:'blocked',reason:'Questa versione di Maledizione richiede un utilizzatore non Spettro.'};
  }
  const id=String(member.pokemonId??0);
  const soundLocked=Boolean(state.moveSoundLocks&&Object.hasOwn(state.moveSoundLocks,id)&&state.moveSoundLocks[id]);
  if(soundLocked&&hasMoveProperty(rules,'sonora','sound','sound-based')){
    return {status:'blocked',reason:'Colpo Infernale impedisce di usare mosse sonore per la scena.'};
  }
  return {status:'ok'};
}

/** Mirror of pokelar_battle_extension_profile_target. */
export function matchesExtensionTarget(
  rules:ProtectionMoveRules,
  card:Pick<ExtensionCard,'types'>
):boolean{
  const rawTypes=battleMechanics(rules,'recipientTypes')[0]?.types;
  const types=Array.isArray(rawTypes)?rawTypes.filter((t):t is string=>typeof t==='string'):[];
  if(!types.length)return true;
  const cardTypes=battleTypeList(card.types);
  return types.some(t=>cardTypes.includes(t));
}

/** Pure validation of the otherAllies extension constraint. */
export function validateOtherAlliesTargets(
  state:Pick<ExtensionState,'participants'>,
  source:Pick<ExtensionMember,'key'|'team'>,
  targets:readonly string[],
  rules:ProtectionMoveRules
):MoveExtensionAccessResult{
  if(!battleMechanics(rules,'otherAllies').length)return {status:'ok'};
  for(const targetKey of targets){
    const member=state.participants&&Object.hasOwn(state.participants,targetKey)
      ?state.participants[targetKey]
      :undefined;
    if(targetKey===source.key||member?.team!==source.team){
      return {status:'blocked',reason:'Scegli esclusivamente altri alleati a portata.'};
    }
  }
  return {status:'ok'};
}
