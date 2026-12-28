/**
 * Pure TypeScript port of the remaining stateful planners in
 * public/api/battle_move_extensions.php:
 * - pokelar_battle_extension_card (lines 62-67)
 * - pokelar_battle_extension_profile_target (lines 81-85)
 * - pokelar_battle_extension_apply (lines 116-172)
 *
 * Reuses addBattleType / matchesExtensionTarget (battle-move-extensions.ts),
 * listMoveMechanics (battle-move-mechanics.ts), planV6Cure (battle-v6-healing.ts),
 * battleStatusParts / battleStatusLabel (battle-status.ts), and typeKey
 * (battle-rules.ts).
 *
 * Zero D1/PDO/R2/network/filesystem/RNG/clock access. Never mutates inputs.
 */

import {
  addBattleType,
  matchesExtensionTarget,
  type ExtensionCard,
  type ExtensionState,
} from './battle-move-extensions.ts';
import {listMoveMechanics,type MoveMechanicsRules} from './battle-move-mechanics.ts';
import type {ProtectionMoveRules} from './battle-protection.ts';
import {planV6Cure,type V6CureResult} from './battle-v6-healing.ts';
import {battleStatusLabel,battleStatusParts} from './battle-status.ts';
import {typeKey} from './battle-rules.ts';

export type ExtensionApplyCard=ExtensionCard&{
  hpCurrent?:number;
  statusCondition?:string|null;
};

export type ExtensionApplyMember={
  key:string;
  name?:string;
  team:string;
  pokemonId?:number|null;
};

export type ExtensionApplyState=ExtensionState&{
  moveTypeChanges?:Readonly<Record<string,{replace?:string;add?:string}>>;
  moveSoundLocks?:Readonly<Record<string,boolean>>;
  combatEffects?:Readonly<Record<string,{
    highCriticalScene?:boolean;
    closePhysicalDice?:boolean;
    [key:string]:unknown;
  }>>;
  effects?:Readonly<Record<string,Record<string,unknown>>>;
};

/** Pure mirror of pokelar_battle_extension_card (battle_move_extensions.php:62-67). */
export function resolveExtensionCard<T extends ExtensionApplyCard>(
  state:ExtensionApplyState,
  card:T|null|undefined,
  combatTypeOverride?:string|null
):T|null{
  if(!card)return null;
  const overlaid:T=combatTypeOverride!==undefined&&combatTypeOverride!==null
    ?{...card,types:combatTypeOverride}
    :{...card};
  return addBattleType(state,overlaid);
}

/** Pure mirror of pokelar_battle_extension_profile_target (battle_move_extensions.php:81-85). */
export function matchesExtensionProfileTarget(
  rules:ProtectionMoveRules,
  card:ExtensionCard
):boolean{
  return matchesExtensionTarget(rules,card);
}

function hasCardType(types:string|null|undefined,wanted:string):boolean{
  const key=typeKey(wanted);
  if(!key)return false;
  return String(types??'')
    .split(/[\s/,;|]+/u)
    .map((t)=>typeKey(t))
    .includes(key);
}

export type ExtensionApplyResult={
  messages:string[];
  sourceCure:V6CureResult|null;
  sourceSelfDamage:number;
  targetRemovedCondition:{beforeStatus:string;afterStatus:string;condition:string}|null;
  nextMoveSoundLocks:Record<string,boolean>;
  nextMoveTypeChanges:Record<string,{replace?:string;add?:string}>;
  nextCombatEffects:Record<string,{highCriticalScene?:boolean;closePhysicalDice?:boolean;[key:string]:unknown}>;
  nextEffects:Record<string,Record<string,unknown>>;
};

