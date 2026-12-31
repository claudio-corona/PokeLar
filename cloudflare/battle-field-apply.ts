/**
 * Pure TypeScript port of pokelar_battle_field_apply from
 * public/api/battle_field_profiles.php (lines 199-322).
 *
 * Covers all 9 field mechanics:
 * - fieldEffect (weather, terrain w/ Grassy Terrain healing, entryHazard,
 *   forceField, initiativeReverse, block, baddy-bad/glitzy-glow keys)
 * - fieldRemove (delegating to planFieldRemove)
 * - fieldSwap (Court Change)
 * - resetBattleModifiers (Haze / Clear Smog / Freezy Frost)
 * - shieldProfile (with shieldContact capture)
 * - substituteDecoy (delegating to planCreateSubstitute)
 * - leechSeed (Grass immunity, Will spend, oozeSeed clear)
 * - redirectToAlly (Spotlight)
 * - initiativePlacement (Trick Room override check + prior turnOrder restore)
 *
 * Reuses fieldWeatherSlug / fieldWeatherName (battle-field-profiles.ts),
 * planFieldRemove / planCreateSubstitute (battle-field-state.ts),
 * planV6WillSpend (battle-v6-healing.ts), activeTerrainType
 * (battle-combat-modifiers.ts), v6MoveSlug (battle-v6-helpers.ts),
 * battleMechanics (battle-protection.ts), and typeKey (battle-rules.ts).
 *
 * Zero D1/PDO/R2/network/filesystem/RNG/clock access. Never mutates inputs.
 */

import {fieldWeatherName,fieldWeatherSlug} from './battle-field-profiles.ts';
import {
  planCreateSubstitute,
  planFieldRemove,
  type FieldStateEffectRecord,
  type FieldStateFull,
  type FieldStateParticipant,
} from './battle-field-state.ts';
import {planV6WillSpend,type V6WillSpend} from './battle-v6-healing.ts';
import {activeTerrainType} from './battle-combat-modifiers.ts';
import {v6MoveSlug} from './battle-v6-helpers.ts';
import {battleMechanics,type ProtectionMoveRules} from './battle-protection.ts';
import {typeKey} from './battle-rules.ts';

const ATTRIBUTES=new Set(['str','dex','vit','spe','ins']);
const SWAP_EFFECT_TYPES=new Set([
  'forceField',
  'entryHazard',
  'sideStat',
  'sideTerrainHealing',
  'sidePledge',
  'terrain',
]);

const TERRAIN_NAMES:Readonly<Record<string,string>>={
  electric:'Campo Elettrico',
  grass:'Campo Erboso',
  fairy:'Campo Nebbioso',
  psychic:'Campo Psichico',
};

const FIELD_KIND_LABELS:Readonly<Record<string,string>>={
  weather:'Meteo',
  terrain:'Terreno',
  entryHazard:'Pericolo',
  forceField:'Barriera',
  block:'Blocco',
};

export type FieldApplyState=FieldStateFull&{
  weather?:string|null;
  terrainSuppressed?:boolean;
  environment?:Readonly<Record<string,unknown>>;
  statEffects?:Readonly<Record<string,Readonly<Record<string,Record<string,unknown>>>>>;
  combatEffects?:Readonly<Record<string,Record<string,unknown>>>;
};

export type FieldApplyCard={
  hpCurrent:number;
  willCurrent?:number;
  types?:string|null;
  derived?:Readonly<Record<string,number>>;
};

export type FieldApplyChoices={
  environment?:unknown;
  healing?:boolean;
  removeGlobalTerrain?:boolean;
  replaceDecoy?:boolean;
  seed?:boolean;
  placementOverridesRoom?:boolean;
};

