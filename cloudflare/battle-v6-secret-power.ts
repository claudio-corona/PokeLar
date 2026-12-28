/**
 * Pure TypeScript port of pokelar_battle_v6_secret_power
 * (public/api/battle_moves_v6.php:256-284) and the condition/stat application
 * semantics it delegates to in pokelar_battle_extra_status
 * (public/api/battle_rules.php:892-996), pokelar_battle_apply_trait
 * (battle_rules.php:1274-1298), and pokelar_item_restore_lowered
 * (item_held_events.php:207-239).
 *
 * Reuses V6_ENVIRONMENTS (battle-v6-helpers.ts), opportunityPoolSize
 * (battle-combat-modifiers.ts), applyTrait (battle-added-effects.ts),
 * heldBonus / heldBlocksAdded (battle-held-passives.ts),
 * battleConditionImmune (battle-condition-immunity.ts),
 * isTeamProtectedByAbility (battle-round-abilities.ts),
 * breaksAbilityEffects (battle-attack-effectiveness.ts),
 * abilitySlugs (battle-held.ts), battleStatusParts / battleStatusLabel
 * (battle-status.ts), and BATTLE_CONDITIONS / conditionBlockedByField /
 * escalateCondition / statusKeyFromLabel / statusSlug / typeKey
 * (battle-rules.ts).
 *
 * Zero D1/PDO/R2/network/filesystem/RNG/clock access. Never mutates inputs.
 */

import {V6_ENVIRONMENTS} from './battle-v6-helpers.ts';
import {activeTerrainType,opportunityPoolSize} from './battle-combat-modifiers.ts';
import {applyTrait,type TraitEffects} from './battle-added-effects.ts';
import {
  heldBlocksAdded,
  heldBonus,
  type HeldCarrier,
  type HeldMoveRules,
} from './battle-held-passives.ts';
import {battleConditionImmune} from './battle-condition-immunity.ts';
import {isTeamProtectedByAbility} from './battle-round-abilities.ts';
import {breaksAbilityEffects} from './battle-attack-effectiveness.ts';
import {abilitySlugs} from './battle-held.ts';
import {battleStatusLabel,battleStatusParts} from './battle-status.ts';
import {
  BATTLE_CONDITIONS,
  conditionBlockedByField,
  escalateCondition,
  statusKeyFromLabel,
  statusSlug,
  typeKey,
} from './battle-rules.ts';

export const SECRET_POWER_BURN_CHOICES:Readonly<Record<'burn'|'majorBurn'|'severeBurn',string>>={
  burn:'Scottatura I',
  majorBurn:'Scottatura II',
  severeBurn:'Scottatura III',
};

export type SecretPowerParticipant={
  key:string;
  team:string;
  name?:string;
  pokemonId?:number|null;
  active?:boolean;
};

export type SecretPowerCard=HeldCarrier&{
  dbId?:number|null;
  hpCurrent:number;
  types?:string|null;
  species?:string|null;
  statusCondition?:string|null;
  battleChanceDice?:number;
  abilities?:readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[];
  heldEffects?:readonly ({kind:string}&Record<string,unknown>)[];
  ignoreStatusImmunity?:boolean;
  ignorePoisonImmunity?:boolean;
  _battleIgnoreForceFields?:boolean;
};

export type SecretPowerState={
  round:number;
  weather?:string|null;
  terrainSuppressed?:boolean;
  participants:Readonly<Record<string,SecretPowerParticipant>>;
  effects?:Readonly<Record<string,{
    kind?:string;
    name?:string;
    presetId?:string;
    team?:string;
    fieldRule?:{preventNewConditions?:boolean};
  }>>;
  closeoutField?:{uproar?:number};
  flinchRound?:Readonly<Record<string,number>>;
  statEffects?:Readonly<Record<string,TraitEffects>>;
  conditions?:Readonly<Record<string,Readonly<Record<string,Record<string,unknown>>>>>;
  combatEffects?:Readonly<Record<string,Record<string,unknown>>>;
  batonLocks?:Readonly<Record<string,boolean>>;
  rosterAbilities?:Readonly<Record<string,readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[]>>;
};

