/**
 * Pure TypeScript planner for HP delta application in battle.
 *
 * Ports: public/api/battle_routes.php:2881-3029 (pokelar_battle_apply_hp).
 *
 * Purity contract:
 * - No D1, R2, network, filesystem, RNG, or clock access.
 * - Never mutates caller-supplied objects.
 */

import {statusSlug} from './battle-rules.ts';

type AbilityEntry=string|{slug?:string|null;name?:string|null;nameEn?:string|null;isActive?:boolean|number|null};

function slugText(raw:string):string{
  return statusSlug(raw);
}

function hasAnyAbility(entries:ReadonlyArray<AbilityEntry>|undefined,targets:readonly string[]):boolean{
  if(!entries?.length)return false;
  const set=new Set(targets.map(slugText));
  return entries.some((entry)=>{
    if(typeof entry==='string')return set.has(slugText(entry));
    if(entry.isActive===false||entry.isActive===0)return false;
    return [entry.slug,entry.name,entry.nameEn].some((v)=>typeof v==='string'&&set.has(slugText(v)));
  });
}

export type HpHeldEffectEntry={
  kind?:string;
  recipient?:string;
  [key:string]:unknown;
};

export type HpParticipant={
  key:string;
  pokemonId?:number|null;
  active?:boolean;
  team?:string|null;
};

export type HpPokemonCard={
  dbId:number;
  hpCurrent:number;
  hpMax:number;
  iceFaceHp?:number|null;
  abilities?:ReadonlyArray<string|{slug?:string|null;name?:string|null;nameEn?:string|null;isActive?:boolean|number|null}>;
  battleProfile?:Readonly<Record<string,unknown>>|null;
  _heldEffects?:ReadonlyArray<HpHeldEffectEntry>;
  consumeHeld?:boolean;
};

export type HpCombatEffect={
  commanderTarget?:string|null;
  iceFaceHp?:number|null;
  iceBrokenRound?:number|null;
  lethalHp?:number|null;
  shadowLethalHp?:number|null;
  damageTaken?:{round:number;count:number}|null;
  schoolingDue?:number|null;
  schoolingCancelled?:boolean;
  potionTreatment?:unknown;
  stabilized?:unknown;
  charge?:unknown;
};

export type HpPlannerState={
  round?:number;
  participants:Readonly<Record<string,HpParticipant|undefined>>;
  combatEffects?:Readonly<Record<string,HpCombatEffect|undefined>>;
  battleForms?:Readonly<Record<string,unknown>>;
  illusions?:Readonly<Record<string,unknown>>;
};

export type ApplyHpPlan=
  |{
    kind:'redirect';
    before:number;
    after:number;
    delta:0;
    redirected:{
      pokemonId:number;
      key:string;
      ability:'Torre di Comando';
      delta:number;
      lethal:boolean;
      shadow:boolean;
      floor:number;
      directEffect:number|null;
    };
  }
  |{
    kind:'apply';
    participantKey:string|null;
    pokemonId:number;
    before:number;
    after:number;
    delta:number;
    bodyHpWrite:number;
    iceFace:{
      absorbed:number;
      nextIceFaceHp:number;
      breakForm:'eiscue-no-ice'|null;
      setIceBrokenRound:number|null;
    }|null;
    floorApplied:number;
    shadowWounds:number;
    clearPotionStabilization:boolean;
    surviveKoTriggerRequested:boolean;
    superEffectiveStatsTriggerRequested:boolean;
    nextCombatEffect:HpCombatEffect|null;
    clearIllusionKeys:string[];
    clearChargeKeys:string[];
    closeoutFaint:{team:string;pokemonId:number;round:number}|null;
    consumeHeldBerry:boolean;
    queuedSwitchEffects:HpHeldEffectEntry[];
    triggerAutoBerry:boolean;
  };

/**
 * Pure port of pokelar_battle_apply_hp (public/api/battle_routes.php:2881-3029).
 *
 * Caller supplies:
 * - hpRoom (from pokelar_battle_hp_room when delta > 0)
 * - optional partnerHpCurrent (when redirect=true and commanderTarget is linked)
 * - optional surviveMoveKoItemName (if caller already evaluated surviveMoveKO item trigger)
 * - optional brokenIceBodyMax (new hpMax after switching Eiscue to eiscue-no-ice)
 * - isMega (from pokelar_battle_has_mega)
 */
