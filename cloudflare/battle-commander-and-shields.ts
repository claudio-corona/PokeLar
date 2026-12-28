import { statusSlug } from './battle-rules.ts';
import { battleMechanics, type ProtectionMoveRules } from './battle-protection.ts';
import { planSynchronize } from './battle-field-events.ts';

/**
 * Pure TypeScript port of:
 * - pokelar_battle_active_shield (public/api/battle_effects.php:299-304)
 * - pokelar_battle_shield_attempt (public/api/battle_effects.php:306-314)
 * - pokelar_battle_commander (public/api/battle_effects.php:1917-1939)
 * - pokelar_battle_pair_commander (public/api/battle_effects.php:1941-1976)
 * - pokelar_battle_release_commander (public/api/battle_effects.php:1978-1988)
 *
 * Re-exports planSynchronize from battle-field-events.ts instead of duplicating it.
 *
 * Zero D1/R2/network/filesystem/implicit RNG/clock access. Never mutates inputs.
 */

export { planSynchronize };

export const COMMANDER_STAT_KEYS = [
  'str',
  'dex',
  'vit',
  'spe',
  'ins',
  'defense',
  'specialDefense',
] as const;

export type ShieldRecord = {
  round?: number | null;
  name?: string | null;
};

export type ShieldAttemptRecord = {
  round?: number | null;
  streak?: number;
};

export type CommanderAbilityEntry = string | {
  slug?: string;
  name?: string;
  nameEn?: string;
  isActive?: boolean;
};

export type CommanderParticipant = {
  key: string;
  name: string;
  team?: string;
  active?: boolean;
  pokemonId?: number | null;
};

export type CommanderCard = {
  dbId?: number | null;
  dexNumber?: number | string | null;
  hpCurrent?: number | null;
  abilities?: readonly CommanderAbilityEntry[];
  battleProfile?: {
    commanderScene?: number | null;
    [key: string]: unknown;
  };
};

export type CommanderCombatEffect = {
  shield?: ShieldRecord | null;
  shieldAttempt?: ShieldAttemptRecord | null;
  commanderTarget?: string | null;
  commanderOptions?: Record<string, string>;
  commanderBlocked?: boolean;
  abilityStats?: Record<string, Record<string, number>>;
  [key: string]: unknown;
};

export type CommanderAndShieldState = {
  round: number;
  sceneBattleId?: number | null;
  participants?: Readonly<Record<string, CommanderParticipant>>;
  combatEffects?: Readonly<Record<string, CommanderCombatEffect>>;
};

export type ShieldAttemptResult =
  | { ok: true; penaltyDice: number; nextCombatEffects: Record<string, CommanderCombatEffect> }
  | { ok: false; code: 'already_used_round'; message: string };

export type CommanderProfileWrite = {
  dbId: number;
  battleProfile: Record<string, unknown>;
};

export type PairCommanderResult =
  | {
      ok: true;
      nextCombatEffects: Record<string, CommanderCombatEffect>;
      profileWrite: CommanderProfileWrite | null;
    }
  | { ok: false; code: 404 | 409; message: string };

export type CommanderScanResult = {
  messages: string[];
  nextCombatEffects: Record<string, CommanderCombatEffect>;
  profileWrites: CommanderProfileWrite[];
};

function parseDexNumber(raw: number | string | null | undefined): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  const cleaned = String(raw ?? '').replace(/^#+/u, '').trim();
  const n = Number.parseInt(cleaned, 10);
  return Number.isFinite(n) ? n : 0;
}

function hasCommanderAbility(abilities: readonly CommanderAbilityEntry[] | undefined): boolean {
  for (const ab of abilities ?? []) {
    if (typeof ab === 'string') {
      const slug = statusSlug(ab);
      if (slug === 'commander' || slug === 'torre-di-comando') return true;
      continue;
    }
    if (ab.isActive === false) continue;
    for (const raw of [ab.slug, ab.name, ab.nameEn]) {
      if (!raw) continue;
      const slug = statusSlug(raw);
      if (slug === 'commander' || slug === 'torre-di-comando') return true;
    }
  }
  return false;
}

function cloneCombatEffects(
  src: Readonly<Record<string, CommanderCombatEffect>> | undefined,
): Record<string, CommanderCombatEffect> {
  const out: Record<string, CommanderCombatEffect> = {};
  for (const [k, v] of Object.entries(src ?? {})) {
    if (!v) continue;
    out[k] = {
      ...v,
      ...(v.shield ? { shield: { ...v.shield } } : {}),
      ...(v.shieldAttempt ? { shieldAttempt: { ...v.shieldAttempt } } : {}),
      ...(v.commanderOptions ? { commanderOptions: { ...v.commanderOptions } } : {}),
      ...(v.abilityStats
        ? {
            abilityStats: Object.fromEntries(
              Object.entries(v.abilityStats).map(([ak, av]) => [ak, { ...av }]),
            ),
          }
        : {}),
    };
  }
  return out;
}

