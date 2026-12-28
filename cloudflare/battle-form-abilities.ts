// Pure TypeScript port of Commander, Ice Face weather tracking, Schooling arrival
// and round-end form-change ability planners from public/api/battle_effects.php
// (lines 1917-2080):
//   1. pokelar_battle_commander          -> planCommander
//   2. pokelar_battle_pair_commander     -> planPairCommander
//   3. pokelar_battle_release_commander  -> planReleaseCommander
//   4. pokelar_battle_ice_weather        -> planIceWeather
//   5. pokelar_battle_arrive_school      -> planSchoolingArrival
//   6. pokelar_battle_form_round         -> planFormRound
//
// Zero DB/PDO/D1/network/filesystem/RNG access. Never mutates inputs.
// Reuses existing cloudflare helpers.

import {abilitySlugs} from './battle-held.ts';
import {hasActiveIceFace} from './battle-effects-helpers.ts';
import {POKELAR_RANKS,progressionRankIndex} from './battle-progression-helpers.ts';

type AbilityRef=string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean};

const COMMANDER_SLUGS=['commander','torre-di-comando'] as const;
const COLD_WEATHERS=new Set(['neve','grandine','bufera']);
const COMMANDER_BOOST_STATS=['str','dex','vit','spe','ins','defense','specialDefense'] as const;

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

