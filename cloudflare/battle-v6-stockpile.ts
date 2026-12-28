/**
 * Pure TypeScript port of PokéLar's stockpile / spit-up / swallow mechanics from
 * public/api/battle_moves_v6.php:
 * - pokelar_battle_v6_prepare check (lines 72-74)
 * - pokelar_battle_v6_apply branches (lines 176-188)
 *
 * IMPORTANT PHP-PARITY NOTES (differs from main-series games and partial Worker battle.ts):
 * - `combatEffects[key].stockpile` is a boolean flag, NOT a 0..3 stack counter.
 * - `stockpile` activates only when `stockpile` is falsy; sets `stockpile = true`
 *   and applies non-external +1 defense and +1 specialDefense.
 * - `spit-up` requires `stockpile` to be truthy; does NOT deal flat direct damage.
 *   It clears `stockpile` and applies non-external -1 defense and -1 specialDefense.
 * - `swallow` requires `stockpile` to be truthy and `activateHealing === true`;
 *   spends 1 Will, heals recipient (Snatch-aware) by 5 PS with `complete: true`,
 *   clears `stockpile`, and applies non-external -1 defense and -1 specialDefense.
 *
 * Reuses v6MarkAction (battle-v6-helpers.ts), applyTrait (battle-added-effects.ts),
 * and planV6Heal / planV6WillSpend / resolveV6HealRecipient (battle-v6-healing.ts).
 *
 * Zero D1/PDO/R2/network/filesystem/RNG/clock access. Never mutates inputs.
 */

import {v6MarkAction} from './battle-v6-helpers.ts';
import {applyTrait,type TraitEffects} from './battle-added-effects.ts';
import {abilitySlugs} from './battle-held.ts';
import {
  planV6Heal,
  planV6WillSpend,
  resolveV6HealRecipient,
  type V6HealPlan,
  type V6HealingCard,
  type V6HealingParticipant,
  type V6WillSpend,
} from './battle-v6-healing.ts';

export type V6StockpileSlug='stockpile'|'spit-up'|'swallow';

export type V6StockpileCard=V6HealingCard&{
  abilities?:readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[];
};

export type V6StockpileCombatEffect={
  stockpile?:boolean;
  lethalHp?:number;
  healBlockedUntil?:number;
  [key:string]:unknown;
};

export type V6StockpileState={
  round:number;
  participants:Readonly<Record<string,V6HealingParticipant>>;
  combatEffects?:Readonly<Record<string,V6StockpileCombatEffect>>;
  statEffects?:Readonly<Record<string,TraitEffects>>;
  healing?:Readonly<Record<string,number>>;
  v6Actions?:Readonly<Record<string,boolean>>;
  battleForms?:Readonly<Record<string,{mega?:unknown}>>;
};

export type V6StockpileStatChange={
  stat:'defense'|'specialDefense';
  requested:number;
  applied:number;
};

export type V6StockpileResult=
  |{status:'error';reason:string}
  |{
    status:'noop';
    slug:V6StockpileSlug;
    nextCombatEffects:Record<string,V6StockpileCombatEffect>;
    nextStatEffects:Record<string,TraitEffects>;
    nextHealing:Record<string,number>;
    nextV6Actions:Record<string,boolean>;
  }
  |{
    status:'applied';
    slug:V6StockpileSlug;
    stockpileAfter:boolean;
    recipientKey:string;
    statChanges:V6StockpileStatChange[];
    willSpend:V6WillSpend|null;
    healing:V6HealPlan|null;
    nextCombatEffects:Record<string,V6StockpileCombatEffect>;
    nextStatEffects:Record<string,TraitEffects>;
    nextHealing:Record<string,number>;
    nextV6Actions:Record<string,boolean>;
  };

function cloneCombatEffects(
  raw:Readonly<Record<string,V6StockpileCombatEffect>>|undefined
):Record<string,V6StockpileCombatEffect>{
  const out:Record<string,V6StockpileCombatEffect>={};
  for(const [k,v] of Object.entries(raw??{})){
    out[k]={...v};
  }
  return out;
}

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

/**
 * Pure check matching pokelar_battle_v6_prepare line 72-74:
 * spit-up and swallow require an active stockpile flag.
 */
export function canUseStockpileFollowup(
  state:Pick<V6StockpileState,'combatEffects'>,
  sourceKey:string,
  slug:V6StockpileSlug
):{ok:true}|{ok:false;reason:string}{
  if((slug==='spit-up'||slug==='swallow')&&!state.combatEffects?.[sourceKey]?.stockpile){
    return {ok:false,reason:'Questa mossa richiede un Accumulo riuscito.'};
  }
  return {ok:true};
}

