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
  trainerAgeBonuses: Record<string, { attributes: number; social: number }>;
};

export function TrainerFields({ value, onChange, tab, creating, rules, hideMedia=false }: {
  value: TrainerStatus; onChange: (value: TrainerStatus) => void; tab: string;
  creating: boolean; rules?: TrainerCreationRules | null; hideMedia?: boolean;
}) {
  const write = (patch: Record<string, unknown>) => onChange({ ...value, ...patch });
  const skills = trainerSkillEntries(value);
  const rank = rules?.ranks.find((row) => row.name === value.rank);
  const ageBonus = typeof value.age === 'string' ? rules?.trainerAgeBonuses?.[value.age] : undefined;
  const counter = (bucket: 'attributes' | 'social' | 'skills', spent: number) => {
    if (!creating) return null;
    if (!rank) return <p role="status" className="text-sm text-slate-400">
      {rules === null ? 'Regole di creazione non disponibili.' : rules ? 'Seleziona il rango in Generali.' : 'Caricamento dei punti disponibili…'}
    </p>;
    const bonus = bucket === 'skills' ? 0 : ageBonus?.[bucket] ?? 0;
    return <PointBudget spent={spent} total={rank[bucket] + bonus} />;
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
    const spent = (values: unknown[]) => values.reduce<number>((total, current) => {
      const value = Number(current);
      return Number.isFinite(value) ? total + Math.max(0, value - 1) : total;
    }, 0);
    return <div className="grid gap-3 xl:grid-cols-2">
      <FieldGroup title="Attributi">
        {counter('attributes', spent([visible.strength, visible.dexterity, visible.vitality, visible.insight]))}
        <RecordFields data={special > 1 ? { ...visible, special } : visible} onChange={(stats) => write({ stats: { special, ...stats } })} />
      </FieldGroup>
      <FieldGroup title="Statistiche sociali">
        {counter('social', spent(Object.values(socialStats)))}
        <RecordFields data={socialStats} onChange={(socialStats) => write({ socialStats })} />
      </FieldGroup>
    </div>;
  }
  return <FieldGroup title="Skill allenatore">
    {counter('skills', skills.reduce((total, entry) => total + Math.max(0, entry.value), 0))}
    {creating && rank && <p className="text-xs text-slate-400">Massimo {rank.skillCap} {rank.skillCap === 1 ? 'punto' : 'punti'} per skill al rango {rank.name}.</p>}
    {trainerSkillGroups.map((group) => <div key={group.category}>
      <h4 className="text-sm font-medium text-slate-300">{group.label}</h4>
      <div className="mt-1 grid grid-cols-2 gap-2 xl:grid-cols-4">
        {skills.filter((entry) => entry.category === group.category).map((entry) =>
          <NumberStepper key={entry.key} label={entry.name} value={entry.value} min={0}
            onChange={(amount) => updateSkill({ ...entry, value: amount ?? 0 })} />)}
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

