import {CampaignTimePanel} from './CampaignTime';
import { ItemEffectEditor, HeldEffectEditor } from './ItemEffects';
import { TypeMatchupSummary } from './TypeMatchupSummary';
import { apiRequest } from '../services/apiClient';
import { BattleControl } from './battle/BattleControl';
import { MasterComEditor } from './MasterComEditor';
import { ProgressionPanel, ProgressionRulesPanel } from './ProgressionPanel';
import { silphDialogSurface, silphMasterAction } from './silphTheme';
import { SilphDialogHeader } from './SilphTransferDialog';
import { useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRightLeft, BookOpen, Database, FolderArchive, Plus, Search, Swords, X } from 'lucide-react';
import * as db from '../services/cloudDbClient';
import type { AdminTrainerListRow, ArchiveDocumentEntry, ArchiveFolderEntry, BorsaItem, CloudTrainerBundle, ModuleDefinitionEntry, PokelarConfig, TrainerSkillEntry, TrainerStatus } from '../types/pokelar';

import { EditorTabs, FieldGroup, NumberStepper, PointBudget, RecordFields, localizeNature } from './MasterRecordFields';
import { canonicalSkill, trainerSkillEntries, trainerSkillGroups } from '../data/pokeroleSkills';
import { CatalogPicker, MasterPokemonAutoFields, MasterPokemonFields, PokeballPicker } from './MasterPokemonFields';

const field = 'w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 focus:border-cyan-500 focus:outline-none';
const button = silphMasterAction;
const primary = silphMasterAction;

