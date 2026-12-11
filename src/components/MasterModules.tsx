import { useEffect, useRef, useState } from 'react';
import { Activity, Camera, Cpu, Database, Disc, Footprints, Ghost, HeartPulse, KeyRound, Map as MapIcon, Package, Radar, Radio, ScanLine, Waves, Wrench } from 'lucide-react';
import { BASE_MODULES, INSTALLABLE_MODULES, SECRET_BLACK_MODULE, type BaseModuleInfo, type ModuleInfo } from '../data/modulesData';
import type { AdminTrainerListRow, ModuleDefinitionEntry, PokelarConfig } from '../types/pokelar';
import * as db from '../services/cloudDbClient';
import { MasterModuleResponses } from './MasterModuleResponses';
import { MasterModuleSynergies } from './MasterModuleSynergies';
import { MasterSynergyOperations } from './MasterSynergyOperations';
import { masterField, NumberStepper, RecordFields } from './MasterRecordFields';
import { canonicalModuleId, TrainerModules } from './TrainerModules';
import { silphMasterAction } from './silphTheme';

const tabs = ['Moduli', 'Sinergie', 'Dispositivi PG', 'Operazioni'] as const;
const icons = { Activity, Camera, Cpu, Database, Disc, Footprints, Ghost, HeartPulse, KeyRound, Map: MapIcon, Radar, Radio, ScanLine, Waves, Wrench, Package };
const moduleGroups = ['Preinstallati', 'Ordinari', 'Riservati'] as const;
const baseIds = new Set(BASE_MODULES.map(module => module.id));
const metadata = new Map<string, BaseModuleInfo | ModuleInfo>([...BASE_MODULES, ...INSTALLABLE_MODULES, SECRET_BLACK_MODULE].map(module => [canonicalModuleId(module.id), module]));

function moduleLabel(id: string) {
  return canonicalModuleId(id) === 'ROCKET' ? 'Modulo Nero · NERO/ROCKET' : id;
}

function visibleDefinitions(definitions: ModuleDefinitionEntry[]): ModuleDefinitionEntry[] {
  const saved = new Map<string, ModuleDefinitionEntry>();
  for (const definition of definitions) {
    const id = canonicalModuleId(definition.moduleId);
    if (id !== 'TEMPORAL' && (!saved.has(id) || definition.moduleId === id)) saved.set(id, definition);
  }
  for (const [id, info] of metadata) {
    if (!saved.has(id)) saved.set(id, {
      moduleId: id, displayName: info.name, description: info.description, iconName: info.iconName,
      category: 'category' in info ? info.category : null, isEnabled: true, isSecret: id === 'ROCKET', sortOrder: 0,
    });
  }
  return [...saved.values()].sort((a, b) => a.sortOrder - b.sortOrder || a.displayName.localeCompare(b.displayName, 'it'));
}

function groupOf(module: ModuleDefinitionEntry) {
  const id = canonicalModuleId(module.moduleId);
  if (baseIds.has(id)) return 'Preinstallati';
  if (id === 'ROCKET' || module.isSecret && id !== 'SPETTROSONDA') return 'Riservati';
  return 'Ordinari';
}

function moduleFunction(module: ModuleDefinitionEntry) {
  const id = canonicalModuleId(module.moduleId);
  const description = module.description.trim();
  return description && description !== `Modulo PokéLar ${id}` ? description : metadata.get(id)?.description || description || '—';
}

function availability(module: ModuleDefinitionEntry, configured: boolean) {
  if (!configured && !baseIds.has(canonicalModuleId(module.moduleId))) return 'Non configurato';
  return module.isEnabled ? 'Abilitato' : 'Disabilitato';
}

