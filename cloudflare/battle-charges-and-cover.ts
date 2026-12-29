import {
  countBattlePendingActions,
  countBattleResolution,
  type RouteCountState,
  type RouteEvent,
  type RoutePendingAction,
} from './battle-routes-helpers.ts';
import { actionLimitForKey } from './battle-automation-planner.ts';

/**
 * Pure TypeScript port of charge accounting, command/cover/medicine charges,
 * integral environmental cover and accuracy minimum from
 * public/api/battle_routes.php:
 * - pokelar_battle_add_charges (lines 74-82)
 * - pokelar_battle_charged (lines 83-89)
 * - pokelar_battle_assert_charges (lines 126-131)
 * - pokelar_battle_command_charges (lines 134-140)
 * - pokelar_battle_cover_charges (lines 142-146)
 * - pokelar_battle_request_cover (lines 147-161)
 * - pokelar_battle_invalidate_integral_cover (lines 162-178)
 * - pokelar_battle_medicine_charges (lines 179-192)
 * - pokelar_battle_accuracy_minimum (lines 204-212)
 *
 * Reuses countBattleResolution & countBattlePendingActions (battle-routes-helpers.ts)
 * and actionLimitForKey (battle-automation-planner.ts).
 *
 * Zero D1/R2/network/filesystem/implicit RNG/clock access. Never mutates inputs.
 */

export type ActionCharge = { key: string; cost: number };

export type CoverParticipant = {
  key: string;
  team?: string;
  active?: boolean;
  pokemonId?: number | null;
  trainerId?: number | null;
  inArena?: boolean;
  coverLocated?: string | null;
  coverRef?: string | null;
  coverTurnDeferred?: boolean;
  pendingArena?: unknown;
};

export type ChargesAndCoverState = {
  round?: number;
  activeKey?: string | null;
  official?: boolean;
  turnSequence?: number;
  participants?: Readonly<Record<string, CoverParticipant>>;
  pending?: Readonly<Record<string, Record<string, unknown>>>;
  moduleRules?: Readonly<Record<string, string>>;
  switcherBudgets?: { round?: number; groups?: Readonly<Record<string, string>> } | null;
};

export type ChargeError = {
  code:
    | 'invalid_charges'
    | 'actions_exhausted'
    | 'trainer_unavailable'
    | 'wait_trainer_turn'
    | 'cover_not_allowed'
    | 'trainer_fainted'
    | 'cover_required'
    | 'cover_pending'
    | 'invalid_cover_ref'
    | 'cover_unavailable'
    | 'incompatible_recipient'
    | 'wait_pokemon_turn';
  message: string;
};

export type ChargeResult =
  | { ok: true; charges: ActionCharge[] }
  | { ok: false; error: ChargeError };

export type RequestCoverResult =
  | {
      ok: true;
      nextPending: Record<string, Record<string, unknown>>;
      event: {
        kind: 'submit';
        label: string;
        trainerId: number;
        key: string;
        public: false;
      };
    }
  | { ok: false; error: ChargeError };

export type InvalidateCoverResult =
  | {
      ok: true;
      affected: number;
      nextParticipants: Record<string, CoverParticipant>;
    }
  | { ok: false; error: ChargeError };

function chargesListToMap(raw: unknown): Record<string, number> | undefined {
  if (!raw) return undefined;
  if (Array.isArray(raw)) {
    const map: Record<string, number> = {};
    for (const item of raw) {
      if (item && typeof item === 'object') {
        const c = item as { key?: unknown; cost?: unknown };
        if (typeof c.key === 'string' && typeof c.cost === 'number' && c.cost > 0) {
          map[c.key] = (map[c.key] ?? 0) + c.cost;
        }
      }
    }
    return map;
  }
  if (typeof raw === 'object') {
    const map: Record<string, number> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof v === 'number' && v > 0) map[k] = v;
    }
    return map;
  }
  return undefined;
}

function toRouteEvent(event: Record<string, unknown>): RouteEvent {
  const actionCharges = chargesListToMap(event.actionCharges);
  return {
    kind: typeof event.kind === 'string' ? event.kind : undefined,
    decision: typeof event.decision === 'string' ? event.decision : undefined,
    key: typeof event.key === 'string' ? event.key : undefined,
    actionKey: typeof event.actionKey === 'string' ? event.actionKey : undefined,
    countsAction: Boolean(event.countsAction),
    actionCost: typeof event.actionCost === 'number' ? event.actionCost : undefined,
    ...(actionCharges ? { actionCharges } : {}),
  };
}

function toRouteCountState(state: ChargesAndCoverState): RouteCountState {
  const pending: Record<string, RoutePendingAction> = {};
  for (const [id, raw] of Object.entries(state.pending ?? {})) {
    const actionCharges = chargesListToMap(raw.actionCharges);
    pending[id] = {
      key: typeof raw.key === 'string' ? raw.key : '',
      kind: typeof raw.kind === 'string' ? raw.kind : '',
      counted: Boolean(raw.counted),
      freeDance: Boolean(raw.freeDance),
      roll: raw.roll,
      module: typeof raw.module === 'string' ? raw.module : undefined,
      actionKey: typeof raw.actionKey === 'string' ? raw.actionKey : undefined,
      ...(actionCharges ? { actionCharges } : {}),
    };
  }
  return {
    round: state.round,
    pending,
    moduleRules: state.moduleRules,
    switcherBudgets: state.switcherBudgets,
  };
}

