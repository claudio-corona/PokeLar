import { TYPE_CHART, statusSlug } from './battle-rules.ts';
import {
  heldItemChoices,
  type HeldChoiceMenu,
  type HeldChoiceMove,
} from './battle-held-event-helpers.ts';
import { heldItemFromCard } from './battle-held-unit-split.ts';
import { isBattleItemRestricted, type ItemHistoryState } from './battle-item-history.ts';
import type { HeldEffect } from './battle-held-passives.ts';

/**
 * Pure TypeScript port of:
 * - pokelar_battle_inherited_abilities (public/api/battle_identity_abilities.php:196-200)
 * - pokelar_battle_ability_choices (public/api/battle_effects.php:1399-1539)
 *
 * Reuses heldItemChoices (battle-held-event-helpers.ts), heldItemFromCard
 * (battle-held-unit-split.ts), isBattleItemRestricted (battle-item-history.ts),
 * TYPE_CHART and statusSlug (battle-rules.ts).
 *
 * Zero D1/R2/network/filesystem/implicit RNG/clock access. Never mutates inputs.
 * Callers pass `nowUnixSeconds` explicitly when inherited abilities are checked.
 */

export type AbilityChoiceMenu = HeldChoiceMenu & {
  numeric?: boolean;
};

export type AbilityChoiceEntry = string | {
  slug?: string;
  name?: string;
  nameEn?: string;
  isActive?: boolean;
};

export type InheritedAbilityEntry = {
  expiresAt?: number;
  ability?: {
    slug?: string;
    name?: string;
    nameEn?: string;
  } | null;
};

export type AbilityChoicePokemon = {
  dbId?: number | null;
  dexNumber?: number | string | null;
  species?: string | null;
  hpCurrent?: number | null;
  hpMax?: number | null;
  abilities?: readonly AbilityChoiceEntry[];
  battleProfile?: {
    battleInheritedAbilities?: Readonly<Record<string, InheritedAbilityEntry>>;
    [key: string]: unknown;
  };
  moves?: readonly HeldChoiceMove[];
  heldItemName?: string;
  heldItemId?: number | null;
  heldInventoryId?: number | null;
  inventoryOwner?: number | null;
  trainerId?: number | null;
  originalHolder?: number | null;
  _heldChargeMoves?: Readonly<Record<string, string>>;
  _heldEffects?: readonly HeldEffect[];
  stats?: Readonly<Record<string, unknown>>;
  socialStats?: Readonly<Record<string, unknown>>;
  derived?: Readonly<Record<string, unknown>>;
};

export type AbilityChoiceParticipant = {
  key: string;
  name: string;
  team?: string;
  active?: boolean;
  pokemonId?: number | null;
  trainerId?: number | null;
};

export type AbilityChoiceCombatEffect = {
  enteredRound?: number | null;
  actedRound?: number | null;
  noGuardRound?: number | null;
  stanceRound?: number | null;
  teraShiftRound?: number | null;
  commanderOptions?: Readonly<Record<string, string>>;
  fusionUsed?: boolean;
  fusionOptions?: Readonly<Record<string, string>>;
  hospitalityUsed?: boolean;
  hospitalityOptions?: Readonly<Record<string, string>>;
  schoolingDue?: number | boolean | null;
  schoolingCancelled?: boolean;
  coreApplied?: boolean;
  recycleBerryRound?: number | null;
  cudChew?: readonly { name: string; [key: string]: unknown }[];
  gluttonyLocked?: boolean;
  gluttonyOptions?: Readonly<Record<string, string>>;
  danceRound?: number | null;
  dance?: { name: string; options: Readonly<Record<string, string>> } | null;
  escapeOptions?: Readonly<Record<string, string>>;
  illusionUsed?: boolean;
  illusionOptions?: readonly { id: number | string; name: string }[];
  imposterUsed?: boolean;
  imposterOptions?: Readonly<Record<string, string>>;
  symbiosisOptions?: Readonly<Record<string, string>>;
  magicianChoices?: Readonly<Record<string, string>>;
  healerRound?: number | null;
  healerOptions?: Readonly<Record<string, string>>;
  abilityStats?: Readonly<Record<string, unknown>>;
  copiedAlly?: unknown;
  gorillaMove?: unknown;
  frisk?: unknown;
  forewarn?: unknown;
  snowChoice?: unknown;
};

export type AbilityChoiceState = Pick<ItemHistoryState, 'fieldHasItemRestriction' | 'itemEmbargo'> & {
  round: number;
  turnSequence?: number;
  combatEffects?: Readonly<Record<string, AbilityChoiceCombatEffect>>;
  conditions?: Readonly<Record<string, Readonly<Record<string, { origin?: string; earlyBirdTurns?: number; [key: string]: unknown }>>>>;
  usedBerries?: Readonly<Record<string, { name: string; [key: string]: unknown }>>;
  participants?: Readonly<Record<string, AbilityChoiceParticipant>>;
};

