import { useState, type ReactNode } from 'react';
import { POKEROLE_NATURES } from '../services/pokeroleEngine';

export const masterField = 'mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-cyan-400 focus:outline-none';
export const ranks = ['Starter', 'Rookie', 'Standard', 'Advanced', 'Expert', 'Ace', 'Master', 'Champion'];
export const ages = ['Child', 'Teen', 'Adult', 'Senior'];
const natureEntries = Object.values(POKEROLE_NATURES);
export const natures = natureEntries.map((nature) => nature.italianName).sort((a, b) => a.localeCompare(b, 'it'));
export const localizeNature = (value: unknown) =>
  natureEntries.find((nature) => nature.name.toLowerCase() === String(value ?? '').trim().toLowerCase())?.italianName ?? value;

export const skillGroups = [
  { label: 'Combattimento', category: 'FIGHT', keys: ['brawl', 'evasion', 'throw', 'weapon'] },
  { label: 'Sopravvivenza', category: 'SURVIVE', keys: ['alert', 'athletic', 'nature', 'stealth'] },
  { label: 'Sociali', category: 'SOCIAL', keys: ['empathy', 'etiquette', 'intimidate', 'perform'] },
  { label: 'Conoscenze', category: 'KNOW', keys: ['crafts', 'lore', 'medicine', 'science'] },
  { label: 'Extra', category: 'EXTRA', keys: ['cooking'] },
];

const labels: Record<string, string> = {
  name: 'Nome', nickname: 'Soprannome', trnrCode: 'Codice TRNR', trainerType: 'Tipo allenatore',
  age: 'Età', rank: 'Rango', nature: 'Natura', concept: 'Concetto', imageUrl: 'URL immagine',
  screensaverUrl: 'URL salvaschermo', spriteUrl: 'URL sprite', hpCurrent: 'PS attuali', hpMax: 'PS massimi',
  hpBase: 'PS base', willCurrent: 'Volontà attuale', willMax: 'Volontà massima', willBase: 'Volontà base',
  pokedollars: 'Pokédollari', publicNotes: 'Note pubbliche', masterNotes: 'Note Master',
  stats: 'Attributi e statistiche', socialStats: 'Statistiche sociali', attrLimits: 'Limiti attributi',
  specializations: 'Specializzazioni', nameEn: 'Nome inglese', nameIt: 'Nome italiano',
  species: 'Specie', formName: 'Forma', dexNumber: 'Numero Pokédex', gender: 'Genere', level: 'Livello',
  types: 'Tipi', size: 'Taglia', slotNumber: 'Slot', isReserve: 'In riserva', statusCondition: 'Condizione',
  happiness: 'Felicità', loyalty: 'Lealtà', hungerPercent: 'Fame (%)', happinessPercent: 'Felicità (%)',
  heldItemName: 'Strumento tenuto', heldItemId: 'ID strumento', heldInventoryId: 'ID inventario',
  modifiers: 'Modificatori', typeMatchups: 'Efficacia dei tipi', evolutionLine: 'Linea evolutiva',
  learnsetSummary: 'Apprendimento mosse', moves: 'Mosse', abilities: 'Abilità', category: 'Categoria',
  type: 'Tipo', description: 'Descrizione', effect: 'Effetto', effects: 'Effetti', notes: 'Note',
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
const numericKeys = new Set('baseHp str dex vit spe ins acc tou coo bea cut cle def spDef evasion clashP clashS strMax dexMax vitMax speMax insMax tough cool beauty cute clever slotNumber hpCurrent hpMax hpBase willCurrent willMax willBase pokedollars hungerPercent happinessPercent heldItemId heldInventoryId accuracyDice damageDice gen heightM weightKg scorta scortaIniziale healingUnits defaultMaxUses maxLimitPerTrainer dailyLimit sortOrder successes dexLevel pp priority value baseAttrVal speciesId'.split(' '));
const longFields = new Set('description effect effects notes masterNotes publicNotes contextNotes mechanicalEffects learnsetSummary evolutionLine radarNotes comments accessNote'.split(' '));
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

export function FieldGroup({ title, children }: { title: string; children: ReactNode }) {
  return <fieldset className="min-w-0 space-y-3 rounded-xl border border-slate-700 bg-slate-900/50 p-4">
    <legend className="px-2 text-sm font-semibold text-cyan-200">{title}</legend>
    {children}
  </fieldset>;
}

export function RecordFields({ data, onChange }: {
  data: Record<string, unknown>;
  onChange: (data: Record<string, unknown>) => void;
}) {
  return <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
    {Object.entries(data).map(([key, value]) => <ValueField key={key} name={key} value={value}
      onChange={(next) => onChange({ ...data, [key]: next })} />)}
  </div>;
}

function ValueField({ name, value, onChange }: { name: string; value: unknown; onChange: (value: unknown) => void }) {
  const label = labels[name] ?? name.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (first) => first.toUpperCase());
  if (Array.isArray(value)) {
    return <div className="min-w-0 sm:col-span-2 xl:col-span-3">
      <FieldGroup title={label}>
        {value.map((element, index) => <div key={index} className="flex items-start gap-2">
          <div className="min-w-0 flex-1"><ValueField name={`Voce ${index + 1}`} value={element} onChange={(next) => onChange(value.map((item, i) => i === index ? next : item))} /></div>
          <button type="button" aria-label={`Rimuovi ${label} ${index + 1}`} onClick={() => onChange(value.filter((_, i) => i !== index))} className="mt-5 rounded border border-rose-500/40 px-2 py-1 text-rose-200">×</button>
        </div>)}
        <button type="button" className="text-sm text-cyan-200" onClick={() => {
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
  return <label className="min-w-0 text-sm text-slate-200">{label}
    <input className={masterField} type={numeric ? 'number' : 'text'} step={numeric ? 'any' : undefined} value={display}
      onChange={(event) => onChange(numeric ? (event.target.value === '' ? null : event.target.valueAsNumber) : event.target.value)} />
  </label>;
}

function AddProperty({ label, onAdd }: { label: string; onAdd: (key: string) => void }) {
  const [key, setKey] = useState('');
  return <div className="flex items-center gap-2">
    <input className={masterField} placeholder="Nome campo aggiuntivo" aria-label={`Nuovo campo in ${label}`}
      value={key} onChange={(event) => setKey(event.target.value)} />
    <button type="button" className="text-sm text-cyan-200" disabled={!key.trim()} onClick={() => {
      onAdd(key.trim());
      setKey('');
    }}>Aggiungi</button>
  </div>;
}
