import {transferSubstitute,type ProtectionFieldEffect} from './battle-protection.ts';

/**
 * Pure TypeScript port of lifecycle helpers from public/api/battle_moves_v6.php:
 * - pokelar_battle_v6_wishes (lines 322-333)
 * - pokelar_battle_v6_inherit_wish (lines 335-338)
 * - pokelar_battle_v6_cleanup (lines 340-359)
 * - pokelar_battle_v6_snatch (lines 361-399)
 * - pokelar_battle_v6_sacrifice (lines 401-425)
 *
 * No D1, R2, network, filesystem or implicit RNG access. Never mutates inputs.
 */

export type V6WishEntry={
  round:number;
  target:string;
  slot?:boolean;
  [key:string]:unknown;
};

export type V6Participant={
  key:string;
  name?:string;
  team:string;
  active?:boolean;
  pokemonId?:number|null;
  trainerId?:number|null;
};

export type V6Card={
  hpCurrent:number;
  isReserve?:boolean;
};

export type V6FieldEffect=ProtectionFieldEffect&{
  kind?:string;
  name?:string;
  team?:string;
  v6Temporary?:boolean;
  fieldRule?:{effect?:string;[key:string]:unknown};
  [key:string]:unknown;
};

export type V6CombatEffect={
  v6LunarPenalty?:unknown;
  v6LuckyChant?:unknown;
  stockpile?:unknown;
  healBlockedUntil?:unknown;
  v6Regeneration?:unknown;
  v6RegenerationTick?:unknown;
  v6SnatchRound?:number;
  charge?:{slug?:string;targets?:readonly string[];[key:string]:unknown};
  abilityStats?:unknown;
  competitive?:unknown;
  defiant?:unknown;
  speedBoost?:unknown;
  shield?:unknown;
  profileShield?:unknown;
  [key:string]:unknown;
};

export type V6PendingAction={
  id:string;
  key:string;
  targets:readonly string[];
  roll?:{passed?:boolean};
  damageByTarget?:Readonly<Record<string,unknown>>;
  v6StolenHeal?:string;
  move?:Record<string,unknown>;
  isStealableHeal?:boolean;
  [key:string]:unknown;
};

export type V6LifecycleState={
  round:number;
  sceneEnded?:boolean;
  terrainSuppressed?:boolean;
  participants:Readonly<Record<string,V6Participant>>;
  v6Wishes?:Readonly<Record<string,V6WishEntry>>;
  v6Actions?:Readonly<Record<string,unknown>>;
  combatEffects?:Readonly<Record<string,V6CombatEffect>>;
  statEffects?:Readonly<Record<string,Readonly<Record<string,Readonly<Record<string,{amount?:number;[key:string]:unknown}>>>>>>;
  effects?:Readonly<Record<string,V6FieldEffect>>;
  pending?:Readonly<Record<string,V6PendingAction>>;
};

export function planV6Wishes(state:Pick<V6LifecycleState,'round'|'v6Wishes'|'participants'>):{
  nextWishes:Record<string,V6WishEntry>;
  journal:Array<{name:'Desiderio';key:string;pokemonId:number|null;amount:3}>;
}{
  const nextWishes:Record<string,V6WishEntry>={};
  const journal:Array<{name:'Desiderio';key:string;pokemonId:number|null;amount:3}>=[];
  for(const [id,wish] of Object.entries(state.v6Wishes??{})){
    if(wish.round>state.round){
      nextWishes[id]={...wish};
      continue;
    }
    const target=state.participants[wish.target];
    if(target?.active){
      journal.push({
        name:'Desiderio',
        key:target.key,
        pokemonId:target.pokemonId??null,
        amount:3
      });
    }
  }
  return {nextWishes,journal};
}

export function planV6InheritWish(
  v6Wishes:Readonly<Record<string,V6WishEntry>>|undefined,
  fromKey:string,
  toKey:string
):Record<string,V6WishEntry>{
  const next:Record<string,V6WishEntry>={};
  for(const [id,wish] of Object.entries(v6Wishes??{})){
    next[id]=(wish.slot&&wish.target===fromKey)
      ?{...wish,target:toKey}
      :{...wish};
  }
  return next;
}

