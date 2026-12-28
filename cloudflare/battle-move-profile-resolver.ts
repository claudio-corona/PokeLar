/**
 * Pure TypeScript port of runtime profile resolution & contract validation from
 * public/api/battle_move_profiles.php:
 * - pokelar_battle_validate_timing_rule (lines 177-188)
 * - pokelar_battle_validate_field_rule (lines 190-200)
 * - pokelar_battle_resolve_profile (lines 376-434)
 * - pokelar_battle_status_followup (lines 436-450)
 *
 * Reuses BATTLE_CONDITIONS, statusKeyFromLabel (battle-rules.ts),
 * contractEquals (battle-move-mechanics.ts), matchesExtensionProfileTarget
 * (battle-move-extension-apply.ts), battleMechanics (battle-protection.ts),
 * applyHeldAddedGroups / heldChanceDice (battle-held-passives.ts), and
 * abilitySlugs (battle-held.ts).
 *
 * Zero D1/PDO/R2/network/filesystem/RNG/clock access. Never mutates inputs.
 */

import {BATTLE_CONDITIONS,statusKeyFromLabel} from './battle-rules.ts';
import {contractEquals} from './battle-move-mechanics.ts';
import {matchesExtensionProfileTarget} from './battle-move-extension-apply.ts';
import {battleMechanics,type ProtectionMoveRules} from './battle-protection.ts';
import {
  applyHeldAddedGroups,
  heldChanceDice,
  type AddedGroupV1,
  type HeldEffect,
  type HeldMoveRef,
} from './battle-held-passives.ts';
import {abilitySlugs} from './battle-held.ts';

const STAT_LABELS:Readonly<Record<string,string>>={
  str:'Forza',
  dex:'Destrezza',
  vit:'Vitalità',
  spe:'Speciale',
  ins:'Intuito',
  defense:'Difesa',
  specialDefense:'Difesa speciale',
  accuracyDice:'Dadi precisione',
  accuracySuccesses:'Successi precisione',
};

