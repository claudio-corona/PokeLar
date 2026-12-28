// Pure TypeScript port of weather, entry-hazard, Synchronize and legacy move-effect
// planners from public/api/battle_effects.php (lines 211-264, 316-439):
//   1. pokelar_battle_apply_move_effect -> planApplyMoveEffect
//   2. pokelar_battle_synchronize       -> planSynchronize
//   3. pokelar_battle_entry_hazards     -> planEntryHazards
//   4. pokelar_battle_set_weather       -> planSetWeather
//   5. pokelar_battle_ability_weather   -> planAbilityWeather
//
// Zero DB/PDO/D1/network/filesystem/RNG access. Never mutates inputs.
// Reuses existing cloudflare helpers.

import {BATTLE_CONDITIONS,statusKeyFromLabel} from './battle-rules.ts';
import {abilitySlugs} from './battle-held.ts';
import {heldBonus,type HeldEffect} from './battle-held-passives.ts';
import {battleMechanics,type ProtectionMoveRules} from './battle-protection.ts';
import {attackEffectiveness,isGroundImmune} from './battle-attack-effectiveness.ts';
import {battleConditionImmune} from './battle-condition-immunity.ts';
import {activeTerrainType} from './battle-combat-modifiers.ts';

type AbilityRef=string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean};

const EXTREME_WEATHERS=new Set(['temporale','desertico','vento-misterioso']);
const SUPPRESSED_MOVE_SLUGS=new Set(['reflect','light-screen','spikes','toxic-spikes','trick-room']);
const SKIP_LEGACY_MECHANICS=new Set([
  'fieldEffect','fieldRemove','fieldSwap','resetBattleModifiers','shieldProfile',
  'substituteDecoy','leechSeed','redirectToAlly','initiativePlacement',
]);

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

