// Pure TypeScript port of round-start/turn/switch/weather ability planners from
// public/api/battle_effects.php (lines 266-287, 1185-1260, 1343-1397):
//   1. pokelar_battle_round_stat_abilities      -> planRoundStatAbilities
//   2. pokelar_battle_round_ability_order       -> planRoundAbilityOrder
//   3. pokelar_battle_truant_turn               -> planTruantTurn
//   4. pokelar_battle_cannot_switch             -> checkCannotSwitch
//   5. pokelar_battle_team_protected_in_scope   -> isTeamProtectedByAbility
//   6. pokelar_battle_extreme_weather_damage    -> planExtremeWeatherDamage
//
// Zero DB/PDO/D1/network/filesystem/RNG access. Never mutates inputs.
// Reuses existing cloudflare helpers.

import {damageAfterType,typeKey,typeModifier,type BattleRoll} from './battle-rules.ts';
import {abilitySlugs} from './battle-held.ts';
import {type HeldEffect} from './battle-held-passives.ts';
import {isGroundImmune} from './battle-attack-effectiveness.ts';
import {isWeatherDamageBlocked} from './battle-ability-combat.ts';
import {fieldHas,type FieldEffectRecord} from './battle-field-profiles.ts';

type AbilityRef=string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean};

const MOODY_STATS=['str','dex','vit','spe','ins'] as const;
export type MoodyStat=(typeof MOODY_STATS)[number];

function slugText(raw:string):string{
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g,'')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g,'-')
    .replace(/^-+|-+$/g,'');
}

function hasAnyAbility(
  abilities:readonly AbilityRef[]|undefined,
  targets:readonly string[]
):boolean{
  const owned=new Set(abilitySlugs(abilities));
  return targets.some((slug)=>owned.has(slug));
}

function hasType(types:string|null|undefined,expected:string):boolean{
  return String(types??'')
    .split(/[\s/,;|]+/u)
    .some((part)=>part!==''&&typeKey(part)===expected);
}

function activeWeatherSlug(state:{
  airLock?:boolean;
  effects?:Readonly<Record<string,FieldEffectRecord&{kind?:string;name?:string}>>;
}):string{
  if(state.airLock)return '';
  const list=Object.values(state.effects??{}).reverse();
  for(const effect of list){
    if(effect.kind==='Meteo'){
      return slugText(String(effect.name??''));
    }
  }
  return '';
}

export type RoundAbilityParticipant={
  key:string;
  name:string;
  team:string;
  trainerId?:number|null;
  pokemonId:number|null;
  active?:boolean;
  inArena?:boolean;
};

export type RoundAbilityCard={
  dbId?:number;
  hpCurrent:number;
  loyalty?:number;
  types?:string;
  abilities?:readonly AbilityRef[];
  stats?:Readonly<Record<string,number>>;
  heldEffects?:readonly HeldEffect[];
  battleGroundVulnerable?:boolean;
  battleGravity?:boolean;
  battleProfile?:{
    commanderScene?:boolean;
    typeOverrides?:Readonly<Record<string,number|'immune'>>;
  };
};

export type RoundAbilityEffectRecord={
  enteredRound?:number;
  speedBoost?:number;
  truantTurn?:string|null;
  truantCheck?:boolean;
  truantBlocked?:boolean;
  commanderBlocked?:boolean;
  abilityStats?:Readonly<Record<string,Readonly<Record<string,number>>>>;
};

export type RoundAbilityState={
  round:number;
  turnSequence?:number;
  activeKey?:string;
  airLock?:boolean;
  terrainSuppressed?:boolean;
  participants:Readonly<Record<string,RoundAbilityParticipant>>;
  combatEffects?:Readonly<Record<string,RoundAbilityEffectRecord>>;
  effects?:Readonly<Record<string,FieldEffectRecord&{
    kind?:string;
    name?:string;
    grapple?:boolean;
    owner?:string;
  }>>;
};

export type RoundStatAbilitiesResult={
  moodyPatches:Record<string,Record<string,number>>;
  speedBoostPatches:Record<string,number>;
  pendingDecisions:Array<{kind:'moodyPick';participantKey:string;stats:readonly MoodyStat[]}>;
  messages:string[];
};

