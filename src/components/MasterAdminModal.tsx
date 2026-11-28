import { useEffect, useState } from 'react';
import { Database, FolderArchive, X } from 'lucide-react';
import * as db from '../services/cloudDbClient';
import type { AdminTrainerListRow, ArchiveDocumentEntry, CloudTrainerBundle } from '../types/pokelar';

const field = 'w-full rounded border border-slate-700 bg-slate-950 p-2 text-slate-100';
const button = 'rounded border border-cyan-500/30 bg-slate-900 px-3 py-2 text-sm text-cyan-200 disabled:opacity-50';

interface MasterAdminModalProps {
  isOpen: boolean;
  onClose: () => void;
  onEncyclopediasUpdated: () => Promise<void> | void;
}

type ArchiveDraft = Omit<ArchiveDocumentEntry, 'id' | 'createdAt'> & { id?: number };
const emptyArchive: ArchiveDraft = {
  title: '', category: 'doc', folderLabel: null, description: '', visibility: 'restricted', assignedTrainerIds: []
};

function ArchiveEditor({ trainers }: { trainers: AdminTrainerListRow[] }) {
  const [documents, setDocuments] = useState<ArchiveDocumentEntry[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [draft, setDraft] = useState<ArchiveDraft>(emptyArchive);
  const [file, setFile] = useState<File>();
  const [fileInputKey, setFileInputKey] = useState(0);
  const [newFolder, setNewFolder] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const reload = async () => {
    const result = await db.fetchAdminArchiveDocuments();
    setDocuments(result.documents);
    setFolders(result.folders);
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

  return <div className="grid gap-4 md:grid-cols-2">
    <div className="space-y-3">
      <form className="flex gap-2" onSubmit={(e) => {
        e.preventDefault();
        void run(async () => {
          await db.createAdminArchiveFolder(newFolder);
          setDraft({ ...draft, folderLabel: newFolder.trim() });
          setNewFolder('');
          await reload();
        });
      }}>
        <input aria-label="Nome cartella" placeholder="Nuova cartella" className={field} maxLength={120} required value={newFolder} onChange={(e) => setNewFolder(e.target.value)} />
        <button disabled={busy} className={button}>Crea cartella</button>
      </form>
      <button disabled={busy} className={button} onClick={() => edit(emptyArchive)}>Nuovo documento</button>
      {documents.map((doc) => <div key={doc.id} className="flex flex-wrap items-center gap-2 rounded border border-slate-800 p-2">
        <span className="flex-1">{doc.title} <small className="text-slate-400">{doc.folderLabel}</small></span>
        <button className={button} disabled={busy} onClick={() => edit(doc)}>Modifica</button>
        {doc.fileUrl && <button className={button} disabled={busy} onClick={() => void run(async () => {
          const url = await db.fetchAuthorizedMediaBlobUrl(doc.fileUrl!);
          const link = document.createElement('a');
          link.href = url;
          link.download = doc.originalFilename || doc.title;
          link.click();
          window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        })}>Scarica</button>}
        <button className={button} disabled={busy} onClick={() => {
          if (!window.confirm(`Eliminare «${doc.title}»?`)) return;
          void run(async () => {
            await db.deleteAdminArchiveDocument(doc.id);
            if (draft.id === doc.id) edit(emptyArchive);
            await reload();
          });
        }}>Elimina</button>
      </div>)}
    </div>
    <form className="space-y-3" onSubmit={(e) => {
      e.preventDefault();
      void run(async () => {
        const asset = file ? await db.uploadAdminMedia(file, 'archive_doc') : undefined;
        const category = asset?.mimeType.startsWith('image/') ? 'image' : asset?.mimeType === 'application/pdf' ? 'pdf' : draft.category;
        const id = await db.saveAdminArchiveDocument({ ...draft, category, assetId: asset?.id });
        const result = await db.fetchAdminArchiveDocuments();
        setDocuments(result.documents);
        setFolders(result.folders);
        edit(result.documents.find((doc) => doc.id === id) ?? emptyArchive);
        setMessage('Documento salvato.');
      });
    }}>
      <label className="block">Titolo<input className={field} maxLength={255} required value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></label>
      <label className="block">Descrizione<textarea className={field} value={draft.description ?? ''} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></label>
      <label className="block">Cartella<select className={field} value={draft.folderLabel ?? ''} onChange={(e) => setDraft({ ...draft, folderLabel: e.target.value || null })}>
        <option value="">Nessuna cartella</option>{folders.map((label) => <option key={label}>{label}</option>)}
      </select></label>
      <label className="block">Visibilità<select className={field} value={draft.visibility ?? 'restricted'} onChange={(e) => setDraft({ ...draft, visibility: e.target.value === 'campaign' ? 'campaign' : 'restricted' })}>
        <option value="restricted">Allenatori assegnati</option><option value="campaign">Campagna</option>
      </select></label>
      <label className="block">Allenatori assegnati<select multiple className={field} value={(draft.assignedTrainerIds ?? []).map(String)} onChange={(e) => setDraft({ ...draft, assignedTrainerIds: Array.from(e.target.selectedOptions, (option) => Number(option.value)) })}>
        {trainers.map((trainer) => <option key={trainer.id} value={trainer.id}>{trainer.name} · {trainer.trnr_code}</option>)}
      </select></label>
      <label className="block">{draft.originalFilename ? `Sostituisci ${draft.originalFilename}` : 'File'}
        <input key={fileInputKey} className={field} type="file" accept=".pdf,.txt,.png,.jpg,.jpeg,.webp,.gif" required={!draft.id} onChange={(e) => setFile(e.target.files?.[0])} />
      </label>
      <button disabled={busy} className={button}>Salva documento</button>
      {message && <p role="status" className="text-amber-200">{message}</p>}
    </form>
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
  { label: 'Pokémon', upload: [{ field: 'spriteUrl', label: 'Immagine Pokémon', kind: 'pokemon_sprite' }], initial: { trainerId: 0, name: '', species: '', slotNumber: 1 },
    load: db.fetchAdminAllPokemon,
    save: (row) => row.dbId ? db.updateAdminPokemon(row.dbId, row) : db.createAdminTrainerPokemon(row.trainerId, row),
    remove: (row) => db.deleteAdminPokemon(row.dbId) },
  { label: 'Specie', upload: [{ field: 'spriteUrl', label: 'Immagine specie', kind: 'species_sprite' }], initial: { name: '', types: ['Normale'], gen: 1 }, load: () => catalog('species'),
    save: db.saveAdminSpecies, remove: (row) => db.deleteAdminSpecies(row.id) },
  { label: 'Mosse', initial: { name: '', nameEn: '', type: 'Normale', category: 'Fisica' }, load: () => catalog('moves'),
    save: db.saveAdminMove, remove: (row) => db.deleteAdminMove(row.dbId) },
  { label: 'Abilità', initial: { name: '', nameEn: '', type: 'Comune' }, load: () => catalog('abilities'),
    save: db.saveAdminAbility, remove: (row) => db.deleteAdminAbility(row.dbId) },
  { label: 'Strumenti', upload: [{ field: 'imageUrl', label: 'Immagine strumento', kind: 'item_icon' }], initial: { name: '', category: '', description: '', effect: '' }, load: () => catalog('items'),
    save: db.saveAdminItem, remove: (row) => db.deleteAdminItem(row.dbId) },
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

function ResourceEditor({ resource, trainers, onSaved }: {
  resource: Resource;
  trainers: AdminTrainerListRow[];
  onSaved: () => Promise<void> | void;
}) {
  const [rows, setRows] = useState<RecordData[]>([]);
  const [draft, setDraft] = useState(JSON.stringify(resource.initial, null, 2));
  const [selected, setSelected] = useState<RecordData>();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const reload = async () => { setRows(await resource.load()); };
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setStatus('');
    try { await action(); } catch (error) { setStatus(String(error)); } finally { setBusy(false); }
  };
  useEffect(() => { void run(reload); }, []);
  const label = (row: RecordData) => String(row.name ?? row.email ?? row.moduleId ?? row.pokemonName ?? row.title ?? row.id ?? '');
  return <div className="grid gap-4 md:grid-cols-2">
    <div className="space-y-2">
      <input className={field} aria-label="Cerca record" placeholder="Cerca" value={query} onChange={(e) => setQuery(e.target.value)} />
      <button className={button} disabled={busy} onClick={() => { setSelected(undefined); setDraft(JSON.stringify(resource.initial, null, 2)); }}>Nuovo</button>
      <ul className="max-h-72 overflow-y-auto">
        {rows.filter((row) => label(row).toLowerCase().includes(query.toLowerCase())).map((row, index) => <li key={String(row.dbId ?? row.id ?? index)}>
          <button className="w-full border-b border-slate-800 p-2 text-left hover:bg-slate-900" onClick={() => {
            setSelected(row);
            setDraft(JSON.stringify(row, null, 2));
          }}>{label(row)}</button>
        </li>)}
      </ul>
    </div>
    <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void run(async () => {
      const value = JSON.parse(draft);
      if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error('Inserisci un oggetto JSON.');
      await resource.save(value);
      await reload();
      await onSaved();
      setStatus('Salvato.');
    }); }}>
      {['Account', 'Pokémon', 'Risposte Master'].includes(resource.label) && <label className="block">Allenatore
        <select className={field} value={(() => {
          try { return JSON.parse(draft)?.trainerId ?? ''; } catch { return ''; }
        })()} onChange={(event) => {
          try {
            const entry = JSON.parse(draft);
            entry.trainerId = event.target.value ? Number(event.target.value) : null;
            setDraft(JSON.stringify(entry, null, 2));
          } catch { setStatus('Correggi il JSON prima di selezionare un allenatore.'); }
        }}>
          <option value="">Nessun allenatore</option>
          {trainers.map((trainer) => <option key={trainer.id} value={trainer.id}>{trainer.name} · {trainer.trnr_code}</option>)}
        </select>
      </label>}
      <label>Campi del record<textarea className={`${field} min-h-64 font-mono text-xs`} value={draft} onChange={(e) => setDraft(e.target.value)} /></label>
      {resource.upload?.map((media) => <label key={media.field} className="block">{media.label}
        <input className={field} type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={busy} onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          void run(async () => {
            const draftRecord = JSON.parse(draft);
            draftRecord[media.field] = (await db.uploadAdminMedia(file, media.kind)).url;
            setDraft(JSON.stringify(draftRecord, null, 2));
          });
        }} />
      </label>)}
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
      <div className="flex gap-2">
        <button className={button} disabled={busy}>Salva</button>
        {selected && resource.remove && <button type="button" className={button} disabled={busy} onClick={() => {
          if (!window.confirm(`Eliminare «${label(selected)}»?`)) return;
          void run(async () => {
            await resource.remove!(selected);
            setSelected(undefined);
            setDraft(JSON.stringify(resource.initial, null, 2));
            await reload();
            await onSaved();
          });
        }}>Elimina</button>}
      </div>
      {status && <p role="status" className="text-amber-200">{status}</p>}
    </form>
  </div>;
}

