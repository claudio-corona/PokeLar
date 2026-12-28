import {
  BATTLE_CONDITIONS,
  TYPE_CHART,
  rollBattlePool,
  statusKeyFromLabel,
  statusSlug,
  type BattleRoll,
  typeKey,
} from './battle-rules.ts';
import {
  battleCloseoutMode,
  type ProtectionMoveRules,
} from './battle-protection.ts';
import {
  planCloseoutScene,
  type CloseoutSceneCard,
  type CloseoutScenePendingDecision,
  type CloseoutScenePlan,
  type CloseoutSceneRecord,
  type CloseoutSceneState,
} from './battle-closeout-scene.ts';
import { closeoutDiceBonus, closeoutPool } from './battle-closeout-moves.ts';
import { V6_AILMENTS } from './battle-v6-healing.ts';
import { fieldWeatherSlug } from './battle-field-profiles.ts';
import type { StatModifierEntry } from './battle-closeout-stats.ts';

/**
 * Pure TypeScript port of the remaining functions in
 * public/api/battle_closeout_moves.php:
 * - pokelar_battle_closeout_die (lines 170-174)
 * - pokelar_battle_closeout_sacrifice (lines 176-180)
 * - pokelar_battle_closeout_apply (lines 182-393): delegates sceneAbility,
 *   sceneTypeExchange, sceneStatExchange and moveRestriction to
 *   planCloseoutScene (battle-closeout-scene.ts) and handles all closeoutHit
 *   modes.
 * - pokelar_battle_closeout_dice (lines 395-423)
 * - pokelar_battle_closeout_pool (lines 473-484): delegates counter modes to
 *   closeoutCounterPool (battle-closeout-runtime.ts).
 *
 * Also mirrors pokelar_battle_terrain_type (battle_effects.php:919-930).
 *
 * Zero D1/R2/network/filesystem/implicit RNG/clock access. Never mutates inputs.
 * Callers inject dice faces (via roller or pre-rolled faces) and random choices
 * (selectedRandomStat / selectedConversion2Type / selectedPrimaryType).
 */

export type CloseoutApplyRoller = (pool: number, label: string) => readonly number[];

export type CloseoutApplyParticipant = {
  key: string;
  team?: string;
  active?: boolean;
  pokemonId?: number | null;
};

export type CloseoutApplyCard = CloseoutSceneCard & {
  hpMax?: number | null;
  willCurrent?: number | null;
  statusCondition?: string | null;
  socialStats?: Readonly<Record<string, number>>;
  loyalty?: number | null;
  battleRaisedAttributes?: number | null;
};

export type CloseoutApplyRecord = CloseoutSceneRecord & {
  extraDodges?: boolean;
  minimized?: boolean;
  halfWeight?: boolean;
  identifiedBy?: Readonly<Record<number, boolean>>;
  endure?: { round: number; consumedTurn: number | null };
  lifeDewUntil?: number;
  nightmare?: boolean;
  powder?: boolean;
  rageRound?: number;
  grudgeDifficulty?: number;
  curse?: boolean;
  lastIncomingType?: string;
  electrify?: boolean;
  lockOn?: boolean;
  mindReader?: Readonly<Record<number, boolean>>;
  laserFocus?: boolean;
  glaive?: boolean;
  destiny?: number;
  miracleEye?: boolean;
  randomBoost?: string;
  grounded?: boolean;
  airborne?: boolean;
  noDodge?: boolean;
  airborneUntil?: number;
  fireWeakness?: boolean;
  electricCharge?: boolean;
  normalElectric?: boolean;
  attempted?: Readonly<Record<string, number>>;
  actionRound?: number;
  lastMiss?: boolean;
  retaliated?: Readonly<Record<number, boolean>>;
  loweredRound?: number;
  echo?: number;
  incoming?: Readonly<Record<number, { pool?: number; special?: boolean }>>;
};

export type CloseoutFaintEntry = {
  id: number;
  round: number;
};

export type CloseoutFieldEffect = {
  kind?: string;
  name?: string;
};

