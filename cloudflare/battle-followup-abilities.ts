// Pure TypeScript port of all 6 functions from public/api/battle_followup_abilities.php:
//   1. pokelar_battle_offer_dance                -> planOfferDance
//   2. pokelar_battle_apply_dance                -> planApplyDance
//   3. pokelar_battle_liquid_ooze                -> planLiquidOoze
//   4. pokelar_battle_liquid_ooze_strength_sap   -> planLiquidOozeStrengthSap
//   5. pokelar_battle_liquid_ooze_seed           -> planLiquidOozeSeed
//   6. pokelar_battle_liquid_ooze_round          -> planLiquidOozeRound
//
// Zero DB/PDO/D1/network/filesystem/RNG access. Never mutates inputs.
// Reuses battle-dance-and-maneuvers.ts and existing cloudflare helpers.

import {effectiveBattleSuccesses,typeKey,type BattleRoll} from './battle-rules.ts';
import {abilitySlugs} from './battle-held.ts';
import {battleMechanics,type ProtectionMoveRules} from './battle-protection.ts';
import {breaksAbilityEffects} from './battle-attack-effectiveness.ts';
import {
  buildDanceOptions,
  isDanceMove,
  sanitizeDanceMoveCopy,
} from './battle-dance-and-maneuvers.ts';
import {targetCandidates,targetLimit,targetMode,type TargetMode} from './battle-targets.ts';
import {
  resolveEffectiveMove,
  type EffectiveMoveAttacker,
  type EffectiveMoveInput,
  type EffectiveMoveState,
} from './battle-effective-move.ts';
import {
  resolveRedirectTargets,
  type RedirectCard,
  type RedirectParticipant,
} from './battle-redirect-targets.ts';

type AbilityRef=string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean};

const LIQUID_OOZE_SLUGS=['liquid-ooze','melma'] as const;
const DANCER_SLUGS=['dancer','sincrodanza'] as const;
const DRAIN_GUARD_SLUGS=['magic-guard','magicscudo','wonder-guard','magidifesa'] as const;
const DRAIN_DESCRIPTION_PATTERN=/recupera.*metà del danno inflitto/u;

function hasAnyAbility(
  abilities:readonly AbilityRef[]|undefined,
  targets:readonly string[]
):boolean{
  const owned=new Set(abilitySlugs(abilities));
  return targets.some((slug)=>owned.has(slug));
}

function hasType(types:string|null|undefined,expected:string):boolean{
  return String(types??'')
    .split(/[\s/,;|]+/u)
    .some((part)=>part!==''&&typeKey(part)===expected);
}

function areaTargets(
  participants:Readonly<Record<string,{team:string}>>,
  sourceTeam:string,
  candidates:readonly string[],
  limit:number
):string[]{
  const enemies=candidates.filter((key)=>participants[key]?.team!==sourceTeam);
  const seen=new Set<string>();
  const ordered:string[]=[];
  for(const key of [...enemies,...candidates]){
    if(!seen.has(key)){
      seen.add(key);
      ordered.push(key);
    }
  }
  return ordered.slice(0,Math.max(0,Math.trunc(limit)));
}

function parseTargetLimit(derived:Readonly<Record<string,number>>|undefined,rank?:string):number{
  if(derived&&typeof derived.targetLimit==='number'&&Number.isFinite(derived.targetLimit)){
    return Math.trunc(derived.targetLimit);
  }
  return targetLimit({rank,derived:derived?{...derived}:undefined});
}

function seedPairKey(victimKey:string,sourceKey:string):string{
  return `${victimKey}=>${sourceKey}`;
}

export type FollowupParticipant={
  key:string;
  name:string;
  team:string;
  trainerId:number|null;
  pokemonId:number|null;
  active?:boolean;
  visible?:boolean;
  isPokemon?:boolean;
  inArena?:boolean;
  manualOutOfRange?:boolean;
  outOfRange?:readonly string[];
};

