/**
 * Pure TypeScript port of V6 move preparation and evolution-stage checks from
 * public/api/battle_moves_v6.php:
 * - pokelar_battle_v6_evolution (lines 54-65)
 * - pokelar_battle_v6_prepare (lines 67-101)
 *
 * Excludes Mega Evolution (handled separately by battle-mega-state.ts).
 *
 * Reuses V6_EVOLUTION_MOVES, V6_ENVIRONMENTS, v6EnvironmentView, v6MoveSlug
 * (battle-v6-helpers.ts), activeTerrainType (battle-combat-modifiers.ts),
 * battleFormulaPool (battle-formulas.ts), and battlePainPenalty / typeKey
 * (battle-rules.ts).
 *
 * Zero D1/PDO/R2/network/filesystem/RNG/clock access. Never mutates inputs.
 */

import {
  V6_ENVIRONMENTS,
  V6_EVOLUTION_MOVES,
  v6EnvironmentView,
  v6MoveSlug,
} from './battle-v6-helpers.ts';
import {activeTerrainType} from './battle-combat-modifiers.ts';
import {battleFormulaPool} from './battle-formulas.ts';
import {battlePainPenalty,typeKey} from './battle-rules.ts';
import type {MoveMechanicsRules} from './battle-move-mechanics.ts';

export const SKY_DROP_STR_LIMITS:Readonly<Record<number,number>>={
  1:18,
  2:45,
  3:113,
  4:181,
  5:294,
  6:362,
  7:408,
  8:453,
  9:544,
  10:680,
};

export type V6SpeciesMetadata={
  name?:string|null;
  isCustom?:boolean;
  evolution?:{
    isFinal?:boolean|null;
    hasEvolution?:boolean|null;
  }|null;
};

export type V6PrepareCard={
  dbId?:number|null;
  speciesId?:number|null;
  species?:string|null;
  types?:string|null;
  weightKg?:number|null;
  hpCurrent?:number;
  hpMax?:number;
  willCurrent?:number;
  stats?:Readonly<Record<string,number>>;
  skills?:Readonly<Record<string,unknown>>;
  [key:string]:unknown;
};

export type V6PrepareParticipant={
  key:string;
  team:string;
  pokemonId?:number|null;
  active?:boolean;
};

export type V6PrepareState={
  terrainSuppressed?:boolean;
  environment?:{
    v6?:readonly unknown[];
    v6Night?:boolean;
    legacyTerrainV6?:readonly string[];
  };
  effects?:Readonly<Record<string,{
    kind?:string;
    name?:string;
    presetId?:string;
    secret?:boolean;
  }>>;
  participants:Readonly<Record<string,V6PrepareParticipant>>;
  combatEffects?:Readonly<Record<string,{stockpile?:unknown;[key:string]:unknown}>>;
};

export type V6PrepareBody={
  evolutionStage?:unknown;
  environment?:unknown;
  carryAllowed?:unknown;
};

export type V6EvolutionCheckResult=
  |{ok:true;isFinal:false}
  |{
    ok:false;
    reason:string;
    needsDecision?:'evolutionStage';
  };

export type V6PrepareResult=
  |{
    ok:true;
    slug:string;
    move:Record<string,unknown>;
    environmentView?:Record<string,unknown>;
  }
  |{
    ok:false;
    slug:string;
    reason:string;
    needsDecision?:'evolutionStage'|'environment'|'carryAllowed';
    allowedEnvironments?:string[];
  };

const EVOLUTION_MOVE_SET:ReadonlySet<string>=new Set(V6_EVOLUTION_MOVES);

function hasType(types:string|null|undefined,target:string):boolean{
  const wanted=typeKey(target);
  if(!wanted)return false;
  return String(types??'')
    .split(/[\s/,;|]+/u)
    .map((token)=>typeKey(token))
    .includes(wanted);
}

/**
 * Pure mirror of pokelar_battle_v6_evolution (battle_moves_v6.php:54-65).
 */