/** 1. Pure port of pokelar_battle_round_stat_abilities (lines 266-287). */
export function planRoundStatAbilities(opts:{
  state:RoundAbilityState;
  cardsByPokemonId:Readonly<Record<string,RoundAbilityCard|undefined>>;
  /** Optional caller-supplied [upStat, downStat] pair per participant key for Moody. */
  moodyChoices?:Readonly<Record<string,readonly [MoodyStat,MoodyStat]>>;
}):RoundStatAbilitiesResult{
  const {state,cardsByPokemonId,moodyChoices={}}=opts;
  const moodyPatches:Record<string,Record<string,number>>={};
  const speedBoostPatches:Record<string,number>={};
  const pendingDecisions:RoundStatAbilitiesResult['pendingDecisions']=[];
  const messages:string[]=[];

  for(const [key,entry] of Object.entries(state.participants)){
    if(!entry.active||!entry.pokemonId)continue;
    const card=cardsByPokemonId[String(entry.pokemonId)];
    if(!card||card.hpCurrent<=0)continue;

    const amount=state.combatEffects?.[key]?.speedBoost??0;
    if(hasAnyAbility(card.abilities,['moody','altalena'])){
      if(Object.hasOwn(moodyChoices,key)){
        const [up,down]=moodyChoices[key];
        if(up!==down&&MOODY_STATS.includes(up)&&MOODY_STATS.includes(down)){
          moodyPatches[key]={[up]:1,[down]:-1};
          messages.push(`${entry.name} · Altalena`);
        }
      }else{
        pendingDecisions.push({kind:'moodyPick',participantKey:key,stats:MOODY_STATS});
      }
    }
    if(amount>=3||!hasAnyAbility(card.abilities,['speed-boost','acceleratore'])){
      continue;
    }
    const nextBoost=amount+1;
    speedBoostPatches[key]=nextBoost;
    messages.push(`${entry.name} · Acceleratore +${nextBoost}`);
  }

  return {moodyPatches,speedBoostPatches,pendingDecisions,messages};
}

export type RoundAbilityOrderResult={
  initiatives:Record<string,number>;
  clearKeys:string[];
  pendingDecisions:Array<{kind:'quickDrawOpportunity';participantKey:string;pool:3}>;
};

/** 2. Pure port of pokelar_battle_round_ability_order (lines 1185-1203). */
export function planRoundAbilityOrder(opts:{
  state:RoundAbilityState;
  cardsByPokemonId:Readonly<Record<string,RoundAbilityCard|undefined>>;
  /** Optional caller-supplied opportunity die faces (3 dice) per Quick Draw holder key. */
  quickDrawFacesByKey?:Readonly<Record<string,readonly number[]>>;
}):RoundAbilityOrderResult{
  const {state,cardsByPokemonId,quickDrawFacesByKey={}}=opts;
  const initiatives:Record<string,number>={};
  const clearKeys:string[]=[];
  const pendingDecisions:RoundAbilityOrderResult['pendingDecisions']=[];

  for(const [key,participant] of Object.entries(state.participants)){
    clearKeys.push(key);
    if(!participant.active||!participant.pokemonId)continue;
    const card=cardsByPokemonId[String(participant.pokemonId)];
    if(!card||card.hpCurrent<=0)continue;

    if(hasAnyAbility(card.abilities,['stall','rallentatore'])){
      initiatives[key]=-1;
    }else if(hasAnyAbility(card.abilities,['slow-start','lentoinizio'])){
      const entered=state.combatEffects?.[key]?.enteredRound??1;
      initiatives[key]=state.round-entered<3?-1:1;
    }else if(hasAnyAbility(card.abilities,['quick-draw','colpolesto'])){
      if(!Object.hasOwn(quickDrawFacesByKey,key)){
        pendingDecisions.push({kind:'quickDrawOpportunity',participantKey:key,pool:3});
      }else if(quickDrawFacesByKey[key].includes(6)){
        initiatives[key]=1;
      }
    }
  }

  return {initiatives,clearKeys,pendingDecisions};
}

