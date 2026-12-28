/**
 * Pure TypeScript port of the remaining stateful planners in
 * public/api/battle_catalog_moves.php:
 * - pokelar_battle_catalog_apply (lines 113-137)
 * - pokelar_battle_catalog_start_round (lines 139-163)
 * - pokelar_battle_catalog_shield_contact (lines 165-198)
 *
 * Reuses piercesBattleProtection (battle-catalog-moves.ts),
 * listMoveMechanics (battle-move-mechanics.ts), isSupportMove
 * (battle-held-passives.ts), battleIsClosePhysical (battle-protection.ts),
 * V6_AILMENTS / planV6Cure (battle-v6-healing.ts), BATTLE_CONDITIONS
 * (battle-rules.ts), and abilitySlugs (battle-held.ts).
 *
 * Zero D1/PDO/R2/network/filesystem/RNG/clock access. Never mutates inputs.
 */

import {piercesBattleProtection} from './battle-catalog-moves.ts';
import {listMoveMechanics,type MoveMechanicsRules} from './battle-move-mechanics.ts';
import {isSupportMove} from './battle-held-passives.ts';
import {battleIsClosePhysical,type ProtectionActor} from './battle-protection.ts';
import {V6_AILMENTS,planV6Cure,type V6CureResult} from './battle-v6-healing.ts';
import {BATTLE_CONDITIONS} from './battle-rules.ts';
import {abilitySlugs} from './battle-held.ts';

export type CatalogDelayedConditionRecord={
  due:number;
  source:string;
  pokemonId:number|null;
  move:Record<string,unknown>;
  name:string;
};

export type CatalogShieldContactSpec={
  condition?:string;
  stat?:'str'|'dex'|'defense';
  dice?:number;
};

export type CatalogProfileShield={
  round?:number;
  name?:string;
  move?:Record<string,unknown>;
  contact?:CatalogShieldContactSpec;
};

export type CatalogEffectsState={
  round:number;
  terrainSuppressed?:boolean;
  participants:Readonly<Record<string,{key:string;pokemonId?:number|null;active?:boolean}>>;
  catalogDelayedConditions?:Readonly<Record<string,CatalogDelayedConditionRecord>>;
  combatEffects?:Readonly<Record<string,{profileShield?:CatalogProfileShield;[key:string]:unknown}>>;
};

export type CatalogApplyResult={
  notes:string[];
  nextCatalogDelayedConditions:Record<string,CatalogDelayedConditionRecord>;
  sacrificeUserKey:string|null;
  cure:V6CureResult|null;
};

/** Pure mirror of pokelar_battle_catalog_apply (battle_catalog_moves.php:113-137). */
export function planCatalogApply(opts:{
  state:CatalogEffectsState;
  pending:{key:string;move:Record<string,unknown>};
  rules:MoveMechanicsRules&{name_it?:string};
  source:{key:string;pokemonId?:number|null};
  sourceHpCurrent:number;
  target:{key:string;pokemonId?:number|null};
  targetStatusCondition?:string|null;
}):CatalogApplyResult{
  const {state,pending,rules,source,sourceHpCurrent,target}=opts;
  const nextCatalogDelayedConditions:Record<string,CatalogDelayedConditionRecord>={};
  for(const [k,v] of Object.entries(state.catalogDelayedConditions??{})){
    nextCatalogDelayedConditions[k]={...v,move:{...v.move}};
  }
  const notes:string[]=[];
  let sacrificeUserKey:string|null=null;
  let cure:V6CureResult|null=null;

  if(listMoveMechanics(rules,'delayedCondition').length>0){
    if(!nextCatalogDelayedConditions[target.key]){
      nextCatalogDelayedConditions[target.key]={
        due:state.round+1,
        source:source.key,
        pokemonId:target.pokemonId??null,
        move:{...pending.move},
        name:rules.name_it??'Sbadiglio',
      };
    }
    notes.push('Sbadiglio · sonno all’inizio del prossimo round se il bersaglio resta in campo');
  }

  if(listMoveMechanics(rules,'sacrificeUser').length>0){
    const casterKey=state.participants[pending.key]?.key??source.key;
    if(sourceHpCurrent>0)sacrificeUserKey=casterKey;
    notes.push('L’utilizzatore va KO');
  }

  const heal=listMoveMechanics(rules,'healTeamConditions')[0];
  if(heal){
    const scope=String(heal.scope??'all');
    const excluded=scope==='exceptSleep'?new Set(['sleep']):new Set<string>();
    const allowed=V6_AILMENTS.filter((k)=>!excluded.has(k));
    const singleCured:string[]=[];
    let status=opts.targetStatusCondition??'Sano';
    for(const kind of allowed){
      const res=planV6Cure({member:target,statusCondition:status,selected:kind});
      if(res.removed>0){
        status=res.afterStatus;
        singleCured.push(...res.removedKinds);
      }
    }
    cure={
      participantKey:target.key,
      removed:singleCured.length,
      removedKinds:singleCured,
      beforeStatus:opts.targetStatusCondition??'Sano',
      afterStatus:status,
    };
    notes.push('Problemi di stato curati');
  }

  return {notes,nextCatalogDelayedConditions,sacrificeUserKey,cure};
}

export type CatalogDelayedTrigger={
  name:string;
  key:string;
  sourceKey:string;
  move:Record<string,unknown>;
  condition:'Sonno';
  chanceDice:0;
};