function RecordPanel({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  return <div className="absolute inset-0 z-20 flex justify-end bg-black/60" onKeyDown={(event) => {
    if (event.key === 'Escape') { event.stopPropagation(); close(); }
  }}>
    <section role="dialog" aria-modal="true" aria-label={title} className="flex h-full w-full max-w-4xl flex-col border-l border-cyan-500/40 bg-slate-900 shadow-2xl">
      <header className="flex items-center justify-between gap-3 border-b border-slate-800 bg-slate-950 px-4 py-3">
        <h3 className="font-display text-sm font-bold tracking-wide text-slate-100">{title}</h3>
        <button type="button" aria-label="Chiudi scheda" className={silphMasterAction} onClick={close}><X size={17} /></button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">{children}</div>
    </section>
  </div>;
}

function ListTools({ query, setQuery, descending, setDescending, children }: {
  query: string; setQuery: (query: string) => void; descending: boolean; setDescending: (value: boolean) => void; children?: ReactNode;
}) {
  return <div className="flex flex-wrap items-center gap-2">
    <label className="relative min-w-36 flex-1">
      <Search className="absolute left-2.5 top-2 text-slate-400" size={15} />
      <input type="search" aria-label="Cerca record" placeholder="Cerca…" value={query} onChange={(event) => setQuery(event.target.value)}
        className={field + ' pl-8'} />
    </label>
    <select className={field + ' max-w-36'} aria-label="Ordina per nome" value={descending ? 'desc' : 'asc'} onChange={(event) => setDescending(event.target.value === 'desc')}>
      <option value="asc">A–Z</option><option value="desc">Z–A</option>
    </select>
    {children}
  </div>;
}

function CompactTable({ headings, children }: { headings: string[]; children: ReactNode }) {
  return <div className="max-h-[72vh] overflow-auto rounded-xl border border-slate-800">
    <table className="w-full text-left text-sm">
      <thead className="sticky top-0 bg-slate-950 text-xs font-semibold text-slate-400">
        <tr>{headings.map((heading, index) => <th key={index} scope="col" className="px-3 py-2">{heading}</th>)}</tr>
      </thead>
      <tbody className="divide-y divide-slate-800 bg-slate-900/70">{children}</tbody>
    </table>
  </div>;
}

interface MasterAdminModalProps {
  isOpen: boolean;
  onClose: () => void;
  onEncyclopediasUpdated: () => Promise<void> | void;
  onAccountChanged?: () => Promise<void> | void;
  onCampaignChanged?: () => Promise<void> | void;
}

type ArchiveDraft = Omit<ArchiveDocumentEntry, 'id' | 'createdAt'> & { id?: number };
const emptyArchive: ArchiveDraft = {
  title: '', category: 'doc', folderLabel: null, description: '', assignedTrainerIds: []
};

function ArchiveAssignmentFields({ assignedTrainerIds, trainers, onChange }: {
  assignedTrainerIds: number[];
  trainers: AdminTrainerListRow[];
  onChange: (ids: number[]) => void;
}) {
  const [query, setQuery] = useState('');
  const matchingTrainers = trainers.filter((trainer) =>
    `${trainer.name} ${trainer.trnr_code}`.toLowerCase().includes(query.trim().toLowerCase())
  );
  return <FieldGroup title="Allenatori assegnati">
    <div className="w-full space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <input type="search" aria-label="Cerca allenatori" placeholder="Cerca per nome o codice…" value={query}
          onChange={(event) => setQuery(event.target.value)} className={field + ' min-w-36 flex-1'} />
        <span className="font-mono text-xs text-cyan-300">{assignedTrainerIds.length} selezionati</span>
      </div>
      <div className="min-h-48 max-h-80 space-y-1 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950 p-1">
        {matchingTrainers.map((trainer) => <label key={trainer.id} className="flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm text-slate-100 hover:bg-cyan-950/40">
          <input type="checkbox" className="size-4 shrink-0 accent-cyan-500" checked={assignedTrainerIds.includes(trainer.id)}
            onChange={(event) => onChange(event.target.checked
              ? [...assignedTrainerIds, trainer.id] : assignedTrainerIds.filter((id) => id !== trainer.id))} />
          <span>{trainer.name} <span className="font-mono text-xs text-slate-400">{trainer.trnr_code}</span></span>
        </label>)}
        {!matchingTrainers.length && <p className="p-3 text-sm text-slate-400">Nessun allenatore trovato.</p>}
      </div>
    </div>
  </FieldGroup>;
}

function ArchiveEditor({ trainers, trainerId }: { trainers: AdminTrainerListRow[]; trainerId?: number }) {
  const [documents, setDocuments] = useState<ArchiveDocumentEntry[]>([]);
  const [folders, setFolders] = useState<ArchiveFolderEntry[]>([]);
  const [rocketFolder, setRocketFolder] = useState('');
  const [savedRocketFolder, setSavedRocketFolder] = useState('');
  const newDocument = { ...emptyArchive, assignedTrainerIds: trainerId ? [trainerId] : [] };
  const [draft, setDraft] = useState<ArchiveDraft>(newDocument);
  const [file, setFile] = useState<File>();
  const [fileInputKey, setFileInputKey] = useState(0);
  const [folderDraft, setFolderDraft] = useState<{ folder: ArchiveFolderEntry; editing: boolean }>();
  const [query, setQuery] = useState('');
  const [folderFilter, setFolderFilter] = useState('');
  const [descending, setDescending] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const refreshDocuments = async () => {
    const result = await db.fetchAdminArchiveDocuments();
    setDocuments(result.documents);
    setFolders(result.folderSettings ?? result.folders.map((label) => ({ label, assignedTrainerIds: [] })));
    return result;
  };
  const reload = async () => {
    const result = await refreshDocuments();
    setRocketFolder(result.rocketFolder ?? '');
    setSavedRocketFolder(result.rocketFolder ?? '');
  };
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setMessage('');
    try { await action(); } catch (error) { setMessage(String(error)); } finally { setBusy(false); }
  };
  const edit = (doc: ArchiveDraft) => {
    setDraft(doc);
    setFile(undefined);
    setFileInputKey((value) => value + 1);
  };
  useEffect(() => { void run(reload); }, []);

  const selectedFolder = folders.find((folder) => folder.label === folderFilter);
  const visible = documents.filter((doc) =>
    (!trainerId || doc.assignedTrainerIds?.includes(trainerId)) &&
    (!folderFilter || doc.folderLabel === folderFilter) &&
    [doc.title, doc.description, doc.folderLabel].join(' ').toLowerCase().includes(query.toLowerCase())
  ).sort((a, b) => (descending ? -1 : 1) * a.title.localeCompare(b.title, 'it'));
  return <div className="space-y-3">
    {!trainerId && <div className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-800 bg-slate-950 p-3">
      <label className="min-w-48 flex-1 text-sm text-slate-200">PC scansionabile da Rocket
        <select className={field} value={rocketFolder} onChange={(event) => setRocketFolder(event.target.value)}>
          <option value="">Nessun PC attivo</option>
          {folders.filter(({ label }) => /^PC-\S/i.test(label)).map(({ label }) => <option key={label}>{label}</option>)}
        </select>
      </label>
      <button type="button" className={button} disabled={busy || rocketFolder === savedRocketFolder} onClick={() => void run(async () => {
        const result = await db.selectAdminRocketFolder(rocketFolder || null);
        setSavedRocketFolder(result.folder || '');
        setMessage(result.folder ? `Terminale attivo · ${result.folder}` : 'Terminale disattivato.');
      })}>Salva PC attivo</button>
    </div>}
    <ListTools query={query} setQuery={setQuery} descending={descending} setDescending={setDescending}>
      <select aria-label="Filtra cartella" className={field + ' max-w-44'} value={folderFilter} onChange={(event) => setFolderFilter(event.target.value)}>
        <option value="">Tutte le cartelle</option>
        {folders.map(({ label }) => <option key={label}>{label}</option>)}
      </select>
      <button disabled={busy} className={primary} onClick={() => {
        edit({ ...newDocument, folderLabel: folderFilter || null });
        setMessage('');
        setEditing(true);
      }}><Plus className="mr-1 inline" size={15} />Nuovo documento</button>
      <button type="button" disabled={busy} className={button} onClick={() => {
        setMessage('');
        setFolderDraft({ folder: { label: '', assignedTrainerIds: trainerId ? [trainerId] : [] }, editing: false });
      }}><Plus className="mr-1 inline" size={15} />Nuova cartella</button>
      {selectedFolder && <button type="button" disabled={busy} className={button} onClick={() => {
        setMessage('');
        setFolderDraft({ folder: selectedFolder, editing: true });
      }}>Modifica accesso cartella</button>}
    </ListTools>
    <CompactTable headings={['Documento', 'Cartella', 'Accesso', '']}>
      {visible.map((doc) => <tr key={doc.id} className="hover:bg-cyan-950/35">
        <td className="px-3 py-1.5 font-medium">{doc.title}</td>
        <td className="px-3 py-1.5 text-slate-400">{doc.folderLabel || '—'}</td>
        <td className="px-3 py-1.5 text-slate-400">{doc.assignedTrainerIds?.length === 1 ? '1 allenatore'
          : doc.assignedTrainerIds?.length ? `${doc.assignedTrainerIds.length} allenatori` : 'Solo Master'}</td>
        <td className="px-3 py-1.5 text-right">
          <div className="flex justify-end gap-1">
            <button className={button} disabled={busy} onClick={() => { edit(doc); setMessage(''); setEditing(true); }}>Apri</button>
            {doc.fileUrl && <button className={button} disabled={busy} onClick={() => void run(async () => {
              const url = await db.fetchAuthorizedMediaBlobUrl(doc.fileUrl!);
              const link = document.createElement('a');
              link.href = url;
              link.download = doc.originalFilename || doc.title;
              link.click();
              window.setTimeout(() => URL.revokeObjectURL(url), 1000);
            })}>Scarica</button>}
          </div>
        </td>
      </tr>)}
      {!visible.length && <tr><td colSpan={4} className="p-4 text-slate-400">{busy ? 'Caricamento…' : 'Nessun documento'}</td></tr>}
    </CompactTable>
    {!editing && !folderDraft && message && <p role="status" className={message.startsWith('Error') ? 'text-amber-200' : 'text-emerald-300'}>{message}</p>}
    {folderDraft && <RecordPanel title={folderDraft.editing ? `Accesso · ${folderDraft.folder.label}` : 'Nuova cartella'}
      close={() => { if (!busy) setFolderDraft(undefined); }}>
      <form className="space-y-3" onSubmit={(event) => {
        event.preventDefault();
        void run(async () => {
          const { folder, editing: updating } = folderDraft;
          const label = folder.label.trim();
          await db.saveAdminArchiveFolder({ label, assignedTrainerIds: folder.assignedTrainerIds }, updating);
          await refreshDocuments();
          setFolderFilter(label);
          setFolderDraft(undefined);
          setMessage(updating ? 'Assegnazioni della cartella salvate.' : 'Cartella creata.');
        });
      }}>
        {!folderDraft.editing && <label className="block">Nome cartella
          <input className={field} maxLength={120} required value={folderDraft.folder.label}
            onChange={(event) => setFolderDraft({ ...folderDraft, folder: { ...folderDraft.folder, label: event.target.value } })} />
        </label>}
        <p className="text-sm text-slate-400">I documenti nella cartella hanno assegnazioni proprie.</p>
        <ArchiveAssignmentFields assignedTrainerIds={folderDraft.folder.assignedTrainerIds} trainers={trainers}
          onChange={(ids) => setFolderDraft({ ...folderDraft, folder: { ...folderDraft.folder, assignedTrainerIds: ids } })} />
        <div className="sticky bottom-0 border-t border-slate-800 bg-slate-900 py-3">
          <button disabled={busy || !folderDraft.folder.label.trim()} className={primary}>{busy ? 'Salvataggio…' : 'Salva cartella'}</button>
        </div>
        {message && <p role="status" className="text-amber-200">{message}</p>}
      </form>
    </RecordPanel>}
    {editing && <RecordPanel title={draft.title || 'Nuovo documento'} close={() => { if (!busy) setEditing(false); }}>
    <form className="space-y-3" onSubmit={(e) => {
      e.preventDefault();
      void run(async () => {
        const asset = file ? await db.uploadAdminMedia(file, 'archive_doc') : undefined;
        const category = asset?.mimeType.startsWith('image/') ? 'image' : asset?.mimeType === 'application/pdf' ? 'pdf' : draft.category;
        const { id: documentId, title, description, folderLabel, assignedTrainerIds } = draft;
        const id = await db.saveAdminArchiveDocument({ id: documentId, title, description, folderLabel, assignedTrainerIds,
          category, assetId: asset?.id });
        const result = await refreshDocuments();
        edit(result.documents.find((doc) => doc.id === id) ?? emptyArchive);
        setMessage('Documento salvato.');
      });
    }}>
      <label className="block">Titolo<input className={field} maxLength={255} required value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></label>
      <label className="block">Descrizione<textarea className={field} value={draft.description ?? ''} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></label>
      <label className="block">Cartella<select className={field} value={draft.folderLabel ?? ''} onChange={(e) => setDraft({ ...draft, folderLabel: e.target.value || null })}>
        <option value="">Nessuna cartella</option>{folders.map(({ label }) => <option key={label}>{label}</option>)}
      </select></label>
      <ArchiveAssignmentFields key={draft.id ?? 'new'} assignedTrainerIds={draft.assignedTrainerIds ?? []} trainers={trainers}
        onChange={(ids) => setDraft({ ...draft, assignedTrainerIds: ids })} />
      <label className="block">{draft.originalFilename ? `Sostituisci ${draft.originalFilename}` : 'File'}
        <input key={fileInputKey} className={field} type="file" accept=".pdf,.txt,.png,.jpg,.jpeg,.webp,.gif" required={!draft.id} onChange={(e) => setFile(e.target.files?.[0])} />
      </label>
      <div className="sticky bottom-0 flex gap-2 border-t border-slate-800 bg-slate-900 py-3">
        <button disabled={busy} className={primary}>{busy ? 'Salvataggio…' : 'Salva documento'}</button>
        {draft.id && <button type="button" disabled={busy} className={button} onClick={() => {
          if (!window.confirm(`Eliminare «${draft.title}»?`)) return;
          void run(async () => {
            await db.deleteAdminArchiveDocument(draft.id!);
            setEditing(false);
            await reload();
            setMessage('Documento eliminato.');
          });
        }}>Elimina</button>}
      </div>
      {message && <p role="status" className={message.includes('salvato') ? 'text-emerald-300' : 'text-amber-200'}>{message}</p>}
    </form>
    </RecordPanel>}
  </div>;
}

type RecordData = Record<string, any>;
interface Resource {
  label: string;
  load: () => Promise<RecordData[]>;
  save: (value: RecordData) => Promise<unknown>;
  remove?: (value: RecordData) => Promise<void>;
  initial: RecordData;
  upload?: { field: string; label: string; kind: Parameters<typeof db.uploadAdminMedia>[1] }[];
}

async function catalog(key: keyof db.CloudMasterBootstrap['encyclopedias']): Promise<RecordData[]> {
  const data = (await db.fetchMasterBootstrapFromCloudDb(true))?.encyclopedias[key];
  if (!Array.isArray(data)) throw new Error('Catalogo MariaDB non disponibile.');
  return data;
}

