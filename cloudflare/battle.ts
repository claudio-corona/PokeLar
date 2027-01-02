import {planAutoMoveStep,type AutoPending} from './battle-automation-planner.ts';
import {validateRecallMember,findLineupTrainer,planDeployQuote,planLineupCost,validateOfficialLineup} from './battle-lineup-and-deploy.ts';
import {planImposter} from './battle-identity-abilities.ts';
import {planFieldApply} from './battle-field-apply.ts';
import {progressionRankIndex,calculateDerivedStats} from './battle-progression-helpers.ts';
import {planSchoolingArrival,planIceWeather,planFormRound} from './battle-form-abilities.ts';
import {formOffsets,nextRomeMidnight,resolveBattleForm} from './battle-form-catalog.ts';
import {V6_AILMENTS} from './battle-v6-healing.ts';
import {planCatalogStartRound,planCatalogApply,type CatalogDelayedConditionRecord,planCatalogShieldContact,type CatalogShieldContactSpec} from './battle-catalog-effects.ts';
import {evaluateProfileShield,type ProfileShieldRecord,type ProfileShieldRule} from './battle-field-profiles.ts';
import {buildAbilityChoices} from './battle-ability-choices-planner.ts';
import {planCloseoutSacrifice} from './battle-closeout-apply.ts';
import {planCommanderScan,planPairCommander,planReleaseCommander,type CommanderCombatEffect,type CommanderCard,getActiveShield,planShieldAttempt,type ShieldAttemptRecord} from './battle-commander-and-shields.ts';
import {planItemLeftovers,isManualDamageAllowed} from './battle-item-held-round.ts';
import {planAutoBerry} from './battle-held-events-planner.ts';
import {planEatBerry,planApplyBerry,type BerryCombatEffects} from './battle-held-berries-planner.ts';
import {areBattleAbilitiesReady as abilitiesReady,planSelectAbility,buildAbilitySelectionView,type AbilitySelectionPokemonRow} from './battle-ability-selection-planner.ts';
import {planCloseoutEncore,enforceCloseoutEncore,type CloseoutEncoreStep,planCloseoutSleepTalk,planCloseoutLifeDewRound} from './battle-closeout-runtime.ts';
import {planApplyMoveEffect,planEntryHazards,planAbilityWeather,planSetWeather} from './battle-field-events.ts';
import {planExtremeWeatherDamage,planRoundStatAbilities,planRoundAbilityOrder,planTruantTurn,checkCannotSwitch,
  type MoodyStat,type RoundAbilityCard} from './battle-round-abilities.ts';
import {planOfferDance,planApplyDance,planLiquidOoze,planLiquidOozeStrengthSap,type DanceOffer} from './battle-followup-abilities.ts';
import {planChooseAbility} from './battle-ability-choices.ts';
import {isDanceMove} from './battle-dance-and-maneuvers.ts';
import {wildIds,wildCards,wildGuard,wildVitals,planWildCapture,requireCapturable,type WildCards} from './battle-wild.ts';
import {wildEntry} from './team.ts';
import {planTeamScene,teamLockArgs,teamUnlockedSQL} from './team-scene.ts';
import {appendInventory,type ComponentSnapshot} from './inventory.ts';
import {parseItemTriggerProfile,computeCaptureSeal,type ItemTriggerProfile} from './battle-item-triggers.ts';
import {trainerSkillEntries} from '../src/data/pokeroleSkills.ts';
import {trainerTest,trainerRollSheet,profileColumns,profileJoins,type RollProfile} from './entity-rolls.ts';
import {planCloseoutHeldMoveArm,planCloseoutHeldMoveTrigger,type CloseoutHeldMoveRecord,planCloseoutHit,planCloseoutVenomDrench,resolveCloseoutHitRollOutcome,type CloseoutHitMode,type CloseoutHitMember} from './battle-closeout-hit.ts';
import {resolveRedirectTargets} from './battle-redirect-targets.ts';
import {damageEffectDice} from './battle-damage-effects.ts';
import {planDrawInBoost,forcedCriticalBonus} from './battle-effects-helpers.ts';
import {grantHelpAnotherDice} from './battle-dance-and-maneuvers.ts';
import {attackEffectiveness,isGroundImmune} from './battle-attack-effectiveness.ts';
import {absorbsDamageByAbility,resolveEffectiveMove} from './battle-effective-move.ts';
import {lowHpAbility,isCriticalBlocked} from './battle-ability-combat.ts';
import {computeDamageBase} from './battle-damage-base.ts';
import {printedAccuracyPenalty} from './battle-combat-modifiers.ts';
import {disobedienceLevel,planDisobedienceRequest,planDisobedienceDecision} from './battle-disobedience-helpers.ts';
import type {AdvancedMove} from './battle-catalogue.ts';
import {planV6HealingMove,type V6WillSpend} from './battle-v6-healing.ts';
import {planV6PeriodicTrapApply,planV6RegenerationApply,planV6Round,type V6TickSpec} from './battle-v6-periodic.ts';
import {planV6Prepare} from './battle-v6-preparation.ts';
import {planV6SecretPower} from './battle-v6-secret-power.ts';
import {planV6StockpileMove,canUseStockpileFollowup} from './battle-v6-stockpile.ts';
import {V6_EVOLUTION_MOVES,v6EnvironmentView,v6NaturalIds,V6_TERRAINS} from './battle-v6-helpers.ts';
import {heldItemFromCard} from './battle-held-unit-split.ts';
import {buildTeaPreview,serializeTeaPreview,planTeaUse,recycleOptions,findLastFoodEventIndex,hasBattleItemPresence,isBattleItemRestricted,createItemHistoryEvent,type ItemHistoryEvent} from './battle-item-history.ts';
import {planChainHit} from './battle-move-timing-state.ts';
import {chainContext,repeatModifier,type TimingChainRecord,consumeRecharge,rechargeDue,type TimingState} from './battle-move-timing.ts';
import {megaCatalog,megaSpeciesOptions,planMegaProfile,buildMegaPreviewCard} from './progression-evolutions.ts';
import {rankName,loadDefenseMode} from './progression-payload.ts';
import {defaultProgressionState} from './progression-planner.ts';
import {bag} from './inventory.ts';
import {planItemMoveHit,planBerryMoveHit} from './battle-move-items-state.ts';
import {heldMoveDamageDice,prepareItemMove,isBerryItem,isItemMoveProtected} from './battle-move-items.ts';
import {hasBattleMega,isMegaItemCategory,checkMegaStateReasons,isMegaDeviceName} from './battle-mega-helpers.ts';
import {isInfatuatedAgainst as battleInfatuated,isConditionBlockingAction} from './battle-conditions-helpers.ts';
import {battleActionLimit,normalizeDigitalCommand} from './battle-automation-helpers.ts';
import {applyFateRoll,planSpendWill,readWillState} from './battle-will-helpers.ts';
import {planSwitcherHit} from './battle-switcher-state.ts';
import {switcherOwnerToken,canUseSwitcher,isSwitcherWildEndAllowed} from './battle-move-switcher.ts';
import {catalogHitDice,checkCatalogMoveUsage,checkCatalogReaction,rankIndex,catalogDamagePool,piercesBattleProtection} from './battle-catalog-moves.ts';
import {computeMechanicHeal,computeMechanicDamageDice,type MechanicRule,type MechanicParticipant} from './battle-move-mechanics.ts';
import {chooseEquipment,equipment as heldCarrier,equipmentChoices,equippedMove,equippedTraits,readEquipment} from './battle-equipment.ts';
import {applyHeldAddedGroups,hasMoveProperty,heldBlocksAdded,heldBonus} from './battle-held-passives.ts';
import {battleIsClosePhysical,bypassesProtection,type ProtectionMechanic} from './battle-protection.ts';
import {computeBattleHpRoom} from './battle-wounds.ts';
import {heldItemIdentity} from './battle-move-items.ts';
import {planExtensionApply} from './battle-move-extension-apply.ts';
import {planOngoingTick,planChargeOnHit,planChargePrepare,type TimingExtendedChargeRecord} from './battle-move-timing-state.ts';
import {manualRangeAccess,chargeAccess,chargeActions,recordOngoingHit,type TimingOngoingDamageRecord} from './battle-move-timing.ts';
import {planCheckMoveUsage,type MoveUsageRules,type MoveUsageState} from './battle-move-usage-planner.ts';
import {ledgerKind} from './battle-routes-helpers.ts';
import {fieldChoices,fieldWeatherSlug} from './battle-field-profiles.ts';
import {matchesExtensionTarget,validateOtherAlliesTargets,battleTypeList,checkExtensionUser} from './battle-move-extensions.ts';
import {planV6Snatch,planV6Sacrifice,planV6Wishes,planV6InheritWish,type V6WishEntry} from './battle-v6-lifecycle.ts';
import {planEndFury,planFuryUse,planGrudgeRound,type CloseoutFuryRecord} from './battle-closeout-fury.ts';
import {planCloseoutStartRound,planRegisterFutureSight,type CloseoutDelayedEntry} from './battle-closeout-delayed.ts';
import {checkCloseoutUsage,recordCloseoutAttempt,recordCloseoutSuccess,type CloseoutRestrictionCard,type CloseoutRestrictionRecord} from './battle-closeout-restrictions.ts';
import {planCloseoutScene,type CloseoutSceneRecord} from './battle-closeout-scene.ts';
import {applyCloseoutStats,planCloseoutStatEffect} from './battle-closeout-stats.ts';
import type {CopyableAbility} from './battle-effects-helpers.ts';
import type {SceneRule} from './battle-catalogue.ts';
import {findCloseoutPartner,closeoutDiceBonus,closeoutPool} from './battle-closeout-moves.ts';
import {type AddedGroup,addedGroups,applyTrait,liveValue,opportunity,traitDelta,traitLabels,type TraitEffects} from './battle-added-effects.ts';
import {drawIndex,drawTarget,selectTargets,targetCandidates,targetLimit,targetMode,type TargetMode} from './battle-targets.ts';
import {conditionRecord,persistentConditionRecords} from './battle-condition-state.ts';
import {battleConditionImmune,battleStatusDamageSuppressed,battlePoisonHeal} from './battle-condition-immunity.ts';
import {battleStatusParts,battleStatusLabel,conditionKeys} from './battle-status.ts';
import {battleCatalogueMetadata,cataloguePreview} from './battle-catalogue.ts';
import {battleDefenseGuardSQL,readBattleDefense,readBattleDefenses} from './battle-defense.ts';
import {battleFormulaPool} from './battle-formulas.ts';
import {battleAbilityOptions,type BattleAbility} from './battle-ability-selection.ts';
import {battleItemPayload} from './battle-items.ts';
import {
  abilitySlugs,
  berryRuleToHeldPayload,
  canonicalBerryRule,
  canonicalPassiveHeldRule,
  isBerryBlockedByOpponent,
  isHeldBlockedByAbility,
  isRipenHealingBerry
} from './battle-held.ts';
import {fail,hash,membershipSQL,type Member} from './auth.ts';
import {dexEquipment,equippedModule} from './devices.ts';
import {assertMoveHooksSupported,clampStatStage,statStageBonus,type MoveHook} from './battle-moves.ts';
import {
  adjustAbilityDamage,
  BATTLE_CONDITIONS,
  CONDITION_CATALOG,
  CORE_FIELD_PRESETS,
  battlePainPenalty,
  capturePreview,
  captureSealPool,
  checkReactionRule,
  damageEnvironment,
  computeDamageBonuses,
  computeDamageWithWeather,
  conditionBlockedByField,
  confusionPenaltyByRank,
  coverDefenseBonus,
  escalateCondition,
  effectiveBattleSuccesses,
  orderedTurnKeys,
  parseReactionRule,
  rollBattlePool,
  progressiveDamageRoll,
  roundEndHazardDamage,
  statusKeyFromLabel,statusSlug,
  type BattleRoll,type ReactionRule,damageAfterType,
  typeKey
} from './battle-rules.ts';

export type BattleStatus='draft'|'active'|'paused'|'ended';

type FieldEffect={
  healingActive?:boolean;fieldRule?:import('./battle-protection.ts').ProtectionMechanic&{effect?:string;moveType?:string;preventNewConditions?:boolean};
  v6Temporary?:boolean;v6Tick?:V6TickSpec;lastTickRound?:number;timingBlock?:boolean;
  seed?:{source:number;target:number|null};
  key:string;presetId?:string;name:string;kind:string;rounds:number|null;team:string;secret:boolean;description?:string;
  protectedKey?:string;linkedTarget?:string;owner?:string;grapple?:boolean;
};
type BattleConditionRecord={
  nightmare?:boolean;
  moveId?:number;moveIds?:number[];
  id:string;origin:string;appliedRound:number|null;successes:number;iceHp:number|null;expiresRound:number|null;
  lastTest?:string;earlyBirdTurns?:number;elapsed?:number;poisonHealRounds?:number;lastAttempt?:number;clearRound?:number;clearTurn?:number;sourceKey?:string;corroded?:boolean;bypassedImmunity?:boolean;
};
type BattleParticipant={
  enterAfterChoice?:boolean;readyRound?:number;
  fieldPlacement?:import('./battle-field-state.ts').FieldStateParticipant['fieldPlacement'];
  key:string;team:string;kind:'trainer'|'pokemon';sourceId:number;isPlayer:boolean;isPokemon:boolean;
  trainerId:number|null;pokemonId:number|null;active:boolean;visible:boolean;publicName:string;name:string;
  owner?:string;photo?:string;appearance?:string;initiative:number|null;initiativeBase?:number;
  turnOrder?:number;abilityInitiative?:number;inArena?:boolean;pendingArena?:boolean;coverTurnDeferred?:boolean;
  manualOutOfRange?:boolean;outOfRange?:string[];types?:string;rank?:string;species?:string;speciesId?:number|null;
  stanceHp?:{extra:number;remaining:number;ice?:boolean;formOnly?:boolean};
  captureDex?:number;weightKg?:number;
  hpCurrent?:number;hpMax?:number;willCurrent?:number;willMax?:number;defense?:number;specialDefense?:number;
  statusCondition?:string|null;abilityOptions?:BattleAbility[];heldItem?:string;abilities?:string[];trapped?:boolean;captured?:boolean;
};
type PendingAction={
  deferredSkill?:{id:string;formula:string};
  recallKey?:string;deployPokemonId?:number;lineupOperations?:number;
  encoreStep?:number;
  moveHeldIdentity?:string;skipCharge?:string;chargePreparation?:boolean;chargeRelease?:boolean;chargeActions?:number;
  fieldActions?:Record<string,boolean>;
  rechargeRecorded?:boolean;
  danceCopy?:{id:number;version:string;move:BattleMove};
  id:string;key:string;trainerId:number;kind:string;label:string;note:string;targets:string[];module?:string;
  roll?:BattleRoll;actionKey?:string;actionCost?:number;countsAction?:boolean;
  move?:BattleMove;
  hooks?:MoveHook[];
  hookDamage?:number;
  hookEligible?:boolean;
  masterDefinedEffects?:boolean;
  serverDerivedBerry?:boolean;
  berryInventory?:number;
  askFate?:boolean;fateOutcome?:string;declinedFate?:boolean;fatePrompt?:boolean;
  counted?:boolean;accuracyLocked?:boolean;accuracyBase?:number;damageBase?:number;lucky?:{power:number;included:number};
  originalTargets?:string[];
  targetPenalties?:Record<string,number>;
  mechanic?:MechanicRule;
  shields?:Record<string,string>;
  effectProfile?:{teaOwners?:Record<number,boolean>;reflector?:string;reflected?:boolean;stolenHeal?:string;sleepChoice?:string;extras?:import('./battle-protection.ts').ProtectionMechanic[];missRecoil?:number;poolMode?:string;timingRule?:import('./battle-protection.ts').ProtectionMechanic;chargeRule?:import('./battle-protection.ts').ProtectionMechanic;masterMove?:string;healRule?:MechanicRule;fieldRule?:import('./battle-protection.ts').ProtectionMechanic&{effect?:string;moveType?:string;preventNewConditions?:boolean};shieldContact?:CatalogShieldContactSpec;shieldRule?:ProfileShieldRule;shieldMove?:'protect'|'detect'|'feint';advancedMove?:AdvancedMove;sceneRule?:SceneRule;optionalEffect?:'strength-sap'|'leech-seed'|'wish';id:number;version:string;closeoutHit?:CloseoutHitMode;drain?:'one'|'each'};
  drainTarget?:string;
  autoDefense?:boolean;reactionRule?:ReactionRule;reactionRoot?:string;clashDamageApplied?:number;
  profileResolved?:Record<string,boolean>;
  accuracyPenalty?:number;accuracyModifier?:number;
  manualRangeGrant?:string;
  damageLadder?:{
    before:number;modifiers:Record<string,number>;roll:BattleRoll;
    attackType:string;category:'physical'|'special';highCritical:boolean;declineCritical:boolean;autoBonuses:boolean;
    luckyPower:number;
  };
  gasAtDamage?:Record<string,number>;
  damageByTarget?:Record<string,{
    damage:number;typeMod:number|null;beforeDefense:number;weatherMod:number;screenMod:number;
    damageRule?:string;damageRoll?:BattleRoll;
    details?:Record<string,unknown>;defenseVersion?:string;
    damageBreakdown?:{basePool:number;stab:number;critical:number;statStageMod:number;extraMods:number;defense:number;fullPool:number};
  }>;
  responsesByTarget?:Record<string,{kind:string;passed:boolean;successes:number;roll?:BattleRoll;move?:BattleMove}>;
  maneuverHelp?:Record<string,number>;
  maneuverParent?:string|null;
  maneuverHour?:number|null;
  reactionTo?:string|null;
  condition?:string;
  inventoryId?:number;
  captureItemId?:number;captureSection?:string;captureProfile?:ItemTriggerProfile<'capture'>;
  captureBall?:string;
  capturePool?:number;
  switchToPokemonId?:number;
  itemPayload?:{hpDelta?:number;requireConscious?:boolean;revive?:'oneHp'|'fullHp';willDelta?:number;cureCondition?:string;maxUses?:number};
  heldPayload?:{hpDelta?:number;willDelta?:number;cureCondition?:string;cureConditions?:string[];stat?:string;amount?:number};
  megaBonus?:{defense?:number;specialDefense?:number;types?:string;name?:string};
  disobedience?:{nature:string|null;level:string;requestedKind:string;round:number;turn:number};
  requestedBody?:Body;
  createdAt:string;
};
type CombatEffectsEntry={
  v6SnatchRound?:number;
  willCostRound?:number;moveChains?:Record<string,TimingChainRecord>;roostRound?:number;highCriticalScene?:boolean;closePhysicalDice?:boolean;recordedMoves?:Record<string,number>;
  charge?:TimingExtendedChargeRecord;ongoingDamage?:TimingOngoingDamageRecord;
  schoolingDue?:number;schoolingCancelled?:boolean;
  constructBase?:string;zenChecked?:boolean;
  iceOriginal?:string;iceFaceHp?:number;iceBrokenRound?:number;iceColdSince?:number;
  stanceRound?:number;
  commanderTarget?:string;commanderBlocked?:boolean;commanderOptions?:Record<string,string>;
  ripenHealing?:number;
  cudChew?:BerryCombatEffects['cudChew'];
  speedBoost?:number;snowChoice?:string;enteredRound?:number;truantTurn?:string;truantCheck?:boolean;truantBlocked?:boolean;
  danceRound?:number;dance?:DanceOffer;danceVersion?:string;
  runAwayDice?:number;
  abilityStats?:Record<string,Record<string,number>>;
  healBlockedUntil?:number;v6LunarPenalty?:boolean;v6Regeneration?:Record<string,boolean>;v6RegenerationTick?:number;
  protectedRound?:number;
  profileShield?:ProfileShieldRecord & {contact?:CatalogShieldContactSpec;name?:string};
  shieldAttempt?:ShieldAttemptRecord;
  damageTaken?:{round:number;count:number};
  damageThisTurn?:Record<string,{round:number;turn:number}>;
  redirect?:{round:number;slug:string};
  decoyDefense?:{defense:number;specialDefense:number};
  decoyHp?:number;
  aquaRing?:boolean;
  ingrain?:boolean;
  luckyChantRound?:number;
  stockpile?:number;
  wish?:{round:number;amount:number};
  stabilized?:{campaignHour:number|null};
  statStages?:Record<string,number>;
  sturdy?:boolean;disguise?:boolean;
  traits?:TraitEffects;steadfast?:boolean;defiant?:boolean;competitive?:boolean;flinchRound?:number;
  maneuverCover?:string;
  targetDraw?:Record<string,{turn:string;target:string}>;
};
type MegaFormRecord={
  card?:RosterPokemon['values'];
  active:boolean;
  name?:string;
  baseDefense:number;
  baseSpecialDefense:number;
  baseTypes?:string;
  originalConditions?:Record<string,BattleConditionRecord>;
  originalWill?:{painIgnored:number;spentLast:boolean;roundMode:'reroll'|'fate'|null;round:number};
  originalStabilized?:{campaignHour:number|null};
};
type ReturnedItem={trainer:number;inventory:number;item:ComponentSnapshot};
type BattleState={
  locationOriginId?:number;
  locationContext?:{naturalEnvironments:string[]|null;campaignHour:number|null};
  lineupChanges?:Record<string,number>;
  closeoutFaints?:Record<string,{id:number;round:number}[]>;
  catalogDelayedConditions?:Record<string,CatalogDelayedConditionRecord>;
  catalogMoveRounds?:Record<number,Record<string,number>>;
  firstPokemonRound?:Record<number,number>;
  moveSoundLocks?:Record<number,boolean>;
  fieldItems?:Record<string,ReturnedItem&{team:string}>;
  roundBalls?:ReturnedItem[];
  recoverableBalls?:ReturnedItem[];
  harvest?:Array<ReturnedItem & {holder:number;equipment:unknown}>;
  round:number;activeKey:string|null;turnSequence:number;official:boolean;sceneEnded:boolean;roundComplete?:boolean;
  allowNormal:boolean;description:string;notes:string;registerDex:boolean;location:string;outcome:string;
  moduleRules:Record<string,string>;
  dexGrants?:Record<string,Record<string,number>>;
  moduleGrants?:Record<string,string[]>;
  combatRules:{actionLimit:number;autoPass:boolean;autoRoll:boolean;damageMode:'standard'|'average'|'maximum'|'lucky'};
  participants:Record<string,BattleParticipant>;
  effects:Record<string,FieldEffect>;
  pending:Record<string,PendingAction>;
  conditions:Record<string,Record<string,BattleConditionRecord>>;
  healing?:Record<string,number>;
  awards:Record<string,number>;
  roundActions:Record<string,number>;
  finishedActions?:Record<string,boolean>;
  will:Record<string,{painIgnored:number;spentLast:boolean;roundMode:'reroll'|'fate'|null;round:number}>;
  obedience:Record<string,boolean>;
  combatEffects:Record<string,CombatEffectsEntry>;
  battleForms:Record<string,{mega?:MegaFormRecord;slug?:string;rank?:string;rankBonus?:number;expiresAt?:number;previousTypes?:string;offsets?:Record<string,number>;speciesId?:number;formName?:string;spriteUrl?:string}>;
  abilitySelections?:Record<string,{ability:BattleAbility;selectedBy:string}>;
  rechargeDebts?:TimingState['rechargeDebts'];
  megaRequests?:Record<string,[number,number]>;
  megaUsed?:Record<string,number>;
  environment?:{v6?:string[];v6Night?:boolean;legacyTerrainV6?:string[]};
  encores?:Record<number,{round:number;sequence:CloseoutEncoreStep[]}>;
  preparedCounters?:Record<string,CloseoutHeldMoveRecord>;
  heldSources?:Record<string,string|null>;
  itemHistory?:ItemHistoryEvent[];
  recycleUses?:Record<number,number>;
  itemEmbargo?:{pokemon:Record<string,boolean>;trainer:Record<string,boolean>};
  heldUsed:Record<string,boolean>;
  heldChoices?:Record<string,import('./battle-held-passives.ts').HeldChoice>;
  uproarRound?:number;
  closeout?:Record<string,CloseoutRestrictionRecord&CloseoutSceneRecord&CloseoutFuryRecord&{curse?:boolean;ruination?:boolean;lastIncomingType?:string;extraDodges?:boolean;minimized?:boolean;powder?:boolean;glaive?:boolean;rageRound?:number;destiny?:number;nightmare?:boolean}>;
  closeoutDelayed?:CloseoutDelayedEntry[];
  v6Wishes?:Record<string,V6WishEntry>;
  sceneAbilities?:Record<number,CopyableAbility[]>;
  transformations?:Record<number,{species?:string;formName?:string;spriteUrl?:string;stats:Record<string,number>;moves:BattleMove[]}>;
  sceneBaseTypes?:Record<number,string>;
  pursuitMarks:Record<string,boolean>;
  batonLocks?:Record<string,number>;
  switcherRound:Record<string,number>;
  maneuverUses:Record<string,Record<string,number>>;
  ambush?:{source:string;target:string;used?:boolean}|null;
};
type BattleRow={id:number;campaign:string;name:string;status:BattleStatus;revision:number;last_nonce?:string|null;state_json:string;created_at:string;updated_at:string};
type EventRow={id:number;round_number:number;data_json:string;created_at:string};
type BagItem={
  dbId:number;itemId?:number;name?:string;slug?:string;section?:string;quantity:number;availableQuantity?:number;usedCount?:number;
  equippedTo?:{pokemonId:number;name:string}[];units?:{unitIndex:number;usedCount:number;maxUses:number}[];
  useProfile?:{effects?:{kind?:string;value?:number}[]};medicine?:{kind?:string;amount?:number};
};
type BattleMove={closeoutRound?:boolean;closeoutSynchronized?:boolean;heldLoss?:'lost'|'destroyed';recharge?:boolean;immunityBypass?:'all'|'type';unrestrictedReach?:boolean;throwDice?:number;chainKey?:string;repeatAttempt?:number;priorSuccessfulHits?:number;repeatPenalty?:number;forcedCritical?:boolean;v6Environment?:string;furiousChain?:boolean;closeoutDice?:string;forbidUserType?:string;targetMode?:TargetMode;moveGroup?:string;id?:number;slug?:string;printedPenalty?:number;moveId?:number|null;name?:string;type?:string;category?:string;power?:number;contact?:boolean;reaction?:string;properties?:string;accuracyFormula?:string|null;damageFormula?:string|null;isLearned?:boolean;isPrepared?:boolean;effects?:string|null};
type RosterPokemon={
  mega?:boolean;
  values:{
    statusCondition?:string|null;nature?:string|null;moves?:BattleMove[];dbId:number;name?:string;species?:string;dexNumber?:string;formName?:string;spriteUrl?:string;speciesId?:number;rank?:string;
    hpCurrent:number;hpMax:number;hpPercent?:number;potionStabilized?:boolean;willCurrent:number;willMax:number;
    types?:string;stats?:Record<string,number>;socialStats?:Record<string,number>;derived?:Record<string,number>;type1?:string;type2?:string;def?:number;spd?:number;
    heldInventoryId?:number|null;heldItemId?:number|null;heldEquipment?:unknown;heldItemName?:string|null;abilities?:(string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[];isReserve?:number|boolean;slotNumber?:number;pokeballId?:number;pokeballItemId?:number;pokeballName?:string;happiness?:number;loyalty?:number;
  };
};
type RosterState={
  trainer:{hpCurrent:number;hpMax:number;willCurrent:number;willMax:number};
  pokemon:RosterPokemon[];
};
type Body=Record<string,unknown>;

const ALLOWED_STATUS_TRANSITIONS:Record<string,BattleStatus[]>={
  start:['draft'],
  pause:['active'],
  resume:['paused'],
  end:['active','paused','draft']
};

function defaultState():BattleState{
  return {
    round:1,activeKey:null,turnSequence:0,official:false,sceneEnded:false,
    allowNormal:false,description:'',notes:'',registerDex:true,location:'',outcome:'',
    moduleRules:{DEX:'approval',MED:'approval',SCAN:'approval',TRACE:'approval'},
    combatRules:{actionLimit:5,autoPass:false,autoRoll:false,damageMode:'standard'},
    participants:{},effects:{},pending:{},conditions:{},awards:{},roundActions:{},finishedActions:{},will:{},obedience:{},
    combatEffects:{},battleForms:{},megaUsed:{},heldUsed:{},pursuitMarks:{},switcherRound:{},maneuverUses:{},ambush:null
  };
}

function hydrateState(raw:string):BattleState{
  const parsed=JSON.parse(raw) as Partial<BattleState>;
  // Older console saves used the Italian category in place of the engine adapter.
  const globals=new Map<string,string>();
  for(const [key,effect] of Object.entries(parsed.effects??{})){
    const preset=effect.presetId&&CORE_FIELD_PRESETS.find(row=>row.id===effect.presetId);
    if(preset&&effect.kind===preset.category)effect.kind=preset.adapter;
    if(effect.kind==='weather'||effect.kind==='terrain'){
      const previous=globals.get(effect.kind);
      if(previous&&parsed.effects)delete parsed.effects[previous];
      globals.set(effect.kind,key);
    }
  }
  return {
    ...defaultState(),
    ...parsed,
    obedience:Object.fromEntries(Object.entries(parsed.obedience??{}).filter(([,v])=>typeof v==='boolean')),
    finishedActions:parsed.finishedActions??{},
    combatEffects:parsed.combatEffects??{},
    battleForms:parsed.battleForms??{},
    megaUsed:parsed.megaUsed??{},
    heldUsed:parsed.heldUsed??{},
    pursuitMarks:parsed.pursuitMarks??{},
    switcherRound:parsed.switcherRound??{},
    maneuverUses:parsed.maneuverUses??{},
    ambush:parsed.ambush??null
  };
}

// Match the existing single-payer ledger while the multi-payer/holding paths migrate.
function cancelPendingTree(state:BattleState,roots:string[]){
  const children=new Map<string,string[]>();
  for(const child of Object.values(state.pending))for(const parent of [child.reactionTo,child.reactionRoot,child.maneuverParent]){
    if(!parent)continue;
    const list=children.get(parent)??[];list.push(child.id);children.set(parent,list);
  }
  const cancelled=new Set(roots),queue=[...roots];
  for(let index=0;index<queue.length;index++)for(const child of children.get(queue[index])??[]){
    if(cancelled.has(child))continue;
    cancelled.add(child);queue.push(child);
  }
  for(const id of cancelled)delete state.pending[id];
  return cancelled;
}
const BATTLE_OPTIONAL_MODULES=new Set(['MED','SCAN','TRACE','RADAR','SONAR','REPAIR','CAMERA','SPETTROSONDA','MAP','ROCKET']);
function canonicalBattleModule(raw:unknown){
  const code=cleanText(raw,32).toUpperCase();
  return code==='NERO'?'ROCKET':code;
}
function updateBattleModuleRules(state:BattleState,raw:unknown){
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).length>32)fail(400,'INVALID_MODULE_RULES');
  for(const [name,value] of Object.entries(raw)){
    const module=canonicalBattleModule(name);
    if(!module||typeof value!=='string'||!['blocked','approval','free','action','check'].includes(value))fail(400,'INVALID_MODULE_RULES');
    state.moduleRules[module]=String(value);
    if(module==='DEX'&&value==='blocked'){
      delete state.dexGrants;
      cancelPendingTree(state,Object.values(state.pending).filter(p=>p.module==='DEX').map(p=>p.id));
    }else if(module!=='DEX'&&(value==='blocked'||value==='action')){
      if(state.moduleGrants){
        for(const trainerKey of Object.keys(state.moduleGrants)){
          state.moduleGrants[trainerKey]=state.moduleGrants[trainerKey].filter(m=>m!==module);
          if(!state.moduleGrants[trainerKey].length)delete state.moduleGrants[trainerKey];
        }
        if(!Object.keys(state.moduleGrants).length)delete state.moduleGrants;
      }
      if(value==='blocked')cancelPendingTree(state,Object.values(state.pending).filter(p=>canonicalBattleModule(p.module)===module).map(p=>p.id));
    }
  }
}
async function abilitySelectionView(db:D1Database,campaign:string,state:BattleState,member:Member,status:BattleStatus){
  const master=member.role==='master',trainer=Number(member.trainerId??0);
  const ownerIds=master?[...new Set(Object.values(state.participants).map(p=>p.trainerId).filter((id):id is number=>!!id))]:[trainer];
  const {results}=await db.prepare(`SELECT r.trainer,r.state,t.rank FROM roster r JOIN trainers t ON t.id=r.trainer AND t.campaign=r.campaign
    WHERE r.campaign=? AND r.trainer IN (SELECT value FROM json_each(?))`)
    .bind(campaign,JSON.stringify(ownerIds)).all<{trainer:number;state:string;rank:string|null}>();
  const ownerRank=new Map(results.map(row=>[row.trainer,rankIndex(row.rank)]));
  const rosters=new Map(results.map(row=>[row.trainer,JSON.parse(row.state) as RosterState]));
  const profiles=await battleProfiles(db,campaign,[...rosters.values()].flatMap(r=>r.pokemon.map(p=>p.values.dbId)));
  const valuesByPokemon=new Map<number,RosterPokemon['values']>();
  for(const roster of rosters.values())for(const p of roster.pokemon)valuesByPokemon.set(p.values.dbId,battlePokemonValues(p.values,profiles.get(p.values.dbId)));
  if(master){
    const wild=await wildCards(db,campaign,wildIds(state.participants));
    for(const [id,row] of wild)valuesByPokemon.set(id,battlePokemonValues(JSON.parse(row.profile)));
  }
  const rows=new Map<number,AbilitySelectionPokemonRow>();
  for(const p of Object.values(state.participants)){
    if(!p.pokemonId||(!master&&p.trainerId!==trainer))continue;
    rows.set(p.pokemonId,{id:p.pokemonId,name:p.name,trainer_id:p.trainerId,trainer_type:p.isPlayer?'PG':'PNG',
      options:battleAbilityOptions(valuesByPokemon.get(p.pokemonId)?.abilities)});
  }
  if(!master&&trainer>0){
    for(const mon of rosters.get(trainer)?.pokemon??[]){
      const p=valuesByPokemon.get(mon.values.dbId)!;
      if(!p.isReserve&&!rows.has(p.dbId))rows.set(p.dbId,{id:p.dbId,name:p.name||p.species||'Pokémon',
        trainer_id:trainer,trainer_type:'PG',options:battleAbilityOptions(p.abilities)});
    }
  }
  return {rosters,valuesByPokemon,ownerRank,rows:buildAbilitySelectionView({state,master,trainerId:trainer,status,
    rows:[...rows.values()],extraIds:[...rows.keys()]})};
}

function actionCost(p:PendingAction):number{
  if(p.counted||!p.countsAction||p.kind==='noDefense')return 0;
  return p.actionCost??1;
}
function reservedActions(state:BattleState,key:string,exclude?:string):number{
  return (state.roundActions[key]??0)+Object.values(state.pending).reduce((sum,p)=>
    p.id===exclude||(p.actionKey??p.key)!==key||(p.kind==='move'&&!p.roll)
      ?sum:sum+actionCost(p),0);
}
// Manual and automatic round boundaries share all writes and the encounter receipt.
function weatherEffects(state:BattleState){
  return Object.fromEntries(Object.entries(state.effects).map(([key,e])=>[key,e.kind==='weather'
    ?{...e,kind:'Meteo',name:fieldWeatherSlug(e.presetId??e.name)}:e]));
}

function airLocked(state:BattleState){
  return Object.values(state.participants).some(p=>p.active&&p.hpCurrent&&hasAbility(p,'air-lock','riparo'));
}

function setManagedWeather(state:BattleState,plan:ReturnType<typeof planSetWeather>){
  if(plan.status!=='set')return;
  for(const key of plan.removeEffectKeys)delete state.effects[key];
  const {name,owner,rounds}=plan.effect;
  state.effects[plan.effectKey]={key:plan.effectKey,kind:'weather',name,owner:owner??undefined,rounds,team:'',secret:false};
}

function syncAbilityWeather(state:BattleState,previous:Set<string>,events:Record<string,unknown>[]){
  const members=Object.values(state.participants);
  if(!state.effects['managed-weather']&&!members.some(p=>p.pokemonId&&p.active&&!previous.has(p.key)))return;
  const previousParticipants=Object.fromEntries(members.filter(p=>previous.has(p.key)).map(p=>[p.key,p]));
  const cardsByPokemonId=Object.fromEntries(members.filter(p=>p.pokemonId).map(p=>[String(p.pokemonId),
    {hpCurrent:p.hpCurrent??0,willMax:p.willMax,abilities:p.abilities}]));
  const plan=planAbilityWeather({state:{round:state.round,participants:state.participants,combatEffects:state.combatEffects,
    effects:weatherEffects(state)},previousParticipants,cardsByPokemonId,fieldHasAirLock:airLocked(state)});
  if(plan.clearManagedWeather)delete state.effects['managed-weather'];
  if(plan.setWeather?.status==='set'){
    setManagedWeather(state,plan.setWeather);
    events.push({kind:'field',label:'Meteo · '+plan.weather,public:true});
  }
}

async function resolveExtremeWeather(db:D1Database,campaign:string,state:BattleState,events:Record<string,unknown>[]){
  const weather=activeWeather(state);
  if(!weather||!['temporale','desertico','vento-misterioso'].includes(weather)||airLocked(state))return;
  const input=abilityRoundInput(state);
  const trainersByKey:Record<string,{hpCurrent:number;attributes:Record<string,number>}>={};
  for(const p of Object.values(state.participants)){
    if(!p.active)continue;
    await refreshActionVitals(db,campaign,state,p);
    if(p.pokemonId){
      const values=await actorValues(db,campaign,p);
      if(!values)fail(409,'BATTLE_PARTICIPANT_STALE');
      Object.assign(input.cardsByPokemonId[p.pokemonId],{hpCurrent:p.hpCurrent,stats:liveTraits(state,p,values).stats});
    }else if(p.trainerId&&p.inArena){
      const row=await db.prepare(`SELECT ${profileColumns} FROM roster r ${profileJoins} WHERE r.campaign=? AND r.trainer=?`)
        .bind(campaign,p.trainerId).first<RollProfile>();
      const trainer=row&&trainerRollSheet(row,String(p.trainerId));
      if(!trainer)fail(409,'TRAINER_PROFILE_REQUIRED');
      trainersByKey[p.key]={hpCurrent:p.hpCurrent??0,attributes:{vit:trainer.stats?.vitality??0,dex:trainer.stats?.dexterity??0}};
    }
  }
  const opts={...input,trainersByKey,state:{...input.state,effects:weatherEffects(state)}};
  const rollsByKey:Record<string,BattleRoll>={};
  for(const check of planExtremeWeatherDamage(opts).pendingDecisions){
    const key=check.participantKey,roll=rollBattlePool({...check,mode:'digital'});
    rollsByKey[key]=roll;
    events.push({kind:'weather',key,roll,label:state.participants[key].publicName+' · '+weather,public:false});
  }
  for(const hit of planExtremeWeatherDamage({...opts,rollsByKey}).hpChanges){
    const p=state.participants[hit.participantKey];
    const applied=await applyParticipantHpDelta(db,campaign,state,p,-hit.damage);
    events.push({kind:'weather',key:p.key,label:p.publicName+' · '+weather+' · '+applied.delta+' PS',applied,public:false});
  }
}

function abilityRoundInput(state:BattleState){
  const cardsByPokemonId:Record<string,RoundAbilityCard>={};
  for(const p of Object.values(state.participants)){
    if(!p.pokemonId)continue;
    const fx=state.closeout?.[p.pokemonId];
    cardsByPokemonId[p.pokemonId]={dbId:p.pokemonId,hpCurrent:p.hpCurrent??0,types:p.types,abilities:p.abilities,
      battleGroundVulnerable:!!fx?.grounded,battleGravity:!!state.effects.gravity,
      heldEffects:heldCarrier(p).heldEffects};
  }
  return {state:{round:state.round,turnSequence:state.turnSequence,activeKey:state.activeKey??undefined,
    participants:state.participants,combatEffects:state.combatEffects,effects:state.effects},cardsByPokemonId};
}

function applyRoundStats(state:BattleState,events:Record<string,unknown>[]){
  const input=abilityRoundInput(state);
  let plan=planRoundStatAbilities(input);
  if(plan.pendingDecisions.length){
    const moodyChoices:Record<string,[MoodyStat,MoodyStat]>={};
    for(const {participantKey,stats} of plan.pendingDecisions){
      const up=drawTarget([...stats]) as MoodyStat;
      const down=drawTarget(stats.filter(stat=>stat!==up)) as MoodyStat;
      moodyChoices[participantKey]=[up,down];
    }
    plan=planRoundStatAbilities({...input,moodyChoices});
  }
  for(const [key,changes] of Object.entries(plan.moodyPatches)){
    (ensureCombatEffect(state,key).abilityStats??={}).moody=changes;
    events.push({kind:'ability',key,label:state.participants[key].publicName+' · Altalena',details:changes,public:false});
  }
  for(const [key,value] of Object.entries(plan.speedBoostPatches)){
    ensureCombatEffect(state,key).speedBoost=value;
    events.push({kind:'ability',key,label:state.participants[key].publicName+' · Acceleratore +'+value,public:false});
  }
}

function applyRoundOrder(state:BattleState,events:Record<string,unknown>[]){
  const input=abilityRoundInput(state);
  let plan=planRoundAbilityOrder(input);
  if(plan.pendingDecisions.length){
    const quickDrawFacesByKey:Record<string,number[]>={};
    for(const {participantKey:key,pool} of plan.pendingDecisions){
      const roll=rollBattlePool({mode:'digital',pool,difficulty:1,formula:'Colpolesto · almeno un 6'});
      roll.successes=roll.faces.filter(n=>n===6).length;
      roll.effectiveSuccesses=roll.successes;
      roll.passed=roll.successes>0;
      quickDrawFacesByKey[key]=roll.faces;
      events.push({kind:'ability',key,label:state.participants[key].publicName+' · Colpolesto',roll,public:false});
    }
    plan=planRoundAbilityOrder({...input,quickDrawFacesByKey});
  }
  for(const key of plan.clearKeys)delete state.participants[key].abilityInitiative;
  for(const [key,value] of Object.entries(plan.initiatives))state.participants[key].abilityInitiative=value;
}

async function checkTruantTurn(db:D1Database,campaign:string,state:BattleState,events:Record<string,unknown>[]){
  const key=state.activeKey,p=key?state.participants[key]:null;
  if(!key||!p?.active||!p.pokemonId||!hasAbility(p,'truant','pigrone'))return false;
  const fx=ensureCombatEffect(state,key);
  if(fx.truantTurn===state.round+':'+state.turnSequence)return !!fx.truantBlocked;
  await refreshActionVitals(db,campaign,state,p);
  const input=abilityRoundInput(state);
  const values=await actorValues(db,campaign,p);
  if(!values)fail(409,'BATTLE_PARTICIPANT_STALE');
  input.cardsByPokemonId[p.pokemonId].loyalty=values.loyalty;
  let plan=planTruantTurn(input);
  let roll:BattleRoll|undefined;
  if(plan.status==='pending_roll'){
    roll=rollBattlePool(plan.rollRequest);
    plan=planTruantTurn({...input,loyaltyRoll:roll});
  }
  if(plan.status!=='applied')return false;
  const {truantTurn,truantCheck,truantBlocked,message}=plan;
  Object.assign(fx,{truantTurn,truantCheck,truantBlocked});
  if(roll)events.push({kind:'ability',key,label:message,roll,trainerId:p.trainerId,public:false});
  return truantBlocked;
}

function switchCandidates(state:BattleState,roster?:RosterState){
  const options:Record<string,string>={};
  for(const {values:v} of roster?.pokemon??[]){
    if(v.isReserve||v.hpCurrent<=0||state.participants['p:'+v.dbId]?.active||!state.abilitySelections?.[v.dbId])continue;
    options[v.dbId]=v.name||v.species||'Pokémon';
  }
  return options;
}

function switchContext(state:BattleState,p:PendingAction,key:string){
  const rule=p.effectProfile?.extras?.find(r=>r.kind==='switcher');
  if(!rule)return;
  const source=state.participants[p.key],forced=rule.recipient==='resolved_target';
  const member=forced?state.participants[key]:source;
  if(!member?.pokemonId||!source)return;
  const pending={...state.pending};
  delete pending[p.id];
  const breaker=hasAbility(source,'mold-breaker','rompiforma','teravolt','turboblaze','piroturbina');
  const cannotSwitch=!!(switchBlock(state,member)||checkCannotSwitch({...abilityRoundInput(state),participant:member}));
  const available=canUseSwitcher({...state,pending},member,member,{forced,breaker,cannotSwitch});
  const wildEnd=!Object.keys(pending).length&&p.targets.length===1&&isSwitcherWildEndAllowed(state,member,member,{wildEndAllowed:rule.wildEndAllowed===true},cannotSwitch);
  return {rule,member,available,breaker,cannotSwitch,wildEnd,pending};
}

async function pursuitDamage(db:D1Database,campaign:string,state:BattleState,p:BattleParticipant,events:Record<string,unknown>[]){
  if(p.pokemonId&&(state.pursuitMarks[p.key]||state.pursuitMarks[p.pokemonId])&&p.hpCurrent){
    const applied=await applyParticipantHpDelta(db,campaign,state,p,-2);
    events.push({kind:'hook',key:p.key,label:p.publicName+' · Inseguimento',applied,public:false});
    return applied.after>0;
  }
  return true;
}

async function switchPokemon(db:D1Database,campaign:string,state:BattleState,source:BattleParticipant,pokemonId:number,events:Record<string,unknown>[]){
  if(!source.trainerId)fail(409,'SWITCHER_REQUIRES_TRAINER');
  const loaded=await loadBattleRoster(db,campaign,source.trainerId);
  const nextMon=loaded?.battlePokemon.find(m=>m.values.dbId===pokemonId);
  if(!nextMon||nextMon.values.isReserve||state.participants[`p:${pokemonId}`]?.active||nextMon.values.hpCurrent<=0)fail(409,'SWITCH_POKEMON_UNAVAILABLE');
  if(!state.abilitySelections?.[String(nextMon.values.dbId)])fail(409,'BATTLE_ABILITIES_REQUIRED');
  const nextKey=`p:${nextMon.values.dbId}`;
  const monName=nextMon.values.name||nextMon.values.species||'Pokémon';
  source.active=false;
  if(state.v6Wishes)state.v6Wishes=planV6InheritWish(state.v6Wishes,source.key,nextKey);
  const returning=state.participants[nextKey];
  if(state.battleForms[nextMon.values.dbId]?.mega?.active){
    if(!returning?.hpCurrent||returning.active||returning.trainerId!==source.trainerId)
      fail(409,'SWITCH_POKEMON_UNAVAILABLE');
    returning.active=true;
    returning.team=source.team;
    returning.initiative=source.initiative;
    returning.turnOrder=source.turnOrder;
  }else{
    state.participants[nextKey]={
      key:nextKey,team:source.team,kind:'pokemon',sourceId:nextMon.values.dbId,isPlayer:source.isPlayer,isPokemon:true,
      trainerId:source.trainerId,pokemonId:nextMon.values.dbId,active:true,visible:true,
      publicName:monName,name:monName,owner:source.owner,species:nextMon.values.species,
      speciesId:nextMon.values.speciesId??null,rank:nextMon.values.rank,
      statusCondition:nextMon.values.statusCondition,
      heldItem:Object.hasOwn(state.heldSources??{},nextKey)?returning?.heldItem:nextMon.values.heldItemName??undefined,
      abilityOptions:battleAbilityOptions(nextMon.values.abilities),
      abilities:abilitySlugs(state.sceneAbilities?.[nextMon.values.dbId]??[state.abilitySelections![String(nextMon.values.dbId)].ability]),
      initiative:source.initiative,turnOrder:source.turnOrder,
      types:returning&&state.sceneBaseTypes?.[nextMon.values.dbId]!==undefined?returning.types:[nextMon.values.type1,nextMon.values.type2].filter(Boolean).join('/'),
      stanceHp:returning?.stanceHp,hpCurrent:nextMon.values.hpCurrent+(returning?.stanceHp?.remaining??0),hpMax:nextMon.values.hpMax+(returning?.stanceHp?.extra??0),
      willCurrent:nextMon.values.willCurrent,willMax:nextMon.values.willMax,
      defense:nextMon.values.def??1,specialDefense:nextMon.values.spd??1
    };
    await initialBattleConditions(db,campaign,state,state.participants[nextKey]);
  }
  state.participants[nextKey].abilityInitiative=source.abilityInitiative;
  if(state.activeKey===source.key)state.activeKey=nextKey;
  state.switcherRound[switcherOwnerToken(source)]=state.round;
  const entering=state.participants[nextKey];
  entering.initiativeBase=source.initiativeBase;
  state.roundActions[nextKey]=(state.roundActions[source.key]??0)+(state.roundActions[nextKey]??0);
  if(state.finishedActions?.[source.key])state.finishedActions[nextKey]=true;
  ensureCombatEffect(state,nextKey).enteredRound=state.round;
  events.push({kind:'switch',label:'Cambio: '+source.publicName+' → '+monName,key:nextKey});
  return nextKey;
}

function switchBlock(state:BattleState,p:BattleParticipant){return p.trapped||Object.values(state.effects).some(e=>e.fieldRule?.effect==='block'||(e.v6Temporary||e.timingBlock)&&e.kind==='Blocco'&&e.protectedKey===p.key);}
async function assertCanSwitch(db:D1Database,campaign:string,state:BattleState,p:BattleParticipant){
  if(switchBlock(state,p))fail(409,'CANNOT_SWITCH','Il Pokémon è bloccato in campo.');
  await refreshTargetHp(db,campaign,state,()=>true);
  const reason=checkCannotSwitch({...abilityRoundInput(state),participant:p});
  if(reason)fail(409,'CANNOT_SWITCH',reason+' impedisce il ritiro del Pokémon.');
}

async function applyHeldRecovery(db:D1Database,campaign:string,state:BattleState,p:BattleParticipant,
  events:Record<string,unknown>[]){
  const owner=heldOwner(state,p);
  const trainer=owner.trainerId,id=owner.pokemonId;
  if(!trainer||!id)return false;
  const gear=heldCarrier(p);
  const effect=gear.heldEffects?.find(e=>e.kind==='roundEndHeal');
  if(!effect&&canonicalPassiveHeldRule(p.heldItem)!=='leftovers')return false;
  if((p.hpCurrent??0)>=(p.hpMax??0)||(state.healing?.[p.key]??0)>=3)return true;
  const card=await actorValues(db,campaign,owner);
  const inventory=card?.heldInventoryId;
  if(!inventory||card.heldItemName!==p.heldItem){
    events.push({kind:'held',key:p.key,label:p.publicName+' · Avanzi senza collegamento alla Borsa · verifica Master',public:false});
    return true;
  }
  const bag=await recoveryBag(db,campaign,trainer);
  let row=bag.items.find(i=>i.dbId===inventory);
  const holder=row?.equippedTo?.find(e=>e.pokemonId===id);
  if(!row||!holder||row.name!==p.heldItem||!row.itemId||row.quantity<1||card.heldItemId&&card.heldItemId!==row.itemId)
    fail(409,'BATTLE_HELD_CHANGED');
  const snapshot=row as ComponentSnapshot;
  const plan=planItemLeftovers({state:{round:state.round,healing:state.healing,combatEffects:state.combatEffects},member:p,
    card:{...advancedCard(state,p),trainerId:trainer,heldItemName:p.heldItem,heldItemId:row.itemId,heldInventoryId:inventory,
      _heldEffects:[effect??{kind:'roundEndHeal',amount:1,lifetimeHealedLimit:3}]},
    inventoryRow:{id:inventory,quantity:row.quantity,used_count:row.usedCount??0,max_uses:snapshot.maxUses??null,
      units_json:row.units?.length?JSON.stringify(row.units):null}});
  if(!plan.hpDelta||plan.nextUsedCount===null){
    if(plan.message)events.push({kind:'held',key:p.key,label:plan.message,public:false});
    return true;
  }
  const actual=await closeoutHeal(db,campaign,state,p,plan.hpDelta);
  if(!actual)return true;
  const tx=mutationStates.get(db)!;
  if(plan.consumeItem&&actual===plan.hpDelta){
    await consumeEquippedHeld(db,campaign,state,p);
    state.heldUsed[p.key]=true;
  }else{
    tx.consumed.push({trainer,inventory});
    const split=plan.splitPlan;
    if(split){
      const mon=tx.rosters.get(trainer)?.state.pokemon.find(m=>m.values.dbId===id);
      if(!mon)fail(409,'BATTLE_HELD_CHANGED');
      row.quantity=split.remainingQuantity;
      row.usedCount=split.remainingUsed;
      row.units=split.remainingUnits;
      row.equippedTo=row.equippedTo!.filter(e=>e.pokemonId!==id);
      appendInventory({trainer,...bag} as Parameters<typeof appendInventory>[0],
        {...snapshot,section:row.section||'BORSA'},1,snapshot.maxUses??null);
      row=bag.items[bag.items.length-1];
      row.equippedTo=[holder];row.availableQuantity=0;row.units=split.movedUnit??[];
      Object.assign(mon.values,{heldInventoryId:row.dbId,heldItemId:row.itemId,heldItemName:row.name});
    }
    row.usedCount=plan.nextUsedCount-plan.hpDelta+actual;
    if(row.units?.length)row.units[0].usedCount=row.usedCount;
  }
  events.push({kind:'held',key:p.key,label:p.publicName+' · '+card.heldItemName+' · +'+actual+' PS'+
    (p.heldItem?'':' · esaurito')});
  return true;
}

function applyAuraWheel(state:BattleState,p:BattleParticipant,move:BattleMove){
  if(move.slug!=='aura-wheel'||!p.pokemonId)return;
  const slug=state.battleForms[p.pokemonId]?.slug;
  move.type=resolveEffectiveMove({state,move,rules:{slug:move.slug},
    attacker:{...p,dbId:p.pokemonId,formName:slug,species:slug===undefined?p.species:undefined}}).type;
}

async function setFormMax(db:D1Database,campaign:string,state:BattleState,p:BattleParticipant,delta:number){
  const pool=p.stanceHp;
  const baseMax=p.hpMax!-(pool?.extra??0);
  const max=Math.max(1,baseMax+delta);
  const before=p.hpCurrent!;
  if(pool?.formOnly)delete p.stanceHp;
  if(max!==baseMax)p.stanceHp={extra:max-baseMax,remaining:Math.max(0,before-baseMax),formOnly:true};
  p.hpMax=max;
  if(before>Math.min(baseMax,max)){
    await applyParticipantHpDelta(db,campaign,state,p,Math.min(baseMax,max)-before,0,false);
  }
}

async function arriveSchool(db:D1Database,campaign:string,state:BattleState,p:BattleParticipant,events:Record<string,unknown>[]){
  const id=p.pokemonId;
  if(!id||!p.speciesId||state.battleForms[id]?.mega)fail(409,'FORM_UNAVAILABLE');
  const tx=mutationStates.get(db)!;
  const card=p.trainerId?(await battleProfiles(db,campaign,[id])).get(id):JSON.parse(tx.wild.get(id)!.profile);
  if(!card||card.speciesId!==p.speciesId||!card.stats||Number(String(card.dexNumber).replace(/^#/,''))!==746)
    fail(409,'BATTLE_PARTICIPANT_STALE');
  const plan=planSchoolingArrival(p,{dbId:id,rank:card.rank});
  const base=await resolveBattleForm(db,p.speciesId,'');
  const target=await resolveBattleForm(db,p.speciesId,'wishiwashi-school');
  if(!plan.ok||!base||base.speciesId!==p.speciesId||!target)fail(409,'FORM_UNAVAILABLE');
  const defense=await currentBattleDefense(db,campaign,id);
  const settings=defense?JSON.parse(defense.snapshot).settings:null;
  const stats=formOffsets(card.stats,base.template,target.template,Boolean(settings&&JSON.parse(settings).defenseMode==='tabletop'));
  if(!stats)fail(409,'FORM_UNAVAILABLE');
  const old=progressionRankIndex(card.rank)!,rank=progressionRankIndex(plan.nextRank)!;
  const bonus=rank>=6&&old<6?3:0;
  stats.delta.defense+=bonus;
  stats.delta.specialDefense+=bonus;
  const missing=p.hpMax!-p.hpCurrent!;
  const blocked=await hasCampaignHealBlock(db,campaign,id,p.trainerId);
  await setFormMax(db,campaign,state,p,stats.hp+bonus);
  const fx=ensureCombatEffect(state,p.key);
  delete fx.schoolingDue;delete fx.schoolingCancelled;
  const restore=Math.max(1,p.hpMax!-(blocked?missing:0));
  if(restore!==p.hpCurrent)await applyParticipantHpDelta(db,campaign,state,p,restore-p.hpCurrent!,0,false);
  state.battleForms[id]={slug:target.slug,speciesId:target.speciesId,rank:plan.nextRank,rankBonus:bonus,
    offsets:stats.delta,formName:String(target.template.formName??''),spriteUrl:typeof target.template.spriteUrl==='string'?target.template.spriteUrl:undefined};
  events.push({kind:'ability_choice',key:p.key,public:false,label:p.name+' · Banco · Forma Banco'});
}

function checkSchoolHealing(state:BattleState,p:BattleParticipant,before:number,after:number){
  const fx=state.combatEffects[p.key];
  if(!fx)return;
  if(after>before&&fx.schoolingDue!==undefined){
    delete fx.schoolingDue;
    fx.schoolingCancelled=true;
  }
  if(after*2>p.hpMax!)delete fx.schoolingCancelled;
}

async function syncPowerConstruct(db:D1Database,campaign:string,state:BattleState,events:Record<string,unknown>[],roundEnd=false){
  for(const p of Object.values(state.participants)){
    const id=p.pokemonId;
    if(!id||p.captured||!p.active||!p.hpCurrent||!p.speciesId||state.sceneEnded||
      gasSuppressed.has(p)||!hasAbility(p,'power-construct','sciamefusione')||state.battleForms[id]?.mega)continue;
    const fx=ensureCombatEffect(state,p.key);
    if(fx.constructBase!==undefined&&(!roundEnd||p.hpCurrent*2>p.hpMax!))continue;
    const tx=mutationStates.get(db)!;
    const card=p.trainerId?(await battleProfiles(db,campaign,[id])).get(id):JSON.parse(tx.wild.get(id)!.profile);
    if(!card||card.speciesId!==p.speciesId)fail(409,'BATTLE_PARTICIPANT_STALE');
    if(fx.constructBase===undefined){
      const original=await db.prepare("SELECT form_key FROM battle_form_keys f JOIN species s ON s.id=f.species WHERE s.id=? AND s.dex='#718'")
        .bind(p.speciesId).first<{form_key:string}>();
      if(!original||!['zygarde-10','','zygarde-100'].includes(original.form_key))continue;
      fx.constructBase=original.form_key;
    }
    const saved=card.battleProfile?.battlePersistentForm;
    const resume=state.battleForms[id]===undefined&&saved&&['','zygarde-100'].includes(saved.slug);
    const current=state.battleForms[id]?.slug??fx.constructBase;
    if(!resume&&!roundEnd)continue;
    const plan=planFormRound({state:{round:state.round,participants:{[p.key]:p}},
      cardsByPokemonId:{[id]:{catalogFormKey:current,hpCurrent:p.hpCurrent,hpMax:p.hpMax!,abilities:['power-construct']}}});
    const action=plan.actions.find(a=>a.kind==='powerConstruct');
    if(!resume&&!action)continue;
    const target=await resolveBattleForm(db,p.speciesId,resume?saved.slug:action!.form);
    const base=await resolveBattleForm(db,p.speciesId,fx.constructBase);
    if(!target||!base||!card.stats||resume&&target.speciesId!==saved.speciesId)fail(409,'FORM_UNAVAILABLE');
    const defense=await currentBattleDefense(db,campaign,id);
    const settings=defense?JSON.parse(defense.snapshot).settings:null;
    const stats=formOffsets(card.stats,base.template,target.template,Boolean(settings&&JSON.parse(settings).defenseMode==='tabletop'));
    if(!stats)fail(409,'FORM_UNAVAILABLE');
    const missing=p.hpMax!-p.hpCurrent!;
    await setFormMax(db,campaign,state,p,stats.hp);
    const next={slug:target.slug,speciesId:target.speciesId};
    state.battleForms[id]={...next,offsets:stats.delta,formName:String(target.template.formName??''),
      spriteUrl:typeof target.template.spriteUrl==='string'?target.template.spriteUrl:undefined};
    if(resume)continue;
    const blocked=await hasCampaignHealBlock(db,campaign,id,p.trainerId);
    const restore=Math.max(1,p.hpMax!-(blocked?missing:0));
    await applyParticipantHpDelta(db,campaign,state,p,restore-p.hpCurrent!,p.willMax!-p.willCurrent!,false);
    state.conditions[p.key]={};
    if(state.will[p.key])state.will[p.key].spentLast=false;
    writePersistentForm(tx,campaign,p,next);
    events.push({kind:'ability',key:p.key,public:false,label:blocked?p.name+' · Sciamefusione · recupero PS bloccato':action!.message});
  }
}

async function syncZen(db:D1Database,campaign:string,state:BattleState,events:Record<string,unknown>[],roundEnd=false){
  if(state.sceneEnded)return;
  const now=Math.floor(Date.now()/1000);
  for(const p of Object.values(state.participants)){
    const id=p.pokemonId;
    if(!id||p.captured||!p.speciesId||state.battleForms[id]?.mega)continue;
    const existing=state.battleForms[id];
    if(existing?.expiresAt){
      if(existing.expiresAt>now)continue;
      if(existing.previousTypes!==undefined)p.types=existing.previousTypes;
      await setFormMax(db,campaign,state,p,0);
      delete state.battleForms[id];
    }
    if(!p.active||!p.hpCurrent||gasSuppressed.has(p)||!hasAbility(p,'zen-mode','stato-zen'))continue;
    const fx=ensureCombatEffect(state,p.key);
    if(fx.zenChecked&&(!roundEnd||p.hpCurrent*2>p.hpMax!))continue;
    const tx=mutationStates.get(db)!;
    const card=p.trainerId?(await battleProfiles(db,campaign,[id])).get(id):JSON.parse(tx.wild.get(id)!.profile);
    if(!card||card.speciesId!==p.speciesId)fail(409,'BATTLE_PARTICIPANT_STALE');
    const original=await db.prepare("SELECT form_key FROM battle_form_keys f JOIN species s ON s.id=f.species WHERE s.id=? AND s.dex='#555'")
      .bind(p.speciesId).first<{form_key:string}>();
    if(!original||!['','darmanitan-galarian'].includes(original.form_key))continue;
    fx.zenChecked=true;
    const expected=original.form_key?'darmanitan-galarian-zen':'darmanitan-zen';
    const stored=card.battleProfile?.battlePersistentForm;
    const resume=stored?.slug===expected&&Number.isSafeInteger(stored.expiresAt)&&stored.expiresAt>now;
    if(!resume&&!roundEnd)continue;
    const result=planFormRound({state:{round:state.round,participants:{[p.key]:p}},
      cardsByPokemonId:{[id]:{dexNumber:555,species:original.form_key||'darmanitan',
        hpCurrent:p.hpCurrent,hpMax:p.hpMax!,abilities:['zen-mode']}}});
    const action=result.actions.find(a=>a.kind==='zenMode');
    if(!resume&&action?.form!==expected)continue;
    const target=await resolveBattleForm(db,p.speciesId,expected);
    const base=await resolveBattleForm(db,p.speciesId,original.form_key);
    if(!target||!base||!card.stats||resume&&target.speciesId!==stored.speciesId)fail(409,'FORM_UNAVAILABLE');
    const defense=await currentBattleDefense(db,campaign,id);
    const settings=defense?JSON.parse(defense.snapshot).settings:null;
    const stats=formOffsets(card.stats,base.template,target.template,Boolean(settings&&JSON.parse(settings).defenseMode==='tabletop'));
    if(!stats)fail(409,'FORM_UNAVAILABLE');
    await setFormMax(db,campaign,state,p,stats.hp);
    const next={slug:expected,speciesId:target.speciesId,expiresAt:resume?stored.expiresAt:nextRomeMidnight(now)};
    state.battleForms[id]={...next,offsets:stats.delta,previousTypes:p.types??'',formName:String(target.template.formName??''),
      spriteUrl:typeof target.template.spriteUrl==='string'?target.template.spriteUrl:undefined};
    if(typeof target.template.types==='string'){
      (state.sceneBaseTypes??={})[id]??=p.types??'';
      p.types=target.template.types;
    }
    if(!resume){
      writePersistentForm(tx,campaign,p,next);
      events.push({kind:'ability',key:p.key,public:false,label:action!.message});
    }
  }
}

function writePersistentForm(tx:MutationState,campaign:string,p:BattleParticipant,form:{slug:string;speciesId:number;expiresAt?:number}|null){
  const table=p.trainerId?'profiles':'wild_profiles';
  if(form){
    tx.writes.push({sql:`UPDATE ${table} SET profile=json_set(profile,'$.battleProfile',
      json_set(coalesce(profile->>'$.battleProfile','{}'),'$.battlePersistentForm',json(?)))
      WHERE campaign=? AND pokemon=?`,args:[JSON.stringify(form),campaign,p.pokemonId]});
  }else{
    tx.writes.push({sql:`UPDATE ${table} SET profile=json_remove(profile,'$.battleProfile.battlePersistentForm')
      WHERE campaign=? AND pokemon=?`,args:[campaign,p.pokemonId]});
  }
}

async function syncIceFaces(db:D1Database,campaign:string,state:BattleState,events:Record<string,unknown>[],roundEnd=false){
  if(state.sceneEnded)return;
  for(const p of Object.values(state.participants)){
    const id=p.pokemonId;
    if(!id||p.captured)continue;
    const enabled=p.active&&!gasSuppressed.has(p)&&hasAbility(p,'ice-face','gelofaccia')&&!state.battleForms[id]?.mega;
    if(!enabled){
      if(p.stanceHp?.ice){
        p.hpCurrent!-=p.stanceHp.remaining;p.hpMax!-=2;
        const extra=p.stanceHp.extra-2;
        if(extra)p.stanceHp={extra,remaining:0,formOnly:true};
        else delete p.stanceHp;
      }
      const fx=state.combatEffects[p.key];
      if(fx)delete fx.iceColdSince;
      continue;
    }
    if(!p.speciesId)continue;
    const fx=ensureCombatEffect(state,p.key);
    const tx=mutationStates.get(db)!;
    const readCard=async()=>p.trainerId?(await battleProfiles(db,campaign,[id])).get(id):JSON.parse(tx.wild.get(id)!.profile);
    const change=async(broken:boolean,save:boolean)=>{
      const card=await readCard();
      if(!card||card.speciesId!==p.speciesId)fail(409,'BATTLE_PARTICIPANT_STALE');
      const target=await resolveBattleForm(db,p.speciesId!,broken?'eiscue-no-ice':'');
      const base=await resolveBattleForm(db,p.speciesId!,fx.iceOriginal!);
      if(!target||!base||!card.stats)fail(409,'FORM_UNAVAILABLE');
      const defense=await currentBattleDefense(db,campaign,id);
      const settings=defense?JSON.parse(defense.snapshot).settings:null;
      const stats=formOffsets(card.stats,base.template,target.template,Boolean(settings&&JSON.parse(settings).defenseMode==='tabletop'));
      if(!stats)fail(409,'FORM_UNAVAILABLE');
      await setFormMax(db,campaign,state,p,stats.hp);
      const next={slug:target.slug,speciesId:target.speciesId};
      state.battleForms[id]={...next,offsets:stats.delta,formName:String(target.template.formName??''),
        spriteUrl:typeof target.template.spriteUrl==='string'?target.template.spriteUrl:undefined};
      fx.iceFaceHp=broken?0:2;
      if(!save)return;
      writePersistentForm(tx,campaign,p,broken||fx.iceOriginal!==''?next:null);
      events.push({kind:'ability',key:p.key,public:false,label:p.name+' · Gelofaccia · '+(broken?'ghiaccio infranto':'ghiaccio ripristinato')});
    };
    if(fx.iceOriginal===undefined){
      const card=await readCard();
      if(!card||Number(String(card.dexNumber).replace(/^#/,''))!==875)continue;
      const original=await db.prepare("SELECT form_key FROM battle_form_keys f JOIN species s ON s.id=f.species WHERE s.id=? AND s.dex='#875'")
        .bind(p.speciesId).first<{form_key:string}>();
      if(!original||!['','eiscue-no-ice'].includes(original.form_key))continue;
      fx.iceOriginal=original.form_key;
      const slug=card.battleProfile?.battlePersistentForm?.slug??original.form_key;
      if(!['','eiscue-no-ice'].includes(slug))fail(409,'FORM_UNAVAILABLE');
      if(slug!==original.form_key)await change(slug==='eiscue-no-ice',false);
      else fx.iceFaceHp=slug===''?2:0;
    }
    if(p.stanceHp?.ice){
      fx.iceFaceHp=p.stanceHp.remaining;
      if(!fx.iceFaceHp){
        p.hpMax!-=p.stanceHp.extra;
        delete p.stanceHp;
        fx.iceBrokenRound=state.round;
        await change(true,true);
      }
    }
    const card={dbId:id,dexNumber:875,species:fx.iceFaceHp?'eiscue':'eiscue-no-ice',
      hpCurrent:p.hpCurrent??0,hpMax:p.hpMax??0,abilities:['ice-face']};
    const input={state:{round:state.round,turnSequence:state.turnSequence,participants:{[p.key]:p},
      combatEffects:{[p.key]:fx},effects:{weather:{kind:'Meteo',name:conditionWeather(state,p)??''}}},
      cardsByPokemonId:{[id]:card}};
    const weather=planIceWeather(input);
    if(weather.clearIceColdSince.includes(p.key))delete fx.iceColdSince;
    else fx.iceColdSince??=weather.setIceColdSince[p.key];
    if(roundEnd&&planFormRound(input).actions.some(a=>a.kind==='iceFaceRestore')){
      await change(false,true);
      delete fx.iceColdSince;
    }
    if((!p.stanceHp||p.stanceHp.formOnly)&&fx.iceFaceHp&&(p.hpCurrent??0)>0){
      p.stanceHp={extra:2+(p.stanceHp?.extra??0),remaining:fx.iceFaceHp,ice:true};
      p.hpCurrent!+=fx.iceFaceHp;p.hpMax!+=2;
    }
  }
}

async function finishHungerSwitch(db:D1Database,state:BattleState,events:Record<string,unknown>[]){
  for(const p of Object.values(state.participants)){
    const id=p.pokemonId;
    if(!id||!p.active||!p.speciesId||(p.hpCurrent??0)<=0||gasSuppressed.has(p)||state.battleForms[id]?.mega||
       !hasAbility(p,'hunger-switch','pancialterna'))continue;
    const source=await db.prepare("SELECT form_key FROM battle_form_keys JOIN species ON species.id=battle_form_keys.species WHERE species.id=? AND species.dex='#877'")
      .bind(p.speciesId).first<{form_key:string}>();
    if(source?.form_key!==''&&source?.form_key!=='morpeko-hangry')continue;
    const current=state.battleForms[id]?.slug??source.form_key;
    const {actions}=planFormRound({
      state:{round:state.round,participants:{[p.key]:p},battleForms:{[id]:{slug:current}}},
      cardsByPokemonId:{[id]:{hpCurrent:p.hpCurrent!,hpMax:p.hpMax??p.hpCurrent!,abilities:['hunger-switch']}}
    });
    const action=actions[0];
    if(action?.kind!=='hungerSwitch')continue;
    const target=await resolveBattleForm(db,p.speciesId,action.form);
    if(!target)continue;
    const {formName,spriteUrl}=target.template;
    state.battleForms[id]={slug:target.slug,speciesId:target.speciesId,
      formName:typeof formName==='string'?formName:'',spriteUrl:typeof spriteUrl==='string'?spriteUrl:undefined};
    events.push({kind:'ability',key:p.key,label:action.message,public:false});
  }
}

async function finishBattleRound(db:D1Database,campaign:string,state:BattleState,newEvents:Record<string,unknown>[]){
  const terrain=activeTerrain(state);
  // End-of-round condition ticks, field hazards, aqua-ring/ingrain, wish heals
  for(const p of Object.values(state.participants))if(p.active)await refreshActionVitals(db,campaign,state,p);
  for(const p of Object.values(state.participants)){
    if(!p.active||(p.hpCurrent??0)<=0)continue;
    const conds=state.conditions[p.key]??{};
    const localWeather=conditionWeather(state,p),abilities=p.abilities??[];
    let roundDmg=0,poisonHealing=0;
    const ongoing=state.combatEffects[p.key]?.ongoingDamage;
    if(ongoing){
      const tick=planOngoingTick({state,participantKey:p.key,pokemonTypes:p.types,
        damageAllowed:!hasAbility(p,'wonder-guard','magidifesa'),
        roller:pool=>rollBattlePool({mode:'digital',pool,formula:'Danno continuo'})});
      if(tick.status==='applied'){
        roundDmg+=tick.amount;
        state.combatEffects[p.key].ongoingDamage=tick.nextCombatEffects[p.key].ongoingDamage??undefined;
        newEvents.push({kind:'damage',key:p.key,label:p.publicName+' · '+ongoing.move+' · '+tick.amount+' danni continui',roll:tick.roll});
      }
    }
    for(const [cid,rec] of Object.entries(conds)){
      const spec=BATTLE_CONDITIONS[cid];
      if(['poison','toxic'].includes(cid)&&battlePoisonHeal(p)){
        poisonHealing=1;rec.poisonHealRounds=(rec.poisonHealRounds??0)+1;
        if(rec.poisonHealRounds>=3)delete conds[cid];
        continue;
      }
      const bypassed=Boolean(rec.corroded||rec.bypassedImmunity);
      if(spec&&spec.damage>0&&(bypassed||!battleConditionImmune(p,cid,localWeather,false))&&!battleStatusDamageSuppressed(p,cid,bypassed)){
        roundDmg+=spec.damage+spec.growth*(rec.elapsed??0);rec.elapsed=(rec.elapsed??0)+1;
      }
    }
    if(!weatherDamageBlocked(p,localWeather)){
      if(!coverForParticipant(state,p.key).fullBlock)roundDmg+=roundEndHazardDamage(localWeather,p.types??'');
      if(localWeather==='sole-cocente'){
        if(abilities.some(a=>['dry-skin','pellearsa'].includes(a)))roundDmg+=1;
        if(abilities.some(a=>['solar-power','solarpotere'].includes(a)))roundDmg+=1;
      }
    }
    const grass=state.effects['managed-terrain'];
    const healsSide=grass?.healingActive===undefined||grass.healingActive&&grass.team===p.team;
    let baseHeal=poisonHealing+(terrain==='terrain-grass'&&p.isPokemon&&healsSide?1:0);
    if(localWeather==='pioggia'){
      if(abilities.some(a=>['rain-dish','copripioggia'].includes(a)))baseHeal+=1;
      if(abilities.some(a=>['hydration','idratazione'].includes(a))){
        const cures=Object.keys(conds).filter(cid=>BATTLE_CONDITIONS[cid]);
        for(const cid of cures)delete conds[cid];
        if(cures.length)newEvents.push({kind:'condition',key:p.key,label:`${p.publicName} · Idratazione`,cures});
      }
    }
    if(['neve','grandine','bufera'].includes(localWeather??'')&&abilities.some(a=>['ice-body','corpogelo'].includes(a)))baseHeal+=1;
    const actualHeal=await allowedHealAmount(db,campaign,{...p,hpCurrent:(p.hpCurrent??0)-roundDmg},state,baseHeal);
    if(roundDmg||actualHeal){
      const applied=await applyParticipantHpDelta(db,campaign,state,p,actualHeal-roundDmg);
      newEvents.push({kind:'tick',key:p.key,label:`${p.publicName} · fine round · -${roundDmg} / +${actualHeal} PS`,damage:roundDmg,healing:actualHeal,applied});
    }
    const fx=state.combatEffects[p.key];
    let roundHeal=0;
    if(fx?.aquaRing||fx?.ingrain)roundHeal+=1;
    if(fx?.wish&&fx.wish.round<=state.round+1){
      roundHeal+=fx.wish.amount;
      delete fx.wish;
    }
    if(roundHeal>0&&(p.hpCurrent??0)>0){
      const actual=await allowedHealAmount(db,campaign,p,state,roundHeal);
      if(actual>0){
        await applyParticipantHpDelta(db,campaign,state,p,actual);
        newEvents.push({kind:'tick',label:`${p.publicName}: +${actual} PS rigenerazione`,key:p.key});
      }
    }
    if((p.hpCurrent??0)>0){
      let heldHeal=0;
      if(!gearBlocked(state,p)){
        const passive=canonicalPassiveHeldRule(p.heldItem);
        const recovered=await applyHeldRecovery(db,campaign,state,p,newEvents);
        const damage=heldBonus(heldCarrier(p),'roundEndDamage');
        if(damage>0&&isManualDamageAllowed(p.abilities,'indirect')){
          const applied=await applyParticipantHpDelta(db,campaign,state,p,-damage);
          newEvents.push({kind:'held',key:p.key,label:p.publicName+' · '+p.heldItem+' · '+(-applied.delta)+' danni'});
        }else if(!recovered&&passive==='leftovers'){
          heldHeal=1;
        }else if(!recovered&&!damage&&passive==='black-sludge'){
          const isPoison=(p.types??'').split(/[\s/,;|]+/).map(typeKey).includes('poison');
          if(isPoison)heldHeal=1;
          else if(isManualDamageAllowed(p.abilities,'indirect')){
            await applyParticipantHpDelta(db,campaign,state,p,-1);
            newEvents.push({kind:'held',label:`${p.publicName}: Fangopece infligge 1 danno`,key:p.key});
          }
        }
      }
      if(heldHeal){
        const amount=await closeoutHeal(db,campaign,state,p,heldHeal);
        if(amount>0){newEvents.push({kind:'held',key:p.key,label:`${p.publicName} · +${amount} PS`});}
      }
    }
  }
  await tickSeeds(db,campaign,state,newEvents);
  await finishAdvancedRound(db,campaign,state,newEvents);
  for(const p of Object.values(state.participants)){
    const due=state.combatEffects[p.key]?.schoolingDue;
    if(due!==undefined&&due<=state.round+1&&p.active&&p.hpCurrent&&p.hpCurrent*2<=p.hpMax!&&
        !gasSuppressed.has(p)&&hasAbility(p,'schooling','banco'))await arriveSchool(db,campaign,state,p,newEvents);
  }
  await syncZen(db,campaign,state,newEvents,true);
  await syncIceFaces(db,campaign,state,newEvents,true);
  await finishHungerSwitch(db,state,newEvents);
  await syncPowerConstruct(db,campaign,state,newEvents,true);
  for(const p of Object.values(state.participants))await updateFury(db,campaign,state,p,newEvents);
  await finishCloseoutRound(db,campaign,state,newEvents);
  await resolveGrudge(db,campaign,state,newEvents);
  await triggerBattleBerries(db,campaign,state,newEvents);
  applyRoundStats(state,newEvents);
  await restoreBalls(db,campaign,state,'roundBalls',newEvents);
  delete state.roundComplete;
  state.round+=1;
  state.obedience={};
  state.roundActions={};
  state.lineupChanges={};
  for(const p of Object.values(state.participants)){
    delete p.coverTurnDeferred;
    if(p.pendingArena===undefined)continue;
    if(p.active&&p.kind==='trainer'&&!(state.official&&p.pendingArena))p.inArena=p.pendingArena;
    delete p.pendingArena;
  }
  for(const fx of Object.values(state.combatEffects))delete fx.moveChains;
  state.healing={};
  state.finishedActions={};

  for(const [ek,eff] of Object.entries(state.effects)){
    if(eff.rounds!==null){
      eff.rounds-=1;
      if(eff.rounds<=0){
        delete state.effects[ek];
        newEvents.push({kind:'field',label:`Effetto terminato: ${eff.name}`,public:!eff.secret});
      }
    }
  }
  newEvents.push({kind:'round',label:`Round ${state.round}`});
  state.turnSequence=0;
  if(state.catalogDelayedConditions){
    const delayed=planCatalogStartRound({state:{round:state.round,participants:state.participants,catalogDelayedConditions:state.catalogDelayedConditions}});
    state.catalogDelayedConditions=delayed.nextCatalogDelayedConditions;
    for(const trigger of delayed.triggers){
      const applied=await addConditionWithEscalation(db,campaign,state,trigger.key,'sleep',trigger.name);
      if(applied)newEvents.push({kind:'condition',key:trigger.key,label:trigger.name+' · Sonno'});
    }
  }
  if(state.v6Wishes){
    const wishes=planV6Wishes(state);
    state.v6Wishes=wishes.nextWishes;
    for(const wish of wishes.journal){
      const healed=await closeoutHeal(db,campaign,state,state.participants[wish.key],wish.amount);
      newEvents.push({kind:'tick',label:'Desiderio · +'+healed+' PS',key:wish.key,healed,public:false});
    }
  }
  await resolveDelayedDamage(db,campaign,state,newEvents);
  applyRoundOrder(state,newEvents);
  syncAbilityWeather(state,new Set(Object.keys(state.participants)),newEvents);
  await resolveExtremeWeather(db,campaign,state,newEvents);
  state.activeKey=currentTurnOrder(state).find(k=>(state.participants[k].hpCurrent??0)>0)??null;
}

function currentTurnOrder(state:BattleState){
  return orderedTurnKeys(Object.values(state.participants).filter(p=>(p.readyRound??0)<=state.round),isTrickRoom(state));
}

async function continueAutomaticPass(db:D1Database,campaign:string,state:BattleState,status:string,action:string,events:Record<string,unknown>[]){
  delete state.roundComplete;
  const {autoPass,autoRoll}=state.combatRules;
  if(status!=='active'||(!autoPass&&!autoRoll)||state.ambush||Object.keys(state.pending).length)return;
  const order=currentTurnOrder(state);
  if(!order.length)return;
  for(const effects of Object.values(state.combatEffects)){
    const special=effects as CombatEffectsEntry&{escapeOptions?:unknown;dance?:unknown;charge?:unknown};
    if(special.escapeOptions||special.dance||special.charge)return;
  }
  const leaving=state.activeKey?state.conditions[state.activeKey]:undefined;
  if(leaving?.flinch||leaving?.sleep?.earlyBirdTurns!==undefined)return;
  const autoStep=autoRoll&&['start','resume','submit','finish_actions','decline_fate','push_fate','will','resolve','advance_turn','obedience','disobedience_decision'].includes(action);
  if(autoStep)await refreshTargetHp(db,campaign,state,()=>true);
  const living=order.filter(key=>(state.participants[key].hpCurrent??0)>0);
  if(!living.length)return;
  const eligible=new Set(living.filter(key=>reservedActions(state,key)<battleActionLimit(state,key)));
  if(!eligible.size){
    state.roundComplete=true;
    if(autoStep&&new Set(living.map(key=>state.participants[key].team)).size>1){
      await finishBattleRound(db,campaign,state,events);
    }
    return;
  }
  if(!autoPass)return;
  if(state.activeKey&&eligible.has(state.activeKey))return;
  const start=state.activeKey?order.indexOf(state.activeKey):-1;
  for(let offset=1;offset<=order.length;offset++){
    const key=order[(start+offset)%order.length];
    if(!eligible.has(key))continue;
    state.activeKey=key;
    state.turnSequence+=1;
    events.push({kind:'auto_pass',label:'Passaggio automatico al prossimo partecipante disponibile',public:false,key});
    return;
  }
}
function assertActionCapacity(state:BattleState,key:string,cost:number,exclude?:string){
  if(cost>0&&state.finishedActions?.[key])
    fail(409,'ACTION_LIMIT_REACHED','Azioni del round già terminate per questo partecipante.');
  if(cost>0&&reservedActions(state,key,exclude)+cost>battleActionLimit(state,key))
    fail(409,'ACTION_LIMIT_REACHED','Azioni del round esaurite o già impegnate.');
}

function lowHpMoveAbility(p:BattleParticipant|undefined,moveType:unknown){
  return p?lowHpAbility({abilities:p.abilities},{type:cleanText(moveType,40)}):null;
}

function applyBattleActionModifiers(state:BattleState,p:BattleParticipant,input:Record<string,unknown>,roll:BattleRoll,master:boolean,options:{damage?:boolean;ignorePain?:boolean}={}){
  if(roll.mode==='successes'&&roll.chanceDie)return roll;
  const uses=state.will[p.key];
  if(roll.mode!=='successes'||options.damage&&['average','maximum'].includes(state.combatRules.damageMode)){
    const failed=roll.faces.findIndex(face=>face<4);
    if(!options.damage&&uses?.round===state.round&&uses.roundMode==='reroll'&&failed>=0){
      let face:number;
      if(roll.mode==='physical'){
        if(typeof input.willRerollFace!=='number'||!Number.isInteger(input.willRerollFace)||input.willRerollFace<1||input.willRerollFace>6)
          fail(400,'WILL_REROLL_FACE_REQUIRED');
        face=input.willRerollFace;
      }else face=rollBattlePool({mode:'digital',pool:1}).faces[0];
      roll.willReroll={from:roll.faces[failed],to:face};roll.faces[failed]=face;
      if(face>=4)roll.successes+=1;
    }
    const formula=roll.formula.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-');
    const exempt=/(?:^|-)(?:vit|vitalita|vitality|vol|will|willpower|volonta)(?:-|$)/.test(formula);
    if(!exempt&&!options.ignorePain&&!(master&&input.ignorePain===true))roll.painPenalty=Math.max(0,battlePainPenalty(p.hpCurrent??0,p.hpMax??0)-(uses?.painIgnored??0));
  }
  if(state.conditions[p.key]?.confusion&&state.conditions[p.key].confusion.clearRound!==state.round&&!activeConditionImmune(state,p,'confusion'))
    roll.conditionPenalty=confusionPenaltyByRank(p.rank);
  if(p.pokemonId&&state.closeout?.[p.pokemonId]?.curse)roll.conditionPenalty=(roll.conditionPenalty??0)+1;
  delete roll.effectiveSuccesses;
  roll.effectiveSuccesses=effectiveBattleSuccesses(roll);
  roll.passed=roll.effectiveSuccesses>=roll.difficulty;
  return roll;
}

async function refreshActionVitals(db:D1Database,campaign:string,state:BattleState,p:BattleParticipant){
  if(!p.trainerId||p.pokemonId&&state.battleForms[String(p.pokemonId)]?.mega?.active)return;
  const changes=mutationStates.get(db)!.rosters;
  const loaded=changes.get(p.trainerId)??await loadRoster(db,campaign,p.trainerId);
  const vitals=p.pokemonId?loaded?.state.pokemon.find(mon=>mon.values.dbId===p.pokemonId)?.values:loaded?.state.trainer;
  if(!loaded||!vitals)fail(409,'BATTLE_PARTICIPANT_STALE');
  p.hpCurrent=vitals.hpCurrent+(p.stanceHp?.remaining??0);p.hpMax=vitals.hpMax+(p.stanceHp?.extra??0);p.willCurrent=vitals.willCurrent;p.willMax=vitals.willMax;
  changes.set(p.trainerId,loaded);
}

function simpleCriticalFateOutcome(state:BattleState,pending:PendingAction,boosted:BattleRoll){
  const move=pending.move,source=state.participants[pending.key];
  if(pending.kind!=='move'||!pending.roll?.passed||!move?.id||pending.damageBase===undefined||pending.hooks?.length||
    pending.targets.length!==1||move.properties||damageCategory(move.category)==='support')return null;
  const target=state.participants[pending.targets[0]];
  if(!target?.active||shieldAgainst(state,pending,target.key).reduction||(target.hpCurrent??0)<1||source?.heldItem||target.heldItem||!typeKey(move.type??'')||!target.types)return null;
  const supported=new Set(['torrent','acquaiuto','blaze','aiutofuoco','overgrow','erbaiuto','swarm','aiutinsetto',
    'super-luck','supersorte','sniper','cecchino','battle-armor','lottascudo','shell-armor','guscioscudo']);
  if([...source?.abilities??[],...target.abilities??[]].some(ability=>!supported.has(ability)))return null;
  const preview=computeDamageWithWeather({rawSuccesses:1,defense:0,attackType:move.type??'',defenderTypes:target.types,
    ...damageAbilityContext(state,source,target,move.type??'',pending.effectProfile?.closeoutHit,move),
    damaging:true,weather:activeWeather(state),terrain:activeTerrain(state),category:damageCategory(move.category)});
  if(preview.typeMod===null||preview.damage===0)return null;
  const options={attackType:move.type??'',attackerTypes:source?.types??'',damaging:true,
    attackerAbilities:source?.abilities,defenderAbilities:target.abilities,
    luckyChantActive:(state.combatEffects[target.key]?.luckyChantRound??-1)>=state.round,
    infatuated:battleInfatuated(state,pending.key,target.key)};
  return !computeDamageBonuses({...options,accuracy:pending.roll}).critical&&computeDamageBonuses({...options,accuracy:boosted}).critical
    ?'Colpo critico':null;
}

async function updateFateDecisions(db:D1Database,campaign:string,state:BattleState,status:string){
  for(const pending of Object.values(state.pending)){delete pending.askFate;delete pending.fateOutcome;}
  if(status!=='active'||!state.combatRules.autoRoll)return;
  for(const pending of Object.values(state.pending).reverse()){
    const roll=pending.roll,p=state.participants[pending.key];
    if(!roll||!p?.active||(!['move','evade'].includes(pending.kind)&&!isClash(pending.kind))||!reactionReady(state,pending)||pending.declinedFate||pending.fatePrompt===false||
      roll.willFate||roll.chanceDie||pending.accuracyLocked||pending.counted||Object.keys(pending.damageByTarget??{}).length||
      Object.keys(pending.responsesByTarget??{}).length||
      state.will[p.key]?.round===state.round&&state.will[p.key].roundMode==='reroll')continue;
    if(pending.kind==='move'&&(!pending.targets.length||pending.targets.some(key=>!state.participants[key]?.active)))continue;
    const boosted=applyFateRoll(roll);
    const changesHit=pending.kind==='move'&&pending.targets.length
      ?pending.targets.some(key=>targetMissed(pending,key,roll)&&!targetMissed(pending,key,boosted))
      :!roll.passed&&effectiveBattleSuccesses(boosted)>=roll.difficulty;
    const outcome=changesHit
      ?(pending.kind==='move'?'Precisione riuscita':'Reazione riuscita'):simpleCriticalFateOutcome(state,pending,boosted);
    if(!outcome)continue;
    await refreshActionVitals(db,campaign,state,p);
    if((p.hpCurrent??0)<1||(p.willCurrent??0)<1)continue;
    pending.askFate=true;
    pending.fateOutcome=outcome;
    return;
  }
}

// Effective abilities are scoped to this projection or command. Never persist
// suppression over the ability selected by the owner (including two Gas teams).
const gasSuppressed=new WeakMap<BattleParticipant,string[]>();
function gasSource(p:BattleParticipant){
  const abilities=gasSuppressed.get(p)??p.abilities;
  return p.isPokemon&&abilities?.some(a=>['neutralizing-gas','gas-reagente','reagente'].includes(a));
}
function restoreAbilities(state:BattleState){
  for(const p of Object.values(state.participants)){
    const selected=gasSuppressed.get(p);
    if(!selected)continue;
    p.abilities??=selected;
    gasSuppressed.delete(p);
  }
}
function syncGas(state:BattleState){
  restoreAbilities(state);
  const members=Object.values(state.participants);
  const teams=new Set(members.filter(p=>p.active&&(p.hpCurrent??0)>0&&gasSource(p)).map(p=>p.team));
  if(!teams.size)return;
  for(const p of members){
    if(!p.active||!p.isPokemon||!p.abilities?.length||teams.size===1&&teams.has(p.team)||
        hasAbility(p,'multitype','multitipo'))continue;
    gasSuppressed.set(p,p.abilities);
    delete p.abilities;
  }
}
async function loadGas(db:D1Database,campaign:string,state:BattleState){
  if(!Object.values(state.participants).some(p=>p.active&&gasSource(p)))return;
  await refreshTargetHp(db,campaign,state,p=>!!gasSource(p));
  syncGas(state);
}
function gasAtDamage(source:BattleParticipant|undefined,target:BattleParticipant){
  return (source&&gasSuppressed.has(source)?1:0)+(gasSuppressed.has(target)?2:0);
}

function damageAbilityContext(state:BattleState,source:BattleParticipant|undefined,target:BattleParticipant,type:string,hit?:CloseoutHitMode,move?:BattleMove){
  const immunityBypass=move?.immunityBypass;
  const gravity=Object.values(state.effects).some(e=>e.presetId==='gravity'||e.key==='gravity'||e.kind==='gravity');
  const hostile=!!source&&source.team!==target.team;
  const actor=source?.pokemonId?state.closeout?.[source.pokemonId]:undefined;
  const victim=target.pokemonId?state.closeout?.[target.pokemonId]:undefined;
  const grounded=gravity||!!victim?.grounded||state.combatEffects[target.key]?.roostRound===state.round;
  const identified=!!(source?.pokemonId&&victim?.identifiedBy?.[source.pokemonId]||
    target.pokemonId&&actor?.identifiedBy?.[target.pokemonId]);
  const effectiveness=attackEffectiveness({move:{type,closeoutIdentified:identified,closeoutMiracleEye:actor?.miracleEye},
    rules:move?.slug==='hidden-power'?{closeoutMode:{closeoutPool:'superEffective'}}:immunityBypass?{closeoutMode:{immunityBypass}}:hit==='freezeDry'?{closeoutMode:{closeoutHit:hit}}:{},hostile,attacker:{abilities:source?.abilities},
    target:{...heldCarrier(target),types:target.types,species:target.species,abilities:target.abilities,hpCurrent:target.hpCurrent,hpMax:target.hpMax,
      battleGravity:gravity,battleGroundVulnerable:grounded,battleGrounded:grounded,battleFireWeakness:victim?.fireWeakness,
      battleAirborne:!grounded&&(!!victim?.airborne||(victim?.airborneUntil??0)>=state.round)}});
  if(effectiveness.modifier!==null&&effectiveness.modifier>0&&Object.values(state.effects).some(e=>
    e.fieldRule?.effect==='typePowerSuppression'&&e.fieldRule.moveType===typeKey(type)))effectiveness.modifier=0;
  return {effectiveness,
    heldSuperEffective:heldBonus(heldCarrier(source),'damageFlat',{type}),
    attackerAbilities:source?.abilities,defenderAbilities:target.abilities,defenderHpCurrent:target.hpCurrent,defenderHpMax:target.hpMax,
    hostile,allied:!!source&&source.key!==target.key&&source.team===target.team};
}

function damageCategory(raw:unknown):'physical'|'special'|'support'{
  const value=typeof raw==='string'?raw.toLowerCase():'';
  if(['support','supporto','status','stato'].includes(value))return 'support';
  return ['special','speciale'].includes(value)?'special':'physical';
}

function activeWeather(state:BattleState):string|null{
  for(const eff of Object.values(state.effects)){
    if(eff.kind==='weather')return fieldWeatherSlug(eff.presetId??statusSlug(eff.name));
  }
  return null;
}
// Mirrors pokelar_battle_move_rules (battle_routes.php:1991-2009) for the fields the
// move-usage planner consumes: slug, properties_text (catalogMove override included)
// and the mechanics profile from mechanics_json.
function moveUsageRulesFromRecord(record:Record<string,unknown>):MoveUsageRules{
  let profile:Record<string,unknown>|null=null;
  if(record.mechanics_json!=null&&record.mechanics_json!==''){
    try{profile=(typeof record.mechanics_json==='string'?JSON.parse(record.mechanics_json):record.mechanics_json) as Record<string,unknown>|null;}
    catch{profile=null;}
  }
  const mechanics=Array.isArray(profile?.mechanics)?profile?.mechanics as readonly ProtectionMechanic[]:[];
  const catalog=mechanics.find(m=>m.kind==='catalogMove');
  const properties=typeof catalog?.properties==='string'?catalog.properties:
    typeof record.properties_text==='string'?record.properties_text:'';
  return {
    ...(typeof record.slug==='string'&&record.slug?{slug:record.slug}:{}),
    properties_text:properties,
    ...(mechanics.length?{mechanicsProfile:{mechanics}}:{})
  };
}
function activeTerrain(state:BattleState):string|null{
  for(const eff of Object.values(state.effects)){
    if(eff.kind==='terrain')return eff.presetId??eff.name.toLowerCase();
  }
  return null;
}
function terrainV6(state:BattleState){
  const terrain=activeTerrain(state)?.replace(/^terrain-/,'');
  return V6_TERRAINS.find(t=>t===terrain)??null;
}
function isTrickRoom(state:BattleState):boolean{
  return Object.values(state.effects).some(eff=>eff.kind==='trick-room'||eff.presetId==='trick-room');
}
function hasScreen(state:BattleState,team:string,id:'reflect'|'light-screen'):boolean{
  return Object.values(state.effects).some(eff=>(eff.presetId===id||eff.presetId==='aurora-veil')&&eff.team===team);
}
function coverForParticipant(state:BattleState,key:string):{bonus:number;fullBlock:boolean}{
  let bonus=0,fullBlock=false;
  for(const eff of Object.values(state.effects)){
    if(eff.kind==='cover'&&(eff.team===key||eff.protectedKey===key)){
      const c=coverDefenseBonus(eff.presetId);
      if(c.fullBlock)fullBlock=true;
      if(c.bonus>bonus)bonus=c.bonus;
    }
  }
  return {bonus,fullBlock};
}

function targetAccuracy(p:PendingAction,key:string,roll=p.roll){
  return Math.max(0,(roll?effectiveBattleSuccesses(roll):0)-(p.targetPenalties?.[key]??0));
}
function targetMissed(p:PendingAction,key:string,roll=p.roll){
  return !!roll&&(!roll.passed||targetAccuracy(p,key,roll)<roll.difficulty);
}

function isClash(kind:string){return kind==='clash'||kind==='specialClash';}
function isDefense(kind:string){return kind==='evade'||kind==='noDefense'||isClash(kind);}
function reactionRule(p:PendingAction){
  if(isDefense(p.kind)&&p.kind!=='noDefense')return {timing:'early',number:6} as const;
  return p.reactionRule??parseReactionRule(cleanText(p.kind==='react'?p.label:p.move?.reaction,100));
}
function reactionReady(state:BattleState,p:PendingAction){
  if(!p.reactionTo)return true;
  const rule=reactionRule(p);
  if(!rule)return true;
  if(rule.timing==='late'&&(state.pending[p.reactionTo]||state.pending[p.reactionRoot??p.reactionTo]))return false;
  return !Object.values(state.pending).some(other=>{
    if(other.id===p.id||other.reactionTo!==p.reactionTo)return false;
    const competing=reactionRule(other);
    return competing?.timing===rule.timing&&
      (rule.timing==='early'?competing.number>rule.number:competing.number<rule.number);
  });
}
function assertReactionReady(state:BattleState,p:PendingAction){
  if(!reactionReady(state,p))fail(409,'REACTION_ORDER','Risolvi prima l’azione con precedenza.');
}

// Individual defenses only block their target. An early counter-move blocks the entire attack.
function pendingDefense(state:BattleState,p:PendingAction,key:string){
  return Object.values(state.pending).some(r=>r.maneuverParent===p.id||
    r.reactionTo===p.id&&reactionRule(r)?.timing!=='late'&&
    (p.kind!=='move'||r.key===key||!isDefense(r.kind)));
}

function chargeReach(state:BattleState,target:BattleParticipant,move?:BattleMove){
  return chargeAccess({combatEffects:state.combatEffects,pending:state.pending},target,{slug:move?.slug,mechanicsProfile:{mechanics:move?.unrestrictedReach?[{kind:'unrestrictedReach'}]:[]}});
}
function vulnerableInCharge(state:BattleState,target:BattleParticipant,move?:BattleMove){
  const reach=chargeReach(state,target,move);
  return reach.status==='ok'&&reach.vulnerable;
}
function piercesLayer(p:PendingAction,layer:string){
  if(p.move?.immunityBypass==='all')return true;
  if(layer==='forceField'&&p.effectProfile?.fieldRule?.phase==='beforeDamage')return true;
  const ignored=p.effectProfile?.chargeRule?.ignoreProtection;
  if(p.chargeRelease&&(ignored===true||Array.isArray(ignored)&&ignored.includes(layer)))return true;
  if(p.effectProfile?.closeoutHit==='futureSight')return true;
  return !!p.mechanic&&piercesBattleProtection({mechanicsProfile:{mechanics:[p.mechanic]}},layer);
}
function interceptsMove(state:BattleState,p:PendingAction,target:BattleParticipant){
  const source=state.participants[p.key];
  const rules={slug:p.move?.slug,properties_text:p.move?.properties};
  return !!state.combatEffects[target.key]?.decoyHp&&!!source&&source.team!==target.team&&!!p.move&&
    !hasMoveProperty(rules,'sonora','sound','sound-based')&&!piercesLayer(p,'substitute')&&!bypassesProtection(source,p.move,rules,true);
}
async function installDecoy(db:D1Database,campaign:string,state:BattleState,payer:BattleParticipant,recipient:BattleParticipant,exception:boolean){
  const fx=ensureCombatEffect(state,recipient.key);
  await refreshActionVitals(db,campaign,state,payer);
  if(!payer.hpCurrent||!recipient.pokemonId)fail(409,'DECOY_UNAVAILABLE');
  if(!exception&&(payer.hpCurrent<=2||fx.decoyHp))fail(409,'SUBSTITUTE_EXCEPTION_REQUIRED','Autorizza il costo che causa KO o la sostituzione dell’esca.');
  const card=await actorValues(db,campaign,recipient);
  const live=card&&liveTraits(state,recipient,card);
  const base=(await currentBattleDefense(db,campaign,recipient.pokemonId))?.values;
  fx.decoyDefense={defense:live?.derived?.defense??base?.defense??recipient.defense??1,
    specialDefense:live?.derived?.specialDefense??base?.specialDefense??recipient.specialDefense??1};
  await applyParticipantHpDelta(db,campaign,state,payer,-2);
  fx.decoyHp=2;
}
function shieldAgainst(state:BattleState,p:PendingAction,key:string){
  const fx=state.combatEffects[key];
  const rules={slug:p.move?.id?p.move.slug:undefined,properties_text:p.move?.properties,reaction:p.move?.reaction};
  const source=state.participants[p.key];
  if(key===p.key||piercesLayer(p,'shield')||p.move?.id&&bypassesProtection(source,p.move,rules,
      source?.team!==state.participants[key]?.team))return {reduction:0,negate:false,active:false};
  const active=!!getActiveShield({state:{round:state.round,combatEffects:{[key]:{
    shield:{round:fx?.protectedRound,name:'Protezione'}}}},pending:p,targetKey:key,rules});
  const profile=evaluateProfileShield(state,key,rules);
  return {active,reduction:Math.max(active?3:0,profile.reduction),negate:active||profile.negate,
    contactId:profile.reduction>0?profile.contactId:undefined};
}
function moveBlocked(state:BattleState,p:PendingAction,key:string){
  if(!vulnerableInCharge(state,state.participants[key],p.move)&&!piercesLayer(p,'cover')&&coverForParticipant(state,key).fullBlock)return 'cover-full';
  const reply=p.responsesByTarget?.[key];
  if(reply?.passed&&reply.successes>=targetAccuracy(p,key)){
    if(reply.kind==='evade')return 'evade';
    if(isClash(reply.kind))return 'clash';
  }
  return null;
}

function mayRespond(state:BattleState,attack:PendingAction,p:BattleParticipant){
  const key=p.key;
  if((p.readyRound??0)>state.round||attack.chargePreparation||vulnerableInCharge(state,p,attack.move)||attack.kind!=='move'||attack.key===key||!p.active||!p.isPokemon||(p.hpCurrent??0)<1||
    !attack.targets.includes(key)||attack.askFate||!attack.roll?.passed||targetMissed(attack,key)||
    attack.damageByTarget?.[key]||attack.responsesByTarget?.[key]||!reactionReady(state,attack)||
    Object.values(state.pending).some(r=>r.reactionTo===attack.id&&r.key===key)||
    moveBlocked(state,attack,key)||state.ambush?.target===key||
    reservedActions(state,key)>=battleActionLimit(state,key)||state.conditions[key]?.flinch)return false;
  return !isConditionBlockingAction(state,key,'evade',kind=>activeConditionImmune(state,p,kind));
}

function defenseChoices(state:BattleState,attack:PendingAction,p:BattleParticipant,moves:BattleMove[]){
  if(!mayRespond(state,attack,p))return [];
  const move=attack.move,rule=reactionRule(attack),options:string[]=[];
  const properties=statusSlug(cleanText(move?.properties,1000));
  const social=/(?:^|-)(tou|coo|bea|cut|cle|tough|cool|beauty|cute|clever|grinta|classe|bellezza|grazia|acume)(?:-|$)/.test(statusSlug(cleanText(move?.accuracyFormula,200)));
  const biding=state.preparedCounters?.[p.key]?.mode==='bide'&&damageCategory(move?.category)!=='support';
  if(!biding&&!social&&(!rule||rule.timing==='early'&&rule.number<6)&&!['field','alliedSide','enemySide'].includes(move?.targetMode??'')){
    const attackerId=state.participants[attack.key]?.pokemonId;
    const victim=p.pokemonId?state.closeout?.[p.pokemonId]:undefined;
    const cannotDodge=move?.slug==='blizzard'&&['neve','grandine','bufera'].includes(activeWeather(state)??'')||victim?.noDodge||(victim?.airborneUntil??0)>=state.round||
      attackerId&&(state.closeout?.[attackerId]?.miracleEye||victim?.identifiedBy?.[attackerId]);
    if(!cannotDodge&&!/infallibile|never-miss|non-schivabile|cannot-be-evaded/.test(properties))options.push('evade');
    if(state.participants[attack.key]?.isPokemon&&damageCategory(move?.category)!=='support'&&
      !/non-contrastabile|cannot-be-clashed|danno-fisso|fixed-damage|ignora.*difesa|ignore.*defen[cs]e/.test(properties)&&
      !/manovr|maneuver/i.test(move?.moveGroup??'')&&move?.slug!=='shadow-force'&&move?.immunityBypass!=='all'){
      for(const kind of ['clash','specialClash']){
        if(moves.some(counter=>canClash(move,counter,kind)))options.push(kind);
      }
    }
  }
  if(!(activeTerrain(state)==='terrain-psychic'&&groundedInBattle(state,p))&&moves.some(counter=>{
    const response=parseReactionRule(counter.reaction);
    return response&&(!rule||response.timing===rule.timing&&response.number>rule.number||
      response.timing==='late'&&rule.timing==='early');
  }))options.push('move');
  return options;
}

function canClash(incoming:BattleMove|undefined,counter:BattleMove,kind:string){
  const category=cleanText(counter.category,40).toLowerCase();
  return (kind==='clash'?['physical','fisica','fisico']:['special','speciale']).includes(category)&&
    (incoming?.targetMode!=='area'||counter.targetMode==='area');
}

// A successful clash replaces ordinary damage and its secondary effects. Each
// participant receives one type-adjusted impact. Across area counters only the
// excess over the largest previous counter may hit the original attacker.
async function clashImpact(db:D1Database,campaign:string,state:BattleState,source:BattleParticipant,
  target:BattleParticipant,move:BattleMove,previous:number,absorb:boolean){
  const hostile=source.team!==target.team;
  const bypass=hostile&&hasAbility(source,'mold-breaker','rompiforma','teravolt','turboblaze','piroturbina');
  const hp=target.hpCurrent??0;
  if(!bypass&&hasAbility(target,'fairy-aura','aurafolletto'))
    return {damage:0,applied:{before:hp,after:hp,delta:0,ability:'Aurafolletto'}};
  const {typeMod,abilityImmunity}=computeDamageWithWeather({
    rawSuccesses:1,attackType:cleanText(move.type,40),defenderTypes:target.types??'',damaging:true,
    category:damageCategory(move.category),defense:0,weather:conditionWeather(state,target),terrain:activeTerrain(state),
    ...damageAbilityContext(state,source,target,cleanText(move.type,40),undefined,move)
  });
  const bonus=typeMod!==null&&typeMod>0&&hostile&&hasAbility(source,'neuroforce','cerebroforza');
  const damage=damageAfterType(1,typeMod)+Number(bonus);
  const fx=ensureCombatEffect(state,target.key);
  let lost=Math.max(0,damage-previous),healing=0;
  if(!hostile&&hasAbility(target,'friend-guard','amicoscudo','telepathy','telepatia'))lost=0;
  if(absorb&&absorbsDamageByAbility(abilityImmunity)&&hp>0&&(state.healing?.[target.key]??0)<3){
    healing=await allowedHealAmount(db,campaign,target,state,1);
    state.healing??={};
    state.healing[target.key]=(state.healing[target.key]??0)+healing;
  }
  if(hp>0&&lost>=hp&&!fx.sturdy&&hasAbility(target,'sturdy','vigore')){
    lost=hp-1;fx.sturdy=true;
  }
  if(lost&&!bypass&&!fx.disguise&&hasAbility(target,'disguise','fantasmanto')){
    lost=0;fx.disguise=true;
  }
  if(hostile&&fx.decoyHp){
    const intercepted=Math.min(fx.decoyHp,lost);
    fx.decoyHp-=intercepted;
    return {damage,applied:{before:hp,after:hp,delta:0,intercepted}};
  }
  const applied=await applyParticipantHpDelta(db,campaign,state,target,healing-lost);
  return {damage,applied:{...applied,typeMod,abilityImmunity}};
}

function recordResponse(parent:PendingAction,reply:PendingAction,decision:string){
  const successes=reply.roll?effectiveBattleSuccesses(reply.roll):0;
  const sufficient=reply.kind==='react'||successes>=targetAccuracy(parent,reply.key);
  parent.responsesByTarget??={};
  parent.responsesByTarget[reply.key]={
    kind:reply.kind,passed:reply.kind!=='noDefense'&&decision!=='miss'&&decision!=='fail'&&sufficient&&(reply.roll?.passed??true),
    successes,roll:reply.roll,...(isClash(reply.kind)?{move:reply.move}:{})
  };
}

// A submitted choice is authoritative. Never choose for the defender or skip a Will window.
function finishAutomaticDefenses(state:BattleState,status:string,events:Record<string,unknown>[]){
  if(status!=='active'||!state.combatRules.autoRoll)return;
  const pending=Object.values(state.pending);
  if(pending.some(r=>r.askFate))return;
  for(let remaining=pending.length;remaining>0;remaining--){
    const reply=pending.find(r=>state.pending[r.id]&&r.autoDefense&&r.reactionTo&&reactionReady(state,r)&&
      !pendingDefense(state,r,r.key)&&state.pending[r.reactionTo]?.roll&&state.participants[r.key]?.active&&
      state.pending[r.reactionTo].targets.includes(r.key)&&!state.pending[r.reactionTo].responsesByTarget?.[r.key]);
    if(!reply?.reactionTo)break;
    const parent=state.pending[reply.reactionTo],p=state.participants[reply.key];
    const cost=actionCost(reply);
    assertActionCapacity(state,reply.key,cost,reply.id);
    recordResponse(parent,reply,'confirm');
    state.roundActions[reply.key]=(state.roundActions[reply.key]??0)+cost;
    delete state.pending[reply.id];
    const passed=parent.responsesByTarget![reply.key].passed;
    const label=reply.kind==='noDefense'?'Nessuna risposta':isClash(reply.kind)
      ?(passed?'Contrasto riuscito':'Contrasto fallito'):(passed?'Schivata riuscita':'Schivata fallita');
    events.push({kind:'reaction',key:reply.key,label:p.publicName+' · '+label,countsAction:cost>0,actionKey:reply.key,actionCost:cost});
  }
}

type DefenseMap=Awaited<ReturnType<typeof damageDefenses>>;

async function mechanicCards(db:D1Database,campaign:string,state:BattleState,actions:PendingAction[]){
  const keys=new Set<string>();
  const wonder=Object.values(state.effects).some(e=>e.fieldRule?.effect==='defenseBasis');
  for(const a of actions){
    if(!wonder&&a.effectProfile?.poolMode!=='targetAttack'&&!['damageDice','damageDiceScaled'].includes(a.mechanic?.kind??''))continue;
    keys.add(a.key);
    for(const key of a.targets)keys.add(key);
  }
  const cards=new Map<string,MechanicParticipant>();
  if(!keys.size)return cards;
  const ids=[...keys].map(key=>state.participants[key]?.pokemonId).filter((id):id is number=>!!id);
  const {results}=await db.prepare(`SELECT p.pokemon,p.profile,d.profile->>'$.weightKg' kg
    FROM profiles p LEFT JOIN dex_species d ON d.species=p.profile->>'$.speciesId'
    WHERE p.campaign=? AND p.pokemon IN (SELECT value FROM json_each(?))`)
    .bind(campaign,JSON.stringify(ids)).all<{pokemon:number;profile:string;kg:number|null}>();
  const byId=new Map(results.map(row=>[row.pokemon,row]));
  const tx=mutationStates.get(db);
  for(const key of keys){
    const p=state.participants[key];
    if(!p)continue;
    const row=p.pokemonId?byId.get(p.pokemonId):undefined;
    const card:MechanicParticipant={hpCurrent:p.hpCurrent,hpMax:p.hpMax,willCurrent:p.willCurrent,willMax:p.willMax,
      heldItemName:p.heldItem,types:p.types,abilities:p.abilities,statusCondition:Object.keys(state.conditions[key]??{}).join(',')};
    if(row){
      tx?.profileReads.set(row.pokemon,row.profile);
      const base=JSON.parse(row.profile) as RosterPokemon['values'];
      const live=liveTraits(state,p,base);
      card.stats=live.stats;
      card.happiness=live.happiness;
      card.weightKg=row.kg!==null&&p.pokemonId&&state.closeout?.[p.pokemonId]?.halfWeight?row.kg/2:row.kg;
      card.battleRaisedAttributes=['str','dex','vit','spe','ins'].reduce((n,k)=>
        n+Math.max(0,(live.stats?.[k]??0)-(base.stats?.[k]??0)),0);
    }
    cards.set(key,card);
  }
  return cards;
}

function profileDamage(state:BattleState,p:PendingAction,target:string,cards:Map<string,MechanicParticipant>){
  const rule=p.mechanic;
  if(!rule||!['damageDice','damageDiceScaled'].includes(rule.kind??''))return {amount:0};
  const user=cards.get(p.key),victim=cards.get(target);
  const attribute=rule.source;
  if(!user||!victim||(['targetDexAboveUser','userDexAboveTarget'].includes(attribute??'')&&
      (user.stats?.dex==null||victim.stats?.dex==null))||
    attribute==='userRaisedAttributes'&&user.battleRaisedAttributes==null||
    attribute==='targetRaisedAttributes'&&victim.battleRaisedAttributes==null)
    return {amount:0,missing:'Mancano gli attributi per il calcolo della mossa.'};
  const result=computeMechanicDamageDice({mechanicsProfile:{mechanics:[rule]}},{
    weather:conditionWeather(state,state.participants[p.key]),terrainType:terrainV6(state)
  },user,victim);
  if(!result.ok)return {amount:0,missing:result.reason};
  return {amount:result.dice['Meccanica mossa']??0,trace:result.trace};
}

async function damageDefenses(db:D1Database,campaign:string,state:BattleState,actions:PendingAction[]){
  const ids=new Set<number>();
  for(const p of actions)for(const key of p.targets){
    const id=state.participants[key]?.pokemonId;
    if(id&&!p.damageByTarget?.[key])ids.add(id);
  }
  const reads=await readBattleDefenses(db,campaign,[...ids]);
  const tx=mutationStates.get(db);
  if(tx){
    const versions=new Map<string,Promise<string>>();
    for(const read of reads.values())if(!versions.has(read.snapshot))versions.set(read.snapshot,hash(read.snapshot));
    for(const [id,read] of reads)tx.defenseReads.set(id,{...read,version:await versions.get(read.snapshot)!});
  }
  return {defenses:reads,cards:await mechanicCards(db,campaign,state,actions)};
}

// Shared by the Master preview and the authoritative roll. A blocked critical
// effectively increases priority because that target has fewer dice to roll.
function closeoutBase(state:BattleState,source:BattleParticipant,target:BattleParticipant,mode:string){
  const pool=closeoutPool(state,{mechanicsProfile:{mechanics:[{kind:'closeoutPool',mode}]}},
    {...source,dbId:source.pokemonId},{...target,dbId:target.pokemonId});
  if(pool===null)fail(409,'COUNTER_UNAVAILABLE','L’ultimo attacco del bersaglio non soddisfa il requisito della contromossa.');
  return pool;
}

// Preview the same pre-damage exchange that is committed with the damage roll.
function stolenTraits(state:BattleState,p:PendingAction,target:BattleParticipant){
  const source=state.participants[p.key];
  if(p.effectProfile?.sceneRule?.mode!=='stealIncreases'||!source?.pokemonId||!target.pokemonId||source===target||
    targetMissed(p,target.key)||moveBlocked(state,p,target.key)||state.combatEffects[target.key]?.decoyHp)return;
  const shield=shieldAgainst(state,p,target.key);
  if(shield.active||shield.negate||shield.reduction)return;
  const attackType=p.move?.type??'';
  const check=computeDamageWithWeather({rawSuccesses:0,defense:0,attackType,defenderTypes:target.types??'',
    damaging:true,weather:conditionWeather(state,target),terrain:activeTerrain(state),category:'physical',
    ...damageAbilityContext(state,source,target,attackType,undefined,p.move)});
  if(check.typeMod===null)return;
  const before=state.combatEffects[source.key]?.traits,other=state.combatEffects[target.key]?.traits;
  const plan=planCloseoutStatEffect({state:{statEffects:{[source.key]:sceneModifiers(before),[target.key]:sceneModifiers(other)}},
    source,target,user:{},victim:{},mode:'stealIncreases'});
  const attacker={...before},defender={...other};
  for(const stat of plan.changedStats){
    if((other?.[stat]?.up??0)>(before?.[stat]?.up??0))
      attacker[stat]={...other![stat],down:before?.[stat]?.down};
    if(other?.[stat]?.down)defender[stat]={down:other[stat].down};
    else delete defender[stat];
  }
  const strength=traitDelta(equippedTraits(source,attacker),'str')-traitDelta(equippedTraits(source,before),'str');
  return {attacker,defender,strength};
}

function damagePlan(state:BattleState,p:PendingAction,reads:DefenseMap,body:Body={}){
  const source=state.participants[p.key],ladder=p.damageLadder;
  const attackType=ladder?.attackType??cleanText(body.attackType||p.move?.type,40);
  const category=ladder?.category??damageCategory(body.category||p.move?.category);
  const gear=p.move?.id?heldCarrier(source):{};
  const props={properties_text:p.move?.properties};
  const itemDice=ladder?.modifiers.itemDice??(category==='support'?0:heldBonus(gear,'damageDice',p.move,props));
  const highCritical=ladder?.highCritical??(body.highCritical===true||!!state.combatEffects[p.key]?.highCriticalScene||heldBonus(gear,'highCritical',p.move,props)>0);
  const declineCritical=ladder?.declineCritical??(body.declineCritical===true);
  const autoBonuses=ladder?.autoBonuses??(body.autoBonuses!==false);
  const options={attackType,category,highCritical,declineCritical,autoBonuses};
  const common={attackType,attackerTypes:source?.types??'',damaging:true,accuracy:p.roll,
    highCritical,declineCritical,attackerAbilities:source?.abilities};
  const base=autoBonuses?computeDamageBonuses(common):{stab:0,critical:0};
  const lucky=state.combatRules.damageMode==='lucky';
  const damageBonuses={stab:ladder?.modifiers.stab??base.stab,critical:lucky?Math.min(1,base.critical):base.critical};
  const stages=state.combatEffects[p.key]?.statStages;
  const statStageMod=ladder?.modifiers.statStageMod??statStageBonus(category==='special'?stages?.spa??0:stages?.atk??0);
  const ability=lowHpMoveAbility(source,attackType);

  const attackWeather=source?conditionWeather(state,source):activeWeather(state),terrain=activeTerrain(state);
  // The target-specific environment below already accounts for terrain and weather pool modifiers.
  const sourceDice=damageEffectDice({state:{},weather:attackWeather,sourceKey:p.key,
    move:{type:attackType,category},rules:{...props,slug:p.move?.slug,name_en:p.move?.slug},
    attacker:source??{},isClosePhysical:p.move?.contact===true&&category==='physical'});
  const abilityDice=ladder?.modifiers.abilityDice??Object.values(sourceDice).reduce((sum,n)=>sum+n,0);
  const abilityModifiers=ladder?(abilityDice?{'Abilità':abilityDice}:{}):sourceDice;
  const fieldByTarget:Record<string,{critical:number;defense:number;criticalBlocked:boolean;missed:boolean;profile:ReturnType<typeof profileDamage>;dice:number;order:number;weatherDice:number;terrainDice:number}>={};
  let highestDefense:number|null=null;
  for(const key of p.targets){
    const target=state.participants[key];
    if(!target)continue;
    const fx=state.combatEffects[key],def=target.pokemonId?reads.defenses.get(target.pokemonId)?.values:undefined;
    const env=damageEnvironment({attackWeather,defenseWeather:conditionWeather(state,target),attackType,
      defenderTypes:target.types??'',category,terrain});
    const weatherDice=ladder?.modifiers.meteo??env.weatherDice,terrainDice=ladder?.modifiers.terreno??env.terrainDice;
    const specialDefense=category==='special'&&!p.effectProfile?.extras?.some(r=>r.kind==='damageDefense');
    const defStage=statStageBonus(specialDefense?fx?.statStages?.spd??0:fx?.statStages?.def??0);
    let baseDef=specialDefense?def?.specialDefense??target.specialDefense??0:def?.defense??target.defense??0;
    const stats=reads.cards.get(key)?.stats;
    if(stats&&Object.values(state.effects).some(e=>e.fieldRule?.effect==='defenseBasis')){
      const settings=JSON.parse(reads.defenses.get(target.pokemonId??0)?.snapshot??'{}').settings;
      const tabletop=settings&&JSON.parse(settings).defenseMode==='tabletop';
      baseDef+=((stats.ins??1)-(stats.vit??1))*(specialDefense&&!tabletop?-1:1);
    }
    const single=(p.originalTargets??p.targets).length===1&&!ladder;
    const override=single&&typeof body.defense==='number'&&Number.isInteger(body.defense)?body.defense:sceneDefense(state,target,specialDefense?'special':'physical',baseDef);
    const theft=stolenTraits(state,p,target);
    const adjusted=liveValue(override,traitDelta(equippedTraits(target,theft?.defender??fx?.traits),specialDefense?'specialDefense':'defense'));
    const focused=source?.pokemonId&&state.closeout?.[source.pokemonId]?.laserFocus&&p.roll&&
      effectiveBattleSuccesses(p.roll)>=p.roll.difficulty+5;
    const chargingDefense=category==='physical'&&fx?.charge?.slug==='skull-bash'?1:0;
    const decoy=interceptsMove(state,p,target)?fx?.decoyDefense:undefined;
    const defense=p.chargeRelease&&p.move?.slug==='bide'?0:decoy?(specialDefense?decoy.specialDefense:decoy.defense):focused?0:Math.max(0,adjusted+defStage+chargingDefense+(vulnerableInCharge(state,target,p.move)||piercesLayer(p,'cover')?0:coverForParticipant(state,key).bonus)+env.defense);
    const criticalBlocked=damageBonuses.critical>0&&(isCriticalBlocked({abilities:target.abilities})||!computeDamageBonuses({...common,
      luckyChantActive:(fx?.luckyChantRound??-1)>=state.round,infatuated:!!source&&battleInfatuated(state,p.key,key)}).critical);
    const forced=source&&autoBonuses&&!criticalBlocked&&!battleInfatuated(state,p.key,key)&&(fx?.luckyChantRound??-1)<state.round
      ?forcedCriticalBonus({attacker:source,target:{...target,statusCondition:battleStatusLabel(Object.keys(state.conditions[key]??{}),'')},
        sourceTeam:source.team,victimTeam:target.team,move:{category,declineCritical},
        rules:{mechanicsProfile:{mechanics:p.move?.forcedCritical?[{kind:'forcedCritical'}]:[]}}}):0;
    const critical=criticalBlocked?0:Math.max(damageBonuses.critical,lucky?Math.min(1,forced):forced);
    const order=defense+damageBonuses.critical-critical;
    const missed=targetMissed(p,key);
    const profile=profileDamage(state,p,key,reads.cards);
    const removal=p.effectProfile?.fieldRule;
    const screenBonus=removal?.phase==='beforeDamage'&&removal.damageDiceIfPresent===2&&
      Object.values(state.effects).some(e=>e.team===target.team&&e.kind==='screen')?2:0;
    let bonus=(theft?.strength??0)+screenBonus+(p.move?.closeoutSynchronized?3:0);
    if(state.combatEffects[p.key]?.closePhysicalDice&&p.move?.contact&&category==='physical')bonus++;
    for(const rule of p.effectProfile?.extras??[]){
      if(rule.kind==='repeatModifiers')bonus+=repeatModifier({mechanicsProfile:{mechanics:[rule]}},p.move??{}).damageDice;
      if(rule.kind==='battleDamageDice')bonus+=catalogHitDice(state,{source:String(rule.source),amount:Number(rule.amount),maximum:Number(rule.maximum)},
        {dbId:source?.pokemonId},{dbId:target.pokemonId});
      if(rule.kind==='damageReceivedThisTurn'&&target.pokemonId){
        const hit=state.combatEffects[p.key]?.damageThisTurn?.[target.pokemonId];
        if(hit?.round===state.round&&hit.turn===state.turnSequence)bonus+=Number(rule.amount);
      }
      if(rule.kind==='heldDamageDice'&&target.heldItem)bonus+=heldMoveDamageDice({mechanicsProfile:{mechanics:[rule]}},{heldItemName:target.heldItem});
      if(rule.kind==='heldThrow')bonus+=p.move?.throwDice??0;
      if(rule.kind==='terrainMoveType'&&terrain)bonus+=2;
      if(rule.kind==='sunWaterDamage'&&attackWeather==='sole-cocente')bonus+=2;
    }
    const adjustedProfile=bonus?{...profile,amount:profile.amount+bonus}:profile;
    fieldByTarget[key]={defense,critical,criticalBlocked,order,missed,weatherDice,terrainDice,profile:adjustedProfile,
      dice:statStageMod+weatherDice+terrainDice+adjustedProfile.amount};
    if(!missed&&!p.damageByTarget?.[key]&&!moveBlocked(state,p,key))highestDefense=Math.max(highestDefense??order,order);
  }
  return {options,damageBonuses,fieldByTarget,highestDefense,ability,abilityDice,abilityModifiers,statStageMod,itemDice};
}

function cleanText(val:unknown,max=1000):string{
  return typeof val==='string'?val.trim().slice(0,max):'';
}
async function readJson(req:Request):Promise<Body>{
  const raw=await req.json<unknown>();
  if(!raw||typeof raw!=='object'||Array.isArray(raw))fail(400,'INVALID_BODY');
  return raw as Body;
}

function playerMemberIds(state:BattleState):number[]{
  const set=new Set<number>();
  for(const p of Object.values(state.participants)){
    if(p.isPlayer&&p.trainerId!==null)set.add(p.trainerId);
  }
  return [...set].sort((a,b)=>a-b);
}

function ensureCombatEffect(state:BattleState,key:string):CombatEffectsEntry{
  state.combatEffects[key]??={};
  return state.combatEffects[key];
}

function syncSideEffectStatements(
  db:D1Database,
  campaign:string,
  battleId:number,
  name:string,
  status:BattleStatus,
  state:BattleState,
  guardNonce?:string
):D1PreparedStatement[]{
  const guard=guardNonce?' AND EXISTS(SELECT 1 FROM battle_encounters WHERE campaign=? AND id=? AND last_nonce=?)':'';
  const guardArgs=guardNonce?[campaign,battleId,guardNonce]:[];
  const insertGuard=guardNonce?' WHERE EXISTS(SELECT 1 FROM battle_encounters WHERE campaign=? AND id=? AND last_nonce=?)':'';
  const members=playerMemberIds(state);
  const ops:D1PreparedStatement[]=[
    db.prepare(`DELETE FROM battle_memberships WHERE campaign=? AND battle=?${guard}`).bind(campaign,battleId,...guardArgs),
    ...members.map(tid=>db.prepare(`INSERT INTO battle_memberships(campaign,battle,trainer) SELECT ?,?,?${insertGuard}`).bind(campaign,battleId,tid,...guardArgs)),
    guardNonce
      ?db.prepare(`INSERT INTO audio_encounters(campaign,id,name,status,started,ended,ending)
        SELECT ?,?,?,?,CASE WHEN ?='active' THEN unixepoch() ELSE NULL END,CASE WHEN ?='ended' THEN unixepoch() ELSE NULL END,NULL
        WHERE EXISTS(SELECT 1 FROM battle_encounters WHERE campaign=? AND id=? AND last_nonce=?)
        ON CONFLICT(campaign,id) DO UPDATE SET name=excluded.name,status=excluded.status,
          started=coalesce(audio_encounters.started,excluded.started),
          ended=CASE WHEN excluded.status='ended' THEN unixepoch() ELSE NULL END`)
        .bind(campaign,battleId,name,status,status,status,campaign,battleId,guardNonce)
      :db.prepare(`INSERT INTO audio_encounters(campaign,id,name,status,started,ended,ending)
        VALUES(?,?,?,?,CASE WHEN ?='active' THEN unixepoch() ELSE NULL END,CASE WHEN ?='ended' THEN unixepoch() ELSE NULL END,NULL)
        ON CONFLICT(campaign,id) DO UPDATE SET name=excluded.name,status=excluded.status,
          started=coalesce(audio_encounters.started,excluded.started),
          ended=CASE WHEN excluded.status='ended' THEN unixepoch() ELSE NULL END`)
        .bind(campaign,battleId,name,status,status,status),
    db.prepare(`DELETE FROM audio_participants WHERE campaign=? AND battle=?${guard}`).bind(campaign,battleId,...guardArgs),
    ...members.map(tid=>db.prepare(`INSERT INTO audio_participants(campaign,battle,trainer) SELECT ?,?,?${insertGuard}`).bind(campaign,battleId,tid,...guardArgs)),
    db.prepare(`DELETE FROM scene_battle_subjects WHERE campaign=? AND battle=?${guard}`).bind(campaign,battleId,...guardArgs)
  ];
  if(status==='active'||status==='paused'||(status==='ended'&&!state.sceneEnded)){
    const seen=new Set<string>();
    for(const p of Object.values(state.participants)){
      if(p.sourceId>0&&!p.key.startsWith('npc:')){
        const k=`${p.kind}:${p.sourceId}`;
        if(!seen.has(k)){
          seen.add(k);
          ops.push(db.prepare(`INSERT OR IGNORE INTO scene_battle_subjects(campaign,battle,kind,subject) SELECT ?,?,?,?${insertGuard}`)
            .bind(campaign,battleId,p.kind,p.sourceId,...guardArgs));
        }
      }
      if(p.trainerId!==null&&p.trainerId>0){
        const k=`trainer:${p.trainerId}`;
        if(!seen.has(k)){
          seen.add(k);
          ops.push(db.prepare(`INSERT OR IGNORE INTO scene_battle_subjects(campaign,battle,kind,subject) SELECT ?,?,?,?${insertGuard}`)
            .bind(campaign,battleId,'trainer',p.trainerId,...guardArgs));
        }
      }
    }
  }
  return ops;
}

type CanSeeTarget=(p:{visible:boolean;trainerId:number|null})=>boolean;

// One read for living candidates, without loading every opponent's private profile.
// Track revisions in the encounter CAS without writing unchanged rosters.
async function refreshTargetHp(db:D1Database,campaign:string,state:BattleState,visible:(p:BattleParticipant)=>boolean){
  const tx=mutationStates.get(db);
  const targets=Object.values(state.participants).filter(p=>p.active&&p.trainerId&&visible(p)&&
    !(p.pokemonId&&state.battleForms[p.pokemonId]?.mega?.active));
  if(!targets.length)return;
  const {results}=await db.prepare(`SELECT t.key, r.trainer, r.revision,
    CASE WHEN t.value->>'$.pokemonId' IS NULL THEN r.state->>'$.trainer.hpCurrent' ELSE
      (SELECT m.value->>'$.values.hpCurrent' FROM json_each(r.state,'$.pokemon') m
        WHERE m.value->>'$.values.dbId'=t.value->>'$.pokemonId') END hp
    FROM json_each(?) t JOIN roster r ON r.campaign=? AND r.trainer=t.value->>'$.trainerId'`)
    .bind(JSON.stringify(Object.fromEntries(targets.map(p=>[p.key,{trainerId:p.trainerId,pokemonId:p.pokemonId}]))),campaign)
    .all<{key:string;trainer:number;revision:number;hp:number|null}>();
  for(const row of results){
    if(tx){
      const read=tx.rosters.get(row.trainer);
      if(read&&read.revision!==row.revision)fail(409,'BATTLE_PARTICIPANT_STALE');
      tx.targetRevisions.set(row.trainer,row.revision);
      // A prior step in this command may already have changed vitals in memory.
      if(read){
        const p=state.participants[row.key];
        const values=p.pokemonId?read.state.pokemon.find(mon=>mon.values.dbId===p.pokemonId)?.values:read.state.trainer;
        if(!values)fail(409,'BATTLE_PARTICIPANT_STALE');
        p.hpCurrent=values.hpCurrent+(p.stanceHp?.remaining??0);
        continue;
      }
    }
    state.participants[row.key].hpCurrent=(row.hp??0)+(state.participants[row.key].stanceHp?.remaining??0);
  }
  if(tx&&results.length!==targets.length)fail(409,'BATTLE_PARTICIPANT_STALE');
}

// Record the attempt only when accuracy is rolled, including misses and deferred rolls.
function shieldPenalty(state:BattleState,p:BattleParticipant,profile:PendingAction['effectProfile'],base:number){
  const slug=profile?.shieldMove;
  if(!profile?.shieldRule&&slug!=='protect'&&slug!=='detect')return base;
  const fx=ensureCombatEffect(state,p.key);
  const plan=planShieldAttempt({state:{round:state.round,combatEffects:{[p.key]:{shieldAttempt:fx.shieldAttempt}}},
    key:p.key,rules:{slug,mechanicsProfile:{mechanics:profile?.shieldRule?[{kind:'shieldProfile'}]:[]}}});
  if(!plan.ok)fail(409,'SHIELD_ALREADY_ATTEMPTED',plan.message);
  fx.shieldAttempt=plan.nextCombatEffects[p.key].shieldAttempt??undefined;
  if(hasAbility(p,'keen-eye','sguardofermo')||p.pokemonId&&state.closeout?.[p.pokemonId]?.miracleEye)return 0;
  return Math.min(100,base+plan.penaltyDice);
}

function physicalShell(move:BattleMove,stats?:Record<string,number>){
  if(move.slug==='shell-side-arm'&&(stats?.str??0)>(stats?.spe??0)){
    move.category='Fisica';move.accuracyFormula='Forza + Rissa';move.damageFormula='Forza + '+move.power;
  }
}
function applyMoveProfile(state:BattleState,p:BattleParticipant,move:BattleMove,extras:NonNullable<PendingAction['effectProfile']>['extras']){
  if(extras){
    const rules={slug:move.slug,properties_text:move.properties,mechanicsProfile:{mechanics:extras}};
    if(extras.some(r=>r.kind==='requiresFoodEvent')&&findLastFoodEventIndex(state,p)===null)return 'È necessario aver mangiato in questo round.';
    const window=checkCatalogMoveUsage(state,rules,p);
    if(!window.ok)return window.reason;
    if(extras.some(r=>r.kind==='damageMoveType'||r.kind==='terrainMoveType'))
      move.type=resolveEffectiveMove({state,move,rules,attacker:{...p,dbId:p.pokemonId}}).type;
  }
  if(damageCategory(move.category)!=='support'){
    const actor=p.pokemonId?state.closeout?.[p.pokemonId]:undefined;
    if(actor?.electrify||typeKey(move.type??'')==='normal'&&(actor?.normalElectric||
      move.slug!=='secret-power'&&Object.values(state.effects).some(e=>e.fieldRule?.effect==='damageTypeConversion')))move.type='electric';
  }
  if(extras?.some(r=>r.kind==='terrainReaction')&&activeTerrain(state)==='terrain-grass')move.reaction='Reazione 1';
}

function moveAccuracy(state:BattleState,p:BattleParticipant,move:BattleMove,values:Record<string,unknown>){
  let accuracyBase=battleFormulaPool(move.accuracyFormula,values,move.power)??undefined;
  const traits=state.combatEffects[p.key]?.traits;
  const weather=conditionWeather(state,p);
  let printed=printedAccuracyPenalty({weather,rules:{slug:move.slug,accuracy_penalty:move.printedPenalty},applyHeld:false});
  const eyes=printed&&hasAbility(p,'compound-eyes','insettocchi')?2:0;
  printed=Math.max(0,printed-heldBonus(heldCarrier(p),'lowAccuracyReduction'));
  const previewAccuracyDice=eyes+heldBonus(heldCarrier(p),'accuracyDice')+traitDelta(traits,'accuracyDice');
  if(accuracyBase!==undefined)accuracyBase=Math.min(100,Math.max(0,accuracyBase+previewAccuracyDice));
  const hustle=damageCategory(move.category)==='physical'&&hasAbility(p,'hustle','tuttafretta');
  const accuracyPenalty=hasAbility(p,'keen-eye','sguardofermo')?0:Math.min(100,printed+Number(hustle)+(move.repeatPenalty??0));
  const accuracyModifier=traitDelta(traits,'accuracySuccesses')-Number(!!state.combatEffects[p.key]?.v6LunarPenalty);
  if(p.pokemonId&&state.closeout?.[p.pokemonId]?.miracleEye)
    return {accuracyBase,accuracyModifier:Math.max(0,accuracyModifier),accuracyPenalty:0,previewAccuracyDice};
  return {accuracyBase,accuracyModifier,accuracyPenalty,previewAccuracyDice};
}

async function movePreviews(db:D1Database,ids:Set<number|undefined|null>){
  const {results}=await db.prepare(`SELECT id,record->>'$.target' target,record->>'$.slug' slug,record->>'$.power' power,record->>'$.reaction' reaction,
    record->>'$.properties_text' properties_text,record->>'$.accuracy_penalty' accuracy_penalty,record->>'$.mechanics_json' mechanics_json FROM battle_move_catalog
    WHERE id IN (SELECT value FROM json_each(?))`).bind(JSON.stringify([...ids])).all<{id:number;target:string|null;slug:string|null}>();
  return new Map(results.map(row=>[row.id,{mode:targetMode(row.target,row.slug),metadata:cataloguePreview(row)} as const]));
}

function responseMoves(moves:BattleMove[],previews:Awaited<ReturnType<typeof movePreviews>>,state:BattleState,
  member:BattleParticipant,opponents:Record<string,CloseoutRestrictionCard>){
  return moves.flatMap(move=>{
    const preview=previews.get(move.moveId??0);
    if(!move.isLearned||!move.isPrepared||!preview?.metadata)return [];
    const {masterMove:_,...metadata}=preview.metadata;
    const candidate={...move,...metadata,targetMode:preview.mode};
    return moveUsage(state,member,{moves},candidate,preview.metadata.sceneRule,opponents).status==='allowed'?[candidate]:[];
  });
}

async function assertDefenseChosen(db:D1Database,campaign:string,state:BattleState,attack:PendingAction,p:BattleParticipant){
  if(!state.combatRules.autoRoll||!p.isPlayer||!p.pokemonId||!p.trainerId||!mayRespond(state,attack,p))return;
  let options=defenseChoices(state,attack,p,[]);
  if(!options.length){
    const roster=await loadBattleRoster(db,campaign,p.trainerId);
    const moves=state.transformations?.[p.pokemonId]?.moves??roster?.battlePokemon.find(m=>m.values.dbId===p.pokemonId)?.values.moves??[];
    const previews=await movePreviews(db,new Set(moves.map(m=>m.moveId)));
    options=defenseChoices(state,attack,p,responseMoves(moves,previews,state,p,await imprisonCards(db,campaign,state)));
  }
  if(options.length)fail(409,'DEFENSE_DECISION_PENDING','Attendi la risposta del difensore.');
}

async function projectMoveTargets(db:D1Database,campaign:string,state:BattleState,values:Map<number,RosterPokemon['values']>,visible:CanSeeTarget,master:boolean){
  const actors=Object.values(state.participants).filter(p=>p.pokemonId&&values.get(p.pokemonId)?.moves?.length);
  const counters=new Map<string,BattleMove[]>();
  if(!actors.length)return counters;
  const ids=new Set(actors.flatMap(p=>values.get(p.pokemonId!)!.moves!.map(m=>m.moveId).filter(Boolean)));
  const previews=await movePreviews(db,ids);
  const opponents=await imprisonCards(db,campaign,state);
  await refreshTargetHp(db,campaign,state,visible);
  for(const p of actors){
    const card=values.get(p.pokemonId!)!;
    const choices=equipmentChoices(p);
    if(choices['held-charge']){
      const options=choices['held-charge'].options;
      for(const id of Object.keys(options)){
        const move=card.moves!.find(m=>m.id===Number(id));
        if(!move||!previews.get(move.moveId??0)?.metadata?.chargeRule)delete options[id];
      }
      if(!Object.keys(options).length)delete choices['held-charge'];
    }
    counters.set(p.key,responseMoves(card.moves!,previews,state,p,opponents));
    card.derived={...card.derived,targetLimit:targetLimit(card)};
    card.moves=card.moves!.map(move=>{
      if(!move.isLearned)return move;
      const {mode,metadata}=previews.get(move.moveId??0)??{mode:'' as const,metadata:null};
      const {mechanic:_serverRule,extras,masterMove:_instruction,timingRule:_timing,chargeRule:_charge,fieldRule:_field,sceneRule,...preview}=metadata??{};
      const projected=equippedMove<BattleMove>(p,{...move,...preview},true);
      physicalShell(projected,card.stats);
      const restriction=applyMoveProfile(state,p,projected,extras);
      if(restriction)return {...move,targetMode:mode,targetCandidates:[],restriction};
      const {accuracyBase:previewAccuracyPool,accuracyPenalty:previewAccuracyPenalty,previewAccuracyDice}=moveAccuracy(state,p,projected,card as unknown as Record<string,unknown>);
      const usage=moveUsage(state,p,card,projected,sceneRule,opponents);
      if(usage.status==='blocked')return {...move,targetMode:mode,targetCandidates:[],restriction:usage.reason};
      const candidates=targetCandidates(state,p,mode,visible).filter(key=>
        (!metadata?.advancedMove||state.participants[key].isPokemon)&&
        (metadata?.closeoutHit!=='transform'||state.participants[key].isPokemon&&!!state.participants[key].hpCurrent)&&
        (key===p.key||chargeReach(state,state.participants[key],projected).status==='ok'));
      const overrides=master&&['single','singleEnemy'].includes(mode)&&damageCategory(move.category)!=='support'
        ?targetCandidates(state,p,mode,visible,true).filter(key=>state.participants[key].manualOutOfRange):undefined;
      const charge=state.combatEffects[p.key]?.charge;
      const chargeTargets=charge&&charge.moveId===move.id?charge.targets?.filter(k=>state.participants[k]&&visible(state.participants[k])):undefined;
      return {...move,type:projected.type,category:projected.category,accuracyFormula:projected.accuracyFormula,damageFormula:projected.damageFormula,reaction:projected.reaction,chargeTargets,...(heldCarrier(p).heldEffects?.length?projected:{}),previewAccuracyPool,previewAccuracyPenalty,previewAccuracyDice,targetMode:mode,targetCandidates:candidates,manualRangeOverrideCandidates:overrides};
    });
  }
  return counters;
}

function assertAmbushPair(state:BattleState,source:BattleParticipant,targets:string[]){
  if(Object.values(state.participants).some(m=>m.initiative!=null))
    fail(409,'INITIATIVE_ALREADY_SET','Dichiara Imboscata prima dell’iniziativa.');
  const target=targets.length===1?state.participants[targets[0]]:undefined;
  if(!source.active||!target?.active||target.team===source.team||
      manualRangeAccess(source,target,undefined).status==='blocked'||!target.isPokemon&&(state.official||!target.inArena))
    fail(409,'INVALID_AMBUSH_TARGET','Scegli un avversario in campo e a portata.');
  return target;
}

// Only participants created at the table lack a sheet. Their pool is supplied by the Master.
async function ambushInput(db:D1Database,campaign:string,state:BattleState,p:BattleParticipant,
  defending:boolean,raw:unknown,master:boolean){
  await refreshActionVitals(db,campaign,state,p);
  const formula=defending?'Intuito + Allerta':'Destrezza + Furtività';
  const input=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw as Body:undefined;
  let pool:number|null=null;
  if(p.trainerId&&p.pokemonId){
    const {card}=await orderProfile(db,campaign,p);
    pool=battleFormulaPool(formula,liveTraits(state,p,card) as unknown as Body);
  }else if(p.trainerId){
    const sheet=await db.prepare(`SELECT ${profileColumns} FROM roster r ${profileJoins}
      WHERE r.campaign=? AND r.trainer=?`).bind(campaign,p.trainerId).first<RollProfile>();
    // A combat maneuver uses attribute + skill without the module rank bonus.
    if(sheet)pool=trainerTest({...sheet,rank:null},String(p.trainerId),defending?'alert':'stealth')?.pool??null;
  }else if(master&&!p.pokemonId&&typeof input?.pool==='number')pool=input.pool;
  if(pool===null||!Number.isInteger(pool)||pool<0||pool>100)
    fail(409,'AMBUSH_POOL_REQUIRED','Riserva non disponibile. Per un partecipante personalizzato indica i dadi come Master.');
  if(!state.combatRules.autoRoll&&!input)fail(400,'AMBUSH_ROLL_REQUIRED','Registra il tiro di '+formula+'.');
  const prepared:Body=state.combatRules.autoRoll?{mode:'digital'}:input!;
  if((prepared.mode??'successes')==='successes'&&
    (typeof prepared.successes!=='number'||prepared.successes>pool))fail(400,'INVALID_AMBUSH_SUCCESSES');
  return {...prepared,pool,formula,difficulty:1,automatic:0,chanceDie:false,ignorePain:false};
}

function checkTargetRange(state:BattleState,p:PendingAction,target:BattleParticipant){
  if(!p.move?.id||p.key===target.key)return;
  const source=state.participants[p.key];
  if(!target.active||!source||chargeReach(state,target,p.move).status==='blocked'||manualRangeAccess(source,target,p.manualRangeGrant).status==='blocked'||
    !target.isPokemon&&(state.official||!target.inArena))
    fail(409,'TARGET_OUT_OF_RANGE','Bersaglio non più a portata.');
}

// Only publish choices with matching server-side handlers. The other A03 choices are still offline.
async function syncCommander(db:D1Database,campaign:string,battleId:number,state:BattleState,
  events:Record<string,unknown>[],choice?:{key:string;target:string}){
  const tx=mutationStates.get(db)!;
  const members=Object.values(state.participants).filter(p=>p.pokemonId&&!p.captured);
  const closing=state.sceneEnded;
  const effects:Record<string,CommanderCombatEffect>={};
  let scan=false,locked=false;
  for(const p of members){
    const fx=state.combatEffects[p.key];
    if(fx?.commanderBlocked){
      if(!closing&&!p.active)fail(409,'CANNOT_SWITCH','Torre di Comando impedisce il ritiro.');
      locked=true;
    }
    if(fx)delete fx.commanderOptions;
    effects[p.key]={commanderTarget:fx?.commanderTarget,commanderBlocked:fx?.commanderBlocked};
    if(p.active&&!fx?.commanderTarget&&hasAbility(p,'commander','torre-di-comando'))scan=true;
  }
  if(closing?!locked:!scan){
    if(choice)fail(409,'ABILITY_CHOICE_UNAVAILABLE');
    return;
  }
  if(!closing)await refreshTargetHp(db,campaign,state,p=>!!p.pokemonId);
  const profiles=await battleProfiles(db,campaign,members.filter(p=>p.trainerId).map(p=>p.pokemonId!));
  const cardsByPokemonId:Record<number,CommanderCard>={};
  for(const p of members){
    const id=p.pokemonId!;
    const profile=p.trainerId?profiles.get(id):JSON.parse(tx.wild.get(id)!.profile);
    if(!profile)fail(409,'BATTLE_PARTICIPANT_STALE');
    const scene=profile.battleProfile?.commanderScene;
    cardsByPokemonId[id]={dbId:id,dexNumber:profile.dexNumber,hpCurrent:p.hpCurrent,
      abilities:hasAbility(p,'commander','torre-di-comando')?p.abilities:[],battleProfile:{commanderScene:scene}};
  }
  const input={state:{round:state.round,sceneBattleId:battleId,participants:state.participants,combatEffects:effects},
    cardsByPokemonId,scoped:true,battleExists:true};
  if(closing){
    for(const {dbId} of planReleaseCommander({...input,battleId})){
      const table=tx.wild.has(dbId)?'wild_profiles':'profiles';
      tx.writes.push({sql:`UPDATE ${table} SET profile=json_remove(profile,'$.battleProfile.commanderScene')
        WHERE campaign=? AND pokemon=? AND profile->>'$.battleProfile.commanderScene'=?`,args:[campaign,dbId,battleId]});
    }
    for(const fx of Object.values(state.combatEffects)){
      delete fx.commanderTarget;delete fx.commanderBlocked;delete fx.abilityStats?.commander;
    }
    return;
  }
  const result=planCommanderScan(input);
  let next=result.nextCombatEffects;
  if(choice){
    if(!Object.hasOwn(next[choice.key]?.commanderOptions??{},choice.target))fail(409,'ABILITY_CHOICE_UNAVAILABLE');
    const pair=planPairCommander({...input,state:{...input.state,combatEffects:next},commanderKey:choice.key,dondozoKey:choice.target});
    if(!pair.ok)fail(409,'ABILITY_CHOICE_UNAVAILABLE');
    next=pair.nextCombatEffects;
  }
  for(const p of members){
    const entry=next[p.key];
    if(entry?.commanderOptions&&Object.keys(entry.commanderOptions).length)
      ensureCombatEffect(state,p.key).commanderOptions=entry.commanderOptions;
    const target=entry?.commanderTarget;
    if(!target||effects[p.key].commanderTarget)continue;
    const ally=state.participants[target],id=ally.pokemonId!;
    const fx=ensureCombatEffect(state,target);
    fx.commanderBlocked=true;
    (fx.abilityStats??={}).commander=next[target].abilityStats!.commander;
    ensureCombatEffect(state,p.key).commanderTarget=target;
    const table=tx.wild.has(id)?'wild_profiles':'profiles';
    tx.writes.push({sql:`UPDATE ${table} SET profile=json_set(profile,'$.battleProfile',
      json_set(coalesce(profile->>'$.battleProfile','{}'),'$.commanderScene',?))
      WHERE campaign=? AND pokemon=?`,args:[battleId,campaign,id]});
    events.push({kind:'ability_choice',key:p.key,public:false,label:p.name+' · Torre di Comando · '+ally.name});
  }
}

async function chooseStance(db:D1Database,campaign:string,state:BattleState,p:BattleParticipant,choice:unknown){
  const id=p.pokemonId;
  if(!id||!p.speciesId||state.battleForms[id]?.mega||(choice!=='blade'&&choice!=='shield'))
    fail(409,'ABILITY_CHOICE_UNAVAILABLE');
  await refreshActionVitals(db,campaign,state,p);
  const tx=mutationStates.get(db)!;
  const card=p.trainerId?(await battleProfiles(db,campaign,[id])).get(id):JSON.parse(tx.wild.get(id)!.profile);
  if(!card||card.speciesId!==p.speciesId||!masterAbilityMenus(state,p,0,card.dexNumber)['stance-change'])
    fail(409,'ABILITY_CHOICE_UNAVAILABLE');
  const original=await db.prepare("SELECT form_key FROM battle_form_keys f JOIN species s ON s.id=f.species WHERE s.id=? AND s.dex='#681'")
    .bind(p.speciesId).first<{form_key:string}>();
  if(!original||!['','aegislash-blade'].includes(original.form_key))fail(409,'FORM_UNAVAILABLE');
  const shield=await resolveBattleForm(db,p.speciesId,''),blade=await resolveBattleForm(db,p.speciesId,'aegislash-blade');
  if(!shield||!blade||!card.stats)fail(409,'FORM_UNAVAILABLE');
  const base=original.form_key?blade:shield;
  const defense=await currentBattleDefense(db,campaign,id);
  const settings=defense?JSON.parse(defense.snapshot).settings:null;
  const tabletop=Boolean(settings&&JSON.parse(settings).defenseMode==='tabletop');
  const first=formOffsets(card.stats,base.template,shield.template,tabletop);
  const second=formOffsets(card.stats,base.template,blade.template,tabletop);
  if(!first||!second)fail(409,'FORM_UNAVAILABLE');
  const extra=Math.max(0,first.hp,second.hp);
  if(!p.stanceHp){
    p.stanceHp={extra,remaining:extra};
    p.hpMax=(p.hpMax??0)+extra;p.hpCurrent=(p.hpCurrent??0)+extra;
  }
  const target=choice==='blade'?blade:shield;
  state.battleForms[id]={slug:target.slug,speciesId:target.speciesId,
    offsets:(choice==='blade'?second:first).delta,formName:String(target.template.formName??''),
    spriteUrl:typeof target.template.spriteUrl==='string'?target.template.spriteUrl:undefined};
  ensureCombatEffect(state,p.key).stanceRound=state.round;
}

function masterAbilityMenus(state:BattleState,p:BattleParticipant,nowUnixSeconds:number,dexNumber?:string){
  const fx=state.combatEffects[p.key];
  const choices=buildAbilityChoices({participant:p,nowUnixSeconds,
    state:{round:state.round,turnSequence:state.turnSequence,fieldHasItemRestriction:fieldBlocksGear(state),
      combatEffects:{[p.key]:{schoolingDue:fx?.schoolingDue,schoolingCancelled:fx?.schoolingCancelled,stanceRound:fx?.stanceRound,actedRound:state.roundActions[p.key]?state.round:undefined,cudChew:fx?.cudChew,commanderOptions:fx?.commanderOptions}}},
    pokemon:{dbId:p.pokemonId,hpMax:p.hpMax,species:p.pokemonId&&state.battleForms[p.pokemonId]?.rank?'wishiwashi-school':p.species,dexNumber:p.active&&(p.hpCurrent??0)>0&&!state.sceneEnded&&!gasSuppressed.has(p)?dexNumber:undefined,hpCurrent:p.hpCurrent,abilities:p.abilities}});
  return Object.fromEntries(Object.entries(choices).filter(([id])=>['ripen','cud-chew','run-away','commander','stance-change','schooling'].includes(id)));
}

async function battleMegaOption(db:D1Database,campaign:string,state:BattleState,p:BattleParticipant){
  const id=p.pokemonId,t=p.trainerId;
  if(!id||!t||state.battleForms[id]?.mega?.active)return;
  const row=await db.prepare(`SELECT d.profile species,a.card->>'$.speciesId' base,r.rank_index rank,
    CASE WHEN json_type(m.value,'$.values.heldItemId') IS NULL THEN r.profile ELSE m.value->'$.values' END gear,
    g.profile pokemon,h.profile trainer FROM admin_pokemon a JOIN dex_species d ON d.species=a.card->>'$.speciesId'
    JOIN holders o ON o.campaign=a.campaign AND o.pokemon=a.pokemon
    JOIN profiles r ON r.campaign=a.campaign AND r.pokemon=a.pokemon
    JOIN roster team ON team.campaign=a.campaign AND team.trainer=o.trainer
    JOIN json_each(team.state,'$.pokemon') m ON m.value->>'$.values.dbId'=a.pokemon
    LEFT JOIN item_progression g ON g.campaign=a.campaign AND g.kind='pokemon' AND g.subject=a.pokemon
    LEFT JOIN item_progression h ON h.campaign=a.campaign AND h.kind='trainer' AND h.subject=o.trainer
    WHERE a.campaign=? AND a.pokemon=? AND o.trainer=?`).bind(campaign,id,t)
    .first<{species:string;base:number;rank:number;gear:string;pokemon:string|null;trainer:string|null}>();
  if(!row)return;
  const species=JSON.parse(row.species);
  const links=await megaCatalog(db,species);
  if(!links.size)return;
  const inventory=await bag(db,campaign,String(t));
  if(!row.trainer)return {reasons:['Configura il dispositivo Mega dell’allenatore.']};
  if(!row.pokemon)return {reasons:['Configura la scheda Mega del Pokémon.']};
  const deviceId=Number(JSON.parse(row.trainer).megaDevice);
  const device=inventory.items.find(i=>i.dbId===deviceId&&isMegaDeviceName(i.name)&&i.availableQuantity>0);
  const gear=JSON.parse(row.gear);
  const stone=inventory.items.find(i=>i.quantity>0&&i.dbId===gear.heldInventoryId&&i.itemId===gear.heldItemId&&i.equippedTo.some(e=>e.pokemonId===id));
  const reasons=checkMegaStateReasons({active:p.active,isTurnOwner:state.activeKey===p.key,trainerAlreadyUsedMega:!!state.megaUsed?.[t],
    hasActiveTransformation:!!(p.stanceHp||state.battleForms[id]||state.transformations?.[id]),hasPendingActions:!!Object.keys(state.pending).length,
    isCharging:!!(state.combatEffects[p.key] as {charge?:unknown}|undefined)?.charge,rechargeDue:rechargeDue(state.rechargeDebts,id,state.round),
    hpCurrent:p.hpCurrent??null,willCurrent:p.willCurrent??null,speciesMatchesBase:p.speciesId===Number(row.base),
    hasValidMegaDevice:!!device,hasLinkedMegaStone:!!stone&&!Object.hasOwn(state.heldSources??{},p.key)&&!state.heldUsed[p.key]&&[...links.values()].some(l=>l.stoneId===stone.itemId)});
  if((p.readyRound??0)>state.round||state.finishedActions?.[p.key])reasons.push('Attendi il prossimo round.');
  if(reasons.length)return {reasons};
  const rank=rankName(row.rank);
  if(!rank)return {reasons:['Verifica il rango del Pokémon.']};
  const options=await megaSpeciesOptions(db,{species,state:defaultProgressionState(JSON.parse(row.pokemon)),
    rankIndex:row.rank,rankLabel:rank,catalog:links});
  for(const option of options){
    if(option.stoneId!==stone?.itemId||!option.saved)continue;
    if(option.saved.rank!==rank){reasons.push('Riconfigura la scheda Mega per il rango attuale.');continue;}
    const plan=planMegaProfile(option,option.saved);
    if(!plan.ok){reasons.push(plan.error);continue;}
    const raw=await db.prepare('SELECT record FROM battle_ability_catalog WHERE id=?').bind(plan.abilityId).first<string>('record');
    if(!raw)continue;
    const a=JSON.parse(raw);
    const ability={id:plan.abilityId,slug:a.slug,name:a.name_it??a.name,nameEn:a.name_en??a.nameEn,isActive:true};
    const mode=await loadDefenseMode(db,campaign);
    const preview=buildMegaPreviewCard({name:p.name},option,plan,mode);
    const derived=calculateDerivedStats({attributes:plan.traits.attributes,skills:plan.traits.skills,rank,
      baseHp:Number(option._species.baseHp)||null,mode});
    if(!derived.maxHp||!derived.maxWill||derived.defense===null||derived.specialDefense===null)continue;
    const moves=plan.moves.map(move=>({...move,type:move.type??undefined,category:move.category??undefined}));
    const stats=Object.fromEntries(Object.entries(derived).filter((entry):entry is [string,number]=>typeof entry[1]==='number'));
    const card={...preview,dbId:id,speciesId:option.id,species:option.name,types:option.types.join('/'),
      type1:option.types[0],type2:option.types[1],abilities:[ability],moves,derived:stats,
      hpCurrent:derived.maxHp,hpMax:derived.maxHp,willCurrent:derived.maxWill,willMax:derived.maxWill,
      def:derived.defense,spd:derived.specialDefense};
    return {reasons:[],card,ability,guard:[campaign,t,inventory.token,deviceId,campaign,t,row.trainer,campaign,id,row.pokemon]};
  }
  return {reasons:reasons.length?reasons:['Configura la scheda Mega.']};
}

// Battle skill pools follow pokelar_battle_trainer_skills, without the module rank bonus.
function battleTrainerSkills(row:RollProfile,id:number){
  const card=trainerRollSheet(row,String(id));
  if(!card)return undefined;
  const str=card.stats?.strength??0,dex=card.stats?.dexterity??0,tough=card.socialStats?.tough??0;
  const bases:Record<string,[string,number]>={
    throw:dex>=str?['Destrezza',dex]:['Forza',str],
    athletic:str>=dex?['Forza',str]:['Destrezza',dex],
    intimidate:str>=tough?['Forza',str]:['Grinta',tough],
    medicine:['Acume',card.socialStats?.clever??0],charm:['Intuito',card.stats?.insight??0]
  };
  return Object.fromEntries(trainerSkillEntries(card).map(skill=>{
    const [label,value]=bases[skill.key]??[skill.baseAttrName,skill.baseAttrVal];
    return [skill.key,{name:skill.name,formula:label+' + '+skill.name,pool:value+skill.value}];
  }));
}

async function projectBattle(db:D1Database,row:BattleRow,events:EventRow[],member:Member){
  const master=member.role==='master';
  const myTrainer=member.trainerId?Number(member.trainerId):null;
  const state=hydrateState(row.state_json);
  if(row.status!=='ended')await loadGas(db,row.campaign,state);
  await readEquipment(db,row.campaign,state);
  const projection=await abilitySelectionView(db,row.campaign,state,member,row.status);
  const trainers=Object.values(state.participants).filter(p=>p.kind==='trainer'&&p.trainerId&&(master||myTrainer===p.trainerId)).map(p=>p.trainerId);
  const sheets=trainers.length?(await db.prepare(`SELECT r.trainer,${profileColumns} FROM roster r ${profileJoins}
    WHERE r.campaign=? AND r.trainer IN (SELECT value FROM json_each(?))`)
    .bind(row.campaign,JSON.stringify(trainers)).all<RollProfile&{trainer:number}>()).results:[];
  const skills=new Map(sheets.map(s=>[s.trainer,battleTrainerSkills(s,s.trainer)]));
  const inventory=!master&&myTrainer&&trainers.includes(myTrainer)&&row.status!=='ended'&&
    await db.prepare('SELECT 1 FROM bags WHERE campaign=? AND trainer=?').bind(row.campaign,myTrainer).first()
    ?(await bag(db,row.campaign,String(myTrainer))).items:undefined;
  const roster=!master&&myTrainer?projection.rosters.get(myTrainer)?.pokemon.flatMap(mon=>{
    const v=projection.valuesByPokemon.get(mon.values.dbId);
    if(!v||v.isReserve)return [];
    return [{dbId:v.dbId,name:v.name||v.species||'Pokémon',species:v.species,dexNumber:v.dexNumber,
      spriteUrl:v.spriteUrl,hpCurrent:v.hpCurrent,hpMax:v.hpMax,isReserve:false,pokeballItemId:v.pokeballItemId,pokeballName:v.pokeballName}];
  })??[]:undefined;
  const portraits=new Set((await db.prepare(`SELECT trainer FROM scene_portrait_overrides WHERE campaign=? AND asset IS NOT NULL
    UNION SELECT trainer FROM scene_portraits p WHERE campaign=? AND NOT EXISTS
    (SELECT 1 FROM scene_portrait_overrides o WHERE o.campaign=p.campaign AND o.trainer=p.trainer)`)
    .bind(row.campaign,row.campaign).all<{trainer:number}>()).results.map(r=>Number(r.trainer)));
  const visible=(p:{visible:boolean;trainerId:number|null})=>master||p.visible||myTrainer!==null&&p.trainerId===myTrainer;
  for(const p of Object.values(state.participants)){
    const card=p.pokemonId&&projection.valuesByPokemon.get(p.pokemonId);
    if(!card)continue;
    if(Object.hasOwn(state.heldSources??{},p.key)){
      card.heldItemName=p.heldItem??null;
      card.heldInventoryId=null;card.heldItemId=null;card.heldEquipment=null;
    }
    const form=state.battleForms[card.dbId];
    const projected=liveTraits(state,p,form?.slug!==undefined?{...card,speciesId:form.speciesId,
      formName:form.formName,spriteUrl:form.spriteUrl??card.spriteUrl}:card);
    if(state.sceneBaseTypes?.[card.dbId]!==undefined){
      projected.types=p.types;
      [projected.type1,projected.type2]=(p.types??'').split('/');
    }
    const active=state.sceneAbilities?.[card.dbId];
    if(active)projected.abilities=active.map(({name,nameEn,slug})=>({name,nameEn,slug,isActive:!gasSuppressed.has(p)}));
    projection.valuesByPokemon.set(card.dbId,projected);
  }
  const current=state.activeKey?state.participants[state.activeKey]:null;
  const megaOption=row.status==='active'&&current&&(master||current.trainerId===myTrainer)
    ?await battleMegaOption(db,row.campaign,state,current):undefined;
  const counters=await projectMoveTargets(db,row.campaign,state,projection.valuesByPokemon,visible,master);
  const nowUnixSeconds=Math.floor(Date.now()/1000);
  const participants=Object.values(state.participants)
    .filter(visible)
    .map(p=>{
      const own=myTrainer!==null&&p.trainerId===myTrainer;
      const conds=Object.entries(state.conditions[p.key]??{}).map(([cid,rec])=>{
        const spec=BATTLE_CONDITIONS[cid];
        return {
          id:cid,label:spec?.label??cid,category:spec?.category??'volatile',grade:spec?.grade??1,
          damage:spec?.damage??0,growth:spec?.growth??0,recovery:spec?.recovery??0,
          origin:rec.origin,round:rec.appliedRound,successes:rec.successes,iceHp:rec.iceHp,
          ...(rec.clearTurn!==undefined?{clearTurn:rec.clearTurn}:{})
        };
      });
      const fx=state.combatEffects[p.key];
      const quote=own&&p.kind==='trainer'?planDeployQuote({state,trainer:p}):null;
      const charges=quote?.ok?quote.charges:[];
      const available=quote?.ok&&charges.every(c=>!state.finishedActions?.[c.key]&&reservedActions(state,c.key)+c.cost<=battleActionLimit(state,c.key));
      const mega=p.pokemonId!==null?state.battleForms[String(p.pokemonId)]?.mega:undefined;
      return {
        ...(quote?{actionPreviews:{deploy:{available:!!available,actionCharges:charges,revision:row.revision,
          reasonLabel:quote.ok?'Azioni esaurite':quote.error.message}}}:{}),
        key:p.key,team:p.team,trainerId:p.trainerId??undefined,pokemonId:p.pokemonId??undefined,
        isPlayer:p.isPlayer,isPokemon:p.isPokemon,active:p.active,readyRound:p.readyRound,initiative:p.initiative,
        initiativeBase:p.initiativeBase,turnOrder:p.turnOrder,abilityInitiative:p.abilityInitiative,inArena:p.inArena,pendingArena:p.pendingArena,
        coverTurnDeferred:p.coverTurnDeferred,manualOutOfRange:p.manualOutOfRange,outOfRange:p.outOfRange,
        publicName:p.publicName,owner:p.owner,
        photo:!p.isPokemon&&p.trainerId&&portraits.has(p.trainerId)?`/api/battle/${row.id}/portrait/${p.trainerId}?v=${row.revision}`:p.photo,
        ...(p.isPokemon&&p.species&&p.publicName===p.name?{spriteSpecies:p.species}:{}),appearance:p.appearance,visible:p.visible,own,
        ...(mega?.active?{mega:true,megaName:mega.name}:{}),
        ...(fx?.decoyHp?{decoyHp:fx.decoyHp}:{}),
        ...(fx?.protectedRound===state.round||fx?.profileShield?.round===state.round?{protected:true}:{}),
        ...(fx?.statStages?{statStages:fx.statStages}:{}),
        ...(master||own?{
          ...(p.pokemonId&&p.trainerId?{
            obedience:disobedienceLevel(rankIndex(projection.valuesByPokemon.get(p.pokemonId)?.rank??p.rank),projection.ownerRank.get(p.trainerId)??null),
            obeying:state.obedience[p.key]??null
          }:{}),
          ...(current===p&&megaOption?{megaRequirements:megaOption.reasons,megaReady:megaOption.card?.species,
            megaRequested:state.megaRequests?.[p.key]?.[0]===state.round&&state.megaRequests[p.key][1]===state.turnSequence}:{}),
          pokemon:p.pokemonId?{...projection.valuesByPokemon.get(p.pokemonId),...(mega?.active?{hpCurrent:p.hpCurrent,hpMax:p.hpMax,willCurrent:p.willCurrent,willMax:p.willMax,
            statusCondition:battleStatusLabel(Object.keys(state.conditions[p.key]??{}),'')}: {})}:undefined,
          ...(p.kind==='trainer'&&p.trainerId?{trainerSkills:skills.get(p.trainerId)}:{}),
          name:p.name,hp:{current:p.hpCurrent??0,max:p.hpMax??0},roundActions:reservedActions(state,p.key),
          rechargeActions:rechargeDue(state.rechargeDebts,p.pokemonId,state.round),
          finishedRound:Boolean(state.finishedActions?.[p.key]),
          ...(Object.values(state.effects).some(e=>e.grapple&&e.owner===p.key)?{grappling:true}:{}),
          abilityChoices:{
            ...(master?masterAbilityMenus(state,p,nowUnixSeconds,p.pokemonId?projection.valuesByPokemon.get(p.pokemonId)?.dexNumber:undefined):{}),
            ...(master&&p.active&&p.hpCurrent&&fx?.enteredRound===state.round&&!fx.snowChoice&&hasAbility(p,'snow-warning','scendineve')
              ?{'snow-warning':{label:'Scendineve',options:{snow:'Neve',hail:'Bufera'}}}:{}),
            ...(master&&fx?.dance&&fx.danceRound===state.round?{dancer:{label:'Sincrodanza · '+fx.dance.name,options:fx.dance.options}}:{}),
            ...(master&&p.active&&(p.hpCurrent??0)>0?equipmentChoices(p):{}),...(p.abilities?.some(a=>['early-bird','sveglialampo'].includes(a))&&state.conditions[p.key]?.sleep&&
            state.conditions[p.key].sleep.earlyBirdTurns===undefined&&state.conditions[p.key].sleep.origin.toLowerCase()!=='riposo'
            ?{'early-bird':{label:'Sveglialampo · turni di sonno residui prima di dimezzarli',options:[],numeric:true}}:{})},
          ...(fx?.stockpile?{stockpile:fx.stockpile}:{}),
          ...(fx?.stabilized?{stabilized:true}:{})
        }:{}),
        conditions:conds,
        ...(p.willMax!==undefined&&(master||own)?{
          will:{
            current:p.willCurrent??0,max:p.willMax,
            pain:battlePainPenalty(p.hpCurrent??0,p.hpMax??0),
            ...readWillState(state,p.key),
            able:(p.hpCurrent??0)>0&&(p.willCurrent??0)>0
          }
        }:{})
      };
    });

  const effects=Object.values(state.effects).filter(e=>master||!e.secret&&
    (!(e.seed||e.v6Temporary||e.timingBlock)||participants.some(p=>p.key===e.protectedKey)&&
      (!e.linkedTarget||participants.some(p=>p.key===e.linkedTarget)))).map(({seed,v6Tick,lastTickRound,fieldRule,...view})=>view);
  const reactable=[];
  if(!master&&myTrainer!==null&&row.status==='active'){
    for(const attack of Object.values(state.pending)){
      if(attack.kind!=='move'||!attack.roll?.passed)continue;
      const source=state.participants[attack.key];
      const identified=source&&visible(source);
      for(const key of attack.targets){
        const p=state.participants[key];
        if(p?.trainerId!==myTrainer)continue;
        const options=defenseChoices(state,attack,p,counters.get(key)??[]);
        if(!options.length)continue;
        reactable.push({id:attack.id,targetKey:key,attacker:identified?source.publicName:'Soggetto non identificato',
          label:identified?attack.label:'Azione in arrivo',accuracy:targetAccuracy(attack,key),options});
      }
    }
  }
  const visiblePending=Object.values(state.pending).filter(p=>master||p.trainerId===myTrainer);
  const damageActions=master?visiblePending.filter(p=>!p.chargePreparation&&p.kind==='move'&&p.roll?.passed&&damageCategory(p.move?.category)!=='support'):[];
  const reads=await damageDefenses(db,row.campaign,state,damageActions);
  const teaViews=new Map<string,Record<string,unknown>>();
  if(master)for(const p of visiblePending){
    if(p.move?.slug!=='teatime')continue;
    const views:Record<string,unknown>={};
    for(const key of p.targets){
      const victim=state.participants[key];
      if(!victim?.active||!victim.pokemonId||!victim.hpCurrent)continue;
      const {preview,token}=await teaPreview(db,row.campaign,state,p,victim);
      views[key]={token,held:Object.values(preview.held).map(i=>i.heldItemName),
        bag:Object.values(preview.bag).map(i=>({id:i.id,name:i.itemName,quantity:i.quantity}))};
    }
    teaViews.set(p.id,views);
  }
  const pending=visiblePending.map(p=>{
    const {requestedBody,shields,moveHeldIdentity,skipCharge,fieldActions,berryInventory,danceCopy,captureItemId,captureSection,captureProfile,gasAtDamage,mechanic,damageLadder,originalTargets,manualRangeGrant,targetPenalties,profileResolved,effectProfile,autoDefense,...view}=p;
    if(master&&teaViews.has(p.id))Object.assign(view,{teaByTarget:teaViews.get(p.id)});
    if(master&&p.move?.slug==='recycle'&&state.participants[p.key]){
      const actor=state.participants[p.key];
      Object.assign(view,{recycleOptions:recycleOptions({...state,fieldHasItemRestriction:fieldBlocksGear(state)},actor),
        recycleTargets:Object.fromEntries(Object.values(state.participants).filter(t=>t.active&&t.pokemonId&&t.team===actor.team&&t.hpCurrent).map(t=>[t.key,t.name]))});
    }
    if(master&&state.effects.gravity&&p.move)Object.assign(view,{gravity:true});
    if(master&&effectProfile?.extras?.some(r=>r.kind==='eatHeldBerry'))Object.assign(view,{manualBerryAvailable:true});
    if(master&&effectProfile?.extras?.some(r=>r.kind==='heldThrow'))Object.assign(view,{throwOnFailureAvailable:true});
    if(master&&effectProfile?.extras?.some(r=>r.kind==='switcher')){
      const switcherByTarget:Record<string,unknown>={};
      for(const key of p.targets){
        const preview=switchContext(state,p,key);
        if(!preview)continue;
        const {member,rule,available,wildEnd}=preview;
        const options=available&&member.trainerId?switchCandidates(state,projection.rosters.get(member.trainerId)): {};
        switcherByTarget[key]={options,decoy:!!rule.selfDamage,wildEnd};
      }
      Object.assign(view,{switcherByTarget});
    }
    if(master&&effectProfile?.poolMode==='knockout')Object.assign(view,{fixedDamage:(state.participants[p.targets[0]]?.hpCurrent??0)+1});
    if(master&&effectProfile?.poolMode==='targetAttack'&&p.move){
      const stats=reads.cards.get(p.targets[0])?.stats;
      if(stats)view.damageBase=computeDamageBase({state:{effects:state.effects,damageMode:state.combatRules.damageMode},move:p.move,rules:{power:p.move.power,closeoutMode:{closeoutPool:'targetAttack'}},attacker:{stats}}).base??undefined;
    }
    if(master&&effectProfile?.masterMove)Object.assign(view,{masterMove:[effectProfile.sleepChoice,effectProfile.masterMove].filter(Boolean).join(' · ')});
    if(master&&effectProfile?.healRule&&state.participants[p.key])
      Object.assign(view,{healingAmount:directHealing(state,state.participants[p.key],effectProfile.healRule)?.amount});
    if(master&&p.move?.heldLoss==='lost')Object.assign(view,{lostItemChoice:true});
    if(master&&p.kind==='capture'){
      const target=state.participants[p.targets[0]];
      if(target)Object.assign(view,{capture:{...capturePreview({rank:target.rank,hpCurrent:target.hpCurrent??0,
        hpMax:target.hpMax??6,conditions:Object.keys(state.conditions[target.key]??{})}),pool:p.capturePool??null,
        itemProfile:captureProfile??null,targetDex:target.captureDex??null,targetWeightKg:target.weightKg??null,round:state.round}});
    }
    if(!master){
      if(effectProfile?.poolMode||mechanic?.kind==='dynamicDamagePool'&&mechanic.source==='halfTargetHp')delete view.damageBase;
      view.targets=p.targets.filter(key=>state.participants[key]&&visible(state.participants[key]));
      if(p.responsesByTarget)view.responsesByTarget=Object.fromEntries(Object.entries(p.responsesByTarget).filter(([key])=>view.targets.includes(key)));
    }
    const availableDefenses=master&&p.kind==='move'?Object.fromEntries(p.targets.flatMap(key=>{
      const target=state.participants[key];
      return target?.isPokemon?[[key,defenseChoices(state,p,target,counters.get(key)??[])]]:[];
    })):undefined;
    const plan=damageActions.includes(p)?damagePlan(state,p,reads):null;
    const blockedByTarget=master&&p.kind==='move'?Object.fromEntries(p.targets.filter(key=>state.participants[key])
      .map(key=>[key,moveBlocked(state,p,key)])):undefined;
    const timing=reactionRule(p);
    const blocked=!reactionReady(state,p)||pendingDefense(state,p,p.kind==='move'?'':p.key);
    return {
      ...view,
      ...(master&&(p.move?.slug==='healing-wish'||p.move?.slug==='lunar-dance')?{mechanismV6:p.move.slug}:{}),
      ...(effectProfile?.advancedMove?{mechanismV6:effectProfile.advancedMove}:{}),
      ...(master&&effectProfile?.fieldRule?{fieldChoices:fieldChoices({mechanicsProfile:{mechanics:[effectProfile.fieldRule]}})}:{}),
      ...(effectProfile?.optionalEffect==='leech-seed'?{fieldChoices:fieldChoices({mechanicsProfile:{mechanics:[{kind:'leechSeed'}]}})}:{}),
      ...(effectProfile?.optionalEffect&&effectProfile.optionalEffect!=='leech-seed'?{mechanismV6:effectProfile.optionalEffect}:{}),
      ...(master?{damageLadder,originalTargets,targetPenalties,availableDefenses,blockedByTarget,waitingForReaction:blocked,reactionTiming:timing?.timing}:{}),
      ...(plan?{damageBonuses:plan.damageBonuses,fieldByTarget:plan.fieldByTarget,
        highestDefense:plan.highestDefense,
        conditionalDamageDice:{...plan.abilityModifiers,...(plan.itemDice?{strumento:plan.itemDice}:{})}}:{}),
      ...(p.damageByTarget?{damageByTarget:Object.fromEntries(Object.entries(p.damageByTarget).filter(([key])=>master||view.targets.includes(key)).map(([key,staged])=>[
        key,{...staged,details:staged.details??{damageRoll:staged.damageRoll,effect:staged.typeMod,damageRule:staged.damageRule}}
      ]))}:{})
    };
  });
  // The Master client submits only the next deterministic command, guarded by this revision.
  let automaticStep;
  if(master&&row.status==='active'&&state.combatRules.autoRoll&&pending.length&&!pending.some(p=>p.askFate)){
    const queue:Record<string,AutoPending>={};
    const byId=new Map(pending.map(p=>[p.id,p]));
    for(const entry of pending){
      const p=state.pending[entry.id];
      if(!reactionReady(state,p))continue;
      queue[p.id]={id:p.id,key:p.key,kind:p.kind,targets:p.targets,roll:p.roll,
        move:{category:damageCategory(p.move?.category)},chargePreparation:p.chargePreparation,
        responsesByTarget:Object.fromEntries(p.targets.filter(k=>p.responsesByTarget?.[k]||entry.blockedByTarget?.[k])
          .map(k=>[k,{passed:!!entry.blockedByTarget?.[k]}])),damageByTarget:p.damageByTarget};
    }
    // Keep an explicit response cancellable until the Master client commits it.
    const declined=Object.values(queue).find(r=>r.kind==='noDefense'&&!byId.get(r.id)?.waitingForReaction);
    const step=declined?{action:'resolve' as const,pendingId:declined.id,decision:'confirm' as const,targetKey:undefined}:
      planAutoMoveStep({state:{pending:queue,round:state.round,participants:state.participants},
      inspectPending:id=>{
        const p=state.pending[id],v=byId.get(id)!;
        return {targetAccuracy:key=>targetAccuracy(p,key),
          targetDefenses:key=>v.availableDefenses?.[key]??[],
          damageOrderDefense:key=>v.fieldByTarget?.[key]?.order??0,
          hasComputableDamage:typeof p.damageBase==='number'||!!p.damageLadder};
      }});
    if(step.action==='resolve'||step.action==='roll_damage'){
      const p=state.pending[step.pendingId],v=byId.get(p.id)!;
      const key=step.targetKey??'';
      const source=state.participants[p.key],target=state.participants[key];
      // Stop at manual adjudication, optional effects and non-catalogue actions.
      const simple=p.kind==='move'&&p.move?.id&&p.move.moveId&&source?.pokemonId&&target?.isPokemon&&
        target.active&&source.active&&!p.chargePreparation&&!p.hooks?.length&&!p.mechanic&&!p.move.heldLoss&&
        !p.effectProfile?.masterMove&&!p.effectProfile?.optionalEffect&&!p.effectProfile?.fieldRule&&
        !p.effectProfile?.advancedMove&&!p.effectProfile?.extras?.length&&!p.effectProfile?.drain&&
        !p.effectProfile?.closeoutHit&&!p.responsesByTarget?.[key]?.move&&
        p.responsesByTarget?.[key]?.kind!=='react'&&
        !hasAbility(source,'sheer-force','forzabruta')&&!hasAbility(target,'oblivious','indifferenza')&&
        !absorbsDamageByAbility(p.damageByTarget?.[key]?.details?.abilityImmunity as string|undefined);
      if(!v.waitingForReaction&&!pendingDefense(state,p,key)&&
         (simple||p.kind==='noDefense'||p.kind==='pass'||p.kind==='recharge'))automaticStep=step;
    }
  }
  const projectedEvents=events
    .map(e=>({round:e.round_number,time:e.created_at,...(JSON.parse(e.data_json) as Record<string,unknown>)}) as Record<string,unknown>&{round:number;time:string})
    .filter(e=>master||e.public!==false&&(
      typeof e.key!=='string'||state.participants[e.key]?.visible||state.participants[e.key]?.trainerId===myTrainer))
    .map(event=>{
      // Show actual HP changes only on sheets this viewer controls.
      const hpChanges=event.kind==='resolve'&&event.actionKind==='move'&&event.details
        ?Object.entries(event.details as Record<string,{before?:number;after?:number}>).flatMap(([key,result])=>{
          const target=state.participants[key];
          if(!target||(!master&&(!myTrainer||target.trainerId!==myTrainer))||
             typeof result?.before!=='number'||typeof result.after!=='number')return [];
          return [{name:target.name,before:result.before,after:result.after}];
        }):[];
      const summary=hpChanges.length?{hpChanges}:{};
      if(master)return {...event,...summary};
      const {details,applied,actionTargets,actionMoveId,...publicEvent}=event;
      return {...publicEvent,...summary};
    });

  return {
    id:row.id,name:row.name,status:row.status,revision:row.revision,events:projectedEvents,
    state:{
      round:state.round,activeKey:state.activeKey,official:state.official,sceneEnded:state.sceneEnded,roundComplete:state.roundComplete===true,
      environment:v6EnvironmentView(state,terrainV6(state),master),
      allowNormal:state.allowNormal,description:state.description,registerDex:state.registerDex,
      location:state.location,outcome:state.outcome,moduleRules:state.moduleRules,
      ...(roster?{roster,inventory}:{}),abilitySelection:projection.rows,abilitySelectionReady:abilitiesReady(state),
      combatRules:state.combatRules,conditionCatalog:CONDITION_CATALOG,
      ...(master?{dexGrants:state.dexGrants??{},trainerModuleGrants:state.moduleGrants??{}}:{dexGrantedTargets:Object.keys(state.dexGrants?.[String(myTrainer)]??{}),moduleGrants:state.moduleGrants?.[String(myTrainer)]??[]}),
      fieldPresets:CORE_FIELD_PRESETS,participants,effects,pending,...(master?{}:{reactable}),
      ...(master?{locationContext:state.locationContext,automaticStep,fieldItemOptions:Object.fromEntries(Object.entries(state.fieldItems??{}).map(([id,f])=>[id,{name:f.item.name,team:f.team}])),notes:state.notes,awards:state.awards,ambush:state.ambush}:{})
    }
  };
}

async function loadRoster(db:D1Database,campaign:string,trainerId:number){
  const row=await db.prepare(`SELECT r.revision,r.state,t.rank FROM roster r JOIN trainers t ON t.id=r.trainer AND t.campaign=r.campaign
    WHERE r.campaign=? AND r.trainer=?`).bind(campaign,trainerId).first<{revision:number;state:string;rank:string|null}>();
  return row?{revision:row.revision,state:JSON.parse(row.state) as RosterState,ownerRank:rankIndex(row.rank)}:null;
}

async function orderProfile(db:D1Database,campaign:string,p:BattleParticipant){
  if(!p.trainerId||!p.pokemonId)fail(409,'INVALID_ORDER');
  const owner=await loadBattleRoster(db,campaign,p.trainerId);
  const card=owner?.battlePokemon.find(entry=>entry.values.dbId===p.pokemonId)?.values;
  if(!owner||!card)fail(409,'POKEMON_NOT_AVAILABLE');
  mutationStates.get(db)?.targetRevisions.set(p.trainerId,owner.revision);
  return {owner,card,level:disobedienceLevel(rankIndex(card.rank??p.rank),owner.ownerRank)};
}

async function battleProfiles(db:D1Database,campaign:string,ids:number[]){
  const {results}=await db.prepare('SELECT pokemon,profile FROM profiles WHERE campaign=? AND pokemon IN (SELECT value FROM json_each(?))')
    .bind(campaign,JSON.stringify(ids)).all<{pokemon:number;profile:string}>();
  const tx=mutationStates.get(db);
  for(const row of results)tx?.profileReads.set(row.pokemon,row.profile);
  return new Map(results.map(row=>[row.pokemon,JSON.parse(row.profile) as Record<string,unknown>]));
}
function battlePokemonValues(values:RosterPokemon['values'],profile?:Record<string,unknown>):RosterPokemon['values']{
  const p={...profile,...values};
  const types=typeof p.types==='string'?p.types.split(/[\s/,;|]+/):[];
  const derived=(p.derived??{}) as Record<string,number>;
  return {...p,type1:p.type1??types[0],type2:p.type2??types[1],def:p.def??derived.defense,spd:p.spd??derived.specialDefense};
}
async function recallCandidate(db:D1Database,campaign:string,state:BattleState,trainer:BattleParticipant,key:string){
  const valid=validateRecallMember({state,trainer,key});
  if(!valid.ok)fail(409,'INVALID_RECALL',valid.error.message);
  const old=state.participants[key];
  await assertCanSwitch(db,campaign,state,old);
  if(!trainer.active||!trainer.hpCurrent)fail(409,'TRAINER_UNAVAILABLE','Allenatore non disponibile.');
  if(Object.values(state.pending).some(a=>a.key===key||a.targets.includes(key)))
    fail(409,'BATTLE_PENDING_ACTIONS','Risolvi prima le azioni che coinvolgono questo Pokémon.');
  return old;
}

async function deployCandidate(db:D1Database,campaign:string,state:BattleState,trainer:BattleParticipant,id:number){
  if(!trainer.active||!trainer.trainerId||trainer.isPokemon||!trainer.hpCurrent)fail(409,'TRAINER_UNAVAILABLE','Allenatore non disponibile.');
  const loaded=await loadBattleRoster(db,campaign,trainer.trainerId);
  const mon=loaded?.battlePokemon.find(m=>m.values.dbId===id);
  if(!loaded||!mon||mon.values.isReserve||mon.values.hpCurrent<=0)
    fail(409,'POKEMON_UNAVAILABLE','Scegli un Pokémon cosciente della tua squadra.');
  const existing=Object.values(state.participants).find(p=>p.pokemonId===id);
  if(existing&&(existing.active||existing.trainerId!==trainer.trainerId||existing.team!==trainer.team||existing.captured))
    fail(409,'POKEMON_UNAVAILABLE','Pokémon già in campo o non disponibile nello schieramento.');
  if(!existing&&Object.keys(state.participants).length>=80)fail(409,'FIELD_FULL');
  if(!state.abilitySelections?.[id])fail(409,'BATTLE_ABILITIES_REQUIRED','Scegli prima l’abilità del Pokémon.');
  mutationStates.get(db)!.targetRevisions.set(trainer.trainerId,loaded.revision);
  return {mon,existing};
}

async function makePokemonParticipant(db:D1Database,campaign:string,state:BattleState,ownerId:number|null,
  mon:RosterPokemon,team:string,body:Body):Promise<BattleParticipant>{
  const rawId=typeof body.sourceId==='number'?body.sourceId:mon.values.dbId,key='p:'+rawId;
  const tr=ownerId?await db.prepare('SELECT name,trainerType FROM trainers WHERE campaign=? AND id=?')
    .bind(campaign,ownerId).first<{name:string;trainerType:string}>():null;
  const monName=mon.values.name||mon.values.species||'Pokémon';
  return {
    key,team,kind:'pokemon',sourceId:rawId,isPlayer:tr?.trainerType==='PG',isPokemon:true,
    trainerId:ownerId,pokemonId:rawId,active:body.active!==false&&body.reserve!==true,visible:body.visible!==false,
    publicName:cleanText(body.publicName,120)||monName,name:monName,owner:tr?.name,
    statusCondition:mon.values.statusCondition,
    species:mon.values.species,speciesId:mon.values.speciesId??null,rank:mon.values.rank,
    captureDex:mon.values.stats?.dex,
    heldItem:mon.values.heldItemName??undefined,
    abilityOptions:battleAbilityOptions(mon.values.abilities),
    abilities:abilitySlugs(state.abilitySelections?.[String(rawId)]?[state.abilitySelections[String(rawId)].ability]:[]),
    initiative:typeof body.initiative==='number'?body.initiative:null,
    types:[mon.values.type1,mon.values.type2].filter(Boolean).join('/'),
    hpCurrent:mon.values.hpCurrent,hpMax:mon.values.hpMax,
    willCurrent:mon.values.willCurrent,willMax:mon.values.willMax,
    defense:mon.values.def??1,specialDefense:mon.values.spd??1
  };
}

async function loadBattleRoster(db:D1Database,campaign:string,trainer:number){
  const loaded=await loadRoster(db,campaign,trainer);
  if(!loaded)return null;
  const profiles=await battleProfiles(db,campaign,loaded.state.pokemon.map(p=>p.values.dbId));
  return {...loaded,battlePokemon:loaded.state.pokemon.map(p=>({...p,values:battlePokemonValues(p.values,profiles.get(p.values.dbId))}))};
}

async function currentBattleDefense(db:D1Database,campaign:string,pokemon:number|null){
  if(!pokemon)return null;
  const tx=mutationStates.get(db)!;
  const cached=tx.defenseReads.get(pokemon);
  if(cached)return cached;
  const read=await readBattleDefense(db,campaign,pokemon);
  const projection={...read,version:await hash(read.snapshot)};
  tx.defenseReads.set(pokemon,projection);
  return projection;
}

async function readConditionState(db:D1Database,campaign:string,pokemon:number){
  const tx=mutationStates.get(db)!;
  if(tx.conditionRows.has(pokemon))return tx.conditionRows.get(pokemon)!;
  const row=await db.prepare('SELECT revision,record FROM battle_condition_state WHERE campaign=? AND pokemon=?')
    .bind(campaign,pokemon).first<{revision:number;record:string}>();
  const value={revision:row?.revision??0,record:row?JSON.parse(row.record) as Record<string,unknown>:{}};
  tx.conditionRows.set(pokemon,value);return value;
}
function activeConditionImmune(state:BattleState,p:BattleParticipant,kind:string,weather:string|null=null,includeWeather=false){
  const rec=state.conditions[p.key]?.[kind];
  if(rec?.corroded||rec?.bypassedImmunity)return false;
  return battleConditionImmune(p,kind,weather,includeWeather);
}
async function initialBattleConditions(db:D1Database,campaign:string,state:BattleState,p:BattleParticipant){
  if(!p.pokemonId)return;
  const saved=await readConditionState(db,campaign,p.pokemonId);
  for(const id of battleStatusParts(p.statusCondition).known){
    const raw=BATTLE_CONDITIONS[id].category==='volatile'?{}:saved.record[id];
    state.conditions[p.key]??={};
    state.conditions[p.key][id]??=conditionRecord(id,raw);
  }
}

async function persistBattleConditions(db:D1Database,campaign:string,state:BattleState,before:BattleState['conditions'],registeredBefore:Set<string>){
  const tx=mutationStates.get(db)!;
  for(const p of Object.values(state.participants)){
    if(p.pokemonId&&state.battleForms[String(p.pokemonId)]?.mega?.active)continue;
    if(!registeredBefore.has(p.key)||!p.pokemonId)continue;
    const prior=persistentConditionRecords(before[p.key]??{}),after=persistentConditionRecords(state.conditions[p.key]??{});
    if(JSON.stringify(prior)!==JSON.stringify(after)){
      const saved=await readConditionState(db,campaign,p.pokemonId);
      for(const kind of Object.keys(prior)){
        if(saved.record[kind]&&JSON.stringify(conditionRecord(kind,saved.record[kind]))!==JSON.stringify(prior[kind])&&
          JSON.stringify(conditionRecord(kind,saved.record[kind]))!==JSON.stringify(after[kind]))
          fail(409,'BATTLE_CONDITION_COUNTERS_STALE','Contatori aggiornati in un altro incontro.');
      }
      const record={...saved.record};
      for(const kind of Object.keys(record))if(BATTLE_CONDITIONS[kind]&&BATTLE_CONDITIONS[kind].category!=='volatile')delete record[kind];
      for(const [kind,value] of Object.entries(after)){
        const existing=saved.record[kind];
        record[kind]={...(existing&&typeof existing==='object'?existing:{}),...value};
        delete (record[kind] as Record<string,unknown>).lastTest;
        delete (record[kind] as Record<string,unknown>).lastAttempt;
      }
      tx.conditionWrites.set(p.pokemonId,JSON.stringify(record));
    }
    if(conditionKeys(before[p.key])===conditionKeys(state.conditions[p.key]))continue;
    if(!p.trainerId){
      p.statusCondition=battleStatusLabel(Object.keys(state.conditions[p.key]??{}),p.statusCondition);
      continue;
    }
    const loaded=tx.rosters.get(p.trainerId)??await loadRoster(db,campaign,p.trainerId);
    const mon=loaded?.state.pokemon.find(mon=>mon.values.dbId===p.pokemonId);
    if(!loaded||!mon)fail(409,'BATTLE_CONDITIONS_STALE');
    const existing=battleStatusParts(mon.values.statusCondition);
    if([...existing.known].sort().join('|')===conditionKeys(state.conditions[p.key])){tx.rosters.set(p.trainerId,loaded);continue;}
    // Never resurrect or overwrite a condition cured outside the encounter.
    if([...existing.known].sort().join('|')!==conditionKeys(before[p.key]))fail(409,'BATTLE_CONDITIONS_STALE','Condizioni della scheda aggiornate fuori dalla lotta.');
    mon.values.statusCondition=battleStatusLabel(Object.keys(state.conditions[p.key]??{}),mon.values.statusCondition);
    p.statusCondition=mon.values.statusCondition;
    tx.rosters.set(p.trainerId,loaded);
  }
}

const battleClockSnapshotSQL=`SELECT json_object('hour',hour,'effects',effects) snapshot FROM campaign_clock WHERE campaign=?`;
const battleWoundsSnapshotSQL=`SELECT coalesce(json_group_array(json_object('id',id,'amount',amount,'expires',expires_at_hour)),'[]') snapshot
  FROM (SELECT id,amount,expires_at_hour FROM battle_shadow_wounds WHERE campaign=? AND pokemon_id=? ORDER BY id)`;
const battleWoundsGuardSQL=battleWoundsSnapshotSQL.replace('pokemon_id=?','pokemon_id=CAST(j.key AS INTEGER)');
type BattleClockRead={snapshot:string|null;hour:number|null;effects:{state?:string;expire_hour?:number;pokemon_id?:number|null;trainer_id?:number|null;effect_json?:string}[]};
async function readBattleClock(db:D1Database,campaign:string):Promise<BattleClockRead>{
  const tx=mutationStates.get(db)!;
  if(tx.clockRead)return tx.clockRead;
  const snapshot=await db.prepare(battleClockSnapshotSQL).bind(campaign).first<string>('snapshot');
  const row=snapshot?JSON.parse(snapshot) as {hour:number|null;effects:string}:null;
  return tx.clockRead={snapshot,hour:row?.hour??null,effects:row?JSON.parse(row.effects??'[]'):[]};
}
async function getCampaignHour(db:D1Database,campaign:string):Promise<number|null>{
  return (await readBattleClock(db,campaign)).hour;
}

async function hasCampaignHealBlock(db:D1Database,campaign:string,pokemonId:number|null,trainerId:number|null):Promise<boolean>{
  const row=await readBattleClock(db,campaign);
  for(const eff of row.effects){
    if(eff.state!=='active')continue;
    if(row.hour!==null&&typeof eff.expire_hour==='number'&&eff.expire_hour<=row.hour)continue;
    const matchPoke=pokemonId!==null&&eff.pokemon_id===pokemonId;
    const matchTr=pokemonId===null&&trainerId!==null&&eff.trainer_id===trainerId;
    if(!matchPoke&&!matchTr)continue;
    try{
      const payload=JSON.parse(eff.effect_json??'{}') as {type?:string};
      if(payload.type==='healingBlock')return true;
    }catch{continue;}
  }
  return false;
}

async function lockedShadowWounds(db:D1Database,campaign:string,pokemonId:number|null,state:BattleState):Promise<number>{
  if(!pokemonId||state.battleForms[String(pokemonId)]?.mega?.active)return 0;
  const hour=await getCampaignHour(db,campaign),tx=mutationStates.get(db)!;
  let snapshot=tx.woundReads.get(pokemonId);
  if(snapshot===undefined){
    snapshot=(await db.prepare(battleWoundsSnapshotSQL).bind(campaign,pokemonId).first<string>('snapshot'))!;
    tx.woundReads.set(pokemonId,snapshot);
  }
  const wounds=JSON.parse(snapshot) as {amount:number;expires:number|null}[];
  return wounds.reduce((total,row)=>hour===null||row.expires===null||row.expires>hour?total+row.amount:total,0);
}

async function allowedHealAmount(db:D1Database,campaign:string,p:BattleParticipant,state:BattleState,desired:number):Promise<number>{
  if(desired<=0)return 0;
  const fx=state.combatEffects[p.key];
  if(fx?.healBlockedUntil!==undefined&&fx.healBlockedUntil>=state.round)return 0;
  if(await hasCampaignHealBlock(db,campaign,p.pokemonId,p.trainerId))return 0;
  const locked=await lockedShadowWounds(db,campaign,p.pokemonId,state);
  const room=computeBattleHpRoom({hpMax:p.hpMax??0,hpCurrent:p.hpCurrent??0,lockedWounds:locked,
    isMega:!!state.battleForms[String(p.pokemonId)]?.mega?.active});
  return Math.min(desired,room);
}

type MutationState={
  rosters:Map<number,NonNullable<Awaited<ReturnType<typeof loadRoster>>>>;
  bags:Map<number,{token:string;items:BagItem[]}>;
  consumed:{trainer:number;inventory:number}[];
  catalogueReads:Map<number,string>;
  conditionRows:Map<number,{revision:number;record:Record<string,unknown>}>;
  conditionWrites:Map<number,string>;
  wild:WildCards;
  captureScene?:Awaited<ReturnType<typeof planWildCapture>>['scene'];
  profileReads:Map<number,string>;
  targetRevisions:Map<number,number>;
  defenseReads:Map<number,Awaited<ReturnType<typeof readBattleDefense>>&{version:string}>;
  clockRead?:BattleClockRead;
  woundReads:Map<number,string>;
  writes:{sql:string;args:(string|number|null)[];suffix?:string}[];
};
const mutationStates=new WeakMap<D1Database,MutationState>();

async function applyRosterVitalDelta(
  db:D1Database,
  campaign:string,
  p:BattleParticipant,
  hpDelta:number,
  willDelta:number,
  requireWill?:number,
  changes=mutationStates.get(db)?.rosters??new Map<number,NonNullable<Awaited<ReturnType<typeof loadRoster>>>>()
):Promise<{before:number;after:number;delta:number;willBefore?:number;willAfter?:number}|null>{
  if(!p.trainerId||(!hpDelta&&!willDelta))return null;
  const loaded=changes.get(p.trainerId)??await loadRoster(db,campaign,p.trainerId);
  if(!loaded)return null;
  let before=0,after=0,willBefore=0,willAfter=0;
  if(p.kind==='pokemon'&&p.pokemonId!==null){
    const mon=loaded.state.pokemon.find(m=>m.values.dbId===p.pokemonId);
    if(!mon)return null;
    before=mon.values.hpCurrent+(p.stanceHp?.remaining??0);
    const max=mon.values.hpMax+(p.stanceHp?.extra??0);
    after=Math.max(0,Math.min(max,before+hpDelta));
    willBefore=mon.values.willCurrent;
    if(requireWill!==undefined&&willBefore<requireWill)fail(409,'WILL_UNAVAILABLE','Volontà insufficiente.');
    willAfter=Math.max(0,Math.min(mon.values.willMax,willBefore+willDelta));
    if(p.stanceHp)p.stanceHp.remaining=Math.min(after,Math.max(0,after-(p.stanceHp.ice?max-2:mon.values.hpMax),p.stanceHp.remaining+Math.min(0,hpDelta)));
    mon.values.hpCurrent=after-(p.stanceHp?.remaining??0);
    if(before===0&&after>0){
      mon.values.potionStabilized=false;
      if(mon.values.hpMax>0)mon.values.hpPercent=Math.round(100*mon.values.hpCurrent/mon.values.hpMax);
    }
    mon.values.willCurrent=willAfter;
    p.hpCurrent=after;p.hpMax=max;p.willCurrent=willAfter;p.willMax=mon.values.willMax;
  }else{
    before=loaded.state.trainer.hpCurrent;
    after=Math.max(0,Math.min(loaded.state.trainer.hpMax,before+hpDelta));
    willBefore=loaded.state.trainer.willCurrent;
    if(requireWill!==undefined&&willBefore<requireWill)fail(409,'WILL_UNAVAILABLE','Volontà insufficiente.');
    willAfter=Math.max(0,Math.min(loaded.state.trainer.willMax,willBefore+willDelta));
    loaded.state.trainer.hpCurrent=after;
    loaded.state.trainer.willCurrent=willAfter;
    p.hpCurrent=after;p.hpMax=loaded.state.trainer.hpMax;p.willCurrent=willAfter;p.willMax=loaded.state.trainer.willMax;
  }
  changes.set(p.trainerId,loaded);
  return {before,after,delta:after-before,willBefore,willAfter};
}

async function spendBattleWill(db:D1Database,campaign:string,state:BattleState,p:BattleParticipant,purpose:'pain'|'reroll'|'fate'){
  const mega=!!(p.pokemonId&&state.battleForms[p.pokemonId]?.mega?.active);
  await refreshActionVitals(db,campaign,state,p);
  if((p.hpCurrent??0)<1||(p.willCurrent??0)<1)fail(409,'WILL_UNAVAILABLE','Il partecipante non può spendere Volontà.');
  const plan=planSpendWill(state,p,{hpCurrent:p.hpCurrent!,hpMax:p.hpMax??0,willCurrent:p.willCurrent!,willMax:p.willMax??0},purpose);
  if(plan.status==='blocked')fail(409,purpose==='pain'?'NO_PAIN_PENALTY':'WILL_MODE_LOCKED',plan.reason);
  const applied=mega?null:await applyRosterVitalDelta(db,campaign,p,0,-1,1);
  if(!applied)p.willCurrent=plan.willAfter;
  state.will[p.key]=plan.nextWillEntry;
  return {purpose,before:plan.willBefore,after:p.willCurrent};
}

function recordHpLoss(state:BattleState,p:BattleParticipant,before:number,after:number){
  if(before<=after||!p.pokemonId||state.sceneEnded)return;
  const fx=ensureCombatEffect(state,p.key);
  fx.damageTaken={round:state.round,count:fx.damageTaken?.round===state.round?Math.min(4,fx.damageTaken.count+1):1};
  if(before<=0||after>0)return;
  for(const [donor,receiver] of Object.entries(state.batonLocks??{}))
    if(receiver===p.pokemonId)delete state.batonLocks![donor];
  const team=(state.closeoutFaints??={})[p.team]??=[];
  const existing=team.find(f=>f.id===p.pokemonId);
  if(existing)existing.round=state.round;
  else team.push({id:p.pokemonId,round:state.round});
}

async function applyParticipantHpDelta(
  db:D1Database,
  campaign:string,
  state:BattleState,
  p:BattleParticipant,
  hpDelta:number,
  willDelta=0,redirect=true
):Promise<{before:number;after:number;delta:number;redirected?:{key:string;before:number;after:number;delta:number}}>{
  if(p.stanceHp?.ice&&hpDelta>0){
    hpDelta=Math.min(hpDelta,Math.max(0,p.hpMax!-2-p.hpCurrent!+p.stanceHp.remaining));
    if(!hpDelta&&!willDelta)return {before:p.hpCurrent!,after:p.hpCurrent!,delta:0};
  }
  const partner=state.participants[state.combatEffects[p.key]?.commanderTarget??''];
  if(redirect&&!state.sceneEnded&&hpDelta<0&&p.active&&(p.hpCurrent??0)>0&&partner?.active&&partner.team===p.team&&
      (partner.hpCurrent??0)>0&&hasAbility(p,'commander','torre-di-comando')){
    const applied=await applyParticipantHpDelta(db,campaign,state,partner,hpDelta,0,false);
    if(willDelta)await applyParticipantHpDelta(db,campaign,state,p,0,willDelta,false);
    return {before:p.hpCurrent!,after:p.hpCurrent!,delta:0,redirected:{...applied,key:partner.key}};
  }
  // Transformed vitals live only in this encounter, even while the Pokémon is on the bench.
  const mega=p.pokemonId&&state.battleForms[p.pokemonId]?.mega?.active;
  const applied=mega?null:await applyRosterVitalDelta(db,campaign,p,hpDelta,willDelta);
  if(applied){
    recordHpLoss(state,p,applied.before,applied.after);
    checkSchoolHealing(state,p,applied.before,applied.after);
    if((applied.before>0)!==(applied.after>0)&&gasSource(p))syncGas(state);
    return applied;
  }
  const before=p.hpCurrent??0;
  p.hpCurrent=Math.max(0,Math.min(p.hpMax??0,before+hpDelta));
  if(p.stanceHp)p.stanceHp.remaining=Math.max(0,p.hpCurrent-p.hpMax!+p.stanceHp.extra,p.stanceHp.remaining+Math.min(0,hpDelta));
  if(willDelta)p.willCurrent=Math.max(0,Math.min(p.willMax??0,(p.willCurrent??0)+willDelta));
  recordHpLoss(state,p,before,p.hpCurrent);
  checkSchoolHealing(state,p,before,p.hpCurrent);
  if((before>0)!==(p.hpCurrent>0)&&gasSource(p))syncGas(state);
  return {before,after:p.hpCurrent,delta:p.hpCurrent-before};
}

async function consumeBagItem(db:D1Database,campaign:string,trainerId:number,inventoryId:number,maxUses?:number,equippedPokemon?:number):Promise<BagItem>{
  const bagRow=await db.prepare('SELECT token,items FROM bags WHERE campaign=? AND trainer=?')
    .bind(campaign,trainerId).first<{token:string;items:string}>();
  if(!bagRow)fail(404,'BAG_ITEM_NOT_FOUND','Strumento non disponibile nella Borsa.');
  const tx=mutationStates.get(db);
  if(!tx)fail(409,'BATTLE_TRANSACTION_REQUIRED');
  const staged=tx.bags.get(trainerId);
  const items=staged?.items??JSON.parse(bagRow.items??'[]') as BagItem[];
  tx.bags.set(trainerId,{token:staged?.token??bagRow.token,items});
  const idx=items.findIndex(i=>i.dbId===inventoryId);
  if(idx===-1||items[idx].quantity<1)fail(404,'BAG_ITEM_NOT_FOUND','Strumento esaurito o non presente.');
  const reserved=await db.prepare('SELECT quantity FROM reservations WHERE campaign=? AND trainer=? AND inventory=?')
    .bind(campaign,trainerId,inventoryId).first<number>('quantity');
  const equipped=items[idx].equippedTo??[];
  if(equippedPokemon){
    const assignment=equipped.findIndex(e=>e.pokemonId===equippedPokemon);
    if(assignment<0)fail(409,'BATTLE_HELD_CHANGED');
    equipped.splice(assignment,1);
  }
  if((reserved??0)>0||(!equippedPokemon&&equipped.length))
    fail(409,'BATTLE_ITEM_UNAVAILABLE','Strumento riservato o equipaggiato.');
  tx.consumed.push({trainer:trainerId,inventory:inventoryId});
  const item=items[idx];
  if(maxUses&&maxUses>1){
    const currentUsed=item.units?.[0]?.usedCount??(Number.isInteger(item.usedCount)&&item.usedCount!>0?item.usedCount!:0);
    if(currentUsed>=maxUses)fail(409,'BAG_ITEM_EXHAUSTED','Dosi dello strumento esaurite.');
    const nextUsed=currentUsed+1;
    if(item.units?.length){
      if(nextUsed>=maxUses)item.units.shift();
      else item.units[0].usedCount=nextUsed;
    }
    if(nextUsed>=maxUses){
      if(item.quantity===1)items.splice(idx,1);
      else items[idx]={
        ...item,
        quantity:item.quantity-1,
        usedCount:0,
        ...(item.availableQuantity!==undefined&&!equippedPokemon?{availableQuantity:Math.max(0,item.availableQuantity-1)}:{})
      };
    }else{
      items[idx]={...item,usedCount:nextUsed};
    }
    return {...item,usedCount:nextUsed};
  }
  const consumed={...item};
  if(item.units?.length)item.units.shift();
  if(item.quantity===1)items.splice(idx,1);
  else{
    items[idx]={
      ...item,
      quantity:item.quantity-1,
      ...(item.availableQuantity!==undefined&&!equippedPokemon?{availableQuantity:Math.max(0,item.availableQuantity-1)}:{})
    };
  }
  return consumed;
}

function danceCards(state:BattleState){
  return Object.fromEntries(Object.values(state.participants).filter(p=>p.pokemonId).map(p=>[
    String(p.pokemonId),{...p,dbId:p.pokemonId,hpCurrent:p.hpCurrent??0}
  ]));
}

async function offerDance(db:D1Database,campaign:string,state:BattleState,pending:PendingAction){
  const copy=pending.danceCopy;
  if(!copy||!pending.roll)return;
  const dancers=Object.values(state.participants).filter(p=>p.active&&p.pokemonId&&p.key!==pending.key&&hasAbility(p,'dancer','sincrodanza'));
  if(!dancers.length)return;
  const rules=JSON.parse(await checkedEffectRecord(db,copy));
  await refreshTargetHp(db,campaign,state,()=>true);
  const cards=danceCards(state);
  const rosterAbilities:Record<string,string[]>={};
  for(const p of dancers){
    if(!p.hpCurrent||!p.pokemonId)continue;
    const values=await actorValues(db,campaign,p);
    if(!values)continue;
    rosterAbilities[p.key]=p.abilities??[];
    Object.assign(cards[p.pokemonId],{derived:values.derived});
  }
  const plan=planOfferDance({state,pending:{key:pending.key,move:copy.move,roll:pending.roll},rules,
    rosterAbilities,cardsByPokemonId:cards,visible:()=>true});
  for(const [key,patch] of Object.entries(plan.combatEffectPatches)){
    Object.assign(ensureCombatEffect(state,key),patch,{danceVersion:copy.version});
  }
}

async function actorValues(db:D1Database,campaign:string,p:BattleParticipant){
  if(!p.pokemonId)return;
  const tx=mutationStates.get(db)!;
  const wild=tx.wild.get(p.pokemonId);
  if(wild)return battlePokemonValues(JSON.parse(wild.profile));
  if(!p.trainerId)return;
  const owner=tx.rosters.get(p.trainerId)??await loadRoster(db,campaign,p.trainerId);
  if(!owner)return;
  tx.rosters.set(p.trainerId,owner);
  const mon=owner.state.pokemon.find(m=>m.values.dbId===p.pokemonId);
  if(!mon)return;
  const profiles=await battleProfiles(db,campaign,[p.pokemonId]);
  return battlePokemonValues(mon.values,profiles.get(p.pokemonId));
}

async function chooseDance(db:D1Database,campaign:string,state:BattleState,p:BattleParticipant,choice:unknown){
  const fx=state.combatEffects[p.key],dance=fx?.dance;
  if(!dance||fx.danceRound!==state.round||typeof choice!=='string'||!Object.hasOwn(dance.options,choice))
    fail(409,'INVALID_DANCE_CHOICE');
  if(choice==='skip'){delete fx.dance;delete fx.danceVersion;return;}
  if(!p.pokemonId||!hasAbility(p,'dancer','sincrodanza')||!fx.danceVersion)fail(409,'ABILITY_CHOICE_UNAVAILABLE');
  const move=dance.move as BattleMove;
  if(!move.moveId)fail(409,'BATTLE_MOVE_CHANGED');
  const profile={id:move.moveId,version:fx.danceVersion};
  const rules=JSON.parse(await checkedEffectRecord(db,profile));
  await refreshTargetHp(db,campaign,state,()=>true);
  const values=await actorValues(db,campaign,p);
  if(!values||!p.hpCurrent)fail(409,'BATTLE_PARTICIPANT_STALE');
  const id=crypto.randomUUID().slice(0,12);
  const cards=danceCards(state);
  const mode=targetMode(rules.target,rules.slug);
  const valid=targetCandidates(state,p,mode,()=>true);
  const result=planApplyDance({state,participant:p,pokemon:{...cards[p.pokemonId],derived:values.derived},
    rules,choice,cardsByPokemonId:cards,pendingId:id,randomTarget:choice==='random'?drawTarget(dance.targets):undefined,
    canBeRedirectedTo:Object.fromEntries(Object.keys(state.participants).map(k=>[k,valid.includes(k)]))});
  if(result.status!=='queued')fail(409,'DANCE_NOT_AVAILABLE',result.status==='error'?result.reason:'Scelta del bersaglio necessaria.');
  const copy=result.pendingAction;
  if(!copy.targets.length||copy.targets.some(k=>!valid.includes(k)))fail(409,'TARGET_NOT_AVAILABLE');
  const {groups,mechanic,closeoutHit,drain}=battleCatalogueMetadata(rules);
  const effective=equippedMove<BattleMove>(p,{...copy.move,type:result.effectiveMove.type??move.type});
  const damage=computeDamageBase({state:{damageMode:state.combatRules.damageMode,effects:state.effects},
    move:effective,rules:{power:effective.power},attacker:liveTraits(state,p,values)});
  state.pending[id]={...copy,id,trainerId:p.trainerId??0,note:'',move:effective,actionKey:p.key,actionCost:0,
    countsAction:false,accuracyLocked:true,createdAt:new Date().toISOString(),mechanic,
    damageBase:damage.base===null?undefined:damage.base-(damage.lucky?.included??0),lucky:damage.lucky??undefined,
    effectProfile:groups||closeoutHit||drain||applyHeldAddedGroups([],heldCarrier(p),effective).length?{...profile,closeoutHit,drain}:undefined,
    danceCopy:{...profile,move}};
  delete fx.dance;
  delete fx.danceVersion;
  return id;
}

function rememberItem(state:BattleState,user:BattleParticipant,target:BattleParticipant,name:string,outcome:string,extra:Record<string,unknown>){
  const event=createItemHistoryEvent(state,user,target,name,outcome,1,extra);
  (state.itemHistory??=[]).push(event);
}
function fieldBlocksGear(state:BattleState){
  return Object.values(state.effects).some(e=>
    e.kind==='magic-room'||e.presetId==='magic-room'||e.kind==='itemRestriction');
}

function gearBlocked(state:BattleState,p:BattleParticipant){
  return isHeldBlockedByAbility(p.abilities)||fieldBlocksGear(state);
}

async function triggerBattleBerries(db:D1Database,campaign:string,state:BattleState,events:Record<string,unknown>[]){
  for(const p of Object.values(state.participants)){
    const name=p.heldItem,rule=canonicalBerryRule(name);
    if(!name||!rule||!p.active||!p.trainerId||!p.pokemonId||state.heldUsed[p.key]||gearBlocked(state,p)||
       Object.values(state.pending).some(q=>q.key===p.key&&q.kind==='held'))continue;
    const fx=state.combatEffects[p.key];
    const ripen=isRipenHealingBerry(rule,p.abilities);
    const healing=(ripen?fx?.ripenHealing:rule.hp)??0;
    if(healing<(rule.hp??0))continue;
    const eligible=()=>planAutoBerry({state,member:p,card:{...advancedCard(state,p),heldItemName:name},
      conditionPhase:!rule.hp,berryBlocked:isBerryBlockedByOpponent(state.participants,p)}).trigger;
    if(!eligible())continue;
    const card=await actorValues(db,campaign,heldOwner(state,p));
    if(!card?.heldInventoryId||card.heldItemName!==name)continue;
    await refreshActionVitals(db,campaign,state,p);
    if(!eligible()||(rule.hp&&!await allowedHealAmount(db,campaign,p,state,healing)))continue;
    await consumeEquippedHeld(db,campaign,state,p,true,card.heldInventoryId);
    const result=await applyBattleBerry(db,campaign,state,p,name,rule,healing);
    state.heldUsed[p.key]=true;
    if(ripen)delete fx.ripenHealing;
    const effects=result.removedConditions.map(k=>'Rimosso stato '+BATTLE_CONDITIONS[k].label);
    if(result.delta)effects.push('+'+result.delta+' PS');
    events.push({kind:'held',key:p.key,label:p.publicName+' · '+name+' · '+effects.join(', ')});
  }
}

async function teaPreview(db:D1Database,campaign:string,state:BattleState,p:PendingAction,target:BattleParticipant){
  const trainer=target.trainerId;
  let items:BagItem[]=[];
  if(trainer&&!p.effectProfile?.teaOwners?.[trainer]){
    const staged=mutationStates.get(db)?.bags.get(trainer);
    items=staged?.items??JSON.parse(await db.prepare('SELECT items FROM bags WHERE campaign=? AND trainer=?')
      .bind(campaign,trainer).first<string>('items')??'[]');
  }
  const rows=items.filter(i=>['BORSA','TASCA'].includes(i.section??'')&&isBerryItem({heldItemName:i.name}))
    .map(i=>({id:i.dbId,trainerId:trainer!,itemName:i.name!,quantity:i.quantity}));
  const held=target.heldItem&&isBerryItem({heldItemName:target.heldItem})&&!isItemMoveProtected({card:target,item:{heldItemName:target.heldItem}});
  const preview=buildTeaPreview(held?{[target.key]:{heldItemName:target.heldItem!,owner:heldOwner(state,target).key}}:{},rows,
    Object.fromEntries(items.map(i=>[i.dbId,i.equippedTo?.length??0])));
  return {preview,token:await hash(JSON.stringify([campaign,p.id,target.key,serializeTeaPreview(preview)]))};
}

async function discardTeaBerries(db:D1Database,campaign:string,state:BattleState,p:PendingAction,source:BattleParticipant,
  target:BattleParticipant,body:Body){
  if(!target.pokemonId||!target.hpCurrent||!p.effectProfile||!body.teaToken)return;
  const {preview,token}=await teaPreview(db,campaign,state,p,target);
  const plan=planTeaUse({state:{...state,fieldHasItemRestriction:fieldBlocksGear(state)},actionId:p.id,source,victim:target,
    preview,expectedToken:token,providedToken:cleanText(body.teaToken),quantities:body.teaQuantities??{}});
  if(!plan.ok)fail(409,'TEA_PREVIEW_STALE',plan.reason);
  if(plan.markOwner)(p.effectProfile.teaOwners??={})[plan.markOwner]=true;
  if(plan.discardedHeld.length)await consumeEquippedHeld(db,campaign,state,target,false,undefined,target,true);
  for(const {row,quantity} of plan.discardedBag){
    const bag=await recoveryBag(db,campaign,row.trainerId);
    const item=bag.items.find(i=>i.dbId===row.id);
    if(!item||quantity>item.quantity-(item.equippedTo?.length??0)||quantity>(item.availableQuantity??item.quantity))
      fail(409,'BATTLE_ITEM_UNAVAILABLE');
    mutationStates.get(db)!.consumed.push({trainer:row.trainerId,inventory:item.dbId});
    item.quantity-=quantity;
    if(item.availableQuantity!==undefined)item.availableQuantity-=quantity;
    item.units?.splice(0,quantity);
    if(!item.quantity)bag.items.splice(bag.items.indexOf(item),1);
    rememberItem(state,source,target,row.itemName,'discarded',{quantity});
  }
  return 'Ora del Tè · Bacche confermate rimosse senza effetti alimentari';
}

async function recycleItem(db:D1Database,campaign:string,state:BattleState,source:BattleParticipant,body:Body){
  const id=body.recycleEvent;
  if(!id||!source.pokemonId)return;
  const options=recycleOptions({...state,fieldHasItemRestriction:fieldBlocksGear(state)},source);
  const event=state.itemHistory?.find(e=>String(e.id)===id);
  const key=body.recycleTarget??source.key;
  const target=typeof key==='string'&&Object.hasOwn(state.participants,key)?state.participants[key]:undefined;
  if(typeof id!=='string'||!Object.hasOwn(options,id)||!event||event.recycled&&body.repeatRecycle!==true||
    !target?.active||!target.pokemonId||target.team!==source.team)fail(409,'RECYCLE_UNAVAILABLE','Episodio o destinatario di Riciclo non disponibile.');
  await refreshActionVitals(db,campaign,state,target);
  if(!target.hpCurrent)fail(409,'TARGET_FAINTED');
  if(event.berryRule){
    const rule=canonicalBerryRule(event.name);
    if(!rule||gearBlocked(state,target)||isBerryBlockedByOpponent(state.participants,target))fail(409,'BERRY_BLOCKED');
    const fx=ensureCombatEffect(state,target.key);
    const ripen=isRipenHealingBerry(rule,target.abilities);
    if(ripen&&(fx.ripenHealing??0)<(rule.hp??0))fail(409,'BERRY_RIPEN_REQUIRES_MASTER');
    await applyBattleBerry(db,campaign,state,target,event.name,rule,(ripen?fx.ripenHealing:rule.hp)??0);
    if(ripen)delete fx.ripenHealing;
  }else if(event.potionUnits){
    await closeoutHeal(db,campaign,state,target,event.potionUnits);
  }else{
    const fx=event.useProfile as PendingAction['itemPayload'];
    if(!fx||fx.revive)fail(409,'RECYCLE_UNAVAILABLE');
    await applyParticipantHpDelta(db,campaign,state,target,await allowedHealAmount(db,campaign,target,state,fx.hpDelta??0),fx.willDelta??0);
    if(fx.cureCondition==='all')state.conditions[target.key]={};
    else if(fx.cureCondition)delete state.conditions[target.key]?.[fx.cureCondition];
  }
  event.recycled=true;
  const uses=state.recycleUses??={};
  uses[source.pokemonId]=(uses[source.pokemonId]??0)+1;
  rememberItem(state,source,target,event.name,'reused',{originalEvent:id});
  return 'Riciclo · '+event.name;
}

async function applyBattleBerry(db:D1Database,campaign:string,state:BattleState,p:BattleParticipant,
  name:string,rule:NonNullable<ReturnType<typeof canonicalBerryRule>>,healing:number,repeat=false){
  await refreshActionVitals(db,campaign,state,p);
  if(!p.hpCurrent)fail(409,'BERRY_TARGET_FAINTED');
  const before=p.hpCurrent;
  const fx=ensureCombatEffect(state,p.key);
  const input={state:{combatEffects:{[p.key]:fx},healing:state.healing},participant:p,pokemon:advancedCard(state,p),name,rule,healing};
  const plan=repeat?planApplyBerry(input):planEatBerry({...input,originalHealing:rule.hp??0});
  if('nextCombatEffects' in plan)fx.cudChew=plan.nextCombatEffects[p.key]?.cudChew;
  for(const kind of plan.removedConditions)delete state.conditions[p.key]?.[kind];
  // Only the actual D1 change counts towards the round healing limit.
  const delta=await closeoutHeal(db,campaign,state,p,'hpDelta' in plan?plan.hpDelta:plan.healing);
  return {before,after:p.hpCurrent,delta,removedConditions:plan.removedConditions};
}

async function consumeEquippedHeld(db:D1Database,campaign:string,state:BattleState,p:BattleParticipant,berry=false,expectedInventory?:number,consumer=p,discard=false){
  const owner=heldOwner(state,p);
  if(!owner.trainerId||!owner.pokemonId)fail(501,'BATTLE_HELD_INVENTORY_NOT_MIGRATED');
  const tx=mutationStates.get(db)!;
  const loaded=tx.rosters.get(owner.trainerId)??await loadRoster(db,campaign,owner.trainerId);
  if(!loaded)fail(409,'BATTLE_HELD_CHANGED');
  tx.rosters.set(owner.trainerId,loaded);
  const mon=loaded.state.pokemon.find(m=>m.values.dbId===owner.pokemonId);
  const profiles=await battleProfiles(db,campaign,[owner.pokemonId]);
  const metadata=mon?battlePokemonValues(mon.values,profiles.get(owner.pokemonId)):undefined;
  const inventory=metadata?.heldInventoryId;
  if(!mon||!inventory||(berry&&inventory!==expectedInventory)||metadata?.heldItemName!==p.heldItem)fail(409,'BATTLE_HELD_CHANGED');
  const consumed=await consumeBagItem(db,campaign,owner.trainerId,inventory,undefined,owner.pokemonId);
  if(consumed.name!==p.heldItem)fail(409,'BATTLE_HELD_CHANGED');
  const item=heldItemFromCard({heldItemId:metadata.heldItemId,heldInventoryId:inventory,heldItemName:metadata.heldItemName,
    trainerId:owner.trainerId,dbId:owner.pokemonId});
  if(discard)rememberItem(state,consumer,consumer,consumed.name!,'discarded',{});
  else rememberItem(state,consumer,consumer,consumed.name!,berry?'eaten':'spent',berry?{berryRule:canonicalBerryRule(consumed.name)}:{item});
  if(berry&&hasAbility(p,'harvest','coglibacche')&&consumed.itemId&&consumed.name){
    const snapshot:ComponentSnapshot={...consumed as ComponentSnapshot,itemId:consumed.itemId,name:consumed.name,
      section:consumed.section||'BORSA',isStackable:(consumed as ComponentSnapshot).isStackable??true};
    (state.harvest??=[]).push({trainer:owner.trainerId,inventory,holder:owner.pokemonId,item:snapshot,equipment:metadata.heldEquipment});
  }
  mon.values.heldInventoryId=null;
  mon.values.heldItemId=null;
  mon.values.heldItemName=null;
  mon.values.heldEquipment=null;
  if(state.heldSources)state.heldSources[p.key]=null;
  delete p.heldItem;
}

async function peekBagItem(db:D1Database,campaign:string,trainerId:number,inventoryId:number):Promise<BagItem>{
  const bagRow=await db.prepare('SELECT items FROM bags WHERE campaign=? AND trainer=?')
    .bind(campaign,trainerId).first<{items:string}>();
  if(!bagRow)fail(404,'BAG_ITEM_NOT_FOUND','Strumento non disponibile nella Borsa.');
  const items=JSON.parse(bagRow.items??'[]') as BagItem[];
  const item=items.find(i=>i.dbId===inventoryId);
  if(!item||item.quantity<1)fail(404,'BAG_ITEM_NOT_FOUND','Strumento esaurito o non presente.');
  return item;
}

function conditionWeather(state:BattleState,target:BattleParticipant){
  const active=Object.values(state.participants).filter(p=>p.active&&(p.hpCurrent??0)>0);
  const weather=activeWeather(state);
  if(heldBonus(heldCarrier(target),'ignoreWeatherEffects')&&['sole-cocente','pioggia','grandine'].includes(weather??''))return null;
  return active.some(p=>p.abilities?.some(a=>['air-lock','riparo'].includes(a)))||
    target.abilities?.some(a=>['cloud-nine','antimeteo'].includes(a))?null:weather;
}
function weatherDamageBlocked(p:BattleParticipant,weather:string|null){
  const abilities=p.abilities??[];
  if(abilities.some(a=>['overcoat','copricapo','magic-guard','magicscudo','wonder-guard','magidifesa'].includes(a)))return true;
  if(weather==='tempesta-di-sabbia'&&abilities.some(a=>['sand-rush','remasabbia','sand-force','silicoforza','sand-veil','sabbiavelo'].includes(a)))return true;
  return ['bufera','grandine'].includes(weather??'')&&abilities.some(a=>['slush-rush','spalaneve','ice-body','corpogelo','snow-cloak','mantelneve'].includes(a));
}

function groundedInBattle(state:BattleState,p:BattleParticipant){
  const fx=p.pokemonId?state.closeout?.[p.pokemonId]:undefined;
  return !isGroundImmune({...heldCarrier(p),types:p.types,abilities:p.abilities,battleGravity:!!state.effects.gravity,
    battleGroundVulnerable:!!fx?.grounded,battleAirborne:!!fx?.airborne||(fx?.airborneUntil??0)>=state.round});
}

function newBattleConditionBlocked(state:BattleState,target:BattleParticipant,kind:string){
  if(kind==='sleep'&&state.uproarRound===state.round)return true;
  if(Object.values(state.effects).some(e=>e.presetId==='safeguard'&&e.team===target.team))return true;
  const weather=conditionWeather(state,target);
  if((target.hpCurrent??0)<=0||battleConditionImmune(target,kind,weather)||conditionBlockedByField(kind,weather,activeTerrain(state)))return true;
  return kind==='sleep'&&Object.values(state.participants).some(p=>p.active&&(p.hpCurrent??0)>0&&p.team===target.team&&
    p.abilities?.some(a=>['sweet-veil','dolcevelo'].includes(a)));
}

async function addConditionWithEscalation(
  db:D1Database,campaign:string,state:BattleState,
  targetKey:string,
  rawCond:string,
  origin:string
):Promise<{applied:string;label:string}|null>{
  const cid=statusKeyFromLabel(rawCond);
  if(!cid||!Object.hasOwn(BATTLE_CONDITIONS,cid))return null;
  const target=state.participants[targetKey];
  if(!target||newBattleConditionBlocked(state,target,cid))return null;
  state.conditions[targetKey]??={};
  const existing=Object.keys(state.conditions[targetKey]);
  const esc=escalateCondition(existing,cid);
  const fresh=!existing.includes(esc.final);
  const poisonHealRounds=Math.max(state.conditions[targetKey].poison?.poisonHealRounds??0,state.conditions[targetKey].toxic?.poisonHealRounds??0);
  for(const rem of esc.remove)delete state.conditions[targetKey][rem];
  const weather=conditionWeather(state,target);
  if(fresh)state.conditions[targetKey][esc.final]={
    id:esc.final,origin,appliedRound:state.round,elapsed:0,...(['poison','toxic'].includes(esc.final)?{poisonHealRounds}:{}),successes:0,
    iceHp:esc.final==='freeze'?(weather==='neve'?7:5):null,expiresRound:null
  };
  if(fresh&&esc.final==='flinch'){
    const fx=ensureCombatEffect(state,targetKey);
    fx.flinchRound=state.round;
    if(hasAbility(target,'steadfast','cuordeciso'))fx.steadfast=true;
  }
  if(fresh&&!battleStatusDamageSuppressed(target,esc.final)&&BATTLE_CONDITIONS[esc.final].damage>0)
    await applyParticipantHpDelta(db,campaign,state,target,-BATTLE_CONDITIONS[esc.final].damage);
  return {applied:esc.final,label:BATTLE_CONDITIONS[esc.final].label};
}

function hasAbility(p:BattleParticipant,...names:string[]){
  return p.abilities?.some(a=>names.includes(a))??false;
}
function hasTeamAbility(state:BattleState,p:BattleParticipant,...names:string[]){
  return Object.values(state.participants).some(t=>t.active&&t.team===p.team&&(t.hpCurrent??0)>0&&hasAbility(t,...names));
}

function liveTraits(state:BattleState,p:BattleParticipant,values:RosterPokemon['values'],withoutGear=false){
  const fx=state.combatEffects[p.key],traits=withoutGear?fx?.traits:equippedTraits(p,fx?.traits);
  const initiative=withoutGear?0:heldBonus(heldCarrier(p),'initiative');
  const form=p.pokemonId?state.battleForms[p.pokemonId]:undefined;
  if(form?.mega?.card)values={...values,...form.mega.card,hpCurrent:p.hpCurrent!,willCurrent:p.willCurrent!};
  if(p.stanceHp?.ice)values={...values,hpCurrent:p.hpCurrent!,hpMax:p.hpMax!};
  if(form?.offsets){
    const stats={...values.stats},derived={...values.derived};
    for(const key of ['str','dex','vit','spe','ins'])if(typeof stats[key]==='number')stats[key]+=form.offsets[key];
    for(const [key,attr] of Object.entries({defense:'defense',specialDefense:'specialDefense',evasion:'dex',initiative:'dex',physicalClash:'str',specialClash:'spe'}))
      if(typeof derived[key]==='number')derived[key]+=form.offsets[attr];
    if(form.rank){
      values={...values,rank:form.rank};
      if(form.rankBonus)for(const key of ['evasion','physicalClash','specialClash','initiative'])
        if(typeof derived[key]==='number')derived[key]+=key==='initiative'?form.rankBonus:2;
    }
    derived.maxHp=p.hpMax??values.hpMax;
    values={...values,stats,derived,hpCurrent:p.hpCurrent??values.hpCurrent,hpMax:derived.maxHp,
      def:derived.defense??values.def,spd:derived.specialDefense??values.spd};
  }
  if(p.pokemonId&&state.closeout?.[p.pokemonId]?.statOffsets){
    values=applyCloseoutStats(state,{...values,derived:{defense:values.def??p.defense??1,
      specialDefense:values.spd??p.specialDefense??1,...values.derived}});
    values.def=values.derived?.defense;
    values.spd=values.derived?.specialDefense;
  }
  const copy=p.pokemonId?state.transformations?.[p.pokemonId]:undefined;
  if(copy){
    const derived={...values.derived};
    for(const [key,attr] of Object.entries({evasion:'dex',initiative:'dex',physicalClash:'str',specialClash:'spe'})){
      if(derived[key]!==undefined&&copy.stats[attr]!==undefined)derived[key]+=copy.stats[attr]-(values.stats?.[attr]??copy.stats[attr]);
    }
    values={...values,...copy,derived,types:p.types};
  }
  const tailwind=Object.values(state.effects).some(e=>e.team===p.team&&e.fieldRule?.effect==='sideStat'&&e.fieldRule.stat==='dex');
  if(!tailwind&&!traits&&!fx?.steadfast&&!fx?.speedBoost&&!fx?.abilityStats&&!fx?.defiant&&!fx?.competitive&&!initiative)return values;
  const stats={...values.stats},derived={...values.derived},socialStats={...values.socialStats};
  for(const key of ['tough','cool','beauty','cute','clever']){
    if(typeof socialStats[key]==='number')socialStats[key]=liveValue(socialStats[key],traitDelta(traits,key));
  }
  for(const name of ['str','dex','vit','ins','spe','defense','specialDefense']){
    const abilityDelta=gasSuppressed.has(p)?0:
      Object.values(fx?.abilityStats??{}).reduce((sum,stat)=>sum+(stat[name]??0),0)+
      (name==='dex'?(fx?.steadfast?1:0)+(fx?.speedBoost??0):0)+
      (name==='str'&&fx?.defiant||name==='spe'&&fx?.competitive?2:0);
    const delta=traitDelta(traits,name)+abilityDelta+(tailwind&&name==='dex'?2:0);
    const record=name.endsWith('Defense')||name==='defense'?derived:stats;
    if(!delta||typeof record[name]!=='number')continue;
    const before=record[name];
    record[name]=liveValue(before,delta);
    const linked=name==='dex'?['evasion','initiative']:name==='str'?['physicalClash']:name==='spe'?['specialClash']:[];
    for(const key of linked)if(typeof derived[key]==='number')derived[key]+=record[name]-before;
  }
  if(typeof derived.initiative==='number')derived.initiative+=initiative;
  return {...values,stats,derived,...(values.socialStats?{socialStats}:{})};
}

function profileConditionBlocked(state:BattleState,source:BattleParticipant,target:BattleParticipant,kind:string,properties:string){
  const enemy=source.team!==target.team;
  if(!target.isPokemon||newBattleConditionBlocked(state,target,kind))return true;
  if(kind==='flinch'&&state.combatEffects[target.key]?.flinchRound===state.round)return true;
  if(/polvere/i.test(properties)&&battleTypeList(target.types).includes('grass'))return true;
  if(['poison','toxic'].includes(kind)&&hasTeamAbility(state,target,'pastel-veil','pastelvelo'))return true;
  return enemy&&BATTLE_CONDITIONS[kind].category!=='volatile'&&hasTeamAbility(state,target,'flower-veil','fiorvelo');
}

function profileTrait(state:BattleState,source:BattleParticipant,recipient:BattleParticipant,stat:string,amount:number,self:boolean,stack?:string){
  if(amount>0&&recipient.pokemonId&&state.batonLocks?.[recipient.pokemonId]&&['str','dex','vit','ins','spe'].includes(stat))return 0;
  const hostile=source.team!==recipient.team;
  const bypass=hostile&&hasAbility(source,'mold-breaker','rompiforma','teravolt','turboblaze','piroturbina');
  if(!self&&amount<0&&Object.values(state.effects).some(e=>e.fieldRule?.effect==='preventStatReduction'&&e.protectedKey===recipient.key))return 0;
  if(!self&&amount<0&&heldBonus(heldCarrier(recipient),'preventExternalStatReduction'))return 0;
  if(hostile&&amount<0){
    if(hasTeamAbility(state,recipient,'flower-veil','fiorvelo'))return 0;
    if(!bypass&&hasAbility(recipient,'guard-dog','cane-da-guardia')&&stat==='str')amount=2;
  }
  const fx=ensureCombatEffect(state,recipient.key);
  fx.traits??={};
  const applied=applyTrait(fx.traits,stat,amount,!self,bypass?[]:recipient.abilities??[],stack);
  if(applied<0&&recipient.pokemonId)((state.closeout??={})[recipient.pokemonId]??={}).loweredRound=state.round;
  if(applied<0&&['str','dex','vit','spe','ins'].includes(stat)&&!bypass){
    if(hasAbility(recipient,'defiant','agonismo'))fx.defiant=true;
    if(hostile&&hasAbility(recipient,'competitive','tenacia'))fx.competitive=true;
  }
  return applied;
}

function closeoutAccuracy(state:BattleState,actor:BattleParticipant,targets:string[],roll:BattleRoll,evade=false){
  const entry=actor.pokemonId&&state.closeout?.[actor.pokemonId];
  if(!entry)return;
  const targetId=targets.length===1?state.participants[targets[0]]?.pokemonId:null;
  if(targetId&&entry.mindReader?.[targetId]){
    roll.automatic+=2;
    delete entry.mindReader[targetId];
  }
  if(!evade&&entry.lockOn){
    roll.automatic+=2;
    delete entry.lockOn;
  }
}

function applyVenomDrench(state:BattleState,recipient:BattleParticipant){
  const entry=recipient.pokemonId&&state.closeout?.[recipient.pokemonId];
  if(!entry||!entry.venomDrench)return [];
  const plan=planCloseoutVenomDrench(state,{...recipient,pokemonId:recipient.pokemonId!},
    {statusCondition:Object.keys(state.conditions[recipient.key]??{}).join(',')});
  if(!plan.clear)return [];
  delete entry.venomDrench;
  const source=plan.sourceKey&&state.participants[plan.sourceKey];
  if(!source)return [];
  return plan.effects.flatMap(effect=>effect.kind==='statMove'?[{trait:effect.label,
    amount:profileTrait(state,source,recipient,effect.stat,effect.delta,false)}]:[]);
}

async function closeoutHeal(db:D1Database,campaign:string,state:BattleState,p:BattleParticipant,amount:number){
  if((p.hpCurrent??0)<=0)return 0;
  const healing=state.healing??={};
  const room=Math.max(0,3-(healing[p.key]??0));
  const allowed=await allowedHealAmount(db,campaign,p,state,Math.min(amount,room));
  if(!allowed)return 0;
  const applied=await applyParticipantHpDelta(db,campaign,state,p,allowed);
  healing[p.key]=(healing[p.key]??0)+applied.delta;
  return applied.delta;
}

async function updateFury(db:D1Database,campaign:string,state:BattleState,member:BattleParticipant,
  events:Record<string,unknown>[],pending?:PendingAction){
  const id=member.pokemonId;
  if(!id||pending?.counted)return;
  const entry=state.closeout?.[id];
  const move=pending?.move;
  const chain=entry?.furyAttemptMove??entry?.fury;
  const clash=!!pending&&isClash(pending.kind);
  const usesFury=move?.furiousChain&&move.slug&&(pending?.kind==='move'||clash);
  if(!chain&&!usesFury)return;
  const interrupt=chain&&(!pending||['pass','evade'].includes(pending.kind)||
    (pending.kind==='move'||clash||actionCost(pending)>0)&&move?.slug!==chain);
  if(!interrupt&&!usesFury)return;
  await refreshActionVitals(db,campaign,state,member);
  const input={member,card:member,confusionBlockedOverride:newBattleConditionBlocked(state,member,'confusion')};
  const snapshot=()=>({round:state.round,closeout:{[id]:state.closeout?.[id]??{}}});
  if(interrupt){
    const end=planEndFury({...input,state:snapshot()});
    (state.closeout??={})[id]=end.nextCloseout[id];
    if(end.confusionEdit)await addConditionWithEscalation(db,campaign,state,member.key,'confusion','Furia');
    if(end.ended)events.push({kind:'condition',label:'Fine Furia',key:member.key,public:false});
  }
  if(usesFury){
    if(state.closeout?.[id]?.furyEnded?.[move.slug!]===state.round)fail(409,'FURY_ENDED');
    const use=planFuryUse({...input,state:snapshot(),rules:{slug:move.slug},clash,accuracyPassed:!!pending?.roll?.passed});
    if(use.ignored)return;
    (state.closeout??={})[id]=use.nextCloseout[id];
    if(use.endedResult?.confusionEdit)await addConditionWithEscalation(db,campaign,state,member.key,'confusion','Furia');
    events.push({kind:'move',label:use.endedResult?'Fine Furia':'Furia · '+use.furyAttempts+'/3',key:member.key,public:false});
  }
}

async function resolveGrudge(db:D1Database,campaign:string,state:BattleState,events:Record<string,unknown>[]){
  const cardsByKey:Record<string,{hpCurrent:number;loyalty:number}>={};
  for(const p of Object.values(state.participants)){
    if(!p.active||!p.pokemonId||!p.hpCurrent||!state.closeout?.[p.pokemonId]?.grudgeDifficulty)continue;
    const values=await actorValues(db,campaign,p);
    if(!values)fail(409,'BATTLE_PARTICIPANT_STALE');
    cardsByKey[p.key]={hpCurrent:p.hpCurrent,loyalty:values.loyalty??0};
  }
  if(!Object.keys(cardsByKey).length)return;
  const input={state:{round:state.round,participants:state.participants,closeout:state.closeout},cardsByKey};
  const rollResults=Object.fromEntries(planGrudgeRound(input).pendingRolls.map(req=>
    [req.participantKey,rollBattlePool({...req,mode:'digital'})]));
  for(const result of planGrudgeRound({...input,rollResults}).results){
    const entry=state.closeout![result.pokemonId];
    if(result.difficultyAfter!==null)entry.grudgeDifficulty=result.difficultyAfter;
    else delete entry.grudgeDifficulty;
    const applied=result.sacrifice?await applyParticipantHpDelta(db,campaign,state,state.participants[result.key],result.sacrifice.delta):undefined;
    events.push({kind:'tick',label:'Rancore · Lealtà',key:result.key,roll:result.roll,applied,public:false});
  }
}

async function resolveDelayedDamage(db:D1Database,campaign:string,state:BattleState,events:Record<string,unknown>[]){
  if(!state.closeoutDelayed?.length)return;
  const plan=planCloseoutStartRound({round:state.round,participants:state.participants,
    closeoutDelayed:state.closeoutDelayed,cardsByKey:state.participants});
  state.closeoutDelayed=plan.nextCloseoutDelayed;
  for(const result of plan.outcomes){
    const applied=result.applied&&result.targetKey?
      await applyParticipantHpDelta(db,campaign,state,state.participants[result.targetKey],result.applied.delta):null;
    events.push({kind:'tick',key:result.targetKey??result.originalTargetKey,public:false,
      label:result.name+(applied?' · '+applied.delta+' PS':' · nessun danno'),applied,replacedTarget:result.replacedTarget});
  }
}

async function finishCloseoutRound(db:D1Database,campaign:string,state:BattleState,events:Record<string,unknown>[]){
  const dew=planCloseoutLifeDewRound({round:state.round,participants:state.participants,
    closeout:Object.fromEntries(Object.entries(state.closeout??{}).map(([id,e])=>[id,{lifeDew:e.lifeDew}]))});
  const heals=new Map(dew.healTargets.map(t=>[t.key,t.amount]));
  for(const p of Object.values(state.participants)){
    const entry=p.pokemonId&&state.closeout?.[p.pokemonId];
    if(!entry)continue;
    if(!p.active)delete entry.perishAt;
    if(entry.perishAt===state.round+1){
      const applied=await applyParticipantHpDelta(db,campaign,state,p,-(p.hpCurrent??0));
      events.push({kind:'tick',label:p.publicName+' · Ultimocanto',key:p.key,applied});
      delete entry.perishAt;
    }
    if(entry.venomDrench){
      const effects=applyVenomDrench(state,p);
      if(effects.length)events.push({kind:'tick',label:p.publicName+' · Velenotrappola',key:p.key,effects});
      delete entry.venomDrench;
    }
    if(entry.lifeDew!==undefined){
      if(heals.has(p.key)){
        const healed=await closeoutHeal(db,campaign,state,p,1);
        events.push({kind:'tick',label:p.publicName+' · Goccia Vitale +'+healed+' PS',key:p.key});
      }
      if(dew.nextCloseout[p.pokemonId!]?.lifeDew===undefined)delete entry.lifeDew;
    }
  }
}

async function applyCloseoutHit(db:D1Database,campaign:string,state:BattleState,p:PendingAction,
  source:BattleParticipant,target:BattleParticipant,mode:CloseoutHitMode,journal:AddedJournal){
  if(!source.pokemonId||!target.pokemonId)return;
  const member=(mon:BattleParticipant):CloseoutHitMember=>({key:mon.key,team:mon.team,pokemonId:mon.pokemonId!,active:mon.active});
  const card=(mon:BattleParticipant)=>({hpCurrent:mon.hpCurrent??0,hpMax:mon.hpMax??0,willCurrent:mon.willCurrent,
    types:mon.types,statusCondition:Object.keys(state.conditions[mon.key]??{}).join(',')});
  const participants=mode==='lifeDew'||mode==='uproar'?Object.fromEntries(Object.values(state.participants)
    .filter(mon=>mon.pokemonId).map(mon=>[mon.key,member(mon)])):undefined;
  const traits=equippedTraits(target,state.combatEffects[target.key]?.traits);
  const raised=['str','dex','spe','vit','ins'].filter(k=>traitDelta(traits,k)>0).length;
  let liveUser;
  if(mode==='minimumStat'){
    const roster=source.trainerId?await loadBattleRoster(db,campaign,source.trainerId):null;
    const values=roster?.battlePokemon.find(mon=>mon.values.dbId===source.pokemonId)?.values;
    if(!values)fail(409,'BATTLE_PARTICIPANT_STALE');
    const live=liveTraits(state,source,values);
    liveUser={...card(source),stats:live.stats,derived:live.derived,socialStats:live.socialStats};
  }
  const plan=planCloseoutHit({
    liveUser,
    pick:drawIndex,
    state:{round:state.round,closeout:state.closeout,participants,pending:state.pending,
      statEffects:mode==='randomBoost'?{[source.key]:sceneModifiers(state.combatEffects[source.key]?.traits)}:undefined},
    rules:{id:p.effectProfile!.id,name_it:p.label,mechanicsProfile:{mechanics:[{kind:'closeoutHit',mode}]}},
    source:member(source),target:member(target),user:card(source),victim:{...card(target),_battleRaisedAttributes:raised},
    userWeather:conditionWeather(state,source),pendingReactionTo:p.reactionTo
  });
  if(plan.status!=='ok')fail(409,'CLOSEOUT_UNAVAILABLE',plan.status==='error'?plan.reason:undefined);
  const records=state.closeout??={};
  const actor=records[source.pokemonId]??={},victim=records[target.pokemonId]??={};
  Object.assign(actor,plan.sourcePatches);
  Object.assign(victim,plan.targetPatches);
  if(mode==='clearEvade'){delete victim.extraDodges;delete victim.minimized;}
  if(mode==='uproar')state.uproarRound=state.round;
  if(mode==='nightmare'){
    const sleep=state.conditions[target.key]?.sleep;
    if(sleep)sleep.nightmare=true;
    delete victim.nightmare;
  }
  for(const id of plan.allyLifeDewIds)(records[id]??={}).lifeDew??=state.round+3;
  const results:AddedJournal[number]['effects']=[...plan.notes];
  const queue=[...plan.effects];
  for(const effect of queue){
    if(effect.kind==='hook'){
      // Type effectiveness, the parent reaction and the final sacrifice have separate hooks.
      if(!['freezeDry','upperHand','sacrifice'].includes(effect.mode))fail(501,'CLOSEOUT_HOOK_NOT_MIGRATED');
      continue;
    }
    if(effect.kind==='rollDie'){
      const roll=rollBattlePool({mode:'digital',pool:effect.pool,formula:effect.label});
      results.push({roll});
      queue.push(...resolveCloseoutHitRollOutcome(effect.purpose,roll,member(target),member(source)));
      continue;
    }
    if(effect.kind==='transform'){
      if(source===target||!target.active||!target.hpCurrent)fail(409,'TRANSFORM_TARGET','Scegli un altro Pokémon cosciente in campo.');
      const own=await actorValues(db,campaign,source),opponent=await actorValues(db,campaign,target);
      if(!own||!opponent)fail(409,'BATTLE_PARTICIPANT_STALE');
      const live=liveTraits(state,target,opponent,true);
      const ability=state.abilitySelections?.[target.pokemonId]?.ability;
      const abilities=state.sceneAbilities?.[target.pokemonId]??(ability?[ability]:[]);
      const copy=planImposter({participant:source,opponent:target,fromAbility:false,
        pokemon:{dbId:source.pokemonId,hpCurrent:own.hpCurrent,stats:own.stats,moves:[{...p.move,slug:'transform'}]},
        opponentCard:{hpCurrent:target.hpCurrent,species:live.species,formName:live.formName,
          spriteUrl:live.spriteUrl,types:target.types,stats:live.stats,abilities,moves:live.moves?.map(m=>({...m}))}});
      if(copy.status==='error')fail(409,'TRANSFORM_UNAVAILABLE',copy.reason);
      const form=copy.transformation;
      const moves:BattleMove[]=[];
      for(const entry of form.moves){
        const move=entry as BattleMove;
        if(!move.moveId||!move.id||moves.some(m=>m.moveId===move.moveId))continue;
        moves.push({...move,isPrepared:true,isLearned:true});
      }
      (state.transformations??={})[source.pokemonId]={species:form.species??undefined,formName:form.formName??undefined,
        spriteUrl:form.spriteUrl??undefined,stats:form.stats,moves};
      (state.sceneBaseTypes??={})[source.pokemonId]??=source.types??'';
      source.types=form.types??'';
      (state.sceneAbilities??={})[source.pokemonId]=structuredClone(abilities);
      source.abilities=abilitySlugs(abilities);
      const fx=ensureCombatEffect(state,source.key);
      delete fx.traits;
      delete fx.abilityStats;
      syncGas(state);
      results.push({transformed:true});
      continue;
    }
    if(effect.kind==='changeType'){
      (state.sceneBaseTypes??={})[effect.pokemonId]??=source.types??'';
      source.types=effect.replace;
      results.push({types:effect.replace});
      continue;
    }
    if(!('targetKey' in effect))fail(501,'CLOSEOUT_EFFECT_NOT_MIGRATED');
    const recipient=state.participants[effect.targetKey]??target;
    switch(effect.kind){
      case 'setWill':
      case 'fieldSpend': {
        const before=recipient.willCurrent??0;
        if(effect.kind==='fieldSpend'&&(before<1||!recipient.hpCurrent))fail(409,'WILL_UNAVAILABLE','Serve un Pokémon cosciente con 1 punto Volontà.');
        const after=effect.kind==='setWill'?effect.value:before-1;
        await applyParticipantHpDelta(db,campaign,state,recipient,0,after-before);
        if(effect.kind==='fieldSpend'){
          const will=state.will[recipient.key]??={painIgnored:0,round:state.round,roundMode:null,spentLast:false};
          will.spentLast=after===0;
        }else if(effect.clearWillState)delete state.will[recipient.key];
        results.push({willBefore:before,willAfter:after});
        break;
      }
      case 'statMove': {
        if(effect.replacePriorSource){
          const prior=state.combatEffects[source.key]?.traits?.[effect.replacePriorSource];
          if(prior?.upSource===p.label){delete prior.up;delete prior.upSource;}
        }
        const reflect=recipient.team!==source.team&&effect.delta<0&&hasAbility(recipient,'mirror-armor','blindospecchio')&&
          !hasAbility(source,'mold-breaker','rompiforma','teravolt','turboblaze','piroturbina');
        const affected=reflect?source:recipient;
        const amount=reflect&&hasAbility(source,'mirror-armor','blindospecchio')?0:
          profileTrait(state,reflect?recipient:source,affected,effect.stat,effect.delta,recipient===source);
        if(mode==='randomBoost'&&amount>0)state.combatEffects[affected.key].traits![effect.stat].upSource=p.label;
        results.push({trait:effect.label,recipient:affected.publicName,amount});
        break;
      }
      case 'venomDrench':
        results.push(...applyVenomDrench(state,recipient));
        break;
      case 'cureStatus':
        if(state.conditions[recipient.key]?.[effect.condition]){
          delete state.conditions[recipient.key][effect.condition];
          results.push({cured:effect.condition});
        }
        break;
      case 'extraStatus': {
        const cid=statusKeyFromLabel(effect.conditionLabel);
        if(!cid||profileConditionBlocked(state,source,recipient,cid,p.move?.properties??''))break;
        const existing=Object.keys(state.conditions[recipient.key]??{});
        const final=escalateCondition(existing,cid).final;
        if(existing.includes(final)||conditionBlockedByField(final,conditionWeather(state,recipient),activeTerrain(state)))break;
        const applied=await addConditionWithEscalation(db,campaign,state,recipient.key,cid,p.label);
        if(applied&&effect.clearSourceConditionOnApply)delete state.conditions[source.key]?.[effect.clearSourceConditionOnApply];
        if(applied)results.push({condition:applied.label,applied:true});
        break;
      }
      case 'sacrifice':
        results.push(await applyParticipantHpDelta(db,campaign,state,recipient,-(recipient.hpCurrent??0)));
        break;
      case 'hpDelta':
        results.push(await applyParticipantHpDelta(db,campaign,state,recipient,effect.delta,0,mode!=='curse'));
        break;
      case 'fieldHeal':
        results.push({healed:await closeoutHeal(db,campaign,state,recipient,effect.amount)});
        break;
      default:fail(501,'CLOSEOUT_EFFECT_NOT_MIGRATED');
    }
  }
  journal.push({group:mode,recipient:target.key,opportunity:[],effects:results});
}

type AddedJournal={group:string;recipient:string;opportunity:number[];effects:(string|Record<string,unknown>)[]}[];
async function checkedEffectRecord(db:D1Database,{id,version}:NonNullable<PendingAction['effectProfile']>){
  const reads=mutationStates.get(db)!.catalogueReads;
  const raw=reads.get(id)??await db.prepare('SELECT record FROM battle_move_catalog WHERE id=?').bind(id).first<string>('record');
  if(!raw||await hash(raw)!==version)fail(409,'BATTLE_MOVE_CHANGED','La mossa è cambiata. Annulla la richiesta e ripresentala.');
  reads.set(id,raw);
  return raw;
}

// Only the engine sees the set of learned moves behind Esclusiva.
async function imprisonCards(db:D1Database,campaign:string,state:BattleState){
  const cards:Record<string,CloseoutRestrictionCard>={};
  const users=Object.values(state.participants).filter(p=>p.active&&p.pokemonId&&state.closeout?.[p.pokemonId]?.imprison);
  if(!users.length)return cards;
  await refreshTargetHp(db,campaign,state,p=>users.includes(p));
  const owned=users.filter(p=>p.trainerId&&p.hpCurrent).map(p=>p.pokemonId!);
  const profiles=owned.length?await battleProfiles(db,campaign,owned):new Map<number,Record<string,unknown>>();
  const wild=mutationStates.get(db)?.wild??await wildCards(db,campaign,wildIds(Object.fromEntries(users.map(p=>[p.key,p]))));
  for(const p of users){
    const id=p.pokemonId!;
    if(!p.hpCurrent)continue;
    const profile=p.trainerId?profiles.get(id):wild.has(id)?JSON.parse(wild.get(id)!.profile):null;
    if(!profile)fail(409,'BATTLE_PARTICIPANT_STALE');
    cards[id]={hpCurrent:p.hpCurrent,moves:profile.moves??[]};
  }
  return cards;
}

function moveUsage(state:BattleState,member:BattleParticipant,card:CloseoutRestrictionCard,move:BattleMove,
  sceneRule:SceneRule|undefined,opponentCardsByPokemonId:Record<string,CloseoutRestrictionCard>){
  const entry=member.pokemonId?state.closeout?.[member.pokemonId]:undefined;
  if(member.pokemonId&&state.moveSoundLocks?.[member.pokemonId]&&hasMoveProperty({properties_text:move.properties},'sonora','sound','sound-based'))
    return {status:'blocked' as const,reason:'Mosse sonore inibite per la scena.'};
  if(move.slug==='swallow'||move.slug==='spit-up'){
    const check=canUseStockpileFollowup({combatEffects:{[member.key]:{stockpile:!!state.combatEffects[member.key]?.stockpile}}},member.key,move.slug);
    if(!check.ok)return {status:'blocked' as const,reason:check.reason};
  }
  if(move.furiousChain&&move.slug&&entry?.furyEnded?.[move.slug]===state.round)
    return {status:'blocked' as const,reason:'La sequenza di Furia di questa mossa è terminata.'};
  return checkCloseoutUsage({state,member,card,move,opponentCardsByPokemonId,
    rules:{slug:move.slug,mechanicsProfile:{mechanics:sceneRule?[sceneRule]:[]}}});
}

async function assertMoveAllowed(db:D1Database,campaign:string,state:BattleState,p:BattleParticipant,
  card:CloseoutRestrictionCard,move:BattleMove,rule?:SceneRule){
  const result=moveUsage(state,p,card,move,rule,await imprisonCards(db,campaign,state));
  if(result.status==='blocked')fail(409,'MOVE_RESTRICTED',result.reason);
}

function sceneDefense(state:BattleState,p:BattleParticipant,category:string,value:number){
  const mega=p.pokemonId?state.battleForms[p.pokemonId]?.mega?.card:undefined;
  if(mega)value=(category==='special'?mega.spd:mega.def)??value;
  if(p.pokemonId)value+=state.battleForms[p.pokemonId]?.offsets?.[category==='special'?'specialDefense':'defense']??0;
  const boost=state.combatEffects[p.key]?.abilityStats?.commander;
  if(boost&&!gasSuppressed.has(p))value=liveValue(value,boost[category==='special'?'specialDefense':'defense']);
  const amount=p.pokemonId?state.closeout?.[p.pokemonId]?.statOffsets?.[category==='special'?'specialDefense':'defense']:undefined;
  return amount?Math.max(1,value+amount):value;
}

function sceneModifiers(fx:TraitEffects|undefined){
  return Object.fromEntries(Object.entries(fx??{}).map(([k,v])=>[k,{
    ...(v.up?{up:{amount:v.up,source:v.upSource}}:{}),...(v.down?{down:{amount:v.down}}:{})
  }]));
}

function readSceneModifiers(fx:Record<string,{up?:{amount?:number;source?:unknown};down?:{amount?:number}}>):TraitEffects{
  return Object.fromEntries(Object.entries(fx).map(([k,v])=>[k,{
    ...(v.up?{up:v.up.amount,...(typeof v.up.source==='string'?{upSource:v.up.source}:{})}:{}),...(v.down?{down:v.down.amount}:{})
  }]));
}

async function applySceneRule(db:D1Database,campaign:string,state:BattleState,source:BattleParticipant,
  target:BattleParticipant,rule:SceneRule,journal:AddedJournal){
  if(!source.pokemonId||!target.pokemonId||rule.mode==='allOtherMoves')return;
  const members=source===target?[source]:[source,target];
  const cards=new Map<number,{hpCurrent:number;types?:string;abilities?:CopyableAbility[];stats?:Record<string,number>;derived?:Record<string,number>}>();
  for(const p of members){
    const id=p.pokemonId!;
    let live;
    if(rule.kind==='sceneStatExchange'||rule.kind==='sceneAbility'){
      const data=await actorValues(db,campaign,p);
      if(!data)fail(409,'BATTLE_PARTICIPANT_STALE');
      live=liveTraits(state,p,data);
    }
    const selected=state.abilitySelections?.[id]?.ability;
    const original=live?.abilities?.find(a=>typeof a==='object'&&'id' in a&&a.id===selected?.id);
    const abilities=gasSuppressed.has(p)?[]:state.sceneAbilities?.[id]??
      (selected?[{...(typeof original==='object'?original:{}),...selected,isActive:true}]:[]);
    cards.set(id,{hpCurrent:p.hpCurrent??0,types:p.types,abilities,stats:live?.stats,
      derived:{defense:live?.def??p.defense??1,specialDefense:live?.spd??p.specialDefense??1,...live?.derived}});
  }
  const input={source,target,user:cards.get(source.pokemonId),card:cards.get(target.pokemonId),
    rules:{mechanicsProfile:{mechanics:[rule]}},state:{round:state.round,closeout:state.closeout,combatEffects:state.combatEffects,
      statEffects:Object.fromEntries(members.map(p=>[p.key,sceneModifiers(state.combatEffects[p.key]?.traits)]))}};
  let result=planCloseoutScene(input);
  const choice=result.pendingDecisions[0];
  if(choice)result=planCloseoutScene({...input,selectedPrimaryType:drawTarget(choice.candidates)});
  if(!result.applied||result.pendingDecisions.length)fail(409,'SCENE_EFFECT_UNAVAILABLE');
  if(result.syncGasRequired)restoreAbilities(state);
  for(const p of members){
    const id=p.pokemonId!;
    if(result.nextCloseout[id])Object.assign((state.closeout??={})[id]??={},result.nextCloseout[id]);
    const override=result.nextAbilityOverrides[id];
    if(override){
      (state.sceneAbilities??={})[id]=override;
      p.abilities=abilitySlugs(override);
    }
    if(result.nextMoveTypeChanges[id]){
      (state.sceneBaseTypes??={})[id]??=p.types??'';
      p.types=result.nextMoveTypeChanges[id].replace;
    }
    if(rule.kind==='sceneStatExchange'&&result.nextStatEffects[p.key])
      ensureCombatEffect(state,p.key).traits=readSceneModifiers(result.nextStatEffects[p.key]);
  }
  if(result.syncGasRequired)syncGas(state);
  journal.push({group:rule.kind,recipient:target.key,opportunity:[],effects:[rule.mode,...result.notes]});
}

async function tickSeeds(db:D1Database,campaign:string,state:BattleState,events:Record<string,unknown>[]){
  for(const effect of Object.values(state.effects)){
    if(effect.fieldRule?.effect==='periodicDamage'&&effect.lastTickRound!==state.round){
      effect.lastTickRound=state.round;
      for(const member of Object.values(state.participants)){
        if(!member.active||!member.pokemonId||!member.hpCurrent||!groundedInBattle(state,member)||hasAbility(member,'magic-guard','magicscudo'))continue;
        const {modifier}=damageAbilityContext(state,undefined,member,'fire').effectiveness;
        if(modifier===null)continue;
        const roll=rollBattlePool({mode:'digital',pool:2,formula:effect.name});
        const applied=await applyParticipantHpDelta(db,campaign,state,member,-Math.max(0,roll.successes+modifier));
        events.push({kind:'field',key:member.key,label:effect.name,roll,applied,public:false});
      }
    }
    const seed=effect.seed;
    if(!seed)continue;
    const target=state.participants[effect.protectedKey!];
    if(!target?.active||target.pokemonId!==seed.target||!target.hpCurrent||hasAbility(target,'magic-guard','magicscudo'))continue;
    const roll=rollBattlePool({mode:'digital',pool:2,formula:'Parassiseme'});
    const applied=await applyParticipantHpDelta(db,campaign,state,target,-roll.successes);
    events.push({kind:'field',key:target.key,label:'Parassiseme · '+applied.delta+' PS',roll,applied,public:false});
    const source=Object.values(state.participants).find(p=>p.active&&p.pokemonId===seed.source);
    const lost=-applied.delta;
    if(!source?.hpCurrent||lost<=0)continue;
    const ooze=planLiquidOoze({source,target,attacker:{abilities:source.abilities,hpCurrent:source.hpCurrent},
      lost,rules:{mechanicsProfile:{mechanics:[{kind:'leechSeed'}]}}});
    const delta=ooze?(await applyParticipantHpDelta(db,campaign,state,source,ooze.delta)).delta:
      await closeoutHeal(db,campaign,state,source,lost);
    events.push({kind:'field',key:source.key,label:(ooze?'Melma':'Parassiseme')+' · '+delta+' PS',delta,public:false});
  }
}

function advancedCard(state:BattleState,p:BattleParticipant){
  return {...heldCarrier(p),dbId:p.pokemonId??undefined,hpCurrent:p.hpCurrent??0,hpMax:p.hpMax??0,willCurrent:p.willCurrent,
    types:p.types,abilities:p.abilities,species:p.species,isMega:!!state.battleForms[String(p.pokemonId)]?.mega?.active,
    statusCondition:battleStatusLabel(Object.keys(state.conditions[p.key]??{}),p.statusCondition)};
}

// Keep the wound and campaign snapshots in the same mutation as the planned changes.
async function advancedCards(db:D1Database,campaign:string,state:BattleState,keys:Set<string>,healable:Set<string>){
  const cards:Record<string,ReturnType<typeof advancedCard>&{lockedWounds?:number;campaignHealBlocked?:boolean}>={};
  for(const key of keys){
    const p=state.participants[key];
    if(!p?.pokemonId)continue;
    await refreshActionVitals(db,campaign,state,p);
    cards[p.pokemonId]=advancedCard(state,p);
    if(healable.has(key)){
      cards[p.pokemonId].lockedWounds=await lockedShadowWounds(db,campaign,p.pokemonId,state);
      cards[p.pokemonId].campaignHealBlocked=await hasCampaignHealBlock(db,campaign,p.pokemonId,p.trainerId);
    }
  }
  return cards;
}

async function finishAdvancedRound(db:D1Database,campaign:string,state:BattleState,events:Record<string,unknown>[]){
  const healing=new Set(Object.keys(state.combatEffects).filter(key=>state.combatEffects[key].v6Regeneration&&state.participants[key]?.active));
  const keys=new Set(healing);
  for(const fx of Object.values(state.effects)){
    if(!fx.v6Tick||!fx.protectedKey)continue;
    keys.add(fx.protectedKey);
    if(fx.v6Tick.drain&&state.participants[fx.v6Tick.source]?.active){
      keys.add(fx.v6Tick.source);
      healing.add(fx.v6Tick.source);
    }
  }
  if(!keys.size)return;
  const cardsByPokemonId=await advancedCards(db,campaign,state,keys,healing);
  const plan=planV6Round({state,cardsByPokemonId,roller:(pool,fx)=>rollBattlePool({mode:'digital',pool,formula:fx.name})});
  for(const item of plan.journal){
    if(item.kind==='tick'&&item.applied.delta)
      await applyParticipantHpDelta(db,campaign,state,state.participants[item.key],item.applied.delta);
    if(item.healing?.delta)
      await applyParticipantHpDelta(db,campaign,state,state.participants[item.healing.participantKey],item.healing.delta);
    events.push({kind:'tick',key:item.key,public:false,label:item.name,healed:item.healing?.delta,
      ...(item.kind==='tick'?{roll:item.roll,typeMod:item.typeModifier,damage:-item.applied.delta}:{})});
  }
  state.healing=plan.nextHealing;
  for(const [key,fx] of Object.entries(plan.nextCombatEffects))
    if(fx.v6Regeneration)state.combatEffects[key].v6RegenerationTick=fx.v6RegenerationTick;
  for(const [key,fx] of Object.entries(plan.nextEffects))
    if(fx.v6Tick)state.effects[key].lastTickRound=fx.lastTickRound;
}

async function applySecretPower(db:D1Database,campaign:string,state:BattleState,p:PendingAction,
  source:BattleParticipant,target:BattleParticipant,body:Body,journal:AddedJournal){
  const plan=planV6SecretPower({
    source,target,move:{v6Environment:p.move?.v6Environment},rules:{slug:'secret-power',name_it:p.label,properties_text:p.move?.properties},
    userCard:advancedCard(state,source),victimCard:advancedCard(state,target),v6Condition:body.v6Condition,
    state:{...state,batonLocks:undefined,weather:conditionWeather(state,target),statEffects:{[target.key]:state.combatEffects[target.key]?.traits??{}},
      rosterAbilities:Object.fromEntries(Object.values(state.participants).filter(t=>t.active&&t.hpCurrent).map(t=>[t.key,t.abilities??[]]))},
    roller:pool=>pool?rollBattlePool({mode:'digital',pool}).faces:[],
  });
  if(plan.status==='error')fail(409,'V6_CHOICE',plan.reason);
  if(plan.status==='pending_roll')fail(409,'V6_ROLL_REQUIRED');
  const results:AddedJournal[number]['effects']=[];
  if(plan.status==='noop')results.push(plan.reason);
  else if(plan.status==='no_proc')results.push('Nessun effetto');
  else if(plan.statChange){
    const change=plan.statChange;
    const fx=ensureCombatEffect(state,target.key);
    if(change.guardDog)
      (fx.abilityStats??={})['guard-dog']={str:2};
    else{
      fx.traits=change.nextStatEffects[target.key];
      if(change.applied<0&&hasAbility(target,'defiant','agonismo'))fx.defiant=true;
      if(change.applied<0&&target.team!==source.team&&hasAbility(target,'competitive','tenacia'))fx.competitive=true;
    }
    if(change.consumeHeldItem)await consumeEquippedHeld(db,campaign,state,target);
    results.push({trait:'Forza',amount:change.applied,restored:change.restoredLoweredByHeld});
  }else if(plan.conditionChange){
    const change=plan.conditionChange;
    const added=await addConditionWithEscalation(db,campaign,state,target.key,change.conditionKind,p.label);
    if(added?.applied==='attraction')state.conditions[target.key].attraction.sourceKey=source.key;
    if(added&&change.triggerSynchronize&&source.team!==target.team&&['poison','toxic','burn','majorBurn','severeBurn','paralysis'].includes(added.applied)
      &&!profileConditionBlocked(state,target,source,added.applied,'')&&!state.conditions[source.key]?.[added.applied])
      await addConditionWithEscalation(db,campaign,state,source.key,added.applied,'Sincronismo');
    results.push({condition:change.conditionLabel,applied:!!added});
  }
  journal.push({group:'secret-power',recipient:target.key,opportunity:plan.status==='noop'?[]:[...plan.opportunity],effects:results});
}

function snatchEffects(state:BattleState,source:BattleParticipant,target:BattleParticipant,id:string){
  const actor=ensureCombatEffect(state,source.key),victim=ensureCombatEffect(state,target.key);
  const pending=Object.fromEntries(Object.values(state.pending).map(a=>[a.id,{
    id:a.id,key:a.key,targets:a.targets,roll:a.roll,damageByTarget:a.damageByTarget,
    isStealableHeal:!!(a.effectProfile?.healRule||['strength-sap','pain-split','swallow','purify'].includes(a.move?.slug??''))&&
      !hasMoveProperty({properties_text:a.move?.properties},'z-move','max-move','mossa-z')
  }]));
  const plan=planV6Snatch({source,target,pendingId:id,state:{round:state.round,participants:state.participants,
    combatEffects:{[target.key]:{v6SnatchRound:victim.v6SnatchRound}},
    statEffects:{[source.key]:sceneModifiers(actor.traits),[target.key]:sceneModifiers(victim.traits)},effects:state.effects,pending}});
  if(plan.status==='error')fail(409,'SNATCH_UNAVAILABLE',plan.reason);
  actor.v6SnatchRound=state.round;
  actor.traits=readSceneModifiers(plan.nextStatEffects[source.key]??{});
  delete victim.traits;
  for(const field of ['abilityStats','competitive','defiant','speedBoost','protectedRound','profileShield','decoyHp','decoyDefense'] as const){
    if(victim[field]===undefined)continue;
    Object.assign(actor,{[field]:victim[field]});
    delete victim[field];
  }
  state.effects=plan.nextEffects as BattleState['effects'];
  for(const key of plan.stolenPendingIds){
    const profile=state.pending[key]?.effectProfile;
    if(profile)profile.stolenHeal=source.key;
  }
  return plan.label;
}

function healRecipient(state:BattleState,p:PendingAction,original:BattleParticipant){
  const thief=state.participants[p.effectProfile?.stolenHeal??''];
  return thief?.active?thief:original;
}

async function applyAdvancedMove(db:D1Database,campaign:string,state:BattleState,p:PendingAction,slug:AdvancedMove,
  source:BattleParticipant,target:BattleParticipant,body:Body,journal:AddedJournal){
  if(!source.pokemonId||!target.pokemonId)fail(409,'POKEMON_TARGET_REQUIRED');
  if(slug==='nature-s-power')return true; // Its type was determined before rolling damage.
  await refreshActionVitals(db,campaign,state,source);
  if(slug==='secret-power'){
    await applySecretPower(db,campaign,state,p,source,target,body,journal);
    return true;
  }
  const recipient=healRecipient(state,p,source);
  const activateHealing=body.activateHealing===true;
  const changes:AddedJournal[number]['effects']=[];
  const spend=async (cost:V6WillSpend|null)=>{
    if(!cost)return;
    if(source.willCurrent!==cost.before||!source.hpCurrent)fail(409,'WILL_UNAVAILABLE');
    await applyParticipantHpDelta(db,campaign,state,source,0,-1);
    const will=state.will[source.key]??={painIgnored:0,round:state.round,roundMode:null,spentLast:false};
    will.spentLast=cost.spentLast;
    changes.push({willBefore:cost.before,willAfter:cost.after});
  };
  // One action can be resolved across several requests. Its marker lives with the pending move.
  const resolved=p.profileResolved??={};
  const actionId='v6:'+p.id;
  const common={source,actionId,activateHealing};
  const moveNameIt=p.label;
  if(slug==='aqua-ring'||slug==='ingrain'||slug==='magma-storm'||slug==='sappy-seed'){
    const args={...common,state,moveNameIt,target,sourceCard:advancedCard(state,source)};
    const plan=slug==='aqua-ring'||slug==='ingrain'?planV6RegenerationApply({...args,slug}):planV6PeriodicTrapApply({...args,slug});
    if(plan.status==='error')fail(409,'V6_UNAVAILABLE',plan.reason);
    if(plan.status==='noop')return true;
    await spend(plan.willSpend);
    if('nextCombatEffects' in plan)ensureCombatEffect(state,source.key).v6Regeneration=plan.nextCombatEffects[source.key].v6Regeneration;
    const id='effectId' in plan?plan.effectId:'ingrain:'+source.key;
    if(slug!=='aqua-ring')state.effects[id]=plan.nextEffects[id] as FieldEffect;
    changes.push({effect:slug,rounds:plan.nextEffects[id]?.rounds});
  }else if(slug==='stockpile'||slug==='swallow'||slug==='spit-up'){
    const fx=ensureCombatEffect(state,source.key);
    const keys=new Set([source.key,recipient.key]);
    const cardsByPokemonId=await advancedCards(db,campaign,state,keys,slug==='swallow'?keys:new Set());
    const plan=planV6StockpileMove({...common,slug,stolenHealKey:recipient.key,cardsByPokemonId,state:{...state,v6Actions:resolved,
      combatEffects:{[source.key]:{...fx,stockpile:!!fx.stockpile}},statEffects:{[source.key]:fx.traits??{}}}});
    if(plan.status==='error')fail(409,'V6_STOCKPILE',plan.reason);
    if(plan.status==='noop')return true;
    await spend(plan.willSpend);
    if(plan.stockpileAfter)fx.stockpile=1;
    else delete fx.stockpile;
    fx.traits=plan.nextStatEffects[source.key];
    state.healing=plan.nextHealing;
    p.profileResolved=plan.nextV6Actions;
    if(plan.healing?.delta)await applyParticipantHpDelta(db,campaign,state,recipient,plan.healing.delta);
    changes.push({stockpile:plan.stockpileAfter,stats:plan.statChanges,healed:plan.healing?.delta});
  }else{
    const keys=new Set([source.key,target.key]);
    const healable=new Set<string>();
    if(activateHealing){
      if(slug==='pain-split'||slug==='purify')healable.add(recipient.key);
      if(slug==='jungle-healing')healable.add(target.key);
      if(slug==='lunar-blessing'&&typeof body.v6Target==='string')healable.add(body.v6Target);
    }
    const selected=slug==='sparkly-swirl'&&Array.isArray(body.v6Allies)?body.v6Allies:[...healable];
    for(const key of selected){
      if(typeof key!=='string'||!Object.hasOwn(state.participants,key))fail(409,'V6_TARGET');
      checkTargetRange(state,p,state.participants[key]);
      keys.add(key);
    }
    const cardsByPokemonId=await advancedCards(db,campaign,state,keys,healable);
    const plan=planV6HealingMove({slug,source,target,actionId,stolenHealKey:recipient.key,state:{...state,v6Actions:resolved},cardsByPokemonId,body});
    if(plan.status==='error')fail(409,'V6_CHOICE',plan.reason);
    p.profileResolved=plan.nextV6Actions;
    if(plan.status==='noop')return true;
    if(plan.status==='fail'){
      journal.push({group:slug,recipient:source.key,opportunity:[],effects:[plan.reason]});
      return false;
    }
    for(const cost of plan.willSpends)await spend(cost);
    for(const cure of plan.cures){
      for(const kind of cure.removedKinds)delete state.conditions[cure.participantKey]?.[kind];
      changes.push({recipient:cure.participantKey,removed:cure.removedKinds});
    }
    for(const hp of plan.hpChanges){
      const applied=await applyParticipantHpDelta(db,campaign,state,state.participants[hp.participantKey],hp.delta);
      changes.push({recipient:hp.participantKey,delta:applied.delta});
    }
    const effect=plan.nextCombatEffects[target.key];
    if(effect?.healBlockedUntil!==undefined)ensureCombatEffect(state,target.key).healBlockedUntil=effect.healBlockedUntil;
    if(effect?.v6LunarPenalty)ensureCombatEffect(state,target.key).v6LunarPenalty=true;
    state.healing=plan.nextHealing;
  }
  journal.push({group:slug,recipient:target.key,opportunity:[],effects:changes});
  return true;
}

function directHealing(state:BattleState,source:BattleParticipant,rule:MechanicRule){
  if(rule.kind==='phaseSix'&&rule.move==='moonlight'){
    const weather=conditionWeather(state,source)??'';
    const night=state.environment?.v6Night??Object.values(state.effects).some(e=>['night','notte'].includes(statusSlug(e.name)));
    const amount=['pioggia','temporale','tempesta-di-sabbia','grandine','bufera'].includes(weather)?1:
      night||['sole-cocente','desertico'].includes(weather)?5:3;
    return {amount,healClass:amount===5?'complete':'partial'} as MechanicRule;
  }
  return computeMechanicHeal({mechanicsProfile:{mechanics:[rule]}},
    {weather:conditionWeather(state,source),terrainType:terrainV6(state)},source);
}

async function applyOptionalEffect(db:D1Database,campaign:string,state:BattleState,source:BattleParticipant,
  target:BattleParticipant,mode:'leech-seed'|'strength-sap'|'wish',journal:AddedJournal,actionId:string,recipient=source){
  if(!source.pokemonId||!target.isPokemon||!target.hpCurrent)return;
  if(mode==='wish'&&source.team!==target.team)fail(409,'INVALID_MOVE_TARGET','Desiderio richiede un alleato.');
  const key='leech-seed:'+target.key;
  if(mode==='leech-seed'&&(state.effects[key]||(target.types??'').split(/[\s/,;|]+/).map(typeKey).includes('grass')))return;
  const before=source.willCurrent??0;
  if(!source.hpCurrent||before<1)fail(409,'WILL_UNAVAILABLE','Serve un Pokémon cosciente con 1 punto Volontà.');
  await applyParticipantHpDelta(db,campaign,state,source,0,-1);
  const will=state.will[source.key]??={painIgnored:0,round:state.round,roundMode:null,spentLast:false};
  will.spentLast=before===1;
  const result:Record<string,unknown>={willBefore:before,willAfter:source.willCurrent};
  if(mode==='wish'){
    (state.v6Wishes??={})[actionId]={target:target.key,round:state.round+1,slot:source.key===target.key};
    result.round=state.round+1;
  }else if(mode==='leech-seed'){
    state.effects[key]={key,kind:'Altro',name:'Parassiseme',rounds:null,team:target.team,secret:false,
      protectedKey:target.key,seed:{source:source.pokemonId,target:target.pokemonId}};
  }else{
    const plan=planLiquidOozeStrengthSap({source,sourceWillCurrent:before,attacker:source,
      target:{abilities:target.abilities,hpCurrent:target.hpCurrent}});
    if(plan.status==='error')fail(409,'WILL_UNAVAILABLE',plan.reason);
    if(plan.status==='applied'){
      result.ability='Melma';
      result.delta=plan.hpChange?(await applyParticipantHpDelta(db,campaign,state,source,plan.hpChange.delta)).delta:0;
    }else result.delta=await closeoutHeal(db,campaign,state,recipient,1);
  }
  journal.push({group:mode,recipient:mode==='strength-sap'?recipient.key:target.key,opportunity:[],effects:[result]});
}

async function resolveAddedEffects(db:D1Database,campaign:string,state:BattleState,p:PendingAction,source:BattleParticipant,target:BattleParticipant){
  const journal:AddedJournal=[];
  if(!p.effectProfile)return journal;
  const record=JSON.parse(await checkedEffectRecord(db,p.effectProfile));
  const gear=heldCarrier(source);
  const groups=addedGroups(record.effects_json,record.slug,gear,p.move);
  await refreshActionVitals(db,campaign,state,source);
  if(p.effectProfile.shieldRule){
    ensureCombatEffect(state,target.key).profileShield={round:state.round,rule:p.effectProfile.shieldRule,
      ...(p.effectProfile.shieldContact?{contact:p.effectProfile.shieldContact,contactId:p.id,name:p.move?.name??p.label}:{})};
    journal.push({group:'shield',recipient:target.key,opportunity:[],effects:['Scudo attivo per il round']});
  }else if(p.effectProfile.shieldMove){
    const plan=planApplyMoveEffect({state:{round:state.round,participants:state.participants,pending:state.pending},
      source,target,pending:p,rules:{slug:p.effectProfile.shieldMove,name_it:p.move?.name??p.label}});
    if(!plan.applied)fail(409,'INVALID_SHIELD_TARGET');
    if(plan.pendingShieldPatch){
      const {pendingId,targetKey,name}=plan.pendingShieldPatch;
      (state.pending[pendingId].shields??={})[targetKey]=name;
    }
    if(plan.combatEffectPatch?.field==='shield')ensureCombatEffect(state,source.key).protectedRound=state.round;
    if(plan.clearShieldKey)delete state.combatEffects[plan.clearShieldKey]?.protectedRound;
    journal.push({group:'shield',recipient:target.key,opportunity:[],effects:[plan.message]});
  }
  if(p.effectProfile.sceneRule&&p.effectProfile.sceneRule.mode!=='stealIncreases')await applySceneRule(db,campaign,state,source,target,p.effectProfile.sceneRule,journal);
  if(p.effectProfile.closeoutHit)await applyCloseoutHit(db,campaign,state,p,source,target,p.effectProfile.closeoutHit,journal);
  await applyAddedGroups(db,campaign,state,source,target,groups,p.profileResolved??={},record.slug,p.move?.properties,p.label,journal,
    p.effectProfile.extras?.some(r=>r.kind==='stackStat')?p.move?.slug:undefined);
  return journal;
}

async function applyShieldContact(db:D1Database,campaign:string,state:BattleState,source:BattleParticipant,
  target:BattleParticipant,move:BattleMove,journal:AddedJournal){
  const fx=state.combatEffects[target.key],shield=fx?.profileShield;
  if(!shield?.contact)return;
  const label=shield.name??'Scudo';
  const plan=planCatalogShieldContact({state:{round:state.round,combatEffects:{
    [target.key]:{profileShield:{round:state.round,name:label,contact:shield.contact}}
  }},targetKey:target.key,move:{category:move.category},rules:{slug:move.slug,properties_text:move.properties},attacker:source});
  if(plan.status==='noop')return;
  delete fx.profileShield;
  if(plan.status==='consumed_no_contact'||heldBonus(heldCarrier(source),'suppressContactTriggers',move))return;
  if(plan.status==='pending_roll'){
    const roll=rollBattlePool({mode:'digital',pool:plan.dice,formula:label});
    const applied=await applyParticipantHpDelta(db,campaign,state,source,-roll.successes);
    journal.push({group:'shieldContact',recipient:source.key,opportunity:[],effects:[{roll,applied}]});
  }else if(plan.status==='condition'||plan.status==='stat'){
    const effect:AddedGroup['effects'][number]=plan.status==='condition'
      ?{kind:'condition',condition:plan.conditionKind}:{kind:'stat',stat:plan.stat,amount:plan.delta};
    await applyAddedGroups(db,campaign,state,target,source,[{id:'shieldContact',self:false,dice:0,effects:[effect]}],
      {},'',undefined,label,journal);
  }
}

async function applyAddedGroups(db:D1Database,campaign:string,state:BattleState,source:BattleParticipant,
  target:BattleParticipant,groups:AddedGroup[],resolved:Record<string,boolean>,slug:string,properties:string|undefined,
  label:string,journal:AddedJournal,stack?:string){
  const gear=heldCarrier(source);
  for(const group of groups){
    const recipient=group.self?source:target;
    if(!recipient.isPokemon||!group.self&&heldBlocksAdded(heldCarrier(recipient),{slug:slug,properties_text:properties}))continue;
    const token=group.id+':'+(group.self?'user':recipient.key);
    if(resolved[token])continue;
    resolved[token]=true;
    const enemy=source.team!==recipient.team;
    const results:AddedJournal[number]['effects']=[];
    let faces:number[]|undefined;
    for(const effect of group.effects){
      let dice=group.dice;
      if(dice&&Object.values(state.effects).some(e=>e.fieldRule?.effect==='chanceDice'))dice+=2;
      if(effect.kind==='condition'){
        if(profileConditionBlocked(state,source,recipient,effect.condition,properties??''))continue;
        if(dice&&effect.condition==='freeze'&&['neve','grandine','bufera'].includes(conditionWeather(state,recipient)??''))dice++;
      }
      faces??=opportunity(dice,source.abilities??[],recipient.abilities??[],enemy,gear);
      const passed=!dice||faces.includes(6);
      if(effect.kind==='condition'){
        const requested=effect.condition;
        const existing=Object.keys(state.conditions[recipient.key]??{});
        const final=escalateCondition(existing,requested).final;
        const added=passed&&!existing.includes(final)&&!conditionBlockedByField(final,conditionWeather(state,recipient),activeTerrain(state))
          ?await addConditionWithEscalation(db,campaign,state,recipient.key,requested,label):null;
        results.push({condition:added?.label??BATTLE_CONDITIONS[requested].label,applied:!!added});
        if(!added)continue;
        if(['poison','toxic'].includes(final)&&hasAbility(source,'poison-puppeteer','malia-tossica')&&
          !profileConditionBlocked(state,source,recipient,'confusion','')&&!state.conditions[recipient.key]?.confusion&&
          await addConditionWithEscalation(db,campaign,state,recipient.key,'confusion','Malia Tossica'))results.push('Malia Tossica · Confusione');
        if(enemy&&hasAbility(recipient,'synchronize','sincronismo')&&!state.conditions[source.key]?.[final]&&
          !profileConditionBlocked(state,recipient,source,final,'')&&await addConditionWithEscalation(db,campaign,state,source.key,final,'Sincronismo'))
          results.push('Sincronismo · stato propagato all’attaccante');
      }else{
        const reflect=enemy&&effect.amount<0&&hasAbility(recipient,'mirror-armor','blindospecchio')&&
          !hasAbility(source,'mold-breaker','rompiforma','teravolt','turboblaze','piroturbina');
        const affected=reflect?source:recipient;
        const amount=passed&&!(reflect&&hasAbility(source,'mirror-armor','blindospecchio'))
          ?profileTrait(state,reflect?recipient:source,affected,effect.stat,effect.amount,group.self,
            stack):0;
        results.push({trait:traitLabels[effect.stat],amount,recipient:affected.publicName,source:reflect?'Blindospecchio':label});
      }
    }
    journal.push({group:group.id,recipient:recipient.key,opportunity:faces??[],effects:results});
  }
}

export async function listBattles(db:D1Database,member:Member){
  if(member.role!=='master')fail(403,'MASTER_ONLY');
  const {results}=await db.prepare('SELECT id,name,status FROM battle_encounters WHERE campaign=? ORDER BY id DESC LIMIT 100')
    .bind(member.campaignId).all();
  return {battles:results};
}

function battleScope(db:D1Database){
  const tx:MutationState={wild:new Map(),rosters:new Map(),bags:new Map(),consumed:[],catalogueReads:new Map(),conditionRows:new Map(),conditionWrites:new Map(),profileReads:new Map(),targetRevisions:new Map(),defenseReads:new Map(),woundReads:new Map(),writes:[]};
  db=new Proxy(db,{get(target,key){const value=Reflect.get(target,key);return typeof value==='function'?value.bind(target):value;}});
  mutationStates.set(db,tx);
  return db;
}

async function registeredParticipant(db:D1Database,campaign:string,state:BattleState,kind:'trainer'|'pokemon',
  rawId:number,team:string,body:Body,status:BattleStatus){
  const tx=mutationStates.get(db)!;
  let participant:BattleParticipant;
  if(kind==='trainer'){
    const tr=await db.prepare('SELECT id,name,trainerType FROM trainers WHERE campaign=? AND id=?')
      .bind(campaign,rawId).first<{id:number;name:string;trainerType:string}>();
    if(!tr)fail(404,'TRAINER_NOT_FOUND');
    const key=`t:${tr.id}`;
    if(state.participants[key])fail(409,'PARTICIPANT_DUPLICATE');
    const r=await loadRoster(db,campaign,tr.id);
    participant={
      key,team,kind:'trainer',sourceId:tr.id,isPlayer:tr.trainerType==='PG',isPokemon:false,
      trainerId:tr.id,pokemonId:null,active:true,visible:body.visible!==false,
      publicName:cleanText(body.publicName,120)||tr.name,name:tr.name,
      initiative:typeof body.initiative==='number'?body.initiative:null,
      inArena:Boolean(body.inArena),hpCurrent:r?.state.trainer.hpCurrent??6,hpMax:r?.state.trainer.hpMax??6,
      willCurrent:r?.state.trainer.willCurrent??4,willMax:r?.state.trainer.willMax??4
    };
  }else{
    const ownerId=typeof body.trainerId==='number'&&body.trainerId>0?body.trainerId:await db.prepare('SELECT trainer FROM holders WHERE campaign=? AND pokemon=?')
      .bind(campaign,rawId).first<number>('trainer');
    const r=ownerId?await loadBattleRoster(db,campaign,ownerId):null;
    const wild=ownerId?undefined:(await wildCards(db,campaign,[rawId])).get(rawId);
    if(wild)tx.wild.set(rawId,wild);
    const mon=wild?{values:battlePokemonValues(JSON.parse(wild.profile))}:r?.battlePokemon.find(m=>m.values.dbId===rawId);
    if(!mon)fail(404,'POKEMON_NOT_FOUND','Pokémon non disponibile nella squadra o tra i selvatici della campagna.');
    if(ownerId&&r)tx.targetRevisions.set(ownerId,r.revision);
    if(state.participants['p:'+rawId])fail(409,'PARTICIPANT_DUPLICATE');
    participant=await makePokemonParticipant(db,campaign,state,ownerId,mon,team,body);
    if(status!=='draft'&&participant.active&&!state.abilitySelections?.[rawId]){
      participant.active=false;
      participant.enterAfterChoice=true;
    }
  }
  return participant;
}

async function draftInput(db:D1Database,member:Member,req:Request){
  if(member.role!=='master')fail(403,'MASTER_ONLY');
  const body=await readJson(req);
  const name=cleanText(body.name,160);
  if(!name)fail(400,'INVALID_BATTLE_NAME','Inserisci il nome dello scontro.');
  const state=defaultState();
  const campaignRules=await db.prepare('SELECT settings FROM rules WHERE campaign=?').bind(member.campaignId).first<string>('settings');
  if(campaignRules){
    const settings=JSON.parse(campaignRules) as {combatRules?:Partial<BattleState['combatRules']>};
    const limit=settings.combatRules?.actionLimit;
    if(limit!==undefined&&(!Number.isInteger(limit)||limit<1||limit>5))fail(409,'BATTLE_RULES_INVALID');
    state.combatRules={...state.combatRules,...settings.combatRules};
  }
  return {body,name,state,campaignRules};
}

type RoomPosition={id:number;location_id:number|null;trainer_id?:number|null;pokemon_id?:number|null;pokemon_mode?:string};
async function roomScene(db:D1Database,campaign:string){
  const raw=await db.prepare('SELECT data FROM scene_master_state WHERE campaign=?').bind(campaign).first<string>('data');
  if(!raw)fail(409,'STALE_SCENE','Aggiorna Regia Luoghi.');
  return JSON.parse(raw) as {revision:number;positions:RoomPosition[]};
}

async function checkOrigin(db:D1Database,campaign:string,state:BattleState){
  const scene=await roomScene(db,campaign);
  for(const p of Object.values(state.participants)){
    if(!scene.positions.some(row=>Number(row.location_id)===state.locationOriginId&&
      (p.kind==='trainer'?Number(row.trainer_id)===p.sourceId:
       Number(row.pokemon_id)===p.sourceId&&['follow','stay'].includes(row.pokemon_mode??''))))
      fail(409,'NOT_PRESENT','Un partecipante non è più presente nel luogo dello scontro.');
  }
  return scene.revision;
}

export async function prepareLocationBattle(db:D1Database,member:Member,account:string,req:Request,
  notify:(tags:string[])=>void,changed:()=>void){
  const {body,name,state,campaignRules}=await draftInput(db,member,req);
  const campaign=member.campaignId;
  const picks=body.participants;
  if(!Array.isArray(picks)||picks.length<2||picks.length>80||!Number.isSafeInteger(body.expectedRevision)||
     Object.keys(body).some(k=>!['name','participants','expectedRevision'].includes(k)))
    fail(400,'INVALID_LINEUP','Seleziona da 2 a 80 presenze.');
  const scene=await roomScene(db,campaign);
  if(scene.revision!==body.expectedRevision)fail(409,'STALE_SCENE','Le presenze sono cambiate. Aggiorna Regia Luoghi.');
  const positions=new Map(scene.positions.map(p=>[Number(p.id),p]));
  db=battleScope(db);
  for(const pick of picks){
    if(!pick||!Number.isSafeInteger(pick.positionId)||pick.positionId<1||typeof pick.team!=='string'||
       !pick.team.trim()||pick.team.length>40||Object.keys(pick).some(k=>k!=='positionId'&&k!=='team'))
      fail(400,'INVALID_LINEUP','Schieramento non valido.');
    const pos=positions.get(pick.positionId);
    if(!pos||!pos.location_id||pos.pokemon_mode==='ball')fail(409,'NOT_PRESENT','Presenza non disponibile.');
    const room=Number(pos.location_id);
    state.locationOriginId??=room;
    if(state.locationOriginId!==room)fail(409,'DIFFERENT_ROOMS','I partecipanti devono essere nello stesso luogo.');
    const kind=pos.trainer_id!=null?'trainer':'pokemon';
    const id=Number(pos.trainer_id??pos.pokemon_id);
    if(!Number.isSafeInteger(id)||id<1)fail(409,'NOT_PRESENT');
    const p=await registeredParticipant(db,campaign,state,kind,id,pick.team.trim(),{visible:false},'draft');
    state.participants[p.key]=p;
    await initialBattleConditions(db,campaign,state,p);
  }
  await refreshTargetHp(db,campaign,state,()=>true);
  const tx=mutationStates.get(db)!;
  const room=state.locationOriginId!;
  const location=await db.prepare('SELECT master_view FROM location_directory WHERE campaign=? AND location=?')
    .bind(campaign,room).first<string>('master_view');
  if(!location)fail(409,'LOCATION_NOT_AVAILABLE');
  const env=JSON.parse(location).battle_environments_json;
  const natural=typeof env==='string'?JSON.parse(env):env;
  const clock=await readBattleClock(db,campaign);
  state.locationContext={naturalEnvironments:Array.isArray(natural)?natural:null,campaignHour:clock.hour};
  const participants=Object.values(state.participants);
  const nextId=`SELECT 1+max(coalesce((SELECT seq FROM sqlite_sequence WHERE name='battle_encounters'),0),
    coalesce((SELECT max(id) FROM audio_encounters),0)) id`;
  const id=(await db.prepare(nextId).first<number>('id'))!;
  const nonce=crypto.randomUUID();
  const guard='EXISTS(SELECT 1 FROM battle_encounters WHERE campaign=? AND id=? AND last_nonce=?)';
  // Insert the complete draft only if both the scene and the open encounters still allow it.
  const [result]=await db.batch([
    db.prepare(`INSERT INTO battle_encounters(id,campaign,name,status,revision,state_json,last_nonce)
      SELECT ?,?,?,'draft',1,?,?
      WHERE ?= (${nextId}) AND EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role='master' AND status='active' AND revision=?)
      AND (SELECT settings FROM rules WHERE campaign=?) IS ?
      AND (SELECT data->>'$.revision' FROM scene_master_state WHERE campaign=?)=?
      AND NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(
        SELECT 1 FROM roster WHERE campaign=? AND trainer=CAST(j.key AS INTEGER) AND revision=j.value))
      AND (SELECT master_view FROM location_directory WHERE campaign=? AND location=?)=?
      AND (${battleClockSnapshotSQL}) IS ?
      AND NOT EXISTS(SELECT 1 FROM battle_encounters b,json_each(b.state_json,'$.participants') old,
        json_each(?) incoming WHERE b.campaign=? AND (b.status<>'ended' OR b.state_json->>'$.sceneEnded'=0)
        AND ((old.value->>'$.kind'=incoming.value->>'$.kind' AND old.value->>'$.sourceId'=incoming.value->>'$.sourceId')
          OR (b.status<>'draft' AND old.value->>'$.trainerId'=incoming.value->>'$.trainerId')))`)
      .bind(id,campaign,name,JSON.stringify(state),nonce,id,campaign,account,member.revision,campaign,campaignRules??null,
        campaign,scene.revision,JSON.stringify(Object.fromEntries(tx.targetRevisions)),campaign,
        campaign,room,location,campaign,clock.snapshot,JSON.stringify(participants),campaign),
    ...syncSideEffectStatements(db,campaign,id,name,'draft',state,nonce),
    db.prepare(`UPDATE scene_master_state SET data=json_set(data,'$.revision',?) WHERE campaign=? AND ${guard}`)
      .bind(scene.revision+1,campaign,campaign,id,nonce),
    db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE ${guard}`)
      .bind(campaign,account,'battle_create:'+id,campaign,id,nonce),
    db.prepare(`INSERT INTO battle_events(campaign,battle,round_number,data_json) SELECT ?,?,1,value FROM json_each(?) WHERE ${guard}`)
      .bind(campaign,id,JSON.stringify(participants.map(p=>({kind:'add',label:'Ingresso: '+p.publicName,key:p.key,public:false}))),campaign,id,nonce)
  ]);
  if(!result.meta.changes)fail(409,'BATTLE_CONFLICT','Una presenza è già in una lotta o in una bozza, oppure la scena è cambiata. Aggiorna e riprova.');
  notify(['master',...playerMemberIds(state).map(String)]);
  changed();
  return {battleId:id,status:'draft',locationContext:state.locationContext};
}

export async function createBattle(db:D1Database,member:Member,accountId:string,req:Request){
  const {name,state,campaignRules}=await draftInput(db,member,req);
  const inserted=await db.prepare(`INSERT INTO battle_encounters(id,campaign,name,status,revision,state_json)
    SELECT 1+max(coalesce((SELECT max(id) FROM battle_encounters),0),
      coalesce((SELECT max(id) FROM audio_encounters),0)),?,?,'draft',1,?
    WHERE EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role='master' AND status='active' AND revision=?)
      AND (SELECT settings FROM rules WHERE campaign=?) IS ?
    RETURNING id`)
    .bind(member.campaignId,name,JSON.stringify(state),member.campaignId,accountId,member.revision,member.campaignId,campaignRules??null).first<{id:number}>();
  if(!inserted)fail(500,'BATTLE_CREATE_FAILED');
  await db.batch([
    ...syncSideEffectStatements(db,member.campaignId,inserted.id,name,'draft',state),
    db.prepare('INSERT INTO audit(campaign,account,action) VALUES(?,?,?)')
      .bind(member.campaignId,accountId,`battle_create:${inserted.id}`)
  ]);
  return {id:inserted.id};
}

export async function getBattle(db:D1Database,member:Member,battleId:number){
  const row=await db.prepare('SELECT * FROM battle_encounters WHERE campaign=? AND id=?')
    .bind(member.campaignId,battleId).first<BattleRow>();
  if(!row)fail(404,'BATTLE_NOT_AVAILABLE');
  if(member.role!=='master'){
    const mem=await db.prepare('SELECT 1 FROM battle_memberships WHERE campaign=? AND battle=? AND trainer=?')
      .bind(member.campaignId,battleId,Number(member.trainerId??0)).first();
    if(!mem)fail(404,'BATTLE_NOT_AVAILABLE');
  }
  const {results:events}=await db.prepare('SELECT id,round_number,data_json,created_at FROM battle_events WHERE campaign=? AND battle=? ORDER BY id')
    .bind(member.campaignId,battleId).all<EventRow>();
  return {battle:await projectBattle(db,row,events,member)};
}

export async function getMyBattle(db:D1Database,member:Member,req:Request){
  if(member.role!=='trainer'||!member.trainerId)return {battle:null};
  const row=await db.prepare(`SELECT b.* FROM battle_encounters b
    JOIN battle_memberships m ON m.campaign=b.campaign AND m.battle=b.id
    WHERE b.campaign=? AND m.trainer=? AND b.status IN ('draft','active','paused')
    ORDER BY CASE b.status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END,b.id DESC LIMIT 1`)
    .bind(member.campaignId,Number(member.trainerId)).first<BattleRow>();
  if(!row)return {battle:null};
  const version=new URL(req.url).searchParams.get('version')??'';
  if(version===`${row.id}-${row.revision}`)return {unchanged:true};
  const {results:events}=await db.prepare('SELECT id,round_number,data_json,created_at FROM battle_events WHERE campaign=? AND battle=? ORDER BY id')
    .bind(member.campaignId,row.id).all<EventRow>();
  return {battle:await projectBattle(db,row,events,member)};
}

export async function deleteBattle(db:D1Database,member:Member,accountId:string,battleId:number,sceneChanged:()=>void){
  if(member.role!=='master')fail(403,'MASTER_ONLY');
  const row=await db.prepare('SELECT * FROM battle_encounters WHERE campaign=? AND id=?')
    .bind(member.campaignId,battleId).first<BattleRow>();
  if(!row)fail(404,'BATTLE_NOT_AVAILABLE');
  if(row.status==='ended'&&JSON.parse(row.state_json).sceneEnded===false)
    fail(409,'SCENE_OPEN','Chiudi la scena prima di eliminare questo combattimento.');
  if(row.status==='active'||row.status==='paused')fail(409,'BATTLE_ACTIVE','Concludi lo scontro prima di eliminarlo.');
  const nonce=crypto.randomUUID(),campaign=member.campaignId;
  const guard='EXISTS(SELECT 1 FROM battle_encounters WHERE campaign=? AND id=? AND last_nonce=?)';
  const args=[campaign,battleId,nonce];
  const [claimed]=await db.batch<{id:number}>([
    db.prepare(`UPDATE battle_encounters SET last_nonce=? WHERE campaign=? AND id=? AND revision=?
      AND status IN ('draft','ended') AND EXISTS(SELECT 1 FROM (${membershipSQL})
        WHERE campaignId=? AND account=? AND role='master' AND status='active' AND revision=?) RETURNING id`)
      .bind(nonce,campaign,battleId,row.revision,campaign,accountId,member.revision),
    db.prepare(`DELETE FROM scene_battle_subjects WHERE campaign=? AND battle=? AND ${guard}`).bind(campaign,battleId,...args),
    db.prepare(`DELETE FROM audio_participants WHERE campaign=? AND battle=? AND ${guard}`).bind(campaign,battleId,...args),
    db.prepare(`DELETE FROM audio_encounters WHERE campaign=? AND id=? AND ${guard}`).bind(campaign,battleId,...args),
    db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE ${guard}`)
      .bind(campaign,accountId,`battle_delete:${battleId}`,...args),
    db.prepare('DELETE FROM battle_encounters WHERE campaign=? AND id=? AND last_nonce=?').bind(...args)
  ]);
  if(!claimed.results.length)fail(409,'BATTLE_STALE','Incontro modificato. Aggiorna i dati.');
  sceneChanged();
  return {};
}

export async function scanBattleDex(db:D1Database,member:Member,battleId:number,req:Request,accountId:string){
  if(member.role!=='trainer'||!member.trainerId)fail(403,'TRAINER_REQUIRED');
  const trainerId=Number(member.trainerId);
  const equipment=await dexEquipment(db,member);
  if(!equipment)fail(403,'DEVICE_OFF');
  if(equipment.level<1)fail(403,'DEX_NOT_EQUIPPED','Equipaggia il modulo DEX per scansionare.');
  const row=await db.prepare('SELECT * FROM battle_encounters WHERE campaign=? AND id=?')
    .bind(member.campaignId,battleId).first<BattleRow>();
  if(!row||row.status!=='active')fail(409,'BATTLE_NOT_ACTIVE');
  const mem=await db.prepare('SELECT 1 FROM battle_memberships WHERE campaign=? AND battle=? AND trainer=?')
    .bind(member.campaignId,battleId,trainerId).first();
  if(!mem)fail(404,'BATTLE_NOT_AVAILABLE');
  const body=await readJson(req);
  const key=cleanText(body.key,80);
  const state=hydrateState(row.state_json);
  const target=state.participants[key];
  if(!target||!target.isPokemon||(!target.visible&&target.trainerId!==trainerId))fail(404,'TARGET_NOT_FOUND');

  if(state.moduleRules.DEX==='blocked'||!target.pokemonId||
    state.dexGrants?.[String(trainerId)]?.[key]!==target.pokemonId)
    fail(403,'BATTLE_DEX_NOT_AUTHORIZED','Scansione di combattimento non autorizzata.');
  let speciesId:number|null=target.speciesId??null;
  let speciesName=target.species||target.publicName;
  if(speciesId===null&&speciesName){
    const sp=await db.prepare('SELECT id,coalesce(nullif(catalog,\'\'),name) name FROM species WHERE catalog=? COLLATE NOCASE OR name=? COLLATE NOCASE LIMIT 1')
      .bind(speciesName,speciesName).first<{id:number;name:string}>();
    if(sp){speciesId=sp.id;speciesName=sp.name;}
  }

  const ops:D1PreparedStatement[]=[
    db.prepare(`INSERT INTO dex_scans(campaign,trainer,species,name,level)
      SELECT ?,?,?,?,? WHERE EXISTS(SELECT 1 FROM battle_encounters WHERE campaign=? AND id=? AND revision=? AND status='active')
      AND EXISTS(SELECT 1 FROM roster r JOIN trainers t ON t.campaign=r.campaign AND t.id=r.trainer
        WHERE r.campaign=? AND r.trainer=? AND r.revision=? AND t.powered=1)
      AND EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND trainerId=? AND role='trainer'
        AND status='active' AND revision=?)`)
      .bind(member.campaignId,trainerId,speciesId,speciesName,equipment.level,member.campaignId,battleId,row.revision,
        member.campaignId,trainerId,equipment.revision,member.campaignId,accountId,member.trainerId,member.revision)
  ];
  if(speciesId!==null&&state.registerDex){
    ops.push(db.prepare('INSERT INTO pokedex(campaign,trainer,species,seen,caught) SELECT ?,?,?,1,0 WHERE changes()=1 ON CONFLICT(campaign,trainer,species) DO UPDATE SET seen=1')
      .bind(member.campaignId,trainerId,speciesId));
  }
  if(!(await db.batch(ops))[0].meta.changes)fail(409,'BATTLE_STALE');

  const hpShown=equipment.med?{current:target.hpCurrent??0,max:target.hpMax??0}:undefined;
  const dexTarget={
    pokemonName:speciesName,
    speciesId,
    types:equipment.level>=1?target.types??'':undefined,
    authorizedDexLevel:equipment.level,
    ...(equipment.level>=2?{rank:target.rank??undefined,conditions:Object.keys(state.conditions[key]??{})}:{}),
    ...(hpShown?{hp:hpShown}:{})
  };
  return {dexTarget,trainerId,speciesId,battleId};
}

export async function captureBattleDirect(
  db:D1Database,
  member:Member,
  accountId:string,
  req:Request,
  notify:(tags:string[])=>void,
  sceneChanged:()=>void
){
  if(member.role!=='master')fail(403,'MASTER_ONLY');
  const body=await readJson(req);
  if(body.battleId!==undefined||body.key!==undefined){
    const battleId=typeof body.battleId==='number'&&Number.isSafeInteger(body.battleId)&&body.battleId>0?body.battleId:0;
    const key=cleanText(body.key,80);
    const trainerId=typeof body.trainerId==='number'&&Number.isSafeInteger(body.trainerId)&&body.trainerId>0?body.trainerId:0;
    if(!battleId||!key||!trainerId)fail(400,'INVALID_CAPTURE_REQUEST');
    const synthReq=new Request(req.url,{
      method:'POST',
      headers:req.headers,
      body:JSON.stringify({...body,action:'captureDirect',key,trainerId})
    });
    return mutateBattle(db,member,accountId,battleId,synthReq,notify,sceneChanged);
  }
  return captureStandaloneWild(db,member,accountId,body,notify,sceneChanged);
}

async function captureStandaloneWild(
  db:D1Database,
  member:Member,
  accountId:string,
  body:Body,
  notify:(tags:string[])=>void,
  sceneChanged:()=>void
){
  const pokemonId=typeof body.pokemonId==='number'&&Number.isSafeInteger(body.pokemonId)&&body.pokemonId>0?body.pokemonId:0;
  const trainerId=typeof body.trainerId==='number'&&Number.isSafeInteger(body.trainerId)&&body.trainerId>0?body.trainerId:0;
  if(!pokemonId||!trainerId)fail(400,'INVALID_CAPTURE_REQUEST');
  if(body.reserve!==undefined&&typeof body.reserve!=='boolean')fail(400,'INVALID_CAPTURE_RESERVE');
  const reserve=body.reserve===true;
  let happiness:number|null=null;
  if(body.happiness!==undefined&&body.happiness!==null){
    if(typeof body.happiness!=='number'||!Number.isInteger(body.happiness)||body.happiness<0||body.happiness>5)fail(400,'INVALID_CAPTURE_REQUEST');
    happiness=body.happiness;
  }
  let loyalty:number|null=null;
  if(body.loyalty!==undefined&&body.loyalty!==null){
    if(typeof body.loyalty!=='number'||!Number.isInteger(body.loyalty)||body.loyalty<0||body.loyalty>5)fail(400,'INVALID_CAPTURE_REQUEST');
    loyalty=body.loyalty;
  }
  let pokeballItemId:number|null=null;
  if(body.pokeballItemId!==undefined&&body.pokeballItemId!==null){
    if(typeof body.pokeballItemId!=='number'||!Number.isSafeInteger(body.pokeballItemId)||body.pokeballItemId<1)
      fail(400,'INVALID_POKEBALL','Seleziona una Poké Ball del catalogo.');
    pokeballItemId=body.pokeballItemId;
  }
  const campaign=member.campaignId;
  const ready=await db.prepare("SELECT count(*) n FROM imports WHERE name IN ('adminPokemon','wildProfiles')")
    .first<number>('n');
  if((ready??0)<2)fail(503,'ROSTER_IMPORT_REQUIRED');
  const ball=pokeballItemId===null?null:await db.prepare('SELECT item,name,image_url FROM pokeball_catalog WHERE item=?')
    .bind(pokeballItemId).first<{item:number;name:string;image_url:string|null}>();
  if(pokeballItemId!==null&&!ball)fail(400,'INVALID_POKEBALL','Seleziona una Poké Ball del catalogo.');
  const owner=await db.prepare(`SELECT t.name,t.trnrCode,r.revision,r.state,
      coalesce(CAST(ts.summary->>'$.is_archived' AS INTEGER),0) archived
    FROM trainers t JOIN roster r ON r.campaign=t.campaign AND r.trainer=t.id
    LEFT JOIN trainer_sheets ts ON ts.campaign=t.campaign AND ts.trainer=t.id
    WHERE t.campaign=? AND t.id=?`).bind(campaign,trainerId)
    .first<{name:string;trnrCode:string|null;revision:number;state:string;archived:number}>();
  if(!owner)fail(404,'CAPTURE_TRAINER_UNAVAILABLE','Allenatore non disponibile.');
  if(owner.archived)fail(409,'CAPTURE_TRAINER_UNAVAILABLE','Allenatore archiviato.');
  const wild=await db.prepare(`SELECT a.card,w.profile,w.rank_index,w.porygon,w.blocked,
      h.trainer holderTrainer,p.pokemon hasProfile,
      EXISTS(SELECT 1 FROM pokemon_training_locks l WHERE l.campaign=a.campaign AND l.pokemon=a.pokemon) trainingLocked,
      EXISTS(SELECT 1 FROM battle_encounters e,json_each(e.state_json,'$.participants') ep
        WHERE e.campaign=a.campaign
          AND (e.status IN ('draft','active','paused') OR (e.status='ended' AND json_extract(e.state_json,'$.sceneEnded') IS 0))
          AND (CAST(ep.value->>'$.pokemonId' AS INTEGER)=a.pokemon
            OR (ep.value->>'$.kind'='pokemon' AND CAST(ep.value->>'$.sourceId' AS INTEGER)=a.pokemon))) inOpenBattle,
      EXISTS(SELECT 1 FROM scene_battle_subjects s
        WHERE s.campaign=a.campaign
          AND ((s.kind='pokemon' AND s.subject=a.pokemon) OR (s.kind='trainer' AND s.subject=?))) inSceneBattle
    FROM admin_pokemon a
    LEFT JOIN wild_profiles w ON w.campaign=a.campaign AND w.pokemon=a.pokemon
    LEFT JOIN holders h ON h.campaign=a.campaign AND h.pokemon=a.pokemon
    LEFT JOIN profiles p ON p.campaign=a.campaign AND p.pokemon=a.pokemon
    WHERE a.campaign=? AND a.pokemon=?`).bind(trainerId,campaign,pokemonId)
    .first<{card:string;profile:string|null;rank_index:number|null;porygon:number|null;blocked:string|null;
      holderTrainer:number|null;hasProfile:number|null;trainingLocked:number;inOpenBattle:number;inSceneBattle:number}>();
  if(!wild)fail(404,'POKEMON_NOT_AVAILABLE','Pokémon non disponibile.');
  const card=JSON.parse(wild.card) as Record<string,unknown>;
  // holders/profiles sono la fonte autorevole della proprietà; il card è solo specchio
  // denormalizzato e un riflesso residuo (es. allenatore residuo eliminato) non deve
  // bloccare la cattura di un Pokémon realmente selvatico.
  if(wild.holderTrainer!==null||wild.hasProfile!==null)
    fail(409,'POKEMON_ALREADY_OWNED','Il Pokémon non è più selvatico.');
  if(!wild.profile||wild.porygon===null)fail(409,'WILD_POKEMON_UNAVAILABLE');
  requireCapturable({pokemon:pokemonId,profile:wild.profile,card:wild.card,porygon:wild.porygon,blocked:wild.blocked});
  if(wild.trainingLocked)fail(409,'POKEMON_LOCKED','Scheda temporaneamente bloccata.');
  if(wild.inOpenBattle||wild.inSceneBattle)fail(409,'BATTLE_SCENE_OPEN','Chiudi la scena di combattimento prima della cattura manuale.');
  const rosterState=JSON.parse(owner.state) as RosterState;
  if(rosterState.pokemon.some(p=>p.values.dbId===pokemonId))fail(409,'ROSTER_STALE');
  const group=rosterState.pokemon.filter(mon=>Boolean(mon.values.isReserve)===reserve);
  const slotNumber=group.reduce((last,mon)=>Math.max(last,mon.values.slotNumber??0),group.length)+1;
  if(!Number.isSafeInteger(slotNumber))fail(409,'ROSTER_STALE');
  if(!reserve&&(group.length>=6||slotNumber>6))fail(409,'TEAM_FULL','Squadra piena. Usa la riserva.');
  const wildProfile=JSON.parse(wild.profile) as Record<string,unknown>;
  const pokemonName=String(wildProfile.name||card.name||'Pokémon');
  const version=crypto.randomUUID();
  const prevBattleProfile=card.battleProfile&&typeof card.battleProfile==='object'&&!Array.isArray(card.battleProfile)
    ?card.battleProfile as Record<string,unknown>:{};
  const nextHappiness=happiness!==null?String(happiness):(card.happiness??null);
  const nextLoyalty=loyalty!==null?String(loyalty):(card.loyalty??null);
  const updatedCard:Record<string,unknown>={
    ...card,
    trainerId,
    trainerName:owner.name,
    trnrCode:owner.trnrCode??null,
    isReserve:reserve,
    slotNumber,
    heldInventoryId:null,
    heldItemId:null,
    heldItemName:null,
    ...(ball?{pokeballItemId:ball.item,pokeballName:ball.name,pokeballImageUrl:ball.image_url??null}:{}),
    happiness:nextHappiness,
    loyalty:nextLoyalty,
    battleProfile:{...prevBattleProfile,state:'catturato'},
    progressionVersion:version
  };
  const profileObj:Record<string,unknown>={...wildProfile,dbId:pokemonId};
  delete profileObj.masterNotes;
  delete profileObj.battleProfile;
  Object.assign(profileObj,{
    isReserve:reserve,
    slotNumber,
    heldInventoryId:null,
    heldItemId:null,
    heldItemName:null,
    ...(ball?{pokeballItemId:ball.item,pokeballName:ball.name,pokeballImageUrl:ball.image_url??null}:{}),
    ...(nextHappiness!==null?{happiness:nextHappiness}:{}),
    ...(nextLoyalty!==null?{loyalty:nextLoyalty}:{}),
    progressionVersion:version
  });
  const entry=wildEntry(wild.profile,!!wild.porygon) as unknown as RosterPokemon;
  Object.assign(entry.values,{
    slotNumber,
    isReserve:reserve,
    heldInventoryId:null,
    heldItemId:null,
    heldItemName:null,
    heldEquipment:null,
    ...(ball?{pokeballItemId:ball.item,pokeballName:ball.name,pokeballImageUrl:ball.image_url??null}:{}),
    ...(happiness!==null?{happiness}:{}),
    ...(loyalty!==null?{loyalty}:{}),
    progressionVersion:version
  });
  rosterState.pokemon.push(entry);
  const speciesId=typeof card.speciesId==='number'&&Number.isSafeInteger(card.speciesId)&&card.speciesId>0
    ?card.speciesId
    :typeof wildProfile.speciesId==='number'&&Number.isSafeInteger(wildProfile.speciesId)&&wildProfile.speciesId>0
      ?wildProfile.speciesId:null;
  const scene=await planTeamScene(db,campaign,[{id:pokemonId,name:pokemonName,trainer:trainerId,reserve}]);
  const guard="EXISTS(SELECT 1 FROM admin_pokemon WHERE campaign=? AND pokemon=? AND card->>'$.progressionVersion'=?)";
  const guardArgs=[campaign,pokemonId,version];
  const writes:D1PreparedStatement[]=[
    db.prepare(`UPDATE admin_pokemon SET card=?
      WHERE campaign=? AND pokemon=? AND card=?
        AND EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE account=? AND campaignId=? AND role='master' AND revision=? AND status='active')
        AND EXISTS(SELECT 1 FROM trainers t JOIN roster r ON r.campaign=t.campaign AND r.trainer=t.id
          LEFT JOIN trainer_sheets ts ON ts.campaign=t.campaign AND ts.trainer=t.id
          WHERE t.campaign=? AND t.id=? AND r.revision=? AND coalesce(CAST(ts.summary->>'$.is_archived' AS INTEGER),0)=0)
        AND EXISTS(SELECT 1 FROM wild_profiles w WHERE w.campaign=? AND w.pokemon=? AND w.profile=? AND w.blocked IS NULL)
        AND NOT EXISTS(SELECT 1 FROM holders h WHERE h.campaign=? AND h.pokemon=?)
        AND NOT EXISTS(SELECT 1 FROM profiles p WHERE p.campaign=? AND p.pokemon=?)
        AND NOT EXISTS(SELECT 1 FROM pokemon_training_locks l WHERE l.campaign=? AND l.pokemon=?)
        AND NOT EXISTS(SELECT 1 FROM battle_encounters e,json_each(e.state_json,'$.participants') ep
          WHERE e.campaign=? AND e.status='ended' AND json_extract(e.state_json,'$.sceneEnded') IS 0
            AND (CAST(ep.value->>'$.pokemonId' AS INTEGER)=?
              OR (ep.value->>'$.kind'='pokemon' AND CAST(ep.value->>'$.sourceId' AS INTEGER)=?)))
        AND ${teamUnlockedSQL}
        AND ${scene.guard}`)
      .bind(
        JSON.stringify(updatedCard),campaign,pokemonId,wild.card,
        accountId,campaign,member.revision,
        campaign,trainerId,owner.revision,
        campaign,pokemonId,wild.profile,
        campaign,pokemonId,
        campaign,pokemonId,
        campaign,pokemonId,
        campaign,pokemonId,pokemonId,
        ...teamLockArgs(campaign,null,trainerId,pokemonId),
        ...scene.params
      ),
    db.prepare(`INSERT INTO holders(campaign,trainer,pokemon,name,blocked) SELECT ?,?,?,?,NULL WHERE ${guard}`)
      .bind(campaign,trainerId,pokemonId,pokemonName,...guardArgs),
    db.prepare(`INSERT INTO profiles(campaign,pokemon,rank_index,porygon,profile,master_notes) SELECT ?,?,?,?,?,? WHERE ${guard}`)
      .bind(campaign,pokemonId,wild.rank_index,wild.porygon,JSON.stringify(profileObj),
        typeof card.masterNotes==='string'?card.masterNotes:null,...guardArgs),
    db.prepare(`DELETE FROM wild_profiles WHERE campaign=? AND pokemon=? AND ${guard}`)
      .bind(campaign,pokemonId,...guardArgs),
    db.prepare(`UPDATE roster SET revision=revision+1,state=? WHERE campaign=? AND trainer=? AND ${guard}`)
      .bind(JSON.stringify(rosterState),campaign,trainerId,...guardArgs),
  ];
  if(happiness!==null){
    writes.push(db.prepare(`INSERT INTO pokemon_happiness_baseline SELECT ?,?,? WHERE ${guard}
      ON CONFLICT(campaign,pokemon) DO UPDATE SET score=excluded.score`).bind(campaign,pokemonId,happiness,...guardArgs));
  }
  if(speciesId!==null){
    writes.push(db.prepare(`INSERT INTO pokedex(campaign,trainer,species,seen,caught)
      SELECT ?,?,id,1,1 FROM species WHERE id=? AND ${guard}
      ON CONFLICT(campaign,trainer,species) DO UPDATE SET seen=1,caught=1`)
      .bind(campaign,trainerId,speciesId,...guardArgs));
  }
  writes.push(
    db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE ${guard}`)
      .bind(campaign,accountId,`battle_capture/${pokemonId}/${trainerId}`,...guardArgs),
    ...scene.writes
  );
  const [claimed]=await db.batch(writes);
  if(!claimed.meta.changes)fail(409,'CAPTURE_CONFLICT','Verifica incontri aperti e aggiorna la scheda prima di registrare la cattura.');
  notify(['master',String(trainerId)]);
  sceneChanged();
  return {captured:true,pokemonDbId:pokemonId,trainerId,slotNumber,isReserve:reserve};
}

async function captureContract(db:D1Database,campaign:string,item:number){
  const raw=await db.prepare('SELECT profile FROM battle_capture_catalog WHERE campaign=? AND item=?')
    .bind(campaign,item).first<string>('profile');
  const parsed=parseItemTriggerProfile(raw,'capture');
  if(parsed.status==='absent')return null;
  if(parsed.status!=='ok')fail(501,'CAPTURE_PROFILE_UNSUPPORTED');
  return parsed.profile;
}

async function prepareBallThrow(db:D1Database,campaign:string,state:BattleState,p:BattleParticipant,raw:unknown){
  if(!p.trainerId||p.isPokemon)fail(400,'CAPTURE_TRAINER_REQUIRED');
  const row=await db.prepare(`SELECT ${profileColumns} FROM roster r ${profileJoins} WHERE r.campaign=? AND r.trainer=?`)
    .bind(campaign,p.trainerId).first<RollProfile>();
  const card=row&&trainerRollSheet(row,String(p.trainerId));
  if(!card?.stats)fail(409,'TRAINER_PROFILE_MISSING');
  const skill=trainerSkillEntries(card).find(s=>s.key==='throw')?.value??0;
  const pool=Math.max(card.stats.strength??0,card.stats.dexterity??0)+skill;
  const input:Body=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw as Body:{};
  const difficulty=input.difficulty??1;
  if(typeof difficulty!=='number'||!Number.isInteger(difficulty)||difficulty<1||difficulty>100)fail(400,'INVALID_ROLL_VALUE');
  if(!state.combatRules.autoRoll&&(input.mode??'successes')==='successes'&&
    (typeof input.successes!=='number'||input.successes>pool))fail(400,'INVALID_THROW_SUCCESSES');
  return {...(state.combatRules.autoRoll?{mode:'digital'}:input),pool,difficulty:Math.max(difficulty,reservedActions(state,p.key)+1),
    automatic:0,chanceDie:false,ignorePain:false,formula:'Forza o Destrezza + Lancio'};
}

function queueBall(state:BattleState,queue:'roundBalls'|'recoverableBalls',trainer:number,ball:BagItem){
  if(!ball.itemId||!ball.name)fail(409,'CAPTURE_BALL_CHANGED');
  const item:ComponentSnapshot={...ball as ComponentSnapshot,itemId:ball.itemId,name:ball.name,
    section:ball.section||'BORSA',isStackable:(ball as ComponentSnapshot).isStackable??true};
  (state[queue]??=[]).push({trainer,inventory:ball.dbId,item});
}

async function recoveryBag(db:D1Database,campaign:string,trainer:number){
  const tx=mutationStates.get(db)!;
  let bag=tx.bags.get(trainer);
  if(!bag){
    const row=await db.prepare('SELECT token,items FROM bags WHERE campaign=? AND trainer=?')
      .bind(campaign,trainer).first<{token:string;items:string}>();
    if(!row)fail(409,'BAG_NOT_AVAILABLE');
    bag={token:row.token,items:JSON.parse(row.items)};
    tx.bags.set(trainer,bag);
  }
  return bag;
}

// Harvest is a closeout event. Keep the consumed snapshot even if the holder leaves the field.
async function restoreHarvest(db:D1Database,campaign:string,state:BattleState,events:Record<string,unknown>[]){
  const tx=mutationStates.get(db)!;
  for(const {trainer,holder,inventory,item,equipment} of state.harvest??[]){
    const bag=await recoveryBag(db,campaign,trainer);
    let entry=bag.items.find(i=>i.dbId===inventory&&i.itemId===item.itemId&&i.name===item.name);
    if(entry){
      entry.quantity++;
      entry.availableQuantity=(entry.availableQuantity??(entry.quantity-1-(entry.equippedTo?.length??0)))+1;
    }else{
      appendInventory({trainer,...bag} as Parameters<typeof appendInventory>[0],item,1,null);
      entry=bag.items[bag.items.length-1];
    }
    const roster=tx.rosters.get(trainer)??await loadRoster(db,campaign,trainer);
    const mon=roster?.state.pokemon.find(m=>m.values.dbId===holder)?.values;
    if(roster&&mon&&!mon.heldInventoryId&&!mon.heldItemId&&!mon.heldItemName&&
        !bag.items.some(i=>i.equippedTo?.some(e=>e.pokemonId===holder))){
      tx.rosters.set(trainer,roster);
      (entry.equippedTo??=[]).push({pokemonId:holder,name:mon.name??mon.species??'Pokémon'});
      entry.availableQuantity=entry.availableQuantity!-1;
      Object.assign(mon,{heldInventoryId:entry.dbId,heldItemId:item.itemId,heldItemName:item.name,heldEquipment:equipment??null});
      const p=state.participants['p:'+holder];
      if(p?.trainerId===trainer)p.heldItem=item.name;
    }
    events.push({kind:'held',trainerId:trainer,label:'Coglibacche · '+item.name+' recuperata',public:false});
  }
  delete state.harvest;
}

// Exchanges are encounter-local. Inventory debits always address the original equipped unit.
function heldOwner(state:BattleState,p:BattleParticipant){
  const key=state.heldSources?.[p.key];
  const owner=key?state.participants[key]:p;
  if(!owner)fail(409,'BATTLE_HELD_CHANGED');
  return owner;
}
async function moveItemCard(db:D1Database,campaign:string,state:BattleState,p:BattleParticipant){
  const owner=heldOwner(state,p);
  const card=p.heldItem?await actorValues(db,campaign,owner):undefined;
  if(p.heldItem&&(!card?.heldItemId||card.heldItemName!==p.heldItem))fail(409,'BATTLE_HELD_CHANGED');
  const category=card?.heldItemId?await db.prepare('SELECT category FROM scene_loot_catalog WHERE item=?').bind(card.heldItemId).first<string>('category'):null;
  return {dbId:p.pokemonId,trainerId:p.trainerId,hpCurrent:p.hpCurrent??0,hpMax:p.hpMax??0,abilities:p.abilities,
    inventoryOwner:owner.trainerId,originalHolder:owner.pokemonId,heldItemName:p.heldItem,heldItemId:card?.heldItemId,
    heldInventoryId:card?.heldInventoryId,categories:category?[category]:[],
    isMegaEquipment:isMegaItemCategory(category??'')||isMegaDeviceName(p.heldItem??'')};
}

async function displaceHeld(db:D1Database,campaign:string,state:BattleState,source:BattleParticipant,
  target:BattleParticipant,id:string,mode:'lost'|'destroyed',onField:boolean){
  if(!target.heldItem||!target.pokemonId)return;
  const owner=heldOwner(state,target);
  const card=await actorValues(db,campaign,owner);
  if(!card?.heldItemId||card.heldItemName!==target.heldItem)fail(409,'BATTLE_HELD_CHANGED');
  const category=await db.prepare('SELECT category FROM scene_loot_catalog WHERE item=?').bind(card.heldItemId).first<string>('category');
  if(isItemMoveProtected({card:{abilities:target.abilities},item:{heldItemName:target.heldItem},
    categories:category?[category]:[],isMegaEquipment:isMegaItemCategory(category??'')||isMegaDeviceName(target.heldItem),
    breaker:hasAbility(source,'mold-breaker','rompiforma','teravolt','turboblaze','piroturbina')}))return;
  const name=target.heldItem;
  const field=mode==='lost'&&onField;
  const event=id+':'+target.key;
  if(state.fieldItems?.[event])fail(409,'FIELD_ITEM_CHANGED');
  if(!owner.trainerId||!card.heldInventoryId)fail(409,'BATTLE_HELD_UNLINKED','Verifica lo strumento del portatore.');
  const trainer=owner.trainerId,inventory=card.heldInventoryId;
  const items=(await recoveryBag(db,campaign,trainer)).items;
  const item=items.find(i=>i.dbId===inventory);
  if(!item||item.itemId!==card.heldItemId||item.name!==name||item.quantity<1)fail(409,'BATTLE_HELD_CHANGED');
  if(field){
    const snapshot:ComponentSnapshot={...item as ComponentSnapshot,name,itemId:card.heldItemId,section:item.section??'BORSA',
      isStackable:(item as ComponentSnapshot).isStackable??true,quantity:1,equippedTo:[],units:item.units?.slice(0,1)??[]};
    (state.fieldItems??={})[event]={trainer,inventory,item:snapshot,team:target.team};
  }
  if(mode==='destroyed'||field)await consumeEquippedHeld(db,campaign,state,target);
  else{
    const index=item.equippedTo?.findIndex(e=>e.pokemonId===owner.pokemonId)??-1;
    if(index<0)fail(409,'BATTLE_HELD_CHANGED');
    item.equippedTo!.splice(index,1);
    item.availableQuantity=(item.availableQuantity??0)+1;
    const mon=mutationStates.get(db)!.rosters.get(trainer)?.state.pokemon.find(m=>m.values.dbId===owner.pokemonId);
    if(!mon)fail(409,'BATTLE_HELD_CHANGED');
    Object.assign(mon.values,{heldInventoryId:null,heldItemId:null,heldItemName:null,heldEquipment:null});
    delete target.heldItem;
    if(state.heldSources)state.heldSources[target.key]=null;
  }
  return name+(field?' · recuperabile sul campo':mode==='destroyed'?' · distrutto':' · perso, unità conservata');
}

async function recoverFieldItem(db:D1Database,campaign:string,state:BattleState,event:string){
  const record=state.fieldItems?.[event];
  if(!record)fail(409,'FIELD_ITEM_CHANGED');
  const {trainer,item}=record;
  const current=await recoveryBag(db,campaign,trainer);
  appendInventory({trainer,...current} as Parameters<typeof appendInventory>[0],item,1,item.maxUses??null);
  const added=current.items.at(-1)!;
  added.units=item.units??[];
  added.usedCount=added.units[0]?.usedCount??item.usedCount??0;
  delete state.fieldItems![event];
  return item.name;
}

async function restoreBalls(db:D1Database,campaign:string,state:BattleState,queue:'roundBalls'|'recoverableBalls',
  events:Record<string,unknown>[]){
  const balls=state[queue];
  if(!balls?.length)return;
  for(const {trainer,inventory,item} of balls){
    if(!Number.isSafeInteger(trainer)||!Number.isSafeInteger(inventory)||!item?.itemId||!item.name)
      fail(409,'INVALID_CAPTURE_LEDGER');
    const bag=await recoveryBag(db,campaign,trainer);
    const original=bag.items.find(i=>i.dbId===inventory&&i.itemId===item.itemId&&i.name===item.name);
    if(original){
      original.quantity++;
      if(original.availableQuantity!==undefined)original.availableQuantity++;
    }else{
      appendInventory({trainer,...bag} as Parameters<typeof appendInventory>[0],item,1,null);
    }
    events.push({kind:'capture',trainerId:trainer,label:item.name+' recuperata',public:false});
  }
  delete state[queue];
}

async function captureDestination(db:D1Database,campaign:string,trainerId:number,requested:unknown){
  if(!Number.isSafeInteger(trainerId)||trainerId<=0)fail(400,'CAPTURE_TRAINER_REQUIRED');
  if(requested!==undefined&&typeof requested!=='boolean')fail(400,'INVALID_CAPTURE_RESERVE');
  const reserve=requested===true;
  const tx=mutationStates.get(db);
  if(!tx)fail(409,'BATTLE_TRANSACTION_REQUIRED');
  const loaded=tx.rosters.get(trainerId)??await loadRoster(db,campaign,trainerId);
  if(!loaded)fail(409,'CAPTURE_TRAINER_UNAVAILABLE');
  const group=loaded.state.pokemon.filter(mon=>Boolean(mon.values.isReserve)===reserve);
  const slotNumber=group.reduce((last,mon)=>Math.max(last,mon.values.slotNumber??0),group.length)+1;
  if(!Number.isSafeInteger(slotNumber))fail(409,'ROSTER_STALE');
  if(!reserve&&slotNumber>6)fail(409,'TEAM_FULL','Squadra piena. Usa la riserva.');
  return {tx,loaded,trainerId,reserve,slotNumber};
}

async function addCapturedPokemonToRoster(
  db:D1Database,campaign:string,
  destination:Awaited<ReturnType<typeof captureDestination>>,
  target:BattleParticipant,
  happiness:number,
  loyalty:number,
  ball?:BagItem
):Promise<number>{
  const {tx,loaded,trainerId,reserve,slotNumber}=destination;
  if(target.speciesId){
    tx.writes.push({sql:`INSERT INTO pokedex(campaign,trainer,species,seen,caught)
      SELECT ?,?,id,1,1 FROM species WHERE id=?`,args:[campaign,trainerId,target.speciesId],
      suffix:' ON CONFLICT(campaign,trainer,species) DO UPDATE SET seen=1,caught=1'});
  }
  if(target.pokemonId){
    const row=requireCapturable(tx.wild.get(target.pokemonId));
    if(loaded.state.pokemon.some(p=>p.values.dbId===row.pokemon))fail(409,'ROSTER_STALE');
    const {entry,owner,scene}=await planWildCapture(db,campaign,row,trainerId,reserve,tx.writes);
    tx.captureScene=scene;
    Object.assign(entry.values,{slotNumber,isReserve:reserve,happiness,loyalty,
      heldInventoryId:null,heldItemId:null,heldItemName:null,heldEquipment:null,
      ...(ball?{pokeballItemId:ball.itemId,pokeballName:ball.name}:{})});
    loaded.state.pokemon.push(entry);
    tx.rosters.set(trainerId,loaded);
    target.trainerId=trainerId;
    target.owner=owner.name;
    target.isPlayer=owner.trainerType==='PG';
    return row.pokemon;
  }
  const newDbId=4294967296+crypto.getRandomValues(new Uint32Array(1))[0];
  const parts=(target.types??'').split(/[\s/,;|]+/).filter(Boolean);
  loaded.state.pokemon.push({
    mega:false,
    values:{
      ...(ball?{pokeballItemId:ball.itemId,pokeballName:ball.name}:{}),
      dbId:newDbId,name:target.name,species:target.species||target.name,
      ...(target.speciesId?{speciesId:target.speciesId}:{}),
      ...(target.rank?{rank:target.rank}:{}),
      type1:parts[0]??'normal',...(parts[1]?{type2:parts[1]}:{}),
      hpCurrent:target.hpCurrent??0,hpMax:target.hpMax??6,
      willCurrent:target.willCurrent??0,willMax:target.willMax??4,
      def:target.defense??1,spd:target.specialDefense??1,
      isReserve:reserve,slotNumber,happiness,loyalty
    }
  });
  tx.rosters.set(trainerId,loaded);
  return newDbId;
}

function isPerTargetHook(h:MoveHook){
  switch(h.kind){
    case 'drain': case 'heal-block': case 'psychic-noise': case 'pursuit': case 'spit-up': case 'pain-split':
      return true;
    case 'heal-percent': case 'wish': case 'healing-wish': case 'lunar-dance': case 'purify':
    case 'stat-stage': case 'apply-condition': case 'clear-condition':
      return h.target==='target';
    default: return false;
  }
}

async function executeMoveHooks(
  db:D1Database,
  campaign:string,
  state:BattleState,
  attacker:BattleParticipant|undefined,
  target:BattleParticipant|undefined,
  hooks:MoveHook[],
  damageDealt:number,
  eventsOut:Record<string,unknown>[]
):Promise<void>{
  for(const hook of hooks){
    const recipient=hook.target==='target'?target:attacker;
    if(hook.kind==='drain'&&attacker&&damageDealt>0){
      const ooze=target&&target.team!==attacker.team&&planLiquidOoze({source:attacker,target,
        attacker:{abilities:attacker.abilities,hpCurrent:attacker.hpCurrent??0},lost:damageDealt,
        rules:{mechanicsProfile:{mechanics:[{kind:'drain'}]}}});
      if(ooze){
        const hit=await applyParticipantHpDelta(db,campaign,state,attacker,ooze.delta);
        eventsOut.push({kind:'hook',key:attacker.key,label:attacker.publicName+' · Melma '+hit.delta+' PS',applied:hit});
        continue;
      }
      const raw=Math.floor(damageDealt*(hook.ratio??0.5));
      const heal=await closeoutHeal(db,campaign,state,attacker,raw);
      if(heal>0){
        eventsOut.push({kind:'hook',label:`${attacker.publicName}: recupera ${heal} PS (drenaggio)`,key:attacker.key});
      }
    }else if(hook.kind==='recoil'&&attacker&&damageDealt>0){
      const raw=Math.max(1,hook.value??Math.floor(damageDealt*(hook.ratio??0.33)));
      await applyParticipantHpDelta(db,campaign,state,attacker,-raw);
      eventsOut.push({kind:'hook',label:`${attacker.publicName}: ${raw} danni da contraccolpo`,key:attacker.key});
    }else if(hook.kind==='heal-percent'&&recipient){
      const raw=hook.value??Math.max(1,Math.round((recipient.hpMax??0)*(hook.ratio??0.5)));
      const heal=await allowedHealAmount(db,campaign,recipient,state,raw);
      if(heal>0){
        await applyParticipantHpDelta(db,campaign,state,recipient,heal);
        eventsOut.push({kind:'hook',label:`${recipient.publicName}: recupera ${heal} PS`,key:recipient.key});
      }
    }else if((hook.kind==='wish'||hook.kind==='healing-wish'||hook.kind==='lunar-dance')&&recipient){
      const fx=ensureCombatEffect(state,recipient.key);
      fx.wish={round:state.round+(hook.rounds??1),amount:hook.value??Math.max(1,Math.round((recipient.hpMax??6)*(hook.ratio??0.5)))};
      eventsOut.push({kind:'hook',label:`${recipient.publicName}: cura ritardata al round ${fx.wish.round}`,key:recipient.key});
    }else if((hook.kind==='aqua-ring'||hook.kind==='ingrain')&&attacker){
      const fx=ensureCombatEffect(state,attacker.key);
      if(hook.kind==='aqua-ring')fx.aquaRing=true;
      else{fx.ingrain=true;attacker.trapped=true;}
      eventsOut.push({kind:'hook',label:`${attacker.publicName}: rigenerazione attiva`,key:attacker.key});
    }else if((hook.kind==='heal-block'||hook.kind==='psychic-noise')&&target){
      const fx=ensureCombatEffect(state,target.key);
      fx.healBlockedUntil=state.round+(hook.rounds??2);
      eventsOut.push({kind:'hook',label:`${target.publicName}: cure bloccate fino al round ${fx.healBlockedUntil}`,key:target.key});
    }else if(hook.kind==='purify'&&recipient){
      const removed=Object.keys(state.conditions[recipient.key]??{}).length;
      state.conditions[recipient.key]={};
      if(removed>0&&hook.ratio){
        const heal=await allowedHealAmount(db,campaign,recipient,state,Math.max(1,Math.round((recipient.hpMax??0)*hook.ratio)));
        if(heal>0)await applyParticipantHpDelta(db,campaign,state,recipient,heal);
      }
      eventsOut.push({kind:'hook',label:`${recipient.publicName}: purificato (${removed} condizioni)`,key:recipient.key});
    }else if(hook.kind==='stat-stage'&&recipient&&hook.stat){
      const fx=ensureCombatEffect(state,recipient.key);
      fx.statStages??={};
      const delta=hook.value??1;
      fx.statStages[hook.stat]=clampStatStage((fx.statStages[hook.stat]??0)+delta);
      eventsOut.push({kind:'hook',label:`${recipient.publicName}: ${hook.stat.toUpperCase()} ${delta>=0?'+':''}${delta}`,key:recipient.key});
    }else if(hook.kind==='apply-condition'&&recipient&&hook.condition){
      const added=await addConditionWithEscalation(db,campaign,state,recipient.key,hook.condition,hook.label||'Mossa');
      if(added)eventsOut.push({kind:'condition',label:`${recipient.publicName}: ${added.label}`,key:recipient.key});
    }else if(hook.kind==='clear-condition'&&recipient&&hook.condition&&state.conditions[recipient.key]){
      delete state.conditions[recipient.key][hook.condition];
      eventsOut.push({kind:'condition',label:`${recipient.publicName}: rimossa ${hook.condition}`,key:recipient.key});
    }else if(hook.kind==='set-weather'||hook.kind==='set-terrain'||hook.kind==='set-screen'||hook.kind==='trick-room'){
      const kind=hook.kind==='set-weather'?'weather':hook.kind==='set-terrain'?'terrain':hook.kind==='set-screen'?'screen':'trick-room';
      const preset=hook.presetId?CORE_FIELD_PRESETS.find(p=>p.id===hook.presetId):undefined;
      if(kind==='weather'||kind==='terrain'){
        for(const [ek,ev] of Object.entries(state.effects)){
          if(ev.kind===kind)delete state.effects[ek];
        }
      }
      const ek=hook.presetId||kind;
      state.effects[ek]={
        key:ek,presetId:hook.presetId||kind,name:hook.name||preset?.label||ek,kind,
        rounds:hook.rounds??4,team:kind==='screen'?(attacker?.team??''):'',secret:false
      };
      eventsOut.push({kind:'field',label:`Campo: ${state.effects[ek].name}`,public:true});
    }else if(hook.kind==='protect'&&attacker){
      ensureCombatEffect(state,attacker.key).protectedRound=state.round;
      eventsOut.push({kind:'hook',label:`${attacker.publicName}: protetto per il round`,key:attacker.key});
    }else if(hook.kind==='substitute'&&attacker){
      const cost=hook.value??2;
      if((attacker.hpCurrent??0)>cost){
        await applyParticipantHpDelta(db,campaign,state,attacker,-cost);
        ensureCombatEffect(state,attacker.key).decoyHp=cost;
        eventsOut.push({kind:'hook',label:`${attacker.publicName}: crea Sostituto (${cost} PS)`,key:attacker.key});
      }
    }else if(hook.kind==='pursuit'&&target){
      state.pursuitMarks[target.key]=true;
      eventsOut.push({kind:'hook',label:`${target.publicName}: marcato da Inseguimento`,key:target.key});
    }else if(hook.kind==='lucky-chant'&&attacker){
      ensureCombatEffect(state,attacker.key).luckyChantRound=state.round+(hook.rounds??3);
      eventsOut.push({kind:'hook',label:`${attacker.publicName}: Fortuncanto attivo`,key:attacker.key});
    }else if(hook.kind==='stockpile'&&attacker){
      const fx=ensureCombatEffect(state,attacker.key);
      fx.stockpile=Math.min(3,(fx.stockpile??0)+1);
      eventsOut.push({kind:'hook',label:`${attacker.publicName}: Accumulo x${fx.stockpile}`,key:attacker.key});
    }else if(hook.kind==='swallow'&&attacker){
      const fx=ensureCombatEffect(state,attacker.key);
      const count=fx.stockpile??0;
      if(count>0){
        fx.stockpile=0;
        const heal=await allowedHealAmount(db,campaign,attacker,state,count*2);
        if(heal>0)await applyParticipantHpDelta(db,campaign,state,attacker,heal);
        eventsOut.push({kind:'hook',label:`${attacker.publicName}: Introenergia (+${heal} PS)`,key:attacker.key});
      }
    }else if(hook.kind==='spit-up'&&attacker&&target){
      const fx=ensureCombatEffect(state,attacker.key);
      const count=fx.stockpile??0;
      if(count>0){
        fx.stockpile=0;
        await applyParticipantHpDelta(db,campaign,state,target,-count);
        eventsOut.push({kind:'hook',label:`${target.publicName}: ${count} danni da Sfogo`,key:target.key});
      }
    }else if(hook.kind==='pain-split'&&attacker&&target){
      const avg=Math.max(1,Math.floor(((attacker.hpCurrent??0)+(target.hpCurrent??0))/2));
      const dA=avg-(attacker.hpCurrent??0),dT=avg-(target.hpCurrent??0);
      await applyParticipantHpDelta(db,campaign,state,attacker,dA);
      await applyParticipantHpDelta(db,campaign,state,target,dT);
      eventsOut.push({kind:'hook',label:`Malcomune: PS livellati a ${avg}`,key:attacker.key});
    }
  }
}

export async function mutateBattle(
  db:D1Database,
  member:Member,
  accountId:string,
  battleId:number,
  req:Request,
  notify:(tags:string[])=>void,
  sceneChanged:()=>void
){
  db=battleScope(db);
  const tx=mutationStates.get(db)!;
  const campaign=member.campaignId;
  const master=member.role==='master';
  const body=await readJson(req);
  const rosterChanges=tx.rosters;
  const fingerprint=await hash(JSON.stringify(Object.entries(body).sort(([a],[b])=>a.localeCompare(b))));
  const rawAction=typeof body.action==='string'?body.action:'';
  const action=rawAction==='ice_break'?'iceBreak':rawAction==='spend_will'?'will':rawAction;
  const requestId=typeof body.requestId==='string'&&/^[A-Za-z0-9_-]{8,80}$/.test(body.requestId)?body.requestId:null;

  if(requestId){
    const receipt=await db.prepare('SELECT response_json,actor_account,fingerprint FROM battle_request_receipts WHERE campaign=? AND battle=? AND request_id=?')
      .bind(campaign,battleId,requestId).first<{response_json:string;actor_account:string;fingerprint:string}>();
    if(receipt){
      if(receipt.actor_account!==accountId||receipt.fingerprint!==fingerprint)fail(409,'BATTLE_REQUEST_CONFLICT');
      return JSON.parse(receipt.response_json) as Record<string,unknown>;
    }
  }

  const row=await db.prepare('SELECT * FROM battle_encounters WHERE campaign=? AND id=?')
    .bind(campaign,battleId).first<BattleRow>();
  if(!row)fail(404,'BATTLE_NOT_AVAILABLE');
  if(!master){
    const mem=await db.prepare('SELECT 1 FROM battle_memberships WHERE campaign=? AND battle=? AND trainer=?')
      .bind(campaign,battleId,Number(member.trainerId??0)).first();
    if(!mem)fail(404,'BATTLE_NOT_AVAILABLE');
  }
  if(body.expectedRevision!==undefined&&body.expectedRevision!==row.revision){
    fail(409,'BATTLE_STALE','Incontro aggiornato in un’altra finestra.');
  }

  if(row.status==='ended'&&action!=='award'&&action!=='close_scene')fail(409,'BATTLE_ENDED','Combattimento concluso.');
  const state=hydrateState(row.state_json);
  tx.wild=await wildCards(db,campaign,wildIds(state.participants));
  wildVitals(tx.wild,campaign,state.participants);
  if(row.status!=='ended')await loadGas(db,campaign,state);
  await readEquipment(db,campaign,state,tx);
  const ambushPending=Object.values(state.pending).some(p=>p.kind==='ambush'||p.requestedBody?.kind==='ambush');
  const initialRound=state.round;
  const conditionsBefore=JSON.parse(JSON.stringify(state.conditions)) as BattleState['conditions'];
  const registeredBefore=new Set(Object.keys(state.participants));
  const activeBefore=new Set(Object.values(state.participants).filter(p=>p.active).map(p=>p.key));
  let status:BattleStatus=row.status;
  let name=row.name;
  const newEvents:Record<string,unknown>[]=[];
  let syncScene=false;
  if(status==='active'||status==='paused'){
    await syncZen(db,campaign,state,newEvents);
    await syncPowerConstruct(db,campaign,state,newEvents);
  }
  let megaGuard:(string|number)[]|undefined;
  let commanderChoice:{key:string;target:string}|undefined;
  let responsePayload:Record<string,unknown>={};

  if((state.ambush||ambushPending)&&(
    (['participant','add'].includes(action)&&(body.initiative!=null||body.rollInitiative||body.focus))||
    action==='reorder'||action==='finish_actions'))
    fail(409,'AMBUSH_IN_PROGRESS','Completa Imboscata prima di assegnare l’iniziativa o terminare le azioni.');
  if(Object.hasOwn(ALLOWED_STATUS_TRANSITIONS,action)){
    if(!master)fail(403,'MASTER_ONLY');
    if(!ALLOWED_STATUS_TRANSITIONS[action].includes(status))fail(409,'INVALID_STATUS_TRANSITION');
    if(action==='start'&&ambushPending)fail(409,'BATTLE_PENDING_ACTIONS','Risolvi le richieste prima di iniziare.');
    if((action==='start'||action==='resume')&&!abilitiesReady(state))
      fail(409,'BATTLE_ABILITIES_REQUIRED','Conferma una sola abilità per ogni Pokémon prima della lotta.');
    if(action==='end'&&Object.keys(state.pending).length)fail(409,'BATTLE_PENDING_ACTIONS','Risolvi o annulla le azioni ancora in attesa.');
    state.allowNormal=action==='pause'&&body.allowNormal===true;
    status=action==='start'||action==='resume'?'active':action==='pause'?'paused':'ended';
    if(action==='start'){
      await refreshTargetHp(db,campaign,state,()=>true);
      syncAbilityWeather(state,new Set(),newEvents);
      await resolveExtremeWeather(db,campaign,state,newEvents);
      applyRoundOrder(state,newEvents);
      state.activeKey=null;
    }
    if(status==='active'&&state.ambush)state.activeKey=state.ambush.source;
    else if(status==='active'&&!state.activeKey){
      state.activeKey=currentTurnOrder(state).find(k=>(state.participants[k].hpCurrent??0)>0)??null;
    }
    newEvents.push({kind:'status',label:`Incontro: ${status}`,public:true});
    syncScene=true;
  }else if(action==='select_ability'){
    if(status==='ended')fail(409,'BATTLE_ABILITIES_LOCKED');
    const pokemon=body.pokemonId,choice=body.abilityId;
    if(typeof pokemon!=='number'||!Number.isSafeInteger(pokemon)||pokemon<1||
      typeof choice!=='number'||!Number.isSafeInteger(choice)||choice<1)fail(400,'INVALID_ABILITY_SELECTION');
    const registered=Object.values(state.participants).find(p=>p.pokemonId===pokemon);
    const trainer=master?registered?.trainerId:Number(member.trainerId??0);
    const wild=tx.wild.get(pokemon);
    let trainerType:string|null=null;
    if(wild&&!master)fail(403,'FORBIDDEN_ABILITY_SELECTION');
    if(!wild){
      if(!trainer||(!master&&!Object.values(state.participants).some(p=>p.trainerId===trainer)))fail(403,'FORBIDDEN_PARTICIPANT');
      const owner=await db.prepare('SELECT trainerType FROM trainers WHERE campaign=? AND id=?').bind(campaign,trainer).first<{trainerType:string}>();
      if(!owner||(owner.trainerType==='PG'?(master||trainer!==Number(member.trainerId??0)):!master||!registered))
        fail(403,'FORBIDDEN_ABILITY_SELECTION');
      trainerType=owner.trainerType;
    }
    const loaded=trainer?await loadBattleRoster(db,campaign,trainer):null;
    const mon=wild?{values:battlePokemonValues(JSON.parse(wild.profile))}:loaded?.battlePokemon.find(p=>p.values.dbId===pokemon);
    if(!mon)fail(404,'POKEMON_NOT_FOUND');
    const options=battleAbilityOptions(mon.values.abilities);
    const plan=planSelectAbility({state,status,pokemonId:pokemon,abilityId:choice,
      actor:{id:accountId,role:member.role,trainer_id:master?null:trainer},
      pokemon:{id:pokemon,name:mon.values.name||'Pokémon',trainer_id:trainer??null,trainer_type:trainerType,options}});
    if(plan.status==='error')fail(plan.code,plan.code===409?'BATTLE_ABILITIES_LOCKED':plan.code===403?'FORBIDDEN_ABILITY_SELECTION':'ABILITY_NOT_POSSESSED',plan.reason);
    const selected=plan.nextAbilitySelections[pokemon];
    const ability=selected.ability;
    state.abilitySelections??={};
    state.abilitySelections[pokemon]={ability,selectedBy:String(selected.selectedBy)};
    if(registered){
      registered.abilityOptions=options;
      registered.abilities=abilitySlugs([ability]);
      if(registered.enterAfterChoice){
        registered.active=true;
        delete registered.enterAfterChoice;
        syncScene=true;
        newEvents.push({kind:'add',key:registered.key,label:'Ingresso: '+registered.publicName,public:registered.visible});
      }
    }
    // Bind the possessed option to the same roster revision at commit.
    if(trainer&&loaded)rosterChanges.set(trainer,loaded);
    newEvents.push({...plan.event,key:registered?.key});
    responsePayload={pokemonId:pokemon,abilityId:choice};
  }else if(action==='add'){
    if(!master)fail(403,'MASTER_ONLY');
    const kind=body.kind==='pokemon'?'pokemon':'trainer';
    const team=cleanText(body.team,40)||'squadra-a';
    const rawId=typeof body.sourceId==='number'?body.sourceId:typeof body.pokemonId==='number'?body.pokemonId:typeof body.trainerId==='number'?body.trainerId:0;
    let participant:BattleParticipant;
    if(rawId>0&&!body.custom){
      participant=await registeredParticipant(db,campaign,state,kind,rawId,team,body,status);
    }else{
      const cid=crypto.randomUUID().slice(0,8);
      const key=`npc:${cid}`;
      const label=cleanText(body.name||body.publicName,120);
      if(!label)fail(400,'INVALID_PARTICIPANT_NAME');
      const hpMax=typeof body.hpMax==='number'&&Number.isInteger(body.hpMax)&&body.hpMax>0?body.hpMax:6;
      const willMax=typeof body.willMax==='number'&&Number.isInteger(body.willMax)&&body.willMax>=0?body.willMax:4;
      participant={
        key,team,kind,sourceId:0,isPlayer:false,isPokemon:kind==='pokemon',
        trainerId:null,pokemonId:null,active:body.active!==false,visible:body.visible!==false,
        publicName:cleanText(body.publicName,120)||label,name:label,
        species:cleanText(body.species,120)||label,
        captureDex:typeof body.dex==='number'&&Number.isInteger(body.dex)&&body.dex>=0?body.dex:undefined,
        weightKg:typeof body.weightKg==='number'&&body.weightKg>=0?body.weightKg:undefined,
        speciesId:typeof body.speciesId==='number'&&Number.isInteger(body.speciesId)?body.speciesId:null,
        rank:cleanText(body.rank,40)||'principiante',
        heldItem:cleanText(body.heldItem,80)||undefined,
        ...(Array.isArray(body.abilities)?{abilities:abilitySlugs(body.abilities as string[])}:{}),
        initiative:typeof body.initiative==='number'?body.initiative:null,
        types:cleanText(body.types,80),hpCurrent:hpMax,hpMax,willCurrent:willMax,willMax,
        defense:typeof body.defense==='number'?body.defense:1,
        specialDefense:typeof body.specialDefense==='number'?body.specialDefense:1
      };
    }
    state.participants[participant.key]=participant;
    await initialBattleConditions(db,campaign,state,participant);
    newEvents.push({kind:'add',label:(participant.enterAfterChoice?'In attesa della scelta abilità: ':'Ingresso: ')+participant.publicName,key:participant.key,public:participant.visible});
    syncScene=true;
  }else if(action==='recover_field_item'){
    if(!master)fail(403,'MASTER_ONLY');
    const key=cleanText(body.key,80),event=cleanText(body.fieldItemId,180);
    const p=state.participants[key];
    if(status!=='active'||!p?.active||state.activeKey!==key||Object.keys(state.pending).length||
      !Object.hasOwn(state.fieldItems??{},event)||state.fieldItems?.[event]?.team!==p.team)
      fail(409,'FIELD_ITEM_UNAVAILABLE','Il recupero richiede il turno di un combattente dello stesso lato.');
    assertActionCapacity(state,key,1);
    const recovered=await recoverFieldItem(db,campaign,state,event);
    state.roundActions[key]=(state.roundActions[key]??0)+1;
    newEvents.push({kind:'resolve',decision:'confirm',actionKey:key,actionCost:1,countsAction:true,key,public:true,label:'Recupero · '+recovered});
  }else if(action==='request_mega'||action==='activate_mega'){
    const key=cleanText(body.key,80);
    const p=Object.hasOwn(state.participants,key)?state.participants[key]:undefined;
    if(!master&&(action==='activate_mega'||p?.trainerId!==Number(member.trainerId)))fail(403,'ACCESS_DENIED');
    if(status!=='active'||!p?.pokemonId||!p.trainerId||!p.active||state.activeKey!==key)fail(409,'MEGA_UNAVAILABLE');
    await refreshActionVitals(db,campaign,state,p);
    const option=await battleMegaOption(db,campaign,state,p);
    if(!option?.card)fail(409,'MEGA_UNAVAILABLE',option?.reasons.join(' ')||'Megaevoluzione non disponibile.');
    megaGuard=option.guard;
    const card=option.card;
    if(action==='request_mega'){
      state.megaRequests??={};
      state.megaRequests[key]=[state.round,state.turnSequence];
      newEvents.push({kind:'mega_request',key,trainerId:p.trainerId,public:false,label:'Richiesta Megaevoluzione · '+card.species});
    }else{
      if(body.bondConfirmed!==true)fail(409,'MEGA_CONFIRMATION_REQUIRED','Verifica il legame e il controllo della forma Mega.');
      const applied=await applyRosterVitalDelta(db,campaign,p,0,-1,1);
      if(!applied)fail(409,'BATTLE_PARTICIPANT_STALE');
      const fx=ensureCombatEffect(state,key);
      state.battleForms[p.pokemonId]={mega:{active:true,name:card.species,card,
        baseDefense:p.defense??1,baseSpecialDefense:p.specialDefense??1,baseTypes:state.sceneBaseTypes?.[p.pokemonId]??p.types,
        originalConditions:state.conditions[key]??{},originalStabilized:fx.stabilized,
        originalWill:{...(state.will[key]??{painIgnored:0,round:state.round,roundMode:null}),spentLast:applied.willAfter===0}}};
      state.conditions[key]={};
      delete state.will[key];delete fx.stabilized;
      if(state.megaRequests)delete state.megaRequests[key];
      (state.megaUsed??={})[p.trainerId]=p.pokemonId;
      (state.sceneAbilities??={})[p.pokemonId]=[option.ability];
      Object.assign(p,{types:card.types,abilities:abilitySlugs([option.ability]),defense:card.def,specialDefense:card.spd,
        hpCurrent:card.hpMax,hpMax:card.hpMax,willCurrent:card.willMax,willMax:card.willMax});
      newEvents.push({kind:'mega',key,label:p.publicName+' megaevolve in '+card.species,public:p.visible,details:{transformationWill:{before:applied.willBefore,after:applied.willAfter}}});
      responsePayload={mega:true,transformationWill:{before:applied.willBefore,after:applied.willAfter}};
    }
  }else if(action==='condition_check'){
    if(!master)fail(403,'MASTER_ONLY');
    const key=cleanText(body.key,80);
    const p=Object.hasOwn(state.participants,key)?state.participants[key]:undefined;
    if(status!=='active'||!p?.active||!p.pokemonId||state.activeKey!==key||Object.keys(state.pending).length)
      fail(409,'CONDITION_RECOVERY_UNAVAILABLE','Il recupero richiede il turno del Pokémon e nessuna richiesta pendente.');
    const kind=statusKeyFromLabel(cleanText(body.condition,40));
    if(!['sleep','burn','majorBurn','severeBurn','attraction'].includes(kind))fail(400,'INVALID_RECOVERY_CONDITION','Questa condizione richiede un trattamento diverso.');
    const record=state.conditions[key]?.[kind];
    if(!record)fail(409,'CONDITION_NOT_PRESENT');
    if((p.hpCurrent??0)<=0)fail(409,'POKEMON_UNABLE_TO_RECOVER');
    const token=`${state.round}:${state.turnSequence}`;
    if(record.lastTest===token)fail(409,'CONDITION_ALREADY_TESTED');
    await refreshActionVitals(db,campaign,state,p);
    const card=await actorValues(db,campaign,p);
    if(!card)fail(404,'POKEMON_NOT_FOUND');
    const values=liveTraits(state,p,card) as unknown as Record<string,unknown>;
    const stats={...(values.stats??{}) as Record<string,number>};
    if(state.conditions[key]?.paralysis&&!activeConditionImmune(state,p,'paralysis')){
      const quickFeet=!gasSuppressed.has(p)&&!!p.abilities?.some(a=>['quick-feet','piedisvelti'].includes(a));
      if(typeof stats.dex==='number'&&!quickFeet)stats.dex=Math.max(0,stats.dex-2);
    }
    const formula=kind==='sleep'?'Percezione':kind==='attraction'?'Lealtà o Percezione':'Destrezza + Atletica';
    const pool=battleFormulaPool(formula,{...values,stats})??0;
    if(pool>100)fail(409,'INVALID_RECOVERY_POOL');
    const cost=kind==='sleep'?1:0;
    assertActionCapacity(state,key,cost);
    let target=BATTLE_CONDITIONS[kind].recovery;
    if(kind==='sleep'&&!gasSuppressed.has(p)&&p.abilities?.some(a=>['early-bird','sveglialampo'].includes(a))&&cleanText(record.origin,120).toLowerCase()!=='riposo')target=2;
    const input=body.roll&&typeof body.roll==='object'&&!Array.isArray(body.roll)?body.roll as Record<string,unknown>:{mode:'digital'};
    if(input.mode==='successes'&&typeof input.successes==='number'&&input.successes>pool)fail(400,'INVALID_RECOVERY_SUCCESSES');
    const roll=rollBattlePool({...input,pool,difficulty:1,automatic:0,formula});
    if((p.hpCurrent??0)<=0)fail(409,'POKEMON_UNABLE_TO_RECOVER');
    applyBattleActionModifiers(state,p,input,roll,master);
    const total=(kind==='attraction'?0:(record.successes??0))+effectiveBattleSuccesses(roll);
    if(kind==='attraction'&&total>=target){
      record.clearTurn=state.turnSequence;
      record.lastTest=token;
      newEvents.push({kind:'condition_check',key,trainerId:p.trainerId,public:false,roll,label:`${p.publicName} · Innamoramento superato per il turno`});
      responsePayload={roll,successes:total,target,recovered:false,clearedTurn:true};
    }else{
      if(total>=target)delete state.conditions[key][kind];
      else{
        record.successes=total;record.lastTest=token;
        if(kind==='sleep'&&record.nightmare){
          const applied=await applyParticipantHpDelta(db,campaign,state,p,-1);
          newEvents.push({kind:'tick',key,public:false,label:p.publicName+' · Incubo',applied});
        }
      }
      state.roundActions[key]=(state.roundActions[key]??0)+cost;
      newEvents.push({kind:'resolve',key,trainerId:p.trainerId,decision:'confirm',public:false,countsAction:cost>0,actionKey:key,actionCost:cost,
        actionKind:kind==='sleep'?'move':'condition_check',roll,label:`${p.publicName} · Recupero ${Math.min(total,target)}/${target}`});
      responsePayload={roll,successes:total,target,recovered:total>=target};
    }
  }else if(action==='ability_choice'){
    if(!master)fail(403,'MASTER_ONLY');
    const key=cleanText(body.key,80),p=Object.hasOwn(state.participants,key)?state.participants[key]:undefined;
    if(status!=='active'||!p?.active||!p.isPokemon||Object.keys(state.pending).length)fail(409,'ABILITY_CHOICE_UNAVAILABLE');
    if(body.ability==='schooling'){
      if(!p.pokemonId||!p.speciesId||state.battleForms[p.pokemonId]?.mega)fail(409,'ABILITY_CHOICE_UNAVAILABLE');
      await refreshActionVitals(db,campaign,state,p);
      const dex=await db.prepare("SELECT dex FROM species WHERE id=? AND base=1").bind(p.speciesId).first<string>('dex');
      if(!dex||!masterAbilityMenus(state,p,0,dex).schooling)fail(409,'ABILITY_CHOICE_UNAVAILABLE');
      if(!['number','string'].includes(typeof body.choice)||!/^\d+$/.test(String(body.choice).trim())||Number(body.choice)>100)
        fail(400,'INVALID_SCHOOL_WAIT','Indica i round di attesa stabiliti dal Master.');
      const rounds=Number(body.choice);
      if(!rounds)await arriveSchool(db,campaign,state,p,newEvents);
      else{
        ensureCombatEffect(state,key).schoolingDue=state.round+rounds;
        newEvents.push({kind:'ability_choice',key,public:false,label:p.name+' · Banco · attesa '+rounds+' round'});
      }
    }else if(body.ability==='stance-change'){
      await chooseStance(db,campaign,state,p,body.choice);
      newEvents.push({kind:'ability_choice',key,public:false,label:p.name+' · Accendilotta · '+(body.choice==='blade'?'Forma Spada':'Forma Scudo')});
    }else if(body.ability==='commander'){
      if(typeof body.choice!=='string'||!Object.hasOwn(state.combatEffects[key]?.commanderOptions??{},body.choice))
        fail(409,'ABILITY_CHOICE_UNAVAILABLE');
      commanderChoice={key,target:body.choice};
    }else if(body.ability==='dancer'){
      const pendingId=await chooseDance(db,campaign,state,p,body.choice);
      responsePayload={pendingId};
      newEvents.push({kind:'ability_choice',key,trainerId:p.trainerId,public:false,
        label:p.publicName+(pendingId?' · '+state.pending[pendingId].label:' · Rinuncia a Sincrodanza'),
        ...(pendingId?{roll:state.pending[pendingId].roll}:{})});
    }else if(body.ability==='ripen'){
      if(!p.hpCurrent||!hasAbility(p,'ripen','maturazione')||!['string','number'].includes(typeof body.choice)||
         !/^[1-9]\d{0,2}$/.test(String(body.choice)))fail(409,'ABILITY_CHOICE_UNAVAILABLE');
      ensureCombatEffect(state,key).ripenHealing=Number(body.choice);
      newEvents.push({kind:'ability_choice',key,trainerId:p.trainerId,label:p.publicName+' · Maturazione · '+body.choice+' PS',public:false});
    }else if(body.ability==='cud-chew'){
      const queue=state.combatEffects[key]?.cudChew;
      if(!p.hpCurrent||fieldBlocksGear(state)||!hasAbility(p,'cud-chew','ruminante')||typeof body.choice!=='string'||
         !/^(0|[1-9]\d*)$/.test(body.choice)||!queue?.[Number(body.choice)])fail(409,'ABILITY_CHOICE_UNAVAILABLE');
      const [berry]=queue.splice(Number(body.choice),1);
      const result=await applyBattleBerry(db,campaign,state,p,berry.name,berry.rule,berry.healing,true);
      newEvents.push({kind:'ability_choice',key,trainerId:p.trainerId,public:false,
        label:p.publicName+' · Ruminante · '+berry.name+' · +'+result.delta+' PS'});
    }else if(body.ability==='snow-warning'){
      const fx=state.combatEffects[key];
      if(!p.hpCurrent||fx?.enteredRound!==state.round||fx.snowChoice||!hasAbility(p,'snow-warning','scendineve')||
         !['snow','hail'].includes(String(body.choice)))fail(409,'ABILITY_CHOICE_UNAVAILABLE');
      fx.snowChoice=body.choice==='hail'?'Bufera':'Neve';
      if(state.effects['managed-weather']?.owner===key){
        setManagedWeather(state,planSetWeather({state:{effects:weatherEffects(state),airLock:airLocked(state)},
          owner:key,weather:fx.snowChoice,rounds:null}));
      }
      newEvents.push({kind:'ability_choice',key,trainerId:p.trainerId,label:p.publicName+' · Scendineve · '+fx.snowChoice,public:false});
    }else if(body.ability==='run-away'){
      await refreshActionVitals(db,campaign,state,p);
      if(!p.hpCurrent||!hasAbility(p,'run-away','fugafacile'))fail(409,'ABILITY_CHOICE_UNAVAILABLE');
      const plan=planChooseAbility({state:{round:state.round,participants:state.participants},participant:p,
        pokemon:{hpCurrent:p.hpCurrent,abilities:p.abilities},cards:{},ability:'run-away',value:String(body.choice??'')});
      if(plan.status!=='applied')fail(400,'INVALID_ESCAPE_BONUS');
      ensureCombatEffect(state,key).runAwayDice=plan.nextCombatEffects[key].runAwayDice;
      newEvents.push({...plan.event,trainerId:p.trainerId});
    }else if(body.ability==='held-stat'||body.ability==='held-move'||body.ability==='held-charge'){
      if((p.hpCurrent??0)<=0)fail(409,'ABILITY_CHOICE_UNAVAILABLE');
      const label=chooseEquipment(state,p,body.ability,body.choice);
      newEvents.push({kind:'ability_choice',key,trainerId:p.trainerId,label:p.publicName+' · '+label,public:false});
    }else{
      if(body.ability!=='early-bird')fail(501,'ABILITY_CHOICE_NOT_MIGRATED');
      const sleep=state.conditions[key]?.sleep;
      if(!sleep||sleep.earlyBirdTurns!==undefined||sleep.origin.toLowerCase()==='riposo'||!p.abilities?.some(a=>['early-bird','sveglialampo'].includes(a)))
        fail(409,'ABILITY_CHOICE_UNAVAILABLE');
      const duration=typeof body.choice==='string'&&/^[1-9][0-9]{0,2}$/.test(body.choice)?Number(body.choice):body.choice;
      if(typeof duration!=='number'||!Number.isInteger(duration)||duration<1||duration>100)fail(400,'INVALID_SLEEP_DURATION');
      sleep.earlyBirdTurns=Math.ceil(duration/2);
      newEvents.push({kind:'ability_choice',key,trainerId:p.trainerId,label:`${p.publicName} · Sveglialampo`,public:false});
      responsePayload={remainingTurns:sleep.earlyBirdTurns};
    }
  }else if(action==='condition_edit'){
    if(!master)fail(403,'MASTER_ONLY');
    if(status!=='active')fail(409,'BATTLE_NOT_ACTIVE');
    if(Object.keys(state.pending).length)fail(409,'BATTLE_PENDING_ACTIONS','Risolvi le richieste in attesa prima di modificare le condizioni.');
    const key=cleanText(body.key,80);
    const p=Object.hasOwn(state.participants,key)?state.participants[key]:undefined;
    if(!p?.active||!p.isPokemon)fail(404,'PARTICIPANT_NOT_FOUND');
    const kind=statusKeyFromLabel(cleanText(body.condition,40));
    if(!kind)fail(400,'INVALID_CONDITION');
    if(body.remove===true){
      if(state.conditions[key])delete state.conditions[key][kind];
      newEvents.push({kind:'condition_edit',key,label:`Rimossa · ${BATTLE_CONDITIONS[kind].label}`});
    }else{
      if(p.pokemonId&&!state.abilitySelections?.[String(p.pokemonId)])fail(409,'BATTLE_ABILITIES_REQUIRED');
      await refreshActionVitals(db,campaign,state,p);
      if((p.hpCurrent??0)<=0)fail(409,'CONDITION_BLOCKED');
      if(kind==='disable'){
        const card=await actorValues(db,campaign,p);
        if(!card||!Number.isSafeInteger(body.moveId)||!liveTraits(state,p,card).moves?.some(move=>move.id===body.moveId&&move.isLearned))
          fail(400,'INVALID_DISABLED_MOVE','Seleziona una mossa appresa da inibire.');
      }
      const loved=kind==='attraction'&&typeof body.loved==='string'&&Object.hasOwn(state.participants,body.loved)
        ?state.participants[body.loved]:undefined;
      if(kind==='attraction'&&(!loved||loved.key===key))
        fail(400,'INVALID_ATTRACTION_TARGET','Seleziona il soggetto amato.');
      if(kind==='flinch'&&state.combatEffects[key]?.flinchRound===state.round)
        fail(409,'FLINCH_ALREADY_USED','Il Pokémon ha già tentennato in questo round.');
      const added=await addConditionWithEscalation(db,campaign,state,key,kind,'Master');
      if(!added)fail(409,'CONDITION_BLOCKED','Il Pokémon non può ricevere questa condizione.');
      if(added.applied==='disable')Object.assign(state.conditions[key].disable,{moveId:body.moveId,moveIds:[body.moveId]});
      if(added.applied==='attraction'&&loved)state.conditions[key].attraction.sourceKey=loved.key;
      newEvents.push({kind:'condition_edit',key,label:`Applicata · ${added.label}`});
    }
  }else if(action==='participant'){
    if(!master)fail(403,'MASTER_ONLY');
    const key=cleanText(body.key,80);
    const p=state.participants[key];
    if(!p)fail(404,'PARTICIPANT_NOT_FOUND');
    const linked=state.combatEffects[key];
    if((linked?.commanderBlocked||linked?.commanderTarget)&&(body.remove===true||typeof body.team==='string'&&body.team!==p.team))
      fail(409,'COMMANDER_LINKED','Chiudi la scena prima di modificare la coppia.');
    if(body.remove===true){
      if(p.pokemonId&&state.battleForms[p.pokemonId]?.mega?.active)
        fail(409,'MEGA_STILL_ACTIVE','Ritira il Pokémon e termina la lotta prima di rimuoverlo.');
      if(state.ambush&&(state.ambush.source===key||state.ambush.target===key))state.ambush=null;
      delete state.participants[key];
      delete state.conditions[key];
      if(state.activeKey===key)state.activeKey=currentTurnOrder(state)[0]??null;
      syncScene=true;
    }else{
      if(typeof body.team==='string')p.team=cleanText(body.team,40)||p.team;
      if(typeof body.visible==='boolean')p.visible=body.visible;
      if(typeof body.publicName==='string')p.publicName=cleanText(body.publicName,120)||p.publicName;
      if(p.captured)fail(409,'CAPTURE_ALREADY_COMPLETED');
      if(typeof body.active==='boolean'){
        if(body.active&&p.pokemonId&&status!=='draft'&&!state.abilitySelections?.[p.pokemonId])
          fail(409,'BATTLE_ABILITIES_REQUIRED','Conferma prima l’abilità del Pokémon.');
        p.active=body.active;
        delete p.enterAfterChoice;
      }
      if(body.rollInitiative===true){
        const card=p.pokemonId?state.battleForms[p.pokemonId]?.mega?.card??await actorValues(db,campaign,p):undefined;
        const base=p.pokemonId?card?.derived?.initiative??(card?battleFormulaPool('Destrezza + Allerta',card as unknown as Body):null):
          p.trainerId?await db.prepare("SELECT master_sheet->>'$.trainerStatus.derived.initiative' base FROM trainer_sheets WHERE campaign=? AND trainer=?")
            .bind(campaign,p.trainerId).first<number>('base'):null;
        if(typeof base!=='number'||!Number.isSafeInteger(base))fail(409,'INITIATIVE_MISSING','Iniziativa base mancante. Inserisci il risultato del tavolo.');
        const die=drawIndex(6)+1;
        p.initiativeBase=base;
        p.initiative=base+die;
        newEvents.push({kind:'initiative',key,label:p.publicName+' · Iniziativa '+base+' + '+die+' = '+p.initiative,
          details:{initiativeBase:base,die,initiative:p.initiative,mode:'digital'},public:p.visible});
      }
      if(typeof body.trapped==='boolean')p.trapped=body.trapped;
      if(!body.rollInitiative&&(typeof body.initiative==='number'||body.initiative===null))p.initiative=body.initiative;
      if(typeof body.turnOrder==='number')p.turnOrder=body.turnOrder;
      if(typeof body.appearance==='string')p.appearance=cleanText(body.appearance,500);
      if(body.outOfRange!==undefined){
        if(!Array.isArray(body.outOfRange)||body.outOfRange.some(k=>typeof k!=='string'||k===key||!Object.hasOwn(state.participants,k)))
          fail(400,'INVALID_RANGE','Portata non valida.');
        p.outOfRange=[...new Set(body.outOfRange)];
      }
      if(typeof body.inArena==='boolean'){
        if(!p.active||p.isPokemon)fail(400,'INVALID_ZONE','Cambio zona non disponibile.');
        if(body.inArena&&state.official)fail(409,'OFFICIAL_ZONE','Nelle lotte ufficiali gli Allenatori restano nella propria area.');
        if(status==='draft')p.inArena=body.inArena;
        if(body.inArena===!!p.inArena)delete p.pendingArena;
        else p.pendingArena=body.inArena;
      }
      if(!p.active)delete p.pendingArena;
      if(body.focus===true){
        if(!currentTurnOrder(state).includes(key))fail(409,'INVALID_TURN','Il partecipante non ha un turno ordinario.');
        if(Object.keys(state.pending).length)fail(409,'BATTLE_PENDING_ACTIONS','Risolvi prima le azioni in attesa.');
        if(state.activeKey!==key){
          const leaving=state.activeKey&&state.participants[state.activeKey];
          if(leaving)await updateFury(db,campaign,state,leaving,newEvents);
          state.turnSequence++;
          state.activeKey=key;
        }
      }
      if(typeof body.manualOutOfRange==='boolean')p.manualOutOfRange=body.manualOutOfRange;
      if(body.hp!==undefined||body.will!==undefined){
        await refreshActionVitals(db,campaign,state,p);
        for(const [field,current,max] of [['hp',p.hpCurrent,p.hpMax],['will',p.willCurrent,p.willMax]] as const){
          const value=body[field];
          if(value===undefined)continue;
          if(typeof value!=='number'||!Number.isSafeInteger(value)||value<0||max==null||current==null||value>max||body[field+'Delta']!==undefined)
            fail(400,'INVALID_VITALS','PS o Volontà fuori dai limiti della scheda.');
          body[field+'Delta']=value-current;
        }
      }
      if(typeof body.hpDelta==='number'||typeof body.willDelta==='number'){
        const hpDelta=typeof body.hpDelta==='number'&&Number.isInteger(body.hpDelta)?body.hpDelta:0;
        const willDelta=typeof body.willDelta==='number'&&Number.isInteger(body.willDelta)?body.willDelta:0;
        const applied=await applyParticipantHpDelta(db,campaign,state,p,hpDelta,willDelta);
        newEvents.push({kind:'vitals',label:`${p.publicName}: ${applied.delta>=0?'+':''}${applied.delta} PS`,key,applied});
      }
      if(typeof body.addCondition==='string'){
        const cid=statusKeyFromLabel(body.addCondition);
        if(!cid||!Object.hasOwn(BATTLE_CONDITIONS,cid))fail(400,'INVALID_CONDITION');
        if(conditionBlockedByField(cid,activeWeather(state),activeTerrain(state))){
          fail(409,'CONDITION_BLOCKED','Condizione impedita dal meteo o terreno attivo.');
        }
        const added=await addConditionWithEscalation(db,campaign,state,key,cid,cleanText(body.origin,120)||'Master');
        if(!added)fail(409,'CONDITION_BLOCKED','Il Pokémon non può ricevere questa condizione.');
        if(added)newEvents.push({kind:'condition',label:`${p.publicName}: ${added.label}`,key});
      }
      if(typeof body.removeCondition==='string'&&state.conditions[key]){
        delete state.conditions[key][body.removeCondition];
        newEvents.push({kind:'condition',label:`${p.publicName}: rimossa ${body.removeCondition}`,key});
      }
    }
  }else if(action==='reorder'){
    if(!master)fail(403,'MASTER_ONLY');
    const order=body.automatic===true?orderedTurnKeys(Object.values(state.participants).map(p=>({...p,turnOrder:undefined})),isTrickRoom(state)):(body.keys??body.order);
    if(!Array.isArray(order))fail(400,'INVALID_ORDER');
    order.forEach((k,idx)=>{
      if(typeof k==='string'&&state.participants[k])state.participants[k].turnOrder=idx;
    });
  }else if(action==='settings'){
    if(!master)fail(403,'MASTER_ONLY');
    if(typeof body.name==='string'&&cleanText(body.name,160))name=cleanText(body.name,160);
    if(typeof body.description==='string')state.description=cleanText(body.description,2000);
    if(typeof body.notes==='string')state.notes=cleanText(body.notes,4000);
    if(typeof body.location==='string')state.location=cleanText(body.location,200);
    if(typeof body.allowNormal==='boolean')state.allowNormal=body.allowNormal;
    if(typeof body.official==='boolean')state.official=body.official;
    if(Array.isArray(body.environmentsV6)){
      const env=state.environment??={};
      const configured=new Set([...(env.v6??[]),...body.environmentsV6]);
      env.legacyTerrainV6=[...new Set([...(env.legacyTerrainV6??[]),...V6_TERRAINS.filter(t=>configured.has(t))])];
      env.v6=v6NaturalIds(body.environmentsV6);
    }
    if(typeof body.nightV6==='boolean')(state.environment??={}).v6Night=body.nightV6;
    if(typeof body.registerDex==='boolean')state.registerDex=body.registerDex;
    if(body.moduleRules!==undefined)updateBattleModuleRules(state,body.moduleRules);
    if(body.combatRules&&typeof body.combatRules==='object'&&!Array.isArray(body.combatRules)){
      const r=body.combatRules as Record<string,unknown>;
      if(typeof r.actionLimit==='number'&&Number.isInteger(r.actionLimit)&&r.actionLimit>=1&&r.actionLimit<=5){
        if(Object.keys(state.participants).some(key=>reservedActions(state,key)>Number(r.actionLimit)))
          fail(409,'ACTION_LIMIT_BELOW_COMMITTED','Il limite è inferiore alle azioni già utilizzate o impegnate.');
        state.combatRules.actionLimit=r.actionLimit;
      }
      if(typeof r.autoPass==='boolean')state.combatRules.autoPass=r.autoPass;
      if(typeof r.autoRoll==='boolean')state.combatRules.autoRoll=r.autoRoll;
      if(typeof r.damageMode==='string'&&r.damageMode!==state.combatRules.damageMode&&Object.values(state.pending).some(p=>p.kind==='move'))
        fail(409,'BATTLE_PENDING_ACTIONS','Risolvi le mosse prima di cambiare la modalità danno.');
      if(r.damageMode==='standard'||r.damageMode==='average'||r.damageMode==='maximum'||r.damageMode==='lucky'){
        state.combatRules.damageMode=r.damageMode;
      }
    }
  }else if(action==='field'){
    if(!master)fail(403,'MASTER_ONLY');
    if(body.remove===true&&typeof body.key==='string'){
      delete state.effects[body.key];
      newEvents.push({kind:'field',label:`Rimosso effetto campo: ${body.key}`});
    }else{
      const key=typeof body.key==='string'&&body.key.trim()?body.key.trim().slice(0,60):crypto.randomUUID().slice(0,10);
      const presetId=typeof body.presetId==='string'?body.presetId:undefined;
      const preset=presetId?CORE_FIELD_PRESETS.find(p=>p.id===presetId):undefined;
      const eff:FieldEffect={
        key,presetId,
        name:cleanText(body.name,120)||preset?.label||key,
        kind:preset?.adapter||cleanText(body.kind,40)||'annotation',
        rounds:typeof body.rounds==='number'&&Number.isInteger(body.rounds)&&body.rounds>=0?body.rounds:null,
        team:cleanText(body.team,40),
        secret:Boolean(body.secret),
        description:cleanText(body.description,500)||preset?.description,
        ...(typeof body.protectedKey==='string'?{protectedKey:body.protectedKey}:{})
      };
      if(eff.kind==='weather'||eff.kind==='terrain'){
        for(const [existingKey,existing] of Object.entries(state.effects)){
          if(existing.kind===eff.kind&&existingKey!==key)delete state.effects[existingKey];
        }
      }
      state.effects[key]=eff;
      newEvents.push({kind:'field',label:`Campo: ${eff.name}`,public:!eff.secret});
    }
  }else if(action==='wound'){
    if(!master)fail(403,'MASTER_ONLY');
    const pokemonId=typeof body.pokemonId==='number'&&Number.isInteger(body.pokemonId)&&body.pokemonId>0?body.pokemonId:0;
    if(!pokemonId)fail(400,'INVALID_POKEMON_ID');
    const op=body.op==='clear'?'clear':'add';
    if(op==='clear'){
      tx.writes.push({sql:'DELETE FROM battle_shadow_wounds WHERE campaign=? AND pokemon_id=?',args:[campaign,pokemonId]});
      newEvents.push({kind:'wound',label:`Ferite oscure rimosse (Pokémon #${pokemonId})`,public:false});
      responsePayload={cleared:true,pokemonId};
    }else{
      const amount=typeof body.amount==='number'&&Number.isInteger(body.amount)&&body.amount>0&&body.amount<=100?body.amount:0;
      if(!amount)fail(400,'INVALID_WOUND_AMOUNT');
      const hour=await getCampaignHour(db,campaign);
      const duration=typeof body.hours==='number'&&Number.isInteger(body.hours)&&body.hours>0?body.hours:24;
      const expires=hour!==null?hour+duration:null;
      const woundId=4294967296+crypto.getRandomValues(new Uint32Array(1))[0];
      tx.writes.push({sql:'INSERT INTO battle_shadow_wounds(id,campaign,pokemon_id,amount,expires_at_hour,source) SELECT ?,?,?,?,?,? WHERE 1=1',
        args:[woundId,campaign,pokemonId,amount,expires,cleanText(body.source,120)||'Master']});
      newEvents.push({kind:'wound',label:`Ferita oscura +${amount} (Pokémon #${pokemonId})`,public:false});
      responsePayload={woundId,pokemonId,amount,expiresAtHour:expires};
    }
  }else if(action==='iceBreak'){
    const key=cleanText(body.key,80);
    const p=state.participants[key];
    if(!p)fail(404,'PARTICIPANT_NOT_FOUND');
    if(!master&&p.trainerId!==Number(member.trainerId??0))fail(403,'FORBIDDEN_PARTICIPANT');
    const ice=state.conditions[key]?.freeze;
    if(!ice)fail(409,'NOT_FROZEN','Il Pokémon non è congelato.');
    if(ice.lastAttempt===state.round)fail(409,'ICE_ATTEMPT_USED','Tentativo già registrato in questo round.');
    const atkType=typeKey(cleanText(body.attackType,40));
    const dmg=typeof body.damage==='number'&&Number.isInteger(body.damage)&&body.damage>=0&&body.damage<=100?body.damage:0;
    const superEff=atkType==='fire'||atkType==='fighting'||atkType==='rock'||atkType==='steel';
    const curHp=ice.iceHp??(activeWeather(state)==='neve'?7:5);
    const nextHp=superEff?0:Math.max(0,curHp-dmg);
    ice.iceHp=nextHp;
    ice.lastAttempt=state.round;
    if(nextHp===0)delete state.conditions[key].freeze;
    newEvents.push({kind:'condition',label:nextHp===0?`${p.publicName}: blocco di ghiaccio spezzato`:`${p.publicName}: blocco di ghiaccio · ${nextHp} PS`,key});
    responsePayload={iceHp:nextHp,thawed:nextHp===0};
  }else if(action==='decline_fate'){
    if(status!=='active')fail(409,'BATTLE_NOT_ACTIVE');
    const id=cleanText(body.pendingId,60);
    const pending=Object.hasOwn(state.pending,id)?state.pending[id]:undefined;
    const actor=pending?state.participants[pending.key]:undefined;
    if(!pending?.askFate||!actor||(master?actor.isPlayer:actor.trainerId!==Number(member.trainerId??0)))
      fail(403,'FATE_DECISION_UNAVAILABLE');
    pending.declinedFate=true;delete pending.askFate;delete pending.fateOutcome;
    newEvents.push({kind:'decline_fate',key:actor.key,trainerId:actor.trainerId,public:false,label:'Prosegue senza Volontà'});
    responsePayload={declined:true};
  }else if(action==='will'||action==='push_fate'){
    if(status!=='active')fail(409,'BATTLE_NOT_ACTIVE');
    const purpose=action==='push_fate'?'fate':cleanText(body.purpose,20);
    if(!['pain','reroll','fate'].includes(purpose))fail(400,'INVALID_WILL_PURPOSE');
    const pendingId=cleanText(body.pendingId,60);
    const pending=Object.hasOwn(state.pending,pendingId)?state.pending[pendingId]:undefined;
    const key=action==='push_fate'?pending?.key:cleanText(body.key,80);
    const p=key&&Object.hasOwn(state.participants,key)?state.participants[key]:undefined;
    if(!p?.active)fail(404,'PARTICIPANT_NOT_FOUND');
    if(!master&&p.trainerId!==Number(member.trainerId??0))fail(403,'FORBIDDEN_PARTICIPANT');
    if(purpose==='fate'){
      if(!pending||pending.key!==p.key)fail(403,'FORBIDDEN_PENDING_ROLL');
      if(!pending.roll||pending.roll.willFate||pending.roll.chanceDie||pending.accuracyLocked||pending.counted||Object.keys(pending.damageByTarget??{}).length)
        fail(409,'FATE_UNAVAILABLE','Questo tiro non può più essere modificato con la Volontà.');
    }
    const spend=await spendBattleWill(db,campaign,state,p,purpose as 'pain'|'reroll'|'fate');
    if(purpose==='fate')pending!.roll=applyFateRoll(pending!.roll!);
    newEvents.push({kind:'will',label:`${p.publicName}: Volontà (${purpose})`,key:p.key,trainerId:p.trainerId,public:false,will:spend,
      ...(purpose==='fate'?{roll:pending!.roll,details:{pendingId}}:{})});
    responsePayload={...spend,willCurrent:p.willCurrent,...(purpose==='fate'?{roll:pending!.roll}:{})};
  }else if(action==='captureDirect'){
    if(!master)fail(403,'MASTER_ONLY');
    const key=cleanText(body.key,80);
    const target=state.participants[key];
    if(!target||!target.isPokemon||target.trainerId!==null||!target.active||target.captured)fail(404,'CAPTURE_TARGET_NOT_FOUND');
    const trainerId=Number(body.trainerId);
    const destination=await captureDestination(db,campaign,trainerId,body.reserve);
    if(state.combatEffects[key]?.commanderBlocked)fail(409,'COMMANDER_LINKED');
    const caughtId=await addCapturedPokemonToRoster(db,campaign,destination,target,2,1);
    target.active=false;
    target.captured=true;
    newEvents.push({kind:'capture',label:`${target.publicName} catturato!`,key,public:true});
    syncScene=true;
    responsePayload={captured:true,pokemonDbId:caughtId};
  }else if(action==='advance_turn'||action==='next'){
    if(!master)fail(403,'MASTER_ONLY');
    if(status!=='active')fail(409,'BATTLE_NOT_ACTIVE');
    if(Object.keys(state.pending).length)fail(409,'BATTLE_PENDING_ACTIONS','Risolvi o annulla le richieste prima di avanzare.');
    if(state.ambush&&action==='next')fail(409,'AMBUSH_IN_PROGRESS','Completa il turno di Imboscata.');
    for(const effects of Object.values(state.combatEffects)){
      const decisions=effects as CombatEffectsEntry&{escapeOptions?:unknown;dance?:unknown};
      if(decisions.dance)fail(409,'DANCE_CHOICE_PENDING','Scegli se usare Sincrodanza prima di avanzare.');
      if(decisions.escapeOptions)fail(501,'BATTLE_TURN_DECISION_NOT_MIGRATED');
    }
    if(action==='advance_turn'){
      const leaving=state.activeKey?state.participants[state.activeKey]:undefined;
      if(leaving?.isPokemon){
        const conditions=state.conditions[leaving.key]??{};
        if(conditions.flinch){
          assertActionCapacity(state,leaving.key,1);
          delete conditions.flinch;
          state.roundActions[leaving.key]=(state.roundActions[leaving.key]??0)+1;
          newEvents.push({kind:'resolve',decision:'confirm',key:leaving.key,trainerId:leaving.trainerId,public:false,
            actionKind:'flinch',countsAction:true,actionKey:leaving.key,actionCost:1,label:'Azione persa · Tentennamento'});
        }
        if(conditions.sleep?.earlyBirdTurns!==undefined){
          conditions.sleep.earlyBirdTurns-=1;
          if(conditions.sleep.earlyBirdTurns<=0){
            delete conditions.sleep;
            newEvents.push({kind:'condition',key:leaving.key,label:`${leaving.publicName} · Sveglialampo · si sveglia`});
          }
        }
      }
      const order=currentTurnOrder(state);
      const index=state.activeKey?order.indexOf(state.activeKey):-1;
      await refreshTargetHp(db,campaign,state,()=>true);
      // Keep the departing actor's position even if it just fainted.
      const following=state.ambush?order:order.slice(index+1).concat(order.slice(0,index+1));
      state.activeKey=following.find(k=>(state.participants[k].hpCurrent??0)>0)??null;
      state.ambush=null;
      state.turnSequence+=1;
      newEvents.push({kind:'turn',key:state.activeKey,label:'Turno successivo',public:false});
    }else{
      await finishBattleRound(db,campaign,state,newEvents);
    }
  }else if(action==='submit'&&(body.kind==='deploy'||body.kind==='switch'||body.kind==='withdraw')){
    if(status!=='active'||ambushPending||state.ambush)fail(409,'BATTLE_NOT_ACTIVE');
    const kind=body.kind;
    const source=kind==='deploy'?Object.values(state.participants).find(t=>t.kind==='trainer'&&t.trainerId===Number(master?body.trainerId:member.trainerId)):
      state.participants[cleanText(body.key,80)];
    if(!source?.active||!source.trainerId||(!master&&source.trainerId!==Number(member.trainerId)))fail(403,'FORBIDDEN_PARTICIPANT');
    const trainerId=source.trainerId;
    const found=findLineupTrainer(state,source);
    if(!found.ok)fail(409,'TRAINER_UNAVAILABLE',found.error.message);
    const trainer=state.participants[found.trainer.key];
    const recallKey=kind==='deploy'?undefined:cleanText(body.recallKey??source.key,80);
    if(body.reactionTo||(source.pokemonId&&source.key!==recallKey))fail(400,'INVALID_RECALL');
    const pokemon=kind==='deploy'?body.pokemonId:body.deployPokemonId;
    const deployPokemonId=kind==='withdraw'?undefined:typeof pokemon==='number'&&Number.isSafeInteger(pokemon)&&pokemon>0?pokemon:0;
    if(deployPokemonId===0||recallKey==='')fail(400,'INVALID_DEPLOY');
    if(Object.keys(state.pending).length>=120||Object.values(state.pending).some(a=>
      (deployPokemonId&&a.deployPokemonId===deployPokemonId)||(recallKey&&a.recallKey===recallKey)))
      fail(409,'DEPLOY_PENDING','Schieramento già in attesa o coda piena.');
    const old=recallKey?await recallCandidate(db,campaign,state,trainer,recallKey):null;
    const next=deployPokemonId?await deployCandidate(db,campaign,state,trainer,deployPokemonId):null;
    const operations=kind==='switch'?2:1;
    const quote=planDeployQuote({state,trainer,operations});
    if(!quote.ok)fail(409,'DEPLOY_UNAVAILABLE',quote.error.message);
    const cost=quote.charges[0]?.cost??0;
    assertActionCapacity(state,trainer.key,cost);
    const id=crypto.randomUUID().slice(0,12);
    const label=(kind==='switch'?'Cambio':old?'Richiamo':'Metti in campo')+' · '+
      [old?.name,next?.mon.values.name||next?.mon.values.species].filter(Boolean).join(' → ');
    state.pending[id]={id,createdAt:new Date().toISOString(),kind,key:trainer.key,trainerId,recallKey,deployPokemonId,label,note:'',targets:[],
      actionKey:trainer.key,countsAction:cost>0,actionCost:cost,lineupOperations:operations};
    newEvents.push({kind:'submit',label,key:trainer.key,trainerId,public:false});
    responsePayload={pendingId:id};
  }else if(action==='submit'||action==='disobedience_decision'){
    // A confirmed player order still has player privileges. Only a replacement is a Master order.
    const submitOrder=async(body:Body,master:boolean,member:Member,approved=false)=>{
    let kind=cleanText(body.kind,40)||'move';
    const key=cleanText(body.key,80);
    const p=state.participants[key];
    if(!p||!p.active)fail(404,'PARTICIPANT_NOT_FOUND');
    if((p.readyRound??0)>state.round&&kind!=='noDefense')fail(409,'NEXT_ROUND','Il Pokémon agisce dal prossimo round.');
    if(!master&&(p.trainerId!==Number(member.trainerId??0)))fail(403,'FORBIDDEN_PARTICIPANT');
    if(status!=='active'&&!(status==='draft'&&kind==='ambush'))fail(409,'BATTLE_NOT_ACTIVE');
    if((ambushPending&&!approved)||state.ambush&&kind!=='noDefense'&&(state.ambush.target===key||
       (!body.reactionTo&&(state.ambush.source!==key||state.ambush.used||kind!=='move'))))
      fail(409,'AMBUSH_IN_PROGRESS','Attendi la conclusione dell’azione di Imboscata.');
    if(kind==='ambush'&&(body.reactionTo!=null||Object.keys(state.pending).length))
      fail(409,'AMBUSH_NOT_AVAILABLE');

    if(p.pokemonId&&!state.abilitySelections?.[String(p.pokemonId)])fail(409,'BATTLE_ABILITIES_REQUIRED');
    if(state.activeKey===key&&state.combatEffects[key]?.truantBlocked&&hasAbility(p,'truant','pigrone')&&
       !['noDefense','pass','withdraw','recharge'].includes(kind))fail(409,'TRUANT_BLOCKED','Pigrone impedisce di agire in questo turno.');
    if(Object.values(state.combatEffects).some(fx=>fx.charge?.slug==='sky-drop'&&fx.charge.targets?.includes(key))&&
      !['pass','noDefense'].includes(kind))fail(409,'SKY_DROP_CARRIED','Il Pokémon è trattenuto da Cadutalibera.');
    const due=rechargeDue(state.rechargeDebts,p.pokemonId,state.round);
    if(due&&kind==='pass')kind='recharge';
    if(due&&kind!=='recharge'&&kind!=='noDefense')fail(409,'RECHARGE_REQUIRED','Completa prima la ricarica.');
    if(kind==='recharge'&&(!due||body.reactionTo||state.activeKey!==key||Object.keys(state.pending).length))
      fail(409,'RECHARGE_UNAVAILABLE','Ricarica non disponibile in questo turno.');
    const disabled=state.conditions[key]?.disable;
    if(disabled&&typeof body.moveId==='number'&&(disabled.moveIds??[disabled.moveId]).includes(body.moveId))
      fail(409,'MOVE_DISABLED','Questa mossa è inibita.');
    const asleepMove=kind==='move'&&body.moveId!==undefined&&!!state.conditions[key]?.sleep&&!activeConditionImmune(state,p,'sleep');
    if(isConditionBlockingAction(state,key,isClash(kind)?'react':kind,k=>asleepMove&&k==='sleep'||activeConditionImmune(state,p,k)))
      fail(409,'CONDITION_PREVENTS_ACTION','La condizione impedisce questa azione: risolvi prima il recupero.');
    const hooks=assertMoveHooksSupported(body.hooks);
    // These provisional adapters accept explicit effects, not canonical model IDs.
    // Keep them Master-only until the corresponding authoritative catalogues exist.
    const hasManualHeldFields=['hpDelta','willDelta','cureCondition','cureConditions','stat','amount'].some(f=>body[f]!==undefined);
    if(kind==='held'&&state.heldUsed[key])fail(409,'HELD_ALREADY_USED');
    if(['item','held','capture'].includes(kind)&&isBattleItemRestricted({itemEmbargo:state.itemEmbargo,fieldHasItemRestriction:fieldBlocksGear(state)},p))
      fail(409,'ITEM_RESTRICTED','Un effetto impedisce l’uso degli strumenti.');
    const berryRule=kind==='held'?canonicalBerryRule(p.heldItem):null;
    if(!master&&(hooks.length>0||kind==='mega'||(kind==='held'&&(hasManualHeldFields||!berryRule))))
      fail(501,'BATTLE_EFFECT_PROFILE_NOT_MIGRATED','Questo effetto richiede ancora la definizione autorevole del Master.');
    // No explicit react gate here: PHP rejects react after finish_actions through the
    // check_move_usage budget (battle_routes.php:288-290), ported by the planner below.
    const rawModule=cleanText(body.module,32).toUpperCase();
    const requestedModule=canonicalBattleModule(rawModule);
    const isFree=kind==='ambush'||!!state.ambush&&kind==='move'||['pass','react','help','cover','mega','held','noDefense'].includes(kind)||
      (kind==='module'&&(state.moduleRules[requestedModule]??state.moduleRules[rawModule])!=='action');
    assertActionCapacity(state,key,isFree?0:1);

    if(body.targets!==undefined&&(!Array.isArray(body.targets)||body.targets.length>64))fail(400,'INVALID_TARGETS');
    let targets:string[]=[];
    for(const raw of (body.targets??[]) as unknown[]){
      if(typeof raw!=='string'||raw.length>80)fail(400,'INVALID_TARGETS');
      if(targets.includes(raw))fail(400,'DUPLICATE_TARGET');
      const target=Object.hasOwn(state.participants,raw)?state.participants[raw]:undefined;
      if(!target||(!master&&!target.visible&&target.trainerId!==Number(member.trainerId??0)))fail(404,'TARGET_NOT_FOUND');
      targets.push(raw);
    }
    if((isClash(kind)||kind==='noDefense')&&!body.reactionTo)fail(409,'INVALID_REACTION_TARGET');
    let rule:ReactionRule|null=null;
    if(body.reactionTo!==undefined){
      if(typeof body.reactionTo!=='string'||!Object.hasOwn(state.pending,body.reactionTo))fail(404,'PENDING_NOT_FOUND');
      if(state.pending[body.reactionTo].kind==='disobedience')fail(409,'INVALID_REACTION_TARGET');
      if(state.pending[body.reactionTo].askFate)fail(409,'FATE_DECISION_PENDING','Attendi la scelta sulla Volontà.');
      const parent=state.pending[body.reactionTo];
      if(!master&&parent.key!==key&&!parent.targets.includes(key))fail(403,'FORBIDDEN_REACTION');
      if(isDefense(kind)||kind==='react'){
        if(isDefense(kind)&&(!parent.targets.includes(key)||targetMissed(parent,key)))fail(409,'INVALID_REACTION_TARGET');
        if(parent.damageByTarget?.[key]||parent.responsesByTarget?.[key]||
          Object.values(state.pending).some(r=>r.reactionTo===parent.id&&r.key===key))
          fail(409,'DEFENSE_ALREADY_RECORDED');
      }
    }

    let orderRoster:Awaited<ReturnType<typeof loadBattleRoster>>=null;
    if(!master&&body.manualRangeGrant!=null)fail(403,'FORBIDDEN_RANGE_OVERRIDE');
    if(!master&&!approved&&p.trainerId&&p.pokemonId&&!['noDefense','pass','withdraw','recharge'].includes(kind)){
      const {card,level,owner}=await orderProfile(db,campaign,p);
      orderRoster=owner;
      const refusal=planDisobedienceRequest({level:level??'none',state,participant:{...p,trainerId:p.trainerId},
        pokemon:{...card,name:card.name??p.name},body:{...body,kind,targets},requestId:crypto.randomUUID().slice(0,12)});
      if(refusal.status==='blocked')fail(409,'ORDER_BLOCKED',refusal.reason);
      if(refusal.status==='pending'){
        assertActionCapacity(state,key,1);
        const entry=refusal.entry;
        state.pending[entry.id]={id:entry.id,key,trainerId:p.trainerId,kind:'disobedience',
          label:entry.label!,note:entry.note!,targets,actionKey:key,countsAction:true,actionCost:1,
          reactionTo:entry.reactionTo,requestedBody:entry.requestedBody,disobedience:entry.disobedience,
          move:entry.move?{id:Number(entry.move.id),name:entry.move.name}:undefined,createdAt:new Date().toISOString()};
        newEvents.push({kind:'submit',label:refusal.logLabel,key,disobedience:level});
        responsePayload={pendingId:entry.id,disobedience:level};
        return;
      }
    }

    // Older clients send an empty selector even on ordinary attacks.
    const maneuverParent=body.maneuverAction===''?undefined:body.maneuverAction;
    if(maneuverParent!==undefined&&(typeof maneuverParent!=='string'||!Object.hasOwn(state.pending,maneuverParent)))
      fail(404,'PENDING_NOT_FOUND','La manovra si riferisce a un’azione già risolta o annullata.');
    let inventoryId:number|undefined;
    let captureBall:string|undefined,captureItemId:number|undefined,captureSection:string|undefined;
    let captureProfile:ItemTriggerProfile<'capture'>|undefined;
    let capturePool:number|undefined;
    let moveHeldIdentity:string|undefined;
    let switchToPokemonId:number|undefined;
    let itemPayload:PendingAction['itemPayload'];
    let heldPayload:PendingAction['heldPayload'];
    let serverDerivedBerry=false;
    let berryInventory:number|undefined;
    let megaBonus:PendingAction['megaBonus'];

    if(kind==='capture'){
      const ownerId=p.trainerId??Number(member.trainerId??0);
      if(!ownerId||p.isPokemon||!p.trainerId||targets.length!==1||body.quantity!=null&&body.quantity!==1)
        fail(400,'INVALID_CAPTURE_REQUEST');
      await refreshActionVitals(db,campaign,state,p);
      if(!p.hpCurrent)fail(409,'CAPTURE_TRAINER_UNAVAILABLE');
      const victim=state.participants[targets[0]];
      if(!victim||!victim.isPokemon||victim.trainerId!==null||!victim.active)fail(409,'CAPTURE_TARGET_INVALID');
      if(victim.pokemonId)requireCapturable(tx.wild.get(victim.pokemonId));
      inventoryId=typeof body.inventoryId==='number'&&Number.isInteger(body.inventoryId)?body.inventoryId:0;
      if(!inventoryId)fail(400,'MISSING_BALL_ITEM');
      const bagItem=await peekBagItem(db,campaign,ownerId,inventoryId);
      if(!bagItem.itemId||!bagItem.name||!/ball|sfera/i.test(bagItem.name)||
        (bagItem.availableQuantity??bagItem.quantity)<1)fail(409,'INVALID_CAPTURE_BALL');
      captureBall=bagItem.name;
      captureItemId=bagItem.itemId;
      captureSection=bagItem.section;
      captureProfile=await captureContract(db,campaign,captureItemId)??undefined;
      // Context-dependent seals are evaluated after the Master's choices.
      if(!captureProfile){
        const sealPool=captureSealPool(captureBall);
        if(sealPool!==null)capturePool=sealPool;
        else if(master&&typeof body.capturePool==='number'&&Number.isInteger(body.capturePool)&&body.capturePool>=1&&body.capturePool<=9)
          capturePool=body.capturePool;
        else fail(501,'BATTLE_BALL_NOT_MIGRATED','Profilo assente. Il Master può specificare i dadi del sigillo.');
      }
    }else if(kind==='item'){
      const ownerId=p.trainerId??Number(member.trainerId??0);
      inventoryId=typeof body.inventoryId==='number'&&Number.isInteger(body.inventoryId)?body.inventoryId:0;
      if(!ownerId||!inventoryId)fail(400,'MISSING_ITEM');
      const item=await peekBagItem(db,campaign,ownerId,inventoryId);
      itemPayload=await battleItemPayload(db,item.itemId);
      const target=state.participants[targets[0]??key]??p;
      if(itemPayload.revive){
        await refreshActionVitals(db,campaign,state,target);
        if((target.hpCurrent??0)!==0)fail(409,'TARGET_CONSCIOUS','Il destinatario deve essere svenuto.');
      }else if(itemPayload.requireConscious){
        await refreshActionVitals(db,campaign,state,target);
        if((target.hpCurrent??0)<=0)fail(409,'TARGET_FAINTED','Lo strumento non risveglia un bersaglio svenuto.');
      }
    }else if(kind==='held'){
      if(state.heldUsed[key])fail(409,'HELD_ALREADY_USED','Strumento tenuto già consumato in questa lotta.');
      if(fieldBlocksGear(state))fail(409,'HELD_BLOCKED_FIELD','Il campo impedisce l’uso dello strumento.');
      if(isHeldBlockedByAbility(p.abilities))fail(409,'HELD_BLOCKED_KLUTZ','Impaccio impedisce l’uso dello strumento tenuto.');
      if(!master||(!hasManualHeldFields&&berryRule)){
        if(!berryRule)fail(501,'BATTLE_EFFECT_PROFILE_NOT_MIGRATED');
        if(isBerryBlockedByOpponent(state.participants,p))fail(409,'BERRY_BLOCKED_UNNERVE','Agitazione impedisce di consumare la Bacca.');
        if(isRipenHealingBerry(berryRule,p.abilities)&&(state.combatEffects[key]?.ripenHealing??0)<(berryRule.hp??0))fail(501,'BERRY_RIPEN_REQUIRES_MASTER','Il Master deve indicare la cura della Bacca con Maturazione.');
        heldPayload=berryRuleToHeldPayload(berryRule);
        const card=await actorValues(db,campaign,heldOwner(state,p));
        if(!card?.heldInventoryId||card.heldItemName!==p.heldItem)fail(409,'BATTLE_HELD_CHANGED');
        berryInventory=card.heldInventoryId;
        serverDerivedBerry=true;
      }else{
        heldPayload={
          ...(typeof body.hpDelta==='number'&&Number.isInteger(body.hpDelta)?{hpDelta:body.hpDelta}:{}),
          ...(typeof body.willDelta==='number'&&Number.isInteger(body.willDelta)?{willDelta:body.willDelta}:{}),
          ...(typeof body.cureCondition==='string'?{cureCondition:cleanText(body.cureCondition,40)}:{}),
          ...(Array.isArray(body.cureConditions)?{cureConditions:body.cureConditions.filter((c):c is string=>typeof c==='string').map(c=>cleanText(c,40)).filter(Boolean)}:{}),
          ...(typeof body.stat==='string'?{stat:cleanText(body.stat,24).toLowerCase()}:{}),
          ...(typeof body.amount==='number'&&Number.isInteger(body.amount)?{amount:body.amount}:{})
        };
      }
    }else if(kind==='switcher'){
      if(!p.trainerId)fail(400,'SWITCHER_REQUIRES_TRAINER');
      await assertCanSwitch(db,campaign,state,p);
      const ownerKey=switcherOwnerToken(p);
      if(state.switcherRound[ownerKey]===state.round)fail(409,'SWITCHER_LIMIT','Hai già effettuato un cambio in questo round.');
      if(!canUseSwitcher(state,p,p,{forced:false,cannotSwitch:p.trapped}))fail(409,'SWITCHER_UNAVAILABLE');
      switchToPokemonId=typeof body.switchToPokemonId==='number'&&Number.isInteger(body.switchToPokemonId)?body.switchToPokemonId:0;
      if(!switchToPokemonId||switchToPokemonId===p.pokemonId)fail(400,'INVALID_SWITCH_TARGET');
      const loaded=orderRoster??await loadBattleRoster(db,campaign,p.trainerId);
      const nextMon=loaded?.battlePokemon.find(m=>m.values.dbId===switchToPokemonId);
      if(!nextMon||nextMon.values.hpCurrent<=0)fail(409,'SWITCH_POKEMON_UNAVAILABLE');
      if(!state.abilitySelections?.[String(nextMon.values.dbId)])fail(409,'BATTLE_ABILITIES_REQUIRED');
    }else if(kind==='mega'){
      if(!p.isPokemon||!p.pokemonId||!p.trainerId)fail(400,'MEGA_REQUIRES_POKEMON');
      if(p.trainerId&&state.megaUsed?.[String(p.trainerId)]!==undefined)fail(409,'MEGA_ALREADY_USED','L’Allenatore ha già usato la Megaevoluzione.');
      if(hasBattleMega(state,p.pokemonId))fail(409,'ALREADY_MEGA');
      if((p.willCurrent??0)<1)fail(409,'WILL_UNAVAILABLE','Serve almeno 1 Punto Volontà per megaevolvere.');
      megaBonus={
        defense:typeof body.defenseBonus==='number'&&Number.isInteger(body.defenseBonus)?body.defenseBonus:1,
        specialDefense:typeof body.specialDefenseBonus==='number'&&Number.isInteger(body.specialDefenseBonus)?body.specialDefenseBonus:1,
        ...(typeof body.types==='string'?{types:cleanText(body.types,80)}:{}),
        ...(typeof body.name==='string'?{name:cleanText(body.name,80)}:{})
      };
    }else if(kind==='stabilize'){
      const hour=await getCampaignHour(db,campaign);
      if(hour!==null){
        const usedStab=await db.prepare('SELECT 1 FROM battle_stabilizations WHERE campaign=? AND subject_kind=? AND subject_id=? AND used_hour=?')
          .bind(campaign,p.kind,p.pokemonId??p.trainerId??0,hour).first();
        if(usedStab)fail(409,'STABILIZE_USED','Stabilizzare già tentato in questa ora di campagna.');
      }
    }else if(kind==='ambush'){
      assertAmbushPair(state,p,targets);
    }else if(kind==='react'&&typeof body.reactionTo==='string'&&state.pending[body.reactionTo]){
      const reactRule=parseReactionRule(typeof body.reactionTag==='string'?body.reactionTag:cleanText(body.label,120));
      const parentPending=state.pending[body.reactionTo];
      rule=reactRule;
      if(rule)checkReactionRule(rule,reactionRule(parentPending));
    }

    let accuracyBase:number|undefined,damageBase:number|undefined,lucky:PendingAction['lucky'];
    let mode:TargetMode='',manualRangeGrant:string|undefined;
    let mechanic:MechanicRule|undefined;
    let danceCopy:PendingAction['danceCopy'];
    let effectProfile:PendingAction['effectProfile'],accuracyPenalty=0,accuracyModifier=0;
    let move=kind==='move'&&body.move&&typeof body.move==='object'?body.move as BattleMove:undefined;
    let usageRules:MoveUsageRules|undefined;
    if(kind==='move'&&body.moveId===undefined&&p.pokemonId){
      const restriction=state.closeout?.[p.pokemonId];
      if(!master&&((restriction?.supportUntil??0)>=state.round||(restriction?.previousRoundUntil??0)>=state.round||
        Object.values(state.participants).some(o=>o.active&&o.team!==p.team&&o.pokemonId&&state.closeout?.[o.pokemonId]?.imprison)))
        fail(409,'MOVE_RESTRICTED','Seleziona una mossa preparata per verificare le restrizioni.');
      // Ad hoc rolls cannot stand in for a learned move or unlock Last Resort.
      if(move)move={...move,id:undefined,moveId:undefined,slug:undefined,furiousChain:undefined};
      if(move)await assertMoveAllowed(db,campaign,state,p,{},move);
    }
    if(kind==='move'&&body.reactionTo&&body.moveId===undefined)fail(409,'MOVE_NOT_REACTION');
    if(kind==='move'&&body.moveId!==undefined){
      if(typeof body.moveId!=='number'||!Number.isSafeInteger(body.moveId)||!p.pokemonId||(body.moveId<1&&!state.battleForms[p.pokemonId]?.mega?.card))
        fail(400,'INVALID_MOVE');
      const loaded=orderRoster??(p.trainerId?await loadBattleRoster(db,campaign,p.trainerId):null);
      const wild=tx.wild.get(p.pokemonId);
      const pokemon=wild?{values:battlePokemonValues(JSON.parse(wild.profile))}:loaded?.battlePokemon.find(mon=>mon.values.dbId===p.pokemonId);
      const learnedMoves=state.transformations?.[p.pokemonId]?.moves??(state.battleForms[p.pokemonId]?.mega?.card??pokemon?.values)?.moves??[];
      const known=learnedMoves.find(move=>move.id===body.moveId);
      if(!known||!known.isLearned||!known.isPrepared)fail(409,'MOVE_NOT_PREPARED');
      move={...known};
      if(asleepMove&&!move.moveId)fail(409,'CONDITION_PREVENTS_ACTION');
      let ruleTarget='';
      if(move.moveId){
        const catalogueId=move.moveId;
        const power=await db.prepare('SELECT power FROM teaching_moves WHERE id=?').bind(move.moveId).first<string>('power');
        if(typeof power==='string'&&/^\d+$/.test(power))move.power=Number(power);
        const book=await db.prepare('SELECT record FROM battle_move_catalog WHERE id=?').bind(move.moveId).first<string>('record');
        if(asleepMove&&!book)fail(409,'CONDITION_PREVENTS_ACTION');
        if(book){
          tx.catalogueReads.set(move.moveId,book);
          const record=JSON.parse(book);
          const requiresSleep=record.slug==='sleep-talk'||record.slug==='snore';
          if(asleepMove&&!requiresSleep)fail(409,'CONDITION_PREVENTS_ACTION','Il Pokémon sta dormendo.');
          if(requiresSleep&&!state.conditions[key]?.sleep)fail(409,'SLEEP_REQUIRED','Questa mossa richiede che il Pokémon dorma.');
          usageRules=moveUsageRulesFromRecord(record);
          ruleTarget=cleanText(record.target,100);
          mode=targetMode(record.target,record.slug);
          const {groups,masterMove,extras,healRule,fieldRule,chargeRule,timingRule,missRecoil,poolMode,mechanic:serverRule,shieldContact,shieldRule,closeoutHit,drain,optionalEffect,sceneRule,advancedMove,...metadata}=battleCatalogueMetadata(record);
          if(fieldRule?.requiresTerrain&&!activeTerrain(state))fail(409,'TERRAIN_REQUIRED','Ferrorullo richiede un terreno speciale attivo.');
          mechanic=serverRule;
          if(isDanceMove(record.name_en))danceCopy={id:catalogueId,version:await hash(book),
            move:{...move,...metadata,targetMode:mode,moveGroup:cleanText(record.move_group,100)}};
          move=equippedMove<BattleMove>(p,{...move,...metadata,targetMode:mode,moveGroup:cleanText(record.move_group,100)});
          if(move.forbidUserType){
            const access=checkExtensionUser({},p,p,{mechanicsProfile:{mechanics:[{kind:'forbidUserType',type:move.forbidUserType}]}});
            if(access.status==='blocked')fail(409,'MOVE_USER_TYPE',access.reason);
          }
          const shieldMove=record.slug==='protect'||record.slug==='detect'||record.slug==='feint'?record.slug:undefined;
          if(shieldRule&&damageCategory(move.category)!=='support')fail(409,'MOVE_PROFILE_MISMATCH');
          if(!shieldRule&&shieldMove&&shieldMove!=='feint'){
            if(damageCategory(move.category)!=='support')fail(409,'MOVE_PROFILE_MISMATCH');
            mode='self';
            move.targetMode=mode;
            if(typeof body.reactionTo==='string'){
              const attack=state.pending[body.reactionTo];
              if(attack?.kind!=='move'||attack.key===p.key||!attack.targets.includes(p.key)||attack.shields?.[p.key])fail(409,'INVALID_REACTION_TARGET');
            }
          }
          if(move.effects&&!move.immunityBypass&&!masterMove&&!extras&&!mechanic&&!move.closeoutDice&&!healRule&&!fieldRule&&!chargeRule&&!timingRule&&!missRecoil&&!poolMode&&!move.heldLoss&&!move.recharge&&!move.forcedCritical&&!shieldRule&&!shieldMove&&!groups&&!closeoutHit&&!drain&&!optionalEffect&&!sceneRule&&!advancedMove)fail(501,'MOVE_EFFECTS_NOT_MIGRATED');
          if(move.immunityBypass||masterMove||extras||mechanic||move.closeoutDice||healRule||fieldRule||chargeRule||timingRule||missRecoil||poolMode||move.heldLoss||move.recharge||move.forcedCritical||shieldRule||shieldMove||closeoutHit||groups||drain||optionalEffect||sceneRule||advancedMove||applyHeldAddedGroups([],heldCarrier(p),move).length){
            if(hooks.length||body.condition)fail(400,'MOVE_EFFECTS_FROM_CATALOGUE');
            if(optionalEffect&&damageCategory(move.category)!=='support')fail(409,'MOVE_PROFILE_MISMATCH');
            effectProfile={id:catalogueId,version:await hash(book),masterMove,extras,healRule,fieldRule,chargeRule,timingRule,missRecoil,poolMode,shieldContact,shieldRule,shieldMove,closeoutHit,drain,optionalEffect,sceneRule,advancedMove};
          }
          if(record.slug==='sleep-talk'&&effectProfile?.masterMove){
            const moves=learnedMoves.filter(m=>m.isLearned&&(m.moveId??m.id)!==catalogueId);
            const enemies=Object.values(state.participants).filter(t=>t.active&&t.pokemonId&&t.team!==p.team);
            for(const enemy of enemies)await refreshActionVitals(db,campaign,state,enemy);
            const conscious=enemies.filter(t=>(t.hpCurrent??0)>0);
            const choice=planCloseoutSleepTalk({state:{round:state.round,participants:state.participants},member:p,
              card:{moves:moves.map(m=>({name:m.name,id:m.id,moveId:m.moveId??undefined,isLearned:true}))},sleepTalkMoveId:catalogueId,hpByKey:Object.fromEntries(conscious.map(t=>[t.key,t.hpCurrent!])),
              moveIndex:drawIndex(Math.max(1,moves.length)),targetIndex:drawIndex(Math.max(1,conscious.length))});
            if(choice.status==='error')fail(409,'SLEEP_TALK_UNAVAILABLE',choice.reason);
            Object.assign(effectProfile,{sleepChoice:choice.move+' → '+choice.target});
          }
          if(extras?.some(r=>r.kind==='naturalGift'||r.kind==='heldThrow')){
            if(isBattleItemRestricted({itemEmbargo:state.itemEmbargo,fieldHasItemRestriction:fieldBlocksGear(state)},p))fail(409,'ITEM_RESTRICTED');
            const card=await moveItemCard(db,campaign,state,p);
            const choices=master?body.moveItemChoices as {berryClass?:string;flavor?:string}|undefined:undefined;
            const prepared=prepareItemMove(move,{mechanicsProfile:{mechanics:extras}},card,heldItemFromCard(card),choices??{});
            if(prepared.status!=='ok')fail(409,prepared.code,prepared.message);
            moveHeldIdentity=heldItemIdentity(card);
            if(typeof prepared.move.naturalGiftType==='string')move.type=prepared.move.naturalGiftType;
            if(typeof prepared.move.throwDice==='number')move.throwDice=prepared.move.throwDice;
          }
          if(pokemon)physicalShell(move,liveTraits(state,p,pokemon.values).stats);
          const restriction=applyMoveProfile(state,p,move,extras);
          if(restriction)fail(409,'MOVE_USAGE_BLOCKED',restriction);
          move.contact=battleIsClosePhysical(move,{properties_text:move.properties},p)&&
            !heldBonus(heldCarrier(p),'suppressContactTriggers',move);
        }
        if(typeof body.reactionTo==='string'){
          const parent=state.pending[body.reactionTo];
          if(!parent)fail(404,'PENDING_NOT_FOUND');
          rule=parseReactionRule(move.reaction);
          if(!rule)fail(409,'MOVE_NOT_REACTION');
          checkReactionRule(rule,reactionRule(parent));
          if(rule.timing==='early'&&parent.damageByTarget?.[key])fail(409,'DAMAGE_ALREADY_ROLLED');
        }

      }
      if(body.reactionTo&&!rule)fail(409,'MOVE_NOT_REACTION');
      if(move.effects&&!effectProfile)fail(501,'MOVE_EFFECTS_NOT_MIGRATED');
      if(pokemon){
        await assertMoveAllowed(db,campaign,state,p,pokemon.values,move,effectProfile?.sceneRule);
        applyAuraWheel(state,p,move);
        if(mode||targets.length||effectProfile){
          const visible=(t:{visible:boolean;trainerId:number|null})=>master||t.visible||t.trainerId===p.trainerId;
          if(body.manualRangeGrant!==undefined){
            if(!master||!['single','singleEnemy'].includes(mode)||damageCategory(move.category)==='support'||
              targets.length!==1||body.manualRangeGrant!==targets[0])fail(403,'INVALID_RANGE_GRANT');
            manualRangeGrant=targets[0];
          }
          if(loaded&&p.trainerId)rosterChanges.set(p.trainerId,loaded);
          await refreshTargetHp(db,campaign,state,visible);
          const candidates=targetCandidates(state,p,mode,visible,manualRangeGrant).filter(k=>!effectProfile?.advancedMove||state.participants[k].isPokemon);
          if(mode==='randomEnemy'){
            const effects=ensureCombatEffect(state,key);
            effects.targetDraw??={};
            const turn=state.round+':'+state.turnSequence;
            const prior=effects.targetDraw[known.id!];
            if(body.tableTarget!==undefined&&(!master||typeof body.tableTarget!=='string'||!candidates.includes(body.tableTarget)))
              fail(403,'INVALID_TABLE_TARGET');
            const drawn=prior?.turn===turn?prior.target:typeof body.tableTarget==='string'?body.tableTarget:drawTarget(candidates);
            effects.targetDraw[known.id!]={turn,target:drawn};
            targets=[drawn];
          }
          targets=selectTargets(state,p,mode,candidates,targetLimit(pokemon.values),targets);
          if(mode==='single'&&targets.length===1){
            // Only already authorized and reachable participants can intercept.
            const redirect=resolveRedirectTargets({round:state.round,source:p,sourceOutOfRange:p.outOfRange,
              attacker:p,move,ruleSlug:move.slug,ruleTarget,targets,
              redirectEffects:Object.fromEntries(candidates.map(k=>[k,state.combatEffects[k]?.redirect??{}])),
              participants:candidates.map(key=>({member:state.participants[key],card:state.participants[key]}))});
            if(!redirect.ok)fail(409,'REDIRECT_CHOICE_REQUIRED',redirect.reason);
            targets=redirect.targets;
          }
          if(effectProfile?.extras?.some(r=>r.kind==='requiresItemPresence')&&targets.some(k=>!hasBattleItemPresence(state,state.participants[k],!!state.participants[k].heldItem)))
            fail(409,'ITEM_REQUIRED','Il bersaglio deve tenere uno strumento o il suo lato deve averne usato uno.');
          if(effectProfile?.extras){
            const rules={mechanicsProfile:{mechanics:effectProfile.extras}};
            const reaction=checkCatalogReaction(rules,state,p,targets,body.reactionTo);
            if(!reaction.ok)fail(409,'MOVE_REACTION',reaction.reason);
            const allies=validateOtherAlliesTargets(state,p,targets,rules);
            if(allies.status==='blocked')fail(409,'MOVE_ALLIES',allies.reason);
            if(effectProfile.extras.some(r=>r.kind==='requiresCondition')&&targets.some(k=>!state.conditions[k]?.sleep))
              fail(409,'SLEEP_REQUIRED','Il bersaglio deve essere addormentato.');
          }
          if(effectProfile?.closeoutHit==='pollen'&&targets.length===1&&state.participants[targets[0]].team===p.team){
            move.category='Supporto';
            move.damageFormula=null;
          }
          if(['transform','grudge','futureSight'].includes(effectProfile?.closeoutHit??'')&&targets.some(k=>!state.participants[k]?.pokemonId))
            fail(409,'POKEMON_TARGET_REQUIRED','La mossa richiede un Pokémon con scheda.');
          if(move.slug&&!effectProfile?.advancedMove&&((V6_EVOLUTION_MOVES as readonly string[]).includes(move.slug)||['shadow-force','sky-drop'].includes(move.slug))){
            const slug=move.slug;
            const recipient=state.participants[targets[0]];
            const release=state.combatEffects[p.key]?.charge?.moveId===move.id;
            const prepared=planV6Prepare({state,source:p,card:pokemon.values,move,targets,master,body,release,
              rules:{slug,mechanicsProfile:{mechanics:[{kind:'phaseSix',move:slug}]}},
              shadowWoundsTableReady:true,campaignHour:slug==='shadow-force'?await getCampaignHour(db,campaign):null,
              targetCardsByPokemonId:recipient?.pokemonId?{[recipient.pokemonId]:{...recipient}}:{}});
            if(!prepared.ok)fail(409,'V6_PREPARATION',prepared.reason);
          }
          if(effectProfile?.advancedMove){
            if(targets.some(t=>!state.participants[t]?.pokemonId))fail(409,'POKEMON_TARGET_REQUIRED');
            const slug=effectProfile.advancedMove;
            // D1 only records the stage number. It cannot prove a species is at its final stage.
            const rules={slug,mechanicsProfile:{mechanics:[{kind:'phaseSix',move:slug}]}};
            const prepared=planV6Prepare({state,source:p,card:pokemon.values,move,targets,master,body,rules});
            if(!prepared.ok)fail(409,'V6_PREPARATION',prepared.reason);
            if(typeof prepared.move.v6Environment==='string'){
              move.v6Environment=prepared.move.v6Environment;
              move.type=resolveEffectiveMove({state,move,rules,attacker:{...p,dbId:p.pokemonId}}).type;
            }
          }
          if(effectProfile&&!targets.length)fail(400,'TARGET_REQUIRED');
        }
        const values=liveTraits(state,p,pokemon.values) as unknown as Record<string,unknown>;
        const repeats=effectProfile?.extras?.filter(r=>['repeatModifiers','repeatHitEffect','repeatConditionLimit','chainReward'].includes(r.kind));
        if(repeats?.length){
          Object.assign(move,chainContext(state,p.key,move,targets));
          move.repeatPenalty=repeatModifier({mechanicsProfile:{mechanics:repeats}},move).accuracyPenalty;
        }
        ({accuracyBase,accuracyPenalty,accuracyModifier}=moveAccuracy(state,p,move,values));
        const suppressType=typeKey(move.type??'');
        const damage=computeDamageBase({state:{damageMode:state.combatRules.damageMode,effects:state.effects,round:state.round,participants:state.participants,combatEffects:state.combatEffects,
          typePowerSuppressedMoveTypes:suppressType&&(state.closeout?.[p.pokemonId]?.powerZero?.[suppressType]||
            Object.values(state.effects).some(e=>e.fieldRule?.effect==='typePowerSuppression'&&e.fieldRule.moveType===suppressType))?[suppressType]:[]},
          move,rules:{power:move.power,mechanicsProfile:{mechanics:effectProfile?.extras?.filter(r=>r.kind==='powerOverride')??[]}},attacker:{...values,dbId:p.pokemonId}});
        damageBase=damage.base??undefined;
        if(damage.lucky&&damage.base!==null){
          lucky=damage.lucky;
          damageBase=damage.base-lucky.included;
        }
        if(mechanic?.kind==='dynamicDamagePool'){
          if(targets.length!==1)fail(400,'SINGLE_TARGET_REQUIRED');
          const result=catalogDamagePool({source:mechanic.source,requiresTwoHp:mechanic.requiresTwoHp===true},p,state.participants[targets[0]]);
          if(!result.ok)fail(409,'MOVE_HP_REQUIRED',result.reason);
          if(result.pool===null)fail(409,'MOVE_DATA_REQUIRED');
          damageBase=result.pool;
          if(state.combatRules.damageMode==='lucky')lucky={power:0,included:0};
        }
        if(effectProfile?.poolMode){
          const victim=state.participants[targets[0]];
          if(targets.length!==1||!victim?.pokemonId)fail(400,'SINGLE_TARGET_REQUIRED');
          damageBase=['targetAttack','knockout'].includes(effectProfile.poolMode)?undefined:closeoutBase(state,p,victim,effectProfile.poolMode);
          if(state.combatRules.damageMode==='lucky')lucky={power:0,included:0};
        }
        if((move.closeoutDice||state.closeout?.[p.pokemonId]?.electricCharge)&&damageBase!==undefined){
          damageBase=Math.min(100,damageBase+closeoutDiceBonus({round:state.round,closeout:state.closeout,closeoutFaints:state.closeoutFaints,terrainType:terrainV6(state)},p,
            {mechanicsProfile:{mechanics:[{kind:'closeoutDice',mode:move.closeoutDice}]}},move,{loyalty:pokemon.values.loyalty}));
        }
      }
      if(loaded&&p.trainerId)rosterChanges.set(p.trainerId,loaded);
    }
    const parent=typeof body.reactionTo==='string'?state.pending[body.reactionTo]:undefined;
    if(move?.slug==='magic-coat'){
      if(!parent?.move||damageCategory(parent.move.category)!=='support'||state.participants[parent.key]?.team===p.team||
        !parent.targets.some(k=>k===key||parent.move?.targetMode==='enemySide'&&state.participants[k]?.team===p.team))
        fail(409,'MAGIC_COAT_TARGET','Magivelo richiede una mossa di supporto avversaria in arrivo.');
    }
    if(parent?.chargePreparation)fail(409,'CHARGE_PREPARATION','La preparazione non apre una finestra di reazione.');
    if(parent&&kind==='move'&&activeTerrain(state)==='terrain-psychic'&&groundedInBattle(state,p))
      fail(409,'REACTION_BLOCKED','Campo Psichico impedisce le mosse di reazione a terra.');
    if(isClash(kind)&&(!parent?.roll||!p.trainerId||!p.pokemonId))fail(409,'CLASH_REQUIRES_POKEMON');
    if(parent&&state.preparedCounters?.[key]?.mode==='bide'&&(kind==='evade'||isClash(kind))&&damageCategory(parent.move?.category)!=='support')
      fail(409,'BIDE_ACTIVE','Pazienza richiede di rinunciare a Schivata e Contrasto.');
    const defense=!!parent?.roll&&isDefense(kind);
    const autoDefense=defense&&state.combatRules.autoRoll&&!!p.trainerId&&!!p.pokemonId;
    let inputRoll=kind==='noDefense'?undefined:body.roll;
    let deferredSkill:PendingAction['deferredSkill'];
    let skillLabel:string|undefined;
    if(kind==='skill'){
      if(!p.trainerId||p.isPokemon||typeof body.skill!=='string')fail(400,'INVALID_SKILL','Seleziona una competenza dell’Allenatore.');
      const sheet=await db.prepare(`SELECT ${profileColumns} FROM roster r ${profileJoins} WHERE r.campaign=? AND r.trainer=?`)
        .bind(campaign,p.trainerId).first<RollProfile>();
      const skills=sheet&&battleTrainerSkills(sheet,p.trainerId);
      const skill=skills&&Object.hasOwn(skills,body.skill)&&skills[body.skill];
      if(!skill||!Number.isSafeInteger(skill.pool)||skill.pool<1)fail(409,'SKILL_UNAVAILABLE','Competenza non disponibile sulla scheda.');
      skillLabel=skill.name;
      if(body.deferAccuracy===true){
        deferredSkill={id:body.skill,formula:skill.formula};
        accuracyBase=skill.pool;
        inputRoll=undefined;
      }else{
        const raw:Body=state.combatRules.autoRoll?{mode:'digital'}:body.roll&&typeof body.roll==='object'?body.roll as Body:{mode:'digital'};
        if((raw.mode??'successes')==='successes'&&Number(raw.successes)>skill.pool)fail(400,'INVALID_SKILL_SUCCESSES');
        inputRoll={...raw,pool:skill.pool,automatic:0,chanceDie:false,formula:skill.formula,
          difficulty:Math.max(Number(raw.difficulty??1),reservedActions(state,key)+1)};
      }
    }
    if(kind==='capture'&&(state.combatRules.autoRoll||body.roll!==undefined))
      inputRoll=await prepareBallThrow(db,campaign,state,p,body.roll);
    if(kind==='ambush'){
      inputRoll=await ambushInput(db,campaign,state,p,false,body.roll,master);
      if((p.hpCurrent??0)<1)fail(409,'AMBUSH_NOT_AVAILABLE');
    }
    if(kind==='move'&&body.moveId!==undefined&&state.combatRules.autoRoll)
      inputRoll=normalizeDigitalCommand({...body,action:'submit',kind}).roll;
    if(defense){
      if(parent.kind!=='move'||parent.key===key||!parent.roll?.passed||pendingDefense(state,parent,key))fail(409,'INVALID_REACTION_TARGET');
      if(kind!=='noDefense'){
        await refreshActionVitals(db,campaign,state,p);
        rule={timing:'early',number:6};
        if(kind==='evade'&&!defenseChoices(state,parent,p,[]).includes(kind))fail(409,'EVASION_UNAVAILABLE');
        const difficulty=Math.max(1,targetAccuracy(parent,key));
        if(!autoDefense&&(!inputRoll||typeof inputRoll!=='object'||Array.isArray(inputRoll)))fail(400,'DEFENSE_ROLL_REQUIRED');
        const input=(autoDefense?{mode:'digital'}:inputRoll) as Record<string,unknown>;
        inputRoll={...input,difficulty,chanceDie:false};
        if(p.trainerId&&p.pokemonId){
          const loaded=orderRoster??await loadBattleRoster(db,campaign,p.trainerId);
          const mon=loaded?.battlePokemon.find(m=>m.values.dbId===p.pokemonId);
          if(!mon)fail(409,'BATTLE_PARTICIPANT_STALE');
          const values=liveTraits(state,p,mon.values);
          if(isClash(kind)){
            const known=values.moves?.find(m=>m.id===body.moveId&&m.isLearned&&m.isPrepared);
            if(!known?.moveId)fail(409,'MOVE_NOT_PREPARED');
            const book=await db.prepare('SELECT record FROM battle_move_catalog WHERE id=?').bind(known.moveId).first<string>('record');
            if(!book)fail(409,'CLASH_MOVE_MISSING');
            tx.catalogueReads.set(known.moveId,book);
            const record=JSON.parse(book);
            usageRules=moveUsageRulesFromRecord(record);
            const metadata:BattleMove&{sceneRule?:SceneRule}=battleCatalogueMetadata(record);
            move={id:known.id,moveId:known.moveId,name:known.name,type:metadata.type??known.type,
              category:metadata.category??known.category,targetMode:targetMode(record.target,record.slug)};
            move.slug=metadata.slug;move.furiousChain=metadata.furiousChain;
            applyAuraWheel(state,p,move);
            await assertMoveAllowed(db,campaign,state,p,values,move,metadata.sceneRule);
            if(!defenseChoices(state,parent,p,[move]).includes(kind))fail(409,'CLASH_UNAVAILABLE');
          }
          const [derived,formula]=kind==='clash'?['physicalClash','Forza + Contrasto']:
            kind==='specialClash'?['specialClash','Speciale + Contrasto']:['evasion','Destrezza + Evasione'];
          const pool=values.derived?.[derived]??battleFormulaPool(formula,values as unknown as Record<string,unknown>);
          if(pool==null)fail(501,'DEFENSE_POOL_NOT_MIGRATED');
          if((input.mode??'successes')==='successes'&&Number(input.successes)>pool)fail(400,'INVALID_EVASION_SUCCESSES');
          inputRoll={...input,pool,formula,difficulty,chanceDie:false,automatic:0};
        }
      }
    }
    // A04/A05: port of pokelar_battle_check_move_usage (battle_routes.php:214-291),
    // called for the same kinds as PHP (battle_routes.php:2451,2480,2646 and
    // battle_maneuvers.php:77). Item/capture pay through the participant ledger key,
    // as in the Worker's single-payer ledger.
    const usageKinds=new Set(['move','evade','clash','specialClash','react','item','capture','flee','grapple','stabilize','help','cover']);
    if(usageKinds.has(kind)){
      const chargePayer=kind==='item'||kind==='capture';
      const eventRows=await db.prepare('SELECT data_json FROM battle_events WHERE campaign=? AND battle=? AND round_number=? ORDER BY id')
        .bind(campaign,battleId,state.round).all<Record<string,unknown>>();
      const roundEvents=eventRows.results.map(row=>{
        try{return JSON.parse(String(row.data_json)) as Record<string,unknown>;}catch{return {};}
      });
      const usage=planCheckMoveUsage({
        state:{round:state.round,rechargeDebts:state.rechargeDebts,weather:activeWeather(state),closeout:state.closeout,
          combatEffects:state.combatEffects as unknown as MoveUsageState['combatEffects'],
          participants:state.participants,pending:state.pending,moduleRules:state.moduleRules,turnSequence:state.turnSequence,
          finishedActions:state.finishedActions,combatRules:state.combatRules},
        roundEvents,key,kind:ledgerKind(kind),move,rules:usageRules??null,
        pokemon:{dbId:p.pokemonId,abilities:p.abilities},
        reactionTo:chargePayer?null:typeof body.reactionTo==='string'?body.reactionTo:null,
        targets:chargePayer?[]:targets
      });
      if(!usage.ok)fail(409,'MOVE_USAGE_BLOCKED',usage.error.message);
    }
    const charging=state.combatEffects[key]?.charge;
    const continuing=!!charging&&kind==='move'&&move?.id===charging.moveId;
    if(charging&&(kind==='move'||isClash(kind))&&move?.id!==charging.moveId)
      fail(409,'CHARGE_MOVE','Durante la carica puoi usare solo la mossa caricata.');
    if(continuing){
      if(charging.lastOpportunity===state.round+':'+(state.turnSequence??0))fail(409,'CHARGE_WAIT','Attendi la prossima occasione di turno.');
      if(JSON.stringify(targets)!==JSON.stringify(charging.targets))fail(409,'CHARGE_TARGETS','Conserva i bersagli della carica.');
      if(!charging.roll||!effectProfile?.chargeRule)fail(409,'CHARGE_STALE');
    }
    let chargeCount=kind==='move'&&effectProfile?.chargeRule
      ?continuing?charging.remaining??0:chargeActions({mechanicsProfile:{mechanics:[effectProfile.chargeRule]}},activeWeather(state)):0;
    const gear=heldCarrier(p);
    const skipCharge=!continuing&&chargeCount>0&&heldBonus(gear,'skipCharge')&&gear.heldChoice?.chargeMove===move?.id
      ?heldItemIdentity(gear):undefined;
    if(skipCharge){
      if(chargeCount>1)fail(409,'CHARGE_DECISION','Vigorerba con due preparazioni richiede una decisione del Master.');
      chargeCount=0;
    }
    if(kind==='move'){
      for(const target of targets)if(target!==key&&chargeReach(state,state.participants[target],move).status==='blocked')
        fail(409,'CHARGE_RANGE','Il bersaglio è fuori portata durante la carica.');
      if(Object.values(state.pending).some(a=>a.key===key&&a.kind==='move'&&(a.effectProfile?.chargeRule||effectProfile?.chargeRule)))
        fail(409,'CHARGE_PENDING');
    }
    const useWillFate=!continuing&&body.willFate===true;
    let roll:BattleRoll|undefined;
    if(continuing)roll=charging.roll as BattleRoll;
    else if(!(kind==='move'&&(body.deferAccuracy===true||state.effects.gravity&&(!master||typeof (body.roll as {jumpFly?:boolean})?.jumpFly!=='boolean')))&&inputRoll&&typeof inputRoll==='object'&&!Array.isArray(inputRoll)){
      const input=inputRoll as Record<string,unknown>;
      const canonical=body.moveId!==undefined&&kind==='move';
      if(canonical&&accuracyBase===undefined)fail(501,'ACCURACY_FORMULA_NOT_MIGRATED');
      if(canonical&&(input.mode??'successes')==='successes'&&typeof input.successes==='number'&&input.successes>accuracyBase!)
        fail(400,'INVALID_ACCURACY_SUCCESSES');
      const prepared=canonical?{...input,pool:Math.min(100,accuracyBase!),automatic:0,
        difficulty:Math.min(100,Math.max(Number(input.difficulty??1),reservedActions(state,key)+1)+(state.effects.gravity&&(body.roll as {jumpFly?:boolean})?.jumpFly===true?2:0)),formula:move?.accuracyFormula}:input;
      await refreshActionVitals(db,campaign,state,p);
      roll=rollBattlePool(prepared,useWillFate);
      if(canonical){
        accuracyPenalty=shieldPenalty(state,p,effectProfile,accuracyPenalty);
        closeoutAccuracy(state,p,targets,roll);
      }
      if(kind==='evade'&&parent)closeoutAccuracy(state,p,[parent.key],roll,true);
      if(canonical&&!roll.chanceDie){roll.accuracyPenalty=accuracyPenalty;roll.accuracyModifier=accuracyModifier;}
      applyBattleActionModifiers(state,p,prepared,roll,master,{ignorePain:!!lowHpMoveAbility(p,move?.type)});
    }
    if(useWillFate){
      if(!roll||roll.chanceDie)fail(409,'FATE_UNAVAILABLE','Forza il destino richiede un tiro modificabile.');
      const spend=await spendBattleWill(db,campaign,state,p,'fate');
      newEvents.push({kind:'will',key:p.key,trainerId:p.trainerId,public:false,label:`${p.publicName}: Volontà (fate)`,will:spend});
    }

    let module: string|undefined;
    if(kind==='module'){
      module=canonicalBattleModule(body.module);
      if(!module)fail(400,'INVALID_MODULE');
      if(module==='DEX'){
        if(state.moduleRules.DEX==='blocked'||targets.length!==1||!state.participants[targets[0]].pokemonId)
          fail(403,'BATTLE_DEX_NOT_AUTHORIZED');
        const equipment=await dexEquipment(db,{...member,role:'trainer',trainerId:String(p.trainerId)});
        if(!equipment?.level)fail(403,'DEX_NOT_EQUIPPED');
      }else{
        const modRule=state.moduleRules[module]??'approval';
        if(!BATTLE_OPTIONAL_MODULES.has(module)||modRule==='blocked'||p.isPokemon||!p.trainerId)
          fail(403,'BATTLE_MODULE_NOT_AUTHORIZED');
        if(targets.length>1)fail(400,'INVALID_TARGETS');
        const equipment=await equippedModule(db,{...member,role:'trainer',trainerId:String(p.trainerId)},module);
        if(!equipment?.level)fail(403,'MODULE_NOT_EQUIPPED','Equipaggia il modulo richiesto sul PokéLar.');
      }
    }
    const id=crypto.randomUUID().slice(0,12);
    const maneuverHour=kind==='stabilize'?await getCampaignHour(db,campaign):null;
    const encore=p.pokemonId?state.encores?.[p.pokemonId]:undefined;
    const constraint=enforceCloseoutEncore({state:{round:state.round,closeout:encore?{[p.pokemonId!]:{encore}}:{}},
      member:p,kind:ledgerKind(kind),moveId:move?.id??null,reaction:!!body.reactionTo,
      override:master&&kind==='other'&&!!cleanText(body.note,1000)});
    if(!constraint.ok)fail(409,'ENCORE_REQUIRED',constraint.reason);
    const pendingItem:PendingAction={moveHeldIdentity,
      ...(constraint.enforced&&encore?{encoreStep:encore.sequence.length}:{}),
      skipCharge,
      ...(move?.slug==='shell-trap'||move?.slug==='bide'?{chargePreparation:true}:{}),
      ...(chargeCount?{chargePreparation:true,chargeActions:chargeCount}:continuing?{chargeRelease:true}:{}),
      ...(continuing?{accuracyLocked:true,fatePrompt:false}:{}),
      id,key,trainerId:p.trainerId??0,kind,deferredSkill,label:skillLabel??(kind==='noDefense'?'Nessuna risposta':kind==='evade'?'Schivata':kind==='recharge'?'Ricarica obbligatoria':(body.moveId!==undefined?move?.name:cleanText(body.label,120))||move?.name||kind),note:cleanText(body.note,500),
      ...(autoDefense?{autoDefense:true}:{}),
      ...(parent?{reactionRoot:parent.reactionRoot??parent.id}:{}),...(rule?{reactionRule:rule}:{}),
      targets,roll,module,actionKey:key,actionCost:isFree?0:1,countsAction:!isFree,
      ...(body.fatePrompt===false?{fatePrompt:false}:{}),
      move,danceCopy,accuracyBase,damageBase,lucky,manualRangeGrant,effectProfile,mechanic,accuracyPenalty,accuracyModifier,
      hooks:hooks.length?hooks:undefined,
      masterDefinedEffects:master&&(hooks.length>0||(kind==='held'&&!serverDerivedBerry)||kind==='mega'),
      ...(serverDerivedBerry?{serverDerivedBerry:true,berryInventory}:{}),
      condition:typeof body.condition==='string'?body.condition:undefined,
      reactionTo:typeof body.reactionTo==='string'?body.reactionTo:null,
      maneuverParent:maneuverParent??null,
      maneuverHour,
      inventoryId,captureBall,capturePool,captureItemId,captureSection,captureProfile,switchToPokemonId,itemPayload,heldPayload,megaBonus,
      createdAt:new Date().toISOString()
    };
    if(kind==='move'&&targets.length){
      if(targets.length>1)pendingItem.originalTargets=[...targets];
      if(!p.abilities?.some(a=>['keen-eye','sguardofermo'].includes(a))){
        for(const target of targets){
          const victim=state.participants[target];
          const incoming=move?.id&&target!==key?heldBonus(heldCarrier(victim),'incomingLowAccuracy'):0;
          if(incoming)(pendingItem.targetPenalties??={})[target]=incoming;
          if(targets.length>1&&victim.team!==p.team&&state.conditions[target]?.confusion&&victim.abilities?.some(a=>['tangled-feet','intricopiedi'].includes(a))){
            pendingItem.targetPenalties??={};
            pendingItem.targetPenalties[target]=incoming+2;
          }
        }
      }
    }
    if(state.ambush&&kind==='move'&&!pendingItem.reactionTo)state.ambush.used=true;
    if(pendingItem.reactionTo)state.pending[pendingItem.reactionTo].accuracyLocked=true;
    if(move?.closeoutDice==='synchronized'){
      move.closeoutRound=true;
      const partner=findCloseoutPartner(state,p);
      if(partner&&state.pending[partner].move){
        move.closeoutSynchronized=true;
        state.pending[partner].move!.closeoutSynchronized=true;
      }
    }
    if(p.pokemonId&&!['noDefense','pass'].includes(kind)&&state.combatEffects[p.key]?.willCostRound===state.round){
      await refreshActionVitals(db,campaign,state,p);
      if(!p.willCurrent)fail(409,'WILL_UNAVAILABLE','Volontà insufficiente per il costo di Fragortempo.');
      await applyParticipantHpDelta(db,campaign,state,p,0,-1,false);
      const will=state.will[p.key]??={round:state.round,roundMode:null,painIgnored:0,spentLast:false};
      will.spentLast=Number(p.willCurrent)===0;
    }
    state.pending[id]=pendingItem;
    newEvents.push({kind:'submit',label:`${p.publicName}: ${pendingItem.label}`,key,roll});
    responsePayload={pendingId:id,roll};
    };
    if(action==='submit')await submitOrder(body,master,member);
    else{
      if(status!=='active'&&!(status==='draft'&&ambushPending))fail(409,'BATTLE_NOT_ACTIVE');
      const plan=planDisobedienceDecision({state,actorRole:member.role,body});
      if(!plan.ok)fail(plan.code,'INVALID_DISOBEDIENCE_DECISION',plan.reason);
      const order=state.pending[plan.removePendingId];
      delete state.pending[plan.removePendingId];
      if(plan.choice==='lose'){
        assertActionCapacity(state,order.key,1);
        if(plan.attackToNoDefense){
          const attack=state.pending[plan.attackToNoDefense.attackId];
          (attack.responsesByTarget??={})[order.key]={kind:'noDefense',passed:false,successes:0};
          attack.accuracyLocked=true;
        }
        state.roundActions[order.key]=(state.roundActions[order.key]??0)+1;
        newEvents.push(plan.logEntry);
      }else{
        await submitOrder(plan.order,plan.isMasterReplacement,plan.isMasterReplacement?member:
          {...member,role:'trainer',trainerId:String(order.trainerId)},true);
        const event=newEvents.at(-1)!;
        event.label=order.label+' · '+(plan.isMasterReplacement?'Azione sostitutiva':'Ordine confermato')+' · '+event.label;
        event.disobedienceDecision=plan.choice;
      }
    }
  }else if(action==='roll_accuracy'){
    if(!master)fail(403,'MASTER_ONLY');
    if(status!=='active')fail(409,'BATTLE_NOT_ACTIVE');
    const id=cleanText(body.pendingId||body.id,60);
    const pending=Object.hasOwn(state.pending,id)?state.pending[id]:undefined;
    if(!pending||(pending.kind!=='move'&&!pending.deferredSkill))fail(404,'PENDING_NOT_FOUND');
    assertReactionReady(state,pending);
    if(pending.askFate)fail(409,'FATE_DECISION_PENDING','Attendi la scelta sulla Volontà.');
    if(pending.accuracyLocked)fail(409,'ACCURACY_ALREADY_ROLLED','Tiro precisione già registrato per questa mossa.');
    const targetKey=cleanText(body.targetKey,80);
    if(targetKey&&!pending.targets.includes(targetKey))fail(404,'TARGET_NOT_FOUND');
    const source=state.participants[pending.key];
    const hadRoll=!!pending.roll;
    let roll:BattleRoll;
    if(pending.roll&&!(body.roll&&typeof body.roll==='object'&&!Array.isArray(body.roll))){
      // Matches BattleControl.tsx "Associa bersaglio" when player already submitted roll
      roll=pending.roll;
    }else if(pending.roll){
      fail(409,'ACCURACY_ALREADY_ROLLED','Tiro precisione già registrato per questa mossa.');
    }else{
      const rollInput:Record<string,unknown>=pending.move?.id&&state.combatRules.autoRoll?{mode:'digital'}:(body.roll&&typeof body.roll==='object'&&!Array.isArray(body.roll))
        ?body.roll as Record<string,unknown>
        :{mode:'digital',pool:typeof body.pool==='number'?body.pool:0,difficulty:typeof body.difficulty==='number'?body.difficulty:1};
      if(rollInput.willFate===true)fail(400,'USE_SPEND_WILL','Usa il comando Volontà per spendere la risorsa.');
      const gravity=state.effects.gravity&&pending.move;
      const jump=(body.roll as {jumpFly?:boolean})?.jumpFly;
      if(gravity&&typeof jump!=='boolean')fail(409,'GRAVITY_CHOICE','Indica se la mossa richiede salto o volo.');
      const prepared=pending.accuracyBase===undefined?rollInput:{...rollInput,pool:Math.min(100,pending.accuracyBase),automatic:0,
        difficulty:Math.min(100,Math.max(Number(rollInput.difficulty??1),reservedActions(state,pending.actionKey??pending.key,id)+1)+(gravity&&jump?2:0)),formula:pending.deferredSkill?.formula??pending.move?.accuracyFormula};
      if(pending.accuracyBase!==undefined&&(prepared.mode??'successes')==='successes'&&typeof prepared.successes==='number'&&prepared.successes>pending.accuracyBase)
        fail(400,'INVALID_ACCURACY_SUCCESSES');
      roll=rollBattlePool(prepared,false);
      if(source&&pending.effectProfile?.shieldMove)
        pending.accuracyPenalty=shieldPenalty(state,source,pending.effectProfile,pending.accuracyPenalty??0);
      if(!roll.chanceDie){roll.accuracyPenalty=pending.accuracyPenalty;roll.accuracyModifier=pending.accuracyModifier;}
      if(source){
        await refreshActionVitals(db,campaign,state,source);
        if(pending.move?.id)closeoutAccuracy(state,source,pending.targets,roll);
        applyBattleActionModifiers(state,source,prepared,roll,master,{ignorePain:!!lowHpMoveAbility(source,pending.move?.type)});
      }
      pending.roll=roll;
    }
    assertActionCapacity(state,pending.actionKey??pending.key,actionCost(pending),id);
    if(hadRoll||pending.deferredSkill)pending.accuracyLocked=true;
    newEvents.push({kind:'roll_accuracy',label:`Precisione: ${pending.label}`,key:pending.key,public:false,roll});
    responsePayload={pendingId:id,...(targetKey?{targetKey}:{}),roll};
  }else if(action==='roll_damage'){
    if(!master)fail(403,'MASTER_ONLY');
    if(status!=='active')fail(409,'BATTLE_NOT_ACTIVE');
    const id=cleanText(body.pendingId||body.id,60);
    const pending=Object.hasOwn(state.pending,id)?state.pending[id]:undefined;
    if(!pending||pending.kind!=='move')fail(404,'PENDING_NOT_FOUND');
    assertReactionReady(state,pending);
    if(pending.askFate)fail(409,'FATE_DECISION_PENDING','Attendi la scelta sulla Volontà.');
    if((pending.move?.id&&!pending.roll)||(pending.roll&&!pending.roll.passed))fail(409,'ACCURACY_FAILED');
    if(pending.chargePreparation)fail(409,'CHARGE_PREPARATION','La preparazione non infligge danno.');
    const rawTarget=cleanText(body.targetKey,80);
    const targetKey=rawTarget||(pending.targets.length===1?pending.targets[0]:'');
    if(!targetKey||!pending.targets.includes(targetKey))fail(400,'TARGET_REQUIRED','Specifica un bersaglio valido della mossa.');
    const target=state.participants[targetKey];
    if(!target)fail(404,'PARTICIPANT_NOT_FOUND');
    checkTargetRange(state,pending,target);
    if(pending.damageByTarget?.[targetKey])fail(409,'DAMAGE_ALREADY_ROLLED');
    if(targetMissed(pending,targetKey))fail(409,'ACCURACY_FAILED');
    if(pendingDefense(state,pending,targetKey))
      fail(409,'BATTLE_PENDING_REACTIONS','Risolvi prima le reazioni e le richieste collegate.');
    await refreshActionVitals(db,campaign,state,target);
    await assertDefenseChosen(db,campaign,state,pending,target);
    if(moveBlocked(state,pending,targetKey)==='clash')fail(409,'TARGET_CLASHED');
    if(moveBlocked(state,pending,targetKey)==='evade')fail(409,'TARGET_EVADED');
    const source=state.participants[pending.key];
    if(!source)fail(409,'BATTLE_PARTICIPANT_STALE');
    const damageMode=state.combatRules.damageMode??'standard';
    await refreshActionVitals(db,campaign,state,source);
    const reads=await damageDefenses(db,campaign,state,[pending]);
    const currentDefense=await currentBattleDefense(db,campaign,target.pokemonId);
    if((pending.effectProfile||pending.mechanic)&&(body.category!==undefined||body.attackType!==undefined||body.damaging===false))
      fail(400,'MOVE_EFFECTS_FROM_CATALOGUE');
    if(pending.effectProfile?.closeoutHit||pending.effectProfile?.sceneRule?.mode==='stealIncreases')await checkedEffectRecord(db,pending.effectProfile);
    if(pending.moveHeldIdentity&&(heldItemIdentity(await moveItemCard(db,campaign,state,source))!==pending.moveHeldIdentity||
      isBattleItemRestricted({itemEmbargo:state.itemEmbargo,fieldHasItemRestriction:fieldBlocksGear(state)},source)))fail(409,'BATTLE_HELD_CHANGED');
    if(pending.effectProfile?.extras?.some(r=>r.kind==='requiresItemPresence')&&!hasBattleItemPresence(state,target,!!target.heldItem))fail(409,'ITEM_REQUIRED');
    const plan=damagePlan(state,pending,reads,body);
    const {attackType:atkType,category}=plan.options;
    const damaging=category!=='support'&&body.damaging!==false;
    const weather=pending.move?.slug==='hydro-steam'&&conditionWeather(state,source)==='sole-cocente'?null:conditionWeather(state,target),terrain=activeTerrain(state);
    const ladder=pending.damageLadder;
    const progressive=!!ladder||(pending.originalTargets??pending.targets).length>1;
    pending.accuracyLocked=true;
    pending.damageByTarget??={};
    const gas=gasAtDamage(source,target);
    if(gas)(pending.gasAtDamage??={})[targetKey]=gas;
    const clearsBurn=pending.effectProfile?.closeoutHit==='clearBurn'&&
      ['burn','majorBurn','severeBurn'].some(id=>state.conditions[target.key]?.[id]);
    if(pending.effectProfile?.poolMode==='knockout'){
      await checkedEffectRecord(db,pending.effectProfile);
      const shield=shieldAgainst(state,pending,targetKey);
      const check=computeDamageWithWeather({rawSuccesses:0,defense:0,attackType:atkType,defenderTypes:target.types??'',
        damaging:true,weather,terrain,category,...damageAbilityContext(state,source,target,atkType)});
      const fixedDamage=(target.hpCurrent??0)+1;
      const damage=check.typeMod===null||shield.negate||shield.reduction||
        source.team===target.team&&hasAbility(target,'friend-guard','amicoscudo','telepathy','telepatia')?0:fixedDamage;
      const staged={damage,defenseVersion:currentDefense?.version,typeMod:check.typeMod,beforeDefense:0,weatherMod:0,screenMod:0,
        details:{effect:check.typeMod,fixedDamage,shieldReduction:shield.reduction,contactId:shield.contactId}};
      pending.damageByTarget[targetKey]=staged;
      newEvents.push({kind:'roll_damage',label:pending.label+' · Danno fisso',key:pending.key,targetKey,public:false,...staged});
      responsePayload={pendingId:id,targetKey,...staged};
    }else if(!damaging||clearsBurn){
      const staged={damage:0,defenseVersion:currentDefense?.version,typeMod:0,beforeDefense:0,weatherMod:0,screenMod:0,damageRule:damageMode,details:{effect:0,fixedDamage:0,damageRule:damageMode}};
      pending.damageByTarget[targetKey]=staged;
      newEvents.push({kind:'roll_damage',label:`Danno: ${pending.label} → ${target.publicName}`,key:pending.key,targetKey,public:false,...staged});
      responsePayload={pendingId:id,targetKey,...staged};
    }else{
      const input=body.roll&&typeof body.roll==='object'&&!Array.isArray(body.roll)?body.roll as Record<string,unknown>:{};
      const rollObj:Record<string,unknown>=pending.move?.id&&state.combatRules.autoRoll
        ?{mode:'digital',situational:input.situational,beforeDefense:input.beforeDefense}:input;
      const field=plan.fieldByTarget[targetKey];
      if(plan.highestDefense!==null&&field.order<plan.highestDefense)
        fail(409,'HIGHER_DEFENSE_FIRST','Risolvi prima i bersagli con la Difesa più alta.');
      const basePool=pending.chargeRelease&&pending.move?.slug==='bide'?pending.damageBase:pending.effectProfile?.poolMode==='targetAttack'
        ?computeDamageBase({state:{effects:state.effects,damageMode:state.combatRules.damageMode},move:pending.move??{},rules:{power:pending.move?.power,closeoutMode:{closeoutPool:'targetAttack'}},
          attacker:{stats:reads.cards.get(targetKey)?.stats}}).base
        :pending.effectProfile?.poolMode?closeoutBase(state,source,target,pending.effectProfile.poolMode)
        :ladder?.before??(pending.mechanic?.kind==='dynamicDamagePool'
        ?pending.damageBase:body.beforeDefense??rollObj.beforeDefense??pending.damageBase);
      if(typeof basePool!=='number'||!Number.isInteger(basePool))fail(400,'DAMAGE_BASE_REQUIRED','Indica il pool base del danno prima della difesa.');
      const luckyPower=damageMode==='lucky'&&!pending.effectProfile?.poolMode?(ladder?.luckyPower??body.luckyPower??pending.lucky?.power??(!pending.move?.id?pending.move?.power:undefined)):0;
      if(typeof luckyPower!=='number'||!Number.isInteger(luckyPower)||luckyPower<0||luckyPower>100)
        fail(501,'LUCKY_POWER_REQUIRED','Indica la potenza fissa della mossa Lucky.');
      if(basePool<0||basePool>100)fail(400,'INVALID_ROLL_VALUE','Valore numerico fuori intervallo.');
      const {ability,abilityDice,statStageMod:atkStageMod}=plan;
      const situational=body.modifiers??rollObj.situational??0;
      if(typeof situational!=='number'||!Number.isInteger(situational)||Math.abs(situational)>100)fail(400,'INVALID_DAMAGE_MODIFIER');
      const extraMods=ladder?.modifiers.situational??situational;
      const {defense,weatherDice,terrainDice,profile}=field;
      if(profile.missing)fail(409,'MOVE_DATA_REQUIRED',profile.missing);
      const bonuses={...plan.damageBonuses,critical:field.critical};
      const modifiers={...bonuses,situational:extraMods,statStageMod:atkStageMod,abilityDice,itemDice:plan.itemDice,profileDice:profile.amount,meteo:weatherDice,terreno:terrainDice};
      const beforeDefense=Math.max(0,basePool+Object.values(modifiers).reduce((sum,n)=>sum+n,0));
      const fullPool=damageMode==='lucky'?Math.min(100,Math.max(0,beforeDefense)):Math.min(100,Math.max(1,beforeDefense-defense));
      let damageRoll:BattleRoll;
      let progress:Record<string,unknown>={};
      if(damageMode==='average'||damageMode==='maximum'){
        // Round the complete pool, never each increment separately.
        damageRoll=rollBattlePool({mode:'successes',pool:fullPool,difficulty:0,
          successes:damageMode==='maximum'?fullPool:Math.ceil(fullPool/2),formula:damageMode});
      }else if(progressive){
        const {roll,...info}=progressiveDamageRoll(rollObj,fullPool,ladder?.roll);
        damageRoll=roll;
        progress=info;
      }else{
        const mode=typeof rollObj.mode==='string'?rollObj.mode:'digital';
        damageRoll=rollBattlePool({...rollObj,mode,pool:fullPool,difficulty:0});
        if(damageMode==='lucky'&&damageRoll.successes>damageRoll.pool)
          fail(400,'INVALID_LUCKY_ROLL','I successi superano i dadi del Danno Lucky.');
      }
      if(source)applyBattleActionModifiers(state,source,rollObj,damageRoll,master,{damage:true,ignorePain:!!ability});
      if(progressive)pending.damageLadder={...plan.options,category,before:basePool,modifiers,roll:damageRoll,luckyPower};
      const {reduction:shieldReduction,contactId}=shieldAgainst(state,pending,targetKey);
      const calc=computeDamageWithWeather({
        shieldReduction,rawSuccesses:(damageRoll.effectiveSuccesses??damageRoll.successes)+luckyPower+(vulnerableInCharge(state,target,pending.move)?2:0),
        attackType:atkType,defenderTypes:target.types??'',...damageAbilityContext(state,source,target,atkType,pending.effectProfile?.closeoutHit,pending.move),
        damaging:true,defense:damageMode==='lucky'?defense:0,weather,terrain,category,minimumOnHit:damageMode!=='lucky'&&pending.roll?.passed===true,poolAdjustedEnvironment:true,
        hasReflect:!vulnerableInCharge(state,target,pending.move)&&!piercesLayer(pending,'forceField')&&hasScreen(state,target.team,'reflect'),
        hasLightScreen:!vulnerableInCharge(state,target,pending.move)&&!piercesLayer(pending,'forceField')&&hasScreen(state,target.team,'light-screen')
      });
      if(damageMode==='lucky'){
        const attack=typeKey(atkType);
        const cancelled=calc.typeMod===null||(weather==='desertico'&&attack==='water')||
          (weather==='temporale'&&attack==='fire');
        const luckyRaw=Math.max(0,luckyPower+(damageRoll.effectiveSuccesses??damageRoll.successes)+(vulnerableInCharge(state,target,pending.move)?2:0)-defense+(calc.typeMod??0));
        const luckyBase=Math.max(0,(luckyRaw>0?Math.max(1,luckyRaw+calc.weatherMod):0)+calc.screenMod-shieldReduction);
        const adjusted=adjustAbilityDamage(luckyBase,{attackType:atkType,category,typeMod:calc.typeMod,...damageAbilityContext(state,source,target,atkType,pending.effectProfile?.closeoutHit,pending.move)});
        calc.damage=cancelled?0:adjusted.damage;
        if(!cancelled&&Object.keys(adjusted.changes).length)calc.abilityDamageAdjustments=adjusted.changes;
      }
      const damageBreakdown={basePool,stab:bonuses.stab,critical:bonuses.critical,statStageMod:atkStageMod,extraMods,abilityDice,weatherDice,terrainDice,defense,fullPool};
      const theft=stolenTraits(state,pending,target);
      if(theft&&calc.typeMod!==null){
        ensureCombatEffect(state,source.key).traits=theft.attacker;
        ensureCombatEffect(state,target.key).traits=theft.defender;
      }
      if(pending.effectProfile?.extras?.some(r=>r.kind==='damageHpFloor'))calc.damage=Math.min(calc.damage,Math.max(0,(target.hpCurrent??0)-1));
      if(pending.effectProfile?.poolMode==='endeavor')
        calc.damage=Math.min(calc.damage,Math.max(0,(target.hpCurrent??0)-(source.hpCurrent??0)));
      const staged={damage:calc.damage,typeMod:calc.typeMod,beforeDefense,weatherMod:calc.weatherMod,screenMod:calc.screenMod,damageRule:damageMode,damageRoll,damageBreakdown,defenseVersion:currentDefense?.version,details:{...progress,shieldReduction,contactId,damageRoll,effect:calc.typeMod,beforeDefense:basePool,defense,fullPool,damageRule:damageMode,
        weatherReduction:Math.max(0,-calc.weatherMod),minimumOnHit:damageMode!=='lucky'&&pending.roll?.passed===true,...(calc.abilityDamageAdjustments?{abilityDamageAdjustments:calc.abilityDamageAdjustments}:{}),...(calc.abilityImmunity?{abilityImmunity:calc.abilityImmunity}:{}),...(damageMode==='lucky'?{luckyPower}:{}),...(profile.trace?.length?{mechanicTrace:profile.trace}:{}),poolModifiers:{...(profile.amount?{'Meccanica mossa':profile.amount}:{}),stab:bonuses.stab,critical:bonuses.critical,statStageMod:atkStageMod,extraMods,...(plan.itemDice?{strumento:plan.itemDice}:{}),meteo:weatherDice,terreno:terrainDice,...plan.abilityModifiers}}};
      pending.damageByTarget[targetKey]=staged;
      newEvents.push({kind:'roll_damage',label:`Danno: ${pending.label} → ${target.publicName}`,key:pending.key,targetKey,public:false,damage:calc.damage,damageRule:damageMode,roll:damageRoll,details:staged.details});
      responsePayload={pendingId:id,targetKey,...staged};
    }
  }else if(action==='resolve'){
    if(!master)fail(403,'MASTER_ONLY');
    const id=cleanText(body.pendingId||body.id,60);
    const pending=Object.hasOwn(state.pending,id)?state.pending[id]:undefined;
    if(!pending)fail(404,'PENDING_NOT_FOUND');
    const source=state.participants[pending.key];
    if(pending.kind==='disobedience')fail(409,'DISOBEDIENCE_DECISION_REQUIRED');
    let decision=cleanText(body.decision,40)||'apply';
    if(pending.deferredSkill&&!pending.roll&&decision==='confirm')fail(409,'SKILL_ROLL_REQUIRED','Registra prima la prova.');
    if(pending.askFate&&decision!=='cancel')fail(409,'FATE_DECISION_PENDING','Attendi la scelta sulla Volontà.');
    if(decision==='cancel'){
      const cancelled=cancelPendingTree(state,[id]);
      if(cancelled.size>1)newEvents.push({kind:'cancel_dependants',key:pending.key,label:'Richieste collegate annullate',public:false,count:cancelled.size-1});
    }
    if(decision!=='cancel'&&source?.pokemonId&&!state.abilitySelections?.[String(source.pokemonId)])fail(409,'BATTLE_ABILITIES_REQUIRED');
    if(decision!=='cancel'&&!pending.masterDefinedEffects&&
      (pending.hooks?.length||(pending.kind==='held'&&!pending.serverDerivedBerry)||pending.kind==='mega'))
      fail(501,'BATTLE_EFFECT_PROFILE_NOT_MIGRATED','Annulla la richiesta precedente e ridefinisci l’effetto come Master.');
    let resolutionTargets=pending.targets;
    if(pending.kind==='move'&&decision!=='cancel'&&(pending.targets.length||body.targetKey!==undefined)){
      const selected=body.targetKey===undefined?pending.targets[0]:body.targetKey;
      if(typeof selected!=='string'||!pending.targets.includes(selected))fail(404,'TARGET_NOT_FOUND');
      if(pending.move?.id&&!pending.roll)fail(409,'ACCURACY_REQUIRED');
      resolutionTargets=[selected];
    }
    if(decision!=='cancel'){
      if(pending.effectProfile?.masterMove&&!cleanText(body.note,1000))
        fail(409,'MASTER_DECISION_REQUIRED','Registra la decisione del Master nelle note della risoluzione.');
      if(pending.effectProfile?.closeoutHit||pending.effectProfile?.masterMove)await checkedEffectRecord(db,pending.effectProfile);
      assertReactionReady(state,pending);
      const blocked=pendingDefense(state,pending,resolutionTargets[0]);
      if(blocked)fail(409,'BATTLE_PENDING_REACTIONS','Risolvi prima le reazioni e le richieste collegate.');
    }
    if(source&&decision!=='cancel'&&['item','held','capture'].includes(pending.kind)&&
      isBattleItemRestricted({itemEmbargo:state.itemEmbargo,fieldHasItemRestriction:fieldBlocksGear(state)},source))fail(409,'ITEM_RESTRICTED');
    if(source?.pokemonId&&decision!=='cancel')await updateFury(db,campaign,state,source,newEvents,pending);
    if(source?.pokemonId&&pending.kind==='move'&&!pending.counted&&decision!=='cancel'){
      if(pending.effectProfile?.extras?.some(r=>r.kind==='requiresFoodEvent')){
        const eat=findLastFoodEventIndex(state,source);
        if(eat===null)fail(409,'FOOD_REQUIRED');
        state.itemHistory![eat].belch=true;
      }
      if(pending.move?.chainKey){
        const chains=ensureCombatEffect(state,source.key).moveChains??={};
        const chain=chains[pending.move.chainKey]??={};
        if((chain.attempts??0)+1!==pending.move.repeatAttempt)fail(409,'STALE_CHAIN','Sequenza cambiata. Ripresenta la mossa.');
        chain.attempts=pending.move.repeatAttempt;
      }
      if(pending.moveHeldIdentity){
        const card=await moveItemCard(db,campaign,state,source);
        if(heldItemIdentity(card)!==pending.moveHeldIdentity||isBattleItemRestricted({itemEmbargo:state.itemEmbargo,fieldHasItemRestriction:fieldBlocksGear(state)},source))fail(409,'BATTLE_HELD_CHANGED');
        if(body.throwOnFailure===true&&!pending.roll?.passed&&pending.effectProfile?.extras?.some(r=>r.kind==='heldThrow'))
          await displaceHeld(db,campaign,state,source,source,id+'-throw','lost',true);
      }
      const actorRecord=state.closeout?.[source.pokemonId];
      if(actorRecord?.powder&&typeKey(pending.move?.type??'')==='fire'){
        delete actorRecord.powder;
        if(pending.move?.power){
          const roll=rollBattlePool({mode:'digital',pool:pending.move.power,formula:'Polverabbia'});
          const applied=roll.successes?await applyParticipantHpDelta(db,campaign,state,source,-roll.successes):undefined;
          newEvents.push({kind:'move',label:source.publicName+' · Polverabbia',key:source.key,public:false,roll,applied});
        }
      }
      if(pending.move?.slug==='electro-shot'&&!pending.chargePreparation&&!pending.chargeRelease)
        profileTrait(state,source,source,'spe',1,true);
      if(pending.move?.slug&&pending.effectProfile?.extras?.some(r=>r.kind==='usageWindow'))
        ((state.catalogMoveRounds??={})[source.pokemonId]??={})[pending.move.slug]=state.round;
      const attempt=recordCloseoutAttempt({state,source,pending,rules:{slug:pending.move?.slug}});
      if(attempt.nextRecord)(state.closeout??={})[source.pokemonId]=attempt.nextRecord;
    }
    const cost=actionCost(pending);
    let counts=decision!=='cancel'&&(!pending.lineupOperations||decision==='confirm')&&cost>0;
    if(pending.encoreStep&&source?.pokemonId&&decision!=='cancel'&&(counts||pending.kind==='other')){
      const encore=state.encores?.[source.pokemonId];
      if(!encore||encore.round!==state.round||encore.sequence.length!==pending.encoreStep)
        fail(409,'ENCORE_STALE','Ripeti ha cambiato la sequenza. Ripresenta l’azione.');
      encore.sequence.shift();
    }
    if(counts){
      const payer=pending.actionKey??pending.key;
      assertActionCapacity(state,payer,cost,id);
      state.roundActions[payer]=(state.roundActions[payer]??0)+cost;
    }
    if(pending.kind==='recharge'&&counts){
      const consumed=consumeRecharge(state.rechargeDebts,source?.pokemonId,state.round);
      if(consumed.status!=='ok')fail(409,'RECHARGE_UNAVAILABLE');
      state.rechargeDebts=consumed.rechargeDebts;
      responsePayload.rechargeRemaining=consumed.remaining;
    }
    if(pending.kind==='module'&&['apply','hit','confirm'].includes(decision)){
      if(pending.module==='DEX'){
        const dexTarget=state.participants[pending.targets[0]];
        if(state.moduleRules.DEX==='blocked'||!dexTarget?.pokemonId)fail(403,'BATTLE_DEX_NOT_AUTHORIZED');
        state.dexGrants??={};
        state.dexGrants[String(pending.trainerId)]??={};
        state.dexGrants[String(pending.trainerId)][dexTarget.key]=dexTarget.pokemonId;
      }else if(pending.module){
        const canonicalMod=canonicalBattleModule(pending.module);
        const modRule=state.moduleRules[canonicalMod]??'approval';
        if(modRule==='blocked')fail(403,'BATTLE_MODULE_NOT_AUTHORIZED');
        if(modRule!=='action'&&pending.trainerId){
          state.moduleGrants??={};
          const tk=String(pending.trainerId);
          const current=state.moduleGrants[tk]??[];
          if(!current.includes(canonicalMod))state.moduleGrants[tk]=[...current,canonicalMod];
        }
        responsePayload={...responsePayload,moduleGranted:modRule!=='action'?canonicalMod:null};
      }
    }
    const weather=activeWeather(state),terrain=activeTerrain(state);
    const appliedByTarget:Record<string,unknown>={};
    const immuneTargets=new Set<string>();
    let addedEffects:AddedJournal=[];

    if(decision==='cancel'){
      // No side effects on cancel
    }else if(pending.kind==='capture'){
      const victimKey=pending.targets[0],victim=state.participants[victimKey];
      if(!victim?.active||!victim.isPokemon||victim.trainerId!==null||victim.captured)
        fail(409,'CAPTURE_TARGET_INVALID');
      if(!source?.active||source.isPokemon||source.trainerId!==pending.trainerId||!pending.trainerId||!pending.inventoryId)
        fail(409,'CAPTURE_TRAINER_REQUIRED');
      await refreshActionVitals(db,campaign,state,source);
      if(!source.hpCurrent)fail(409,'CAPTURE_TRAINER_UNAVAILABLE');
      if(victim.pokemonId)requireCapturable(tx.wild.get(victim.pokemonId));
      const current=await peekBagItem(db,campaign,pending.trainerId,pending.inventoryId);
      const verifyBall=(ball:BagItem)=>{
        if(!ball.itemId||ball.itemId!==pending.captureItemId||ball.name!==pending.captureBall||
           (ball.section??null)!==(pending.captureSection??null))
          fail(409,'CAPTURE_BALL_CHANGED','Poké Ball cambiata. Annulla la richiesta e ripresentala.');
        return ball.itemId;
      };
      const item=verifyBall(current);
      const profile=await captureContract(db,campaign,item);
      if(JSON.stringify(profile)!==JSON.stringify(pending.captureProfile??null))fail(409,'CAPTURE_BALL_CHANGED');
      if(!pending.roll&&body.forceCapture!==true)fail(409,'CAPTURE_THROW_REQUIRED','Registra prima il lancio della Poké Ball.');
      for(const field of ['captureDefended','captureBroken','captureEscape'])
        if(body[field]!==undefined&&typeof body[field]!=='boolean')fail(400,'INVALID_CAPTURE_OUTCOME');
      const interrupted=pending.roll?.passed===false||body.captureDefended===true;
      if(interrupted){
        if(body.captureBroken===true)verifyBall(await consumeBagItem(db,campaign,pending.trainerId,pending.inventoryId));
        const result=body.captureBroken===true?'Poké Ball rotta':body.captureDefended===true?'Lancio respinto':'Lancio fallito';
        responsePayload={captured:false,captureResult:result};
        newEvents.push({kind:'capture',label:result,key:victimKey,public:true});
      }else{
        const destination=await captureDestination(db,campaign,pending.trainerId,body.reserve);
        verifyBall(await consumeBagItem(db,campaign,pending.trainerId,pending.inventoryId));
        const preview=capturePreview({rank:victim.rank,hpCurrent:victim.hpCurrent??0,hpMax:victim.hpMax??6,
          conditions:Object.keys(state.conditions[victimKey]??{})});
        const difficulty=preview.difficulty??body.captureDifficulty??(body.forceCapture===true?1:null);
        if(typeof difficulty!=='number'||!Number.isInteger(difficulty)||difficulty<1||difficulty>100)
          fail(400,'CAPTURE_DIFFICULTY_REQUIRED','Indica la difficoltà del sigillo.');
        const seal=profile?computeCaptureSeal(profile,{stats:{dex:victim.captureDex}},state.round,{
          night:body.captureNight===true,cave:body.captureCave===true,weightKg:victim.weightKg??
            (typeof body.captureWeightKg==='number'?body.captureWeightKg:null)}):null;
        if(seal?.status==='decision_needed')fail(409,seal.decision.code,seal.decision.message);
        const pool=seal?.pool??pending.capturePool;
        if(pool===undefined||(!pool&&!seal?.guaranteed))fail(409,'CAPTURE_SEAL_UNAVAILABLE');
        const raw=state.combatRules.autoRoll?{mode:'digital'}:body.captureRoll??body.roll;
        const input:Body=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw as Body:{};
        if(!seal?.guaranteed&&body.forceCapture!==true&&(!input.mode||
           input.mode==='successes'&&typeof input.successes!=='number'))fail(400,'CAPTURE_ROLL_REQUIRED');
        const roll=seal?.guaranteed
          ?{mode:'guaranteed',pool:0,successes:0,automatic:difficulty,passed:true,difficulty,formula:'Master Ball · sigillo garantito'}
          :rollBattlePool({mode:'digital',...input,pool,difficulty,automatic:preview.bonus,chanceDie:false,formula:'Efficacia del sigillo'});
        if(roll.successes>pool)fail(400,'INVALID_CAPTURE_SUCCESSES');
        let escapeRoll:BattleRoll|undefined;
        if(roll.passed&&!preview.knockedOut&&body.captureEscape===true&&hasAbility(victim,'run-away','fugafacile')){
          const base=body.captureEscapePool,threshold=body.captureEscapeDifficulty;
          if(typeof base!=='number'||!Number.isInteger(base)||base<0||base>100||
             typeof threshold!=='number'||!Number.isInteger(threshold)||threshold<1||threshold>100)
            fail(400,'INVALID_CAPTURE_ESCAPE');
          const fx=state.combatEffects[victimKey];
          escapeRoll=rollBattlePool({mode:'digital',pool:Math.min(100,base+(fx?.runAwayDice??0)),
            difficulty:threshold,formula:'Fugafacile · fuga dalla Poké Ball'});
          if(fx)delete fx.runAwayDice;
        }
        const captured=(roll.passed||body.forceCapture===true)&&!escapeRoll?.passed;
        let captureResult='Pokémon catturato';
        if(captured){
          if(state.combatEffects[victim.key]?.commanderBlocked)fail(409,'COMMANDER_LINKED');
          const happiness=Math.min(5,(preview.knockedOut?0:2)+(seal?.happinessBonus??0));
          const caughtId=await addCapturedPokemonToRoster(db,campaign,destination,victim,
            happiness,preview.knockedOut?0:1,current);
          victim.active=false;
          victim.captured=true;
          syncScene=true;
          responsePayload={pokemonDbId:caughtId};
        }else if(escapeRoll?.passed){
          captureResult='Fugafacile · il Pokémon esce dalla Poké Ball';
          queueBall(state,'recoverableBalls',pending.trainerId,current);
        }else if(hasTeamAbility(state,source,'ball-fetch','raccattapalle')){
          captureResult='Fallimento · Raccattapalle a fine round';
          queueBall(state,'roundBalls',pending.trainerId,current);
        }else if(roll.successes+preview.bonus<=difficulty-3){
          captureResult='Fallimento critico · Poké Ball inutilizzabile';
        }else{
          captureResult='Fallimento · Poké Ball recuperabile a fine scena';
          queueBall(state,'recoverableBalls',pending.trainerId,current);
        }
        responsePayload={...responsePayload,captured,sealRoll:roll,captureResult,...(escapeRoll?{escapeRoll}:{})};
        newEvents.push({kind:'capture',label:captured?`${victim.publicName} catturato con ${pending.captureBall}!`:
          victim.publicName+' · '+captureResult,key:victimKey,public:true,roll});
        if(escapeRoll)newEvents.push({kind:'capture',label:'Fugafacile',key:victimKey,public:true,roll:escapeRoll});
      }
    }else if(pending.kind==='item'&&source){
      if(!pending.inventoryId||!pending.trainerId)fail(400,'MISSING_ITEM');
      const target=state.participants[pending.targets[0]??pending.key]??source;
      const currentItem=await peekBagItem(db,campaign,pending.trainerId,pending.inventoryId!);
      const itemFx=await battleItemPayload(db,currentItem.itemId);
      if(JSON.stringify(itemFx)!==JSON.stringify(pending.itemPayload))
        fail(409,'BATTLE_ITEM_MODEL_CHANGED','Definizione dello strumento modificata. Invia una nuova richiesta.');
      if(itemFx.revive){
        await refreshActionVitals(db,campaign,state,target);
        if((target.hpCurrent??0)!==0)fail(409,'TARGET_CONSCIOUS','Il destinatario deve essere svenuto.');
      }else if(itemFx.requireConscious){
        await refreshActionVitals(db,campaign,state,target);
        if((target.hpCurrent??0)<=0)fail(409,'TARGET_FAINTED','Lo strumento non risveglia un bersaglio svenuto.');
      }
      await consumeBagItem(db,campaign,pending.trainerId,pending.inventoryId,itemFx.maxUses);
      const desiredHeal=itemFx.revive?(itemFx.revive==='fullHp'?Math.max(0,target.hpMax??0):1):(itemFx.hpDelta??0);
      if(desiredHeal>0){
        const heal=await allowedHealAmount(db,campaign,target,state,desiredHeal);
        if(heal>0||itemFx.willDelta)appliedByTarget[target.key]=await applyParticipantHpDelta(db,campaign,state,target,heal,itemFx.willDelta??0);
        else appliedByTarget[target.key]={delta:0,blocked:true};
      }else if(itemFx.willDelta){
        appliedByTarget[target.key]=await applyParticipantHpDelta(db,campaign,state,target,0,itemFx.willDelta);
      }
      if(itemFx.cureCondition){
        if(itemFx.cureCondition==='all')state.conditions[target.key]={};
        else if(state.conditions[target.key])delete state.conditions[target.key][itemFx.cureCondition];
      }
      rememberItem(state,source,target,currentItem.name??'Strumento','used',{inventoryId:currentItem.dbId,...(!itemFx.revive?{useProfile:itemFx}:{})});
      newEvents.push({kind:'item',label:`${source.publicName} usa strumento su ${target.publicName}`,key:target.key});
    }else if(pending.kind==='held'&&source){
      if(state.heldUsed[source.key])fail(409,'HELD_ALREADY_USED','Strumento tenuto già consumato in questa lotta.');
      const itemName=source.heldItem;
      if(pending.serverDerivedBerry){
        if(fieldBlocksGear(state))fail(409,'HELD_BLOCKED_FIELD','Il campo impedisce l’uso dello strumento.');
        if(isHeldBlockedByAbility(source.abilities))fail(409,'HELD_BLOCKED_KLUTZ','Impaccio impedisce l’uso dello strumento tenuto.');
        if(isBerryBlockedByOpponent(state.participants,source))fail(409,'BERRY_BLOCKED_UNNERVE','Agitazione impedisce di consumare la Bacca.');
        const latestRule=canonicalBerryRule(source.heldItem);
        if(!latestRule||JSON.stringify(berryRuleToHeldPayload(latestRule))!==JSON.stringify(pending.heldPayload))
          fail(409,'BATTLE_HELD_CHANGED','Strumento tenuto modificato. Invia una nuova richiesta.');
        const ripen=isRipenHealingBerry(latestRule,source.abilities);
        const amount=(ripen?state.combatEffects[source.key]?.ripenHealing:latestRule.hp)??0;
        if(amount<(latestRule.hp??0))fail(409,'BERRY_RIPEN_REQUIRES_MASTER');
        await consumeEquippedHeld(db,campaign,state,source,true,pending.berryInventory);
        appliedByTarget[source.key]=await applyBattleBerry(db,campaign,state,source,itemName!,latestRule,amount);
        if(ripen)delete state.combatEffects[source.key].ripenHealing;
      }
      state.heldUsed[source.key]=true;
      const hx=pending.serverDerivedBerry?{}:pending.heldPayload??{};
      if(hx.hpDelta&&hx.hpDelta>0){
        const heal=await allowedHealAmount(db,campaign,source,state,hx.hpDelta);
        if(heal>0||hx.willDelta)appliedByTarget[source.key]=await applyParticipantHpDelta(db,campaign,state,source,heal,hx.willDelta??0);
        else appliedByTarget[source.key]={delta:0,blocked:true};
      }else if(hx.willDelta){
        appliedByTarget[source.key]=await applyParticipantHpDelta(db,campaign,state,source,0,hx.willDelta);
      }
      if(hx.cureCondition){
        if(hx.cureCondition==='all')state.conditions[source.key]={};
        else if(state.conditions[source.key])delete state.conditions[source.key][hx.cureCondition];
      }
      if(hx.cureConditions?.length&&state.conditions[source.key]){
        for(const cond of hx.cureConditions)delete state.conditions[source.key][cond];
      }
      if(hx.stat){
        const fx=ensureCombatEffect(state,source.key);
        fx.statStages??={};
        fx.statStages[hx.stat]=clampStatStage((fx.statStages[hx.stat]??0)+(hx.amount??1));
      }
      newEvents.push({kind:'held',label:`${source.publicName}: attiva ${itemName||'strumento tenuto'}`,key:source.key});
    }else if(pending.lineupOperations&&decision==='confirm'){
      if(!source?.active||!source.trainerId||source.trainerId!==pending.trainerId||decision!=='confirm')fail(409,'INVALID_DEPLOY');
      const trainer=source.trainerId;
      const old=pending.recallKey?await recallCandidate(db,campaign,state,source,pending.recallKey):null;
      const next=pending.deployPokemonId?await deployCandidate(db,campaign,state,source,pending.deployPokemonId):null;
      const quota=planLineupCost(state,trainer,pending.lineupOperations);
      if(quota.cost!==cost)fail(409,'DEPLOY_QUOTA_CHANGED','Risolvi in ordine gli schieramenti o ripresenta la richiesta.');
      if(old&&!await pursuitDamage(db,campaign,state,old,newEvents)){
        if(counts)state.roundActions[source.key]-=cost;
        counts=false;
        decision='fail';
      }else{
        if(old){
          await updateFury(db,campaign,state,old,newEvents);
          old.active=false;
          if(state.activeKey===old.key)state.activeKey=currentTurnOrder(state).find(k=>state.participants[k].hpCurrent)??null;
          newEvents.push({kind:'withdraw',label:'Richiamo: '+old.publicName,key:old.key,public:old.visible});
        }
        if(next){
          const entering=next.existing??await makePokemonParticipant(db,campaign,state,trainer,next.mon,source.team,{});
          entering.active=true;
          entering.readyRound=state.round+1;
          state.participants[entering.key]=entering;
          if(old&&state.v6Wishes)state.v6Wishes=planV6InheritWish(state.v6Wishes,old.key,entering.key);
          (state.finishedActions??={})[entering.key]=true;
          await initialBattleConditions(db,campaign,state,entering);
          newEvents.push({kind:'add',label:'Ingresso: '+entering.publicName,key:entering.key,public:entering.visible});
        }
        const legal=validateOfficialLineup(state);
        if(!legal.ok)fail(409,'INVALID_LINEUP',legal.error.message);
        state.lineupChanges=quota.nextLineupChanges;
        syncScene=true;
      }
    }else if(pending.kind==='switcher'&&source&&source.trainerId&&pending.switchToPokemonId){
      await assertCanSwitch(db,campaign,state,source);
      if(await pursuitDamage(db,campaign,state,source,newEvents)){
        const nextKey=await switchPokemon(db,campaign,state,source,pending.switchToPokemonId,newEvents);
        syncScene=true;
        responsePayload={switchedTo:nextKey};
      }
    }else if(pending.kind==='mega'&&source&&source.pokemonId){
      if(source.stanceHp)fail(409,'MEGA_UNAVAILABLE');
      if(source.trainerId&&state.megaUsed?.[String(source.trainerId)]!==undefined)fail(409,'MEGA_ALREADY_USED','L’Allenatore ha già usato la Megaevoluzione.');
      await refreshActionVitals(db,campaign,state,source);
      if(!source.active||!source.trainerId||!source.hpCurrent||!source.willCurrent)fail(409,'MEGA_UNAVAILABLE');
      const applied=await applyRosterVitalDelta(db,campaign,source,0,-1,1);
      if(!applied)fail(409,'BATTLE_PARTICIPANT_STALE');
      const bonus=pending.megaBonus??{};
      const originalConditions=state.conditions[source.key]?JSON.parse(JSON.stringify(state.conditions[source.key])) as Record<string,BattleConditionRecord>:{};
      const originalWill={...(state.will[source.key]??{painIgnored:0,round:state.round,roundMode:null}),spentLast:applied.willAfter===0};
      source.hpCurrent=source.hpMax;
      source.willCurrent=source.willMax;
      const originalStabilized=state.combatEffects[source.key]?.stabilized?{...state.combatEffects[source.key].stabilized!}:undefined;
      state.battleForms[String(source.pokemonId)]={
        mega:{
          active:true,name:bonus.name||`Mega ${source.name}`,
          baseDefense:source.defense??1,baseSpecialDefense:source.specialDefense??1,baseTypes:source.types,
          originalConditions,originalWill,originalStabilized
        }
      };
      // Matching battle_mega.php: clear conditions, will state, and stabilized while Mega is active
      state.conditions[source.key]={};
      delete state.will[source.key];
      if(state.combatEffects[source.key]?.stabilized)delete state.combatEffects[source.key].stabilized;
      if(source.trainerId){
        state.megaUsed??={};
        state.megaUsed[String(source.trainerId)]=source.pokemonId;
      }
      source.defense=(source.defense??1)+(bonus.defense??1);
      source.specialDefense=(source.specialDefense??1)+(bonus.specialDefense??1);
      if(bonus.types)source.types=bonus.types;
      newEvents.push({kind:'mega',label:`${source.publicName} megaevolve!`,key:source.key});
      responsePayload={mega:true,transformationWill:{before:applied.willBefore,after:applied.willAfter}};
    }else if(pending.kind==='help'&&pending.maneuverParent&&state.pending[pending.maneuverParent]){
      const parent=state.pending[pending.maneuverParent];
      if(parent.roll||Object.hasOwn(parent.maneuverHelp??{},pending.key))
        fail(409,'HELP_UNAVAILABLE','Il tiro non può più ricevere Aiuto.');
      const help=grantHelpAnotherDice({existingHelp:parent.maneuverHelp,helperKey:pending.key,faces:pending.roll?.faces??[]});
      if(!help.ok)fail(409,'HELP_UNAVAILABLE',help.reason);
      parent.maneuverHelp=help.nextHelp;
      responsePayload={helpDice:help.granted};
      newEvents.push({kind:'maneuver',label:`${source?.publicName??pending.key}: +${help.granted} dadi di aiuto`,key:pending.key});
    }else if(pending.kind==='cover'&&pending.maneuverParent&&state.pending[pending.maneuverParent]){
      const parent=state.pending[pending.maneuverParent];
      const ally=pending.targets[0];
      if(ally&&parent.targets.includes(ally)){
        if(parent.damageByTarget?.[ally]||parent.responsesByTarget?.[ally]||parent.targets.includes(pending.key)||parent.originalTargets?.includes(pending.key))
          fail(409,'INVALID_COVER_TARGET');
        parent.targets=parent.targets.map(t=>t===ally?pending.key:t);
        delete parent.targetPenalties?.[ally];
        ensureCombatEffect(state,ally).maneuverCover=pending.key;
        newEvents.push({kind:'maneuver',label:`${source?.publicName??pending.key} protegge l’alleato!`,key:pending.key});
      }
    }else if((isDefense(pending.kind)||pending.kind==='react')&&pending.reactionTo&&state.pending[pending.reactionTo]){
      const parent=state.pending[pending.reactionTo];
      recordResponse(parent,pending,decision);
      const passed=parent.responsesByTarget![pending.key].passed;
      const outcome=pending.kind==='noDefense'?'Nessuna risposta':pending.kind==='evade'?'Schivata':
        isClash(pending.kind)?'Contrasto':'Reazione';
      newEvents.push({kind:'reaction',label:(source?.publicName??pending.key)+' · '+outcome+
        (pending.kind==='noDefense'?'':passed?' · riuscita':' · fallita'),key:pending.key});
    }else if(pending.kind==='flee'&&source){
      if(decision!=='cancel'&&!await pursuitDamage(db,campaign,state,source,newEvents))decision='fail';
      if(decision==='apply'||decision==='hit'||decision==='confirm'){
        if(Object.values(state.effects).some(e=>e.fieldRule?.effect==='block'||e.timingBlock&&e.protectedKey===source.key))fail(409,'CANNOT_FLEE','Il Pokémon è bloccato in campo.');
        source.active=false;
        syncScene=true;
        const activeCount=Object.values(state.participants).filter(m=>m.active&&(m.isPokemon||m.inArena)).length;
        newEvents.push({kind:'flee',label:`${source.publicName} fugge dallo scontro`,key:source.key});
        responsePayload={fled:true,fleeEnd:activeCount<=1};
      }
    }else if(pending.kind==='stabilize'&&source){
      const target=state.participants[pending.targets[0]??''];
      if(target){
        const passed=decision==='apply'||decision==='hit'||decision==='confirm';
        if(pending.maneuverHour!==null&&pending.maneuverHour!==undefined){
          tx.writes.push({sql:`INSERT OR IGNORE INTO battle_stabilizations(campaign,subject_kind,subject_id,used_hour,stabilized_kind,stabilized_id)
            SELECT ?,?,?,?,?,? WHERE 1=1`,args:[campaign,source.kind,source.pokemonId??source.trainerId??0,pending.maneuverHour,
              passed?target.kind:null,passed?(target.pokemonId??target.trainerId??0):null]});
        }
        if(passed){
          ensureCombatEffect(state,target.key).stabilized={campaignHour:pending.maneuverHour??null};
          newEvents.push({kind:'maneuver',label:`${target.publicName} stabilizzato`,key:target.key});
        }
      }
    }else if(pending.kind==='grapple'&&source){
      const target=state.participants[pending.targets[0]??''];
      if(target&&(decision==='apply'||decision==='hit'||decision==='confirm')){
        state.effects[`grapple:${source.key}`]={
          key:`grapple:${source.key}`,kind:'blocco',name:'Lotta in presa',team:target.team,
          rounds:null,secret:false,protectedKey:target.key,linkedTarget:source.key,owner:source.key,grapple:true
        };
        newEvents.push({kind:'maneuver',label:`${source.publicName} blocca ${target.publicName} in presa`,key:source.key});
      }
    }else if(pending.kind==='ambush'){
      if(!source||!pending.roll||state.ambush)fail(409,'AMBUSH_NOT_AVAILABLE');
      const target=assertAmbushPair(state,source,pending.targets);
      let passed=['apply','hit','confirm'].includes(decision)&&pending.roll.passed;
      if(passed){
        await refreshActionVitals(db,campaign,state,target);
        if((target.hpCurrent??0)>0){
          const opposition=body.opposition as Body|undefined;
          const input=await ambushInput(db,campaign,state,target,true,opposition?.[target.key],master);
          const roll=rollBattlePool(input);
          applyBattleActionModifiers(state,target,input,roll,master);
          passed=effectiveBattleSuccesses(pending.roll)>effectiveBattleSuccesses(roll);
          appliedByTarget[target.key]={opposition:roll,passed};
        }
      }
      if(passed){
        state.ambush={source:source.key,target:target.key};
        if(status==='active')state.activeKey=source.key;
      }
      newEvents.push({kind:'maneuver',label:passed?'Imboscata pronta su '+target.publicName:'Imboscata fallita',key:source.key,public:false});
    }else if(pending.chargePreparation&&decision!=='cancel'){
      if(decision==='confirm'&&pending.roll?.passed&&pending.effectProfile&&source?.pokemonId&&
         (pending.move?.slug==='shell-trap'||pending.move?.slug==='bide')){
        await checkedEffectRecord(db,pending.effectProfile);
        const armed=state.preparedCounters??={};
        const record=planCloseoutHeldMoveArm({},{key:source.key,pokemonId:source.pokemonId},{...pending,move:{...pending.move}},pending.move.slug==='bide'?'bide':'shellTrap');
        if(record&&!armed[source.key]){
          armed[source.key]=record;
          addedEffects.push({group:record.mode,recipient:source.key,opportunity:[],effects:['Mossa preparata. Il rilascio attende l’attacco previsto.']});
        }
      }
      if(decision==='confirm'&&pending.roll?.passed&&pending.effectProfile?.chargeRule&&source){
        await checkedEffectRecord(db,pending.effectProfile);
        const plan=planChargePrepare({state:{round:state.round,turnSequence:state.turnSequence,combatEffects:state.combatEffects},
          pending,sourceKey:source.key,rules:{slug:pending.move?.slug,name_it:pending.move?.name,
            mechanicsProfile:{mechanics:[pending.effectProfile.chargeRule]}}});
        const fx=ensureCombatEffect(state,source.key);
        fx.charge=plan.nextCombatEffects[source.key].charge??undefined;
        for(const stat of plan.startEffects)if(stat.stat==='spe'&&stat.amount===1){
          profileTrait(state,source,source,'spe',1,true);
        }
        addedEffects.push({group:'charge',recipient:source.key,opportunity:[],effects:plan.messages});
      }
    }else if(pending.kind==='move'&&['apply','hit','confirm'].includes(decision)){
      if((pending.move?.id&&!pending.roll?.passed)||resolutionTargets.some(t=>targetMissed(pending,t)))fail(409,'ACCURACY_FAILED');
      for(const key of resolutionTargets){
        const defender=state.participants[key];
        if(state.combatRules.autoRoll&&defender?.isPlayer&&defender.pokemonId){
          await refreshActionVitals(db,campaign,state,defender);
          await assertDefenseChosen(db,campaign,state,pending,defender);
        }
      }
      const atkType=pending.damageLadder?.attackType??cleanText(body.attackType||pending.move?.type,40);
      const category=pending.damageLadder?.category??damageCategory(body.category||pending.move?.category);
      const damaging=category!=='support'&&body.damaging!==false;
      if(pending.effectProfile&&(body.applyCondition===true||body.damaging===false||body.successes!==undefined||
        body.category!==undefined||body.attackType!==undefined))fail(400,'MOVE_EFFECTS_FROM_CATALOGUE');
      const hasMissingStaged=resolutionTargets.some(t=>state.participants[t]&&!pending.damageByTarget?.[t]&&!moveBlocked(state,pending,t));
      // Accuracy and damage are separate rolls. Unless damage was staged via roll_damage,
      // only an explicit Master damage result can enter this provisional adapter.
      if(pending.effectProfile&&damaging&&hasMissingStaged)fail(409,'DAMAGE_ROLL_REQUIRED');
      if(damaging&&hasMissingStaged&&(pending.originalTargets??pending.targets).length>1)
        fail(409,'PROGRESSIVE_DAMAGE_REQUIRED','Registra il danno progressivo prima di confermare il bersaglio.');
      if(damaging&&hasMissingStaged&&(!Number.isInteger(body.successes)||Number(body.successes)<0||Number(body.successes)>100))
        fail(400,'DAMAGE_RESULT_REQUIRED','Indica separatamente i successi del danno (da 0 a 100).');
      const successes=damaging&&Number.isInteger(body.successes)?Number(body.successes):0;
      const atkStages=source?state.combatEffects[source.key]?.statStages??{}:{};
      const atkStageMod=statStageBonus(category==='special'?(atkStages.spa??0):(atkStages.atk??0));
      if(pending.effectProfile?.drain==='one'&&!pending.drainTarget){
        const selected=body.drainTargetKey??(body.drainTarget===true?resolutionTargets[0]:undefined);
        if(typeof selected!=='string'||!pending.targets.includes(selected))
          fail(400,'DRAIN_TARGET_REQUIRED','Scegli da quale bersaglio assorbire PS.');
        pending.drainTarget=selected;
      }
      const shields=new Map(resolutionTargets.map(k=>[k,shieldAgainst(state,pending,k)]));
      let totalDamageDealt=0;
      let hookEligible=resolutionTargets.length===0;

      const acting=source;
      for(const originalKey of resolutionTargets){
        let tkey=originalKey,target=state.participants[tkey],source=acting;
        if(!target)fail(409,'TARGET_NOT_FOUND');
        checkTargetRange(state,pending,target);
        const reflector=state.participants[pending.effectProfile?.reflector??''];
        if(!damaging&&source&&source.team!==target.team&&reflector?.active&&pending.effectProfile&&
          (reflector.key===tkey||pending.move?.targetMode==='enemySide'&&reflector.team===target.team)&&!moveBlocked(state,pending,tkey)){
          target=source;tkey=source.key;source=reflector;
          delete pending.effectProfile.reflector;
          pending.effectProfile.reflected=true;
          addedEffects.push({group:'magic-coat',recipient:tkey,opportunity:[],effects:['Magivelo']});
        }
        await refreshActionVitals(db,campaign,state,target);
        const tfx=state.combatEffects[tkey];
        if(pending.damageByTarget?.[tkey]&&(pending.gasAtDamage?.[tkey]??0)!==gasAtDamage(source,target))
          fail(409,'BATTLE_ABILITIES_CHANGED','Le abilità attive sono cambiate. Annulla la richiesta e prepara nuovamente il danno.');
        const shield=originalKey===tkey?shields.get(tkey)!:shieldAgainst(state,{...pending,key:source.key},tkey);
        const blocked=moveBlocked(state,pending,tkey);
        if(blocked==='clash'){
          const counter=pending.responsesByTarget?.[tkey]?.move;
          if(!source?.isPokemon||!counter||!pending.move)fail(409,'CLASH_MOVE_MISSING');
          await refreshActionVitals(db,campaign,state,source);
          const attack=await clashImpact(db,campaign,state,source,target,pending.move,0,body.absorbHealing!==false);
          const previous=pending.clashDamageApplied??0;
          const returned=await clashImpact(db,campaign,state,target,source,counter,previous,body.counterAbsorbHealing!==false);
          pending.clashDamageApplied=Math.max(previous,returned.damage);
          appliedByTarget[tkey]={...attack.applied,blocked,attackerClash:returned.applied};
          newEvents.push({kind:'clash',key:pending.key,public:false,label:'Contrasto · '+target.publicName,
            details:{target:attack.applied,attacker:returned.applied}});
          const attackApp=attack.applied as {delta?:number;redirected?:{delta:number};typeMod?:number|null;ability?:string};
          if(attackApp.typeMod===null){
            immuneTargets.add(tkey);
          }else if(attackApp.ability!=='Aurafolletto'){
            const dealt=attackApp.redirected?.delta!==undefined
              ?(attackApp.redirected.delta<0?-attackApp.redirected.delta:0)
              :(typeof attackApp.delta==='number'&&attackApp.delta<0?-attackApp.delta:0);
            totalDamageDealt+=dealt;
            if(dealt&&!attackApp.redirected&&source.pokemonId&&pending.move)
              (ensureCombatEffect(state,target.key).damageThisTurn??={})[source.pokemonId]={round:state.round,turn:state.turnSequence};
            if(!battleInfatuated(state,source.key,tkey))hookEligible=true;
          }
          continue;
        }
        if(blocked){
          appliedByTarget[tkey]={delta:0,blocked};
          continue;
        }
        if(pending.move?.slug==='magic-coat'){
          const parent=state.pending[pending.reactionTo??''];
          if(parent?.effectProfile&&!parent.effectProfile.reflector&&!parent.effectProfile.reflected){
            parent.effectProfile.reflector=source.key;
            addedEffects.push({group:'magic-coat',recipient:source.key,opportunity:[],effects:['Magivelo pronto']});
          }
          continue;
        }
        if(pending.move?.slug==='snatch'&&source.key!==target.key){
          addedEffects.push({group:'snatch',recipient:source.key,opportunity:[],effects:[snatchEffects(state,source,target,pending.id)]});
          continue;
        }
        const cov=coverForParticipant(state,tkey);
        const immunity=computeDamageWithWeather({rawSuccesses:0,defense:0,attackType:atkType,defenderTypes:target.types??'',
          damaging,weather,terrain,category,...damageAbilityContext(state,source,target,atkType,pending.effectProfile?.closeoutHit,pending.move)});
        if(damaging&&immunity.typeMod===null){
          immuneTargets.add(tkey);
          let healed=0;
          const boost=planDrawInBoost({hpCurrent:target.hpCurrent??0,abilities:target.abilities,moveType:atkType,
            existingAbilityStats:state.combatEffects[tkey]?.abilityStats});
          if(boost&&immunity.abilityImmunity===boost.label){
            const effects=ensureCombatEffect(state,tkey);
            effects.abilityStats??={};
            effects.abilityStats[boost.abilityKey]=boost.statPatch;
            newEvents.push({kind:'ability',key:tkey,label:`${target.publicName} · ${boost.label} · Speciale +1`});
          }
          const absorbs=absorbsDamageByAbility(immunity.abilityImmunity);
          if(absorbs&&(body.absorbHealing==null||body.absorbHealing===true)){
            if((target.hpCurrent??0)>0){
              const room=Math.max(0,3-(state.healing?.[tkey]??0));
              const amount=await allowedHealAmount(db,campaign,target,state,Math.min(1,room));
              if(amount>0){
                const applied=await applyParticipantHpDelta(db,campaign,state,target,amount);
                healed=applied.delta;
                state.healing??={};state.healing[tkey]=(state.healing[tkey]??0)+healed;
                newEvents.push({kind:'ability',key:tkey,label:`${target.publicName} · Assorbimento · +${healed} PS`});
              }
            }
          }
          appliedByTarget[tkey]={delta:healed,...(absorbs?{healed,blocked:'absorption'}:{blocked:'immunity'})};
          continue;
        }
        const staged=pending.damageByTarget?.[tkey];
        if(staged&&(staged.damageRoll||pending.effectProfile?.poolMode==='knockout')&&((staged.details?.shieldReduction??0)!==shield.reduction||staged.details?.contactId!==shield.contactId))
          fail(409,'BATTLE_SHIELD_CHANGED','Lo scudo è cambiato. Annulla la richiesta e prepara nuovamente il danno.');
        const currentDefense=await currentBattleDefense(db,campaign,target.pokemonId);
        if(staged&&currentDefense&&staged.defenseVersion!==currentDefense.version)
          fail(409,'BATTLE_DEFENSE_CHANGED','Difesa o effetti di campagna aggiornati. Annulla la richiesta e prepara nuovamente il danno.');
        if(shield.contactId&&source?.isPokemon&&target.isPokemon&&source.team!==target.team&&damaging&&pending.move)
          await applyShieldContact(db,campaign,state,source,target,pending.move,addedEffects);
        const calc=staged
          ?{damage:staged.damage,typeMod:staged.typeMod,weatherMod:staged.weatherMod,screenMod:staged.screenMod}
          :(()=>{
            const defStages=tfx?.statStages??{};
            const defStageMod=statStageBonus(category==='special'?(defStages.spd??0):(defStages.def??0));
            const baseDef=typeof body.defense==='number'?body.defense:(category==='special'?(currentDefense?.values.specialDefense??target.specialDefense??0):(currentDefense?.values.defense??target.defense??0));
            const adjusted=liveValue(typeof body.defense==='number'?baseDef:sceneDefense(state,target,category,baseDef),traitDelta(tfx?.traits,category==='special'?'specialDefense':'defense'));
            const defense=Math.max(0,adjusted+defStageMod+cov.bonus+(weather==='neve'&&(target.types??'').toLowerCase().includes('ice')?1:0));
            return computeDamageWithWeather({
              rawSuccesses:Math.max(0,successes+atkStageMod+(vulnerableInCharge(state,target,pending.move)?2:0)),
              attackType:atkType,defenderTypes:target.types??'',...damageAbilityContext(state,source,target,atkType,pending.effectProfile?.closeoutHit,pending.move),
              damaging,defense,weather,terrain,category,shieldReduction:shield.reduction,
              hasReflect:!vulnerableInCharge(state,target,pending.move)&&!piercesLayer(pending,'forceField')&&hasScreen(state,target.team,'reflect'),
              hasLightScreen:!vulnerableInCharge(state,target,pending.move)&&!piercesLayer(pending,'forceField')&&hasScreen(state,target.team,'light-screen')
            });
          })();
        if(pending.effectProfile?.closeoutHit==='futureSight'){
          // Staged damage already includes type, field, abilities and the campaign damage rule.
          const plan=planRegisterFutureSight({round:state.round,closeoutDelayed:state.closeoutDelayed,
            victim:target,actionId:pending.id,stagedDamage:{damage:calc.damage},
            moveRules:{name_it:pending.label,properties_text:pending.move?.properties,mechanicsProfile:{mechanics:[{kind:'closeoutHit',mode:'futureSight'}]}}});
          if(plan.status!=='registered')fail(409,'DELAYED_DAMAGE_INVALID');
          state.closeoutDelayed=plan.nextCloseoutDelayed;
          appliedByTarget[tkey]={delta:0,scheduled:plan.entry.round};
          addedEffects.push({group:'futureSight',recipient:tkey,opportunity:[],effects:[plan.message]});
          continue;
        }
        if(target.pokemonId&&source?.pokemonId&&staged?.damageRoll){
          const history=(state.closeout??={})[target.pokemonId]??={};
          if(pending.effectProfile?.poolMode==='targetMax'){
            if(history.ruination){
              addedEffects.push({group:'ruination',recipient:tkey,opportunity:[],effects:['Rovina ha già colpito il bersaglio in questa lotta.']});
              continue;
            }
            if(calc.typeMod!==null)history.ruination=true;
          }
          if(calc.damage>0)history.lastIncomingType=typeKey(atkType)??undefined;
          history.incoming={...history.incoming,[source.pokemonId]:{pool:staged.damageRoll.pool,special:category==='special'}};
        }
        const impact=target.pokemonId?state.closeout?.[target.pokemonId]:undefined;
        const hostileMove=!!pending.move&&!!source&&source.team!==target.team;
        if(hostileMove&&impact?.glaive&&pending.move?.slug!=='sonic-boom'&&!shield.active&&staged&&staged.typeMod!==null){
          calc.damage*=2;
          delete impact.glaive;
        }
        if(pending.effectProfile?.poolMode==='endeavor'&&source)
          calc.damage=Math.min(calc.damage,Math.max(0,(target.hpCurrent??0)-(source.hpCurrent??0)));
        if(pending.effectProfile?.extras?.some(r=>r.kind==='damageHpFloor'))calc.damage=Math.min(calc.damage,Math.max(0,(target.hpCurrent??0)-1));
        const infatuated=!!source&&battleInfatuated(state,source.key,tkey);
        if(!infatuated)hookEligible=true;
        const hadDecoy=interceptsMove(state,pending,target);
        let remainingDmg=infatuated?Math.floor(calc.damage/2):calc.damage;
        if(hadDecoy&&tfx?.decoyHp){
          const intercepted=Math.min(remainingDmg,tfx.decoyHp);
          tfx.decoyHp-=intercepted;
          appliedByTarget[tkey]={delta:0,intercepted,decoyHp:tfx.decoyHp};
          continue;
        }
        const passiveHeld=!gearBlocked(state,target)?canonicalPassiveHeldRule(target.heldItem):null;
        let focusSashSaved=false;
        if(passiveHeld==='focus-sash'&&!state.heldUsed[target.key]&&(target.hpCurrent??0)>1&&
          (target.hpCurrent??0)>=(target.hpMax??0)&&remainingDmg>=(target.hpCurrent??0)){
          remainingDmg=(target.hpCurrent??0)-1;
          if(target.trainerId&&target.pokemonId)await consumeEquippedHeld(db,campaign,state,target);
          state.heldUsed[target.key]=true;
          focusSashSaved=true;
          newEvents.push({kind:'held',label:`${target.publicName}: Focalnastro impedisce il KO (1 PS)!`,key:target.key});
        }
        const endure=target.pokemonId?state.closeout?.[target.pokemonId]?.endure:undefined;
        const endured=endure?.round===state.round&&endure.consumedTurn!==state.turnSequence&&
          pending.move?.slug!=='sonic-boom'&&(target.hpCurrent??0)>0&&remainingDmg>=target.hpCurrent!;
        if(endured){
          remainingDmg=target.hpCurrent!-1;
          endure.consumedTurn=state.turnSequence;
          newEvents.push({kind:'move',label:target.publicName+' · Resistenza · 1 PS',key:tkey});
        }
        if(remainingDmg>0){
          const applied=await applyParticipantHpDelta(db,campaign,state,target,-remainingDmg,0);
          const dealt=Math.abs(applied.redirected?.delta??applied.delta);
          totalDamageDealt+=dealt;
          if(hostileMove&&dealt&&!applied.redirected){
            if(impact?.rageRound===state.round&&applied.after>0)
              profileTrait(state,target,target,'str',1,true,'rage');
            if(impact?.destiny===state.round&&applied.before>0&&applied.after===0&&source?.pokemonId){
              const loss=planCloseoutSacrifice(source,source.hpCurrent??0);
              if(loss){
                const sacrifice=await applyParticipantHpDelta(db,campaign,state,source,loss.delta);
                newEvents.push({kind:'move',label:source.publicName+' · Destinobbligato',key:source.key,public:false,applied:sacrifice});
              }
            }
          }
          if(dealt&&!applied.redirected&&source.pokemonId&&pending.move)
            (ensureCombatEffect(state,target.key).damageThisTurn??={})[source.pokemonId]={round:state.round,turn:state.turnSequence};
          if(dealt&&!applied.redirected&&pending.move?.slug==='shadow-force'&&target.pokemonId&&!state.battleForms[target.pokemonId]?.mega?.active){
            const hour=await getCampaignHour(db,campaign);
            if(hour===null)fail(409,'CAMPAIGN_CLOCK_REQUIRED');
            const woundId=4294967296+crypto.getRandomValues(new Uint32Array(1))[0];
            tx.writes.push({sql:'INSERT INTO battle_shadow_wounds(id,campaign,pokemon_id,amount,expires_at_hour,source) VALUES (?,?,?,?,?,?)',
              args:[woundId,campaign,target.pokemonId,dealt,hour+24,pending.label]});
          }
          if(dealt&&source&&state.combatEffects[tkey]?.charge){
            const response=planChargeOnHit({state,targetKey:tkey,move:pending.move??{},
              rules:{properties_text:pending.move?.properties},attacker:source});
            if(response.apply&&(response.recipient==='target'||pending.move?.contact)){
              const recipient=response.recipient==='target'?target:source;
              const added=await addConditionWithEscalation(db,campaign,state,recipient.key,response.condition,response.sourceName);
              if(added)addedEffects.push({group:'charge',recipient:recipient.key,opportunity:[],effects:[added.label]});
            }
          }
          appliedByTarget[tkey]={...applied,typeMod:calc.typeMod,weatherMod:calc.weatherMod,screenMod:calc.screenMod,...(staged?.damageRule?{damageRule:staged.damageRule}:{}),...(focusSashSaved?{focusSash:true}:{})};
          if(heldBonus(heldCarrier(target),'consumeHeld')&&target.trainerId&&target.pokemonId){
            await consumeEquippedHeld(db,campaign,state,target);
            newEvents.push({kind:'held',key:target.key,label:target.publicName+' · strumento consumato'});
          }
          if(passiveHeld==='rocky-helmet'&&pending.move?.contact===true&&source&&source.key!==target.key&&(source.hpCurrent??0)>0&&
            !hasAbility(source,'magic-guard','magicscudo','wonder-guard','magidifesa')){
            await applyParticipantHpDelta(db,campaign,state,source,-1,0);
            newEvents.push({kind:'held',label:`${target.publicName}: Bitorzolelmo infligge 1 danno a ${source.publicName}`,key:source.key});
          }
        }else{
          appliedByTarget[tkey]={delta:0,typeMod:calc.typeMod,weatherMod:calc.weatherMod,screenMod:calc.screenMod,...(staged?.damageRule?{damageRule:staged.damageRule}:{})};
        }
        const armed=state.preparedCounters?.[tkey];
        if(armed&&hostileMove&&source?.pokemonId&&target.pokemonId&&pending.move){
          const chosen=state.participants[armed.pending.targets?.[0]??''];
          const loss=Math.max(0,-Number((appliedByTarget[tkey] as {delta:number}).delta));
          const result=planCloseoutHeldMoveTrigger({
            state:{closeout:{[target.pokemonId]:{heldMove:armed}},participants:chosen?.pokemonId?{[chosen.key]:{key:chosen.key,pokemonId:chosen.pokemonId,active:chosen.active}}:{}},
            source:{key:source.key,pokemonId:source.pokemonId},victim:{key:tkey,pokemonId:target.pokemonId},
            victimHpCurrent:target.hpCurrent??0,chosenTargetHpCurrent:chosen?.hpCurrent,
            impact:{...pending,move:{...pending.move}},impactRules:{properties_text:pending.move.properties},attacker:source,loss});
          if(result.status==='update')state.preparedCounters![tkey]=result.record;
          if(result.status==='release'||result.status==='clear')delete state.preparedCounters![tkey];
          if(result.status==='release'){
            const release=result.pending as unknown as PendingAction;
            delete release.chargePreparation;
            delete release.reactionRoot;
            delete release.reactionRule;
            release.chargeRelease=true;
            release.actionCost=0;
            release.countsAction=false;
            if(armed.mode==='bide')release.damageBase=result.pending.move?.closeoutBidePool;
            state.pending[result.releaseId]=release;
            newEvents.push({kind:'move',label:release.label+' · rilascio',key:tkey});
          }
        }
        if(shield.reduction||shield.negate)
          Object.assign(appliedByTarget[tkey] as object,{shieldReduction:shield.reduction,negateAdded:shield.negate});
        if(pending.move?.recharge&&source?.pokemonId&&!pending.rechargeRecorded&&calc.typeMod!==null&&!shield.negate){
          const debts=(state.rechargeDebts??={});
          const byRound=debts[source.pokemonId]??{};
          state.rechargeDebts={...debts,[source.pokemonId]:{...byRound,[state.round+1]:(byRound[state.round+1]??0)+1}};
          pending.rechargeRecorded=true;
          newEvents.push({kind:'recharge',key:source.key,label:source.publicName+' · ricarica nel prossimo round'});
        }
        const recoilPool=staged?.damageRoll?.successes??0;
        if(source?.pokemonId&&source.key!==tkey&&pending.move?.id&&calc.typeMod!==null&&recoilPool>0&&
          hasMoveProperty({properties_text:pending.move.properties},'contraccolpo','recoil')&&
          !pending.hooks?.some(h=>h.kind==='recoil')&&!hasAbility(source,'rock-head','testadura','magic-guard','magicscudo','wonder-guard','magidifesa')){
          const roll=rollBattlePool({mode:'digital',pool:Math.min(100,recoilPool),formula:'Contraccolpo'});
          const applied=roll.successes?await applyParticipantHpDelta(db,campaign,state,source,-roll.successes):undefined;
          newEvents.push({kind:'held',key:source.key,label:source.publicName+' · Contraccolpo',roll,applied,public:false});
        }
        if(!shield.negate&&pending.effectProfile?.advancedMove&&!hadDecoy&&!infatuated&&body.skipAdditionalEffects!==true){
          if(!source)fail(409,'BATTLE_PARTICIPANT_STALE');
          if(!await applyAdvancedMove(db,campaign,state,pending,pending.effectProfile.advancedMove,source,target,body,addedEffects)){
            decision='fail';
            continue;
          }
        }
        if(source?.pokemonId&&pending.move?.id){
          const success=recordCloseoutSuccess({closeout:state.closeout,source,hasVictim:true,move:pending.move});
          if(success.applied)(state.closeout??={})[source.pokemonId]=success.nextCloseout[source.pokemonId];
        }
        if(source&&pending.move?.chainKey&&!shield.negate&&calc.typeMod!==null){
          const fx=ensureCombatEffect(state,source.key);
          const hit=planChainHit({state:{round:state.round,combatEffects:{[source.key]:{moveChains:fx.moveChains}}},
            pending,rules:{mechanicsProfile:{mechanics:pending.effectProfile?.extras??[]}},
            sourceCard:{hpCurrent:source.hpCurrent??0,abilities:source.abilities,battleChanceDice:Object.values(state.effects).some(e=>e.fieldRule?.effect==='chanceDice')?2:0},
            targetCard:{hpCurrent:target.hpCurrent??0,abilities:target.abilities},targetEffects:!hadDecoy&&!infatuated&&body.skipAdditionalEffects!==true,
            conditionAppliedByCaller:!profileConditionBlocked(state,source,target,'flinch',pending.move.properties??''),
            roller:pool=>rollBattlePool({mode:'digital',pool,formula:'Tentennamento'}).faces});
          fx.moveChains=hit.nextCombatEffects[source.key].moveChains;
          for(const event of hit.events){
            if(event.kind==='repeatConditionLimit'){
              const applied=event.applied&&await addConditionWithEscalation(db,campaign,state,target.key,'flinch',pending.label);
              addedEffects.push({group:'chain',recipient:tkey,opportunity:[...event.opportunity],effects:[{condition:'flinch',applied:!!applied}]});
            }else if(event.rewardKind==='grantMoveProperty'){
              fx.highCriticalScene=true;
              addedEffects.push({group:'chain',recipient:source.key,opportunity:[],effects:[event.label]});
            }else{
              const effects=event.effects.map(e=>({stat:e.stat,delta:profileTrait(state,source,source,String(e.stat),Number(e.amount),true)}));
              addedEffects.push({group:'chain',recipient:source.key,opportunity:[],effects});
            }
          }
        }
        const venom=applyVenomDrench(state,target);
        if(venom.length)addedEffects.push({group:'venomDrench',recipient:target.key,opportunity:[],effects:venom});
        if(!shield.negate&&pending.effectProfile&&(!hadDecoy||source===target&&!!(pending.effectProfile.shieldRule||pending.effectProfile.shieldMove))&&!infatuated&&body.skipAdditionalEffects!==true){
          if(!source)fail(409,'BATTLE_PARTICIPANT_STALE');
          if(pending.move?.slug==='teatime'||pending.move?.slug==='recycle'){
            const message=pending.move.slug==='teatime'?await discardTeaBerries(db,campaign,state,pending,source,target,body):
              await recycleItem(db,campaign,state,source,body);
            if(message)addedEffects.push({group:pending.move.slug,recipient:tkey,opportunity:[],effects:[message]});
          }
          if(pending.move?.slug==='encore'&&target.pokemonId){
            const encores=state.encores??={};
            const encore=encores[target.pokemonId];
            const events=await db.prepare('SELECT data_json FROM battle_events WHERE campaign=? AND battle=? AND round_number=? ORDER BY id')
              .bind(campaign,battleId,state.round-1).all<{data_json:string}>();
            const plan=planCloseoutEncore({state:{round:state.round,closeout:encore?{[target.pokemonId]:{encore}}:{}},
              target,previousRoundEvents:events.results.map(row=>JSON.parse(row.data_json))});
            const sequence=plan.nextCloseout[target.pokemonId]?.encore;
            if(sequence)encores[target.pokemonId]=sequence;
            addedEffects.push({group:'encore',recipient:tkey,opportunity:[],effects:[plan.applied?
              'Ripeti impone la sequenza del round precedente.':'Ripeti fallisce: il bersaglio non ha una sequenza precedente.']});
          }
          const sacrificeSlug=pending.move?.slug;
          if((sacrificeSlug==='healing-wish'||sacrificeSlug==='lunar-dance')&&body.activateHealing===true&&source.key===target.key){
            const key=body.v6Target;
            const ally=typeof key==='string'&&Object.hasOwn(state.participants,key)?state.participants[key]:undefined;
            if(!ally?.pokemonId||ally.team!==source.team||ally.key===source.key)fail(409,'INVALID_ALLY','Scegli un altro Pokémon alleato.');
            await refreshActionVitals(db,campaign,state,source);
            await refreshActionVitals(db,campaign,state,ally);
            const card=await actorValues(db,campaign,ally);
            const allyHpRoom=await allowedHealAmount(db,campaign,ally,state,100);
            const opts={source,ally,slug:sacrificeSlug,sourceHpCurrent:source.hpCurrent??0,allyHpRoom,
              allyCard:card?{hpCurrent:ally.hpCurrent??0,isReserve:!!card.isReserve}:null} as const;
            let plan=planV6Sacrifice(opts);
            const effects:Record<string,unknown>[]=[];
            if(plan.status==='pending_roll'){
              const input=!state.combatRules.autoRoll&&body.v6SacrificeRoll!=null?body.v6SacrificeRoll:{mode:'digital'};
              if(typeof input!=='object'||Array.isArray(input))fail(422,'INVALID_ROLL','Registra il tiro di Lunardanza.');
              const roll=rollBattlePool({...input,pool:plan.pool,difficulty:1,automatic:0,formula:plan.formula});
              effects.push({roll});
              plan=planV6Sacrifice({...opts,sacrificeRollSuccesses:roll.successes});
            }
            if(plan.status!=='applied')fail(409,'SACRIFICE_UNAVAILABLE',plan.status==='error'?plan.reason:undefined);
            const sacrifice=await applyParticipantHpDelta(db,campaign,state,source,-plan.sacrificeLoss,0,false);
            const healing=await applyParticipantHpDelta(db,campaign,state,ally,allyHpRoom);
            if(plan.needsSwitchIn){
              await switchPokemon(db,campaign,state,source,ally.pokemonId,newEvents);
              syncScene=true;
            }
            effects.push({sacrifice,healing,cures:Object.keys(state.conditions[ally.key]??{})});
            state.conditions[ally.key]={};
            addedEffects.push({group:sacrificeSlug,recipient:ally.key,opportunity:[],effects});
          }
          if(pending.move?.slug==='sky-drop')await addConditionWithEscalation(db,campaign,state,target.key,'flinch',pending.label);
          if(pending.move?.slug==='lucky-chant'&&source.team===target.team)ensureCombatEffect(state,target.key).luckyChantRound=Number.MAX_SAFE_INTEGER;
          const extras=pending.effectProfile.extras??[];
          const rules={name_it:pending.label,mechanicsProfile:{mechanics:extras}};
          const recipients=extras.some(r=>r.kind==='recipientTypes'&&r.allActive)
            ?Object.values(state.participants).filter(m=>m.active&&m.isPokemon&&m.hpCurrent):[target];
          for(const member of recipients)if(matchesExtensionTarget(rules,member))
            addedEffects.push(...await resolveAddedEffects(db,campaign,state,pending,source,member));
          if(extras.some(r=>r.kind==='delayedCondition'||r.kind==='healTeamConditions')){
            const result=planCatalogApply({state:{round:state.round,participants:state.participants,catalogDelayedConditions:state.catalogDelayedConditions},
              pending:{key:pending.key,move:pending.move??{}},rules,source,target,sourceHpCurrent:source.hpCurrent??0,
              targetStatusCondition:battleStatusLabel(Object.keys(state.conditions[target.key]??{}),'')});
            state.catalogDelayedConditions=result.nextCatalogDelayedConditions;
            for(const id of result.cure?.removedKinds??[])delete state.conditions[target.key]?.[id];
            addedEffects.push({group:'status',recipient:target.key,opportunity:[],effects:result.notes});
          }
          for(const extra of extras){
            const fx=ensureCombatEffect(state,target.key);
            switch(extra.kind){
              case 'moveSelfDamage':
                if(source.hpCurrent)await applyParticipantHpDelta(db,campaign,state,source,-Number(extra.amount),0,false);
                break;
              case 'clearAilments':
                for(const id of V6_AILMENTS)delete state.conditions[source.key]?.[id];
                break;
              case 'cureCondition':delete state.conditions[source.key]?.[String(extra.condition)];break;
              case 'cureTargetOnHit':delete state.conditions[target.key]?.[String(extra.condition)];break;
              case 'recordMoveSuccess':
                if(pending.move?.slug)(fx.recordedMoves??={})[pending.move.slug]=state.round;
                break;
              case 'sceneMoveBoost':
                if(!matchesExtensionTarget(rules,target)||!target.hpCurrent||!target.pokemonId)continue;
                if(extra.effect==='soundLock')(state.moveSoundLocks??={})[target.pokemonId]=true;
                if(extra.effect==='highCritical')fx.highCriticalScene=true;
                if(extra.effect==='closePhysicalDice')fx.closePhysicalDice=true;
                break;
              case 'sceneType':
                if(!target.pokemonId)continue;
                (state.sceneBaseTypes??={})[target.pokemonId]??=target.types??'';
                if(extra.mode==='replace')target.types=String(extra.type);
                else if(!battleTypeList(target.types).includes(String(extra.type)))
                  target.types=[...battleTypeList(target.types).slice(0,2),extra.type].join('/');
                break;
              case 'redirectToAlly':
                if(source.team!==target.team||source.key===target.key)fail(409,'ALLY_REQUIRED','Riflettore richiede un alleato.');
                fx.redirect={round:state.round,slug:'spotlight'};
                break;
              case 'actionWillCost':fx.willCostRound=state.round;break;
              case 'itemUseRestriction':
                if(extra.scope==='targetTrainerAndPartners'){
                  const locks=state.itemEmbargo??={pokemon:{},trainer:{}};
                  if(target.pokemonId)locks.pokemon[target.pokemonId]=true;
                  if(target.trainerId)locks.trainer[target.trainerId]=true;
                  break;
                }
                state.effects['magic-room']??={kind:'magic-room',key:'magic-room',team:'',secret:false,rounds:4,name:pending.label};
                break;
              default:continue;
            }
            addedEffects.push({group:extra.kind,recipient:target.key,opportunity:[],effects:[pending.label]});
          }
          const timing=pending.effectProfile.timingRule;
          if(timing&&target.hpCurrent){
            const rules={slug:pending.move?.slug,name_it:pending.move?.name,mechanicsProfile:{mechanics:[timing]}};
            if(timing.kind==='ongoingDamage'){
              const hit=recordOngoingHit(state,rules,source,target);
              if(hit.ongoingDamage)ensureCombatEffect(state,target.key).ongoingDamage=hit.ongoingDamage;
              for(const block of hit.addedBlocks)state.effects[block.key]=block;
              addedEffects.push({group:timing.kind,recipient:target.key,opportunity:[],effects:[hit.message]});
            }else{
              const blocks=planExtensionApply({state:{effects:state.effects},rules,source,target,
                sourceCard:{hpCurrent:source.hpCurrent},targetCard:{hpCurrent:target.hpCurrent}});
              for(const [key,e] of Object.entries(blocks.nextEffects))if(!state.effects[key]&&e.timingBlock)
                state.effects[key]={key,kind:'Blocco',name:pending.label,rounds:null,secret:false,team:String(e.team),
                  timingBlock:true,protectedKey:String(e.protectedKey),linkedTarget:String(e.linkedTarget)};
              addedEffects.push({group:timing.kind,recipient:target.key,opportunity:[],effects:blocks.messages});
            }
          }
          if(pending.effectProfile.fieldRule?.kind==='substituteDecoy'){
            await installDecoy(db,campaign,state,source,source,(body.fieldChoices as {replaceDecoy?:boolean})?.replaceDecoy===true);
          }else if(pending.effectProfile.fieldRule){
            const rule=pending.effectProfile.fieldRule;
            const choices=body.fieldChoices as Record<string,unknown>|undefined;
            const otherTeams=[...new Set(Object.values(state.participants).filter(m=>m.active&&m.team!==source.team).map(m=>m.team))];
            if(rule.kind==='fieldSwap'&&otherTeams.length!==1)fail(409,'FIELD_SWAP_TEAM','Cambiocampo richiede due lati distinti.');
            const plan=planFieldApply({
              state:{round:state.round,participants:state.participants,effects:state.effects,weather:activeWeather(state),fieldActions:pending.fieldActions},
              pending:{id:pending.id},rules:{slug:pending.move?.slug,name_it:pending.move?.name,mechanicsProfile:{mechanics:[rule]}},
              source,target:rule.kind==='fieldSwap'?{...target,team:otherTeams[0]}:target,sourceCard:{hpCurrent:source.hpCurrent??0,willCurrent:source.willCurrent??0},
              choices:{placementOverridesRoom:choices?.placementOverridesRoom===true,environment:choices?.environment===true,healing:choices?.healing===true,removeGlobalTerrain:choices?.removeGlobalTerrain===true}
            });
            if(plan.status==='error')fail(409,'FIELD_DECISION',plan.reason);
            pending.fieldActions=plan.nextFieldActions;
            if(rule.kind==='fieldSwap'&&plan.messages.length){
              const swapped:Record<string,FieldEffect>={};
              for(const [id,e] of Object.entries(plan.nextEffects))swapped[id]=e as FieldEffect;
              state.effects=swapped;
            }
            if(rule.kind==='initiativePlacement'&&plan.messages.length){
              for(const [id,m] of Object.entries(plan.nextParticipants)){
                state.participants[id].turnOrder=m.turnOrder;
                state.participants[id].fieldPlacement=m.fieldPlacement;
              }
            }
            if(rule.kind==='resetBattleModifiers'&&plan.messages.length){
              for(const m of rule.scope==='battlefield'?Object.values(state.participants):[target]){
                const fx=state.combatEffects[m.key];
                if(!fx)continue;
                if(rule.stats==='attributesAndTraits'){delete fx.traits;delete fx.statStages;}
                else for(const stat of ['str','dex','vit','spe','ins'])delete fx.traits?.[stat];
                delete fx.abilityStats;delete fx.competitive;delete fx.defiant;delete fx.speedBoost;
              }
            }
            if(rule.kind==='fieldRemove'&&plan.messages.length){
              for(const key of Object.keys(state.effects))if(!Object.hasOwn(plan.nextEffects,key))delete state.effects[key];
              if(rule.scope==='userAndUserSide'&&state.combatEffects[source.key])delete state.combatEffects[source.key].ongoingDamage;
              if(Array.isArray(rule.remove)&&rule.remove.includes('substitute'))
                for(const fx of Object.values(state.combatEffects))delete fx.decoyHp;
            }
            if(plan.willSpends.length){
              await applyParticipantHpDelta(db,campaign,state,source,0,-1,false);
              const will=state.will[source.key]??={round:state.round,roundMode:null,painIgnored:0,spentLast:false};
              will.spentLast=Number(source.willCurrent)===0;
            }
            if(plan.setWeather){
              const weatherPlan=planSetWeather({state:{effects:weatherEffects(state),airLock:airLocked(state)},
                weather:plan.setWeather.name,rounds:plan.setWeather.rounds,owner:null});
              if(weatherPlan.status==='blocked')plan.messages.push('Meteo bloccato');
              setManagedWeather(state,weatherPlan);
            }
            for(const [key,e] of Object.entries(plan.nextEffects)){
              if(rule.kind!=='fieldEffect'||plan.setWeather||!e.fieldRule||state.effects[key]&&!(plan.setTerrain&&key==='managed-terrain'))continue;
              const terrain=plan.setTerrain;
              if(terrain){
                for(const other of Object.values(state.effects))if(other.kind==='terrain')delete state.effects[other.key];
                for(const member of Object.values(state.participants)){
                  if(!member.active||!member.isPokemon||!state.conditions[member.key])continue;
                  if(terrain.terrain==='fairy')state.conditions[member.key]={};
                  if(terrain.terrain==='electric'&&groundedInBattle(state,member))delete state.conditions[member.key].sleep;
                }
              }
              const kind=rule.effect==='entryHazard'?'hazard':terrain?'terrain':key==='trick-room'?'trick-room':rule.effect==='forceField'?'screen':'field';
              const presetId=terrain?'terrain-'+terrain.terrain:key.split(':')[0];
              state.effects[key]={key,kind,presetId,name:e.name??presetId,team:e.team??'',rounds:rule.durationRounds===null?null:e.rounds??null,
                secret:false,fieldRule:rule,protectedKey:e.protectedKey,healingActive:e.healingActive};
            }
            if(plan.willSpends.length&&state.effects['managed-terrain'])
              Object.assign(state.effects['managed-terrain'],{healingActive:true,team:source.team});
            if(plan.messages.length)addedEffects.push({group:'field',recipient:target.key,opportunity:[],effects:plan.messages});
          }
          if(pending.effectProfile.healRule&&body.activateHealing===true){
            const recipient=healRecipient(state,pending,target);
            const heal=directHealing(state,source,pending.effectProfile.healRule);
            await refreshActionVitals(db,campaign,state,recipient);
            if(!heal?.amount||!recipient.pokemonId||!source.hpCurrent||!recipient.hpCurrent)
              fail(409,'HEAL_UNAVAILABLE','Una mossa di cura non risveglia un Pokémon svenuto.');
            if(!source.willCurrent)fail(409,'WILL_UNAVAILABLE','La cura richiede 1 punto Volontà.');
            if(heal.onActivationCondition==='sleep'&&!await addConditionWithEscalation(db,campaign,state,source.key,'sleep','Riposo'))
              fail(409,'SLEEP_BLOCKED','La mossa richiede che il Pokémon possa addormentarsi.');
            await applyParticipantHpDelta(db,campaign,state,source,0,-1,false);
            const will=state.will[source.key]??={round:state.round,roundMode:null,painIgnored:0,spentLast:false};
            will.spentLast=Number(source.willCurrent)===0;
            const healing=state.healing??={};
            const prior=healing[recipient.key]??0;
            const full=heal.healClass==='complete';
            const amount=await allowedHealAmount(db,campaign,recipient,state,full?heal.amount:Math.max(0,Math.min(heal.amount,3-prior)));
            const applied=await applyParticipantHpDelta(db,campaign,state,recipient,amount);
            healing[recipient.key]=Math.max(full?3:0,prior+applied.delta);
            if(pending.effectProfile.extras?.some(r=>r.kind==='groundVulnerability'))ensureCombatEffect(state,source.key).roostRound=state.round;
            addedEffects.push({group:'heal',recipient:recipient.key,opportunity:[],effects:[{...applied,healingWill:1}]});
          }
          if(extras.some(r=>['eatHeldBerry','naturalGift','heldThrow'].includes(r.kind))&&target.pokemonId&&source.pokemonId){
            const eat=extras.find(r=>r.kind==='eatHeldBerry');
            const holder=eat?.holder==='resolved_target'?target:source;
            const consumer=pending.move?.throwDice?target:source;
            const plan=planBerryMoveHit({state:{combatEffects:state.combatEffects,healing:state.healing,
                itemRestriction:isBattleItemRestricted({itemEmbargo:state.itemEmbargo,fieldHasItemRestriction:fieldBlocksGear(state)},source)},
              rules,pendingId:id,source,victim:target,sourceCard:await moveItemCard(db,campaign,state,source),
              victimCard:await moveItemCard(db,campaign,state,target),moveHeldIdentity:pending.moveHeldIdentity,
              manualBerry:body.manualBerry===true,berryBlockedByOpponent:isBerryBlockedByOpponent(state.participants,consumer),
              breaker:hasAbility(source,'mold-breaker','rompiforma','teravolt','turboblaze','piroturbina')});
            if(plan.status==='manual')fail(409,'BERRY_DECISION',plan.message);
            if(plan.status==='error')fail(409,'BERRY_UNAVAILABLE',plan.reason);
            if(plan.status==='field')await displaceHeld(db,campaign,state,source,holder,id+'-throw','lost',true);
            if(plan.status==='spent'||plan.status==='eaten'){
              const rule=canonicalBerryRule(plan.usedItem);
              if(eat?.consume!==false){
                const card=await moveItemCard(db,campaign,state,holder);
                await consumeEquippedHeld(db,campaign,state,holder,plan.status==='eaten',card.heldInventoryId??undefined,consumer);
              }
              if(plan.status==='eaten'){
                const fx=ensureCombatEffect(state,consumer.key);
                const healing=rule&&isRipenHealingBerry(rule,consumer.abilities)?fx.ripenHealing:rule?.hp;
                const result=rule?await applyBattleBerry(db,campaign,state,consumer,plan.usedItem,rule,healing??0):{manual:true};
                if(healing)delete fx.ripenHealing;
                if(eat?.afterStat)profileTrait(state,source,consumer,'defense',2,true);
                addedEffects.push({group:'berry',recipient:consumer.key,opportunity:[],effects:[plan.usedItem,result]});
              }
            }
          }
          if(extras.some(r=>r.kind==='heldTransfer')&&source.pokemonId&&target.pokemonId&&!fieldBlocksGear(state)){
            const transfer=planItemMoveHit({state:{},pendingId:id,rules,source,victim:target,
              attacker:await moveItemCard(db,campaign,state,source),target:await moveItemCard(db,campaign,state,target),
              breaker:hasAbility(source,'mold-breaker','rompiforma','teravolt','turboblaze','piroturbina')});
            if(transfer.status==='transferred'){
              const links=state.heldSources??={};
              const own=source.heldItem?heldOwner(state,source).key:null;
              const other=target.heldItem?heldOwner(state,target).key:null;
              links[source.key]=other;links[target.key]=own;
              [source.heldItem,target.heldItem]=[target.heldItem,source.heldItem];
              delete state.heldUsed[source.key];delete state.heldUsed[target.key];
              addedEffects.push({group:'heldTransfer',recipient:tkey,opportunity:[],effects:[transfer.message]});
            }
          }
          if(pending.move?.heldLoss){
            const label=await displaceHeld(db,campaign,state,source,target,pending.id,pending.move.heldLoss,body.lostItemOnField===true);
            if(label)newEvents.push({kind:'field_item',key:target.key,label,public:false});
          }
          if(extras.some(r=>r.kind==='pursuitMark')&&target.pokemonId)state.pursuitMarks[target.pokemonId]=true;
          const change=switchContext(state,pending,target.key);
          if(change){
            const {member,rule,breaker,cannotSwitch,available}=change;
            const choice=cleanText(body.switcherChoice,50);
            const options=available&&member.trainerId?switchCandidates(state,(await loadRoster(db,campaign,member.trainerId))?.state):{};
            if(choice&&(choice==='end-wild'?!change.wildEnd:!Object.hasOwn(options,choice)))fail(409,'SWITCH_POKEMON_UNAVAILABLE');
            const enteringKey='p:'+choice;
            const participant=(m:BattleParticipant)=>({...m,initiative:m.initiative??undefined});
            const plan=planSwitcherHit({
              state:{round:state.round,official:state.official,pending:change.pending,
                participants:{[member.key]:participant(member),[enteringKey]:{key:enteringKey,pokemonId:Number(choice)||null}},
                statEffects:{[member.key]:state.combatEffects[member.key]?.traits??{},[enteringKey]:state.combatEffects[enteringKey]?.traits??{}},
                batonLocks:state.batonLocks},
              pending,source:participant(source),victim:participant(target),sourceCard:source,victimCard:target,
              rules:{mechanicsProfile:{mechanics:extras}},options,switcherChoice:choice,enteringKey,breaker,cannotSwitch,
              switcherDecoyException:body.switcherDecoyException===true,countsActionIn:counts
            });
            if(plan.setWeatherSnow)setManagedWeather(state,planSetWeather({state:{effects:weatherEffects(state),airLock:airLocked(state)},weather:'Neve',rounds:4,owner:null}));
            for(const st of plan.independentStatChanges)profileTrait(state,source,target,st.stat,st.requested,false);
            if(source!==member)await pursuitDamage(db,campaign,state,source,newEvents);
            if(await pursuitDamage(db,campaign,state,member,newEvents)){
              if(plan.switcherEnd){
                member.active=false;
                status='ended';
                syncScene=true;
                newEvents.push({kind:'flee',key:member.key,label:member.publicName+' · Fine della lotta selvatica'});
              }else if(plan.switcher){
                await assertCanSwitch(db,campaign,state,member);
                if(plan.refundCountsAction===false){
                  const payer=pending.actionKey??pending.key;
                  state.roundActions[payer]=Math.max(0,(state.roundActions[payer]??0)-cost);
                  counts=false;
                }
                const next=await switchPokemon(db,campaign,state,member,Number(choice),newEvents);
                syncScene=true;
                if(rule.transferAttributeIncreases){
                  state.batonLocks=plan.nextBatonLocks;
                  for(const k of [member.key,next])ensureCombatEffect(state,k).traits=plan.nextStatEffects[k];
                }
                if(plan.createSubstitute){
                  await installDecoy(db,campaign,state,member,state.participants[next],plan.createSubstitute.exception);
                }
                if(rule.allowEntryReaction&&pending.reactionTo){
                  const parent=state.pending[pending.reactionTo],updated=plan.nextPending[pending.reactionTo];
                  if(parent&&updated?.targets.includes(next)){
                    parent.targets=updated.targets;parent.originalTargets=updated.originalTargets;
                    delete parent.responsesByTarget?.[member.key];delete parent.shields?.[member.key];delete parent.targetPenalties?.[member.key];
                  }
                }
              }else if(choice)fail(409,'SWITCH_UNAVAILABLE',plan.effectMessages.join(' '));
            }
            if(plan.effectMessages.length)addedEffects.push({group:'switcher',recipient:member.key,opportunity:[],effects:plan.effectMessages});
          }
          const mode=pending.effectProfile.optionalEffect;
          if(mode&&(mode==='leech-seed'?(body.fieldChoices as {seed?:boolean}|undefined)?.seed===true:body.activateHealing===true)){
            await applyOptionalEffect(db,campaign,state,source,target,mode,addedEffects,pending.id,healRecipient(state,pending,source));
          }
        }
      }
      const applyCond=body.applyCondition===true?(cleanText(body.condition,40)||pending.condition||''):'';
      if(applyCond){
        const cid=statusKeyFromLabel(applyCond);
        if(!cid||!Object.hasOwn(BATTLE_CONDITIONS,cid))fail(400,'INVALID_CONDITION');
        if(cid==='sleep'&&state.uproarRound===state.round||conditionBlockedByField(cid,weather,terrain)){
          fail(409,'CONDITION_BLOCKED','Condizione impedita dal meteo o terreno attivo.');
        }
        for(const tkey of resolutionTargets){
          if(shields.get(tkey)?.negate||!state.participants[tkey]||moveBlocked(state,pending,tkey)||immuneTargets.has(tkey)||source&&battleInfatuated(state,source.key,tkey))continue;
          await addConditionWithEscalation(db,campaign,state,tkey,cid,pending.label);
        }
      }
      // Consume a round shield only after all secondary condition checks have seen the block.
      for(const key of resolutionTargets){
        if(shields.get(key)?.active&&!pending.shields?.[key]&&!moveBlocked(state,pending,key))
          delete state.combatEffects[key]?.protectedRound;
      }
      if(!shields.get(resolutionTargets[0])?.negate&&pending.effectProfile?.drain&&source?.pokemonId&&totalDamageDealt>0&&
          (pending.effectProfile.drain==='each'||pending.drainTarget===resolutionTargets[0])){
        await executeMoveHooks(db,campaign,state,source,state.participants[resolutionTargets[0]],
          [{kind:'drain',ratio:0.5}],totalDamageDealt,newEvents);
      }
      if(pending.hooks?.length){
        // A resolve request handles one target. Carry only the aggregate to the last request.
        const target=state.participants[resolutionTargets[0]];
        const eligible=hookEligible&&!shields.get(resolutionTargets[0])?.negate;
        if((pending.originalTargets??pending.targets).length<=1){
          const ordered=eligible?pending.hooks:pending.hooks.filter(h=>h.kind==='recoil'&&totalDamageDealt>0);
          if(ordered.length)await executeMoveHooks(db,campaign,state,source,target,ordered,totalDamageDealt,newEvents);
        }else{
          pending.hookDamage=(pending.hookDamage??0)+totalDamageDealt;
          pending.hookEligible ||= eligible;
          const each=pending.hooks.filter(isPerTargetHook);
          if(eligible&&target&&each.length)
            await executeMoveHooks(db,campaign,state,source,target,each,totalDamageDealt,newEvents);
        }
      }
    }

    // Finalize even when the last target evades or is immune.
    if(pending.kind==='move'&&pending.hooks?.length&&pending.hookDamage!==undefined&&decision!=='cancel'&&pending.targets.length<=1){
      const once=pending.hooks.filter(h=>!isPerTargetHook(h)&&
        (h.kind==='recoil'?(pending.hookDamage??0)>0:pending.hookEligible));
      if(once.length)await executeMoveHooks(db,campaign,state,source,undefined,once,pending.hookDamage??0,newEvents);
    }

    // An area move pays its single sacrifice only after all targets have been resolved.
    if(decision==='fail'&&source?.pokemonId&&pending.effectProfile?.missRecoil&&pending.roll&&!pending.roll.passed&&!pending.counted){
      await checkedEffectRecord(db,pending.effectProfile);
      const roll=rollBattlePool({mode:'digital',pool:pending.effectProfile.missRecoil,formula:pending.label});
      if(roll.successes)await applyParticipantHpDelta(db,campaign,state,source,-roll.successes,0,false);
      newEvents.push({kind:'damage',key:source.key,label:pending.label+' · Contraccolpo · '+roll.successes+' danni',roll});
    }
    if(decision==='confirm'&&pending.move?.closeoutDice==='retaliate'&&source?.pokemonId){
      const entry=(state.closeout??={})[source.pokemonId]??={};
      const faint=state.closeoutFaints?.[source.team]?.find(f=>f.id!==source.pokemonId&&f.round>=state.round-1&&!entry.retaliated?.[f.id]);
      if(faint)entry.retaliated={...entry.retaliated,[faint.id]:true};
    }
    const sacrificeAfterHit=(pending.effectProfile?.poolMode==='targetCurrentPlusFour'||pending.effectProfile?.extras?.some(r=>r.kind==='sacrificeUser'))&&
      (decision==='confirm'||pending.counted);
    if((pending.effectProfile?.closeoutHit==='sacrifice'||sacrificeAfterHit)&&decision!=='cancel'&&pending.targets.length===1&&source?.pokemonId){
      await refreshActionVitals(db,campaign,state,source);
      const plan=planCloseoutSacrifice(source,source.hpCurrent??0);
      if(plan){
        const sacrifice=await applyParticipantHpDelta(db,campaign,state,source,plan.delta);
        addedEffects.push({group:'sacrifice',recipient:source.key,opportunity:[],effects:[sacrifice]});
      }
    }
    if(pending.kind==='move'&&pending.reactionTo&&decision!=='cancel'&&state.combatRules.autoRoll&&pending.targets.length<=1){
      const parent=state.pending[pending.reactionTo];
      if(parent?.targets.includes(pending.key)){
        parent.responsesByTarget??={};
        parent.responsesByTarget[pending.key]??={kind:'move',passed:false,successes:0};
      }
    }
    if(decision==='confirm'&&pending.skipCharge&&source){
      const gear=heldCarrier(source);
      if(!heldBonus(gear,'skipCharge')||heldItemIdentity(gear)!==pending.skipCharge)fail(409,'BATTLE_HELD_CHANGED');
      await consumeEquippedHeld(db,campaign,state,source,false,gear.heldInventoryId??undefined);
      delete state.heldChoices?.[pending.skipCharge];
      delete pending.skipCharge;
      newEvents.push({kind:'held',key:source.key,label:source.publicName+' · Vigorerba consumata'});
    }
    if(decision!=='cancel'&&(pending.chargeRelease||isClash(pending.kind))&&state.combatEffects[pending.key]?.charge)
      delete state.combatEffects[pending.key].charge;
    if(pending.kind==='move'&&!pending.chargePreparation&&decision!=='cancel'&&pending.targets.length>1){
      pending.originalTargets??=[...pending.targets];
      const selected=resolutionTargets[0];
      pending.targets=pending.targets.filter(t=>t!==selected);
      delete pending.damageByTarget?.[selected];
      delete pending.gasAtDamage?.[selected];
      delete pending.responsesByTarget?.[selected];
      pending.counted=!!pending.counted||counts;
      pending.accuracyLocked=true;
      responsePayload={...responsePayload,remainingTargets:pending.targets};
    }else{
      delete state.pending[id];
      if(pending.kind==='move'&&decision!=='cancel')await offerDance(db,campaign,state,pending);
    }
    newEvents.push({kind:'resolve',label:`Risolta: ${pending.label}`,key:pending.key,decision,countsAction:counts,actionKey:pending.actionKey??pending.key,actionCost:cost,
      actionKind:ledgerKind(pending.kind),actionMoveId:pending.move?.id??null,
      actionReaction:pending.reactionTo??null,actionTargets:pending.originalTargets??pending.targets??[],
      actionTurn:state.turnSequence??0,
      details:{...appliedByTarget,...(addedEffects.length?{addedEffects}:{}),
        ...(pending.effectProfile?.masterMove&&decision!=='cancel'?{masterMove:pending.effectProfile.masterMove}:{}),
        ...(cleanText(body.note,1000)?{note:cleanText(body.note,1000)}:{})}});
    responsePayload={applied:appliedByTarget,...(addedEffects.length?{addedEffects}:{}),...responsePayload};
  }else if(action==='obedience'){
    if(!master)fail(403,'MASTER_ONLY');
    const key=cleanText(body.key,80),p=state.participants[key];
    if(status!=='active'||!p?.active||!p.pokemonId||Object.hasOwn(state.obedience,key))fail(409,'LOYALTY_UNAVAILABLE');
    const {card,level}=await orderProfile(db,campaign,p);
    if(level!=='low')fail(409,'LOYALTY_NOT_REQUIRED');
    const roll=rollBattlePool({mode:'digital',pool:card.loyalty??0,difficulty:3,formula:'Lealtà'});
    state.obedience[key]=roll.passed;
    newEvents.push({kind:'obedience',label:roll.passed?'Il Pokémon obbedisce per il round':'Il Pokémon agisce secondo natura',key,roll});
    responsePayload={roll};
  }else if(action==='award'){
    if(!master)fail(403,'MASTER_ONLY');
    if(body.awards&&typeof body.awards==='object'&&!Array.isArray(body.awards)){
      state.awards={...state.awards,...(body.awards as Record<string,number>)};
    }
  }else if(action==='finish_actions'){
    const key=cleanText(body.key,80);
    const p=Object.hasOwn(state.participants,key)?state.participants[key]:undefined;
    if(!state.combatRules.autoPass||status!=='active'||!p?.active||
      (master?p.isPlayer:p.trainerId!==Number(member.trainerId??0))||
      state.finishedActions?.[key]||body.round!==state.round)
      fail(403,'FINISH_ACTIONS_UNAVAILABLE','Rinuncia non disponibile.');
    if(Object.values(state.pending).some(x=>(x.actionKey??x.key)===key&&actionCost(x)>0))
      fail(409,'PENDING_ACTION_EXISTS','Risolvi prima l’azione in attesa.');
    state.finishedActions??={};
    state.finishedActions[key]=true;
    newEvents.push({kind:'finish_actions',key,trainerId:p.trainerId,public:false,label:`${p.publicName} · azioni terminate`});
    responsePayload={finished:true,round:state.round};
  }else if(action==='module_rules'){
    if(!master)fail(403,'MASTER_ONLY');
    const moduleRules=typeof body.module==='string'?{[body.module]:body.rule}:body.moduleRules;
    updateBattleModuleRules(state,moduleRules);
    responsePayload={moduleRules:state.moduleRules};
  }else if(action==='dex_revoke'){
    if(!master)fail(403,'MASTER_ONLY');
    const trainerKey=String(Number(body.trainerId??0));
    const targetKey=cleanText(body.targetKey??body.key,80);
    if(state.dexGrants?.[trainerKey]){
      if(targetKey)delete state.dexGrants[trainerKey][targetKey];
      else delete state.dexGrants[trainerKey];
      if(state.dexGrants[trainerKey]&&!Object.keys(state.dexGrants[trainerKey]).length)delete state.dexGrants[trainerKey];
    }
    cancelPendingTree(state,Object.values(state.pending).filter(p=>p.module==='DEX'&&String(p.trainerId)===trainerKey&&(!targetKey||p.targets[0]===targetKey)).map(p=>p.id));
    newEvents.push({kind:'dex',label:`Autorizzazione DEX revocata (${trainerKey}${targetKey?' · '+targetKey:''})`,public:false});
  }else if(action==='module_revoke'){
    if(!master)fail(403,'MASTER_ONLY');
    const trainerKey=String(Number(body.trainerId??0));
    const mod=canonicalBattleModule(body.module);
    if(state.moduleGrants?.[trainerKey]){
      if(mod){
        state.moduleGrants[trainerKey]=state.moduleGrants[trainerKey].filter(m=>m!==mod);
        if(!state.moduleGrants[trainerKey].length)delete state.moduleGrants[trainerKey];
      }else delete state.moduleGrants[trainerKey];
      if(!Object.keys(state.moduleGrants).length)delete state.moduleGrants;
    }
    cancelPendingTree(state,Object.values(state.pending).filter(p=>p.kind==='module'&&p.module!=='DEX'&&String(p.trainerId)===trainerKey&&(!mod||canonicalBattleModule(p.module)===mod)).map(p=>p.id));
    newEvents.push({kind:'module',label:`Autorizzazione modulo revocata (${trainerKey}${mod?' · '+mod:''})`,public:false});
  }else if(action==='release_grapple'){
    const key=cleanText(body.key,80);
    const p=key&&Object.hasOwn(state.participants,key)?state.participants[key]:undefined;
    if(!master&&(!p||p.trainerId!==Number(member.trainerId??0)))
      fail(403,'FORBIDDEN_PARTICIPANT','Non puoi liberare questa presa.');
    if(status!=='active')fail(409,'BATTLE_NOT_ACTIVE','Il combattimento non è in corso.');
    let removed=0;
    for(const [ek,eff] of Object.entries(state.effects)){
      const matches=master
        ?(!key||eff.owner===key||eff.protectedKey===key||eff.linkedTarget===key||ek===key||ek===`grapple:${key}`)
        :(eff.owner===key||ek===`grapple:${key}`);
      if(eff.grapple&&matches){
        delete state.effects[ek];
        removed+=1;
      }
    }
    if(!removed&&!master)fail(409,'NO_GRAPPLE_TO_RELEASE','Nessuna presa da liberare.');
    if(removed>0)newEvents.push({kind:'maneuver',label:'Presa rilasciata',public:true});
    responsePayload={released:removed};
  }else if(action==='invalidate_cover'){
    if(!master)fail(403,'MASTER_ONLY');
    const key=cleanText(body.key,80);
    if(!state.participants[key])fail(404,'PARTICIPANT_NOT_FOUND');
    if(state.combatEffects[key])delete state.combatEffects[key].maneuverCover;
    for(const [ek,eff] of Object.entries(state.effects)){
      if(eff.kind==='cover'&&(eff.protectedKey===key||ek===key))delete state.effects[ek];
    }
    newEvents.push({kind:'maneuver',label:`Copertura annullata (${state.participants[key].publicName})`,key,public:true});
  }else if(action==='close_scene'){
    if(!master)fail(403,'MASTER_ONLY');
    state.sceneEnded=true;
    syncScene=true;
    newEvents.push({kind:'status',label:'Scena di combattimento chiusa',public:true});
  }else{
    fail(501,'BATTLE_ACTION_NOT_MIGRATED',`Azione '${action}' non ancora migrata.`);
  }
  if(status==='ended'&&row.status!=='ended'){
      const restoredMega=new Set<string>();
      state.sceneEnded=action!=='end'||body.endScene!==false;
      state.allowNormal=false;
      for(const key of Object.keys(state.heldSources??{})){
        const part=state.participants[key];
        if(part)part.heldItem=(await actorValues(db,campaign,part))?.heldItemName??undefined;
      }
      delete state.heldSources;
      delete state.itemEmbargo;delete state.batonLocks;state.pursuitMarks={};
      // Cleanly revert Mega evolutions and restore pre-Mega state on encounter close
      for(const [pidStr,form] of Object.entries(state.battleForms)){
        if(form.mega?.active){
          const pkey=`p:${pidStr}`;
          const part=state.participants[pkey];
          delete state.battleForms[pidStr];
          if(part){
            const exhausted=(part.hpCurrent??0)<=0||(part.willCurrent??0)<=0;
            await refreshActionVitals(db,campaign,state,part);
            if(exhausted){
              const applied=await applyParticipantHpDelta(db,campaign,state,part,-(part.hpCurrent??0));
              newEvents.push({kind:'mega',key:pkey,label:part.publicName+' · esaurimento a fine Megaevoluzione',applied});
            }
            part.defense=form.mega.baseDefense;
            part.specialDefense=form.mega.baseSpecialDefense;
            if(form.mega.baseTypes!==undefined)part.types=form.mega.baseTypes;
            if(state.sceneBaseTypes)delete state.sceneBaseTypes[Number(pidStr)];
          }
          if(form.mega.originalConditions){state.conditions[pkey]=form.mega.originalConditions;restoredMega.add(pkey);}
          if(form.mega.originalWill)state.will[pkey]=form.mega.originalWill;
          else delete state.will[pkey];
          if(state.combatEffects[pkey])delete state.combatEffects[pkey].stabilized;
          if(form.mega.originalStabilized)ensureCombatEffect(state,pkey).stabilized=form.mega.originalStabilized;
        }
      }
      for(const [key,conditions] of Object.entries(state.conditions)){
        if(restoredMega.has(key))continue;
        for(const kind of Object.keys(conditions))if(BATTLE_CONDITIONS[kind]?.category==='volatile')delete conditions[kind];
      }
      delete state.megaRequests;delete state.megaUsed;
      if(typeof body.outcome==='string')state.outcome=cleanText(body.outcome,500);
    }


  if(action==='close_scene'||action==='end'){
    restoreAbilities(state);
    for(const member of Object.values(state.participants)){
      const id=member.pokemonId;
      if(!id)continue;
      if(member.stanceHp){
        member.hpCurrent!-=member.stanceHp.remaining;member.hpMax!-=member.stanceHp.extra;
        delete member.stanceHp;
      }
      const selected=state.abilitySelections?.[id]?.ability;
      if(selected&&state.sceneAbilities?.[id])member.abilities=abilitySlugs([selected]);
      if(state.sceneBaseTypes?.[id]!==undefined)member.types=state.sceneBaseTypes[id];
    }
    for(const [id,form] of Object.entries(state.battleForms))if(form.slug!==undefined)delete state.battleForms[id];
    delete state.closeoutFaints;delete state.firstPokemonRound;delete state.catalogMoveRounds;delete state.moveSoundLocks;delete state.catalogDelayedConditions;
    for(const fx of Object.values(state.combatEffects)){delete fx.highCriticalScene;delete fx.closePhysicalDice;delete fx.recordedMoves;}
    delete state.transformations;delete state.sceneAbilities;delete state.sceneBaseTypes;delete state.closeout;delete state.closeoutDelayed;delete state.v6Wishes;
  }
  syncGas(state);
  await updateFateDecisions(db,campaign,state,status);
  finishAutomaticDefenses(state,status,newEvents);
  for(const [key,fx] of Object.entries(state.combatEffects)){
    const p=state.participants[key];
    if(fx.dance&&(!p?.active||!p.hpCurrent||!hasAbility(p,'dancer','sincrodanza')||fx.danceRound!==state.round)){
      delete fx.dance;
      delete fx.danceVersion;
    }
  }
  if(status==='active')for(const p of Object.values(state.participants)){
    if(!p.pokemonId)continue;
    if(p.active&&(action==='start'||!activeBefore.has(p.key))){
      ensureCombatEffect(state,p.key).enteredRound=state.round;
      (state.firstPokemonRound??={})[p.pokemonId]??=state.round;
      if(action!=='start'&&hasAbility(p,'slow-start','lentoinizio','stall','rallentatore'))p.abilityInitiative=-1;
    }else if(!p.active&&activeBefore.has(p.key)){
      await updateFury(db,campaign,state,p,newEvents);
      if(p.fieldPlacement&&!p.fieldPlacement.persistOnSwitch){p.turnOrder=p.fieldPlacement.prior;delete p.fieldPlacement;}
      const fx=state.combatEffects[p.key];
      if(fx){
        delete fx.schoolingDue;delete fx.schoolingCancelled;
        delete fx.speedBoost;delete fx.snowChoice;delete fx.abilityStats;delete fx.truantTurn;delete fx.truantCheck;delete fx.truantBlocked;
      }
    }
  }
  if(status==='active'||status==='paused'||action==='end')
    await syncCommander(db,campaign,battleId,state,newEvents,commanderChoice);
  if(status==='active')syncAbilityWeather(state,activeBefore,newEvents);
  if(status==='active'&&Object.values(state.effects).some(e=>e.kind==='hazard')){
    const entering=Object.values(state.participants).filter(p=>p.active&&p.pokemonId&&!activeBefore.has(p.key));
    if(entering.length){
      const participants=Object.fromEntries(entering.map(p=>[p.key,p]));
      const cardsByPokemonId=Object.fromEntries(entering.map(p=>[String(p.pokemonId),{heldEffects:heldCarrier(p).heldEffects,hpCurrent:p.hpCurrent??0,
        types:p.types??'',abilities:p.abilities,statusCondition:p.statusCondition??'',battleGravity:!!state.effects.gravity,
        battleGroundVulnerable:!!state.closeout?.[p.pokemonId!]?.grounded}]));
      const input={state:{round:state.round,participants,effects:weatherEffects(state)},previousParticipants:{},cardsByPokemonId,
        teamVeilProtected:Object.fromEntries(entering.map(p=>[p.team,hasTeamAbility(state,p,'pastel-veil','pastelvelo')]))};
      const toxicSpikesFacesByKey:Record<string,number[]>={};
      let hazards=planEntryHazards(input);
      for(const check of hazards.pendingDecisions){
        const roll=rollBattlePool({mode:'digital',pool:1,formula:'Fielepunte'});
        toxicSpikesFacesByKey[check.targetKey+':'+check.effectId]=roll.faces;
        newEvents.push({kind:'field',key:check.targetKey,label:'Fielepunte',roll});
      }
      if(hazards.pendingDecisions.length)hazards=planEntryHazards({...input,toxicSpikesFacesByKey});
      for(const effect of hazards.actions){
        const p=state.participants[effect.targetKey];
        if(!p.hpCurrent)continue;
        let label:string;
        if(effect.kind==='hpDamage'){
          const hit=await applyParticipantHpDelta(db,campaign,state,p,-effect.damage,0);
          label=effect.label+' · '+Math.abs(hit.delta)+' danni';
        }else if(effect.kind==='condition'){
          const added=await addConditionWithEscalation(db,campaign,state,p.key,effect.condition,effect.origin);
          if(!added)continue;
          label=effect.origin+' · '+added.label;
        }else{
          const delta=profileTrait(state,p,p,effect.stat,effect.delta,false);
          label=effect.source+' · DES '+delta;
        }
        newEvents.push({kind:'field',key:p.key,label:p.publicName+' · '+label});
      }
    }
  }
  if(status==='active'||status==='paused'){
    await syncZen(db,campaign,state,newEvents);
    await syncPowerConstruct(db,campaign,state,newEvents);
  }
  if(status==='active'||status==='paused')await syncIceFaces(db,campaign,state,newEvents);
  if((status==='active'||status==='paused')&&!state.sceneEnded&&abilitiesReady(state))
    await triggerBattleBerries(db,campaign,state,newEvents);
  if(status==='active'&&!state.activeKey&&!state.ambush&&!Object.keys(state.pending).length&&
     (action==='add'||action==='select_ability')&&abilitiesReady(state)){
    state.activeKey=currentTurnOrder(state).find(k=>(state.participants[k].hpCurrent??0)>0)??null;
  }
  const beforePass=state.round;
  await continueAutomaticPass(db,campaign,state,status,action,newEvents);
  if(state.catalogDelayedConditions)for(const k of Object.keys(state.catalogDelayedConditions))
    if(state.sceneEnded||!state.participants[k]?.active||!state.participants[k].hpCurrent)delete state.catalogDelayedConditions[k];
  const inactive=(key:string)=>state.sceneEnded||!state.participants[key]?.active||state.participants[key].hpCurrent===0;
  for(const [id,encore] of Object.entries(state.encores??{}))
    if(state.sceneEnded||encore.round!==state.round)delete state.encores![Number(id)];
  for(const key of Object.keys(state.preparedCounters??{}))if(inactive(key))delete state.preparedCounters![key];
  for(const [key,fx] of Object.entries(state.combatEffects))if(inactive(key)||fx.charge?.slug==='sky-drop'&&inactive(fx.charge.targets?.[0]??'')){
    delete fx.charge;
    if(!inactive(key))continue;
    delete fx.ongoingDamage;
  }
  for(const [key,e] of Object.entries(state.effects))if(e.timingBlock&&
    (e.linkedTarget&&inactive(e.linkedTarget)||e.protectedKey&&inactive(e.protectedKey)))delete state.effects[key];
  if(state.round!==beforePass&&!state.sceneEnded)await triggerBattleBerries(db,campaign,state,newEvents);
  if(status==='active'&&abilitiesReady(state)&&!state.ambush){
    // At most one tour, without skipping pending decisions or advancing an extra round.
    for(let n=0;n<=Object.keys(state.participants).length;n++){
      if(!await checkTruantTurn(db,campaign,state,newEvents)||!state.combatRules.autoPass||
         Object.keys(state.pending).length||Object.values(state.combatEffects).some(fx=>fx.dance))break;
      const order=currentTurnOrder(state);
      const start=order.indexOf(state.activeKey!);
      const next=order.slice(start+1).concat(order.slice(0,start)).find(key=>
        (state.participants[key].hpCurrent??0)>0&&reservedActions(state,key)<battleActionLimit(state,key));
      if(!next||start<0)break;
      state.activeKey=next;
      state.turnSequence++;
      newEvents.push({kind:'auto_pass',label:'Pigrone · turno saltato',key:next,public:false});
    }
  }
  for(const [key,fx] of Object.entries(state.combatEffects)){
    const ended=action==='close_scene'||action==='end';
    if(ended){delete fx.stockpile;delete fx.healBlockedUntil;delete fx.v6LunarPenalty;}
    if(fx.v6Regeneration&&(ended||state.participants[key]?.hpCurrent===0)){
      delete fx.v6Regeneration;delete fx.v6RegenerationTick;delete state.effects['ingrain:'+key];
    }
  }
  for(const [key,effect] of Object.entries(state.effects)){
    if(effect.v6Temporary&&(action==='close_scene'||action==='end'))delete state.effects[key];
    if(!effect.seed)continue;
    const target=state.participants[effect.protectedKey!];
    if(action==='close_scene'||action==='end'||!target?.active||!target.hpCurrent||target.pokemonId!==effect.seed.target)
      delete state.effects[key];
  }
  if(action==='close_scene'||(status==='ended'&&row.status!=='ended'&&state.sceneEnded)){
    await restoreBalls(db,campaign,state,'roundBalls',newEvents);
    await restoreBalls(db,campaign,state,'recoverableBalls',newEvents);
    for(const event of Object.keys(state.fieldItems??{})){
      const name=await recoverFieldItem(db,campaign,state,event);
      newEvents.push({kind:'field_item',label:'Recupero · '+name,public:false});
    }
    await restoreHarvest(db,campaign,state,newEvents);
  }
  restoreAbilities(state);
  await persistBattleConditions(db,campaign,state,conditionsBefore,registeredBefore);
  wildVitals(tx.wild,campaign,state.participants,tx.writes);
  const originRevision=action==='start'&&state.locationOriginId?await checkOrigin(db,campaign,state):null;
  const nextRev=row.revision+1;
  const nonce=crypto.randomUUID();
  const guardSql='EXISTS(SELECT 1 FROM battle_encounters WHERE campaign=? AND id=? AND last_nonce=?)';
  const statements:D1PreparedStatement[]=[
    db.prepare(`UPDATE battle_encounters SET name=?,status=?,revision=?,last_nonce=?,state_json=?,updated_at=CURRENT_TIMESTAMP
      WHERE campaign=? AND id=? AND revision=?
        AND EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role=? AND trainerId IS ? AND status='active' AND revision=?)
        AND NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(
          SELECT 1 FROM roster WHERE campaign=? AND trainer=CAST(j.key AS INTEGER) AND revision=j.value))
        AND NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE coalesce((
          SELECT revision FROM battle_condition_state WHERE campaign=? AND pokemon=CAST(j.key AS INTEGER)),0)<>j.value)
        AND NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(
          SELECT 1 FROM battle_move_catalog WHERE id=CAST(j.key AS INTEGER) AND record=j.value))
        AND NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(
          SELECT 1 FROM profiles WHERE campaign=? AND pokemon=CAST(j.key AS INTEGER) AND profile=j.value))
        AND NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(
          SELECT 1 FROM bags WHERE campaign=? AND trainer=j.value->>'$.trainer' AND token=j.value->>'$.token'))
        AND NOT EXISTS(SELECT 1 FROM json_each(?) j JOIN reservations rs
          ON rs.campaign=? AND rs.trainer=j.value->>'$.trainer' AND rs.inventory=j.value->>'$.inventory' WHERE rs.quantity>0)
        ${megaGuard?`AND EXISTS(SELECT 1 FROM bags b WHERE b.campaign=? AND b.trainer=? AND b.token=?
          AND NOT EXISTS(SELECT 1 FROM reservations WHERE campaign=b.campaign AND trainer=b.trainer AND inventory=? AND quantity>0))
          AND EXISTS(SELECT 1 FROM item_progression WHERE campaign=? AND kind='trainer' AND subject=? AND profile=?)
          AND EXISTS(SELECT 1 FROM item_progression WHERE campaign=? AND kind='pokemon' AND subject=? AND profile=?)`:''}
        ${tx.wild.size?wildGuard:''}
        ${originRevision!==null?`AND (SELECT data->>'$.revision' FROM scene_master_state WHERE campaign=?)=?
          AND EXISTS(SELECT 1 FROM location_directory WHERE campaign=? AND location=?)`:''}
        ${tx.captureScene?'AND '+tx.captureScene.guard:''}
        ${tx.defenseReads.size?`AND NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE j.value IS NOT (${battleDefenseGuardSQL}))`:''}
        ${tx.clockRead?`AND ? IS (${battleClockSnapshotSQL})`:''}
        ${tx.woundReads.size?`AND NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE j.value IS NOT (${battleWoundsGuardSQL}))`:''}
        ${requestId?'AND NOT EXISTS(SELECT 1 FROM battle_request_receipts WHERE campaign=? AND battle=? AND request_id=?)':''}
        RETURNING id`)
      .bind(name,status,nextRev,nonce,JSON.stringify(state),campaign,battleId,row.revision,
        campaign,accountId,member.role,member.trainerId,member.revision,
        JSON.stringify(Object.fromEntries([...tx.targetRevisions,...[...rosterChanges].map(([id,row])=>[id,row.revision])])),campaign,
        JSON.stringify(Object.fromEntries([...tx.conditionRows].map(([id,row])=>[id,row.revision]))),campaign,
        JSON.stringify(Object.fromEntries(tx.catalogueReads)),
        JSON.stringify(Object.fromEntries(tx.profileReads)),campaign,
        JSON.stringify([...tx.bags].map(([trainer,row])=>({trainer,token:row.token}))),campaign,JSON.stringify(tx.consumed),campaign,
        ...(megaGuard??[]),
        ...(tx.wild.size?[JSON.stringify(Object.fromEntries(tx.wild)),campaign,battleId]:[]),
        ...(originRevision!==null?[campaign,originRevision,campaign,state.locationOriginId!]:[]),
        ...(tx.captureScene?.params??[]),
        ...(tx.defenseReads.size?[JSON.stringify(Object.fromEntries([...tx.defenseReads].map(([pokemon,read])=>[pokemon,read.snapshot]))),campaign,campaign,campaign]:[]),
        ...(tx.clockRead?[tx.clockRead.snapshot,campaign]:[]),
        ...(tx.woundReads.size?[JSON.stringify(Object.fromEntries(tx.woundReads)),campaign]:[]),
        ...(requestId?[campaign,battleId,requestId]:[])),
    ...newEvents.map(ev=>db.prepare(`INSERT INTO battle_events(campaign,battle,round_number,data_json)
      SELECT ?,?,?,? WHERE ${guardSql}`)
      .bind(campaign,battleId,ev.kind==='round'?state.round:initialRound,JSON.stringify(ev),campaign,battleId,nonce)),
    db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE ${guardSql}`)
      .bind(campaign,accountId,`battle_${action}:${battleId}`,campaign,battleId,nonce),
    ...(tx.captureScene?.writes??[])
  ];
  if(requestId){
    statements.push(db.prepare(`INSERT OR IGNORE INTO battle_request_receipts(campaign,battle,request_id,actor_account,revision,response_json,fingerprint)
      SELECT ?,?,?,?,?,?,? WHERE ${guardSql}`)
      .bind(campaign,battleId,requestId,accountId,nextRev,JSON.stringify({revision:nextRev,...responsePayload}),fingerprint,campaign,battleId,nonce));
  }
  if(syncScene){
    statements.push(...syncSideEffectStatements(db,campaign,battleId,name,status,state,nonce));
  }
  for(const [trainer,loaded] of rosterChanges)statements.push(db.prepare(
    `UPDATE roster SET state=?,revision=revision+1 WHERE campaign=? AND trainer=? AND ${guardSql} AND state<>?1`)
    .bind(JSON.stringify(loaded.state),campaign,trainer,campaign,battleId,nonce));
  for(const [trainer,bag] of tx.bags)statements.push(db.prepare(
    `UPDATE bags SET items=?,token=? WHERE campaign=? AND trainer=? AND ${guardSql}`)
    .bind(JSON.stringify(bag.items),'battle-'+crypto.randomUUID(),campaign,trainer,campaign,battleId,nonce));
  for(const [pokemon,record] of tx.conditionWrites)statements.push(db.prepare(
    `INSERT INTO battle_condition_state(campaign,pokemon,revision,record) SELECT ?,?,1,? WHERE ${guardSql}
      ON CONFLICT(campaign,pokemon) DO UPDATE SET revision=battle_condition_state.revision+1,record=excluded.record`)
    .bind(campaign,pokemon,record,campaign,battleId,nonce));
  for(const write of tx.writes){
    const sql=write.sql+' AND '+guardSql+(write.suffix??'');
    statements.push(db.prepare(sql).bind(...write.args,campaign,battleId,nonce));
  }
  const results=await db.batch<{id:number}>(statements);
  if(!results[0]?.results[0])fail(409,'BATTLE_STALE','Incontro aggiornato in un’altra finestra.');
  if(syncScene)sceneChanged();
  notify(['master',...playerMemberIds(state).map(String)]);
  return {revision:nextRev,...responsePayload};
}
