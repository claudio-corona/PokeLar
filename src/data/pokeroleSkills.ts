type SkillEntry = { key: string; name: string; category: string; baseAttrName: string; baseAttrVal: number; value: number };
export type TrainerSkillProfile = {
  stats?: Partial<Record<'strength'|'dexterity'|'vitality'|'special'|'insight'|'accuracy', number>>;
  socialStats?: Partial<Record<'tough'|'cool'|'beauty'|'cute'|'clever', number>>;
  skillList?: SkillEntry[];
  skills?: Record<string, unknown>;
};

export const pokeroleKey = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]/g, '');

const skills = {
  brawl: ['Rissa', 'STR', 'lotta', 'mischia'],
  evasion: ['Schivata', 'DEX', 'evasione'],
  throw: ['Lancio', 'DEX', 'lanciare'],
  weapon: ['Armi', 'STR', 'arma'],
  channel: ['Canalizzazione', 'SPE', 'canalizzare'],
  clash: ['Contrasto', 'STR', 'parata', 'scontro'],
  alert: ['Allerta', 'INS', 'vigilanza'],
  athletic: ['Atletica', 'STR/DEX', 'athletics'],
  nature: ['Natura', 'INS'],
  stealth: ['Furtività', 'DEX'],
  empathy: ['Empatia', 'INS'],
  charm: ['Fascino', 'CUT', 'allure'],
  etiquette: ['Etichetta', 'INS', 'galateo'],
  intimidate: ['Intimidire', 'STR/TOU', 'intimidazione'],
  perform: ['Esibizione', 'BEA', 'esibirsi', 'intrattenere'],
  crafts: ['Artigianato', 'INS', 'craft', 'meccanica & craft'],
  lore: ['Conoscenza Pokémon', 'INS', 'conoscenza'],
  medicine: ['Medicina', 'INS'],
  science: ['Scienza', 'INS'],
  cooking: ['Cucina', 'INS'],
} as const;

export type SkillKey = keyof typeof skills;
const keys = Object.keys(skills) as SkillKey[];
const aliases = new Map(keys.flatMap((key) => [key, skills[key][0], ...skills[key].slice(2)].map((name) => [pokeroleKey(name), key] as const)));

export const canonicalSkill = (key: string) => aliases.get(pokeroleKey(key)) ?? aliases.get(pokeroleKey(key.replace(/\s*\([^)]*\)\s*$/, '')));
export const skillLabel = (key: SkillKey) => skills[key][0];
export const skillBaseAttributes = (key: SkillKey) => skills[key][1];

export const trainerSkillGroups: { category: string; label: string; keys: SkillKey[] }[] = [
  { category: 'FIGHT', label: 'Lotta', keys: ['brawl', 'evasion', 'throw', 'weapon'] },
  { category: 'SURVIVE', label: 'Sopravvivenza', keys: ['alert', 'athletic', 'nature', 'stealth'] },
  { category: 'SOCIAL', label: 'Sociali', keys: ['empathy', 'etiquette', 'intimidate', 'perform'] },
  { category: 'KNOW', label: 'Conoscenze', keys: ['crafts', 'lore', 'medicine', 'science'] },
  { category: 'EXTRA', label: 'Extra', keys: ['cooking'] },
];

export const pokemonSkillGroups: typeof trainerSkillGroups = [
  { ...trainerSkillGroups[0], keys: ['brawl', 'channel', 'clash', 'evasion'] },
  trainerSkillGroups[1],
  { ...trainerSkillGroups[2], keys: ['charm', 'etiquette', 'intimidate', 'perform'] },
];

export function skillValue(values: Record<string, unknown>, key: SkillKey): number {
  const value = values[key] ?? Object.entries(values).find(([alias]) => canonicalSkill(alias) === key)?.[1];
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  return typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : 0;
}

export function trainerSkillEntries(trainer?: TrainerSkillProfile | null): SkillEntry[] {
  const stats = trainer?.stats;
  const social = trainer?.socialStats;
  const attributes: Record<string, [string, number]> = {
    STR: ['Forza', stats?.strength ?? 0], DEX: ['Destrezza', stats?.dexterity ?? 0],
    VIT: ['Vitalità', stats?.vitality ?? 0], SPE: ['Speciale', stats?.special ?? 0],
    INS: ['Intuito', stats?.insight ?? 0], ACC: ['Precisione', stats?.accuracy ?? 0],
    TOU: ['Grinta', social?.tough ?? 0], COO: ['Classe', social?.cool ?? 0],
    BEA: ['Bellezza', social?.beauty ?? 0], CUT: ['Grazia', social?.cute ?? 0],
    CLE: ['Acume', social?.clever ?? 0],
  };
  const attributeAliases: Record<string, string> = { strength: 'STR', dexterity: 'DEX', vitality: 'VIT', special: 'SPE', insight: 'INS', accuracy: 'ACC', tough: 'TOU', cool: 'COO', beauty: 'BEA', cute: 'CUT', clever: 'CLE' };
  for (const [code, [label]] of Object.entries(attributes)) attributeAliases[pokeroleKey(label)] = code;

  return trainerSkillGroups.flatMap((group) => group.keys.map((key) => {
    const entries = trainer?.skillList ?? [];
    const stored = entries.find((entry) => entry.key === key) ??
      entries.find((entry) => canonicalSkill(entry.key) === key || canonicalSkill(entry.name) === key);
    const fromHint = (hint: string) => hint.split(/\s*(?:\/|\bo\b|\bor\b)\s*/i)
      .map((token) => attributes[token.toUpperCase()] ?? attributes[attributeAliases[pokeroleKey(token)]])
      .filter(Boolean).sort((a, b) => b[1] - a[1])[0];
    const [baseAttrName, baseAttrVal] = key === 'etiquette' ? attributes.CUT : fromHint(stored?.baseAttrName ?? '') ?? fromHint(skills[key][1]);
    return { key, name: skillLabel(key), category: group.category, baseAttrName, baseAttrVal,
      value: stored?.value ?? skillValue(trainer?.skills ?? {}, key) };
  }));
}