export type SecretPowerResult=
  |{status:'noop';reason:string}
  |{status:'error';needsDecision:'v6Condition';choices:readonly string[];reason:string}
  |{status:'error';reason:string}
  |{status:'pending_roll';pool:number;enemy:boolean;effect:string}
  |{status:'no_proc';effect:string;opportunity:readonly number[]}
  |{
    status:'applied';
    environment:string;
    effect:string;
    opportunity:readonly number[];
    kind:'stat'|'attraction'|'condition';
    statChange?:{
      targetKey:string;
      stat:'str';
      delta:number;
      applied:number;
      nextStatEffects:Record<string,TraitEffects>;
      nextCombatEffects:Record<string,Record<string,unknown>>;
      guardDog?:boolean;
      restoredLoweredByHeld:boolean;
      consumeHeldItem:boolean;
    };
    conditionChange?:{
      targetKey:string;
      conditionKind:string;
      conditionLabel:string;
      beforeStatus:string;
      afterStatus:string;
      params?:Record<string,unknown>;
      nextConditions:Record<string,Record<string,Record<string,unknown>>>;
      nextFlinchRound:Record<string,number>;
      nextCombatEffects:Record<string,Record<string,unknown>>;
      corroded:boolean;
      bypassedImmunity:boolean;
      triggerSynchronize:boolean;
    };
  };

function cloneStatEffects(
  raw:Readonly<Record<string,TraitEffects>>|undefined
):Record<string,TraitEffects>{
  const out:Record<string,TraitEffects>={};
  for(const [k,stats] of Object.entries(raw??{})){
    const inner:TraitEffects={};
    for(const [s,dirs] of Object.entries(stats)){
      inner[s]={...dirs};
    }
    out[k]=inner;
  }
  return out;
}

function cloneConditions(
  raw:Readonly<Record<string,Readonly<Record<string,Record<string,unknown>>>>>|undefined
):Record<string,Record<string,Record<string,unknown>>>{
  const out:Record<string,Record<string,Record<string,unknown>>>={};
  for(const [k,byKind] of Object.entries(raw??{})){
    const inner:Record<string,Record<string,unknown>>={};
    for(const [ck,val] of Object.entries(byKind)){
      inner[ck]={...val};
    }
    out[k]=inner;
  }
  return out;
}

function cloneCombatEffects(
  raw:Readonly<Record<string,Record<string,unknown>>>|undefined
):Record<string,Record<string,unknown>>{
  const out:Record<string,Record<string,unknown>>={};
  for(const [k,v] of Object.entries(raw??{})){
    out[k]={...v};
  }
  return out;
}

function hasType(card:Pick<SecretPowerCard,'types'>,target:string):boolean{
  return String(card.types??'')
    .split(/[\s/,;|]+/u)
    .map((t)=>typeKey(t))
    .includes(typeKey(target));
}

function hasPreventNewConditionsForceField(
  state:SecretPowerState,
  target:SecretPowerParticipant
):boolean{
  for(const eff of Object.values(state.effects??{})){
    if(eff.fieldRule?.preventNewConditions&&(!eff.team||eff.team===target.team)){
      return true;
    }
  }
  return false;
}

function isAllyStatusBlocked(
  state:SecretPowerState,
  source:SecretPowerParticipant,
  target:SecretPowerParticipant,
  kind:string
):boolean{
  const roster=state.rosterAbilities??{};
  const participantsWithName=Object.fromEntries(
    Object.entries(state.participants).map(([k,p])=>[k,{...p,name:p.name??p.key,pokemonId:p.pokemonId??null}])
  );
  const teamOpts={
    state:{terrainSuppressed:state.terrainSuppressed,participants:participantsWithName},
    recipientTeam:target.team,
    rosterAbilities:roster,
  };
  if(kind==='sleep'&&isTeamProtectedByAbility({...teamOpts,abilities:['sweet-veil','dolcevelo']})){
    return true;
  }
  if(
    (kind==='poison'||kind==='toxic')&&
    isTeamProtectedByAbility({...teamOpts,abilities:['pastel-veil','pastelvelo']})
  ){
    return true;
  }
  if(
    kind==='attraction'&&
    isTeamProtectedByAbility({...teamOpts,abilities:['aroma-veil','aromavelo']})
  ){
    return true;
  }
  const cat=BATTLE_CONDITIONS[kind]?.category??'volatile';
  if(
    source.team!==target.team&&
    cat!=='volatile'&&
    isTeamProtectedByAbility({...teamOpts,abilities:['flower-veil','fiorvelo']})
  ){
    return true;
  }
  return false;
}

