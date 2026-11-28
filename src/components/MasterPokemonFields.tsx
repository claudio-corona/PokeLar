import { useEffect, useState } from 'react';
import { fetchMasterBootstrapFromCloudDb, type CloudMasterBootstrap } from '../services/cloudDbClient';
import type { PokemonAbility, PokemonMove } from '../types/pokelar';
import { FieldGroup, masterField, RecordFields, skillGroups } from './MasterRecordFields';

type Data = Record<string, unknown>;
const blank = (keys: string) => Object.fromEntries(keys.split(' ').map((key) => [key, null]));
const pokemonGroups: { title: string; defaults: Data }[] = [
  { title: 'Scheda Pokémon', defaults: {
    name: '', nickname: null, species: '', formName: null, dexNumber: null, gender: null, types: 'Normale',
    rank: 'Starter', nature: null, level: '1', size: null, slotNumber: null, isReserve: false,
  }},
  { title: 'Parametri vitali', defaults: {
    hpCurrent: 4, hpMax: 4, hpBase: null, willCurrent: 4, willMax: 4, willBase: null,
    statusCondition: 'Sano', hungerPercent: 100, happinessPercent: 100, happiness: null, loyalty: null,
  }},
  { title: 'Altri dettagli', defaults: {
    heldItemName: null, heldItemId: null, heldInventoryId: null, spriteUrl: null, evolutionLine: null,
    learnsetSummary: null, notes: null, masterNotes: null, modifiers: {},
    typeMatchups: { veryWeak: [], weak: [], resist: [], veryResisted: [], immune: [] },
  }},
];
const statGroups = [
  { key: 'stats', label: 'Attributi e statistiche', defaults: { ...blank('str dex vit spe ins acc tou coo bea cut cle def spDef evasion clashP clashS'), initiative: '' } },
  { key: 'attrLimits', label: 'Limiti attributi', defaults: blank('strMax dexMax vitMax speMax insMax') },
  { key: 'socialStats', label: 'Statistiche sociali', defaults: blank('tough cool beauty cute clever') },
];

function pick(data: Data, defaults: Data): Data {
  return Object.fromEntries(Object.entries(defaults).map(([key, value]) => {
    const current = data[key];
    return [key, current === undefined ? value : current];
  }));
}

