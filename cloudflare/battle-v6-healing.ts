/**
 * Pure TypeScript port of V6 healing and status-cure logic from
 * public/api/battle_moves_v6.php and public/api/battle_field_profiles.php:
 * - pokelar_battle_v6_heal (battle_moves_v6.php:103-111)
 * - pokelar_battle_field_heal (battle_field_profiles.php:380-389)
 * - pokelar_battle_field_spend (battle_field_profiles.php:191-197)
 * - pokelar_battle_v6_cure (battle_moves_v6.php:113-127)
 * - pokelar_battle_v6_apply branches for pain-split, jungle-healing,
 *   lunar-blessing, purify, sparkly-swirl, heal-block and psychic-noise
 *   (battle_moves_v6.php:166-175, 194-219, 237-244).
 *
 * Reuses computeBattleHpRoom (battle-wounds.ts), battleStatusParts /
 * battleStatusLabel (battle-status.ts), and v6ChoiceTarget / v6MarkAction
 * (battle-v6-helpers.ts).
 *
 * Zero D1/PDO/R2/network/filesystem/RNG/clock access. Never mutates inputs.
 */

import {computeBattleHpRoom} from './battle-wounds.ts';
import {battleStatusLabel,battleStatusParts} from './battle-status.ts';
import {v6ChoiceTarget,v6MarkAction} from './battle-v6-helpers.ts';

export const V6_AILMENTS=[
  'burn',
  'majorBurn',
  'severeBurn',
  'freeze',
  'paralysis',
  'poison',
  'toxic',
  'sleep',
] as const;

export type V6Ailment=(typeof V6_AILMENTS)[number];

export type V6HealingParticipant={
  key:string;
  team:string;
  pokemonId?:number|null;
  trainerId?:number|null;
  active?:boolean;
  name?:string;
};

export type V6HealingCard={
  dbId?:number|null;
  hpCurrent:number;
  hpMax:number;
  willCurrent?:number;
  statusCondition?:string|null;
  lockedWounds?:number|null;
  campaignHealBlocked?:boolean;
  isMega?:boolean;
};

export type V6HealingCombatEffect={
  lethalHp?:number;
  healBlockedUntil?:number;
  v6LunarPenalty?:boolean;
  [key:string]:unknown;
};

export type V6HealingState={
  round:number;
  participants:Readonly<Record<string,V6HealingParticipant>>;
  combatEffects?:Readonly<Record<string,V6HealingCombatEffect>>;
  healing?:Readonly<Record<string,number>>;
  v6Actions?:Readonly<Record<string,boolean>>;
  battleForms?:Readonly<Record<string,{mega?:unknown}>>;
};

export type V6HpChange={
  participantKey:string;
  pokemonId:number|null;
  before:number;
  after:number;
  delta:number;
  allowLethal:boolean;
};

export type V6WillSpend={
  participantKey:string;
  pokemonId:number|null;
  before:number;
  after:number;
  spentLast:boolean;
};

export type V6CureResult={
  participantKey:string;
  removed:number;
  removedKinds:string[];
  beforeStatus:string;
  afterStatus:string;
};

export type V6HealPlan={
  applied:boolean;
  participantKey:string;
  pokemonId:number|null;
  requested:number;
  before:number;
  after:number;
  delta:number;
  room:number;
  nextHealing:Record<string,number>;
};

export type V6HealingMoveSlug=
  |'pain-split'
  |'jungle-healing'
  |'lunar-blessing'
  |'purify'
  |'sparkly-swirl'
  |'heal-block'
  |'psychic-noise';

export type V6HealingMoveBody={
  activateHealing?:boolean;
  v6Amount?:unknown;
  v6Target?:unknown;
  v6Condition?:unknown;
  v6Allies?:unknown;
};

