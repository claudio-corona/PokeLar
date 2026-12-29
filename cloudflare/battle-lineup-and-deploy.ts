import {
  assertCharges,
  type ActionCharge,
  type ChargesAndCoverState,
} from './battle-charges-and-cover.ts';

/**
 * Pure TypeScript port of official lineup validation, deployment/recall/switch
 * planners, zone boundary transitions and turn order from:
 * - public/api/battle_rules.php:
 *   - pokelar_battle_validate_official_lineup (lines 848-862)
 *   - pokelar_battle_lineup_cost (lines 864-872)
 * - public/api/battle_routes.php:
 *   - pokelar_battle_deploy_quote (lines 951-966)
 *   - pokelar_battle_request_deploy (lines 967-993)
 *   - pokelar_battle_recall_member (lines 997-1003)
 *   - pokelar_battle_lineup_trainer (lines 1004-1008)
 *   - pokelar_battle_request_recall (lines 1009-1046)
 *   - pokelar_battle_has_ordinary_turn (lines 3351-3353)
 *   - pokelar_battle_apply_zone_boundary (lines 3354-3364)
 *   - pokelar_battle_turn_order (lines 3365-3374)
 *
 * Reuses assertCharges (battle-charges-and-cover.ts).
 *
 * Zero D1/R2/network/filesystem/implicit RNG/clock access. Never mutates inputs.
 */

export type LineupParticipant = {
  key: string;
  name?: string;
  kind?: string;
  team?: string;
  active?: boolean;
  pokemonId?: number | null;
  trainerId?: number | null;
  inArena?: boolean;
  isPokemon?: boolean;
  coverRef?: string | null;
  coverLocated?: string | null;
  coverTurnDeferred?: boolean;
  pendingArena?: unknown;
  turnOrder?: number | null;
  abilityInitiative?: number | null;
  initiative?: number | null;
  initiativeBase?: number | null;
};

export type LineupState = Omit<ChargesAndCoverState, 'participants'> & {
  participants: Readonly<Record<string, LineupParticipant>>;
  lineupChanges?: Readonly<Record<string, number>>;
};

export type LineupError = {
  code:
    | 'official_trainer_in_arena'
    | 'official_pokemon_limit'
    | 'invalid_quota'
    | 'trainer_unavailable'
    | 'wait_trainer_turn'
    | 'lineup_pending'
    | 'deploy_unavailable'
    | 'trainer_fainted'
    | 'duplicate_deploy'
    | 'invalid_pokemon_id'
    | 'actions_exhausted'
    | 'invalid_recall_target'
    | 'switch_blocked'
    | 'reaction_not_allowed'
    | 'recall_key_required'
    | 'member_pending'
    | 'deploy_wrong_team'
    | 'invalid_charges';
  message: string;
};

export type LineupRequestResult =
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
  | { ok: false; error: LineupError };

function parsePositiveInt(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 1) return value;
  if (typeof value === 'string' && /^\d+$/.test(value)) {
    const n = Number.parseInt(value, 10);
    if (Number.isSafeInteger(n) && n >= 1) return n;
  }
  return null;
}

/** Pure port of pokelar_battle_validate_official_lineup (battle_rules.php:848-862). */
export function validateOfficialLineup(
  state: Pick<LineupState, 'official' | 'participants'>,
): { ok: true } | { ok: false; error: LineupError } {
  if (!state.official) return { ok: true };
  const counts: Record<number, number> = {};
  for (const member of Object.values(state.participants)) {
    if (!member.active) continue;
    if (!member.pokemonId && member.inArena) {
      return {
        ok: false,
        error: {
          code: 'official_trainer_in_arena',
          message: 'Nelle lotte ufficiali gli Allenatori restano nella propria area.',
        },
      };
    }
    const trainer = member.trainerId ?? 0;
    if (!member.pokemonId || !trainer) continue;
    counts[trainer] = (counts[trainer] ?? 0) + 1;
    if (counts[trainer] > 2) {
      return {
        ok: false,
        error: {
          code: 'official_pokemon_limit',
          message: 'Nelle lotte ufficiali ogni Allenatore può schierare al massimo due Pokémon.',
        },
      };
    }
  }
  return { ok: true };
}

