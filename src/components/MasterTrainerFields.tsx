// Shared trainer fields used by the legacy Master editor and scoped CAM workspace.
import type { TrainerStatus, TrainerSkillEntry } from '../types/pokelar';
import { FieldGroup, NumberStepper, PointBudget, RecordFields } from './MasterRecordFields';
import { canonicalSkill, trainerSkillEntries, trainerSkillGroups } from '../data/pokeroleSkills';

export const trainerDefaults: TrainerStatus = {
  name: '', trainerType: 'PG', rank: 'Starter', hpCurrent: 4, hpMax: 4, willCurrent: 4, willMax: 4,
  pokedollars: 0, stats: { strength: 1, dexterity: 1, vitality: 1, special: 1, insight: 1, accuracy: 1 },
  socialStats: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 }, skills: {},
};

export type TrainerCreationRules = {
  ranks: { name: string; attributes: number; social: number; skills: number; skillCap: number }[];
  trainerAttributeLimits?: TrainerStatus['trainerAttributeLimits'];
  trainerAgeBonuses: Record<string, { attributes: number; social: number }>;
};

const primary = ['strength','dexterity','vitality','insight'] as const;
const social = ['tough','cool','beauty','cute','clever'] as const;

function allocation(value: TrainerStatus, rules?: TrainerCreationRules | null) {
  const rank = rules?.ranks.find(row => row.name === value.rank);
  const age = typeof value.age === 'string' ? rules?.trainerAgeBonuses?.[value.age] : undefined;
  const skills = trainerSkillEntries(value);
  const used = (values: number[]) => values.reduce((n, v) => n + Math.max(0, v - 1), 0);
  const spent = {
    attributes: used(primary.map(k => value.stats[k] ?? 1)),
    social: used(social.map(k => value.socialStats[k] ?? 1)),
    skills: skills.reduce((n, entry) => n + Math.max(0, entry.value), 0),
  };
  const total = {
    attributes: (rank?.attributes ?? 0) + (age?.attributes ?? 0),
    social: (rank?.social ?? 0) + (age?.social ?? 0),
    skills: rank?.skills ?? 0,
  };
  const limits = rank ? (value.trainerAttributeLimits ?? rules?.trainerAttributeLimits)?.[rank.name] : undefined;
  const overLimit = primary.filter(key => limits?.[key] != null && value.stats[key] > limits[key]);
  return {rank, age, skills, spent, total, limits, overLimit};
}

export function checkNpcAllocation(value: TrainerStatus, rules?: TrainerCreationRules | null, original?: TrainerStatus) {
  if (value.trainerType !== 'PNG') return;
  const {rank, skills, spent, total, overLimit} = allocation(value, rules);
  // Existing exceptions must not prevent unrelated edits (e.g. notes or inventory).
  const sameRank = original?.trainerType === 'PNG' && original.rank === value.rank;
  const sameStats = sameRank && original.age === value.age
    && primary.every(k => value.stats[k] === (original.baseStats ?? original.stats)[k])
    && social.every(k => value.socialStats[k] === (original.baseSocialStats ?? original.socialStats)[k]);
  const sameSkills = sameRank && JSON.stringify(original.skillList) === JSON.stringify(value.skillList);
  if (sameStats && sameSkills) return;
  if (!rules) throw new Error('Regole non disponibili. Riapri la scheda prima di salvare.');
  if (!rank) throw new Error('Seleziona il rango in Generali.');
  if (!sameStats && (overLimit.length || spent.attributes > total.attributes || spent.social > total.social))
    throw new Error('Controlla i punti in Attributi per l’età e il rango selezionati.');
  if (!sameSkills && (spent.skills > total.skills || skills.some(s => s.value > rank.skillCap)))
    throw new Error('Controlla i punti in Skill e il massimo per singola skill al rango selezionato.');
}

