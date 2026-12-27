// Pure TypeScript port of terrain, screen, accuracy, shield, opportunity pool and
// reaction-ability modifiers from public/api/battle_effects.php.
// Zero DB/PDO/network/filesystem/RNG access and zero input mutation.

import {typeKey} from './battle-rules.ts';
import {abilitySlugs} from './battle-held.ts';
import {hasMoveProperty,isSupportMove,heldBonus,heldChanceDice,type HeldCarrier,type HeldMoveRules} from './battle-held-passives.ts';
import {listMoveMechanics,type MoveMechanicsRules} from './battle-move-mechanics.ts';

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

export function activeTerrainType(state:{
  terrainSuppressed?:boolean;
  effects?:Readonly<Record<string,{kind?:string;name?:string;presetId?:string}>>;
}):'electric'|'grass'|'psychic'|'fairy'|null{
  if(state.terrainSuppressed) return null;
  const list=Object.values(state.effects??{}).reverse();
  for(const effect of list){
    if(effect.kind==='terrain'){
      const id=effect.presetId?.replace(/^terrain-/,'');
      if(id==='electric'||id==='fairy'||id==='grass'||id==='psychic')return id;
    }
    if(effect.kind!=='Terreno'&&effect.kind!=='terrain') continue;
    switch(slugText(String(effect.name??''))){
      case 'campo-elettrico': return 'electric';
      case 'campo-erboso': return 'grass';
      case 'campo-psichico': return 'psychic';
      case 'campo-nebbioso': return 'fairy';
      default: return null;
    }
  }
  return null;
}

export function screenDamageReduction(opts:{
  terrainSuppressed?:boolean;
  effects?:Readonly<Record<string,{team?:string;fieldRule?:{categories?:readonly string[];reduction?:number}}>>;
  moveCategory:string|null|undefined;
  victimTeam:string;
}):number{
  if(opts.terrainSuppressed) return 0;
  const catSlug=slugText(String(opts.moveCategory??''));
  const special=catSlug==='special'||catSlug==='speciale';
  const screenKey=`${special?'light-screen':'reflect'}:${opts.victimTeam}`;
  let reduction=opts.effects&&Object.prototype.hasOwnProperty.call(opts.effects,screenKey)?1:0;
  const targetCat=special?'special':'physical';
  for(const record of Object.values(opts.effects??{})){
    if(record.team!==opts.victimTeam) continue;
    const rule=record.fieldRule;
    if(rule?.categories?.includes(targetCat)&&typeof rule.reduction==='number'){
      reduction=Math.max(reduction,rule.reduction);
    }
  }
  return reduction;
}

export function printedAccuracyPenalty(opts:{
  weather:string|null;
  rules:HeldMoveRules&{slug?:string;accuracy_penalty?:string|number|null};
  pokemon?:HeldCarrier;
  applyHeld?:boolean;
}):number{
  const {weather,rules,pokemon={},applyHeld=true}=opts;
  const reduction=applyHeld?heldBonus(pokemon,'lowAccuracyReduction'):0;
  switch(rules.slug??''){
    case 'thunder':
    case 'hurricane':
      if(weather==='pioggia') return 0;
      if(weather==='sole-cocente') return Math.max(0,4-reduction);
      break;
    case 'blizzard':
      if(weather==='neve'||weather==='bufera'||weather==='grandine') return 0;
      if(weather==='sole-cocente') return Math.max(0,4-reduction);
      break;
    default:
      break;
  }
  const raw=String(rules.accuracy_penalty??'').trim();
  const match=/^[−-]?(\d+)$/u.exec(raw);
  const penalty=match?Number.parseInt(match[1],10):0;
  return Math.max(0,penalty-reduction);
}

