import {TYPE_CHART,typeKey} from './battle-rules.ts';
import {battleCloseoutMode,type ProtectionMoveRules} from './battle-protection.ts';
import {firstCopyableAbility,type CopyableAbility} from './battle-effects-helpers.ts';
import {
  planCloseoutStatEffect,
  type CloseoutStatEffectRecord,
  type SceneStatExchangeMode,
  type StatModifierEntry
} from './battle-closeout-stats.ts';

/**
 * Pure TypeScript port of the scene orchestration portion of
 * pokelar_battle_closeout_apply (public/api/battle_closeout_moves.php:182-239)
 * covering moveRestriction (knownByOpponent / support / previousRound),
 * sceneAbility (all 7 modes), sceneTypeExchange (all 4 modes), and delegation
 * to planCloseoutStatEffect (excluding stealIncreases, matching PHP line 225),
 * plus the perishAt / venomDrench / lifeDew lifecycle entries of
 * pokelar_battle_closeout_round (lines 435-470).
 *
 * No D1, R2, network, filesystem or implicit RNG access. Never mutates inputs.
 */

export type SceneAbilityMode=
  |'insomnia'
  |'simple'
  |'suppress'
  |'copy'
  |'give'
  |'swap'
  |'conditionalSuppress';

export type SceneTypeExchangeMode=
  |'copy'
  |'randomPrimary'
  |'dropFire'
  |'dropElectric';

export type CloseoutSceneRecord=CloseoutStatEffectRecord&{
  imprison?:boolean;
  supportUntil?:number;
  previousRoundUntil?:number;
  powerZero?:Readonly<Record<string,boolean>>;
  perishAt?:number;
  venomDrench?:Record<string,unknown>;
  lifeDew?:number;
};

export type CloseoutSceneParticipant={
  key:string;
  team?:string;
  active?:boolean;
  pokemonId?:number|null;
};

export type CloseoutSceneCard={
  dbId?:number|null;
  hpCurrent?:number|null;
  types?:string|null;
  abilities?:readonly CopyableAbility[];
  stats?:Readonly<Record<string,number>>;
  derived?:Readonly<Record<string,number>>;
};

export type CloseoutSceneState={
  round:number;
  closeout?:Readonly<Record<string,CloseoutSceneRecord>>;
  combatEffects?:Readonly<Record<string,{damageThisTurn?:Readonly<Record<string,{round?:number}>>}>>;
  abilityOverrides?:Readonly<Record<number,readonly CopyableAbility[]>>;
  moveTypeChanges?:Readonly<Record<number,{replace:string;allowTypeless:boolean}>>;
  statEffects?:Readonly<Record<string,Readonly<Record<string,StatModifierEntry>>>>;
  participants?:Readonly<Record<string,CloseoutSceneParticipant>>;
};

export type CloseoutScenePendingDecision={
  type:'randomPrimaryType';
  sourcePokemonId:number;
  candidates:string[];
};

export type CloseoutScenePlan={
  applied:boolean;
  notes:string[];
  nextCloseout:Record<string,CloseoutSceneRecord>;
  nextAbilityOverrides:Record<number,CopyableAbility[]>;
  nextMoveTypeChanges:Record<number,{replace:string;allowTypeless:boolean}>;
  nextStatEffects:Record<string,Record<string,StatModifierEntry>>;
  syncGasRequired:boolean;
  pendingDecisions:CloseoutScenePendingDecision[];
};

export type CloseoutRoundLifecycleResult={
  nextCloseout:Record<string,CloseoutSceneRecord>;
  perishSacrifices:Array<{participantKey:string;pokemonId:number;delta:number;hpBefore:number;reason:'Ultimocanto'}>;
  venomDrenchTriggers:Array<{participantKey:string;pokemonId:number;record:Record<string,unknown>}>;
  lifeDewHeals:Array<{participantKey:string;pokemonId:number;amount:1;name:'Goccia Vitale'}>;
};

