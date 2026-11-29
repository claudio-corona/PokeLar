import chart from '../../public/api/type-effectiveness.json';
export type PokemonType = keyof typeof chart;
export const typeEffectiveness: Record<PokemonType, { name: string; weak: string[]; resist: string[]; immune: string[] }> = chart;
export const pokemonTypes = Object.keys(chart) as PokemonType[];

export type TypeOverride = -2 | -1 | 0 | 1 | 2 | 'immune';

export function defensiveTypes(raw: string): PokemonType[] {
  const labels = raw.toLowerCase().split(/[\s/;,|]+/);
  return pokemonTypes.filter((type) => labels.includes(type) || labels.includes(chart[type].name.toLowerCase()));
}

export function typeModifier(attack: PokemonType, defense: readonly PokemonType[]): number | null {
  let result = 0;
  for (const type of new Set(defense)) {
    const { weak, resist, immune } = typeEffectiveness[type];
    if (immune.includes(attack)) return null;
    result += Number(weak.includes(attack)) - Number(resist.includes(attack));
  }
  return result;
}

export const matchupLabels = { veryWeak: 'Estremamente efficace (+2)', weak: 'Superefficace (+1)', resist: 'Poco efficace (−1)',
  veryResisted: 'Quasi inefficace (−2)', immune: 'Immunità' };

export function pokemonTypeMatchups(raw: string, overrides: Partial<Record<PokemonType, TypeOverride>> = {}) {
  const types = defensiveTypes(raw);
  const buckets: Record<keyof typeof matchupLabels, string[]> = { veryWeak: [], weak: [], resist: [], veryResisted: [], immune: [] };
  for (const attack of pokemonTypes) {
    const override = overrides[attack];
    const modifier = override === 'immune' ? null : override ?? typeModifier(attack, types);
    if (modifier === null) buckets.immune.push(chart[attack].name);
    else if (modifier === 2) buckets.veryWeak.push(chart[attack].name);
    else if (modifier === 1) buckets.weak.push(chart[attack].name);
    else if (modifier === -1) buckets.resist.push(chart[attack].name);
    else if (modifier === -2) buckets.veryResisted.push(chart[attack].name);
  }
  return buckets;
}