export type V6HealingMoveResult=
  |{
    status:'error';
    reason:string;
    needsDecision?:'v6Condition';
    eligible?:string[];
  }
  |{
    status:'fail';
    decision:'fail';
    reason:string;
    nextV6Actions:Record<string,boolean>;
  }
  |{
    status:'noop';
    slug:V6HealingMoveSlug;
    nextV6Actions:Record<string,boolean>;
    nextHealing:Record<string,number>;
    nextCombatEffects:Record<string,V6HealingCombatEffect>;
  }
  |{
    status:'applied';
    slug:V6HealingMoveSlug;
    recipientKey:string;
    hpChanges:V6HpChange[];
    willSpends:V6WillSpend[];
    cures:V6CureResult[];
    healings:V6HealPlan[];
    nextV6Actions:Record<string,boolean>;
    nextHealing:Record<string,number>;
    nextCombatEffects:Record<string,V6HealingCombatEffect>;
    details:Record<string,unknown>;
  };

const AILMENT_SET:ReadonlySet<string>=new Set(V6_AILMENTS);

function cloneHealing(
  healing:Readonly<Record<string,number>>|undefined
):Record<string,number>{
  return {...(healing??{})};
}

function cloneCombatEffects(
  combatEffects:Readonly<Record<string,V6HealingCombatEffect>>|undefined
):Record<string,V6HealingCombatEffect>{
  const out:Record<string,V6HealingCombatEffect>={};
  for(const [k,v] of Object.entries(combatEffects??{})){
    out[k]={...v};
  }
  return out;
}

function isMegaActive(
  state:Pick<V6HealingState,'battleForms'>,
  member:V6HealingParticipant,
  card:V6HealingCard
):boolean{
  if(card.isMega)return true;
  const id=member.pokemonId??card.dbId;
  if(id==null)return false;
  const mega=state.battleForms?.[String(id)]?.mega;
  return !!mega&&(typeof mega!=='object'||!('active' in mega)||mega.active===true);
}

/**
 * Pure mirror of $thief / $recipient selection in pokelar_battle_v6_apply
 * (public/api/battle_moves_v6.php:153-154): Snatch redirects single-target
 * healing to the active thief instead of the original source.
 */
export function resolveV6HealRecipient(
  state:Pick<V6HealingState,'participants'>,
  source:V6HealingParticipant,
  stolenHealKey?:string|null
):V6HealingParticipant{
  if(typeof stolenHealKey==='string'&&stolenHealKey!==''){
    const thief=state.participants[stolenHealKey];
    if(thief?.active)return thief;
  }
  return source;
}

/**
 * Pure mirror of pokelar_battle_field_spend (public/api/battle_field_profiles.php:191-197).
 */
export function planV6WillSpend(opts:{
  source:V6HealingParticipant;
  hpCurrent:number;
  willCurrent:number;
}):{ok:true;spend:V6WillSpend}|{ok:false;reason:string}{
  const {source,hpCurrent,willCurrent}=opts;
  if(hpCurrent<=0||willCurrent<1){
    return {
      ok:false,
      reason:'Attivazione di campo: serve 1 punto Volontà e un Pokémon cosciente.',
    };
  }
  return {
    ok:true,
    spend:{
      participantKey:source.key,
      pokemonId:source.pokemonId??null,
      before:willCurrent,
      after:willCurrent-1,
      spentLast:willCurrent===1,
    },
  };
}

/**
 * Pure mirror of pokelar_battle_v6_heal (battle_moves_v6.php:103-111) and
 * pokelar_battle_field_heal (battle_field_profiles.php:380-389).
 */
