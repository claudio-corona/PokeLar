import { useEffect, useState } from 'react';
import { Database, FolderArchive, X } from 'lucide-react';
import * as db from '../services/cloudDbClient';
import type { AdminTrainerListRow, ArchiveDocumentEntry, CloudTrainerBundle, TrainerSkillEntry, TrainerStatus } from '../types/pokelar';

import { FieldGroup, RecordFields, localizeNature, skillGroups } from './MasterRecordFields';
import { MasterPokemonFields } from './MasterPokemonFields';

const field = 'w-full rounded border border-slate-700 bg-slate-950 p-2 text-slate-100';
const button = 'rounded border border-cyan-500/30 bg-slate-900 px-3 py-2 text-sm text-cyan-200 disabled:opacity-50';

interface MasterAdminModalProps {
  isOpen: boolean;
  onClose: () => void;
  onEncyclopediasUpdated: () => Promise<void> | void;
  onAccountChanged?: () => Promise<void> | void;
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
  { label: 'Pokémon', upload: [{ field: 'spriteUrl', label: 'Immagine Pokémon', kind: 'pokemon_sprite' }], initial: { trainerId: null, name: '', species: '', slotNumber: null },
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

const extraFields: Record<string, RecordData> = {
  Account: { displayName: '', accessNote: '' },
  Specie: { dexNumber: '', formName: '', catalogName: '', baseHp: null, heightM: null, weightKg: null,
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
  if (result.nature) result.nature = localizeNature(result.nature);
  return result;
};

function ResourceEditor({ resource, trainers, onSaved }: {
  resource: Resource;
  trainers: AdminTrainerListRow[];
  onSaved: () => Promise<void> | void;
}) {
  const [rows, setRows] = useState<RecordData[]>([]);
  const [sources, setSources] = useState<RecordData[]>([]);
  const linksItems = resource.label === 'Magazzino' || resource.label === 'Mensa';
  const linksPokemon = resource.label === 'DEX';
  const [draft, setDraft] = useState(() => recordDraft(resource));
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
  useEffect(() => { void run(async () => {
    await reload();
    if (linksItems) setSources(await catalog('items'));
    if (linksPokemon) setSources(await db.fetchAdminAllPokemon());
  }); }, []);
  const label = (row: RecordData) => String(row.name ?? row.email ?? row.moduleId ?? row.pokemonName ?? row.title ?? row.id ?? '');
  return <div className="grid gap-5 md:grid-cols-[minmax(12rem,20%)_minmax(0,1fr)]">
    <div className="min-w-0 space-y-2">
      <input className={field} aria-label="Cerca record" placeholder="Cerca" value={query} onChange={(e) => setQuery(e.target.value)} />
      <button className={button} disabled={busy} onClick={() => { setSelected(undefined); setDraft(recordDraft(resource)); }}>Nuovo</button>
      <ul className="max-h-[65vh] overflow-y-auto">
        {rows.filter((row) => label(row).toLowerCase().includes(query.toLowerCase())).map((row, index) => <li key={String(row.dbId ?? row.id ?? index)}>
          <button className="w-full border-b border-slate-800 p-2 text-left hover:bg-slate-900" onClick={() => {
            setSelected(row);
            setDraft(recordDraft(resource, row));
          }}>{label(row)}</button>
        </li>)}
      </ul>
    </div>
    <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void run(async () => {
      const saved = await resource.save(draft);
      if (resource.label === 'Pokémon' && saved && typeof saved === 'object') {
        setSelected(saved);
        setDraft(recordDraft(resource, saved));
      }
      await reload();
      await onSaved();
      setStatus('Salvato.');
    }); }}>
      {['Account', 'Pokémon', 'Risposte Master'].includes(resource.label) && <label className="block text-sm">Allenatore
        <select className={field} value={draft.trainerId || ''} disabled={busy}
          onChange={(event) => setDraft({ ...draft, trainerId: event.target.value ? Number(event.target.value) : null })}>
          <option value="">Nessun allenatore</option>
          {trainers.map((trainer) => <option key={trainer.id} value={trainer.id}>{trainer.name} · {trainer.trnr_code}</option>)}
        </select>
      </label>}
      {(linksItems || linksPokemon) && <label className="block text-sm">
        {linksItems ? 'Strumento dal catalogo' : 'Pokémon individuale da mostrare nel DEX'}
        <select className={field} value={draft[linksItems ? 'itemId' : 'pokemonId'] ?? ''} onChange={(event) => {
          const source = sources.find((row) => row.dbId === Number(event.target.value));
          if (linksItems) {
            setDraft({ ...draft, itemId: source?.dbId ?? null, ...(source ? {
              name: source.name, category: source.category, description: source.description,
              effect: source.effect, cost: source.cost, imageUrl: source.imageUrl,
            } : {}) });
          } else {
            setDraft({ ...draft, pokemonId: source?.dbId ?? null, pokemon: source });
          }
        }}>
          <option value="">Inserimento manuale</option>
          {sources.map((row) => <option key={row.dbId} value={row.dbId}>
            {linksItems ? row.name : [row.name, row.species, row.trainerName].filter(Boolean).join(' · ')}
          </option>)}
        </select>
      </label>}
      {linksPokemon && draft.pokemonId && <div className="rounded-lg border border-slate-700 p-3 text-sm">
        <strong>{draft.pokemon?.name ?? draft.pokemonName}</strong>
        <p>{[draft.pokemon?.species, draft.pokemon?.rank, draft.pokemon?.nature].filter(Boolean).join(' · ')}</p>
        <p className="text-slate-400">Il DEX legge i valori della scheda Pokémon. Qui puoi aggiungere le informazioni della scansione.</p>
      </div>}
      {resource.label === 'Pokémon'
        ? <MasterPokemonFields data={draft} onChange={setDraft} />
        : <FieldGroup title={resource.label}>
            <RecordFields data={Object.fromEntries(Object.entries(draft).filter(([key]) => linksPokemon && draft.pokemonId
                ? ['dexLevel', 'contextNotes', 'levelStatus'].includes(key)
                : !['id', 'dbId', 'trainerId', 'loot', 'lastUpdated', 'itemId', 'pokemonId', 'pokemon'].includes(key)))}
              onChange={(value) => setDraft({ ...draft, ...value })} />
          </FieldGroup>}
      {resource.upload?.map((media) => <label key={media.field} className="block">{media.label}
        <input className={field} type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={busy} onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          void run(async () => {
            const asset = await db.uploadAdminMedia(file, media.kind);
            setDraft((previous) => ({ ...previous, [media.field]: asset.url }));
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
      <div className="sticky bottom-0 flex gap-2 border-t border-slate-700 bg-slate-950 py-3">
        <button className={button} disabled={busy}>Salva</button>
        {selected && resource.remove && <button type="button" className={button} disabled={busy} onClick={() => {
          if (!window.confirm(`Eliminare «${label(selected)}»?`)) return;
          void run(async () => {
            await resource.remove!(selected);
            setSelected(undefined);
            setDraft(recordDraft(resource));
            await reload();
            await onSaved();
          });
        }}>Elimina</button>}
      </div>
      {status && <p role="status" className="text-amber-200">{status}</p>}
    </form>
  </div>;
}

const trainerDefaults: TrainerStatus = {
  name: '', trainerType: 'PG', rank: 'Starter', hpCurrent: 4, hpMax: 4, willCurrent: 4, willMax: 4,
  pokedollars: 0, stats: { strength: 1, dexterity: 1, vitality: 1, special: 1, insight: 1, accuracy: 1 },
  socialStats: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 }, skills: {},
};

function TrainerFields({ value, onChange }: { value: TrainerStatus; onChange: (value: TrainerStatus) => void }) {
  const write = (patch: Record<string, unknown>) => onChange({ ...value, ...patch });
  const skills = value.skillList ?? [];
  const listedKeys = new Set(skillGroups.flatMap((group) => group.keys));
  return <div className="space-y-4">
    <FieldGroup title="Identità">
      <RecordFields data={{ name: value.name, trnrCode: value.trnrCode ?? '', trainerType: value.trainerType ?? 'PG',
        age: value.age ?? null, rank: value.rank ?? null, nature: value.nature ?? null, concept: value.concept ?? '',
        imageUrl: value.imageUrl ?? '', screensaverUrl: value.screensaverUrl ?? '' }} onChange={write} />
    </FieldGroup>
    <FieldGroup title="Parametri vitali e denaro">
      <RecordFields data={{ hpCurrent: value.hpCurrent, hpMax: value.hpMax, willCurrent: value.willCurrent,
        willMax: value.willMax, pokedollars: value.pokedollars ?? 0 }} onChange={write} />
    </FieldGroup>
    <div className="grid gap-4 xl:grid-cols-2">
      <FieldGroup title="Attributi">
        <RecordFields data={{ ...trainerDefaults.stats, ...value.stats }} onChange={(stats) => write({ stats })} />
      </FieldGroup>
      <FieldGroup title="Statistiche sociali">
        <RecordFields data={{ ...trainerDefaults.socialStats, ...value.socialStats }} onChange={(socialStats) => write({ socialStats })} />
      </FieldGroup>
    </div>
    <FieldGroup title="Skill allenatore">
      <p className="text-sm text-slate-400">Lascia un campo vuoto per non assegnarlo. Inserisci 0 per salvare uno zero.</p>
      {skillGroups.map((group) => <div key={group.category}>
        <h3 className="text-sm font-medium text-slate-300">{group.label}</h3>
        <div className="mt-1 grid grid-cols-2 gap-3 xl:grid-cols-4">
          {group.keys.map((key) => {
            const match = skills.find((entry) => entry.key.toLowerCase() === key);
            return <label key={key} className="text-sm">{key.toUpperCase()}
              <input className={field} type="number" min={0} step={1} value={match?.value ?? ''} onChange={(event) => {
                const next = skills.filter((entry) => entry.key.toLowerCase() !== key);
                if (event.target.value !== '') {
                  const entry: TrainerSkillEntry = match ?? { name: key.toUpperCase(), key, category: group.category, baseAttrName: '', baseAttrVal: 0, value: 0 };
                  next.push({ ...entry, value: event.target.valueAsNumber });
                }
                write({ skillList: next });
              }} />
            </label>;
          })}
        </div>
      </div>)}
      {skills.filter((entry) => !listedKeys.has(entry.key.toLowerCase())).map((entry) => <label key={entry.key} className="block text-sm">
        {entry.name}
        <input className={field} type="number" min={0} step={1} value={entry.value} onChange={(event) => {
          if (event.target.value === '') return;
          write({ skillList: skills.map((skill) => skill.key === entry.key ? { ...skill, value: event.target.valueAsNumber } : skill) });
        }} />
      </label>)}
    </FieldGroup>
    <FieldGroup title="Note e specializzazioni">
      <RecordFields data={{ publicNotes: value.publicNotes ?? '', masterNotes: value.masterNotes ?? '',
        specializations: value.specializations ?? [] }} onChange={write} />
    </FieldGroup>
  </div>;
}

function TrainerEditor({ trainers, reload }: { trainers: AdminTrainerListRow[]; reload: () => Promise<void> }) {
  const [bundle, setBundle] = useState<CloudTrainerBundle>();
  const [form, setForm] = useState<TrainerStatus>(trainerDefaults);
  const [advanced, setAdvanced] = useState<RecordData>({});
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setStatus('');
    try { await action(); } catch (error) { setStatus(String(error)); } finally { setBusy(false); }
  };
  const edit = (trainer?: CloudTrainerBundle, type: TrainerStatus['trainerType'] = 'PG') => {
    setBundle(trainer);
    setForm(trainer ? { ...trainer.trainerStatus, nature: localizeNature(trainer.trainerStatus.nature) as TrainerStatus['nature'] } : { ...trainerDefaults, trainerType: type });
    setAdvanced(trainer ? { pokelarConfig: trainer.pokelarConfig ?? {}, pokedex: trainer.pokedexUpdates ?? [] } : {});

  };
  useEffect(() => { edit(); }, []);
  return <div className="grid gap-5 md:grid-cols-[minmax(12rem,20%)_minmax(0,1fr)]">
    <div className="min-w-0 space-y-2">
      <div className="flex flex-wrap gap-2">
        <button className={button} disabled={busy} onClick={() => edit(undefined, 'PG')}>Nuovo PG</button>
        <button className={button} disabled={busy} onClick={() => edit(undefined, 'PNG')}>Nuovo PNG</button>
      </div>
      {trainers.map((trainer) => <button key={trainer.id} className="block w-full border-b border-slate-800 p-2 text-left" disabled={busy} onClick={() => void run(async () => edit(await db.fetchAdminTrainerDetail(trainer.id)))}>
        {trainer.name} · {trainer.trainer_type} · {trainer.trnr_code}
      </button>)}
    </div>
    <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void run(async () => {
      if (!form.name.trim()) throw new Error('Inserisci il nome dell’allenatore.');
      if (!bundle) {
        edit(await db.createAdminTrainer(form));
      } else {
        const id = bundle.trainerId;
        await db.updateAdminTrainer(id, form);
        if (form.skillList && JSON.stringify(form.skillList) !== JSON.stringify(bundle.trainerStatus.skillList ?? [])) {
          await db.saveAdminTrainerSkills(id, form.skillList, form.specializations);
        }
        if (bundle.pokelarConfig && JSON.stringify(advanced.pokelarConfig) !== JSON.stringify(bundle.pokelarConfig)) await db.saveAdminTrainerModules(id, advanced.pokelarConfig);
        if (Array.isArray(advanced.pokedex) && JSON.stringify(advanced.pokedex) !== JSON.stringify(bundle.pokedexUpdates ?? [])) await db.saveAdminTrainerPokedex(id, advanced.pokedex);
        edit(await db.fetchAdminTrainerDetail(id));
      }
      await reload();
      setStatus('Allenatore salvato.');
    }); }}>
      <TrainerFields value={form} onChange={setForm} />
      {bundle && <details className="rounded-xl border border-slate-700 p-4">
        <summary className="cursor-pointer text-cyan-200">Moduli e Pokédex</summary>
        <div className="mt-3"><RecordFields data={advanced} onChange={setAdvanced} /></div>
      </details>}
      <label className="block">Immagine allenatore
        <input className={field} type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={busy} onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          void run(async () => {
            const asset = await db.uploadAdminMedia(file, 'trainer_avatar');
            setForm((previous) => ({ ...previous, imageUrl: asset.url }));
          });
        }} />
      </label>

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
      <div className="sticky bottom-0 border-t border-slate-700 bg-slate-950 py-3">
        <button className={button} disabled={busy}>Salva allenatore</button>
      </div>
      {status && <p role="status" className="text-amber-200">{status}</p>}
    </form>
  </div>;
}

