import { silphCompactAction } from './silphTheme';
import { useState, type ReactNode } from 'react';
import { POKEROLE_NATURES } from '../services/pokeroleEngine';

export const masterField = 'mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none';
export const ranks = ['Starter', 'Rookie', 'Standard', 'Advanced', 'Expert', 'Ace', 'Master', 'Champion'];
export const ages = ['Child', 'Teen', 'Adult', 'Senior'];
const natureEntries = Object.values(POKEROLE_NATURES);
export const natures = natureEntries.map((nature) => nature.italianName).sort((a, b) => a.localeCompare(b, 'it'));
export const localizeNature = (value: unknown) =>
  natureEntries.find((nature) => nature.name.toLowerCase() === String(value ?? '').trim().toLowerCase())?.italianName ?? value;

const labels: Record<string, string> = {
  categoryIt: 'Categoria italiana', pokedexDescriptionIt: 'Descrizione Pokédex italiana',
  pokedexDescriptionSource: 'Fonte e versione', cryAudioUrl: 'URL verso', temperament: 'Temperamento',
  name: 'Nome', nickname: 'Soprannome', trnrCode: 'Codice TRNR', trainerType: 'Tipo allenatore',
  age: 'Età', rank: 'Rango', nature: 'Natura', concept: 'Concetto', imageUrl: 'URL immagine',
  screensaverUrl: 'URL salvaschermo', spriteUrl: 'URL sprite', hpCurrent: 'PS attuali', hpMax: 'PS massimi',
  hpBase: 'PS base', willCurrent: 'Volontà attuale', willMax: 'Volontà massima', willBase: 'Volontà base',
  pokedollars: 'Pokédollari', publicNotes: 'Note pubbliche', masterNotes: 'Note Master',
  stats: 'Attributi e statistiche', socialStats: 'Statistiche sociali', attrLimits: 'Limiti attributi',
  specializations: 'Specializzazioni', nameEn: 'Nome inglese', nameIt: 'Nome italiano',
  species: 'Specie', formName: 'Forma', dexNumber: 'Numero Pokédex', gender: 'Genere', level: 'Livello',
  types: 'Tipi', size: 'Taglia', slotNumber: 'Slot', isReserve: 'In riserva', statusCondition: 'Condizione',
  trainingPoints: 'Training Points (TP)', quantity: 'Quantità', comment: 'Definizione',
  happiness: 'Felicità', loyalty: 'Lealtà', hungerPercent: 'Sazietà (%)',
  heldItemName: 'Strumento tenuto', heldItemId: 'ID strumento', heldInventoryId: 'ID inventario',
  modifiers: 'Modificatori', typeMatchups: 'Efficacia dei tipi', evolutionLine: 'Linea evolutiva',
  learnsetSummary: 'Apprendimento mosse', moves: 'Mosse', abilities: 'Abilità', category: 'Categoria',
  type: 'Tipo', description: 'Descrizione', effect: 'Effetto', effects: 'Effetti', notes: 'Note',
  trigger: 'Innesco', mechanicalEffects: 'Effetto meccanico',
  accuracyFormula: 'Formula precisione', accuracyDice: 'Dadi precisione', accuracyPenalty: 'Penalità precisione',
  damageFormula: 'Formula danno', damageDice: 'Dadi danno', isLearned: 'Appresa', isPrepared: 'Preparata',
  isActive: 'Attiva', label: 'Etichetta', title: 'Titolo', strength: 'Forza', dexterity: 'Destrezza',
  vitality: 'Vitalità', special: 'Speciale', insight: 'Intuito', accuracy: 'Precisione',
  tough: 'Grinta', cool: 'Classe', beauty: 'Bellezza', cute: 'Grazia', clever: 'Acume',
  str: 'Forza', dex: 'Destrezza', vit: 'Vitalità', spe: 'Speciale', ins: 'Intuito', acc: 'Precisione',
  tou: 'Grinta', coo: 'Classe', bea: 'Bellezza', cut: 'Grazia', cle: 'Acume',
  def: 'Difesa', spDef: 'Difesa speciale', evasion: 'Evasione', initiative: 'Iniziativa',
  clashP: 'Contrasto fisico', clashS: 'Contrasto speciale', strMax: 'Forza max', dexMax: 'Destrezza max',
  vitMax: 'Vitalità max', speMax: 'Speciale max', insMax: 'Intuito max',
};
const numericKeys = new Set('baseHp str dex vit spe ins acc tou coo bea cut cle def spDef evasion clashP clashS strMax dexMax vitMax speMax insMax tough cool beauty cute clever slotNumber hpCurrent hpMax hpBase willCurrent willMax willBase pokedollars hungerPercent heldItemId heldInventoryId accuracyDice damageDice gen heightM weightKg scorta scortaIniziale healingUnits defaultMaxUses maxLimitPerTrainer dailyLimit sortOrder successes dexLevel pp priority value baseAttrVal speciesId'.split(' '));
const longFields = new Set('temperament pokedexDescriptionIt comment description effect effects notes masterNotes publicNotes contextNotes mechanicalEffects learnsetSummary evolutionLine radarNotes comments accessNote'.split(' '));
const options: Record<string, string[]> = {
  rank: ranks, age: ages, nature: natures, trainerType: ['PG', 'PNG'],
  role: ['trainer', 'master'], status: ['pending', 'active', 'disabled', 'revoked'],
};

