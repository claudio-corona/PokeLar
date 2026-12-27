// Pure TypeScript port of pokelar_battle_damage_effect_dice, pokelar_battle_apply_move_effect
// and pokelar_battle_set_weather from public/api/battle_effects.php.
// Zero DB/PDO/network/filesystem/RNG access and zero input mutation.

import {typeKey} from './battle-rules.ts';
import {abilitySlugs} from './battle-held.ts';
import {isSupportMove,type HeldMoveRules} from './battle-held-passives.ts';
import {listMoveMechanics,type MoveMechanicsRules} from './battle-move-mechanics.ts';
import {damageAbilityDice,lowHpAbility,type AbilityCombatMove,type AbilityCombatPokemon} from './battle-ability-combat.ts';
import {activeTerrainType} from './battle-combat-modifiers.ts';

export type EffectEntry={
  key:string;
  kind:string;
  name:string;
  rounds:number|null;
  team:string;
  secret:boolean;
  owner?:string|null;
  [key:string]:unknown;
};

export type DamageEffectState={
  round?:number;
  airLock?:boolean;
  terrainSuppressed?:boolean;
  effects?:Readonly<Record<string,EffectEntry>>;
  combatEffects?:Readonly<Record<string,{
    flashFire?:boolean;
    helpDamage?:boolean;
    helpAccuracy?:boolean;
    closePhysicalDice?:boolean;
    redirect?:{round:number;slug:string};
    shield?:{round:number;name:string};
    [key:string]:unknown;
  }>>;
  pending?:Readonly<Record<string,{
    kind?:string;
    targets?:readonly string[];
    shields?:Readonly<Record<string,string>>;
    [key:string]:unknown;
  }>>;
};

export type DamageEffectAttacker=AbilityCombatPokemon&{
  alliedAbilities?:Readonly<Record<string,boolean>>;
  fieldAbilities?:Readonly<Record<string,boolean>>;
};

export type DamageEffectMove=AbilityCombatMove&{
  fieldBreakDice?:number;
  chargedAbility?:string;
  abilityTypeDice?:Readonly<Record<string,number>>;
};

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

function isSpecialMove(move:DamageEffectMove):boolean{
  const s=slugText(String(move.category??''));
  return s==='special'||s==='speciale';
}

export function damageEffectDice(opts:{
  state:DamageEffectState;
  weather:string|null;
  sourceKey:string;
  move:DamageEffectMove;
  rules:HeldMoveRules&MoveMechanicsRules&{slug?:string;name_en?:string|null};
  attacker:DamageEffectAttacker;
  isClosePhysical?:boolean;
}):Record<string,number>{
  const {state,weather,sourceKey,move,rules,attacker,isClosePhysical=false}=opts;
  const dice:Record<string,number>={};
  if(move.fieldBreakDice) dice.Breccia=move.fieldBreakDice;
  const active=state.combatEffects?.[sourceKey]??{};
  if(rules.slug==='weather-ball'&&Boolean(weather)) dice.pallaClima=2;
  if(active.flashFire&&hasAbility(attacker,'flash-fire','fuocardore')&&typeKey(String(move.type??''))==='fire'){
    dice.fuocardore=1;
  }
  if(active.helpDamage) dice.altruismo=2;
  if(active.closePhysicalDice&&isClosePhysical) dice.Danzavittoria=1;

  const lowHp=lowHpAbility(attacker,move);
  if(lowHp&&(attacker.hpCurrent??0)*2<=(attacker.hpMax??0)){
    dice[lowHp]=2;
  }

  if(!isSupportMove(move)){
    const allied=attacker.alliedAbilities??{};
    const present=attacker.fieldAbilities??{};
    const type=typeKey(String(move.type??''));
    let aura:[string,string,string]|null=null;
    if(type==='fairy') aura=['fairy-aura','aurafolletto','Aurafolletto'];
    else if(type==='dark') aura=['dark-aura','auratetra','Auratetra'];
    if(aura&&!state.terrainSuppressed){
      const [slug,italian,label]=aura;
      const hasAura=hasAbility(attacker,slug,italian);
      if(hasAura||present[slug]||present[italian]){
        const reverse=
          hasAura&&
          Boolean(present['aura-break']||present.frangiaura||hasAbility(attacker,'aura-break','frangiaura'));
        dice[label]=reverse?-2:2;
      }
    }
    if(allied['power-spot']||allied['fonte-energetica']) dice['Fonte Energetica']=1;
    if((allied.battery||allied.batteria)&&isSpecialMove(move)) dice.Batteria=1;
    const terrain=activeTerrainType(state);
    if(type&&type!=='fairy'&&type===terrain) dice.Terreno=1;
    if(listMoveMechanics(rules,'terrainMoveType').length>0&&terrain) dice.Ondacampo=2;
    if(type==='electric'&&move.chargedAbility) dice[move.chargedAbility]=2;
    if(
      type==='steel'&&
      (allied['steely-spirit']||allied.spiritoferreo||hasAbility(attacker,'steely-spirit','spiritoferreo'))
    ){
      dice.Spiritoferreo=1;
    }
  }

  const abilityDice=damageAbilityDice({weather,move,rules,attacker,isClosePhysical});
  return {
    ...dice,
    ...(move.abilityTypeDice??{}),
    ...abilityDice,
  };
}

