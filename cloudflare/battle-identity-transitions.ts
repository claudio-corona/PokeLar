import { statusSlug } from './battle-rules.ts';
import { v6InheritWish } from './battle-v6-helpers.ts';

/**
 * Pure TypeScript port of the remaining functions in
 * public/api/battle_identity_abilities.php:
 * - pokelar_battle_escape_replacement (lines 91-152)
 * - pokelar_battle_escape_abilities (lines 154-194)
 * - pokelar_battle_inheritance (lines 211-252)
 * - pokelar_battle_fusion_options (lines 260-278)
 * - pokelar_battle_apply_fusion (lines 280-305)
 *
 * Reuses v6InheritWish (battle-v6-helpers.ts).
 *
 * Zero D1/R2/network/filesystem/implicit RNG/clock access. Never mutates inputs.
 * Callers pass `nowUnixSeconds` explicitly for inheritance expiry checks.
 */

export type IdentityAbilityEntry = {
  slug?: string;
  name?: string;
  nameEn?: string;
  isActive?: boolean;
  [key: string]: unknown;
};

export type IdentityMoveEntry = {
  id?: number | string;
  moveId?: number | string | null;
  name?: string;
  isLearned?: boolean;
  [key: string]: unknown;
};

export type IdentityParticipant = {
  key: string;
  name: string;
  team?: string;
  active?: boolean;
  pokemonId?: number | null;
  trainerId?: number | null;
};

export type IdentityCard = {
  dbId?: number | null;
  dexNumber?: number | string | null;
  hpCurrent?: number | null;
  hpMax?: number | null;
  abilities?: readonly IdentityAbilityEntry[];
  abilitiesSuppressed?: boolean;
  moves?: readonly IdentityMoveEntry[];
  battleProfile?: {
    battleInheritedAbilities?: Readonly<Record<string, { expiresAt?: number; ability?: IdentityAbilityEntry }>>;
    battleInheritedActive?: string;
    [key: string]: unknown;
  };
};

export type IdentityCombatEffect = {
  escapeOptions?: Record<string, string>;
  escapePriorHp?: number;
  switchGeneration?: number;
  inheritanceHandled?: boolean;
  fusionUsed?: boolean;
  [key: string]: unknown;
};

export type IdentityTransitionState = {
  participants: Readonly<Record<string, IdentityParticipant>>;
  combatEffects?: Readonly<Record<string, IdentityCombatEffect>>;
  wishes?: Readonly<Record<string, { slot?: boolean; target: string; [key: string]: unknown }>>;
  transformations?: Readonly<Record<string, { moves: IdentityMoveEntry[] }>>;
  abilityOverrides?: Readonly<Record<string, IdentityAbilityEntry[]>>;
};

export type IdentityProfileWrite = {
  dbId: number;
  battleProfile: Record<string, unknown>;
};

export type EscapeReplacementResult =
  | {
      ok: true;
      enteringKey: string | null;
      nextParticipants: Record<string, IdentityParticipant>;
      nextCombatEffects: Record<string, IdentityCombatEffect>;
      nextWishes: Record<string, { slot?: boolean; target: string; [key: string]: unknown }>;
      endFuryForKey: string;
    }
  | { ok: false; code: 400 | 409; message: string };

export type EscapeAbilitiesResult = {
  events: string[];
  nextParticipants: Record<string, IdentityParticipant>;
  nextCombatEffects: Record<string, IdentityCombatEffect>;
  nextWishes: Record<string, { slot?: boolean; target: string; [key: string]: unknown }>;
  endedFuryKeys: string[];
};

export type InheritanceResult = {
  messages: string[];
  nextCombatEffects: Record<string, IdentityCombatEffect>;
  profileWrites: IdentityProfileWrite[];
};