function normalizeContractValue(value:unknown):unknown{
  if(Array.isArray(value))return value.map(normalizeContractValue);
  if(value&&typeof value==='object'){
    const sorted:Record<string,unknown>={};
    for(const key of Object.keys(value as Record<string,unknown>).sort()){
      sorted[key]=normalizeContractValue((value as Record<string,unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

/** Pure mirror of pokelar_battle_validate_timing_rule (lines 177-188). */
export function validateTimingRule(
  rule:unknown,
  contracts:readonly unknown[]
):{ok:true}|{ok:false;reason:string}{
  const norm=normalizeContractValue(rule);
  if(contracts.some((c)=>contractEquals(normalizeContractValue(c),norm))){
    return {ok:true};
  }
  return {ok:false,reason:'Contratto temporale non supportato o incompleto.'};
}

/** Pure mirror of pokelar_battle_validate_field_rule (lines 190-200). */
export function validateFieldRule(
  rule:unknown,
  contracts:readonly unknown[]
):{ok:true}|{ok:false;reason:string}{
  const norm=normalizeContractValue(rule);
  if(contracts.some((c)=>contractEquals(normalizeContractValue(c),norm))){
    return {ok:true};
  }
  return {ok:false,reason:'Contratto di campo non supportato.'};
}

export type ProfileMember={
  key:string;
  team:string;
  pokemonId?:number|null;
};

export type ProfileCard={
  types?:string;
  abilities?:readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[];
  _heldEffects?:readonly HeldEffect[];
};

export type ProfileEffectStep=
  |{kind:'condition';condition:string;label:string;chanceDice:number;opportunity:number[]}
  |{kind:'stat';stat:string;label:string;amount:number;self:boolean;chanceDice:number;stackLimit:number|null;opportunity:number[]};

export type ProfileJournalEntry={
  group:string;
  recipient:string;
  opportunity:number[];
  effects:ProfileEffectStep[];
  followups:string[];
};

/** Pure mirror of pokelar_battle_status_followup (battle_move_profiles.php:436-450). */
export function planStatusFollowup(opts:{
  sourceAbilities:ProfileCard['abilities'];
  victimAbilities:ProfileCard['abilities'];
  applied:boolean;
  conditionLabel:string;
  sourceTeam:string;
  victimTeam:string;
}):{
  poisonPuppeteerConfusion:boolean;
  synchronizePropagate:boolean;
  messages:string[];
}{
  const messages:string[]=[];
  if(!opts.applied){
    return {poisonPuppeteerConfusion:false,synchronizePropagate:false,messages};
  }
  const kind=statusKeyFromLabel(opts.conditionLabel);
  const srcSlugs=abilitySlugs(opts.sourceAbilities);
  const vicSlugs=abilitySlugs(opts.victimAbilities);
  const poisonPuppeteerConfusion=(kind==='poison'||kind==='toxic')&&
    (srcSlugs.includes('poison-puppeteer')||srcSlugs.includes('malia-tossica'));
  if(poisonPuppeteerConfusion){
    messages.push('Malia Tossica');
  }
  const synchronizePropagate=opts.sourceTeam!==opts.victimTeam&&
    (vicSlugs.includes('synchronize')||vicSlugs.includes('sincronismo'));
  if(synchronizePropagate){
    messages.push('Sincronismo · stato propagato all’attaccante');
  }
  return {poisonPuppeteerConfusion,synchronizePropagate,messages};
}

/** Pure mirror of pokelar_battle_resolve_profile (battle_move_profiles.php:376-434). */
export function planResolveProfile(opts:{
  rules:ProtectionMoveRules&{addedProfile?:{groups?:readonly AddedGroupV1[]}};
  move:HeldMoveRef;
  source:ProfileMember;
  target:ProfileMember;
  sourceCard:ProfileCard;
  targetCard:ProfileCard;
  profileResolved?:Readonly<Record<string,boolean>>;
  roller?:(dice:number,enemy:boolean)=>number[];
}):{
  journal:ProfileJournalEntry[];
  nextProfileResolved:Record<string,boolean>;
}{
  const {rules,move,source,target,sourceCard,targetCard}=opts;
  const nextProfileResolved:Record<string,boolean>={...(opts.profileResolved??{})};
  if(battleMechanics(rules,'recipientTypes').length>0){
    if(!matchesExtensionProfileTarget(rules,{types:targetCard.types??''})){
      return {journal:[],nextProfileResolved};
    }
  }
  const stackMech=battleMechanics(rules,'stackStat')[0];
  const stackLimit=typeof stackMech?.limit==='number'?stackMech.limit:null;
  const rawGroups=rules.addedProfile?.groups??[];
  const groups=applyHeldAddedGroups(
    rawGroups,
    {heldEffects:sourceCard._heldEffects??[]},
    move
  );
  const journal:ProfileJournalEntry[]=[];

  for(const group of groups){
    const self=group.recipient==='user';
    const recipient=self?source:target;
    const token=`${group.id}:${self?'user':recipient.key}`;
    if(nextProfileResolved[token])continue;
    nextProfileResolved[token]=true;

    let cachedFaces:number[]|null=null;
    const rollOnce=(baseDice:number):number[]=>{
      if(baseDice<=0)return [];
      if(cachedFaces!==null)return cachedFaces;
      const pool=heldChanceDice(baseDice,[...(sourceCard._heldEffects??[])]);
      cachedFaces=opts.roller?opts.roller(pool,source.team!==recipient.team):[];
      return cachedFaces;
    };

    const effects:ProfileEffectStep[]=[];
    const followups:string[]=[];
    for(const effect of group.effects){
      if(effect.kind==='condition'){
        const cond=String(effect.condition??'');
        const label=BATTLE_CONDITIONS[cond]?.label??cond;
        const opportunity=rollOnce(group.chanceDice);
        effects.push({
          kind:'condition',
          condition:cond,
          label,
          chanceDice:group.chanceDice,
          opportunity,
        });
        if(group.chanceDice===0||opportunity.includes(6)){
          const f=planStatusFollowup({
            sourceAbilities:sourceCard.abilities,
            victimAbilities:self?sourceCard.abilities:targetCard.abilities,
            applied:true,
            conditionLabel:label,
            sourceTeam:source.team,
            victimTeam:recipient.team,
          });
          followups.push(...f.messages);
        }
      }else{
        const statEff=effect as {kind:string;stat?:string;amount?:number};
        const stat=statEff.kind==='accuracy_dice'
          ?'accuracyDice'
          :(statEff.kind==='accuracy_successes'?'accuracySuccesses':(statEff.stat??''));
        const opportunity=rollOnce(group.chanceDice);
        effects.push({
          kind:'stat',
          stat,
          label:STAT_LABELS[stat]??stat,
          amount:statEff.amount??0,
          self,
          chanceDice:group.chanceDice,
          stackLimit,
          opportunity,
        });
      }
    }

    journal.push({
      group:group.id,
      recipient:recipient.key,
      opportunity:cachedFaces??[],
      effects,
      followups,
    });
  }

  return {journal,nextProfileResolved};
}