const resources: Resource[] = [
  { label: 'Account', initial: { email: '', role: 'trainer', status: 'active', trainerId: null },
    load: async () => (await db.fetchAdminUsers()).map((row) => ({
      id: row.id, email: row.email, role: row.role, status: row.status, trainerId: row.trainer_id,
      displayName: row.display_name, accessNote: row.access_note
    })),
    save: (row) => row.id ? db.updateAdminUser(row.id, row) : db.upsertAdminUser(row as Parameters<typeof db.upsertAdminUser>[0]),
    remove: (row) => db.deleteAdminUser(row.id) },
  { label: 'Pokémon', upload: [{ field: 'spriteUrl', label: 'Immagine Pokémon', kind: 'pokemon_sprite' }], initial: { trainerId: null, name: '', species: '', slotNumber: null },
    load: db.fetchAdminAllPokemon,
    save: (row) => row.dbId ? db.updateAdminPokemon(row.dbId, row) : db.createAdminTrainerPokemon(row.trainerId, row),
    remove: (row) => db.deleteAdminPokemon(row.dbId) },
  { label: 'Nature', initial: { name: '', nameEn: '', temperament: '', description: '' },
    load: () => catalog('natures'), save: db.saveAdminNature },
  { label: 'Specie', upload: [{ field: 'spriteUrl', label: 'Immagine specie', kind: 'species_sprite' }], initial: { name: '', types: ['Normale'], gen: 1 }, load: () => catalog('species'),
    save: db.saveAdminSpecies, remove: (row) => db.deleteAdminSpecies(row.id) },
  { label: 'Mosse', initial: { name: '', nameEn: '', type: 'Normale', category: 'Fisica' }, load: () => catalog('moves'),
    save: db.saveAdminMove, remove: (row) => db.deleteAdminMove(row.dbId) },
  { label: 'Abilità', initial: { name: '', nameEn: '', type: 'Comune' }, load: () => catalog('abilities'),
    save: db.saveAdminAbility, remove: (row) => db.deleteAdminAbility(row.dbId) },
  { label: 'Strumenti', upload: [{ field: 'imageUrl', label: 'Immagine strumento', kind: 'item_icon' }], initial: { name: '', category: '', description: '', effect: '' }, load: () => catalog('items'),
    save: db.saveAdminItem, remove: (row) => db.deleteAdminItem(row.dbId) },
  { label: 'Legenda mosse', initial: { label: '', comment: '', notes: '' }, load: () => catalog('movePropertyNotes'),
    save: (row) => db.saveAdminMoveProperty({ label: row.label, comment: row.comment, notes: row.notes, ...(row.key ? { key: row.key } : {}) }),
    remove: (row) => db.deleteAdminMoveProperty(row.id) },
  { label: 'Magazzino', initial: { name: '', scortaIniziale: 0 }, load: () => catalog('warehouse'),
    save: db.saveAdminWarehouseItem, remove: (row) => db.deleteAdminWarehouseItem(row.dbId) },
  { label: 'Mensa', initial: { name: '', scorta: 0 }, load: () => catalog('mensa'),
    save: db.saveAdminMensaItem, remove: (row) => db.deleteAdminMensaItem(row.dbId) },
  { label: 'Moduli', initial: { moduleId: '', displayName: '', isEnabled: true },
    load: async () => (await db.fetchMasterBootstrapFromCloudDb(true))?.moduleDefinitions ?? [], save: db.saveAdminModuleDefinition },
  { label: 'Risposte Master', initial: { moduleId: '', trainerId: null, successes: 1, title: '', description: '' },
    load: async () => (await db.fetchAdminModuleResponses()).map((row) => ({
      id: row.id, moduleId: row.module_id, trainerId: row.trainer_id, successes: row.successes, successLabel: row.success_label,
      title: row.title, description: row.description, effects: row.effects, telemetry: row.telemetry,
      notes: row.notes, isSecret: Boolean(row.is_secret), isActive: Boolean(row.is_active)
    })),
    save: (row) => db.saveAdminModuleResponse(row as Parameters<typeof db.saveAdminModuleResponse>[0]),
    remove: (row) => db.deleteAdminModuleResponse(row.id) },
  { label: 'DEX', initial: { pokemonName: '', dexNumber: '', dexLevel: 1 },
    load: async () => {
      const target = (await db.fetchMasterBootstrapFromCloudDb(true))?.dexTarget;
      return target ? [target] : [];
    }, save: db.saveAdminDexTarget },
  { label: 'Luoghi',
    upload: [{ field: 'mapImageUrl', label: 'Mappa', kind: 'location_map' }, { field: 'cameraImageUrl', label: 'Immagine fotocamera', kind: 'location_camera' }],
    initial: { name: '', isPublished: false, isSecret: false },
    load: async () => (await db.fetchAdminLocations()).map((row) => ({
      id: row.id, name: row.name, slug: row.slug, regionLabel: row.region_label, description: row.description,
      mapImageUrl: row.map_image_url, cameraImageUrl: row.camera_image_url, radarNotes: row.radar_notes,
      isPublished: Boolean(row.is_published), isSecret: Boolean(row.is_secret), sortOrder: row.sort_order, loot: row.loot
    })),
    save: (row) => db.saveAdminLocation(row as Parameters<typeof db.saveAdminLocation>[0]),
    remove: (row) => db.deleteAdminLocation(row.id) },
];

const extraFields: Record<string, RecordData> = {
  Account: { displayName: '', accessNote: '' },
  Specie: { dexNumber: '', formName: '', catalogName: '', baseHp: null, heightM: null, weightKg: null, categoryIt: '', pokedexDescriptionIt: '', pokedexDescriptionSource: '', cryAudioUrl: '',
    baseStats: {}, attrLimits: {}, socialBase: {}, abilities: [], learnset: [], evolution: {}, spriteUrl: '', isCustom: false, notes: '' },
  Mosse: { power: '', accuracy: '', pp: 15, priority: 0, accuracyStat: '', accuracySkill: '', accuracyFormula: '',
    accuracyPenalty: '', damageStat: '', damageFormula: '', target: '', reaction: '', effect: '', description: '',
    properties: '', moveGroup: '', sourcePage: '', comments: '' },
  Abilità: { trigger: '', description: '', mechanicalEffects: '', sourcePage: '', isCustom: false },
  Strumenti: { cost: '', imageUrl: '', isHealingItem: false, defaultMaxUses: null, isConsumable: true,
    isStackable: true, healingUnits: null, specialProperties: '', isCustom: false },
  Magazzino: { category: '', reparto: '', impiego: '', description: '', effect: '', imageUrl: '', cost: '',
    isAvailable: true, maxLimitPerTrainer: null, notes: '' },
  Mensa: { category: '', description: '', effect: '', imageUrl: '', cost: '', available: true, dailyLimit: null, notes: '' },
  Moduli: { description: '', iconName: '', category: '', behaviorType: '', config: {}, isSecret: false, sortOrder: 0 },
  'Risposte Master': { successLabel: '', telemetry: '', notes: '', isSecret: false, isActive: true },
  DEX: { variant: '', contextNotes: '', rank: '', nature: '', rankNature: '', levelStatus: '',
    sheetStats: [], sheetHp: { current: '', max: '', willCurrent: '', willMax: '' }, sheetSkills: [], sheetMoves: [] },
  Luoghi: { regionLabel: '', description: '', radarNotes: '', mapImageUrl: '', cameraImageUrl: '', sortOrder: 0 },
};
const recordDraft = (resource: Resource, row: RecordData = {}) => {
  const defaults = { ...resource.initial, ...extraFields[resource.label] };
  const result = { ...defaults, ...row };
  if (resource.label==='Pokémon' && result.baseStats) result.stats=result.baseStats;
  if (resource.label==='Pokémon' && result.baseSocialStats) result.socialStats=result.baseSocialStats;
  if (result.nature && resource.label !== 'Pokémon') result.nature = localizeNature(result.nature);
  return result;
};