export type FieldApplyResult=
  |{
    status:'error';
    reason:string;
    needsDecision?:'environment'|'removeGlobalTerrain'|'replaceDecoy'|'placementOverridesRoom';
  }
  |{
    status:'applied';
    summary:string|null;
    messages:string[];
    willSpends:V6WillSpend[];
    hpCosts:Array<{participantKey:string;pokemonId:number|null;cost:number}>;
    setWeather:null|{name:string;slug:string;rounds:number};
    setTerrain:null|{name:string;terrain:string;rounds:number;team:string;healingActive:boolean};
    triggerTerrainConditions:boolean;
    nextEffects:Record<string,FieldStateEffectRecord>;
    nextCombatEffects:Record<string,Record<string,unknown>>;
    nextStatEffects:Record<string,Record<string,Record<string,unknown>>>;
    nextParticipants:Record<string,FieldStateParticipant>;
    nextFieldActions:Record<string,boolean>;
  };

function effectTypeForSwap(record:FieldStateEffectRecord):string{
  if(typeof record.fieldRule?.effect==='string'&&record.fieldRule.effect!==''){
    return record.fieldRule.effect;
  }
  if(record.kind==='Barriera'||record.kind==='screen')return 'forceField';
  if(record.kind==='Pericolo')return 'entryHazard';
  return '';
}

function hasCardType(types:string|null|undefined,wanted:string):boolean{
  const key=typeKey(wanted);
  if(!key)return false;
  return String(types??'')
    .split(/[\s/,;|]+/u)
    .map((t)=>typeKey(t))
    .includes(key);
}

