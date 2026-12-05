import { useEffect, useState } from 'react';
import { detectionStates, synergyById, type SynergyPair } from '../data/synergies';
import { fetchAdminArchiveDocuments, type AdminModuleResponse } from '../services/cloudDbClient';
import { fetchSynergyResponses, loadSynergies, operationLabels, requestSynergy, synergyAction,
  type OperationStatus, type SynergyDashboard, type SynergyOperation, type SynergyResult as Result } from '../services/synergyClient';
import type { AdminTrainerListRow, ArchiveDocumentEntry } from '../types/pokelar';
import { FieldGroup, masterField } from './MasterRecordFields';
import { silphMasterAction } from './silphTheme';
import { SynergyResult } from './SynergyResult';

function ResultFields({ pair, value, change }: { pair: SynergyPair; value: Result; change: (result: Result) => void }) {
  const [images, setImages] = useState<ArchiveDocumentEntry[]>([]);
  const [imageError, setImageError] = useState('');
  useEffect(() => {
    if (pair.resultType !== 'evidence') return;
    void fetchAdminArchiveDocuments().then(data => setImages(data.documents.filter(doc => doc.category === 'image' && doc.fileUrl)))
      .catch(error => setImageError(String(error)));
  }, [pair.resultType]);
  const setField = (key: string, field: string) => change({ ...value, fields: { ...value.fields, [key]: field } });
  return <div className="grid gap-2 sm:grid-cols-2">
    <label className="text-xs sm:col-span-2">Titolo<input className={masterField} value={value.title} required maxLength={250}
      onChange={event => change({ ...value, title: event.target.value })} /></label>
    <label className="text-xs sm:col-span-2">Risultato per il giocatore<textarea className={masterField} rows={3} maxLength={12000}
      value={value.description} onChange={event => change({ ...value, description: event.target.value })} /></label>
    {pair.fields.map(({ key, label }) => <label key={key} className="text-xs">{label}
      {key === 'detection' || key === 'imageDocumentId'
        ? <select className={masterField} value={value.fields[key] ?? ''} onChange={event => setField(key,event.target.value)}>
          <option value="">—</option>
          {key === 'detection' ? Object.entries(detectionStates).map(([id,name]) => <option key={id} value={id}>{name}</option>)
            : images.map(image => <option key={image.id} value={image.id}>{image.title}</option>)}
        </select>
        : key === 'presences'
          ? <input type="number" min={1} max={999} className={masterField} value={value.fields[key] ?? ''}
            onChange={event => setField(key,event.target.value)} />
          : <textarea className={masterField} rows={2} maxLength={2000} value={value.fields[key] ?? ''}
            onChange={event => setField(key,event.target.value)} />}
    </label>)}
    {imageError && <p role="alert" className="text-xs text-amber-200">{imageError}</p>}
  </div>;
}

function DetectionForm({ trainers, reload }: { trainers: AdminTrainerListRow[]; reload: () => Promise<void> }) {
  const [trainer, setTrainer] = useState('');
  const [target, setTarget] = useState('');
  const [result, setResult] = useState<Result>({ title: 'Rilevazione RADAR', description: '', fields: { detection:'presence' } });
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function send() {
    setBusy(true);
    setMessage('');
    try {
      await requestSynergy({ trainerId: Number(trainer), ...(target.trim() ? { target } : {}), result, requestKey: key }, true);
      setKey(crypto.randomUUID());
      await reload();
      setMessage('Rilevazione inviata.');
    } catch (error) {
      setMessage(String(error));
    } finally {
      setBusy(false);
    }
  }
  return <details className="silph-container">
    <summary className="cursor-pointer text-sm font-semibold text-[#f59e0b]">Invia rilevazione DEX + RADAR</summary>
    <form className="space-y-2" onSubmit={event => { event.preventDefault(); void send(); }}>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-xs">PokéLar destinatario<select className={masterField} value={trainer} required
          onChange={event => setTrainer(event.target.value)}>
          <option value="">Seleziona un allenatore PG</option>
          {trainers.filter(entry => entry.trainer_type === 'PG' && !Number(entry.is_archived)).map(entry =>
            <option key={entry.id} value={entry.id}>{entry.name} · {entry.trnr_code}</option>)}
        </select></label>
        <label className="text-xs">Bersaglio<input className={masterField} maxLength={255} value={target} onChange={event => setTarget(event.target.value)} /></label>
      </div>
      <ResultFields pair={synergyById.get('DEX+RADAR')!} value={result} change={setResult} />
      <button type="submit" className={silphMasterAction} disabled={busy || !result.fields.detection}>Invia rilevazione</button>
      {message && <p role="status" className="text-xs text-slate-200">{message}</p>}
    </form>
  </details>;
}