function TrainerEditor({ trainers, reload }: { trainers: AdminTrainerListRow[]; reload: () => Promise<void> }) {
  const [bundle, setBundle] = useState<CloudTrainerBundle>();
  const [form, setForm] = useState('');
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setStatus('');
    try { await action(); } catch (error) { setStatus(String(error)); } finally { setBusy(false); }
  };
  const edit = (trainer?: CloudTrainerBundle) => {
    setBundle(trainer);
    setForm(JSON.stringify(trainer ? {
      trainerStatus: trainer.trainerStatus, pokelarConfig: trainer.pokelarConfig, pokedex: trainer.pokedexUpdates
    } : { trainerStatus: { name: '', trainerType: 'PG', hpCurrent: 4, hpMax: 4, willCurrent: 4, willMax: 4 } }, null, 2));
  };
  useEffect(() => { edit(); }, []);
  return <div className="grid gap-4 md:grid-cols-2">
    <div className="space-y-2">
      <button className={button} onClick={() => edit()}>Nuovo allenatore</button>
      {trainers.map((trainer) => <button key={trainer.id} className="block w-full border-b border-slate-800 p-2 text-left" disabled={busy} onClick={() => void run(async () => edit(await db.fetchAdminTrainerDetail(trainer.id)))}>
        {trainer.name} · {trainer.trainer_type} · {trainer.trnr_code}
      </button>)}
    </div>
    <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void run(async () => {
      const value = JSON.parse(form);
      if (!bundle) {
        edit(await db.createAdminTrainer(value.trainerStatus));
      } else {
        const id = bundle.trainerId;
        await db.updateAdminTrainer(id, value.trainerStatus);
        if (value.trainerStatus.skillList) await db.saveAdminTrainerSkills(id, value.trainerStatus.skillList, value.trainerStatus.specializations);
        if (value.pokelarConfig) await db.saveAdminTrainerModules(id, value.pokelarConfig);
        if (Array.isArray(value.pokedex)) await db.saveAdminTrainerPokedex(id, value.pokedex);
        edit(await db.fetchAdminTrainerDetail(id));
      }
      await reload();
      setStatus('Allenatore salvato.');
    }); }}>
      <label>Dati allenatore<textarea className={`${field} min-h-64 font-mono text-xs`} value={form} onChange={(e) => setForm(e.target.value)} /></label>
      <label className="block">Immagine allenatore
        <input className={field} type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={busy} onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          void run(async () => {
            const draft = JSON.parse(form);
            draft.trainerStatus.imageUrl = (await db.uploadAdminMedia(file, 'trainer_avatar')).url;
            setForm(JSON.stringify(draft, null, 2));
          });
        }} />
      </label>
      <button className={button} disabled={busy}>Salva allenatore</button>
      {bundle && <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} disabled={busy} onClick={() => void run(async () => {
            edit(await db.duplicateAdminTrainer(bundle.trainerId));
            await reload();
          })}>Duplica</button>
          <button type="button" className={button} disabled={busy} onClick={() => void run(async () => {
            await db.archiveAdminTrainer(bundle.trainerId, !bundle.trainerStatus.isArchived);
            edit(await db.fetchAdminTrainerDetail(bundle.trainerId));
            await reload();
          })}>{bundle.trainerStatus.isArchived ? 'Riattiva' : 'Archivia'}</button>
        </div>
        <h3>Inventario</h3>
        {(bundle.borsaItems ?? []).map((item) => <div key={item.id} className="flex items-center gap-2">
          <span className="flex-1">{item.name} ×{item.quantity}</span>
          <button type="button" className={button} disabled={busy || !item.dbId} onClick={() => {
            const count = window.prompt('Quantità', String(item.quantity));
            if (count === null || !/^\d+$/.test(count)) return;
            void run(async () => edit(await db.updateAdminInventoryItem(item.dbId!, { ...item, quantity: Number(count) })));
          }}>Quantità</button>
          <button type="button" className={button} disabled={busy || !item.dbId} onClick={() => {
            if (!window.confirm(`Eliminare «${item.name}»?`)) return;
            void run(async () => {
              await db.deleteAdminInventoryItem(item.dbId!);
              edit(await db.fetchAdminTrainerDetail(bundle.trainerId));
            });
          }}>Elimina</button>
        </div>)}
        <button type="button" className={button} disabled={busy} onClick={() => {
          const name = window.prompt('Nome strumento')?.trim();
          if (name) void run(async () => edit(await db.addAdminTrainerInventoryItem(bundle.trainerId, { name, quantity: 1, section: 'BORSA' })));
        }}>Aggiungi strumento</button>
      </div>}
      {status && <p role="status" className="text-amber-200">{status}</p>}
    </form>
  </div>;
}