function ResourceEditor({ resource, trainers, onSaved, trainerId, openRecord, wild = false }: {
  resource: Resource;
  trainers: AdminTrainerListRow[];
  onSaved: () => Promise<void> | void;
  trainerId?: number;
  openRecord?: RecordData;
  wild?: boolean;
}) {
  const [captureTrainer,setCaptureTrainer] = useState(0);
  const [captureReserve,setCaptureReserve] = useState(true);
  const [captureBall,setCaptureBall] = useState<number | null>(null);
  const [captureHappiness,setCaptureHappiness] = useState('');
  const [captureLoyalty,setCaptureLoyalty] = useState('');
  const [progression,setProgression] = useState(false);
  const [tutorMoves,setTutorMoves] = useState<{ id: number; name: string }[]>([]);
  const [rows, setRows] = useState<RecordData[]>([]);
  const [sources, setSources] = useState<RecordData[]>([]);
  const linksItems = resource.label === 'Magazzino' || resource.label === 'Mensa';
  const linksPokemon = resource.label === 'DEX';
  const [draft, setDraft] = useState(() => recordDraft(resource, openRecord ?? (trainerId ? { trainerId } : undefined)));
  const [selected, setSelected] = useState<RecordData | undefined>(openRecord);
  const [editing, setEditing] = useState(Boolean(openRecord));
  const [automatic, setAutomatic] = useState(false);
  const [descending, setDescending] = useState(false);
  const [filter, setFilter] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const reload = async () => { setRows(await resource.load()); };
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setStatus('');
    try { await action(); } catch (error) { setStatus(String(error)); } finally { setBusy(false); }
  };
  useEffect(() => { void run(async () => {
    await reload();
    if (linksItems) setSources(await catalog('items'));
    if (linksPokemon) setSources(await db.fetchAdminAllPokemon());
  }); }, []);
  const label = (row: RecordData) => String(row.name ?? row.email ?? row.moduleId ?? row.pokemonName ?? row.label ?? row.title ?? row.id ?? '');
  const detail = (row: RecordData) => String(row.trainerName ?? (resource.label === 'Pokémon' && !row.trainerId ? 'Selvatico' : undefined) ?? row.category ?? row.type ?? row.role ?? row.key ?? '');
  const filterOptions = [...new Set(rows.map(detail).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'it'));
  const shown = rows.filter((row) => !wild || !row.trainerId).filter((row) => !trainerId || row.trainerId === trainerId)
    .filter((row) => (!filter || detail(row) === filter) && [label(row), row.nameEn, detail(row), row.species, row.dexNumber].join(' ').toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => (descending ? -1 : 1) * label(a).localeCompare(label(b), 'it', { numeric: true }));
  const ownerField = <label className="block text-sm">{automatic ? 'Allenatore associato' : 'Allenatore'}
        <select className={field} value={draft.trainerId || ''} disabled={busy}
          onChange={(event) => setDraft({ ...draft, trainerId: event.target.value ? Number(event.target.value) : null })}>
          <option value="">{automatic ? 'Nessun allenatore · Selvatico' : 'Nessun allenatore'}</option>
          {trainers.filter((trainer) => !automatic || !Number(trainer.is_archived))
            .map((trainer) => <option key={trainer.id} value={trainer.id}>{trainer.name} · {trainer.trnr_code}</option>)}
        </select>
      </label>;
  const uploadFields = resource.upload?.map((media) => <label key={media.field} className="block">{media.label}
        <input className={field} type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={busy} onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          void run(async () => {
            const asset = await db.uploadAdminMedia(file, media.kind);
            setDraft((previous) => ({ ...previous, [media.field]: asset.url }));
          });
        }} />
      </label>);
  const startCreation = (generate = false) => {
    setStatus('');
    setSelected(undefined);
    setDraft(recordDraft(resource, { ...(trainerId ? { trainerId } : {}), ...(generate ? { rank: 'Starter' } : {}) }));
    setAutomatic(generate);
    setEditing(true);
  };
  const autoReady = Boolean(String(draft.name ?? '').trim() && draft.speciesId && draft.rank);
  return <div className="space-y-3">
    <ListTools query={query} setQuery={setQuery} descending={descending} setDescending={setDescending}>
      {filterOptions.length > 1 && <select className={field + ' max-w-44'} aria-label="Filtra record" value={filter} onChange={(event) => setFilter(event.target.value)}>
        <option value="">Tutti</option>{filterOptions.map((option) => <option key={option}>{option}</option>)}
      </select>}
      <button type="button" className={primary} disabled={busy} onClick={() => startCreation()}><Plus className="mr-1 inline" size={15} />Nuovo</button>
      {resource.label === 'Pokémon' && <button type="button" className={button} disabled={busy} onClick={() => startCreation(true)}>
        <Plus className="mr-1 inline" size={15} />Auto</button>}
    </ListTools>
    <CompactTable headings={['Nome', 'Dettagli', '']}>
      {shown.map((row, index) => <tr key={String(row.dbId ?? row.id ?? index)} className="hover:bg-cyan-950/35">
        <td className="px-3 py-1.5 font-medium">{label(row)}</td><td className="px-3 py-1.5 text-slate-400">{detail(row)}</td>
        <td className="px-3 py-1.5 text-right"><button className={button} disabled={busy} onClick={() => {
          setStatus(''); setSelected(row); setDraft(recordDraft(resource, row)); setAutomatic(false); setEditing(true);
        }}>Apri</button></td>
      </tr>)}
      {!shown.length && <tr><td colSpan={3} className="p-4 text-slate-400">{busy ? 'Caricamento…' : 'Nessun record'}</td></tr>}
    </CompactTable>
    {!editing && status && <p role="status" className={status.startsWith('Salvat') ? 'text-emerald-300' : 'text-amber-200'}>{status}</p>}
    {editing && <RecordPanel title={selected ? label(selected) : `${automatic ? 'Auto' : 'Nuovo'} · ${resource.label}`} close={() => { if (!busy) setEditing(false); }}>
    <form className="space-y-2" onKeyDown={(event) => {
      if (resource.label === 'Pokémon' && !draft.dbId && event.key === 'Enter' &&
          event.target instanceof HTMLInputElement && ['text', 'search', 'number'].includes(event.target.type)) {
        event.preventDefault();
      }
    }} onSubmit={(e) => { e.preventDefault(); if (busy || (automatic && !autoReady)) return; void run(async () => {
      const generated = automatic
        ? await db.createAdminTrainerPokemon(draft.trainerId ?? null, { name: draft.name, speciesId: draft.speciesId, rank: draft.rank, autoGenerate: true })
        : null;
      const saved = automatic ? generated : await resource.save(draft);
      if (resource.label === 'Pokémon' && saved && typeof saved === 'object') {
        setSelected(saved);
        setDraft(recordDraft(resource, saved));
        setAutomatic(false);
      }
      await reload();
      await onSaved();
      if (generated) {
        const pending = generated.pendingProgression;
        const points = (pending?.attributes ?? 0) + (pending?.social ?? 0) + (pending?.skills ?? 0);
        setStatus([
          generated.isReserve ? 'Salvato in riserva. La squadra è al completo.' : 'Salvato.',
          points > 0 && `${points} ${points === 1 ? 'punto resta' : 'punti restano'} da distribuire entro i limiti della specie.`,
          !generated.moves?.length && 'Nessuna mossa documentata per questa specie o forma al rango scelto.',
        ].filter(Boolean).join(' '));
      } else setStatus('Salvato.');
    }); }}>
      {['Account', 'Risposte Master'].includes(resource.label) && ownerField}
      {(linksItems || linksPokemon) && <FieldGroup title={linksItems ? 'Strumento di catalogo' : 'Pokémon individuale del DEX'}>
        <p className="text-sm text-cyan-200">{linksItems ? draft.name : draft.pokemon?.name ?? draft.pokemonName}</p>
        <CatalogPicker label={linksItems ? 'Cerca strumento' : 'Cerca Pokémon o allenatore'} rows={sources}
          name={(row) => linksItems ? row.name : [row.name, row.species, row.trainerName ?? 'Selvatico'].filter(Boolean).join(' · ')}
          choose={(source) => setDraft({ ...draft, ...(linksItems ? {
            itemId: source.dbId, name: source.name, category: source.category, description: source.description,
            effect: source.effect, cost: source.cost, imageUrl: source.imageUrl,
          } : { pokemonId: source.dbId, pokemon: source }) })} />
        {(draft.itemId || draft.pokemonId) && <button type="button" className={button}
          onClick={() => setDraft({ ...draft, ...(linksItems ? { itemId: null } : { pokemonId: null, pokemon: null }) })}>Rimuovi collegamento</button>}
      </FieldGroup>}
      {linksPokemon && draft.pokemonId && <div className="rounded-lg border border-slate-700 p-3 text-sm">
        <strong>{draft.pokemon?.name ?? draft.pokemonName}</strong>
        <p>{[draft.pokemon?.species, draft.pokemon?.rank, draft.pokemon?.nature].filter(Boolean).join(' · ')}</p>
        <p className="text-slate-400">Il DEX legge i valori della scheda Pokémon. Qui puoi aggiungere le informazioni della scansione.</p>
      </div>}
      {wild && selected?.dbId && <FieldGroup title="Azioni esemplare">
        <button type="button" className={button} disabled={busy} onClick={() => void run(async () => {
          const copy = await db.duplicateAdminPokemon(selected.dbId);
          setSelected(copy);
          setDraft(recordDraft(resource,copy));
          await reload();
          setStatus('Modello duplicato.');
        })}>Duplica come modello</button>
        <details><summary className="cursor-pointer text-cyan-200">Registra cattura al tavolo</summary>
          <label className="block text-sm">Allenatore<select className={field} value={captureTrainer} onChange={(e) => setCaptureTrainer(Number(e.target.value))}>
            <option value={0}>Seleziona</option>{trainers.filter((row) => !Number(row.is_archived)).map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
          <div className="grid grid-cols-2 gap-2 text-sm">
            <label>Felicità<input className={field} type="number" min={0} max={5} value={captureHappiness} onChange={(e) => setCaptureHappiness(e.target.value)} /></label>
            <label>Lealtà<input className={field} type="number" min={0} max={5} value={captureLoyalty} onChange={(e) => setCaptureLoyalty(e.target.value)} /></label>
          </div>
          <PokeballPicker value={captureBall} change={setCaptureBall} />
          <label className="flex gap-2 py-2 text-sm"><input type="checkbox" checked={captureReserve} onChange={(e) => setCaptureReserve(e.target.checked)} /> In riserva</label>
          <button type="button" className={primary} disabled={busy || !captureTrainer || selected.battleProfile?.capturable === false} onClick={() => {
            if (!window.confirm(`Confermi la cattura di ${label(selected)}?`)) return;
            void run(async () => {
              await apiRequest('/api/battle/capture',{method:'POST',body:{pokemonId:selected.dbId,trainerId:captureTrainer,reserve:captureReserve,pokeballItemId:captureBall,
                happiness:captureHappiness==='' ? undefined : Number(captureHappiness),loyalty:captureLoyalty==='' ? undefined : Number(captureLoyalty)}});
              setEditing(false);
              await reload();
              setStatus('Cattura salvata.');
            });
          }}>Conferma cattura</button>
        </details>
      </FieldGroup>}
      {resource.label === 'Specie' && <FieldGroup title="Efficacia difensiva della specie">
        <TypeMatchupSummary types={Array.isArray(draft.types) ? draft.types.join(' / ') : String(draft.types ?? '')} />
      </FieldGroup>}
      {resource.label === 'Pokémon' && selected?.dbId && selected.trainerId && <button type="button" className={button}
        onClick={() => { setProgression(true); void catalog('moves').then((rows) => setTutorMoves(rows.filter((row) => row.dbId).map((row) => ({id:row.dbId,name:row.name})))).catch(() => setTutorMoves([])); }}>
        Allenamento e progressione · {selected.trainingPoints ?? 0} TP</button>}
      {resource.label === 'Pokémon'
        ? automatic
          ? <MasterPokemonAutoFields data={draft} onChange={setDraft} ownerField={wild ? null : ownerField} />
          : <MasterPokemonFields data={draft} onChange={setDraft} ownerField={wild ? null : ownerField} spriteField={uploadFields} />
        : <FieldGroup title={resource.label}>
            <RecordFields data={Object.fromEntries(Object.entries(draft).filter(([key]) => linksPokemon && draft.pokemonId
                ? ['dexLevel', 'contextNotes', 'levelStatus'].includes(key)
                : !['id', 'dbId', 'trainerId', 'loot', 'lastUpdated', 'itemId', 'pokemonId', 'pokemon', 'key', 'useProfile', 'effectDefinitions', 'medicine', 'campaignEffects'].includes(key)))}
              onChange={(value) => setDraft({ ...draft, ...value })} />
          </FieldGroup>}
      {resource.label === 'Strumenti' && draft.medicine && <p className="text-sm">Medicinale regolamentato · {draft.medicine.note ?? (draft.medicine.capacity ? draft.medicine.capacity+' unità per flacone' : 'Cura delle condizioni previste dal regolamento')}</p>}
      {resource.label === 'Strumenti' && <HeldEffectEditor value={draft.effectDefinitions} change={effectDefinitions=>setDraft({...draft,effectDefinitions})}/>}
      {resource.label === 'Strumenti' && !draft.medicine && <ItemEffectEditor value={draft.useProfile} change={useProfile => setDraft({...draft,useProfile})} />}
      {resource.label !== 'Pokémon' && uploadFields}
      {resource.label === 'Luoghi' && selected?.id && <div className="space-y-2">
        <h3>Oggetti raccoglibili</h3>
        {(selected.loot ?? []).map((item: RecordData) => <div key={item.id} className="flex items-center gap-2">
          <span className="flex-1">{item.item_name} ×{item.quantity}</span>
          <button type="button" className={button} disabled={busy} onClick={() => {
            if (!window.confirm(`Eliminare «${item.item_name}»?`)) return;
            void run(async () => {
              await db.deleteAdminLocationLoot(item.id);
              const records = await resource.load();
              setRows(records);
              setSelected(records.find((row) => row.id === selected.id));
            });
          }}>Elimina</button>
        </div>)}
        <button type="button" className={button} disabled={busy} onClick={() => {
          const name = window.prompt('Nome oggetto')?.trim();
          if (!name) return;
          const quantity = Number(window.prompt('Quantità', '1'));
          if (!Number.isInteger(quantity) || quantity < 1) return;
          void run(async () => {
            await db.addAdminLocationLoot(selected.id, { itemName: name, quantity });
            const records = await resource.load();
            setRows(records);
            setSelected(records.find((row) => row.id === selected.id));
          });
        }}>Aggiungi oggetto</button>
      </div>}
      <div className="sticky bottom-0 flex gap-2 border-t border-slate-700 bg-slate-950 py-3">
        <button className={primary} disabled={busy || (automatic && !autoReady)}>{busy ? 'Salvataggio…' : automatic ? 'Genera Pokémon' : 'Salva'}</button>
        {selected && resource.remove && <button type="button" className={button} disabled={busy} onClick={() => {
          if (!window.confirm(`Eliminare «${label(selected)}»?`)) return;
          void run(async () => {
            await resource.remove!(selected);
            setSelected(undefined);
            setDraft(recordDraft(resource));
            setEditing(false);
            await reload();
            await onSaved();
            setStatus('Record eliminato.');
          });
        }}>Elimina</button>}
      </div>
      {status && <p role="status" className={status.includes('salvat') || status.startsWith('Salvat') ? 'text-emerald-300' : 'text-amber-200'}>{status}</p>}
    </form>
    </RecordPanel>}
    {progression && selected?.dbId && <ProgressionPanel master pokemonId={selected.dbId} title={`Progressione · ${label(selected)}`}
      tutorMoves={tutorMoves} onClose={() => setProgression(false)} onChanged={async () => {
        const next = (await resource.load()).find((row) => row.dbId === selected.dbId);
        if (next) { setSelected(next);setDraft(recordDraft(resource,next)); }
        await reload(); await onSaved();
      }} />}
  </div>;
}

