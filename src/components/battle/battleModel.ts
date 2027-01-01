import type { BorsaItem, HeldEquipment, PokemonMember } from '../../types/pokelar';
import { ApiError, apiRequest } from '../../services/apiClient';
import { useEffect, useState } from 'react';
import { subscribePoll } from '../../services/visiblePoll';
import { sameScene } from '../../services/sceneSync';
import type { LiveStatus } from '../locations/react/SilphLive';

export type Roll = { damageRule?:'average'|'maximum'|'lucky'; mode: 'digital' | 'physical' | 'successes'; pool: number; difficulty: number; automatic: number; faces: number[];
  successes?: number; heldBonusSource?: string; effectiveSuccesses?: number; visibilityPenalty?: number; formula: string; passed?: boolean; beforeDefense?: number; painPenalty?: number; conditionPenalty?: number; conditionPenaltyLabel?: string; accuracyPenalty?: number; accuracyModifier?: number;
  luckyRerollFace?: number; willRerollFace?: number; willReroll?: { from: number; to: number }; willFate?: boolean; chanceDie?: boolean };
export type BattleWill = { current: number; max: number; pain: number; painIgnored: number; spentLast: boolean; able: boolean;
  roundMode: 'reroll' | 'fate' | null };
export type BattleCondition = { id: string; label: string; category: string; grade: number; damage: number; growth: number;
  recovery: number; origin: string; round: number | null; successes: number; iceHp: number | null };
type AbilityChoice = { label: string; options: Record<string,string> | []; numeric?: boolean };
export type Combatant = { rechargeActions?:number; finishedRound?:boolean; isPlayer?:boolean; actionPreviews?:Record<string,{available:boolean;actionCharges:ActionCharge[];revision:number;reasonLabel?:string}>; outOfRange?: string[];manualOutOfRange?:boolean; megaForm?: string; megaReady?: string | null; megaRequirements?: string[]; megaRequested?: boolean; grappling?:boolean; luckyChant?:boolean; maneuverStats?: NonNullable<PokemonMember['stats']>; maneuverSkills?: NonNullable<PokemonMember['skills']>; healingRoom?:number; key: string; team: string; trainerId?: number; pokemonId?: number; isPokemon?: boolean; active: boolean; initiative: number | null; initiativeBase?: number; abilityInitiative?: number; temporaryEffects?: string[]; conditions?: BattleCondition[]; turnOrder?: number; inArena?: boolean; pendingArena?: boolean; coverLocated?:string;coverRef?:string;coverTurnDeferred?:boolean; obedience?: 'none' | 'low' | 'high' | null; obeying?: boolean | null; readyRound?: number;
  publicName: string; owner?: string; photo?: string; spriteSpecies?: string; appearance?: string; visible?: boolean; own: boolean; name?: string;
  abilityChoices?: Record<string,AbilityChoice> | []; pokemon?: PokemonMember; hp?: { current: number; max: number }; roundActions?: number; helpAccuracy?: boolean; helpDamage?: boolean; heldBerries?: Record<string,string>; heldEquipment?: HeldEquipment | null;
  trainerSkills?: Record<string, { name: string; formula: string; pool: number }>; modifiers?: string[]; will?: BattleWill };
export const hasOrdinaryTurn = (entry: Combatant) => entry.active && Boolean(entry.isPokemon || entry.pokemonId || (entry.inArena&&!entry.coverTurnDeferred));
export const isSupportMove = (category?: string) => ['support','supporto','status','stato'].includes(category?.trim().toLowerCase() ?? '');

