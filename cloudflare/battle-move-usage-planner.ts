import { statusSlug } from './battle-rules.ts';
import {
  battleCloseoutMode,
  battleMechanics,
  type ProtectionMoveRules,
} from './battle-protection.ts';
import { fieldWeatherSlug } from './battle-field-profiles.ts';
import { rechargeDue, type TimingState } from './battle-move-timing.ts';
import { actionLimitForKey } from './battle-automation-planner.ts';
import {
  computeAccuracyMinimum,
  isEntryCharged,
  type ChargesAndCoverState,
} from './battle-charges-and-cover.ts';

/**
 * Pure TypeScript port of:
 * - pokelar_battle_check_move_usage (public/api/battle_routes.php:214-291)
 * - pokelar_battle_technician_dice (public/api/battle_routes.php:2031-2042)
 *
 * Reuses rechargeDue (battle-move-timing.ts), battleCloseoutMode &
 * battleMechanics (battle-protection.ts), fieldWeatherSlug
 * (battle-field-profiles.ts), actionLimitForKey (battle-automation-planner.ts),
 * and isEntryCharged & computeAccuracyMinimum (battle-charges-and-cover.ts).
 *
 * Zero D1/R2/network/filesystem/implicit RNG/clock access. Never mutates inputs.
 */

export type MoveUsageAbility = string | {
  slug?: string;
  catalogName?: string;
  name?: string;
  nameEn?: string;
  isActive?: boolean;
};

export type MoveUsagePokemon = {
  dbId?: number | null;
  abilities?: readonly MoveUsageAbility[];
};

export type MoveUsageMove = {
  id?: number | string | null;
  category?: string | null;
  power?: string | number | null;
};

export type MoveUsageRules = ProtectionMoveRules & {
  slug?: string;
  properties_text?: string | null;
  power?: string | number | null;
};

export type MoveUsageCloseout = {
  fury?: string | null;
  furyEnded?: Readonly<Record<string, number>>;
  furyAttempts?: number;
  extraDodges?: boolean;
};

export type MoveUsageState = ChargesAndCoverState & {
  round: number;
  weather?: string | null;
  rechargeDebts?: TimingState['rechargeDebts'];
  closeout?: Readonly<Record<string, MoveUsageCloseout>>;
  combatEffects?: Readonly<Record<string, {
    gorillaMove?: number | string | null;
    charge?: { moveId?: number | string | null } | null;
  }>>;
};

export type MoveUsageError = {
  code:
    | 'recharge_required'
    | 'fury_ended'
    | 'pending_action'
    | 'already_reacted'
    | 'evade_exhausted'
    | 'move_already_used'
    | 'already_acted'
    | 'actions_exhausted';
  message: string;
};

export type MoveUsageResult =
  | { ok: true; maxRepeats: number; successive: boolean; evadeLimit: number }
  | { ok: false; error: MoveUsageError };

const PENDING_BLOCKED_KINDS = new Set([
  'item',
  'capture',
  'move',
  'evade',
  'clash',
  'specialClash',
  'react',
  'grapple',
  'flee',
  'stabilize-an-ally',
  'cover-an-ally',
  'help-another',
]);

const ACTION_KINDS_FOR_TURN = new Set([
  'item',
  'capture',
  'move',
  'recharge',
  'grapple',
  'flee',
  'stabilize-an-ally',
]);

const NON_REACTION_TURN_KINDS = new Set([
  'item',
  'capture',
  'move',
  'grapple',
  'flee',
  'stabilize-an-ally',
]);

function hasActiveAbility(pokemon: MoveUsagePokemon | null | undefined, ...slugs: string[]): boolean {
  const wanted = new Set(slugs.map((s) => statusSlug(s)));
  for (const ab of pokemon?.abilities ?? []) {
    if (typeof ab === 'string') {
      if (wanted.has(statusSlug(ab))) return true;
      continue;
    }
    if (ab.isActive === false) continue;
    for (const raw of [ab.slug, ab.catalogName, ab.name, ab.nameEn]) {
      if (raw && wanted.has(statusSlug(raw))) return true;
    }
  }
  return false;
}

function sameTargets(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((v, i) => v === b[i]);
}