/** Pure mirror of pokelar_battle_extension_apply (battle_move_extensions.php:116-172). */
export function planExtensionApply(opts:{
  state:ExtensionApplyState;
  rules:MoveMechanicsRules&{slug?:string;name_it?:string};
  source:ExtensionApplyMember;
  target:ExtensionApplyMember;
  sourceCard?:ExtensionApplyCard|null;
  targetCard?:ExtensionApplyCard|null;
}):ExtensionApplyResult{
  const {state,rules,source,target,sourceCard,targetCard}=opts;
  const nextMoveSoundLocks={...(state.moveSoundLocks??{})};
  const nextMoveTypeChanges:Record<string,{replace?:string;add?:string}>={};
  for(const [k,v] of Object.entries(state.moveTypeChanges??{})){
    nextMoveTypeChanges[k]={...v};
  }
  const nextCombatEffects:ExtensionApplyResult['nextCombatEffects']={};
  for(const [k,v] of Object.entries(state.combatEffects??{})){
    nextCombatEffects[k]={...v};
  }
  const nextEffects:Record<string,Record<string,unknown>>={};
  for(const [k,v] of Object.entries(state.effects??{})){
    nextEffects[k]={...v};
  }

  const messages:string[]=[];
  let sourceCure:V6CureResult|null=null;
  let sourceSelfDamage=0;
  let targetRemovedCondition:ExtensionApplyResult['targetRemovedCondition']=null;

  for(const rule of listMoveMechanics(rules)){
    switch(rule.kind){
      case 'clearAilments': {
        const res=planV6Cure({member:source,statusCondition:sourceCard?.statusCondition});
        sourceCure=res;
        if(res.removed>0)messages.push('Problemi di stato rimossi');
        break;
      }
      case 'moveSelfDamage': {
        const amount=typeof rule.amount==='number'?Math.max(0,Math.trunc(rule.amount)):0;
        sourceSelfDamage+=amount;
        messages.push(`L’utilizzatore subisce ${amount} danni`);
        break;
      }
      case 'sceneMoveBoost': {
        const effect=String(rule.effect??'');
        if(effect==='soundLock'){
          if((targetCard?.hpCurrent??0)<=0||target.pokemonId==null)break;
          nextMoveSoundLocks[String(target.pokemonId)]=true;
          messages.push('Mosse sonore inibite per la scena');
        }else if(effect==='highCritical'||effect==='closePhysicalDice'){
          const prev=nextCombatEffects[target.key]??{};
          nextCombatEffects[target.key]={
            ...prev,
            [effect==='highCritical'?'highCriticalScene':'closePhysicalDice']:true,
          };
          messages.push(
            effect==='highCritical'
              ?'Critico facilitato per la scena'
              :'+1 dado alle mosse fisiche da vicino'
          );
        }
        break;
      }
      case 'cureTargetOnHit': {
        const cond=typeof rule.condition==='string'?rule.condition:'';
        if(!cond||!targetCard)break;
        const beforeStatus=typeof targetCard.statusCondition==='string'?targetCard.statusCondition:'Sano';
        const parts=battleStatusParts(beforeStatus);
        if(parts.known.has(cond)){
          const remaining=[...parts.known].filter((k)=>k!==cond);
          const afterStatus=battleStatusLabel(remaining,beforeStatus);
          targetRemovedCondition={beforeStatus,afterStatus,condition:cond};
          messages.push('Condizione rimossa dopo il colpo');
        }
        break;
      }
      case 'sceneType': {
        if(target.pokemonId==null)break;
        const id=String(target.pokemonId);
        const type=typeof rule.type==='string'?rule.type:'';
        if(rule.mode==='replace'){
          nextMoveTypeChanges[id]={replace:type};
        }else{
          const effective=resolveExtensionCard({...state,moveTypeChanges:nextMoveTypeChanges},targetCard);
          if(effective&&hasCardType(effective.types,type))break;
          nextMoveTypeChanges[id]={...(nextMoveTypeChanges[id]??{}),add:type};
        }
        messages.push('Tipo modificato per la scena');
        break;
      }
      case 'sceneBlock': {
        const recipients=Array.isArray(rule.recipients)?rule.recipients:[];
        for(const recipient of recipients){
          const member=recipient==='user'?source:target;
          const card=recipient==='user'?sourceCard:targetCard;
          if((card?.hpCurrent??0)<=0)continue;
          const id=`scene-block:${rules.slug??''}:${member.key}`;
          if(!nextEffects[id]){
            nextEffects[id]={
              key:id,
              kind:'Blocco',
              name:rules.name_it??rules.slug??'Blocco',
              team:member.team,
              rounds:null,
              secret:false,
              protectedKey:member.key,
              linkedTarget:member.key,
              timingBlock:true,
            };
          }
          messages.push(`Blocco · ${member.name??member.key}`);
        }
        break;
      }
    }
  }

  return {
    messages,
    sourceCure,
    sourceSelfDamage,
    targetRemovedCondition,
    nextMoveSoundLocks,
    nextMoveTypeChanges,
    nextCombatEffects,
    nextEffects,
  };
}
