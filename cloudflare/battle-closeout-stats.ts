/**
 * Pure TypeScript port of:
 * - pokelar_battle_closeout_card (public/api/battle_closeout_moves.php:85-99)
 * - pokelar_battle_closeout_stats (public/api/battle_closeout_moves.php:101-116)
 * - pokelar_battle_closeout_stat_effect (public/api/battle_closeout_moves.php:118-168)
 *
 * Handles grounded/airborne/fireWeakness/minimized/halfWeight card overlays,
 * statOffsets propagation to derived stats (physicalClash, evasion, initiative,
 * specialClash), and all 10 sceneStatExchange modes.
 *
 * No D1, R2, network, filesystem or RNG access. Never mutates inputs.
 */

export const SCENE_STAT_EXCHANGE_MODES=[
  'swapModifiers',
  'copyModifiers',
  'reverseModifiers',
  'stealIncreases',
  'powerSwap',
  'powerSplit',
  'guardSwap',
  'guardSplit',
  'speedSwap',
  'powerTrick'
] as const;

export type SceneStatExchangeMode=(typeof SCENE_STAT_EXCHANGE_MODES)[number];

export type StatModifierDirection={
  amount:number;
  [key:string]:unknown;
};

export type StatModifierEntry={
  up?:StatModifierDirection;
  down?:StatModifierDirection;
  [key:string]:StatModifierDirection|undefined;
};

export type CloseoutStatCard={
  dbId?:number|null;
  weightKg?:number|null;
  heightM?:number|null;
  _battleGroundVulnerable?:boolean;
  _battleGrounded?:boolean;
  _battleAirborne?:boolean;
  _battleFireWeakness?:boolean;
  _battleMinimized?:boolean;
  stats?:Readonly<Record<string,number>>;
  derived?:Readonly<Record<string,number>>;
  [key:string]:unknown;
};

export type CloseoutStatEffectRecord={
  grounded?:boolean;
  airborne?:boolean;
  airborneUntil?:number;
  fireWeakness?:boolean;
  minimized?:boolean;
  halfWeight?:boolean;
  statOffsets?:Readonly<Record<string,number>>;
  [key:string]:unknown;
};

export type CloseoutStatState={
  round?:number;
  closeout?:Readonly<Record<string,CloseoutStatEffectRecord>>;
  statEffects?:Readonly<Record<string,Readonly<Record<string,StatModifierEntry>>>>;
};

export type StatEffectParticipant={
  key:string;
  pokemonId?:number|null;
};

export type CloseoutStatEffectPlan={
  mode:SceneStatExchangeMode;
  nextStatEffects:Record<string,Record<string,StatModifierEntry>>;
  nextCloseout:Record<string,CloseoutStatEffectRecord>;
  changedStats:string[];
};

const DERIVED_PROPAGATION:Readonly<Record<string,readonly string[]>>={
  str:['physicalClash'],
  dex:['evasion','initiative'],
  spe:['specialClash']
};

const POWER_TRICK_PAIRS:Readonly<Record<string,string>>={
  str:'defense',
  spe:'specialDefense',
  defense:'str',
  specialDefense:'spe'
};

const MATCH_STATS:Readonly<Record<string,readonly string[]>>={
  powerSwap:['str','spe'],
  powerSplit:['str','spe'],
  guardSwap:['defense','specialDefense'],
  guardSplit:['defense','specialDefense'],
  speedSwap:['dex'],
  powerTrick:['str','spe','defense','specialDefense']
};

function effectFor(
  closeout:Readonly<Record<string,CloseoutStatEffectRecord>>|undefined,
  pokemonId:number|null|undefined
):CloseoutStatEffectRecord|undefined{
  const key=String(pokemonId??0);
  return closeout&&Object.hasOwn(closeout,key)?closeout[key]:undefined;
}

function cloneStatDirections(
  entry:StatModifierEntry|undefined
):StatModifierEntry{
  const out:StatModifierEntry={};
  if(!entry)return out;
  for(const [dir,val] of Object.entries(entry)){
    if(val!==undefined)out[dir]={...val};
  }
  return out;
}