function currentWeatherSlug(state:{
  airLock?:boolean;
  effects?:Readonly<Record<string,FieldEffectEntry>>;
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

function splitStatusKeys(raw:string|null|undefined):string[]{
  return String(raw??'')
    .split(/\s*[,;|/]\s*/u)
    .map((part)=>part.trim())
    .filter(Boolean)
    .map((label)=>statusKeyFromLabel(label));
}

export type FieldEffectEntry={
  key?:string;
  kind?:string;
  name?:string;
  rounds?:number|null;
  team?:string;
  secret?:boolean;
  owner?:string|null;
  fieldRule?:{hazard?:string;effect?:string;preventNewConditions?:boolean};
};

export type FieldEventParticipant={
  key:string;
  name:string;
  team:string;
  pokemonId:number|null;
  active?:boolean;
};

export type FieldEventCard={
  dbId?:number;
  hpCurrent:number;
  willMax?:number;
  species?:string;
  types?:string;
  abilities?:readonly AbilityRef[];
  statusCondition?:string;
  heldEffects?:readonly HeldEffect[];
  battleGroundVulnerable?:boolean;
  battleGravity?:boolean;
  battleProfile?:{typeOverrides?:Readonly<Record<string,number|'immune'>>};
  ignoreStatusImmunity?:boolean;
  ignorePoisonImmunity?:boolean;
  _battleIgnoreForceFields?:boolean;
  moves?:readonly {id:number;isLearned?:boolean}[];
};

export type FieldEventState={
  round:number;
  airLock?:boolean;
  terrainSuppressed?:boolean;
  effects?:Readonly<Record<string,FieldEffectEntry>>;
  participants:Readonly<Record<string,FieldEventParticipant>>;
  combatEffects?:Readonly<Record<string,{
    ingressGeneration?:number;
    snowChoice?:string;
    redirect?:{round:number;slug:string};
    shield?:{round:number;name:string};
    helpAccuracy?:boolean;
    helpDamage?:boolean;
  }>>;
  pending?:Readonly<Record<string,{
    kind?:string;
    targets?:readonly string[];
    shields?:Readonly<Record<string,string>>;
  }>>;
  flinchRound?:Readonly<Record<string,number>>;
  lastMove?:Readonly<Record<string,number|null>>;
  closeoutField?:{uproar?:number};
};

export type SetWeatherResult=
  |{status:'blocked';reason:'air_lock_or_suppressed'|'extreme_weather_priority'}
  |{status:'unchanged';weatherSlug:string}
  |{
    status:'set';
    removeEffectKeys:string[];
    effectKey:'managed-weather';
    effect:FieldEffectEntry&{name:string;rounds:number|null};
  };

/** 1. Pure port of pokelar_battle_set_weather (lines 374-390). */
export function planSetWeather(opts:{
  state:Pick<FieldEventState,'airLock'|'terrainSuppressed'|'effects'>;
  weather:string;
  rounds:number|null;
  owner:string|null;
}):SetWeatherResult{
  const {state,weather,rounds,owner}=opts;
  if(state.airLock||state.terrainSuppressed){
    return {status:'blocked',reason:'air_lock_or_suppressed'};
  }
  const current=currentWeatherSlug(state);
  const next=slugText(weather);
  if(current===next){
    return {status:'unchanged',weatherSlug:next};
  }
  if(
    current==='vento-misterioso'
    ||(EXTREME_WEATHERS.has(current)&&!EXTREME_WEATHERS.has(next))
  ){
    return {status:'blocked',reason:'extreme_weather_priority'};
  }
  const removeEffectKeys:string[]=[];
  for(const [key,effect] of Object.entries(state.effects??{})){
    if(effect.kind==='Meteo')removeEffectKeys.push(key);
  }
  return {
    status:'set',
    removeEffectKeys,
    effectKey:'managed-weather',
    effect:{
      key:'managed-weather',
      kind:'Meteo',
      name:weather,
      rounds,
      team:'',
      secret:false,
      owner,
    },
  };
}

export type AbilityWeatherResult={
  airLock:boolean;
  clearManagedWeather:boolean;
  winnerKey:string|null;
  weather:string|null;
  setWeather:SetWeatherResult|null;
  messages:string[];
};

/** 2. Pure port of pokelar_battle_ability_weather (lines 392-439). */
export function planAbilityWeather(opts:{
  state:FieldEventState;
  previousParticipants:Readonly<Record<string,Pick<FieldEventParticipant,'active'|'pokemonId'>>>;
  cardsByPokemonId:Readonly<Record<string,FieldEventCard|undefined>>;
  /** True when any active participant on the field has Air Lock / Riparo. */
  fieldHasAirLock?:boolean;
}):AbilityWeatherResult{
  const {state,previousParticipants,cardsByPokemonId}=opts;
  let airLock=Boolean(opts.fieldHasAirLock);
  if(opts.fieldHasAirLock===undefined){
    for(const entry of Object.values(state.participants)){
      if(!entry.active||!entry.pokemonId)continue;
      const card=cardsByPokemonId[String(entry.pokemonId)];
      if(card&&hasAnyAbility(card.abilities,['air-lock','riparo'])){
        airLock=true;
        break;
      }
    }
  }

  const current=state.effects?.['managed-weather'];
  const owner=current?.owner??null;
  const entrants:string[]=[];
  for(const [key,entry] of Object.entries(state.participants)){
    if(entry.active&&entry.pokemonId&&!previousParticipants[key]?.active){
      entrants.push(key);
    }
  }

  let ownerActive=false;
  if(owner!==null){
    const ownerEntry=state.participants[owner];
    if(ownerEntry?.active&&ownerEntry.pokemonId){
      const ownerCard=cardsByPokemonId[String(ownerEntry.pokemonId)];
      ownerActive=Boolean(ownerCard&&ownerCard.hpCurrent>0);
    }
  }
  const clearManagedWeather=owner!==null&&!ownerActive;

  if(airLock||state.terrainSuppressed||(entrants.length===0&&(owner===null||ownerActive))){
    return {airLock,clearManagedWeather,winnerKey:null,weather:null,setWeather:null,messages:[]};
  }

  const candidates:Array<{key:string;weather:string;pool:number;name:string}>=[];
  for(const [key,entry] of Object.entries(state.participants)){
    if(!entry.active||!entry.pokemonId)continue;
    const card=cardsByPokemonId[String(entry.pokemonId)];
    if(!card||card.hpCurrent<=0)continue;
    const slugs=new Set(abilitySlugs(card.abilities));
    let weather:string|null=null;
    if(slugs.has('delta-stream')||slugs.has('flusso-delta'))weather='Vento Misterioso';
    else if(slugs.has('primordial-sea')||slugs.has('mare-primordiale'))weather='Temporale';
    else if(slugs.has('desolate-land')||slugs.has('terra-estrema'))weather='Desertico';
    else if(slugs.has('drizzle')||slugs.has('piovischio'))weather='Pioggia';
    else if(
      slugs.has('drought')||slugs.has('siccita')
      ||slugs.has('orichalcum-pulse')||slugs.has('ritmo-d-oricalco')
    )weather='Sole Cocente';
    else if(slugs.has('sand-stream')||slugs.has('sabbiafiume'))weather='Tempesta di Sabbia';
    else if(slugs.has('snow-warning')||slugs.has('scendineve')){
      weather=state.combatEffects?.[key]?.snowChoice??'Neve';
    }
    if(weather!==null){
      candidates.push({key,weather,pool:card.willMax??0,name:entry.name});
    }
  }

  const candidateKeys=new Set(candidates.map((c)=>c.key));
  const entrantHasWeather=entrants.some((k)=>candidateKeys.has(k));
  if(candidates.length===0||(!owner&&!entrantHasWeather)||(ownerActive&&!entrantHasWeather)){
    return {airLock,clearManagedWeather,winnerKey:null,weather:null,setWeather:null,messages:[]};
  }

  const mysterious=candidates.filter((c)=>c.weather==='Vento Misterioso');
  const extreme=candidates.filter((c)=>c.weather==='Temporale'||c.weather==='Desertico');
  const pool=mysterious.length>0?mysterious:(extreme.length>0?extreme:candidates);

  let winner=ownerActive
    ?(pool.find((c)=>c.key===owner)??pool[0])
    :pool[0];
  for(const candidate of pool){
    if(candidate.pool>winner.pool)winner=candidate;
  }

  const nextEffects=clearManagedWeather&&state.effects
    ?Object.fromEntries(Object.entries(state.effects).filter(([k])=>k!=='managed-weather'))
    :state.effects;
  const setWeather=planSetWeather({
    state:{airLock,terrainSuppressed:state.terrainSuppressed,effects:nextEffects},
    weather:winner.weather,
    rounds:null,
    owner:winner.key,
  });
  if(setWeather.status==='blocked'){
    return {airLock,clearManagedWeather,winnerKey:winner.key,weather:winner.weather,setWeather,messages:[]};
  }
  return {
    airLock,
    clearManagedWeather,
    winnerKey:winner.key,
    weather:winner.weather,
    setWeather,
    messages:[`${winner.name} · ${winner.weather} finché resta in campo`],
  };
}

export type EntryHazardAction=
  |{kind:'condition';targetKey:string;pokemonId:number;condition:'poison'|'toxic';origin:'Fielepunte'}
  |{kind:'traitDelta';targetKey:string;pokemonId:number;stat:'dex';delta:-1;source:string}
  |{kind:'hpDamage';targetKey:string;pokemonId:number;damage:number;hazard:string;label:string};

export type EntryHazardPendingDecision={
  kind:'toxicSpikesOpportunity';
  targetKey:string;
  effectId:string;
  pool:1;
};

export type EntryHazardsResult={
  ingressGenerations:Record<string,number>;
  actions:EntryHazardAction[];
  pendingDecisions:EntryHazardPendingDecision[];
  skipped:Array<{targetKey:string;effectId:string;reason:string}>;
};

function isConditionBlocked(
  state:FieldEventState,
  card:FieldEventCard,
  condition:string
):boolean{
  if(card.ignoreStatusImmunity)return false;
  const weather=currentWeatherSlug(state)||null;
  if(
    battleConditionImmune(
      {
        types:card.types,
        species:card.species,
        abilities:abilitySlugs(card.abilities),
      },
      condition,
      weather,
      true
    )
  ){
    if(!((condition==='poison'||condition==='toxic')&&card.ignorePoisonImmunity)){
      return true;
    }
  }
  if(condition==='sleep'&&state.closeoutField?.uproar===state.round)return true;
  if(activeTerrainType(state)==='fairy')return true;
  if(!card._battleIgnoreForceFields){
    const member=Object.values(state.participants).find((p)=>p.pokemonId===card.dbId);
    if(member){
      for(const effect of Object.values(state.effects??{})){
        if(
          effect.fieldRule?.effect==='forceField'
          &&effect.fieldRule.preventNewConditions
          &&(!effect.team||effect.team===member.team)
        ){
          return true;
        }
      }
    }
  }
  return false;
}

/** 3. Pure port of pokelar_battle_entry_hazards (lines 340-372). */
export function planEntryHazards(opts:{
  state:FieldEventState;
  previousParticipants:Readonly<Record<string,Pick<FieldEventParticipant,'active'|'pokemonId'>>>;
  cardsByPokemonId:Readonly<Record<string,FieldEventCard|undefined>>;
  /** Optional deterministic die faces for Toxic Spikes per `${targetKey}:${effectId}`. */
  toxicSpikesFacesByKey?:Readonly<Record<string,readonly number[]>>;
  /** Optional precomputed Pastel Veil / Flower Veil protection per team. */
  teamVeilProtected?:Readonly<Record<string,boolean>>;
}):EntryHazardsResult{
  const {state,previousParticipants,cardsByPokemonId,toxicSpikesFacesByKey={},teamVeilProtected={}}=opts;
  const ingressGenerations:Record<string,number>={};
  const actions:EntryHazardAction[]=[];
  const pendingDecisions:EntryHazardPendingDecision[]=[];
  const skipped:EntryHazardsResult['skipped']=[];

  if(state.terrainSuppressed){
    return {ingressGenerations,actions,pendingDecisions,skipped};
  }

  for(const [key,entry] of Object.entries(state.participants)){
    const prev=previousParticipants[key];
    const unchanged=Boolean(prev?.active)&&prev?.pokemonId===entry.pokemonId;
    if(!entry.active||!entry.pokemonId||unchanged)continue;

    ingressGenerations[key]=(state.combatEffects?.[key]?.ingressGeneration??0)+1;
    const card=cardsByPokemonId[String(entry.pokemonId)];
    if(!card||card.hpCurrent<=0)continue;

    const heldHazardImmune=heldBonus(card.heldEffects??[],'entryHazardImmunity')>0;
    const teamProtected=Boolean(teamVeilProtected[entry.team]);

    for(const [effectId,record] of Object.entries(state.effects??{})){
      const hazard=record.fieldRule?.hazard
        ??(effectId.startsWith('toxic-spikes:')
          ?'toxic-spikes'
          :(effectId.startsWith('spikes:')?'spikes':null));
      if(!hazard)continue;
      const recordTeam=record.team??'';
      if(recordTeam!==''&&recordTeam!==entry.team)continue;

      const groundImmune=isGroundImmune({
        types:card.types,
        abilities:abilitySlugs(card.abilities),
        heldEffects:card.heldEffects,
        battleGroundVulnerable:card.battleGroundVulnerable,
        battleGravity:card.battleGravity,
        battleProfile:card.battleProfile,
      });
      if(heldHazardImmune||(hazard!=='stealth-rock'&&groundImmune)){
        skipped.push({targetKey:key,effectId,reason:heldHazardImmune?'hazard_item_immunity':'ground_immune'});
        continue;
      }

      if(hazard==='toxic-spikes'){
        const rollKey=`${key}:${effectId}`;
        if(!Object.hasOwn(toxicSpikesFacesByKey,rollKey)){
          pendingDecisions.push({kind:'toxicSpikesOpportunity',targetKey:key,effectId,pool:1});
          continue;
        }
        const faces=toxicSpikesFacesByKey[rollKey];
        const condition=faces.includes(6)?'toxic':'poison';
        if(isConditionBlocked(state,card,condition)||teamProtected){
          skipped.push({targetKey:key,effectId,reason:teamProtected?'team_veil_protected':'condition_blocked'});
          continue;
        }
        actions.push({kind:'condition',targetKey:key,pokemonId:entry.pokemonId,condition,origin:'Fielepunte'});
      }else if(hazard==='sticky-web'||hazard==='grass-pledge'){
        actions.push({
          kind:'traitDelta',
          targetKey:key,
          pokemonId:entry.pokemonId,
          stat:'dex',
          delta:-1,
          source:String(record.name??hazard),
        });
      }else{
        const hasMagic=hasAnyAbility(card.abilities,['magic-guard','magicscudo']);
        const hasWonder=hasAnyAbility(card.abilities,['wonder-guard','magidifesa']);
        if(hasMagic||(hazard!=='stealth-rock'&&hasWonder)){
          skipped.push({targetKey:key,effectId,reason:'guard_ability'});
          continue;
        }
        let damage=1;
        if(hazard==='stealth-rock'){
          const eff=attackEffectiveness({
            move:{type:'rock',category:'physical'},
            target:{
              types:card.types,
              abilities:abilitySlugs(card.abilities),
              heldEffects:card.heldEffects,
              battleGroundVulnerable:card.battleGroundVulnerable,
              battleGravity:card.battleGravity,
              battleProfile:card.battleProfile,
            },
            attacker:{abilities:[]},
          });
          damage=eff.modifier===null?0:Math.max(0,1+eff.modifier);
        }
        actions.push({
          kind:'hpDamage',
          targetKey:key,
          pokemonId:entry.pokemonId,
          damage,
          hazard,
          label:String(record.name??hazard),
        });
      }
    }
  }

  return {ingressGenerations,actions,pendingDecisions,skipped};
}

export type SynchronizeResult=
  |{triggered:false;reason:string}
  |{
    triggered:true;
    targetKey:string;
    condition:string;
    loved:string;
    moveId:number|null;
    origin:'Sincronismo';
  };

/** 4. Pure port of pokelar_battle_synchronize (lines 316-338). */
export function planSynchronize(opts:{
  state:FieldEventState;
  source:FieldEventParticipant;
  target:FieldEventParticipant;
  sourceCard:FieldEventCard|null|undefined;
  targetCard:FieldEventCard|null|undefined;
  conditionLabel:string;
}):SynchronizeResult{
  const {state,source,target,sourceCard,targetCard,conditionLabel}=opts;
  if(!targetCard||!hasAnyAbility(targetCard.abilities,['synchronize','sincronismo'])){
    return {triggered:false,reason:'no_synchronize'};
  }
  const kind=statusKeyFromLabel(conditionLabel);
  if(!sourceCard||sourceCard.hpCurrent<=0||!Object.hasOwn(BATTLE_CONDITIONS,kind)){
    return {triggered:false,reason:'invalid_target_or_condition'};
  }
  if(isConditionBlocked(state,sourceCard,kind)){
    return {triggered:false,reason:'condition_blocked'};
  }
  const existing=splitStatusKeys(sourceCard.statusCondition);
  if(existing.includes(kind)){
    return {triggered:false,reason:'already_present'};
  }
  if(kind==='flinch'&&state.flinchRound?.[source.key]===state.round){
    return {triggered:false,reason:'already_flinched_round'};
  }
  const moveId=state.lastMove?.[source.key]??null;
  if(kind==='disable'){
    const knowsMove=moveId!==null&&(sourceCard.moves??[]).some((m)=>m.id===moveId&&m.isLearned);
    if(!knowsMove){
      return {triggered:false,reason:'no_learned_last_move'};
    }
  }
  return {
    triggered:true,
    targetKey:source.key,
    condition:kind,
    loved:target.key,
    moveId,
    origin:'Sincronismo',
  };
}

export type LegacyMoveEffectPlan=
  |{applied:false;message:null}
  |{
    applied:true;
    message:string;
    combatEffectPatch?:{key:string;field:'redirect'|'shield'|'help';value:Record<string,unknown>};
    clearShieldKey?:string;
    pendingShieldPatch?:{pendingId:string;targetKey:string;name:string};
    effectPatch?:{key:string;effect:FieldEffectEntry};
    setWeather?:SetWeatherResult;
  };

/** 5. Pure port of pokelar_battle_apply_move_effect (lines 211-264). */
export function planApplyMoveEffect(opts:{
  state:FieldEventState;
  pending:{reactionTo?:string|null};
  rules:ProtectionMoveRules&{slug?:string;name_it?:string};
  source:Pick<FieldEventParticipant,'key'|'team'>;
  target:Pick<FieldEventParticipant,'key'|'team'>;
}):LegacyMoveEffectPlan{
  const {state,pending,rules,source,target}=opts;
  const slug=rules.slug??'';
  const name=rules.name_it??slug;
  if(battleMechanics(rules).some((r)=>SKIP_LEGACY_MECHANICS.has(r.kind))){
    return {applied:false,message:null};
  }
  if(slug==='follow-me'||slug==='rage-powder'){
    return {
      applied:true,
      message:`${name} · deviazione attiva per il round`,
      combatEffectPatch:{key:source.key,field:'redirect',value:{round:state.round,slug}},
    };
  }
  if(slug==='protect'||slug==='detect'){
    const parent=pending.reactionTo??'';
    const parentAction=parent?state.pending?.[parent]:undefined;
    if(parentAction?.kind==='move'&&(parentAction.targets??[]).includes(source.key)){
      return {
        applied:true,
        message:`${name} · scudo contro la mossa in arrivo`,
        pendingShieldPatch:{pendingId:parent,targetKey:source.key,name},
      };
    }
    if(parent===''){
      return {
        applied:true,
        message:`${name} · scudo attivo per il round`,
        combatEffectPatch:{key:source.key,field:'shield',value:{round:state.round,name}},
      };
    }
  }
  if(slug==='feint'){
    return {
      applied:true,
      message:`${name} · scudo rimosso`,
      clearShieldKey:target.key,
    };
  }
  if(state.terrainSuppressed&&SUPPRESSED_MOVE_SLUGS.has(slug)){
    return {applied:true,message:'Zeroformazione · effetto sul campo annullato'};
  }
  if(slug==='reflect'||slug==='light-screen'){
    const key=`${slug}:${source.team}`;
    return {
      applied:true,
      message:`${name} · 4 round`,
      effectPatch:{key,effect:{key,kind:'Barriera',name,rounds:4,team:source.team,secret:false}},
    };
  }
  const weather=slug==='rain-dance'
    ?'Pioggia'
    :(slug==='sandstorm'?'Tempesta di Sabbia':(slug==='snowscape'?'Neve':null));
  if(weather!==null){
    const setWeather=planSetWeather({state,weather,rounds:4,owner:null});
    if(setWeather.status!=='blocked'){
      return {applied:true,message:`${weather} · 4 round`,setWeather};
    }
    return {applied:false,message:null};
  }
  if(slug==='spikes'||slug==='toxic-spikes'){
    const key=`${slug}:${target.team}`;
    return {
      applied:true,
      message:`${name} · trappola sul lato avversario`,
      effectPatch:{key,effect:{key,kind:'Pericolo',name,rounds:null,team:target.team,secret:false}},
    };
  }
  if(slug==='trick-room'){
    return {
      applied:true,
      message:`${name} · iniziativa invertita per 4 round`,
      effectPatch:{
        key:'trick-room',
        effect:{key:'trick-room',kind:'Altro',name,rounds:4,team:'',secret:false},
      },
    };
  }
  if(slug==='helping-hand'){
    return {
      applied:true,
      message:'Altruismo · +2 dadi alla prossima precisione o prova di abilità e al prossimo danno',
      combatEffectPatch:{key:target.key,field:'help',value:{helpAccuracy:true,helpDamage:true}},
    };
  }
  return {applied:false,message:null};
}