export function planV6Cleanup(opts:{
  state:V6LifecycleState;
  cardsByPokemonId:Readonly<Record<string,Pick<V6Card,'hpCurrent'>|undefined>>;
}):{
  nextWishes:Record<string,V6WishEntry>|undefined;
  nextActions:Record<string,unknown>|undefined;
  nextCombatEffects:Record<string,V6CombatEffect>;
  nextEffects:Record<string,V6FieldEffect>;
}{
  const {state,cardsByPokemonId}=opts;
  const ended=Boolean(state.sceneEnded);
  const nextWishes=ended?undefined:Object.fromEntries(
    Object.entries(state.v6Wishes??{}).map(([k,v])=>[k,{...v}])
  );
  const nextActions=ended?undefined:{...(state.v6Actions??{})};
  const nextCombatEffects:Record<string,V6CombatEffect>={};
  for(const [k,v] of Object.entries(state.combatEffects??{})){
    nextCombatEffects[k]={...v};
  }
  const nextEffects:Record<string,V6FieldEffect>={};
  for(const [k,v] of Object.entries(state.effects??{})){
    if(ended&&v.v6Temporary)continue;
    nextEffects[k]={...v};
  }

  for(const [key,member] of Object.entries(state.participants)){
    const eff=nextCombatEffects[key];
    if(ended&&eff){
      delete eff.v6LunarPenalty;
      delete eff.v6LuckyChant;
      delete eff.stockpile;
      delete eff.healBlockedUntil;
    }
    if(!member.pokemonId)continue;
    const hp=cardsByPokemonId[String(member.pokemonId)]?.hpCurrent??0;
    if(ended||(eff?.v6Regeneration!=null&&hp<=0)){
      if(eff){
        delete eff.v6Regeneration;
        delete eff.v6RegenerationTick;
      }
      delete nextEffects[`ingrain:${key}`];
    }
    const charge=eff?.charge;
    if(charge?.slug==='sky-drop'){
      const tKey=charge.targets?.[0]??'';
      const target=state.participants[tKey];
      const tHp=target?.pokemonId?(cardsByPokemonId[String(target.pokemonId)]?.hpCurrent??0):0;
      if(!target?.active||tHp<=0){
        delete eff!.charge;
      }
    }
  }

  return {nextWishes,nextActions,nextCombatEffects,nextEffects};
}