/** Pure mirror of pokelar_battle_catalog_start_round (battle_catalog_moves.php:139-163). */
export function planCatalogStartRound(opts:{
  state:CatalogEffectsState;
}):{
  triggers:CatalogDelayedTrigger[];
  nextCatalogDelayedConditions:Record<string,CatalogDelayedConditionRecord>;
}{
  const {state}=opts;
  const nextCatalogDelayedConditions:Record<string,CatalogDelayedConditionRecord>={};
  const triggers:CatalogDelayedTrigger[]=[];

  for(const [key,effect] of Object.entries(state.catalogDelayedConditions??{})){
    if(effect.due>state.round){
      nextCatalogDelayedConditions[key]={...effect,move:{...effect.move}};
      continue;
    }
    const target=state.participants[key];
    if(!target?.active||target.pokemonId!==effect.pokemonId)continue;
    triggers.push({
      name:effect.name,
      key,
      sourceKey:effect.source,
      move:{...effect.move},
      condition:'Sonno',
      chanceDice:0,
    });
  }

  return {triggers,nextCatalogDelayedConditions};
}

export type CatalogShieldContactResult=
  |{status:'noop';nextCombatEffects:Record<string,Record<string,unknown>>}
  |{status:'consumed_no_contact';nextCombatEffects:Record<string,Record<string,unknown>>}
  |{status:'pending_roll';dice:number;formula:string;nextCombatEffects:Record<string,Record<string,unknown>>}
  |{
    status:'condition';
    conditionKind:string;
    conditionLabel:string;
    chanceDice:0;
    counterMove:Record<string,unknown>;
    nextCombatEffects:Record<string,Record<string,unknown>>;
  }
  |{
    status:'stat';
    stat:'str'|'dex'|'defense';
    label:string;
    delta:-2;
    counterMove:Record<string,unknown>;
    nextCombatEffects:Record<string,Record<string,unknown>>;
  }
  |{
    status:'damage';
    dice:number;
    successes:number;
    damage:number;
    roll:number|readonly number[]|{successes?:number;faces?:readonly number[]};
    nextCombatEffects:Record<string,Record<string,unknown>>;
  };

const STAT_LABELS:Readonly<Record<'str'|'dex'|'defense',string>>={
  str:'Forza',
  dex:'Destrezza',
  defense:'Difesa',
};

function resolveSuccesses(roll:number|readonly number[]|{successes?:number;faces?:readonly number[]}):number{
  if(typeof roll==='number')return Math.max(0,Math.trunc(roll));
  if(Array.isArray(roll))return roll.filter((f)=>typeof f==='number'&&f>=4).length;
  const obj=roll as {successes?:number;faces?:readonly number[]};
  if(typeof obj.successes==='number')return Math.max(0,Math.trunc(obj.successes));
  if(Array.isArray(obj.faces))return obj.faces.filter((f)=>typeof f==='number'&&f>=4).length;
  return 0;
}

/** Pure mirror of pokelar_battle_catalog_shield_contact (battle_catalog_moves.php:165-198). */
export function planCatalogShieldContact(opts:{
  state:Pick<CatalogEffectsState,'round'|'terrainSuppressed'|'combatEffects'>;
  targetKey:string;
  move:Record<string,unknown>;
  rules:MoveMechanicsRules&{slug?:string;properties_text?:string};
  attacker:ProtectionActor&{abilities?:readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[]};
  roll?:number|readonly number[]|{successes?:number;faces?:readonly number[]};
  roller?:(dice:number)=>number|readonly number[]|{successes?:number;faces?:readonly number[]};
}):CatalogShieldContactResult{
  const {state,targetKey,move,rules,attacker}=opts;
  const nextCombatEffects:Record<string,Record<string,unknown>>={};
  for(const [k,v] of Object.entries(state.combatEffects??{})){
    nextCombatEffects[k]={...v};
  }
  const shield=nextCombatEffects[targetKey]?.profileShield as CatalogProfileShield|undefined;
  const contact=shield?.contact;
  if(
    !contact||
    shield?.round!==state.round||
    state.terrainSuppressed||
    isSupportMove(move)||
    piercesBattleProtection(rules,'shield')||
    rules.slug==='feint'||
    rules.slug==='sonic-boom'
  ){
    return {status:'noop',nextCombatEffects};
  }

  delete nextCombatEffects[targetKey].profileShield;

  if(!battleIsClosePhysical(move,rules,attacker)){
    return {status:'consumed_no_contact',nextCombatEffects};
  }

  const counterMove={...(shield.move??{})};
  if(contact.condition){
    const spec=BATTLE_CONDITIONS[contact.condition];
    return {
      status:'condition',
      conditionKind:contact.condition,
      conditionLabel:spec?.label??contact.condition,
      chanceDice:0,
      counterMove,
      nextCombatEffects,
    };
  }
  if(contact.stat){
    return {
      status:'stat',
      stat:contact.stat,
      label:STAT_LABELS[contact.stat],
      delta:-2,
      counterMove,
      nextCombatEffects,
    };
  }
  const attackerSlugs=abilitySlugs(attacker.abilities);
  if(attackerSlugs.includes('magic-guard')||attackerSlugs.includes('magicscudo')){
    return {status:'consumed_no_contact',nextCombatEffects};
  }
  const dice=Math.max(0,contact.dice??0);
  const roll=opts.roll??(opts.roller?opts.roller(dice):undefined);
  if(roll===undefined){
    return {status:'pending_roll',dice,formula:shield.name??'Scudo',nextCombatEffects};
  }
  const successes=resolveSuccesses(roll);
  return {
    status:'damage',
    dice,
    successes,
    damage:successes,
    roll,
    nextCombatEffects,
  };
}