export type FollowupCard={
  dbId?:number|null;
  hpCurrent:number;
  hpMax?:number;
  willCurrent?:number;
  types?:string|null;
  rank?:string;
  abilities?:readonly AbilityRef[];
  derived?:Readonly<Record<string,number>>;
  heldEffects?:readonly {kind?:string;moveSlug?:string;moveType?:string}[];
  formName?:string|null;
  species?:string|null;
  weightKg?:number|null;
  abilityWeight?:number|null;
};

export type FollowupMoveRules=ProtectionMoveRules&{
  slug?:string;
  name_en?:string;
  name_it?:string;
  target?:string;
  effect_description?:string|null;
};

export type FollowupCombatEffect={
  danceRound?:number|null;
  dance?:DanceOffer;
  oozeSeed?:Readonly<Record<string,boolean>>;
};

export type FollowupState={
  round:number;
  official?:boolean;
  participants:Readonly<Record<string,FollowupParticipant>>;
  combatEffects?:Readonly<Record<string,FollowupCombatEffect>>;
};

export type DanceOffer={
  options:Record<string,string>;
  targets:string[];
  move:Record<string,unknown>;
  roll:BattleRoll;
  name:string;
};

export type DancePendingDecision={
  kind:'dancerChoice';
  participantKey:string;
  options:Record<string,string>;
  targets:string[];
  moveName:string;
};

export type OfferDanceResult={
  triggered:boolean;
  offers:Record<string,DanceOffer>;
  combatEffectPatches:Record<string,{danceRound:number;dance:DanceOffer}>;
  pendingDecisions:DancePendingDecision[];
  skipped:Array<{key:string;reason:'same_actor'|'no_dancer'|'already_danced_round'|'no_live_targets'}>;
};

/**
 * 1. Pure port of pokelar_battle_offer_dance (lines 4-31).
 * Preserves participant iteration order, 1x-per-round danceRound cap,
 * live-target filtering, area enemy-first targetLimit slicing, and option labels.
 */
