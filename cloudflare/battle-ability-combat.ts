import {progressionRankIndex as rankIndex} from './battle-progression-helpers.ts';
// Pure TypeScript port of combat ability modifiers from public/api/battle_effects.php.
// Zero DB/PDO/network/filesystem/RNG access and zero input mutation.

import {statusKeyFromLabel,typeKey} from './battle-rules.ts';
import {abilitySlugs,canonicalBerryRule} from './battle-held.ts';
import {hasMoveProperty,isSupportMove,type HeldMoveRules} from './battle-held-passives.ts';

export type AbilityCombatMove={
  type?:string;
  category?:string;
  sheerForce?:boolean;
  abilityRanged?:boolean;
  [key:string]:unknown;
};

export type AbilityCombatRules=HeldMoveRules&{
  slug?:string;
  name_en?:string|null;
  fixedDamage?:number|null;
};

export type AbilityCombatPokemon={
  types?:string|null;
  gender?:string|null;
  rank?:string|null;
  heldItemName?:string|null;
  statusCondition?:string|null;
  hpCurrent?:number;
  hpMax?:number;
  stats?:Readonly<Record<string,number|undefined>>;
  abilities?:readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[];
};

const AILMENT_KEYS=new Set([
  'burn',
  'majorBurn',
  'severeBurn',
  'freeze',
  'paralysis',
  'poison',
  'toxic',
  'sleep',
]);

const BURN_KEYS=new Set(['burn','majorBurn','severeBurn']);

function slugText(raw:string):string{
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g,'')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g,'-')
    .replace(/^-+|-+$/g,'');
}

function hasAbility(pokemon:AbilityCombatPokemon,...slugs:string[]):boolean{
  const active=abilitySlugs(pokemon.abilities);
  return slugs.some((s)=>active.includes(s));
}

function hasType(pokemon:AbilityCombatPokemon,expected:string):boolean{
  const key=typeKey(expected)??expected.toLowerCase();
  const types=(pokemon.types??'')
    .split(/[\s/,;|]+/u)
    .filter(Boolean)
    .map((t)=>typeKey(t)??t.toLowerCase());
  return types.includes(key);
}

function statusKeys(raw:string|null|undefined):string[]{
  if(!raw) return [];
  return raw
    .split(/[,;/|]+/)
    .map((part)=>part.trim())
    .filter(Boolean)
    .map((part)=>statusKeyFromLabel(part));
}

function categoryKind(raw:string|null|undefined):'physical'|'special'|'support'|null{
  const slug=slugText(String(raw??''));
  if(slug==='physical'||slug==='fisico'||slug==='fisica') return 'physical';
  if(slug==='special'||slug==='speciale') return 'special';
  if(slug==='support'||slug==='supporto') return 'support';
  return null;
}

export function lowHpAbility(pokemon:AbilityCombatPokemon,move:AbilityCombatMove):string|null{
  const t=typeKey(String(move.type??''));
  let entry:[string,string,string]|null=null;
  if(t==='bug') entry=['swarm','aiutinsetto','Aiutinsetto'];
  else if(t==='fire') entry=['blaze','aiutofuoco','Aiutofuoco'];
  else if(t==='water') entry=['torrent','acquaiuto','Acquaiuto'];
  else if(t==='grass') entry=['overgrow','erbaiuto','Erbaiuto'];
  if(!entry) return null;
  return hasAbility(pokemon,entry[0],entry[1])?entry[2]:null;
}

export function sheerForceAvailable(opts:{
  move:AbilityCombatMove;
  rules:AbilityCombatRules;
  pokemon:AbilityCombatPokemon;
  sheerForceCatalog:ReadonlySet<string>|readonly string[];
  itemEffect?:boolean;
}):boolean{
  const {move,rules,pokemon,sheerForceCatalog,itemEffect=false}=opts;
  if(
    isSupportMove(move)||
    !hasAbility(pokemon,'sheer-force','forzabruta')||
    rules.fixedDamage!==null&&rules.fixedDamage!==undefined
  ){
    return false;
  }
  const slug=rules.slug??'';
  const inCatalog=Array.isArray(sheerForceCatalog)
    ?sheerForceCatalog.includes(slug)
    :(sheerForceCatalog as ReadonlySet<string>).has(slug);
  if(inCatalog) return true;
  return itemEffect&&Boolean(pokemon.heldItemName)&&!hasAbility(pokemon,'klutz','impaccio');
}