function CatalogPicker<T>({ label, rows, name, choose }: {
  label: string; rows: T[]; name: (entry: T) => string; choose: (entry: T) => void;
}) {
  const [query, setQuery] = useState('');
  const search = query.trim().toLowerCase();
  const matches = rows.filter((entry) => name(entry).toLowerCase().includes(search));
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

export function MasterPokemonFields({ data, onChange }: { data: Data; onChange: (data: Data) => void }) {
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
  const write = (patch: Data) => onChange({ ...data, ...patch });

  return <div className="space-y-4">
    <FieldGroup title="Specie dal catalogo">
      {catalogError && <p role="status" className="text-amber-200">Catalogo non disponibile. Puoi compilare la scheda manualmente.</p>}
      <label className="block text-sm">Specie e forma
        <select className={masterField} value={String(data.speciesId ?? '')} onChange={(event) => {
          const entry = catalog?.species.find((species) => species.id === Number(event.target.value));
          if (entry) {
            const previous = catalog?.species.find((species) => species.id === data.speciesId);
            const inheritedName = entry.catalogName || entry.name;
            const patch: Data = {
              speciesId: entry.id, species: inheritedName, formName: entry.formName ?? null, dexNumber: entry.dexNumber,
            };
            if (!data.name || data.name === (previous?.catalogName || previous?.name)) patch.name = inheritedName;

            // Changing an existing individual's species does not reset its training.
            if (!data.dbId) {
              const limits = Object.fromEntries(Object.entries(entry.attrLimits ?? {}).map(([key, value]) =>
                [/^(str|dex|vit|spe|ins)$/.test(key) ? key + 'Max' : key, value]
              ));
              Object.assign(patch, {
                types: entry.types.join(' / ') || 'Normale', spriteUrl: entry.spriteUrl ?? null,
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
          else write({ speciesId: null });
        }}>
          <option value="">Inserimento manuale</option>
          {data.speciesId != null && !catalog?.species.some((species) => species.id === data.speciesId) &&
            <option value={String(data.speciesId)}>{String(data.species ?? data.speciesId)}</option>}
          {catalog?.species.map((entry) => <option key={entry.id} value={entry.id}>
            {entry.dexNumber} · {entry.formName || entry.catalogName || entry.name}
          </option>)}
        </select>
      </label>
    </FieldGroup>
    {pokemonGroups.slice(0, 2).map((group) => <FieldGroup key={group.title} title={group.title}>
      <RecordFields data={pick(data, group.defaults)} onChange={(patch) => write({ ...patch, ...(patch.species !== data.species ? { speciesId: null } : {}) })} />
    </FieldGroup>)}
    {statGroups.map(({ key, label, defaults }) => <FieldGroup key={key} title={label}>
      <RecordFields data={{ ...defaults, ...(data[key] as Data | undefined) }}
        onChange={(value) => write({ [key]: Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== null)) })} />
    </FieldGroup>)}
    <FieldGroup title="Skill Pokémon">
      {[...skillGroups, { label: 'Skill aggiuntive', keys: ['channel', 'clash', 'charm',
        ...Object.keys(skills).filter((key) => !skillGroups.some((group) => group.keys.includes(key)) && !['channel', 'clash', 'charm'].includes(key))] }].map((group) =>
        <div key={group.label}>
          <h3 className="mb-1 text-sm text-slate-300">{group.label}</h3>
          <div className="grid gap-2 grid-cols-2 lg:grid-cols-4">
            {group.keys.map((key) => <label key={key} className="text-xs">{key.toUpperCase()}
              <input className={masterField} type="number" min={0} step={1} value={String(skills[key] ?? '')}
                onChange={(event) => {
                  const next = { ...skills };
                  if (event.target.value === '') delete next[key];
                  else next[key] = event.target.valueAsNumber;
                  write({ skills: next });
                }} />
            </label>)}
          </div>
        </div>
      )}
    </FieldGroup>
    <FieldGroup title={`Mosse apprese (${moves.length})`}>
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
      {moves.map((move, index) => <FieldGroup key={move.id ?? `move-${index}`} title={move.name || `Mossa ${index + 1}`}>
        <RecordFields data={pick({ ...move }, { name: '', type: '', category: '', accuracyFormula: null,
          accuracyDice: null, damageFormula: null, damageDice: null, effects: null, isLearned: true, isPrepared: true })}
          onChange={(value) => write({ moves: moves.map((item, i) => i === index ? { ...item, ...value } : item) })} />
        <button type="button" className="text-sm text-rose-200"
          onClick={() => write({ moves: moves.filter((_, i) => i !== index) })}>Rimuovi mossa</button>
      </FieldGroup>)}
    </FieldGroup>
    <FieldGroup title={`Abilità (${abilities.length})`}>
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
      {abilities.map((ability, index) => <FieldGroup key={ability.id ?? `ability-${index}`} title={ability.name || `Abilità ${index + 1}`}>
        <RecordFields data={pick({ ...ability }, { name: '', description: '', isActive: true })}
          onChange={(value) => write({ abilities: abilities.map((item, i) => i === index ? { ...item, ...value } : item) })} />
        <button type="button" className="text-sm text-rose-200"
          onClick={() => write({ abilities: abilities.filter((_, i) => i !== index) })}>Rimuovi abilità</button>
      </FieldGroup>)}
    </FieldGroup>
    <FieldGroup title={pokemonGroups[2].title}>
      <RecordFields data={pick(data, pokemonGroups[2].defaults)} onChange={write} />
    </FieldGroup>
  </div>;
}