/** Pure port of pokelar_battle_lineup_cost (battle_rules.php:864-872). */
export function planLineupCost(
  state: Pick<LineupState, 'participants' | 'lineupChanges'>,
  trainerId: number,
  changes: number,
): { cost: number; nextLineupChanges: Record<string, number> } {
  const nextLineupChanges: Record<string, number> = { ...(state.lineupChanges ?? {}) };
  const key = String(trainerId);
  const previous = nextLineupChanges[key] ?? 0;
  nextLineupChanges[key] = previous + changes;
  for (const member of Object.values(state.participants)) {
    if (member.trainerId === trainerId && !member.pokemonId && member.inArena) {
      return { cost: changes, nextLineupChanges };
    }
  }
  const cost = Math.max(0, previous + changes - 2) - Math.max(0, previous - 2);
  return { cost, nextLineupChanges };
}

/** Pure port of pokelar_battle_deploy_quote (battle_routes.php:951-966). */
export function planDeployQuote(opts: {
  state: Pick<LineupState, 'activeKey' | 'lineupChanges' | 'pending'>;
  trainer: LineupParticipant | null | undefined;
  includePending?: boolean;
  operations?: number;
}): { ok: true; charges: ActionCharge[] } | { ok: false; error: LineupError } {
  const { state, trainer } = opts;
  const includePending = opts.includePending ?? true;
  const operations = opts.operations ?? 1;
  if (operations !== 1 && operations !== 2) {
    return {
      ok: false,
      error: { code: 'invalid_quota', message: 'Quota formazione non valida.' },
    };
  }
  if (!trainer?.active || trainer.pokemonId || !trainer.trainerId) {
    return {
      ok: false,
      error: { code: 'trainer_unavailable', message: 'Allenatore non disponibile.' },
    };
  }
  if (trainer.inArena && (state.activeKey ?? null) !== trainer.key) {
    return {
      ok: false,
      error: { code: 'wait_trainer_turn', message: 'Attendi il turno dell’Allenatore.' },
    };
  }
  let before = state.lineupChanges?.[String(trainer.trainerId)] ?? 0;
  if (includePending) {
    for (const p of Object.values(state.pending ?? {})) {
      const kind = String(p.kind ?? '');
      if (
        p.trainerId !== trainer.trainerId ||
        (kind !== 'deploy' && kind !== 'withdraw' && kind !== 'switch') ||
        p.counted
      ) {
        continue;
      }
      const ops = p.lineupOperations;
      if (ops !== 1 && ops !== 2) {
        return {
          ok: false,
          error: {
            code: 'lineup_pending',
            message: 'Risolvi prima la richiesta di formazione già in attesa.',
          },
        };
      }
      before += ops;
    }
  }
  const cost = trainer.inArena
    ? operations
    : Math.max(0, before + operations - 2) - Math.max(0, before - 2);
  return { ok: true, charges: cost > 0 ? [{ key: trainer.key, cost }] : [] };
}

/** Pure port of pokelar_battle_request_deploy (battle_routes.php:967-993). */
export function planRequestDeploy(opts: {
  state: LineupState;
  roundEvents: readonly Record<string, unknown>[];
  trainerId: number;
  trainerHpCurrent: number | null | undefined;
  pokemonId: unknown;
  pokemonName: string;
  requestId: string;
}): LineupRequestResult {
  const { state, roundEvents, trainerId, trainerHpCurrent, pokemonName, requestId } = opts;
  const owned = Object.values(state.participants).filter((e) => e.trainerId === trainerId);
  const source = owned.find((e) => e.kind === 'trainer') ?? null;
  const pendingCount = Object.keys(state.pending ?? {}).length;
  if (!source?.active || pendingCount >= 120) {
    return {
      ok: false,
      error: { code: 'deploy_unavailable', message: 'Schieramento non disponibile.' },
    };
  }
  if (trainerHpCurrent === null || trainerHpCurrent === undefined || trainerHpCurrent <= 0) {
    return { ok: false, error: { code: 'trainer_fainted', message: 'Allenatore svenuto.' } };
  }
  const quote = planDeployQuote({ state, trainer: source });
  if (!quote.ok) return quote;
  const budget = assertCharges(state as ChargesAndCoverState, roundEvents, quote.charges);
  if (!budget.ok) {
    return { ok: false, error: { code: budget.error.code as LineupError['code'], message: budget.error.message } };
  }
  const pokemonId = parsePositiveInt(opts.pokemonId);
  if (pokemonId === null) {
    return {
      ok: false,
      error: { code: 'invalid_pokemon_id', message: 'Pokémon non valido.' },
    };
  }
  for (const p of Object.values(state.pending ?? {})) {
    if (p.deployPokemonId === pokemonId) {
      return {
        ok: false,
        error: {
          code: 'duplicate_deploy',
          message: 'C’è già una richiesta di ingresso per questo Pokémon.',
        },
      };
    }
  }
  const label = `Metti in campo · ${pokemonName}`;
  const nextPending: Record<string, Record<string, unknown>> = {};
  for (const [k, v] of Object.entries(state.pending ?? {})) nextPending[k] = { ...v };
  nextPending[requestId] = {
    id: requestId,
    key: source.key,
    trainerId,
    kind: 'deploy',
    label,
    note: '',
    targets: [],
    deployPokemonId: pokemonId,
    lineupOperations: 1,
    actionCharges: quote.charges,
    actionKey: source.key,
  };
  return {
    ok: true,
    nextPending,
    event: { kind: 'submit', label, trainerId, key: source.key, public: false },
  };
}