export function planOfferDance(opts:{
  state:FollowupState;
  pending:{key:string;move:Record<string,unknown>;roll:BattleRoll};
  rules:FollowupMoveRules;
  /** Pre-resolved ability lists per participant key (in roster iteration order). */
  rosterAbilities:Readonly<Record<string,readonly AbilityRef[]>>;
  /** Live card snapshot per pokemonId (for hpCurrent and area targetLimit). */
  cardsByPokemonId:Readonly<Record<string,FollowupCard|undefined>>;
  /** Optional precomputed target candidates per dancer key (bypasses targetCandidates). */
  candidatesByKey?:Readonly<Record<string,readonly string[]>>;
  /** Optional visibility predicate for targetCandidates (defaults to p.visible !== false). */
  visible?:(p:{visible:boolean;key:string;team:string;active:boolean;isPokemon:boolean;trainerId:number|null})=>boolean;
}):OfferDanceResult{
  const {state,pending,rules,rosterAbilities,cardsByPokemonId,candidatesByKey}=opts;
  const offers:Record<string,DanceOffer>={};
  const combatEffectPatches:Record<string,{danceRound:number;dance:DanceOffer}>={};
  const pendingDecisions:DancePendingDecision[]=[];
  const skipped:OfferDanceResult['skipped']=[];

  if(!isDanceMove(rules.name_en??'')){
    return {triggered:false,offers,combatEffectPatches,pendingDecisions,skipped};
  }

  const mode:TargetMode=targetMode(rules.target??'',rules.slug??'');
  const participantNames:Record<string,string>={};
  for(const [k,member] of Object.entries(state.participants)){
    participantNames[k]=member.name;
  }

  const fieldParticipants:Record<string,{
    visible:boolean;key:string;team:string;active:boolean;isPokemon:boolean;trainerId:number|null;
    inArena?:boolean;hpCurrent?:number;manualOutOfRange?:boolean;outOfRange?:string[];
  }>={};
  for(const [k,member] of Object.entries(state.participants)){
    const card=member.pokemonId!==null?cardsByPokemonId[String(member.pokemonId)]:undefined;
    fieldParticipants[k]={
      visible:member.visible!==false,
      key:member.key,
      team:member.team,
      active:Boolean(member.active),
      isPokemon:member.isPokemon??(member.pokemonId!==null),
      trainerId:member.trainerId,
      inArena:member.inArena,
      hpCurrent:card?.hpCurrent??0,
      manualOutOfRange:member.manualOutOfRange,
      outOfRange:member.outOfRange?[...member.outOfRange]:undefined,
    };
  }
  const visibleFn=opts.visible??((p:{visible:boolean})=>p.visible);

  for(const [key,abilities] of Object.entries(rosterAbilities)){
    if(key===pending.key){
      skipped.push({key,reason:'same_actor'});
      continue;
    }
    if(!hasAnyAbility(abilities,DANCER_SLUGS)){
      skipped.push({key,reason:'no_dancer'});
      continue;
    }
    if(state.combatEffects?.[key]?.danceRound===state.round){
      skipped.push({key,reason:'already_danced_round'});
      continue;
    }
    const participant=state.participants[key];
    if(!participant)continue;

    const rawCandidates=candidatesByKey&&Object.hasOwn(candidatesByKey,key)
      ?[...candidatesByKey[key]]
      :targetCandidates(
          {participants:fieldParticipants,official:Boolean(state.official)},
          fieldParticipants[key],
          mode,
          visibleFn
        );

    let targets=rawCandidates.filter((targetKey)=>{
      const targetMember=state.participants[targetKey];
      if(!targetMember||targetMember.pokemonId===null)return false;
      const targetCard=cardsByPokemonId[String(targetMember.pokemonId)];
      return (targetCard?.hpCurrent??0)>0;
    });
    if(targets.length===0){
      skipped.push({key,reason:'no_live_targets'});
      continue;
    }
    if(mode==='area'){
      const dancerCard=participant.pokemonId!==null
        ?cardsByPokemonId[String(participant.pokemonId)]
        :undefined;
      const limit=dancerCard?.derived?.targetLimit!==undefined
        ?Math.trunc(dancerCard.derived.targetLimit)
        :1;
      targets=areaTargets(state.participants,participant.team,targets,limit);
    }

    const options=buildDanceOptions({mode,targets,participantNames});
    const offer:DanceOffer={
      options,
      targets,
      move:{...pending.move},
      roll:{...pending.roll,faces:[...(pending.roll.faces??[])]},
      name:String(rules.name_it??''),
    };
    offers[key]=offer;
    combatEffectPatches[key]={danceRound:state.round,dance:offer};
    pendingDecisions.push({
      kind:'dancerChoice',
      participantKey:key,
      options:{...options},
      targets:[...targets],
      moveName:offer.name,
    });
  }

  return {
    triggered:pendingDecisions.length>0,
    offers,
    combatEffectPatches,
    pendingDecisions,
    skipped,
  };
}

export type PendingDanceMoveAction={
  id:string|null;
  key:string;
  trainerId:number|null;
  kind:'move';
  label:string;
  targets:string[];
  originalTargets:string[];
  roll:BattleRoll;
  move:Record<string,unknown>;
  freeDance:true;
};

export type ApplyDancePendingDecision=
  |{kind:'randomTarget';participantKey:string;candidates:string[]}
  |{kind:'pendingActionId';participantKey:string}
  |{kind:'redirectChoice';participantKey:string;reason:string;candidates:string[]};

export type ApplyDanceResult=
  |{status:'skipped';clearDanceKey:string}
  |{status:'error';reason:string}
  |{status:'pending_decision';pendingDecisions:ApplyDancePendingDecision[]}
  |{
    status:'queued';
    clearDanceKey:string;
    pendingAction:PendingDanceMoveAction;
    redirected:boolean;
    effectiveMove:EffectiveMoveInput;
    pendingDecisions:ApplyDancePendingDecision[];
  };