const trainerDefaults: TrainerStatus = {
  name: '', trainerType: 'PG', rank: 'Starter', hpCurrent: 4, hpMax: 4, willCurrent: 4, willMax: 4,
  pokedollars: 0, stats: { strength: 1, dexterity: 1, vitality: 1, special: 1, insight: 1, accuracy: 1 },
  socialStats: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 }, skills: {},
};

type TrainerCreationRules = {
  ranks: { name: string; attributes: number; social: number; skills: number; skillCap: number }[];
  trainerAgeBonuses: Record<string, { attributes: number; social: number }>;
};

function TrainerFields({ value, onChange, tab, creating, rules }: {
  value: TrainerStatus; onChange: (value: TrainerStatus) => void; tab: string;
  creating: boolean; rules?: TrainerCreationRules | null;
}) {
  const write = (patch: Record<string, unknown>) => onChange({ ...value, ...patch });
  const skills = trainerSkillEntries(value);
  const rank = rules?.ranks.find((row) => row.name === value.rank);
  const ageBonus = typeof value.age === 'string' ? rules?.trainerAgeBonuses?.[value.age] : undefined;
  const counter = (bucket: 'attributes' | 'social' | 'skills', spent: number) => {
    if (!creating) return null;
    if (!rank) return <p role="status" className="text-sm text-slate-400">
      {rules === null ? 'Regole di creazione non disponibili.' : rules ? 'Seleziona il rango in Generali.' : 'Caricamento dei punti disponibili…'}
    </p>;
    const bonus = bucket === 'skills' ? 0 : ageBonus?.[bucket] ?? 0;
    return <PointBudget spent={spent} total={rank[bucket] + bonus} />;
  };
  if (tab === 'Generali') return <div className="space-y-3">
    <FieldGroup title="Identità">
      <RecordFields data={{ name: value.name, trnrCode: value.trnrCode ?? '', trainerType: value.trainerType ?? 'PG',
        age: value.age ?? null, rank: value.rank ?? null, nature: value.nature ?? null, concept: value.concept ?? '',
        imageUrl: value.imageUrl ?? '', screensaverUrl: value.screensaverUrl ?? '' }} onChange={write} />
    </FieldGroup>
    <FieldGroup title="Salute e denaro">
      <RecordFields data={{ hpCurrent: value.hpCurrent, hpMax: value.hpMax, willCurrent: value.willCurrent,
        willMax: value.willMax, pokedollars: value.pokedollars ?? 0, publicNotes: value.publicNotes ?? '', masterNotes: value.masterNotes ?? '' }} onChange={write} />
    </FieldGroup>
  </div>;
  if (tab === 'Attributi') {
    const { special, ...visible } = { ...trainerDefaults.stats, ...value.stats };
    const socialStats = { ...trainerDefaults.socialStats, ...value.socialStats };
    const spent = (values: unknown[]) => values.reduce<number>((total, current) => {
      const value = Number(current);
      return Number.isFinite(value) ? total + Math.max(0, value - 1) : total;
    }, 0);
    return <div className="grid gap-3 xl:grid-cols-2">
      <FieldGroup title="Attributi">
        {counter('attributes', spent([visible.strength, visible.dexterity, visible.vitality, visible.insight]))}
        <RecordFields data={special > 1 ? { ...visible, special } : visible} onChange={(stats) => write({ stats: { special, ...stats } })} />
      </FieldGroup>
      <FieldGroup title="Statistiche sociali">
        {counter('social', spent(Object.values(socialStats)))}
        <RecordFields data={socialStats} onChange={(socialStats) => write({ socialStats })} />
      </FieldGroup>
    </div>;
  }
  return <FieldGroup title="Skill allenatore">
    {counter('skills', skills.reduce((total, entry) => total + Math.max(0, entry.value), 0))}
    {creating && rank && <p className="text-xs text-slate-400">Massimo {rank.skillCap} {rank.skillCap === 1 ? 'punto' : 'punti'} per skill al rango {rank.name}.</p>}
    {trainerSkillGroups.map((group) => <div key={group.category}>
      <h4 className="text-sm font-medium text-slate-300">{group.label}</h4>
      <div className="mt-1 grid grid-cols-2 gap-2 xl:grid-cols-4">
        {skills.filter((entry) => entry.category === group.category).map((entry) =>
          <NumberStepper key={entry.key} label={entry.name} value={entry.value} min={0}
            onChange={(amount) => updateSkill({ ...entry, value: amount ?? 0 })} />)}
      </div>
    </div>)}
    <RecordFields data={{ specializations: value.specializations ?? [] }} onChange={write} />
  </FieldGroup>;

  function updateSkill(entry: TrainerSkillEntry) {
    // Preserve a configured attribute association when editing only the skill value.
    const saved = (value.skillList ?? []).find((stored) => canonicalSkill(stored.key) === entry.key || canonicalSkill(stored.name) === entry.key);
    const existing = (value.skillList ?? []).filter((stored) => canonicalSkill(stored.key) !== entry.key && canonicalSkill(stored.name) !== entry.key);
    write({ skillList: [...existing, { ...entry, baseAttrName: saved?.baseAttrName ?? '' }] });
  }
}