export type CloseoutApplyState = Omit<CloseoutSceneState, 'closeout' | 'participants'> & {
  closeout?: Readonly<Record<string, CloseoutApplyRecord>>;
  closeoutField?: Readonly<Record<string, unknown>>;
  closeoutFaints?: Readonly<Record<string, readonly CloseoutFaintEntry[]>>;
  participants?: Readonly<Record<string, CloseoutApplyParticipant>>;
  will?: Readonly<Record<string, { spentLast?: boolean; [key: string]: unknown }>>;
  effects?: Readonly<Record<string, CloseoutFieldEffect>>;
  terrainSuppressed?: boolean;
  weather?: string | null;
};

export type CloseoutHpChange = {
  pokemonId: number;
  participantKey: string;
  delta: number;
  reason: string;
  lethalAllowed: boolean;
};

export type CloseoutFieldHeal = {
  participantKey: string;
  pokemonId: number;
  amount: number;
  reason: string;
};

export type CloseoutWillUpdate = {
  participantKey: string;
  pokemonId: number;
  willAfter: number;
  clearWillState: boolean;
  markSpentLast?: boolean;
};

export type CloseoutStatChange = {
  sourceKey: string;
  targetKey: string;
  stat: string;
  amount: number;
  isBuff: boolean;
  label: string;
  chanceDice: number;
  sourceName: string;
};

export type CloseoutStatusTransfer = {
  sourceKey: string;
  targetKey: string;
  status: string;
  label: string;
};

export type CloseoutCureRequest = {
  participantKey: string;
  pokemonId: number;
  status: string;
};

export type CloseoutApplyPendingDecision =
  | CloseoutScenePendingDecision
  | { type: 'randomBoostStat'; sourcePokemonId: number; candidates: string[] }
  | { type: 'conversion2Type'; sourcePokemonId: number; incomingType: string; candidates: string[] }
  | { type: 'dieRoll'; pool: number; label: string; context: string };

export type CloseoutApplyError = {
  code: 'ghost_required' | 'conversion2_unavailable' | 'field_spend_unavailable';
  message: string;
};

export type CloseoutApplyPlan = {
  applied: boolean;
  mode: string | null;
  error: CloseoutApplyError | null;
  notes: string[];
  nextCloseout: Record<string, CloseoutApplyRecord>;
  nextCloseoutField: Record<string, unknown>;
  nextAbilityOverrides: CloseoutScenePlan['nextAbilityOverrides'];
  nextMoveTypeChanges: CloseoutScenePlan['nextMoveTypeChanges'];
  nextStatEffects: Record<string, Record<string, StatModifierEntry>>;
  nextWill: Record<string, { spentLast?: boolean; [key: string]: unknown }>;
  hpChanges: CloseoutHpChange[];
  fieldHeals: CloseoutFieldHeal[];
  willUpdates: CloseoutWillUpdate[];
  statChanges: CloseoutStatChange[];
  cureRequests: CloseoutCureRequest[];
  statusInflictions: Array<{ targetKey: string; sourceKey: string; condition: string; label: string; origin: string }>;
  statusTransfers: CloseoutStatusTransfer[];
  rolls: Array<{ context: string; label: string; roll: BattleRoll }>;
  imposterRequested: { sourceKey: string; targetKey: string } | null;
  venomDrenchCheck: { targetKey: string; pokemonId: number; round: number } | null;
  syncGasRequired: boolean;
  pendingDecisions: CloseoutApplyPendingDecision[];
};

const RANDOM_BOOST_LABELS: Readonly<Record<string, string>> = {
  str: 'Forza',
  dex: 'Destrezza',
  spe: 'Speciale',
  defense: 'Difesa',
  specialDefense: 'Difesa speciale',
  accuracyDice: 'Precisione',
  evasion: 'Schivata',
};

const MINIMUM_EXTRA_LABELS: Readonly<Record<string, string>> = {
  vit: 'Vitalità',
  ins: 'Intuito',
  tough: 'Grinta',
  cool: 'Classe',
  beauty: 'Bellezza',
  cute: 'Grazia',
  clever: 'Acume',
};

function splitTypes(raw: string | null | undefined): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const token of String(raw ?? '').split(/[\s/,;|]+/u)) {
    const key = typeKey(token);
    if (key && !seen.has(key)) {
      seen.add(key);
      out.push(key);
    }
  }
  return out;
}

function splitStatuses(raw: string | null | undefined): string[] {
  return String(raw ?? '')
    .split(/[,;|/]+/u)
    .map((s) => statusKeyFromLabel(s.trim()))
    .filter(Boolean);
}