/**
 * Pure planner for stockpile, spit-up, and swallow mirroring
 * public/api/battle_moves_v6.php:176-188.
 */
export function planV6StockpileMove(opts:{
  slug:V6StockpileSlug;
  state:V6StockpileState;
  actionId:string;
  source:V6HealingParticipant;
  cardsByPokemonId:Readonly<Record<string,V6StockpileCard>>;
  activateHealing?:boolean;
  stolenHealKey?:string|null;
}):V6StockpileResult{
  const {slug,state,actionId,source,cardsByPokemonId}=opts;
  const activate=Boolean(opts.activateHealing);
  const nextCombatEffects=cloneCombatEffects(state.combatEffects);
  const nextStatEffects=cloneStatEffects(state.statEffects);
  let nextHealing={...(state.healing??{})};
  let nextV6Actions={...(state.v6Actions??{})};

  const userCard=source.pokemonId!=null?cardsByPokemonId[String(source.pokemonId)]:undefined;
  const userAbilities=abilitySlugs(userCard?.abilities);
  const currentFx=nextCombatEffects[source.key]??{};
  const targetStats:TraitEffects=nextStatEffects[source.key]??(nextStatEffects[source.key]={});

  if(slug==='stockpile'){
    if(currentFx.stockpile){
      return {status:'noop',slug,nextCombatEffects,nextStatEffects,nextHealing,nextV6Actions};
    }
    nextCombatEffects[source.key]={...currentFx,stockpile:true};
    const statChanges:V6StockpileStatChange[]=[];
    for(const stat of ['defense','specialDefense'] as const){
      const applied=applyTrait(targetStats,stat,1,false,userAbilities);
      statChanges.push({stat,requested:1,applied});
    }
    return {
      status:'applied',
      slug,
      stockpileAfter:true,
      recipientKey:source.key,
      statChanges,
      willSpend:null,
      healing:null,
      nextCombatEffects,
      nextStatEffects,
      nextHealing,
      nextV6Actions,
    };
  }

  // spit-up or swallow
  if(slug==='swallow'&&!activate){
    return {status:'noop',slug,nextCombatEffects,nextStatEffects,nextHealing,nextV6Actions};
  }
  const mark=v6MarkAction(nextV6Actions,actionId);
  if(mark.alreadyMarked){
    return {status:'noop',slug,nextCombatEffects,nextStatEffects,nextHealing,nextV6Actions};
  }
  nextV6Actions=mark.next;

  if(!currentFx.stockpile){
    return {status:'error',reason:'Accumulo non è più disponibile.'};
  }

  let willSpend:V6WillSpend|null=null;
  let healing:V6HealPlan|null=null;
  let recipientKey=source.key;

  if(slug==='swallow'){
    if(!userCard){
      return {status:'error',reason:'Scheda Pokémon non disponibile.'};
    }
    const spend=planV6WillSpend({
      source,
      hpCurrent:userCard.hpCurrent,
      willCurrent:userCard.willCurrent??0,
    });
    if(!spend.ok)return {status:'error',reason:spend.reason};
    willSpend=spend.spend;

    const recipient=resolveV6HealRecipient(state,source,opts.stolenHealKey);
    recipientKey=recipient.key;
    const recipientCard=recipient.pokemonId!=null?cardsByPokemonId[String(recipient.pokemonId)]:undefined;
    healing=planV6Heal({
      state:{...state,combatEffects:nextCombatEffects,healing:nextHealing},
      member:recipient,
      card:recipientCard,
      amount:5,
      complete:true,
      revive:false,
    });
    nextHealing=healing.nextHealing;
  }

  const cleared={...currentFx};
  delete cleared.stockpile;
  nextCombatEffects[source.key]=cleared;

  const statChanges:V6StockpileStatChange[]=[];
  for(const stat of ['defense','specialDefense'] as const){
    const applied=applyTrait(targetStats,stat,-1,false,userAbilities);
    statChanges.push({stat,requested:-1,applied});
  }

  return {
    status:'applied',
    slug,
    stockpileAfter:false,
    recipientKey,
    statChanges,
    willSpend,
    healing,
    nextCombatEffects,
    nextStatEffects,
    nextHealing,
    nextV6Actions,
  };
}