export function activeShieldName(opts:{
  round:number;
  pendingShields?:Readonly<Record<string,string>>;
  combatShield?:{round?:number;name?:string}|null;
  targetKey:string;
  moveSlug?:string;
}):string|null{
  if(opts.moveSlug==='feint'||opts.moveSlug==='sonic-boom') return null;
  if(opts.pendingShields&&opts.pendingShields[opts.targetKey]){
    return opts.pendingShields[opts.targetKey];
  }
  if(opts.combatShield?.round===opts.round&&opts.combatShield.name){
    return opts.combatShield.name;
  }
  return null;
}

export function planShieldAttempt(opts:{
  round:number;
  rules:MoveMechanicsRules&{slug?:string};
  prior?:{round?:number;streak?:number}|null;
}):{ok:true;penalty:number;nextPrior?:{round:number;streak:number}}|{ok:false;reason:string}{
  const isShield=
    opts.rules.slug==='protect'||
    opts.rules.slug==='detect'||
    listMoveMechanics(opts.rules,'shieldProfile').length>0;
  if(!isShield) return {ok:true,penalty:0};
  if(opts.prior?.round===opts.round){
    return {ok:false,reason:'È già stata usata una mossa Scudo in questo round.'};
  }
  const streak=opts.prior?.round===opts.round-1?(opts.prior.streak??0)+1:0;
  return {
    ok:true,
    penalty:2*streak,
    nextPrior:{round:opts.round,streak},
  };
}

/** Pure opportunity dice pool calculation (zero RNG). */
export function opportunityPoolSize(opts:{
  baseDice:number;
  source:HeldCarrier&{battleChanceDice?:number;abilities?:readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[]};
  target:{abilities?:readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[]};
  enemy:boolean;
  isMove:boolean;
}):number{
  const {source,target,enemy,isMove}=opts;
  if(opts.baseDice===0||(enemy&&hasAbility(target,'shield-dust','polvoscudo'))) return 0;
  let dice=opts.baseDice;
  if(isMove) dice+=source.battleChanceDice??0;
  if(isMove) dice=heldChanceDice(dice,source);
  if(isMove&&hasAbility(source,'serene-grace','leggiadro')) dice+=2;
  if(hasAbility(target,'wonder-skin','splendicute')) dice-=2;
  return Math.max(0,dice);
}

const TRIAGE_HEAL_SLUGS=new Set([
  'aromatherapy',
  'heal-bell',
  'refresh',
  'purify',
  'jungle-healing',
  'lunar-blessing',
]);

export function reactionWithAbility(opts:{
  rules:HeldMoveRules&MoveMechanicsRules&{slug?:string;reaction?:string|null};
  move:{category?:string;type?:string};
  pokemon:{
    abilities?:readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[];
    battleGrassTerrain?:boolean;
  };
  hasMoveHealing?:boolean;
}):HeldMoveRules&MoveMechanicsRules&{slug?:string;reaction?:string|null}{
  const next={...opts.rules};
  const support=isSupportMove(opts.move);
  if(listMoveMechanics(next,'terrainReaction').length>0){
    next.reaction=opts.pokemon.battleGrassTerrain?'Reazione 1':null;
  }
  if(hasAbility(opts.pokemon,'long-reach','distacco')){
    next.properties_text=[next.properties_text??'','A distanza'].filter(Boolean).join(', ');
  }
  if(support&&hasAbility(opts.pokemon,'mycelium-might','micoforza')){
    next.reaction='Reazione tardiva 1';
    return next;
  }
  if(
    (support&&hasAbility(opts.pokemon,'prankster','burla'))||
    (typeKey(String(opts.move.type??''))==='flying'&&hasAbility(opts.pokemon,'gale-wings','aliraffica'))||
    (
      support&&
      hasAbility(opts.pokemon,'triage','primacura')&&
      (
        Boolean(opts.hasMoveHealing)||
        hasMoveProperty(next,'cura-base','guarigione-degli-stati','guarisce-stato','basic-heal','status-heal')||
        TRIAGE_HEAL_SLUGS.has(next.slug??'')
      )
    )
  ){
    next.reaction='Reazione 1';
  }
  return next;
}
