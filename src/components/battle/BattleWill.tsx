import { Dices, HeartPulse, Sparkles, Zap } from 'lucide-react';
import type { Combatant, Pending } from './battleModel';
import { tacticalButton } from './BattleView';

type WillAction = (action: string, body: Record<string, unknown>) => Promise<boolean>;

function willUnavailable(combatant: Combatant, busy: boolean) {
  if (busy) return 'Attendi il completamento della richiesta.';
  if (!combatant.active) return 'Il combattente deve essere in campo.';
  if (!combatant.will?.able) return 'Il combattente deve essere cosciente.';
  if (!combatant.will.current) return 'Volontà esaurita.';
  return null;
}

export function BattleWillControls({ combatant, execute, busy, active = true }: {
  combatant: Combatant; execute: WillAction; busy: boolean; active?: boolean;
}) {
  const will = combatant.will;
  if (!will) return null;
  const unavailable = !active ? 'Disponibile a lotta attiva.' : willUnavailable(combatant,busy);
  const pain = Math.max(0, will.pain - will.painIgnored);
  const options = [
    {id:'pain',icon:HeartPulse,label:'Resistere al dolore',description:'Ignora una penalità da dolore per il resto della scena.',
      reason:unavailable ?? (pain === 0 ? 'Nessuna altra penalità da ignorare.' : null)},
    {id:'reroll',icon:Dices,label:'Ritirare un dado fallito',description:'Ritira un dado fallito per tiro d’azione in questo round. Esclude il dado della sorte e il Destino forzato.',
      reason:unavailable ?? (will.roundMode === 'reroll' ? 'Ritiro già attivo.' : will.roundMode === 'fate' ? 'Destino già forzato in questo round.' : null)},
  ];
  return <details className="rounded-xl border border-cyan-800/80 bg-cyan-950/25 p-2.5 text-xs">
    <summary className="cursor-pointer rounded-sm text-cyan-200 focus-visible:outline focus-visible:outline-cyan-400">
      <strong className="font-mono"><Zap size={14} className="mr-1 inline" /> Volontà {will.current}/{will.max}</strong>
      {pain > 0 && <span className="ml-2 text-amber-200">Dolore −{pain}</span>}
      <progress className="ml-3 h-2 w-20 align-middle accent-cyan-400 sm:w-32" aria-label="Volontà disponibile" max={will.max || 1} value={will.current} />
      {will.roundMode && <span className="ml-2 text-slate-300">{will.roundMode === 'reroll' ? 'Ritiro attivo' : 'Destino forzato'}</span>}
    </summary>
    <div className="mt-2 grid gap-2 sm:grid-cols-3">
      {options.map(({id, icon:Icon, label, description, reason}) => <section key={id} className="space-y-1.5 rounded-lg border border-slate-700 bg-slate-950/70 p-2">
        <button type="button" className={tacticalButton} disabled={Boolean(reason)}
          onClick={() => void execute('spend_will', {key:combatant.key, purpose:id})}><Icon size={14} /> {label} · 1 PV</button>
        <p className="text-slate-300">{description}</p>
        {reason && <p className="text-amber-200">{reason}</p>}
      </section>)}
      <section className="space-y-1.5 rounded-lg border border-slate-700 bg-slate-950/70 p-2">
        <strong className="text-cyan-200"><Sparkles size={14} className="mr-1 inline" /> Forzare il destino · 1 PV</strong>
        <p className="text-slate-300">Aggiunge 1 successo al tiro selezionato. Usa il comando accanto al risultato, prima che sia risolto.</p>
        {will.roundMode === 'reroll' && <p className="text-amber-200">Il ritiro dei dadi è attivo fino a fine round.</p>}
      </section>
      {will.painIgnored > 0 && <p className="text-cyan-200">Penalità da dolore ignorate nella scena · {will.painIgnored}</p>}
      {will.spentLast && <p className="text-amber-200">Volontà esaurita · segnala lo svenimento a fine scena.</p>}
    </div>
  </details>;
}

export function WillFateButton({ action, combatant, execute, busy }: { action?: Pending; combatant?: Combatant; execute: WillAction; busy: boolean }) {
  if (!combatant?.will || !action?.roll) return null;
  const reason = willUnavailable(combatant,busy) ??
    (action.roll.willFate ? 'Destino già forzato per questo tiro.' : action.roll.chanceDie ? 'Il dado della sorte esclude la Volontà.' :
      action.accuracyLocked || action.counted || Object.keys(action.damageByTarget ?? {}).length ? 'Tiro già risolto o bloccato.' :
      combatant.will.roundMode === 'reroll' ? 'Il ritiro dei dadi è attivo in questo round.' : null);
  return <div className="flex flex-wrap items-center gap-2">
    <button type="button" className={tacticalButton} disabled={Boolean(reason)}
      onClick={() => void execute('push_fate', { pendingId: action.id })}><Sparkles size={14} /> Forza il destino · +1 successo · 1 PV</button>
    {reason && <p className="text-xs text-slate-400">{reason}</p>}
  </div>;
}
