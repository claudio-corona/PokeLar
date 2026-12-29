import {
  BATTLE_CONDITIONS,
  statusKeyFromLabel,
  statusSlug,
  typeModifier,
} from './battle-rules.ts';
import { battleMechanics, type ProtectionMoveRules } from './battle-protection.ts';
import { fieldWeatherSlug } from './battle-field-profiles.ts';
import { catalogHitDice, type CatalogHitDiceState } from './battle-catalog-moves.ts';

/**
 * Pure TypeScript port of mechanic validation and evaluation helpers from
 * public/api/battle_move_profiles.php:
 * - pokelar_battle_validate_heal_mechanic (lines 202-238)
 * - pokelar_battle_validate_damage_when (lines 246-265)
 * - pokelar_battle_mechanic_weight (lines 267-273)
 * - pokelar_battle_mechanic_condition (lines 275-298)
 * - pokelar_battle_mechanic_damage_dice (lines 300-344)
 * - pokelar_battle_mechanic_heal (lines 346-356)
 * - pokelar_battle_mechanic_requires_condition (lines 358-367)
 * - pokelar_battle_accuracy_trait (lines 369-373)
 *
 * Reuses battleMechanics (battle-protection.ts), fieldWeatherSlug
 * (battle-field-profiles.ts), catalogHitDice (battle-catalog-moves.ts),
 * and BATTLE_CONDITIONS / statusKeyFromLabel / statusSlug / typeModifier
 * (battle-rules.ts).
 *
 * Zero D1/R2/network/filesystem/implicit RNG/clock access. Never mutates inputs.
 */

const VALID_WEATHERS = new Set(['sun', 'rain', 'sandstorm', 'hail', 'snow']);
const VALID_TERRAINS = new Set(['electric', 'grass', 'fairy', 'psychic']);
const VALID_CONDITIONS = new Set([
  'burn', 'majorBurn', 'severeBurn', 'paralysis', 'poison', 'toxic',
  'freeze', 'sleep', 'confusion', 'flinch', 'attraction', 'disable',
]);
const AILMENTS = new Set(['burn', 'majorBurn', 'severeBurn', 'paralysis', 'poison', 'toxic', 'freeze', 'sleep']);

export type ProfileHelperAbility = string | {
  slug?: string;
  name?: string;
  nameEn?: string;
  isActive?: boolean;
};

export type ProfileHelperPokemon = {
  dbId?: number | null;
  hpCurrent?: number | null;
  hpMax?: number | null;
  willCurrent?: number | null;
  willMax?: number | null;
  types?: string | null;
  statusCondition?: string | null;
  heldItemName?: string | null;
  weightKg?: number | null;
  abilityWeight?: number | null;
  happiness?: number | null;
  stats?: Readonly<Record<string, number>>;
  abilities?: readonly ProfileHelperAbility[];
  battleProfile?: { typeOverrides?: Record<string, number | 'immune'> };
  _battleRaisedAttributes?: number;
};

export type ProfileHelperState = CatalogHitDiceState & {
  airLock?: boolean;
  weather?: string | null;
  terrainSuppressed?: boolean;
  effects?: Readonly<Record<string, { kind?: string; name?: string }>>;
  turnSequence?: number;
  statEffects?: Readonly<Record<string, Readonly<Record<string, { up?: { amount?: number }; down?: { amount?: number } }>>>>;
};

function hasAbility(pokemon: Pick<ProfileHelperPokemon, 'abilities'>, ...slugs: string[]): boolean {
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

function activeWeather(state: ProfileHelperState, pokemon: ProfileHelperPokemon): string {
  if (state.airLock || hasAbility(pokemon, 'cloud-nine', 'antimeteo')) return '';
  const entries = Object.values(state.effects ?? {});
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    if (entries[i]?.kind === 'Meteo') return statusSlug(fieldWeatherSlug(entries[i].name ?? ''));
  }
  return state.weather ? statusSlug(fieldWeatherSlug(state.weather)) : '';
}