const arrayTemplates: Record<string, unknown> = {
  sheetStats: { label: '', base: '', max: '' },
  sheetSkills: { name: '', rank: '' },
  sheetMoves: { name: '', type: '', category: '', accuracy: '', damage: '', effect: '' },
  learnset: { rank: '', moves: [] },
  pokedex: { speciesId: null, seen: false, caught: false, notes: '' },
};

export function CompactTable({ headings, children }: { headings: string[]; children: ReactNode }) {
  return <div className="max-h-[72vh] overflow-auto rounded-xl border border-slate-800">
    <table className="w-full text-left text-sm">
      <thead className="sticky top-0 bg-slate-950 text-xs font-semibold text-slate-400">
        <tr>{headings.map((heading, index) => <th key={index} scope="col" className="px-3 py-2">{heading}</th>)}</tr>
      </thead>
      <tbody className="divide-y divide-slate-800 bg-slate-900/70">{children}</tbody>
    </table>
  </div>;
}

export function FieldGroup({ title, children }: { title: string; children: ReactNode }) {
  return <fieldset className="min-w-0 space-y-2 rounded-2xl border border-slate-800 bg-slate-950/70 p-3">
    <legend className="px-2 text-sm font-semibold text-cyan-200">{title}</legend>
    {children}
  </fieldset>;
}

export function PointBudget({ spent, total, allowExcess = false, over = [] }: { spent: number; total: number; allowExcess?: boolean; over?: string[] }) {
  return <p role="status" className={`font-mono text-sm ${spent > total ? 'text-rose-300' : 'text-cyan-200'}`}>
    {spent} / {total} punti assegnati · {Math.max(0, total - spent)} disponibili{spent > total && ` · eccedenza ${spent - total}`}
    {over.length > 0 && <span className="block text-xs text-rose-300">Oltre il massimo · {over.join(', ')}</span>}
    {allowExcess && (spent > total || over.length > 0) && <span className="block text-xs text-slate-400">Salvataggio consentito</span>}
  </p>;
}