function ModuleConfiguration({ definition, configured, saved }: { definition: ModuleDefinitionEntry; configured: boolean; saved: () => Promise<void> }) {
  const [draft, setDraft] = useState(definition);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const id = canonicalModuleId(definition.moduleId);
  const config = draft.config ?? {};
  const { scanFolder, ...otherConfig } = config;

  async function save() {
    setBusy(true);
    setStatus('');
    try {
      await db.saveAdminModuleDefinition({ ...draft, isSecret: id === 'ROCKET' || draft.isSecret });
      setEditing(false);
      await saved();
      setStatus('Modulo salvato.');
    } catch (error) {
      setStatus(String(error));
    } finally {
      setBusy(false);
    }
  }

  return <section className="silph-container">
    <div className="silph-titolo-container gap-2">
      <h4 className="text-sm font-semibold">Informazioni e configurazione</h4>
      {!editing && <button type="button" className={silphMasterAction} onClick={() => {
        setDraft(definition); setEditing(true); setStatus('');
      }}>Modifica modulo</button>}
    </div>
    {editing ? <form className="space-y-3" onSubmit={event => { event.preventDefault(); void save(); }}>
      <fieldset disabled={busy} className="grid gap-2 sm:grid-cols-2">
        <label className="text-xs">Nome<input className={masterField} value={draft.displayName} maxLength={160} required
          onChange={event => setDraft({ ...draft, displayName: event.target.value })} /></label>
        <label className="text-xs">Icona<input className={masterField} value={draft.iconName ?? ''} maxLength={64}
          onChange={event => setDraft({ ...draft, iconName: event.target.value || null })} /></label>
        <label className="text-xs sm:col-span-2">Funzione<textarea className={masterField} rows={3} value={draft.description}
          onChange={event => setDraft({ ...draft, description: event.target.value })} /></label>
        <label className="text-xs">Categoria<input className={masterField} value={draft.category ?? ''} maxLength={64}
          onChange={event => setDraft({ ...draft, category: event.target.value || null })} /></label>
        <label className="text-xs">Tipo di comportamento<input className={masterField} value={draft.behaviorType ?? ''} maxLength={64}
          onChange={event => setDraft({ ...draft, behaviorType: event.target.value || null })} /></label>
        <div className="max-w-40"><NumberStepper label="Ordine" value={draft.sortOrder}
          onChange={value => setDraft({ ...draft, sortOrder: value ?? 0 })} /></div>
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="flex items-center gap-1"><input type="checkbox" checked={draft.isEnabled}
            onChange={event => setDraft({ ...draft, isEnabled: event.target.checked })} /> Abilitato</label>
          <label className="flex items-center gap-1"><input type="checkbox" disabled={id === 'ROCKET'} checked={id === 'ROCKET' || draft.isSecret}
            onChange={event => setDraft({ ...draft, isSecret: event.target.checked })} /> Riservato</label>
        </div>
        {id === 'ROCKET' && <label className="text-xs sm:col-span-2">Cartella da scansionare
          <input className={masterField} value={typeof scanFolder === 'string' ? scanFolder : ''}
            onChange={event => {
              const folder = event.target.value;
              setDraft({ ...draft, config: folder ? { ...otherConfig, scanFolder: folder } : otherConfig });
            }} />
        </label>}
        <div className="sm:col-span-2">
          <RecordFields data={{ parametri: id === 'ROCKET' ? otherConfig : config }}
            onChange={data => setDraft({ ...draft, config: { ...(data.parametri as Record<string, unknown>),
              ...(id === 'ROCKET' && scanFolder !== undefined ? { scanFolder } : {}) } })} />
        </div>
      </fieldset>
      <div className="flex gap-2">
        <button type="submit" className={silphMasterAction} disabled={busy}>Salva modulo</button>
        <button type="button" className={silphMasterAction} disabled={busy} onClick={() => setEditing(false)}>Annulla</button>
      </div>
    </form> : <dl className="grid gap-2 text-sm sm:grid-cols-2">
      <div><dt className="text-xs text-slate-400">Identificativo</dt><dd className="font-mono">{moduleLabel(definition.moduleId)}</dd></div>
      <div><dt className="text-xs text-slate-400">Funzione</dt><dd className="break-words">{moduleFunction(definition)}</dd></div>
      <div><dt className="text-xs text-slate-400">Categoria</dt><dd>{definition.category || groupOf(definition)}</dd></div>
      <div><dt className="text-xs text-slate-400">Comportamento</dt><dd>{definition.behaviorType || '—'}</dd></div>
      <div><dt className="text-xs text-slate-400">Stato</dt><dd>{availability(definition, configured)}</dd></div>
      {id === 'ROCKET' && <div><dt className="text-xs text-slate-400">Cartella da scansionare</dt>
        <dd className="break-words">{definition.config?.scanFolder || '—'}</dd></div>}
    </dl>}
    {status && <p role="status" className="text-sm text-cyan-200">{status}</p>}
  </section>;
}

