import { Zap } from 'lucide-react';
import type { Combatant, Pending } from './battleModel';
import { tacticalButton } from './BattleView';

type WillAction = (action: string, body: Record<string, unknown>) => Promise<boolean>;

export function BattleWillControls({ combatant, execute, busy }: { combatant: Combatant; execute: WillAction; busy: boolean }) {
  const will = combatant.will;
  if (!will) return null;
  const disabled = busy || !will.current || !will.able;
  const pain = Math.max(0, will.pain - will.painIgnored);
  return <section aria-label="Punti Volontà" className="space-y-2 rounded-xl border border-cyan-800 bg-cyan-950/30 p-2.5 text-xs">
    <div className="flex flex-wrap justify-between gap-1 font-mono text-cyan-200">
      <strong><Zap size={14} className="mr-1 inline" /> Volontà {will.current}/{will.max}</strong>
      {pain > 0 && <span className="text-amber-200">Dolore −{pain} {pain === 1 ? 'successo' : 'successi'}</span>}
    </div>
    <div className="flex flex-wrap gap-1.5">
      <button type="button" className={tacticalButton} disabled={disabled || pain === 0}
        onClick={() => void execute('spend_will', { key: combatant.key, purpose: 'pain' })}>Ignora una penalità da dolore · 1 Will</button>
      <button type="button" className={tacticalButton} disabled={disabled || will.roundMode !== null}
        onClick={() => void execute('spend_will', { key: combatant.key, purpose: 'reroll' })}>Ritira un dado fallito per tiro d’azione · 1 Will</button>
    </div>
    {will.roundMode === 'reroll' && <p className="text-cyan-200">Ritiro attivo per il round.</p>}
    {will.roundMode === 'fate' && <p className="text-cyan-200">Hai forzato il destino in questo round.</p>}
    {will.spentLast && <p className="text-amber-200">Volontà esaurita · segnala lo svenimento a fine scena.</p>}
  </section>;
}

export function WillFateButton({ action, combatant, execute, busy }: { action?: Pending; combatant?: Combatant; execute: WillAction; busy: boolean }) {
  const will = combatant?.will;
  if (!will || !action?.roll || action.roll.willFate || action.roll.chanceDie || action.accuracyLocked || action.counted || Object.keys(action.damageByTarget ?? {}).length) return null;
  return <button type="button" className={tacticalButton}
    disabled={busy || !will.able || !will.current || will.roundMode === 'reroll'}
    onClick={() => void execute('push_fate', { pendingId: action.id })}>Forza il destino · +1 successo · 1 Will</button>;
}