export function TrainerFields({ value, onChange, tab, creating, rules, hideMedia=false }: {
  value: TrainerStatus; onChange: (value: TrainerStatus) => void; tab: string;
  creating: boolean; rules?: TrainerCreationRules | null; hideMedia?: boolean;
}) {
  const write = (patch: Record<string, unknown>) => onChange({ ...value, ...patch });
  const npc = value.trainerType === 'PNG';
  const {rank, age, skills, spent, total, limits, overLimit} = allocation(value, rules);
  const counter = (bucket: keyof typeof spent) => {
    if (!creating && !npc) return null;
    if (!rank) return <p role="status" className="text-sm text-slate-400">
      {rules === null ? 'Regole di creazione non disponibili.' : rules ? 'Seleziona il rango in Generali.' : 'Caricamento dei punti disponibili…'}
    </p>;
    return <>
      <PointBudget spent={spent[bucket]} total={total[bucket]} />
      {npc && bucket !== 'skills' && <p className="text-xs text-slate-400">
        {rank.name} · {rank[bucket]} punti · {age ? `${value.age} +${age[bucket]}` : 'Seleziona l’età in Generali per il bonus'}
      </p>}
    </>;
  };
  const bounds = (bucket: 'attributes' | 'social', keys: readonly string[], values: Record<string,number>) => {
    if (!npc || !rank) return undefined;
    const remaining = Math.max(0, total[bucket] - spent[bucket]);
    return Object.fromEntries(keys.map(key => {
      const available = Math.max(1, values[key] ?? 1) + remaining;
      return [key, {min: 1, max: Math.min(limits?.[key] ?? available, available)}];
    }));
  };
  if (tab === 'Generali') return <div className="space-y-3">
    <FieldGroup title="Identità">
      <RecordFields data={{ name: value.name, trnrCode: value.trnrCode ?? '', trainerType: value.trainerType ?? 'PG',
        age: value.age ?? null, rank: value.rank ?? null, nature: value.nature ?? null, concept: value.concept ?? '',
        ...(!hideMedia?{imageUrl: value.imageUrl ?? '', screensaverUrl: value.screensaverUrl ?? ''}:{}) }} onChange={write} />
    </FieldGroup>
    <FieldGroup title="Salute e denaro">
      <RecordFields data={{ hpCurrent: value.hpCurrent, hpMax: value.hpMax, willCurrent: value.willCurrent,
        willMax: value.willMax, pokedollars: value.pokedollars ?? 0, publicNotes: value.publicNotes ?? '', masterNotes: value.masterNotes ?? '' }} onChange={write} />
    </FieldGroup>
  </div>;
  if (tab === 'Attributi') {
    const { special, ...visible } = { ...trainerDefaults.stats, ...value.stats };
    const socialStats = { ...trainerDefaults.socialStats, ...value.socialStats };
    return <div className="grid gap-3 xl:grid-cols-2">
      <FieldGroup title="Attributi">
        {counter('attributes')}
        {npc && limits && <p className={overLimit.length ? 'text-xs text-rose-300' : 'text-xs text-slate-400'}>
          {overLimit.length > 0 && 'Limite superato · '}Massimi · FOR {limits.strength} · DES {limits.dexterity} · VIT {limits.vitality} · INT {limits.insight}
        </p>}
        <RecordFields bounds={bounds('attributes', primary, visible)} data={special > 1 ? { ...visible, special } : visible} onChange={(stats) => write({ stats: { special, ...stats } })} />
      </FieldGroup>
      <FieldGroup title="Statistiche sociali">
        {counter('social')}
        <RecordFields bounds={bounds('social', social, socialStats)} data={socialStats} onChange={(socialStats) => write({ socialStats })} />
      </FieldGroup>
    </div>;
  }
  return <FieldGroup title="Skill allenatore">
    {counter('skills')}
    {(creating || npc) && rank && <p className="text-xs text-slate-400">Massimo {rank.skillCap} {rank.skillCap === 1 ? 'punto' : 'punti'} per skill al rango {rank.name}.</p>}
    {npc && rank && skills.some(s => s.value > rank.skillCap) && <p role="alert" className="text-xs text-rose-300">
      Oltre il massimo · {skills.filter(s => s.value > rank.skillCap).map(s => s.name).join(', ')}
    </p>}
    {trainerSkillGroups.map((group) => <div key={group.category}>
      <h4 className="text-sm font-medium text-slate-300">{group.label}</h4>
      <div className="mt-1 grid grid-cols-2 gap-2 xl:grid-cols-4">
        {skills.filter((entry) => entry.category === group.category).map((entry) =>
          <NumberStepper key={entry.key} label={entry.name} value={entry.value} min={0}
            max={npc && rank ? Math.min(rank.skillCap, entry.value + Math.max(0, total.skills - spent.skills)) : undefined}
            onChange={(amount) => updateSkill({ ...entry, value: npc ? Math.trunc(amount ?? 0) : amount ?? 0 })} />)}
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

