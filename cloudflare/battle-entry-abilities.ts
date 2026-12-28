// Pure TypeScript port of entry abilities, ability-induced conditions,
// terrain condition clearing and neutralizing-gas team sync from
// public/api/battle_effects.php (lines 958-1162, 2164-2172).
// Zero DB/PDO/network/filesystem/RNG access and zero input mutation.

import {BATTLE_CONDITIONS, statusKeyFromLabel, statusSlug} from './battle-rules.ts';
import {abilitySlugs} from './battle-held.ts';
import {hasMoveProperty, isSupportMove, heldBonus, type HeldCarrier, type HeldEffect, type HeldMoveRules} from './battle-held-passives.ts';
import {battleConditionImmune} from './battle-condition-immunity.ts';
import {attackEffectiveness, isGroundImmune, type EffectivenessPokemon} from './battle-attack-effectiveness.ts';
import {activeTerrainType, opportunityPoolSize} from './battle-combat-modifiers.ts';
import {resolveEffectiveMove, type EffectiveMoveInput} from './battle-effective-move.ts';
import {applyTerrainEffect, firstCopyableAbility, type CopyableAbility} from './battle-effects-helpers.ts';
import {fieldRecords, type FieldEffectRecord} from './battle-field-profiles.ts';
import {isTeamProtectedByAbility} from './battle-round-abilities.ts';
import type {MoveMechanicsRules} from './battle-move-mechanics.ts';

type AbilityRef=string|{
  slug?:string;
  name?:string;
  nameEn?:string;
  catalogName?:string;
  type?:string|null;
  isActive?:boolean;
  [key:string]:unknown;
};

type WeatherCard=HeldCarrier&{
  abilities?:readonly AbilityRef[];
};

export type EntryMoveRef=EffectiveMoveInput&{
  id?:number|string;
  name?:string;
  slug?:string;
  isLearned?:boolean;
  category?:string;
  type?:string;
  rules?:HeldMoveRules&MoveMechanicsRules&{slug?:string;properties_text?:string|null};
};

export type EntryParticipant={
  key:string;
  team:string;
  name?:string;
  active?:boolean;
  pokemonId?:number|null;
  abilityInitiative?:number|null;
  [key:string]:unknown;
};

export type EntryCard=HeldCarrier&{
  dbId?:number|null;
  species?:string|null;
  types?:string|null;
  hpCurrent:number;
  willCurrent?:number;
  willMax?:number;
  statusCondition?:string|null;
  heldItemId?:number|string|null;
  heldItemName?:string|null;
  ignoreStatusImmunity?:boolean;
  ignorePoisonImmunity?:boolean;
  battleGroundVulnerable?:boolean;
  battleGravity?:boolean;
  battleIgnoreForceFields?:boolean;
  battleProfile?:{typeOverrides?:Record<string,number|'immune'>};
  abilities?:readonly AbilityRef[];
  moves?:readonly EntryMoveRef[];
  [key:string]:unknown;
};

export type EntryCombatEffect={
  heldItemObserved?:boolean;
  abilityStats?:Record<string,Record<string,number>>;
  defiant?:boolean;
  competitive?:boolean;
  speedBoost?:boolean;
  gluttonyOptions?:Record<string,string>;
  escapePriorHp?:number;
  anticipation?:boolean;
  hasEntered?:boolean;
  enteredRound?:number;
  pressure?:boolean;
  [key:string]:unknown;
};

export type EntryFieldEffect=FieldEffectRecord&{
  kind?:string;
  name?:string;
  presetId?:string;
  owner?:string|null;
  rounds?:number|null;
  secret?:boolean;
};

export type EntryState={
  round?:number;
  airLock?:boolean;
  terrainSuppressed?:boolean;
  weather?:string|null;
  effects?:Readonly<Record<string,EntryFieldEffect>>;
  participants:Readonly<Record<string,EntryParticipant>>;
  combatEffects?:Readonly<Record<string,EntryCombatEffect>>;
  statEffects?:Readonly<Record<string,Record<string,unknown>>>;
  abilityOverrides?:Readonly<Record<number,readonly CopyableAbility[]>>;
  firstPokemonRound?:Readonly<Record<number,number>>;
  flinchRound?:Readonly<Record<string,number|null>>;
  closeoutField?:{uproar?:number|null};
  fieldHasDamageTypeConversion?:boolean;
  closeout?:Readonly<Record<string,{normalElectric?:boolean}>>;
};

