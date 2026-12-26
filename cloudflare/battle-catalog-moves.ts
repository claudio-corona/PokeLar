// Pure TypeScript port of the pure core of public/api/battle_catalog_moves.php.
// Zero DB/PDO/network/filesystem/RNG access and zero input mutation.

import {typeKey} from './battle-rules.ts';
import {listMoveMechanics,type MoveMechanicsRules} from './battle-move-mechanics.ts';

export const CATALOG_MOVE_KINDS=[
  'catalogMove',
  'dynamicDamagePool',
  'battleDamageDice',
  'usageWindow',
  'delayedCondition',
  'sacrificeUser',
  'pierceBattleProtection',
  'healTeamConditions',
  'attackReactionOnly',
  'shieldContact',
] as const;

export type CatalogMoveKind=(typeof CATALOG_MOVE_KINDS)[number];

const RANK_DAMAGE_POOLS=[1,2,4,6,8,10,10,10] as const;
const VALID_POWERS=new Set(['0','1','2','3','4','5','6','7','8','9','10','Variabile','—']);

function hasOnlyKeys(obj:Record<string,unknown>,allowed:readonly string[]):boolean{
  const allow=new Set(allowed);
  return Object.keys(obj).every((k)=>allow.has(k));
}

// Same rank order and aliases as pokelar_rank_index in progression.php.
export function rankIndex(rank:string|null|undefined):number|null{
  const names=[
    ['starter','iniziale','principiante'],['rookie','dilettante','esordiente','debuttante'],
    ['standard','intermedio'],['advanced','avanzato'],['expert','esperto'],['ace','asso'],
    ['master','maestro'],['champion','campione']
  ];
  const index=names.findIndex(aliases=>aliases.includes(rank?.trim().toLowerCase()??''));
  return index<0?null:index;
}

export function validateCatalogMoveRule(rule:Record<string,unknown>):{ok:true}|{ok:false;reason:string}{
  const kind=rule.kind;
  let valid=false;
  switch(kind){
    case 'catalogMove':{
      const acc=rule.accuracy;
      const dmg=rule.damage;
      const props=rule.properties;
      const react=rule.reaction;
      valid=
        hasOnlyKeys(rule,['kind','category','moveType','accuracy','damage','properties','reaction','power','penalty'])&&
        (rule.category==='Fisica'||rule.category==='Speciale'||rule.category==='Supporto')&&
        typeof rule.moveType==='string'&&typeKey(rule.moveType)!==null&&
        typeof acc==='string'&&/^[\p{L}\p{M}\d +()/-]{1,120}$/u.test(acc)&&
        typeof dmg==='string'&&/^[\p{L}\p{M}\d +()/—-]{1,120}$/u.test(dmg)&&
        typeof props==='string'&&props.length<=200&&
        typeof rule.power==='string'&&VALID_POWERS.has(rule.power)&&
        typeof rule.penalty==='number'&&Number.isInteger(rule.penalty)&&rule.penalty>=0&&rule.penalty<=5&&
        typeof react==='string'&&/^(?:Reazione(?: tardiva)? [1-6])?$/u.test(react);
      break;
    }
    case 'dynamicDamagePool':
      valid=
        hasOnlyKeys(rule,['kind','source','requiresTwoHp'])&&
        (rule.source==='halfTargetHp'||rule.source==='userRank')&&
        (!Object.prototype.hasOwnProperty.call(rule,'requiresTwoHp')||(rule.requiresTwoHp===true&&rule.source==='halfTargetHp'));
      break;
    case 'battleDamageDice':{
      const src=rule.source;
      valid=
        hasOnlyKeys(rule,['kind','source','amount','maximum'])&&
        (src==='hitsTaken'||src==='hasTakenDamage'||src==='damagedByTarget'||src==='damagedTarget')&&
        rule.amount===2&&
        rule.maximum===(src==='hitsTaken'?8:2);
      break;
    }
    case 'usageWindow':
      valid=
        hasOnlyKeys(rule,['kind','window'])&&
        (rule.window==='entryRound'||rule.window==='skipPreviousRound');
      break;
    case 'delayedCondition':
      valid=hasOnlyKeys(rule,['kind','condition'])&&rule.condition==='sleep';
      break;
    case 'sacrificeUser':
    case 'attackReactionOnly':
      valid=Object.keys(rule).length===1;
      break;
    case 'pierceBattleProtection':{
      const layers=rule.layers;
      valid=
        hasOnlyKeys(rule,['kind','layers'])&&
        Array.isArray(layers)&&
        (
          (layers.length===1&&layers[0]==='shield')||
          (layers.length===2&&layers[0]==='shield'&&layers[1]==='forceField')
        );
      break;
    }
    case 'healTeamConditions':
      valid=
        hasOnlyKeys(rule,['kind','scope','includeUser'])&&
        (rule.scope==='allAilments'||rule.scope==='exceptSleep')&&
        (!Object.prototype.hasOwnProperty.call(rule,'includeUser')||(rule.includeUser===true&&rule.scope==='allAilments'));
      break;
    case 'shieldContact':
      valid=
        Object.keys(rule).length===2&&
        (
          rule.dice===2||
          rule.condition==='burn'||rule.condition==='poison'||
          rule.stat==='defense'||rule.stat==='str'||rule.stat==='dex'
        );
      break;
    default:
      valid=false;
  }
  return valid?{ok:true}:{ok:false,reason:'Profilo del catalogo mosse non valido.'};
}