function hasAbility(pokemon: Pick<AbilityChoicePokemon, 'abilities'>, ...slugs: string[]): boolean {
  const wanted = new Set(slugs.map((s) => statusSlug(s)));
  for (const ab of pokemon.abilities ?? []) {
    if (typeof ab === 'string') {
      if (wanted.has(statusSlug(ab))) return true;
      continue;
    }
    if (ab.isActive === false) continue;
    const candidates = [ab.slug, ab.name, ab.nameEn].filter(Boolean) as string[];
    if (candidates.some((c) => wanted.has(statusSlug(c)))) return true;
  }
  return false;
}

function parseDexNumber(raw: number | string | null | undefined): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  const cleaned = String(raw ?? '').replace(/^#+/u, '').trim();
  const n = Number.parseInt(cleaned, 10);
  return Number.isFinite(n) ? n : 0;
}

function hasNonEmptyRecord(rec: Readonly<Record<string, unknown>> | undefined): boolean {
  return Boolean(rec && Object.keys(rec).length > 0);
}

/**
 * Pure port of pokelar_battle_inherited_abilities (battle_identity_abilities.php:196-200).
 * Callers pass `nowUnixSeconds` explicitly (no implicit clock lookup).
 */
export function getActiveInheritedAbilities(
  battleProfile: AbilityChoicePokemon['battleProfile'],
  nowUnixSeconds: number,
): Record<string, InheritedAbilityEntry> {
  const out: Record<string, InheritedAbilityEntry> = {};
  for (const [slug, entry] of Object.entries(battleProfile?.battleInheritedAbilities ?? {})) {
    if (entry && (entry.expiresAt ?? 0) > nowUnixSeconds && entry.ability) {
      out[slug] = entry;
    }
  }
  return out;
}

/**
 * Pure port of pokelar_battle_ability_choices (battle_effects.php:1399-1539).
 */