export type TruantTurnResult=
  |{status:'noop'}
  |{
    status:'pending_roll';
    participantKey:string;
    truantTurn:string;
    truantCheck:true;
    rollRequest:{mode:'digital';pool:number;difficulty:2;formula:'Pigrone · Lealtà'};
  }
  |{
    status:'applied';
    participantKey:string;
    truantTurn:string;
    truantCheck:boolean;
    truantBlocked:boolean;
    message:string|null;
  };

/** 3. Pure port of pokelar_battle_truant_turn (lines 1205-1223). */
export function planTruantTurn(opts:{
  state:RoundAbilityState;
  cardsByPokemonId:Readonly<Record<string,RoundAbilityCard|undefined>>;
  /** Optional resolved Loyalty roll for Pigrone (pool=max(0,loyalty), difficulty=2). */
  loyaltyRoll?:Pick<BattleRoll,'successes'|'passed'>;
}):TruantTurnResult{
  const {state,cardsByPokemonId,loyaltyRoll}=opts;
  const key=state.activeKey??'';
  const participant=state.participants[key];
  if(!participant?.active||!participant.pokemonId)return {status:'noop'};

  const record=state.combatEffects?.[key];
  const turn=`${state.round}:${state.turnSequence??0}`;
  if(record?.truantTurn===turn)return {status:'noop'};

  const card=cardsByPokemonId[String(participant.pokemonId)];
  if(!card||card.hpCurrent<=0||!hasAnyAbility(card.abilities,['truant','pigrone'])){
    return {status:'noop'};
  }

  const nextCheck=!record?.truantCheck;
  if(!nextCheck){
    return {
      status:'applied',
      participantKey:key,
      truantTurn:turn,
      truantCheck:false,
      truantBlocked:false,
      message:null,
    };
  }

  if(!loyaltyRoll){
    return {
      status:'pending_roll',
      participantKey:key,
      truantTurn:turn,
      truantCheck:true,
      rollRequest:{
        mode:'digital',
        pool:Math.max(0,Math.trunc(card.loyalty??0)),
        difficulty:2,
        formula:'Pigrone · Lealtà',
      },
    };
  }

  const passed=Boolean(loyaltyRoll.passed);
  const message=`${participant.name} · Pigrone · Lealtà ${Math.trunc(loyaltyRoll.successes??0)}/2${passed?'':' · si rifiuta di agire'}`;
  return {
    status:'applied',
    participantKey:key,
    truantTurn:turn,
    truantCheck:true,
    truantBlocked:!passed,
    message,
  };
}

