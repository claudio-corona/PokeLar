import {Fragment} from 'react';
import { silphCompactAction } from './silphTheme';
import { PokeballIcon } from './PokeballIcon';
import { pokemonTypes, typeEffectiveness, type TypeOverride, type PokemonType } from '../data/typeEffectiveness';
import { TypeMatchupSummary } from './TypeMatchupSummary';
import { apiRequest } from '../services/apiClient';
import type {BoundCampaignClient} from '../services/campaignSession';
import type { ItalianMoveEntry } from '../data/encyclopediaData';
import { useEffect, useState, type ReactNode } from 'react';
import { fetchMasterBootstrapFromCloudDb, type CloudMasterBootstrap } from '../services/cloudDbClient';
import { findPokemonNature } from '../services/pokeroleEngine';
import type { PokemonAbility, PokemonMove } from '../types/pokelar';
import { canonicalSkill, pokemonSkillGroups, skillLabel, skillValue } from '../data/pokeroleSkills';
import { EditorTabs, FieldGroup, masterField, NumberStepper, PointBudget, RecordFields } from './MasterRecordFields';
import { AbilityDetails, pokemonAbilityDetails } from './AbilityDetails';

type Data = Record<string, unknown>;
type InitialMove = Pick<PokemonMove, 'name' | 'type' | 'category' | 'accuracyFormula' | 'damageFormula' | 'effects'> & {
  id: number; nameEn?: string; rank: number | null;
};
type CatalogMove = ItalianMoveEntry & { dbId?: number };
const pokemonGroups: { title: string; defaults: Data }[] = [
  { title: 'Scheda Pokémon', defaults: {
    name: '', nickname: null, species: '', formName: null, dexNumber: null, gender: null, types: 'Normale',
    rank: 'Starter', level: '1', size: null, slotNumber: null, isReserve: false,
  }},
  { title: 'Parametri vitali', defaults: {
    hpCurrent: null, willCurrent: null,
    statusCondition: 'Sano', hungerPercent: 100, happiness: null, loyalty: null,
  }},
  { title: 'Altri dettagli', defaults: {
    spriteUrl: null, evolutionLine: null,
    learnsetSummary: null, notes: null, masterNotes: null, modifiers: {},
  }},
];
const attributeLabels = { str: 'Forza', dex: 'Destrezza', vit: 'Vitalità', spe: 'Speciale', ins: 'Intuito', acc: 'Precisione' };
const socialLabels = { tough: 'Grinta', cool: 'Classe', beauty: 'Bellezza', cute: 'Grazia', clever: 'Acume' };