const defaultTrainerModules: PokelarConfig = { installableModuleIds: ['DEX'], moduleLevels: {}, dexLevel: 1, installedSlots: ['DEX', '', ''] };

function TrainerModules({ config, definitions, onChange }: {
  config: PokelarConfig; definitions: ModuleDefinitionEntry[]; onChange: (config: PokelarConfig) => void;
}) {
  // The player's device still uses the legacy alias NERO for the hardware slot.
  const canonicalId = (id: string) => id === 'NERO' ? 'ROCKET' : id;
  const slots = (config.installedSlots ?? ['', '', '']).map(canonicalId) as NonNullable<PokelarConfig['installedSlots']>;
  const moduleIds = [...new Set([...definitions.map((entry) => entry.moduleId), ...config.installableModuleIds,
    ...slots, ...(config.hasBlackModule ? ['ROCKET'] : [])].map(canonicalId))].filter(Boolean);
  const isUnlocked = (id: string) => id === 'ROCKET' ? Boolean(config.hasBlackModule) : config.installableModuleIds.includes(id);
  const level = (id: string) => id === 'ROCKET' ? config.blackModuleLevel : id === 'DEX' ? config.dexLevel : config.moduleLevels[id];
  return <div className="space-y-3">
    <FieldGroup title="Slot attivi">
      <div className="grid gap-2 sm:grid-cols-3">
        {slots.map((active, index) => <label key={index} className="text-sm">Slot {index + 1}
          <select className={field} value={active} onChange={(event) => onChange({ ...config,
            installedSlots: slots.map((id, slot) => slot === index ? event.target.value : id) as PokelarConfig['installedSlots'],
          })}>
            <option value="">Vuoto</option>
            {moduleIds.filter((id) => id === active || (isUnlocked(id) && !slots.includes(id))).map((id) =>
              <option key={id} value={id}>{id}</option>)}
          </select>
        </label>)}
      </div>
    </FieldGroup>
    <CompactTable headings={['ID modulo', 'Sbloccato', 'Livello']}>
      {moduleIds.map((id) => <tr key={id}>
        <td className="px-3 py-2 font-mono font-medium text-cyan-200">{id}</td>
        <td className="px-3 py-2"><input type="checkbox" aria-label={`Sblocca ${id}`} checked={isUnlocked(id)} onChange={(event) => {
          const checked = event.target.checked;
          onChange({ ...config,
            ...(id === 'ROCKET' ? { hasBlackModule: checked } : { installableModuleIds: checked
              ? [...config.installableModuleIds, id]
              : config.installableModuleIds.filter((value) => value !== id) }),
            installedSlots: checked ? slots : slots.map((value) => value === id ? '' : value) as PokelarConfig['installedSlots'],
          });
        }} /></td>
        <td className="w-40 px-3 py-2">{isUnlocked(id) && <NumberStepper label={`Livello ${id}`} value={level(id) ?? 1} min={1} max={3}
          onChange={(value) => onChange({ ...config, ...(id === 'ROCKET' ? { blackModuleLevel: value ?? 1 } : id === 'DEX'
            ? { dexLevel: value ?? 1 } : { moduleLevels: { ...config.moduleLevels, [id]: value ?? 1 } }) })} />}</td>
      </tr>)}
    </CompactTable>
  </div>;
}

