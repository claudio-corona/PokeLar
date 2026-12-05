import { useEffect, useState } from 'react';
import { synergyModes, type OperationalSynergy } from '../data/synergies';
import type { AdminTrainerListRow } from '../types/pokelar';
import type { AdminModuleResponse } from '../services/cloudDbClient';
import { deleteSynergyResponse, fetchSynergyResponses, saveSynergyResponse, saveSynergySettings } from '../services/synergyClient';
import { MasterModuleResponses } from './MasterModuleResponses';
import { masterField } from './MasterRecordFields';
import { silphMasterAction } from './silphTheme';

export function MasterSynergySettings({ pair, trainers, refreshed }: {
  pair: OperationalSynergy; trainers: AdminTrainerListRow[]; refreshed: () => Promise<void>;
}) {
  const [description, setDescription] = useState(pair.effect);
  const [enabled, setEnabled] = useState(pair.enabled);
  const [rows, setRows] = useState<AdminModuleResponse[]>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function load() { setRows(await fetchSynergyResponses(pair.id)); }

  useEffect(() => { void load().catch(error => setMessage(String(error))); }, [pair.id]);

  async function save() {
    setBusy(true);
    try {
      await saveSynergySettings(pair.id, description, enabled);
      await refreshed();
      setMessage('Configurazione salvata.');
    } catch (error) {
      setMessage(String(error));
    } finally {
      setBusy(false);
    }
  }

  return <div className="space-y-3">
    <form className="silph-container" onSubmit={event => { event.preventDefault(); void save(); }}>
      <div className="silph-titolo-container"><h5 className="text-sm font-semibold">Configurazione · {pair.name}</h5></div>
      <label className="block text-xs">Descrizione<textarea rows={3} className={masterField} value={description} maxLength={2000}
        required onChange={event => setDescription(event.target.value)} /></label>
      <p className="text-xs text-slate-400">Modalità operativa · {synergyModes[pair.mode]}</p>
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={enabled}
        onChange={event => setEnabled(event.target.checked)} /> Abilitata</label>
      <button type="submit" className={silphMasterAction} disabled={busy}>Salva sinergia</button>
      {message && <p role="status" className="text-xs text-slate-200">{message}</p>}
    </form>
    {rows && <MasterModuleResponses moduleId={pair.id} rows={rows} trainers={trainers} refreshed={load}
      save={saveSynergyResponse} remove={id => deleteSynergyResponse(pair.id,id)} maxTier={50} />}
  </div>;
}