export type PendingAbilityConditionResult={
  status:'applied'|'blocked'|'missed'|'pending_roll'|'pending_choice';
  applied:boolean;
  opportunityDice:number;
  condition:string|null;
  candidates:string[];
  blockedReason:string|null;
  conditionEdit:null|{
    recipientKey:string;
    originKey:string;
    label:string;
    payload:{condition:string;loved:string};
    replaceAll:false;
  };
};

export type TerrainStatusUpdate={
  key:string;
  before:string;
  after:string;
  removed:string[];
};

export type ApplyTerrainConditionsResult={
  terrain:'electric'|'fairy'|null;
  statusUpdates:TerrainStatusUpdate[];
};

export type EntryPendingDecision={
  type:'traceChoice';
  participantKey:string;
  pokemonId:number;
  candidates:CopyableAbility[];
};

export type EntryWillChange={
  participantKey:string;
  pokemonId:number|null;
  before:number;
  after:number;
  spentLast:boolean;
  reason:'pressure';
};

export type EntryAbilitiesResult={
  nextEffects:Record<string,EntryFieldEffect>;
  effectsChanged:boolean;
  nextCombatEffects:Record<string,EntryCombatEffect>;
  nextStatEffects:Record<string,Record<string,unknown>>;
  nextAbilityOverrides:Record<number,CopyableAbility[]>;
  nextFirstPokemonRound:Record<number,number>;
  initiativeChanges:Record<string,number>;
  willChanges:EntryWillChange[];
  itemEntryRequests:string[];
  identityChoiceRequests:string[];
  gluttonyRequests:string[];
  pendingDecisions:EntryPendingDecision[];
  results:string[];
  terrainOwner:string|null;
  bestWill:number;
};

const CURIOUS_MEDICINE_STATS=['str','dex','vit','ins','spe'] as const;
const ATTRIBUTE_STATS=new Set(['str','dex','vit','spe','ins']);
const IGNORE_WEATHER_SET=new Set(['sole-cocente','pioggia','grandine']);
const SUPPORT_ABILITIES_CHECK=['inner-focus','forza-interiore','guard-dog','cane-da-guardia'];

function slugText(raw:string):string{
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g,'')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g,'-')
    .replace(/^-|-$/g,'');
}

function normalizeAbilitySlugs(abilities:readonly AbilityRef[]|undefined):string[]{
  if(!abilities?.length)return [];
  const out:string[]=[];
  for(const ref of abilities){
    if(typeof ref==='string'){
      const s=slugText(ref);
      if(s)out.push(s);
      continue;
    }
    if(ref.isActive===false)continue;
    for(const raw of [ref.slug,ref.nameEn,ref.name,ref.catalogName]){
      if(typeof raw==='string'&&raw.trim()){
        const s=slugText(raw);
        if(s)out.push(s);
      }
    }
  }
  return [...new Set(out)];
}

function hasAbility(
  abilities:readonly AbilityRef[]|undefined,
  ...candidates:string[]
):boolean{
  const slugs=normalizeAbilitySlugs(abilities);
  return candidates.some((c)=>slugs.includes(slugText(c)));
}

function activeWeatherSlug(state:Pick<EntryState,'airLock'|'effects'>,pokemon?:WeatherCard):string{
  if(state.airLock||hasAbility(pokemon?.abilities,'cloud-nine','antimeteo'))return '';
  const effects=Object.values(state.effects??{}).reverse();
  for(const effect of effects){
    if(effect?.kind!=='Meteo')continue;
    const name=slugText(String(effect.name??''));
    if(pokemon&&heldBonus(pokemon,'ignoreWeatherEffects')>0&&IGNORE_WEATHER_SET.has(name)){
      return '';
    }
    return name;
  }
  return '';
}

function splitStatuses(raw:string|null|undefined):string[]{
  if(!raw)return [];
  return raw
    .split(/\s*[,;|/]\s*/u)
    .map((s)=>s.trim())
    .filter(Boolean);
}

