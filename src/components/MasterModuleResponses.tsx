import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import type { AdminTrainerListRow } from '../types/pokelar';
import { deleteAdminModuleResponse, saveAdminModuleResponse, type AdminModuleResponse } from '../services/cloudDbClient';
import { FieldGroup, masterField } from './MasterRecordFields';
import { silphMasterAction } from './silphTheme';

const thresholds = [0, 1, 2, 3, 4];
// The existing description field carries the two player-facing text sections.
const effectsHeading = '\n\nEffetti della risposta\n';
const responseScope = (row: AdminModuleResponse) => Number(row.trainer_scope_id ?? row.trainer_id ?? 0);
function responseContent(text: string) {
  const offset = text.lastIndexOf(effectsHeading);
  return offset < 0 ? { description: text, effects: '' } : {
    description: text.slice(0, offset), effects: text.slice(offset + effectsHeading.length),
  };
}
const tierName = (successes: number) => successes === 4 ? '4+' : String(successes);

export function MasterModuleResponses({ moduleId, rows, trainers, refreshed, save = saveAdminModuleResponse, remove = deleteAdminModuleResponse, maxTier = 4 }: {
  moduleId: string; rows: AdminModuleResponse[]; trainers: AdminTrainerListRow[];
  refreshed: () => Promise<void>;
  save?: typeof saveAdminModuleResponse;
  remove?: typeof deleteAdminModuleResponse;
  maxTier?: number;
}) {
  type Draft = Parameters<typeof saveAdminModuleResponse>[0] & { effects: string };
  const [scope, setScope] = useState('');
  const [draft, setDraft] = useState<Draft>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [extraTier, setExtraTier] = useState(5);
  const orphanScopes = [...new Set(rows.map(responseScope))].filter(id => id > 0 && !trainers.some(trainer => Number(trainer.id) === id));
  const visible = rows.filter(row => responseScope(row) === Number(scope))
    .sort((a, b) => a.successes - b.successes);
  const ordered = [...new Set([...thresholds, ...visible.map(row => row.successes)])].sort((a, b) => a - b);

  function edit(successes: number, row?: AdminModuleResponse) {
    setDraft({
      id: row?.id, createOnly: !row, moduleId: row?.module_id ?? moduleId,
      trainerId: scope ? Number(scope) : null, successes,
      successLabel: row?.success_label ?? `${tierName(successes)} successi`,
      title: row?.title ?? '', ...responseContent(row?.description ?? ''),
      telemetry: row?.telemetry ?? '', notes: row?.notes ?? '',
      isSecret: Boolean(Number(row?.is_secret ?? 0)), isActive: Boolean(Number(row?.is_active ?? 1)),
    });
    setStatus('');
  }

  async function mutate(deleting: boolean) {
    if (!draft || busy) return;
    if (deleting && (!draft.id || !window.confirm('Eliminare questa risposta?'))) return;
    setBusy(true);
    setStatus('');
    try {
      if (deleting && draft.id) await remove(draft.id);
      else {
        const { effects, ...payload } = draft;
        await save({
          ...payload, description: effects ? payload.description + effectsHeading + effects : payload.description,
        });
      }
      setDraft(undefined);
      await refreshed();
      setStatus(deleting ? 'Risposta eliminata.' : 'Risposta salvata.');
    } catch (error) {
      setStatus(String(error));
    } finally {
      setBusy(false);
    }
  }

  return <section className="silph-container">
    <div className="silph-titolo-container gap-2">
      <h4 className="text-sm font-semibold">Risposte Master</h4>
    </div>
    <label className="block text-xs text-slate-300">Destinatario della risposta
      <select className={masterField} value={scope} disabled={busy} onChange={event => {
        setScope(event.target.value); setDraft(undefined); setStatus('');
      }}>
        <option value="">Risposta generale</option>
        {trainers.map(trainer => <option key={trainer.id} value={trainer.id}>
          {trainer.name} · {trainer.trnr_code}{Number(trainer.is_archived) ? ' · Archiviato' : ''}
        </option>)}
        {orphanScopes.map(id => <option key={id} value={id}>Allenatore {id} · Non disponibile</option>)}
      </select>
    </label>
    <div className="grid gap-1.5">
      {ordered.map(successes => {
        const matches = visible.filter(row => row.successes === successes);
        return <div key={successes} className="grid grid-cols-[2.25rem_minmax(0,1fr)] items-start gap-2 rounded-lg border border-slate-800 bg-slate-900 p-2 text-sm">
          <span className="font-mono font-semibold text-cyan-300" aria-label={`${tierName(successes)} successi`}>{tierName(successes)}</span>
          {matches.length ? <div className="space-y-1">
            {matches.map(row => {
              const { description, effects } = responseContent(row.description ?? '');
              const secret = Boolean(Number(row.is_secret));
              return <div key={row.id} className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-words font-medium">{row.title || 'Senza titolo'}</p>
                    <p className="text-xs text-slate-400">{Number(row.is_active) ? 'Attiva' : 'Disattivata'}
                      {secret ? ' · Riservata' : ''}{matches.length > 1 ? ` · ${row.module_id}` : ''}</p>
                  </div>
                  <button type="button" className={silphMasterAction} disabled={busy} onClick={() => edit(successes, row)}>
                    <Pencil size={14} /> Modifica <span className="sr-only">{row.title}</span>
                  </button>
                </div>
                {(description || row.telemetry || effects || row.notes) && <details className="text-xs">
                  <summary className="cursor-pointer text-cyan-200">Dettagli della risposta</summary>
                  <div className="mt-1 grid gap-2">
                    {(description || row.telemetry || effects) && <FieldGroup title={secret ? 'Contenuto riservato' : 'Contenuto per il giocatore'}>
                      <dl className="grid gap-1">
                        {Object.entries({ Descrizione: description, Telemetria: row.telemetry, Effetti: effects }).map(([label, value]) => value &&
                          <div key={label}><dt className="text-slate-400">{label}</dt><dd className="whitespace-pre-wrap break-words">{value}</dd></div>)}
                      </dl>
                    </FieldGroup>}
                    {row.notes && <FieldGroup title="Note riservate al Master">
                      <p className="whitespace-pre-wrap break-words">{row.notes}</p>
                    </FieldGroup>}
                  </div>
                </details>}
              </div>;
            })}
          </div> : <button type="button" className={silphMasterAction} disabled={busy} onClick={() => edit(successes)}>
            <Plus size={14} /> Aggiungi <span className="sr-only">{tierName(successes)} successi</span>
          </button>}
        </div>;
      })}
    </div>
    {maxTier > 4 && <div className="flex flex-wrap items-end gap-2">
      <label className="text-xs">Soglia aggiuntiva<input type="number" min={5} max={maxTier} className={masterField}
        value={extraTier} onChange={event => setExtraTier(Number(event.target.value))} /></label>
      <button type="button" className={silphMasterAction} disabled={busy || !Number.isInteger(extraTier) || extraTier < 5 || extraTier > maxTier || ordered.includes(extraTier)}
        onClick={() => edit(extraTier)}>Aggiungi soglia</button>
    </div>}
    {draft && <form className="space-y-3" aria-label={`Risposta a ${tierName(draft.successes)} successi`} onSubmit={event => {
      event.preventDefault(); void mutate(false);
    }}>
      <FieldGroup title={draft.isSecret ? 'Contenuto riservato' : 'Contenuto per il giocatore'}>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs">Titolo<input className={masterField} value={draft.title} required maxLength={300}
            onChange={event => setDraft({ ...draft, title: event.target.value })} /></label>
          <label className="text-xs">Etichetta successi<input className={masterField} value={draft.successLabel} maxLength={120}
            onChange={event => setDraft({ ...draft, successLabel: event.target.value })} /></label>
          <label className="text-xs sm:col-span-2">Descrizione<textarea className={masterField} rows={3} value={draft.description}
            onChange={event => setDraft({ ...draft, description: event.target.value })} /></label>
          <label className="text-xs">Telemetria<textarea className={masterField} rows={2} maxLength={500} value={draft.telemetry ?? ''}
            onChange={event => setDraft({ ...draft, telemetry: event.target.value })} /></label>
          <label className="text-xs">Effetti<textarea className={masterField} rows={2} value={draft.effects}
            onChange={event => setDraft({ ...draft, effects: event.target.value })} /></label>
        </div>
      </FieldGroup>
      <FieldGroup title="Accesso e note del Master">
        <div className="flex flex-wrap gap-3 text-xs">
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={draft.isActive}
            onChange={event => setDraft({ ...draft, isActive: event.target.checked })} /> Risposta attiva</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={draft.isSecret}
            onChange={event => setDraft({ ...draft, isSecret: event.target.checked })} /> Risposta riservata</label>
        </div>
        <label className="block text-xs">Note riservate<textarea className={masterField} rows={2} maxLength={500} value={draft.notes ?? ''}
          onChange={event => setDraft({ ...draft, notes: event.target.value })} /></label>
      </FieldGroup>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={silphMasterAction} disabled={busy}>Salva risposta</button>
        <button type="button" className={silphMasterAction} disabled={busy} onClick={() => setDraft(undefined)}>Annulla</button>
        {draft.id && <button type="button" className={silphMasterAction} disabled={busy} onClick={() => void mutate(true)}>
          <Trash2 size={14} /> Elimina risposta
        </button>}
      </div>
    </form>}
    {status && <p role="status" className="text-sm text-cyan-200">{status}</p>}
  </section>;
}
