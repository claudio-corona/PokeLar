import { useId, useState } from 'react';
import { pokemonTypes, typeEffectiveness, type PokemonType } from '../data/typeEffectiveness';
import { POKEMON_TYPE_CONFIG } from '../data/encyclopediaData';
import { matchupGroups, selectPrimary, selectSecondary, type TypeSelection } from './typeMatchupView';

export function TypeMatchupPicker() {
  const id = useId();
  const [selection,setSelection] = useState<TypeSelection>({primary:'normal',secondary:''});
  const inputStyle='w-full rounded-lg border border-slate-700 bg-slate-950 p-2 text-sm text-slate-100';
  return <section className="space-y-3 rounded-xl border border-slate-800 bg-slate-950 p-3" aria-labelledby={`${id}-title`}>
    <h4 id={`${id}-title`} className="font-mono font-bold text-cyan-200">Calcola debolezze e resistenze</h4>
    <div className="grid gap-2 sm:grid-cols-2">
      <label className="grid gap-1 text-xs text-slate-300">Tipo principale
        <select className={inputStyle} value={selection.primary} onChange={e=>setSelection(s=>selectPrimary(s,e.target.value as PokemonType))}>
          {pokemonTypes.map(key=><option key={key} value={key}>{typeEffectiveness[key].name}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-xs text-slate-300">Tipo secondario
        <select className={inputStyle} value={selection.secondary} onChange={e=>setSelection(s=>selectSecondary(s,e.target.value as PokemonType | ''))}>
          <option value="">Nessuno</option>
          {pokemonTypes.filter(key=>key!==selection.primary).map(key=><option key={key} value={key}>{typeEffectiveness[key].name}</option>)}
        </select>
      </label>
    </div>
    <div aria-live="polite" className="grid gap-2 sm:grid-cols-2">
      {matchupGroups(selection).filter(g=>g.types.length).map(g=><div key={g.modifier===null?'immune':g.modifier} className="rounded-lg border border-slate-800 p-2">
        <p className={`mb-1 text-xs font-semibold ${g.modifier===null?'text-violet-200':g.modifier>0?'text-rose-300':g.modifier<0?'text-emerald-300':'text-slate-400'}`}>{g.label}</p>
        <div className="flex flex-wrap gap-1">{g.types.map(t=><span key={t.key} className={`rounded border border-slate-700 px-2 py-1 text-xs ${POKEMON_TYPE_CONFIG[t.name]?.text ?? 'text-slate-200'}`}>{t.name}</span>)}</div>
      </div>)}
    </div>
    <p className="text-xs text-slate-400">Efficacia base in Pokérole 3.0. Non comprende abilità, strumenti, modifiche temporanee dei tipi o eccezioni delle mosse.</p>
  </section>;
}