function cloneCloseoutApply(
  src: Readonly<Record<string, CloseoutApplyRecord>> | undefined,
): Record<string, CloseoutApplyRecord> {
  const out: Record<string, CloseoutApplyRecord> = {};
  for (const [k, v] of Object.entries(src ?? {})) {
    if (!v) continue;
    out[k] = {
      ...v,
      ...(v.statOffsets !== undefined ? { statOffsets: { ...v.statOffsets } } : {}),
      ...(v.powerZero !== undefined ? { powerZero: { ...v.powerZero } } : {}),
      ...(v.venomDrench !== undefined ? { venomDrench: { ...v.venomDrench } } : {}),
      ...(v.identifiedBy !== undefined ? { identifiedBy: { ...v.identifiedBy } } : {}),
      ...(v.mindReader !== undefined ? { mindReader: { ...v.mindReader } } : {}),
      ...(v.endure !== undefined ? { endure: { ...v.endure } } : {}),
      ...(v.attempted !== undefined ? { attempted: { ...v.attempted } } : {}),
      ...(v.retaliated !== undefined ? { retaliated: { ...v.retaliated } } : {}),
      ...(v.incoming !== undefined
        ? {
            incoming: Object.fromEntries(
              Object.entries(v.incoming).map(([ik, iv]) => [ik, { ...iv }]),
            ),
          }
        : {}),
    };
  }
  return out;
}

function cloneWill(
  src: Readonly<Record<string, { spentLast?: boolean; [key: string]: unknown }>> | undefined,
): Record<string, { spentLast?: boolean; [key: string]: unknown }> {
  const out: Record<string, { spentLast?: boolean; [key: string]: unknown }> = {};
  for (const [k, v] of Object.entries(src ?? {})) {
    if (v) out[k] = { ...v };
  }
  return out;
}

function ensureRecord(
  map: Record<string, CloseoutApplyRecord>,
  id: number,
): CloseoutApplyRecord {
  const key = String(id);
  if (!map[key]) map[key] = {};
  return map[key];
}

/** Pure mirror of pokelar_battle_terrain_type (battle_effects.php:919-930). */
export function closeoutTerrainType(state: Pick<CloseoutApplyState, 'terrainSuppressed' | 'effects'>): string | null {
  if (state.terrainSuppressed) return null;
  const entries = Object.values(state.effects ?? {});
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const effect = entries[i];
    if (effect?.kind !== 'Terreno') continue;
    const slug = statusSlug(effect.name ?? '');
    if (slug === 'campo-elettrico') return 'electric';
    if (slug === 'campo-erboso') return 'grass';
    if (slug === 'campo-psichico') return 'psychic';
    if (slug === 'campo-nebbioso') return 'fairy';
    return null;
  }
  return null;
}

/**
 * Pure port of pokelar_battle_closeout_die (lines 170-174).
 * Uses the caller-provided roller (deterministic); returns null if no roller is supplied.
 */
export function rollCloseoutDie(
  pool: number,
  label: string,
  roller?: CloseoutApplyRoller | null,
): BattleRoll | null {
  if (!roller || pool <= 0) return null;
  const faces = [...roller(pool, label)];
  return rollBattlePool({ mode: 'physical', faces, pool, formula: label });
}

/** Pure port of pokelar_battle_closeout_sacrifice (lines 176-180). */
export function planCloseoutSacrifice(
  source: CloseoutApplyParticipant,
  hpCurrent: number,
): CloseoutHpChange | null {
  const id = source.pokemonId ?? 0;
  if (id <= 0 || hpCurrent <= 0) return null;
  return {
    pokemonId: id,
    participantKey: source.key,
    delta: -hpCurrent,
    reason: 'Sacrificio',
    lethalAllowed: false,
  };
}

/**
 * Pure port of pokelar_battle_closeout_apply (lines 182-393).
 * Delegates moveRestriction / sceneAbility / sceneTypeExchange / sceneStatExchange
 * to planCloseoutScene (battle-closeout-scene.ts).
 */
