import { matchupLabels, pokemonTypeMatchups, type PokemonType, type TypeOverride } from '../data/typeEffectiveness';

export function TypeMatchupSummary({ types, overrides }: { types: string; overrides?: Partial<Record<PokemonType, TypeOverride>> }) {
  const entries = Object.entries(pokemonTypeMatchups(types, overrides)).filter(([,values]) => values.length);
  return <dl className="grid gap-2 sm:grid-cols-2">
    {entries.map(([key,values]) => <div key={key} className="rounded-lg border border-slate-800 bg-slate-950 p-2 text-xs">
      <dt className="font-mono text-cyan-200">{matchupLabels[key as keyof typeof matchupLabels]}</dt>
      <dd className="text-slate-300">{values.join(', ')}</dd>
    </div>)}
  </dl>;
}