export function ripenDice(
  rules:AbilityCombatRules,
  attacker:AbilityCombatPokemon,
  target:AbilityCombatPokemon
):number{
  if(!hasAbility(attacker,'ripen','maturazione')) return 0;
  let holder:AbilityCombatPokemon|null=null;
  if(rules.slug==='natural-gift'||rules.slug==='fling') holder=attacker;
  else if(rules.slug==='bug-bite'||rules.slug==='pluck') holder=target;
  if(!holder) return 0;
  return canonicalBerryRule(holder.heldItemName)?2:0;
}

export function applyRivalryStrength(
  attacker:AbilityCombatPokemon,
  target:AbilityCombatPokemon
):AbilityCombatPokemon{
  if(!hasAbility(attacker,'rivalry','antagonismo')||attacker.stats?.str===undefined){
    return {...attacker};
  }
  const parseGender=(raw:string|null|undefined):'male'|'female'|null=>{
    const s=slugText(String(raw??''));
    if(['m','maschio','male','m-male'].includes(s)) return 'male';
    if(['f','femmina','female','f-female'].includes(s)) return 'female';
    return null;
  };
  const g1=parseGender(attacker.gender);
  const g2=parseGender(target.gender);
  if(g1===null||g2===null) return {...attacker};
  const nextStr=Math.max(1,Math.min(10,(attacker.stats.str as number)+(g1===g2?1:-1)));
  return {
    ...attacker,
    stats:{...attacker.stats,str:nextStr},
  };
}

export function damageAbilityDice(opts:{
  weather:string|null;
  move:AbilityCombatMove;
  rules:AbilityCombatRules;
  attacker:AbilityCombatPokemon;
  isClosePhysical?:boolean;
}):Record<string,number>{
  const {weather,move,rules,attacker,isClosePhysical=false}=opts;
  if(isSupportMove(move)) return {};
  const type=typeKey(String(move.type??''));
  const physical=categoryKind(move.category)==='physical';
  const nameEnSlug=slugText(String(rules.name_en??''));
  const checks:Array<[string,number,boolean,...string[]]>=[
    ['adattabilita',1,Boolean(type&&hasType(attacker,type)),'adaptability'],
    ['megalancio',2,/(?:^|-)(pulse|aura)(?:-|$)/.test(nameEnSlug),'mega-launcher'],
    ['affilama',1,hasMoveProperty(rules,'da-taglio','slicing'),'sharpness'],
    ['ferromascella',1,hasMoveProperty(rules,'morso','bite','biting'),'strong-jaw'],
    ['ferropugno',1,hasMoveProperty(rules,'pugno','punch'),'iron-fist'],
    ['dragomascelle',2,type==='dragon','dragon-maw'],
    ['portamassi',1,type==='rock','rocky-payload'],
    ['tempracciaio',1,type==='steel','steelworker'],
    ['transistor',2,type==='electric','transistor'],
    ['ventopropizio',1,hasMoveProperty(rules,'vento','wind'),'wind-rider','vento-propizio'],
    ['punkrock',1,hasMoveProperty(rules,'sonora','sound','sound-based'),'punk-rock'],
    ['tuttafretta',2,physical,'hustle'],
    ['unghiedure',1,isClosePhysical,'tough-claws'],
    ['temerarieta',2,hasMoveProperty(rules,'contraccolpo','recoil'),'reckless'],
    ['bolladacqua',2,type==='water','water-bubble'],
    ['silicoforza',1,weather==='tempesta-di-sabbia'&&Boolean(type&&['ground','steel','rock'].includes(type)),'sand-force'],
  ];
  const dice:Record<string,number>={};
  for(const [label,amount,matches,...aliases] of checks){
    if(matches&&hasAbility(attacker,label,...aliases)){
      dice[label]=amount;
    }
  }
  if(move.sheerForce) dice.Forzabruta=2;
  return dice;
}