export function buildAbilityChoices(opts: {
  state: AbilityChoiceState;
  participant: AbilityChoiceParticipant;
  pokemon: AbilityChoicePokemon;
  nowUnixSeconds: number;
}): Record<string, AbilityChoiceMenu> {
  const { state, participant, pokemon, nowUnixSeconds } = opts;
  if (!participant.active || (pokemon.hpCurrent ?? 0) <= 0) return {};

  const record = state.combatEffects?.[participant.key] ?? {};
  const entryRound = (record.enteredRound ?? null) === state.round;
  const turnSeq = state.turnSequence ?? 0;
  const options: Record<string, AbilityChoiceMenu> = { ...heldItemChoices(pokemon) };

  if (
    hasAbility(pokemon, 'no-guard', 'nullodifesa') &&
    turnSeq === 0 &&
    (record.actedRound ?? null) !== state.round &&
    (record.noGuardRound ?? null) !== state.round
  ) {
    options['no-guard'] = {
      label: 'Nullodifesa · rinuncia alle difese del round',
      options: {},
    };
  }

  const dex = parseDexNumber(pokemon.dexNumber);
  if (
    dex === 681 &&
    !turnSeq &&
    (record.actedRound ?? null) !== state.round &&
    (record.stanceRound ?? null) !== state.round &&
    hasAbility(pokemon, 'stance-change', 'accendilotta')
  ) {
    options['stance-change'] = {
      label: 'Accendilotta · scegli la forma',
      options: { shield: 'Forma Scudo', blade: 'Forma Spada' },
    };
  }

  if (
    dex === 1024 &&
    state.round > 1 &&
    !turnSeq &&
    (record.actedRound ?? null) !== state.round &&
    (record.teraShiftRound ?? null) !== state.round &&
    hasAbility(pokemon, 'tera-shift', 'teramorfosi')
  ) {
    options['tera-shift'] = {
      label: 'Teramorfosi',
      options: { keep: 'Mantieni la forma', transform: 'Forma Teracristal' },
    };
  }

  const inherited = getActiveInheritedAbilities(pokemon.battleProfile, nowUnixSeconds);
  const inheritedEntries = Object.entries(inherited);
  if (inheritedEntries.length > 1) {
    const choices: Record<string, string> = {};
    for (const [slug, entry] of inheritedEntries) {
      choices[slug] = entry.ability?.name ?? entry.ability?.nameEn ?? slug;
    }
    options['power-of-alchemy'] = {
      label: 'Forza Chimica · scegli l’abilità attiva',
      options: choices,
    };
  }

  if (hasNonEmptyRecord(record.commanderOptions) && hasAbility(pokemon, 'commander', 'torre-di-comando')) {
    options.commander = {
      label: 'Torre di Comando · scegli Dondozo',
      options: { ...(record.commanderOptions as Record<string, string>) },
    };
  }

  if (
    !record.fusionUsed &&
    hasNonEmptyRecord(record.fusionOptions) &&
    hasAbility(pokemon, 'as-one', 'sintonia-equina')
  ) {
    options['as-one'] = {
      label: 'Sintonia Equina · scegli alleato e abilità',
      options: { ...(record.fusionOptions as Record<string, string>) },
    };
  }

  if (hasAbility(pokemon, 'run-away', 'fugafacile')) {
    options['run-away'] = {
      label: 'Fugafacile · dadi bonus alla prossima fuga',
      options: {},
      numeric: true,
    };
  }

  const sleep = state.conditions?.[participant.key]?.sleep;
  if (
    sleep &&
    Object.keys(sleep).length > 0 &&
    sleep.earlyBirdTurns === undefined &&
    statusSlug(String(sleep.origin ?? '')) !== 'riposo' &&
    hasAbility(pokemon, 'early-bird', 'sveglialampo')
  ) {
    options['early-bird'] = {
      label: 'Sveglialampo · turni di sonno residui prima di dimezzarli',
      options: {},
      numeric: true,
    };
  }

  if (
    entryRound &&
    !record.hospitalityUsed &&
    hasNonEmptyRecord(record.hospitalityOptions) &&
    hasAbility(pokemon, 'hospitality', 'ospitalita')
  ) {
    options.hospitality = {
      label: 'Ospitalità · cura danni normali spendendo 1 Volontà',
      options: { ...(record.hospitalityOptions as Record<string, string>) },
    };
  }

  const hpCur = pokemon.hpCurrent ?? 0;
  const hpMax = pokemon.hpMax ?? 0;
  if (
    dex === 746 &&
    !record.schoolingDue &&
    !record.schoolingCancelled &&
    hpCur * 2 <= hpMax &&
    !statusSlug(pokemon.species ?? '').includes('school') &&
    hasAbility(pokemon, 'schooling', 'banco')
  ) {
    options.schooling = {
      label: 'Banco · round di attesa in base alla distanza dal mare',
      options: {},
      numeric: true,
    };
  }

  if (
    dex === 774 &&
    !record.coreApplied &&
    hpCur * 2 <= hpMax &&
    !statusSlug(pokemon.species ?? '').includes('core') &&
    hasAbility(pokemon, 'shields-down', 'scudosoglia')
  ) {
    options['shields-down'] = {
      label: 'Scudosoglia · colore del nucleo',
      options: {
        red: 'Rosso',
        orange: 'Arancione',
        yellow: 'Giallo',
        green: 'Verde',
        blue: 'Blu',
        indigo: 'Indaco',
        violet: 'Viola',
      },
    };
  }

  if ((record.recycleBerryRound ?? null) === state.round && hasNonEmptyRecord(state.usedBerries)) {
    const berryOpts: Record<string, string> = {};
    for (const [slug, berry] of Object.entries(state.usedBerries ?? {})) {
      berryOpts[slug] = berry.name;
    }
    options['recycle-berry'] = {
      label: 'Riciclo · scegli la Bacca per Ruminante',
      options: berryOpts,
    };
  }

  if (
    !isBattleItemRestricted(state, participant) &&
    record.cudChew &&
    record.cudChew.length > 0 &&
    hasAbility(pokemon, 'cud-chew', 'ruminante')
  ) {
    const choices: Record<string, string> = {};
    record.cudChew.forEach((berry, index) => {
      choices[String(index)] = berry.name;
    });
    options['cud-chew'] = {
      label: 'Ruminante · riattiva l’effetto della Bacca',
      options: choices,
    };
  }

  if (
    entryRound &&
    !record.gluttonyLocked &&
    !turnSeq &&
    (record.actedRound ?? null) !== state.round &&
    hasNonEmptyRecord(record.gluttonyOptions) &&
    hasAbility(pokemon, 'gluttony', 'voracita')
  ) {
    options.gluttony = {
      label: 'Voracità · aggiungi una Bacca tenuta',
      options: { ...(record.gluttonyOptions as Record<string, string>) },
    };
  }

  if ((record.danceRound ?? null) === state.round && record.dance && hasAbility(pokemon, 'dancer', 'sincrodanza')) {
    options.dancer = {
      label: `Sincrodanza · ${record.dance.name}`,
      options: { ...record.dance.options },
    };
  }

  if (hasNonEmptyRecord(record.escapeOptions)) {
    options['escape-replacement'] = {
      label: 'Scegli il Pokémon che entra in campo',
      options: { ...(record.escapeOptions as Record<string, string>) },
    };
  }

  if (
    entryRound &&
    !record.illusionUsed &&
    record.illusionOptions &&
    record.illusionOptions.length > 0 &&
    hasAbility(pokemon, 'illusion', 'illusione')
  ) {
    const choices: Record<string, string> = {};
    for (const entry of record.illusionOptions) {
      choices[String(entry.id)] = entry.name;
    }
    options.illusion = {
      label: 'Illusione · scegli l’apparenza',
      options: choices,
    };
  }

  if (
    entryRound &&
    !record.imposterUsed &&
    hasNonEmptyRecord(record.imposterOptions) &&
    hasAbility(pokemon, 'imposter', 'sosia')
  ) {
    options.imposter = {
      label: 'Sosia · scegli il Pokémon da copiare',
      options: { ...(record.imposterOptions as Record<string, string>) },
    };
  }

  if (
    hasNonEmptyRecord(record.symbiosisOptions) &&
    heldItemFromCard(pokemon) &&
    hasAbility(pokemon, 'symbiosis', 'simbiosi')
  ) {
    options.symbiosis = {
      label: 'Simbiosi · consegna lo strumento',
      options: { ...(record.symbiosisOptions as Record<string, string>) },
    };
  }

  if (hasNonEmptyRecord(record.magicianChoices) && hasAbility(pokemon, 'magician', 'prestigiatore')) {
    options.magician = {
      label: 'Prestigiatore · scambia gli strumenti',
      options: { ...(record.magicianChoices as Record<string, string>) },
    };
  }

  if (hasAbility(pokemon, 'ripen', 'maturazione')) {
    options.ripen = {
      label: 'Maturazione · PS curati dalla Bacca',
      options: {},
      numeric: true,
    };
  }

  for (const [ability, label] of [
    ['heavy-metal', 'Metalpesante'],
    ['light-metal', 'Metalleggero'],
  ] as const) {
    if (hasAbility(pokemon, ability, statusSlug(label))) {
      options[ability] = {
        label: `${label} · peso effettivo in kg`,
        options: {},
        numeric: true,
      };
    }
  }

  if ((record.healerRound ?? null) === state.round && hasAbility(pokemon, 'healer', 'curacuore')) {
    options.healer = {
      label: 'Curacuore · scegli il problema di stato',
      options: { ...(record.healerOptions ?? {}) },
    };
  }

  if (entryRound && !record.abilityStats?.download && hasAbility(pokemon, 'download')) {
    options.download = {
      label: 'Download',
      options: { str: 'Forza +1', spe: 'Speciale +1' },
    };
  }

  if (entryRound && !record.copiedAlly && hasAbility(pokemon, 'costar', 'coprotagonismo')) {
    const allies: Record<string, string> = {};
    for (const member of Object.values(state.participants ?? {})) {
      if (
        !member.active ||
        !member.pokemonId ||
        member.key === participant.key ||
        member.team !== participant.team
      ) {
        continue;
      }
      allies[member.key] = member.name;
    }
    if (Object.keys(allies).length > 0) {
      options.costar = {
        label: 'Coprotagonismo · copia gli aumenti',
        options: allies,
      };
    }
  }

  if (!record.gorillaMove && hasAbility(pokemon, 'gorilla-tactics', 'vigorilla')) {
    const moveOpts: Record<string, string> = {};
    for (const move of pokemon.moves ?? []) {
      if (move.isLearned && move.id !== undefined) {
        moveOpts[String(move.id)] = String(move.name ?? move.id);
      }
    }
    if (Object.keys(moveOpts).length > 0) {
      options['gorilla-tactics'] = {
        label: 'Vigorilla · scegli la mossa della lotta',
        options: moveOpts,
      };
    }
  }

  if (entryRound && participant.trainerId) {
    const enemies: Record<string, string> = {};
    for (const member of Object.values(state.participants ?? {})) {
      if (!member.active || !member.pokemonId || member.team === participant.team) continue;
      enemies[member.key] = member.name;
    }
    if (Object.keys(enemies).length > 0) {
      if (!record.frisk && hasAbility(pokemon, 'frisk', 'indagine')) {
        options.frisk = {
          label: 'Indagine · rivela lo strumento all’Allenatore',
          options: enemies,
        };
      }
      if (!record.forewarn && hasAbility(pokemon, 'forewarn', 'premonizione')) {
        options.forewarn = {
          label: 'Premonizione · rivela la mossa più forte all’Allenatore',
          options: enemies,
        };
      }
    }
  }

  if (entryRound && !record.snowChoice && hasAbility(pokemon, 'snow-warning', 'scendineve')) {
    options['snow-warning'] = {
      label: 'Scendineve',
      options: { snow: 'Neve', hail: 'Grandine' },
    };
  }

  if (hasAbility(pokemon, 'multitype', 'multitipo') && dex === 493) {
    const typeOpts: Record<string, string> = {};
    for (const [key, entry] of Object.entries(TYPE_CHART)) {
      typeOpts[key] = entry.name;
    }
    options.multitype = {
      label: 'Multitipo',
      options: typeOpts,
    };
  }

  return options;
}
