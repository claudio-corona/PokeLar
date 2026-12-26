import {parseReactionRule} from './battle-rules.ts';
import {hasMoveProperty} from './battle-held-passives.ts';
import {battleMechanics,battlePiercesLayer,type ProtectionMoveRules} from './battle-protection.ts';

/**
 * Pure TypeScript port of field-rule query helpers, weather name mapping,
 * confirmation prompts, and profile-shield evaluation from:
 * - public/api/battle_field_profiles.php
 *
 * No D1, R2, network, filesystem or RNG access. Never mutates inputs.
 */

export type FieldEffectRecord={
  team?:string|null;
  protectedKey?:string|null;
  fieldRule?:{effect?:string;terrain?:string;[key:string]:unknown}|null;
  [key:string]:unknown;
};

export type ProfileShieldRule={
  reduction?:number;
  damageRequiresPriority?:boolean;
  negateAdded?:boolean;
  addedRequiresReaction?:boolean;
};

export type ProfileShieldRecord={
  round?:number|null;
  contactId?:string|null;
  rule?:ProfileShieldRule|null;
};

export type FieldProfileState={
  round?:number|null;
  terrainSuppressed?:boolean;
  effects?:Readonly<Record<string,FieldEffectRecord>>;
  combatEffects?:Readonly<Record<string,{profileShield?:ProfileShieldRecord|null}>>;
};

export type FieldProfileMember={
  key:string;
  team:string;
};

export type FieldProfileShieldResult={
  reduction:number;
  negate:boolean;
  contactId?:string;
};

const WEATHER_SLUGS:Readonly<Record<string,string>>={
  sun:'sole-cocente',
  rain:'pioggia',
  sandstorm:'tempesta-di-sabbia',
  hail:'grandine',
  snow:'neve'
};

const WEATHER_NAMES:Readonly<Record<string,string>>={
  sun:'Sole Cocente',
  rain:'Pioggia',
  sandstorm:'Tempesta di Sabbia',
  hail:'Grandine',
  snow:'Neve'
};

/** Mirror of pokelar_battle_field_weather. */
export function fieldWeatherSlug(weather:string):string{
  return Object.hasOwn(WEATHER_SLUGS,weather)?WEATHER_SLUGS[weather]:weather;
}

/** Mirror of pokelar_battle_field_weather_name. */
export function fieldWeatherName(weather:string):string{
  return Object.hasOwn(WEATHER_NAMES,weather)?WEATHER_NAMES[weather]:weather;
}

/** Mirror of pokelar_battle_field_records (returns fresh copies). */
export function fieldRecords(
  state:Pick<FieldProfileState,'terrainSuppressed'|'effects'>,
  effect:string|null=null,
  member:FieldProfileMember|null=null
):FieldEffectRecord[]{
  if(state.terrainSuppressed)return [];
  const out:FieldEffectRecord[]=[];
  for(const record of Object.values(state.effects??{})){
    if(!record?.fieldRule)continue;
    if(effect!==null&&(record.fieldRule.effect??'')!==effect)continue;
    if(member!==null){
      const recordTeam=record.team??'';
      if(recordTeam!==''&&recordTeam!==member.team)continue;
      if(record.protectedKey&&record.protectedKey!==member.key)continue;
    }
    out.push({...record,fieldRule:{...record.fieldRule}});
  }
  return out;
}

/** Mirror of pokelar_battle_field_has. */
export function fieldHas(
  state:Pick<FieldProfileState,'terrainSuppressed'|'effects'>,
  effect:string,
  member:FieldProfileMember|null=null
):boolean{
  return fieldRecords(state,effect,member).length>0;
}

/** Mirror of pokelar_battle_field_choices. */
export function fieldChoices(rules:ProtectionMoveRules|null|undefined):Record<string,string>{
  const choices:Record<string,string>={};
  for(const rule of battleMechanics(rules)){
    if(Object.hasOwn(rule,'requiresEnvironment')&&rule.requiresEnvironment!==undefined){
      choices.environment='L’ambiente permette questo meteo';
    }
    if(rule.effect==='terrain'&&rule.terrain==='grass'){
      choices.healing='Attiva la cura del lato · 1 Volontà';
    }
    if(rule.kind==='leechSeed'){
      choices.seed='Attiva Parassiseme · 1 Volontà';
    }
    if(rule.kind==='substituteDecoy'){
      choices.replaceDecoy='Autorizza sostituzione esca o costo che causa KO';
    }
    if(rule.kind==='fieldRemove'&&rule.scope==='userAndUserSide'){
      choices.removeGlobalTerrain='Conferma rimozione del terreno globale';
    }
    if(rule.kind==='initiativePlacement'){
      choices.placementOverridesRoom='Conferma precedenza rispetto a Distortozona';
    }
  }
  return choices;
}

/** Mirror of pokelar_battle_profile_shield. */
export function evaluateProfileShield(
  state:Pick<FieldProfileState,'round'|'terrainSuppressed'|'combatEffects'>,
  key:string,
  rules:ProtectionMoveRules
):FieldProfileShieldResult{
  if(state.terrainSuppressed||battlePiercesLayer(rules,'shield')||
    rules.slug==='feint'||rules.slug==='sonic-boom'){
    return {reduction:0,negate:false};
  }
  const record=state.combatEffects&&Object.hasOwn(state.combatEffects,key)
    ?state.combatEffects[key]?.profileShield
    :undefined;
  if(!record||record.round!==state.round||!record.rule){
    return {reduction:0,negate:false};
  }
  const rule=record.rule;
  const priority=hasMoveProperty(rules,'precedenza','priority');
  const reduction=rule.damageRequiresPriority&&!priority
    ?0
    :(typeof rule.reduction==='number'?rule.reduction:0);
  const negate=Boolean(rule.negateAdded)&&(!rule.addedRequiresReaction||parseReactionRule(rules.reaction)!==null);
  return {
    reduction,
    negate,
    ...(typeof record.contactId==='string'?{contactId:record.contactId}:{})
  };
}