/**
 * 2. Pure port of pokelar_battle_apply_dance (lines 33-65).
 * Never calls RNG or mutates input; emits pending decisions if `choice==='random'`
 * has no supplied target/index or if redirect resolution requires Master choice.
 */
export function planApplyDance(opts:{
  state:FollowupState;
  participant:FollowupParticipant;
  pokemon:FollowupCard;
  rules:FollowupMoveRules;
  choice:string;
  cardsByPokemonId:Readonly<Record<string,FollowupCard|undefined>>;
  /** Caller-supplied outcome when choice==='random' (replaces array_rand). */
  randomTarget?:string;
  randomIndex?:number;
  /** Caller-supplied id for the queued pending action (replaces random_bytes). */
  pendingId?:string|null;
  /** Optional state for resolveEffectiveMove (terrain/weather/closeout). */
  effectiveMoveState?:EffectiveMoveState;
  /** Optional redirect effects map for resolveRedirectTargets. */
  redirectEffects?:Readonly<Record<string,{round?:number;slug?:string}>>;
  /** Optional per-target targetability predicate for redirect resolution. */
  canBeRedirectedTo?:Readonly<Record<string,boolean>>;
}):ApplyDanceResult{
  const {state,participant,pokemon,rules,choice,cardsByPokemonId}=opts;
  const dance=state.combatEffects?.[participant.key]?.dance;
  if(!dance){
    return {status:'error',reason:'Nessuna Sincrodanza disponibile.'};
  }
  if(choice==='skip'){
    return {status:'skipped',clearDanceKey:participant.key};
  }

  let resolvedChoice=choice;
  if(choice==='random'){
    if(opts.randomTarget!==undefined){
      if(!dance.targets.includes(opts.randomTarget)){
        return {status:'error',reason:'Bersaglio estratto non valido.'};
      }
      resolvedChoice=opts.randomTarget;
    }else if(opts.randomIndex!==undefined){
      const idx=Math.trunc(opts.randomIndex);
      if(idx<0||idx>=dance.targets.length){
        return {status:'error',reason:'Indice del bersaglio estratto non valido.'};
      }
      resolvedChoice=dance.targets[idx];
    }else{
      return {
        status:'pending_decision',
        pendingDecisions:[{
          kind:'randomTarget',
          participantKey:participant.key,
          candidates:[...dance.targets],
        }],
      };
    }
  }

  let targets=resolvedChoice==='all'?[...dance.targets]:[resolvedChoice];
  if(targetMode(rules.target??'',rules.slug??'')==='enemies'){
    const limit=parseTargetLimit(pokemon.derived,pokemon.rank);
    targets=targets.slice(0,Math.max(0,limit));
  }

  for(const targetKey of targets){
    const member=state.participants[targetKey];
    const card=member&&member.pokemonId!==null
      ?cardsByPokemonId[String(member.pokemonId)]
      :undefined;
    if(!member||!member.active||(card?.hpCurrent??0)<=0){
      return {status:'error',reason:'Il bersaglio non è più in campo.'};
    }
  }

  const move=sanitizeDanceMoveCopy(dance.move);
  const attacker:EffectiveMoveAttacker={
    dbId:pokemon.dbId??participant.pokemonId,
    types:pokemon.types,
    formName:pokemon.formName,
    species:pokemon.species,
    weightKg:pokemon.weightKg,
    abilityWeight:pokemon.abilityWeight,
    abilities:pokemon.abilities,
    heldEffects:pokemon.heldEffects,
  };
  const effectiveMove=resolveEffectiveMove({
    state:opts.effectiveMoveState??{},
    move:move as EffectiveMoveInput,
    rules:{
      ...rules,
      mechanicsProfile:rules.mechanicsProfile?{mechanics:rules.mechanicsProfile.mechanics as readonly {kind:string;[key:string]:unknown}[]}:undefined,
    },
    attacker,
  });

  const redirectParticipants:Array<{member:RedirectParticipant;card:RedirectCard|null;canBeTargeted?:boolean}>=
    Object.values(state.participants).map((member)=>{
      const rawCard=member.pokemonId!==null?(cardsByPokemonId[String(member.pokemonId)]??null):null;
      return {
        member:{
          key:member.key,
          team:member.team,
          active:member.active,
          pokemonId:member.pokemonId,
          manualOutOfRange:member.manualOutOfRange,
        },
        card:rawCard?{hpCurrent:rawCard.hpCurrent,types:rawCard.types??undefined,abilities:rawCard.abilities}:null,
        canBeTargeted:opts.canBeRedirectedTo?.[member.key],
      };
    });

  const redirect=resolveRedirectTargets({
    round:state.round,
    source:{
      key:participant.key,
      team:participant.team,
      active:participant.active,
      pokemonId:participant.pokemonId,
      manualOutOfRange:participant.manualOutOfRange,
    },
    sourceOutOfRange:participant.outOfRange,
    attacker:{
      hpCurrent:pokemon.hpCurrent,
      types:pokemon.types??undefined,
      abilities:pokemon.abilities,
    },
    move:{
      type:typeof effectiveMove.type==='string'?effectiveMove.type:undefined,
      category:typeof effectiveMove.category==='string'?effectiveMove.category:undefined,
    },
    ruleSlug:rules.slug,
    ruleTarget:rules.target,
    targets,
    participants:redirectParticipants,
    redirectEffects:opts.redirectEffects,
  });

  if(!redirect.ok){
    return {
      status:'pending_decision',
      pendingDecisions:[{
        kind:'redirectChoice',
        participantKey:participant.key,
        reason:redirect.reason,
        candidates:redirect.candidates,
      }],
    };
  }

  const copiedSuccesses=effectiveBattleSuccesses(dance.roll);
  const roll:BattleRoll={
    mode:'successes',
    pool:0,
    difficulty:1,
    automatic:0,
    faces:[],
    successes:copiedSuccesses,
    passed:copiedSuccesses>=1,
    formula:'Sincrodanza · precisione copiata',
  };

  const pendingDecisions:ApplyDancePendingDecision[]=[];
  const pendingId=opts.pendingId??null;
  if(pendingId===null){
    pendingDecisions.push({kind:'pendingActionId',participantKey:participant.key});
  }

  const finalTargets=[...redirect.targets];
  return {
    status:'queued',
    clearDanceKey:participant.key,
    pendingAction:{
      id:pendingId,
      key:participant.key,
      trainerId:participant.trainerId,
      kind:'move',
      label:`Sincrodanza · ${dance.name}`,
      targets:finalTargets,
      originalTargets:[...finalTargets],
      roll,
      move,
      freeDance:true,
    },
    redirected:redirect.redirected,
    effectiveMove,
    pendingDecisions,
  };
}