function statChangeAmount(
  card:Pick<EntryCard,'abilities'>,
  stat:string,
  amount:number,
  external:boolean
):number{
  const isAttr=ATTRIBUTE_STATS.has(stat);
  if(
    external&&
    amount<0&&
    ((stat==='str'&&hasAbility(card.abilities,'hyper-cutter','ipertaglio'))||
      (isAttr&&hasAbility(card.abilities,'full-metal-body','metalprotezione')))
  ){
    return 0;
  }
  if(amount<0&&stat==='defense'&&hasAbility(card.abilities,'big-pecks','pettinfuori')){
    return 0;
  }
  if(
    isAttr&&
    external&&
    (hasAbility(card.abilities,'clear-body','corpochiaro')||
      (amount<0&&hasAbility(card.abilities,'white-smoke','fumochiaro')))
  ){
    return 0;
  }
  let next=amount;
  if(isAttr&&hasAbility(card.abilities,'contrary','inversione')){
    next=-next;
  }
  if(isAttr&&hasAbility(card.abilities,'simple','disinvoltura')){
    next+=Math.sign(next);
  }
  return next;
}

function buildRosterAbilities(
  participants:Readonly<Record<string,EntryParticipant>>,
  cards:Readonly<Record<string,EntryCard|undefined>>
):Record<string,string[]>{
  const roster:Record<string,string[]>={};
  for(const [key,member] of Object.entries(participants)){
    if(!member.active||!member.pokemonId)continue;
    const card=cards[key];
    if(!card||card.hpCurrent<=0)continue;
    roster[key]=normalizeAbilitySlugs(card.abilities);
  }
  return roster;
}

function cloneCombatEffects(
  source:Readonly<Record<string,EntryCombatEffect>>|undefined
):Record<string,EntryCombatEffect>{
  const out:Record<string,EntryCombatEffect>={};
  for(const [key,val] of Object.entries(source??{})){
    const stats:Record<string,Record<string,number>>={};
    for(const [slug,map] of Object.entries(val?.abilityStats??{})){
      stats[slug]={...map};
    }
    out[key]={
      ...val,
      ...(val?.abilityStats!==undefined?{abilityStats:stats}:{}),
      ...(val?.gluttonyOptions!==undefined?{gluttonyOptions:{...val.gluttonyOptions}}:{}),
    };
  }
  return out;
}

function cloneStatEffects(
  source:Readonly<Record<string,Record<string,unknown>>>|undefined
):Record<string,Record<string,unknown>>{
  const out:Record<string,Record<string,unknown>>={};
  for(const [key,val] of Object.entries(source??{})){
    out[key]={...val};
  }
  return out;
}

function isNewConditionBlocked(
  state:EntryState,
  recipient:EntryParticipant,
  card:EntryCard,
  kind:string
):string|null{
  if(card.ignoreStatusImmunity)return null;
  const weather=activeWeatherSlug(state,card);
  const slugs=normalizeAbilitySlugs(card.abilities);
  const poisonIgnore=Boolean(card.ignorePoisonImmunity)&&(kind==='poison'||kind==='toxic');
  const subject={
    types:poisonIgnore?'':(card.types??undefined),
    species:card.species??undefined,
    abilities:slugs,
  };
  if(battleConditionImmune(subject,kind,weather||null,true)){
    return 'condition_immune';
  }
  if(kind==='sleep'&&state.round!==undefined&&state.closeoutField?.uproar===state.round){
    return 'uproar';
  }
  if(
    (weather==='temporale'&&(kind==='burn'||kind==='majorBurn'||kind==='severeBurn'))||
    (weather==='desertico'&&kind==='freeze')
  ){
    return 'extreme_weather';
  }
  if(activeTerrainType(state)==='fairy'){
    return 'fairy_terrain';
  }
  if(
    (weather==='sole-cocente'&&kind==='freeze')||
    (weather==='pioggia'&&(kind==='majorBurn'||kind==='severeBurn'))
  ){
    return 'weather';
  }
  if(!card.battleIgnoreForceFields){
    const records=fieldRecords(state,'forceField',{key:recipient.key,team:recipient.team});
    if(records.some((r)=>Boolean(r.fieldRule?.preventNewConditions))){
      return 'force_field';
    }
  }
  return null;
}