function PlayerDevices({ devices, definitions, saved }: {
  devices: db.AdminModuleDevice[]; definitions: ModuleDefinitionEntry[]; saved: () => Promise<void>;
}) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<number>();
  const [config, setConfig] = useState<PokelarConfig>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const shown = devices.filter(device => `${device.name} ${device.trnr_code}`.toLocaleLowerCase('it').includes(query.trim().toLocaleLowerCase('it')));

  async function save() {
    if (!selected || !config || busy) return;
    setBusy(true);
    setStatus('');
    try {
      const trainer = await db.saveAdminTrainerModules(selected, config);
      setConfig(trainer.pokelarConfig);
      await saved();
      setStatus('Dispositivo salvato.');
    } catch (error) {
      setStatus(String(error));
    } finally {
      setBusy(false);
    }
  }

  return <section className="silph-container">
    <label className="block text-xs">Cerca allenatore PG<input type="search" className={masterField} value={query} onChange={event => setQuery(event.target.value)} /></label>
    {shown.map(device => <article key={device.id} className="space-y-2 rounded-lg border border-slate-800 bg-slate-900 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold">{device.name} <span className="text-xs text-slate-400">{device.trnr_code}</span></h4>
        <button type="button" className={silphMasterAction} aria-expanded={selected === device.id} disabled={busy} onClick={() => {
          setSelected(selected === device.id ? undefined : device.id); setConfig(device.config); setStatus('');
        }}>{selected === device.id ? 'Chiudi configurazione' : 'Configura dispositivo'}<span className="sr-only"> {device.name}</span></button>
      </div>
      <ol className="grid gap-1.5 sm:grid-cols-3">
        {(device.config.installedSlots ?? ['', '', '']).map((id, index) => <li key={index} className="rounded border border-slate-800 bg-slate-950 p-2 text-xs">
          <span className="text-slate-400">Slot {index + 1} · </span>{id ? moduleLabel(id) : 'Vuoto'}
        </li>)}
      </ol>
      <p className="break-words text-xs text-slate-300">Moduli posseduti · {[
        ...device.config.installableModuleIds.map(id => {
          const module = definitions.find(entry => entry.moduleId === id);
          const level = id === 'DEX' ? device.config.dexLevel : device.config.moduleLevels[id] ?? 1;
          return `${moduleLabel(id)} · L${level}${module && groupOf(module) === 'Riservati' ? ' · Riservato' : ''}`;
        }),
        ...(device.config.hasBlackModule ? [`Modulo Nero · L${device.config.blackModuleLevel ?? 1} · Riservato`] : []),
      ].join(' / ') || 'Nessun modulo installabile'}</p>
      {selected === device.id && config && <form className="space-y-2" onSubmit={event => { event.preventDefault(); void save(); }}>
        <fieldset disabled={busy}>
          <TrainerModules config={config} definitions={definitions.filter(module => !baseIds.has(module.moduleId) && module.moduleId !== 'TEMPORAL')} onChange={setConfig} />
        </fieldset>
        <button type="submit" className={silphMasterAction} disabled={busy}>Salva dispositivo</button>
        {status && <p role="status" className="text-sm text-cyan-200">{status}</p>}
      </form>}
    </article>)}
    {!shown.length && <p className="text-sm text-slate-400">Nessun allenatore PG per questa ricerca.</p>}
  </section>;
}