/** Pure port of pokelar_battle_add_charges (battle_routes.php:74-82). */
export function addCharges(
  counts: Readonly<Record<string, number>>,
  charges: readonly unknown[],
): { ok: true; nextCounts: Record<string, number> } | { ok: false; error: ChargeError } {
  if (!Array.isArray(charges)) {
    return { ok: false, error: { code: 'invalid_charges', message: 'Costi azione non validi.' } };
  }
  const nextCounts: Record<string, number> = { ...counts };
  for (const raw of charges) {
    if (!raw || typeof raw !== 'object') {
      return { ok: false, error: { code: 'invalid_charges', message: 'Costo azione non valido.' } };
    }
    const charge = raw as { key?: unknown; cost?: unknown };
    if (
      typeof charge.key !== 'string' ||
      charge.key === '' ||
      typeof charge.cost !== 'number' ||
      !Number.isInteger(charge.cost) ||
      charge.cost < 1 ||
      charge.cost > 5
    ) {
      return { ok: false, error: { code: 'invalid_charges', message: 'Costo azione non valido.' } };
    }
    nextCounts[charge.key] = (nextCounts[charge.key] ?? 0) + charge.cost;
  }
  return { ok: true, nextCounts };
}

/** Pure port of pokelar_battle_charged (battle_routes.php:83-89). */
export function isEntryCharged(
  entry: {
    actionCharges?: readonly ActionCharge[];
    actionKey?: string | null;
    key?: string | null;
  },
  key: string,
): boolean {
  if (Object.hasOwn(entry, 'actionCharges') && Array.isArray(entry.actionCharges)) {
    return entry.actionCharges.some((charge) => charge.key === key && charge.cost > 0);
  }
  return (entry.actionKey ?? entry.key ?? '') === key;
}

function resolveRoundCounts(
  state: ChargesAndCoverState,
  roundEvents: readonly Record<string, unknown>[],
  additionalCharges: readonly ActionCharge[] = [],
): Record<string, number> {
  let resolved: Record<string, number> = {};
  for (const event of roundEvents) {
    resolved = countBattleResolution(resolved, toRouteEvent(event));
  }
  return countBattlePendingActions({
    state: toRouteCountState(state),
    counts: resolved,
    additionalCharges: chargesListToMap(additionalCharges),
  });
}

/** Pure port of pokelar_battle_accuracy_minimum (battle_routes.php:204-212). */
export function computeAccuracyMinimum(
  state: ChargesAndCoverState,
  roundEvents: readonly Record<string, unknown>[],
  key: string,
): number {
  const counts = resolveRoundCounts(state, roundEvents);
  return (counts[key] ?? 0) + 1;
}

/** Pure port of pokelar_battle_assert_charges (battle_routes.php:126-131). */
export function assertCharges(
  state: ChargesAndCoverState,
  roundEvents: readonly Record<string, unknown>[],
  charges: readonly ActionCharge[],
): { ok: true; counts: Record<string, number> } | { ok: false; error: ChargeError } {
  const validated = addCharges({}, charges);
  if (!validated.ok) return validated;
  const counts = resolveRoundCounts(state, roundEvents, charges);
  for (const charge of charges) {
    if ((counts[charge.key] ?? 0) > actionLimitForKey(state as never, charge.key)) {
      return {
        ok: false,
        error: { code: 'actions_exhausted', message: 'Azioni del round esaurite.' },
      };
    }
  }
  return { ok: true, counts };
}

/** Pure port of pokelar_battle_command_charges (battle_routes.php:134-140). */
export function planCommandCharges(
  state: Pick<ChargesAndCoverState, 'activeKey'>,
  trainer: CoverParticipant | null | undefined,
): ChargeResult {
  if (!trainer?.active || trainer.pokemonId || !trainer.trainerId) {
    return {
      ok: false,
      error: { code: 'trainer_unavailable', message: 'Allenatore non disponibile.' },
    };
  }
  if (!trainer.inArena) {
    return { ok: true, charges: [] };
  }
  if ((state.activeKey ?? null) !== trainer.key) {
    return {
      ok: false,
      error: { code: 'wait_trainer_turn', message: 'Attendi il turno dell’Allenatore.' },
    };
  }
  return { ok: true, charges: [{ key: trainer.key, cost: 1 }] };
}

/** Pure port of pokelar_battle_cover_charges (battle_routes.php:142-146). */
export function planCoverCharges(
  state: Pick<ChargesAndCoverState, 'activeKey' | 'official'>,
  trainer: CoverParticipant | null | undefined,
): ChargeResult {
  if (!trainer?.inArena || trainer.coverTurnDeferred || state.official) {
    return {
      ok: false,
      error: {
        code: 'cover_not_allowed',
        message: 'La copertura si cerca o raggiunge nel turno in mischia.',
      },
    };
  }
  return planCommandCharges(state, trainer);
}

