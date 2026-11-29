import { useEffect, useState } from 'react';
import { ArrowLeft, Copy, Download, Eye, FolderArchive, RefreshCw, Search } from 'lucide-react';
import {
  copyArchiveDocumentInDb, fetchAuthorizedMediaBlobUrl, fetchMyArchiveDocumentsFromDb, fetchMyTrainerFromCloudDb, fetchTrainerPeersFromDb
} from '../../services/cloudDbClient';
import type { ArchiveDocumentEntry, PeerTrainerSummary } from '../../types/pokelar';

interface ArchiveTouchScreenProps {
  onBack: () => void;
  onLaunchTest?: (moduleId: string) => void;
  onLaunchCustomDice?: (title: string, count: number, moduleId: string) => void;
}

export function ArchiveTouchScreen({ onBack, onLaunchTest, onLaunchCustomDice }: ArchiveTouchScreenProps) {
  const [docs, setDocs] = useState<ArchiveDocumentEntry[]>([]);
  const [peers, setPeers] = useState<PeerTrainerSummary[]>([]);
  const [search, setSearch] = useState('');
  const [folder, setFolder] = useState('');
  const [preview, setPreview] = useState<{ doc: ArchiveDocumentEntry; url?: string }>();
  const [copy, setCopy] = useState<ArchiveDocumentEntry>();
  const [recipient, setRecipient] = useState('');
  const [loadingRecipients, setLoadingRecipients] = useState(false);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    setLoading(true);
    setStatus('');
    try {
      setDocs(await fetchMyArchiveDocumentsFromDb());
    } catch (error) {
      setDocs([]);
      setStatus(String(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void refresh(); }, []);
  useEffect(() => () => {
    if (preview?.url) URL.revokeObjectURL(preview.url);
  }, [preview]);

  const open = async (doc: ArchiveDocumentEntry, download = false) => {
    try {
      const url = doc.fileUrl ? await fetchAuthorizedMediaBlobUrl(doc.fileUrl) : undefined;
      if (download && url) {
        const link = document.createElement('a');
        link.href = url;
        link.download = doc.originalFilename || doc.title;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      } else {
        setPreview({ doc, url });
      }
    } catch (error) {
      setStatus(String(error));
    }
  };

  const folders = [...new Set(docs.map((doc) => doc.folderLabel).filter(Boolean))];
  const visible = docs.filter((doc) =>
    (!folder || doc.folderLabel === folder) &&
    `${doc.title} ${doc.description || ''}`.toLowerCase().includes(search.trim().toLowerCase())
  );

  return (
    <section className="space-y-3 p-3 text-slate-200">
      <header className="flex items-center justify-between rounded-xl border border-amber-500/30 bg-slate-950 p-3">
        <button onClick={onBack} aria-label="Indietro"><ArrowLeft size={18} /></button>
        <h2 className="flex items-center gap-2 font-mono text-amber-300"><FolderArchive size={18} /> ARCHIVE</h2>
        <button onClick={refresh} aria-label="Aggiorna" disabled={loading}><RefreshCw size={16} /></button>
      </header>
      <div className="flex flex-wrap gap-2">
        <label className="flex flex-1 items-center gap-2 rounded border border-slate-700 bg-slate-950 px-2">
          <Search size={14} />
          <input className="min-w-0 flex-1 bg-transparent p-2" placeholder="Cerca documenti" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <select aria-label="Cartella" className="rounded border border-slate-700 bg-slate-950 p-2" value={folder} onChange={(e) => setFolder(e.target.value)}>
          <option value="">Tutte le cartelle</option>
          {folders.map((label) => <option key={label} value={label ?? ''}>{label}</option>)}
        </select>
      </div>
      {status && <p role="status" className="text-amber-300">{status}</p>}
      {loading && <p>Caricamento documenti…</p>}
      {!loading && !visible.length && !status && <p>Nessun documento disponibile.</p>}
      {visible.map((doc) => (
        <article key={doc.id} className="flex items-center gap-2 rounded-xl border border-amber-500/20 bg-slate-950 p-3">
          <div className="min-w-0 flex-1">
            <h3 className="truncate font-semibold">{doc.title}</h3>
            <p className="text-xs text-slate-400">{[doc.folderLabel, doc.description].filter(Boolean).join(' · ')}</p>
          </div>
          <button aria-label="Anteprima" onClick={() => open(doc)}><Eye size={18} /></button>
          {doc.fileUrl && <button aria-label="Scarica" onClick={() => open(doc, true)}><Download size={18} /></button>}
          <button aria-label="Invia una copia" onClick={async () => {
            setCopy(doc);
            setRecipient('');
            setPeers([]);
            setStatus('');
            setLoadingRecipients(true);
            try {
              const [trainers, own] = await Promise.all([fetchTrainerPeersFromDb(), fetchMyTrainerFromCloudDb()]);
              setPeers(trainers.filter((trainer) => trainer.id !== own?.trainerId));
            } catch (error) { setStatus(String(error)); }
            finally { setLoadingRecipients(false); }
          }} disabled={sending || loadingRecipients}><Copy size={18} /></button>
        </article>
      ))}
      {preview && <div className="space-y-2 rounded border border-amber-500/30 bg-slate-950 p-3">
        <button className="text-amber-300" onClick={() => setPreview(undefined)}>Chiudi anteprima</button>
        {preview.url && preview.doc.contentType?.startsWith('image/') ? <img src={preview.url} alt={preview.doc.title} /> :
          preview.url && preview.doc.contentType === 'application/pdf' ? <iframe title={preview.doc.title} className="h-80 w-full" src={preview.url} /> :
            <p className="whitespace-pre-wrap">{preview.doc.contentText || preview.doc.description || 'File disponibile per il download.'}</p>}
      </div>}
      {copy && <form className="flex flex-wrap items-center gap-2 rounded border border-amber-500/30 p-3" onSubmit={async (event) => {
        event.preventDefault();
        const target = peers.find((peer) => String(peer.id) === recipient);
        if (!target || sending) return;
        setSending(true);
        setStatus('');
        try {
          await copyArchiveDocumentInDb(copy.id, target.id);
          setCopy(undefined);
          setStatus(`Copia inviata a ${target.name}.`);
        } catch (error) { setStatus(String(error)); }
        finally { setSending(false); }
      }}>
        <label>Copia per <select required disabled={sending || loadingRecipients} className="bg-slate-900 p-1" value={recipient} onChange={(e) => setRecipient(e.target.value)}>
          <option value="">{loadingRecipients ? 'Caricamento…' : 'Seleziona destinatario'}</option>
          {peers.map((peer) => <option key={peer.id} value={peer.id}>{peer.name}</option>)}
        </select></label>
        <button type="submit" disabled={!recipient || sending || loadingRecipients} className="text-amber-300 disabled:opacity-50">{sending ? 'Invio…' : 'Invia copia'}</button>
        <button type="button" disabled={sending || loadingRecipients} onClick={() => setCopy(undefined)}>Annulla</button>
      </form>}
      {(onLaunchTest || onLaunchCustomDice) && <button className="rounded border border-amber-500/30 px-3 py-2 text-amber-300" onClick={() => {
        if (onLaunchCustomDice) onLaunchCustomDice('Consultazione Memoria ARCHIVE & Documenti', 4, 'ARCHIVE');
        else onLaunchTest?.('ARCHIVE');
      }}>Test modulo ARCHIVE (4d6)</button>}
    </section>
  );
}
