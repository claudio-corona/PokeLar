import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { SYNERGY_MATRIX, synergyStates } from '../data/synergies';
import { masterField } from './MasterRecordFields';

export function SynergiesView({ onGoToSlots }: { onGoToSlots: () => void }) {
  const [query, setQuery] = useState('');
  const search = query.trim().toLocaleLowerCase('it');
  const pairs = SYNERGY_MATRIX.filter(pair =>
    `${pair.modules.join(' ')} ${pair.name} ${pair.effect}`.toLocaleLowerCase('it').includes(search));
  return <section className="silph-container mx-auto max-w-6xl">
    <div className="silph-titolo-container gap-2">
      <h2 className="font-semibold text-[#f59e0b]">Catalogo consultivo delle sinergie</h2>
      <button type="button" className="silph-tasto-menu" onClick={onGoToSlots}><ArrowLeft size={14} /> Indietro</button>
    </div>
    <label className="block text-xs">Cerca combinazione<input type="search" className={masterField} value={query} onChange={event => setQuery(event.target.value)} /></label>
    <div className="grid gap-3 md:grid-cols-2">
      {pairs.map(pair => <article key={pair.id} className="space-y-1.5 rounded-xl border border-slate-800 bg-slate-900 p-3">
        <div className="flex flex-wrap justify-between gap-1">
          <p className="font-mono text-xs text-[#f59e0b]">{pair.modules.join(' + ')}</p>
          <p className="text-xs text-amber-200">{synergyStates[pair.state]}</p>
        </div>
        <h3 className="text-sm font-semibold">{pair.name}</h3>
        <p className="text-xs text-slate-300">{pair.effect}</p>
      </article>)}
    </div>
    {!pairs.length && <p className="text-xs text-slate-400">Nessuna combinazione per questa ricerca.</p>}
  </section>;
}