/** Pure port of pokelar_battle_check_move_usage (battle_routes.php:214-291). */
export function planCheckMoveUsage(opts: {
  state: MoveUsageState;
  roundEvents: readonly Record<string, unknown>[];
  key: string;
  kind: string;
  move?: MoveUsageMove | null;
  rules?: MoveUsageRules | null;
  pokemon?: MoveUsagePokemon | null;
  reactionTo?: string | null;
  targets?: readonly string[];
}): MoveUsageResult {
  const { state, roundEvents, key, kind, move, pokemon } = opts;
  const reactionTo = opts.reactionTo ?? null;
  const targets = opts.targets ?? [];
  const rules: MoveUsageRules = opts.rules ?? {};
  const turn = Math.trunc(state.turnSequence ?? 0);
  const participant = state.participants?.[key];
  const pokeId = participant?.pokemonId ?? 0;

  if (kind === 'item' && pokeId > 0 && rechargeDue(state.rechargeDebts, pokeId, state.round) > 0) {
    return {
      ok: false,
      error: {
        code: 'recharge_required',
        message: 'Completa prima le azioni obbligatorie di ricarica.',
      },
    };
  }

  const furious = battleMechanics(rules, 'furiousChain').length > 0;
  const fury = state.closeout?.[String(pokeId)] ?? {};
  const slug = rules.slug ?? '';
  const isClash = kind === 'clash' || kind === 'specialClash';
  const furyClash = furious && isClash && (fury.fury ?? null) === (slug || null);
  if (
    furious &&
    ((slug && fury.furyEnded?.[slug] === state.round) || (fury.furyAttempts ?? 0) >= 3)
  ) {
    return {
      ok: false,
      error: {
        code: 'fury_ended',
        message: 'La sequenza di Furia di questa mossa è terminata.',
      },
    };
  }

  const properties = statusSlug(String(rules.properties_text ?? ''));
  const diceMode = battleCloseoutMode(rules, 'closeoutDice');
  const hitMode = battleCloseoutMode(rules, 'closeoutHit');
  let maxRepeats = 1;
  if (properties.includes('azione-doppia')) maxRepeats = 2;
  else if (properties.includes('azione-tripla') || furious) maxRepeats = 3;
  else if (diceMode === 'echo' || hitMode === 'sleepTalk') maxRepeats = 5;
  else if (/azioni-successive|successive-actions/.test(properties)) maxRepeats = 5;

  const moveId = move?.id ?? null;
  const gorillaMove = state.combatEffects?.[key]?.gorillaMove ?? null;
  if (!furious && moveId !== null && gorillaMove === moveId) {
    maxRepeats = 5;
  }

  const chargeMoveId = state.combatEffects?.[key]?.charge?.moveId ?? null;
  const continuingCharge =
    chargeMoveId !== null &&
    chargeMoveId === moveId &&
    (kind === 'move' || kind === 'clash' || kind === 'specialClash');
  const independentRepeats = diceMode === 'echo' || furious;
  const successive = kind === 'move' && reactionTo === null && maxRepeats > 1;

  for (const rawEntry of Object.values(state.pending ?? {})) {
    const entry = rawEntry as {
      actionCharges?: readonly { key: string; cost: number }[];
      actionKey?: string;
      key?: string;
      kind?: string;
      reactionTo?: string | null;
    };
    if (!isEntryCharged(entry, key) || !PENDING_BLOCKED_KINDS.has(entry.kind ?? '')) continue;
    if (reactionTo !== null && !entry.reactionTo) continue;
    return {
      ok: false,
      error: {
        code: 'pending_action',
        message: 'Attendi la risoluzione dell’azione già in coda.',
      },
    };
  }

  let evadeLimit = 1;
  if (kind === 'evade' && pokeId > 0) {
    const dbId = pokemon?.dbId ?? pokeId;
    if (state.closeout?.[String(dbId)]?.extraDodges) {
      evadeLimit = 5;
    }
    const weather = statusSlug(fieldWeatherSlug(state.weather ?? ''));
    if (
      (weather === 'tempesta-di-sabbia' && hasActiveAbility(pokemon, 'sand-veil', 'sabbiavelo')) ||
      ((weather === 'neve' || weather === 'bufera' || weather === 'grandine') &&
        hasActiveAbility(pokemon, 'snow-cloak', 'mantelneve'))
    ) {
      evadeLimit = 5;
    }
  }

  let latestMove: Record<string, unknown> | null = null;
  let usedMove = 0;
  let usedEvades = 0;

  for (const event of roundEvents) {
    if (
      !isEntryCharged(
        event as {
          actionCharges?: readonly { key: string; cost: number }[];
          actionKey?: string;
          key?: string;
        },
        key,
      )
    ) {
      continue;
    }
    if (!event.countsAction || (event.decision ?? '') === 'cancel') continue;

    const actionKind = String(event.actionKind ?? '');
    const actionTurn = event.actionTurn ?? null;
    const actionReaction = Boolean(event.actionReaction);

    if (ACTION_KINDS_FOR_TURN.has(actionKind) && !actionReaction) {
      latestMove = event;
    }
    if (reactionTo !== null && actionTurn === turn && actionReaction) {
      return {
        ok: false,
        error: {
          code: 'already_reacted',
          message: 'Il Pokémon ha già reagito in questo turno.',
        },
      };
    }
    if (kind === 'evade' && actionKind === 'evade') {
      usedEvades += 1;
      if (usedEvades >= evadeLimit) {
        return {
          ok: false,
          error: {
            code: 'evade_exhausted',
            message: 'Il Pokémon ha già usato Schivata in questo round.',
          },
        };
      }
    }
    if (moveId === null || (event.actionMoveId ?? null) !== moveId) continue;
    if (continuingCharge) continue;

    usedMove += 1;
    if (!furious && gorillaMove === moveId && usedMove < 5) continue;

    const priorOrdinary = actionKind === 'move' && !actionReaction;
    const priorFuryClash =
      furious && Boolean(fury.fury) && (actionKind === 'clash' || actionKind === 'specialClash');
    const eventTargets = Array.isArray(event.actionTargets)
      ? (event.actionTargets as string[])
      : targets;

    if (
      (!successive && !furyClash) ||
      usedMove >= maxRepeats ||
      actionTurn !== turn ||
      (!priorOrdinary && !priorFuryClash) ||
      (!independentRepeats && !sameTargets(eventTargets, targets))
    ) {
      return {
        ok: false,
        error: {
          code: 'move_already_used',
          message: 'Questa mossa è già stata usata nel round.',
        },
      };
    }
  }

  if (
    NON_REACTION_TURN_KINDS.has(kind) &&
    reactionTo === null &&
    latestMove &&
    (latestMove.actionTurn ?? null) === turn &&
    (!successive || latestMove.actionKind !== 'move' || (latestMove.actionMoveId ?? null) !== moveId)
  ) {
    return {
      ok: false,
      error: {
        code: 'already_acted',
        message: 'Il Pokémon ha già agito in questo turno.',
      },
    };
  }

  const limit = actionLimitForKey(state as never, key);
  if (computeAccuracyMinimum(state, roundEvents, key) > limit) {
    return {
      ok: false,
      error: {
        code: 'actions_exhausted',
        message:
          limit === 5
            ? 'Il combattente ha esaurito le cinque azioni del round.'
            : 'Il combattente ha esaurito le azioni del round.',
      },
    };
  }

  return { ok: true, maxRepeats, successive, evadeLimit };
}

/** Pure port of pokelar_battle_technician_dice (battle_routes.php:2031-2042). */
export function computeTechnicianDice(
  move: MoveUsageMove,
  rules: Pick<MoveUsageRules, 'power'> | null | undefined,
  pokemon: MoveUsagePokemon | null | undefined,
): number {
  const category = statusSlug(String(move.category ?? ''));
  if (!['physical', 'fisico', 'fisica', 'special', 'speciale'].includes(category)) return 0;
  for (const raw of pokemon?.abilities ?? []) {
    if (typeof raw === 'string' || !raw.isActive) continue;
    const name = statusSlug(raw.catalogName ?? raw.name ?? '');
    const en = statusSlug(raw.nameEn ?? '');
    if (name !== 'tecnico' && name !== 'technician' && en !== 'technician') continue;
    const power = String(rules?.power ?? move.power ?? '').trim();
    return power === '1' || power === '2' ? 1 : 0;
  }
  return 0;
}
