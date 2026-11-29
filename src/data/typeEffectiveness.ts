import chart from '../../public/api/type-effectiveness.json';
export type PokemonType = keyof typeof chart;
export const typeEffectiveness: Record<PokemonType, { name: string; weak: string[]; resist: string[]; immune: string[] }> = chart;
export const pokemonTypes = Object.keys(chart) as PokemonType[];

export function defensiveTypes(raw: string): PokemonType[] {
  const labels = raw.toLowerCase().split(/\s*[/,;|]+\s*|\s+/).filter(Boolean);
  return pokemonTypes.filter((type) => labels.includes(type) || labels.includes(chart[type].name.toLowerCase()));
}

export function typeMultiplier(attack: PokemonType, defense: readonly PokemonType[]): number {
  return Array.from(new Set(defense)).reduce((value, type) => {
    const { weak, resist, immune } = typeEffectiveness[type];
    return value * (immune.includes(attack) ? 0 : weak.includes(attack) ? 2 : resist.includes(attack) ? 0.5 : 1);
  }, 1);
}

export function pokemonTypeMatchups(raw: string) {
  const types = defensiveTypes(raw);
  const buckets = { veryWeak: [], weak: [], resist: [], veryResisted: [], immune: [] } as Record<'veryWeak' | 'weak' | 'resist' | 'veryResisted' | 'immune', string[]>;
  for (const attack of pokemonTypes) {
    const multiplier = typeMultiplier(attack, types);
    if (multiplier === 0) buckets.immune.push(chart[attack].name);
    else if (multiplier >= 4) buckets.veryWeak.push(chart[attack].name);
    else if (multiplier === 2) buckets.weak.push(chart[attack].name);
    else if (multiplier === 0.5) buckets.resist.push(chart[attack].name);
    else if (multiplier <= 0.25) buckets.veryResisted.push(chart[attack].name);
  }
  return buckets;
}