/** Pure port of pokelar_battle_active_shield (battle_effects.php:299-304). */
export function getActiveShield(opts: {
  state: Pick<CommanderAndShieldState, 'round' | 'combatEffects'>;
  pending?: { shields?: Readonly<Record<string, string | null | undefined>> } | null;
  targetKey: string;
  rules: ProtectionMoveRules & { slug?: string };
}): string | null {
  const { state, pending, targetKey, rules } = opts;
  const slug = statusSlug(rules.slug ?? '');
  if (slug === 'feint' || slug === 'sonic-boom') return null;
  const pendingShield = pending?.shields?.[targetKey];
  if (pendingShield !== undefined && pendingShield !== null) return pendingShield;
  const shield = state.combatEffects?.[targetKey]?.shield;
  if (shield && shield.round === state.round && shield.name) return shield.name;
  return null;
}

/** Pure port of pokelar_battle_shield_attempt (battle_effects.php:306-314). */
export function planShieldAttempt(opts: {
  state: Pick<CommanderAndShieldState, 'round' | 'combatEffects'>;
  key: string;
  rules: ProtectionMoveRules & { slug?: string };
}): ShieldAttemptResult {
  const { state, key, rules } = opts;
  const slug = statusSlug(rules.slug ?? '');
  const isShieldMove =
    slug === 'protect' ||
    slug === 'detect' ||
    battleMechanics(rules, 'shieldProfile').length > 0;
  const nextCombatEffects = cloneCombatEffects(state.combatEffects);
  if (!isShieldMove) {
    return { ok: true, penaltyDice: 0, nextCombatEffects };
  }
  const prior = nextCombatEffects[key]?.shieldAttempt ?? {};
  if ((prior.round ?? null) === state.round) {
    return {
      ok: false,
      code: 'already_used_round',
      message: 'È già stata usata una mossa Scudo in questo round.',
    };
  }
  const streak = (prior.round ?? null) === state.round - 1 ? (prior.streak ?? 0) + 1 : 0;
  nextCombatEffects[key] = {
    ...(nextCombatEffects[key] ?? {}),
    shieldAttempt: { round: state.round, streak },
  };
  return { ok: true, penaltyDice: 2 * streak, nextCombatEffects };
}

/** Pure port of pokelar_battle_pair_commander (battle_effects.php:1941-1976). */
export function planPairCommander(opts: {
  state: CommanderAndShieldState;
  commanderKey: string;
  dondozoKey: string;
  cardsByPokemonId: Readonly<Record<number, CommanderCard | undefined>>;
  scoped?: boolean;
  battleExists?: boolean;
}): PairCommanderResult {
  const { state, commanderKey, dondozoKey, cardsByPokemonId } = opts;
  const battle = state.sceneBattleId ?? null;
  if (opts.scoped) {
    const source = state.participants?.[commanderKey];
    const target = state.participants?.[dondozoKey];
    if (
      commanderKey === dondozoKey ||
      !source?.active ||
      !target?.active ||
      !source.pokemonId ||
      !target.pokemonId ||
      (source.team ?? null) !== (target.team ?? null) ||
      typeof battle !== 'number' ||
      !Number.isInteger(battle) ||
      battle < 1
    ) {
      return { ok: false, code: 409, message: 'Torre di Comando non disponibile.' };
    }
    if (opts.battleExists === false) {
      return { ok: false, code: 404, message: 'Combattimento non disponibile.' };
    }
    const sourceCard = cardsByPokemonId[source.pokemonId];
    const targetCard = cardsByPokemonId[target.pokemonId];
    if (
      !sourceCard ||
      !targetCard ||
      (sourceCard.hpCurrent ?? 0) <= 0 ||
      (targetCard.hpCurrent ?? 0) <= 0 ||
      !hasCommanderAbility(sourceCard.abilities) ||
      parseDexNumber(targetCard.dexNumber) !== 977 ||
      (targetCard.battleProfile?.commanderScene ?? battle) !== battle
    ) {
      return { ok: false, code: 409, message: 'Torre di Comando non disponibile.' };
    }
  }

  const nextCombatEffects = cloneCombatEffects(state.combatEffects);
  const cmdRec: CommanderCombatEffect = { ...(nextCombatEffects[commanderKey] ?? {}) };
  cmdRec.commanderTarget = dondozoKey;
  delete cmdRec.commanderOptions;
  nextCombatEffects[commanderKey] = cmdRec;

  const ddzRec: CommanderCombatEffect = { ...(nextCombatEffects[dondozoKey] ?? {}) };
  ddzRec.commanderBlocked = true;
  const boosts: Record<string, number> = {};
  for (const stat of COMMANDER_STAT_KEYS) boosts[stat] = 2;
  ddzRec.abilityStats = { ...(ddzRec.abilityStats ?? {}), commander: boosts };
  nextCombatEffects[dondozoKey] = ddzRec;

  let profileWrite: CommanderProfileWrite | null = null;
  if (battle !== null && battle !== undefined) {
    const member = state.participants?.[dondozoKey];
    const card = member?.pokemonId ? cardsByPokemonId[member.pokemonId] : undefined;
    if (card?.dbId) {
      const profile: Record<string, unknown> = { ...(card.battleProfile ?? {}) };
      if (profile.commanderScene === undefined || profile.commanderScene === null) {
        profile.commanderScene = battle;
      }
      profileWrite = { dbId: card.dbId, battleProfile: profile };
    }
  }

  return { ok: true, nextCombatEffects, profileWrite };
}

