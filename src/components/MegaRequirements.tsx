import { silphCompactAction } from './silphTheme';
import { Sparkles } from 'lucide-react';
import type { MegaSummary } from '../types/pokelar';

export function MegaSheetRequirements({summary, configure}: {summary: MegaSummary; configure?: (formId: number) => void}) {
  return <section className="space-y-2 rounded-lg border border-cyan-500/30 bg-slate-950/70 p-2 text-xs">
    <h3 className="font-semibold text-cyan-200"><Sparkles size={14} className="mr-1 inline" />Megaevoluzione</h3>
    <p>Dispositivo dell’Allenatore · {summary.deviceName ? `${summary.deviceName} equipaggiato` :
      summary.invalidDevice ? 'Dispositivo non valido' : 'Equipaggia Pietrachiave, Megabracciale o un dispositivo compatibile'}</p>
    <ul className="grid gap-1 sm:grid-cols-2">{summary.forms.map(form => <li key={form.id} className="space-y-1 rounded border border-slate-700 p-2">
      <strong>{form.name}</strong>
      <p>{form.stoneName} · {form.stoneEquipped ? 'Equipaggiata' : 'Da equipaggiare dall’inventario'}</p>
      <p>{form.profileStatus}</p>
      {configure && <button type="button" className={silphCompactAction}
        onClick={() => configure(form.id)}>Configura {form.name}</button>}
    </li>)}</ul>
  </section>;
}