export function planCloseoutApply(opts: {
  state: CloseoutApplyState;
  rules: ProtectionMoveRules & { id?: number; name_it?: string; slug?: string };
  source: CloseoutApplyParticipant;
  target: CloseoutApplyParticipant;
  user: CloseoutApplyCard | null | undefined;
  card: CloseoutApplyCard | null | undefined;
  liveUser?: Pick<CloseoutApplyCard, 'stats' | 'derived' | 'socialStats'>;
  liveVictim?: Pick<CloseoutApplyCard, 'stats' | 'derived'>;
  allyStatusBlocked?: boolean;
  roller?: CloseoutApplyRoller | null;
  selectedPrimaryType?: string | null;
  randomPrimaryIndex?: number;
  selectedRandomStat?: string | null;
  selectedConversion2Type?: string | null;
  weatherOverride?: string | null;
  transferConditionResults?: Readonly<Record<string, boolean>>;
}): CloseoutApplyPlan {
  const { state, rules, source, target, user, card } = opts;
  const rawMode = battleCloseoutMode(rules, 'closeoutHit');
  const mode = typeof rawMode === 'string' ? rawMode : null;
  const id = source.pokemonId ?? 0;
  const other = target.pokemonId ?? 0;
  const round = state.round;
  const moveName = String(rules.name_it ?? rules.slug ?? 'Mossa');

  const scenePlan = planCloseoutScene({
    state: state as CloseoutSceneState,
    rules,
    source,
    target,
    user,
    card,
    liveUser: opts.liveUser,
    liveVictim: opts.liveVictim,
    allyStatusBlocked: opts.allyStatusBlocked,
    selectedPrimaryType: opts.selectedPrimaryType,
    randomPrimaryIndex: opts.randomPrimaryIndex,
  });

  const nextCloseout = cloneCloseoutApply(state.closeout);
  for (const [k, v] of Object.entries(scenePlan.nextCloseout)) {
    nextCloseout[k] = {
      ...(nextCloseout[k] ?? {}),
      ...v,
    };
  }
  const nextCloseoutField: Record<string, unknown> = { ...(state.closeoutField ?? {}) };
  const nextStatEffects: Record<string, Record<string, StatModifierEntry>> = {};
  for (const [k, entries] of Object.entries(scenePlan.nextStatEffects)) {
    nextStatEffects[k] = {};
    for (const [stat, entry] of Object.entries(entries)) {
      nextStatEffects[k][stat] = {
        ...(entry.up ? { up: { ...entry.up } } : {}),
        ...(entry.down ? { down: { ...entry.down } } : {}),
      };
    }
  }
  const nextMoveTypeChanges = { ...scenePlan.nextMoveTypeChanges };
  const nextWill = cloneWill(state.will);
  const notes = [...scenePlan.notes];
  const pendingDecisions: CloseoutApplyPendingDecision[] = [...scenePlan.pendingDecisions];
  const hpChanges: CloseoutHpChange[] = [];
  const fieldHeals: CloseoutFieldHeal[] = [];
  const willUpdates: CloseoutWillUpdate[] = [];
  const statChanges: CloseoutStatChange[] = [];
  const cureRequests: CloseoutCureRequest[] = [];
  const statusInflictions: CloseoutApplyPlan['statusInflictions'] = [];
  const statusTransfers: CloseoutStatusTransfer[] = [];
  const rolls: CloseoutApplyPlan['rolls'] = [];
  let imposterRequested: CloseoutApplyPlan['imposterRequested'] = null;
  let venomDrenchCheck: CloseoutApplyPlan['venomDrenchCheck'] = null;
  let error: CloseoutApplyError | null = null;
  let modeApplied = false;

  const spendFieldWill = (): boolean => {
    const hp = user?.hpCurrent ?? 0;
    const will = user?.willCurrent ?? 0;
    if (hp <= 0 || will < 1) {
      error = {
        code: 'field_spend_unavailable',
        message: 'Attivazione di campo: serve 1 punto Volontà e un Pokémon cosciente.',
      };
      return false;
    }
    const willAfter = will - 1;
    willUpdates.push({
      participantKey: source.key,
      pokemonId: id,
      willAfter,
      clearWillState: false,
      markSpentLast: will === 1,
    });
    nextWill[source.key] = { ...(nextWill[source.key] ?? {}), spentLast: will === 1 };
    return true;
  };

  if (mode) {
    if (mode === 'willOne' || mode === 'willThree') {
      const will = card?.willCurrent ?? 0;
      const after = mode === 'willOne' ? Math.min(1, will) : Math.max(0, will - 3);
      willUpdates.push({
        participantKey: target.key,
        pokemonId: other,
        willAfter: after,
        clearWillState: mode === 'willOne',
      });
      if (mode === 'willOne') delete nextWill[target.key];
      notes.push(`Volontà residua: ${after}`);
      modeApplied = true;
    } else if (mode === 'extraDodges' || mode === 'minimize') {
      const rec = ensureRecord(nextCloseout, id);
      rec.extraDodges = true;
      if (mode === 'minimize') {
        rec.minimized = true;
        rec.halfWeight = true;
      }
      modeApplied = true;
    } else if (mode === 'autotomize') {
      ensureRecord(nextCloseout, id).halfWeight = true;
      statChanges.push({
        sourceKey: source.key,
        targetKey: source.key,
        stat: 'dex',
        amount: 2,
        isBuff: true,
        label: 'Destrezza',
        chanceDice: 0,
        sourceName: moveName,
      });
      modeApplied = true;
    } else if (mode === 'perish') {
      const rec = ensureRecord(nextCloseout, other);
      if (rec.perishAt === undefined) rec.perishAt = round + 3;
      modeApplied = true;
    } else if (mode === 'foresight') {
      const rec = ensureRecord(nextCloseout, other);
      rec.identifiedBy = { ...(rec.identifiedBy ?? {}), [id]: true };
      modeApplied = true;
    } else if (mode === 'endure') {
      ensureRecord(nextCloseout, id).endure = { round, consumedTurn: null };
      modeApplied = true;
    } else if (mode === 'present' && (card?.hpCurrent ?? 0) > 0) {
      const roll = rollCloseoutDie(1, moveName, opts.roller);
      if (!roll) {
        pendingDecisions.push({ type: 'dieRoll', pool: 1, label: moveName, context: 'present' });
      } else {
        rolls.push({ context: 'present', label: moveName, roll });
        if ((roll.faces[0] ?? 0) >= 4) {
          fieldHeals.push({ participantKey: target.key, pokemonId: other, amount: 2, reason: moveName });
        } else {
          hpChanges.push({ pokemonId: other, participantKey: target.key, delta: -2, reason: moveName, lethalAllowed: true });
        }
      }
      modeApplied = true;
    } else if (mode === 'lifeDew') {
      const rec = ensureRecord(nextCloseout, id);
      if ((rec.lifeDewUntil ?? 0) < round) {
        if (spendFieldWill()) {
          rec.lifeDewUntil = round + 3;
          for (const ally of Object.values(state.participants ?? {})) {
            if (ally.team === source.team && ally.active && ally.pokemonId) {
              const allyRec = ensureRecord(nextCloseout, ally.pokemonId);
              if (allyRec.lifeDew === undefined) allyRec.lifeDew = round + 3;
            }
          }
          modeApplied = true;
        }
      }
    } else if (mode === 'pollen' && source.team === target.team) {
      if (spendFieldWill()) {
        fieldHeals.push({ participantKey: target.key, pokemonId: other, amount: 2, reason: moveName });
        modeApplied = true;
      }
    } else if (mode === 'nightmare') {
      ensureRecord(nextCloseout, other).nightmare = true;
      modeApplied = true;
    } else if (mode === 'powder') {
      ensureRecord(nextCloseout, other).powder = true;
      modeApplied = true;
    } else if (mode === 'rage') {
      ensureRecord(nextCloseout, id).rageRound = round;
      modeApplied = true;
    } else if (mode === 'grudge') {
      willUpdates.push({ participantKey: target.key, pokemonId: other, willAfter: 0, clearWillState: true });
      delete nextWill[target.key];
      ensureRecord(nextCloseout, other).grudgeDifficulty = 1;
      const sac = planCloseoutSacrifice(source, user?.hpCurrent ?? 0);
      if (sac) hpChanges.push(sac);
      modeApplied = true;
    } else if (mode === 'curse') {
      if (!splitTypes(user?.types).includes('ghost')) {
        error = {
          code: 'ghost_required',
          message: 'Questa versione di Maledizione richiede il tipo Spettro.',
        };
      } else {
        const pool = Math.floor(Math.max(0, user?.hpCurrent ?? 0) / 2);
        if (pool > 0) {
          const roll = rollCloseoutDie(pool, moveName, opts.roller);
          if (!roll) {
            pendingDecisions.push({ type: 'dieRoll', pool, label: moveName, context: 'curse' });
          } else {
            rolls.push({ context: 'curse', label: moveName, roll });
            if (roll.successes > 0) {
              hpChanges.push({
                pokemonId: id,
                participantKey: source.key,
                delta: -roll.successes,
                reason: moveName,
                lethalAllowed: false,
              });
            }
          }
        }
        ensureRecord(nextCloseout, other).curse = true;
        modeApplied = true;
      }
    } else if (mode === 'conversion2') {
      const last = nextCloseout[String(id)]?.lastIncomingType ?? '';
      const candidates = Object.entries(TYPE_CHART)
        .filter(([, entry]) => entry.resist.includes(last))
        .map(([k]) => k);
      if (candidates.length === 0) {
        error = {
          code: 'conversion2_unavailable',
          message: 'Conversione2 richiede una mossa subita con un tipo resistibile.',
        };
      } else {
        const chosen =
          opts.selectedConversion2Type && candidates.includes(opts.selectedConversion2Type)
            ? opts.selectedConversion2Type
            : null;
        if (!chosen) {
          pendingDecisions.push({
            type: 'conversion2Type',
            sourcePokemonId: id,
            incomingType: last,
            candidates,
          });
        } else {
          const old = splitTypes(user?.types);
          const replaced = old.length > 0 ? [chosen, ...old.slice(1)] : [chosen];
          const unique = [...new Set(replaced)];
          nextMoveTypeChanges[id] = { replace: unique.join('/'), allowTypeless: false };
          modeApplied = true;
        }
      }
    } else if (mode === 'electrify') {
      ensureRecord(nextCloseout, other).electrify = true;
      modeApplied = true;
    } else if (mode === 'lockOn') {
      ensureRecord(nextCloseout, id).lockOn = true;
      modeApplied = true;
    } else if (mode === 'mindReader') {
      const rec = ensureRecord(nextCloseout, id);
      rec.mindReader = { ...(rec.mindReader ?? {}), [other]: true };
      modeApplied = true;
    } else if (mode === 'laserFocus') {
      ensureRecord(nextCloseout, id).laserFocus = true;
      modeApplied = true;
    } else if (mode === 'glaive') {
      ensureRecord(nextCloseout, id).glaive = true;
      modeApplied = true;
    } else if (mode === 'destiny') {
      ensureRecord(nextCloseout, id).destiny = round;
      modeApplied = true;
    } else if (mode === 'miracleEye') {
      ensureRecord(nextCloseout, id).miracleEye = true;
      modeApplied = true;
    } else if (mode === 'clearEvade') {
      const rec = ensureRecord(nextCloseout, other);
      delete rec.extraDodges;
      delete rec.minimized;
      modeApplied = true;
    } else if (mode === 'uproar') {
      nextCloseoutField.uproar = round;
      for (const member of Object.values(state.participants ?? {})) {
        if (member.active && member.pokemonId) {
          cureRequests.push({ participantKey: member.key, pokemonId: member.pokemonId, status: 'sleep' });
        }
      }
      modeApplied = true;
    } else if (mode === 'jealousy') {
      if ((card?.battleRaisedAttributes ?? 0) > 0) {
        statusInflictions.push({
          targetKey: target.key,
          sourceKey: source.key,
          condition: 'burn',
          label: BATTLE_CONDITIONS.burn.label,
          origin: moveName,
        });
      }
      modeApplied = true;
    } else if (mode === 'venomDrench') {
      ensureRecord(nextCloseout, other).venomDrench = { round, source: source.key, rules };
      venomDrenchCheck = { targetKey: target.key, pokemonId: other, round };
      modeApplied = true;
    } else if (mode === 'randomBoost' || mode === 'minimumStat') {
      if (mode === 'randomBoost') {
        const candidates = Object.keys(RANDOM_BOOST_LABELS);
        const chosen =
          opts.selectedRandomStat && candidates.includes(opts.selectedRandomStat)
            ? opts.selectedRandomStat
            : null;
        if (!chosen) {
          pendingDecisions.push({ type: 'randomBoostStat', sourcePokemonId: id, candidates });
        } else {
          const rec = ensureRecord(nextCloseout, id);
          const prior = rec.randomBoost;
          if (prior && nextStatEffects[source.key]?.[prior]?.up?.source === moveName) {
            const copy = { ...nextStatEffects[source.key][prior] };
            delete copy.up;
            nextStatEffects[source.key][prior] = copy;
          }
          rec.randomBoost = chosen;
          statChanges.push({
            sourceKey: source.key,
            targetKey: source.key,
            stat: chosen,
            amount: 1,
            isBuff: true,
            label: RANDOM_BOOST_LABELS[chosen],
            chanceDice: 0,
            sourceName: moveName,
          });
          modeApplied = true;
        }
      } else {
        const labels: Record<string, string> = {
          ...RANDOM_BOOST_LABELS,
          ...MINIMUM_EXTRA_LABELS,
        };
        delete labels.accuracyDice;
        delete labels.evasion;
        const merged: Record<string, number> = {
          ...(opts.liveUser?.stats ?? user?.stats ?? {}),
          ...(opts.liveUser?.derived ?? user?.derived ?? {}),
          ...(opts.liveUser?.socialStats ?? user?.socialStats ?? {}),
        };
        const entries = Object.keys(labels)
          .filter((k) => Object.hasOwn(merged, k))
          .map((k) => [k, Number(merged[k])] as const);
        if (entries.length > 0 && Math.max(...entries.map(([, v]) => v)) < 6) {
          entries.sort((a, b) => a[1] - b[1]);
          const [stat] = entries[0];
          statChanges.push({
            sourceKey: source.key,
            targetKey: source.key,
            stat,
            amount: 2,
            isBuff: true,
            label: labels[stat],
            chanceDice: 0,
            sourceName: moveName,
          });
          modeApplied = true;
        }
      }
    } else if (mode === 'transform') {
      imposterRequested = { sourceKey: source.key, targetKey: target.key };
      modeApplied = true;
    } else if (mode === 'grounded') {
      ensureRecord(nextCloseout, other).grounded = true;
      modeApplied = true;
    } else if (mode === 'airborne') {
      ensureRecord(nextCloseout, other).airborne = true;
      modeApplied = true;
    } else if (mode === 'noDodge') {
      ensureRecord(nextCloseout, other).noDodge = true;
      modeApplied = true;
    } else if (mode === 'airborneNoDodge') {
      const rec = ensureRecord(nextCloseout, other);
      if ((rec.airborneUntil ?? 0) < round) rec.airborneUntil = round + 1;
      modeApplied = true;
    } else if (mode === 'fireWeakness') {
      ensureRecord(nextCloseout, other).fireWeakness = true;
      statChanges.push({
        sourceKey: source.key,
        targetKey: target.key,
        stat: 'dex',
        amount: -1,
        isBuff: false,
        label: 'Destrezza',
        chanceDice: 0,
        sourceName: moveName,
      });
      modeApplied = true;
    } else if (mode === 'growth') {
      const rawWeather = opts.weatherOverride ?? state.weather ?? '';
      const wSlug = statusSlug(fieldWeatherSlug(rawWeather));
      const amount = wSlug === 'sole-cocente' || wSlug === 'desertico' ? 2 : 1;
      for (const [stat, label] of [
        ['str', 'Forza'],
        ['spe', 'Speciale'],
      ] as const) {
        statChanges.push({
          sourceKey: source.key,
          targetKey: source.key,
          stat,
          amount,
          isBuff: true,
          label,
          chanceDice: 0,
          sourceName: moveName,
        });
      }
      modeApplied = true;
    } else if (mode === 'statPenalty' || (mode === 'strengthKo' && (card?.hpCurrent ?? 0) <= 0)) {
      const penalty = mode === 'statPenalty';
      statChanges.push({
        sourceKey: source.key,
        targetKey: penalty ? target.key : source.key,
        stat: penalty ? 'accuracySuccesses' : 'str',
        amount: penalty ? -5 : 2,
        isBuff: !penalty,
        label: penalty ? 'Precisione' : 'Forza',
        chanceDice: 0,
        sourceName: moveName,
      });
      modeApplied = true;
    } else if (mode === 'clearBurn') {
      for (const burn of ['burn', 'majorBurn', 'severeBurn'] as const) {
        cureRequests.push({ participantKey: target.key, pokemonId: other, status: burn });
      }
      modeApplied = true;
    } else if (mode === 'chargeElectric') {
      ensureRecord(nextCloseout, id).electricCharge = true;
      modeApplied = true;
    } else if (mode === 'normalElectric') {
      ensureRecord(nextCloseout, id).normalElectric = true;
      modeApplied = true;
    } else if (mode === 'halfHpPower' || mode === 'halfHpAll') {
      const baseHp = mode === 'halfHpAll' ? (user?.hpMax ?? 0) : (user?.hpCurrent ?? 0);
      const pool = Math.floor(Math.max(0, baseHp) / 2);
      if (pool > 0) {
        const roll = rollCloseoutDie(pool, moveName, opts.roller);
        if (!roll) {
          pendingDecisions.push({ type: 'dieRoll', pool, label: moveName, context: mode });
        } else {
          rolls.push({ context: mode, label: moveName, roll });
          if (roll.successes > 0) {
            hpChanges.push({
              pokemonId: id,
              participantKey: source.key,
              delta: -roll.successes,
              reason: moveName,
              lethalAllowed: false,
            });
          }
        }
      }
      const changes: ReadonlyArray<readonly [string, string]> =
        mode === 'halfHpPower'
          ? [['str', 'Forza']]
          : [
              ['str', 'Forza'],
              ['dex', 'Destrezza'],
              ['spe', 'Speciale'],
              ['defense', 'Difesa'],
              ['specialDefense', 'Difesa speciale'],
            ];
      for (const [stat, label] of changes) {
        statChanges.push({
          sourceKey: source.key,
          targetKey: source.key,
          stat,
          amount: mode === 'halfHpPower' ? 3 : 1,
          isBuff: true,
          label,
          chanceDice: 0,
          sourceName: moveName,
        });
      }
      modeApplied = true;
    } else if (mode === 'transferConditions') {
      const present = splitStatuses(user?.statusCondition);
      for (const status of V6_AILMENTS) {
        if (!present.includes(status)) continue;
        const spec = BATTLE_CONDITIONS[status];
        const label = spec ? spec.label : status;
        statusTransfers.push({
          sourceKey: source.key,
          targetKey: target.key,
          status,
          label,
        });
        if (opts.transferConditionResults?.[status]) {
          cureRequests.push({ participantKey: source.key, pokemonId: id, status });
        }
      }
      modeApplied = true;
    }
  }

  return {
    applied: scenePlan.applied || modeApplied,
    mode,
    error,
    notes,
    nextCloseout,
    nextCloseoutField,
    nextAbilityOverrides: scenePlan.nextAbilityOverrides,
    nextMoveTypeChanges,
    nextStatEffects,
    nextWill,
    hpChanges,
    fieldHeals,
    willUpdates,
    statChanges,
    cureRequests,
    statusInflictions,
    statusTransfers,
    rolls,
    imposterRequested,
    venomDrenchCheck,
    syncGasRequired: scenePlan.syncGasRequired,
    pendingDecisions,
  };
}

/** Pure port of pokelar_battle_closeout_dice (lines 395-423). */
export function computeCloseoutDice(opts: {
  state: CloseoutApplyState;
  source: CloseoutApplyParticipant;
  rules: ProtectionMoveRules;
  move: {
    type?: string | null;
    closeoutSynchronized?: boolean;
    closeoutElectricCharge?: boolean;
  };
  card?: Pick<CloseoutApplyCard, 'loyalty'> | null;
}): number {
  const { state, source, rules, move, card } = opts;
  return closeoutDiceBonus({
    round: state.round, closeout: state.closeout, closeoutFaints: state.closeoutFaints,
    terrainType: closeoutTerrainType(state),
  }, source, rules, move, card ?? {});
}

/** Share the pool and counter rules with the rest of the Worker. */
export function computeCloseoutPool(opts: {
  state: CloseoutApplyState;
  rules: ProtectionMoveRules;
  user: Pick<CloseoutApplyCard, 'dbId' | 'hpCurrent'>;
  target: Pick<CloseoutApplyCard, 'dbId' | 'hpCurrent' | 'hpMax'>;
}): number | null {
  const { state, rules, user, target } = opts;
  return closeoutPool({closeout: state.closeout}, rules, user, target);
}