function cloneStatMap(
  map:Readonly<Record<string,StatModifierEntry>>|undefined
):Record<string,StatModifierEntry>{
  const out:Record<string,StatModifierEntry>={};
  if(!map)return out;
  for(const [stat,entry] of Object.entries(map)){
    out[stat]=cloneStatDirections(entry);
  }
  return out;
}

function cloneAllStatEffects(
  src:Readonly<Record<string,Readonly<Record<string,StatModifierEntry>>>>|undefined
):Record<string,Record<string,StatModifierEntry>>{
  const out:Record<string,Record<string,StatModifierEntry>>={};
  if(!src)return out;
  for(const [key,map] of Object.entries(src)){
    out[key]=cloneStatMap(map);
  }
  return out;
}

function cloneAllCloseout(
  src:Readonly<Record<string,CloseoutStatEffectRecord>>|undefined
):Record<string,CloseoutStatEffectRecord>{
  const out:Record<string,CloseoutStatEffectRecord>={};
  if(!src)return out;
  for(const [key,rec] of Object.entries(src)){
    out[key]={
      ...rec,
      ...(rec?.statOffsets!==undefined?{statOffsets:{...rec.statOffsets}}:{})
    };
  }
  return out;
}

/**
 * Pure port of pokelar_battle_closeout_card
 * (public/api/battle_closeout_moves.php:85-99).
 */
export function applyCloseoutCard<T extends CloseoutStatCard>(
  state:Pick<CloseoutStatState,'round'|'closeout'>,
  pokemon:T
):T{
  const effect=effectFor(state.closeout,pokemon.dbId);
  const next:CloseoutStatCard={...pokemon};
  if(effect?.grounded){
    next._battleGroundVulnerable=true;
    next._battleGrounded=true;
  }else if(effect?.airborne||(effect?.airborneUntil??0)>=(state.round??1)){
    next._battleAirborne=true;
  }
  if(effect?.fireWeakness)next._battleFireWeakness=true;
  if(effect?.minimized)next._battleMinimized=true;
  if(effect?.halfWeight&&pokemon.weightKg!==undefined&&pokemon.weightKg!==null){
    next.weightKg=pokemon.weightKg/2;
  }
  if(effect?.minimized&&pokemon.heightM!==undefined&&pokemon.heightM!==null){
    next.heightM=pokemon.heightM/2;
  }
  return next as T;
}

/**
 * Pure port of pokelar_battle_closeout_stats
 * (public/api/battle_closeout_moves.php:101-116).
 */
export function applyCloseoutStats<T extends CloseoutStatCard>(
  state:Pick<CloseoutStatState,'closeout'>,
  pokemon:T
):T{
  const offsets=effectFor(state.closeout,pokemon.dbId)?.statOffsets;
  if(!offsets)return {...pokemon};

  const stats:Record<string,number>={...(pokemon.stats??{})};
  const derived:Record<string,number>={...(pokemon.derived??{})};

  for(const [stat,offset] of Object.entries(offsets)){
    if(Object.hasOwn(stats,stat)){
      const before=stats[stat];
      const after=Math.max(1,before+offset);
      stats[stat]=after;
      const delta=after-before;
      for(const derivedKey of DERIVED_PROPAGATION[stat]??[]){
        if(Object.hasOwn(derived,derivedKey)){
          derived[derivedKey]+=delta;
        }
      }
    }else if(Object.hasOwn(derived,stat)){
      derived[stat]=Math.max(1,derived[stat]+offset);
    }
  }

  return {
    ...pokemon,
    ...(pokemon.stats!==undefined?{stats}:{}),
    ...(pokemon.derived!==undefined?{derived}:{})
  } as T;
}

/**
 * Pure port of pokelar_battle_closeout_stat_effect
 * (public/api/battle_closeout_moves.php:118-168).
 */