function activeTerrain(state: ProfileHelperState): string | null {
  if (state.terrainSuppressed) return null;
  const entries = Object.values(state.effects ?? {});
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    if (entries[i]?.kind !== 'Terreno') continue;
    const slug = statusSlug(entries[i].name ?? '');
    if (slug === 'campo-elettrico') return 'electric';
    if (slug === 'campo-erboso') return 'grass';
    if (slug === 'campo-psichico') return 'psychic';
    if (slug === 'campo-nebbioso') return 'fairy';
    return null;
  }
  return null;
}

function weatherKeyToSlug(value: string): string {
  if (value === 'sun') return 'sole-cocente';
  if (value === 'rain') return 'pioggia';
  if (value === 'sandstorm') return 'tempesta-di-sabbia';
  if (value === 'hail') return 'grandine';
  if (value === 'snow') return 'neve';
  return value;
}

function statusKeysOf(raw: string | null | undefined): string[] {
  return String(raw ?? '')
    .split(',')
    .map((s) => statusKeyFromLabel(s.trim()))
    .filter(Boolean);
}

function isValidHealAmount(value: Record<string, unknown>): boolean {
  const amount = value.amount;
  if (typeof amount !== 'number' || !Number.isInteger(amount)) return false;
  if (value.healClass === 'basic') return amount === 3;
  if (value.healClass === 'complete') return amount === 5;
  if (value.healClass === 'minor') return amount === 1;
  return false;
}

/** Pure port of pokelar_battle_validate_heal_mechanic (battle_move_profiles.php:202-238). */
export function validateHealMechanic(
  rule: Record<string, unknown>,
): { ok: true } | { ok: false; message: string } {
  const allowedKeys = new Set(['kind', 'recipient', 'amount', 'willCost', 'healClass', 'overrides', 'onActivationCondition']);
  if (
    Object.keys(rule).some((k) => !allowedKeys.has(k)) ||
    rule.recipient !== 'resolved_target' ||
    rule.willCost !== 1 ||
    !isValidHealAmount(rule) ||
    (Object.hasOwn(rule, 'onActivationCondition') && rule.onActivationCondition !== 'sleep')
  ) {
    return { ok: false, message: 'Profilo cura non valido.' };
  }
  if (!Object.hasOwn(rule, 'overrides')) return { ok: true };
  if (!Array.isArray(rule.overrides) || rule.overrides.length > 4) {
    return { ok: false, message: 'Varianti cura non valide.' };
  }
  const overrideAllowed = new Set(['when', 'amount', 'healClass']);
  for (const raw of rule.overrides) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, message: 'Variante cura incompleta.' };
    }
    const ov = raw as Record<string, unknown>;
    if (
      Object.keys(ov).some((k) => !overrideAllowed.has(k)) ||
      !isValidHealAmount(ov) ||
      !ov.when ||
      typeof ov.when !== 'object' ||
      Array.isArray(ov.when)
    ) {
      return { ok: false, message: 'Variante cura incompleta.' };
    }
    const when = ov.when as Record<string, unknown>;
    const keys = Object.keys(when);
    if (keys.length !== 1) return { ok: false, message: 'Variante cura incompleta.' };
    const k = keys[0];
    const v = when[k];
    const valid =
      (k === 'weather' && typeof v === 'string' && VALID_WEATHERS.has(v)) ||
      (k === 'weatherIn' &&
        Array.isArray(v) &&
        v.length > 0 &&
        v.length <= 5 &&
        v.every((item) => typeof item === 'string' && VALID_WEATHERS.has(item))) ||
      (k === 'terrain' && v === 'grass') ||
      (k === 'userAbility' && v === 'mega-launcher');
    if (!valid) return { ok: false, message: 'Condizione cura non valida.' };
  }
  return { ok: true };
}