/** Pure port of pokelar_battle_commander (battle_effects.php:1917-1939). */
export function planCommanderScan(opts: {
  state: CommanderAndShieldState;
  cardsByPokemonId: Readonly<Record<number, CommanderCard | undefined>>;
  scoped?: boolean;
  battleExists?: boolean;
}): CommanderScanResult {
  const { cardsByPokemonId } = opts;
  let currentState: CommanderAndShieldState = {
    ...opts.state,
    combatEffects: cloneCombatEffects(opts.state.combatEffects),
  };
  const messages: string[] = [];
  const profileWrites: CommanderProfileWrite[] = [];
  const participants = opts.state.participants ?? {};

  for (const [key, participant] of Object.entries(participants)) {
    if (!participant.active || !participant.pokemonId) continue;
    const card = cardsByPokemonId[participant.pokemonId];
    if (!card || !hasCommanderAbility(card.abilities)) continue;
    if (currentState.combatEffects?.[key]?.commanderTarget) continue;

    const options: Record<string, string> = {};
    for (const ally of Object.values(participants)) {
      if (ally.key === key || ally.team !== participant.team || !ally.active || !ally.pokemonId) {
        continue;
      }
      const allyCard = cardsByPokemonId[ally.pokemonId];
      if (allyCard && (allyCard.hpCurrent ?? 0) > 0 && parseDexNumber(allyCard.dexNumber) === 977) {
        options[ally.key] = ally.name;
      }
    }
    const optionKeys = Object.keys(options);
    if (optionKeys.length === 1) {
      const allyKey = optionKeys[0];
      const paired = planPairCommander({
        state: currentState,
        commanderKey: key,
        dondozoKey: allyKey,
        cardsByPokemonId,
        scoped: opts.scoped,
        battleExists: opts.battleExists,
      });
      if (paired.ok) {
        currentState = { ...currentState, combatEffects: paired.nextCombatEffects };
        if (paired.profileWrite) profileWrites.push(paired.profileWrite);
        messages.push(`${participant.name} · Torre di Comando · ${options[allyKey]}`);
      }
    } else {
      const nextEffects = cloneCombatEffects(currentState.combatEffects);
      nextEffects[key] = { ...(nextEffects[key] ?? {}), commanderOptions: options };
      currentState = { ...currentState, combatEffects: nextEffects };
    }
  }

  return {
    messages,
    nextCombatEffects: cloneCombatEffects(currentState.combatEffects),
    profileWrites,
  };
}

/** Pure port of pokelar_battle_release_commander (battle_effects.php:1978-1988). */
export function planReleaseCommander(opts: {
  state: Pick<CommanderAndShieldState, 'participants'>;
  battleId: number;
  cardsByPokemonId: Readonly<Record<number, CommanderCard | undefined>>;
}): CommanderProfileWrite[] {
  const writes: CommanderProfileWrite[] = [];
  for (const participant of Object.values(opts.state.participants ?? {})) {
    if (!participant.pokemonId) continue;
    const card = opts.cardsByPokemonId[participant.pokemonId];
    if (!card?.dbId) continue;
    const profile = card.battleProfile;
    if ((profile?.commanderScene ?? null) !== opts.battleId) continue;
    const nextProfile: Record<string, unknown> = { ...(profile ?? {}) };
    delete nextProfile.commanderScene;
    writes.push({ dbId: card.dbId, battleProfile: nextProfile });
  }
  return writes;
}
