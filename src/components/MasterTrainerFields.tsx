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
    const over = bucket === 'attributes' ? overLimit.map(k => ({strength:'Forza',dexterity:'Destrezza',vitality:'Vitalità',insight:'Intuito'})[k])
      : bucket === 'skills' ? skills.filter(s => s.value > rank.skillCap).map(s => s.name) : [];
    return <>
      <PointBudget spent={spent[bucket]} total={total[bucket]} allowExcess={npc} over={npc ? over : undefined} />
      {npc && bucket !== 'skills' && <p className="text-xs text-slate-400">
        {rank.name} · {rank[bucket]} punti · {age ? `${value.age} +${age[bucket]}` : 'Seleziona l’età in Generali per il bonus'}
      </p>}
    </>;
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
        {npc && limits && <p className="text-xs text-slate-400">
          Massimi · FOR {limits.strength} · DES {limits.dexterity} · VIT {limits.vitality} · INT {limits.insight}
        </p>}
        <RecordFields minimumKeys={npc ? primary : undefined} data={special > 1 ? { ...visible, special } : visible} onChange={(stats) => write({ stats: { special, ...stats } })} />
      </FieldGroup>
      <FieldGroup title="Statistiche sociali">
        {counter('social')}
        <RecordFields minimumKeys={npc ? social : undefined} data={socialStats} onChange={(socialStats) => write({ socialStats })} />
      </FieldGroup>
    </div>;
  }
  return <FieldGroup title="Skill allenatore">
    {counter('skills')}
    {(creating || npc) && rank && <p className="text-xs text-slate-400">Massimo {rank.skillCap} {rank.skillCap === 1 ? 'punto' : 'punti'} per skill al rango {rank.name}.</p>}
    {trainerSkillGroups.map((group) => <div key={group.category}>
      <h4 className="text-sm font-medium text-slate-300">{group.label}</h4>
      <div className="mt-1 grid grid-cols-2 gap-2 xl:grid-cols-4">
        {skills.filter((entry) => entry.category === group.category).map((entry) =>
          <NumberStepper key={entry.key} label={entry.name} value={entry.value} min={0}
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