function dexInt(raw:string|number|null|undefined):number{
  const cleaned=String(raw??'').replace(/^#+/,'');
  const parsed=Number.parseInt(cleaned,10);
  return Number.isFinite(parsed)?parsed:0;
}

function activeWeatherSlug(state:{
  airLock?:boolean;
  effects?:Readonly<Record<string,{kind?:string;name?:string}>>;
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

export type FormAbilityParticipant={
  key:string;
  name:string;
  team:string;
  pokemonId:number|null;
  active?:boolean;
};

export type FormAbilityCard={
  dbId?:number;
  dexNumber?:string|number|null;
  species?:string|null;
  catalogFormKey?:string|null;
  rank?:string|null;
  hpCurrent:number;
  hpMax:number;
  abilities?:readonly AbilityRef[];
  battleProfile?:{
    commanderScene?:number;
    battlePersistentForm?:Record<string,unknown>;
    [key:string]:unknown;
  };
};

export type FormAbilityCombatEffect={
  commanderTarget?:string|null;
  commanderOptions?:Readonly<Record<string,string>>;
  commanderBlocked?:boolean;
  iceColdSince?:number|null;
  iceBrokenRound?:number|null;
  iceFaceHp?:number|null;
  enteredRound?:number|null;
  schoolingDue?:number|null;
  schoolingCancelled?:boolean;
};

export type FormAbilityState={
  round:number;
  turnSequence?:number;
  sceneBattleId?:number|null;
  airLock?:boolean;
  effects?:Readonly<Record<string,{kind?:string;name?:string}>>;
  participants:Readonly<Record<string,FormAbilityParticipant>>;
  combatEffects?:Readonly<Record<string,FormAbilityCombatEffect>>;
  battleForms?:Readonly<Record<string,{slug?:string;[key:string]:unknown}>>;
};

export type CommanderPairPlan=
  |{status:'error';reason:string}
  |{
    status:'paired';
    commanderKey:string;
    dondozoKey:string;
    commanderTarget:string;
    clearCommanderOptions:true;
    commanderBlocked:true;
    commanderScenePatch:{pokemonId:number;sceneBattleId:number}|null;
    abilityStatsPatch:Record<string,number>;
  };

/** 2. Pure port of pokelar_battle_pair_commander (lines 1941-1976). */
export function planPairCommander(opts:{
  state:FormAbilityState;
  commanderKey:string;
  dondozoKey:string;
  cardsByPokemonId:Readonly<Record<string,FormAbilityCard|undefined>>;
}):CommanderPairPlan{
  const {state,commanderKey,dondozoKey,cardsByPokemonId}=opts;
  const source=state.participants[commanderKey];
  const target=state.participants[dondozoKey];
  const battle=state.sceneBattleId??null;

  if(
    commanderKey===dondozoKey
    ||!source?.active
    ||!target?.active
    ||!source.pokemonId
    ||!target.pokemonId
    ||source.team!==target.team
  ){
    return {status:'error',reason:'Torre di Comando non disponibile.'};
  }
  const sourceCard=cardsByPokemonId[String(source.pokemonId)];
  const targetCard=cardsByPokemonId[String(target.pokemonId)];
  if(
    !sourceCard
    ||!targetCard
    ||sourceCard.hpCurrent<=0
    ||targetCard.hpCurrent<=0
    ||!hasAnyAbility(sourceCard.abilities,COMMANDER_SLUGS)
    ||dexInt(targetCard.dexNumber)!==977
    ||(battle!==null
      &&targetCard.battleProfile?.commanderScene!==undefined
      &&targetCard.battleProfile.commanderScene!==battle)
  ){
    return {status:'error',reason:'Torre di Comando non disponibile.'};
  }

  const abilityStatsPatch:Record<string,number>={};
  for(const stat of COMMANDER_BOOST_STATS){
    abilityStatsPatch[stat]=2;
  }
  const existingScene=targetCard.battleProfile?.commanderScene;
  const commanderScenePatch=battle!==null&&existingScene===undefined
    ?{pokemonId:targetCard.dbId??target.pokemonId,sceneBattleId:battle}
    :null;

  return {
    status:'paired',
    commanderKey,
    dondozoKey,
    commanderTarget:dondozoKey,
    clearCommanderOptions:true,
    commanderBlocked:true,
    commanderScenePatch,
    abilityStatsPatch,
  };
}

export type CommanderPlanResult={
  pairings:Extract<CommanderPairPlan,{status:'paired'}>[];
  optionsByKey:Record<string,Record<string,string>>;
  pendingDecisions:Array<{kind:'commanderChoice';commanderKey:string;options:Record<string,string>}>;
  messages:string[];
};

/** 1. Pure port of pokelar_battle_commander (lines 1917-1939). */
export function planCommander(opts:{
  state:FormAbilityState;
  rosterAbilities:Readonly<Record<string,readonly AbilityRef[]>>;
  cardsByPokemonId:Readonly<Record<string,FormAbilityCard|undefined>>;
}):CommanderPlanResult{
  const {state,rosterAbilities,cardsByPokemonId}=opts;
  const pairings:CommanderPlanResult['pairings']=[];
  const optionsByKey:Record<string,Record<string,string>>={};
  const pendingDecisions:CommanderPlanResult['pendingDecisions']=[];
  const messages:string[]=[];

  for(const [key,abilities] of Object.entries(rosterAbilities)){
    if(!hasAnyAbility(abilities,COMMANDER_SLUGS))continue;
    if(state.combatEffects?.[key]?.commanderTarget)continue;
    const participant=state.participants[key];
    if(!participant)continue;

    const options:Record<string,string>={};
    for(const ally of Object.values(state.participants)){
      if(ally.key===key||ally.team!==participant.team||!ally.active||!ally.pokemonId)continue;
      const card=cardsByPokemonId[String(ally.pokemonId)];
      if(card&&card.hpCurrent>0&&dexInt(card.dexNumber)===977){
        options[ally.key]=ally.name;
      }
    }
    const keys=Object.keys(options);
    if(keys.length===1){
      const allyKey=keys[0];
      const paired=planPairCommander({state,commanderKey:key,dondozoKey:allyKey,cardsByPokemonId});
      if(paired.status==='paired'){
        pairings.push(paired);
        messages.push(`${participant.name} · Torre di Comando · ${options[allyKey]}`);
      }
    }else{
      optionsByKey[key]=options;
      if(keys.length>1){
        pendingDecisions.push({kind:'commanderChoice',commanderKey:key,options:{...options}});
      }
    }
  }

  return {pairings,optionsByKey,pendingDecisions,messages};
}

/** 3. Pure port of pokelar_battle_release_commander (lines 1978-1988). */
export function planReleaseCommander(opts:{
  state:Pick<FormAbilityState,'participants'>;
  battleId:number;
  cardsByPokemonId:Readonly<Record<string,FormAbilityCard|undefined>>;
}):number[]{
  const releaseIds:number[]=[];
  for(const participant of Object.values(opts.state.participants)){
    if(!participant.pokemonId)continue;
    const card=opts.cardsByPokemonId[String(participant.pokemonId)];
    if(card?.battleProfile?.commanderScene!==opts.battleId)continue;
    releaseIds.push(card.dbId??participant.pokemonId);
  }
  return releaseIds;
}

export type IceWeatherPlan={
  cold:boolean;
  setIceColdSince:Record<string,number>;
  clearIceColdSince:string[];
};

/** 4. Pure port of pokelar_battle_ice_weather (lines 1997-2016). */
export function planIceWeather(opts:{
  state:FormAbilityState;
  cardsByPokemonId:Readonly<Record<string,FormAbilityCard|undefined>>;
}):IceWeatherPlan{
  const {state,cardsByPokemonId}=opts;
  const cold=COLD_WEATHERS.has(activeWeatherSlug(state));
  const setIceColdSince:Record<string,number>={};
  const clearIceColdSince:string[]=[];

  for(const [key,participant] of Object.entries(state.participants)){
    if(!participant.active||!participant.pokemonId){
      clearIceColdSince.push(key);
      continue;
    }
    const card=cardsByPokemonId[String(participant.pokemonId)];
    const hasIceFace=Boolean(card&&hasAnyAbility(card.abilities,['ice-face','gelofaccia']));
    const alreadyIced=Boolean(card&&hasActiveIceFace({
      dexNumber:card.dexNumber??undefined,
      species:card.species??undefined,
      abilities:abilitySlugs(card.abilities),
    }));
    if(!cold||!card||card.hpCurrent<=0||!hasIceFace||alreadyIced){
      clearIceColdSince.push(key);
      continue;
    }
    const existing=state.combatEffects?.[key]?.iceColdSince;
    if(existing!==undefined&&existing!==null)continue;
    const brokenThisRound=state.combatEffects?.[key]?.iceBrokenRound===state.round;
    const enteredThisRoundLater=(state.combatEffects?.[key]?.enteredRound??0)===state.round&&state.round!==1;
    const delay=Boolean(state.turnSequence)||brokenThisRound||enteredThisRoundLater?1:0;
    setIceColdSince[key]=state.round+delay;
  }

  return {cold,setIceColdSince,clearIceColdSince};
}

export type SchoolingArrivalPlan=
  |{ok:false}
  |{
    ok:true;
    participantKey:string;
    pokemonId:number;
    targetForm:'wishiwashi-school';
    nextRank:string;
    restoreHp:true;
    clearKeys:['schoolingDue','schoolingCancelled'];
  };

/** 5. Pure port of pokelar_battle_arrive_school (lines 2018-2026). */
export function planSchoolingArrival(
  participant:Pick<FormAbilityParticipant,'key'|'pokemonId'>,
  card:Pick<FormAbilityCard,'dbId'|'rank'>
):SchoolingArrivalPlan{
  const rank=progressionRankIndex(card.rank);
  const pokemonId=card.dbId??participant.pokemonId;
  if(rank===null||!pokemonId){
    return {ok:false};
  }
  const nextRank=POKELAR_RANKS[Math.min(POKELAR_RANKS.length-1,rank+2)].name;
  return {
    ok:true,
    participantKey:participant.key,
    pokemonId,
    targetForm:'wishiwashi-school',
    nextRank,
    restoreHp:true,
    clearKeys:['schoolingDue','schoolingCancelled'],
  };
}

export type FormRoundAction=
  |{kind:'schooling';participantKey:string;pokemonId:number;nextRank:string;message:string}
  |{kind:'zenMode';participantKey:string;pokemonId:number;form:'darmanitan-zen'|'darmanitan-galarian-zen';persistUntilTomorrow:true;message:string}
  |{kind:'iceFaceRestore';participantKey:string;pokemonId:number;form:'';iceFaceHp:2;clearPersistentForm:true;message:string}
  |{kind:'hungerSwitch';participantKey:string;pokemonId:number;form:''|'morpeko-hangry';message:string}
  |{kind:'powerConstruct';participantKey:string;pokemonId:number;form:''|'zygarde-100';restoreAll:true;persistForm:true;message:string};

export type FormRoundResult={
  actions:FormRoundAction[];
  messages:string[];
};

/** 6. Pure port of pokelar_battle_form_round (lines 2028-2080). */
export function planFormRound(opts:{
  state:FormAbilityState;
  cardsByPokemonId:Readonly<Record<string,FormAbilityCard|undefined>>;
}):FormRoundResult{
  const {state,cardsByPokemonId}=opts;
  const actions:FormRoundAction[]=[];
  const messages:string[]=[];

  for(const participant of Object.values(state.participants)){
    if(!participant.active||!participant.pokemonId)continue;
    const card=cardsByPokemonId[String(participant.pokemonId)];
    if(!card||card.hpCurrent<=0)continue;

    const pokemonId=card.dbId??participant.pokemonId;
    const effect=state.combatEffects?.[participant.key];
    const currentSlug=state.battleForms?.[String(pokemonId)]?.slug??null;
    const speciesSlug=slugText(String(card.species??''));
    const halfOrLess=card.hpCurrent*2<=card.hpMax;

    if(
      (effect?.schoolingDue??Number.POSITIVE_INFINITY)<=state.round+1
      &&halfOrLess
      &&hasAnyAbility(card.abilities,['schooling','banco'])
    ){
      const school=planSchoolingArrival(participant,card);
      if(school.ok){
        const message=`${participant.name} · Banco · Forma Banco`;
        actions.push({kind:'schooling',participantKey:participant.key,pokemonId,nextRank:school.nextRank,message});
        messages.push(message);
      }
    }

    if(
      dexInt(card.dexNumber)===555
      &&halfOrLess
      &&hasAnyAbility(card.abilities,['zen-mode','stato-zen'])
      &&!speciesSlug.includes('zen')
    ){
      const form=speciesSlug.includes('galarian')?'darmanitan-galarian-zen':'darmanitan-zen';
      const message=`${participant.name} · Stato Zen`;
      actions.push({kind:'zenMode',participantKey:participant.key,pokemonId,form,persistUntilTomorrow:true,message});
      messages.push(message);
    }

    const iceAlreadyActive=hasActiveIceFace({
      dexNumber:card.dexNumber??undefined,
      species:card.species??undefined,
      abilities:abilitySlugs(card.abilities),
    });
    if(
      (effect?.iceColdSince??Number.POSITIVE_INFINITY)<=state.round
      &&!iceAlreadyActive
    ){
      const message=`${participant.name} · Gelofaccia · blocco di ghiaccio ripristinato`;
      actions.push({
        kind:'iceFaceRestore',
        participantKey:participant.key,
        pokemonId,
        form:'',
        iceFaceHp:2,
        clearPersistentForm:true,
        message,
      });
      messages.push(message);
    }

    if(hasAnyAbility(card.abilities,['hunger-switch','pancialterna'])){
      const hungry=currentSlug==='morpeko-hangry'
        ||(currentSlug===null&&speciesSlug.includes('hangry'));
      const form=hungry?'':'morpeko-hangry';
      const message=`${participant.name} · ${hungry?'Forma Pienapancia':'Forma Panciavuota'}`;
      actions.push({kind:'hungerSwitch',participantKey:participant.key,pokemonId,form,message});
      messages.push(message);
    }

    if(halfOrLess&&hasAnyAbility(card.abilities,['power-construct','sciamefusione'])){
      const formKey=card.catalogFormKey??null;
      const next=formKey==='zygarde-10'?'':(formKey===''?'zygarde-100':null);
      if(next!==null){
        const message=`${participant.name} · Sciamefusione · PS, Volontà e stati ripristinati`;
        actions.push({kind:'powerConstruct',participantKey:participant.key,pokemonId,form:next,restoreAll:true,persistForm:true,message});
        messages.push(message);
      }
    }
  }

  return {actions,messages};
}