export function damageAbilityAdjustment(opts:{
  move:AbilityCombatMove;
  rules:AbilityCombatRules;
  target:AbilityCombatPokemon;
  effect:number|null;
  enemy:boolean;
}):Record<string,number>{
  const {move,rules,target,effect,enemy}=opts;
  if(isSupportMove(move)||effect===null) return {};
  const type=typeKey(String(move.type??''));
  const cat=categoryKind(move.category);
  const physical=cat==='physical';
  const special=cat==='special';
  const sonic=hasMoveProperty(rules,'sonora','sound','sound-based');
  const nameEnSlug=slugText(String(rules.name_en??''));
  const changes:Record<string,number>={};

  if(
    hasAbility(target,'bulletproof','antiproiettile')&&
    (
      (physical&&(Boolean(move.abilityRanged)||hasMoveProperty(rules,'a-distanza','ranged')))||
      (special&&/(?:^|-)(ball|blast|bomb|cannon|octazooka|puff|shot|sphere|wrecker)(?:-|$)/.test(nameEnSlug))
    )
  ){
    changes.Antiproiettile=-1;
  }
  if(enemy&&effect>0&&hasAbility(target,'filter','filtro')) changes.Filtro=-1;
  if(effect>0&&hasAbility(target,'solid-rock','solidroccia')) changes.Solidroccia=-1;
  if(effect>0&&hasAbility(target,'prism-armor','scudoprisma')) changes.Scudoprisma=-2;
  if(physical&&hasAbility(target,'fur-coat','foltopelo')) changes.Foltopelo=-2;
  if(special&&hasAbility(target,'ice-scales','geloscaglie')) changes.Geloscaglie=-2;
  if((type==='fire'||type==='ice')&&hasAbility(target,'thick-fat','grassospesso')) changes.Grassospesso=-1;
  if(sonic&&hasAbility(target,'punk-rock')) changes['Punk Rock']=-2;
  if(hasAbility(target,'fluffy','morbidone')){
    changes.Morbidone=(physical?-2:0)+(type==='fire'?2:0);
  }
  if(type==='fire'&&hasAbility(target,'water-bubble','bolladacqua')) changes.Bolladacqua=-1;
  if(type==='ghost'&&hasAbility(target,'purifying-salt','sale-purificante')) changes['Sale Purificante']=-3;
  if(type==='fire'&&hasAbility(target,'heatproof','antifuoco')) changes.Antifuoco=-2;
  if(type==='fire'&&hasAbility(target,'dry-skin','pellearsa')) changes.Pellearsa=1;
  if((physical||special)&&(target.hpCurrent??-1)===(target.hpMax??0)){
    if(hasAbility(target,'multiscale','multisquame')) changes.Multisquame=-1;
    if(hasAbility(target,'shadow-shield','spettroguardia')) changes.Spettroguardia=-2;
  }
  return changes;
}