function ModuleOperations() {
  const [rows, setRows] = useState<db.AdminModuleOperation[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [busy, setBusy] = useState(true);
  const [status, setStatus] = useState('');
  async function load(cursor?: number) {
    setBusy(true);
    setStatus('');
    try {
      const response = await db.fetchAdminModuleOperations(cursor);
      setRows(current => cursor ? [...current, ...response.operations] : response.operations);
      setNext(response.nextBefore);
    } catch (error) {
      setStatus(String(error));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => { void load(); }, []);

  return <section className="silph-container">
    <div className="silph-titolo-container">
      <h4 className="text-sm font-semibold">Storico prove dei moduli</h4>
      <button type="button" className={silphMasterAction} disabled={busy} onClick={() => void load()}>Aggiorna</button>
    </div>
    {rows.length ? <ul className="divide-y divide-slate-800">
      {rows.map(row => <li key={row.id} className="grid gap-1 py-2 text-xs md:grid-cols-[minmax(0,1.1fr)_minmax(0,1.4fr)_minmax(0,1.5fr)] md:gap-3">
        <p className="break-words">{row.trainer_name || (row.trainer_id ? `Allenatore ${row.trainer_id}` : 'Allenatore non registrato')}
          {row.trnr_code && <span className="ml-1 text-slate-400">{row.trnr_code}</span>}
          <span className="block font-mono text-cyan-300">{moduleLabel(row.module_id)}</span>
        </p>
        <p className="break-words">{row.action_name}<span className="block text-slate-400">{row.dice_count} dadi · {row.successes} successi</span></p>
        <p className="whitespace-pre-wrap break-words">{row.outcome || 'Esito non registrato'}
          <time className="block font-mono text-slate-400">{row.created_at}</time></p>
      </li>)}
    </ul> : !busy && !status && <p className="text-sm text-slate-400">Nessuna prova registrata.</p>}
    {busy && <p role="status" className="text-sm text-slate-400">Caricamento…</p>}
    {status && <p role="alert" className="text-sm text-amber-200">{status}</p>}
    {next && <button type="button" className={silphMasterAction} disabled={busy} onClick={() => void load(next)}>Carica prove precedenti</button>}
  </section>;
}

export function MasterModules({ trainers, onChanged }: {
  trainers: AdminTrainerListRow[]; onChanged: () => void | Promise<void>;
}) {
  const [tab, setTab] = useState<typeof tabs[number]>('Moduli');
  const navigation = useRef<HTMLElement>(null);
  const [snapshot, setSnapshot] = useState<Awaited<ReturnType<typeof db.fetchAdminModules>>>();
  const [responses, setResponses] = useState<db.AdminModuleResponse[]>();
  const [selected, setSelected] = useState<string>();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const definitions = snapshot ? visibleDefinitions(snapshot.definitions) : [];
  const definition = definitions.find(module => module.moduleId === selected);
  const configuredIds = new Set(snapshot?.definitions.map(module => module.moduleId));
  const term = query.trim().toLocaleLowerCase('it');
  const matching = definitions.filter(module =>
    `${moduleLabel(module.moduleId)} ${module.displayName} ${moduleFunction(module)}`.toLocaleLowerCase('it').includes(term));

  async function reload() {
    const [modules, rows] = await Promise.all([db.fetchAdminModules(), db.fetchAdminModuleResponses()]);
    setSnapshot(modules);
    setResponses(rows);
  }
  useEffect(() => { void reload().catch(error => setStatus(String(error))); }, []);

  async function saved() {
    await reload();
    await onChanged();
  }

  return <div className="space-y-3">
    <nav ref={navigation} aria-label="Sezioni Moduli" className="flex flex-wrap gap-1.5">
      {tabs.map(name => <button key={name} type="button" aria-pressed={tab === name} onClick={() => setTab(name)}
        className={`silph-tasto-menu px-2 py-1.5 text-xs ${name === 'Sinergie'
          ? `text-[#f59e0b] hover:text-amber-200 hover:border-amber-500/60 ${tab === name ? 'silph-tasto-menu-attivo border-amber-500/60 bg-amber-950/60' : ''}`
          : tab === name ? 'silph-tasto-menu-attivo' : ''}`}>{name}</button>)}
    </nav>
    {status && <p role="alert" className="text-amber-200">{status}</p>}
    {!snapshot && !status && (tab === 'Moduli' || tab === 'Dispositivi PG') && <p role="status" className="text-slate-400">Caricamento…</p>}
    {tab === 'Moduli' && snapshot && responses && <div className="grid items-start gap-3 xl:grid-cols-[minmax(14rem,1fr)_minmax(0,2fr)]">
      <div className={definition ? "hidden xl:block" : undefined}><section className="silph-container xl:max-h-[72vh] xl:overflow-auto">
        <label className="block text-xs">Cerca modulo<input type="search" className={masterField} value={query} onChange={event => setQuery(event.target.value)} /></label>
        {!matching.length && <p className="text-sm text-slate-400">Nessun modulo per questa ricerca.</p>}
        {moduleGroups.map(group => {
          const modules = matching.filter(module => groupOf(module) === group);
          return modules.length > 0 && <div key={group} className="space-y-1">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400">{group}</h4>
            {modules.map(module => {
              const id = canonicalModuleId(module.moduleId);
              const info = metadata.get(id);
              const icon = module.iconName || info?.iconName || 'Package';
              const Icon = icons[icon as keyof typeof icons] ?? Package;
              const count = responses.filter(row => canonicalModuleId(row.module_id) === id).length;
              const owners = baseIds.has(id) ? trainers.filter(trainer => !Number(trainer.is_archived)).length : snapshot.owners[id] ?? 0;
              return <button key={module.moduleId} type="button" aria-pressed={selected === module.moduleId}
                onClick={() => {
                  setSelected(module.moduleId);
                  navigation.current?.scrollIntoView({ block: 'nearest' });
                }}
                className={`flex w-full items-start gap-2 rounded-lg border p-2 text-left ${selected === module.moduleId ? 'border-cyan-500/50 bg-cyan-950' : 'border-slate-800 bg-slate-900 hover:bg-slate-800'}`}>
                <Icon size={16} className="mt-0.5 shrink-0" style={{ color: info && 'accentHex' in info ? info.accentHex : '#22d3ee' }} />
                <span className="min-w-0">
                  <span className="block break-words text-sm font-semibold">{id === 'ROCKET' ? 'Modulo Nero' : module.displayName}</span>
                  <span className="block break-words text-xs text-slate-300">{moduleFunction(module)}</span>
                  <span className="mt-1 block text-[11px] text-slate-400">{availability(module, configuredIds.has(module.moduleId))} · {count} risposte · {owners} personaggi</span>
                </span>
              </button>;
            })}
          </div>;
        })}
      </section></div>
      {definition && <div key={selected} className="min-w-0 space-y-3">
        <button type="button" className={`${silphMasterAction} xl:hidden`} onClick={() => setSelected(undefined)}>Torna al catalogo</button>
        <h4 className="break-words text-lg font-semibold">{canonicalModuleId(definition.moduleId) === 'ROCKET' ? 'Modulo Nero' : definition.displayName}</h4>
        <ModuleConfiguration definition={definition} configured={configuredIds.has(definition.moduleId)} saved={saved} />
        <MasterModuleResponses moduleId={canonicalModuleId(definition.moduleId)}
          rows={responses.filter(row => canonicalModuleId(row.module_id) === canonicalModuleId(definition.moduleId))}
          trainers={trainers} refreshed={saved} />
        <MasterModuleSynergies moduleId={canonicalModuleId(definition.moduleId)} />
      </div>}
    </div>}
    {tab === 'Sinergie' && <MasterModuleSynergies trainers={trainers} />}
    {tab === 'Dispositivi PG' && snapshot && <PlayerDevices devices={snapshot.devices} definitions={definitions} saved={saved} />}
    {tab === 'Operazioni' && <><MasterSynergyOperations trainers={trainers} /><ModuleOperations /></>}
  </div>;
}