function splitTypes(raw:string|null|undefined):string[]{
  const out:string[]=[];
  const seen=new Set<string>();
  for(const token of String(raw??'').split(/[\s/,;|]+/u)){
    const key=typeKey(token);
    if(key&&!seen.has(key)){
      seen.add(key);
      out.push(key);
    }
  }
  return out;
}

function cloneCloseout(
  src:Readonly<Record<string,CloseoutSceneRecord>>|undefined
):Record<string,CloseoutSceneRecord>{
  const out:Record<string,CloseoutSceneRecord>={};
  for(const [k,v] of Object.entries(src??{})){
    out[k]={
      ...v,
      ...(v?.statOffsets!==undefined?{statOffsets:{...v.statOffsets}}:{}),
      ...(v?.powerZero!==undefined?{powerZero:{...v.powerZero}}:{}),
      ...(v?.venomDrench!==undefined?{venomDrench:{...v.venomDrench}}:{})
    };
  }
  return out;
}

function cloneOverrides(
  src:Readonly<Record<number,readonly CopyableAbility[]>>|undefined
):Record<number,CopyableAbility[]>{
  const out:Record<number,CopyableAbility[]>={};
  for(const [idStr,list] of Object.entries(src??{})){
    out[Number(idStr)]=list.map((a)=>({...a}));
  }
  return out;
}

function cloneTypeChanges(
  src:Readonly<Record<number,{replace:string;allowTypeless:boolean}>>|undefined
):Record<number,{replace:string;allowTypeless:boolean}>{
  const out:Record<number,{replace:string;allowTypeless:boolean}>={};
  for(const [idStr,v] of Object.entries(src??{})){
    out[Number(idStr)]={...v};
  }
  return out;
}

function cloneStatEffects(
  src:Readonly<Record<string,Readonly<Record<string,StatModifierEntry>>>>|undefined
):Record<string,Record<string,StatModifierEntry>>{
  const out:Record<string,Record<string,StatModifierEntry>>={};
  for(const [k,map] of Object.entries(src??{})){
    const inner:Record<string,StatModifierEntry>={};
    for(const [stat,dirs] of Object.entries(map)){
      const copy:StatModifierEntry={};
      for(const [dir,val] of Object.entries(dirs)){
        if(val!==undefined)copy[dir]={...val};
      }
      inner[stat]=copy;
    }
    out[k]=inner;
  }
  return out;
}

/**
 * Pure port of pokelar_battle_closeout_apply lines 182-239.
 * Callers pass `selectedPrimaryType` (or `randomPrimaryIndex`) to resolve
 * `randomPrimary` deterministically; otherwise a pending decision is returned.
 */