export function applyCatalogMoveProfile<T extends Record<string,unknown>>(
  move:T,
  rules:MoveMechanicsRules
):T{
  const raw=listMoveMechanics(rules,'catalogMove')[0];
  if(!raw) return {...move};
  const profile={...raw};
  if(move.closeoutPollenHeal||move.closeoutPreparation){
    profile.category='Supporto';
  }
  if(move.closeoutPhysicalShell){
    profile.category='Fisica';
    profile.accuracy='Forza + Rissa';
    profile.damage=`Forza + ${String(profile.power??'')}`;
  }
  return {
    ...move,
    category:profile.category,
    type:profile.moveType,
    accuracyFormula:profile.accuracy,
    damageFormula:profile.damage,
  };
}

export function catalogDamagePool(
  rule:{source?:string;requiresTwoHp?:boolean},
  source:{rank?:string|null}|null|undefined,
  target:{hpCurrent?:number}|null|undefined
):{ok:true;pool:number|null}|{ok:false;reason:string}{
  if(rule.source==='userRank'){
    const idx=rankIndex(source?.rank);
    return {ok:true,pool:idx===null?null:RANK_DAMAGE_POOLS[idx]};
  }
  if(target?.hpCurrent===undefined||target.hpCurrent===null) return {ok:true,pool:null};
  if(rule.requiresTwoHp&&target.hpCurrent<2){
    return {ok:false,reason:'Ira della Natura richiede almeno 2 PS al bersaglio.'};
  }
  return {ok:true,pool:Math.min(10,Math.trunc(target.hpCurrent/2))};
}

export type CatalogHitDiceState={
  round?:number;
  participants?:Readonly<Record<string,{key:string;pokemonId?:number|null}>>;
  combatEffects?:Readonly<Record<string,{
    damageTaken?:{round?:number;count?:number};
    damageThisTurn?:Readonly<Record<string,{round?:number}>>;
  }>>;
};

export function catalogHitDice(
  state:CatalogHitDiceState,
  rule:{source:string;amount:number;maximum:number},
  source:{dbId?:number|null},
  target:{dbId?:number|null}
):number{
  const byId=new Map<number,string>();
  for(const p of Object.values(state.participants??{})){
    if(p.pokemonId!==undefined&&p.pokemonId!==null) byId.set(p.pokemonId,p.key);
  }
  const userKey=byId.get(source.dbId??0)??'';
  const victimKey=byId.get(target.dbId??0)??'';
  const round=state.round??0;
  const taken=state.combatEffects?.[userKey]?.damageTaken;
  const count=taken?.round===round?(taken.count??0):0;
  let units=0;
  switch(rule.source){
    case 'hitsTaken': units=count; break;
    case 'hasTakenDamage': units=count>0?1:0; break;
    case 'damagedByTarget':
      units=state.combatEffects?.[userKey]?.damageThisTurn?.[String(target.dbId??0)]?.round===round?1:0;
      break;
    case 'damagedTarget':
      units=state.combatEffects?.[victimKey]?.damageThisTurn?.[String(source.dbId??0)]?.round===round?1:0;
      break;
    default: units=0;
  }
  return Math.min(rule.maximum,rule.amount*units);
}

export function checkCatalogMoveUsage(
  state:{
    round:number;
    firstPokemonRound?:Readonly<Record<string,number>>;
    combatEffects?:Readonly<Record<string,{enteredRound?:number}>>;
    catalogMoveRounds?:Readonly<Record<string,Readonly<Record<string,number>>>>;
  },
  rules:MoveMechanicsRules&{slug?:string},
  member:{key:string;pokemonId?:number|null}
):{ok:true}|{ok:false;reason:string}{
  const win=listMoveMechanics(rules,'usageWindow')[0]?.window;
  const id=String(member.pokemonId??0);
  if(win==='entryRound'){
    const entered=state.firstPokemonRound?.[id]??state.combatEffects?.[member.key]?.enteredRound??1;
    if(entered!==state.round){
      return {ok:false,reason:'Questa mossa è disponibile solo nel primo round del Pokémon in lotta.'};
    }
  }
  if(win==='skipPreviousRound'){
    const slug=rules.slug??'';
    if(state.catalogMoveRounds?.[id]?.[slug]===state.round-1){
      return {ok:false,reason:'Questa mossa è stata usata nel round precedente.'};
    }
  }
  return {ok:true};
}

export function checkCatalogReaction(
  rules:MoveMechanicsRules,
  state:{
    pending?:Readonly<Record<string,{key?:string;kind?:string;move?:{category?:string};chargePreparation?:boolean}>>;
    participants?:Readonly<Record<string,{team?:string}>>;
  },
  member:{team:string},
  targets:readonly string[],
  reactionTo:unknown
):{ok:true}|{ok:false;reason:string}{
  if(!listMoveMechanics(rules,'attackReactionOnly').length) return {ok:true};
  const parent=typeof reactionTo==='string'?state.pending?.[reactionTo]:undefined;
  const attacker=parent?.key??'';
  const cat=String(parent?.move?.category??'').toLowerCase();
  const isSupport=cat==='supporto'||cat==='support';
  if(
    !parent||
    parent.kind!=='move'||
    targets.length!==1||targets[0]!==attacker||
    isSupport||
    Boolean(parent.chargePreparation)||
    state.participants?.[attacker]?.team===member.team
  ){
    return {ok:false,reason:'Scegli come bersaglio l’avversario che sta usando una mossa fisica o speciale.'};
  }
  return {ok:true};
}

export function piercesBattleProtection(rules:MoveMechanicsRules,layer:string):boolean{
  const layers=listMoveMechanics(rules,'pierceBattleProtection')[0]?.layers;
  return Array.isArray(layers)&&layers.includes(layer);
}