export function planV6Heal(opts:{
  state:Pick<V6HealingState,'round'|'combatEffects'|'healing'|'battleForms'>;
  member:V6HealingParticipant;
  card:V6HealingCard|null|undefined;
  amount:number;
  complete?:boolean;
  revive?:boolean;
}):V6HealPlan{
  const {state,member,card}=opts;
  const complete=Boolean(opts.complete);
  const revive=Boolean(opts.revive);
  const requested=Math.max(0,Math.trunc(opts.amount));
  const nextHealing=cloneHealing(state.healing);
  const fx=state.combatEffects?.[member.key];

  if(!card){
    return {
      applied:false,
      participantKey:member.key,
      pokemonId:member.pokemonId??null,
      requested,
      before:0,
      after:0,
      delta:0,
      room:0,
      nextHealing,
    };
  }

  const room=computeBattleHpRoom({
    round:state.round,
    healBlockedUntil:fx?.healBlockedUntil??null,
    campaignHealBlocked:Boolean(card.campaignHealBlocked),
    isMega:isMegaActive(state,member,card),
    hpCurrent:card.hpCurrent,
    hpMax:card.hpMax,
    lockedWounds:card.lockedWounds??0,
  });

  if(complete||revive){
    if(!revive&&card.hpCurrent<=0){
      return {
        applied:false,
        participantKey:member.key,
        pokemonId:member.pokemonId??card.dbId??null,
        requested,
        before:card.hpCurrent,
        after:card.hpCurrent,
        delta:0,
        room,
        nextHealing,
      };
    }
    const delta=Math.min(requested,room);
    if(delta>0){
      nextHealing[member.key]=Math.max(3,nextHealing[member.key]??0);
    }
    return {
      applied:delta>0,
      participantKey:member.key,
      pokemonId:member.pokemonId??card.dbId??null,
      requested,
      before:card.hpCurrent,
      after:card.hpCurrent+delta,
      delta,
      room,
      nextHealing,
    };
  }

  // Standard battle_field_heal path: excludes lethal wounds, respects 3 PS/round cap.
  const missing=Math.max(0,card.hpMax-card.hpCurrent);
  const lethal=Math.max(0,fx?.lethalHp??0);
  const normal=missing-Math.min(missing,lethal);
  const roundCap=Math.max(0,3-(nextHealing[member.key]??0));
  const delta=card.hpCurrent<=0?0:Math.min(requested,normal,room,roundCap);
  nextHealing[member.key]=(nextHealing[member.key]??0)+Math.max(0,delta);
  return {
    applied:delta>0,
    participantKey:member.key,
    pokemonId:member.pokemonId??card.dbId??null,
    requested,
    before:card.hpCurrent,
    after:card.hpCurrent+delta,
    delta,
    room,
    nextHealing,
  };
}

/**
 * Pure mirror of pokelar_battle_v6_cure (public/api/battle_moves_v6.php:113-127).
 */
export function planV6Cure(opts:{
  member:Pick<V6HealingParticipant,'key'>;
  statusCondition:string|null|undefined;
  selected?:string|null;
  all?:boolean;
}):V6CureResult{
  const beforeStatus=typeof opts.statusCondition==='string'?opts.statusCondition:'Sano';
  const all=Boolean(opts.all);
  const selected=opts.selected??null;
  const parts=battleStatusParts(beforeStatus);
  const remaining:string[]=[];
  const removedKinds:string[]=[];
  for(const kind of parts.known){
    const eligible=all||AILMENT_SET.has(kind);
    const matches=selected===null||kind===selected;
    if(eligible&&matches){
      removedKinds.push(kind);
    }else{
      remaining.push(kind);
    }
  }
  const afterStatus=removedKinds.length>0
    ?battleStatusLabel(remaining,beforeStatus)
    :beforeStatus;
  return {
    participantKey:opts.member.key,
    removed:removedKinds.length,
    removedKinds,
    beforeStatus,
    afterStatus,
  };
}

