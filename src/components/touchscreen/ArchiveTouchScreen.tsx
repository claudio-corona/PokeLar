import {visiblePoll} from '../../services/visiblePoll';
import {getCampaignClient} from '../../services/googleAuth';
import {DeviceHeaderButton} from '../DeviceHeader';
import { SilphDialog, SilphTransferChoice, SilphTransferDialog } from '../SilphTransferDialog';
import { silphRadioAction, silphTransferSummary } from '../silphTheme';
import { useEffect, useState, useRef } from 'react';
import { ArrowLeft, Download, Eye, File, FileText, FolderArchive, Image as ImageIcon, RefreshCw, Search, Share2, Users, X } from 'lucide-react';
import {
  copyArchiveDocumentInDb, fetchAuthorizedMediaBlobUrl, fetchMyArchiveFromDb, fetchMyTrainerFromCloudDb, fetchTrainerPeersFromDb
} from '../../services/cloudDbClient';
import type { ArchiveDocumentEntry, PeerTrainerSummary } from '../../types/pokelar';

const fileTypes = {
  pdf: { label: 'PDF', icon: FileText, tone: 'border-rose-500/40 bg-rose-600/20 text-rose-300' },
  image: { label: 'PNG / Img', icon: ImageIcon, tone: 'border-cyan-500/40 bg-cyan-600/20 text-cyan-300' },
  doc: { label: 'Doc', icon: File, tone: 'border-blue-500/40 bg-blue-600/20 text-blue-300' }
};
const fileCategories = ['pdf', 'image', 'doc'] as const;

function fileCategory(doc: ArchiveDocumentEntry) {
  if (doc.category === 'pdf' || doc.contentType === 'application/pdf') return 'pdf';
  if (doc.category === 'image' || doc.contentType?.startsWith('image/')) return 'image';
  return 'doc';
}

interface ArchiveTouchScreenProps {
  onBack: () => void;
}