export function planApplyHp(opts:{
  state:HpPlannerState;
  pokemon:HpPokemonCard;
  delta:number;
  redirect?:boolean;
  lethal?:boolean;
  shadow?:boolean;
  floor?:number;
  directEffect?:number|null;
  hpRoom?:number;
  partnerHpCurrent?:number|null;
  isMega?:boolean;
  surviveMoveKoTriggered?:boolean;
  brokenIceBodyMax?:number|null;
}):ApplyHpPlan{
  const {
    state,
    pokemon,
    redirect=true,
    lethal=false,
    shadow=false,
    directEffect=null,
    hpRoom=Number.POSITIVE_INFINITY,
    partnerHpCurrent=null,
    isMega=false,
    surviveMoveKoTriggered=false,
    brokenIceBodyMax=null,
  }=opts;

  const id=pokemon.dbId;
  const old=pokemon.hpCurrent;
  const round=state.round??0;
  let delta=opts.delta;
  let floor=opts.floor??0;

  const activeEntry=Object.entries(state.participants).find(
    ([,member])=>member&&member.pokemonId===id&&Boolean(member.active),
  );
  const participantKey=activeEntry?activeEntry[0]:null;
  const participant=activeEntry?activeEntry[1]!:null;

  // 1. Commander damage redirection (battle_routes.php:2899-2915).
  if(redirect&&delta<0&&old>0&&participantKey&&participant){
    const targetKey=state.combatEffects?.[participantKey]?.commanderTarget??'';
    const linked=targetKey?state.participants[targetKey]:undefined;
    if(
      linked?.active
      &&linked.pokemonId
      &&linked.pokemonId!==id
      &&hasAnyAbility(pokemon.abilities,['commander','torre-di-comando'])
      &&(partnerHpCurrent??0)>0
    ){
      return {
        kind:'redirect',
        before:old,
        after:old,
        delta:0,
        redirected:{
          pokemonId:linked.pokemonId,
          key:linked.key,
          ability:'Torre di Comando',
          delta,
          lethal,
          shadow,
          floor,
          directEffect,
        },
      };
    }
  }

  const max=pokemon.hpMax;
  const hasIceFaceProp=pokemon.iceFaceHp!==undefined&&pokemon.iceFaceHp!==null;
  let ice=hasIceFaceProp?Math.max(0,pokemon.iceFaceHp!):0;
  const bodyHp=old-(old>0?ice:0);
  let bodyMax=max-(hasIceFaceProp?2:0);
  const priorBodyHp=bodyHp;

  if(delta>0){
    delta=Math.min(delta,Math.max(0,hpRoom));
  }

  // 2. Ice Face shield absorption (battle_routes.php:2927-2945).
  let iceFacePlan:Extract<ApplyHpPlan,{kind:'apply'}>['iceFace']=null;
  if(delta<0&&old>0&&ice>0&&participantKey){
    const absorbed=Math.min(ice,-delta);
    ice-=absorbed;
    delta+=absorbed;
    const broke=ice===0;
    if(broke&&brokenIceBodyMax!==null){
      bodyMax=brokenIceBodyMax;
    }
    iceFacePlan={
      absorbed,
      nextIceFaceHp:ice,
      breakForm:broke?'eiscue-no-ice':null,
      setIceBrokenRound:broke?round:null,
    };
  }

  // 3. surviveMoveKO floor check (battle_routes.php:2948-2960).
  const surviveKoTriggerRequested=Boolean(
    participant&&directEffect!==null&&delta<0&&old>0&&bodyHp+delta<=0&&floor===0,
  );
  if(surviveKoTriggerRequested&&surviveMoveKoTriggered){
    floor=1;
  }

  // 4. Clamp body HP (battle_routes.php:2961).
  const minBound=delta<0?Math.min(bodyHp,floor):0;
  const bodyHpWrite=Math.max(minBound,Math.min(bodyMax,bodyHp+delta));

  // 5. Shadow wounds (battle_routes.php:2962-2968).
  const shadowWounds=shadow&&!isMega?Math.max(0,priorBodyHp-bodyHpWrite):0;

  // 6. Clear potionStabilization when alive/KO flips (battle_routes.php:2969-2971).
  const clearPotionStabilization=
    ((bodyHpWrite>0)!==(old>0))
    &&pokemon.battleProfile!==null
    &&pokemon.battleProfile!==undefined
    &&Object.prototype.hasOwnProperty.call(pokemon.battleProfile,'potionStabilization');

  // 7. Re-add remaining ice shield when still alive (battle_routes.php:2973).
  const nextHp=bodyHpWrite>0?bodyHpWrite+ice:bodyHpWrite;

  // 8. Combat effect updates for active participant (battle_routes.php:2974-3004).
  let nextCombatEffect:HpCombatEffect|null=null;
  let closeoutFaint:Extract<ApplyHpPlan,{kind:'apply'}>['closeoutFaint']=null;

  if(participantKey&&participant){
    const effect:HpCombatEffect={...(state.combatEffects?.[participantKey]??{})};
    if(iceFacePlan){
      effect.iceFaceHp=iceFacePlan.nextIceFaceHp;
      if(iceFacePlan.setIceBrokenRound!==null){
        effect.iceBrokenRound=iceFacePlan.setIceBrokenRound;
      }
    }
    let priorLethal=effect.lethalHp??0;
    if(shadowWounds>0){
      priorLethal+=shadowWounds;
      effect.shadowLethalHp=(effect.shadowLethalHp??0)+shadowWounds;
    }else if((lethal||(shadow&&isMega))&&nextHp<old){
      priorLethal+=old-nextHp;
    }
    if(nextHp<old){
      const priorDamage=effect.damageTaken;
      effect.damageTaken={
        round,
        count:priorDamage?.round===round?Math.min(4,priorDamage.count+1):1,
      };
    }
    if(priorLethal>0){
      effect.lethalHp=Math.min(priorLethal,Math.max(0,max-nextHp));
    }
    if(nextHp>old&&effect.schoolingDue!==undefined&&effect.schoolingDue!==null){
      delete effect.schoolingDue;
      effect.schoolingCancelled=true;
    }
    if(nextHp*2>max){
      delete effect.schoolingCancelled;
    }
    if(nextHp===0){
      if(old>0){
        delete effect.potionTreatment;
        delete effect.stabilized;
        closeoutFaint={
          team:String(participant.team??''),
          pokemonId:id,
          round,
        };
      }
      delete effect.schoolingDue;
      delete effect.charge;
    }
    nextCombatEffect=effect;
  }

  // 9. Illusion break on HP loss (battle_routes.php:3005-3009).
  const clearIllusionKeys:string[]=[];
  if(nextHp<old&&state.illusions&&Object.keys(state.illusions).length>0){
    for(const [k,member] of Object.entries(state.participants)){
      if(member?.pokemonId===id){
        clearIllusionKeys.push(k);
      }
    }
  }

  // 10. Held item hooks (battle_routes.php:3010-3027).
  const consumeHeldBerry=nextHp<old&&Boolean(pokemon.consumeHeld);
  const queuedSwitchEffects=
    nextHp<old&&nextHp>0&&participant
      ?(pokemon._heldEffects??[]).filter((h)=>h.kind==='switcher'&&h.recipient==='holder')
      :[];
  const triggerAutoBerry=nextHp<old&&nextHp>0&&Boolean(participant);
  const superEffectiveStatsTriggerRequested=Boolean(
    participant&&!surviveMoveKoTriggered&&directEffect!==null&&directEffect>0&&nextHp>0&&nextHp<old,
  );
  const clearChargeKeys:string[]=[];
  if(nextHp===0){
    for(const [k,member] of Object.entries(state.participants)){
      if(member?.pokemonId===id){
        clearChargeKeys.push(k);
      }
    }
  }

  return {
    kind:'apply',
    participantKey,
    pokemonId:id,
    before:old,
    after:nextHp,
    delta:nextHp-old,
    bodyHpWrite,
    iceFace:iceFacePlan,
    floorApplied:floor,
    shadowWounds,
    clearPotionStabilization,
    surviveKoTriggerRequested,
    superEffectiveStatsTriggerRequested,
    nextCombatEffect,
    clearIllusionKeys,
    clearChargeKeys,
    closeoutFaint,
    consumeHeldBerry,
    queuedSwitchEffects,
    triggerAutoBerry,
  };
}