/** 4. Pure port of pokelar_battle_cannot_switch (lines 1225-1260). */
export function checkCannotSwitch(opts:{
  state:RoundAbilityState;
  participant:RoundAbilityParticipant;
  cardsByPokemonId:Readonly<Record<string,RoundAbilityCard|undefined>>;
  /** Optional combat-type override for the switching Pokémon. */
  effectiveTypes?:string;
}):string|null{
  const {state,participant,cardsByPokemonId}=opts;
  const selfCard=participant.pokemonId!==null
    ?cardsByPokemonId[String(participant.pokemonId)]
    :undefined;

  for(const effect of Object.values(state.effects??{})){
    if(!effect.grapple||effect.protectedKey!==participant.key)continue;
    const owner=effect.owner?state.participants[effect.owner]:undefined;
    const ownerCard=owner?.pokemonId?cardsByPokemonId[String(owner.pokemonId)]:undefined;
    if(owner?.active&&ownerCard&&ownerCard.hpCurrent>0){
      if(!hasAnyAbility(selfCard?.abilities,['run-away','fugafacile'])){
        return String(effect.name??'Presa');
      }
    }
  }

  if(!participant.pokemonId||!selfCard||selfCard.hpCurrent<=0)return null;
  if(fieldHas(state,'block',{key:participant.key,team:participant.team})){
    return 'Blocco Fatato';
  }
  if(hasAnyAbility(selfCard.abilities,['run-away','fugafacile']))return null;
  if(
    state.combatEffects?.[participant.key]?.commanderBlocked
    ||selfCard.battleProfile?.commanderScene
  ){
    return 'Torre di Comando';
  }
  if(!state.terrainSuppressed){
    for(const effect of Object.values(state.effects??{})){
      if(
        effect.kind==='Blocco'
        &&effect.team===participant.team
        &&(!effect.protectedKey||effect.protectedKey===participant.key)
      ){
        return String(effect.name??'Blocco');
      }
    }
  }

  const types=opts.effectiveTypes??selfCard.types??'';
  const groundImmune=isGroundImmune({
    types,
    abilities:abilitySlugs(selfCard.abilities),
    heldEffects:selfCard.heldEffects,
    battleGroundVulnerable:selfCard.battleGroundVulnerable,
    battleGravity:selfCard.battleGravity,
    battleProfile:selfCard.battleProfile,
  });

  for(const member of Object.values(state.participants)){
    if(!member.active||!member.pokemonId||member.key===participant.key)continue;
    const other=cardsByPokemonId[String(member.pokemonId)];
    if(!other||other.hpCurrent<=0)continue;
    if(hasType(types,'steel')&&hasAnyAbility(other.abilities,['magnet-pull','magnetismo'])){
      return 'Magnetismo';
    }
    if(
      !hasType(types,'ghost')
      &&!hasAnyAbility(selfCard.abilities,['shadow-tag','pedinombra'])
      &&hasAnyAbility(other.abilities,['shadow-tag','pedinombra'])
    ){
      return 'Pedinombra';
    }
    if(
      member.team!==participant.team
      &&!groundImmune
      &&hasAnyAbility(other.abilities,['arena-trap','trappoarena'])
    ){
      return 'Trappoarena';
    }
  }

  return null;
}

/** 5. Pure port of pokelar_battle_team_protected_in_scope (lines 1343-1351). */
export function isTeamProtectedByAbility(opts:{
  state:Pick<RoundAbilityState,'terrainSuppressed'|'participants'>;
  recipientTeam:string;
  rosterAbilities:Readonly<Record<string,readonly AbilityRef[]>>;
  abilities:readonly string[];
}):boolean{
  if(opts.state.terrainSuppressed)return false;
  for(const [key,member] of Object.entries(opts.state.participants)){
    if(member.team!==opts.recipientTeam)continue;
    if(hasAnyAbility(opts.rosterAbilities[key],opts.abilities)){
      return true;
    }
  }
  return false;
}

export type ExtremeWeatherDamageChange={
  participantKey:string;
  isTrainer:boolean;
  pokemonId:number|null;
  before:number;
  after:number;
  damage:number;
  event:string;
};

export type ExtremeWeatherPendingRoll={
  kind:'extremeWeatherRoll';
  participantKey:string;
  stat:'vit'|'dex';
  pool:number;
  difficulty:2;
  formula:'Vitalità'|'Destrezza';
};

export type ExtremeWeatherDamageResult={
  weather:string;
  hpChanges:ExtremeWeatherDamageChange[];
  events:string[];
  pendingDecisions:ExtremeWeatherPendingRoll[];
  skipped:Array<{participantKey:string;reason:string}>;
};

