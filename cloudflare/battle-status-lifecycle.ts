import {
  BATTLE_CONDITIONS,
  rollBattlePool,
  statusKeyFromLabel,
  statusSlug,
  type BattleRoll,
  typeKey,
} from './battle-rules.ts';
import { fieldWeatherSlug } from './battle-field-profiles.ts';
import { isManualDamageAllowed } from './battle-item-held-round.ts';

/**
 * Pure TypeScript port of status immunity, status damage, weather blocking,
 * end-of-round status/weather/ability ticks and status recovery trials from:
 * - public/api/battle_rules.php:
 *   - pokelar_battle_status_immune (lines 366-389)
 *   - pokelar_battle_status_damage (lines 391-394)
 *   - pokelar_battle_end_round_effects (lines 522-633)
 *   - pokelar_battle_recover_status (lines 635-690)
 * - public/api/battle_effects.php:
 *   - pokelar_battle_weather_damage_blocked (lines 632-637)
 * - public/api/battle_move_timing.php:
 *   - pokelar_battle_ongoing_tick (lines 228-243)
 *
 * Reuses BATTLE_CONDITIONS, statusKeyFromLabel, statusSlug, typeKey,
 * rollBattlePool (battle-rules.ts), fieldWeatherSlug (battle-field-profiles.ts),
 * and isManualDamageAllowed (battle-item-held-round.ts).
 *
 * Zero D1/R2/network/filesystem/implicit RNG/clock access. Never mutates inputs.
 * Callers inject dice faces / shed-skin picks deterministically.
 */

export type StatusAbility = string | {
  slug?: string;
  name?: string;
  nameEn?: string;
  isActive?: boolean;
};

export type StatusLifecyclePokemon = {
  dbId?: number | null;
  hpCurrent: number;
  hpMax?: number;
  types?: string | null;
  abilities?: readonly StatusAbility[];
  statusCondition?: string | null;
  ignoreStatusImmunity?: boolean;
  ignorePoisonImmunity?: boolean;
  _heldEffects?: readonly { kind: string; [key: string]: unknown }[];
  heldItemName?: string;
  stats?: Readonly<Record<string, number>>;
  derived?: Readonly<Record<string, number>>;
  socialStats?: Readonly<Record<string, number>>;
  loyalty?: number;
};

export type StatusLifecycleParticipant = {
  key: string;
  name: string;
  team?: string;
  active?: boolean;
  pokemonId?: number | null;
  trainerId?: number | null;
};

export type StatusConditionMeta = {
  corroded?: boolean;
  bypassedImmunity?: boolean;
  elapsed?: number;
  poisonHealRounds?: number;
  origin?: string;
  successes?: number;
  lastTest?: string;
  clearTurn?: number;
  [key: string]: unknown;
};

export type OngoingDamageRecord = {
  dice: number;
  remaining: number;
  lastTickRound?: number | null;
  extraFlatDamage?: { types?: readonly string[]; amount: number };
};

export type StatusFieldEffect = {
  kind?: string;
  name?: string;
  team?: string;
  protectedKey?: string | null;
  healingActive?: boolean;
  fieldRule?: unknown;
};

export type StatusLifecycleState = {
  round: number;
  turnSequence?: number;
  activeKey?: string | null;
  airLock?: boolean;
  weather?: string | null;
  terrainSuppressed?: boolean;
  effects?: Readonly<Record<string, StatusFieldEffect>>;
  healing?: Readonly<Record<string, number>>;
  pending?: Readonly<Record<string, unknown>>;
  participants: Readonly<Record<string, StatusLifecycleParticipant>>;
  conditions?: Readonly<Record<string, Readonly<Record<string, StatusConditionMeta>>>>;
  combatEffects?: Readonly<Record<string, {
    perishBodyRound?: number | null;
    ongoingDamage?: OngoingDamageRecord | null;
    healerRound?: number | null;
    healerOptions?: Record<string, string>;
    [key: string]: unknown;
  }>>;
  closeout?: Readonly<Record<string, { nightmare?: boolean; [key: string]: unknown }>>;
};

export type StatusTickRoller = (pool: number, label: string) => readonly number[];

export type EndRoundMemberResult = {
  key: string;
  name: string;
  effects: Record<string, number>;
  healing: number;
  cures: string[];
  netHpDelta: number;
  nextStatusCondition: string | null;
  ongoingRoll: BattleRoll | null;
  lethalAllowed: boolean;
};