const EXTREME_WEATHERS=new Set(['temporale','desertico','vento-misterioso']);

export function applyWeatherEffect(opts:{
  state:DamageEffectState;
  currentWeather:string;
  weatherName:string;
  rounds:number|null;
  owner:string|null;
}):{applied:boolean;nextEffects:Record<string,EffectEntry>}{
  const {state,currentWeather,weatherName,rounds,owner}=opts;
  const prevEffects:Record<string,EffectEntry>={...(state.effects??{})};
  if(state.airLock||state.terrainSuppressed) return {applied:false,nextEffects:prevEffects};
  const nextSlug=slugText(weatherName);
  if(currentWeather===nextSlug) return {applied:true,nextEffects:prevEffects};
  if(
    currentWeather==='vento-misterioso'||
    (EXTREME_WEATHERS.has(currentWeather)&&!EXTREME_WEATHERS.has(nextSlug))
  ){
    return {applied:false,nextEffects:prevEffects};
  }
  const nextEffects:Record<string,EffectEntry>={};
  for(const [k,v] of Object.entries(prevEffects)){
    if(v.kind!=='Meteo') nextEffects[k]={...v};
  }
  nextEffects['managed-weather']={
    key:'managed-weather',
    kind:'Meteo',
    name:weatherName,
    rounds,
    team:'',
    secret:false,
    owner,
  };
  return {applied:true,nextEffects};
}

const SKIP_LEGACY_EFFECT_KINDS=new Set([
  'fieldEffect',
  'fieldRemove',
  'fieldSwap',
  'resetBattleModifiers',
  'shieldProfile',
  'substituteDecoy',
  'leechSeed',
  'redirectToAlly',
  'initiativePlacement',
]);

const SUPPRESSED_FIELD_SLUGS=new Set([
  'reflect',
  'light-screen',
  'spikes',
  'toxic-spikes',
  'trick-room',
]);