/** Pure port of pokelar_battle_validate_damage_when (battle_move_profiles.php:246-265). */
export function validateDamageWhen(
  when: unknown,
): { ok: true } | { ok: false; message: string } {
  if (!when || typeof when !== 'object' || Array.isArray(when)) {
    return { ok: false, message: 'Condizione danno mancante.' };
  }
  const entries = Object.entries(when as Record<string, unknown>);
  if (entries.length === 0 || entries.length > 4) {
    return { ok: false, message: 'Condizione danno mancante.' };
  }
  for (const [k, v] of entries) {
    const valid =
      (k === 'weather' && v === 'snow') ||
      (k === 'terrain' && typeof v === 'string' && VALID_TERRAINS.has(v)) ||
      ((k === 'userHasHeldItem' || k === 'targetHasStatusCondition' || k === 'userHasStatusAilment') &&
        typeof v === 'boolean') ||
      (k === 'userWillEquals' && typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 100) ||
      ((k === 'userWillAtMostFraction' || k === 'targetHpAtMostFraction') &&
        Array.isArray(v) &&
        v.length === 2 &&
        Number.isInteger(v[0]) &&
        Number.isInteger(v[1]) &&
        v[0] >= 0 &&
        v[1] > 0 &&
        v[0] <= v[1] &&
        v[1] <= 100) ||
      (k === 'targetConditionIn' &&
        Array.isArray(v) &&
        v.length > 0 &&
        v.length <= 12 &&
        v.every((item) => typeof item === 'string' && VALID_CONDITIONS.has(item))) ||
      (k === 'targetWeakToType' && (v === 'electric' || v === 'fighting'));
    if (!valid) return { ok: false, message: 'Condizione danno non valida.' };
  }
  return { ok: true };
}

/** Pure port of pokelar_battle_mechanic_weight (battle_move_profiles.php:267-273). */
export function resolveMechanicWeight(
  pokemon: ProfileHelperPokemon,
): { ok: true; weightKg: number } | { ok: false; message: string } {
  const raw = hasAbility(pokemon, 'heavy-metal', 'metalpesante', 'light-metal', 'metalleggero')
    ? pokemon.abilityWeight
    : pokemon.weightKg;
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) {
    return {
      ok: false,
      message: 'Manca il peso effettivo richiesto dalla mossa; il Master deve indicarlo.',
    };
  }
  return { ok: true, weightKg: raw };
}

/** Pure port of pokelar_battle_mechanic_condition (battle_move_profiles.php:275-298). */
export function evaluateMechanicCondition(
  when: Readonly<Record<string, unknown>>,
  state: ProfileHelperState,
  user: ProfileHelperPokemon,
  target: ProfileHelperPokemon,
): boolean {
  const weather = activeWeather(state, user);
  const terrain = activeTerrain(state);
  for (const [k, v] of Object.entries(when)) {
    let ok = false;
    if (k === 'weather' && typeof v === 'string') {
      ok = weather === weatherKeyToSlug(v);
    } else if (k === 'weatherIn' && Array.isArray(v)) {
      ok = v.some((item) => typeof item === 'string' && weather === weatherKeyToSlug(item));
    } else if (k === 'terrain') {
      ok = terrain === v;
    } else if (k === 'userAbility' && typeof v === 'string') {
      ok = hasAbility(user, v);
    } else if (k === 'userHasHeldItem') {
      ok = Boolean(user.heldItemName) === Boolean(v);
    } else if (k === 'userWillEquals') {
      ok = (user.willCurrent ?? -1) === v;
    } else if (k === 'userWillAtMostFraction' && Array.isArray(v)) {
      const cur = user.willCurrent ?? Number.MAX_SAFE_INTEGER;
      const max = user.willMax ?? 0;
      ok = cur * Number(v[1]) <= max * Number(v[0]);
    } else if (k === 'targetHpAtMostFraction' && Array.isArray(v)) {
      const cur = target.hpCurrent ?? Number.MAX_SAFE_INTEGER;
      const max = target.hpMax ?? 0;
      ok = cur * Number(v[1]) <= max * Number(v[0]);
    } else if (k === 'targetConditionIn' && Array.isArray(v)) {
      const present = statusKeysOf(target.statusCondition);
      ok = v.some((c) => typeof c === 'string' && present.includes(c));
    } else if (k === 'targetHasStatusCondition') {
      const hasKnown = statusKeysOf(target.statusCondition).some((s) =>
        Object.hasOwn(BATTLE_CONDITIONS, s),
      );
      ok = hasKnown === v;
    } else if (k === 'userHasStatusAilment') {
      const hasAilment = statusKeysOf(user.statusCondition).some((s) => AILMENTS.has(s));
      ok = hasAilment === v;
    } else if (k === 'targetWeakToType' && typeof v === 'string') {
      const mod = typeModifier(v, target.types ?? '', target.battleProfile?.typeOverrides ?? {});
      ok = mod !== null && mod > 0;
    }
    if (!ok) return false;
  }
  return true;
}