/** Pure port of pokelar_battle_request_cover (battle_routes.php:147-161). */
export function planRequestCover(opts: {
  state: ChargesAndCoverState;
  roundEvents: readonly Record<string, unknown>[];
  trainer: CoverParticipant;
  trainerHpCurrent: number | null | undefined;
  kind: 'search_cover' | 'reach_cover';
  requestId: string;
}): RequestCoverResult {
  const { state, roundEvents, trainer, trainerHpCurrent, kind, requestId } = opts;
  const chargeRes = planCoverCharges(state, trainer);
  if (!chargeRes.ok) return chargeRes;

  if (trainerHpCurrent === null || trainerHpCurrent === undefined || trainerHpCurrent <= 0) {
    return { ok: false, error: { code: 'trainer_fainted', message: 'Allenatore svenuto.' } };
  }

  const ref = kind === 'reach_cover' ? (trainer.coverLocated ?? null) : null;
  if (kind === 'reach_cover' && (typeof ref !== 'string' || ref === '')) {
    return {
      ok: false,
      error: { code: 'cover_required', message: 'Individua prima un riparo valido.' },
    };
  }

  for (const p of Object.values(state.pending ?? {})) {
    const pKey = p.key;
    const pKind = p.kind ?? '';
    if (pKey === trainer.key && (pKind === 'search_cover' || pKind === 'reach_cover')) {
      return {
        ok: false,
        error: { code: 'cover_pending', message: 'Risolvi prima la richiesta di copertura.' },
      };
    }
  }

  const budget = assertCharges(state, roundEvents, chargeRes.charges);
  if (!budget.ok) return budget;

  const label = kind === 'search_cover' ? 'Cerca copertura' : 'Raggiungi copertura';
  const nextPending: Record<string, Record<string, unknown>> = {};
  for (const [k, v] of Object.entries(state.pending ?? {})) {
    nextPending[k] = { ...v };
  }
  nextPending[requestId] = {
    id: requestId,
    key: trainer.key,
    trainerId: trainer.trainerId,
    kind,
    label,
    note: '',
    targets: [],
    actionKey: trainer.key,
    actionCharges: chargeRes.charges,
    coverCandidate: ref,
    coverOpportunity: state.turnSequence ?? 0,
  };

  return {
    ok: true,
    nextPending,
    event: {
      kind: 'submit',
      label,
      trainerId: trainer.trainerId ?? 0,
      key: trainer.key,
      public: false,
    },
  };
}

/** Pure port of pokelar_battle_invalidate_integral_cover (battle_routes.php:162-178). */
export function planInvalidateIntegralCover(
  state: Pick<ChargesAndCoverState, 'participants'>,
  ref: string,
): InvalidateCoverResult {
  if (ref === '') {
    return {
      ok: false,
      error: { code: 'invalid_cover_ref', message: 'Riparo non valido.' },
    };
  }
  let affected = 0;
  const nextParticipants: Record<string, CoverParticipant> = {};
  for (const [k, raw] of Object.entries(state.participants ?? {})) {
    const p: CoverParticipant = { ...raw };
    if (!p.pokemonId) {
      if ((p.coverLocated ?? null) === ref) {
        delete p.coverLocated;
        affected += 1;
      }
      if ((p.coverRef ?? null) === ref) {
        delete p.coverRef;
        delete p.coverLocated;
        delete p.pendingArena;
        p.inArena = true;
        p.coverTurnDeferred = true;
        affected += 1;
      }
    }
    nextParticipants[k] = p;
  }
  if (affected === 0) {
    return {
      ok: false,
      error: { code: 'cover_unavailable', message: 'Riparo non più disponibile.' },
    };
  }
  return { ok: true, affected, nextParticipants };
}

/** Pure port of pokelar_battle_medicine_charges (battle_routes.php:179-192). */
export function planMedicineCharges(
  state: Pick<ChargesAndCoverState, 'activeKey'>,
  trainer: CoverParticipant | null | undefined,
  recipient: CoverParticipant | null | undefined,
): ChargeResult {
  if (
    !trainer?.active ||
    trainer.pokemonId ||
    !trainer.trainerId ||
    !recipient?.active ||
    !recipient.pokemonId ||
    trainer.team !== recipient.team
  ) {
    return {
      ok: false,
      error: { code: 'incompatible_recipient', message: 'Pokémon da curare non compatibile.' },
    };
  }
  const charges: ActionCharge[] = [{ key: trainer.key, cost: 1 }];
  if (trainer.inArena) {
    if ((state.activeKey ?? null) !== trainer.key) {
      return {
        ok: false,
        error: { code: 'wait_trainer_turn', message: 'Attendi il turno dell’Allenatore.' },
      };
    }
  } else {
    if ((state.activeKey ?? null) !== recipient.key || recipient.trainerId !== trainer.trainerId) {
      return {
        ok: false,
        error: {
          code: 'wait_pokemon_turn',
          message: 'Attendi il turno del tuo Pokémon da curare.',
        },
      };
    }
    charges.push({ key: recipient.key, cost: 1 });
  }
  return { ok: true, charges };
}