export type LiquidOozeHpChange={
  kind:'damage'|'blocked';
  sourceKey:string;
  pokemonId:number;
  delta:number;
  before?:number;
  after?:number;
  ignoreProtection:boolean;
  seed:boolean;
  reason?:'magic_or_wonder_guard';
};

/**
 * 3. Pure port of pokelar_battle_liquid_ooze (lines 67-78).
 * Returns null when Melma does not trigger (caller may heal normally).
 * Returns kind:'blocked' with delta:0 when Magic Guard / Wonder Guard blocks the
 * backlash — matching PHP returning ['before','after','delta'=>0] (non-null!).
 */
export function planLiquidOoze(opts:{
  source:Pick<FollowupParticipant,'key'|'pokemonId'>;
  target:Pick<FollowupCard,'abilities'>;
  attacker:Pick<FollowupCard,'abilities'|'hpCurrent'>|null|undefined;
  rules:FollowupMoveRules;
  /** Actual HP lost by the target (PS effettivamente persi). */
  lost:number;
}):LiquidOozeHpChange|null{
  const {source,target,attacker,rules,lost}=opts;
  const seed=battleMechanics(rules,'leechSeed').length>0;
  if(
    !hasAnyAbility(target.abilities,LIQUID_OOZE_SLUGS)
    ||lost<(seed?1:2)
    ||!source.pokemonId
  ){
    return null;
  }
  const hasDrain=battleMechanics(rules,'drain').length>0
    ||DRAIN_DESCRIPTION_PATTERN.test(String(rules.effect_description??''));
  if(!seed&&!hasDrain){
    return null;
  }
  const attackerCard=attacker??{abilities:[],hpCurrent:0};
  if(breaksAbilityEffects({abilities:abilitySlugs(attackerCard.abilities)})){
    return null;
  }
  if(hasAnyAbility(attackerCard.abilities,DRAIN_GUARD_SLUGS)){
    return {
      kind:'blocked',
      sourceKey:source.key,
      pokemonId:source.pokemonId,
      delta:0,
      before:attackerCard.hpCurrent,
      after:attackerCard.hpCurrent,
      ignoreProtection:true,
      seed,
      reason:'magic_or_wonder_guard',
    };
  }
  return {
    kind:'damage',
    sourceKey:source.key,
    pokemonId:source.pokemonId,
    delta:-(seed?lost:Math.trunc(lost/2)),
    ignoreProtection:true,
    seed,
  };
}

