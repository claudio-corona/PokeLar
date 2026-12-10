import {DeviceHeaderButton} from './DeviceHeader';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronRight, Dices } from 'lucide-react';
import { detectionStates, synergyById, type OperationalSynergy } from '../data/synergies';
import { fetchMyArchiveFromDb } from '../services/cloudDbClient';
import { loadSynergies, loadSynergyDexScans, operationLabels, requestSynergy, synergyAction, type SynergyDashboard, type SynergyOperation } from '../services/synergyClient';
import type { ArchiveDocumentEntry } from '../types/pokelar';
import { masterField } from './MasterRecordFields';
import { SynergyResult } from './SynergyResult';

export const synergyActionClass = 'silph-tasto-menu text-[#f59e0b] hover:text-amber-200 hover:border-amber-500/60';

export function usePlayerSynergies(trainerId: number | undefined, checking: boolean, slots: string) {
  const [snapshot, setSnapshot] = useState<{ trainerId: number; data: SynergyDashboard }>();
  const [error, setError] = useState('');
  const generation = useRef(0);
  const refresh = useCallback(async () => {
    if (!trainerId) return;
    const run = ++generation.current;
    try {
      const data = await loadSynergies();
      if (run === generation.current) {
        setSnapshot({ trainerId,data });
        setError('');
      }
    } catch (problem) {
      if (run === generation.current) setError(String(problem));
    }
  }, [trainerId]);

  useEffect(() => {
    if (!checking || !trainerId) return;
    const poll = () => { if (document.visibilityState === 'visible') void refresh(); };
    poll();
    const timer = window.setInterval(poll, 8000);
    document.addEventListener('visibilitychange', poll);
    return () => {
      generation.current++;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', poll);
    };
  }, [checking, trainerId, slots, refresh]);
  return { data:snapshot?.trainerId === trainerId ? snapshot?.data : undefined, error, refresh };
}

function PlayerOperation({ operation, usable, refresh }: {
  operation: SynergyOperation; usable: boolean; refresh: () => Promise<void>;
}) {
  const pair = synergyById.get(operation.synergyId)!;
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function act(action: string) {
    setBusy(true);
    setError('');
    try {
      await synergyAction(false,operation.id,action);
      await refresh();
    } catch (problem) {
      setError(String(problem));
    } finally {
      setBusy(false);
    }
  }
  return <article className="space-y-2 rounded-lg border border-slate-800 bg-slate-900 p-2.5">
    <div className="flex flex-wrap justify-between gap-1">
      <h5 className="text-xs font-semibold text-[#f59e0b]">{pair.modules.join(' + ')} · {operation.target}</h5>
      <time className="text-[11px] text-slate-400">{operation.createdAt}</time>
    </div>
    <p className="whitespace-pre-wrap break-words text-xs text-slate-300">{operation.intention}</p>
    <p className="text-xs text-slate-400">{operationLabels[operation.status]}</p>
    {operation.trial && <p className="text-xs">{operation.trial.formula} · {operation.trial.dice} dadi · Difficoltà {operation.trial.difficulty}
      {operation.trial.modifiers && ` · ${operation.trial.modifiers}`}</p>}
    {operation.roll && <p className="text-xs font-mono">{operation.roll.dice.join(' · ')} · {operation.roll.successes} successi · {operation.roll.passed ? 'Superata' : 'Fallita'}</p>}
    {operation.status === 'authorized' && (usable
      ? <button type="button" className={synergyActionClass} disabled={busy} onClick={() => void act('roll')}><Dices size={14} /> Tira i dadi autorizzati</button>
      : <p className="text-xs text-slate-400">Installa e abilita i due moduli per eseguire la prova.</p>)}
    {operation.result && <SynergyResult pair={pair} result={operation.result} />}
    {operation.result && pair.archive && (operation.archiveDocumentId
      ? <p className="text-xs text-slate-400">Salvato in ARCHIVE.</p>
      : <button type="button" className={synergyActionClass} disabled={busy} onClick={() => void act('archive')}>Salva in ARCHIVE</button>)}
    {operation.decision && <p className="whitespace-pre-wrap break-words text-xs">{operation.decision}</p>}
    {error && <p role="alert" className="text-xs text-amber-200">{error}</p>}
  </article>;
}

