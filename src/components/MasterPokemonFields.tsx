import { pokemonTypeMatchups } from '../data/typeEffectiveness';
import { useEffect, useState, type ReactNode } from 'react';
import { fetchMasterBootstrapFromCloudDb, type CloudMasterBootstrap } from '../services/cloudDbClient';
import { findPokemonNature } from '../services/pokeroleEngine';
import type { PokemonAbility, PokemonMove } from '../types/pokelar';
import { canonicalSkill, pokemonSkillGroups, skillLabel, skillValue } from '../data/pokeroleSkills';
import { EditorTabs, FieldGroup, masterField, NumberStepper, RecordFields } from './MasterRecordFields';

type Data = Record<string, unknown>;
const pokemonGroups: { title: string; defaults: Data }[] = [
  { title: 'Scheda Pokémon', defaults: {
    name: '', nickname: null, species: '', formName: null, dexNumber: null, gender: null, types: 'Normale',
    rank: 'Starter', level: '1', size: null, slotNumber: null, isReserve: false,
  }},
  { title: 'Parametri vitali', defaults: {
    hpCurrent: null, hpBase: null, willCurrent: null,
    statusCondition: 'Sano', hungerPercent: 100, happinessPercent: 100, happiness: null, loyalty: null,
  }},
  { title: 'Altri dettagli', defaults: {
    spriteUrl: null, evolutionLine: null,
    learnsetSummary: null, notes: null, masterNotes: null, modifiers: {},
  }},
];
const attributeLabels = { str: 'Forza', dex: 'Destrezza', vit: 'Vitalità', spe: 'Speciale', ins: 'Intuito', acc: 'Precisione' };
const socialLabels = { tough: 'Grinta', cool: 'Classe', beauty: 'Bellezza', cute: 'Grazia', clever: 'Acume' };
const matchupLabels = { veryWeak: 'Debolezze 4×', weak: 'Debolezze 2×', resist: 'Resistenze ½×', veryResisted: 'Resistenze ¼×', immune: 'Immunità' };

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

export function CatalogPicker<T>({ label, rows, name, choose }: {
  label: string; rows: T[]; name: (entry: T) => string; choose: (entry: T) => void;
}) {
  const [query, setQuery] = useState('');
  const normalizeSearch = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
  const search = normalizeSearch(query);
  const matches = rows.filter((entry) => normalizeSearch(name(entry)).includes(search));
  const [limit, setLimit] = useState(12);
  return <div className="space-y-2">
    <label className="block text-sm">{label}
      <input className={masterField} type="search" value={query}
        onChange={(event) => { setQuery(event.target.value); setLimit(12); }} />
    </label>
    <ul className="grid max-h-56 gap-1 overflow-auto sm:grid-cols-2">
      {matches.slice(0, limit).map((entry, i) => <li key={`${name(entry)}-${i}`}>
        <button type="button" className="w-full rounded border border-slate-700 px-2 py-1.5 text-left text-sm hover:border-cyan-400"
          onClick={() => choose(entry)}>{name(entry)}</button>
      </li>)}
    </ul>
    {!matches.length && <p className="text-sm text-slate-400">Nessuna voce disponibile.</p>}
    {matches.length > limit && <button type="button" className="text-sm text-cyan-200"
      onClick={() => setLimit(limit + 24)}>Mostra altre voci ({matches.length - limit})</button>}
  </div>;
}