export type WillChange={
  key:string;
  pokemonId:number|null;
  before:number;
  after:number;
  spentLast:boolean;
};

export type StrengthSapOozeResult=
  |{status:'none'}
  |{status:'error';reason:string}
  |{
    status:'applied';
    willChange:WillChange;
    amount:0|1;
    hpChange:{sourceKey:string;pokemonId:number;delta:-1;ignoreProtection:false}|null;
    /** True so callers (like v6 strength-sap) do NOT double-spend Will. */
    skipFieldSpend:true;
    message:string;
  };

/**
 * 4. Pure port of pokelar_battle_liquid_ooze_strength_sap (lines 80-93).
 * Preserves Will cost (1), spentLast flag, Magic/Wonder Guard blocking damage
 * (while still spending Will!), and skipFieldSpend to prevent double Will debit.
 */
export function planLiquidOozeStrengthSap(opts:{
  source:Pick<FollowupParticipant,'key'|'pokemonId'>;
  sourceWillCurrent:number;
  attacker:Pick<FollowupCard,'abilities'>|null|undefined;
  target:Pick<FollowupCard,'hpCurrent'|'abilities'>|null|undefined;
}):StrengthSapOozeResult{
  const {source,sourceWillCurrent,attacker,target}=opts;
  if(
    !target
    ||target.hpCurrent<=0
    ||!attacker
    ||!source.pokemonId
    ||!hasAnyAbility(target.abilities,LIQUID_OOZE_SLUGS)
    ||breaksAbilityEffects({abilities:abilitySlugs(attacker.abilities)})
  ){
    return {status:'none'};
  }
  if(sourceWillCurrent<1){
    return {status:'error',reason:'Assorbiforza richiede un punto Volontà.'};
  }
  const after=sourceWillCurrent-1;
  const blocked=hasAnyAbility(attacker.abilities,DRAIN_GUARD_SLUGS);
  return {
    status:'applied',
    willChange:{
      key:source.key,
      pokemonId:source.pokemonId,
      before:sourceWillCurrent,
      after,
      spentLast:after===0,
    },
    amount:blocked?0:1,
    hpChange:blocked
      ?null
      :{sourceKey:source.key,pokemonId:source.pokemonId,delta:-1,ignoreProtection:false},
    skipFieldSpend:true,
    message:'Melma · la cura diventa danno',
  };
}

export type LiquidOozeSeedResult=
  |{status:'none';reason:'dead_target'|'no_liquid_ooze'|'grass_immune'}
  |{status:'already_seeded'}
  |{status:'error';reason:string}
  |{
    status:'seeded';
    willChange:WillChange;
    oozeSeedPatch:{victimKey:string;sourceKey:string;value:true};
  };

/**
 * 5. Pure port of pokelar_battle_liquid_ooze_seed (lines 95-107).
 * Preserves Grass immunity, double-activation guard (already_seeded without
 * spending Will), Will cost (1), and spentLast flag.
 */