const terminal = ['published','rejected','cancelled'];
const intentLabels = { authorize: 'Autorizza prova', publish: 'Prepara risultato', reject: 'Rifiuta', cancel: 'Annulla richiesta' } as const;

function OperationCard({ operation, reload }: { operation: SynergyOperation; reload: () => Promise<void> }) {
  const pair = synergyById.get(operation.synergyId)!;
  const [intent, setIntent] = useState<keyof typeof intentLabels>();
  const [trial, setTrial] = useState({ formula: '', dice: 4, difficulty: 1, modifiers: '' });
  const [result, setResult] = useState<Result>(() => ({
    title: '', description: '', fields: { ...operation.input.reusedFields,
      ...(operation.input.imageDocumentId ? { imageDocumentId: operation.input.imageDocumentId } : {}) },
  }));
  const [reason, setReason] = useState('');
  const [templates, setTemplates] = useState<AdminModuleResponse[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const successes = operation.roll?.successes;

  useEffect(() => {
    if (intent !== 'publish') return;
    void fetchSynergyResponses(pair.id).then(rows => {
      const allowed = rows.filter(row => Number(row.is_active) && !Number(row.is_secret) &&
        (!row.trainer_id || Number(row.trainer_id) === operation.trainerId));
      setTemplates(allowed.filter(row => successes === undefined || row.successes === successes ||
        (successes >= 4 && row.successes >= 4 && row.successes < successes))
        .sort((a,b) => b.successes - a.successes || Number(Boolean(b.trainer_id)) - Number(Boolean(a.trainer_id))));
    }).catch(error => setMessage(String(error)));
  }, [intent, pair.id, operation.trainerId, successes]);

  async function submit() {
    if (!intent || busy) return;
    setBusy(true);
    setMessage('');
    try {
      await synergyAction(true, operation.id, intent, intent === 'authorize' ? trial : intent === 'publish' ? { result } : { reason });
      setIntent(undefined);
      await reload();
    } catch (error) {
      setMessage(String(error));
    } finally {
      setBusy(false);
    }
  }

  return <article className="min-w-0 space-y-2 rounded-lg border border-slate-800 bg-slate-900 p-3 break-words">
    <header className="flex flex-wrap justify-between gap-2">
      <h5 className="text-sm font-semibold">{operation.trainerName || `Allenatore ${operation.trainerId}`}
        {operation.trainerCode && <span className="ml-1 font-mono text-xs text-slate-400">{operation.trainerCode}</span>}
      </h5>
      <p className="text-xs text-slate-400">#{operation.id} · {operation.createdAt}</p>
    </header>
    <p className="text-xs text-[#f59e0b]">{pair.modules.join(' + ')} · {pair.name}</p>
    <p className="text-sm">{operation.target}</p>
    <p className="whitespace-pre-wrap text-xs text-slate-300">{operation.intention}</p>
    <p className="text-xs text-slate-400">{operationLabels[operation.status]}</p>
    {operation.trial && <p className="text-xs">{operation.trial.formula} · {operation.trial.dice} dadi · Difficoltà {operation.trial.difficulty}
      {operation.trial.modifiers && ` · ${operation.trial.modifiers}`}</p>}
    {operation.roll && <p className="font-mono text-xs">{operation.roll.dice.join(' · ')} · {operation.roll.successes} successi · {operation.roll.passed ? 'Superata' : 'Fallita'}</p>}
    {operation.result && <SynergyResult pair={pair} result={operation.result} master />}
    {operation.decision && <p className="whitespace-pre-wrap text-xs">{operation.decision}</p>}
    {!terminal.includes(operation.status) && <div className="flex flex-wrap gap-1">
      {(Object.keys(intentLabels) as (keyof typeof intentLabels)[]).filter(key => key !== 'authorize' || operation.status === 'pending')
        .map(key => <button key={key} type="button" className={silphMasterAction} disabled={busy} aria-pressed={intent === key}
          onClick={() => { setIntent(intent === key ? undefined : key); setMessage(''); }}>{intentLabels[key]}</button>)}
    </div>}
    {intent && !terminal.includes(operation.status) && <form className="space-y-2" onSubmit={event => { event.preventDefault(); void submit(); }}>
      {intent === 'authorize' && <FieldGroup title="Prova D6">
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs sm:col-span-2">Formula<input className={masterField} value={trial.formula} required maxLength={250}
            onChange={event => setTrial({ ...trial, formula:event.target.value })} /></label>
          <label className="text-xs">Dadi effettivi<input type="number" className={masterField} min={1} max={50} required value={trial.dice}
            onChange={event => setTrial({ ...trial, dice:Number(event.target.value) })} /></label>
          <label className="text-xs">Difficoltà in successi<input type="number" className={masterField} min={1} max={50} required value={trial.difficulty}
            onChange={event => setTrial({ ...trial, difficulty:Number(event.target.value) })} /></label>
          <label className="text-xs sm:col-span-2">Modificatori inclusi nella riserva<textarea className={masterField} maxLength={1000} value={trial.modifiers}
            onChange={event => setTrial({ ...trial, modifiers:event.target.value })} /></label>
        </div>
      </FieldGroup>}
      {intent === 'publish' && <FieldGroup title={operation.roll ? 'Risultato della prova' : 'Risultato diretto'}>
        <label className="block text-xs">Risposta configurata<select className={masterField} defaultValue="" onChange={event => {
          const row = templates.find(entry => entry.id === Number(event.target.value));
          if (row) setResult({ ...result, title:row.title, description:[row.description,row.telemetry].filter(Boolean).join('\n\n') });
        }}>
          <option value="">Scrivi un risultato personalizzato</option>
          {templates.map(row => <option key={row.id} value={row.id}>{row.success_label} · {row.title} · {row.trainer_id ? 'Allenatore' : 'Generale'}</option>)}
        </select></label>
        <ResultFields pair={pair} value={result} change={setResult} />
      </FieldGroup>}
      {(intent === 'reject' || intent === 'cancel') && <label className="block text-xs">Motivazione per il giocatore
        <textarea className={masterField} rows={2} maxLength={2000} value={reason} required={intent === 'reject'}
          onChange={event => setReason(event.target.value)} /></label>}
      <button type="submit" className={silphMasterAction} disabled={busy}>{intent === 'publish' ? 'Pubblica risultato' : 'Conferma'}</button>
    </form>}
    {message && <p role="alert" className="text-xs text-amber-200">{message}</p>}
  </article>;
}

const views: { label:string; statuses:OperationStatus[] }[] = [
  { label:'Richieste in attesa', statuses:['pending'] },{ label:'Prove autorizzate', statuses:['authorized'] },
  { label:'Risultati da pubblicare', statuses:['rolled'] },{ label:'Operazioni completate', statuses:['published'] },
  { label:'Storico sinergie', statuses:['published','cancelled','rejected'] },
];

export function MasterSynergyOperations({ trainers }: { trainers: AdminTrainerListRow[] }) {
  const [data, setData] = useState<SynergyDashboard>();
  const [view, setView] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function reload(before?: number) {
    setBusy(true);
    setMessage('');
    try {
      const next = await loadSynergies(true,before);
      setData(current => before && current ? { ...next, operations:[...current.operations,...next.operations] } : next);
    } catch (error) {
      setMessage(String(error));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => { void reload(); }, []);
  return <div className="space-y-3">
    <section className="silph-container">
      <div className="silph-titolo-container gap-2">
        <h4 className="text-sm font-semibold text-[#f59e0b]">Operazioni delle sinergie</h4>
        <button type="button" className={silphMasterAction} disabled={busy} onClick={() => void reload()}>Aggiorna richieste</button>
      </div>
      {message && <p role="alert" className="text-xs text-amber-200">{message}</p>}
      {data?.ready === false && <p className="text-sm text-amber-200">Applica la migrazione SQL delle sinergie per attivare le operazioni.</p>}
      {data?.ready && <>
        <nav className="flex flex-wrap gap-1.5" aria-label="Stato operazioni sinergie">
          {views.map((entry,index) => <button key={entry.label} type="button" aria-pressed={view === index}
            className={`silph-tasto-menu ${view === index ? 'silph-tasto-menu-attivo' : ''}`}
            onClick={() => setView(index)}>{entry.label}</button>)}
        </nav>
        {data.operations.some(operation => views[view].statuses.includes(operation.status))
          ? data.operations.filter(operation => views[view].statuses.includes(operation.status))
            .map(operation => <OperationCard key={operation.id} operation={operation} reload={reload} />)
          : <p className="text-sm text-slate-400">Nessuna operazione in questa vista.</p>}
        {view >= 3 && data.nextBefore && <button type="button" className={silphMasterAction} disabled={busy}
          onClick={() => void reload(data.nextBefore!)}>Carica operazioni precedenti</button>}
      </>}
    </section>
    {data?.ready && <DetectionForm trainers={trainers} reload={reload} />}
  </div>;
}