/** Pure port of pokelar_battle_recall_member (battle_routes.php:997-1003). */
export function validateRecallMember(opts: {
  state: Pick<LineupState, 'participants'>;
  trainer: LineupParticipant;
  key: string;
  switchBlockReason?: string | null;
}): { ok: true; member: LineupParticipant } | { ok: false; error: LineupError } {
  const { state, trainer, key, switchBlockReason } = opts;
  const p = state.participants[key];
  if (
    !p?.active ||
    !p.pokemonId ||
    p.trainerId !== trainer.trainerId ||
    p.team !== trainer.team
  ) {
    return {
      ok: false,
      error: { code: 'invalid_recall_target', message: 'Seleziona un tuo Pokémon schierato.' },
    };
  }
  if (switchBlockReason) {
    return {
      ok: false,
      error: {
        code: 'switch_blocked',
        message: `${switchBlockReason} impedisce il ritiro del Pokémon.`,
      },
    };
  }
  return { ok: true, member: p };
}

/** Pure port of pokelar_battle_lineup_trainer (battle_routes.php:1004-1008). */
export function findLineupTrainer(
  state: Pick<LineupState, 'participants'>,
  source: Pick<LineupParticipant, 'trainerId' | 'team'>,
): { ok: true; trainer: LineupParticipant } | { ok: false; error: LineupError } {
  for (const p of Object.values(state.participants)) {
    if (
      p.active &&
      !p.pokemonId &&
      p.trainerId &&
      p.trainerId === source.trainerId &&
      p.team === source.team
    ) {
      return { ok: true, trainer: p };
    }
  }
  return {
    ok: false,
    error: { code: 'trainer_unavailable', message: 'Allenatore non disponibile nella lotta.' },
  };
}

/** Pure port of pokelar_battle_request_recall (battle_routes.php:1009-1046). */
export function planRequestRecall(opts: {
  state: LineupState;
  roundEvents: readonly Record<string, unknown>[];
  source: LineupParticipant;
  trainerHpCurrent: number | null | undefined;
  kind: 'withdraw' | 'switch';
  recallKey?: string | null;
  deployPokemonId?: unknown;
  deployPokemonName?: string | null;
  deployExistingKey?: string | null;
  targets?: readonly string[];
  reactionTo?: string | null;
  switchBlockReason?: string | null;
  requestId: string;
}): LineupRequestResult {
  const { state, roundEvents, source, trainerHpCurrent, kind, requestId } = opts;
  const tr = findLineupTrainer(state, source);
  if (!tr.ok) return tr;
  const trainer = tr.trainer;
  const owner = trainer.trainerId ?? 0;

  if (opts.reactionTo) {
    return {
      ok: false,
      error: {
        code: 'reaction_not_allowed',
        message: 'Il cambio di formazione non è una reazione.',
      },
    };
  }
  if (trainerHpCurrent === null || trainerHpCurrent === undefined || trainerHpCurrent <= 0) {
    return { ok: false, error: { code: 'trainer_fainted', message: 'Allenatore svenuto.' } };
  }

  const recall = opts.recallKey ?? (source.pokemonId ? source.key : null);
  if (typeof recall !== 'string' || (source.pokemonId && recall !== source.key)) {
    return {
      ok: false,
      error: { code: 'recall_key_required', message: 'Indica il Pokémon da richiamare.' },
    };
  }
  const recalled = validateRecallMember({
    state,
    trainer,
    key: recall,
    switchBlockReason: opts.switchBlockReason,
  });
  if (!recalled.ok) return recalled;
  const old = recalled.member;

  const operations = kind === 'switch' ? 2 : 1;
  let enter: number | null = null;
  if (kind === 'switch') {
    let candidate = opts.deployPokemonId ?? null;
    if (
      candidate === null &&
      Array.isArray(opts.targets) &&
      opts.targets.length === 1 &&
      typeof opts.targets[0] === 'string'
    ) {
      candidate = state.participants[opts.targets[0]]?.pokemonId ?? null;
    }
    enter = parsePositiveInt(candidate);
    if (enter === null) {
      return {
        ok: false,
        error: { code: 'invalid_pokemon_id', message: 'Pokémon non valido.' },
      };
    }
    if (
      opts.deployExistingKey &&
      state.participants[opts.deployExistingKey]?.team !== trainer.team
    ) {
      return {
        ok: false,
        error: {
          code: 'deploy_wrong_team',
          message: 'Pokémon non disponibile nello schieramento.',
        },
      };
    }
  }

  for (const p of Object.values(state.pending ?? {})) {
    if (p.recallKey === recall || (enter !== null && p.deployPokemonId === enter)) {
      return {
        ok: false,
        error: {
          code: 'member_pending',
          message: 'Pokémon già coinvolto in una richiesta di formazione.',
        },
      };
    }
  }

  const quote = planDeployQuote({ state, trainer, includePending: true, operations });
  if (!quote.ok) return quote;
  const budget = assertCharges(state as ChargesAndCoverState, roundEvents, quote.charges);
  if (!budget.ok) {
    return { ok: false, error: { code: budget.error.code as LineupError['code'], message: budget.error.message } };
  }

  const label =
    `${kind === 'switch' ? 'Cambio · ' : 'Richiamo · '}${old.name ?? old.key}` +
    (opts.deployPokemonName ? ` → ${opts.deployPokemonName}` : '');
  const nextPending: Record<string, Record<string, unknown>> = {};
  for (const [k, v] of Object.entries(state.pending ?? {})) nextPending[k] = { ...v };
  nextPending[requestId] = {
    id: requestId,
    key: trainer.key,
    trainerId: owner,
    kind,
    label,
    note: '',
    targets: [],
    recallKey: recall,
    deployPokemonId: enter,
    lineupOperations: operations,
    actionCharges: quote.charges,
    actionKey: trainer.key,
  };
  return {
    ok: true,
    nextPending,
    event: { kind: 'submit', label, trainerId: owner, key: trainer.key, public: false },
  };
}