/** Pure port of pokelar_battle_mechanic_damage_dice (battle_move_profiles.php:300-344). */
export function computeMechanicDamageDice(opts: {
  rules: ProtectionMoveRules;
  state: ProfileHelperState;
  user: ProfileHelperPokemon;
  target: ProfileHelperPokemon;
}): { ok: true; dice: Record<string, number> } | { ok: false; message: string } {
  const { rules, state, user, target } = opts;
  const dice: Record<string, number> = {};
  for (const rule of battleMechanics(rules)) {
    if (rule.kind === 'damageDice') {
      const when = (rule.when ?? {}) as Record<string, unknown>;
      if (!evaluateMechanicCondition(when, state, user, target)) continue;
      let amount = typeof rule.amount === 'number' ? rule.amount : 0;
      if (Array.isArray(rule.overrides)) {
        for (const rawOv of rule.overrides) {
          const ov = rawOv as { when?: Record<string, unknown>; amount?: number };
          if (evaluateMechanicCondition(ov.when ?? {}, state, user, target) && typeof ov.amount === 'number') {
            amount = ov.amount;
          }
        }
      }
      dice['Meccanica mossa'] = (dice['Meccanica mossa'] ?? 0) + amount;
    } else if (rule.kind === 'damageReceivedThisTurn') {
      const amount = typeof rule.amount === 'number' ? rule.amount : 0;
      for (const member of Object.values(state.participants ?? {})) {
        if ((member.pokemonId ?? null) !== (user.dbId ?? null)) continue;
        const received = state.combatEffects?.[member.key]?.damageThisTurn?.[String(target.dbId ?? 0)] as
          | { round?: number; turn?: number }
          | undefined;
        if (received?.round === state.round && received?.turn === (state.turnSequence ?? 0)) {
          dice['Meccanica mossa'] = (dice['Meccanica mossa'] ?? 0) + amount;
        }
      }
    } else if (rule.kind === 'battleDamageDice') {
      const amount = catalogHitDice(
        state,
        {
          source: String(rule.source ?? ''),
          amount: Number(rule.amount ?? 0),
          maximum: Number(rule.maximum ?? 0),
        },
        user,
        target,
      );
      dice['Meccanica mossa'] = (dice['Meccanica mossa'] ?? 0) + amount;
    } else if (rule.kind === 'damageDiceScaled') {
      const source = String(rule.source ?? '');
      if (
        (source === 'userMissingHappiness' || source === 'userHappiness') &&
        (typeof user.happiness !== 'number' || !Number.isFinite(user.happiness) || user.happiness < 0 || user.happiness > 5)
      ) {
        return {
          ok: false,
          message: 'Manca il valore Felicità richiesto dalla mossa; il Master deve indicarlo.',
        };
      }
      let value = 0;
      if (source === 'userMissingHp') value = Math.max(0, (user.hpMax ?? 0) - (user.hpCurrent ?? 0));
      else if (source === 'targetMissingHp') value = Math.max(0, (target.hpMax ?? 0) - (target.hpCurrent ?? 0));
      else if (source === 'userDexAboveTarget') value = Math.max(0, (user.stats?.dex ?? 0) - (target.stats?.dex ?? 0));
      else if (source === 'targetDexAboveUser') value = Math.max(0, (target.stats?.dex ?? 0) - (user.stats?.dex ?? 0));
      else if (source === 'userHappiness') value = Math.trunc(user.happiness ?? 0);
      else if (source === 'userRaisedAttributes') value = user._battleRaisedAttributes ?? 0;
      else if (source === 'targetRaisedAttributes') value = target._battleRaisedAttributes ?? 0;
      else if (source === 'userMissingHappiness') value = Math.max(0, 5 - Math.trunc(user.happiness ?? 0));
      else if (source === 'targetHpAboveFour') value = Math.max(0, (target.hpCurrent ?? 0) - 4);
      else if (source === 'targetWeight50kg') {
        const w = resolveMechanicWeight(target);
        if (!w.ok) return w;
        value = Math.floor(w.weightKg / 50);
      } else if (source === 'userWeightAboveTarget50kg') {
        const wu = resolveMechanicWeight(user);
        if (!wu.ok) return wu;
        const wt = resolveMechanicWeight(target);
        if (!wt.ok) return wt;
        value = Math.floor(Math.max(0, wu.weightKg - wt.weightKg) / 50);
      }
      const perUnit = Number(rule.amountPerUnit ?? 0);
      const maxMag = Number(rule.maxMagnitude ?? 0);
      const amount = Math.min(maxMag, value * Math.abs(perUnit)) * (perUnit < 0 ? -1 : 1);
      dice['Meccanica mossa'] = (dice['Meccanica mossa'] ?? 0) + amount;
    }
  }
  return { ok: true, dice };
}