export function ArchiveTouchScreen({ onBack }: ArchiveTouchScreenProps) {
  const [docs, setDocs] = useState<ArchiveDocumentEntry[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [peers, setPeers] = useState<PeerTrainerSummary[]>([]);
  const [search, setSearch] = useState('');
  const [folder, setFolder] = useState('');
  const [category, setCategory] = useState<'all' | keyof typeof fileTypes>('all');
  const [preview, setPreview] = useState<{ doc: ArchiveDocumentEntry; url?: string }>();
  const [copy, setCopy] = useState<ArchiveDocumentEntry>();
  const [recipient, setRecipient] = useState('');
  const [loadingRecipients, setLoadingRecipients] = useState(false);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);

  const [notes,setNotes]=useState<{text:string;version:string}|null>(null);
  const [notesDraft,setNotesDraft]=useState('');
  const [notesBusy,setNotesBusy]=useState(false);
  const [notesError,setNotesError]=useState('');
  const openNotes=async()=>{
    if(notesBusy)return;
    setNotesBusy(true);setNotesError('');
    try{
      const value=await getCampaignClient().scoped<{text:string;version:string}>('/api/archive/notes');
      setNotes(value);setNotesDraft(value.text);
    }catch(error){setStatus(String(error));}finally{setNotesBusy(false);}
  };
  const saveNotes=async()=>{
    if(!notes||notesBusy)return;
    setNotesBusy(true);setNotesError('');
    try{
      const value=await getCampaignClient().scoped<{text:string;version:string}>('/api/archive/notes','PUT',{text:notesDraft,version:notes.version});
      setNotes(value);setNotesDraft(value.text);
      await refresh();
      setStatus('NOTE salvate.');
    }catch(error){setNotesError(String(error));}finally{setNotesBusy(false);}
  };
  const closeNotes=()=>{
    if(notesBusy)return;
    if(notes&&notesDraft!==notes.text&&!window.confirm('Abbandonare le modifiche a NOTE?'))return;
    setNotes(null);
  };

  const latest=useRef(0);
  const refresh = async (silent=false) => {
    const seq=++latest.current;
    if(!silent){setLoading(true);setStatus('');}
    try {
      const { documents, folders: assignedFolders } = await fetchMyArchiveFromDb();
      if(seq!==latest.current)return;
      setDocs(documents);
      setFolders(assignedFolders);
      setFolder((current) => assignedFolders.includes(current) ? current : '');
      setPreview((current) => current && documents.some((doc) => doc.id === current.doc.id) ? current : undefined);
      setCopy((current) => current && documents.find((doc) => doc.id === current.id && doc.canShare));
    } catch (error) {
      if(seq!==latest.current)return;
      setDocs([]);
      setFolders([]);
      setFolder('');
      setPreview(undefined);
      setCopy(undefined);
      setStatus(String(error));
    } finally {
      if(seq===latest.current)setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
    const stop=import.meta.env?.VITE_CF_SYNC==='1'?visiblePoll(()=>refresh(true),120000,120000,'archive'):undefined;
    return ()=>{stop?.();latest.current++;};
  }, []);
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

  const searched = docs.filter((doc) =>
    (!folder || doc.folderLabel === folder) &&
    `${doc.title} ${doc.description || ''}`.toLowerCase().includes(search.trim().toLowerCase())
  );

  const visible = searched.filter((doc) => category === 'all' || fileCategory(doc) === category);
  const target = peers.find((peer) => String(peer.id) === recipient);

  const chooseRecipients = async (doc: ArchiveDocumentEntry) => {
    setCopy(doc);
    setRecipient('');
    setPeers([]);
    setStatus('');
    setLoadingRecipients(true);
    try {
      const [trainers, own] = await Promise.all([fetchTrainerPeersFromDb(), fetchMyTrainerFromCloudDb()]);
      setPeers(trainers.filter((trainer) => trainer.id !== own?.trainerId));
    } catch (error) {
      setStatus(String(error));
    } finally {
      setLoadingRecipients(false);
    }
  };

  const share = async () => {
    if (!copy || !target || sending) return;
    setSending(true);
    setStatus('');
    try {
      await copyArchiveDocumentInDb(copy.id, target.id);
      setCopy(undefined);
      setStatus(`Documento condiviso con ${target.name}.`);
    } catch (error) {
      setStatus(String(error));
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="space-y-3 text-slate-200">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
        <div className="flex items-center gap-2">
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-amber-500/40 bg-amber-600/20 text-amber-400"><FolderArchive className="h-3.5 w-3.5" /></span>
          <div>
            <h2 className="inline text-xs font-bold uppercase tracking-wider text-slate-100">Modulo ARCHIVE</h2>
            <span className="ml-2 font-mono text-[10px] text-amber-400">Memoria Silph &amp; File</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className={silphRadioAction} disabled={notesBusy} onClick={()=>void openNotes()}><FileText className="h-3 w-3"/>NOTE</button>
          <DeviceHeaderButton kind="refresh" className="flex items-center gap-1 rounded border border-slate-800 bg-slate-900 p-1 font-mono text-[10px] text-amber-400 hover:border-amber-500/40 hover:text-amber-300" onClick={()=>void refresh()} disabled={loading}>
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} /> Aggiorna
          </DeviceHeaderButton>
          <DeviceHeaderButton kind="back" className="flex items-center gap-1 rounded border border-slate-800 bg-slate-900 p-1 font-mono text-[10px] text-slate-400 hover:bg-slate-800 hover:text-slate-200" onClick={onBack}>
            <ArrowLeft className="h-3 w-3" /> Indietro
          </DeviceHeaderButton>
        </div>
      </header>
      <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-900 p-2.5 font-mono text-[10px]">
        <div className="flex flex-wrap gap-2">
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-slate-800 bg-slate-950 px-2 text-slate-400 focus-within:border-amber-500/50">
            <Search className="h-3 w-3 shrink-0" />
            <input className="min-w-0 flex-1 bg-transparent py-1.5 text-slate-200 outline-none" aria-label="Cerca documenti" placeholder="Cerca documenti" value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          <select aria-label="Cartella" className="max-w-full rounded-lg border border-slate-800 bg-slate-950 px-2 py-1.5 text-slate-200" value={folder} onChange={(e) => setFolder(e.target.value)}>
            <option value="">Tutte le cartelle</option>
            {folders.map((label) => <option key={label} value={label}>{label}</option>)}
          </select>
        </div>
        <div className="flex flex-wrap gap-1.5" aria-label="Tipi di documento">
          <button aria-pressed={category === 'all'} className={`rounded border px-2 py-1 transition-colors ${category === 'all' ? 'border-amber-500/30 bg-amber-500/20 font-bold text-amber-300' : 'border-transparent text-slate-400 hover:text-slate-200'}`} onClick={() => setCategory('all')}>Tutti ({searched.length})</button>
          {fileCategories.map((value) => {
            const { label, icon: Icon, tone } = fileTypes[value];
            return <button key={value} aria-pressed={category === value} onClick={() => setCategory(value)}
              className={`flex items-center gap-1 rounded border px-2 py-1 transition-colors ${category === value ? tone : 'border-transparent text-slate-400 hover:text-slate-200'}`}>
              <Icon className="h-3 w-3" /> {label} ({searched.filter((doc) => fileCategory(doc) === value).length})
            </button>;
          })}
        </div>
      </div>
      {status && !copy && <p role="status" className="rounded-lg border border-amber-500/30 bg-amber-950/30 px-3 py-2 font-mono text-[11px] text-amber-300">{status}</p>}
      {loading && <p className="font-mono text-[11px] text-slate-400">Caricamento documenti…</p>}
      {!loading && !visible.length && !status && <p className="rounded-xl border border-slate-800 bg-slate-900 p-3 font-mono text-[11px] text-slate-400">Nessun documento disponibile.</p>}
      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
        {visible.map((doc) => {
          const { label, icon: Icon, tone } = fileTypes[fileCategory(doc)];
          return <article key={doc.id} className="group flex flex-col justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/90 p-2.5 transition-colors hover:border-amber-500/40">
            <div className="flex items-start gap-2.5">
              <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${tone}`}><Icon className="h-5 w-5" /></span>
              <div className="min-w-0 flex-1">
                <h3 className="truncate text-xs font-semibold text-slate-100 group-hover:text-amber-300" title={doc.title}>{doc.title}</h3>
                <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[10px] text-slate-400">
                  <span className={`rounded border px-1 text-[9px] uppercase ${tone}`}>{label}</span>
                  {doc.folderLabel && <span>{doc.folderLabel}</span>}
                </div>
                {doc.description && <p className="mt-1 break-words text-[11px] text-slate-400">{doc.description}</p>}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-slate-800/60 pt-1.5">
              {doc.canShare && <button className={`${silphRadioAction} border-cyan-500/40 bg-cyan-950/70 px-2`} aria-label={`Condividi ${doc.title}`}
                disabled={sending || loadingRecipients} onClick={() => void chooseRecipients(doc)}><Share2 className="h-3 w-3" /> Condividi</button>}
              <button className={`${silphRadioAction} px-2 text-amber-300`} onClick={() => void open(doc)}><Eye className="h-3 w-3" /> Anteprima</button>
              {doc.fileUrl && <button className={`${silphRadioAction} px-2 text-slate-300`} onClick={() => void open(doc, true)}><Download className="h-3 w-3" /> Scarica</button>}
            </div>
          </article>;
        })}
      </div>
      {preview && <div className="space-y-2 rounded-xl border border-amber-500/30 bg-slate-950 p-3">
        <header className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
          <h3 className="min-w-0 break-words font-mono text-xs font-bold text-amber-300">{preview.doc.title}</h3>
          <button className={silphRadioAction} aria-label="Chiudi anteprima" onClick={() => setPreview(undefined)}><X className="h-4 w-4" /></button>
        </header>
        {preview.url && preview.doc.contentType?.startsWith('image/') ? <img className="mx-auto max-h-[60dvh] max-w-full object-contain" src={preview.url} alt={preview.doc.title} /> :
          preview.url && preview.doc.contentType === 'application/pdf' ? <iframe title={preview.doc.title} className="h-80 w-full" src={preview.url} /> :
            <p className="whitespace-pre-wrap break-words text-xs">{preview.doc.contentText || preview.doc.description || 'File disponibile per il download.'}</p>}
      </div>}
      {notes&&<SilphDialog icon={FileText} title="NOTE" subtitle="Documento personale" wide onClose={closeNotes}>
        <textarea aria-label="Note personali" className="min-h-[45dvh] w-full rounded-lg border border-amber-500/30 bg-slate-950 p-3 text-sm text-slate-100 outline-none focus:border-amber-400" maxLength={100000} disabled={notesBusy} value={notesDraft} onChange={event=>setNotesDraft(event.target.value)}/>
        {notesError&&<p role="alert" className="text-sm text-amber-300">{notesError}</p>}
        <div className="flex justify-end gap-2"><button type="button" className={silphRadioAction} disabled={notesBusy} onClick={closeNotes}>Chiudi</button><button type="button" className={silphRadioAction} disabled={notesBusy} onClick={()=>void saveNotes()}>{notesBusy?'Salvataggio…':'Salva NOTE'}</button></div>
      </SilphDialog>}
      {copy && <SilphTransferDialog icon={Share2} title="Condividi documento" subtitle="Memoria Silph · ARCHIVE"
        confirmLabel="Condividi accesso" busyLabel="Condivisione…" busy={sending} canConfirm={Boolean(target) && !loadingRecipients}
        onClose={() => setCopy(undefined)} onConfirm={share}
        summary="Il destinatario potrà aprire lo stesso documento in ARCHIVE.">
        <div className={`${silphTransferSummary} flex items-center gap-2.5`}>
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-amber-500/40 bg-amber-600/20 text-amber-400"><FileText className="h-5 w-5" /></span>
          <div className="min-w-0">
            <h4 className="break-words text-xs font-bold">{copy.title}</h4>
            {copy.folderLabel && <p className="font-mono text-[10px] text-slate-400">{copy.folderLabel}</p>}
          </div>
        </div>
        <fieldset>
          <legend className="mb-2 flex items-center gap-1.5 font-mono text-xs font-bold text-slate-200"><Users className="h-3.5 w-3.5 text-cyan-400" /> Allenatore destinatario</legend>
          {peers.length > 0 && <div className="grid max-h-52 gap-1.5 overflow-y-auto pr-1">
            {peers.map((peer) => <SilphTransferChoice key={peer.id} group="archiveRecipient" value={String(peer.id)} name={peer.name}
              description={[peer.trnrCode, peer.trainerType].filter(Boolean).join(' · ')}
              selected={recipient === String(peer.id)} onSelect={() => setRecipient(String(peer.id))} disabled={sending} />)}
          </div>}
          {!peers.length && <p className="font-mono text-[10px] text-slate-400">{loadingRecipients ? 'Caricamento…' : 'Nessun destinatario disponibile'}</p>}
        </fieldset>
        {status && <p role="status" className="font-mono text-[11px] text-amber-300">{status}</p>}
      </SilphTransferDialog>}
    </section>
  );
}