/** 6. Pure port of pokelar_battle_extreme_weather_damage (lines 1353-1397). */
export function planExtremeWeatherDamage(opts:{
  state:RoundAbilityState;
  cardsByPokemonId:Readonly<Record<string,RoundAbilityCard|undefined>>;
  /** Optional trainer vitals and attributes keyed by participant key (for trainers in arena). */
  trainersByKey?:Readonly<Record<string,{hpCurrent:number;attributes?:Readonly<Record<string,number>>}>>;
  /** Optional resolved roll results keyed by participant key. */
  rollsByKey?:Readonly<Record<string,Pick<BattleRoll,'passed'>>>;
}):ExtremeWeatherDamageResult{
  const {state,cardsByPokemonId,trainersByKey={},rollsByKey={}}=opts;
  const weather=activeWeatherSlug(state);
  const spec=weather==='temporale'
    ?{stat:'vit' as const,safeType:'water',formula:'Vitalità' as const}
    :(weather==='desertico'
      ?{stat:'vit' as const,safeType:'fire',formula:'Vitalità' as const}
      :(weather==='vento-misterioso'
        ?{stat:'dex' as const,safeType:'flying',formula:'Destrezza' as const}
        :null));

  const hpChanges:ExtremeWeatherDamageChange[]=[];
  const events:string[]=[];
  const pendingDecisions:ExtremeWeatherPendingRoll[]=[];
  const skipped:ExtremeWeatherDamageResult['skipped']=[];
  if(!spec){
    return {weather,hpChanges,events,pendingDecisions,skipped};
  }

  for(const [key,participant] of Object.entries(state.participants)){
    if(!participant.active)continue;
    if(!participant.pokemonId){
      if(!participant.inArena||!participant.trainerId)continue;
      const trainer=trainersByKey[key];
      if(!trainer||trainer.hpCurrent<=0)continue;
      const pool=Math.max(0,Math.trunc(trainer.attributes?.[spec.stat]??0));
      if(pool>4){
        skipped.push({participantKey:key,reason:'stat_above_threshold'});
        continue;
      }
      if(!Object.hasOwn(rollsByKey,key)){
        pendingDecisions.push({
          kind:'extremeWeatherRoll',
          participantKey:key,
          stat:spec.stat,
          pool,
          difficulty:2,
          formula:spec.formula,
        });
        continue;
      }
      if(rollsByKey[key].passed){
        skipped.push({participantKey:key,reason:'roll_passed'});
        continue;
      }
      const after=Math.max(0,trainer.hpCurrent-2);
      const event=`${participant.name} · ${weather} · PS ${trainer.hpCurrent} → ${after}`;
      hpChanges.push({
        participantKey:key,
        isTrainer:true,
        pokemonId:null,
        before:trainer.hpCurrent,
        after,
        damage:2,
        event,
      });
      events.push(event);
      continue;
    }

    const card=cardsByPokemonId[String(participant.pokemonId)];
    if(!card||card.hpCurrent<=0)continue;
    if(
      isWeatherDamageBlocked({abilities:abilitySlugs(card.abilities)},weather)
      ||hasAnyAbility(card.abilities,['cloud-nine','antimeteo'])
    ){
      skipped.push({participantKey:key,reason:'weather_immune_ability'});
      continue;
    }
    if(
      hasType(card.types,spec.safeType)
      ||(spec.stat==='dex'&&hasAnyAbility(card.abilities,['levitate','levitazione']))
    ){
      skipped.push({participantKey:key,reason:'weather_immune_type_or_levitate'});
      continue;
    }
    const pool=Math.max(0,Math.trunc(card.stats?.[spec.stat]??0));
    if(pool>4){
      skipped.push({participantKey:key,reason:'stat_above_threshold'});
      continue;
    }
    if(!Object.hasOwn(rollsByKey,key)){
      pendingDecisions.push({
        kind:'extremeWeatherRoll',
        participantKey:key,
        stat:spec.stat,
        pool,
        difficulty:2,
        formula:spec.formula,
      });
      continue;
    }
    if(rollsByKey[key].passed){
      skipped.push({participantKey:key,reason:'roll_passed'});
      continue;
    }
    let damage=2;
    if(spec.stat==='vit'){
      const overrides=card.battleProfile?.typeOverrides?{...card.battleProfile.typeOverrides}:{};
      const modifier=typeModifier(spec.safeType,card.types??'',overrides);
      damage=damageAfterType(2,modifier);
    }
    const after=Math.max(0,card.hpCurrent-damage);
    const event=`${participant.name} · ${weather} · PS ${card.hpCurrent} → ${after}`;
    hpChanges.push({
      participantKey:key,
      isTrainer:false,
      pokemonId:participant.pokemonId,
      before:card.hpCurrent,
      after,
      damage,
      event,
    });
    events.push(event);
  }

  return {weather,hpChanges,events,pendingDecisions,skipped};
}