export function planV6EvolutionCheck(opts:{
  card:Pick<V6PrepareCard,'species'|'speciesId'>;
  species:V6SpeciesMetadata|null|undefined;
  decision?:unknown;
}):V6EvolutionCheckResult{
  const {card,species,decision}=opts;
  const trusted=Boolean(
    species&&
    !species.isCustom&&
    card.species!=null&&
    card.species===species.name
  );
  const metadata=trusted?(species?.evolution??{}):{};
  let isFinal:boolean|null=typeof metadata.isFinal==='boolean'?metadata.isFinal:null;
  if(metadata.hasEvolution===false)isFinal=true;

  if(isFinal===null){
    if(decision==='not-final'){
      isFinal=false;
    }else if(decision==='final'){
      isFinal=true;
    }else{
      return {
        ok:false,
        needsDecision:'evolutionStage',
        reason:'Manca lo stadio evolutivo verificato. Il Master deve indicare se questo Pokémon è allo stadio finale.',
      };
    }
  }
  if(isFinal){
    return {
      ok:false,
      reason:'Questa mossa richiede un Pokémon che possa ancora evolversi.',
    };
  }
  return {ok:true,isFinal:false};
}

/**
 * Pure mirror of pokelar_battle_v6_prepare (battle_moves_v6.php:67-101).
 * Excludes Mega Evolution (delegated to battle-mega-state.ts).
 */
export function planV6Prepare(opts:{
  state:V6PrepareState;
  source:V6PrepareParticipant;
  card:V6PrepareCard;
  move:Record<string,unknown>;
  rules:MoveMechanicsRules&{slug?:string};
  targets:readonly string[];
  body?:V6PrepareBody;
  master:boolean;
  release?:boolean;
  species?:V6SpeciesMetadata|null;
  targetCardsByPokemonId?:Readonly<Record<string,V6PrepareCard>>;
  shadowWoundsTableReady?:boolean;
  campaignHour?:number|null;
}):V6PrepareResult{
  const {state,source,card,rules,targets,master}=opts;
  const release=Boolean(opts.release);
  const body=opts.body??{};
  const slug=v6MoveSlug(rules);
  if(slug===''){
    return {ok:true,slug:'',move:{...opts.move}};
  }

  // 1. Evolution-stage requirement (Let's Go partner moves)
  if(EVOLUTION_MOVE_SET.has(slug)){
    const evo=planV6EvolutionCheck({
      card,
      species:opts.species,
      decision:master?body.evolutionStage:null,
    });
    if(!evo.ok){
      return {
        ok:false,
        slug,
        reason:evo.reason,
        ...(evo.needsDecision?{needsDecision:evo.needsDecision}:{}),
      };
    }
  }

  // 2. Stockpile prerequisite for spit-up / swallow
  if((slug==='spit-up'||slug==='swallow')&&!state.combatEffects?.[source.key]?.stockpile){
    return {
      ok:false,
      slug,
      reason:'Questa mossa richiede un Accumulo riuscito.',
    };
  }

  let nextMove:Record<string,unknown>={...opts.move};
  let environmentView:Record<string,unknown>|undefined;

  // 3. Environment / terrain selection for secret-power & nature-s-power
  if(slug==='secret-power'||slug==='nature-s-power'){
    const terrain=activeTerrainType(state);
    environmentView=v6EnvironmentView(state,terrain,master);
    const allowed=Array.isArray(environmentView.allowedV6)
      ?(environmentView.allowedV6 as string[])
      :[];
    const environment=body.environment;
    if(
      typeof environment!=='string'||
      !Object.hasOwn(V6_ENVIRONMENTS,environment)||
      (!allowed.includes(environment)&&!master)
    ){
      return {
        ok:false,
        slug,
        needsDecision:'environment',
        allowedEnvironments:master?Object.keys(V6_ENVIRONMENTS):allowed,
        reason:'Scegli un ambiente o terreno disponibile confermato dal Master.',
      };
    }
    nextMove={...nextMove,v6Environment:environment};
  }

  // 4. Sky Drop target type & weight / carry verification (on grab, not release)
  if(slug==='sky-drop'&&!release){
    const targetKey=targets[0]??'';
    const target=targetKey?state.participants[targetKey]:undefined;
    const recipient=target?.pokemonId!=null
      ?opts.targetCardsByPokemonId?.[String(target.pokemonId)]
      :undefined;
    if(!recipient||hasType(recipient.types,'flying')){
      return {
        ok:false,
        slug,
        reason:'Cadutalibera richiede un bersaglio non Volante.',
      };
    }
    const str=typeof card.stats?.str==='number'?card.stats.str:null;
    const strLimit=str!==null?SKY_DROP_STR_LIMITS[str]:undefined;
    const weight=typeof recipient.weightKg==='number'&&Number.isFinite(recipient.weightKg)
      ?recipient.weightKg
      :null;
    const athletics=battleFormulaPool('Atletica',card as Record<string,unknown>)??0;
    if(strLimit!==undefined&&weight!==null&&weight>strLimit+4*athletics){
      return {
        ok:false,
        slug,
        reason:'Il bersaglio è troppo pesante per Cadutalibera.',
      };
    }
    const pain=card.hpCurrent!=null&&card.hpMax!=null
      ?battlePainPenalty(card.hpCurrent,card.hpMax)
      :0;
    const needsMasterConfirm=
      strLimit===undefined||
      weight===null||
      pain>0||
      !recipient.speciesId;
    if(needsMasterConfirm&&(!master||body.carryAllowed!==true)){
      return {
        ok:false,
        slug,
        needsDecision:'carryAllowed',
        reason:'Il Master deve confermare la capacità di trasporto.',
      };
    }
  }

  // 5. Shadow Force campaign-time and wounds archive prerequisite
  if(
    slug==='shadow-force'&&
    (!opts.shadowWoundsTableReady||opts.campaignHour===null||opts.campaignHour===undefined)
  ){
    return {
      ok:false,
      slug,
      reason:'Oscurotuffo richiede tempo di campagna inizializzato e archivio delle ferite.',
    };
  }

  return {
    ok:true,
    slug,
    move:nextMove,
    ...(environmentView?{environmentView}:{}),
  };
}