export function planCloseoutScene(opts:{
  state:CloseoutSceneState;
  rules:ProtectionMoveRules;
  source:CloseoutSceneParticipant;
  target:CloseoutSceneParticipant;
  user:CloseoutSceneCard|null|undefined;
  card:CloseoutSceneCard|null|undefined;
  liveUser?:Pick<CloseoutSceneCard,'stats'|'derived'>;
  liveVictim?:Pick<CloseoutSceneCard,'stats'|'derived'>;
  allyStatusBlocked?:boolean;
  selectedPrimaryType?:string|null;
  randomPrimaryIndex?:number;
}):CloseoutScenePlan{
  const {state,rules,source,target,user,card}=opts;
  const srcId=source.pokemonId??0;
  const tgtId=target.pokemonId??0;
  const round=state.round;

  let nextCloseout=cloneCloseout(state.closeout);
  const nextAbilityOverrides=cloneOverrides(state.abilityOverrides);
  const nextMoveTypeChanges=cloneTypeChanges(state.moveTypeChanges);
  let nextStatEffects=cloneStatEffects(state.statEffects);
  const notes:string[]=[];
  const pendingDecisions:CloseoutScenePendingDecision[]=[];
  let syncGasRequired=false;

  const restriction=battleCloseoutMode(rules,'moveRestriction');
  const ability=battleCloseoutMode(rules,'sceneAbility') as SceneAbilityMode|null;
  const stats=battleCloseoutMode(rules,'sceneStatExchange') as SceneStatExchangeMode|null;
  const typeMode=battleCloseoutMode(rules,'sceneTypeExchange') as SceneTypeExchangeMode|null;

  if(!restriction&&!ability&&!stats&&!typeMode){
    return {
      applied:false,
      notes,
      nextCloseout,
      nextAbilityOverrides,
      nextMoveTypeChanges,
      nextStatEffects,
      syncGasRequired,
      pendingDecisions
    };
  }
  if(!user||!card){
    return {
      applied:false,
      notes,
      nextCloseout,
      nextAbilityOverrides,
      nextMoveTypeChanges,
      nextStatEffects,
      syncGasRequired,
      pendingDecisions
    };
  }

  const srcKey=String(srcId);
  const tgtKey=String(tgtId);
  const ensure=(k:string):CloseoutSceneRecord=>{
    if(!nextCloseout[k])nextCloseout[k]={};
    return nextCloseout[k];
  };

  // 1. moveRestriction (PHP lines 197-203)
  if(restriction==='knownByOpponent'&&srcId){
    ensure(srcKey).imprison=true;
  }
  if(
    (restriction==='support'||restriction==='previousRound')&&
    tgtId&&
    (card.hpCurrent??0)>0&&
    !opts.allyStatusBlocked
  ){
    const rec=ensure(tgtKey);
    const field=restriction==='support'?'supportUntil':'previousRoundUntil';
    rec[field]=Math.max(round+3,rec[field]??0);
    notes.push('Uso delle mosse limitato per quattro round');
  }

  // 2. sceneAbility (PHP lines 204-224)
  if(ability&&tgtId&&(card.hpCurrent??0)>0){
    const previous=firstCopyableAbility(card);
    const own=firstCopyableAbility(user);
    const replacement:CopyableAbility|null=
      ability==='insomnia'
        ?{name:'Insonnia',nameEn:'Insomnia',isActive:true}
        :ability==='simple'
          ?{name:'Disinvoltura',nameEn:'Simple',isActive:true}
          :(ability==='copy'||ability==='swap')
            ?previous
            :ability==='give'
              ?own
              :null;

    if(ability==='insomnia'||ability==='simple'||ability==='suppress'||ability==='conditionalSuppress'){
      const dmgMap=state.combatEffects?.[source.key]?.damageThisTurn;
      const hitRound=dmgMap&&Object.hasOwn(dmgMap,tgtKey)?dmgMap[tgtKey]?.round:undefined;
      const trigger=ability!=='conditionalSuppress'||hitRound===round;
      if(trigger&&previous){
        nextAbilityOverrides[tgtId]=replacement?[replacement]:[];
      }
    }else if(ability==='copy'&&previous&&own&&srcId){
      nextAbilityOverrides[srcId]=[previous];
    }else if(ability==='give'&&previous&&own){
      nextAbilityOverrides[tgtId]=[own];
    }else if(ability==='swap'&&previous&&own&&srcId){
      nextAbilityOverrides[srcId]=[previous];
      nextAbilityOverrides[tgtId]=[own];
    }
    syncGasRequired=true;
  }

  // 3. sceneStatExchange (PHP lines 225-226; stealIncreases intentionally skipped here)
  if(stats&&stats!=='stealIncreases'){
    const statPlan=planCloseoutStatEffect({
      state:{closeout:nextCloseout,statEffects:nextStatEffects},
      source,
      target,
      user:opts.liveUser??user,
      victim:opts.liveVictim??card,
      mode:stats
    });
    nextStatEffects=statPlan.nextStatEffects;
    nextCloseout={...nextCloseout,...(statPlan.nextCloseout as Record<string,CloseoutSceneRecord>)};
  }

  // 4. sceneTypeExchange (PHP lines 227-239)
  if(typeMode&&srcId){
    let types=splitTypes(user.types);
    if(typeMode==='copy'){
      types=splitTypes(card.types);
      nextMoveTypeChanges[srcId]={replace:types.join('/'),allowTypeless:true};
    }else if(typeMode==='randomPrimary'){
      const candidates=Object.keys(TYPE_CHART).filter((t)=>!types.includes(t));
      let chosen:string|null=null;
      if(opts.selectedPrimaryType&&candidates.includes(opts.selectedPrimaryType)){
        chosen=opts.selectedPrimaryType;
      }else if(
        opts.randomPrimaryIndex!==undefined&&
        opts.randomPrimaryIndex>=0&&
        opts.randomPrimaryIndex<candidates.length
      ){
        chosen=candidates[opts.randomPrimaryIndex];
      }else if(candidates.length===1){
        chosen=candidates[0];
      }
      if(chosen){
        const nextTypes=[...types];
        nextTypes[0]=chosen;
        nextMoveTypeChanges[srcId]={replace:nextTypes.join('/'),allowTypeless:true};
      }else{
        pendingDecisions.push({
          type:'randomPrimaryType',
          sourcePokemonId:srcId,
          candidates
        });
      }
    }else{
      const lost=typeMode==='dropFire'?'fire':'electric';
      types=types.filter((t)=>t!==lost);
      const rec=ensure(srcKey);
      rec.powerZero={...(rec.powerZero??{}),[lost]:true};
      nextMoveTypeChanges[srcId]={replace:types.join('/'),allowTypeless:true};
    }
  }

  return {
    applied:true,
    notes,
    nextCloseout,
    nextAbilityOverrides,
    nextMoveTypeChanges,
    nextStatEffects,
    syncGasRequired,
    pendingDecisions
  };
}