/** Pure port of pokelar_battle_mechanic_heal (battle_move_profiles.php:346-356). */
export function resolveMechanicHeal(
  rules: ProtectionMoveRules,
  state: ProfileHelperState,
  user: ProfileHelperPokemon,
): Record<string, unknown> | null {
  const first = battleMechanics(rules, 'heal')[0];
  if (!first) return null;
  let heal: Record<string, unknown> = { ...first };
  if (Array.isArray(heal.overrides)) {
    for (const rawOv of heal.overrides) {
      const ov = rawOv as { when?: Record<string, unknown>; amount?: unknown; healClass?: unknown };
      if (evaluateMechanicCondition(ov.when ?? {}, state, user, user)) {
        if (Object.hasOwn(ov, 'amount')) heal.amount = ov.amount;
        if (Object.hasOwn(ov, 'healClass')) heal.healClass = ov.healClass;
      }
    }
  }
  return heal;
}

/** Pure port of pokelar_battle_mechanic_requires_condition (battle_move_profiles.php:358-367). */
export function mechanicRequiresConditionSatisfied(
  rules: ProtectionMoveRules,
  target: ProfileHelperPokemon,
): boolean {
  const known = statusKeysOf(target.statusCondition);
  for (const rule of battleMechanics(rules, 'requiresCondition')) {
    const condition = String(rule.condition ?? '');
    if (condition === 'sleep' && hasAbility(target, 'comatose', 'sonno-assoluto')) continue;
    if (!known.includes(condition)) return false;
  }
  return true;
}

/** Pure port of pokelar_battle_accuracy_trait (battle_move_profiles.php:369-373). */
export function getAccuracyTrait(
  state: Pick<ProfileHelperState, 'statEffects'>,
  key: string,
  stat: string,
): number {
  const directions = state.statEffects?.[key]?.[stat];
  return (directions?.up?.amount ?? 0) + (directions?.down?.amount ?? 0);
}