export function passiveAbilityStats(opts:{
  weather:string|null;
  terrain:string|null;
  pokemon:AbilityCombatPokemon;
}):Record<string,number>{
  const {weather,terrain,pokemon}=opts;
  const statuses=statusKeys(pokemon.statusCondition);
  const ailment=statuses.some((s)=>AILMENT_KEYS.has(s));
  const burn=statuses.some((s)=>BURN_KEYS.has(s));
  const hurt=(pokemon.hpCurrent??0)*2<=(pokemon.hpMax??0);
  const deltas:Record<string,number>={};

  const rules:Array<[string,number,boolean,...string[]]>=[
    ['dex',2,weather==='sole-cocente','chlorophyll','clorofilla'],
    ['dex',2,weather==='pioggia','swift-swim','nuotovelox'],
    ['dex',1,weather==='tempesta-di-sabbia','sand-rush','remasabbia'],
    ['dex',1,weather==='neve'||weather==='bufera'||weather==='grandine','slush-rush','spalaneve'],
    ['str',2,ailment,'guts','dentistretti'],
    ['str',2,weather==='sole-cocente'||weather==='desertico','orichalcum-pulse','ritmo-d-oricalco'],
    ['spe',2,burn,'flare-boost','bruciaimpeto'],
    ['str',2,statuses.includes('poison')||statuses.includes('toxic'),'toxic-boost','velenimpeto'],
    ['dex',2,ailment,'quick-feet','piedisvelti'],
    ['defense',2,ailment,'marvel-scale','pelledura'],
    ['spe',2,hurt,'berserk','furore'],
    ['spe',2,weather==='sole-cocente','solar-power','solarpotere'],
  ];
  for(const [stat,amount,matches,...names] of rules){
    if(matches&&hasAbility(pokemon,...names)){
      deltas[stat]=Math.max(deltas[stat]??0,amount);
    }
  }
  if(hurt&&hasAbility(pokemon,'anger-shell','iraguscio')){
    for(const stat of ['str','spe','dex']) deltas[stat]=Math.max(1,deltas[stat]??0);
    for(const stat of ['defense','specialDefense']) deltas[stat]=(deltas[stat]??0)-1;
  }
  if(hasAbility(pokemon,'huge-power','macroforza','pure-power','forzapura')){
    deltas.str=Math.max(deltas.str??0,(rankIndex(pokemon.rank)??0)>=4?2:1);
  }
  if(hasAbility(pokemon,'embody-aspect','albergamemorie')){
    const mask=slugText(String(pokemon.heldItemName??''));
    let stat:string|null=null;
    if(['maschera-turchese','maschera-del-pozzo','maschera-pozzo','teal-mask','wellspring-mask'].includes(mask)){
      stat='dex';
    }else if([
      'maschera-del-focolare','maschera-focolare','maschera-delle-fondamenta','maschera-fondamenta',
      'hearthflame-mask','cornerstone-mask',
    ].includes(mask)){
      stat='str';
    }
    if(stat) deltas[stat]=Math.max(2,deltas[stat]??0);
  }
  if(weather==='sole-cocente'&&hasAbility(pokemon,'flower-gift','regalfiore')){
    for(const stat of ['str','specialDefense']) deltas[stat]=Math.max(2,deltas[stat]??0);
  }
  const electric=terrain==='electric'&&!hasAbility(pokemon,'levitate','levitazione');
  if(electric&&hasAbility(pokemon,'hadron-engine','motore-adronico')) deltas.spe=Math.max(2,deltas.spe??0);
  if(terrain==='grass'&&hasAbility(pokemon,'grass-pelt','peloderba')) deltas.defense=Math.max(2,deltas.defense??0);
  if(electric&&hasAbility(pokemon,'surge-surfer','codasurf')) deltas.dex=Math.max(2,deltas.dex??0);

  if(
    (electric&&hasAbility(pokemon,'quark-drive','carica-quark'))||
    (weather==='sole-cocente'&&hasAbility(pokemon,'protosynthesis','paleoattivazione'))
  ){
    let bestStat:string|null=null;
    let bestVal=-Infinity;
    for(const stat of ['str','dex','vit','spe','ins']){
      const val=pokemon.stats?.[stat];
      if(val!==undefined&&val>bestVal){
        bestVal=val;
        bestStat=stat;
      }
    }
    if(bestStat!==null){
      deltas[bestStat]=Math.max(bestStat==='dex'?2:1,deltas[bestStat]??0);
    }
  }
  return deltas;
}

export function isWeatherDamageBlocked(pokemon:AbilityCombatPokemon,weather:string):boolean{
  if(hasAbility(pokemon,'overcoat','copricapo','magic-guard','magicscudo','wonder-guard','magidifesa')){
    return true;
  }
  if(weather==='tempesta-di-sabbia'&&hasAbility(pokemon,'sand-rush','remasabbia','sand-force','silicoforza','sand-veil','sabbiavelo')){
    return true;
  }
  if((weather==='bufera'||weather==='grandine')&&hasAbility(pokemon,'slush-rush','spalaneve','ice-body','corpogelo','snow-cloak','mantelneve')){
    return true;
  }
  return false;
}

export function isCriticalBlocked(target:AbilityCombatPokemon):boolean{
  return hasAbility(target,'battle-armor','lottascudo','shell-armor','guscioscudo');
}