export function planLiquidOozeSeed(opts:{
  state:Pick<FollowupState,'combatEffects'>;
  source:Pick<FollowupParticipant,'key'|'pokemonId'>;
  sourceWillCurrent:number;
  victim:Pick<FollowupParticipant,'key'|'pokemonId'>;
  victimCard:Pick<FollowupCard,'hpCurrent'|'abilities'|'types'>|null|undefined;
}):LiquidOozeSeedResult{
  const {state,source,sourceWillCurrent,victim,victimCard}=opts;
  if(!victimCard||victimCard.hpCurrent<=0){
    return {status:'none',reason:'dead_target'};
  }
  if(!hasAnyAbility(victimCard.abilities,LIQUID_OOZE_SLUGS)){
    return {status:'none',reason:'no_liquid_ooze'};
  }
  if(hasType(victimCard.types,'grass')){
    return {status:'none',reason:'grass_immune'};
  }
  if(state.combatEffects?.[victim.key]?.oozeSeed?.[source.key]){
    return {status:'already_seeded'};
  }
  if(sourceWillCurrent<1){
    return {status:'error',reason:'Parassiseme richiede un punto Volontà.'};
  }
  const after=sourceWillCurrent-1;
  return {
    status:'seeded',
    willChange:{
      key:source.key,
      pokemonId:source.pokemonId,
      before:sourceWillCurrent,
      after,
      spentLast:after===0,
    },
    oozeSeedPatch:{victimKey:victim.key,sourceKey:source.key,value:true},
  };
}

export type RoundOozeHpChange={
  victimKey:string;
  sourceKey:string;
  pokemonId:number;
  phase:'drain_victim'|'transfer_source';
  rawDelta:number;
  appliedDelta:number;
  before:number;
  after:number;
  ignoreProtection:true;
  inverse:boolean;
};

export type RoundOozePendingDecision={
  kind:'roll';
  pairKey:string;
  victimKey:string;
  sourceKey:string;
  mode:'digital';
  pool:2;
  formula:'Parassiseme';
};

export type RoundOozeResult={
  hpChanges:RoundOozeHpChange[];
  events:string[];
  pendingDecisions:RoundOozePendingDecision[];
  skipped:Array<{victimKey:string;sourceKey:string;reason:string}>;
  nextHpByPokemonId:Record<string,number>;
};

/**
 * 6. Pure port of pokelar_battle_liquid_ooze_round (lines 109-132).
 * Iterates participants and oozeSeed entries in insertion order, tracks running
 * HP across chained seeds, requires caller-supplied roll results (emits pending
 * roll decisions if absent), honors actualLosses overrides, breaksAbilityEffects,
 * and Magic/Wonder Guard blocking inverse Melma backlash.
 */