function TrainerEditor({ trainers, reload, onAccountChanged }: { trainers: AdminTrainerListRow[]; reload: () => Promise<void>; onAccountChanged?: () => Promise<void> | void }) {
  const [trainerProgression,setTrainerProgression] = useState<AdminTrainerListRow>();
  const [bundle, setBundle] = useState<CloudTrainerBundle>();
  const [form, setForm] = useState<TrainerStatus>(trainerDefaults);
  const [advanced, setAdvanced] = useState<RecordData>({});
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [descending, setDescending] = useState(false);
  const [type, setType] = useState('');
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState('Generali');
  const [nested, setNested] = useState<{ label: string; record?: RecordData }>();
  const [inventoryTransfer, setInventoryTransfer] = useState<{ item: BorsaItem; quantity: number }>();
  const [inventorySection, setInventorySection] = useState<'BORSA' | 'TASCA' | 'HEALING'>('BORSA');
  const [trainerCatalog, setTrainerCatalog] = useState<db.CloudMasterBootstrap | null>();
  const [creationRules, setCreationRules] = useState<TrainerCreationRules | null>();
  useEffect(() => {
    if (!editing || bundle) return;
    let active = true;
    void apiRequest<TrainerCreationRules>('/api/progression/rules')
      .then((rules) => { if (active) setCreationRules(rules); })
      .catch(() => { if (active) setCreationRules(null); });
    return () => { active = false; };
  }, [editing, bundle]);
  useEffect(() => {
    if (!['Borsa', 'DEX', 'Moduli'].includes(tab)) return;
    void db.fetchMasterBootstrapFromCloudDb().then(setTrainerCatalog);
  }, [tab]);
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setStatus('');
    try { await action(); } catch (error) { setStatus(String(error)); } finally { setBusy(false); }
  };
  const edit = (trainer?: CloudTrainerBundle, type: TrainerStatus['trainerType'] = 'PG') => {
    setBundle(trainer);
    setForm(trainer ? { ...trainer.trainerStatus, stats:trainer.trainerStatus.baseStats ?? trainer.trainerStatus.stats, socialStats:trainer.trainerStatus.baseSocialStats ?? trainer.trainerStatus.socialStats, nature: localizeNature(trainer.trainerStatus.nature) as TrainerStatus['nature'] } : { ...trainerDefaults, trainerType: type });
    setAdvanced(trainer ? { pokelarConfig: trainer.pokelarConfig ?? defaultTrainerModules, pokedex: trainer.pokedexUpdates ?? [] } : { pokelarConfig: defaultTrainerModules });

  };
  const openTrainer = (trainer?: CloudTrainerBundle, type?: TrainerStatus['trainerType']) => {
    edit(trainer, type);
    setTab('Generali');
    setInventoryTransfer(undefined);
    setEditing(true);
  };
  const shown = trainers.filter((trainer) => (!type || trainer.trainer_type === type)
    && [trainer.name, trainer.trnr_code].join(' ').toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => (descending ? -1 : 1) * a.name.localeCompare(b.name, 'it'));
  const nestedResource = resources.find((resource) => resource.label === nested?.label);
  return <div className="space-y-3">
    <ListTools query={query} setQuery={setQuery} descending={descending} setDescending={setDescending}>
      <select className={field + ' max-w-36'} aria-label="Filtra tipo allenatore" value={type} onChange={(event) => setType(event.target.value)}>
        <option value="">PG e PNG</option><option>PG</option><option>PNG</option>
      </select>
      <button className={primary} disabled={busy} onClick={() => openTrainer(undefined, 'PG')}>+ Nuovo PG</button>
      <button className={button} disabled={busy} onClick={() => openTrainer(undefined, 'PNG')}>+ Nuovo PNG</button>
    </ListTools>
    <CompactTable headings={['Allenatore', 'Tipo', 'Codice TRNR', '']}>
      {shown.map((trainer) => <tr key={trainer.id} className="hover:bg-cyan-950/35">
        <td className="px-3 py-1.5 font-medium">{trainer.name}</td>
        <td className="px-3 py-1.5 text-cyan-300">{trainer.trainer_type}</td>
        <td className="px-3 py-1.5 font-mono text-slate-400">{trainer.trnr_code}</td>
        <td className="px-3 py-1.5 text-right"><button className={button} disabled={busy}
          onClick={() => void run(async () => openTrainer(await db.fetchAdminTrainerDetail(trainer.id)))}>Apri scheda</button>
          <button type="button" className={`ml-2 ${button}`} disabled={busy} onClick={() => setTrainerProgression(trainer)}>Salita di rango</button></td>
      </tr>)}
      {!shown.length && <tr><td colSpan={4} className="p-4 text-slate-400">Nessun allenatore</td></tr>}
    </CompactTable>
    {!editing && status && <p role="status" className="text-amber-200">{status}</p>}
    {editing && <RecordPanel title={bundle ? form.name : `Nuovo ${form.trainerType ?? 'PG'}`}
      close={() => { if (!busy && !nested) setEditing(false); }}>
      <EditorTabs tabs={bundle ? ['Generali', 'Attributi', 'Skill', 'Squadra', 'Borsa', 'Moduli', 'DEX', 'ARCHIVE'] : ['Generali', 'Attributi', 'Skill', 'Moduli']}
        active={tab} onSelect={setTab} />
      {bundle && tab === 'ARCHIVE' ? <div className="mt-3"><ArchiveEditor trainers={trainers} trainerId={bundle.trainerId} /></div> :
    <form className="mt-3 space-y-3" onSubmit={(e) => { e.preventDefault(); void run(async () => {
      if (!form.name.trim()) throw new Error('Inserisci il nome dell’allenatore.');
      if (!bundle) {
        const created = await db.createAdminTrainer({ ...form, pokelarConfig: advanced.pokelarConfig });
        if (form.skillList?.length || form.specializations?.length) await db.saveAdminTrainerSkills(created.trainerId, form.skillList ?? [], form.specializations);
        edit(await db.fetchAdminTrainerDetail(created.trainerId));
      } else {
        const id = bundle.trainerId;
        await db.updateAdminTrainer(id, form);
        if (JSON.stringify(form.skillList ?? []) !== JSON.stringify(bundle.trainerStatus.skillList ?? []) || JSON.stringify(form.specializations ?? []) !== JSON.stringify(bundle.trainerStatus.specializations ?? [])) {
          await db.saveAdminTrainerSkills(id, form.skillList ?? [], form.specializations);
        }
        if (bundle.pokelarConfig && JSON.stringify(advanced.pokelarConfig) !== JSON.stringify(bundle.pokelarConfig)) await db.saveAdminTrainerModules(id, advanced.pokelarConfig);
        if (Array.isArray(advanced.pokedex) && JSON.stringify(advanced.pokedex) !== JSON.stringify(bundle.pokedexUpdates ?? [])) await db.saveAdminTrainerPokedex(id, advanced.pokedex);
        edit(await db.fetchAdminTrainerDetail(id));
      }
      await reload();
      setStatus('Allenatore salvato.');
    }); }}>
      {['Generali', 'Attributi', 'Skill'].includes(tab) && <TrainerFields value={form} onChange={setForm} tab={tab}
        creating={!bundle} rules={creationRules} />}
      {bundle && tab === 'Generali' && <FieldGroup title="Account Google">
        {bundle.linkedUsers?.length ? bundle.linkedUsers.map((user) => <p key={user.id} className="text-sm">{user.email} · {user.status}</p>) : <p className="text-sm text-slate-400">Nessun account associato</p>}
        <button type="button" className={button} onClick={() => setNested({ label: 'Account' })}>Gestisci account</button>
      </FieldGroup>}
      {bundle && tab === 'Squadra' && <FieldGroup title="Squadra e riserva">
        <CompactTable headings={['Pokémon', 'Posizione', 'TP', '']}>
          {bundle.members.map((member) => <tr key={member.dbId ?? member.id}>
            <td className="px-3 py-1.5">{member.name}</td><td className="px-3 py-1.5">{member.isReserve ? 'Riserva' : 'Squadra'}</td>
            <td className="px-3 py-1.5 font-mono text-cyan-200">{member.trainingPoints ?? 0}</td>
            <td className="px-3 py-1.5 text-right"><button type="button" className={button}
              onClick={() => setNested({ label: 'Pokémon', record: { ...member, trainerId: bundle.trainerId } })}>Apri</button></td>
          </tr>)}
        </CompactTable>
        <button type="button" className={button} onClick={() => setNested({ label: 'Pokémon' })}>Gestisci squadra</button>
      </FieldGroup>}
      {tab === 'Moduli' && <TrainerModules config={advanced.pokelarConfig}
        definitions={trainerCatalog?.moduleDefinitions ?? []} onChange={(pokelarConfig) => setAdvanced({ ...advanced, pokelarConfig })} />}
      {bundle && tab === 'DEX' && <FieldGroup title="Pokédex dell’allenatore">
        {(advanced.pokedex as CloudTrainerBundle['pokedexUpdates']).map((entry, index) => <div key={entry.speciesId ?? index} className="grid gap-2 rounded-xl border border-slate-800 p-2">
          <strong>{entry.dexNumber} · {entry.name}</strong>
          <RecordFields data={{ seen: entry.seen, caught: entry.caught, notes: entry.notes ?? '' }} onChange={(patch) => setAdvanced({
            ...advanced, pokedex: advanced.pokedex.map((row: RecordData, i: number) => i === index ? { ...row, ...patch } : row),
          })} />
        </div>)}
        <CatalogPicker label="Cerca specie per il Pokédex" rows={trainerCatalog?.encyclopedias.species ?? []}
          name={(entry) => `${entry.dexNumber} · ${entry.formName || entry.name}`}
          choose={(entry) => {
            if (advanced.pokedex.some((row: RecordData) => row.speciesId === entry.id)) return;
            setAdvanced({ ...advanced, pokedex: [...advanced.pokedex, { speciesId: entry.id, dexNumber: entry.dexNumber, name: entry.name, seen: true, caught: false }] });
          }} />
      </FieldGroup>}
      {tab === 'Generali' && <label className="block">Immagine allenatore
        <input className={field} type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={busy} onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          void run(async () => {
            const asset = await db.uploadAdminMedia(file, 'trainer_avatar');
            setForm((previous) => ({ ...previous, imageUrl: asset.url }));
          });
        }} />
      </label>}

      {bundle && tab === 'Generali' && <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} disabled={busy} onClick={() => void run(async () => {
            edit(await db.duplicateAdminTrainer(bundle.trainerId));
            await reload();
          })}>Duplica</button>
          <button type="button" className={button} disabled={busy} onClick={() => void run(async () => {
            if (!bundle.trainerStatus.isArchived && !window.confirm(`Archiviare «${form.name}»?`)) return;
            await db.archiveAdminTrainer(bundle.trainerId, !bundle.trainerStatus.isArchived);
            edit(await db.fetchAdminTrainerDetail(bundle.trainerId));
            await reload();
          })}>{bundle.trainerStatus.isArchived ? 'Riattiva' : 'Archivia'}</button>
        </div>
      </div>}
      {bundle && tab === 'Borsa' && <FieldGroup title="Inventario">
        <div className="flex flex-wrap gap-2">
          {([['BORSA', 'Zaino'], ['TASCA', 'Tasca rapida'], ['HEALING', 'Cura']] as const).map(([key, label]) =>
            <button key={key} type="button" aria-pressed={inventorySection === key} className={inventorySection === key ? primary : button}
              onClick={() => { setInventorySection(key); setInventoryTransfer(undefined); }}>{label}</button>)}
        </div>
        {(bundle.borsaItems ?? []).filter((item) => item.section === inventorySection).map((item) => <div key={item.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-800 px-3 py-1.5">
          <span className="min-w-28 flex-1 text-sm">{item.name} ×{item.quantity}</span>
          {[-1, 1].map((delta) => <button key={delta} type="button" aria-label={delta < 0 ? `Togli un'unità di ${item.name}` : `Aggiungi un'unità di ${item.name}`}
            className={button} disabled={busy || !item.dbId || Boolean(item.maxUses || item.units?.length || item.usedCount) || (delta < 0 && item.quantity <= 1) || (delta > 0 && item.isStackable === false)} onClick={() => {
              void run(async () => {
                edit(await db.updateAdminInventoryItem(item.dbId!, { quantityDelta: delta }));
                setStatus('Inventario salvato.');
              });
            }}>{delta < 0 ? '−' : '+'}</button>)}
          <button type="button" className={button} disabled={busy || !item.dbId || !item.quantity}
            onClick={() => setInventoryTransfer({ item, quantity: 1 })}><ArrowRightLeft className="mr-1 inline" size={14} />Sposta</button>
          <button type="button" className={button} disabled={busy || !item.dbId} onClick={() => {
            if (!window.confirm(`Eliminare «${item.name}»?`)) return;
            void run(async () => {
              await db.deleteAdminInventoryItem(item.dbId!);
              edit(await db.fetchAdminTrainerDetail(bundle.trainerId));
            });
          }}>Elimina</button>
        </div>)}
        {inventoryTransfer && <FieldGroup title={`Sposta ${inventoryTransfer.item.name} in ${inventoryTransfer.item.section === 'TASCA' ? 'Zaino' : 'Tasca rapida'}`}>
          <div className="flex flex-wrap items-end gap-2">
            <NumberStepper label="Quantità da trasferire" min={1} max={inventoryTransfer.item.isStackable === false ? 1 : inventoryTransfer.item.quantity}
              value={inventoryTransfer.quantity} onChange={(quantity) => setInventoryTransfer({ ...inventoryTransfer, quantity: quantity ?? 1 })} />
            <button type="button" className={button} disabled={busy} onClick={() => setInventoryTransfer(undefined)}>Annulla</button>
            <button type="button" className={primary} disabled={busy} onClick={() => {
              const { item, quantity } = inventoryTransfer;
              const section = item.section === 'TASCA' ? 'BORSA' : 'TASCA';
              void run(async () => {
                const result = await db.moveAdminInventoryItem(bundle.trainerId, item.dbId!, quantity, section);
                setBundle({ ...bundle, borsaItems: result.items });
                setInventoryTransfer(undefined);
                setStatus('Trasferimento salvato.');
              });
            }}>Conferma trasferimento</button>
          </div>
        </FieldGroup>}
        <CatalogPicker label="Cerca uno strumento da aggiungere" rows={trainerCatalog?.encyclopedias.items ?? []} name={(entry) => entry.name} choose={(entry) => {
          if (busy) return;
          void run(async () => {
            edit(await db.addAdminTrainerInventoryItem(bundle.trainerId, { name: entry.name, itemId: entry.dbId, quantity: 1, section: inventorySection }));
            setStatus('Inventario salvato.');
          });
        }} />
      </FieldGroup>}
      {['Generali', 'Attributi', 'Skill', 'Moduli', 'DEX'].includes(tab) && <div className="sticky bottom-0 border-t border-slate-800 bg-slate-900 py-3">
        <button className={primary} disabled={busy}>{busy ? 'Salvataggio…' : 'Salva allenatore'}</button>
      </div>}
      {status && <p role="status" className={status.includes('salvat') ? 'text-emerald-300' : 'text-amber-200'}>{status}</p>}
    </form>}
    {nestedResource && bundle && <RecordPanel title={nestedResource.label} close={() => setNested(undefined)}>
      <ResourceEditor resource={nestedResource} trainers={trainers} trainerId={bundle.trainerId} openRecord={nested?.record} onSaved={async () => {
        edit(await db.fetchAdminTrainerDetail(bundle.trainerId));
        if (nestedResource.label === 'Account') await onAccountChanged?.();
      }} />
    </RecordPanel>}
    </RecordPanel>}
    {trainerProgression && <ProgressionPanel master trainerId={trainerProgression.id}
      title={`Progressione · ${trainerProgression.name}`} onClose={() => setTrainerProgression(undefined)} onChanged={reload} />}
  </div>;
}