/** Pure port of pokelar_battle_has_ordinary_turn (battle_routes.php:3351-3353). */
export function hasOrdinaryTurn(p: LineupParticipant | null | undefined): boolean {
  if (!p?.active) return false;
  return Boolean(
    p.pokemonId ||
      p.isPokemon ||
      p.kind === 'pokemon' ||
      (p.inArena && !p.coverTurnDeferred),
  );
}

/** Pure port of pokelar_battle_apply_zone_boundary (battle_routes.php:3354-3364). */
export function planApplyZoneBoundary(
  state: Pick<LineupState, 'official' | 'participants'>,
): Record<string, LineupParticipant> {
  const next: Record<string, LineupParticipant> = {};
  for (const [k, raw] of Object.entries(state.participants)) {
    const p: LineupParticipant = { ...raw };
    delete p.coverTurnDeferred;
    if (Object.hasOwn(p, 'pendingArena')) {
      const pendingArena = p.pendingArena;
      delete p.pendingArena;
      if (
        typeof pendingArena === 'boolean' &&
        p.active &&
        !p.pokemonId &&
        !(pendingArena && state.official)
      ) {
        p.inArena = pendingArena;
        delete p.coverRef;
        delete p.coverLocated;
      }
    }
    next[k] = p;
  }
  return next;
}

/** Pure port of pokelar_battle_turn_order (battle_routes.php:3365-3374). */
export function computeTurnOrder(
  participants: Readonly<Record<string, LineupParticipant>>,
  reverse = false,
): string[] {
  const active = Object.values(participants).filter((p) => hasOrdinaryTurn(p));
  active.sort((a, b) => {
    const ta = typeof a.turnOrder === 'number' ? a.turnOrder : Number.MAX_SAFE_INTEGER;
    const tb = typeof b.turnOrder === 'number' ? b.turnOrder : Number.MAX_SAFE_INTEGER;
    if (ta !== tb) return ta - tb;

    const aa = a.abilityInitiative ?? 0;
    const ab = b.abilityInitiative ?? 0;
    if (ab !== aa) return ab - aa;

    const hasA = typeof a.initiative === 'number' ? 1 : 0;
    const hasB = typeof b.initiative === 'number' ? 1 : 0;
    if (hasB !== hasA) return hasB - hasA;

    const ia = a.initiative ?? -100;
    const ib = b.initiative ?? -100;
    if (ib !== ia) return (reverse ? -1 : 1) * (ib - ia);

    const ba = a.initiativeBase ?? -100;
    const bb = b.initiativeBase ?? -100;
    return bb - ba;
  });
  return active.map((p) => p.key);
}