export function planLegacyMoveEffect(opts:{
  state:DamageEffectState;
  currentWeather?:string;
  reactionTo?:string;
  rules:MoveMechanicsRules&{slug?:string;name_it?:string};
  source:{key:string;team:string};
  target:{key:string;team:string};
}):{note:string|null;nextState:DamageEffectState}{
  const {state,currentWeather='',reactionTo='',rules,source,target}=opts;
  const slug=rules.slug??'';
  const nameIt=rules.name_it??slug;
  const mechanics=listMoveMechanics(rules);
  if(mechanics.some((r)=>r.kind&&SKIP_LEGACY_EFFECT_KINDS.has(r.kind))){
    return {note:null,nextState:{...state}};
  }
  const round=state.round??1;

  const cloneCombat=(key:string,patch:Record<string,unknown>):DamageEffectState=>({
    ...state,
    combatEffects:{
      ...(state.combatEffects??{}),
      [key]:{...(state.combatEffects?.[key]??{}),...patch},
    },
  });

  if(slug==='follow-me'||slug==='rage-powder'){
    return {
      note:`${nameIt} · deviazione attiva per il round`,
      nextState:cloneCombat(source.key,{redirect:{round,slug}}),
    };
  }
  if(slug==='protect'||slug==='detect'){
    const parent=reactionTo?state.pending?.[reactionTo]:undefined;
    if(parent?.kind==='move'&&(parent.targets??[]).includes(source.key)){
      return {
        note:`${nameIt} · scudo contro la mossa in arrivo`,
        nextState:{
          ...state,
          pending:{
            ...(state.pending??{}),
            [reactionTo]:{
              ...parent,
              shields:{...(parent.shields??{}),[source.key]:nameIt},
            },
          },
        },
      };
    }
    if(!reactionTo){
      return {
        note:`${nameIt} · scudo attivo per il round`,
        nextState:cloneCombat(source.key,{shield:{round,name:nameIt}}),
      };
    }
  }
  if(slug==='feint'){
    const targetEffects={...(state.combatEffects?.[target.key]??{})};
    delete targetEffects.shield;
    return {
      note:null,
      nextState:{
        ...state,
        combatEffects:{...(state.combatEffects??{}),[target.key]:targetEffects},
      },
    };
  }
  if(state.terrainSuppressed&&SUPPRESSED_FIELD_SLUGS.has(slug)){
    return {note:'Zeroformazione · effetto sul campo annullato',nextState:{...state}};
  }
  if(slug==='reflect'||slug==='light-screen'){
    const key=`${slug}:${source.team}`;
    return {
      note:`${nameIt} · 4 round`,
      nextState:{
        ...state,
        effects:{
          ...(state.effects??{}),
          [key]:{key,kind:'Barriera',name:nameIt,rounds:4,team:source.team,secret:false},
        },
      },
    };
  }
  let weatherName:string|null=null;
  if(slug==='rain-dance') weatherName='Pioggia';
  else if(slug==='sandstorm') weatherName='Tempesta di Sabbia';
  else if(slug==='snowscape') weatherName='Neve';
  if(weatherName!==null){
    const result=applyWeatherEffect({state,currentWeather,weatherName,rounds:4,owner:null});
    if(result.applied){
      return {note:`${weatherName} · 4 round`,nextState:{...state,effects:result.nextEffects}};
    }
  }
  if(slug==='spikes'||slug==='toxic-spikes'){
    const key=`${slug}:${target.team}`;
    return {
      note:`${nameIt} · trappola sul lato avversario`,
      nextState:{
        ...state,
        effects:{
          ...(state.effects??{}),
          [key]:{key,kind:'Pericolo',name:nameIt,rounds:null,team:target.team,secret:false},
        },
      },
    };
  }
  if(slug==='trick-room'){
    return {
      note:`${nameIt} · iniziativa invertita per 4 round`,
      nextState:{
        ...state,
        effects:{
          ...(state.effects??{}),
          'trick-room':{key:'trick-room',kind:'Altro',name:nameIt,rounds:4,team:'',secret:false},
        },
      },
    };
  }
  if(slug==='helping-hand'){
    return {
      note:'Altruismo · +2 dadi alla prossima precisione o prova di abilità e al prossimo danno',
      nextState:cloneCombat(target.key,{helpAccuracy:true,helpDamage:true}),
    };
  }
  return {note:null,nextState:{...state}};
}
