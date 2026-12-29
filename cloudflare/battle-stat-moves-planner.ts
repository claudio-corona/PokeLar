import { statusSlug } from './battle-rules.ts';
import { disobedienceLevel } from './battle-disobedience-helpers.ts';

/**
 * Pure TypeScript port of stat modifier ability rules, Opportunist copying
 * and obedience checks from public/api/battle_rules.php:
 * - pokelar_battle_obedience (lines 884-890)
 * - pokelar_battle_stat_change (lines 1047-1058)
 * - pokelar_battle_copy_opportunist (lines 1341-1350)
 * - pokelar_battle_copy_ability_increases (lines 1374-1400)
 *
 * Reuses disobedienceLevel (battle-disobedience-helpers.ts) and statusSlug
 * (battle-rules.ts).
 *
 * Zero D1/R2/network/filesystem/implicit RNG/clock access. Never mutates inputs.
 */

const ATTRIBUTES = new Set(['str', 'dex', 'vit', 'spe', 'ins']);

export type StatMoveAbility = string | {
  slug?: string;
  name?: string;
  nameEn?: string;
  isActive?: boolean;
};

export type StatMovePokemon = {
  dbId?: number | null;
  hpCurrent?: number | null;
  abilities?: readonly StatMoveAbility[];
};

export type StatMoveParticipant = {
  key: string;
  team?: string;
  active?: boolean;
  pokemonId?: number | null;
  trainerId?: number | null;
};

export type StatMoveCombatEffect = {
  abilityStats?: Record<string, Record<string, number>>;
  [key: string]: unknown;
};

function hasAbility(pokemon: Pick<StatMovePokemon, 'abilities'> | null | undefined, ...slugs: string[]): boolean {
  const wanted = new Set(slugs.map((s) => statusSlug(s)));
  for (const ab of pokemon?.abilities ?? []) {
    if (typeof ab === 'string') {
      if (wanted.has(statusSlug(ab))) return true;
      continue;
    }
    if (ab.isActive === false) continue;
    for (const raw of [ab.slug, ab.name, ab.nameEn]) {
      if (raw && wanted.has(statusSlug(raw))) return true;
    }
  }
  return false;
}