export function MasterAdminModal({ isOpen, onClose, onEncyclopediasUpdated, onAccountChanged }: MasterAdminModalProps) {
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
    <div className="flex h-[96dvh] w-full max-w-[100rem] flex-col overflow-hidden rounded-2xl border border-cyan-500/40 bg-slate-950 text-slate-100 shadow-2xl">
      <header className="flex items-center justify-between border-b border-cyan-500/30 p-4">
        <h2 className="flex items-center gap-2 font-mono text-cyan-200"><Database size={18} /> Console Master</h2>
        <button aria-label="Chiudi" onClick={onClose}><X size={20} /></button>
      </header>
      <nav className="flex shrink-0 gap-2 overflow-x-auto border-b border-slate-800 p-3">
        {['Allenatori', ...resources.map((entry) => entry.label), 'ARCHIVE'].map((label) => <button key={label} className={`${button} shrink-0`} aria-pressed={page === label} onClick={() => setPage(label)}>
          {label === 'ARCHIVE' && <FolderArchive className="mr-1 inline" size={15} />}{label}
        </button>)}
      </nav>
      <main className="min-h-0 flex-1 overflow-auto p-4">
        {error && <p role="alert" className="text-amber-200">{error}</p>}
        {page === 'Allenatori' && <TrainerEditor trainers={trainers} reload={reload} />}
        {page === 'ARCHIVE' && <ArchiveEditor trainers={trainers} />}
        {resource && <ResourceEditor key={resource.label} resource={resource} trainers={trainers} onSaved={resource.label === 'Account' ? (onAccountChanged ?? onEncyclopediasUpdated) : onEncyclopediasUpdated} />}
      </main>
    </div>
  </div>;
}