export function MasterPokemonFields({ data, onChange, ownerField, spriteField }: {
  data: Data; onChange: (data: Data) => void; ownerField: ReactNode; spriteField: ReactNode;
}) {
  const [tab, setTab] = useState('Generali');
  const [catalog, setCatalog] = useState<CloudMasterBootstrap['encyclopedias']>();
  const [catalogError, setCatalogError] = useState(false);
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
  const attr = (key: string) => numberOrNull(legacyStats[key]) ?? attributeMinimum(key);
  const limit = (key: string) => numberOrNull(savedLimits[key + 'Max'] ?? savedLimits[key] ??
    selectedSpecies?.attrLimits?.[key + 'Max'] ?? selectedSpecies?.attrLimits?.[key]);
  const write = (patch: Data) => onChange({ ...data, ...patch });
  const typeMatchups = pokemonTypeMatchups(String(data.types ?? 'Normale'));
  const rank = String(data.rank ?? '').trim().toLowerCase();
  const rankBonus = ['master', 'champion', 'maestro', 'campione'].includes(rank) ? 3 : 0;
  const hpBase = numberOrNull(selectedSpecies?.baseHp ?? data.hpBase);
  const hpMax = hpBase == null ? numberOrNull(data.hpMax) ?? 4 : Math.max(1, hpBase + (attr('vit') ?? 0) + rankBonus);
  const willMax = (attr('ins') ?? 0) + 3 + rankBonus;

  return <div className="space-y-3">
    <EditorTabs tabs={['Generali', 'Attributi', 'Skill', 'Salute e TP', 'Mosse', 'Abilità', 'Strumenti', 'Note']} active={tab} onSelect={setTab} />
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
                  return { abilityId: (match as (typeof match & { dbId?: number }))?.dbId,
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
        {tab === 'Salute e TP' && <p className="font-mono text-sm text-cyan-200">PS massimi · {hpMax} <span className="ml-4">Volontà massima · {willMax}</span></p>}
        <RecordFields data={pick(data, group.defaults)}
          onChange={(patch) => write({ ...patch, ...(patch.species !== undefined && patch.species !== data.species ? { speciesId: null } : {}) })} />
      </FieldGroup>;
    })()}
    {tab === 'Generali' && <FieldGroup title="Debolezze, resistenze e immunità">
      <dl className="grid gap-2 sm:grid-cols-2">
        {Object.entries(typeMatchups).map(([key, values]) => <div key={key} className="rounded-lg border border-slate-800 bg-slate-950 p-2 text-sm">
          <dt className="text-cyan-200">{matchupLabels[key as keyof typeof matchupLabels]}</dt>
          <dd>{values.join(', ') || '—'}</dd>
        </div>)}
      </dl>
    </FieldGroup>}
    {tab === 'Attributi' && <>
      <FieldGroup title="Attributi">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {Object.entries(attributeLabels).map(([key, label]) => <NumberStepper key={key} label={label}
            min={attributeMinimum(key) ?? 0} value={attr(key)}
            onChange={(value) => write({ stats: { ...legacyStats, [key]: value ?? attributeMinimum(key) } })} />)}
        </div>
      </FieldGroup>
      <FieldGroup title="Statistiche sociali">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {(Object.keys(socialLabels) as (keyof typeof socialLabels)[]).map((key) =>
            <NumberStepper key={key} label={socialLabels[key]} min={socialMinimum(key)}
              value={numberOrNull(socialStats[key] ?? socialStats[socialKeys[key]] ?? legacyStats[socialKeys[key]]) ?? socialMinimum(key)}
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
      {pokemonSkillGroups.map((group) => <div key={group.label}>
        <h3 className="mb-1 text-sm text-slate-300">{group.label}</h3>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {group.keys.map((key) => <NumberStepper key={key} label={skillLabel(key)} min={0} value={skillValue(skills, key)}
            onChange={(value) => write({ skills: { ...Object.fromEntries(Object.entries(skills).filter(([alias]) => canonicalSkill(alias) !== key)), [key]: value ?? 0 } })} />)}
        </div>
      </div>)}
    </FieldGroup>}
    {tab === 'Mosse' && <FieldGroup title={`Mosse apprese (${moves.length})`}>
      {typeof data.learnsetSummary === 'string' && data.learnsetSummary.trim() && <details className="rounded border border-slate-700 p-2">
        <summary className="cursor-pointer text-sm text-cyan-200">Mosse apprendibili dalla specie</summary>
        <p className="mt-2 whitespace-pre-wrap text-sm text-slate-300">{data.learnsetSummary}</p>
      </details>}
      <CatalogPicker label="Cerca mossa per nome italiano o inglese" rows={catalog?.moves ?? []}
        name={(entry) => `${entry.name}${entry.nameEn ? ` · ${entry.nameEn}` : ''} — ${entry.type}`}
        choose={(entry) => {
          const moveId = (entry as typeof entry & { dbId?: number }).dbId;
          if (moves.some((move) => move.name === entry.name || (moveId != null && move.moveId === moveId))) return;
          write({ moves: [...moves, { moveId, name: entry.name, type: entry.type, category: entry.category,
            accuracyFormula: entry.accuracyFormula, damageFormula: entry.damageFormula, effects: entry.effect,
            isLearned: true, isPrepared: true }] });
        }} />
      <button type="button" className="text-sm text-cyan-200"
        onClick={() => write({ moves: [...moves, { name: '', type: 'Normale', category: 'Fisica', isLearned: true, isPrepared: true }] })}>Aggiungi mossa manuale</button>
      {moves.map((move, index) => <details key={move.id ?? `move-${index}`} className="space-y-2 rounded-xl border border-slate-800 p-2.5">
        <summary className="cursor-pointer text-sm text-cyan-200">{move.name || `Mossa ${index + 1}`} <span className="text-slate-400">{move.type && `· ${move.type}`}</span></summary>
        <RecordFields data={pick({ ...move }, { name: '', type: '', category: '', accuracyFormula: null,
          accuracyDice: null, damageFormula: null, damageDice: null, effects: null, isLearned: true, isPrepared: true })}
          onChange={(value) => write({ moves: moves.map((item, i) => i === index ? { ...item, ...value } : item) })} />
        <button type="button" className="text-sm text-rose-200"
          onClick={() => { if (window.confirm('Rimuovere la mossa dalla scheda?')) write({ moves: moves.filter((_, i) => i !== index) }); }}>Rimuovi mossa</button>
      </details>)}
    </FieldGroup>}
    {tab === 'Abilità' && <FieldGroup title={`Abilità (${abilities.length})`}>
      <CatalogPicker label="Cerca abilità per nome italiano o inglese" rows={catalog?.abilities ?? []}
        name={(entry) => `${entry.name}${entry.nameEn ? ` · ${entry.nameEn}` : ''} — ${entry.type}`}
        choose={(entry) => {
          const abilityId = (entry as typeof entry & { dbId?: number }).dbId;
          if (abilities.some((ability) => ability.name === entry.name || (abilityId != null && ability.abilityId === abilityId))) return;
          write({ abilities: [...abilities, { abilityId, name: entry.name,
            description: entry.mechanicalEffects || entry.description, isActive: true }] });
        }} />
      <button type="button" className="text-sm text-cyan-200"
        onClick={() => write({ abilities: [...abilities, { name: '', description: '', isActive: true }] })}>Aggiungi abilità manuale</button>
      {abilities.map((ability, index) => <details key={ability.id ?? `ability-${index}`} className="space-y-2 rounded-xl border border-slate-800 p-2.5">
        <summary className="cursor-pointer text-sm text-cyan-200">{ability.name || `Abilità ${index + 1}`}</summary>
        <RecordFields data={pick({ ...ability }, { name: '', description: '', isActive: true })}
          onChange={(value) => write({ abilities: abilities.map((item, i) => i === index ? { ...item, ...value } : item) })} />
        <button type="button" className="text-sm text-rose-200"
          onClick={() => { if (window.confirm('Rimuovere l’abilità dalla scheda?')) write({ abilities: abilities.filter((_, i) => i !== index) }); }}>Rimuovi abilità</button>
      </details>)}
    </FieldGroup>}
    {tab === 'Strumenti' && <FieldGroup title="Strumento assegnato">
      <div className="flex items-center justify-between">
        <p>{String(data.heldItemName || 'Nessuno strumento')}</p>
        {Boolean(data.heldItemName) && <button type="button" className="text-sm text-rose-200"
          onClick={() => write({ heldItemName: null, heldItemId: null, heldInventoryId: null })}>Rimuovi assegnazione</button>}
      </div>
      <CatalogPicker label="Cerca strumento" rows={catalog?.items ?? []} name={(entry) => entry.name}
        choose={(entry) => write({ heldItemName: entry.name, heldItemId: entry.dbId ?? null, heldInventoryId: null })} />
    </FieldGroup>}
    {tab === 'Note' && <FieldGroup title={pokemonGroups[2].title}>
      <RecordFields data={pick(data, pokemonGroups[2].defaults)} onChange={write} />
      {spriteField}
    </FieldGroup>}
  </div>;
}