function toRoundParticipants(
  participants:Readonly<Record<string,EntryParticipant>>
):Record<string,{key:string;name:string;team:string;active?:boolean;pokemonId:number|null}>{
  const out:Record<string,{key:string;name:string;team:string;active?:boolean;pokemonId:number|null}>={};
  for(const [k,m] of Object.entries(participants)){
    out[k]={key:m.key,name:m.name??m.key,team:m.team,active:m.active,pokemonId:m.pokemonId??null};
  }
  return out;
}

function isAllyStatusBlocked(
  state:EntryState,
  roster:Readonly<Record<string,readonly string[]>>,
  recipient:EntryParticipant,
  origin:EntryParticipant,
  kind:string
):boolean{
  const roundParticipants=toRoundParticipants(state.participants);
  const check=(abilities:readonly string[])=>isTeamProtectedByAbility({
    state:{terrainSuppressed:state.terrainSuppressed,participants:roundParticipants},
    recipientTeam:recipient.team,
    rosterAbilities:roster,
    abilities,
  });
  if(kind==='sleep'&&check(['sweet-veil','dolcevelo']))return true;
  if((kind==='poison'||kind==='toxic')&&check(['pastel-veil','pastelvelo']))return true;
  if(kind==='attraction'&&check(['aroma-veil','aromavelo']))return true;
  const category=BATTLE_CONDITIONS[kind]?.category??'volatile';
  return origin.team!==recipient.team&&category!=='volatile'&&check(['flower-veil','fiorvelo']);
}

function toEffectivenessPokemon(card:EntryCard):EffectivenessPokemon{
  const out:EffectivenessPokemon={
    types:card.types??undefined,
    species:card.species??undefined,
    abilities:normalizeAbilitySlugs(card.abilities),
    heldEffects:card.heldEffects as readonly HeldEffect[]|undefined,
    battleProfile:card.battleProfile,
  };
  if(card.battleGroundVulnerable!==undefined){
    (out as Record<string,unknown>)._battleGroundVulnerable=card.battleGroundVulnerable;
  }
  if(card.battleGravity!==undefined){
    (out as Record<string,unknown>)._battleGravity=card.battleGravity;
  }
  return out;
}

/** 1. Pure port of pokelar_battle_ability_condition (lines 958-971). */
export function planAbilityCondition(opts:{
  state:EntryState;
  origin:EntryParticipant;
  recipient:EntryParticipant;
  card:EntryCard;
  cards:Readonly<Record<string,EntryCard|undefined>>;
  dice:number;
  conditions:readonly string[];
  label:string;
  rollFaces?:readonly number[];
  chosenCondition?:string|null;
}):PendingAbilityConditionResult{
  const {state,origin,recipient,card,cards,dice,conditions,label}=opts;
  const enemy=origin.team!==recipient.team;
  const opportunityDice=dice>0
    ?opportunityPoolSize({
      baseDice:dice,
      source:{},
      target:{abilities:normalizeAbilitySlugs(card.abilities)},
      enemy,
      isMove:false,
    })
    :0;

  if(dice>0){
    if(opportunityDice>0&&opts.rollFaces===undefined){
      return {
        status:'pending_roll',
        applied:false,
        opportunityDice,
        condition:null,
        candidates:[...conditions],
        blockedReason:null,
        conditionEdit:null,
      };
    }
    const rolled=(opts.rollFaces??[]).slice(0,opportunityDice);
    if(!rolled.includes(6)){
      return {
        status:'missed',
        applied:false,
        opportunityDice,
        condition:null,
        candidates:[...conditions],
        blockedReason:'opportunity_failed',
        conditionEdit:null,
      };
    }
  }

  if(!conditions.length){
    return {
      status:'blocked',
      applied:false,
      opportunityDice,
      condition:null,
      candidates:[],
      blockedReason:'no_conditions',
      conditionEdit:null,
    };
  }

  let kind:string;
  if(opts.chosenCondition!=null){
    if(!conditions.includes(opts.chosenCondition)){
      return {
        status:'blocked',
        applied:false,
        opportunityDice,
        condition:null,
        candidates:[...conditions],
        blockedReason:'invalid_condition_choice',
        conditionEdit:null,
      };
    }
    kind=opts.chosenCondition;
  }else if(conditions.length===1){
    kind=conditions[0];
  }else{
    return {
      status:'pending_choice',
      applied:false,
      opportunityDice,
      condition:null,
      candidates:[...conditions],
      blockedReason:null,
      conditionEdit:null,
    };
  }

  const latestCard=cards[recipient.key]??card;
  if((latestCard.hpCurrent??0)<=0){
    return {
      status:'blocked',
      applied:false,
      opportunityDice,
      condition:kind,
      candidates:[...conditions],
      blockedReason:'ko',
      conditionEdit:null,
    };
  }

  const newBlocked=isNewConditionBlocked(state,recipient,latestCard,kind);
  if(newBlocked){
    return {
      status:'blocked',
      applied:false,
      opportunityDice,
      condition:kind,
      candidates:[...conditions],
      blockedReason:newBlocked,
      conditionEdit:null,
    };
  }

  const roster=buildRosterAbilities(state.participants,cards);
  if(isAllyStatusBlocked(state,roster,recipient,origin,kind)){
    return {
      status:'blocked',
      applied:false,
      opportunityDice,
      condition:kind,
      candidates:[...conditions],
      blockedReason:'ally_status_blocked',
      conditionEdit:null,
    };
  }

  if(kind==='flinch'&&state.round!==undefined&&state.flinchRound?.[recipient.key]===state.round){
    return {
      status:'blocked',
      applied:false,
      opportunityDice,
      condition:kind,
      candidates:[...conditions],
      blockedReason:'flinch_same_round',
      conditionEdit:null,
    };
  }

  if(kind==='majorBurn'&&activeWeatherSlug(state)==='pioggia'){
    return {
      status:'blocked',
      applied:false,
      opportunityDice,
      condition:kind,
      candidates:[...conditions],
      blockedReason:'rain_major_burn',
      conditionEdit:null,
    };
  }

  return {
    status:'applied',
    applied:true,
    opportunityDice,
    condition:kind,
    candidates:[...conditions],
    blockedReason:null,
    conditionEdit:{
      recipientKey:recipient.key,
      originKey:origin.key,
      label,
      payload:{condition:kind,loved:origin.key},
      replaceAll:false,
    },
  };
}