export function MasterAdminModal({ isOpen, onClose, onEncyclopediasUpdated }: MasterAdminModalProps) {
  const [page, setPage] = useState('Allenatori');
  const [trainers, setTrainers] = useState<AdminTrainerListRow[]>([]);
  const [error, setError] = useState('');
  const reload = async () => { setTrainers(await db.fetchAdminTrainers()); };
  useEffect(() => {
    if (isOpen) void reload().catch((error) => setError(String(error)));
  }, [isOpen]);
  if (!isOpen) return null;
  const resource = resources.find((item) => item.label === page);
  return <div className="fixed inset-0 z-50 grid place-items-center bg-black/80 p-3" role="dialog" aria-modal="true" aria-label="Console Master">
    <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-cyan-500/40 bg-slate-950 text-slate-100 shadow-2xl">
      <header className="flex items-center justify-between border-b border-cyan-500/30 p-4">
        <h2 className="flex items-center gap-2 font-mono text-cyan-200"><Database size={18} /> Console Master</h2>
        <button aria-label="Chiudi" onClick={onClose}><X size={20} /></button>
      </header>
      <nav className="flex flex-wrap gap-2 border-b border-slate-800 p-3">
        {['Allenatori', ...resources.map((entry) => entry.label), 'ARCHIVE'].map((label) => <button key={label} className={button} aria-pressed={page === label} onClick={() => setPage(label)}>
          {label === 'ARCHIVE' && <FolderArchive className="mr-1 inline" size={15} />}{label}
        </button>)}
      </nav>
      <main className="overflow-auto p-4">
        {error && <p role="alert" className="text-amber-200">{error}</p>}
        {page === 'Allenatori' && <TrainerEditor trainers={trainers} reload={reload} />}
        {page === 'ARCHIVE' && <ArchiveEditor trainers={trainers} />}
        {resource && <ResourceEditor key={resource.label} resource={resource} trainers={trainers} onSaved={onEncyclopediasUpdated} />}
      </main>
    </div>
  </div>;
}