export type ActionCharge = {key:string;cost:number};
export type Pending = {blockedByTarget?:Record<string,'evade'|'clash'|'cover-full'|null>;waitingForReaction?:boolean;reactionTiming?:'early'|'late';askFate?:boolean;fateOutcome?:string;availableDefenses?:Record<string,string[]>;disobedience?:{level:string;nature?:string;requestedKind:string;round:number;turn:number};actionCharges?:ActionCharge[];lineupOperations?:number;recallKey?:string; masterMove?:string; maneuver?:boolean; maneuverHelp?:Record<string,number>; mechanismV6?:string; chargePreparation?:boolean; deferredSkill?:{id:string;formula:string}; id: string; key: string; trainerId: number; kind: string; label: string; note: string; targets: string[];
  roll?: Roll; damageByTarget?: Record<string, { damage: number; details: { luckyPower?: number; damageRoll?: Roll; beforeDefense?: number; defense?: number; poolModifiers?: Record<string,number>; heldBonusSource?: string; fixedDamage?: number; effect: number | null; abilityImmunity?: string | null; parentalBondRolls?: [Roll,Roll] } }>; move?: NonNullable<PokemonMember['moves']>[number] & { typelessManeuver?:boolean; abilityCannotEvadeTargets?: string[] }; module?: string; reactionTo?: string; inventoryId?: number; deployPokemonId?: number;
  recycleOptions?: Record<string,string>; recycleTargets?: Record<string,string>; teaByTarget?: Record<string,{token:string;held:string[];bag:{id:number;name:string;quantity:number}[]}>; manualBerryAvailable?: boolean; lostItemChoice?: boolean; throwOnFailureAvailable?: boolean; switcherByTarget?: Record<string,{ options: Record<string,string>; decoy: boolean; wildEnd: boolean }>; fieldChoices?: Record<string,string>; gravity?: boolean; heldResolutionNote?:string;accuracyLocked?: boolean; counted?: boolean; defenseOptions?: string[]; abilityDice?: number; conditionalDamageDice?: Record<string,number>; effectiveType?: string; catalogEffect?: string; canChooseDrainTarget?: boolean; sheerForceItemAvailable?: boolean; sheerForceAvailable?: boolean; sheerForce?: boolean; lucky?: {power:number}; damageBase?: number | null; accuracyBase?: number | null; fixedDamage?: number | null; healingAmount?: number | null; fieldByTarget?: Record<string, { dice: number; defense: number; reduction: number; itemMoveDice?: number; abilityDice?: number; abilityRequired?: string; rivalryDice?: number; unawareDice?: number; ripenDice?: number; oblivious?: boolean; criticalBlocked?: boolean; absorption?: string; counterAbsorption?: string; contactDamage?: string | null; counterContactDamage?: string | null; analytic?: number; forcedCritical?: number; missed?: boolean }>; highestDefense?: number | null; damageLadder?: { before: number; modifiers: Record<string, number>; roll: Roll; parental?: [Roll,Roll] }; damageBonuses?: { stab: number; critical: number }; capture?: { itemProfile?:{effects:Array<{kind:string;amount?:number;stat?:string;maxDice?:number;per?:number;maxBonus?:number;context?:string;firstRound?:number;step?:number}>}|null;targetDex?:number;targetWeightKg?:number|null;round?:number;pool: number | null; difficulty: number | null; bonus: number; knockedOut: boolean; runAway?: boolean };
  responsesByTarget?: Record<string, { kind: string; passed: boolean; roll?: Roll }> };
export type BattleRosterMember = Pick<PokemonMember, 'name' | 'species' | 'dexNumber' | 'spriteUrl' | 'isReserve' | 'hpCurrent' | 'hpMax' | 'pokeballItemId' | 'pokeballName' | 'pokeballImageUrl'> & { dbId: number };
export type IncomingAttack = { id: string; label: string; targetKey?: string; attacker?: string; accuracy?: number; options?: string[] };
export type FieldPreset = {id:string;category:string;label:string;scopes:string[];adapter:string;description:string;baselineSupport:string};
export type FieldEffect = { key: string; name: string; kind: string; rounds: number | null; team: string; secret: boolean };
export type BattleEvent = { hpChanges?:{name:string;before:number;after:number}[]; round: number; kind: string; label: string; key?: string; time: string; note?: string; roll?: Roll;
  decision?: string; actionKey?: string; actionCost?: number; actionCharges?:ActionCharge[]; countsAction?: boolean; applied?: { before: number; after: number; delta: number }; details?: Record<string, unknown>;
  will?: { before: number; after: number } };
