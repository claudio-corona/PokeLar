import { useState } from 'react';
import { SYNERGY_MATRIX, type SynergyPair } from '../data/modulesData';
import { masterField } from './MasterRecordFields';

const statuses = ['Operativa', 'Da implementare', 'Rimandata', 'Nessuna sinergia diretta'] as const;
type SynergyStatus = typeof statuses[number];

function implementation(pair: SynergyPair): SynergyStatus {
  const modules = [pair.modA, pair.modB];
  if (modules.includes('MAP')) return 'Rimandata';
  if (modules.includes('DEX') && modules.includes('REPAIR')) return 'Nessuna sinergia diretta';
  // The existing player matrix is descriptive. No combined operation is registered.
  return 'Da implementare';
}

export function MasterModuleSynergies({ moduleId }: { moduleId?: string }) {
  const [filter, setFilter] = useState('');
  const [query, setQuery] = useState('');
  const related = SYNERGY_MATRIX.filter(pair => !moduleId || [pair.modA, pair.modB].includes(moduleId));
  const term = query.trim().toLocaleLowerCase('it');
  const visible = related.filter(pair => (!filter || implementation(pair) === filter) &&
    `${pair.modA} ${pair.modB} ${pair.name} ${pair.effect}`.toLocaleLowerCase('it').includes(term));
  return <section className="silph-container">
    <div className="silph-titolo-container gap-2">
      <h4 className="font-semibold text-[#f59e0b]">{moduleId ? 'Sinergie associate' : 'Matrice delle sinergie'}</h4>
      {!moduleId && <span className="font-mono text-xs text-slate-400">{visible.length} combinazioni</span>}
    </div>
    {!moduleId && <div className="grid gap-2 sm:grid-cols-2">
      <label className="text-xs">Cerca sinergia<input type="search" className={masterField} value={query} onChange={event => setQuery(event.target.value)} /></label>
      <label className="text-xs">Stato di implementazione<select className={masterField} value={filter} onChange={event => setFilter(event.target.value)}>
        <option value="">Tutti gli stati</option>
        {statuses.map(status => <option key={status} value={status}>{status} ({related.filter(pair => implementation(pair) === status).length})</option>)}
      </select></label>
    </div>}
    {visible.length ? <div className={moduleId ? 'grid gap-2' : 'grid gap-2 xl:grid-cols-2'}>
      {visible.map(pair => <article key={`${pair.modA}-${pair.modB}`} className="space-y-1.5 rounded-lg border border-slate-800 bg-slate-900 p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <p className="font-mono text-xs text-[#f59e0b]">{pair.modA} + {pair.modB}</p>
          <p className="text-xs text-amber-200">{implementation(pair)}</p>
        </div>
        <h5 className="text-sm font-semibold">{pair.name}</h5>
        <p className="text-xs leading-relaxed text-slate-300">{pair.effect}</p>
        <p className="text-xs text-slate-400">Moduli richiesti · {pair.modA}, {pair.modB}</p>
      </article>)}
    </div> : <p className="text-sm text-slate-400">{moduleId ? 'Nessuna sinergia associata.' : 'Nessuna combinazione per i filtri selezionati.'}</p>}
  </section>;
}
