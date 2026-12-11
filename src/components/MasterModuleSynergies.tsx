import { Fragment, useEffect, useState } from 'react';
import { SYNERGY_MATRIX, synergyStates, type OperationalSynergy, type SynergyPair } from '../data/synergies';
import { loadSynergySettings } from '../services/synergyClient';
import type { AdminTrainerListRow } from '../types/pokelar';
import { masterField } from './MasterRecordFields';
import { MasterSynergySettings } from './MasterSynergySettings';
import { silphMasterAction } from './silphTheme';

const statuses = Object.values(synergyStates);
const implementation = (pair: SynergyPair) => synergyStates[pair.state];

export function MasterModuleSynergies({ moduleId, trainers }: { moduleId?: string; trainers?: AdminTrainerListRow[] }) {
  const [definitions, setDefinitions] = useState<OperationalSynergy[]>([]);
  const [selected, setSelected] = useState('');
  const [message, setMessage] = useState('');
  const [ready, setReady] = useState<boolean>();
  async function load() {
    const data = await loadSynergySettings();
    setReady(data.ready);
    setDefinitions(data.definitions);
  }
  const editable = Boolean(trainers);
  useEffect(() => {
    if (editable) void load().catch(error => setMessage(String(error)));
  }, [editable]);
  const config = definitions.find(pair => pair.id === selected);
  const [filter, setFilter] = useState('');
  const [query, setQuery] = useState('');
  const catalog = SYNERGY_MATRIX.map(pair => definitions.find(definition => definition.id === pair.id) ?? pair);
  const related = catalog.filter(pair => !moduleId || pair.modules.includes(moduleId));
  const term = query.trim().toLocaleLowerCase('it');
  const visible = related.filter(pair => (!filter || implementation(pair) === filter) &&
    `${pair.modules.join(' ')} ${pair.name} ${pair.effect}`.toLocaleLowerCase('it').includes(term));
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
    {message && <p role="alert" className="text-amber-200">{message}</p>}
    {ready === false && <p className="text-xs text-amber-200">La configurazione richiede la migrazione SQL delle sinergie.</p>}
    {visible.length ? <div className={moduleId ? 'grid gap-2' : 'grid gap-2 xl:grid-cols-2'}>
      {visible.map(pair => <Fragment key={pair.id}><article className="space-y-1.5 rounded-lg border border-slate-800 bg-slate-900 p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <p className="font-mono text-xs text-[#f59e0b]">{pair.modules.join(' + ')}</p>
          <p className="text-xs text-amber-200">{implementation(pair)}{'enabled' in pair && !pair.enabled ? ' · Disabilitata' : ''}</p>
        </div>
        <h5 className="text-sm font-semibold">{pair.name}</h5>
        <p className="text-xs leading-relaxed text-slate-300">{pair.effect}</p>
        <p className="text-xs text-slate-400">Moduli richiesti · {pair.modules.join(', ')}</p>
        {ready && 'enabled' in pair && <button type="button" className={silphMasterAction} aria-expanded={selected === pair.id}
          onClick={() => setSelected(selected === pair.id ? '' : pair.id)}>
          {selected === pair.id ? 'Chiudi configurazione' : 'Configura sinergia'} <span className="sr-only">{pair.name}</span>
        </button>}
      </article>
      {config?.id === pair.id && trainers && <div className="min-w-0 xl:col-span-2">
        <MasterSynergySettings key={pair.id} pair={config} trainers={trainers} refreshed={load} />
      </div>}
      </Fragment>)}
    </div> : <p className="text-sm text-slate-400">{moduleId ? 'Nessuna sinergia associata.' : 'Nessuna combinazione per i filtri selezionati.'}</p>}
  </section>;
}