function ItemCategoryField({ value, options, onChange }: {
  value: string;
  options: string[];
  onChange: (value: string) => void;
}) {
  const [custom, setCustom] = useState(false);
  return <div className="min-w-0 text-sm text-slate-200">
    <label>Categoria
      <select className={masterField} value={custom ? '' : value} onChange={event => {
        setCustom(!event.target.value);
        onChange(event.target.value);
      }}>
        {options.map(category => <option key={category} value={category}>{category}</option>)}
        <option value="">Nuova categoria…</option>
      </select>
    </label>
    {custom && <input className={masterField} aria-label="Nome nuova categoria" placeholder="Nome nuova categoria"
      autoFocus required maxLength={64} value={value} onChange={event => onChange(event.target.value)} />}
  </div>;
}

export function RecordFields({ data, onChange, itemCategories, minimumKeys }: {
  minimumKeys?: readonly string[];
  itemCategories?: string[];
  data: Record<string, unknown>;
  onChange: (data: Record<string, unknown>) => void;
}) {
  return <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
    {Object.entries(data).filter(([key])=>key!=='happinessPercent').map(([key, value]) =>
      key === 'category' && itemCategories
        ? <ItemCategoryField key={key} options={itemCategories} value={String(value ?? '')}
            onChange={category => onChange({ ...data, category })} />
        : <ValueField key={key} name={key} value={value} minimumOne={minimumKeys?.includes(key)}
      onChange={(next) => onChange({ ...data, [key]: next })} />)}
  </div>;
}

function ValueField({ name, value, onChange, minimumOne }: { minimumOne?: boolean; name: string; value: unknown; onChange: (value: unknown) => void }) {
  const label = labels[name] ?? name.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (first) => first.toUpperCase());
  if (Array.isArray(value)) {
    return <div className="min-w-0 sm:col-span-2 xl:col-span-3">
      <FieldGroup title={label}>
        {value.map((element, index) => <div key={index} className="flex items-start gap-2">
          <div className="min-w-0 flex-1"><ValueField name={`Voce ${index + 1}`} value={element} onChange={(next) => onChange(value.map((item, i) => i === index ? next : item))} /></div>
          <button type="button" aria-label={`Rimuovi ${label} ${index + 1}`} onClick={() => onChange(value.filter((_, i) => i !== index))} className="mt-5 rounded border border-rose-500/40 px-2 py-1 text-rose-200">×</button>
        </div>)}
        <button type="button" className={silphCompactAction} onClick={() => {
          const sample = value[0];
          const blank = typeof sample === 'object' && sample !== null && !Array.isArray(sample)
            ? Object.fromEntries(Object.keys(sample).map((key) => [key, null])) : '';
          onChange([...value, arrayTemplates[name] ?? blank]);
        }}>Aggiungi voce</button>
      </FieldGroup>
    </div>;
  }
  if (value && typeof value === 'object') {
    return <div className="min-w-0 sm:col-span-2 xl:col-span-3"><FieldGroup title={label}>
      <RecordFields data={value as Record<string, unknown>} onChange={onChange} />
      <AddProperty label={label} onAdd={(key) => {
        if (!Object.prototype.hasOwnProperty.call(value, key)) onChange({ ...value, [key]: null });
      }} />
    </FieldGroup></div>;
  }
  if (typeof value === 'boolean') return <label className="flex items-center gap-2 py-2 text-sm">
    <input type="checkbox" checked={value} onChange={(event) => onChange(event.target.checked)} />{label}
  </label>;
  const display = String(value ?? '');
  const choices = name === 'nature' && typeof value === 'number' ? undefined : options[name];
  if (choices) return <label className="min-w-0 text-sm text-slate-200">{label}
    <select className={masterField} value={display} onChange={(event) => onChange(event.target.value || null)}>
      <option value="">—</option>
      {display && !choices.includes(display) && <option value={display}>{display}</option>}
      {choices.map((choice) => <option key={choice} value={choice}>
        {name === 'trainerType' ? (choice === 'PNG' ? 'PNG · Personaggio non giocante' : 'PG · Personaggio giocante') : choice}
      </option>)}
    </select>
  </label>;
  if (longFields.has(name)) return <label className="min-w-0 text-sm text-slate-200 sm:col-span-2">{label}
    <textarea className={masterField} rows={3} value={display} onChange={(event) => onChange(event.target.value)} />
  </label>;
  const numeric = numericKeys.has(name) || typeof value === 'number';
  if (numeric) return <NumberStepper label={label} value={value == null ? null : Number(value)}
    min={minimumOne ? 1 : (['trainingPoints', 'quantity'].includes(name) ? 0 : undefined)}
    max={name === 'trainingPoints' ? 4294967295 : undefined} step={['heightM', 'weightKg'].includes(name) ? 0.1 : 1}
    onChange={minimumOne ? n => onChange(Math.trunc(n ?? 1)) : onChange} />;
  return <label className="min-w-0 text-sm text-slate-200">{label}
    <input className={masterField} value={display} onChange={(event) => onChange(event.target.value)} />
  </label>;
}