/**
 * Pure planner for the V6 healing & condition-cure moves in A01-A:
 * pain-split, jungle-healing, lunar-blessing, purify, sparkly-swirl,
 * heal-block, and psychic-noise.
 *
 * Preserves exact PHP behaviour including:
 * - Single Will spend across multi-target actions via v6Actions.
 * - Snatch redirection (`stolenHealKey`) for pain-split and purify.
 * - Purify curing status even when `activateHealing` is false, while spending
 *   Will and healing only when `activateHealing` is true.
 * - `pain-split` failing (without spending Will) when user HP > floor(hpMax / 2).
 * - `heal-block` (+3 rounds) and `psychic-noise` (+1 round) only extending
 *   when existing `healBlockedUntil < state.round`.
 */
export function planV6HealingMove(opts:{
  slug:V6HealingMoveSlug;
  state:V6HealingState;
  actionId:string;
  source:V6HealingParticipant;
  target:V6HealingParticipant;
  cardsByPokemonId:Readonly<Record<string,V6HealingCard>>;
  body?:V6HealingMoveBody;
  stolenHealKey?:string|null;
}):V6HealingMoveResult{
  const {slug,state,actionId,source,target,cardsByPokemonId}=opts;
  const body=opts.body??{};
  const activate=body.activateHealing===true;
  const recipient=resolveV6HealRecipient(state,source,opts.stolenHealKey);
  const nextCombatEffects=cloneCombatEffects(state.combatEffects);
  let nextHealing=cloneHealing(state.healing);
  let nextV6Actions={...(state.v6Actions??{})};

  const getCard=(member:V6HealingParticipant):V6HealingCard|undefined=>
    member.pokemonId!=null?cardsByPokemonId[String(member.pokemonId)]:undefined;

  const userCard=getCard(source);
  const targetCard=getCard(target);
  const recipientCard=getCard(recipient);

  const hpChanges:V6HpChange[]=[];
  const willSpends:V6WillSpend[]=[];
  const cures:V6CureResult[]=[];
  const healings:V6HealPlan[]=[];
  const details:Record<string,unknown>={};

  const recordHeal=(
    member:V6HealingParticipant,
    card:V6HealingCard|undefined,
    amount:number,
    complete=false,
    revive=false
  ):V6HealPlan=>{
    const plan=planV6Heal({
      state:{...state,combatEffects:nextCombatEffects,healing:nextHealing},
      member,
      card,
      amount,
      complete,
      revive,
    });
    nextHealing=plan.nextHealing;
    healings.push(plan);
    if(plan.delta!==0){
      hpChanges.push({
        participantKey:member.key,
        pokemonId:plan.pokemonId,
        before:plan.before,
        after:plan.after,
        delta:plan.delta,
        allowLethal:true,
      });
    }
    return plan;
  };

  if(slug==='pain-split'){
    if(!activate)return {status:'noop',slug,nextV6Actions,nextHealing,nextCombatEffects};
    const mark=v6MarkAction(nextV6Actions,actionId);
    if(mark.alreadyMarked)return {status:'noop',slug,nextV6Actions,nextHealing,nextCombatEffects};
    nextV6Actions=mark.next;
    if(!userCard||!targetCard){
      return {status:'error',reason:'Scheda Pokémon non disponibile.'};
    }
    if(userCard.hpCurrent>Math.floor(userCard.hpMax/2)){
      return {
        status:'fail',
        decision:'fail',
        reason:'Malcomune fallisce se i PS dell’utilizzatore superano la metà dei PS massimi.',
        nextV6Actions,
      };
    }
    const rawAmount=body.v6Amount;
    if(typeof rawAmount!=='number'||!Number.isInteger(rawAmount)||rawAmount<1||rawAmount>3){
      return {status:'error',reason:'Indica un valore intero compreso tra 1 e 3 per Malcomune.'};
    }
    const spend=planV6WillSpend({
      source,
      hpCurrent:userCard.hpCurrent,
      willCurrent:userCard.willCurrent??0,
    });
    if(!spend.ok)return {status:'error',reason:spend.reason};
    willSpends.push(spend.spend);

    const damage=Math.min(rawAmount,Math.max(0,targetCard.hpCurrent-1));
    const impact:V6HpChange={
      participantKey:target.key,
      pokemonId:target.pokemonId??targetCard.dbId??null,
      before:targetCard.hpCurrent,
      after:targetCard.hpCurrent-damage,
      delta:-damage,
      allowLethal:false,
    };
    if(damage!==0)hpChanges.push(impact);

    // If recipient === target (edge case), apply against post-damage HP.
    const effectiveRecipientCard=recipient.key===target.key
      ?{...targetCard,hpCurrent:impact.after}
      :recipientCard;
    const heal=recordHeal(recipient,effectiveRecipientCard,Math.max(0,-impact.delta),false,false);
    details.damage=impact;
    details.healing=heal;
    return {
      status:'applied',
      slug,
      recipientKey:recipient.key,
      hpChanges,
      willSpends,
      cures,
      healings,
      nextV6Actions,
      nextHealing,
      nextCombatEffects,
      details,
    };
  }

  if(slug==='jungle-healing'){
    if(!activate)return {status:'noop',slug,nextV6Actions,nextHealing,nextCombatEffects};
    if(source.team!==target.team){
      return {status:'error',reason:'Giunglacura richiede alleati a portata.'};
    }
    const mark=v6MarkAction(nextV6Actions,actionId);
    if(!mark.alreadyMarked){
      nextV6Actions=mark.next;
      if(!userCard)return {status:'error',reason:'Scheda Pokémon non disponibile.'};
      const spend=planV6WillSpend({
        source,
        hpCurrent:userCard.hpCurrent,
        willCurrent:userCard.willCurrent??0,
      });
      if(!spend.ok)return {status:'error',reason:spend.reason};
      willSpends.push(spend.spend);
    }
    const cure=planV6Cure({member:target,statusCondition:targetCard?.statusCondition});
    cures.push(cure);
    const heal=recordHeal(target,targetCard,1,false,false);
    details.conditions=cure.removed;
    details.healing=heal;
    return {
      status:'applied',
      slug,
      recipientKey:target.key,
      hpChanges,
      willSpends,
      cures,
      healings,
      nextV6Actions,
      nextHealing,
      nextCombatEffects,
      details,
    };
  }

  if(slug==='lunar-blessing'){
    if(!activate)return {status:'noop',slug,nextV6Actions,nextHealing,nextCombatEffects};
    const mark=v6MarkAction(nextV6Actions,actionId);
    if(mark.alreadyMarked)return {status:'noop',slug,nextV6Actions,nextHealing,nextCombatEffects};
    nextV6Actions=mark.next;
    const allyChoice=v6ChoiceTarget(state.participants,source,body.v6Target,true,true);
    if(!allyChoice.ok)return {status:'error',reason:allyChoice.reason};
    if(source.team===target.team){
      return {status:'error',reason:'Scegli anche un nemico per Invocaluna.'};
    }
    if(!userCard)return {status:'error',reason:'Scheda Pokémon non disponibile.'};
    const spend=planV6WillSpend({
      source,
      hpCurrent:userCard.hpCurrent,
      willCurrent:userCard.willCurrent??0,
    });
    if(!spend.ok)return {status:'error',reason:spend.reason};
    willSpends.push(spend.spend);

    const ally=state.participants[allyChoice.target.key]??allyChoice.target;
    const allyCard=getCard(ally);
    const heal=recordHeal(ally,allyCard,5,true,false);
    const cure=planV6Cure({member:ally,statusCondition:allyCard?.statusCondition});
    cures.push(cure);
    nextCombatEffects[target.key]={...(nextCombatEffects[target.key]??{}),v6LunarPenalty:true};
    details.healing=heal;
    details.conditions=cure.removed;
    details.lunarPenaltyTarget=target.key;
    return {
      status:'applied',
      slug,
      recipientKey:ally.key,
      hpChanges,
      willSpends,
      cures,
      healings,
      nextV6Actions,
      nextHealing,
      nextCombatEffects,
      details,
    };
  }

  if(slug==='purify'){
    const parts=battleStatusParts(targetCard?.statusCondition);
    const eligible=[...parts.known].filter((k)=>AILMENT_SET.has(k));
    const choice=typeof body.v6Condition==='string'?body.v6Condition:'';
    if(eligible.length>1&&!eligible.includes(choice)){
      return {
        status:'error',
        needsDecision:'v6Condition',
        eligible,
        reason:'Scegli lo stato alterato da rimuovere.',
      };
    }
    if(eligible.length===0){
      return {status:'noop',slug,nextV6Actions,nextHealing,nextCombatEffects};
    }
    const selected=eligible.length===1?eligible[0]:choice;
    const cure=planV6Cure({
      member:target,
      statusCondition:targetCard?.statusCondition,
      selected,
    });
    cures.push(cure);
    details.conditions=cure.removed;
    // Exact PHP parity: cure executes even when activateHealing is false;
    // Will spend + 2 PS healing only execute when activateHealing is true.
    if(cure.removed>0&&activate){
      if(!userCard)return {status:'error',reason:'Scheda Pokémon non disponibile.'};
      const spend=planV6WillSpend({
        source,
        hpCurrent:userCard.hpCurrent,
        willCurrent:userCard.willCurrent??0,
      });
      if(!spend.ok)return {status:'error',reason:spend.reason};
      willSpends.push(spend.spend);
      const heal=recordHeal(recipient,recipientCard,2,false,false);
      details.healing=heal;
    }
    return {
      status:'applied',
      slug,
      recipientKey:recipient.key,
      hpChanges,
      willSpends,
      cures,
      healings,
      nextV6Actions,
      nextHealing,
      nextCombatEffects,
      details,
    };
  }

  if(slug==='sparkly-swirl'){
    const mark=v6MarkAction(nextV6Actions,actionId);
    if(mark.alreadyMarked)return {status:'noop',slug,nextV6Actions,nextHealing,nextCombatEffects};
    nextV6Actions=mark.next;
    const rawSelected=body.v6Allies===undefined?[source.key]:body.v6Allies;
    if(!Array.isArray(rawSelected)){
      return {status:'error',reason:'Indica gli alleati a portata.'};
    }
    const uniqueKeys=[...new Set([source.key,...rawSelected])];
    const conditionsMap:Record<string,number>={};
    for(const allyKey of uniqueKeys){
      const choice=v6ChoiceTarget(state.participants,source,allyKey,true,true);
      if(!choice.ok)return {status:'error',reason:choice.reason};
      const ally=state.participants[choice.target.key]??choice.target;
      const allyCard=getCard(ally);
      const cure=planV6Cure({member:ally,statusCondition:allyCard?.statusCondition});
      cures.push(cure);
      conditionsMap[ally.key]=cure.removed;
    }
    details.conditions=conditionsMap;
    return {
      status:'applied',
      slug,
      recipientKey:source.key,
      hpChanges,
      willSpends,
      cures,
      healings,
      nextV6Actions,
      nextHealing,
      nextCombatEffects,
      details,
    };
  }

  // heal-block (+3 rounds) and psychic-noise (+1 round)
  const existingUntil=nextCombatEffects[target.key]?.healBlockedUntil??0;
  if(existingUntil<state.round){
    const until=state.round+(slug==='heal-block'?3:1);
    nextCombatEffects[target.key]={...(nextCombatEffects[target.key]??{}),healBlockedUntil:until};
    details.healBlockedUntil=until;
    return {
      status:'applied',
      slug,
      recipientKey:target.key,
      hpChanges,
      willSpends,
      cures,
      healings,
      nextV6Actions,
      nextHealing,
      nextCombatEffects,
      details,
    };
  }
  return {status:'noop',slug,nextV6Actions,nextHealing,nextCombatEffects};
}