/** 2. Pure port of pokelar_battle_apply_terrain_conditions (lines 1145-1162). */
export function planApplyTerrainConditions(opts:{
  state:Pick<EntryState,'terrainSuppressed'|'effects'|'participants'>;
  cards:Readonly<Record<string,EntryCard|undefined>>;
}):ApplyTerrainConditionsResult{
  const terrain=activeTerrainType(opts.state);
  if(terrain!=='electric'&&terrain!=='fairy'){
    return {terrain:null,statusUpdates:[]};
  }
  const statusUpdates:TerrainStatusUpdate[]=[];
  for(const participant of Object.values(opts.state.participants)){
    if(!participant.active||!participant.pokemonId)continue;
    const card=opts.cards[participant.key];
    if(!card||card.hpCurrent<=0)continue;
    if(terrain==='electric'&&isGroundImmune(toEffectivenessPokemon(card))){
      continue;
    }
    const before=String(card.statusCondition??'');
    const labels=splitStatuses(before);
    const removed:string[]=[];
    const remaining:string[]=[];
    for(const lbl of labels){
      const kind=statusKeyFromLabel(lbl);
      const keep=terrain==='electric'
        ?kind!=='sleep'
        :!Object.hasOwn(BATTLE_CONDITIONS,kind);
      if(keep)remaining.push(lbl);
      else removed.push(lbl);
    }
    if(removed.length>0){
      statusUpdates.push({
        key:participant.key,
        before,
        after:remaining.join(', '),
        removed,
      });
    }
  }
  return {terrain,statusUpdates};
}