export function planLiquidOozeRound(opts:{
  state:FollowupState;
  cardsByPokemonId:Readonly<Record<string,FollowupCard|undefined>>;
  /** Roll results keyed by `${victimKey}=>${sourceKey}`. */
  rolls?:Readonly<Record<string,Pick<BattleRoll,'successes'>>>;
  /** Actual HP lost by victim per pair key `${victimKey}=>${sourceKey}` (after clamping/shields). */
  actualLosses?:Readonly<Record<string,number>>;
}):RoundOozeResult{
  const {state,cardsByPokemonId,rolls={},actualLosses={}}=opts;
  const hpByPokemonId:Record<string,number>={};
  for(const [id,card] of Object.entries(cardsByPokemonId)){
    if(card)hpByPokemonId[id]=card.hpCurrent;
  }

  const hpChanges:RoundOozeHpChange[]=[];
  const events:string[]=[];
  const pendingDecisions:RoundOozePendingDecision[]=[];
  const skipped:RoundOozeResult['skipped']=[];

  for(const [victimKey,victim] of Object.entries(state.participants)){
    if(!victim.active||!victim.pokemonId)continue;
    const seeds=state.combatEffects?.[victimKey]?.oozeSeed;
    if(!seeds)continue;

    for(const sourceKey of Object.keys(seeds)){
      const source=state.participants[sourceKey];
      if(!source||!source.active||!source.pokemonId){
        skipped.push({victimKey,sourceKey,reason:'inactive_source'});
        continue;
      }
      const targetId=String(victim.pokemonId);
      const sourceId=String(source.pokemonId);
      const targetCard=cardsByPokemonId[targetId];
      const sourceCard=cardsByPokemonId[sourceId];
      const targetHp=hpByPokemonId[targetId]??0;
      const sourceHp=hpByPokemonId[sourceId]??0;
      if(!targetCard||!sourceCard||targetHp<=0||sourceHp<=0){
        skipped.push({victimKey,sourceKey,reason:'ko_participant'});
        continue;
      }

      const pairKey=seedPairKey(victimKey,sourceKey);
      if(!Object.hasOwn(rolls,pairKey)){
        pendingDecisions.push({
          kind:'roll',
          pairKey,
          victimKey,
          sourceKey,
          mode:'digital',
          pool:2,
          formula:'Parassiseme',
        });
        continue;
      }

      const successes=Math.max(0,Math.trunc(rolls[pairKey].successes??0));
      if(successes<=0){
        skipped.push({victimKey,sourceKey,reason:'zero_successes'});
        continue;
      }

      const rawLoss=Object.hasOwn(actualLosses,pairKey)
        ?Math.max(0,Math.trunc(actualLosses[pairKey]))
        :Math.min(targetHp,successes);
      const victimAfter=Math.max(0,targetHp-Math.min(targetHp,rawLoss));
      const actualLoss=Object.hasOwn(actualLosses,pairKey)
        ?rawLoss
        :Math.max(0,targetHp-victimAfter);

      hpChanges.push({
        victimKey,
        sourceKey,
        pokemonId:victim.pokemonId,
        phase:'drain_victim',
        rawDelta:-successes,
        appliedDelta:-actualLoss,
        before:targetHp,
        after:victimAfter,
        ignoreProtection:true,
        inverse:false,
      });
      hpByPokemonId[targetId]=victimAfter;

      if(actualLoss<=0){
        skipped.push({victimKey,sourceKey,reason:'zero_actual_loss'});
        continue;
      }

      const inverse=hasAnyAbility(targetCard.abilities,LIQUID_OOZE_SLUGS)
        &&!breaksAbilityEffects({abilities:abilitySlugs(sourceCard.abilities)});
      if(inverse&&hasAnyAbility(sourceCard.abilities,DRAIN_GUARD_SLUGS)){
        skipped.push({victimKey,sourceKey,reason:'magic_or_wonder_guard'});
        continue;
      }

      const rawTransfer=inverse?-actualLoss:actualLoss;
      const sourceBefore=hpByPokemonId[sourceId];
      const maxHp=sourceCard.hpMax;
      const sourceAfter=inverse
        ?Math.max(0,sourceBefore-actualLoss)
        :(typeof maxHp==='number'?Math.min(maxHp,sourceBefore+actualLoss):sourceBefore+actualLoss);
      const appliedTransfer=sourceAfter-sourceBefore;

      hpChanges.push({
        victimKey,
        sourceKey,
        pokemonId:source.pokemonId,
        phase:'transfer_source',
        rawDelta:rawTransfer,
        appliedDelta:appliedTransfer,
        before:sourceBefore,
        after:sourceAfter,
        ignoreProtection:true,
        inverse,
      });
      hpByPokemonId[sourceId]=sourceAfter;

      const deltaText=appliedTransfer>=0?`+${appliedTransfer}`:`${appliedTransfer}`;
      events.push(`${source.name} · ${inverse?'Melma':'Parassiseme'} · ${deltaText} PS`);
    }
  }

  return {
    hpChanges,
    events,
    pendingDecisions,
    skipped,
    nextHpByPokemonId:hpByPokemonId,
  };
}