/**
 * Pure resource & target preflight helper for V6 moves requiring Will or
 * specific ally/enemy targeting before resolution (complements planV6Prepare).
 */
export function validateV6ResourceAndTarget(opts:{
  slug:string;
  source:V6PrepareParticipant;
  sourceCard:Pick<V6PrepareCard,'hpCurrent'|'willCurrent'>;
  target?:V6PrepareParticipant|null;
  activateHealing?:boolean;
}):{ok:true}|{ok:false;reason:string}{
  const {slug,source,sourceCard,target,activateHealing}=opts;
  const needsWill=
    activateHealing===true&&
    ['wish','strength-sap','pain-split','swallow','aqua-ring','ingrain','jungle-healing','lunar-blessing','purify','sappy-seed','healing-wish','lunar-dance'].includes(slug);
  if(needsWill&&((sourceCard.hpCurrent??0)<=0||(sourceCard.willCurrent??0)<1)){
    return {
      ok:false,
      reason:'Attivazione di campo: serve 1 punto Volontà e un Pokémon cosciente.',
    };
  }
  if((slug==='wish'||slug==='jungle-healing')&&target&&source.team!==target.team){
    return {
      ok:false,
      reason:slug==='wish'?'Desiderio richiede un alleato.':'Giunglacura richiede alleati a portata.',
    };
  }
  if(slug==='lunar-blessing'&&target&&source.team===target.team){
    return {
      ok:false,
      reason:'Scegli anche un nemico per Invocaluna.',
    };
  }
  return {ok:true};
}