export type EndRoundEffectsPlan = {
  results: EndRoundMemberResult[];
  nextConditions: Record<string, Record<string, StatusConditionMeta>>;
  nextCombatEffects: Record<string, Record<string, unknown>>;
};

export type RecoverStatusError = {
  code:
    | 'not_active_turn'
    | 'invalid_condition'
    | 'pokemon_cannot_test'
    | 'condition_absent'
    | 'already_tested_turn'
    | 'roll_required';
  message: string;
};

export type RecoverStatusResult =
  | {
      ok: true;
      cleared: boolean;
      clearTurnOnly: boolean;
      total: number;
      target: number;
      nightmareDamage: number;
      nextStatusCondition: string | null;
      nextConditions: Record<string, Record<string, StatusConditionMeta>>;
      nextCloseout: Record<string, Record<string, unknown>>;
      roll: BattleRoll;
      event: {
        kind: 'condition_check' | 'resolve';
        key: string;
        trainerId?: number | null;
        decision?: 'confirm';
        public: false;
        countsAction?: boolean;
        actionKind?: 'move' | 'condition_check';
        actionTurn?: number;
        roll: BattleRoll;
        label: string;
      };
    }
  | { ok: false; error: RecoverStatusError };

function hasAbility(pokemon: Pick<StatusLifecyclePokemon, 'abilities'>, ...slugs: string[]): boolean {
  const wanted = new Set(slugs.map((s) => statusSlug(s)));
  for (const ab of pokemon.abilities ?? []) {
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

function splitTypes(raw: string | null | undefined): string[] {
  const out: string[] = [];
  for (const token of String(raw ?? '').split(/[\s/,;|]+/u)) {
    const key = typeKey(token);
    if (key) out.push(key);
  }
  return out;
}

function hasType(pokemon: Pick<StatusLifecyclePokemon, 'types'>, wanted: string): boolean {
  return splitTypes(pokemon.types).includes(wanted);
}

function splitStatuses(raw: string | null | undefined): string[] {
  return String(raw ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function activeTerrainType(state: Pick<StatusLifecycleState, 'terrainSuppressed' | 'effects'>): string | null {
  if (state.terrainSuppressed) return null;
  const entries = Object.values(state.effects ?? {});
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const ef = entries[i];
    if (ef?.kind !== 'Terreno') continue;
    const slug = statusSlug(ef.name ?? '');
    if (slug === 'campo-elettrico') return 'electric';
    if (slug === 'campo-erboso') return 'grass';
    if (slug === 'campo-psichico') return 'psychic';
    if (slug === 'campo-nebbioso') return 'fairy';
    return null;
  }
  return null;
}

function activeWeatherSlug(
  state: Pick<StatusLifecycleState, 'airLock' | 'effects' | 'weather'>,
  pokemon: StatusLifecyclePokemon,
): string {
  if (state.airLock || hasAbility(pokemon, 'cloud-nine', 'antimeteo')) return '';
  let found = '';
  const entries = Object.values(state.effects ?? {});
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const ef = entries[i];
    if (ef?.kind === 'Meteo') {
      found = statusSlug(fieldWeatherSlug(ef.name ?? ''));
      break;
    }
  }
  if (!found && state.weather) {
    found = statusSlug(fieldWeatherSlug(state.weather));
  }
  const ignoresWeather = (pokemon._heldEffects ?? []).some((e) => e.kind === 'ignoreWeatherEffects');
  if (ignoresWeather && (found === 'sole-cocente' || found === 'pioggia' || found === 'grandine')) {
    return '';
  }
  return found;
}

/** Pure port of pokelar_battle_status_immune (battle_rules.php:366-389). */
export function isStatusImmune(pokemon: StatusLifecyclePokemon, kind: string): boolean {
  if (pokemon.ignoreStatusImmunity) return false;
  if (hasAbility(pokemon, 'comatose', 'sonno-assoluto') && Object.hasOwn(BATTLE_CONDITIONS, kind)) {
    return true;
  }
  if ((kind === 'poison' || kind === 'toxic') && pokemon.ignorePoisonImmunity) return false;
  const types: readonly string[] =
    kind === 'poison' || kind === 'toxic'
      ? ['poison', 'steel']
      : kind === 'burn' || kind === 'majorBurn' || kind === 'severeBurn'
        ? ['fire']
        : kind === 'freeze'
          ? ['ice']
          : kind === 'paralysis'
            ? ['electric']
            : [];
  if (types.some((t) => hasType(pokemon, t))) return true;
  const abilities: readonly string[] =
    kind === 'burn' || kind === 'majorBurn' || kind === 'severeBurn'
      ? ['water-veil', 'idrovelo', 'thermal-exchange', 'termoscambio']
      : kind === 'freeze'
        ? ['magma-armor', 'magmascudo']
        : kind === 'paralysis'
          ? ['limber', 'scioltezza']
          : kind === 'sleep'
            ? ['insomnia', 'insonnia', 'vital-spirit', 'spiritovivo']
            : kind === 'confusion'
              ? ['own-tempo', 'mente-locale']
              : kind === 'flinch'
                ? ['inner-focus', 'forza-interiore']
                : kind === 'attraction'
                  ? ['oblivious', 'indifferenza']
                  : [];
  return abilities.length > 0 && hasAbility(pokemon, ...abilities);
}

/** Pure port of pokelar_battle_status_damage (battle_rules.php:391-394). */
export function computeStatusDamage(kind: string, rounds: number): number {
  const spec = BATTLE_CONDITIONS[kind];
  if (!spec) return 0;
  return spec.damage + rounds * spec.growth;
}

/** Pure port of pokelar_battle_weather_damage_blocked (battle_effects.php:632-637). */
export function isWeatherDamageBlocked(pokemon: StatusLifecyclePokemon, weather: string): boolean {
  if (hasAbility(pokemon, 'overcoat', 'copricapo', 'magic-guard', 'magicscudo', 'wonder-guard', 'magidifesa')) {
    return true;
  }
  if (weather === 'tempesta-di-sabbia' && hasAbility(pokemon, 'sand-rush', 'remasabbia', 'sand-force', 'silicoforza', 'sand-veil', 'sabbiavelo')) {
    return true;
  }
  if (
    (weather === 'bufera' || weather === 'grandine') &&
    hasAbility(pokemon, 'slush-rush', 'spalaneve', 'ice-body', 'corpogelo', 'snow-cloak', 'mantelneve')
  ) {
    return true;
  }
  return false;
}

function cloneConditions(
  src: StatusLifecycleState['conditions'],
): Record<string, Record<string, StatusConditionMeta>> {
  const out: Record<string, Record<string, StatusConditionMeta>> = {};
  for (const [k, byKind] of Object.entries(src ?? {})) {
    out[k] = {};
    for (const [kind, meta] of Object.entries(byKind ?? {})) {
      out[k][kind] = { ...meta };
    }
  }
  return out;
}

function cloneCombatEffects(
  src: StatusLifecycleState['combatEffects'],
): Record<string, Record<string, unknown>> {
  const out: Record<string, Record<string, unknown>> = {};
  for (const [k, v] of Object.entries(src ?? {})) {
    out[k] = {
      ...v,
      ...(v.ongoingDamage ? { ongoingDamage: { ...v.ongoingDamage } } : {}),
      ...(v.healerOptions ? { healerOptions: { ...v.healerOptions } } : {}),
    };
  }
  return out;
}

/** Pure port of pokelar_battle_end_round_effects (battle_rules.php:522-633). */
export function planEndRoundEffects(opts: {
  state: StatusLifecycleState;
  cardsByPokemonId: Readonly<Record<number, StatusLifecyclePokemon | undefined>>;
  ongoingRoller?: StatusTickRoller | null;
  shedSkinChoices?: Readonly<Record<string, string | null>>;
}): EndRoundEffectsPlan {
  const { state, cardsByPokemonId } = opts;
  const nextConditions = cloneConditions(state.conditions);
  const nextCombatEffects = cloneCombatEffects(state.combatEffects);
  const results: EndRoundMemberResult[] = [];

  const badDreams = Object.values(state.participants).some((p) => {
    if (!p.active || !p.pokemonId) return false;
    const card = cardsByPokemonId[p.pokemonId];
    return Boolean(card && card.hpCurrent > 0 && hasAbility(card, 'bad-dreams', 'sogniamari'));
  });

  for (const [key, participant] of Object.entries(state.participants)) {
    if (!participant.active || !participant.pokemonId) continue;
    const pokemon = cardsByPokemonId[participant.pokemonId];
    if (!pokemon || pokemon.hpCurrent <= 0) continue;

    const weather = activeWeatherSlug(state, pokemon);
    const damage: Record<string, number> = {};
    let healing = 0;
    let cures: string[] = [];
    let ongoingRoll: BattleRoll | null = null;

    const ongoing = nextCombatEffects[key]?.ongoingDamage as OngoingDamageRecord | undefined;
    if (ongoing && ongoing.remaining > 0 && ongoing.lastTickRound !== state.round) {
      const updated: OngoingDamageRecord = { ...ongoing, lastTickRound: state.round };
      if (opts.ongoingRoller) {
        const faces = [...opts.ongoingRoller(updated.dice, 'Danno continuato')];
        ongoingRoll = rollBattlePool({
          mode: 'physical',
          faces,
          pool: updated.dice,
          formula: 'Danno continuato',
        });
        let amount = 0;
        if (isManualDamageAllowed(pokemon.abilities, 'ongoing')) {
          amount = ongoingRoll.successes;
          for (const type of updated.extraFlatDamage?.types ?? []) {
            if (hasType(pokemon, type)) {
              amount += updated.extraFlatDamage?.amount ?? 0;
              break;
            }
          }
        }
        if (amount > 0) damage['Danno continuato'] = amount;
      }
      updated.remaining -= 1;
      if (updated.remaining <= 0) {
        delete nextCombatEffects[key].ongoingDamage;
      } else {
        nextCombatEffects[key].ongoingDamage = updated;
      }
    }

    const rawStatuses = splitStatuses(pokemon.statusCondition);
    const uniqueKinds = [...new Set(rawStatuses.map((s) => statusKeyFromLabel(s)).filter(Boolean))];
    const poisonHeal = hasAbility(pokemon, 'poison-heal', 'velencura');

    for (const kind of uniqueKinds) {
      const meta = nextConditions[key]?.[kind] ?? {};
      if (poisonHeal && (kind === 'poison' || kind === 'toxic')) {
        healing = 1;
        const rounds = (meta.poisonHealRounds ?? 0) + 1;
        if (!nextConditions[key]) nextConditions[key] = {};
        nextConditions[key][kind] = { ...meta, poisonHealRounds: rounds };
        if (rounds >= 3) cures.push(kind);
        continue;
      }
      const bypassed = Boolean(meta.corroded || meta.bypassedImmunity);
      if (
        (!bypassed && isStatusImmune(pokemon, kind)) ||
        hasAbility(pokemon, 'magic-guard', 'magicscudo') ||
        ((kind === 'burn' || kind === 'majorBurn') &&
          hasAbility(pokemon, 'water-bubble', 'bolladacqua', 'heatproof', 'antifuoco')) ||
        ((kind === 'poison' || kind === 'toxic') &&
          !bypassed &&
          hasAbility(pokemon, 'immunity', 'immunita'))
      ) {
        continue;
      }
      const rounds = meta.elapsed ?? 0;
      const amount = computeStatusDamage(kind, rounds);
      if (amount > 0) {
        damage[kind] = amount;
        if (!nextConditions[key]) nextConditions[key] = {};
        nextConditions[key][kind] = { ...meta, elapsed: rounds + 1 };
      }
    }

    const covered = Object.values(state.effects ?? {}).some(
      (ef) =>
        ef.kind === 'Copertura' &&
        (statusSlug(ef.name ?? '') === 'riparo-completo' ||
          statusSlug(ef.name ?? '') === 'copertura-completa') &&
        ((ef.team ?? '') === '' || ef.team === participant.team) &&
        (!ef.protectedKey || ef.protectedKey === participant.key),
    );
    const weatherBlocked = isWeatherDamageBlocked(pokemon, weather);
    if (
      !covered &&
      !weatherBlocked &&
      (((weather === 'bufera' || weather === 'grandine') && !hasType(pokemon, 'ice')) ||
        (weather === 'tempesta-di-sabbia' &&
          !hasType(pokemon, 'rock') &&
          !hasType(pokemon, 'ground') &&
          !hasType(pokemon, 'steel')))
    ) {
      damage[weather] = 1;
    }
    if (weather === 'sole-cocente' && !weatherBlocked && hasAbility(pokemon, 'dry-skin', 'pellearsa')) {
      damage.Pellearsa = 1;
    }
    if (weather === 'sole-cocente' && !weatherBlocked && hasAbility(pokemon, 'solar-power', 'solarpotere')) {
      damage.Solarpotere = 1;
    }

    const perishRound = nextCombatEffects[key]?.perishBodyRound;
    if (typeof perishRound === 'number' && perishRound <= state.round) {
      if (!hasAbility(pokemon, 'magic-guard', 'wonder-guard')) {
        damage.Ultimotocco = pokemon.hpCurrent;
      }
      delete nextCombatEffects[key].perishBodyRound;
    }

    const terrain = state.effects?.['managed-terrain'];
    if (
      terrain &&
      activeTerrainType(state) === 'grass' &&
      terrain.team === participant.team &&
      (terrain.healingActive ?? true) &&
      !terrain.fieldRule
    ) {
      const room = Math.max(0, 3 - (state.healing?.[key] ?? 0));
      if (room > 0) healing += 1;
    }

    if (
      badDreams &&
      (uniqueKinds.includes('sleep') || hasAbility(pokemon, 'comatose', 'sonno-assoluto')) &&
      !hasAbility(pokemon, 'magic-guard', 'wonder-guard')
    ) {
      damage.Sogniamari = 1;
    }

    if (weather === 'pioggia') {
      if (hasAbility(pokemon, 'rain-dish', 'copripioggia')) healing += 1;
      if (hasAbility(pokemon, 'hydration', 'idratazione')) cures = [...uniqueKinds];
    }
    if (
      (weather === 'neve' || weather === 'bufera' || weather === 'grandine') &&
      hasAbility(pokemon, 'ice-body', 'corpogelo')
    ) {
      healing += 1;
    }
    const shedPick = opts.shedSkinChoices?.[key];
    if (
      shedPick &&
      uniqueKinds.includes(shedPick) &&
      hasAbility(pokemon, 'shed-skin', 'muta', 'natural-cure', 'alternacura')
    ) {
      cures.push(shedPick);
    }

    cures = [...new Set(cures)];
    const nextStatusCondition =
      cures.length > 0
        ? rawStatuses.filter((label) => !cures.includes(statusKeyFromLabel(label))).join(', ')
        : null;

    const totalDamage = Object.values(damage).reduce((acc, v) => acc + v, 0);
    if (totalDamage > 0 || healing > 0 || cures.length > 0 || ongoingRoll) {
      const effectiveHeal = Object.hasOwn(damage, 'Ultimotocco') ? 0 : healing;
      results.push({
        key,
        name: participant.name,
        effects: damage,
        healing,
        cures,
        netHpDelta: effectiveHeal - totalDamage,
        nextStatusCondition,
        ongoingRoll,
        lethalAllowed: true,
      });
    }
  }

  for (const [key, participant] of Object.entries(state.participants)) {
    if (!participant.active || !participant.pokemonId) continue;
    const pokemon = cardsByPokemonId[participant.pokemonId];
    if (!pokemon || pokemon.hpCurrent <= 0 || !hasAbility(pokemon, 'healer', 'curacuore')) continue;
    const options: Record<string, string> = {};
    for (const [allyKey, ally] of Object.entries(state.participants)) {
      if (allyKey === key || ally.team !== participant.team || !ally.active || !ally.pokemonId) continue;
      const card = cardsByPokemonId[ally.pokemonId];
      if (!card || card.hpCurrent <= 0) continue;
      for (const status of splitStatuses(card.statusCondition)) {
        const kind = statusKeyFromLabel(status);
        const spec = BATTLE_CONDITIONS[kind];
        if (!spec || spec.category === 'volatile') continue;
        options[`${allyKey}|${kind}`] = `${ally.name} · ${status}`;
      }
    }
    if (Object.keys(options).length > 0) {
      nextCombatEffects[key] = {
        ...(nextCombatEffects[key] ?? {}),
        healerRound: state.round + 1,
        healerOptions: options,
      };
    }
  }

  return { results, nextConditions, nextCombatEffects };
}

/** Pure port of pokelar_battle_recover_status (battle_rules.php:635-690). */
export function planRecoverStatus(opts: {
  state: StatusLifecycleState;
  participant: StatusLifecycleParticipant | null | undefined;
  pokemon: StatusLifecyclePokemon | null | undefined;
  condition: string;
  pool: number;
  faces: readonly number[] | null;
}): RecoverStatusResult {
  const { state, participant, pokemon, condition, pool, faces } = opts;
  const key = participant?.key ?? '';
  const hasPending = Object.keys(state.pending ?? {}).length > 0;
  if (!participant?.active || !participant.pokemonId || key !== (state.activeKey ?? null) || hasPending) {
    return {
      ok: false,
      error: {
        code: 'not_active_turn',
        message: 'La prova di recupero è disponibile nel turno del Pokémon.',
      },
    };
  }
  const baseTarget =
    condition === 'sleep'
      ? 5
      : condition === 'attraction'
        ? 3
        : condition === 'burn'
          ? 4
          : condition === 'majorBurn'
            ? 6
            : condition === 'severeBurn'
              ? 8
              : null;
  if (baseTarget === null) {
    return {
      ok: false,
      error: {
        code: 'invalid_condition',
        message: 'Questa condizione richiede un trattamento diverso.',
      },
    };
  }
  if (!pokemon || pokemon.hpCurrent <= 0) {
    return {
      ok: false,
      error: {
        code: 'pokemon_cannot_test',
        message: 'Il Pokémon non può effettuare la prova.',
      },
    };
  }
  const statuses = splitStatuses(pokemon.statusCondition);
  if (!statuses.some((s) => statusKeyFromLabel(s) === condition)) {
    return {
      ok: false,
      error: { code: 'condition_absent', message: 'La condizione non è presente.' },
    };
  }
  const meta = state.conditions?.[key]?.[condition] ?? {};
  let target = baseTarget;
  if (
    condition === 'sleep' &&
    hasAbility(pokemon, 'early-bird', 'sveglialampo') &&
    statusSlug(String(meta.origin ?? '')) !== 'riposo'
  ) {
    target = 2;
  }
  const turn = Math.trunc(state.turnSequence ?? 0);
  const turnId = `${state.round}:${turn}`;
  if (meta.lastTest === turnId) {
    return {
      ok: false,
      error: {
        code: 'already_tested_turn',
        message: 'Il Pokémon ha già tentato il recupero in questo turno.',
      },
    };
  }
  if (!faces) {
    return {
      ok: false,
      error: { code: 'roll_required', message: 'Inserisci i risultati dei dadi per la prova.' },
    };
  }
  const formula =
    condition === 'sleep'
      ? 'Percezione'
      : condition === 'attraction'
        ? 'Lealtà o Percezione'
        : 'Destrezza + Atletica';
  const roll = rollBattlePool({
    mode: 'physical',
    faces: [...faces],
    pool,
    difficulty: 1,
    automatic: 0,
    formula,
  });
  const total =
    (condition === 'attraction' ? 0 : (meta.successes ?? 0)) +
    (roll.effectiveSuccesses ?? roll.successes);
  const nextConditions = cloneConditions(state.conditions);
  if (!nextConditions[key]) nextConditions[key] = {};
  const nextCloseout: Record<string, Record<string, unknown>> = {};
  for (const [k, v] of Object.entries(state.closeout ?? {})) nextCloseout[k] = { ...v };

  if (condition === 'attraction' && total >= target) {
    nextConditions[key][condition] = { ...meta, clearTurn: turn, lastTest: turnId };
    return {
      ok: true,
      cleared: false,
      clearTurnOnly: true,
      total,
      target,
      nightmareDamage: 0,
      nextStatusCondition: null,
      nextConditions,
      nextCloseout,
      roll,
      event: {
        kind: 'condition_check',
        key,
        public: false,
        roll,
        label: 'Innamoramento superato per il turno',
      },
    };
  }

  let cleared = false;
  let nextStatusCondition: string | null = null;
  let nightmareDamage = 0;
  const pokeId = String(participant.pokemonId);
  if (total >= target) {
    cleared = true;
    if (condition === 'sleep' && nextCloseout[pokeId]) {
      delete nextCloseout[pokeId].nightmare;
    }
    nextStatusCondition = statuses
      .filter((s) => statusKeyFromLabel(s) !== condition)
      .join(', ');
  } else {
    nextConditions[key][condition] = { ...meta, successes: total, lastTest: turnId };
    if (condition === 'sleep' && nextCloseout[pokeId]?.nightmare) {
      nightmareDamage = 1;
    }
  }

  return {
    ok: true,
    cleared,
    clearTurnOnly: false,
    total,
    target,
    nightmareDamage,
    nextStatusCondition,
    nextConditions,
    nextCloseout,
    roll,
    event: {
      kind: 'resolve',
      key,
      trainerId: participant.trainerId ?? null,
      decision: 'confirm',
      public: false,
      countsAction: condition === 'sleep',
      actionKind: condition === 'sleep' ? 'move' : 'condition_check',
      actionTurn: turn,
      roll,
      label: `${participant.name} · Recupero ${Math.min(total, target)}/${target}`,
    },
  };
}