export function planV6Snatch(opts:{
  state:V6LifecycleState;
  source:V6Participant;
  target:V6Participant;
  pendingId:string;
}):
  |{status:'error';reason:string}
  |{
    status:'applied';
    nextCombatEffects:Record<string,V6CombatEffect>;
    nextStatEffects:Record<string,Record<string,Record<string,{amount?:number;[key:string]:unknown}>>>;
    nextEffects:Record<string,V6FieldEffect>;
    nextPending:Record<string,V6PendingAction>;
    transferredSubstitute:boolean;
    stolenPendingIds:string[];
    label:'Effetti trasferiti';
  }{
  const {state,source,target,pendingId}=opts;
  const key=source.key;
  const from=target.key;
  if(state.combatEffects?.[from]?.v6SnatchRound===state.round){
    return {status:'error',reason:'Il bersaglio ha già usato Scippo nel round.'};
  }

  const nextCombatEffects:Record<string,V6CombatEffect>={};
  for(const [k,v] of Object.entries(state.combatEffects??{})){
    nextCombatEffects[k]={...v};
  }
  if(!nextCombatEffects[key])nextCombatEffects[key]={};
  nextCombatEffects[key].v6SnatchRound=state.round;

  const nextStatEffects:Record<string,Record<string,Record<string,{amount?:number;[key:string]:unknown}>>>={};
  for(const [k,map] of Object.entries(state.statEffects??{})){
    const inner:Record<string,Record<string,{amount?:number;[key:string]:unknown}>>={};
    for(const [stat,dirs] of Object.entries(map)){
      inner[stat]=Object.fromEntries(Object.entries(dirs).map(([d,e])=>[d,{...e}]));
    }
    nextStatEffects[k]=inner;
  }
  if(!nextStatEffects[key])nextStatEffects[key]={};
  for(const [stat,dirs] of Object.entries(nextStatEffects[from]??{})){
    if(!nextStatEffects[key][stat])nextStatEffects[key][stat]={};
    for(const [dir,eff] of Object.entries(dirs)){
      const existing=Math.abs(nextStatEffects[key][stat][dir]?.amount??0);
      if(Math.abs(eff.amount??0)>=existing){
        nextStatEffects[key][stat][dir]={...eff};
      }
    }
  }
  delete nextStatEffects[from];

  for(const field of ['abilityStats','competitive','defiant','speedBoost','shield','profileShield'] as const){
    if(nextCombatEffects[from]?.[field]===undefined)continue;
    nextCombatEffects[key][field]=nextCombatEffects[from][field];
    delete nextCombatEffects[from][field];
  }

  const sub=transferSubstitute(
    {terrainSuppressed:state.terrainSuppressed,effects:state.effects},
    {key:from},
    {key,team:source.team,pokemonId:source.pokemonId??null}
  );
  const nextEffects:Record<string,V6FieldEffect>={...(sub.effects as Record<string,V6FieldEffect>)};

  if(source.team!==target.team){
    for(const [id,effect] of Object.entries({...nextEffects})){
      if(effect.team!==target.team)continue;
      const ruleEff=effect.fieldRule?.effect??'';
      if(
        !['forceField','entryHazard','terrain','initiativeBoost'].includes(ruleEff)&&
        id!==`tailwind:${target.team}`
      ){
        continue;
      }
      const suffix=`:${target.team}`;
      const nextId=id.endsWith(suffix)?`${id.slice(0,-suffix.length)}:${source.team}`:id;
      delete nextEffects[id];
      nextEffects[nextId]={...effect,key:nextId,team:source.team};
    }
  }

  const nextPending:Record<string,V6PendingAction>={};
  const stolenPendingIds:string[]=[];
  for(const [id,action] of Object.entries(state.pending??{})){
    const copy:V6PendingAction={...action};
    if(
      id!==pendingId&&
      action.key===from&&
      action.roll?.passed&&
      action.isStealableHeal&&
      action.targets.length===1&&
      !Object.hasOwn(action.damageByTarget??{},action.targets[0])
    ){
      copy.v6StolenHeal=key;
      stolenPendingIds.push(id);
    }
    nextPending[id]=copy;
  }

  return {
    status:'applied',
    nextCombatEffects,
    nextStatEffects,
    nextEffects,
    nextPending,
    transferredSubstitute:sub.transferred,
    stolenPendingIds,
    label:'Effetti trasferiti'
  };
}

export function planV6Sacrifice(opts:{
  source:V6Participant;
  ally:V6Participant|null|undefined;
  sourceHpCurrent:number;
  allyCard:V6Card|null|undefined;
  allyHpRoom:number;
  slug:'healing-wish'|'lunar-dance';
  sacrificeRollSuccesses?:number;
}):
  |{status:'error';reason:string}
  |{status:'pending_roll';pool:number;difficulty:1;formula:'Lunardanza'}
  |{
    status:'applied';
    sacrificeLoss:number;
    healTargetKey:string;
    healComplete:true;
    revive:boolean;
    cureAll:true;
    needsSwitchIn:boolean;
    switchChoice:string|null;
  }{
  const {source,ally,sourceHpCurrent,allyCard,allyHpRoom,slug}=opts;
  if(!ally||source.key===ally.key){
    return {status:'error',reason:'Scegli un altro Pokémon da curare.'};
  }
  if(
    !allyCard||
    (allyCard.hpCurrent<=0&&slug==='healing-wish')||
    (!ally.active&&(ally.trainerId!==source.trainerId||Boolean(allyCard.isReserve)))||
    (allyCard.hpCurrent<=0&&allyHpRoom<1)
  ){
    return {status:'error',reason:'L’alleato scelto non può ricevere la cura.'};
  }
  let loss=Math.max(0,sourceHpCurrent);
  if(slug==='lunar-dance'){
    if(opts.sacrificeRollSuccesses===undefined){
      return {status:'pending_roll',pool:loss,difficulty:1,formula:'Lunardanza'};
    }
    loss=Math.min(loss,Math.max(0,opts.sacrificeRollSuccesses));
  }
  return {
    status:'applied',
    sacrificeLoss:loss,
    healTargetKey:ally.key,
    healComplete:true,
    revive:slug==='lunar-dance',
    cureAll:true,
    needsSwitchIn:!ally.active,
    switchChoice:!ally.active?(source.trainerId?String(ally.pokemonId??''):ally.key):null
  };
}
