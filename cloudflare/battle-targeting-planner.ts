import { targetMode, type TargetMode } from './battle-targets.ts';

/**
 * Pure TypeScript port of targeting helpers from public/api/battle_rules.php:
 * - pokelar_battle_target_allowed (lines 717-729)
 * - pokelar_battle_validate_move_targets (lines 731-746)
 * - pokelar_battle_exposed_trainer (lines 751-753)
 * - pokelar_battle_move_recipient (lines 754-759)
 * - pokelar_battle_area_targets (lines 788-792)
 * - pokelar_battle_clash_scope (lines 794-802)
 *
 * Reuses targetMode from battle-targets.ts instead of duplicating it.
 *
 * Zero D1/R2/network/filesystem/implicit RNG/clock access. Never mutates inputs.
 */

export type TargetingParticipant = {
  key: string;
  team?: string;
  active?: boolean;
  pokemonId?: number | null;
  trainerId?: number | null;
  inArena?: boolean;
};

export type TargetingState = {
  official?: boolean;
  participants?: Readonly<Record<string, TargetingParticipant>>;
};

export type TargetValidationError = {
  code: 'single_target_required' | 'must_include_self' | 'invalid_target_scope';
  message: string;
};

const SINGLE_TARGET_MODES = new Set<TargetMode>([
  'self',
  'ally',
  'singleEnemy',
  'randomEnemy',
  'single',
  'alliedSide',
  'enemySide',
  'field',
  'selfOrAlly',
]);

const TRAINER_TARGETABLE_MODES = new Set<TargetMode>([
  'single',
  'singleEnemy',
  'randomEnemy',
  'area',
  'enemies',
]);

/** Pure port of pokelar_battle_target_allowed (battle_rules.php:717-729). */
export function isTargetAllowed(
  source: Pick<TargetingParticipant, 'key' | 'team'>,
  candidate: Pick<TargetingParticipant, 'key' | 'team'>,
  mode: TargetMode,
): boolean {
  const self = candidate.key === source.key;
  const ally = candidate.team === source.team;
  switch (mode) {
    case 'self':
    case 'field':
      return self;
    case 'ally':
    case 'allies':
      return ally && !self;
    case 'singleEnemy':
    case 'randomEnemy':
    case 'enemies':
    case 'enemySide':
      return !ally;
    case 'selfOrAlly':
    case 'selfAndAllies':
    case 'alliedSide':
      return ally;
    case 'single':
    case 'area':
      return !self;
    default:
      return true;
  }
}

/** Pure port of pokelar_battle_validate_move_targets (battle_rules.php:731-746). */
export function validateMoveTargets(opts: {
  state: Pick<TargetingState, 'participants'>;
  source: Pick<TargetingParticipant, 'key' | 'team'>;
  targets: readonly string[];
  catalogTarget: string;
  slug?: string;
}): { ok: true; mode: TargetMode } | { ok: false; error: TargetValidationError } {
  const { state, source, targets, catalogTarget, slug = '' } = opts;
  const mode = targetMode(catalogTarget, slug);
  if (SINGLE_TARGET_MODES.has(mode) && targets.length !== 1) {
    return {
      ok: false,
      error: {
        code: 'single_target_required',
        message: 'Questa mossa richiede un solo bersaglio.',
      },
    };
  }
  if (mode === 'selfAndAllies' && !targets.includes(source.key)) {
    return {
      ok: false,
      error: {
        code: 'must_include_self',
        message: 'Includi chi usa la mossa.',
      },
    };
  }
  for (const key of targets) {
    const candidate = state.participants?.[key];
    if (!candidate || !isTargetAllowed(source, candidate, mode)) {
      return {
        ok: false,
        error: {
          code: 'invalid_target_scope',
          message: 'Il bersaglio non rispetta la portata della mossa.',
        },
      };
    }
  }
  return { ok: true, mode };
}

/** Pure port of pokelar_battle_exposed_trainer (battle_rules.php:751-753). */
export function isExposedTrainer(p: TargetingParticipant | null | undefined): boolean {
  return Boolean(p?.active && !p.pokemonId && p.trainerId && p.inArena);
}

/** Pure port of pokelar_battle_move_recipient (battle_rules.php:754-759). */
export function isMoveRecipient(
  state: Pick<TargetingState, 'official'>,
  candidate: TargetingParticipant | null | undefined,
  mode: TargetMode,
): boolean {
  if (!candidate?.active) return false;
  if (candidate.pokemonId) return true;
  return !state.official && isExposedTrainer(candidate) && TRAINER_TARGETABLE_MODES.has(mode);
}

/** Pure port of pokelar_battle_area_targets (battle_rules.php:788-792). */
export function computeAreaTargets(
  state: Pick<TargetingState, 'participants'>,
  source: Pick<TargetingParticipant, 'team'>,
  candidates: readonly string[],
  limit: number,
): string[] {
  const enemies = candidates.filter((key) => state.participants?.[key]?.team !== source.team);
  const merged = [...new Set([...enemies, ...candidates])];
  return merged.slice(0, Math.max(0, limit));
}

/** Pure port of pokelar_battle_clash_scope (battle_rules.php:794-802). */
export function clashScopeAllows(incomingTarget: string, responseTarget: string): boolean {
  const incomingMode = targetMode(incomingTarget, '');
  const responseMode = targetMode(responseTarget, '');
  if (incomingMode === 'area') return responseMode === 'area';
  return true;
}