function isPreventStatReductionActive(
  state:SecretPowerState,
  target:SecretPowerParticipant
):boolean{
  for(const eff of Object.values(state.effects??{})){
    const rule=eff.fieldRule as {preventStatReduction?:boolean}|undefined;
    if(rule?.preventStatReduction&&(!eff.team||eff.team===target.team)){
      return true;
    }
  }
  return false;
}

/**
 * Pure mirror of pokelar_battle_v6_secret_power (battle_moves_v6.php:256-284).
 * Handles all 15 environments defined in V6_ENVIRONMENTS (including the 4
 * special terrains electric, grass, fairy, psychic).
 */
export function planV6SecretPower(opts:{
  state:SecretPowerState;
  move:{v6Environment?:string|null;[key:string]:unknown};
  rules:Pick<HeldMoveRules,'slug'|'properties_text'>&{name_it?:string};
  source:SecretPowerParticipant;
  target:SecretPowerParticipant;
  userCard:SecretPowerCard;
  victimCard:SecretPowerCard;
  v6Condition?:unknown;
  faces?:readonly number[];
  roller?:(dice:number,enemy:boolean)=>readonly number[];
}):SecretPowerResult{
  const {state,move,rules,source,target,userCard,victimCard}=opts;
  const envId=typeof move.v6Environment==='string'?move.v6Environment:'';
  const envEntry=envId&&Object.hasOwn(V6_ENVIRONMENTS,envId)?V6_ENVIRONMENTS[envId]:undefined;
  let effect=envEntry?.[1]??'';
  if(effect==='')return {status:'noop',reason:'Ambiente non configurato per Forzasegreta.'};
  if((victimCard.hpCurrent??0)<=0)return {status:'noop',reason:'Bersaglio esausto.'};

  if(effect==='burn-choice'){
    const choice=typeof opts.v6Condition==='string'?opts.v6Condition:'';
    if(!Object.hasOwn(SECRET_POWER_BURN_CHOICES,choice)){
      return {
        status:'error',
        needsDecision:'v6Condition',
        choices:Object.keys(SECRET_POWER_BURN_CHOICES),
        reason:'Scegli il grado della Scottatura per Forzasegreta.',
      };
    }
    effect=SECRET_POWER_BURN_CHOICES[choice as keyof typeof SECRET_POWER_BURN_CHOICES];
  }

  const enemy=source.team!==target.team;
  const attackerSlugs=abilitySlugs(userCard.abilities);
  const victimSlugs=abilitySlugs(victimCard.abilities);
  const bypass=enemy&&breaksAbilityEffects(userCard);
  const weather=state.weather??null;
  const terrain=activeTerrainType(state);
  const terrainKey=terrain?`terrain-${terrain}`:null;

  // Stat drop ('str') or Attraction ('attraction')
  if(effect==='str'||effect==='attraction'){
    const pool=opportunityPoolSize({
      baseDice:3,
      source:userCard,
      target:victimCard,
      enemy,
      isMove:true,
    });
    const faces=opts.faces??(opts.roller?opts.roller(pool,enemy):undefined);
    if(pool>0&&faces===undefined){
      return {status:'pending_roll',pool,enemy,effect};
    }
    const rolledFaces=faces??[];
    if(!rolledFaces.includes(6)){
      return {status:'no_proc',effect,opportunity:rolledFaces};
    }

    if(effect==='str'){
      const nextStatEffects=cloneStatEffects(state.statEffects);
      const nextCombatEffects=cloneCombatEffects(state.combatEffects);
      if(isPreventStatReductionActive(state,target)){
        return {status:'noop',reason:'Riduzione statistiche bloccata dal campo.'};
      }
      if(heldBonus(victimCard,'preventExternalStatReduction')>0){
        return {status:'noop',reason:'Riduzione esterna bloccata dallo strumento tenuto.'};
      }
      if(enemy&&!bypass&&(victimSlugs.includes('guard-dog')||victimSlugs.includes('cane-da-guardia'))){
        nextCombatEffects[target.key]={
          ...(nextCombatEffects[target.key]??{}),
          abilityStats:{str:2},
        };
        return {
          status:'applied',
          environment:envId,
          effect,
          opportunity:rolledFaces,
          kind:'stat',
          statChange:{
            targetKey:target.key,
            stat:'str',
            delta:-2,
            applied:0,
            guardDog:true,
            nextStatEffects,
            nextCombatEffects,
            restoredLoweredByHeld:false,
            consumeHeldItem:false,
          },
        };
      }
      const targetEffects:TraitEffects=nextStatEffects[target.key]??(nextStatEffects[target.key]={});
      const applied=applyTrait(targetEffects,'str',-2,true,bypass?[]:victimSlugs);
      // Mirror pokelar_item_restore_lowered (e.g. White Herb / Erbachiara)
      let restoredLoweredByHeld=false;
      let consumeHeldItem=false;
      if(heldBonus(victimCard,'restoreLoweredTraits')>0){
        for(const [stat,dirs] of Object.entries(targetEffects)){
          if(typeof dirs.down==='number'&&dirs.down!==0){
            delete targetEffects[stat].down;
            restoredLoweredByHeld=true;
          }
        }
        consumeHeldItem=restoredLoweredByHeld;
      }
      return {
        status:'applied',
        environment:envId,
        effect,
        opportunity:rolledFaces,
        kind:'stat',
        statChange:{
          targetKey:target.key,
          stat:'str',
          delta:-2,
          applied,
          nextStatEffects,
          nextCombatEffects,
          restoredLoweredByHeld,
          consumeHeldItem,
        },
      };
    }

    // attraction branch
    if(source.key===target.key){
      return {status:'noop',reason:'Un Pokémon non può innamorarsi di se stesso.'};
    }
    const blockedByForce=!bypass&&!victimCard._battleIgnoreForceFields&&hasPreventNewConditionsForceField(state,target);
    const blockedByImmune=
      !bypass&&
      (battleConditionImmune({types:victimCard.types??undefined,species:victimCard.species??undefined,abilities:victimSlugs},'attraction',weather,true)||
        conditionBlockedByField('attraction',weather,terrainKey));
    const blockedByAlly=!bypass&&isAllyStatusBlocked(state,source,target,'attraction');
    if(blockedByForce||blockedByImmune||blockedByAlly){
      return {status:'noop',reason:'Attrazione bloccata da immunità o protezione.'};
    }
    const beforeStatus=typeof victimCard.statusCondition==='string'?victimCard.statusCondition:'Sano';
    const parts=battleStatusParts(beforeStatus);
    const nextKnown=[...new Set([...parts.known,'attraction'])];
    const afterStatus=battleStatusLabel(nextKnown,beforeStatus);
    const nextConditions=cloneConditions(state.conditions);
    const existing=nextConditions[target.key]?.attraction??{};
    nextConditions[target.key]={
      ...(nextConditions[target.key]??{}),
      attraction:{...existing,sourceKey:source.key,origin:rules.name_it??'Forzasegreta',applier:source.key,bypassedImmunity:bypass},
    };
    return {
      status:'applied',
      environment:envId,
      effect,
      opportunity:rolledFaces,
      kind:'attraction',
      conditionChange:{
        targetKey:target.key,
        conditionKind:'attraction',
        conditionLabel:BATTLE_CONDITIONS.attraction.label,
        beforeStatus,
        afterStatus,
        params:{loved:source.key,sourceKey:source.key},
        nextConditions,
        nextFlinchRound:{...(state.flinchRound??{})},
        nextCombatEffects:cloneCombatEffects(state.combatEffects),
        corroded:false,
        bypassedImmunity:bypass,
        triggerSynchronize:victimSlugs.includes('synchronize')||victimSlugs.includes('sincronismo'),
      },
    };
  }

  // Condition branch mirroring pokelar_battle_extra_status with base dice = 3
  const propsSlug=statusSlug(String(rules.properties_text??''));
  if(!bypass&&propsSlug.includes('polvere')&&hasType(victimCard,'grass')){
    return {status:'noop',reason:'Mossa polvere bloccata da tipo Erba.'};
  }

  const baseKind=statusKeyFromLabel(effect);
  if(!baseKind||!Object.hasOwn(BATTLE_CONDITIONS,baseKind)){
    return {status:'error',reason:`Condizione non riconosciuta per Forzasegreta: ${effect}`};
  }

  const corroded=(baseKind==='poison'||baseKind==='toxic')&&(attackerSlugs.includes('corrosion')||attackerSlugs.includes('corrosione'));
  const ignoreImmune=bypass||Boolean(victimCard.ignoreStatusImmunity)||corroded;
  const immuneCheck=ignoreImmune
    ?false
    :battleConditionImmune({types:victimCard.types??undefined,species:victimCard.species??undefined,abilities:victimSlugs},baseKind,weather,true);

  const blockedUproar=baseKind==='sleep'&&state.closeoutField?.uproar===state.round;
  const blockedField=!bypass&&(
    conditionBlockedByField(baseKind,weather,terrainKey)||
    (baseKind==='freeze'&&weather==='sole-cocente')||
    ((baseKind==='majorBurn'||baseKind==='severeBurn')&&weather==='pioggia')
  );
  const blockedForce=!bypass&&!victimCard._battleIgnoreForceFields&&hasPreventNewConditionsForceField(state,target);
  const blockedAlly=!bypass&&isAllyStatusBlocked(state,source,target,baseKind);
  const blockedHeld=heldBlocksAdded(victimCard,rules);

  if((!ignoreImmune&&immuneCheck)||blockedUproar||blockedField||blockedForce||blockedAlly||blockedHeld){
    return {status:'noop',reason:'Condizione bloccata da immunità, meteo, terreno o protezione.'};
  }

  let dice=3;
  if(baseKind==='freeze'&&(weather==='neve'||weather==='bufera'||weather==='grandine')){
    dice+=1;
  }
  const pool=opportunityPoolSize({
    baseDice:dice,
    source:userCard,
    target:victimCard,
    enemy,
    isMove:true,
  });
  const faces=opts.faces??(opts.roller?opts.roller(pool,enemy):undefined);
  if(pool>0&&faces===undefined){
    return {status:'pending_roll',pool,enemy,effect};
  }
  const rolledFaces=faces??[];
  if(dice>0&&!rolledFaces.includes(6)){
    return {status:'no_proc',effect,opportunity:rolledFaces};
  }

  const beforeStatus=typeof victimCard.statusCondition==='string'?victimCard.statusCondition:'Sano';
  const parts=battleStatusParts(beforeStatus);
  const existingKinds=[...parts.known];
  const esc=escalateCondition(existingKinds,baseKind);
  const finalKind=esc.final;

  // Escalating to an already-present grade or blocked burn grade in rain -> no-op
  const alreadySame=existingKinds.includes(finalKind)&&esc.remove.length>0;
  if(alreadySame||((finalKind==='majorBurn'||finalKind==='severeBurn')&&weather==='pioggia'&&!bypass)){
    return {status:'no_proc',effect,opportunity:rolledFaces};
  }

  const nextFlinchRound={...(state.flinchRound??{})};
  const nextCombatEffects=cloneCombatEffects(state.combatEffects);
  if(finalKind==='flinch'){
    if(nextFlinchRound[target.key]===state.round){
      return {status:'no_proc',effect,opportunity:rolledFaces};
    }
    nextFlinchRound[target.key]=state.round;
    if(victimSlugs.includes('steadfast')||victimSlugs.includes('cuordeciso')){
      const prev=nextCombatEffects[target.key]??{};
      const prevStats=(prev.abilityStats as Record<string,unknown>|undefined)??{};
      nextCombatEffects[target.key]={...prev,abilityStats:{...prevStats,steadfast:{dex:1}}};
    }
  }

  const removeSet=new Set(esc.remove);
  const nextKnown=[...existingKinds.filter((k)=>!removeSet.has(k)&&k!==finalKind),finalKind];
  const afterStatus=battleStatusLabel(nextKnown,beforeStatus);
  if(afterStatus.length>255){
    return {
      status:'error',
      reason:'Troppe condizioni per la scheda. Aggiornale nei controlli del combattente.',
    };
  }

  const nextConditions=cloneConditions(state.conditions);
  nextConditions[target.key]={
    ...(nextConditions[target.key]??{}),
    [finalKind]:{
      ...(nextConditions[target.key]?.[finalKind]??{}),
      origin:rules.name_it??'Forzasegreta',
      corroded,
      bypassedImmunity:bypass,
    },
  };

  return {
    status:'applied',
    environment:envId,
    effect,
    opportunity:rolledFaces,
    kind:'condition',
    conditionChange:{
      targetKey:target.key,
      conditionKind:finalKind,
      conditionLabel:BATTLE_CONDITIONS[finalKind].label,
      beforeStatus,
      afterStatus,
      nextConditions,
      nextFlinchRound,
      nextCombatEffects,
      corroded,
      bypassedImmunity:bypass,
      triggerSynchronize:victimSlugs.includes('synchronize')||victimSlugs.includes('sincronismo'),
    },
  };
}