function RequestForm({ pair, history, done }: {
  pair: OperationalSynergy; history: SynergyOperation[]; done: () => Promise<void>;
}) {
  const [target, setTarget] = useState('');
  const [intention, setIntention] = useState('');
  const [reference, setReference] = useState('');
  const [images, setImages] = useState<ArchiveDocumentEntry[]>([]);
  const [scans, setScans] = useState<Awaited<ReturnType<typeof loadSynergyDexScans>>['scans']>([]);
  const [dexScan, setDexScan] = useState('');
  const [key] = useState(() => crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const subject = pair.resultType === 'biological' ? history.find(row => row.id === Number(reference)) : undefined;
  useEffect(() => {
    if (pair.resultType === 'biological') {
      void loadSynergyDexScans().then(data => setScans(data.scans)).catch(error => setMessage(String(error)));
    }
    if (pair.resultType !== 'evidence') return;
    void fetchMyArchiveFromDb().then(data => setImages(data.documents.filter(doc => doc.category === 'image' && doc.fileUrl)))
      .catch(error => setMessage(String(error)));
  }, [pair.resultType]);

  async function send() {
    setBusy(true);
    setMessage('');
    try {
      await requestSynergy({ synergyId:pair.id,target:subject?.target ?? target,intention,requestKey:key,
        ...(subject ? { subjectOperationId:subject.id } : dexScan ? { dexScanId:Number(dexScan) } : {}),
        ...(pair.resultType === 'evidence' && reference ? { imageDocumentId:Number(reference) } : {}) });
      await done();
    } catch (problem) {
      setMessage(String(problem));
    } finally {
      setBusy(false);
    }
  }
  return <form className="space-y-2" onSubmit={event => { event.preventDefault(); void send(); }}>
    {pair.resultType === 'biological' && <label className="block text-xs">Referto precedente dello stesso soggetto
      <select className={masterField} value={reference} onChange={event => setReference(event.target.value)}>
        <option value="">Nuovo soggetto</option>
        {history.filter(row => row.result && ['DEX+MED','DEX+RADAR'].includes(row.synergyId)).map(row =>
          <option key={row.id} value={row.id}>{row.target} · {row.createdAt}</option>)}
      </select>
    </label>}
    {pair.resultType === 'biological' && !subject && scans.length > 0 && <label className="block text-xs">Scansione DEX dello stesso soggetto
      <select className={masterField} value={dexScan} onChange={event => setDexScan(event.target.value)}>
        <option value="">Nessuna scansione associata</option>
        {scans.map(scan => <option key={scan.id} value={scan.id}>{scan.name} · {scan.createdAt}</option>)}
      </select>
    </label>}
    <label className="block text-xs">Bersaglio<input className={masterField} value={subject?.target ?? target} required maxLength={255} readOnly={Boolean(subject)}
      onChange={event => setTarget(event.target.value)} /></label>
    <label className="block text-xs">Intenzione dichiarata<textarea className={masterField} rows={2} value={intention} required maxLength={2000}
      onChange={event => setIntention(event.target.value)} /></label>
    {pair.resultType === 'evidence' && <label className="block text-xs">Immagine già acquisita in ARCHIVE
      <select className={masterField} value={reference} onChange={event => setReference(event.target.value)}>
        <option value="">Nessuna immagine allegata</option>
        {images.map(image => <option key={image.id} value={image.id}>{image.title}</option>)}
      </select>
    </label>}
    <button type="submit" className={synergyActionClass} disabled={busy}>Invia richiesta</button>
    {message && <p role="alert" className="text-xs text-amber-200">{message}</p>}
  </form>;
}

export function PlayerSynergies({ available, dashboard, selected, onBack, onCatalog, refresh, error }: {
  available: OperationalSynergy[]; dashboard?: SynergyDashboard; selected?: string; onBack: () => void;
  onCatalog: () => void; refresh: () => Promise<void>; error: string;
}) {
  const [view, setView] = useState<'available' | 'history'>('available');
  const [request, setRequest] = useState('');
  const [extra, setExtra] = useState<SynergyOperation[]>([]);
  const [cursor, setCursor] = useState<number | null>();
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState(selected ?? '');
  const availableIds = new Set(available.map(pair => pair.id));
  const history = [...new Map([...(dashboard?.operations ?? []),...extra].map(row => [row.id,row])).values()];
  const next = cursor === undefined ? dashboard?.nextBefore : cursor;
  async function loadMore() {
    if (!next || loading) return;
    setLoading(true);
    setMessage('');
    try {
      const page = await loadSynergies(false,next);
      setExtra(current => [...current,...page.operations]);
      setCursor(page.nextBefore);
    } catch (problem) {
      setMessage(String(problem));
    } finally {
      setLoading(false);
    }
  }
  return <section className="silph-container">
    <div className="silph-titolo-container gap-2">
      <h4 className="text-sm font-semibold text-[#f59e0b]">Sinergie moduli</h4>
      <DeviceHeaderButton kind="refresh" type="button" className="silph-tasto-menu" onClick={()=>void refresh()}>Aggiorna</DeviceHeaderButton>
      <DeviceHeaderButton kind="back" type="button" className="silph-tasto-menu" onClick={onBack}><ArrowLeft size={12} /> Indietro</DeviceHeaderButton>
    </div>
    <nav aria-label="Viste sinergie" className="flex flex-wrap gap-1.5">
      <button type="button" className={synergyActionClass} aria-pressed={view === 'available'} onClick={() => setView('available')}>Disponibili · {available.length}</button>
      <button type="button" className={synergyActionClass} aria-pressed={view === 'history'} onClick={() => setView('history')}>Richieste e risultati</button>
      <button type="button" className="silph-tasto-menu" onClick={onCatalog}>Catalogo consultivo <ChevronRight size={12} /></button>
    </nav>
    {filter && <button type="button" className="silph-tasto-menu" onClick={() => setFilter('')}>Mostra tutte</button>}
    {error && <p role="alert" className="text-xs text-amber-200">{error}</p>}
    {view === 'available' && <>
      {!available.length && <p className="text-xs text-slate-400">Nessuna operazione disponibile con i moduli attuali.</p>}
      {available.filter(pair => !filter || pair.id === filter).map(pair => {
        const radar = pair.resultType === 'detection' ? dashboard?.detection : undefined;
        const latest = dashboard?.latest?.find(row => row.synergyId === pair.id) ?? radar;
        const detection = latest?.result?.fields.detection as keyof typeof detectionStates | undefined;
        const radarState = radar?.result?.fields.detection as keyof typeof detectionStates | undefined;
        return <article key={pair.id} className="space-y-2 rounded-lg border border-amber-500/30 bg-slate-900 p-2.5">
          <h5 className="text-sm font-semibold">{pair.name}</h5>
          <p className="font-mono text-xs text-[#f59e0b]">{pair.modules.join(' + ')}</p>
          <p className="text-xs text-slate-200">{pair.effect}</p>
          <p className="text-xs text-amber-200">{pair.mode === 'monitoring' ? 'Monitoraggio disponibile' : 'Operazione disponibile'}</p>
          <button type="button" className={synergyActionClass} aria-expanded={request === pair.id}
            onClick={() => setRequest(request === pair.id ? '' : pair.id)}>Richiedi operazione</button>
          {request === pair.id && <RequestForm pair={pair} history={history} done={async () => {
            await refresh(); setRequest(''); setView('history');
          }} />}
          {radarState && radar?.id !== latest?.id && <p className="text-xs text-slate-300">{detectionStates[radarState]}</p>}
          {latest?.result ? <details className="rounded border border-slate-800 p-2">
            <summary className="cursor-pointer text-xs text-slate-200">Ultimo risultato · {detection ? detectionStates[detection] : latest.result.title}</summary>
            <div className="pt-2"><SynergyResult pair={pair} result={latest.result} /></div>
          </details> : <p className="text-xs text-slate-400">Nessun risultato acquisito.</p>}
        </article>;
      })}
    </>}
    {view === 'history' && <>
      {history.filter(row => !filter || row.synergyId === filter).map(row =>
        <PlayerOperation key={row.id} operation={row} usable={availableIds.has(row.synergyId)} refresh={refresh} />)}
      {!history.some(row => !filter || row.synergyId === filter) && <p className="text-xs text-slate-400">Nessuna richiesta o risultato.</p>}
      {next && <button type="button" disabled={loading} className={synergyActionClass} onClick={() => void loadMore()}>Carica risultati precedenti</button>}
      {message && <p role="alert" className="text-xs text-amber-200">{message}</p>}
    </>}
  </section>;
}