/**
 * Pure port of the perishAt / venomDrench / lifeDew sections of
 * pokelar_battle_closeout_round (public/api/battle_closeout_moves.php:435-470).
 */
export function planCloseoutRoundLifecycle(opts:{
  state:Pick<CloseoutSceneState,'round'|'closeout'|'participants'>;
  cardsByPokemonId?:Readonly<Record<string,Pick<CloseoutSceneCard,'hpCurrent'>|undefined>>;
}):CloseoutRoundLifecycleResult{
  const {state,cardsByPokemonId}=opts;
  const round=state.round;
  const nextCloseout=cloneCloseout(state.closeout);
  const perishSacrifices:CloseoutRoundLifecycleResult['perishSacrifices']=[];
  const venomDrenchTriggers:CloseoutRoundLifecycleResult['venomDrenchTriggers']=[];
  const lifeDewHeals:CloseoutRoundLifecycleResult['lifeDewHeals']=[];

  for(const [memberKey,member] of Object.entries(state.participants??{})){
    const pid=member?.pokemonId??0;
    if(!pid)continue;
    const idKey=String(pid);
    if(!Object.hasOwn(nextCloseout,idKey))continue;
    const effects=nextCloseout[idKey];
    const key=member.key??memberKey;

    if(effects.perishAt&&!member.active){
      delete effects.perishAt;
    }
    if(effects.perishAt===round+1){
      const hpBefore=cardsByPokemonId?.[idKey]?.hpCurrent??0;
      if(hpBefore>0){
        perishSacrifices.push({
          participantKey:key,
          pokemonId:pid,
          delta:-hpBefore,
          hpBefore,
          reason:'Ultimocanto'
        });
      }
      delete effects.perishAt;
    }

    if(effects.venomDrench!==undefined){
      venomDrenchTriggers.push({
        participantKey:key,
        pokemonId:pid,
        record:{...effects.venomDrench}
      });
      delete effects.venomDrench;
    }

    if(effects.lifeDew!==undefined&&effects.lifeDew>=round&&member.active){
      lifeDewHeals.push({
        participantKey:key,
        pokemonId:pid,
        amount:1,
        name:'Goccia Vitale'
      });
    }
    if((effects.lifeDew??0)<=round){
      delete effects.lifeDew;
    }
  }

  return {
    nextCloseout,
    perishSacrifices,
    venomDrenchTriggers,
    lifeDewHeals
  };
}