function cloneCombatEffects(
  src: Readonly<Record<string, StatMoveCombatEffect>> | undefined,
): Record<string, StatMoveCombatEffect> {
  const out: Record<string, StatMoveCombatEffect> = {};
  for (const [k, v] of Object.entries(src ?? {})) {
    out[k] = {
      ...v,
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

/** Pure port of pokelar_battle_obedience (battle_rules.php:884-890). */
export function resolveBattleObedience(opts: {
  trainerId: number | null | undefined;
  pokemonRank: number | null | undefined;
  ownerRank: number | null | undefined;
}): string | null {
  if (!opts.trainerId) return 'none';
  return disobedienceLevel(opts.pokemonRank ?? null, opts.ownerRank ?? null);
}

/** Pure port of pokelar_battle_stat_change (battle_rules.php:1047-1058). */
export function computeAdjustedStatChange(
  pokemon: Pick<StatMovePokemon, 'abilities'>,
  stat: string,
  amount: number,
  external: boolean,
): number {
  const isAttr = ATTRIBUTES.has(stat);
  if (
    external &&
    amount < 0 &&
    ((stat === 'str' && hasAbility(pokemon, 'hyper-cutter', 'ipertaglio')) ||
      (isAttr && hasAbility(pokemon, 'full-metal-body', 'metalprotezione')))
  ) {
    return 0;
  }
  if (amount < 0 && stat === 'defense' && hasAbility(pokemon, 'big-pecks', 'pettinfuori')) {
    return 0;
  }
  if (
    isAttr &&
    external &&
    (hasAbility(pokemon, 'clear-body', 'corpochiaro') ||
      (amount < 0 && hasAbility(pokemon, 'white-smoke', 'fumochiaro')))
  ) {
    return 0;
  }
  let adjusted = amount;
  if (isAttr && hasAbility(pokemon, 'contrary', 'inversione')) {
    adjusted = -adjusted;
  }
  if (isAttr && hasAbility(pokemon, 'simple', 'disinvoltura')) {
    adjusted += Math.sign(adjusted);
  }
  return adjusted;
}

/** Pure port of pokelar_battle_copy_opportunist (battle_rules.php:1341-1350). */
export function planCopyOpportunist(opts: {
  participants: Readonly<Record<string, StatMoveParticipant>>;
  combatEffects?: Readonly<Record<string, StatMoveCombatEffect>>;
  cardsByPokemonId: Readonly<Record<number, StatMovePokemon | undefined>>;
  recipient: Pick<StatMoveParticipant, 'team'>;
  stat: string;
  amount: number;
}): Record<string, StatMoveCombatEffect> {
  const { participants, cardsByPokemonId, recipient, stat, amount } = opts;
  const next = cloneCombatEffects(opts.combatEffects);
  for (const member of Object.values(participants)) {
    if (!member.active || !member.pokemonId || member.team === recipient.team) continue;
    const pokemon = cardsByPokemonId[member.pokemonId];
    if (!pokemon || (pokemon.hpCurrent ?? 0) <= 0 || !hasAbility(pokemon, 'opportunist', 'scrocco')) {
      continue;
    }
    const existing = next[member.key] ?? {};
    const abilityStats = { ...(existing.abilityStats ?? {}) };
    const opp = { ...(abilityStats.opportunist ?? {}) };
    const current = opp[stat] ?? 0;
    opp[stat] = Math.max(current, amount);
    abilityStats.opportunist = opp;
    next[member.key] = { ...existing, abilityStats };
  }
  return next;
}

/** Pure port of pokelar_battle_copy_ability_increases (battle_rules.php:1374-1400). */
export function planCopyAbilityIncreases(opts: {
  participants: Readonly<Record<string, StatMoveParticipant>>;
  beforeCombatEffects?: Readonly<Record<string, StatMoveCombatEffect>>;
  afterCombatEffects?: Readonly<Record<string, StatMoveCombatEffect>>;
  cardsByPokemonId: Readonly<Record<number, StatMovePokemon | undefined>>;
  pastPassives?: Readonly<Record<string, Readonly<Record<string, number>>>>;
  currentPassives?: Readonly<Record<string, Readonly<Record<string, number>>>>;
}): Record<string, StatMoveCombatEffect> {
  const { participants, cardsByPokemonId } = opts;
  const hasOpportunist = Object.values(participants).some((p) => {
    if (!p.active || !p.pokemonId) return false;
    const card = cardsByPokemonId[p.pokemonId];
    return Boolean(card && (card.hpCurrent ?? 0) > 0 && hasAbility(card, 'opportunist', 'scrocco'));
  });
  let next = cloneCombatEffects(opts.afterCombatEffects);
  if (!hasOpportunist) return next;

  const before = opts.beforeCombatEffects ?? {};
  const after = opts.afterCombatEffects ?? {};
  const pastPassives = opts.pastPassives ?? {};
  const currentPassives = opts.currentPassives ?? {};

  for (const [key, recipient] of Object.entries(participants)) {
    if (!recipient.active || !recipient.pokemonId) continue;

    if (Object.hasOwn(pastPassives, key)) {
      for (const [stat, amount] of Object.entries(currentPassives[key] ?? {})) {
        if (amount > Math.max(0, pastPassives[key]?.[stat] ?? 0)) {
          next = planCopyOpportunist({
            participants,
            combatEffects: next,
            cardsByPokemonId,
            recipient,
            stat,
            amount,
          });
        }
      }
    }

    for (const [source, traits] of Object.entries(after[key]?.abilityStats ?? {})) {
      if (source === 'opportunist') continue;
      for (const [stat, amount] of Object.entries(traits ?? {})) {
        const prior = Math.max(0, before[key]?.abilityStats?.[source]?.[stat] ?? 0);
        if (amount > prior) {
          next = planCopyOpportunist({
            participants,
            combatEffects: next,
            cardsByPokemonId,
            recipient,
            stat,
            amount,
          });
        }
      }
    }
  }
  return next;
}