export function MasterAdminModal({ isOpen, onClose, onEncyclopediasUpdated, onAccountChanged, onCampaignChanged }: MasterAdminModalProps) {
  const [page, setPage] = useState('Allenatori');
  const [trainers, setTrainers] = useState<AdminTrainerListRow[]>([]);
  const [error, setError] = useState('');
  const reload = async () => { setTrainers(await db.fetchAdminTrainers()); };
  useEffect(() => {
    if (isOpen) void reload().catch((error) => setError(String(error)));
  }, [isOpen]);
  if (!isOpen) return null;
  if (page === 'Combattimenti') return <div className="fixed inset-0 z-50 flex flex-col bg-slate-950 text-slate-100" role="dialog" aria-modal="true" aria-label="Combattimenti">
    <div className="flex items-center gap-2 border-b border-slate-800 px-3 sm:px-5">
      <button type="button" className={button} onClick={() => setPage('Allenatori')}><ArrowLeft size={16} /> Console Master</button>
      <div className="min-w-0 flex-1"><SilphDialogHeader master icon={Swords} title="Combattimenti" onClose={onClose} /></div>
    </div>
    <main className="min-h-0 min-w-0 flex-1 overflow-auto px-3 py-3 sm:px-5">
      {error && <p role="alert" className="text-amber-200">{error}</p>}
      <BattleControl trainers={trainers} />
    </main>
  </div>;
  const resource = resources.find((item) => item.label === page);
  return <div className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-3" role="dialog" aria-modal="true" aria-label="Console Master">
    <div className={`${silphDialogSurface} flex h-[96dvh] w-full max-w-[100rem] flex-col`}>
      <SilphDialogHeader master icon={Database} title="Console Master" onClose={onClose} />
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <nav aria-label="Sezioni Console Master" className="flex shrink-0 gap-2 overflow-auto border-b border-slate-800 bg-slate-950 p-2 md:w-48 md:flex-col md:border-b-0 md:border-r md:p-3">
          {[
            { title: 'Campagna', labels: ['Campagna', 'Allenatori', 'Pokémon', 'Regole', 'Pokémon Selvatici', 'Combattimenti', 'COM', 'ARCHIVE', 'DEX', 'Moduli', 'Risposte Master', 'Luoghi', 'Magazzino', 'Mensa', 'Account'] },
            { title: 'Enciclopedie', labels: ['Specie', 'Nature', 'Mosse', 'Abilità', 'Strumenti', 'Legenda mosse'] },
          ].map((group) => <div key={group.title} className="flex gap-1 md:grid">
            <h3 className="hidden items-center gap-1 px-2 pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-slate-400 md:flex">
              {group.title === 'Enciclopedie' && <BookOpen size={13} />}{group.title}
            </h3>
            {group.labels.map((label) => <button key={label}
              className={`shrink-0 rounded-lg border px-3 py-1.5 text-left text-sm ${page === label ? 'border-cyan-500/50 bg-cyan-950 text-cyan-100' : 'border-transparent text-slate-300 hover:bg-slate-800'}`}
              aria-current={page === label ? 'page' : undefined} onClick={() => setPage(label)}>
              {label === 'ARCHIVE' && <FolderArchive className="mr-1 inline" size={15} />}{label}
            </button>)}
          </div>)}
        </nav>
        <div className="relative min-h-0 min-w-0 flex-1">
          <main className="h-full overflow-auto bg-slate-900/60 p-3 sm:p-4">
            <h3 className="mb-3 text-lg font-semibold text-slate-100">{page}</h3>
            {error && <p role="alert" className="text-amber-200">{error}</p>}
            {page === 'Allenatori' && <TrainerEditor trainers={trainers} reload={reload} onAccountChanged={onAccountChanged} />}
            {page === 'Campagna' && <CampaignTimePanel onChanged={async () => { await reload(); await onCampaignChanged?.(); }} />}
            {page === 'Regole' && <ProgressionRulesPanel />}
            {page === 'Pokémon Selvatici' && <ResourceEditor key="wild" wild resource={resources.find((item) => item.label === 'Pokémon')!} trainers={trainers} onSaved={onEncyclopediasUpdated} />}
            {page === 'COM' && <MasterComEditor trainers={trainers.filter((trainer) => !Number(trainer.is_archived))} />}
            {page === 'ARCHIVE' && <ArchiveEditor trainers={trainers} />}
            {resource && <ResourceEditor key={resource.label} resource={resource} trainers={trainers} onSaved={resource.label === 'Account' ? (onAccountChanged ?? onEncyclopediasUpdated) : onEncyclopediasUpdated} />}
          </main>
        </div>
      </div>
    </div>
  </div>;
}