/** Pure mirror of pokelar_battle_field_apply (battle_field_profiles.php:199-322). */
export function planFieldApply(opts:{
  state:FieldApplyState;
  pending:{id?:string;move?:Record<string,unknown>};
  rules:ProtectionMoveRules&{slug?:string;name_it?:string|null};
  source:FieldStateParticipant;
  target:FieldStateParticipant;
  sourceCard?:FieldApplyCard|null;
  targetCard?:FieldApplyCard|null;
  choices?:FieldApplyChoices;
  /** Optional predicate mimicking pokelar_battle_set_weather refusal (e.g. extreme weather lock). */
  canSetWeather?:(weatherSlug:string)=>boolean;
}):FieldApplyResult{
  const {state,pending,rules,source,target,sourceCard,targetCard,choices={}}=opts;
  const moveName=rules.name_it??rules.slug??'Campo';
  const slug=rules.slug??'';
  const v6Slug=v6MoveSlug(rules as Parameters<typeof v6MoveSlug>[0]);

  const nextEffects:Record<string,FieldStateEffectRecord>={};
  for(const [k,v] of Object.entries(state.effects??{})){
    nextEffects[k]={...v,...(v.fieldRule?{fieldRule:{...v.fieldRule}}:{})};
  }
  const nextCombatEffects:Record<string,Record<string,unknown>>={};
  for(const [k,v] of Object.entries(state.combatEffects??{})){
    nextCombatEffects[k]={...v};
  }
  const nextStatEffects:Record<string,Record<string,Record<string,unknown>>>={};
  for(const [k,stats] of Object.entries(state.statEffects??{})){
    nextStatEffects[k]=Object.fromEntries(
      Object.entries(stats).map(([sk,sv])=>[sk,{...sv}])
    );
  }
  const nextParticipants:Record<string,FieldStateParticipant>={};
  for(const [k,v] of Object.entries(state.participants)){
    nextParticipants[k]={...v,...(v.fieldPlacement?{fieldPlacement:{...v.fieldPlacement}}:{})};
  }
  const nextFieldActions:Record<string,boolean>={...(state.fieldActions??{})};

  const messages:string[]=[];
  const willSpends:V6WillSpend[]=[];
  const hpCosts:Array<{participantKey:string;pokemonId:number|null;cost:number}>=[];
  let setWeather:FieldApplyResult extends never?never:Extract<FieldApplyResult,{status:'applied'}>['setWeather']=null;
  let setTerrain:Extract<FieldApplyResult,{status:'applied'}>['setTerrain']=null;
  let triggerTerrainConditions=false;

  const HANDLED=new Set([
    'fieldEffect',
    'fieldRemove',
    'fieldSwap',
    'resetBattleModifiers',
    'shieldProfile',
    'substituteDecoy',
    'initiativePlacement',
    'leechSeed',
    'redirectToAlly',
  ]);

  const contactRule=battleMechanics(rules,'shieldContact')[0] as Record<string,unknown>|undefined;
  const currentWeatherSlug=state.weather?fieldWeatherSlug(state.weather):'';
  const currentTerrain=activeTerrainType(state);

  for(const rawRule of battleMechanics(rules)){
    const rule=rawRule as Record<string,unknown>;
    const kind=String(rule.kind??'');
    if(!HANDLED.has(kind))continue;
    const scope=typeof rule.scope==='string'?rule.scope:'battlefield';
    const personal=scope==='resolvedRecipients'||scope==='resolved_target'||kind==='leechSeed';
    const token=`${pending.id??''}:${kind}:${personal?target.key:'action'}`;
    if(nextFieldActions[token])continue;

    if(state.terrainSuppressed&&kind!=='resetBattleModifiers'){
      messages.push('Zeroformazione · effetto sospeso');
      continue;
    }

    if(kind==='fieldEffect'){
      const type=String(rule.effect??'');
      const team=scope==='userSide'?source.team:(scope==='foeSide'?target.team:'');
      if(scope==='foeSide'&&team===source.team){
        return {status:'error',reason:'Seleziona un destinatario del lato avversario.'};
      }
      let key=
        type==='weather'?'managed-weather':
        type==='terrain'?'managed-terrain':
        type==='entryHazard'?`${String(rule.hazard??'')}${team!==''?`:${team}`:''}`:
        type==='initiativeReverse'?'trick-room':
        `${slug}${team!==''?`:${team}`:''}${personal?`:${target.key}`:''}`;

      if(v6Slug==='baddy-bad'||v6Slug==='glitzy-glow'){
        const cats=Array.isArray(rule.categories)?rule.categories:[];
        key=`${cats[0]==='physical'?'reflect':'light-screen'}:${team}`;
      }

      const existing=nextEffects[key];
      const same=Boolean(existing)&&(
        JSON.stringify(existing.fieldRule??null)===JSON.stringify(rule)||
        (type==='weather'&&currentWeatherSlug===fieldWeatherSlug(String(rule.weather??'')))||
        (type==='terrain'&&currentTerrain===String(rule.terrain??''))||
        type==='forceField'||type==='entryHazard'||type==='initiativeReverse'
      );

      if(same&&type==='terrain'&&rule.terrain==='grass'&&choices.healing===true&&existing?.healingActive===false){
        const spend=planV6WillSpend({
          source,
          hpCurrent:sourceCard?.hpCurrent??0,
          willCurrent:sourceCard?.willCurrent??0,
        });
        if(!spend.ok)return {status:'error',reason:spend.reason};
        willSpends.push(spend.spend);
        existing.healingActive=true;
        existing.team=team;
      }

      if(!same){
        if(rule.requiresEnvironment!==undefined){
          const envKey=String(rule.requiresEnvironment);
          const allowed=state.environment?.[envKey]??choices.environment??null;
          if(allowed!==true){
            return {
              status:'error',
              needsDecision:'environment',
              reason:'Il Master deve confermare che l’ambiente permetta il meteo.',
            };
          }
        }
        if(Array.isArray(rule.requiresWeather)&&rule.requiresWeather.length>0){
          const req=rule.requiresWeather.map((w)=>fieldWeatherSlug(String(w)));
          if(!req.includes(currentWeatherSlug)){
            messages.push('Velaurora richiede neve o grandine');
            nextFieldActions[token]=true;
            continue;
          }
        }
        const rounds=typeof rule.durationRounds==='number'?rule.durationRounds:4;
        let healingActive=false;
        let effectName=moveName;
        let effectTeam=team;

        if(type==='weather'){
          const wSlug=fieldWeatherSlug(String(rule.weather??''));
          const wName=fieldWeatherName(String(rule.weather??''));
          if(opts.canSetWeather&&!opts.canSetWeather(wSlug)){
            messages.push('Il meteo esistente impedisce l’attivazione');
            nextFieldActions[token]=true;
            continue;
          }
          setWeather={name:wName,slug:wSlug,rounds};
          effectName=wName;
        }else if(type==='terrain'){
          const tKey=String(rule.terrain??'');
          healingActive=tKey==='grass'&&choices.healing===true;
          if(healingActive){
            const spend=planV6WillSpend({
              source,
              hpCurrent:sourceCard?.hpCurrent??0,
              willCurrent:sourceCard?.willCurrent??0,
            });
            if(!spend.ok)return {status:'error',reason:spend.reason};
            willSpends.push(spend.spend);
          }
          effectName=TERRAIN_NAMES[tKey]??moveName;
          effectTeam=healingActive?team:'';
          setTerrain={name:effectName,terrain:tKey,rounds,team:effectTeam,healingActive};
          triggerTerrainConditions=true;
        }

        const record:FieldStateEffectRecord={
          ...(existing??{}),
          key,
          name:effectName,
          kind:FIELD_KIND_LABELS[type]??'Altro',
          rounds,
          team:effectTeam,
          secret:false,
          fieldRule:rule as FieldStateEffectRecord['fieldRule'],
          sourcePokemonId:source.pokemonId??null,
          installedRound:state.round,
          ...(type==='terrain'?{healingActive}:{}),
          ...(personal?{protectedKey:target.key}:{}),
        };
        nextEffects[key]=record;
      }
    }else if(kind==='fieldRemove'){
      const rem=planFieldRemove({
        state:{...state,effects:nextEffects,combatEffects:nextCombatEffects},
        rule:{scope,remove:Array.isArray(rule.remove)?rule.remove.map(String):[]},
        source,
        target,
        choices:{removeGlobalTerrain:choices.removeGlobalTerrain},
      });
      if(rem.status==='error'){
        return {status:'error',needsDecision:rem.needsDecision,reason:rem.reason};
      }
      for(const k of Object.keys(nextEffects))if(!Object.hasOwn(rem.nextEffects,k))delete nextEffects[k];
      for(const [k,v] of Object.entries(rem.nextCombatEffects))nextCombatEffects[k]=v;
    }else if(kind==='fieldSwap'){
      const other=target.team;
      if(other===source.team){
        return {status:'error',reason:'Cambiocampo richiede due lati distinti.'};
      }
      const swapped:Record<string,FieldStateEffectRecord>={};
      for(const [id,record] of Object.entries({...nextEffects})){
        const effType=effectTypeForSwap(record);
        const side=record.team??'';
        if((side===source.team||side===other)&&SWAP_EFFECT_TYPES.has(effType)){
          const newTeam=side===source.team?other:source.team;
          const suffix=`:${side}`;
          const newId=id.endsWith(suffix)?`${id.slice(0,-suffix.length)}:${newTeam}`:id;
          delete nextEffects[id];
          swapped[newId]={...record,team:newTeam,key:newId};
        }
      }
      Object.assign(nextEffects,swapped);
    }else if(kind==='resetBattleModifiers'){
      const keys=scope==='battlefield'?Object.keys(nextParticipants):[target.key];
      const allStats=rule.stats==='attributesAndTraits';
      for(const k of keys){
        if(nextStatEffects[k]){
          for(const stat of Object.keys(nextStatEffects[k])){
            if(allStats||ATTRIBUTES.has(stat))delete nextStatEffects[k][stat];
          }
        }
        if(nextCombatEffects[k]){
          for(const field of ['abilityStats','competitive','defiant','speedBoost']){
            delete nextCombatEffects[k][field];
          }
        }
      }
    }else if(kind==='shieldProfile'){
      const shield:Record<string,unknown>={round:state.round,rule,name:moveName};
      if(contactRule){
        shield.contact=contactRule;
        shield.move=pending.move?{...pending.move}:{};
        shield.contactId=pending.id;
      }
      nextCombatEffects[target.key]={...(nextCombatEffects[target.key]??{}),profileShield:shield};
    }else if(kind==='substituteDecoy'){
      const sub=planCreateSubstitute({
        state:{effects:nextEffects},
        payer:source,
        payerHpCurrent:sourceCard?.hpCurrent??0,
        recipient:source,
        recipientDerived:sourceCard?.derived,
        cost:2,
        hp:2,
        masterExceptional:choices.replaceDecoy===true,
      });
      if(sub.status==='error'){
        return {
          status:'error',
          ...(sub.needsMasterException?{needsDecision:'replaceDecoy' as const}:{}),
          reason:sub.reason,
        };
      }
      Object.assign(nextEffects,sub.nextEffects);
      hpCosts.push({participantKey:source.key,pokemonId:source.pokemonId??null,cost:sub.hpCost});
    }else if(kind==='leechSeed'){
      if((targetCard?.hpCurrent??0)<=0||hasCardType(targetCard?.types,'grass')){
        nextFieldActions[token]=true;
        continue;
      }
      const key=`leech-seed:${target.key}`;
      if(!nextEffects[key]&&choices.seed===true){
        const spend=planV6WillSpend({
          source,
          hpCurrent:sourceCard?.hpCurrent??0,
          willCurrent:sourceCard?.willCurrent??0,
        });
        if(!spend.ok)return {status:'error',reason:spend.reason};
        willSpends.push(spend.spend);
        if(nextCombatEffects[target.key])delete nextCombatEffects[target.key].oozeSeed;
        nextEffects[key]={
          key,
          kind:'Altro',
          name:moveName,
          rounds:null,
          team:target.team,
          secret:false,
          protectedKey:target.key,
          targetPokemonId:target.pokemonId??null,
          sourcePokemonId:source.pokemonId??null,
          fieldRule:rule as FieldStateEffectRecord['fieldRule'],
        };
      }
    }else if(kind==='redirectToAlly'){
      if(source.team!==target.team||source.key===target.key){
        return {status:'error',reason:'Riflettore richiede un alleato.'};
      }
      nextCombatEffects[target.key]={
        ...(nextCombatEffects[target.key]??{}),
        redirect:{round:state.round,slug:'spotlight'},
      };
    }else if(kind==='initiativePlacement'){
      if(nextEffects['trick-room']&&choices.placementOverridesRoom!==true){
        return {
          status:'error',
          needsDecision:'placementOverridesRoom',
          reason:'Conferma con il Master la precedenza rispetto a Distortozona.',
        };
      }
      const position=String(rule.position??'first');
      const persistOnSwitch=Boolean(rule.persistOnSwitch);
      for(const member of Object.values(nextParticipants)){
        if(member.fieldPlacement?.position===position){
          if(member.fieldPlacement.prior!==undefined)member.turnOrder=member.fieldPlacement.prior;
          else delete member.turnOrder;
          delete member.fieldPlacement;
        }
      }
      const recipient=nextParticipants[target.key];
      if(recipient){
        const placement:NonNullable<FieldStateParticipant['fieldPlacement']>={position,persistOnSwitch};
        if(recipient.turnOrder!==undefined)placement.prior=recipient.turnOrder;
        recipient.fieldPlacement=placement;
        recipient.turnOrder=position==='first'?-100000:100000;
      }
    }

    nextFieldActions[token]=true;
    messages.push(moveName);
  }

  return {
    status:'applied',
    summary:messages.length>0?messages.join(' · '):null,
    messages,
    willSpends,
    hpCosts,
    setWeather,
    setTerrain,
    triggerTerrainConditions,
    nextEffects,
    nextCombatEffects,
    nextStatEffects,
    nextParticipants,
    nextFieldActions,
  };
}