export function NumberStepper({ label, value, min, max, step = 1, disabled = false, hideLabel = false, master = true, onChange }: {
  label: string; value: number | null; min?: number; max?: number; step?: number; disabled?: boolean; hideLabel?: boolean; master?: boolean;
  onChange: (value: number | null) => void;
}) {
  const clamp = (next: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, next));
  const stepperButton = master ? silphCompactAction : 'bg-slate-800 text-cyan-300 hover:bg-cyan-950 disabled:opacity-40';
  return <div className="min-w-0 text-sm text-slate-200">
    {!hideLabel && <span className="block">{label}</span>}
      <div className={`mt-1 grid rounded-lg border border-slate-700 bg-slate-950 focus-within:border-cyan-500 ${master
        ? 'grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1 px-1'
        : 'grid-cols-[2rem_minmax(0,1fr)_2rem] overflow-hidden'}`}>
        <button type="button" aria-label={`Diminuisci ${label}`} disabled={disabled || value != null && min != null && value <= min}
          className={stepperButton} onClick={() => onChange(clamp((value ?? 0) - step))}>−</button>
        <input type="number" aria-label={label} className="min-w-0 bg-transparent px-1.5 py-1.5 text-center font-mono [appearance:textfield] focus:outline-none [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          min={min} max={max} step={step} disabled={disabled} value={value ?? ''} onChange={(event) => onChange(event.target.value === '' ? null : clamp(event.target.valueAsNumber))} />
        <button type="button" aria-label={`Aumenta ${label}`} disabled={disabled || value != null && max != null && value >= max}
          className={stepperButton} onClick={() => onChange(clamp((value ?? 0) + step))}>+</button>
      </div>
  </div>;
}

export function EditorTabs({ tabs, active, onSelect }: { tabs: readonly string[]; active: string; onSelect: (tab: string) => void }) {
  return <nav aria-label="Sezioni scheda" className="flex gap-1.5 overflow-x-auto rounded-xl border border-slate-800 bg-slate-950 p-1.5">
    {tabs.map((tab) => <button key={tab} type="button" aria-pressed={active === tab} onClick={() => onSelect(tab)}
      className={`shrink-0 rounded-lg border px-3 py-1.5 text-sm ${active === tab ? 'border-cyan-500/50 bg-cyan-950 text-cyan-100' : 'border-transparent text-slate-300 hover:bg-slate-800'}`}>{tab}</button>)}
  </nav>;
}

function AddProperty({ label, onAdd }: { label: string; onAdd: (key: string) => void }) {
  const [key, setKey] = useState('');
  return <div className="flex items-center gap-2">
    <input className={masterField} placeholder="Nome campo aggiuntivo" aria-label={`Nuovo campo in ${label}`}
      value={key} onChange={(event) => setKey(event.target.value)} />
    <button type="button" className={silphCompactAction} disabled={!key.trim()} onClick={() => {
      onAdd(key.trim());
      setKey('');
    }}>Aggiungi</button>
  </div>;
}