function numberOrNull(value: unknown): number | null {
  if (value == null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function pick(data: Data, defaults: Data): Data {
  return Object.fromEntries(Object.entries(defaults).map(([key, value]) => {
    const current = data[key];
    return [key, current === undefined ? value : current];
  }));
}

export function CatalogPicker<T>({ label, rows, name, choose, disabled = false, searchOnly = false, group }: {
  label: string; rows: T[]; name: (entry: T) => string; choose: (entry: T) => void;
  disabled?: boolean | ((entry: T) => boolean); searchOnly?: boolean; group?: (entry:T)=>string;
}) {
  const [query, setQuery] = useState('');
  const normalizeSearch = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
  const search = normalizeSearch(query);
  const matches = search ? rows.filter((entry) => normalizeSearch(name(entry)).includes(search)) : rows;
  const [limit, setLimit] = useState(12);
  const visibleRows=matches.slice(0,limit);
  return <div className="space-y-2">
    <label className="block text-sm">{label}
      <input className={masterField} type="search" value={query}
        onChange={(event) => { setQuery(event.target.value); setLimit(12); }} />
    </label>
    {(!searchOnly || search) && <>
      <ul className="grid max-h-56 gap-1 overflow-auto sm:grid-cols-2">
        {visibleRows.map((entry, i) => <Fragment key={`${name(entry)}-${i}`}>{group&&(i===0||group(entry)!==group(visibleRows[i-1]))&&<li className="sm:col-span-2 text-xs font-mono text-cyan-300 border-b border-slate-800 pb-1">{group(entry)}</li>}<li>
          <button type="button" disabled={typeof disabled === 'function' ? disabled(entry) : disabled}
            className="w-full rounded border border-slate-700 px-2 py-1.5 text-left text-sm hover:border-cyan-400 disabled:opacity-50"
            onClick={() => choose(entry)}>{name(entry)}</button>
        </li></Fragment>)}
      </ul>
      {!matches.length && <p className="text-sm text-slate-400">Nessuna voce disponibile.</p>}
      {matches.length > limit && <button type="button" className="text-sm text-cyan-200"
        onClick={() => setLimit(limit + 24)}>Mostra altre voci ({matches.length - limit})</button>}
    </>}
  </div>;
}

export function MasterPokemonAutoFields({ data, onChange, ownerField,client }: {
  data: Data; onChange: (data: Data) => void; ownerField: ReactNode;client?:BoundCampaignClient;
}) {
  const [catalog, setCatalog] = useState<CloudMasterBootstrap['encyclopedias']['species'] | null>();
  useEffect(() => {
    let active = true;
    void (client?client.scoped<CloudMasterBootstrap>('/api/master/bootstrap'):fetchMasterBootstrapFromCloudDb()).then((result) => {
      if (active)setCatalog(result?.encyclopedias.species ?? null);
    }).catch(()=>{if(active)setCatalog(null);});
    return () => { active = false; };
  }, []);
  const label = (entry: NonNullable<typeof catalog>[number]) => `${entry.dexNumber} · ${entry.formName || entry.catalogName || entry.name}`;
  const selected = catalog?.find((entry) => entry.id === data.speciesId);
  return <FieldGroup title="Generazione Pokémon">
    <RecordFields data={{ name: data.name ?? '' }} onChange={(value) => onChange({ ...data, ...value })} />
    {catalog === undefined && <p role="status" className="text-sm text-slate-400">Caricamento del catalogo specie…</p>}
    {catalog === null && <p role="alert" className="text-sm text-rose-300">Catalogo specie non disponibile.</p>}
    {catalog && <CatalogPicker label="Cerca specie o numero Pokédex" rows={catalog} name={label}
      choose={(entry) => onChange({ ...data, speciesId: entry.id })} />}
    {selected && <p role="status" className="text-sm text-cyan-200">Specie selezionata · {label(selected)}</p>}
    <RecordFields data={{ rank: data.rank ?? null }} onChange={(value) => onChange({ ...data, ...value })} />
    {ownerField}
    {!client&&<PokeballPicker value={typeof data.pokeballItemId === 'number' ? data.pokeballItemId : null}
      change={pokeballItemId=>onChange({...data,pokeballItemId})} />}
  </FieldGroup>;
}

export function PokeballPicker({ value, change, items,textOnly=false }: {
  value: number | null;
  change: (id: number | null) => void;
  items?: CloudMasterBootstrap['encyclopedias']['items'];textOnly?:boolean;
}) {
  const [catalog, setCatalog] = useState<CloudMasterBootstrap['encyclopedias']['items']>([]);
  useEffect(() => {
    if (items) return;
    let active = true;
    void fetchMasterBootstrapFromCloudDb().then(data => {
      if (active) setCatalog(data?.encyclopedias.items ?? []);
    }).catch(() => undefined);
    return () => { active = false; };
  },[items]);
  const balls = (items ?? catalog).filter(item=>item.isPokeball && item.dbId);
  const selected = balls.find(item=>item.dbId===value);
  return <details className="rounded-lg border border-slate-700 px-3 py-2 text-sm">
    <summary className="cursor-pointer">Poké Ball · {selected?.name ?? (value ? 'Assegnata' : 'Non assegnata')}
      {!textOnly&&<PokeballIcon pokemon={{pokeballName:selected?.name,pokeballImageUrl:selected?.imageUrl}} />}</summary>
    <div className="mt-2 grid max-h-48 gap-1 overflow-auto sm:grid-cols-2">
      <button type="button" className={masterField + ' text-left'} aria-pressed={value===null} onClick={()=>change(null)}>Non assegnata</button>
      {balls.map(item=><button type="button" key={item.dbId} className={masterField + ' text-left'} aria-pressed={value===item.dbId} onClick={()=>change(item.dbId ?? null)}>
        {!textOnly&&<PokeballIcon pokemon={{pokeballName:item.name,pokeballImageUrl:item.imageUrl}} />} {item.name}
      </button>)}
    </div>
  </details>;
}

export function MasterPokemonFields({ data, onChange, ownerField, spriteField }: {
  data: Data; onChange: (data: Data) => void; ownerField: ReactNode; spriteField: ReactNode;
}) {
  const [ranks, setRanks] = useState<{name: string; attributes: number; social: number; skills: number; skillCap: number}[]>([]);
  useEffect(() => { void apiRequest<{ranks: typeof ranks}>('/api/progression/rules').then((result) => setRanks(result.ranks)).catch(() => {}); }, []);
  const [tab, setTab] = useState('Generali');
  const [catalog, setCatalog] = useState<CloudMasterBootstrap['encyclopedias']>();
  const [catalogError, setCatalogError] = useState(false);
  const speciesId = Number(data.speciesId) || 0;
  const [poolResult, setPoolResult] = useState<{speciesId: number; moves?: InitialMove[]; error?: string}>();
  useEffect(() => {
    if (!speciesId || tab !== 'Mosse') return;
    let active = true;
    setPoolResult(undefined);
    void apiRequest<{moves: InitialMove[]}>(`/api/admin/pokemon/movepool?speciesId=${speciesId}`)
      .then(({ moves }) => { if (active) setPoolResult({ speciesId, moves }); })
      .catch((error: Error) => { if (active) setPoolResult({ speciesId, error: error.message }); });
    return () => { active = false; };
  }, [speciesId, tab]);
  useEffect(() => {
    let active = true;
    void fetchMasterBootstrapFromCloudDb().then((result) => {
      if (!active) return;
      setCatalog(result?.encyclopedias);
      setCatalogError(!result);
    });
    return () => { active = false; };
  }, []);
  const moves = (data.moves ?? []) as PokemonMove[];
  const abilities = (data.abilities ?? []) as PokemonAbility[];
  const skills = (data.skills ?? {}) as Data;
  const socialKeys = { tough: 'tou', cool: 'coo', beauty: 'bea', cute: 'cut', clever: 'cle' };
  const legacyStats = (data.stats ?? {}) as Data;
  const selectedSpecies = catalog?.species.find((species) => species.id === data.speciesId);
  const socialStats = (data.socialStats ?? {}) as Data;
  const savedLimits = (data.attrLimits ?? {}) as Data;
  const attributeMinimum = (key: string) => numberOrNull(selectedSpecies?.baseStats?.[key]) ?? (key === 'acc' ? null : 1);
  const socialMinimum = (key: keyof typeof socialKeys) => numberOrNull(selectedSpecies?.socialBase?.[key] ??
    selectedSpecies?.socialBase?.[socialKeys[key]]) ?? 1;
  const socialValue = (key: keyof typeof socialKeys) =>
    numberOrNull(socialStats[key] ?? socialStats[socialKeys[key]] ?? legacyStats[socialKeys[key]]) ?? socialMinimum(key);
  const attr = (key: string) => numberOrNull(legacyStats[key]) ?? attributeMinimum(key);
  const limit = (key: string) => numberOrNull(savedLimits[key + 'Max'] ?? savedLimits[key] ??
    selectedSpecies?.attrLimits?.[key + 'Max'] ?? selectedSpecies?.attrLimits?.[key]);
  const write = (patch: Data) => onChange({ ...data, ...patch });
  const profile = (data.battleProfile ?? {}) as {state?: string; location?: string; behavior?: string; capturable?: boolean; alpha?: boolean;
    typeOverrides?: Partial<Record<PokemonType, TypeOverride>>};
  const rankLimits = ranks.find((entry) => entry.name.toLowerCase() === String(data.rank || 'Starter').toLowerCase());
  const rankIndex = rankLimits ? ranks.indexOf(rankLimits) : -1;
  const isNew = !data.dbId;
  const moveLimit = Math.trunc(attr('ins') ?? 1) + 3;
  const speciesPool = poolResult?.speciesId === speciesId ? poolResult : undefined;
  const speciesMoves = speciesPool?.moves ?? [];
  const initialAvailable = speciesMoves.filter((move) => move.rank !== null && move.rank <= rankIndex);
  const initialById = new Map(initialAvailable.map((move) => [move.id, move]));
  const invalidInitialSelection = rankIndex >= 0 && Boolean(speciesPool?.moves) && moves.some((move) => !initialById.has(move.moveId ?? 0));
  const knownMoveCount = moves.filter((move) => move.isLearned !== false).length;
  const movesUsed = isNew ? moves.length : knownMoveCount;
  const moveSlotsLeft = Math.max(0, moveLimit - movesUsed);
  const hasMove = (name: string, moveId?: number | null) => moves.some((move) =>
    move.name === name || (moveId != null && move.moveId === moveId));
  const requiredRank = (move: InitialMove) => move.rank === null ? 'Rango non documentato' : ranks[move.rank]?.name || 'Rango superiore';
  const catalogMoveStatus = (entry: CatalogMove) => {
    if (hasMove(entry.name, entry.dbId)) return 'Già selezionata';
    if (!isNew) return null;
    if (!speciesPool?.moves || rankIndex < 0) return 'Apprendibilità da verificare';
    const speciesMove = speciesMoves.find((move) => move.id === entry.dbId);
    if (!speciesMove) return 'Fuori dal movepool della specie';
    if (speciesMove.rank === null) return requiredRank(speciesMove);
    if (speciesMove.rank > rankIndex) return `Richiede ${requiredRank(speciesMove)}`;
    return moveSlotsLeft === 0 ? 'Limite raggiunto' : null;
  };
  const addSpeciesMove = ({ id, rank: _rank, nameEn: _nameEn, ...move }: InitialMove) => {
    if (isNew && (moveSlotsLeft === 0 || !initialById.has(id))) return;
    if (!hasMove(move.name, id)) write({ moves: [...moves, { ...move, moveId: id, isLearned: true, isPrepared: true }] });
  };
  const addCatalogMove = (entry: CatalogMove) => {
    if (isNew) {
      const allowed = initialById.get(entry.dbId ?? 0);
      if (allowed) addSpeciesMove(allowed);
      return;
    }
    if (!hasMove(entry.name, entry.dbId)) write({ moves: [...moves, { moveId: entry.dbId, name: entry.name, type: entry.type,
      category: entry.category, accuracyFormula: entry.accuracyFormula, damageFormula: entry.damageFormula,
      effects: entry.effect, isLearned: true, isPrepared: true }] });
  };
  const spentAttributes = Object.keys(attributeLabels).filter((key) => key !== 'acc')
    .reduce((sum, key) => sum + Math.max(0, (attr(key) ?? 0) - (attributeMinimum(key) ?? 0)), 0);
  const socialStatKeys = Object.keys(socialLabels) as (keyof typeof socialLabels)[];
  const spentSocial = socialStatKeys.reduce((sum, key) => sum + Math.max(0, socialValue(key) - socialMinimum(key)), 0);
  const skillKeys = pokemonSkillGroups.flatMap(group => group.keys);
  const excessSkills = rankLimits ? skillKeys.filter(key => skillValue(skills, key) > rankLimits.skillCap) : [];
  const excessAttributes = Object.entries(attributeLabels).flatMap(([key, label]) => {
    const cap = limit(key);
    if (key === 'acc' || cap == null || cap <= 0) return [];
    const maximum = cap + (rankLimits?.name === 'Champion' ? 2 : 0);
    return (attr(key) ?? 0) > maximum ? [`${label} (max ${maximum})`] : [];
  });
  const spentSkills = skillKeys.reduce((sum, key) => sum + skillValue(skills, key), 0);
  const rank = String(data.rank ?? '').trim().toLowerCase();
  const rankBonus = ['master', 'champion', 'maestro', 'campione'].includes(rank) ? 3 : 0;
  const hpBase = numberOrNull(selectedSpecies?.baseHp ?? data.hpBase);
  const alphaBonus = profile.alpha === true ? 2 : 0;
  const hpMax = hpBase == null ? numberOrNull(data.hpMax) ?? (4 + alphaBonus)
    : Math.max(1, hpBase + (attr('vit') ?? 0) + rankBonus) + alphaBonus;
  const willMax = (attr('ins') ?? 0) + 3 + rankBonus;

  return <div className="space-y-3">
    <EditorTabs tabs={['Generali', 'Attributi', 'Skill', 'Salute e TP', 'Mosse', 'Abilità', 'Strumenti', 'Note']} active={tab} onSelect={setTab} />
    {tab === 'Generali' && <PokeballPicker value={typeof data.pokeballItemId === 'number' ? data.pokeballItemId : null}
      items={catalog?.items} change={pokeballItemId=>write({pokeballItemId})} />}
    {tab === 'Generali' && <FieldGroup title="Natura del soggetto">
      {(() => {
        const options = catalog?.natures ?? [];
        const value = String(data.nature ?? '');
        const selected = findPokemonNature(value, options);
        return <><label className="block text-sm">Natura
          <select className={masterField} value={selected?.nameEn ?? value} onChange={(event) => write({ nature: event.target.value || null })}>
            <option value="">Non impostata</option>
            {!selected && value && <option value={value}>{value}</option>}
            {options.map((row) => <option key={row.id} value={row.nameEn}>{row.name} ({row.nameEn})</option>)}
          </select>
        </label>
        {selected && <p className="text-sm text-slate-300"><strong>{selected.temperament}</strong> {selected.description}</p>}</>;
      })()}
    </FieldGroup>}
    {tab === 'Generali' && ownerField}
    {tab === 'Generali' && !data.trainerId && <FieldGroup title="Esemplare selvatico">
      <div className="grid gap-2 sm:grid-cols-2">
        <label>Stato dell’incontro<select className={masterField} value={profile.state ?? 'libero'} onChange={(event) => write({ battleProfile: {...profile,state:event.target.value} })}>
          {['libero','incontrato','in combattimento','fuggito','catturato','KO'].map((state) => <option key={state}>{state}</option>)}
        </select></label>
        <label>Luogo<input className={masterField} value={profile.location ?? ''} onChange={(event) => write({ battleProfile:{...profile,location:event.target.value} })} /></label>
        <label className="sm:col-span-2">Comportamento<textarea className={masterField} rows={2} value={profile.behavior ?? ''} onChange={(event) => write({ battleProfile:{...profile,behavior:event.target.value} })} /></label>
        <label className="flex gap-2"><input type="checkbox" checked={profile.capturable !== false} onChange={(event) => write({ battleProfile:{...profile,capturable:event.target.checked} })} /> Catturabile</label>
      </div>
    </FieldGroup>}
    {tab === 'Generali' && <FieldGroup title="Specie dal catalogo">
      {typeof data.species === 'string' && data.species && <p className="text-sm text-cyan-200">Specie selezionata · {data.species}</p>}
      {catalogError && <p role="status" className="text-amber-200">Catalogo non disponibile. Puoi compilare la scheda manualmente.</p>}
      <CatalogPicker label="Cerca specie o numero Pokédex" rows={catalog?.species ?? []}
        name={(entry) => `${entry.dexNumber} · ${entry.formName || entry.catalogName || entry.name}`}
        choose={(entry) => {
          if (entry) {
            const previous = catalog?.species.find((species) => species.id === data.speciesId);
            const inheritedName = entry.catalogName || entry.name;
            const patch: Data = {
              speciesId: entry.id, species: inheritedName, formName: entry.formName ?? null, dexNumber: entry.dexNumber,
              types: entry.types.join(' / ') || 'Normale',
            };
            if (!data.name || data.name === (previous?.catalogName || previous?.name)) patch.name = inheritedName;

            // Changing an existing individual's species does not reset its training.
            if (!data.dbId) {
              const limits = Object.fromEntries(Object.entries(entry.attrLimits ?? {}).map(([key, value]) =>
                [/^(str|dex|vit|spe|ins)$/.test(key) ? key + 'Max' : key, value]
              ));
              Object.assign(patch, {
                moves: [],
                spriteUrl: entry.spriteUrl ?? null,
                stats: entry.baseStats ?? {}, attrLimits: limits, socialStats: entry.socialBase ?? {},
                hpBase: entry.baseHp ?? null, evolutionLine: entry.evolution?.description ?? null,
                notes: entry.notes ?? null,
                learnsetSummary: (entry.learnset ?? []).map((row) => typeof row === 'string' ? row :
                  [row.rank, Array.isArray(row.moves) ? row.moves.join(', ') : ''].filter(Boolean).join(': ')).join('\n'),
                abilities: (entry.abilities ?? []).map((name) => {
                  const key = name.trim().toLowerCase();
                  const match = catalog?.abilities.find((ability) =>
                    [ability.name, ability.nameEn].some((label) => label?.trim().toLowerCase() === key));
                  return { abilityId: match?.dbId,
                    name: match?.name ?? name, description: match?.mechanicalEffects ?? match?.description ?? '', isActive: true };
                }),
              });
            }
            write(patch);
          }
        }} />
    </FieldGroup>}
    {(tab === 'Generali' || tab === 'Salute e TP') && (() => {
      const group = pokemonGroups[tab === 'Generali' ? 0 : 1];
      return <FieldGroup title={group.title}>
        {tab === 'Salute e TP' && <>
          <p className="font-mono text-sm text-cyan-200">PS massimi · {hpMax} <span className="ml-4">Volontà massima · {willMax}</span></p>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={profile.alpha === true} onChange={(event) => {
              const alpha = event.target.checked;
              write({ battleProfile: { ...profile, alpha }, ...(hpBase == null && data.dbId ? { hpMax: Math.max(1, hpMax - alphaBonus) + (alpha ? 2 : 0) } : {}) });
            }} /> Pokémon Alpha <span className="font-mono text-xs text-cyan-200">+2 PS massimi</span>
          </label>
        </>}
        <RecordFields data={pick(data, group.defaults)}
          onChange={(patch) => write({ ...patch, ...(patch.species !== undefined && patch.species !== data.species ? { speciesId: null } : {}) })} />
      </FieldGroup>;
    })()}
    {tab === 'Generali' && <FieldGroup title="Debolezze, resistenze e immunità">
      <TypeMatchupSummary types={String(data.types ?? 'Normale')} overrides={profile.typeOverrides} />
      <details><summary className="cursor-pointer text-sm text-cyan-200">Eccezioni individuali Master</summary>
        <div className="mt-2 grid gap-2 sm:grid-cols-3">{pokemonTypes.map((type) => <label key={type}>{typeEffectiveness[type].name}
          <select className={masterField} value={profile.typeOverrides?.[type] ?? ''} onChange={(event) => {
            const overrides = {...profile.typeOverrides};
            const value = event.target.value;
            if (value === '') delete overrides[type];
            else overrides[type] = value === 'immune' ? 'immune' : Number(value) as TypeOverride;
            write({battleProfile:{...profile,typeOverrides:overrides}});
          }}><option value="">Da tipi</option><option value="immune">Immune</option>{[-2,-1,0,1,2].map((value) => <option key={value}>{value}</option>)}</select>
        </label>)}</div>
      </details>
    </FieldGroup>}
    {tab === 'Attributi' && <>
      <FieldGroup title="Attributi">
        {rankLimits && <PointBudget allowExcess over={excessAttributes} spent={spentAttributes} total={rankLimits.attributes} />}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {Object.entries(attributeLabels).map(([key, label]) => <NumberStepper key={key} label={label}
            min={attributeMinimum(key) ?? 0} value={attr(key)}
            onChange={(value) => write({ stats: { ...legacyStats, [key]: value ?? attributeMinimum(key) } })} />)}
        </div>
      </FieldGroup>
      <FieldGroup title="Statistiche sociali">
        {rankLimits && <PointBudget allowExcess spent={spentSocial} total={rankLimits.social} />}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {socialStatKeys.map((key) =>
            <NumberStepper key={key} label={socialLabels[key]} min={socialMinimum(key)} value={socialValue(key)}
              onChange={(value) => write({ socialStats: { ...socialStats, [key]: value ?? socialMinimum(key) } })} />)}
        </div>
      </FieldGroup>
      <FieldGroup title="Limiti attributi">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {Object.entries(attributeLabels).filter(([key]) => key !== 'acc').map(([key, label]) =>
            <NumberStepper key={key} label={`${label} max`} min={attributeMinimum(key) ?? 1} value={limit(key)}
              onChange={(value) => write({ attrLimits: { ...savedLimits, [key + 'Max']: value } })} />)}
        </div>
      </FieldGroup>
    </>}
    {tab === 'Skill' && <FieldGroup title="Skill Pokémon">
      {rankLimits && <PointBudget allowExcess over={excessSkills.map(key => skillLabel(key))} spent={spentSkills} total={rankLimits.skills} />}
      {rankLimits && <p className="text-xs text-slate-400">Massimo per skill al rango {rankLimits.name} · {rankLimits.skillCap}</p>}
      {pokemonSkillGroups.map((group) => <div key={group.label}>
        <h3 className="mb-1 text-sm text-slate-300">{group.label}</h3>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {group.keys.map((key) => <NumberStepper key={key} label={skillLabel(key)} min={0} value={skillValue(skills, key)}
            onChange={(value) => write({ skills: { ...Object.fromEntries(Object.entries(skills).filter(([alias]) => canonicalSkill(alias) !== key)), [key]: value ?? 0 } })} />)}
        </div>
      </div>)}
    </FieldGroup>}
    {tab === 'Mosse' && <p role="status" className={`rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2 font-mono text-sm ${movesUsed > moveLimit ? 'text-rose-300' : 'text-cyan-200'}`}>
      {movesUsed} / {moveLimit} {data.dbId ? 'mosse apprese' : `mosse selezionate · ${moveSlotsLeft} ${moveSlotsLeft === 1 ? 'disponibile' : 'disponibili'}`}
    </p>}
    {tab === 'Mosse' && <FieldGroup title="Mosse apprendibili dalla specie">
      {isNew && <>
        <p className="text-sm text-slate-400">Scegli gratuitamente fino a Intuizione + 3 mosse della specie e forma, al rango attuale o inferiore.</p>
        {(moves.length > moveLimit || invalidInitialSelection) && <p role="alert" className="text-sm text-rose-300">Rimuovi le mosse fuori rango o oltre il limite prima di salvare.</p>}
        {moves.length > 0 && <div className="flex flex-wrap gap-2">
          {moves.map((move) => <button key={move.moveId} type="button" title="Rimuovi mossa" aria-label={`Rimuovi ${move.name}`}
            className="rounded-lg border border-emerald-500/40 bg-emerald-950/50 px-2 py-1 text-sm text-emerald-200"
            onClick={() => write({ moves: moves.filter((entry) => entry.moveId !== move.moveId) })}>{move.name} ×</button>)}
        </div>}
        {moveSlotsLeft === 0 && <p className="text-sm text-amber-200">Limite raggiunto. Rimuovi una mossa per sceglierne un’altra.</p>}
      </>}
      {!speciesId && <p className="text-sm text-amber-200">Seleziona prima la specie o forma dal catalogo.</p>}
      {speciesId > 0 && (!speciesPool || (!speciesPool.error && isNew && rankIndex < 0)) &&
        <p role="status" className="text-sm text-slate-400">Caricamento delle mosse apprendibili…</p>}
      {speciesPool?.error && <p role="alert" className="text-sm text-rose-300">{speciesPool.error}</p>}
      {speciesPool?.moves && (!isNew || rankIndex >= 0) && <>
        <CatalogPicker key={speciesId} label="Filtra mosse della specie"
          rows={(isNew ? initialAvailable : speciesMoves).filter((entry) => !hasMove(entry.name, entry.id))}
          disabled={isNew && moveSlotsLeft === 0}
          name={(entry) => `${entry.name}${entry.nameEn ? ` / ${entry.nameEn}` : ''} · ${requiredRank(entry)}`}
          choose={addSpeciesMove} />
        {isNew && speciesMoves.length > initialAvailable.length && <details className="rounded-lg border border-slate-700 p-2">
          <summary className="cursor-pointer text-sm text-amber-200">Mosse bloccate</summary>
          <ul className="mt-2 max-h-48 space-y-1 overflow-auto text-sm text-slate-300">
            {speciesMoves.filter((move) => !initialById.has(move.id)).map((move) => <li key={move.id}>
              {move.name} · {move.rank === null ? requiredRank(move) : `Richiede ${requiredRank(move)}`}
            </li>)}
          </ul>
        </details>}
      </>}
      {!isNew && typeof data.learnsetSummary === 'string' && data.learnsetSummary.trim() && <details className="rounded-lg border border-slate-700 p-2">
        <summary className="cursor-pointer text-sm text-cyan-200">Riepilogo mosse della specie</summary>
        <p className="mt-2 whitespace-pre-wrap text-sm text-slate-300">{data.learnsetSummary}</p>
      </details>}
    </FieldGroup>}
    {tab === 'Mosse' && <FieldGroup title="Enciclopedia mosse">
      {catalogError && <p role="alert" className="text-sm text-rose-300">Impossibile caricare l’enciclopedia mosse.</p>}
      <CatalogPicker<CatalogMove> label="Cerca mossa per nome italiano o inglese" rows={catalog?.moves ?? []} searchOnly
        name={(entry) => [entry.name, entry.nameEn, entry.type, catalogMoveStatus(entry)].filter(Boolean).join(' · ')}
        disabled={(entry) => catalogMoveStatus(entry) !== null}
        choose={addCatalogMove} />
    </FieldGroup>}
    {tab === 'Mosse' && !isNew && <FieldGroup title="Mosse apprese">
      <button type="button" className="text-sm text-cyan-200"
        onClick={() => write({ moves: [...moves, { name: '', type: 'Normale', category: 'Fisica', isLearned: true, isPrepared: true }] })}>Aggiungi mossa manuale</button>
      {moves.map((move, index) => <details key={move.id ?? `move-${index}`} className="space-y-2 rounded-xl border border-slate-800 p-2.5">
        <summary className="cursor-pointer text-sm text-cyan-200">{move.name || `Mossa ${index + 1}`} <span className="text-slate-400">{move.type && `· ${move.type}`}</span>{move.isLearned === false && <span className="text-rose-300"> · dimenticata</span>}</summary>
        <RecordFields data={pick({ ...move }, { name: '', type: '', category: '', accuracyFormula: null,
          accuracyDice: null, damageFormula: null, damageDice: null, effects: null, isLearned: true, isPrepared: true })}
          onChange={(value) => write({ moves: moves.map((item, i) => i === index ? { ...item, ...value } : item) })} />
        <button type="button" className={silphCompactAction}
          onClick={() => { if (window.confirm('Rimuovere la mossa dalla scheda?')) write({ moves: moves.filter((_, i) => i !== index) }); }}>Rimuovi mossa</button>
      </details>)}
    </FieldGroup>}
    {tab === 'Abilità' && <FieldGroup title={`Abilità (${abilities.length})`}>
      <CatalogPicker label="Cerca abilità per nome italiano o inglese" rows={catalog?.abilities ?? []}
        name={(entry) => `${entry.name}${entry.nameEn ? ` · ${entry.nameEn}` : ''} — ${entry.type}`}
        choose={(entry) => {
          const abilityId = entry.dbId;
          if (abilities.some((ability) => ability.name === entry.name || (abilityId != null && ability.abilityId === abilityId))) return;
          write({ abilities: [...abilities, { abilityId, name: entry.name,
            description: entry.mechanicalEffects || entry.description, isActive: true }] });
        }} />
      <button type="button" className="text-sm text-cyan-200"
        onClick={() => write({ abilities: [...abilities, { name: '', description: '', isActive: true }] })}>Aggiungi abilità manuale</button>
      {abilities.map((ability, index) => {
        const { name, trigger, mechanicalEffects } = pokemonAbilityDetails(ability, catalog?.abilities);
        return <details key={ability.id ?? `ability-${index}`} className="space-y-2 rounded-xl border border-slate-800 p-2.5">
          <summary className="cursor-pointer text-sm text-cyan-200">{name || `Abilità ${index + 1}`}</summary>
          {(trigger || mechanicalEffects) && <AbilityDetails trigger={trigger} mechanicalEffects={mechanicalEffects} />}
          <RecordFields data={pick({ ...ability }, { name: '', description: '', isActive: true })}
            onChange={(value) => write({ abilities: abilities.map((item, i) => i === index ? { ...item, ...value } : item) })} />
          <button type="button" className={silphCompactAction}
            onClick={() => { if (window.confirm('Rimuovere l’abilità dalla scheda?')) write({ abilities: abilities.filter((_, i) => i !== index) }); }}>Rimuovi abilità</button>
        </details>;
      })}
    </FieldGroup>}
    {tab === 'Strumenti' && <FieldGroup title="Strumento tenuto">
      <p className="text-xs text-slate-400">La Borsa assegna esemplari di proprietà. Il catalogo permette al Master un’assegnazione diretta senza creare un esemplare.</p>
      <div className="flex items-center justify-between">
        <p>{String(data.heldItemName || 'Nessuno strumento')} {Boolean(data.heldItemName) && <small className="text-slate-400">· {data.heldInventoryId ? 'Collegato alla Borsa' : 'Assegnazione diretta'}</small>}</p>
        {Boolean(data.heldItemName) && <button type="button" className={silphCompactAction}
          onClick={() => write({ heldItemName: null, heldItemId: null, heldInventoryId: null })}>Rimuovi assegnazione</button>}
      </div>
      <CatalogPicker label="Assegna direttamente dal catalogo" rows={catalog?.items ?? []} name={(entry) => entry.name}
        choose={(entry) => write({ heldItemName: entry.name, heldItemId: entry.dbId ?? null, heldInventoryId: null })} />
    </FieldGroup>}
    {tab === 'Note' && <FieldGroup title={pokemonGroups[2].title}>
      <RecordFields data={pick(data, pokemonGroups[2].defaults)} onChange={write} />
      {spriteField}
    </FieldGroup>}
  </div>;
}