export type FusionApplyResult =
  | {
      ok: true;
      form: 'calyrex-ice-rider' | 'calyrex-shadow-rider';
      allyKey: string;
      nextParticipants: Record<string, IdentityParticipant>;
      nextCombatEffects: Record<string, IdentityCombatEffect>;
      nextTransformations: Record<string, { moves: IdentityMoveEntry[] }>;
      nextAbilityOverrides: Record<string, IdentityAbilityEntry[]>;
    }
  | { ok: false; message: string };

function parseDexNumber(raw: number | string | null | undefined): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  const n = Number.parseInt(String(raw ?? '').replace(/^#+/u, '').trim(), 10);
  return Number.isFinite(n) ? n : 0;
}

function hasActiveAbility(card: IdentityCard | null | undefined, ...slugs: string[]): boolean {
  const wanted = new Set(slugs.map((s) => statusSlug(s)));
  for (const ab of card?.abilities ?? []) {
    if (ab.isActive === false) continue;
    for (const raw of [ab.slug, ab.name, ab.nameEn]) {
      if (raw && wanted.has(statusSlug(raw))) return true;
    }
  }
  return false;
}

function cloneParticipants(
  src: Readonly<Record<string, IdentityParticipant>>,
): Record<string, IdentityParticipant> {
  const out: Record<string, IdentityParticipant> = {};
  for (const [k, v] of Object.entries(src)) out[k] = { ...v };
  return out;
}

function cloneCombatEffects(
  src: Readonly<Record<string, IdentityCombatEffect>> | undefined,
): Record<string, IdentityCombatEffect> {
  const out: Record<string, IdentityCombatEffect> = {};
  for (const [k, v] of Object.entries(src ?? {})) {
    out[k] = {
      ...v,
      ...(v.escapeOptions ? { escapeOptions: { ...v.escapeOptions } } : {}),
    };
  }
  return out;
}

/**
 * Pure port of pokelar_battle_escape_replacement (battle_identity_abilities.php:91-152).
 * Callers supply pre-resolved `deployCandidate` when the retiring participant has a trainerId,
 * plus optional `validateOfficialLineup` callback for official battles.
 */
export function planEscapeReplacement(opts: {
  state: IdentityTransitionState;
  participant: IdentityParticipant;
  choice: string;
  cardsByPokemonId: Readonly<Record<number, IdentityCard | undefined>>;
  scoped?: boolean;
  deployCandidate?: {
    participantKey: string;
    existing: boolean;
    participant?: IdentityParticipant;
    team?: string;
  } | null;
  validateOfficialLineup?: (participants: Record<string, IdentityParticipant>) => string | null;
}): EscapeReplacementResult {
  const { state, participant, choice, cardsByPokemonId } = opts;
  const key = participant.key;
  const current = state.participants[key];

  if (opts.scoped) {
    if (!current || !current.active || !current.pokemonId || current.pokemonId !== participant.pokemonId) {
      return { ok: false, code: 409, message: 'Pokémon da ritirare non disponibile.' };
    }
    if (choice !== 'none') {
      if (participant.trainerId) {
        if (!/^\d{1,10}$/.test(choice) || Number(choice) < 1 || Number(choice) > 4294967295) {
          return { ok: false, code: 400, message: 'Sostituto non valido.' };
        }
        if (!opts.deployCandidate) {
          return { ok: false, code: 409, message: 'Sostituto non disponibile.' };
        }
        if (
          opts.deployCandidate.existing &&
          (state.participants[opts.deployCandidate.participantKey]?.team ?? opts.deployCandidate.team) !== participant.team
        ) {
          return { ok: false, code: 409, message: 'Sostituto in un altro schieramento.' };
        }
      } else {
        const alt = state.participants[choice];
        const altCard = alt?.pokemonId ? cardsByPokemonId[alt.pokemonId] : undefined;
        if (
          !alt?.pokemonId ||
          alt.active ||
          alt.team !== participant.team ||
          (altCard?.hpCurrent ?? 0) <= 0
        ) {
          return { ok: false, code: 409, message: 'Sostituto non disponibile.' };
        }
      }
    }

    if (opts.validateOfficialLineup) {
      const preview = cloneParticipants(state.participants);
      preview[key] = { ...preview[key], active: false };
      if (choice !== 'none') {
        if (participant.trainerId && opts.deployCandidate) {
          const enterKey = opts.deployCandidate.participantKey;
          if (!opts.deployCandidate.existing && opts.deployCandidate.participant) {
            preview[enterKey] = { ...opts.deployCandidate.participant, active: true };
          } else if (preview[enterKey]) {
            preview[enterKey] = { ...preview[enterKey], active: true };
          }
        } else if (preview[choice]) {
          preview[choice] = { ...preview[choice], active: true };
        }
      }
      const err = opts.validateOfficialLineup(preview);
      if (err) return { ok: false, code: 409, message: err };
    }
  }

  const nextParticipants = cloneParticipants(state.participants);
  const nextCombatEffects = cloneCombatEffects(state.combatEffects);
  nextParticipants[key] = { ...nextParticipants[key], active: false };
  if (nextCombatEffects[key]) {
    const copy = { ...nextCombatEffects[key] };
    delete copy.escapeOptions;
    nextCombatEffects[key] = copy;
  }

  if (choice === 'none') {
    return {
      ok: true,
      enteringKey: null,
      nextParticipants,
      nextCombatEffects,
      nextWishes: Object.fromEntries(Object.entries(state.wishes ?? {}).map(([k, v]) => [k, { ...v }])),
      endFuryForKey: key,
    };
  }

  let enteringKey: string;
  if (participant.trainerId) {
    if (!opts.deployCandidate) {
      return { ok: false, code: 409, message: 'Sostituto non disponibile.' };
    }
    enteringKey = opts.deployCandidate.participantKey;
    if (!opts.deployCandidate.existing && opts.deployCandidate.participant) {
      nextParticipants[enteringKey] = { ...opts.deployCandidate.participant, active: true };
    } else if (nextParticipants[enteringKey]) {
      nextParticipants[enteringKey] = { ...nextParticipants[enteringKey], active: true };
    }
  } else {
    enteringKey = choice;
    const alt = nextParticipants[enteringKey];
    const altCard = alt?.pokemonId ? cardsByPokemonId[alt.pokemonId] : undefined;
    if (!alt || alt.active || alt.team !== participant.team || (altCard?.hpCurrent ?? 0) <= 0) {
      return { ok: false, code: 409, message: 'Il Pokémon non può sostituire chi si ritira.' };
    }
    nextParticipants[enteringKey] = { ...alt, active: true };
  }

  const nextWishes = v6InheritWish(state.wishes, key, enteringKey);
  const entRec: IdentityCombatEffect = { ...(nextCombatEffects[enteringKey] ?? {}) };
  entRec.switchGeneration = (entRec.switchGeneration ?? 0) + 1;
  nextCombatEffects[enteringKey] = entRec;

  if (opts.validateOfficialLineup) {
    const err = opts.validateOfficialLineup(nextParticipants);
    if (err) return { ok: false, code: 409, message: err };
  }

  return {
    ok: true,
    enteringKey,
    nextParticipants,
    nextCombatEffects,
    nextWishes,
    endFuryForKey: key,
  };
}

/** Pure port of pokelar_battle_escape_abilities (battle_identity_abilities.php:154-194). */
export function planEscapeAbilities(opts: {
  state: IdentityTransitionState;
  previousParticipants: Readonly<Record<string, Pick<IdentityParticipant, 'active'>>>;
  cardsByPokemonId: Readonly<Record<number, IdentityCard | undefined>>;
  trainerBenchByTrainerId?: Readonly<Record<number, readonly { id: number; name: string }[]>>;
  scoped?: boolean;
}): EscapeAbilitiesResult {
  const { cardsByPokemonId, previousParticipants } = opts;
  let nextParticipants = cloneParticipants(opts.state.participants);
  let nextCombatEffects = cloneCombatEffects(opts.state.combatEffects);
  let nextWishes: Record<string, { slot?: boolean; target: string; [key: string]: unknown }> = Object.fromEntries(Object.entries(opts.state.wishes ?? {}).map(([k, v]) => [k, { ...v }]));
  const events: string[] = [];
  const endedFuryKeys: string[] = [];

  for (const [key, participant] of Object.entries(opts.state.participants)) {
    if (!participant.active || !participant.pokemonId || !previousParticipants[key]?.active) {
      continue;
    }
    const pokemon = cardsByPokemonId[participant.pokemonId];
    const label = hasActiveAbility(pokemon, 'wimp-out', 'fuggifuggi')
      ? 'Fuggifuggi'
      : hasActiveAbility(pokemon, 'emergency-exit', 'passoindietro')
        ? 'Passoindietro'
        : null;
    const hpCur = pokemon?.hpCurrent ?? 0;
    const hpMax = pokemon?.hpMax ?? 0;
    if (!label || hpCur <= 0) continue;

    const prior = nextCombatEffects[key]?.escapePriorHp ?? hpMax;
    nextCombatEffects[key] = { ...(nextCombatEffects[key] ?? {}), escapePriorHp: hpCur };
    if (hpCur * 2 > hpMax || prior * 2 <= hpMax) continue;

    const options: Record<string, string> = {};
    if (participant.trainerId) {
      for (const row of opts.trainerBenchByTrainerId?.[participant.trainerId] ?? []) {
        options[String(row.id)] = row.name;
      }
      for (const candidate of Object.values(nextParticipants)) {
        if (
          candidate.pokemonId &&
          (candidate.active || (opts.scoped && candidate.team !== participant.team))
        ) {
          delete options[String(candidate.pokemonId)];
        }
      }
    } else {
      for (const candidate of Object.values(nextParticipants)) {
        if (candidate.active || !candidate.pokemonId || candidate.team !== participant.team) {
          continue;
        }
        const card = cardsByPokemonId[candidate.pokemonId];
        if ((card?.hpCurrent ?? 0) > 0) {
          options[candidate.key] = candidate.name;
        }
      }
    }

    const optKeys = Object.keys(options);
    if (optKeys.length < 2) {
      const autoChoice = optKeys[0] ?? 'none';
      const replaced = planEscapeReplacement({
        state: {
          participants: nextParticipants,
          combatEffects: nextCombatEffects,
          wishes: nextWishes,
        },
        participant: nextParticipants[key],
        choice: autoChoice,
        cardsByPokemonId,
        scoped: false,
        deployCandidate:
          participant.trainerId && autoChoice !== 'none'
            ? {
                participantKey: `auto-${autoChoice}`,
                existing: false,
                participant: {
                  key: `auto-${autoChoice}`,
                  name: options[autoChoice] ?? autoChoice,
                  team: participant.team,
                  active: true,
                  pokemonId: Number(autoChoice),
                  trainerId: participant.trainerId,
                },
              }
            : null,
      });
      if (replaced.ok) {
        nextParticipants = replaced.nextParticipants;
        nextCombatEffects = replaced.nextCombatEffects;
        nextWishes = replaced.nextWishes;
        endedFuryKeys.push(replaced.endFuryForKey);
      }
    } else {
      nextCombatEffects[key] = { ...(nextCombatEffects[key] ?? {}), escapeOptions: options };
    }
    events.push(`${participant.name} · ${label} · rientra nella Poké Ball`);
  }

  return { events, nextParticipants, nextCombatEffects, nextWishes, endedFuryKeys };
}

/**
 * Pure port of pokelar_battle_inheritance (battle_identity_abilities.php:211-252).
 * Callers supply `nowUnixSeconds` explicitly (no implicit clock).
 */
export function planAbilityInheritance(opts: {
  state: Pick<IdentityTransitionState, 'participants' | 'combatEffects'>;
  cardsByPokemonId: Readonly<Record<number, IdentityCard | undefined>>;
  nowUnixSeconds: number;
}): InheritanceResult {
  const { state, cardsByPokemonId, nowUnixSeconds } = opts;
  const nextCombatEffects = cloneCombatEffects(state.combatEffects);
  const messages: string[] = [];
  const profileWrites: IdentityProfileWrite[] = [];

  for (const [key, participant] of Object.entries(state.participants)) {
    if (!participant.active || !participant.pokemonId) continue;
    const fainted = cardsByPokemonId[participant.pokemonId];
    if (!fainted || (fainted.hpCurrent ?? 0) > 0) {
      if (nextCombatEffects[key]) {
        const copy = { ...nextCombatEffects[key] };
        delete copy.inheritanceHandled;
        nextCombatEffects[key] = copy;
      }
      continue;
    }
    if (nextCombatEffects[key]?.inheritanceHandled) continue;
    nextCombatEffects[key] = { ...(nextCombatEffects[key] ?? {}), inheritanceHandled: true };

    for (const ally of Object.values(state.participants)) {
      if (ally.key === key || ally.team !== participant.team || !ally.active || !ally.pokemonId) {
        continue;
      }
      const recipient = cardsByPokemonId[ally.pokemonId];
      if (!recipient || (recipient.hpCurrent ?? 0) <= 0 || recipient.abilitiesSuppressed) {
        continue;
      }
      const isReceiver = hasActiveAbility(recipient, 'receiver', 'ricezione');
      const isAlchemy = hasActiveAbility(recipient, 'power-of-alchemy', 'forza-chimica');
      if (!isReceiver && !isAlchemy) continue;

      const profile: Record<string, unknown> = { ...(recipient.battleProfile ?? {}) };
      const entries: Record<string, { expiresAt: number; ability: IdentityAbilityEntry }> = {};
      for (const [slug, entry] of Object.entries(recipient.battleProfile?.battleInheritedAbilities ?? {})) {
        if (entry && (entry.expiresAt ?? 0) > nowUnixSeconds && entry.ability) {
          entries[slug] = { expiresAt: entry.expiresAt as number, ability: { ...entry.ability } };
        }
      }
      if (isReceiver && Object.keys(entries).length > 0) continue;

      for (const ability of fainted.abilities ?? []) {
        if (!ability.isActive) continue;
        const slug = statusSlug(String(ability.nameEn ?? ability.name ?? ''));
        if (
          !slug ||
          slug === 'receiver' ||
          slug === 'ricezione' ||
          slug === 'power-of-alchemy' ||
          slug === 'forza-chimica'
        ) {
          continue;
        }
        entries[slug] = { expiresAt: nowUnixSeconds + 86400, ability: { ...ability } };
        if (isReceiver) {
          profile.battleInheritedActive = slug;
          break;
        }
      }

      const entryKeys = Object.keys(entries);
      if (entryKeys.length === 0) continue;
      profile.battleInheritedAbilities = entries;
      if (entryKeys.length === 1) profile.battleInheritedActive = entryKeys[0];
      if (recipient.dbId) {
        profileWrites.push({ dbId: recipient.dbId, battleProfile: profile });
      }
      messages.push(`${ally.name} · ${isReceiver ? 'Ricezione' : 'Forza Chimica'}`);
    }
  }

  return { messages, nextCombatEffects, profileWrites };
}

/** Pure port of pokelar_battle_fusion_options (battle_identity_abilities.php:260-278). */
export function buildFusionOptions(opts: {
  state: Pick<IdentityTransitionState, 'participants'>;
  participant: IdentityParticipant;
  pokemon: IdentityCard;
  cardsByPokemonId: Readonly<Record<number, IdentityCard | undefined>>;
}): Record<string, string> {
  const { state, participant, pokemon, cardsByPokemonId } = opts;
  if (parseDexNumber(pokemon.dexNumber) !== 898 || !hasActiveAbility(pokemon, 'as-one', 'sintonia-equina')) {
    return {};
  }
  const options: Record<string, string> = {};
  for (const candidate of Object.values(state.participants)) {
    if (candidate.team !== participant.team || !candidate.active || !candidate.pokemonId) continue;
    const card = cardsByPokemonId[candidate.pokemonId];
    const dex = parseDexNumber(card?.dexNumber);
    if (!card || (card.hpCurrent ?? 0) <= 0 || (dex !== 896 && dex !== 897)) continue;

    (pokemon.abilities ?? []).forEach((primary, firstIdx) => {
      if (hasActiveAbility({ abilities: [{ ...primary, isActive: true }] }, 'as-one', 'sintonia-equina')) {
        return;
      }
      (card.abilities ?? []).forEach((partner, secondIdx) => {
        options[`${candidate.key}|${firstIdx}|${secondIdx}`] =
          `${candidate.name} · ${primary.name ?? ''} + ${partner.name ?? ''}`;
      });
    });
  }
  return options;
}

/** Pure port of pokelar_battle_apply_fusion (battle_identity_abilities.php:280-305). */
export function planApplyFusion(opts: {
  state: IdentityTransitionState;
  participant: IdentityParticipant;
  pokemon: IdentityCard;
  choice: string;
  cardsByPokemonId: Readonly<Record<number, IdentityCard | undefined>>;
}): FusionApplyResult {
  const { state, participant, pokemon, choice, cardsByPokemonId } = opts;
  const options = buildFusionOptions({ state, participant, pokemon, cardsByPokemonId });
  if (!Object.hasOwn(options, choice)) {
    return { ok: false, message: 'Il Pokémon alleato o le abilità non sono più disponibili.' };
  }
  const [allyKey, firstStr, secondStr] = choice.split('|', 3);
  const firstIdx = Number(firstStr);
  const secondIdx = Number(secondStr);
  const ally = state.participants[allyKey];
  const card = ally?.pokemonId ? cardsByPokemonId[ally.pokemonId] : undefined;
  if (!ally || !card) {
    return { ok: false, message: 'Il Pokémon alleato o le abilità non sono più disponibili.' };
  }
  const form: 'calyrex-ice-rider' | 'calyrex-shadow-rider' =
    parseDexNumber(card.dexNumber) === 896 ? 'calyrex-ice-rider' : 'calyrex-shadow-rider';

  const movesMap: Record<string, IdentityMoveEntry> = {};
  for (const component of [pokemon, card]) {
    for (const move of component.moves ?? []) {
      if (!move.isLearned) continue;
      const moveKey = String(move.moveId ?? `custom-${move.id}`);
      if (!Object.hasOwn(movesMap, moveKey)) {
        movesMap[moveKey] = { ...move };
      }
    }
  }

  const idKey = String(pokemon.dbId ?? participant.pokemonId ?? 0);
  const nextTransformations = {
    ...(state.transformations ?? {}),
    [idKey]: { moves: Object.values(movesMap) },
  };
  const nextAbilityOverrides = {
    ...(state.abilityOverrides ?? {}),
    [idKey]: [
      { ...(pokemon.abilities?.[firstIdx] ?? {}), isActive: true },
      { ...(card.abilities?.[secondIdx] ?? {}), isActive: true },
    ],
  };
  const nextCombatEffects = cloneCombatEffects(state.combatEffects);
  nextCombatEffects[participant.key] = {
    ...(nextCombatEffects[participant.key] ?? {}),
    fusionUsed: true,
  };
  const nextParticipants = cloneParticipants(state.participants);
  nextParticipants[allyKey] = { ...nextParticipants[allyKey], active: false };

  return {
    ok: true,
    form,
    allyKey,
    nextParticipants,
    nextCombatEffects,
    nextTransformations,
    nextAbilityOverrides,
  };
}