export type BattleHeader = { id: number; name: string; status: 'draft' | 'active' | 'paused' | 'ended' };
export type BattleAbilitySelectionRow={pokemonId:number;name:string;required:boolean;canSelect:boolean;locked:boolean;selectedId:number|null;selectedName:string|null;options:{id:number;name:string}[]};
export type Battle = BattleHeader & { revision: number; events: BattleEvent[]; state: {
  automaticStep?:{action:'roll_damage'|'resolve';pendingId:string;targetKey?:string;decision?:'confirm'|'fail';roll?:{mode:'digital'}};
  combatRules?:{actionLimit:number;autoPass:boolean;autoRoll:boolean;damageMode:'standard'|'average'|'maximum'|'lucky'};
  autoNotice?:string;roundComplete?:boolean;
  unavailableDomains?:string[];abilitySelection?:BattleAbilitySelectionRow[];abilitySelectionReady?:boolean;conditionCatalog?: Record<string,string>; round: number; fieldItemOptions?: Record<string,{name:string;team:string}>; participants: Combatant[]; effects: FieldEffect[] | Record<string, FieldEffect>; pending: Pending[];
  activeKey: string | null; official?: boolean; sceneEnded?: boolean; allowNormal: boolean; description: string; notes?: string; registerDex?: boolean; location: string; outcome: string;
  moduleRules: Record<string, string>; awards?: Record<string, number>; moduleGrants?: string[]; dexGrantedTargets?:string[]; dexGrants?:Record<string,Record<string,number>>; reactable?: IncomingAttack[]; inventory?: BorsaItem[];
  roster?: BattleRosterMember[]; fieldPresets?:FieldPreset[];
  locationContext?:{naturalEnvironments:string[]|null;campaignHour:number|null};
  environment?:{v6?:string[];v6Night?:boolean;allowedV6?:string[];activeTerrainV6?:string|null;legacyTerrainV6?:string[];variantsV6?:Record<string,[string,string]>}; maneuverActions?:{id:string;label:string;formula?:string;help?:boolean;targets:string[]}[];
} };
export const statuses = { draft: 'Preparato', active: 'Attivo', paused: 'In pausa', ended: 'Concluso' };
export const emptyRoll: Roll = { mode: 'successes', pool: 0, difficulty: 1, automatic: 0, faces: [], successes: 0, formula: '' };
export const nextBattleActionDifficulty = (combatant?: Combatant) => Math.min(100, (combatant?.roundActions ?? 0) + 1);
export const effectiveBattleSuccesses = (roll: Roll) => {
  if (roll.effectiveSuccesses != null) return roll.effectiveSuccesses;
  const protectedSuccess = roll.willFate ? 1 : 0;
  return Math.max(0, (roll.successes ?? 0) + roll.automatic + (roll.accuracyModifier ?? 0) - protectedSuccess - (roll.painPenalty ?? 0) - (roll.accuracyPenalty ?? 0) - (roll.conditionPenalty ?? 0)) + protectedSuccess;
};

export const battleEndpoint = (id: number) => `/api/battle/${id}`;
export async function sendBattle(id: number, action: string, body: Record<string, unknown> = {}, requestId: string = crypto.randomUUID()) {
  const options = { method: 'POST', body: { action, ...body, requestId } } as const;
  try {
    return await apiRequest(battleEndpoint(id), options);
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== 'NETWORK_ERROR') throw error;
    // A response can be lost after the write. Reuse the same ID to avoid a second roll or application of damage.
    return apiRequest(battleEndpoint(id), options);
  }
}

export function usePlayerSync(trainerId?: number) {
  const [state, setState] = useState<{ trainerId: number; battle: Battle | null; live?: LiveStatus }>();
  useEffect(() => {
    if (!trainerId) return;
    let cancelled = false, version = '', generation = 0;
    const subscription = subscribePoll(async () => {
      const current = generation;
      try {
        const result = await apiRequest<{ battle?: Battle | null; unchanged?: boolean; live?: LiveStatus | null }>(
          `/api/battle/me?version=${version}&live=1`,
        );
        if (cancelled || current !== generation) return;
        if (!result.unchanged) version = result.battle ? `${result.battle.id}-${result.battle.revision}` : '';
        setState(old => {
          const previous = old?.trainerId === trainerId ? old : undefined;
          const battle = result.unchanged ? previous?.battle ?? null : result.battle ?? null;
          const live = result.live ? sameScene(previous?.live, result.live) : undefined;
          return previous && previous.battle === battle && previous.live === live ? previous : { trainerId, battle, live };
        });
      } catch {
        // Keep battle state during a connection loss. SILPH LIVE can retry independently.
        if (!cancelled && current === generation) setState(old => old?.trainerId === trainerId
          ? (old.live ? { ...old, live: undefined } : old)
          : { trainerId, battle: null });
      }
    }, 3000);
    const refresh = () => { generation++; subscription.refresh(); };
    window.addEventListener('pokelar:battle-changed', refresh);
    return () => {
      cancelled = true;
      window.removeEventListener('pokelar:battle-changed', refresh);
      subscription.stop();
    };
  }, [trainerId]);
  return state?.trainerId === trainerId ? state : undefined;
}