/** 3. Pure port of pokelar_battle_entry_abilities (lines 984-1134). */
export function planEntryAbilities(opts:{
  state:EntryState;
  previousParticipants:Readonly<Record<string,Pick<EntryParticipant,'active'>|undefined>>;
  cards:Readonly<Record<string,EntryCard|undefined>>;
  traceChoices?:Readonly<Record<string,number>>;
}):EntryAbilitiesResult{
  const {state,previousParticipants,cards,traceChoices}=opts;
  const roster=buildRosterAbilities(state.participants,cards);
  const roundParticipants=toRoundParticipants(state.participants);
  const intimidators=new Set<string>();
  for(const [key,slugs] of Object.entries(roster)){
    if(slugs.includes('intimidate')||slugs.includes('prepotenza')){
      const team=state.participants[key]?.team;
      if(team)intimidators.add(team);
    }
  }

  let nextEffects:Record<string,EntryFieldEffect>={};
  for(const [k,v] of Object.entries(state.effects??{})){
    nextEffects[k]={...v};
  }
  let effectsChanged=false;

  const existingOwner=nextEffects['managed-terrain']?.owner??null;
  let terrainOwner=existingOwner;
  let bestWill=(existingOwner&&state.participants[existingOwner])
    ?(cards[existingOwner]?.willMax??-1)
    :-1;

  const nextCombatEffects=cloneCombatEffects(state.combatEffects);
  const nextStatEffects=cloneStatEffects(state.statEffects);
  const nextAbilityOverrides:Record<number,CopyableAbility[]>={};
  for(const [idStr,list] of Object.entries(state.abilityOverrides??{})){
    nextAbilityOverrides[Number(idStr)]=list.map((a)=>({...a}));
  }
  const nextFirstPokemonRound:Record<number,number>={...(state.firstPokemonRound??{})};
  const initiativeChanges:Record<string,number>={};
  const willChanges:EntryWillChange[]=[];
  const itemEntryRequests:string[]=[];
  const identityChoiceRequests:string[]=[];
  const gluttonyRequests:string[]=[];
  const pendingDecisions:EntryPendingDecision[]=[];
  const results:string[]=[];

  const ensureRecord=(key:string):EntryCombatEffect=>{
    if(!nextCombatEffects[key])nextCombatEffects[key]={};
    return nextCombatEffects[key];
  };
  const setAbilityStat=(key:string,slug:string,patch:Record<string,number>)=>{
    const rec=ensureRecord(key);
    rec.abilityStats={...(rec.abilityStats??{}),[slug]:{...patch}};
  };

  for(const [key,participant] of Object.entries(state.participants)){
    if(!participant.active||!participant.pokemonId)continue;
    const pokemon=cards[key];
    if(!pokemon||pokemon.hpCurrent<=0)continue;

    const record=ensureRecord(key);
    const holding=Boolean(pokemon.heldItemName)||Boolean(pokemon.heldItemId);
    if(!holding&&record.heldItemObserved&&hasAbility(pokemon.abilities,'unburden','agiltecnica')){
      setAbilityStat(key,'unburden',{dex:2});
    }
    record.heldItemObserved=holding;

    const hasEnemyIntimidator=[...intimidators].some((t)=>t!==participant.team);
    if(!state.terrainSuppressed&&hasEnemyIntimidator){
      if(hasAbility(pokemon.abilities,'rattled','paura')){
        setAbilityStat(key,'rattled',{dex:1});
      }
      const flowerVeil=isTeamProtectedByAbility({
        state:{terrainSuppressed:state.terrainSuppressed,participants:roundParticipants},
        recipientTeam:participant.team,
        rosterAbilities:roster,
        abilities:['flower-veil','fiorvelo'],
      });
      if(
        !hasAbility(pokemon.abilities,...SUPPORT_ABILITIES_CHECK)&&
        !flowerVeil&&
        statChangeAmount(pokemon,'str',-1,true)<0
      ){
        if(hasAbility(pokemon.abilities,'defiant','agonismo'))record.defiant=true;
        if(hasAbility(pokemon.abilities,'competitive','tenacia'))record.competitive=true;
      }
    }

    if(previousParticipants[key]?.active)continue;

    itemEntryRequests.push(key);
    identityChoiceRequests.push(key);
    if(hasAbility(pokemon.abilities,'gluttony','voracita')){
      gluttonyRequests.push(key);
    }
    record.escapePriorHp=pokemon.hpCurrent;

    let terrainName:string|null=null;
    if(hasAbility(pokemon.abilities,'electric-surge','elettrogenesi','hadron-engine','motore-adronico')){
      terrainName='Campo Elettrico';
    }else if(hasAbility(pokemon.abilities,'grassy-surge','erbogenesi')){
      terrainName='Campo Erboso';
    }else if(hasAbility(pokemon.abilities,'misty-surge','nebbiogenesi')){
      terrainName='Campo Nebbioso';
    }else if(hasAbility(pokemon.abilities,'psychic-surge','psicogenesi')){
      terrainName='Campo Psichico';
    }
    const willMax=pokemon.willMax??0;
    if(terrainName&&willMax>bestWill){
      bestWill=willMax;
      terrainOwner=key;
      const applied=applyTerrainEffect({
        terrainSuppressed:state.terrainSuppressed,
        effects:nextEffects,
        name:terrainName,
        rounds:4,
        team:terrainName==='Campo Erboso'?participant.team:'',
        owner:key,
      });
      if(applied.changed){
        nextEffects=applied.nextEffects as Record<string,EntryFieldEffect>;
        effectsChanged=true;
      }
    }

    if(hasAbility(pokemon.abilities,'screen-cleaner','annullabarriere')){
      for(const effectKey of Object.keys(nextEffects)){
        if(nextEffects[effectKey]?.kind==='Barriera'){
          delete nextEffects[effectKey];
          effectsChanged=true;
        }
      }
      results.push(`${participant.name??key} · Annullabarriere`);
    }

    if(hasAbility(pokemon.abilities,'supreme-overlord','generale-supremo')){
      if(record.abilityStats){
        delete record.abilityStats['supreme-overlord'];
      }
      let ko=0;
      for(const [allyKey,ally] of Object.entries(state.participants)){
        if(allyKey===key||ally.team!==participant.team||!ally.pokemonId)continue;
        if(!ally.active&&!nextCombatEffects[allyKey]?.hasEntered)continue;
        const allyCard=cards[allyKey];
        if(allyCard&&allyCard.hpCurrent===0)ko++;
      }
      if(ko>0){
        const boost=Math.min(3,ko);
        setAbilityStat(key,'supreme-overlord',{str:boost,spe:boost});
        results.push(`${participant.name??key} · Generale Supremo`);
      }
    }

    if(hasAbility(pokemon.abilities,'trace','traccia')){
      const candidates:CopyableAbility[]=[];
      for(const [enemyKey,enemy] of Object.entries(state.participants)){
        if(!enemy.active||!enemy.pokemonId||enemy.team===participant.team)continue;
        const enemyCard=cards[enemyKey];
        if(!enemyCard||enemyCard.hpCurrent<=0)continue;
        const copyable=firstCopyableAbility({
          abilities:(enemyCard.abilities??[]).map((a)=>
            typeof a==='string'?{slug:a,name:a,isActive:true}:a
          ),
        });
        if(copyable)candidates.push(copyable);
      }
      if(candidates.length===1){
        nextAbilityOverrides[participant.pokemonId]=[candidates[0]];
        results.push(`${participant.name??key} · Traccia`);
      }else if(candidates.length>1){
        const chosenIdx=traceChoices?.[key];
        if(chosenIdx!==undefined&&chosenIdx>=0&&chosenIdx<candidates.length){
          nextAbilityOverrides[participant.pokemonId]=[candidates[chosenIdx]];
          results.push(`${participant.name??key} · Traccia`);
        }else{
          pendingDecisions.push({
            type:'traceChoice',
            participantKey:key,
            pokemonId:participant.pokemonId,
            candidates,
          });
        }
      }
    }

    if(hasAbility(pokemon.abilities,'anticipation','presagio')){
      let danger=false;
      for(const [enemyKey,enemy] of Object.entries(state.participants)){
        if(!enemy.active||!enemy.pokemonId||enemy.team===participant.team)continue;
        const enemyCard=cards[enemyKey];
        if(!enemyCard||enemyCard.hpCurrent<=0)continue;
        for(const rawMove of enemyCard.moves??[]){
          if(!rawMove.isLearned||isSupportMove(rawMove))continue;
          const rules=rawMove.rules??{};
          const effective=resolveEffectiveMove({
            state:{
              terrainSuppressed:state.terrainSuppressed,
              fieldHasDamageTypeConversion:state.fieldHasDamageTypeConversion,
              weather:state.weather??activeWeatherSlug(state),
              effects:nextEffects,
              closeout:state.closeout,
            },
            move:rawMove,
            rules,
            attacker:{
              dbId:enemyCard.dbId??null,
              types:enemyCard.types??undefined,
              species:enemyCard.species??undefined,
              abilities:normalizeAbilitySlugs(enemyCard.abilities),
              heldEffects:enemyCard.heldEffects as readonly {kind?:string;moveSlug?:string;moveType?:string}[]|undefined,
            },
          });
          const eff=attackEffectiveness({
            move:effective,
            target:toEffectivenessPokemon(pokemon),
            attacker:toEffectivenessPokemon(enemyCard),
            rules,
          });
          if(eff.modifier!==null&&(eff.modifier>0||hasMoveProperty(rules,'letale','lethal'))){
            danger=true;
            break;
          }
        }
        if(danger)break;
      }
      if(danger)record.anticipation=true;
    }

    record.hasEntered=true;
    if(state.round!==undefined){
      record.enteredRound=state.round;
      if(nextFirstPokemonRound[participant.pokemonId]===undefined){
        nextFirstPokemonRound[participant.pokemonId]=state.round;
      }
    }

    if(hasAbility(pokemon.abilities,'slow-start','lentoinizio','stall','rallentatore')){
      initiativeChanges[key]=-1;
    }
    if(hasAbility(pokemon.abilities,'dauntless-shield','scudo-saldo')){
      setAbilityStat(key,'dauntless-shield',{defense:2});
    }
    if(hasAbility(pokemon.abilities,'intrepid-sword','spada-indomita')){
      setAbilityStat(key,'intrepid-sword',{str:2});
    }
    if(hasAbility(pokemon.abilities,'curious-medicine','stranofarmaco')){
      for(const [allyKey,ally] of Object.entries(state.participants)){
        if(!ally.active||!ally.pokemonId||ally.team!==participant.team)continue;
        const allyStats=nextStatEffects[allyKey];
        const allyRec=nextCombatEffects[allyKey];
        for(const stat of CURIOUS_MEDICINE_STATS){
          if(allyStats)delete allyStats[stat];
          if(allyRec?.abilityStats){
            for(const slug of Object.keys(allyRec.abilityStats)){
              delete allyRec.abilityStats[slug][stat];
            }
          }
        }
        if(allyRec){
          delete allyRec.defiant;
          delete allyRec.competitive;
          delete allyRec.speedBoost;
        }
      }
    }

    if(!hasAbility(pokemon.abilities,'pressure','pressione'))continue;
    for(const [enemyKey,enemy] of Object.entries(state.participants)){
      if(!enemy.active||enemy.team===participant.team)continue;
      const enemyRec=ensureRecord(enemyKey);
      if(enemyRec.pressure)continue;
      const enemyCard=cards[enemyKey];
      if(!enemyCard||enemyCard.hpCurrent<=0)continue;
      enemyRec.pressure=true;
      const before=enemyCard.willCurrent??0;
      if(before<=0)continue;
      const after=Math.floor(before/2);
      willChanges.push({
        participantKey:enemyKey,
        pokemonId:enemy.pokemonId??null,
        before,
        after,
        spentLast:after===0,
        reason:'pressure',
      });
      results.push(`${enemy.name??enemyKey} · Pressione · Volontà ${before} → ${after}`);
    }
  }

  return {
    nextEffects,
    effectsChanged,
    nextCombatEffects,
    nextStatEffects,
    nextAbilityOverrides,
    nextFirstPokemonRound,
    initiativeChanges,
    willChanges,
    itemEntryRequests,
    identityChoiceRequests,
    gluttonyRequests,
    pendingDecisions,
    results,
    terrainOwner,
    bestWill,
  };
}

/** 4. Pure port of pokelar_battle_sync_gas (lines 2164-2172). */
export function planSyncGas(opts:{
  participants:Readonly<Record<string,EntryParticipant>>;
  cards:Readonly<Record<string,EntryCard|undefined>>;
}):{gasTeams:string[]}{
  const roster=buildRosterAbilities(opts.participants,opts.cards);
  const teams:string[]=[];
  for(const [key,slugs] of Object.entries(roster)){
    if(slugs.includes('neutralizing-gas')||slugs.includes('gas-reagente')){
      const team=opts.participants[key]?.team;
      if(team&&!teams.includes(team))teams.push(team);
    }
  }
  return {gasTeams:teams};
}

export {abilitySlugs, statusSlug};