export function planCloseoutStatEffect(opts:{
  state:Pick<CloseoutStatState,'closeout'|'statEffects'>;
  source:StatEffectParticipant;
  target:StatEffectParticipant;
  user:Pick<CloseoutStatCard,'stats'|'derived'>;
  victim:Pick<CloseoutStatCard,'stats'|'derived'>;
  mode:SceneStatExchangeMode;
}):CloseoutStatEffectPlan{
  const {state,source,target,user,victim,mode}=opts;
  const a=source.key;
  const b=target.key;
  const nextStatEffects=cloneAllStatEffects(state.statEffects);
  const nextCloseout=cloneAllCloseout(state.closeout);
  const x=nextStatEffects[a]??{};
  const y=nextStatEffects[b]??{};
  const changedStats:string[]=[];

  if(mode==='swapModifiers'){
    nextStatEffects[a]=y;
    nextStatEffects[b]=x;
    changedStats.push(...new Set([...Object.keys(x),...Object.keys(y)]));
  }else if(mode==='copyModifiers'){
    nextStatEffects[a]=cloneStatMap(y);
    changedStats.push(...Object.keys(y));
  }else if(mode==='reverseModifiers'){
    const reversedMap:Record<string,StatModifierEntry>={};
    for(const [stat,directions] of Object.entries(y)){
      const reversed:StatModifierEntry={};
      for(const [direction,effect] of Object.entries(directions)){
        if(!effect)continue;
        reversed[direction==='up'?'down':'up']={
          ...effect,
          amount:-effect.amount
        };
      }
      reversedMap[stat]=reversed;
      changedStats.push(stat);
    }
    nextStatEffects[b]=reversedMap;
  }else if(mode==='stealIncreases'){
    const nextA=cloneStatMap(x);
    const nextB=cloneStatMap(y);
    for(const [stat,directions] of Object.entries(y)){
      const up=directions?.up;
      if(!up)continue;
      const currentA=nextA[stat]?.up?.amount??0;
      if(up.amount>currentA){
        nextA[stat]={...(nextA[stat]??{}),up:{...up}};
      }
      if(nextB[stat]){
        const updatedB={...nextB[stat]};
        delete updatedB.up;
        if(Object.keys(updatedB).length===0){
          delete nextB[stat];
        }else{
          nextB[stat]=updatedB;
        }
      }
      changedStats.push(stat);
    }
    nextStatEffects[a]=nextA;
    nextStatEffects[b]=nextB;
  }else{
    const stats=MATCH_STATS[mode]??[];
    // Match PHP `$user['stats'] + $user['derived']` (stats take precedence on overlap).
    const first:Record<string,number>={...(user.derived??{}),...(user.stats??{})};
    const second:Record<string,number>={...(victim.derived??{}),...(victim.stats??{})};
    const srcIdKey=String(source.pokemonId??0);
    const tgtIdKey=String(target.pokemonId??0);
    const ownRec:CloseoutStatEffectRecord=nextCloseout[srcIdKey]??{};
    const oppRec:CloseoutStatEffectRecord=nextCloseout[tgtIdKey]??{};
    const own:Record<string,number>={...(ownRec.statOffsets??{})};
    const opposing:Record<string,number>={...(oppRec.statOffsets??{})};

    for(const stat of stats){
      const firstVal=first[stat]??0;
      if(mode==='powerTrick'){
        const pair=POWER_TRICK_PAIRS[stat];
        own[stat]=(own[stat]??0)+(first[pair]??0)-firstVal;
      }else{
        const secondVal=second[stat]??0;
        const split=mode.endsWith('Split');
        const mean=Math.trunc((firstVal+secondVal)/2);
        own[stat]=(own[stat]??0)+(split?mean:secondVal)-firstVal;
        opposing[stat]=(opposing[stat]??0)+(split?mean:firstVal)-secondVal;
      }
      changedStats.push(stat);
    }

    ownRec.statOffsets=own;
    nextCloseout[srcIdKey]=ownRec;
    if(mode!=='powerTrick'){
      oppRec.statOffsets=opposing;
      nextCloseout[tgtIdKey]=oppRec;
    }
  }

  return {
    mode,
    nextStatEffects,
    nextCloseout,
    changedStats
  };
}
