import { getAccessToken } from './googleAuth';
import { ALL_1025_POKEMON } from '../data/all1025Pokemon';
import { getPokeApiItemSpriteUrl, normalizeItemKey, resolveMergedItemImageUrl } from './pokeApiItemService';
import { findPokeroleItemReference, isPlaceholderDescription, getItemLookupKeys, areSameItemNames } from '../data/pokeroleItemsDatabase';

export interface DriveSpreadsheetFile {
  id: string;
  name: string;
  modifiedTime?: string;
}

export interface PokemonMove {
  name: string;
  type: string;
  category: string;
  accuracyFormula?: string;
  accuracyDice?: number;
  damageFormula?: string;
  damageDice?: number;
  effects?: string;
  isLearned?: boolean;
  isPrepared?: boolean;
}

export interface PokemonAbility {
  name: string;
  description: string;
  isActive?: boolean;
}

export interface PokemonStats {
  str: number;
  dex: number;
  vit: number;
  spe: number;
  ins: number;
  acc: number;
  tou?: number;
  coo?: number;
  bea?: number;
  cut?: number;
  cle?: number;
  def?: number;
  spDef?: number;
  evasion?: number;
  initiative?: string;
  clashP?: number;
  clashS?: number;
}

export interface PokemonSkills {
  brawl?: number;
  channel?: number;
  clash?: number;
  evasion?: number;
  alert?: number;
  athletic?: number;
  nature?: number;
  stealth?: number;
  charm?: number;
  etiquette?: number;
  intimidate?: number;
  perform?: number;
}

export interface PokemonMember {
  id: string;
  name: string;
  nickname?: string;
  species?: string;
  dexNumber?: string;
  rank?: string;
  level?: number | string;
  nature?: string;
  types: string;
  size?: string;
  hpCurrent: number;
  hpMax: number;
  hpBase?: number;
  hpPercent: number;
  hpCurrentCell?: string;
  willCurrent?: number;
  willMax?: number;
  willBase?: number;
  willCurrentCell?: string;
  pkmnSheetTitle?: string;
  slotNumber?: number;
  blockRange?: string;
  statusCondition: string;
  happiness?: string;
  loyalty?: string;
  hungerPercent?: number;
  happinessPercent?: number;
  stats?: PokemonStats;
  skills?: PokemonSkills;
  moves?: PokemonMove[];
  abilities?: PokemonAbility[];
  typeMatchups?: {
    veryWeak?: string[];
    weak?: string[];
    resist?: string[];
    veryResisted?: string[];
    immune?: string[];
  };
  notes?: string;
  evolutionLine?: string;
  learnsetSummary?: string;
  rawRowData?: Record<string, string>;
}

export interface PokedexEntry {
  dexNumber: string;
  name: string;
  types: string;
  seen: boolean;
  caught: boolean;
  gen?: number;
  category?: string;
  notes?: string;
}

export interface PokelarSheetConfig {
  installableModuleIds: string[]; // e.g. ['DEX', 'MED', 'RADAR']
  moduleLevels: Record<string, number>; // e.g. { 'DEX': 1, 'MED': 2 }
  dexLevel: number; // e.g. 1
  rawRowsCount?: number;
  installedSlots?: [string, string, string]; // [slot1, slot2, slot3]
  hasBlackModule?: boolean; // Secret "Modulo Nero" flag (enables "Modulo Rocket", hidden from catalog)
  blackModuleLevel?: number;
}

export interface SheetItemCatalogEntry {
  name: string;
  description: string;
  effect?: string; // Effetto e meccaniche GDR estratte dal foglio Item
  category?: string;
  imageUrl?: string;
  cost?: string;
}

export interface CellDiagnosticEntry {
  cell: string;
  rawValues?: any[][];
  interpretedValue: any;
  status: 'ok' | 'empty' | 'error';
}

export interface TrainerSkillEntry {
  name: string;
  key: string;
  value: number;
  category: 'FIGHT' | 'SURVIVE' | 'SOCIAL' | 'KNOW' | 'EXTRA' | string;
  baseAttrName: string;
  baseAttrVal: number;
  rowInSheet?: number;
}

export interface TrainerStatus {
  name: string;
  age?: string | number;
  rank?: string;
  nature?: string;
  concept?: string;
  imageUrl?: string;
  hpCurrent: number;
  hpMax: number;
  hpCell?: string;
  willCurrent: number;
  willMax: number;
  willCell?: string;
  stats: {
    strength: number;
    dexterity: number;
    vitality: number;
    special: number;
    insight: number;
    accuracy?: number;
  };
  socialStats: {
    tough: number;
    cool: number;
    beauty: number;
    cute: number;
    clever: number;
  };
  skills: {
    brawl: number;
    channel: number;
    clash: number;
    evasion: number;
    alert: number;
    athletic: number;
    nature: number;
    stealth: number;
    charm: number;
    etiquette: number;
    intimidate: number;
    perform: number;
    [key: string]: number;
  };
  skillList?: TrainerSkillEntry[];
  rawSheetFound?: boolean;
  diagnostics?: Record<string, CellDiagnosticEntry>;
  sheetTitleUsed?: string;
  fetchError?: string;
}

export interface PotionUnit {
  unitIndex: number; // 1, 2, ...
  maxUses: number;   // 2 per Pozione, 4 per Super Pozione, 14 per Iper Pozione
  usedCount: number; // numero di spunte utilizzate per questa singola pozione
}

export interface BorsaItem {
  id: string;
  name: string;
  quantity: number | string;
  section: 'BORSA' | 'HEALING' | 'TASCA';
  category: string;
  description: string;
  slotIndex: number;
  cellLocation: string;
  rawText?: string;
  maxUses?: number; // Pozione: 2, Super Pozione: 4, Iper Pozione: 14
  usedCount?: number; // Spunte segnate come utilizzate
  units?: PotionUnit[]; // Dosi e spunte per ogni singola pozione / flacone
  qtyCell?: string; // Es. "BB4" o "AZ4" o "BB16"
  nameCell?: string; // Es. "AY4"
  rowNumber?: number; // Es. 4
  isInlineQty?: boolean; // Se la quantità è nel nome (es. "Poké Ball x1" in cella AY4)
  imageUrl?: string; // Sprite ufficiale PokeAPI o URL da foglio Item
  spriteUrl?: string;
  isFromItemSheet?: boolean; // Se la descrizione e dettagli provengono dal foglio Google "Item"
}

const RAW_DEFAULT_BORSA_ITEMS: BorsaItem[] = [
  // 1. OGGETTI TENUTI DAL GIOCATORE (Foglio TRNR celle AY4:BO12)
  {
    id: 'trnr-held-1',
    name: 'Poké Ball',
    quantity: 5,
    section: 'BORSA',
    category: 'Poké Ball',
    description: 'Dispositivo a capsula Silph Co. per la cattura e custodia dei Pokémon selvatici.',
    slotIndex: 1,
    cellLocation: 'AY4:BO4',
    qtyCell: 'BB4',
    nameCell: 'AY4',
    rowNumber: 4,
    rawText: 'Poké Ball | x5'
  },
  {
    id: 'trnr-held-2',
    name: 'Bacca Arancia',
    quantity: 3,
    section: 'BORSA',
    category: 'Bacche',
    description: 'Bacca nutriente che ripristina 10 PS a un Pokémon quando la salute è bassa.',
    slotIndex: 2,
    cellLocation: 'AY5:BO5',
    qtyCell: 'BB5',
    nameCell: 'AY5',
    rowNumber: 5,
    rawText: 'Bacca Arancia | x3'
  },
  {
    id: 'trnr-held-3',
    name: 'Antidoto',
    quantity: 2,
    section: 'BORSA',
    category: 'Medicinale',
    description: 'Fiala spray ad azione rapida che neutralizza lo status di Avvelenamento.',
    slotIndex: 3,
    cellLocation: 'AY6:BO6',
    qtyCell: 'BB6',
    nameCell: 'AY6',
    rowNumber: 6,
    rawText: 'Antidoto | x2'
  },
  {
    id: 'trnr-held-4',
    name: 'Corda di Fuga',
    quantity: 1,
    section: 'BORSA',
    category: 'Esplorazione',
    description: 'Fune elastica ad alta resistenza per evacuare all’istante dungeon o caverne.',
    slotIndex: 4,
    cellLocation: 'AY7:BO7',
    qtyCell: 'BB7',
    nameCell: 'AY7',
    rowNumber: 7,
    rawText: 'Corda di Fuga | x1'
  },
  {
    id: 'trnr-held-5',
    name: 'Revitalizzante',
    quantity: 1,
    section: 'BORSA',
    category: 'Medicinale',
    description: 'Rianima un Pokémon esausto ripristinando metà dei suoi PS massimi.',
    slotIndex: 5,
    cellLocation: 'AY8:BO8',
    qtyCell: 'BB8',
    nameCell: 'AY8',
    rowNumber: 8,
    rawText: 'Revitalizzante | x1'
  },

  // 2. SEZIONE HEALING (Foglio TRNR celle AX16:BF26)
  // - BB16:BC17: quantità pozioni a disposizione (es. 2 pozioni)
  // - BD16:BE16: 2 spunte per singola pozione
  {
    id: 'trnr-heal-pozione',
    name: 'Pozione',
    quantity: 2,
    section: 'HEALING',
    category: 'Healing',
    description: 'Spray medicinale Silph standard. 2 utilizzi per singola pozione.',
    slotIndex: 1,
    cellLocation: 'BB16:BE16',
    qtyCell: 'BB16',
    rowNumber: 16,
    maxUses: 2,
    usedCount: 1,
    units: [
      { unitIndex: 1, maxUses: 2, usedCount: 1 },
      { unitIndex: 2, maxUses: 2, usedCount: 0 }
    ],
    rawText: 'Pozione | x2 (BB16:BC17) | Spunte: BD16:BE16'
  },
  // - BB19:BC20: quantità superpozioni (es. 1 superpozione)
  // - BD19:BE20: 4 spunte per singola superpozione
  {
    id: 'trnr-heal-superpozione',
    name: 'Super Pozione',
    quantity: 1,
    section: 'HEALING',
    category: 'Healing',
    description: 'Formula medica concentrata Silph ad alta efficacia. 4 utilizzi per flacone.',
    slotIndex: 2,
    cellLocation: 'BB19:BE20',
    qtyCell: 'BB19',
    rowNumber: 19,
    maxUses: 4,
    usedCount: 1,
    units: [
      { unitIndex: 1, maxUses: 4, usedCount: 1 }
    ],
    rawText: 'Super Pozione | x1 (BB19:BC20) | Spunte: BD19:BE20'
  },
  // - BB22:BC23: quantità iperpozioni (es. 1 iperpozione)
  // - BD22:BF26: 14 spunte per singola iperpozione
  {
    id: 'trnr-heal-iperpozione',
    name: 'Iper Pozione',
    quantity: 1,
    section: 'HEALING',
    category: 'Healing',
    description: 'Soluzione medica Silph ad alto dosaggio ospedaliero. 14 utilizzi per flacone.',
    slotIndex: 3,
    cellLocation: 'BB22:BF26',
    qtyCell: 'BB22',
    rowNumber: 22,
    maxUses: 14,
    usedCount: 2,
    units: [
      { unitIndex: 1, maxUses: 14, usedCount: 2 }
    ],
    rawText: 'Iper Pozione | x1 (BB22:BC23) | Spunte: BD22:BF26'
  },

  // 3. SEZIONE TASCA (Foglio TRNR celle BI16:BO26)
  {
    id: 'trnr-tasca-1',
    name: 'Repellente',
    quantity: 2,
    section: 'TASCA',
    category: 'Tasca',
    description: 'Aerosol protettivo Silph per allontanare Pokémon selvatici deboli.',
    slotIndex: 1,
    cellLocation: 'BI16:BO16',
    qtyCell: 'BN16',
    nameCell: 'BI16',
    rowNumber: 16,
    imageUrl: getPokeApiItemSpriteUrl('Repellente') || undefined,
    rawText: 'Repellente | x2'
  },
  {
    id: 'trnr-tasca-2',
    name: 'Mappa Città',
    quantity: 1,
    section: 'TASCA',
    category: 'Tasca',
    description: 'Mappa topografica Silph regionale pieghevole con percorsi e città.',
    slotIndex: 2,
    cellLocation: 'BI17:BO17',
    qtyCell: 'BN17',
    nameCell: 'BI17',
    rowNumber: 17,
    imageUrl: getPokeApiItemSpriteUrl('Mappa Città') || undefined,
    rawText: 'Mappa Città | x1'
  },
  {
    id: 'trnr-tasca-3',
    name: 'Kit da Campeggio',
    quantity: 1,
    section: 'TASCA',
    category: 'Tasca',
    description: 'Equipaggiamento compatto da campo, fornellino e coperta isotermica Silph.',
    slotIndex: 3,
    cellLocation: 'BI18:BO18',
    qtyCell: 'BN18',
    nameCell: 'BI18',
    rowNumber: 18,
    imageUrl: getPokeApiItemSpriteUrl('Kit da Campeggio') || undefined,
    rawText: 'Kit da Campeggio | x1'
  }
];

export const DEFAULT_BORSA_ITEMS: BorsaItem[] = RAW_DEFAULT_BORSA_ITEMS.map((it) => ({
  ...it,
  imageUrl: it.imageUrl || getPokeApiItemSpriteUrl(it.name) || undefined
}));

export interface DriveFetchResult {
  spreadsheetName: string;
  sheetName: string;
  members: PokemonMember[];
  headers?: string[];
  rawRowsCount: number;
  lastUpdated: string;
  pokedexEntries?: PokedexEntry[];
  pokelarConfig?: PokelarSheetConfig;
  borsaItems?: BorsaItem[];
  isBorsaFromSheet?: boolean;
  itemCatalog?: SheetItemCatalogEntry[];
  itemSheetFound?: boolean;
  trainerStatus?: TrainerStatus;
}

/**
 * Returns a high-res PokeAPI sprite URL for a Pokémon name or dex number (#025)
 */
export function getPokemonSpriteUrl(queryOrId: string | number): string {
  let id = typeof queryOrId === 'number' ? queryOrId : 0;
  if (!id) {
    const raw = String(queryOrId || '').trim();
    const numMatch = raw.match(/\d+/);
    if (numMatch) {
      id = parseInt(numMatch[0], 10);
    } else {
      const found = ALL_1025_POKEMON.find(
        (p) => p.name.toLowerCase() === raw.toLowerCase()
      );
      if (found) id = found.id;
    }
  }
  if (id > 0 && id <= 1025) {
    return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${id}.png`;
  }
  return '';
}

const DEMO_SEEN_IDS = new Set([1, 4, 7, 16, 19, 25, 92, 93, 94, 123, 131, 133, 143, 212, 240, 448, 467]);
const DEMO_CAUGHT_IDS = new Set([16, 19, 25, 92, 123, 133, 240, 448]);

export const DEFAULT_POKEDEX_ENTRIES: PokedexEntry[] = ALL_1025_POKEMON.map((p) => ({
  dexNumber: p.dexNumber,
  name: p.name,
  types: 'Standard',
  seen: DEMO_SEEN_IDS.has(p.id),
  caught: DEMO_CAUGHT_IDS.has(p.id),
  gen: p.gen
}));

/**
 * Default RPG Squad matching the exact Pokémon team from user's "Mogio Giogio" PKMN sheet
 */
export const DEFAULT_RPG_SQUAD: PokemonMember[] = [
  {
    id: 'pkmn_scittino_scyther',
    name: 'Scittino',
    nickname: 'Scittino',
    species: '#123 Scyther',
    dexNumber: '#123',
    rank: 'Rookie',
    nature: 'Naughty',
    types: 'Bug / Flying',
    size: '5 ft. · 123 lb.',
    hpBase: 5,
    hpMax: 8,
    hpCurrent: 8,
    hpPercent: 100,
    willBase: 3,
    willMax: 5,
    willCurrent: 5,
    statusCondition: 'Healthy',
    happiness: '2/5',
    loyalty: '2/5',
    hungerPercent: 88,
    happinessPercent: 92,
    stats: {
      str: 3,
      dex: 4,
      vit: 3,
      spe: 2,
      ins: 2,
      acc: 0,
      tou: 2,
      coo: 1,
      bea: 2,
      cut: 1,
      cle: 1,
      def: 3,
      spDef: 2,
      evasion: 4,
      initiative: '1d6 + 5',
      clashP: 3,
      clashS: 2
    },
    skills: {
      brawl: 2,
      channel: 2,
      clash: 0,
      evasion: 0,
      alert: 1,
      athletic: 2,
      nature: 0,
      stealth: 2,
      charm: 0,
      etiquette: 0,
      intimidate: 1,
      perform: 0
    },
    moves: [
      {
        name: 'Quick Attack (Dexterity)',
        type: 'Normal',
        category: 'Physical',
        accuracyFormula: 'DEX + Brawl',
        accuracyDice: 6,
        damageFormula: '2 + DEX (+1 Tech)',
        damageDice: 7,
        effects: 'Single Target. Reaction 1. Out of battle, double the Pokémon\'s movement speed.',
        isLearned: true,
        isPrepared: true
      },
      {
        name: 'Focus Energy',
        type: 'Normal',
        category: 'Support',
        accuracyFormula: 'INS + Channel',
        accuracyDice: 4,
        effects: 'Target Self. All of the User\'s Physical & Special Moves now have "High Critical". Whole Scene Duration.',
        isLearned: true,
        isPrepared: true
      },
      {
        name: 'Vacuum Wave',
        type: 'Fighting',
        category: 'Special',
        accuracyFormula: 'INS + Channel',
        accuracyDice: 4,
        damageFormula: '2 + SPE',
        damageDice: 4,
        effects: 'Single Target. Reaction 1.',
        isLearned: true,
        isPrepared: true
      },
      {
        name: 'Leer',
        type: 'Normal',
        category: 'Support',
        accuracyFormula: 'TOU + Intimidate',
        accuracyDice: 3,
        effects: 'Target All Foes in Range. Reduce by 1 the Defense of those affected.',
        isLearned: true,
        isPrepared: true
      }
    ],
    abilities: [
      {
        name: 'Swarm',
        description: 'Pain Penalization won\'t reduce successes from Accuracy or Damage rolls of Bug-Type Moves used by this Pokémon. Bug-Type Moves get 2 Extra dice to their Damage Pool when this Pokémon is at half HP or less.',
        isActive: false
      },
      {
        name: 'Technician',
        description: 'Add 1 Extra die to the Damage pool of all Physical or Special Moves with Power 1 or 2 this Pokémon performs.',
        isActive: true
      }
    ],
    typeMatchups: {
      veryWeak: ['ROCK (4x)'],
      weak: ['ELECTRIC', 'FIRE', 'FLYING', 'ICE'],
      resist: ['BUG'],
      veryResisted: ['FIGHTING', 'GRASS'],
      immune: ['GROUND']
    },
    evolutionLine: 'To: Scizor, Special: Trade while holding a Metal Coat · To: Kleavor, Item: Black Augurite',
    notes: 'Pokeball standard. Affiatamento iniziale con il PokéLar Silph.'
  },
  {
    id: 'pkmn_per_mogio_magby',
    name: 'Per Mogio #1',
    nickname: 'Per Mogio #1',
    species: '#240 Magby',
    dexNumber: '#240',
    rank: 'Rookie',
    nature: 'Docile',
    types: 'Fire',
    size: '2.3 ft. · 47 lb.',
    hpBase: 3,
    hpMax: 6,
    hpCurrent: 6,
    hpPercent: 100,
    willBase: 3,
    willMax: 6,
    willCurrent: 6,
    statusCondition: 'Healthy',
    happiness: '2/5',
    loyalty: '2/5',
    hungerPercent: 90,
    happinessPercent: 88,
    stats: {
      str: 2,
      dex: 2,
      vit: 1,
      spe: 3,
      ins: 3,
      acc: 0,
      tou: 1,
      coo: 2,
      bea: 1,
      cut: 2,
      cle: 1,
      def: 1,
      spDef: 3,
      evasion: 2,
      initiative: '1d6 + 3',
      clashP: 3,
      clashS: 4
    },
    skills: {
      brawl: 1,
      channel: 2,
      clash: 1,
      evasion: 0,
      alert: 1,
      athletic: 0,
      nature: 2,
      stealth: 2,
      charm: 0,
      etiquette: 0,
      intimidate: 0,
      perform: 1
    },
    moves: [
      {
        name: 'Smog',
        type: 'Poison',
        category: 'Special',
        accuracyFormula: 'SPE + Channel',
        accuracyDice: 5,
        damageFormula: '1 + SPE',
        damageDice: 4,
        effects: 'Single Target. Low Accuracy 2. Roll 4 Chance Dice to Poison the Target.',
        isLearned: true,
        isPrepared: true
      },
      {
        name: 'Leer',
        type: 'Normal',
        category: 'Support',
        accuracyFormula: 'TOU + Intimidate',
        accuracyDice: 1,
        effects: 'Target All Foes in Range. Reduce by 1 the Defense of those affected.',
        isLearned: true,
        isPrepared: true
      },
      {
        name: 'Ember',
        type: 'Fire',
        category: 'Special',
        accuracyFormula: 'DEX + Channel',
        accuracyDice: 4,
        damageFormula: '2 + SPE',
        damageDice: 6,
        effects: 'Single Target. Roll 1 Chance Die to inflict 1st Degree Burn on the Target.',
        isLearned: true,
        isPrepared: true
      },
      {
        name: 'Smokescreen',
        type: 'Normal',
        category: 'Support',
        accuracyFormula: 'SPE + Stealth',
        accuracyDice: 5,
        effects: 'Single Target. Reduce 1 success to all the Accuracy Rolls of the Target.',
        isLearned: true,
        isPrepared: true
      },
      {
        name: 'Feint Attack',
        type: 'Dark',
        category: 'Physical',
        accuracyFormula: 'DEX + Stealth',
        accuracyDice: 4,
        damageFormula: '2 + STR',
        damageDice: 4,
        effects: 'Single Target. Never Miss.',
        isLearned: true,
        isPrepared: true
      }
    ],
    abilities: [
      {
        name: 'Flame Body',
        description: 'When hit by a Non-Ranged Physical Move, this Pokémon rolls 3 Chance Dice to inflict 2nd degree Burn on the foe.',
        isActive: false
      },
      {
        name: 'Vital Spirit',
        description: 'This Pokémon is immune to the Sleep Status Ailment. Moves or Items that self-inflict Sleep will fail.',
        isActive: true
      }
    ],
    typeMatchups: {
      veryWeak: [],
      weak: ['GROUND', 'ROCK', 'WATER'],
      resist: ['BUG', 'FAIRY', 'FIRE', 'GRASS', 'ICE', 'STEEL'],
      veryResisted: [],
      immune: []
    },
    evolutionLine: 'To: Magmar, Speed: Medium',
    notes: 'Pokeball standard. Secondo membro registrato nella scheda PKMN.'
  }
];

/**
 * Extracts a valid Google Spreadsheet ID from any URL or string format
 */
export function extractSpreadsheetId(input: string): string {
  if (!input) return '';
  const trimmed = input.trim();

  // Pattern 1: standard Google Sheets URL (.../d/<ID>/...)
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }

  // Pattern 2: direct ID with optional query parameters
  const cleanId = trimmed.split('?')[0].split('#')[0].split('/')[0];
  if (/^[a-zA-Z0-9-_]{20,}$/.test(cleanId)) {
    return cleanId;
  }

  // Pattern 3: any substring of 25+ alphanumeric/dash/underscore chars
  const regexMatch = trimmed.match(/[a-zA-Z0-9-_]{25,}/);
  if (regexMatch) {
    return regexMatch[0];
  }

  return cleanId;
}

/**
 * List spreadsheet files from Google Drive
 */
export async function listDriveSpreadsheets(accessToken: string): Promise<DriveSpreadsheetFile[]> {
  const query = encodeURIComponent("mimeType='application/vnd.google-apps.spreadsheet' and trashed=false");
  const url = `https://www.googleapis.com/drive/v3/files?q=${query}&includeItemsFromAllDrives=true&supportsAllDrives=true&orderBy=modifiedTime desc&pageSize=100&fields=files(id,name,modifiedTime)`;

  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    const message = errorData?.error?.message || `Errore Google Drive (${response.status})`;

    if (response.status === 403 || message.toLowerCase().includes('insufficient')) {
      throw new Error(
        'Permessi Google Drive non concessi. Clicca su "Rinnova Permessi Google" per autorizzare la lettura da Drive.'
      );
    }
    throw new Error(message);
  }

  const data = await response.json();
  return (data.files || []).map((f: any) => ({
    id: f.id,
    name: f.name,
    modifiedTime: f.modifiedTime,
  }));
}

export interface SheetBlockWithOffset {
  startRow: number;
  rows: string[][];
}

function columnIndexToA1(colIdx: number): string {
  let n = colIdx + 1;
  let letters = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters || 'A';
}

/**
 * Splits a 2D sheet array into individual Pokémon blocks while preserving 0-based start row offsets
 */
export function splitSheetIntoBlocksWithOffsets(rows: string[][]): SheetBlockWithOffset[] {
  if (!rows || rows.length === 0) return [];

  const makeBlocksFromStarts = (starts: number[]): SheetBlockWithOffset[] => {
    const uniqueStarts = Array.from(new Set(starts)).sort((a, b) => a - b);
    if (uniqueStarts.length < 2) return [];

    if (uniqueStarts[0] > 0 && uniqueStarts[0] <= 4) {
      uniqueStarts[0] = 0;
    }

    const blocks: SheetBlockWithOffset[] = [];
    for (let i = 0; i < uniqueStarts.length; i++) {
      const start = uniqueStarts[i];
      const end = i + 1 < uniqueStarts.length ? uniqueStarts[i + 1] : rows.length;
      if (end - start >= 6) {
        blocks.push({ startRow: start, rows: rows.slice(start, end) });
      }
    }
    return blocks.length >= 2 ? blocks : [];
  };

  // Strategy A: Find row indices that start with block number (1, 2, 3...)
  const numberedStarts: number[] = [];
  for (let r = 0; r < rows.length; r++) {
    const firstCell = String(rows[r]?.[0] || '').trim();
    if (/^\d+$/.test(firstCell)) {
      numberedStarts.push(r);
    }
  }
  const blocksA = makeBlocksFromStarts(numberedStarts);
  if (blocksA.length >= 2) return blocksA;

  // Strategy B: Detect markers like HP & WILL headers
  const hpWillStarts: number[] = [];
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r] || [];
    const hasHp = row.some((c) => String(c).trim().toUpperCase() === 'HP');
    const hasWill = row.some((c) => String(c).trim().toUpperCase() === 'WILL');
    if (hasHp && hasWill) {
      hpWillStarts.push(Math.max(0, r - 1));
    }
  }
  const blocksB = makeBlocksFromStarts(hpWillStarts);
  if (blocksB.length >= 2) return blocksB;

  // Strategy C: Detect vertical blocks by 'STR' in or around col 24 (Y) or 'BRAWL' in col 31 (AF)
  const strStarts: number[] = [];
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r] || [];
    const isStrAtY = String(row[23] || row[24] || row[25] || '').trim().toUpperCase() === 'STR';
    const isBrawlAtAf = String(row[30] || row[31] || row[32] || '').trim().toUpperCase() === 'BRAWL';
    if (isStrAtY || isBrawlAtAf) {
      const estimatedStart = Math.max(0, isStrAtY ? r - 3 : r - 2);
      if (strStarts.length === 0 || estimatedStart - strStarts[strStarts.length - 1] >= 12) {
        strStarts.push(estimatedStart);
      }
    }
  }
  const blocksC = makeBlocksFromStarts(strStarts);
  if (blocksC.length >= 2) return blocksC;

  // Strategy D: Detect vertical blocks by 'SPECIES' or 'NICKNAME' in early columns
  const nameStarts: number[] = [];
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r] || [];
    const hasNameMarker = row.slice(0, 8).some((c) => {
      const up = String(c).trim().toUpperCase();
      return up === 'SPECIES' || up === 'NICKNAME' || up === 'POKEMON' || up === 'POKÉMON';
    });
    if (hasNameMarker) {
      if (nameStarts.length === 0 || r - nameStarts[nameStarts.length - 1] >= 12) {
        nameStarts.push(r);
      }
    }
  }
  const blocksD = makeBlocksFromStarts(nameStarts);
  if (blocksD.length >= 2) return blocksD;

  return [{ startRow: 0, rows }];
}

/**
 * Splits a 2D sheet array into individual Pokémon blocks
 */
export function splitSheetIntoBlocks(rows: string[][]): string[][][] {
  return splitSheetIntoBlocksWithOffsets(rows).map((b) => b.rows);
}

/**
 * Parses a single Pokémon block (typically ~18-20 rows) from the PKMN sheet
 */
export function parseSinglePokemonBlock(
  grid: string[][],
  fallbackIndex: number = 1,
  rowOffset: number = 0,
  pkmnSheetTitle?: string
): PokemonMember | null {
  if (!grid || grid.length === 0) return null;

  const findNextNonEmptyInRow = (r: number, startCol: number, maxLookAhead: number = 7): string => {
    const row = grid[r] || [];
    const limit = Math.min(row.length, startCol + 1 + maxLookAhead);
    for (let c = startCol + 1; c < limit; c++) {
      const val = String(row[c] || '').trim();
      if (val) return val;
    }
    return '';
  };

  const findValuesAfterKey = (r: number, startCol: number, maxCount: number = 3, maxLookAhead: number = 8): string[] => {
    const row = grid[r] || [];
    const results: string[] = [];
    const limit = Math.min(row.length, startCol + 1 + maxLookAhead);
    for (let c = startCol + 1; c < limit && results.length < maxCount; c++) {
      const val = String(row[c] || '').trim();
      if (val) results.push(val);
    }
    return results;
  };

  let nickname = '';
  let species = '';
  let rank = 'Rookie';
  let nature = 'Bilanciata';
  let types = 'Normale';
  let size = '';
  let statusCondition = 'Healthy';

  let hpBase = 5;
  let hpMax = 8;
  let hpCurrent = 8;
  let hpCurrentCell: string | undefined = undefined;
  let willBase = 3;
  let willMax = 5;
  let willCurrent = 5;
  let willCurrentCell: string | undefined = undefined;

  let str = 2, dex = 2, vit = 2, spe = 2, ins = 2, acc = 0;
  let tou = 1, coo = 1, bea = 1, cut = 1, cle = 1;
  let def = 2, spDef = 2, evasion = 2, initiative = '1d6 + 3';
  let clashP = 3, clashS = 3;

  const skills: PokemonSkills = {
    brawl: 0,
    channel: 0,
    clash: 0,
    evasion: 0,
    alert: 0,
    athletic: 0,
    nature: 0,
    stealth: 0,
    charm: 0,
    etiquette: 0,
    intimidate: 0,
    perform: 0
  };

  const moves: PokemonMove[] = [];
  const abilities: PokemonAbility[] = [];
  let evolutionLine = '';
  let notes = '';

  const veryWeak: string[] = [];
  const weak: string[] = [];
  const resist: string[] = [];
  const veryResisted: string[] = [];
  const immune: string[] = [];

  // 1. Scan for base information & stats
  for (let r = 0; r < grid.length; r++) {
    const row = grid[r] || [];
    for (let c = 0; c < row.length; c++) {
      const cell = String(row[c] || '').trim();
      const upper = cell.toUpperCase();

      if (upper === 'NICKNAME') {
        const val = findNextNonEmptyInRow(r, c, 5);
        if (val && !['SOCIAL', 'CHARM', 'ETIQUETTE', 'INTIMIDATE', 'PERFORM'].includes(val.toUpperCase())) {
          nickname = val;
        }
      }
      if (upper === 'SPECIES') {
        const val = findNextNonEmptyInRow(r, c, 5);
        if (val && !['ETIQUETTE', 'SOCIAL', 'CHARM', 'INTIMIDATE', 'PERFORM'].includes(val.toUpperCase())) {
          species = val;
        }
      }
      if (upper === 'RANK') {
        const val = findNextNonEmptyInRow(r, c, 5);
        if (val && !['BASE', 'LIMIT', 'RANK', 'BUFF', 'DEBUFF', 'TOTAL', 'INTIMIDATE'].includes(val.toUpperCase())) {
          rank = val;
        }
      }
      if (upper === 'NATURE') {
        const val = findNextNonEmptyInRow(r, c, 5);
        if (val && !['COO', 'BEA', 'CUT', 'CLE', 'EXTRA', '_____'].includes(val.toUpperCase())) {
          nature = val;
        }
      }
      if (upper === 'TYPING') {
        const typeVals = findValuesAfterKey(r, c, 3, 5).filter(
          (t) => !/^\d+$/.test(t) && t.length > 1 && !['BEA', 'COO', 'CUT', 'CLE', 'EXTRA'].includes(t.toUpperCase())
        );
        if (typeVals.length > 0) types = typeVals.join(' / ');
      }
      if (upper === 'SIZE') {
        const sizeVals = findValuesAfterKey(r, c, 2, 5).filter(
          (s) => !['CLE', 'COO', 'BEA', 'CUT', 'EXTRA'].includes(s.toUpperCase())
        );
        if (sizeVals.length > 0) size = sizeVals.join(' · ');
      }
      if (upper === 'STATUS') {
        const val = findNextNonEmptyInRow(r, c);
        if (val) statusCondition = val;
      }

      // HP & WILL
      if (upper === 'HP') {
        let willHeaderCol = -1;
        for (let wc = c + 1; wc < Math.min(row.length, c + 9); wc++) {
          const wUpper = String(row[wc] || '').trim().toUpperCase();
          if (wUpper === 'WILL' || wUpper === 'VOLONTÀ' || wUpper === 'VOLONTA' || wUpper === 'WP') {
            willHeaderCol = wc;
            break;
          }
        }

        let discoveredHpCol = c;
        let discoveredWillCol = willHeaderCol;

        // Look in subsequent rows for base, max, current
        for (let subR = r + 1; subR < Math.min(grid.length, r + 5); subR++) {
          const subRow = grid[subR] || [];
          const rowWindow = subRow
            .slice(Math.max(0, c - 4), Math.min(subRow.length, c + 6))
            .map((cellVal) => String(cellVal || '').trim().toUpperCase());
          const rowText = rowWindow.join(' ');

          let hpColFound = -1;
          let hpVal = parseInt(subRow[c], 10);
          if (!isNaN(hpVal)) {
            hpColFound = c;
          } else if (c + 1 !== willHeaderCol) {
            const altHp = parseInt(subRow[c + 1], 10);
            if (!isNaN(altHp)) {
              hpVal = altHp;
              hpColFound = c + 1;
            }
          }

          let willColFound = -1;
          let willVal = NaN;
          if (willHeaderCol !== -1) {
            const candidateCols = [willHeaderCol, willHeaderCol + 1, willHeaderCol - 1].filter(
              (idx) => idx > c && idx < subRow.length && idx !== hpColFound
            );
            for (const cand of candidateCols) {
              const parsedW = parseInt(subRow[cand], 10);
              if (!isNaN(parsedW)) {
                willVal = parsedW;
                willColFound = cand;
                break;
              }
            }
          } else {
            const searchEnd = Math.min(subRow.length, c + 7, 21);
            for (let idx = c + 1; idx < searchEnd; idx++) {
              if (idx === hpColFound) continue;
              const parsedW = parseInt(subRow[idx], 10);
              if (!isNaN(parsedW)) {
                willVal = parsedW;
                willColFound = idx;
                break;
              }
            }
          }

          if (hpColFound !== -1) discoveredHpCol = hpColFound;
          if (willColFound !== -1) discoveredWillCol = willColFound;

          if (rowText.includes('BASE')) {
            if (!isNaN(hpVal)) hpBase = hpVal;
            if (!isNaN(willVal)) willBase = willVal;
          }
          if (rowText.includes('MAX') || rowText.includes('MASSIM')) {
            if (!isNaN(hpVal)) hpMax = hpVal;
            if (!isNaN(willVal)) willMax = willVal;
          }
          if (
            rowText.includes('CURRENT') ||
            rowText.includes('ATTUAL') ||
            rowText.includes('CORRENT')
          ) {
            if (!isNaN(hpVal)) hpCurrent = hpVal;
            else hpCurrent = hpMax;
            if (!isNaN(willVal)) willCurrent = willVal;
            else willCurrent = willMax;

            const finalHpCol = hpColFound !== -1 ? hpColFound : discoveredHpCol;
            const sheetRowNumber = rowOffset + subR + 1;
            hpCurrentCell = `${columnIndexToA1(finalHpCol)}${sheetRowNumber}`;

            const finalWillCol = willColFound !== -1 ? willColFound : discoveredWillCol;
            if (finalWillCol !== -1) {
              willCurrentCell = `${columnIndexToA1(finalWillCol)}${sheetRowNumber}`;
            }
          }
        }
      }

      // Find column indices for TOTAL and LIMIT in attribute table header if available
      let colTotal = -1;
      let colLimit = -1;
      for (let hr = Math.max(0, r - 12); hr <= r; hr++) {
        const hRow = grid[hr] || [];
        for (let hc = c; hc < Math.min(hRow.length, c + 15); hc++) {
          const hCell = String(hRow[hc] || '').trim().toUpperCase();
          if (hCell.includes('TOTAL') || hCell.includes('TOT') || hCell === 'TOTALE') {
            colTotal = hc;
          }
          if (hCell.includes('LIMIT') || hCell.includes('MAX') || hCell.includes('LIMITE')) {
            colLimit = hc;
          }
        }
        if (colTotal !== -1) break;
      }

      // Stats: STR, DEX, VIT, SPE, INS, ACC
      const getStatTotal = (rowSlice: string[], statRow: string[]): number => {
        // If colTotal was discovered from header, prioritize it!
        if (colTotal !== -1 && statRow[colTotal] !== undefined) {
          const val = parseInt(statRow[colTotal], 10);
          if (!isNaN(val)) return val;
        }

        const nums = rowSlice.map((x) => parseInt(x, 10)).filter((n) => !isNaN(n));
        if (nums.length === 0) return 2;
        if (nums.length === 1) return nums[0];

        // In Pokérole sheets, stats are typically 1-6 (or 7), while Limits are 8, 10, 12, or 14.
        // If the row contains a limit (e.g. 8) at the end, the total is the preceding value.
        // e.g. [Base: 2, Added: 2, Total: 4, Limit: 8] -> 4
        // e.g. [Total: 4, Limit: 8] -> 4
        // Check if any number equals the sum of previous numbers (e.g. 2 + 2 = 4)
        if (nums.length >= 3) {
          for (let i = 1; i < nums.length; i++) {
            const sumPrev = nums.slice(0, i).reduce((a, b) => a + b, 0);
            if (nums[i] === sumPrev && nums[i] <= 7) {
              return nums[i];
            }
          }
          const lastNum = nums[nums.length - 1];
          const secondLast = nums[nums.length - 2];
          if (lastNum >= 7 && secondLast < lastNum) {
            return secondLast;
          }
        }

        if (nums.length >= 2) {
          const last = nums[nums.length - 1];
          const prev = nums[nums.length - 2];
          if (last >= 8 && prev < 8) {
            return prev;
          }
          if (last >= 7 && prev <= 6) {
            return prev;
          }
        }

        return nums[nums.length - 1];
      };

      if (upper === 'STR') str = getStatTotal(row.slice(c + 1, c + 8), row);
      if (upper === 'DEX') dex = getStatTotal(row.slice(c + 1, c + 8), row);
      if (upper === 'VIT') vit = getStatTotal(row.slice(c + 1, c + 8), row);
      if (upper === 'SPE') spe = getStatTotal(row.slice(c + 1, c + 8), row);
      if (upper === 'INS') ins = getStatTotal(row.slice(c + 1, c + 8), row);
      if (upper === 'ACC') acc = getStatTotal(row.slice(c + 1, c + 6), row);

      // Extra stats: TOU, COO, BEA, CUT, CLE
      if (upper === 'TOU') tou = getStatTotal(row.slice(c + 1, c + 8), row);
      if (upper === 'COO') coo = getStatTotal(row.slice(c + 1, c + 8), row);
      if (upper === 'BEA') bea = getStatTotal(row.slice(c + 1, c + 8), row);
      if (upper === 'CUT') cut = getStatTotal(row.slice(c + 1, c + 8), row);
      if (upper === 'CLE') cle = getStatTotal(row.slice(c + 1, c + 8), row);

      // Defenses
      if (upper === 'DEF') {
        const defVal = parseInt(findNextNonEmptyInRow(r, c), 10);
        if (!isNaN(defVal)) def = defVal;
      }
      if (upper === 'SP. DEF' || upper === 'SP.DEF' || upper === 'SP DEF') {
        const spDefVal = parseInt(findNextNonEmptyInRow(r, c), 10);
        if (!isNaN(spDefVal)) spDef = spDefVal;
      }

      // Initiative
      if (upper === 'INITIATIVE') {
        const initVal = findNextNonEmptyInRow(r, c);
        if (initVal) initiative = initVal;
      }

      // Evasion
      if (upper === 'EVASION') {
        const evVal = parseInt(findNextNonEmptyInRow(r, c), 10);
        if (!isNaN(evVal)) evasion = evVal;
      }

      // Clash (P) and Clash (S)
      if (upper.includes('CLASH (P)')) {
        const cp = parseInt(findNextNonEmptyInRow(r, c), 10);
        if (!isNaN(cp)) clashP = cp;
      }
      if (upper.includes('CLASH (S)')) {
        const cs = parseInt(findNextNonEmptyInRow(r, c), 10);
        if (!isNaN(cs)) clashS = cs;
      }

      // Skills: In Pokérole, Pokémon skill ranks are 0 to 5 dots.
      // If a sheet displays the total dice pool (e.g. STR 4 + Brawl 2 = 6),
      // we extract the true skill rank (2) by finding rank <= 5 or subtracting the attribute if > 5.
      let colSkillRank = -1;
      for (let shr = Math.max(0, r - 5); shr <= r; shr++) {
        const shRow = grid[shr] || [];
        for (let shc = c; shc < Math.min(shRow.length, c + 8); shc++) {
          const shCell = String(shRow[shc] || '').trim().toUpperCase();
          if (shCell === 'RANK' || shCell === 'PUNTI' || shCell === 'DOTS' || shCell === 'VALORE') {
            colSkillRank = shc;
            break;
          }
        }
        if (colSkillRank !== -1) break;
      }

      const setSkill = (skillName: keyof PokemonSkills, associatedAttr: number) => {
        // If colSkillRank was identified, check it first
        if (colSkillRank !== -1 && row[colSkillRank] !== undefined) {
          const rankVal = parseInt(row[colSkillRank], 10);
          if (!isNaN(rankVal) && rankVal >= 0 && rankVal <= 5) {
            skills[skillName] = rankVal;
            return;
          }
        }

        const rowSlice = row.slice(c + 1, c + 8);
        const nums = rowSlice.map((x) => parseInt(x, 10)).filter((n) => !isNaN(n));

        // If numbers <= 5 are present, the skill rank is that value (0 to 5 dots)
        const smallNums = nums.filter((n) => n >= 0 && n <= 5);
        if (smallNums.length > 0) {
          skills[skillName] = smallNums[0];
          return;
        }

        // If only a number > 5 is found (e.g. 6), it is the total dice pool (Attr + Skill)!
        // Calculate true skill rank = pool - attribute (e.g. 6 - 4 = 2)
        if (nums.length > 0) {
          const poolVal = nums[0];
          if (poolVal > associatedAttr) {
            skills[skillName] = Math.max(0, Math.min(5, poolVal - associatedAttr));
            return;
          }
          skills[skillName] = Math.max(0, Math.min(5, poolVal));
          return;
        }

        const val = parseInt(findNextNonEmptyInRow(r, c), 10);
        if (!isNaN(val)) {
          if (val > 5 && val > associatedAttr) {
            skills[skillName] = Math.max(0, Math.min(5, val - associatedAttr));
          } else {
            skills[skillName] = Math.max(0, Math.min(5, val));
          }
        }
      };

      if (upper === 'BRAWL') setSkill('brawl', str);
      if (upper === 'CHANNEL') setSkill('channel', spe);
      if (upper === 'CLASH' && !row.some((x) => String(x).includes('(P)'))) setSkill('clash', str);
      if (upper === 'ALERT') setSkill('alert', ins);
      if (upper === 'ATHLETIC') setSkill('athletic', Math.max(str, dex));
      if (upper === 'NATURE' && c > 10) setSkill('nature', ins);
      if (upper === 'STEALTH') setSkill('stealth', dex);
      if (upper === 'CHARM') setSkill('charm', ins);
      if (upper === 'ETIQUETTE') setSkill('etiquette', ins);
      if (upper === 'INTIMIDATE') setSkill('intimidate', Math.max(str, tou));
      if (upper === 'PERFORM') setSkill('perform', ins);

      // Type Matchups
      if (upper.includes('VERY WEAK')) {
        const val = findNextNonEmptyInRow(r, c);
        if (val) veryWeak.push(...val.split(',').map((x) => x.trim()));
      }
      if (upper === 'WEAK') {
        const val = findNextNonEmptyInRow(r, c);
        if (val) weak.push(...val.split(',').map((x) => x.trim()));
      }
      if (upper === 'RESIST') {
        const val = findNextNonEmptyInRow(r, c);
        if (val) resist.push(...val.split(',').map((x) => x.trim()));
      }
      if (upper.includes('VERY RESISTED')) {
        const val = findNextNonEmptyInRow(r, c);
        if (val) veryResisted.push(...val.split(',').map((x) => x.trim()));
      }
      if (upper === 'IMMUNE') {
        const val = findNextNonEmptyInRow(r, c);
        if (val) immune.push(...val.split(',').map((x) => x.trim()));
      }

      // Evolution Line
      if (upper.includes('EVOLUTION LINE')) {
        for (let er = r + 1; er < Math.min(grid.length, r + 4); er++) {
          const text = (grid[er] || []).join(' ').trim();
          if (text.includes('To:') || text.includes('Special:') || text.includes('Speed:')) {
            evolutionLine = text;
            break;
          }
        }
      }
    }
  }

  // 2. Scan Moves Table
  // Header typically contains 'Name', 'Accuracy', 'Damage', 'Added Effects'
  for (let r = 0; r < grid.length; r++) {
    const row = grid[r] || [];
    const cName = row.findIndex((c) => String(c).trim().toUpperCase() === 'NAME');
    const hasAccOrDmg = row.some(
      (c) =>
        String(c).toUpperCase().includes('ACCURACY') ||
        String(c).toUpperCase().includes('DAMAGE') ||
        String(c).toUpperCase().includes('EFFECTS')
    );

    if (cName !== -1 && hasAccOrDmg) {
      const cType = row.findIndex((c) => String(c).trim().toUpperCase() === 'TYPE');
      const cCat = row.findIndex((c) => String(c).trim().toUpperCase().startsWith('CAT'));
      const cAcc = row.findIndex((c) => String(c).trim().toUpperCase().includes('ACCURACY'));
      const cDmg = row.findIndex((c) => String(c).trim().toUpperCase().includes('DAMAGE'));
      const cEff = row.findIndex((c) => String(c).trim().toUpperCase().includes('EFFECTS'));

      for (let mr = r + 1; mr < Math.min(grid.length, r + 10); mr++) {
        const mRow = grid[mr] || [];
        const moveName = String(mRow[cName] || '').trim();

        if (
          moveName &&
          moveName.length > 1 &&
          !moveName.toUpperCase().includes('LEARNSET') &&
          !moveName.toUpperCase().includes('STARTER:') &&
          !moveName.toUpperCase().includes('ROOKIE:') &&
          !moveName.toUpperCase().includes('EVOLUTION')
        ) {
          const moveType = String(mRow[cType !== -1 ? cType : cName + 6] || 'Normal').trim();
          const moveCat = String(mRow[cCat !== -1 ? cCat : cName + 9] || 'Physical').trim();

          // Extract Accuracy formula and dice
          const accCells = cAcc !== -1 && cDmg !== -1 ? mRow.slice(cAcc, cDmg) : [];
          const accWords = accCells.filter((x) => isNaN(parseInt(x, 10)) && x.trim());
          const accNums = accCells.map((x) => parseInt(x, 10)).filter((n) => !isNaN(n));
          const accFormula = accWords.length > 0 ? accWords.join(' + ') : undefined;
          const accDice = accNums.length > 0 ? accNums[accNums.length - 1] : dex + (skills.brawl || 0);

          // Extract Damage formula and dice
          const dmgCells = cDmg !== -1 && cEff !== -1 ? mRow.slice(cDmg, cEff) : [];
          const dmgWords = dmgCells.filter((x) => isNaN(parseInt(x, 10)) && x.trim());
          const dmgNums = dmgCells.map((x) => parseInt(x, 10)).filter((n) => !isNaN(n));
          const dmgFormula = dmgWords.length > 0 ? dmgWords.join(' + ') : undefined;
          const dmgDice = dmgNums.length > 0 ? dmgNums[dmgNums.length - 1] : 2 + dex;

          // Added effects
          const effText = cEff !== -1 ? String(mRow[cEff] || '').trim() : '';

          moves.push({
            name: moveName,
            type: moveType || 'Normal',
            category: moveCat || 'Physical',
            accuracyFormula: accFormula,
            accuracyDice: accDice,
            damageFormula: dmgFormula,
            damageDice: dmgDice,
            effects: effText,
            isLearned: true,
            isPrepared: true
          });
        }
      }
      break;
    }
  }

  // 3. Scan Abilities
  for (let r = 0; r < grid.length; r++) {
    const row = grid[r] || [];
    const cAbil = row.findIndex((c) => String(c).trim().toUpperCase() === 'ABILITIES');
    if (cAbil !== -1) {
      for (let ar = r + 1; ar < Math.min(grid.length, r + 6); ar++) {
        const aRow = grid[ar] || [];
        const isLearn = String(aRow[cAbil] || '').trim().toUpperCase() === 'TRUE';
        const aName = String(aRow[cAbil + 1] || '').trim();
        const aDesc = String(aRow[cAbil + 5] || aRow[cAbil + 4] || aRow[cAbil + 3] || aRow[cAbil + 2] || '').trim();

        if (aName && aName.length > 2 && !aName.toUpperCase().includes('VERY WEAK') && !aName.toUpperCase().includes('LEARNSET')) {
          abilities.push({
            name: aName,
            description: aDesc || `Abilità speciale di ${nickname || species || 'questo Pokémon'}.`,
            isActive: isLearn
          });
        }
      }
      break;
    }
  }

  // -------------------------------------------------------------------------
  // APPLICAZIONE COORDINATE ESATTE RICHIESTE DALL'UTENTE:
  // STR, DEX, VIT, SPE, INS, ACC = Y4:Y9 (riga 4-9 colonna Y=indice 24)
  // TOU, COO, BEA, CUT, CLE = Y14:Y18 (riga 14-18 colonna Y=indice 24)
  // Tutte le skill = AF3:AF14 (riga 3-14 colonna AF=indice 31)
  // DEF e SP.DEF = AK7:AP7 (DEF in AK7:AM7 cols 36..38, SP.DEF in AN7:AP7 cols 39..41)
  // -------------------------------------------------------------------------
  const parseNumFromCell = (rIdx: number, cIdx: number): number | null => {
    if (grid[rIdx] && grid[rIdx][cIdx] !== undefined) {
      const raw = String(grid[rIdx][cIdx]).trim();
      if (raw === '' || raw === '-' || raw === '—') return null;
      // Handle "+2", "3", "4 (totale)"
      const match = raw.match(/[-+]?\d+/);
      if (match) {
        const v = parseInt(match[0], 10);
        if (!isNaN(v)) return v;
      }
    }
    return null;
  };

  const getCellNumWithNeighbor = (rIdx: number, cIdx: number): number | null => {
    const direct = parseNumFromCell(rIdx, cIdx);
    if (direct !== null) return direct;
    // Secondary check on adjacent columns in case of 1-column shift in custom sheets
    const nextCol = parseNumFromCell(rIdx, cIdx + 1);
    if (nextCol !== null) return nextCol;
    const prevCol = parseNumFromCell(rIdx, cIdx - 1);
    if (prevCol !== null) return prevCol;
    return null;
  };

  // Identifica riga di base per gli attributi: di default riga 4 (indice 3), o cerca riga con label 'STR'
  let attrRowStart = 3;
  if (parseNumFromCell(3, 24) !== null) {
    attrRowStart = 3;
  } else {
    for (let r = 0; r < Math.min(grid.length, 12); r++) {
      const row = grid[r] || [];
      if (
        String(row[23] || '').trim().toUpperCase() === 'STR' ||
        String(row[24] || '').trim().toUpperCase() === 'STR' ||
        row.some((c) => String(c).trim().toUpperCase() === 'STR')
      ) {
        attrRowStart = r;
        break;
      }
    }
  }

  // Y4:Y9 -> STR (Y4), DEX (Y5), VIT (Y6), SPE (Y7), INS (Y8), ACC (Y9)
  const vStr = getCellNumWithNeighbor(attrRowStart, 24);
  if (vStr !== null) str = vStr;
  const vDex = getCellNumWithNeighbor(attrRowStart + 1, 24);
  if (vDex !== null) dex = vDex;
  const vVit = getCellNumWithNeighbor(attrRowStart + 2, 24);
  if (vVit !== null) vit = vVit;
  const vSpe = getCellNumWithNeighbor(attrRowStart + 3, 24);
  if (vSpe !== null) spe = vSpe;
  const vIns = getCellNumWithNeighbor(attrRowStart + 4, 24);
  if (vIns !== null) ins = vIns;
  const vAcc = getCellNumWithNeighbor(attrRowStart + 5, 24);
  if (vAcc !== null) acc = vAcc;

  // Y14:Y18 -> TOU (Y14), COO (Y15), BEA (Y16), CUT (Y17), CLE (Y18)
  let socialRowStart = attrRowStart + 10; // Riga 14 se attrRowStart è riga 4 (indice 3)
  for (let r = attrRowStart + 4; r < Math.min(grid.length, attrRowStart + 20); r++) {
    const row = grid[r] || [];
    if (row.some((c) => String(c).trim().toUpperCase() === 'TOU')) {
      socialRowStart = r;
      break;
    }
  }
  const vTou = getCellNumWithNeighbor(socialRowStart, 24);
  if (vTou !== null) tou = vTou;
  const vCoo = getCellNumWithNeighbor(socialRowStart + 1, 24);
  if (vCoo !== null) coo = vCoo;
  const vBea = getCellNumWithNeighbor(socialRowStart + 2, 24);
  if (vBea !== null) bea = vBea;
  const vCut = getCellNumWithNeighbor(socialRowStart + 3, 24);
  if (vCut !== null) cut = vCut;
  const vCle = getCellNumWithNeighbor(socialRowStart + 4, 24);
  if (vCle !== null) cle = vCle;

  // AF3:AF14 -> Tutte le 12 Skill canonica Pokérole (colonna AF = indice 31)
  let skillRowStart = Math.max(0, attrRowStart - 1); // Riga 3 se attrRowStart è 4 (indice 3)
  for (let r = 0; r < Math.min(grid.length, 10); r++) {
    const row = grid[r] || [];
    if (row.some((c) => String(c).trim().toUpperCase() === 'BRAWL')) {
      skillRowStart = r;
      break;
    }
  }
  const orderedSkills: (keyof PokemonSkills)[] = [
    'brawl', 'channel', 'clash', 'evasion', 'alert', 'athletic',
    'nature', 'stealth', 'charm', 'etiquette', 'intimidate', 'perform'
  ];
  orderedSkills.forEach((key, kIdx) => {
    const vSk = getCellNumWithNeighbor(skillRowStart + kIdx, 31);
    if (vSk !== null && vSk >= 0 && vSk <= 5) {
      skills[key] = vSk;
    }
  });

  // DEF (AK7:AM7 cols 36..38) e SP.DEF (AN7:AP7 cols 39..41) nella riga 7 (attrRowStart + 3)
  const defRowIdx = attrRowStart + 3;
  for (let c = 36; c <= 38; c++) {
    const vDef = parseNumFromCell(defRowIdx, c);
    if (vDef !== null) {
      def = vDef;
      break;
    }
  }
  for (let c = 39; c <= 41; c++) {
    const vSpDef = parseNumFromCell(defRowIdx, c);
    if (vSpDef !== null) {
      spDef = vSpDef;
      break;
    }
  }

  // If both nickname and species are empty or placeholders, this is an empty slot: DO NOT COUNT!
  const cleanNick = nickname.trim();
  const cleanSpecies = species.trim();
  if (!cleanNick && !cleanSpecies) {
    return null;
  }

  const badTokens = ['SOCIAL', 'ETIQUETTE', 'INTIMIDATE', 'CHARM', 'PERFORM', 'COO', 'BEA', 'CUT', 'CLE', 'TOU', 'ITEM', 'BASE', '_____', '-', '#', 'EMPTY', 'VUOTO'];
  if (
    (!cleanNick || badTokens.includes(cleanNick.toUpperCase())) &&
    (!cleanSpecies || badTokens.includes(cleanSpecies.toUpperCase()))
  ) {
    return null;
  }

  // Must have a real identity, not just a bare '#'
  if (!cleanNick && cleanSpecies === '#') {
    return null;
  }

  const finalName = cleanNick || cleanSpecies;
  const hpPercent = hpMax > 0 ? Math.min(100, Math.max(0, Math.round((hpCurrent / hpMax) * 100))) : 100;
  const dexMatch = species.match(/#\d+/);
  const dexNumber = dexMatch ? dexMatch[0] : undefined;

  return {
    id: `pkmn_${fallbackIndex}_${finalName.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
    name: finalName,
    nickname: nickname || finalName,
    species: species || finalName,
    dexNumber,
    rank: rank || 'Rookie',
    nature: nature || 'Bilanciata',
    types: types || 'Normale',
    size: size || '5 ft.',
    hpBase,
    hpMax,
    hpCurrent,
    hpPercent,
    hpCurrentCell,
    willBase,
    willMax,
    willCurrent,
    willCurrentCell,
    pkmnSheetTitle,
    statusCondition: statusCondition || 'Healthy',
    happiness: '2/5',
    loyalty: '2/5',
    hungerPercent: 90,
    happinessPercent: 90,
    stats: {
      str,
      dex,
      vit,
      spe,
      ins,
      acc,
      tou,
      coo,
      bea,
      cut,
      cle,
      def,
      spDef,
      evasion,
      initiative,
      clashP,
      clashS
    },
    skills,
    moves: moves.length > 0 ? moves : DEFAULT_RPG_SQUAD[0].moves,
    abilities: abilities.length > 0 ? abilities : DEFAULT_RPG_SQUAD[0].abilities,
    typeMatchups: {
      veryWeak: veryWeak.length > 0 ? veryWeak : undefined,
      weak: weak.length > 0 ? weak : undefined,
      resist: resist.length > 0 ? resist : undefined,
      veryResisted: veryResisted.length > 0 ? veryResisted : undefined,
      immune: immune.length > 0 ? immune : undefined
    },
    evolutionLine: evolutionLine || undefined,
    notes: notes || 'Scheda sincronizzata dal foglio PKMN di Google Sheets'
  };
}

/**
 * Parses all Pokémon present in the 2D sheet rows
 */
export function parseAllPokemonFromSheet(rows: string[][], pkmnSheetTitle?: string): PokemonMember[] {
  if (!rows || rows.length === 0) return [];

  const blocks = splitSheetIntoBlocksWithOffsets(rows);
  const members: PokemonMember[] = [];

  blocks.forEach((blockObj, idx) => {
    // Detect exact 1-based start row (e.g. row 2 for Pokemon 1, row 21 for Pokemon 2, etc.)
    let slotNum = idx + 1;
    let startRow1Based = 2 + idx * 19;
    for (let r = blockObj.startRow; r < Math.min(rows.length, blockObj.startRow + 4); r++) {
      const firstCell = String(rows[r]?.[0] || '').trim();
      if (/^\d+$/.test(firstCell)) {
        slotNum = parseInt(firstCell, 10);
        startRow1Based = r + 1;
        break;
      }
    }
    const endRow1Based = startRow1Based + 17;

    const member = parseSinglePokemonBlock(blockObj.rows, slotNum, blockObj.startRow, pkmnSheetTitle);
    if (member && member.name) {
      const nameUpper = member.name.trim().toUpperCase();
      const specUpper = (member.species || '').trim().toUpperCase();
      // Ensure empty template blocks (slots 3-12) are never counted
      if (
        nameUpper !== 'SOCIAL' &&
        nameUpper !== 'ETIQUETTE' &&
        specUpper !== 'ETIQUETTE' &&
        nameUpper !== '_____' &&
        nameUpper !== '-' &&
        nameUpper !== '#'
      ) {
        member.slotNumber = slotNum;
        member.blockRange = `B${startRow1Based}:DS${endRow1Based}`;
        members.push(member);
      }
    }
  });

  return members;
}

/**
 * Parses raw CSV text into a 2D array of rows
 */
export function parseCsvToGrid(csvText: string): string[][] {
  const lines = csvText.split(/\r?\n/);
  return lines.map((line) => {
    const row: string[] = [];
    let insideQuote = false;
    let currentCell = '';

    for (let i = 0; i < line.length; i++) {
      const char = line[i];
      const nextChar = line[i + 1];

      if (char === '"') {
        if (insideQuote && nextChar === '"') {
          currentCell += '"';
          i++; // skip next quote
        } else {
          insideQuote = !insideQuote;
        }
      } else if (char === ',' && !insideQuote) {
        row.push(currentCell.trim());
        currentCell = '';
      } else {
        currentCell += char;
      }
    }
    row.push(currentCell.trim());
    return row;
  });
}

/**
 * Inspect tabs in a spreadsheet and fetch values from the 'PKMN' sheet
 */
export async function fetchPokemonFromSheet(
  accessToken: string,
  rawSpreadsheetInput: string
): Promise<DriveFetchResult> {
  const spreadsheetId = extractSpreadsheetId(rawSpreadsheetInput);

  if (!spreadsheetId || spreadsheetId.length < 15) {
    throw new Error(
      `ID del foglio non valido: "${rawSpreadsheetInput}". Incolla l'URL completo del Google Foglio (es: https://docs.google.com/spreadsheets/d/...) oppure selezionalo dalla lista.`
    );
  }

  // 1. Fetch metadata to discover sheets and find 'PKMN'
  const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=properties.title,sheets.properties(sheetId,title)`;
  const metaRes = await fetch(metaUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!metaRes.ok) {
    const err = await metaRes.json().catch(() => ({}));
    const message = err?.error?.message || '';

    if (metaRes.status === 403 || message.toLowerCase().includes('insufficient')) {
      throw new Error(
        'Permessi Google Sheets insufficienti. Clicca su "Rinnova Permessi Google" per concedere l\'accesso in lettura.'
      );
    }
    if (metaRes.status === 404) {
      throw new Error(
        `Foglio Google non trovato (404). Verifica che il file esista su Google Drive e non sia nel cestino.`
      );
    }
    if (metaRes.status === 400) {
      throw new Error(
        `Richiesta Google Sheets non valida (400). Assicurati che l'ID del foglio sia corretto: "${spreadsheetId}".`
      );
    }
    throw new Error(message || `Errore lettura foglio Google Sheets (${metaRes.status})`);
  }

  const metaData = await metaRes.json();
  const spreadsheetName = metaData.properties?.title || 'Foglio Pokémon';
  const availableSheets: string[] = (metaData.sheets || []).map((s: any) => s.properties?.title || '');

  if (availableSheets.length === 0) {
    throw new Error(`Nessun foglio di lavoro trovato all'interno del file "${spreadsheetName}".`);
  }

  // Find candidate target sheets: look for 'PKMN' tab first
  let targetSheet = availableSheets.find((name) => name.trim().toUpperCase() === 'PKMN');
  if (!targetSheet) {
    targetSheet = availableSheets.find((name) => name.trim().toUpperCase().includes('PKMN'));
  }
  if (!targetSheet) {
    targetSheet = availableSheets.find((name) => name.trim().toUpperCase().includes('POKEMON'));
  }
  if (!targetSheet) {
    targetSheet = availableSheets[0];
  }

  // 2. Fetch full data from target sheet (A1:ZZ500 to fetch all columns and all Pokémon blocks)
  const escapedSheetTitle = targetSheet.replace(/'/g, "''");
  const rangeQuery = encodeURIComponent(`'${escapedSheetTitle}'!A1:ZZ500`);
  const valuesUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${rangeQuery}`;

  const valuesRes = await fetch(valuesUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!valuesRes.ok) {
    const err = await valuesRes.json().catch(() => ({}));
    const message = err?.error?.message || '';
    throw new Error(message || `Errore nel caricamento delle celle dal foglio "${targetSheet}" (${valuesRes.status})`);
  }

  const valuesData = await valuesRes.json();
  const rows: string[][] = valuesData.values || [];

  if (rows.length === 0) {
    throw new Error(`Il foglio "${targetSheet}" non contiene dati.`);
  }

  // Parse all Pokémon blocks with sheet offsets and tab title
  const members = parseAllPokemonFromSheet(rows, targetSheet);

  // Discover and parse Pokedex tab if present in spreadsheet
  let pokedexEntries: PokedexEntry[] = DEFAULT_POKEDEX_ENTRIES;
  const pokedexSheetName = availableSheets.find((name) => {
    const up = name.trim().toUpperCase();
    return up.includes('POKEDEX') || up.includes('POKÉDEX') || up === 'DEX' || up === 'CATALOGO_POKEDEX';
  });

  if (pokedexSheetName) {
    try {
      const escPokedex = pokedexSheetName.replace(/'/g, "''");
      const pokedexRange = encodeURIComponent(`'${escPokedex}'!A1:AZ1200`);
      const pokedexUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${pokedexRange}`;
      const pokedexRes = await fetch(pokedexUrl, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (pokedexRes.ok) {
        const pokedexData = await pokedexRes.json();
        const pRows: string[][] = pokedexData.values || [];
        if (pRows.length > 1) {
          pokedexEntries = parsePokedexFromSheet(pRows);
        }
      }
    } catch (e) {
      console.warn('Could not fetch Pokedex tab:', e);
    }
  }

  // Discover and parse Pokelar config tab if present in spreadsheet (installed modules list & levels)
  let pokelarConfig: PokelarSheetConfig | undefined = undefined;
  const pokelarSheetName = availableSheets.find((name) => {
    const up = name.trim().toUpperCase();
    return up === 'POKELAR' || up === 'POKÉLAR' || up.includes('POKELAR') || up.includes('POKÉLAR');
  });

  if (pokelarSheetName) {
    try {
      const escPokelar = pokelarSheetName.replace(/'/g, "''");
      const pokelarRange = encodeURIComponent(`'${escPokelar}'!A1:BZ50`);
      const pokelarUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${pokelarRange}`;
      const pokelarRes = await fetch(pokelarUrl, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (pokelarRes.ok) {
        const pokelarData = await pokelarRes.json();
        const pRows: string[][] = pokelarData.values || [];
        if (pRows.length > 0) {
          pokelarConfig = parsePokelarConfigFromSheet(pRows);
        }
      }
    } catch (e) {
      console.warn('Could not fetch Pokelar config tab:', e);
    }
  }

  // Discover and parse TRNR tab if present in spreadsheet
  // - AY4:BO12: Oggetti tenuti dal giocatore
  // - AX16:BF26: Healing (Pozione max 2, Super Pozione max 4, Iper Pozione max 14 con spunte utilizzi)
  // - BI16:BO26: Tasca (oggetti con etichetta Tasca)
  let borsaItems: BorsaItem[] = [];
  let isBorsaFromSheet = false;
  let itemCatalog: SheetItemCatalogEntry[] = [];
  let itemSheetFound = false;

  const trnrSheetName = availableSheets.find((name) => {
    const up = name.trim().toUpperCase();
    return up === 'TRNR' || up.includes('TRNR') || up === 'TRAINER' || up.includes('TRAINER') || up === 'ALLENATORE';
  });

  let trainerStatus: TrainerStatus | undefined = undefined;

  if (trnrSheetName) {
    try {
      const escTrnr = trnrSheetName.replace(/'/g, "''");
      const rangeHeld = encodeURIComponent(`'${escTrnr}'!AY4:BO12`);
      const rangeHealing = encodeURIComponent(`'${escTrnr}'!AX16:BF26`);
      const rangeTasca = encodeURIComponent(`'${escTrnr}'!BI16:BO26`);
      const rangeTrainer = encodeURIComponent(`'${escTrnr}'!A1:AZ45`);

      const [resHeld, resHealing, resTasca, tsResult, catalogRes] = await Promise.all([
        fetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${rangeHeld}`, {
          headers: { Authorization: `Bearer ${accessToken}` }
        }),
        fetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${rangeHealing}`, {
          headers: { Authorization: `Bearer ${accessToken}` }
        }),
        fetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${rangeTasca}`, {
          headers: { Authorization: `Bearer ${accessToken}` }
        }),
        fetchTrainerStatusFromSheet(accessToken, spreadsheetId),
        fetchItemCatalogFromSheet(accessToken, spreadsheetId, availableSheets)
      ]);

      const heldRows: string[][] = resHeld.ok ? (await resHeld.json()).values || [] : [];
      const healingRows: string[][] = resHealing.ok ? (await resHealing.json()).values || [] : [];
      const tascaRows: string[][] = resTasca.ok ? (await resTasca.json()).values || [] : [];

      if (tsResult) {
        trainerStatus = tsResult;
      }

      const parsedHeld = parseBorsaFromSheet(heldRows);
      const parsedHealing = parseHealingFromSheet(healingRows);
      const parsedTasca = parseTascaFromSheet(tascaRows);

      const rawAllItems = [...parsedHeld, ...parsedHealing, ...parsedTasca];

      if (catalogRes.catalog && catalogRes.catalog.length > 0) {
        itemCatalog = catalogRes.catalog;
        itemSheetFound = Boolean(catalogRes.sheetTitle);
      }

      let finalItems = rawAllItems;
      if (catalogRes.catalogMap && catalogRes.catalogMap.size > 0) {
        finalItems = enrichBorsaItemsWithCatalog(rawAllItems, catalogRes.catalogMap);
      } else {
        finalItems = rawAllItems.map((it) => ({
          ...it,
          imageUrl: it.imageUrl || getPokeApiItemSpriteUrl(it.name) || undefined
        }));
      }

      if (finalItems.length > 0) {
        borsaItems = finalItems;
        isBorsaFromSheet = true;
      }
    } catch (e) {
      console.warn('Could not fetch TRNR tab sections:', e);
    }
  }

  const now = new Date();
  const timeFormatted = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;

  return {
    spreadsheetName,
    sheetName: targetSheet,
    members: members,
    rawRowsCount: rows.length,
    lastUpdated: timeFormatted,
    pokedexEntries,
    pokelarConfig,
    borsaItems,
    isBorsaFromSheet,
    itemCatalog,
    itemSheetFound,
    trainerStatus
  };
}

/**
 * Parses the "Pokelar" tab in the player's spreadsheet.
 * - Allowed installable modules: BA3:BG11 (rows 2..10, cols 52..58)
 * - Module levels: BH3:BH11 (rows 2..10, col 59)
 * - Installed in Slot 1: V3:AF4 (rows 2..3, cols 21..31)
 * - Installed in Slot 2: V8:AF9 (rows 7..8, cols 21..31)
 * - Installed in Slot 3: V13:AF14 (rows 12..13, cols 21..31)
 */
export function parsePokelarConfigFromSheet(rows: string[][]): PokelarSheetConfig {
  const installableModuleIds: string[] = [];
  const moduleLevels: Record<string, number> = {};
  let dexLevel = 1;

  const KNOWN_MODULES: { id: string; aliases: string[] }[] = [
    { id: 'DEX', aliases: ['DEX', 'POKEDEX', 'POKÉDEX', 'SCANNER DEX', 'MODULO DEX', 'MODULO POKEDEX'] },
    { id: 'REPAIR', aliases: ['REPAIR', 'REP', 'RIPARAZIONE', 'MODULO REPAIR', 'MODULO RIPARAZIONE', 'MODULO REP'] },
    { id: 'RADAR', aliases: ['RADAR', 'RDR', 'MODULO RADAR'] },
    { id: 'MAP', aliases: ['MAP', 'MAPPA', 'CARTOGRAFIA', 'MODULO MAP', 'MODULO MAPPA'] },
    { id: 'SCAN', aliases: ['SCAN', 'SCN', 'SCANSIONE', 'SCANSIONE AMBIENTALE', 'MODULO SCAN'] },
    { id: 'TRACE', aliases: ['TRACE', 'TRC', 'TRACCE', 'TRACCIAMENTO', 'MODULO TRACE'] },
    { id: 'MED', aliases: ['MED', 'MEDICO', 'CURA', 'MEDICAL', 'MODULO MED', 'MODULO MEDICO'] },
    { id: 'CAMERA', aliases: ['CAMERA', 'CAM', 'FOTOCAMERA', 'FOTO', 'MODULO CAM', 'MODULO CAMERA'] },
    { id: 'SONAR', aliases: ['SONAR', 'SNR', 'MODULO SONAR'] },
    { id: 'SPETTROSONDA', aliases: ['SPETTROSONDA', 'SPT', 'SPETTRO', 'SPECTRO', 'GHOST', 'MODULO SPETTROSONDA'] },
    { id: 'COM', aliases: ['COM', 'COMUNICAZIONE', 'RADIO', 'MODULO COM'] },
    { id: 'CHRONO', aliases: ['CHRONO', 'CRONO', 'MODULO CRONO'] },
    { id: 'ENV', aliases: ['ENV', 'METEO', 'CLIMA', 'MODULO METEO'] },
    { id: 'BALL', aliases: ['BALL', 'BALLSYNC', 'MODULO BALL'] },
  ];

  const identifyModuleInText = (text: string): string | null => {
    const clean = text.trim().toUpperCase();
    if (!clean || clean === '-' || clean === 'VUOTO' || clean === 'NESSUNO') return null;
    // 1. Exact match against id or alias
    for (const mod of KNOWN_MODULES) {
      if (clean === mod.id || mod.aliases.some((a) => clean === a)) {
        return mod.id;
      }
    }
    // 2. Contains match with boundary check
    for (const mod of KNOWN_MODULES) {
      if (mod.aliases.some((a) => clean.includes(a))) {
        return mod.id;
      }
    }
    return null;
  };

  const BLACK_MODULE_PHRASES = [
    'MODULO NERO',
    'CHIP NERO',
    'MODULO ROCKET',
    'BLACK MODULE',
    'UNITA NERA',
    'UNITÀ NERA'
  ];

  const isBlackModuleCell = (text: string): boolean => {
    const clean = text.trim().toUpperCase().replace(/\s+/g, ' ');
    if (!clean || clean === '-' || clean === 'VUOTO' || clean === 'NESSUNO') return false;
    if (clean === 'NERO' || clean === 'ROCKET') return true;
    return BLACK_MODULE_PHRASES.some((phrase) => clean.includes(phrase));
  };

  // 1. Read Installed Modules in the 3 Slots:
  // Slot 1: V3:AF4 (rows 2..3, cols 21..31)
  let slot1 = '';
  for (let r = 2; r <= Math.min(3, rows.length - 1); r++) {
    const row = rows[r] || [];
    for (let c = 21; c <= Math.min(31, row.length - 1); c++) {
      const cellStr = String(row[c] || '');
      if (isBlackModuleCell(cellStr)) { slot1 = 'NERO'; break; }
      const found = identifyModuleInText(cellStr);
      if (found) { slot1 = found; break; }
    }
    if (slot1) break;
  }

  // Slot 2: V8:AF9 (rows 7..8, cols 21..31)
  let slot2 = '';
  for (let r = 7; r <= Math.min(8, rows.length - 1); r++) {
    const row = rows[r] || [];
    for (let c = 21; c <= Math.min(31, row.length - 1); c++) {
      const cellStr = String(row[c] || '');
      if (isBlackModuleCell(cellStr)) { slot2 = 'NERO'; break; }
      const found = identifyModuleInText(cellStr);
      if (found) { slot2 = found; break; }
    }
    if (slot2) break;
  }

  // Slot 3: V13:AF14 (rows 12..13, cols 21..31)
  let slot3 = '';
  for (let r = 12; r <= Math.min(13, rows.length - 1); r++) {
    const row = rows[r] || [];
    for (let c = 21; c <= Math.min(31, row.length - 1); c++) {
      const cellStr = String(row[c] || '');
      if (isBlackModuleCell(cellStr)) { slot3 = 'NERO'; break; }
      const found = identifyModuleInText(cellStr);
      if (found) { slot3 = found; break; }
    }
    if (slot3) break;
  }

  // 2. Read Installable Modules list from BA3:BG11 and Levels from BH3:BH11:
  // Rows 3 to 11 are 0-indexed rows 2 to 10
  // Cols BA to BG are indices 52 to 58
  // Col BH is index 59
  let hasBlackModule = false;
  let blackModuleLevel = 1;

  for (let r = 2; r <= Math.min(10, rows.length - 1); r++) {
    const row = rows[r] || [];
    let matchedMod: string | null = null;
    let matchedBlackInRow = false;

    for (let c = 52; c <= Math.min(58, row.length - 1); c++) {
      const cellVal = String(row[c] || '');
      if (isBlackModuleCell(cellVal)) {
        matchedBlackInRow = true;
        break;
      }
      const m = identifyModuleInText(cellVal);
      if (m) {
        matchedMod = m;
        break;
      }
    }

    // Read level from col BH (index 59)
    let lvl = 1;
    const bhCell = String(row[59] || '').trim().toUpperCase();
    const matchLv = bhCell.match(/(?:LIVELLO|LIV\.?|LV\.?|LEVEL)?\s*([1-3])/i);
    if (matchLv && matchLv[1]) {
      lvl = parseInt(matchLv[1], 10);
    }

    if (matchedBlackInRow) {
      hasBlackModule = true;
      blackModuleLevel = lvl;
      moduleLevels['NERO'] = lvl;
      continue;
    }

    if (matchedMod) {
      if (!installableModuleIds.includes(matchedMod)) {
        installableModuleIds.push(matchedMod);
      }

      moduleLevels[matchedMod] = lvl;
      if (matchedMod === 'REPAIR') moduleLevels['REP'] = lvl;
      if (matchedMod === 'CAMERA') moduleLevels['CAM'] = lvl;
      if (matchedMod === 'SPETTROSONDA') moduleLevels['SPT'] = lvl;
      if (matchedMod === 'DEX') {
        dexLevel = lvl;
      }
    }
  }

  // 3. Fallback scan across full sheet if BA3:BG11 had no modules at all
  if (installableModuleIds.length === 0 && !hasBlackModule) {
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r] || [];
      const rowStr = row.join(' ').toUpperCase();
      if ((rowStr.includes('INSTALLABIL') || rowStr.includes('MODUL')) && rowStr.includes('LIVELL') && r === 0) {
        continue;
      }

      for (const mod of KNOWN_MODULES) {
        const isMatch = row.some((cell) => {
          const c = String(cell || '').trim().toUpperCase();
          return mod.aliases.includes(c) || c === mod.id || c.startsWith(`MODULO ${mod.id}`);
        });

        if (isMatch) {
          if (!installableModuleIds.includes(mod.id)) {
            installableModuleIds.push(mod.id);
          }

          let lvl = 1;
          for (const cell of row) {
            const c = String(cell || '').trim().toUpperCase();
            const matchLv = c.match(/(?:LIVELLO|LIV\.?|LV\.?|LEVEL)?\s*([1-3])/i);
            if (matchLv && matchLv[1]) {
              lvl = parseInt(matchLv[1], 10);
              break;
            }
          }
          moduleLevels[mod.id] = lvl;
          if (mod.id === 'DEX') {
            dexLevel = lvl;
          }
        }
      }
    }
  }

  return {
    installableModuleIds,
    moduleLevels,
    dexLevel,
    rawRowsCount: rows.length,
    installedSlots: [slot1, slot2, slot3],
    hasBlackModule,
    blackModuleLevel
  };
}

/**
 * Standalone lightweight fetcher for the "Pokelar" tab config so the app can auto-sync
 * module unlocks (including secret "Modulo Nero") on session reload.
 */
export async function fetchPokelarConfigFromSheet(
  accessToken: string | null,
  spreadsheetId: string
): Promise<PokelarSheetConfig | undefined> {
  const token = accessToken || (await getAccessToken());
  if (!token || !spreadsheetId) return undefined;

  try {
    const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?fields=sheets.properties.title`;
    const metaRes = await fetch(metaUrl, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!metaRes.ok) return undefined;

    const metaJson = await metaRes.json();
    const availableSheets: string[] = (metaJson.sheets || []).map(
      (s: any) => s.properties?.title || ''
    );
    const pokelarSheetName = availableSheets.find((name) => {
      const up = name.trim().toUpperCase();
      return up === 'POKELAR' || up === 'POKÉLAR' || up.includes('POKELAR') || up.includes('POKÉLAR');
    });
    if (!pokelarSheetName) return undefined;

    const escPokelar = pokelarSheetName.replace(/'/g, "''");
    const pokelarRange = encodeURIComponent(`'${escPokelar}'!A1:BZ50`);
    const pokelarUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${pokelarRange}`;
    const pokelarRes = await fetch(pokelarUrl, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!pokelarRes.ok) return undefined;

    const pokelarData = await pokelarRes.json();
    const pRows: string[][] = pokelarData.values || [];
    if (pRows.length === 0) return undefined;
    return parsePokelarConfigFromSheet(pRows);
  } catch (err) {
    console.warn('Could not auto-fetch Pokelar config from sheet:', err);
    return undefined;
  }
}

/**
 * Checks whether the player possesses the secret "Modulo Nero" either in their "Pokelar" sheet
 * or in their TRNR inventory ("BORSA" / "TASCA" with quantity > 0).
 */
export function hasSecretBlackModule(
  pokelarConfig?: PokelarSheetConfig,
  borsaItems?: BorsaItem[]
): boolean {
  if (pokelarConfig?.hasBlackModule) {
    return true;
  }

  if (borsaItems && borsaItems.length > 0) {
    for (const item of borsaItems) {
      const normName = String(item.name || '')
        .trim()
        .toUpperCase()
        .replace(/\s+/g, ' ');
      if (!normName) continue;

      const isBlackItem =
        normName.includes('MODULO NERO') ||
        normName.includes('CHIP NERO') ||
        normName.includes('MODULO ROCKET') ||
        normName === 'BLACK MODULE';

      if (isBlackItem) {
        const qtyNum =
          typeof item.quantity === 'number'
            ? item.quantity
            : parseInt(String(item.quantity || '1'), 10);
        if (isNaN(qtyNum) || qtyNum > 0) {
          return true;
        }
      }
    }
  }

  return false;
}

const GEN_START_IDS = [1, 152, 252, 387, 494, 650, 722, 810, 906];
const GEN_END_IDS = [151, 251, 386, 493, 649, 721, 809, 905, 1025];

// Expected starting column indices for each generation (0-indexed):
// Col A is empty (0)
// Gen 1 (Kanto): B, C, D, E (index 1)
// F is separator (index 5)
// Gen 2 (Johto): G, H, I, J (index 6)
// K is separator (index 10)
// Gen 3 (Hoenn): L, M, N, O (index 11)
// P is separator (index 15)
// Gen 4 (Sinnoh): Q, R, S, T (index 16)
// U is separator (index 20)
// Gen 5 (Unova): V, W, X, Y (index 21)
// Z is separator (index 25)
// Gen 6 (Kalos): AA, AB, AC, AD (index 26)
// AE is separator (index 30)
// Gen 7 (Alola): AF, AG, AH, AI (index 31)
// AJ is separator (index 35)
// Gen 8 (Galar): AK, AL, AM, AN (index 36)
// AO is separator (index 40)
// Gen 9 (Paldea): AP, AQ, AR, AS (index 41)
const DEFAULT_GEN_START_COLS = [1, 6, 11, 16, 21, 26, 31, 36, 41];

/**
 * Parses the Pokédex sheet rows.
 * Supports:
 * 1. User's specific multi-column layout:
 *    Col A empty, Gen 1: B-E, Gen 2: G-J, Gen 3: L-O, Gen 4: Q-T, Gen 5: V-Y, Gen 6: AA-AD, Gen 7: AF-AI, Gen 8: AK-AN, Gen 9: AP-AS.
 * 2. Dynamically locates each generation by header text or start Pokémon name/ID (supports 1 or 2 empty separator columns).
 * 3. Linear single table fallback.
 * Always returns all 1025 Pokémon with their respective seen/caught status.
 */
export function parsePokedexFromSheet(rows: string[][]): PokedexEntry[] {
  if (!rows || rows.length < 2) return DEFAULT_POKEDEX_ENTRIES;

  const statusMap = new Map<number, { seen: boolean; caught: boolean }>();

  const isTruthy = (v: any): boolean => {
    if (v === true || v === 1) return true;
    if (!v || v === false || v === 0) return false;
    const clean = String(v).trim().toUpperCase();
    return ['TRUE', '1', 'X', 'V', 'C', 'SI', 'SÌ', 'YES', 'CHECK', '✓', '✔', 'VERO', 'VISTO', 'CATTURATO'].includes(clean);
  };

  const GEN_NAMES = ['KANTO', 'JOHTO', 'HOENN', 'SINNOH', 'UNOVA', 'KALOS', 'ALOLA', 'GALAR', 'PALDEA'];

  // Identify column indices for each of the 9 generations
  const genColIndices: number[] = [];
  for (let g = 0; g < 9; g++) {
    let foundCol = -1;
    const genNum = g + 1;
    const genName = GEN_NAMES[g];
    const firstId = GEN_START_IDS[g];
    const firstPkmn = ALL_1025_POKEMON.find((p) => p.id === firstId);
    const firstDexNum = firstPkmn?.dexNumber || '';
    const firstName = firstPkmn?.name.toUpperCase() || '';

    // Search header rows (rows 0..3)
    for (let r = 0; r < Math.min(rows.length, 4); r++) {
      const row = rows[r];
      if (!row) continue;
      for (let c = 0; c < row.length; c++) {
        const val = String(row[c] || '').toUpperCase().trim();
        if (
          val.includes(`GEN ${genNum}`) ||
          val.includes(`GEN.${genNum}`) ||
          val.includes(`GENERAZIONE ${genNum}`) ||
          (val.includes(genName) && !val.includes('NOME'))
        ) {
          foundCol = c;
          break;
        }
      }
      if (foundCol !== -1) break;
    }

    // Search top data rows for first pokemon dex number (#001, #152, etc.) or name
    if (foundCol === -1) {
      for (let r = 0; r < Math.min(rows.length, 8); r++) {
        const row = rows[r];
        if (!row) continue;
        for (let c = 0; c < row.length; c++) {
          const val = String(row[c] || '').trim().toUpperCase();
          if (val === firstDexNum || val === `#${firstId}` || val === String(firstId)) {
            foundCol = c;
            break;
          }
          if (val === firstName) {
            foundCol = Math.max(0, c - 1);
            break;
          }
        }
        if (foundCol !== -1) break;
      }
    }

    // Fallback to expected starting column
    if (foundCol === -1) {
      foundCol = DEFAULT_GEN_START_COLS[g];
    }
    genColIndices.push(foundCol);
  }

  // Parse each generation block
  for (let g = 0; g < 9; g++) {
    const startCol = genColIndices[g];
    let headerRowIdx = 1;
    let dexOffset = 0;
    let nameOffset = 1;
    let seenOffset = 2;
    let caughtOffset = 3;

    // Detect internal column offsets (#, Nome, Visto, Catturato)
    for (let r = 0; r < Math.min(rows.length, 4); r++) {
      const row = rows[r];
      if (!row) continue;
      for (let off = 0; off < 4; off++) {
        const colIdx = startCol + off;
        if (colIdx >= row.length) continue;
        const cell = String(row[colIdx] || '').trim().toUpperCase();
        if (cell.includes('VIST') || cell === 'V' || cell.includes('SEEN')) seenOffset = off;
        if (cell.includes('CATT') || cell === 'C' || cell.includes('CAUGHT') || cell.includes('PRESO')) caughtOffset = off;
        if (cell.includes('NOME') || cell.includes('NAME') || cell.includes('SPECIE') || cell.includes('POKEMON')) nameOffset = off;
        if (cell === '#' || cell === 'NO.' || cell === 'NUM' || cell === 'DEX') dexOffset = off;
      }
      if (
        row[startCol] &&
        (String(row[startCol]).toUpperCase().includes('GEN') ||
          String(row[startCol]).toUpperCase() === '#' ||
          String(row[startCol]).toUpperCase().includes('KANTO'))
      ) {
        headerRowIdx = r;
      }
    }

    const genStartId = GEN_START_IDS[g];
    const genEndId = GEN_END_IDS[g];

    for (let r = headerRowIdx + 1; r < rows.length; r++) {
      const row = rows[r];
      if (!row || row.length <= startCol) continue;

      const rawDex = String(row[startCol + dexOffset] || '').trim();
      const rawName = String(row[startCol + nameOffset] || '').trim();
      const rawSeen = row[startCol + seenOffset];
      const rawCaught = row[startCol + caughtOffset];

      // If completely empty cell group, skip
      if (!rawDex && !rawName && rawSeen === undefined && rawCaught === undefined) continue;

      // Skip header row if repeated
      const cleanDex = rawDex.toUpperCase().trim();
      const cleanName = rawName.toUpperCase().trim();
      if (
        cleanName === 'NOME' ||
        cleanName === 'NAME' ||
        cleanDex === '#' ||
        cleanDex === 'NO.' ||
        cleanDex === 'DEX' ||
        cleanDex.startsWith('GEN ')
      ) {
        continue;
      }

      // Identify which Pokémon ID this corresponds to
      let targetId = -1;
      const numMatch = rawDex.match(/\d+/);
      if (numMatch) {
        const parsedDex = parseInt(numMatch[0], 10);
        if (!isNaN(parsedDex) && parsedDex >= 1 && parsedDex <= 1025) {
          targetId = parsedDex;
        }
      }
      if (targetId === -1 && rawName) {
        const found = ALL_1025_POKEMON.find(
          (p) =>
            p.name.toLowerCase() === rawName.toLowerCase() ||
            p.name.toLowerCase().replace(/[\s-]/g, '') === rawName.toLowerCase().replace(/[\s-]/g, '')
        );
        if (found) targetId = found.id;
      }
      // If still not identified, fallback to row offset in generation
      if (targetId === -1) {
        const rowOffset = r - (headerRowIdx + 1);
        if (genStartId + rowOffset <= genEndId) {
          targetId = genStartId + rowOffset;
        }
      }

      if (targetId !== -1) {
        const caught = isTruthy(rawCaught);
        const seen = caught || isTruthy(rawSeen);
        statusMap.set(targetId, { seen, caught });
      }
    }
  }

  // Linear single-table fallback if multi-gen found very few
  if (statusMap.size < 5) {
    let headerRowIdx = 0;
    let dexCol = 0,
      nameCol = 1,
      seenCol = 2,
      caughtCol = 3;

    for (let r = 0; r < Math.min(rows.length, 5); r++) {
      const row = rows[r];
      if (!row) continue;
      for (let c = 0; c < row.length; c++) {
        const cell = String(row[c] || '').trim().toUpperCase();
        if (cell.includes('DEX') || cell === '#' || cell.includes('NUM')) dexCol = c;
        if (cell.includes('NAME') || cell.includes('POKEMON')) nameCol = c;
        if (cell.includes('SEEN') || cell.includes('VISTO')) seenCol = c;
        if (cell.includes('CAUGHT') || cell.includes('CATTURATO')) caughtCol = c;
      }
    }

    for (let r = headerRowIdx + 1; r < rows.length; r++) {
      const row = rows[r];
      if (!row) continue;
      const rawDex = String(row[dexCol] || '').trim();
      const rawName = String(row[nameCol] || '').trim();
      const rawSeen = String(row[seenCol] || '').trim();
      const rawCaught = String(row[caughtCol] || '').trim();

      const parsedDex = parseInt(rawDex.replace('#', ''), 10);
      let targetId = -1;
      if (!isNaN(parsedDex)) targetId = parsedDex;
      else if (rawName) {
        const found = ALL_1025_POKEMON.find((p) => p.name.toLowerCase() === rawName.toLowerCase());
        if (found) targetId = found.id;
      }

      if (targetId !== -1) {
        const caught = isTruthy(rawCaught);
        const seen = caught || isTruthy(rawSeen);
        statusMap.set(targetId, { seen, caught });
      }
    }
  }

  // Construct final 1025 list with updated seen & caught
  return ALL_1025_POKEMON.map((p) => {
    const st = statusMap.get(p.id);
    return {
      dexNumber: p.dexNumber,
      name: p.name,
      types: 'Standard',
      seen: st ? st.seen : false,
      caught: st ? st.caught : false,
      gen: p.gen
    };
  });
}

/**
 * Creates and initializes a complete 1025 Pokémon Pokédex sheet tab in the user's spreadsheet,
 * structured exactly as requested:
 * - Col A is empty
 * - Gen 1 (Kanto): Colonne B, C, D, E (#, Nome, Visto, Catturato)
 * - Col F: vuota
 * - Gen 2 (Johto): Colonne G, H, I, J (#, Nome, Visto, Catturato)
 * - Col K: vuota
 * - Gen 3 (Hoenn): Colonne L, M, N, O (#, Nome, Visto, Catturato)
 * - Col P: vuota
 * - Gen 4 (Sinnoh): Colonne Q, R, S, T (#, Nome, Visto, Catturato)
 * - Col U: vuota
 * - Gen 5 (Unova): Colonne V, W, X, Y (#, Nome, Visto, Catturato)
 * - Col Z: vuota
 * - Gen 6 (Kalos): Colonne AA, AB, AC, AD (#, Nome, Visto, Catturato)
 * - Col AE: vuota
 * - Gen 7 (Alola): Colonne AF, AG, AH, AI (#, Nome, Visto, Catturato)
 * - Col AJ: vuota
 * - Gen 8 (Galar): Colonne AK, AL, AM, AN (#, Nome, Visto, Catturato)
 * - Col AO: vuota
 * - Gen 9 (Paldea): Colonne AP, AQ, AR, AS (#, Nome, Visto, Catturato)
 *
 * Range: 'POKEDEX'!A1:AS160
 */
export async function create1025PokedexSheetInSpreadsheet(
  accessToken: string,
  spreadsheetId: string
): Promise<boolean> {
  const cleanId = extractSpreadsheetId(spreadsheetId);
  if (!cleanId || !accessToken) return false;

  const GEN_LABELS = [
    'GEN 1 (KANTO)',
    'GEN 2 (JOHTO)',
    'GEN 3 (HOENN)',
    'GEN 4 (SINNOH)',
    'GEN 5 (UNOVA)',
    'GEN 6 (KALOS)',
    'GEN 7 (ALOLA)',
    'GEN 8 (GALAR)',
    'GEN 9 (PALDEA)'
  ];

  // Build row 1: Gen category labels
  // Col A: empty ('')
  const row1: string[] = [''];
  for (let g = 0; g < 9; g++) {
    row1.push(GEN_LABELS[g], '', '', '');
    if (g < 8) {
      row1.push(''); // Separator column between generations
    }
  }

  // Build row 2: Sub-headers (#, Nome, Visto, Catturato)
  // Col A: empty ('')
  const row2: string[] = [''];
  for (let g = 0; g < 9; g++) {
    row2.push('#', 'Nome', 'Visto', 'Catturato');
    if (g < 8) {
      row2.push(''); // Separator column between generations
    }
  }

  // Build data rows (up to max pokemon in a generation: 156 in Gen 5)
  const maxGenCount = 156;
  const dataRows: string[][] = [];

  for (let r = 0; r < maxGenCount; r++) {
    const rowData: string[] = ['']; // Col A empty
    for (let g = 0; g < 9; g++) {
      const startId = GEN_START_IDS[g];
      const endId = GEN_END_IDS[g];
      const currentId = startId + r;
      if (currentId <= endId) {
        const pkmn = ALL_1025_POKEMON.find((p) => p.id === currentId);
        if (pkmn) {
          rowData.push(pkmn.dexNumber, pkmn.name, 'FALSE', 'FALSE');
        } else {
          rowData.push('', '', '', '');
        }
      } else {
        rowData.push('', '', '', '');
      }

      if (g < 8) {
        rowData.push(''); // Separator column between generations
      }
    }
    dataRows.push(rowData);
  }

  const allRows = [row1, row2, ...dataRows];

  // Create sheet tab named 'POKEDEX' if not present
  await ensureSheetExists(accessToken, cleanId, 'POKEDEX');

  // Write values into POKEDEX tab: range A1:AS160 (Col A to AS)
  const rangeStr = "'POKEDEX'!A1:AS160";
  const range = encodeURIComponent(rangeStr);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values/${range}?valueInputOption=USER_ENTERED`;

  const res = await fetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      range: rangeStr,
      majorDimension: 'ROWS',
      values: allRows
    })
  });

  return res.ok;
}

/**
 * Converts a 1-based generation number (1-9) to column letters:
 * Gen 1: B (col 2) -> Seen is D, Caught is E
 * Gen 2: G (col 7) -> Seen is I, Caught is J
 * Gen 3: L (col 12) -> Seen is N, Caught is O
 * Gen 4: Q (col 17) -> Seen is S, Caught is T
 * Gen 5: V (col 22) -> Seen is X, Caught is Y
 * Gen 6: AA (col 27) -> Seen is AC, Caught is AD
 * Gen 7: AF (col 32) -> Seen is AH, Caught is AI
 * Gen 8: AK (col 37) -> Seen is AM, Caught is AN
 * Gen 9: AP (col 42) -> Seen is AR, Caught is AS
 */
function getGenSeenCaughtCols(genNum: number): { seenCol: string; caughtCol: string } {
  const map: Record<number, { seenCol: string; caughtCol: string }> = {
    1: { seenCol: 'D', caughtCol: 'E' },
    2: { seenCol: 'I', caughtCol: 'J' },
    3: { seenCol: 'N', caughtCol: 'O' },
    4: { seenCol: 'S', caughtCol: 'T' },
    5: { seenCol: 'X', caughtCol: 'Y' },
    6: { seenCol: 'AC', caughtCol: 'AD' },
    7: { seenCol: 'AH', caughtCol: 'AI' },
    8: { seenCol: 'AM', caughtCol: 'AN' },
    9: { seenCol: 'AR', caughtCol: 'AS' },
  };
  return map[genNum] || { seenCol: 'D', caughtCol: 'E' };
}

/**
 * Finds the exact sheet title for Pokédex in the workbook ('POKEDEX', 'POKÉDEX', 'Pokedex', 'Pokédex')
 */
async function detectPokedexSheetTitle(token: string, spreadsheetId: string): Promise<string> {
  try {
    const metaRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=sheets.properties.title`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (metaRes.ok) {
      const meta = await metaRes.json();
      const titles: string[] = (meta.sheets || []).map((s: any) => s.properties?.title || '');
      const match = titles.find((t) => {
        const up = t.trim().toUpperCase();
        return up === 'POKEDEX' || up === 'POKÉDEX' || up.includes('POKEDEX') || up.includes('POKÉDEX');
      });
      if (match) return match;
    }
  } catch {
    // fallback
  }
  return 'POKEDEX';
}

/**
 * Synchronizes an individual Pokémon's seen / caught status directly into the Google Sheet's 'POKEDEX' tab.
 * Dynamically locates the Pokémon row based on its generation and index (Row = 3 + offset in Gen, since Row 1 is Gen headers, Row 2 is columns).
 */
export async function syncPokedexEntryToSheet(
  accessToken: string | null | undefined,
  spreadsheetId: string | null | undefined,
  dexNumber: string,
  seen: boolean,
  caught: boolean
): Promise<boolean> {
  try {
    const cleanId = extractSpreadsheetId(spreadsheetId || '');
    if (!cleanId) return false;
    let token = accessToken;
    if (!token) {
      token = await getAccessToken();
    }
    if (!token) return false;

    const idNum = parseInt(dexNumber.replace('#', ''), 10);
    if (isNaN(idNum) || idNum < 1 || idNum > 1025) return false;

    // Identify generation
    let gen = 1;
    let offsetInGen = 0;
    for (let g = 0; g < 9; g++) {
      if (idNum >= GEN_START_IDS[g] && idNum <= GEN_END_IDS[g]) {
        gen = g + 1;
        offsetInGen = idNum - GEN_START_IDS[g];
        break;
      }
    }

    // Row in multi-gen sheet: Row 1 = Headers, Row 2 = Column titles, Row 3 = First Pokémon of Gen
    const rowIndex = 3 + offsetInGen;
    const { seenCol, caughtCol } = getGenSeenCaughtCols(gen);

    const sheetTitle = await detectPokedexSheetTitle(token, cleanId);
    const rangeStr = `'${sheetTitle.replace(/'/g, "''")}'!${seenCol}${rowIndex}:${caughtCol}${rowIndex}`;
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values/${encodeURIComponent(rangeStr)}?valueInputOption=USER_ENTERED`;

    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        range: rangeStr,
        majorDimension: 'ROWS',
        values: [[seen ? 'TRUE' : 'FALSE', caught ? 'TRUE' : 'FALSE']]
      })
    });

    return res.ok;
  } catch (err) {
    console.warn('Error syncing pokedex entry to sheet:', err);
    return false;
  }
}

/**
 * Pulls the latest Pokédex data from the Google Sheet and returns updated PokedexEntry[].
 */
export async function pullPokedexFromSpreadsheet(
  accessToken: string | null | undefined,
  spreadsheetId: string | null | undefined
): Promise<PokedexEntry[] | null> {
  try {
    const cleanId = extractSpreadsheetId(spreadsheetId || '');
    if (!cleanId) return null;
    let token = accessToken;
    if (!token) {
      token = await getAccessToken();
    }
    if (!token) return null;

    const sheetTitle = await detectPokedexSheetTitle(token, cleanId);
    const range = encodeURIComponent(`'${sheetTitle.replace(/'/g, "''")}'!A1:AS180`);
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values/${range}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` }
    });

    if (res.ok) {
      const data = await res.json();
      const rows: string[][] = data.values || [];
      if (rows.length > 1) {
        return parsePokedexFromSheet(rows);
      }
    }
    return null;
  } catch (err) {
    console.warn('Error pulling Pokedex from sheet:', err);
    return null;
  }
}

// ==========================================
// TIRI (DICE LOGS) & COM SHEET INTEGRATION
// ==========================================

export interface DiceRollLogEntry {
  timestamp: string;
  actionName: string;
  diceCount: number;
  results: number[];
  successes: number;
  outcome: string;
}

export interface ComMessage {
  id?: string;
  channel: string; // "Ch 1: Base Silph" | "Ch 2: Zona di Scavo" | "Ch 3: Emergenza SOS" | "Ch 4: Frequenza Libera"
  sender: string;
  message: string;
  time: string;
}

/**
 * Checks if a sheet exists in the spreadsheet, and if not, creates it via batchUpdate.
 * Optionally writes headers and default initial rows.
 */
export async function ensureSheetExists(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
  headers?: string[],
  initialRows?: string[][]
): Promise<boolean> {
  const cleanId = extractSpreadsheetId(spreadsheetId);
  if (!cleanId) return false;
  let token = accessToken;
  if (!token) {
    const cached = await getAccessToken();
    if (cached) token = cached;
  }
  if (!token) return false;

  // 1. Fetch metadata to inspect existing tabs
  const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}?fields=sheets.properties(sheetId,title)`;
  const metaRes = await fetch(metaUrl, {
    headers: { Authorization: `Bearer ${token}` }
  });

  if (!metaRes.ok) {
    console.warn('Could not inspect spreadsheet metadata:', metaRes.status);
    return false;
  }

  const metaData = await metaRes.json();
  const existingSheets: string[] = (metaData.sheets || []).map((s: any) => s.properties?.title || '');
  const found = existingSheets.some((title) => title.trim().toUpperCase() === sheetTitle.trim().toUpperCase());

  if (found) {
    return true; // Already exists
  }

  // 2. Create the sheet
  const createUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}:batchUpdate`;
  const createRes = await fetch(createUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      requests: [
        {
          addSheet: {
            properties: {
              title: sheetTitle
            }
          }
        }
      ]
    })
  });

  if (!createRes.ok) {
    console.warn(`Failed to create sheet "${sheetTitle}":`, await createRes.text());
    return false;
  }

  // 3. Write headers and initial rows if provided directly at A1
  if (headers && headers.length > 0) {
    const allRows = [headers, ...(initialRows || [])];
    const escTitle = sheetTitle.replace(/'/g, "''");
    const range = encodeURIComponent(`'${escTitle}'!A1`);
    const updateUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values/${range}?valueInputOption=USER_ENTERED`;
    await fetch(updateUrl, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        values: allRows
      })
    }).catch((e) => console.warn(`Failed writing headers to "${sheetTitle}":`, e));
  }

  return true;
}

/**
 * Appends a dice roll log to the "Tiri" sheet in the user's connected Google Sheet
 */
export async function logDiceRollToSheet(
  accessToken: string | null | undefined,
  spreadsheetId: string,
  roll: DiceRollLogEntry
): Promise<boolean> {
  try {
    const cleanId = extractSpreadsheetId(spreadsheetId);
    if (!cleanId) return false;
    let token = accessToken;
    if (!token) {
      const cached = await getAccessToken();
      if (cached) token = cached;
    }
    if (!token) return false;

    const headers = ['Data e Ora', 'Modulo / Azione', 'Dadi Lanciati', 'Risultati (D6)', 'Successi (4-6)', 'Esito'];
    await ensureSheetExists(token, cleanId, 'Tiri', headers);

    const escTitle = 'Tiri'.replace(/'/g, "''");
    const range = encodeURIComponent(`'${escTitle}'!A1`);
    const appendUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values/${range}:append?valueInputOption=USER_ENTERED`;
    
    const row = [
      roll.timestamp,
      roll.actionName,
      roll.diceCount,
      roll.results.join(', '),
      roll.successes,
      roll.outcome
    ];

    const res = await fetch(appendUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        values: [row]
      })
    });

    return res.ok;
  } catch (err) {
    console.warn('Error logging roll to Google Sheets "Tiri":', err);
    return false;
  }
}

/**
 * Default initial messages for COM radio across the 4 specified channels
 */
export const DEFAULT_COM_MESSAGES: ComMessage[] = [
  {
    channel: 'Ch 1: Base Silph',
    sender: 'Centrale Silph Co.',
    message: 'Tutto ok. Buona caccia! Mantenete i PokéLar sincronizzati sulle frequenze operative del modulo COM.',
    time: '14:18'
  },
  {
    channel: 'Ch 2: Zona di Scavo',
    sender: 'Squadra Archeo',
    message: 'Scavi in corso nel settore antico. Rilevata formazione geologica insolita.',
    time: '11:05'
  },
  {
    channel: 'Ch 3: Emergenza SOS',
    sender: 'Centrale Soccorsi',
    message: 'Canale di emergenza attivo. Riferire coordinate in caso di minaccia wild.',
    time: '09:30'
  },
  {
    channel: 'Ch 4: Frequenza Libera',
    sender: 'Ranger Kanto',
    message: 'Segnale chiaro. Frequenza libera attiva per comunicazioni sul campo tra allenatori.',
    time: '08:15'
  }
];

/**
 * Fetches radio messages from the "COM" sheet (columns: Canale Radio, Soggetto, Messaggio, Orario)
 * If the sheet does not exist, creates it and seeds with initial messages for the 4 channels.
 */
export async function fetchComMessagesFromSheet(
  accessToken: string | null | undefined,
  spreadsheetId: string
): Promise<ComMessage[]> {
  try {
    const cleanId = extractSpreadsheetId(spreadsheetId);
    if (!cleanId) return DEFAULT_COM_MESSAGES;
    let token = accessToken;
    if (!token) {
      const cached = await getAccessToken();
      if (cached) token = cached;
    }
    if (!token) return DEFAULT_COM_MESSAGES;

    const headers = ['Canale Radio', 'Soggetto', 'Messaggio', 'Orario'];
    const initialRows = DEFAULT_COM_MESSAGES.map((m) => [m.channel, m.sender, m.message, m.time]);
    
    // Ensure sheet "COM" exists
    await ensureSheetExists(token, cleanId, 'COM', headers, initialRows);

    const rangeQuery = encodeURIComponent("'COM'!A1:D300");
    const valuesUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values/${rangeQuery}`;
    const valuesRes = await fetch(valuesUrl, {
      headers: { Authorization: `Bearer ${token}` }
    });

    if (!valuesRes.ok) {
      return DEFAULT_COM_MESSAGES;
    }

    const data = await valuesRes.json();
    const rows: string[][] = data.values || [];

    if (rows.length <= 1) {
      return DEFAULT_COM_MESSAGES;
    }

    // Identify columns from header row
    const headerRow = rows[0].map((c) => String(c || '').trim().toUpperCase());
    let chCol = headerRow.findIndex((c) => c.includes('CANALE') || c.includes('CHANNEL'));
    let senderCol = headerRow.findIndex((c) => c.includes('SOGGETTO') || c.includes('MITTENTE') || c.includes('SENDER'));
    let msgCol = headerRow.findIndex((c) => c.includes('MESSAGGIO') || c.includes('MESSAGE') || c.includes('TESTO'));
    let timeCol = headerRow.findIndex((c) => c.includes('ORARIO') || c.includes('ORA') || c.includes('TIME'));

    if (chCol === -1) chCol = 0;
    if (senderCol === -1) senderCol = 1;
    if (msgCol === -1) msgCol = 2;
    if (timeCol === -1) timeCol = 3;

    const messages: ComMessage[] = [];
    for (let r = 1; r < rows.length; r++) {
      const row = rows[r];
      const msgText = String(row[msgCol] || '').trim();
      if (!msgText) continue;

      messages.push({
        channel: String(row[chCol] || 'Ch 1: Base Silph').trim(),
        sender: String(row[senderCol] || 'Anonimo').trim(),
        message: msgText,
        time: String(row[timeCol] || '--:--').trim()
      });
    }

    return messages.length > 0 ? messages : DEFAULT_COM_MESSAGES;
  } catch (err) {
    console.warn('Error fetching COM messages from sheet:', err);
    return DEFAULT_COM_MESSAGES;
  }
}

/**
 * Appends a new radio message to the "COM" sheet on Google Sheets
 */
export async function sendComMessageToSheet(
  accessToken: string | null | undefined,
  spreadsheetId: string,
  msg: ComMessage
): Promise<boolean> {
  try {
    const cleanId = extractSpreadsheetId(spreadsheetId);
    if (!cleanId) return false;
    let token = accessToken;
    if (!token) {
      const cached = await getAccessToken();
      if (cached) token = cached;
    }
    if (!token) return false;

    const headers = ['Canale Radio', 'Soggetto', 'Messaggio', 'Orario'];
    await ensureSheetExists(token, cleanId, 'COM', headers);

    const escTitle = 'COM'.replace(/'/g, "''");
    const range = encodeURIComponent(`'${escTitle}'!A1`);
    const appendUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values/${range}:append?valueInputOption=USER_ENTERED`;
    const row = [msg.channel, msg.sender, msg.message, msg.time];

    const res = await fetch(appendUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        values: [row]
      })
    });

    return res.ok;
  } catch (err) {
    console.warn('Error sending COM message to sheet:', err);
    return false;
  }
}

/**
 * Converts a 0-based column index to Sheets column letters (0 -> A, 25 -> Z, 26 -> AA, 50 -> AY, 53 -> BB, etc.)
 */
export function colIndexToLetter(colIndex: number): string {
  let temp = colIndex;
  let letter = '';
  while (temp >= 0) {
    letter = String.fromCharCode((temp % 26) + 65) + letter;
    temp = Math.floor(temp / 26) - 1;
  }
  return letter;
}

/**
 * Parses the "Item" sheet tab from the user's connected spreadsheet.
 * Intelligently scans columns for Name, Description/Effect, Category, Image/Sprite, and Cost.
 */
export function parseItemCatalogFromRows(rows: string[][]): {
  catalog: SheetItemCatalogEntry[];
  catalogMap: Map<string, SheetItemCatalogEntry>;
} {
  const catalog: SheetItemCatalogEntry[] = [];
  const catalogMap = new Map<string, SheetItemCatalogEntry>();

  if (!rows || rows.length === 0) {
    return { catalog, catalogMap };
  }

  let headerRowIdx = -1;
  let nameColIdx = -1;
  let descColIdx = -1;
  let effectColIdx = -1;
  let catColIdx = -1;
  let imgColIdx = -1;
  let costColIdx = -1;

  for (let r = 0; r < Math.min(rows.length, 4); r++) {
    const row = rows[r] || [];
    let foundName = -1;
    let foundDesc = -1;
    let foundEffect = -1;
    let foundCat = -1;
    let foundImg = -1;
    let foundCost = -1;

    row.forEach((cell, idx) => {
      const text = String(cell || '').trim().toLowerCase();
      if (/^(nome|name|item|oggetto|strumento|titolo|title)$/i.test(text)) {
        foundName = idx;
      } else if (/(effetto|effect|meccanica|meccaniche|regole|rules|gdr|rpg)/i.test(text)) {
        foundEffect = idx;
      } else if (/(descriz|descr|desc|spiegazione|info|funzione|note|flavor)/i.test(text)) {
        foundDesc = idx;
      } else if (/(categ|tipo|type|sezione|gruppo|classe)/i.test(text)) {
        foundCat = idx;
      } else if (/(img|image|sprite|icon|foto|icona|url)/i.test(text)) {
        foundImg = idx;
      } else if (/(costo|prezzo|price|cost|valore|punti)/i.test(text)) {
        foundCost = idx;
      }
    });

    if (foundName !== -1 || (foundDesc !== -1 && row.length >= 2) || foundEffect !== -1) {
      headerRowIdx = r;
      nameColIdx = foundName;
      descColIdx = foundDesc;
      effectColIdx = foundEffect;
      catColIdx = foundCat;
      imgColIdx = foundImg;
      costColIdx = foundCost;
      break;
    }
  }

  const startIdx = headerRowIdx >= 0 ? headerRowIdx + 1 : 0;

  // Fallback column positions if no explicit headers found
  if (nameColIdx === -1) nameColIdx = 0;
  if (descColIdx === -1 && effectColIdx === -1) descColIdx = 1;

  for (let r = startIdx; r < rows.length; r++) {
    const row = rows[r] || [];
    const nonEmpties = row.filter((c) => String(c || '').trim().length > 0);
    if (nonEmpties.length === 0) continue;

    const rawName = String(row[nameColIdx] || '').trim();
    if (!rawName || rawName === '-' || rawName === '____' || rawName === 'NONE') continue;

    let description = descColIdx >= 0 ? String(row[descColIdx] || '').trim() : '';
    let effect = effectColIdx >= 0 ? String(row[effectColIdx] || '').trim() : '';

    // If description is empty or duplicates name, check other columns for descriptive text
    if (!description && !effect) {
      for (let c = 0; c < row.length; c++) {
        if (c !== nameColIdx && c !== catColIdx && c !== imgColIdx && c !== costColIdx) {
          const val = String(row[c] || '').trim();
          if (val.length > description.length && val.toLowerCase() !== rawName.toLowerCase()) {
            description = val;
          }
        }
      }
    }

    const category = catColIdx >= 0 ? String(row[catColIdx] || '').trim() || undefined : undefined;
    let imageUrl = imgColIdx >= 0 ? String(row[imgColIdx] || '').trim() || undefined : undefined;

    // Check if any column contains a direct image URL (http/https and image extension)
    if (!imageUrl) {
      for (const cell of row) {
        const text = String(cell || '').trim();
        if (/^https?:\/\/.*?\.(png|jpg|jpeg|webp|gif|svg)(\?.*)?$/i.test(text)) {
          imageUrl = text;
          break;
        }
      }
    }

    // Auto-resolve merged PokeAPI + Pokerole sprite if no custom URL specified in sheet
    imageUrl = resolveMergedItemImageUrl(rawName, imageUrl);

    // Enrich missing description or GDR mechanic with Pokérole RPG data while keeping sheet content primary
    const refSpec = findPokeroleItemReference(rawName);
    const cleanDesc = !isPlaceholderDescription(description) ? description : (refSpec?.description || '');
    const cleanEffect = effect && effect !== '-' ? effect : (refSpec?.effect || undefined);
    const cost = (costColIdx >= 0 ? String(row[costColIdx] || '').trim() : '') || refSpec?.cost || undefined;

    const entry: SheetItemCatalogEntry = {
      name: rawName,
      description: cleanDesc,
      effect: cleanEffect,
      category: category || refSpec?.category,
      imageUrl,
      cost
    };

    catalog.push(entry);

    // Index by multiple keys for reliable fuzzy lookup
    const normKey = normalizeItemKey(rawName);
    if (normKey) catalogMap.set(normKey, entry);
    catalogMap.set(rawName.toLowerCase().trim(), entry);

    // Also index without parenthesis and without quantities (e.g. "Bacca Arancia (10 PS)" -> "baccaarancia")
    const cleanName = rawName
      .replace(/\(.*?\)/g, '')
      .replace(/\b\d+x\b/gi, '')
      .replace(/\bx\d+\b/gi, '')
      .trim();
    const cleanNorm = normalizeItemKey(cleanName);
    if (cleanNorm && cleanNorm !== normKey) {
      catalogMap.set(cleanNorm, entry);
    }
  }

  return { catalog, catalogMap };
}

/**
 * Searches the spreadsheet for a tab named "Item" (or "Items", "Oggetti", "Strumenti")
 * and fetches its full catalog of descriptions.
 */
export async function fetchItemCatalogFromSheet(
  accessToken: string,
  spreadsheetId: string,
  availableSheets?: string[]
): Promise<{
  catalog: SheetItemCatalogEntry[];
  catalogMap: Map<string, SheetItemCatalogEntry>;
  sheetTitle: string | null;
}> {
  const cleanId = extractSpreadsheetId(spreadsheetId);
  if (!cleanId) return { catalog: [], catalogMap: new Map(), sheetTitle: null };

  let sheetsList = availableSheets;
  if (!sheetsList || sheetsList.length === 0) {
    try {
      const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}?fields=sheets.properties.title`;
      const metaRes = await fetch(metaUrl, {
        headers: { Authorization: `Bearer ${accessToken}` }
      });
      if (metaRes.ok) {
        const metaData = await metaRes.json();
        sheetsList = (metaData.sheets || []).map((s: any) => s.properties?.title || '');
      }
    } catch (e) {
      console.warn('Could not list sheets for Item tab discovery:', e);
      return { catalog: [], catalogMap: new Map(), sheetTitle: null };
    }
  }

  const itemSheetTitle = (sheetsList || []).find((name) => {
    const up = name.trim().toUpperCase();
    return up === 'ITEM' || up === 'ITEMS' || up === 'OGGETTI' || up === 'STRUMENTI' || up.startsWith('ITEM');
  });

  if (!itemSheetTitle) {
    return { catalog: [], catalogMap: new Map(), sheetTitle: null };
  }

  try {
    const escTitle = itemSheetTitle.replace(/'/g, "''");
    const range = encodeURIComponent(`'${escTitle}'!A1:Z600`);
    const res = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values/${range}`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );

    if (!res.ok) {
      console.warn(`Could not read Item sheet (${res.status})`);
      return { catalog: [], catalogMap: new Map(), sheetTitle: itemSheetTitle };
    }

    const data = await res.json();
    const rows: string[][] = data.values || [];
    const parsed = parseItemCatalogFromRows(rows);
    return {
      catalog: parsed.catalog,
      catalogMap: parsed.catalogMap,
      sheetTitle: itemSheetTitle
    };
  } catch (err) {
    console.warn('Error fetching Item sheet values:', err);
    return { catalog: [], catalogMap: new Map(), sheetTitle: itemSheetTitle };
  }
}

/**
 * Enriches a list of BorsaItems with descriptions from the Item sheet catalog and PokéAPI images
 */
export function enrichBorsaItemsWithCatalog(
  items: BorsaItem[],
  catalogMap: Map<string, SheetItemCatalogEntry>
): BorsaItem[] {
  return items.map((item) => {
    const norm = normalizeItemKey(item.name);
    const cleaned = item.name
      .replace(/\(.*?\)/g, '')
      .replace(/\b\d+x\b/gi, '')
      .replace(/\bx\d+\b/gi, '')
      .trim();
    const normClean = normalizeItemKey(cleaned);

    let match = catalogMap.get(norm) || catalogMap.get(normClean) || catalogMap.get(item.name.toLowerCase().trim());

    if (!match && catalogMap.size > 0) {
      const lookupKeys = getItemLookupKeys(item.name);
      for (const k of lookupKeys) {
        const candidate = catalogMap.get(k);
        if (candidate) {
          match = candidate;
          break;
        }
      }
    }

    // Try fuzzy substring matching if no exact match
    if (!match && catalogMap.size > 0) {
      for (const [key, entry] of catalogMap.entries()) {
        if (key.length >= 4 && (norm.includes(key) || key.includes(norm))) {
          match = entry;
          break;
        }
      }
    }

    const refSpec = findPokeroleItemReference(item.name);
    const matchDesc = match && !isPlaceholderDescription(match.description) ? match.description : '';
    const finalDescription = matchDesc || refSpec?.description || item.description;

    const finalCategory = (match && match.category) || refSpec?.category || item.category;

    const finalImageUrl = resolveMergedItemImageUrl(item.name, (match && match.imageUrl) || item.imageUrl);

    return {
      ...item,
      description: finalDescription,
      category: finalCategory,
      imageUrl: finalImageUrl,
      isFromItemSheet: Boolean(match && matchDesc)
    };
  });
}

/**
 * Parses player's held items from TRNR sheet cells AY4:BO12.
 * - Rows: 9 rows (AY4:BO4 through AY12:BO12)
 * - Columns: AY through BO (17 columns across)
 * Handles merged cells, separated quantities, custom descriptions, and header skips.
 */
export function parseBorsaFromSheet(rows: string[][]): BorsaItem[] {
  const items: BorsaItem[] = [];
  const KNOWN_CATEGORIES: Record<string, string> = {
    'poké ball': 'Poké Ball',
    'pokeball': 'Poké Ball',
    'mega ball': 'Poké Ball',
    'ultra ball': 'Poké Ball',
    'master ball': 'Poké Ball',
    'scuro ball': 'Poké Ball',
    'sub ball': 'Poké Ball',
    'rete ball': 'Poké Ball',
    'timer ball': 'Poké Ball',
    'quick ball': 'Poké Ball',
    'cura ball': 'Poké Ball',
    'pozione': 'Medicinale',
    'superpozione': 'Medicinale',
    'iperpozione': 'Medicinale',
    'pozione max': 'Medicinale',
    'antidoto': 'Medicinale',
    'antiparalisi': 'Medicinale',
    'antiscottatura': 'Medicinale',
    'antigelo': 'Medicinale',
    'sveglia': 'Medicinale',
    'cura totale': 'Medicinale',
    'revitalizzante': 'Medicinale',
    'revitalizzante max': 'Medicinale',
    'etere': 'Medicinale',
    'elisir': 'Medicinale',
    'latte momu': 'Medicinale',
    'acqua fresca': 'Medicinale',
    'gassosa': 'Medicinale',
    'lemonsoda': 'Medicinale',
    'bacca': 'Bacche',
    'arancia': 'Bacche',
    'sitrus': 'Bacche',
    'cedro': 'Bacche',
    'pesca': 'Bacche',
    'kiwi': 'Bacche',
    'pera': 'Bacche',
    'mappa': 'Strumento Base',
    'bici': 'Strumento Base',
    'bicicletta': 'Strumento Base',
    'canna': 'Strumento Base',
    'kit': 'Strumento Base',
    'pokélar': 'Strumento Base',
    'pokelar': 'Strumento Base',
    'pokedex': 'Strumento Base',
    'corda di fuga': 'Esplorazione',
    'repellente': 'Esplorazione',
    'superrepellente': 'Esplorazione',
    'repellente max': 'Esplorazione',
    'torcia': 'Esplorazione',
    'bussola': 'Esplorazione',
    'attacco x': 'Lotta',
    'difesa x': 'Lotta',
    'velocità x': 'Lotta',
    'special x': 'Lotta',
    'superguardia': 'Lotta',
    'precisione x': 'Lotta',
    'caramella': 'Potenziamento',
    'pietra': 'Evoluzione',
    'avanzi': 'Lotta',
    'bandana': 'Lotta',
    'mirino': 'Lotta'
  };

  const DEFAULT_DESCRIPTIONS: Record<string, string> = {
    'poké ball': 'Dispositivo a capsula Silph Co. per la cattura e custodia dei Pokémon selvatici.',
    'mega ball': 'Capsula Silph ad alte prestazioni con coefficiente di cattura incrementato (x1.5).',
    'ultra ball': 'Capsula Silph avanzata ad altissimo tasso di successo per Pokémon potenti (x2.0).',
    'master ball': 'Prototipo sperimentale Silph Co. Cattura infallibile al 100% senza margine di errore.',
    'pozione': 'Spray medicinale Silph. Ripristina 20 Punti Salute al Pokémon ferito.',
    'superpozione': 'Formula medicinale concentrata Silph. Ripristina fino a 50 Punti Salute.',
    'iperpozione': 'Soluzione farmacologica ad alta concentrazione Silph. Ripristina 200 Punti Salute.',
    'pozione max': 'Spray medico rigenerante istantaneo. Ripristina integralmente tutti i PS.',
    'antidoto': 'Fiala antitossica Silph Co. Annulla istantaneamente la condizione di Avvelenamento.',
    'antiparalisi': 'Trattamento elettrolitico contro il blocco neuromuscolare da Paralisi.',
    'antiscottatura': 'Unguento analgesico rinfrescante per neutralizzare le Scottature termiche.',
    'antigelo': 'Soluzione chimica riscaldante per sciogliere il Congelamento cutaneo.',
    'sveglia': 'Inalatore stimolante Silph per risvegliare istantaneamente il soggetto dal Sonno.',
    'cura totale': 'Soluzione panacea Silph per eliminare qualsiasi alterazione di status attivo.',
    'revitalizzante': 'Rianima un Pokémon esausto ripristinando il 50% dei Punti Salute massimi.',
    'revitalizzante max': 'Rianima un Pokémon svenuto ripristinando il 100% dei Punti Salute massimi.',
    'corda di fuga': 'Fune rinforzata Silph per evacuare istantaneamente dungeon, caverne o edifici ostili.',
    'mappa città': 'Carta topografica interattiva regionale per orientamento geografico.',
    'kit da campeggio': 'Tenda termica, fornello compatto e razioni da esplorazione.',
    'torcia dinamo': 'Luce a LED waterproof con accumulatore a manovella manuale.'
  };

  const HEADER_TOKENS = [
    'OGGETTI',
    'STRUMENTI',
    'OGGETTO',
    'STRUMENTO',
    'NOME',
    'QUANTIT',
    'QTA',
    'QTÀ',
    'QTY',
    'DESCRIZIONE',
    'EFFETTO',
    'NOTE',
    'SLOT',
    'ITEM'
  ];

  const hasSeparateQtyColumn = rows.some((row) => {
    const nonEmpties = (row || [])
      .map((c, colIdx) => ({ text: String(c || '').trim(), colIdx }))
      .filter((item) => item.text.length > 0 && item.text !== '-' && item.text !== '____' && item.text !== 'NONE');
    if (nonEmpties.length === 0) return false;
    const isHeader = nonEmpties.every((item) =>
      HEADER_TOKENS.some((tok) => item.text.toUpperCase().includes(tok))
    );
    if (isHeader) {
      return nonEmpties.some((c) => {
        const up = c.text.toUpperCase();
        return up.includes('QT') || up.includes('QTY') || up.includes('QUANTIT');
      });
    }
    return nonEmpties.some((item) => {
      const t = item.text;
      return /^\d+$/.test(t) || /^[xX]\s*\d+$/.test(t) || /^\d+\s*(?:x|pz|qt[àa]|qty|u)$/i.test(t);
    });
  });

  let slotCounter = 1;

  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    const row = rows[rIdx] || [];
    const rowNum = 4 + rIdx;
    const cellLocation = `AY${rowNum}:BO${rowNum}`;

    const nonEmpties = row
      .map((c, colIdx) => ({ text: String(c || '').trim(), colIdx }))
      .filter((item) => item.text.length > 0 && item.text !== '-' && item.text !== '____' && item.text !== 'NONE');

    if (nonEmpties.length === 0) continue;

    // Check if whole row consists only of header tokens
    const isHeader = nonEmpties.every((item) =>
      HEADER_TOKENS.some((tok) => item.text.toUpperCase().includes(tok))
    );
    if (isHeader) continue;

    let rawName = '';
    let quantity: number | string = 1;
    let descriptionParts: string[] = [];
    let detectedCategory = '';

    // Step 1: Detect quantity in a numeric or "xN" cell
    const qtyIdx = nonEmpties.findIndex((item) => {
      const t = item.text;
      return /^\d+$/.test(t) || /^[xX]\s*\d+$/.test(t) || /^\d+\s*(?:x|pz|qt[àa]|qty|u)$/i.test(t);
    });

    if (qtyIdx !== -1) {
      const match = nonEmpties[qtyIdx].text.match(/\d+/);
      if (match) quantity = parseInt(match[0], 10);
    }

    // Step 2: Extract Name from first text cell that isn't the quantity
    const nameItem = nonEmpties.find((_, idx) => idx !== qtyIdx);
    if (!nameItem) continue;

    rawName = nameItem.text;
    const nameCell = `${colIndexToLetter(50 + nameItem.colIdx)}${rowNum}`;
    let isInlineQty = false;

    // Check if name itself contains quantity (e.g. 'Pozione x3' or 'Poké Ball (5)' or 'Antidoto x1')
    const inlineQty = rawName.match(/^(.*?)\s*(?:[xX]|\*|\(|x\s*)(\d+)\)?$/);
    if (inlineQty && qtyIdx === -1) {
      rawName = inlineQty[1].trim();
      quantity = parseInt(inlineQty[2], 10);
      isInlineQty = true;
    } else if (qtyIdx === -1 && !hasSeparateQtyColumn) {
      isInlineQty = true;
    }

    // Step 3: Description is any remaining non-empty cell that isn't name or qty
    for (let i = 0; i < nonEmpties.length; i++) {
      if (i === qtyIdx) continue;
      if (nonEmpties[i] === nameItem) continue;
      descriptionParts.push(nonEmpties[i].text);
    }

    const nameLower = rawName.toLowerCase();
    for (const [key, cat] of Object.entries(KNOWN_CATEGORIES)) {
      if (nameLower.includes(key)) {
        detectedCategory = cat;
        break;
      }
    }

    if (!detectedCategory) {
      const descLower = descriptionParts.join(' ').toLowerCase();
      if (descLower.includes('ball') || descLower.includes('cattura')) detectedCategory = 'Poké Ball';
      else if (descLower.includes('cura') || descLower.includes('ps') || descLower.includes('salute') || descLower.includes('medicin')) detectedCategory = 'Medicinale';
      else if (descLower.includes('bacca') || descLower.includes('berry')) detectedCategory = 'Bacche';
      else if (descLower.includes('base') || descLower.includes('chiave') || descLower.includes('mappa')) detectedCategory = 'Strumento Base';
      else detectedCategory = 'Strumento';
    }

    let finalDescription = descriptionParts.join(' · ').trim();
    if (!finalDescription) {
      for (const [key, defDesc] of Object.entries(DEFAULT_DESCRIPTIONS)) {
        if (nameLower.includes(key)) {
          finalDescription = defDesc;
          break;
        }
      }
    }
    if (!finalDescription) {
      finalDescription = 'Strumento registrato nella scheda TRNR del giocatore.';
    }

    if (quantity <= 0) continue;

    // Quantity cell: exact cell containing "xN" or number, or the name cell if inline, or standard BB column
    const qtyCell = qtyIdx !== -1 
      ? `${colIndexToLetter(50 + nonEmpties[qtyIdx].colIdx)}${rowNum}` 
      : (isInlineQty ? nameCell : `BB${rowNum}`);

    items.push({
      id: `trnr-held-${slotCounter}`,
      name: rawName,
      quantity,
      section: 'BORSA',
      category: detectedCategory,
      description: finalDescription,
      slotIndex: slotCounter,
      cellLocation,
      qtyCell,
      nameCell,
      rowNumber: rowNum,
      isInlineQty,
      imageUrl: getPokeApiItemSpriteUrl(rawName) || undefined,
      rawText: nonEmpties.map((e) => e.text).join(' | ')
    });

    slotCounter++;
  }

  return items;
}

/**
 * Parses healing section from TRNR sheet cells AX16:BF26.
 * Exact coordinate mappings from user specification:
 * - Pozione:
 *   * Quantità: BB16:BC17 (rows 0..1, cols 4..5 relative to AX16)
 *   * Spunte per singola pozione: BD16:BE16 (row 0, cols 6..7 relative to AX16) -> max 2 utilizzi a pozione
 * - Super Pozione:
 *   * Quantità: BB19:BC20 (rows 3..4, cols 4..5 relative to AX16)
 *   * Spunte per singola superpozione: BD19:BE20 (rows 3..4, cols 6..7 relative to AX16) -> max 4 utilizzi a superpozione
 * - Iper Pozione:
 *   * Quantità: BB22:BC23 (rows 6..7, cols 4..5 relative to AX16)
 *   * Spunte per singola iperpozione: BD22:BF26 (rows 6..10, cols 6..8 relative to AX16) -> max 14 utilizzi a iperpozione
 *
 * REGOLA UTENTE:
 * "di pozioni, superpozioni e iperpozioni se c'è scritto x0 non dovrebbero proprio comparire"
 * Se la quantità indicata è 0 o c'è scritto x0, l'oggetto non viene aggiunto e non comparirà.
 */
export function parseHealingFromSheet(rows: string[][]): BorsaItem[] {
  if (!rows || rows.length === 0) {
    return [];
  }

  const getCell = (r: number, c: number): string => {
    return String(rows[r]?.[c] !== undefined && rows[r]?.[c] !== null ? rows[r][c] : '').trim();
  };

  const getRawCell = (r: number, c: number): any => {
    return rows[r]?.[c];
  };

  /**
   * Extracts quantity from specified cell range.
   * If explicit 0 / x0 / 0x / empty / no digits found, returns 0.
   */
  const extractPotionQty = (rStart: number, rEnd: number, cStart: number, cEnd: number): number => {
    for (let r = rStart; r <= rEnd; r++) {
      for (let c = cStart; c <= cEnd; c++) {
        const val = getCell(r, c);
        if (val) {
          const clean = val.toLowerCase().trim();
          // Explicit zero check (x0, 0, x 0, 0x, -0, none, no)
          if (
            clean === 'x0' ||
            clean === '0' ||
            clean === 'x 0' ||
            clean === '0x' ||
            clean === '-0' ||
            clean === 'none' ||
            clean === 'no' ||
            clean === 'x0.0'
          ) {
            return 0;
          }
          // Match x followed by digits (e.g. "x2", "x0", "x1")
          const xMatch = clean.match(/x\s*(\d+)/i);
          if (xMatch) {
            const num = parseInt(xMatch[1], 10);
            if (!isNaN(num)) return num;
          }
          const genericMatch = val.match(/\d+/);
          if (genericMatch) {
            const num = parseInt(genericMatch[0], 10);
            if (!isNaN(num)) return num;
          }
        }
      }
    }
    return 0;
  };

  const extractCheckmarks = (rStart: number, rEnd: number, cStart: number, cEnd: number): boolean[] => {
    const list: boolean[] = [];
    for (let r = rStart; r <= rEnd; r++) {
      for (let c = cStart; c <= cEnd; c++) {
        const val = getCell(r, c).toUpperCase();
        const raw = getRawCell(r, c);
        const isChecked =
          val === 'TRUE' ||
          val === 'X' ||
          val === 'V' ||
          val === '✓' ||
          val === '✔' ||
          val === '☑' ||
          val === '1' ||
          val === 'SI' ||
          val === 'YES' ||
          raw === true ||
          String(raw).toLowerCase() === 'true';
        list.push(isChecked);
      }
    }
    return list;
  };

  const items: BorsaItem[] = [];

  // 1. POZIONE (BB16:BC17 quantità, BD16:BE16 slot 2 utilizzi per singola pozione)
  const pozioneQty = extractPotionQty(0, 1, 4, 5);
  if (pozioneQty > 0) {
    const pozioneChecks = extractCheckmarks(0, 1, 6, 7);
    const pozioneUsedInSheet = pozioneChecks.filter(Boolean).length;

    const pozioneUnits: PotionUnit[] = [];
    let pRemainingUsed = pozioneUsedInSheet;
    for (let u = 1; u <= pozioneQty; u++) {
      const unitUsed = Math.min(2, Math.max(0, pRemainingUsed));
      pozioneUnits.push({
        unitIndex: u,
        maxUses: 2,
        usedCount: unitUsed
      });
      pRemainingUsed = Math.max(0, pRemainingUsed - 2);
    }

    items.push({
      id: 'trnr-heal-pozione',
      name: 'Pozione',
      quantity: pozioneQty,
      section: 'HEALING',
      category: 'Healing',
      description: 'Spray medicinale Silph standard. 2 utilizzi per singola pozione.',
      slotIndex: 1,
      cellLocation: 'BB16:BE16',
      qtyCell: 'BB16',
      rowNumber: 16,
      maxUses: 2,
      usedCount: pozioneUnits.reduce((acc, u) => acc + u.usedCount, 0),
      units: pozioneUnits,
      imageUrl: getPokeApiItemSpriteUrl('Pozione') || undefined,
      rawText: `Pozione | Q.tà: x${pozioneQty} (BB16:BC17) | Spunte: BD16:BE16`
    });
  }

  // 2. SUPER POZIONE (BB19:BC20 quantità, BD19:BE20 slot 4 utilizzi per singola superpozione)
  const superQty = extractPotionQty(3, 4, 4, 5);
  if (superQty > 0) {
    const superChecks = extractCheckmarks(3, 4, 6, 7);
    const superUsedInSheet = superChecks.filter(Boolean).length;

    const superUnits: PotionUnit[] = [];
    let sRemainingUsed = superUsedInSheet;
    for (let u = 1; u <= superQty; u++) {
      const unitUsed = Math.min(4, Math.max(0, sRemainingUsed));
      superUnits.push({
        unitIndex: u,
        maxUses: 4,
        usedCount: unitUsed
      });
      sRemainingUsed = Math.max(0, sRemainingUsed - 4);
    }

    items.push({
      id: 'trnr-heal-superpozione',
      name: 'Super Pozione',
      quantity: superQty,
      section: 'HEALING',
      category: 'Healing',
      description: 'Formula medica concentrata Silph ad alta resa. 4 utilizzi per flacone.',
      slotIndex: 2,
      cellLocation: 'BB19:BE20',
      qtyCell: 'BB19',
      rowNumber: 19,
      maxUses: 4,
      usedCount: superUnits.reduce((acc, u) => acc + u.usedCount, 0),
      units: superUnits,
      imageUrl: getPokeApiItemSpriteUrl('Super Pozione') || undefined,
      rawText: `Super Pozione | Q.tà: x${superQty} (BB19:BC20) | Spunte: BD19:BE20`
    });
  }

  // 3. IPER POZIONE (BB22:BC23 quantità, BD22:BF26 slot 14 utilizzi per singola iperpozione)
  const iperQty = extractPotionQty(6, 7, 4, 5);
  if (iperQty > 0) {
    const iperChecks = extractCheckmarks(6, 10, 6, 8);
    const iperUsedInSheet = iperChecks.filter(Boolean).length;

    const iperUnits: PotionUnit[] = [];
    let iRemainingUsed = iperUsedInSheet;
    for (let u = 1; u <= iperQty; u++) {
      const unitUsed = Math.min(14, Math.max(0, iRemainingUsed));
      iperUnits.push({
        unitIndex: u,
        maxUses: 14,
        usedCount: unitUsed
      });
      iRemainingUsed = Math.max(0, iRemainingUsed - 14);
    }

    items.push({
      id: 'trnr-heal-iperpozione',
      name: 'Iper Pozione',
      quantity: iperQty,
      section: 'HEALING',
      category: 'Healing',
      description: 'Soluzione medica Silph ad alto dosaggio ospedaliero. 14 utilizzi per flacone.',
      slotIndex: 3,
      cellLocation: 'BB22:BF26',
      qtyCell: 'BB22',
      rowNumber: 22,
      maxUses: 14,
      usedCount: iperUnits.reduce((acc, u) => acc + u.usedCount, 0),
      units: iperUnits,
      imageUrl: getPokeApiItemSpriteUrl('Iper Pozione') || undefined,
      rawText: `Iper Pozione | Q.tà: x${iperQty} (BB22:BC23) | Spunte: BD22:BF26`
    });
  }

  return items;
}

/**
 * Parses pocket items from TRNR sheet cells BI16:BO26.
 * - Category / Etichetta: "Tasca"
 */
export function parseTascaFromSheet(rows: string[][]): BorsaItem[] {
  const items: BorsaItem[] = [];
  const hasSeparateQtyColumn = rows.some((row) => {
    const nonEmpties = (row || [])
      .map((c, colIdx) => ({ text: String(c || '').trim(), colIdx }))
      .filter((item) => item.text.length > 0 && item.text !== '-' && item.text !== '____');
    if (nonEmpties.length === 0) return false;
    const isHeaderOnly = nonEmpties.every((item) => {
      const up = item.text.toUpperCase();
      return up === 'TASCA' || up === 'OGGETTI' || up === 'STRUMENTI' || up === 'QTA' || up === 'NOTE';
    });
    if (isHeaderOnly) {
      return nonEmpties.some((item) => item.text.toUpperCase() === 'QTA');
    }
    return nonEmpties.some((item) => {
      const t = item.text;
      return /^\d+$/.test(t) || /^[xX]\s*\d+$/.test(t) || /^\d+\s*(?:x|pz|qt[àa]|qty|u)$/i.test(t);
    });
  });

  let tascaCounter = 1;

  for (let rIdx = 0; rIdx < rows.length; rIdx++) {
    const row = rows[rIdx] || [];
    const rowNum = 16 + rIdx;
    const cellLocation = `BI${rowNum}:BO${rowNum}`;

    const nonEmpties = row
      .map((c, colIdx) => ({ text: String(c || '').trim(), colIdx }))
      .filter((item) => item.text.length > 0 && item.text !== '-' && item.text !== '____');

    if (nonEmpties.length === 0) continue;

    const isHeaderOnly = nonEmpties.every((item) => {
      const up = item.text.toUpperCase();
      return up === 'TASCA' || up === 'OGGETTI' || up === 'STRUMENTI' || up === 'QTA' || up === 'NOTE';
    });
    if (isHeaderOnly) continue;

    let quantity: number | string = 1;
    const qtyIdx = nonEmpties.findIndex((item) => {
      const t = item.text;
      return /^\d+$/.test(t) || /^[xX]\s*\d+$/.test(t) || /^\d+\s*(?:x|pz|qt[àa]|qty|u)$/i.test(t);
    });

    if (qtyIdx !== -1) {
      const match = nonEmpties[qtyIdx].text.match(/\d+/);
      if (match) quantity = parseInt(match[0], 10);
    }

    const nameItem = nonEmpties.find((_, idx) => idx !== qtyIdx);
    if (!nameItem) continue;

    let rawName = nameItem.text;
    let isInlineQty = false;
    const inlineQty = rawName.match(/^(.*?)\s*(?:[xX]|\*|\(|x\s*)(\d+)\)?$/);
    if (inlineQty && qtyIdx === -1) {
      rawName = inlineQty[1].trim();
      quantity = parseInt(inlineQty[2], 10);
      isInlineQty = true;
    } else if (qtyIdx === -1 && !hasSeparateQtyColumn) {
      isInlineQty = true;
    }

    const descParts: string[] = [];
    for (let i = 0; i < nonEmpties.length; i++) {
      if (i === qtyIdx || nonEmpties[i] === nameItem) continue;
      descParts.push(nonEmpties[i].text);
    }

    const desc = descParts.length > 0 ? descParts.join(' · ') : 'Strumento trasportato nella tasca rapida della tuta da allenatore Silph.';

    if (quantity <= 0) continue;

    const nameCell = nameItem ? `${colIndexToLetter(60 + nameItem.colIdx)}${rowNum}` : `BI${rowNum}`;
    const qtyCell = qtyIdx !== -1
      ? `${colIndexToLetter(60 + nonEmpties[qtyIdx].colIdx)}${rowNum}`
      : (isInlineQty ? nameCell : `BN${rowNum}`);

    items.push({
      id: `trnr-tasca-${tascaCounter}`,
      name: rawName,
      quantity,
      section: 'TASCA',
      category: 'Tasca',
      description: desc,
      slotIndex: tascaCounter,
      cellLocation,
      qtyCell,
      nameCell,
      rowNumber: rowNum,
      isInlineQty,
      imageUrl: getPokeApiItemSpriteUrl(rawName) || undefined,
      rawText: nonEmpties.map((e) => e.text).join(' | ')
    });

    tascaCounter++;
  }

  return items;
}

/**
 * Dedicated fetcher for player's held items from TRNR sheet cells:
 * - AY4:BO12 (Oggetti tenuti dal giocatore)
 * - AX16:BF26 (Healing: Pozioni, Super Pozioni, Iper Pozioni con spunte)
 * - BI16:BO26 (Tasca: oggetti con etichetta Tasca)
 */
export async function fetchBorsaFromSheet(
  accessToken: string | null,
  spreadsheetId: string
): Promise<{
  items: BorsaItem[];
  lastUpdated: string;
  sheetName: string;
  isLive: boolean;
  itemCatalog?: SheetItemCatalogEntry[];
  itemSheetFound?: boolean;
}> {
  let token = accessToken;
  if (!token) {
    token = await getAccessToken();
  }
  if (!token) {
    throw new Error('Accesso Google non attivo. Effettua il login per sincronizzare la Borsa.');
  }

  const cleanId = extractSpreadsheetId(spreadsheetId);
  if (!cleanId) {
    throw new Error('ID Google Spreadsheet non valido.');
  }

  // 1. Fetch metadata to discover TRNR tab name and Item tab
  const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}?fields=properties.title,sheets.properties(sheetId,title)`;
  const metaRes = await fetch(metaUrl, {
    headers: { Authorization: `Bearer ${token}` }
  });

  if (!metaRes.ok) {
    throw new Error(`Impossibile leggere i fogli della cartella Google Sheets (${metaRes.status})`);
  }

  const metaData = await metaRes.json();
  const availableSheets: string[] = (metaData.sheets || []).map((s: any) => s.properties?.title || '');
  const trnrSheetName = availableSheets.find((name) => {
    const up = name.trim().toUpperCase();
    return up === 'TRNR' || up.includes('TRNR') || up === 'TRAINER' || up.includes('TRAINER') || up === 'ALLENATORE';
  });

  if (!trnrSheetName) {
    throw new Error(`Foglio "TRNR" non trovato. Schede disponibili: ${availableSheets.join(', ')}`);
  }

  const escTrnr = trnrSheetName.replace(/'/g, "''");
  const rangeHeld = encodeURIComponent(`'${escTrnr}'!AY4:BO12`);
  const rangeHealing = encodeURIComponent(`'${escTrnr}'!AX16:BF26`);
  const rangeTasca = encodeURIComponent(`'${escTrnr}'!BI16:BO26`);

  // Fetch TRNR sections and Item catalog in parallel
  const [resHeld, resHealing, resTasca, catalogRes] = await Promise.all([
    fetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values/${rangeHeld}`, {
      headers: { Authorization: `Bearer ${token}` }
    }),
    fetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values/${rangeHealing}`, {
      headers: { Authorization: `Bearer ${token}` }
    }),
    fetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values/${rangeTasca}`, {
      headers: { Authorization: `Bearer ${token}` }
    }),
    fetchItemCatalogFromSheet(token, cleanId, availableSheets)
  ]);

  const heldRows: string[][] = resHeld.ok ? (await resHeld.json()).values || [] : [];
  const healingRows: string[][] = resHealing.ok ? (await resHealing.json()).values || [] : [];
  const tascaRows: string[][] = resTasca.ok ? (await resTasca.json()).values || [] : [];

  const parsedHeld = parseBorsaFromSheet(heldRows);
  const parsedHealing = parseHealingFromSheet(healingRows);
  const parsedTasca = parseTascaFromSheet(tascaRows);

  const rawAllItems = [...parsedHeld, ...parsedHealing, ...parsedTasca];

  // Enrich with Item sheet descriptions & PokéAPI images
  let finalItems = rawAllItems;
  if (catalogRes.catalogMap && catalogRes.catalogMap.size > 0) {
    finalItems = enrichBorsaItemsWithCatalog(rawAllItems, catalogRes.catalogMap);
  } else {
    finalItems = rawAllItems.map((it) => {
      const refSpec = findPokeroleItemReference(it.name);
      return {
        ...it,
        description: it.description || refSpec?.description || '',
        category: it.category || refSpec?.category || 'Equipaggiamento',
        imageUrl: resolveMergedItemImageUrl(it.name, it.imageUrl) || getPokeApiItemSpriteUrl(it.name) || undefined
      };
    });
  }

  const now = new Date();
  const timeFormatted = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;

  return {
    items: finalItems,
    lastUpdated: timeFormatted,
    sheetName: trnrSheetName,
    isLive: finalItems.length > 0,
    itemCatalog: catalogRes.catalog,
    itemSheetFound: Boolean(catalogRes.sheetTitle)
  };
}

/**
 * Detects the exact TRNR sheet tab title in the spreadsheet.
 */
export async function detectTrnrSheetTitle(token: string, spreadsheetId: string): Promise<string> {
  const cleanId = extractSpreadsheetId(spreadsheetId);
  if (!cleanId) return 'TRNR';
  try {
    const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}?fields=sheets.properties.title`;
    const metaRes = await fetch(metaUrl, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (metaRes.ok) {
      const metaData = await metaRes.json();
      const availableSheets: string[] = (metaData.sheets || []).map((s: any) => s.properties?.title || '');
      const match = availableSheets.find((name) => {
        const up = name.trim().toUpperCase();
        return up === 'TRNR' || up.includes('TRNR') || up === 'TRAINER' || up.includes('TRAINER') || up === 'ALLENATORE';
      });
      if (match) return match;
    }
  } catch (err) {
    console.warn('Could not detect TRNR sheet title:', err);
  }
  return 'TRNR';
}

/**
 * Synchronizes the entire Borsa inventory (Held items, Healing potions with spunte, Pocket items)
 * directly to the connected TRNR Google Sheet tab using Google Sheets batchUpdate.
 *
 * Specific coordinate mappings:
 * - Pozione:
 *   * Quantità: BB16 (valore "x1", "x2", "x0")
 *   * Spunte utilizzate: BD16:BE16 (max 2)
 * - Super Pozione:
 *   * Quantità: BB19 (valore "x1", "x0", ecc.)
 *   * Spunte utilizzate: BD19:BE20 (max 4)
 * - Iper Pozione:
 *   * Quantità: BB22 (valore "x1", "x0", ecc.)
 *   * Spunte utilizzate: BD22:BF26 (max 14 su 5 righe x 3 col)
 * - Oggetti tenuti (BORSA): AY4:BO12
 * - Tasca: BI16:BO26
 */
export async function syncBorsaToSheet(
  accessToken: string | null | undefined,
  spreadsheetId: string | null | undefined,
  items: BorsaItem[]
): Promise<{ success: boolean; message?: string }> {
  try {
    const cleanId = extractSpreadsheetId(spreadsheetId || '');
    if (!cleanId) {
      return { success: false, message: 'Nessun Google Spreadsheet connesso.' };
    }
    let token = accessToken;
    if (!token) {
      token = await getAccessToken();
    }
    if (!token) {
      return { success: false, message: 'Accesso Google non attivo. Riconnetti Drive per sincronizzare.' };
    }

    const trnrTitle = await detectTrnrSheetTitle(token, cleanId);
    const escTitle = trnrTitle.replace(/'/g, "''");

    const dataUpdates: Array<{ range: string; majorDimension?: string; values: any[][] }> = [];

    // Helper: format quantity for sheet ("x1", "x2", "x0", etc.)
    const fmtQty = (q: number | string | undefined): string => {
      if (q === undefined || q === null) return 'x0';
      if (typeof q === 'number') return q > 0 ? `x${q}` : 'x0';
      const clean = String(q).trim();
      const num = parseInt(clean.replace(/\D/g, ''), 10);
      if (!isNaN(num)) return num > 0 ? `x${num}` : 'x0';
      return clean.toLowerCase().startsWith('x') ? clean : `x${clean}`;
    };

    // 1. Healing items: Pozione, Super Pozione, Iper Pozione
    const healingItems = items.filter((it) => it.section === 'HEALING');

    const pozione = healingItems.find((it) =>
      it.id === 'trnr-heal-pozione' ||
      (it.name.toLowerCase().includes('pozione') && !it.name.toLowerCase().includes('super') && !it.name.toLowerCase().includes('iper'))
    );
    const superPozione = healingItems.find((it) =>
      it.id === 'trnr-heal-superpozione' || it.name.toLowerCase().includes('super')
    );
    const iperPozione = healingItems.find((it) =>
      it.id === 'trnr-heal-iperpozione' || it.name.toLowerCase().includes('iper')
    );

    // --- Pozione: BB16 (quantità), BD16:BE16 (2 spunte) ---
    if (pozione) {
      const pQty = typeof pozione.quantity === 'number' ? pozione.quantity : parseInt(String(pozione.quantity).replace(/\D/g, ''), 10) || 0;
      dataUpdates.push({
        range: `'${escTitle}'!BB16`,
        majorDimension: 'ROWS',
        values: [[pQty > 0 ? `x${pQty}` : 'x0']]
      });

      const pUsed = pozione.units && pozione.units.length > 0
        ? pozione.units.reduce((acc, u) => acc + u.usedCount, 0)
        : (pozione.usedCount || 0);

      dataUpdates.push({
        range: `'${escTitle}'!BD16:BE16`,
        majorDimension: 'ROWS',
        values: [[pUsed >= 1, pUsed >= 2]]
      });
    }

    // --- Super Pozione: BB19 (quantità), BD19:BE20 (4 spunte) ---
    if (superPozione) {
      const sQty = typeof superPozione.quantity === 'number' ? superPozione.quantity : parseInt(String(superPozione.quantity).replace(/\D/g, ''), 10) || 0;
      dataUpdates.push({
        range: `'${escTitle}'!BB19`,
        majorDimension: 'ROWS',
        values: [[sQty > 0 ? `x${sQty}` : 'x0']]
      });

      const sUsed = superPozione.units && superPozione.units.length > 0
        ? superPozione.units.reduce((acc, u) => acc + u.usedCount, 0)
        : (superPozione.usedCount || 0);

      dataUpdates.push({
        range: `'${escTitle}'!BD19:BE20`,
        majorDimension: 'ROWS',
        values: [
          [sUsed >= 1, sUsed >= 2],
          [sUsed >= 3, sUsed >= 4]
        ]
      });
    }

    // --- Iper Pozione: BB22 (quantità), BD22:BF26 (14 spunte su 5 righe x 3 col) ---
    if (iperPozione) {
      const iQty = typeof iperPozione.quantity === 'number' ? iperPozione.quantity : parseInt(String(iperPozione.quantity).replace(/\D/g, ''), 10) || 0;
      dataUpdates.push({
        range: `'${escTitle}'!BB22`,
        majorDimension: 'ROWS',
        values: [[iQty > 0 ? `x${iQty}` : 'x0']]
      });

      const iUsed = iperPozione.units && iperPozione.units.length > 0
        ? iperPozione.units.reduce((acc, u) => acc + u.usedCount, 0)
        : (iperPozione.usedCount || 0);

      const iperMatrix: boolean[][] = [];
      let slotIdx = 1;
      for (let r = 0; r < 5; r++) {
        const rowVals: boolean[] = [];
        for (let c = 0; c < 3; c++) {
          if (slotIdx <= 14) {
            rowVals.push(iUsed >= slotIdx);
            slotIdx++;
          } else {
            rowVals.push(false);
          }
        }
        iperMatrix.push(rowVals);
      }

      dataUpdates.push({
        range: `'${escTitle}'!BD22:BF26`,
        majorDimension: 'ROWS',
        values: iperMatrix
      });
    }

    // Helper: derive exact TRNR row slice range for dynamic BORSA (AY..BO) / TASCA (BI..BO) items
    const getItemRowRange = (it: BorsaItem): { range: string; label: string } | null => {
      if (it.section === 'HEALING') return null;
      const matchNum =
        it.rowNumber ||
        (() => {
          const m = (it.cellLocation || it.nameCell || it.qtyCell || '').match(/(\d+)/);
          if (m) return parseInt(m[1], 10);
          if (it.section === 'TASCA') return it.slotIndex ? 15 + it.slotIndex : 16;
          return it.slotIndex ? 3 + it.slotIndex : 4;
        })();
      if (!matchNum || matchNum <= 0) return null;
      const label = it.section === 'TASCA' ? `BI${matchNum}:BO${matchNum}` : `AY${matchNum}:BO${matchNum}`;
      return { range: `'${escTitle}'!${label}`, label };
    };

    const rangesToClear: string[] = [];

    // 2. Held items (BORSA: AY4:BO12) & Pocket items (TASCA: BI16:BO26)
    for (const it of items) {
      if (it.section === 'HEALING') continue;
      const numericQty =
        typeof it.quantity === 'number'
          ? it.quantity
          : parseInt(String(it.quantity).replace(/\D/g, ''), 10) || 0;

      if (numericQty <= 0) {
        const rowRange = getItemRowRange(it);
        if (rowRange) {
          rangesToClear.push(rowRange.range);
        } else {
          if (it.nameCell) rangesToClear.push(`'${escTitle}'!${it.nameCell}`);
          if (it.qtyCell && it.qtyCell !== it.nameCell) rangesToClear.push(`'${escTitle}'!${it.qtyCell}`);
        }
        continue;
      }

      if (it.isInlineQty && it.nameCell) {
        dataUpdates.push({
          range: `'${escTitle}'!${it.nameCell}`,
          majorDimension: 'ROWS',
          values: [[`${it.name} x${numericQty}`]]
        });
      } else {
        const targetCell = it.qtyCell || (it.section === 'BORSA' && it.slotIndex ? `BB${3 + it.slotIndex}` : null);
        if (targetCell) {
          dataUpdates.push({
            range: `'${escTitle}'!${targetCell}`,
            majorDimension: 'ROWS',
            values: [[fmtQty(it.quantity)]]
          });
        }
      }
    }

    if (dataUpdates.length === 0 && rangesToClear.length === 0) {
      return { success: true, message: 'Nessun dato da aggiornare' };
    }

    if (dataUpdates.length > 0) {
      const batchUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values:batchUpdate`;
      const res = await fetch(batchUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          valueInputOption: 'USER_ENTERED',
          data: dataUpdates
        })
      });

      if (!res.ok) {
        const errText = await res.text();
        console.warn('Google Sheets values:batchUpdate error:', errText);
        return { success: false, message: `Errore sincronizzazione Google Sheet (${res.status})` };
      }
    }

    if (rangesToClear.length > 0) {
      const clearUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values:batchClear`;
      const clearRes = await fetch(clearUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          ranges: rangesToClear
        })
      });

      if (!clearRes.ok) {
        const errText = await clearRes.text();
        console.warn('Google Sheets values:batchClear error:', errText);
        return { success: false, message: `Errore rimozione riga Google Sheet (${clearRes.status})` };
      }
    }

    const now = new Date();
    const timeFormatted = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    return { success: true, message: `Sincronizzato sul foglio ${trnrTitle} alle ${timeFormatted}` };
  } catch (err: any) {
    console.error('syncBorsaToSheet exception:', err);
    return { success: false, message: err.message || 'Errore durante la sincronizzazione' };
  }
}

/**
 * Convenience helper to sync a single updated item to TRNR.
 */
export async function syncSingleBorsaItemToSheet(
  accessToken: string | null | undefined,
  spreadsheetId: string | null | undefined,
  item: BorsaItem
): Promise<{ success: boolean; message?: string }> {
  return syncBorsaToSheet(accessToken, spreadsheetId, [item]);
}

/**
 * Directly updates a single Borsa item's quantity in Google Sheets TRNR tab.
 * Writes "xN" (e.g. "x2" instead of "x1") into the exact cell where the quantity is located.
 */
export async function updateBorsaItemQuantityOnSheet(
  accessToken: string | null | undefined,
  spreadsheetId: string | null | undefined,
  item: BorsaItem,
  newQuantity: number
): Promise<{ success: boolean; message: string }> {
  let token = accessToken;
  if (!token) token = await getAccessToken();
  if (!token) return { success: false, message: 'Autenticazione Google richiesta. Riconnetti il tuo account Google.' };

  const cleanId = extractSpreadsheetId(spreadsheetId || '') || 
    (typeof localStorage !== 'undefined' ? extractSpreadsheetId(localStorage.getItem('pokelar_spreadsheet_id') || '') : null);
  if (!cleanId) return { success: false, message: 'ID foglio non valido. Collega un foglio Google.' };

  try {
    const trnrTitle = await detectTrnrSheetTitle(token, cleanId);
    const escTrnr = trnrTitle.replace(/'/g, "''");

    // When quantity drops to 0 in BORSA or TASCA, clear the row completely instead of writing "x0"
    if (newQuantity <= 0 && item.section !== 'HEALING') {
      const matchNum =
        item.rowNumber ||
        (() => {
          const m = (item.cellLocation || item.nameCell || item.qtyCell || '').match(/(\d+)/);
          if (m) return parseInt(m[1], 10);
          if (item.section === 'TASCA') return item.slotIndex ? 15 + item.slotIndex : 16;
          return item.slotIndex ? 3 + item.slotIndex : 4;
        })();

      const rowLabel =
        matchNum && matchNum > 0
          ? item.section === 'TASCA'
            ? `BI${matchNum}:BO${matchNum}`
            : `AY${matchNum}:BO${matchNum}`
          : item.cellLocation || item.nameCell || item.qtyCell || '';

      const rangesToClear = rowLabel
        ? [`'${escTrnr}'!${rowLabel}`]
        : [
            ...(item.nameCell ? [`'${escTrnr}'!${item.nameCell}`] : []),
            ...(item.qtyCell && item.qtyCell !== item.nameCell ? [`'${escTrnr}'!${item.qtyCell}`] : [])
          ];

      if (rangesToClear.length === 0) {
        return { success: false, message: 'Riga dell\'oggetto non individuata sul foglio TRNR.' };
      }

      const clearUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values:batchClear`;
      const clearRes = await fetch(clearUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          ranges: rangesToClear
        })
      });

      if (!clearRes.ok) {
        const singleClearUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values/${encodeURIComponent(rangesToClear[0])}:clear`;
        const fallbackRes = await fetch(singleClearUrl, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` }
        });
        if (!fallbackRes.ok) {
          const errText = await fallbackRes.text();
          console.warn('Google Sheets clear row error:', errText);
          return { success: false, message: `Errore cancellazione riga ${rowLabel} (${fallbackRes.status})` };
        }
      }

      const now = new Date();
      const timeFormatted = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
      return {
        success: true,
        message: `Riga cancellata dal foglio TRNR: ${item.name} (${rowLabel}) alle ${timeFormatted}`
      };
    }

    const qtyStr = newQuantity > 0 ? `x${newQuantity}` : 'x0';

    let targetCell = item.qtyCell;
    let valueToWrite: string = qtyStr;

    // If quantity was inline with the name (e.g. "Poké Ball x1" in cell AY4)
    if (item.isInlineQty && item.nameCell) {
      targetCell = item.nameCell;
      valueToWrite = newQuantity > 0 ? `${item.name} x${newQuantity}` : `${item.name} x0`;
    }

    if (!targetCell) {
      if (item.section === 'HEALING') {
        if (item.id.includes('super') || item.name.toLowerCase().includes('super')) targetCell = 'BB19';
        else if (item.id.includes('iper') || item.name.toLowerCase().includes('iper')) targetCell = 'BB22';
        else targetCell = 'BB16';
      } else if (item.section === 'TASCA') {
        targetCell = item.rowNumber ? `BN${item.rowNumber}` : (item.slotIndex ? `BN${15 + item.slotIndex}` : 'BN16');
      } else {
        targetCell = item.rowNumber ? `BB${item.rowNumber}` : (item.slotIndex ? `BB${3 + item.slotIndex}` : 'BB4');
      }
    }

    // Build updates (include resetting checkmarks if a HEALING slot drops to 0)
    const updates: Array<{ range: string; majorDimension: string; values: any[][] }> = [
      {
        range: `'${escTrnr}'!${targetCell}`,
        majorDimension: 'ROWS',
        values: [[valueToWrite]]
      }
    ];

    if (item.section === 'HEALING' && newQuantity <= 0) {
      if (targetCell === 'BB16') {
        updates.push({ range: `'${escTrnr}'!BD16:BE16`, majorDimension: 'ROWS', values: [[false, false]] });
      } else if (targetCell === 'BB19') {
        updates.push({
          range: `'${escTrnr}'!BD19:BE20`,
          majorDimension: 'ROWS',
          values: [[false, false], [false, false]]
        });
      } else if (targetCell === 'BB22') {
        updates.push({
          range: `'${escTrnr}'!BD22:BF26`,
          majorDimension: 'ROWS',
          values: Array.from({ length: 5 }, () => [false, false, false])
        });
      }
    }

    // Try batchUpdate first (handles sheet names with spaces/quotes without URL-encoding bugs)
    const batchUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values:batchUpdate`;
    const batchRes = await fetch(batchUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: updates
      })
    });

    if (!batchRes.ok) {
      // Fallback to single value PUT
      const updateUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values/${encodeURIComponent(`'${escTrnr}'!${targetCell}`)}?valueInputOption=USER_ENTERED`;
      const res = await fetch(updateUrl, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          range: `'${escTrnr}'!${targetCell}`,
          majorDimension: 'ROWS',
          values: [[valueToWrite]]
        })
      });

      if (!res.ok) {
        const errText = await res.text();
        console.warn('Google Sheets updateBorsaItemQuantity error:', errText);
        return { success: false, message: `Errore salvataggio cella ${targetCell} (${res.status})` };
      }
    }

    const now = new Date();
    const timeFormatted = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    return { 
      success: true, 
      message: `Salvato sul foglio TRNR: ${item.name} (${targetCell} = ${valueToWrite}) alle ${timeFormatted}` 
    };
  } catch (err: any) {
    console.error('updateBorsaItemQuantityOnSheet error:', err);
    return { success: false, message: err.message || 'Errore salvataggio quantità' };
  }
}

export interface AddItemToBorsaInput {
  name: string;
  quantity: number;
  section?: 'BORSA' | 'TASCA' | 'HEALING';
  category?: string;
  description?: string;
  imageUrl?: string;
}

/**
 * Adds an item from the Encyclopedia directly into the player's Borsa (or Tasca / Healing)
 * and synchronizes it with the connected TRNR Google Sheet.
 * - If the item already exists in Borsa/Tasca/Healing (or has quantity x0 in the sheet), increments it.
 * - Otherwise locates the first available empty row in AY4:BO12 (BORSA) or BI16:BO26 (TASCA)
 *   and writes both the item name and "xN" quantity into Google Sheets.
 */
export async function addItemToBorsaAndSheet(
  accessToken: string | null | undefined,
  spreadsheetId: string | null | undefined,
  currentItems: BorsaItem[],
  input: AddItemToBorsaInput
): Promise<{
  success: boolean;
  message: string;
  items: BorsaItem[];
  requiresLogin?: boolean;
}> {
  let token = accessToken;
  if (!token) token = await getAccessToken();
  if (!token) {
    return {
      success: false,
      message: 'Autenticazione Google richiesta. Accedi con Google per sincronizzare il tuo Foglio.',
      items: currentItems,
      requiresLogin: true
    };
  }

  const cleanId =
    extractSpreadsheetId(spreadsheetId || '') ||
    (typeof localStorage !== 'undefined'
      ? extractSpreadsheetId(localStorage.getItem('pokelar_spreadsheet_id') || '')
      : null);

  if (!cleanId) {
    return {
      success: false,
      message: 'Nessun Foglio Google del giocatore collegato. Seleziona il tuo foglio TRNR prima di sincronizzare.',
      items: currentItems
    };
  }

  const addQty = Math.max(1, Math.floor(Number(input.quantity) || 1));
  const cleanName = input.name.trim();
  const normTarget = normalizeItemKey(cleanName);
  if (!normTarget) {
    return { success: false, message: 'Nome oggetto non valido.', items: currentItems };
  }

  try {
    const trnrTitle = await detectTrnrSheetTitle(token, cleanId);
    const escTrnr = trnrTitle.replace(/'/g, "''");

    // 1. Fixed HEALING slots (Pozione, Super Pozione, Iper Pozione)
    const isPotionSlot =
      normTarget === 'pozione' ||
      normTarget === 'potion' ||
      normTarget === 'pozionepotion';
    const isSuperPotionSlot =
      normTarget === 'superpozione' ||
      normTarget === 'superpotion' ||
      normTarget === 'superpotionsuperpozione';
    const isHyperPotionSlot =
      normTarget === 'iperpozione' ||
      normTarget === 'hyperpotion' ||
      normTarget === 'hyperpotioniperpozione';

    if (isPotionSlot || isSuperPotionSlot || isHyperPotionSlot) {
      const targetCell = isHyperPotionSlot ? 'BB22' : isSuperPotionSlot ? 'BB19' : 'BB16';
      const displayName = isHyperPotionSlot ? 'Iper Pozione' : isSuperPotionSlot ? 'Super Pozione' : 'Pozione';

      let existingQty = 0;
      const readRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values/${encodeURIComponent(`'${escTrnr}'!${targetCell}`)}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (readRes.ok) {
        const readJson = await readRes.json();
        const rawVal = String(readJson.values?.[0]?.[0] || '').trim().toLowerCase();
        if (rawVal && rawVal !== 'x0' && rawVal !== '0') {
          const m = rawVal.match(/\d+/);
          if (m) existingQty = parseInt(m[0], 10) || 0;
        }
      }

      const nextQty = existingQty + addQty;
      const writeRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values:batchUpdate`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            valueInputOption: 'USER_ENTERED',
            data: [
              {
                range: `'${escTrnr}'!${targetCell}`,
                majorDimension: 'ROWS',
                values: [[`x${nextQty}`]]
              }
            ]
          })
        }
      );

      if (!writeRes.ok) {
        return {
          success: false,
          message: `Errore scrittura su ${trnrTitle}!${targetCell} (${writeRes.status})`,
          items: currentItems
        };
      }

      try {
        const refreshed = await fetchBorsaFromSheet(token, cleanId);
        return {
          success: true,
          message: `Aggiunto ${addQty}x ${displayName} nella sezione Healing (${targetCell} = x${nextQty}) su "${trnrTitle}".`,
          items: refreshed.items
        };
      } catch {
        // Fallback local update
        const found = currentItems.find((it) => it.section === 'HEALING' && normalizeItemKey(it.name) === normalizeItemKey(displayName));
        const nextItems = found
          ? currentItems.map((it) => (it.id === found.id ? { ...it, quantity: nextQty } : it))
          : currentItems;
        return {
          success: true,
          message: `Aggiunto ${addQty}x ${displayName} (${targetCell} = x${nextQty}) su "${trnrTitle}".`,
          items: nextItems
        };
      }
    }

    const targetSection: 'BORSA' | 'TASCA' = input.section === 'TASCA' ? 'TASCA' : 'BORSA';

    // 2. Check if already in currentItems (in target section or matching name across IT/EN)
    const existingItem =
      currentItems.find(
        (it) => it.section === targetSection && areSameItemNames(it.name, cleanName)
      ) ||
      (!input.section
        ? currentItems.find((it) => it.section !== 'HEALING' && areSameItemNames(it.name, cleanName))
        : undefined);

    if (existingItem) {
      const currQty =
        typeof existingItem.quantity === 'number'
          ? existingItem.quantity
          : parseInt(String(existingItem.quantity).replace(/\D/g, ''), 10) || 0;
      const nextQty = currQty + addQty;
      const updateRes = await updateBorsaItemQuantityOnSheet(token, cleanId, existingItem, nextQty);
      if (!updateRes.success) {
        return {
          success: false,
          message: updateRes.message,
          items: currentItems
        };
      }
      const nextItems = currentItems.map((it) =>
        it.id === existingItem.id ? { ...it, quantity: nextQty } : it
      );
      return {
        success: true,
        message: `Quantità aggiornata su "${trnrTitle}": ${existingItem.name} (x${nextQty}).`,
        items: nextItems
      };
    }

    // 3. Read live section range from TRNR to locate existing x0 row or first empty slot
    const isTasca = targetSection === 'TASCA';
    const rangeStr = isTasca ? `'${escTrnr}'!BI16:BO26` : `'${escTrnr}'!AY4:BO12`;
    const baseRow = isTasca ? 16 : 4;
    const baseColIdx = isTasca ? 60 : 50; // 60 = BI, 50 = AY
    const maxRows = isTasca ? 11 : 9;
    let nameColOffset = 0;
    let qtyColOffset = isTasca ? 5 : 3; // BN=65 (60+5), BB=53 (50+3)

    const sheetRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values/${encodeURIComponent(rangeStr)}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );

    if (!sheetRes.ok) {
      return {
        success: false,
        message: `Impossibile leggere ${rangeStr} dal foglio "${trnrTitle}" (${sheetRes.status}).`,
        items: currentItems
      };
    }

    const sheetJson = await sheetRes.json();
    const rows: string[][] = sheetJson.values || [];

    const HEADER_TOKENS = ['OGGETTI', 'STRUMENTI', 'OGGETTO', 'STRUMENTO', 'NOME', 'QUANTIT', 'QTA', 'QTÀ', 'QTY', 'DESCRIZIONE', 'EFFETTO', 'NOTE', 'SLOT', 'ITEM', 'TASCA'];

    const isHeaderRow = (cells: Array<{ text: string; colIdx: number }>) =>
      cells.length > 0 &&
      cells.every((c) => HEADER_TOKENS.some((tok) => c.text.toUpperCase().includes(tok)));

    // Infer exact columns & look for an existing row (e.g. with x0)
    let matchedRowNum: number | null = null;
    let matchedQtyCell: string | null = null;
    let matchedInlineName: string | null = null;
    let firstEmptyRowIdx: number | null = null;
    let hasSeparateQtyCol = false;

    for (let rIdx = 0; rIdx < maxRows; rIdx++) {
      const row = rows[rIdx] || [];
      const nonEmpties = row
        .map((c, colIdx) => ({ text: String(c || '').trim(), colIdx }))
        .filter((c) => c.text.length > 0 && c.text !== '-' && c.text !== '____' && c.text !== 'NONE');

      if (nonEmpties.length === 0) {
        if (firstEmptyRowIdx === null) {
          firstEmptyRowIdx = rIdx;
        }
        continue;
      }

      if (isHeaderRow(nonEmpties)) {
        // Detect header columns if present (e.g. QTA / QTY)
        for (const c of nonEmpties) {
          const up = c.text.toUpperCase();
          if (up.includes('QT') || up.includes('QTY') || up.includes('QUANTIT')) {
            qtyColOffset = c.colIdx;
            hasSeparateQtyCol = true;
          } else if (up.includes('OGGETT') || up.includes('STRUMENT') || up.includes('NOME') || up.includes('ITEM')) {
            nameColOffset = c.colIdx;
          }
        }
        continue;
      }

      // Non-header populated row: detect column offsets from real data
      const qtyCandidate = nonEmpties.find((c) =>
        /^\d+$/.test(c.text) || /^[xX]\s*\d+$/.test(c.text) || /^\d+\s*(?:x|pz|qt[àa]|qty|u)$/i.test(c.text)
      );
      const nameCandidate = nonEmpties.find((c) => c !== qtyCandidate);

      if (nameCandidate) {
        nameColOffset = nameCandidate.colIdx;
        if (qtyCandidate) {
          qtyColOffset = qtyCandidate.colIdx;
          hasSeparateQtyCol = true;
        }

        const cleanCellName = nameCandidate.text.replace(/\s*(?:[xX]|\*|\(|x\s*)\d+\)?$/, '').trim();
        if (normalizeItemKey(cleanCellName) === normTarget || areSameItemNames(cleanCellName, cleanName)) {
          matchedRowNum = baseRow + rIdx;
          if (qtyCandidate) {
            matchedQtyCell = `${colIndexToLetter(baseColIdx + qtyCandidate.colIdx)}${matchedRowNum}`;
          } else {
            const inlineMatch = nameCandidate.text.match(/^(.*?)\s*(?:[xX]|\*|\(|x\s*)(\d+)\)?$/);
            if (inlineMatch) {
              matchedInlineName = inlineMatch[1].trim();
              matchedQtyCell = `${colIndexToLetter(baseColIdx + nameCandidate.colIdx)}${matchedRowNum}`;
            } else if (!hasSeparateQtyCol) {
              matchedInlineName = cleanCellName;
              matchedQtyCell = `${colIndexToLetter(baseColIdx + nameCandidate.colIdx)}${matchedRowNum}`;
            } else {
              matchedQtyCell = `${colIndexToLetter(baseColIdx + qtyColOffset)}${matchedRowNum}`;
            }
          }
          break;
        }
      }
    }

    const updates: Array<{ range: string; majorDimension: string; values: string[][] }> = [];
    let successLocation = '';

    if (matchedRowNum !== null && matchedQtyCell) {
      const val = matchedInlineName ? `${matchedInlineName} x${addQty}` : `x${addQty}`;
      updates.push({
        range: `'${escTrnr}'!${matchedQtyCell}`,
        majorDimension: 'ROWS',
        values: [[val]]
      });
      successLocation = matchedQtyCell;
    } else {
      if (firstEmptyRowIdx === null) {
        const altSection = isTasca ? 'BORSA (AY4:BO12)' : 'TASCA (BI16:BO26)';
        return {
          success: false,
          message: `Tutti gli slot della sezione ${targetSection} sono già occupati. Prova a selezionare ${altSection}.`,
          items: currentItems
        };
      }

      const rowNum = baseRow + firstEmptyRowIdx;
      const nameCell = `${colIndexToLetter(baseColIdx + nameColOffset)}${rowNum}`;
      const inlineValue = `${cleanName} x${addQty}`;

      updates.push({
        range: `'${escTrnr}'!${nameCell}`,
        majorDimension: 'ROWS',
        values: [[inlineValue]]
      });
      successLocation = nameCell;
    }

    const batchRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values:batchUpdate`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          valueInputOption: 'USER_ENTERED',
          data: updates
        })
      }
    );

    if (!batchRes.ok) {
      const errText = await batchRes.text();
      console.warn('addItemToBorsaAndSheet batchUpdate error:', errText);
      return {
        success: false,
        message: `Errore durante il salvataggio su Google Sheets (${batchRes.status}).`,
        items: currentItems
      };
    }

    // Re-read synchronized Borsa from TRNR so UI state & coordinates match 100%
    try {
      const refreshed = await fetchBorsaFromSheet(token, cleanId);
      return {
        success: true,
        message: `Aggiunto ${cleanName} x${addQty} in ${targetSection} (${successLocation}) sul foglio "${trnrTitle}".`,
        items: refreshed.items
      };
    } catch {
      const fallbackRow = matchedRowNum || baseRow + (firstEmptyRowIdx ?? 0);
      const fallbackNameCell = `${colIndexToLetter(baseColIdx + nameColOffset)}${fallbackRow}`;
      const fallbackQtyCell = matchedQtyCell || fallbackNameCell;
      const fallbackNewItem: BorsaItem = {
        id: `trnr-${targetSection.toLowerCase()}-${Date.now()}`,
        name: cleanName,
        quantity: addQty,
        section: targetSection,
        category: input.category || (isTasca ? 'Tasca' : 'Oggetti tenuti'),
        description: input.description || 'Strumento aggiunto dall\'Enciclopedia.',
        slotIndex: currentItems.length + 1,
        cellLocation: fallbackNameCell,
        nameCell: fallbackNameCell,
        qtyCell: fallbackQtyCell,
        rowNumber: fallbackRow,
        isInlineQty: !matchedQtyCell || Boolean(matchedInlineName),
        imageUrl: resolveMergedItemImageUrl(cleanName, input.imageUrl),
        isFromItemSheet: true
      };
      return {
        success: true,
        message: `Aggiunto ${cleanName} x${addQty} in ${targetSection} (${successLocation}) sul foglio "${trnrTitle}".`,
        items: [...currentItems, fallbackNewItem]
      };
    }
  } catch (err: any) {
    console.error('addItemToBorsaAndSheet error:', err);
    return {
      success: false,
      message: err.message || 'Errore durante l\'aggiunta su Google Sheets',
      items: currentItems
    };
  }
}

export interface TransferItemBetweenTrnrParams {
  accessToken: string | null | undefined;
  sourceSpreadsheetId: string | null | undefined;
  sourceItems: BorsaItem[];
  targetSpreadsheetId: string;
  targetTrnrName: string;
  item: BorsaItem;
  transferQuantity: number;
}

/**
 * Transfers an item (in quantity 1..N) from the active TRNR's Google Sheet to another TRNR's Google Sheet.
 * Step 1: Reads recipient's Borsa and adds the transferred quantity first (aborts safely on error without touching sender).
 * Step 2: Decrements sender's quantity (or deletes/clears the row on sender's TRNR sheet if remaining quantity reaches 0).
 */
export async function transferItemBetweenTrnrSheets(
  params: TransferItemBetweenTrnrParams
): Promise<{
  success: boolean;
  message: string;
  nextSourceItems: BorsaItem[];
}> {
  const {
    accessToken,
    sourceSpreadsheetId,
    sourceItems,
    targetSpreadsheetId,
    targetTrnrName,
    item,
    transferQuantity
  } = params;

  let token = accessToken;
  if (!token) token = await getAccessToken();
  if (!token) {
    return {
      success: false,
      message: 'Autenticazione Google richiesta. Riconnetti il tuo account Google.',
      nextSourceItems: sourceItems
    };
  }

  const cleanSourceId =
    extractSpreadsheetId(sourceSpreadsheetId || '') ||
    (typeof localStorage !== 'undefined'
      ? extractSpreadsheetId(localStorage.getItem('pokelar_spreadsheet_id') || '')
      : null);
  const cleanTargetId = extractSpreadsheetId(targetSpreadsheetId || '');

  if (!cleanSourceId) {
    return {
      success: false,
      message: 'Foglio Google del mittente non collegato.',
      nextSourceItems: sourceItems
    };
  }
  if (!cleanTargetId) {
    return {
      success: false,
      message: `Seleziona un Foglio Google valido per ${targetTrnrName}.`,
      nextSourceItems: sourceItems
    };
  }
  if (cleanTargetId === cleanSourceId) {
    return {
      success: false,
      message: 'Non puoi trasferire un oggetto allo stesso Foglio Google mittente.',
      nextSourceItems: sourceItems
    };
  }

  const isHealing = item.section === 'HEALING' || item.category === 'Healing';
  const currentQty = isHealing && item.units && item.units.length > 0
    ? item.units.length
    : typeof item.quantity === 'number'
      ? item.quantity
      : parseInt(String(item.quantity).replace(/\D/g, ''), 10) || 1;

  const qtyToSend = Math.max(1, Math.min(currentQty, Math.floor(Number(transferQuantity) || 1)));
  const remainingQty = Math.max(0, currentQty - qtyToSend);

  // 1. Read destination TRNR sheet Borsa first to verify access & retrieve live rows
  let targetBorsaItems: BorsaItem[] = [];
  try {
    const targetBorsa = await fetchBorsaFromSheet(token, cleanTargetId);
    targetBorsaItems = targetBorsa.items;
  } catch (err: any) {
    return {
      success: false,
      message: `Impossibile leggere il Foglio Google di ${targetTrnrName}: ${err?.message || 'verifica i permessi di accesso'}`,
      nextSourceItems: sourceItems
    };
  }

  // 2. Add the transferred item(s) to recipient's TRNR sheet BEFORE decrementing sender
  const addResult = await addItemToBorsaAndSheet(token, cleanTargetId, targetBorsaItems, {
    name: item.name,
    quantity: qtyToSend,
    section: item.section,
    category: item.category,
    description: item.description,
    imageUrl: item.imageUrl
  });

  if (!addResult.success) {
    return {
      success: false,
      message: `Trasferimento annullato su "${targetTrnrName}": ${addResult.message}`,
      nextSourceItems: sourceItems
    };
  }

  // 3. Decrement or delete row from sender's TRNR sheet
  let updatedSourceItem: BorsaItem = { ...item, quantity: remainingQty };
  if (isHealing) {
    const maxU = item.maxUses || 2;
    const currentUnits =
      item.units && item.units.length > 0
        ? item.units
        : Array.from({ length: currentQty }).map((_, idx) => ({
            unitIndex: idx + 1,
            maxUses: maxU,
            usedCount: idx === 0 ? item.usedCount || 0 : 0
          }));
    const nextUnits = remainingQty > 0 ? currentUnits.slice(0, remainingQty) : [];
    const totalUsed = nextUnits.reduce((acc, u) => acc + u.usedCount, 0);
    updatedSourceItem = {
      ...item,
      quantity: remainingQty,
      units: nextUnits,
      usedCount: totalUsed
    };
  }

  const updateRes = await updateBorsaItemQuantityOnSheet(
    token,
    cleanSourceId,
    updatedSourceItem,
    remainingQty
  );

  if (!updateRes.success) {
    return {
      success: false,
      message: `Oggetto aggiunto a ${targetTrnrName}, ma errore nell'aggiornamento del tuo foglio: ${updateRes.message}`,
      nextSourceItems: sourceItems
    };
  }

  const nextSourceItems =
    remainingQty <= 0
      ? sourceItems.filter((it) => it.id !== item.id)
      : sourceItems.map((it) => (it.id === item.id ? updatedSourceItem : it));

  const actionNote = remainingQty <= 0 ? 'rimosso dal tuo inventario' : `rimasti x${remainingQty}`;
  return {
    success: true,
    message: `Trasferito ${item.name} x${qtyToSend} a ${targetTrnrName} (${actionNote}).`,
    nextSourceItems
  };
}

export interface TransferItemToWarehouseParams {
  accessToken: string | null | undefined;
  sourceSpreadsheetId: string | null | undefined;
  sourceItems: BorsaItem[];
  masterSpreadsheetId?: string | null;
  item: BorsaItem & { masterEffect?: string };
  transferQuantity: number;
}

/**
 * Trasferisce un oggetto (quantità 1..N) dalla BORSA del TRNR al Foglio "Magazzino Silph" del Foglio Master.
 * Step 1: Aggiorna la Scorta (o aggiunge una nuova riga) nel Magazzino Silph PRIMA di scalare dal mittente.
 * Step 2: Scala o elimina la riga dell'oggetto dal foglio TRNR del mittente.
 */
export async function transferItemToMasterWarehouse(
  params: TransferItemToWarehouseParams
): Promise<{
  success: boolean;
  message: string;
  nextSourceItems: BorsaItem[];
}> {
  const {
    accessToken,
    sourceSpreadsheetId,
    sourceItems,
    masterSpreadsheetId,
    item,
    transferQuantity
  } = params;

  let token = accessToken;
  if (!token) token = await getAccessToken();
  if (!token) {
    return {
      success: false,
      message: 'Autenticazione Google richiesta. Riconnetti il tuo account Google.',
      nextSourceItems: sourceItems
    };
  }

  const cleanSourceId =
    extractSpreadsheetId(sourceSpreadsheetId || '') ||
    (typeof localStorage !== 'undefined'
      ? extractSpreadsheetId(localStorage.getItem('pokelar_spreadsheet_id') || '')
      : null);

  if (!cleanSourceId) {
    return {
      success: false,
      message: 'Foglio Google del mittente non collegato.',
      nextSourceItems: sourceItems
    };
  }

  const isHealing = item.section === 'HEALING' || item.category === 'Healing';
  const currentQty =
    isHealing && item.units && item.units.length > 0
      ? item.units.length
      : typeof item.quantity === 'number'
        ? item.quantity
        : parseInt(String(item.quantity).replace(/\D/g, ''), 10) || 1;

  const qtyToSend = Math.max(1, Math.min(currentQty, Math.floor(Number(transferQuantity) || 1)));
  const remainingQty = Math.max(0, currentQty - qtyToSend);

  const { adjustMasterWarehouseStock } = await import('./adminMasterSheet');
  const whRes = await adjustMasterWarehouseStock({
    accessToken: token,
    masterSpreadsheetId,
    itemName: item.name,
    delta: qtyToSend,
    itemDefaults: {
      reparto: item.category && item.category !== 'Oggetti tenuti' ? item.category : 'Deposito Allenatori',
      impiego: 'Depositato da Borsa TRNR',
      description: item.description || '',
      effect: item.masterEffect || '',
      imageUrl: item.imageUrl || ''
    }
  });

  if (!whRes.success) {
    return {
      success: false,
      message: `Trasferimento su Magazzino Silph annullato: ${whRes.message}`,
      nextSourceItems: sourceItems
    };
  }

  let updatedSourceItem: BorsaItem = { ...item, quantity: remainingQty };
  if (isHealing) {
    const maxU = item.maxUses || 2;
    const currentUnits =
      item.units && item.units.length > 0
        ? item.units
        : Array.from({ length: currentQty }).map((_, idx) => ({
            unitIndex: idx + 1,
            maxUses: maxU,
            usedCount: idx === 0 ? item.usedCount || 0 : 0
          }));
    const nextUnits = remainingQty > 0 ? currentUnits.slice(0, remainingQty) : [];
    const totalUsed = nextUnits.reduce((acc, u) => acc + u.usedCount, 0);
    updatedSourceItem = {
      ...item,
      quantity: remainingQty,
      units: nextUnits,
      usedCount: totalUsed
    };
  }

  const updateRes = await updateBorsaItemQuantityOnSheet(
    token,
    cleanSourceId,
    updatedSourceItem,
    remainingQty
  );

  if (!updateRes.success) {
    // Rollback Magazzino Silph stock increment if sender TRNR deduction failed
    await adjustMasterWarehouseStock({
      accessToken: token,
      masterSpreadsheetId,
      itemName: item.name,
      delta: -qtyToSend
    }).catch(() => {});

    return {
      success: false,
      message: `Errore durante l'aggiornamento del tuo foglio TRNR (deposito annullato): ${updateRes.message}`,
      nextSourceItems: sourceItems
    };
  }

  const nextSourceItems =
    remainingQty <= 0
      ? sourceItems.filter((it) => it.id !== item.id)
      : sourceItems.map((it) => (it.id === item.id ? updatedSourceItem : it));

  const actionNote = remainingQty <= 0 ? 'rimosso dal tuo inventario' : `rimasti x${remainingQty}`;
  const stockNote = typeof whRes.newStock === 'number' ? ` · Scorta Magazzino: ${whRes.newStock}` : '';
  return {
    success: true,
    message: `Trasferito ${item.name} x${qtyToSend} al Magazzino Silph (${actionNote}${stockNote}).`,
    nextSourceItems
  };
}

/**
 * Parses trainer status (bio, attributes, social stats, skills, HP, and WILL) from the TRNR sheet
 */
/**
 * Parses trainer status (bio, attributes, social stats, skills, HP, WILL, and player portrait)
 * from the TRNR sheet following the exact coordinate layout:
 * - STR = AG3:AH4
 * - DEX = AG6:AH7
 * - VIT = AG9:AH10
 * - INS = AG12:AH13
 * - TOU = AG17:AH18
 * - COO = AG20:AH21
 * - BEA = AG23:AH24
 * - CUT = AG26:AH27
 * - CLE = AG29:AH30
 * - HP Max = E33:G33
 * - HP Current = B33:D33 (target update cell: B33)
 * - Will Max = K33:M33
 * - Will Current = H33:J33 (target update cell: H33)
 * - SKILL = AV3:AV21 (rows 3 to 21 in column AV, with labels in AU/AT/AS)
 * - NAME = F23:M23
 * - AGE = F25:H25
 * - RANK = I26:M27
 * - NATURE = F28:M28
 * - Player image = B7:M20
 */
export function parseTrainerStatusFromSheet(rows: string[][]): TrainerStatus {
  let name = 'Allenatore';
  let age: string | number = '16';
  let rank = 'Rookie';
  let nature = 'Determinato';
  let concept = 'Esploratore';
  let imageUrl: string | undefined = undefined;

  let hpCurrent = 10;
  let hpMax = 10;
  let hpCell = 'B33';
  let willCurrent = 6;
  let willMax = 6;
  let willCell = 'H33';

  const stats = {
    strength: 2,
    dexterity: 2,
    vitality: 2,
    special: 1,
    insight: 2,
    accuracy: 0
  };

  const socialStats = {
    tough: 1,
    cool: 1,
    beauty: 1,
    cute: 1,
    clever: 1
  };

  const skills: Record<string, number> = {
    brawl: 0,
    channel: 0,
    clash: 0,
    evasion: 0,
    alert: 0,
    athletic: 0,
    nature: 0,
    stealth: 0,
    charm: 0,
    etiquette: 0,
    intimidate: 0,
    perform: 0
  };

  if (!rows || rows.length === 0) {
    return {
      name,
      age,
      rank,
      nature,
      concept,
      imageUrl,
      hpCurrent,
      hpMax,
      hpCell,
      willCurrent,
      willMax,
      willCell,
      stats,
      socialStats,
      skills: skills as any,
      rawSheetFound: false
    };
  }

  // --- Range Extraction Helpers ---
  const parseNumFromRange = (
    rStart: number,
    rEnd: number,
    cStart: number,
    cEnd: number,
    minVal = 0,
    maxVal = 999
  ): number | null => {
    for (let r = rStart; r <= rEnd; r++) {
      if (!rows[r]) continue;
      for (let c = cStart; c <= cEnd; c++) {
        const val = rows[r][c];
        if (val !== undefined && val !== null) {
          const str = String(val).trim();
          if (!str) continue;
          const n = parseInt(str, 10);
          if (!isNaN(n) && n >= minVal && n <= maxVal) {
            return n;
          }
        }
      }
    }
    return null;
  };

  const parseStrFromRange = (
    rStart: number,
    rEnd: number,
    cStart: number,
    cEnd: number,
    ignoreKeywords: string[] = []
  ): string | null => {
    for (let r = rStart; r <= rEnd; r++) {
      if (!rows[r]) continue;
      for (let c = cStart; c <= cEnd; c++) {
        const val = rows[r][c];
        if (val !== undefined && val !== null) {
          const str = String(val).trim();
          if (!str) continue;
          const up = str.toUpperCase();
          if (ignoreKeywords.some((kw) => up === kw || up.startsWith(kw + ':') || up.endsWith(':' + kw))) {
            continue;
          }
          if (str.length > 0) return str;
        }
      }
    }
    return null;
  };

  const parseImageFromRange = (
    rStart: number,
    rEnd: number,
    cStart: number,
    cEnd: number
  ): string | null => {
    for (let r = rStart; r <= rEnd; r++) {
      if (!rows[r]) continue;
      for (let c = cStart; c <= cEnd; c++) {
        const val = rows[r][c];
        if (!val) continue;
        const str = String(val).trim();
        if (!str) continue;

        // Direct URL
        if (str.startsWith('http://') || str.startsWith('https://')) {
          const driveMatch = str.match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([a-zA-Z0-9_-]+)/i);
          if (driveMatch && driveMatch[1]) {
            return `https://lh3.googleusercontent.com/d/${driveMatch[1]}`;
          }
          return str;
        }

        // Google Sheet =IMAGE("url") formula
        const imgFormulaMatch = str.match(/=IMAGE\(\s*["']([^"']+)["']/i);
        if (imgFormulaMatch && imgFormulaMatch[1]) {
          const u = imgFormulaMatch[1];
          const driveMatch = u.match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([a-zA-Z0-9_-]+)/i);
          if (driveMatch && driveMatch[1]) {
            return `https://lh3.googleusercontent.com/d/${driveMatch[1]}`;
          }
          return u;
        }

        // Base64
        if (str.startsWith('data:image/')) {
          return str;
        }
      }
    }
    return null;
  };

  // 1. BIO COORDINATES
  // NAME = F23:M23 (row 22, cols 5..12)
  const exactName = parseStrFromRange(22, 22, 5, 12, ['NOME', 'NAME', 'TRAINER']);
  if (exactName) name = exactName;

  // AGE = F25:H25 (row 24, cols 5..7)
  const exactAge = parseStrFromRange(24, 24, 5, 7, ['ETA', 'ETÀ', 'AGE', 'ANNI']);
  if (exactAge) age = exactAge;

  // RANK = I26:M27 (rows 25..26, cols 8..12)
  const exactRank = parseStrFromRange(25, 26, 8, 12, ['RANK', 'LIVELLO', 'GRADO']);
  if (exactRank) rank = exactRank;

  // NATURE = F28:M28 (row 27, cols 5..12)
  const exactNature = parseStrFromRange(27, 27, 5, 12, ['NATURA', 'NATURE', 'CARATTERE', 'TEMPERAMENTO']);
  if (exactNature) {
    nature = exactNature;
    concept = exactNature;
  }

  // PLAYER IMAGE = B7:M20 (rows 6..19, cols 1..12)
  const exactImage = parseImageFromRange(6, 19, 1, 12);
  if (exactImage) imageUrl = exactImage;

  // 2. HP & WILL COORDINATES
  // HP Max = E33:G33 (row 32, cols 4..6)
  const exactHpMax = parseNumFromRange(32, 32, 4, 6, 1, 100);
  if (exactHpMax !== null) hpMax = exactHpMax;

  // HP Current = B33:D33 (row 32, cols 1..3) -> Update target cell: B33
  const exactHpCurrent = parseNumFromRange(32, 32, 1, 3, 0, 100);
  if (exactHpCurrent !== null) {
    hpCurrent = exactHpCurrent;
    hpCell = 'B33';
  }

  // Will Max = K33:M33 (row 32, cols 10..12)
  const exactWillMax = parseNumFromRange(32, 32, 10, 12, 1, 50);
  if (exactWillMax !== null) willMax = exactWillMax;

  // Will Current = H33:J33 (row 32, cols 7..9) -> Update target cell: H33
  const exactWillCurrent = parseNumFromRange(32, 32, 7, 9, 0, 50);
  if (exactWillCurrent !== null) {
    willCurrent = exactWillCurrent;
    willCell = 'H33';
  }

  // 3. PRIMARY ATTRIBUTES COORDINATES
  // STR = AG3:AH4 (rows 2..3, cols 32..33)
  const exactStr = parseNumFromRange(2, 3, 32, 33, 0, 20);
  if (exactStr !== null) stats.strength = exactStr;

  // DEX = AG6:AH7 (rows 5..6, cols 32..33)
  const exactDex = parseNumFromRange(5, 6, 32, 33, 0, 20);
  if (exactDex !== null) stats.dexterity = exactDex;

  // VIT = AG9:AH10 (rows 8..9, cols 32..33)
  const exactVit = parseNumFromRange(8, 9, 32, 33, 0, 20);
  if (exactVit !== null) stats.vitality = exactVit;

  // INS = AG12:AH13 (rows 11..12, cols 32..33)
  const exactIns = parseNumFromRange(11, 12, 32, 33, 0, 20);
  if (exactIns !== null) stats.insight = exactIns;

  // 4. SOCIAL STATS COORDINATES
  // TOU = AG17:AH18 (rows 16..17, cols 32..33)
  const exactTou = parseNumFromRange(16, 17, 32, 33, 0, 20);
  if (exactTou !== null) socialStats.tough = exactTou;

  // COO = AG20:AH21 (rows 19..20, cols 32..33)
  const exactCoo = parseNumFromRange(19, 20, 32, 33, 0, 20);
  if (exactCoo !== null) socialStats.cool = exactCoo;

  // BEA = AG23:AH24 (rows 22..23, cols 32..33)
  const exactBea = parseNumFromRange(22, 23, 32, 33, 0, 20);
  if (exactBea !== null) socialStats.beauty = exactBea;

  // CUT = AG26:AH27 (rows 25..26, cols 32..33)
  const exactCut = parseNumFromRange(25, 26, 32, 33, 0, 20);
  if (exactCut !== null) socialStats.cute = exactCut;

  // CLE = AG29:AH30 (rows 28..29, cols 32..33)
  const exactCle = parseNumFromRange(28, 29, 32, 33, 0, 20);
  if (exactCle !== null) socialStats.clever = exactCle;

  // 5. SKILLS COORDINATES:
  // Names = AM3:AP23 (cols 38..41, rows 2..22)
  // Values = AV3:AV23 (col 47, rows 2..22)
  // Grouped into 5 categories: FIGHT (first 4), SURVIVE (next 4), SOCIAL, KNOW, EXTRA
  const skillList: TrainerSkillEntry[] = [];
  let activeCategoryHeader: 'FIGHT' | 'SURVIVE' | 'SOCIAL' | 'KNOW' | 'EXTRA' | null = null;

  for (let r = 2; r <= 22; r++) {
    const rowNumberInSheet = r + 1;

    // Inspect cells in AM..AP (cols 38, 39, 40, 41)
    const textCells: string[] = [];
    for (const c of [38, 39, 40, 41]) {
      const v = rows[r]?.[c];
      if (v !== undefined && v !== null) {
        const s = String(v).trim();
        if (s.length > 0 && !['SKILL', 'ABILITÀ', 'POKÉROLE', 'SPECIALI', 'NOME', 'NAME'].includes(s.toUpperCase())) {
          textCells.push(s);
        }
      }
    }

    if (textCells.length === 0) continue;

    // Check if any cell in the row is a category keyword
    let rowCategory: 'FIGHT' | 'SURVIVE' | 'SOCIAL' | 'KNOW' | 'EXTRA' | null = null;
    let skillName: string | null = null;

    for (const text of textCells) {
      const up = text.toUpperCase();
      if (['FIGHT', 'COMBAT', 'COMBATTIMENTO', 'LOTTA'].includes(up)) {
        rowCategory = 'FIGHT';
      } else if (['SURVIVE', 'SURVIVAL', 'SOPRAVVIVENZA'].includes(up)) {
        rowCategory = 'SURVIVE';
      } else if (['SOCIAL', 'SOCIALE', 'SOCIALI'].includes(up)) {
        rowCategory = 'SOCIAL';
      } else if (['KNOW', 'KNOWLEDGE', 'CONOSCENZA', 'CONOSCENZE'].includes(up)) {
        rowCategory = 'KNOW';
      } else if (['EXTRA', 'SPECIAL', 'SPECIALI', 'ALTRO'].includes(up)) {
        rowCategory = 'EXTRA';
      } else if (!skillName) {
        skillName = text;
      }
    }

    // If row only contained a category header, record it for subsequent rows
    if (rowCategory && !skillName) {
      activeCategoryHeader = rowCategory;
      continue;
    }

    // If still no skill name found, skip
    if (!skillName) continue;

    // Value from AV (col 47) or nearby AU/AW
    let val = 0;
    for (const c of [47, 46, 48]) {
      const v = rows[r]?.[c];
      if (v !== undefined && v !== null) {
        const n = parseInt(String(v).trim(), 10);
        if (!isNaN(n) && n >= 0 && n <= 10) {
          val = n;
          break;
        }
      }
    }

    // Determine category:
    // 1. Explicit in row
    // 2. Or from preceding header row
    // 3. Or positional 5-category rule: first 4 in FIGHT, next 4 in SURVIVE, then SOCIAL, then KNOW, then EXTRA
    let category: 'FIGHT' | 'SURVIVE' | 'SOCIAL' | 'KNOW' | 'EXTRA';
    if (rowCategory) {
      category = rowCategory;
    } else if (activeCategoryHeader) {
      category = activeCategoryHeader;
    } else {
      const skillIdx = skillList.length;
      if (skillIdx < 4) category = 'FIGHT';
      else if (skillIdx < 8) category = 'SURVIVE';
      else if (skillIdx < 12) category = 'SOCIAL';
      else if (skillIdx < 16) category = 'KNOW';
      else category = 'EXTRA';
    }

    const up = skillName.toUpperCase();
    let baseAttrName = 'INS';

    if (category === 'FIGHT') {
      if (up.includes('BRAWL') || up.includes('RISSA') || up.includes('LOTTA') || up.includes('PUGILATO') || up.includes('CLASH') || up.includes('SCONTRO')) baseAttrName = 'STR';
      else if (up.includes('EVASION') || up.includes('SCHIVATA') || up.includes('DODGE') || up.includes('RIFLESSI')) baseAttrName = 'DEX';
      else if (up.includes('ATHLETIC') || up.includes('ATLETICA')) baseAttrName = 'STR/DEX';
      else if (up.includes('CHANNEL') || up.includes('CANALIZZ')) baseAttrName = 'INS';
      else baseAttrName = 'STR';
    } else if (category === 'SURVIVE') {
      if (up.includes('STEALTH') || up.includes('FURTIV') || up.includes('NASCOND')) baseAttrName = 'DEX';
      else if (up.includes('ALERT') || up.includes('ALLERTA') || up.includes('PERCEZ')) baseAttrName = 'INS';
      else if (up.includes('NATURE') || up.includes('NATURA') || up.includes('TRACCE')) baseAttrName = 'INS';
      else if (up.includes('SURVIVAL') || up.includes('SOPRAVVIV')) baseAttrName = 'INS';
      else if (up.includes('ATHLETIC') || up.includes('ATLETICA')) baseAttrName = 'STR/DEX';
      else baseAttrName = 'INS';
    } else if (category === 'SOCIAL') {
      if (up.includes('CHARM') || up.includes('FASCINO') || up.includes('SIMPATIA') || up.includes('SEDUZ') || up.includes('GRAZIA') || up.includes('CUTE')) baseAttrName = 'CUT';
      else if (up.includes('PERFORM') || up.includes('ESIBIRSI') || up.includes('SPETTACOLO') || up.includes('BELEZZA') || up.includes('BEAUTY') || up.includes('DANZA') || up.includes('CANTO')) baseAttrName = 'BEA';
      else if (up.includes('INTIMIDATE') || up.includes('INTIMIDIRE') || up.includes('MINACCIA') || up.includes('TOUGH') || up.includes('TOSTO')) baseAttrName = 'STR/TOU';
      else if (up.includes('ETIQUETTE') || up.includes('ETICHETTA') || up.includes('GALATEO') || up.includes('DIPLOMAZIA')) baseAttrName = 'INS';
      else if (up.includes('DECEPTION') || up.includes('INGANNO') || up.includes('RAGGIRARE') || up.includes('ASTUZIA') || up.includes('CLEVER')) baseAttrName = 'CLE';
      else if (up.includes('PERSUAS') || up.includes('NEGOZ')) baseAttrName = 'CLE';
      else baseAttrName = 'INS';
    } else if (category === 'KNOW') {
      if (up.includes('TACTICS') || up.includes('TATTICA') || up.includes('STRATEGIA')) baseAttrName = 'INS';
      else if (up.includes('SCIENCE') || up.includes('SCIENZA') || up.includes('CHIMICA') || up.includes('BIOLOG')) baseAttrName = 'INS';
      else if (up.includes('MEDICINE') || up.includes('MEDICINA') || up.includes('CURA') || up.includes('SOCCORSO')) baseAttrName = 'INS';
      else if (up.includes('LORE') || up.includes('CONOSCENZA') || up.includes('POKÉMON') || up.includes('POKEMON') || up.includes('STORIA')) baseAttrName = 'INS';
      else if (up.includes('TECH') || up.includes('TECNOLOGIA') || up.includes('INFORMATICA')) baseAttrName = 'INS';
      else baseAttrName = 'INS';
    } else {
      if (up.includes('CRAFT') || up.includes('ARTIGIANATO') || up.includes('MECCANICA') || up.includes('GUIDA') || up.includes('PILOTA')) baseAttrName = 'DEX';
      else baseAttrName = 'INS';
    }

    let baseAttrVal = stats.insight;
    if (baseAttrName === 'STR') baseAttrVal = stats.strength;
    else if (baseAttrName === 'DEX') baseAttrVal = stats.dexterity;
    else if (baseAttrName === 'VIT') baseAttrVal = stats.vitality;
    else if (baseAttrName === 'CUT') baseAttrVal = socialStats.cute;
    else if (baseAttrName === 'BEA') baseAttrVal = socialStats.beauty;
    else if (baseAttrName === 'TOU') baseAttrVal = socialStats.tough;
    else if (baseAttrName === 'COO') baseAttrVal = socialStats.cool;
    else if (baseAttrName === 'CLE') baseAttrVal = socialStats.clever;
    else if (baseAttrName === 'STR/DEX') baseAttrVal = Math.max(stats.strength, stats.dexterity);
    else if (baseAttrName === 'STR/TOU') baseAttrVal = Math.max(stats.strength, socialStats.tough);

    const key = skillName.toLowerCase().replace(/[^a-z0-9]/g, '_');
    skills[key] = val;
    skillList.push({
      name: skillName,
      key,
      value: val,
      category,
      baseAttrName,
      baseAttrVal,
      rowInSheet: rowNumberInSheet
    });
  }

  // --- SECONDARY FALLBACK SCAN (If exact coordinates were empty on custom templates) ---
  for (let r = 0; r < Math.min(rows.length, 45); r++) {
    const row = rows[r] || [];
    for (let c = 0; c < row.length; c++) {
      const cellText = String(row[c] || '').trim();
      const up = cellText.toUpperCase();

      if (name === 'Allenatore' && (up === 'NOME' || up === 'NAME' || up === 'TRAINER')) {
        const nextVal = String(row[c + 1] || row[c + 2] || '').trim();
        if (nextVal && nextVal.length > 1 && !['AGE', 'RANK', 'HP', 'WILL', 'LEVEL'].includes(nextVal.toUpperCase())) {
          name = nextVal;
        }
      }
      if (age === '16' && (up === 'ETA' || up === 'ETÀ' || up === 'AGE')) {
        const nextVal = String(row[c + 1] || row[c + 2] || '').trim();
        if (nextVal) age = nextVal;
      }
      if (rank === 'Rookie' && (up === 'RANK' || up === 'LIVELLO')) {
        const nextVal = String(row[c + 1] || row[c + 2] || '').trim();
        if (nextVal && !['BASE', 'MAX', 'HP', 'WILL'].includes(nextVal.toUpperCase())) rank = nextVal;
      }
      if (concept === 'Esploratore' && (up === 'NATURA' || up === 'NATURE' || up === 'CONCETTO' || up === 'CONCEPT')) {
        const nextVal = String(row[c + 1] || row[c + 2] || '').trim();
        if (nextVal) {
          nature = nextVal;
          concept = nextVal;
        }
      }
    }
  }

  return {
    name,
    age,
    rank,
    nature,
    concept,
    imageUrl,
    hpCurrent: Math.max(0, Math.min(hpMax, hpCurrent)),
    hpMax,
    hpCell,
    willCurrent: Math.max(0, Math.min(willMax, willCurrent)),
    willMax,
    willCell,
    stats,
    socialStats,
    skills: skills as any,
    skillList,
    rawSheetFound: true
  };
}

/**
 * Updates a trainer's HP or WILL cell directly in Google Sheets
 */
export async function updateTrainerHpWillOnSheet(
  accessToken: string | null | undefined,
  spreadsheetId: string | null | undefined,
  cell: string,
  value: number
): Promise<{ success: boolean; message: string }> {
  let token = accessToken;
  if (!token) token = await getAccessToken();
  if (!token) return { success: false, message: 'Autenticazione richiesta.' };

  const cleanId = extractSpreadsheetId(spreadsheetId || '');
  if (!cleanId) return { success: false, message: 'ID foglio non valido.' };

  try {
    const trnrTitle = await detectTrnrSheetTitle(token, cleanId);
    const escTrnr = trnrTitle.replace(/'/g, "''");
    const range = encodeURIComponent(`'${escTrnr}'!${cell}`);
    const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values/${range}?valueInputOption=USER_ENTERED`;

    const res = await fetch(url, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        range: `'${trnrTitle}'!${cell}`,
        majorDimension: 'ROWS',
        values: [[value]]
      })
    });

    if (!res.ok) {
      const errText = await res.text();
      console.warn('Google Sheets updateTrainerHpWill error:', errText);
      return { success: false, message: `Errore salvataggio cella ${cell} (${res.status})` };
    }

    const now = new Date();
    const timeFormatted = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    return { success: true, message: `Aggiornato ${cell} = ${value} alle ${timeFormatted}` };
  } catch (err: any) {
    console.error('updateTrainerHpWillOnSheet error:', err);
    return { success: false, message: err.message || 'Errore salvataggio' };
  }
}

/**
 * Detects the exact title of the 'PKMN' sheet tab in a spreadsheet
 */
export async function detectPkmnSheetTitle(
  accessToken: string,
  spreadsheetId: string
): Promise<string> {
  const cleanId = extractSpreadsheetId(spreadsheetId);
  if (!cleanId) return 'PKMN';

  try {
    const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}?fields=sheets.properties(title)`;
    const res = await fetch(metaUrl, {
      headers: { Authorization: `Bearer ${accessToken}` }
    });
    if (!res.ok) return 'PKMN';
    const data = await res.json();
    const titles: string[] = (data.sheets || []).map((s: any) => s.properties?.title || '').filter(Boolean);

    return (
      titles.find((t) => t.trim().toUpperCase() === 'PKMN') ||
      titles.find((t) => t.trim().toUpperCase().includes('PKMN')) ||
      titles.find((t) => t.trim().toUpperCase().includes('POKEMON')) ||
      titles[0] ||
      'PKMN'
    );
  } catch {
    return 'PKMN';
  }
}

/**
 * Overwrites a single Pokémon's HP Current and/or WILL Current directly in the Google Sheets PKMN tab.
 * Resolves exact cell coordinates dynamically if not cached yet on the PokemonMember.
 */
export async function updatePokemonHpWillOnSheet(
  accessToken: string | null | undefined,
  spreadsheetId: string | null | undefined,
  pokemon: PokemonMember,
  updates: { hpCurrent?: number; willCurrent?: number }
): Promise<{
  success: boolean;
  message: string;
  hpCurrentCell?: string;
  willCurrentCell?: string;
  pkmnSheetTitle?: string;
}> {
  let token = accessToken;
  if (!token) token = await getAccessToken();
  if (!token) return { success: false, message: 'Autenticazione Google richiesta per salvare su Drive.' };

  const cleanId = extractSpreadsheetId(spreadsheetId || '');
  if (!cleanId) return { success: false, message: 'Nessun foglio Google Drive collegato.' };

  if (updates.hpCurrent === undefined && updates.willCurrent === undefined) {
    return { success: false, message: 'Nessuna modifica da salvare.' };
  }

  try {
    const pkmnTitle = pokemon.pkmnSheetTitle || (await detectPkmnSheetTitle(token, cleanId));
    const escPkmn = pkmnTitle.replace(/'/g, "''");

    let targetHpCell = pokemon.hpCurrentCell;
    let targetWillCell = pokemon.willCurrentCell;

    const needsHpLookup = updates.hpCurrent !== undefined && !targetHpCell;
    const needsWillLookup = updates.willCurrent !== undefined && !targetWillCell;

    if (needsHpLookup || needsWillLookup) {
      const rangeQuery = encodeURIComponent(`'${escPkmn}'!A1:ZZ500`);
      const valuesUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values/${rangeQuery}`;
      const valuesRes = await fetch(valuesUrl, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (valuesRes.ok) {
        const valuesData = await valuesRes.json();
        const rows: string[][] = valuesData.values || [];
        const parsed = parseAllPokemonFromSheet(rows, pkmnTitle);
        const norm = (v?: string) => (v || '').trim().toLowerCase();
        const match =
          parsed.find((m) => m.id === pokemon.id) ||
          parsed.find(
            (m) =>
              norm(m.nickname) === norm(pokemon.nickname) &&
              norm(m.species) === norm(pokemon.species)
          ) ||
          parsed.find((m) => norm(m.name) === norm(pokemon.name));
        if (match) {
          if (!targetHpCell && match.hpCurrentCell) targetHpCell = match.hpCurrentCell;
          if (!targetWillCell && match.willCurrentCell) targetWillCell = match.willCurrentCell;
        }
      }
    }

    const batchData: { range: string; majorDimension: 'ROWS'; values: [[number]] }[] = [];
    const updatedParts: string[] = [];

    if (updates.hpCurrent !== undefined) {
      if (!targetHpCell) {
        return {
          success: false,
          message: `Cella HP Current non trovata per ${pokemon.name} nel foglio "${pkmnTitle}".`
        };
      }
      batchData.push({
        range: `'${pkmnTitle}'!${targetHpCell}`,
        majorDimension: 'ROWS',
        values: [[updates.hpCurrent]]
      });
      updatedParts.push(`HP ${targetHpCell}=${updates.hpCurrent}`);
    }

    if (updates.willCurrent !== undefined) {
      if (!targetWillCell) {
        return {
          success: false,
          message: `Cella WILL Current non trovata per ${pokemon.name} nel foglio "${pkmnTitle}".`
        };
      }
      batchData.push({
        range: `'${pkmnTitle}'!${targetWillCell}`,
        majorDimension: 'ROWS',
        values: [[updates.willCurrent]]
      });
      updatedParts.push(`WILL ${targetWillCell}=${updates.willCurrent}`);
    }

    const batchUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values:batchUpdate`;
    const batchRes = await fetch(batchUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data: batchData
      })
    });

    if (!batchRes.ok) {
      // Fallback to single-cell PUT requests
      for (const item of batchData) {
        const putUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values/${encodeURIComponent(item.range)}?valueInputOption=USER_ENTERED`;
        const putRes = await fetch(putUrl, {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(item)
        });
        if (!putRes.ok) {
          const errText = await putRes.text();
          console.warn('Google Sheets updatePokemonHpWill error:', errText);
          return {
            success: false,
            message: `Errore salvataggio sul foglio "${pkmnTitle}" (${putRes.status})`
          };
        }
      }
    }

    const now = new Date();
    const timeFormatted = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    return {
      success: true,
      message: `${pokemon.name} aggiornato su "${pkmnTitle}" (${updatedParts.join(', ')}) alle ${timeFormatted}`,
      hpCurrentCell: targetHpCell,
      willCurrentCell: targetWillCell,
      pkmnSheetTitle: pkmnTitle
    };
  } catch (err: any) {
    console.error('updatePokemonHpWillOnSheet error:', err);
    return { success: false, message: err.message || 'Errore salvataggio su Google Drive' };
  }
}

export interface PkmnSheetSlotInfo {
  slotNumber: number;
  startRow1Based: number;
  endRow1Based: number;
  rangeBToDS: string;
  isOccupied: boolean;
  isTemplateValid: boolean;
  parsedPokemon: PokemonMember | null;
}

const PKMN_BLOCK_WIDTH = 122; // Columns B (index 1) .. DS (index 122)
const PKMN_BLOCK_HEIGHT = 18; // Rows e.g. 2..19, 21..38, 40..57, 59..76
const PKMN_BLOCK_STEP = 19;

const PKMN_TEMPLATE_LABELS = new Set([
  'NICKNAME',
  'SPECIES',
  'RANK',
  'NATURE',
  'TYPING',
  'SIZE',
  'STATUS',
  'HP',
  'WILL',
  'VOLONTÀ',
  'VOLONTA',
  'WP',
  'BASE',
  'MAX',
  'MASSIMO',
  'CURRENT',
  'ATTUALE',
  'STR',
  'DEX',
  'VIT',
  'SPE',
  'INS',
  'ACC',
  'TOU',
  'COO',
  'BEA',
  'CUT',
  'CLE',
  'DEF',
  'SP. DEF',
  'SP.DEF',
  'SP DEF',
  'EVASION',
  'INITIATIVE',
  'CLASH (P)',
  'CLASH (S)',
  'BRAWL',
  'CHANNEL',
  'CLASH',
  'ALERT',
  'ATHLETIC',
  'STEALTH',
  'CHARM',
  'ETIQUETTE',
  'INTIMIDATE',
  'PERFORM',
  'ABILITIES',
  'NAME',
  'TYPE',
  'CAT',
  'CATEGORY',
  'ACCURACY',
  'DAMAGE',
  'ADDED EFFECTS',
  'EFFECTS',
  'VERY WEAK',
  'WEAK',
  'RESIST',
  'VERY RESISTED',
  'IMMUNE',
  'EVOLUTION LINE',
  'TOTAL',
  'LIMIT',
  'EXTRA',
  'SOCIAL',
  'FIGHT',
  'SURVIVE',
  'KNOW',
  'LEARNSET',
  'BONUS',
  'MOD',
  'BUFF',
  'DEBUFF',
  'STAGE',
  'STAGES',
  'POKEMON',
  'POKÉMON'
]);

/**
 * Discovers exact 18-row Pokémon blocks (B2:DS19, B21:DS38, B40:DS57, B59:DS76, ...) in a PKMN tab.
 */
export function findPkmnSlotBlocks(
  formattedRows: string[][],
  pkmnSheetTitle?: string
): PkmnSheetSlotInfo[] {
  if (!formattedRows || formattedRows.length === 0) return [];

  const detectedStarts: Array<{ slotNumber: number; startRow1Based: number }> = [];

  for (let r = 0; r < formattedRows.length; r++) {
    const firstCell = String(formattedRows[r]?.[0] || '').trim();
    if (/^\d+$/.test(firstCell)) {
      const slotNum = parseInt(firstCell, 10);
      if (slotNum >= 1 && slotNum <= 50) {
        detectedStarts.push({ slotNumber: slotNum, startRow1Based: r + 1 });
      }
    }
  }

  // Fallback if Column A doesn't have slot numbers
  if (detectedStarts.length === 0) {
    const fallbackBlocks = splitSheetIntoBlocksWithOffsets(formattedRows);
    fallbackBlocks.forEach((b, idx) => {
      const start1 = b.startRow === 0 ? 2 : b.startRow + 1;
      detectedStarts.push({ slotNumber: idx + 1, startRow1Based: start1 });
    });
  }

  // Deduplicate & sort by start row
  const uniqueStarts: Array<{ slotNumber: number; startRow1Based: number }> = [];
  for (const item of detectedStarts.sort((a, b) => a.startRow1Based - b.startRow1Based)) {
    const prev = uniqueStarts[uniqueStarts.length - 1];
    if (!prev || item.startRow1Based - prev.startRow1Based >= 14) {
      uniqueStarts.push(item);
    }
  }

  // Also check if additional 19-row slots exist after the last numbered slot in formattedRows
  if (uniqueStarts.length > 0) {
    let last = uniqueStarts[uniqueStarts.length - 1];
    while (last.startRow1Based + PKMN_BLOCK_STEP - 1 < formattedRows.length) {
      const nextStart = last.startRow1Based + PKMN_BLOCK_STEP;
      const slice = formattedRows.slice(nextStart - 1, nextStart - 1 + PKMN_BLOCK_HEIGHT);
      const hasTemplateMarker = slice.some((row) =>
        (row || []).some((cell) => {
          const up = String(cell || '').trim().toUpperCase();
          return up === 'NICKNAME' || up === 'SPECIES' || up === 'STR' || up === 'HP';
        })
      );
      if (!hasTemplateMarker) break;
      last = { slotNumber: last.slotNumber + 1, startRow1Based: nextStart };
      uniqueStarts.push(last);
    }
  }

  return uniqueStarts.map(({ slotNumber, startRow1Based }) => {
    const endRow1Based = startRow1Based + PKMN_BLOCK_HEIGHT - 1;
    const blockSlice = formattedRows.slice(startRow1Based - 1, endRow1Based);
    const parsed = parseSinglePokemonBlock(
      blockSlice,
      slotNumber,
      startRow1Based - 1,
      pkmnSheetTitle
    );

    let isOccupied = false;
    if (parsed && parsed.name) {
      const nameUpper = parsed.name.trim().toUpperCase();
      const specUpper = (parsed.species || '').trim().toUpperCase();
      if (
        nameUpper !== 'SOCIAL' &&
        nameUpper !== 'ETIQUETTE' &&
        specUpper !== 'ETIQUETTE' &&
        nameUpper !== '_____' &&
        nameUpper !== '-' &&
        nameUpper !== '#'
      ) {
        parsed.slotNumber = slotNumber;
        parsed.blockRange = `B${startRow1Based}:DS${endRow1Based}`;
        isOccupied = true;
      }
    }

    const isTemplateValid = blockSlice.some((row) =>
      (row || []).some((cell) => {
        const up = String(cell || '').trim().toUpperCase();
        return up === 'NICKNAME' || up === 'SPECIES' || up === 'STR' || up === 'HP';
      })
    );

    return {
      slotNumber,
      startRow1Based,
      endRow1Based,
      rangeBToDS: `B${startRow1Based}:DS${endRow1Based}`,
      isOccupied,
      isTemplateValid,
      parsedPokemon: isOccupied ? parsed : null
    };
  });
}

/**
 * Shifts relative intra-sheet cell row references inside a Google Sheets formula
 * when moving a Pokémon block from [srcStartRow..srcEndRow] to another slot (+rowDelta).
 * String literals and cross-sheet references (e.g. Pokedex!A2:Z100) are preserved untouched.
 */
export function shiftPkmnFormulaRows(
  formula: string,
  srcStartRow: number,
  srcEndRow: number,
  rowDelta: number
): string {
  if (!formula || !formula.startsWith('=') || rowDelta === 0) return formula;

  const tokenRegex =
    /"(?:[^"]|"")*"|(?:(?:'[^']+'|[A-Za-z0-9_]+)!)(?:\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?)|(?<![A-Za-z0-9_!.$])(\$?[A-Z]{1,3})(\$?)(\d+)(?![A-Za-z0-9_(])/g;

  return formula.replace(tokenRegex, (fullMatch, colPart, dollarRow, rowStr) => {
    if (!colPart) {
      // Matched string literal or Sheet!Range — keep unchanged
      return fullMatch;
    }
    if (dollarRow === '$') {
      // Row is $-locked — keep unchanged
      return fullMatch;
    }
    const rowNum = parseInt(rowStr, 10);
    if (!isNaN(rowNum) && rowNum >= srcStartRow && rowNum <= srcEndRow) {
      const nextRow = Math.max(1, rowNum + rowDelta);
      return `${colPart}${nextRow}`;
    }
    return fullMatch;
  });
}

/**
 * Fetches all Pokémon slots (occupied + free) from a TRNR's PKMN Google Sheet.
 */
export async function fetchPkmnSheetSlots(
  accessToken: string | null | undefined,
  spreadsheetId: string
): Promise<{
  pkmnTitle: string;
  pkmnSheetId: number | null;
  slots: PkmnSheetSlotInfo[];
}> {
  let token = accessToken;
  if (!token) token = await getAccessToken();
  if (!token) {
    throw new Error('Autenticazione Google richiesta.');
  }

  const cleanId = extractSpreadsheetId(spreadsheetId);
  if (!cleanId) {
    throw new Error('ID foglio Google non valido.');
  }

  const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}?fields=sheets.properties(sheetId,title)`;
  const metaRes = await fetch(metaUrl, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!metaRes.ok) {
    const err = await metaRes.json().catch(() => ({}));
    throw new Error(err?.error?.message || `Impossibile leggere il foglio (${metaRes.status})`);
  }
  const metaJson = await metaRes.json();
  const sheetsMeta: Array<{ sheetId?: number; title?: string }> = (metaJson.sheets || []).map(
    (s: any) => ({
      sheetId: s.properties?.sheetId,
      title: s.properties?.title || ''
    })
  );

  const pkmnMeta =
    sheetsMeta.find((s) => (s.title || '').trim().toUpperCase() === 'PKMN') ||
    sheetsMeta.find((s) => (s.title || '').trim().toUpperCase().includes('PKMN')) ||
    sheetsMeta.find((s) => (s.title || '').trim().toUpperCase().includes('POKEMON')) ||
    sheetsMeta[0];

  if (!pkmnMeta || !pkmnMeta.title) {
    throw new Error('Scheda PKMN non trovata nel Foglio Google selezionato.');
  }

  const pkmnTitle = pkmnMeta.title;
  const escPkmn = pkmnTitle.replace(/'/g, "''");
  const rangeQuery = encodeURIComponent(`'${escPkmn}'!A1:DS500`);
  const valRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values/${rangeQuery}?valueRenderOption=FORMATTED_VALUE`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!valRes.ok) {
    const err = await valRes.json().catch(() => ({}));
    throw new Error(err?.error?.message || `Errore lettura scheda "${pkmnTitle}" (${valRes.status})`);
  }
  const valJson = await valRes.json();
  const formattedRows: string[][] = valJson.values || [];
  const slots = findPkmnSlotBlocks(formattedRows, pkmnTitle);

  return {
    pkmnTitle,
    pkmnSheetId: typeof pkmnMeta.sheetId === 'number' ? pkmnMeta.sheetId : null,
    slots
  };
}

export interface TransferPokemonBetweenTrnrParams {
  accessToken: string | null | undefined;
  sourceSpreadsheetId: string | null | undefined;
  targetSpreadsheetId: string;
  targetTrnrName: string;
  pokemon: PokemonMember;
  preferredTargetSlotNumber?: number;
}

/**
 * Transfers an entire Pokémon block (e.g. B2:DS19, B21:DS38, B40:DS57, B59:DS76)
 * from the active TRNR's PKMN sheet to the first free (or chosen free) slot in the
 * destination TRNR's PKMN sheet, then restores the sender's slot back to an empty template.
 */
export async function transferPokemonBetweenTrnrSheets(
  params: TransferPokemonBetweenTrnrParams
): Promise<{
  success: boolean;
  message: string;
  transferredRange?: string;
  targetRange?: string;
}> {
  const {
    accessToken,
    sourceSpreadsheetId,
    targetSpreadsheetId,
    targetTrnrName,
    pokemon,
    preferredTargetSlotNumber
  } = params;

  let token = accessToken;
  if (!token) token = await getAccessToken();
  if (!token) {
    return {
      success: false,
      message: 'Autenticazione Google richiesta. Riconnetti il tuo account Google.'
    };
  }

  const cleanSourceId =
    extractSpreadsheetId(sourceSpreadsheetId || '') ||
    (typeof localStorage !== 'undefined'
      ? extractSpreadsheetId(localStorage.getItem('pokelar_spreadsheet_id') || '')
      : null);
  const cleanTargetId = extractSpreadsheetId(targetSpreadsheetId || '');

  if (!cleanSourceId) {
    return { success: false, message: 'Foglio Google del mittente non collegato.' };
  }
  if (!cleanTargetId) {
    return { success: false, message: `Seleziona un Foglio Google valido per ${targetTrnrName}.` };
  }
  if (cleanTargetId === cleanSourceId) {
    return {
      success: false,
      message: 'Non puoi trasferire un Pokémon allo stesso Foglio Google mittente.'
    };
  }

  try {
    // 1. Inspect both Sender and Recipient PKMN tabs
    const [srcOverview, dstOverview] = await Promise.all([
      fetchPkmnSheetSlots(token, cleanSourceId),
      fetchPkmnSheetSlots(token, cleanTargetId)
    ]);

    // Locate the sender slot containing this Pokémon
    const norm = (v?: string) => (v || '').trim().toLowerCase();
    const cellRowMatch = (pokemon.hpCurrentCell || pokemon.willCurrentCell || '').match(/(\d+)/);
    const cellRowNum = cellRowMatch ? parseInt(cellRowMatch[1], 10) : null;

    const srcSlot =
      (cellRowNum
        ? srcOverview.slots.find(
            (s) => cellRowNum >= s.startRow1Based && cellRowNum <= s.endRow1Based
          )
        : undefined) ||
      (pokemon.slotNumber
        ? srcOverview.slots.find((s) => s.slotNumber === pokemon.slotNumber && s.isOccupied)
        : undefined) ||
      srcOverview.slots.find(
        (s) =>
          s.parsedPokemon &&
          norm(s.parsedPokemon.nickname) === norm(pokemon.nickname) &&
          norm(s.parsedPokemon.species) === norm(pokemon.species)
      ) ||
      srcOverview.slots.find(
        (s) => s.parsedPokemon && norm(s.parsedPokemon.name) === norm(pokemon.name)
      );

    if (!srcSlot) {
      return {
        success: false,
        message: `Blocco del Pokémon "${pokemon.name}" non trovato nella scheda "${srcOverview.pkmnTitle}".`
      };
    }

    // Locate target empty slot on Recipient's PKMN sheet
    const freeDstSlots = dstOverview.slots.filter((s) => !s.isOccupied && s.isTemplateValid);
    const dstSlot =
      (preferredTargetSlotNumber
        ? freeDstSlots.find((s) => s.slotNumber === preferredTargetSlotNumber)
        : undefined) ||
      freeDstSlots[0] ||
      dstOverview.slots.find((s) => !s.isOccupied);

    if (!dstSlot) {
      return {
        success: false,
        message: `Tutti gli slot Pokémon nella scheda "${dstOverview.pkmnTitle}" di ${targetTrnrName} sono già occupati.`
      };
    }

    // 2. Read exact FORMULA grid of Sender's block (B{start}:DS{end}) and Recipient's target empty block
    const escSrcPkmn = srcOverview.pkmnTitle.replace(/'/g, "''");
    const escDstPkmn = dstOverview.pkmnTitle.replace(/'/g, "''");
    const srcA1 = `'${escSrcPkmn}'!${srcSlot.rangeBToDS}`;
    const dstA1 = `'${escDstPkmn}'!${dstSlot.rangeBToDS}`;

    const [srcFormulaRes, dstFormulaRes] = await Promise.all([
      fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanSourceId)}/values/${encodeURIComponent(srcA1)}?valueRenderOption=FORMULA`,
        { headers: { Authorization: `Bearer ${token}` } }
      ),
      fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanTargetId)}/values/${encodeURIComponent(dstA1)}?valueRenderOption=FORMULA`,
        { headers: { Authorization: `Bearer ${token}` } }
      )
    ]);

    if (!srcFormulaRes.ok) {
      return {
        success: false,
        message: `Errore lettura blocco ${srcSlot.rangeBToDS} dal tuo foglio (${srcFormulaRes.status}).`
      };
    }
    if (!dstFormulaRes.ok) {
      return {
        success: false,
        message: `Errore lettura blocco destinazione ${dstSlot.rangeBToDS} su ${targetTrnrName} (${dstFormulaRes.status}).`
      };
    }

    const srcFormulaJson = await srcFormulaRes.json();
    const dstFormulaJson = await dstFormulaRes.json();
    const srcGrid: any[][] = srcFormulaJson.values || [];
    const dstGrid: any[][] = dstFormulaJson.values || [];

    const rowDelta = dstSlot.startRow1Based - srcSlot.startRow1Based;

    // Build normalized 18x122 payload grid shifting intra-block formula rows
    const payloadGrid: any[][] = [];
    for (let r = 0; r < PKMN_BLOCK_HEIGHT; r++) {
      const srcRow = srcGrid[r] || [];
      const dstRow = dstGrid[r] || [];
      const outRow: any[] = [];
      for (let c = 0; c < PKMN_BLOCK_WIDTH; c++) {
        const srcVal = srcRow[c];
        const dstVal = dstRow[c];
        if (typeof srcVal === 'string' && srcVal.startsWith('=')) {
          outRow.push(shiftPkmnFormulaRows(srcVal, srcSlot.startRow1Based, srcSlot.endRow1Based, rowDelta));
        } else if (
          (srcVal === undefined || srcVal === null || srcVal === '') &&
          typeof dstVal === 'string' &&
          dstVal.startsWith('=')
        ) {
          // Preserve recipient template formula if sender cell was blank
          outRow.push(dstVal);
        } else {
          outRow.push(srcVal === undefined || srcVal === null ? '' : srcVal);
        }
      }
      payloadGrid.push(outRow);
    }

    // 3. Write full Pokémon block onto Recipient's PKMN sheet FIRST
    const writeDstUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanTargetId)}/values/${encodeURIComponent(dstA1)}?valueInputOption=USER_ENTERED`;
    const writeDstRes = await fetch(writeDstUrl, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        range: dstA1,
        majorDimension: 'ROWS',
        values: payloadGrid
      })
    });

    if (!writeDstRes.ok) {
      const errText = await writeDstRes.text().catch(() => '');
      console.warn('transferPokemon writeDst error:', errText);
      return {
        success: false,
        message: `Errore scrittura sul foglio di ${targetTrnrName} (${dstSlot.rangeBToDS}, ${writeDstRes.status}). Nessuna modifica effettuata sul tuo foglio.`
      };
    }

    // 4. Restore Sender's block back to an empty template slot
    let senderCleared = false;
    const emptySenderSlot = srcOverview.slots.find(
      (s) => !s.isOccupied && s.isTemplateValid && s.slotNumber !== srcSlot.slotNumber
    );

    if (emptySenderSlot && srcOverview.pkmnSheetId !== null) {
      const copyRes = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanSourceId)}:batchUpdate`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            requests: [
              {
                copyPaste: {
                  source: {
                    sheetId: srcOverview.pkmnSheetId,
                    startRowIndex: emptySenderSlot.startRow1Based - 1,
                    endRowIndex: emptySenderSlot.endRow1Based,
                    startColumnIndex: 1,
                    endColumnIndex: 1 + PKMN_BLOCK_WIDTH
                  },
                  destination: {
                    sheetId: srcOverview.pkmnSheetId,
                    startRowIndex: srcSlot.startRow1Based - 1,
                    endRowIndex: srcSlot.endRow1Based,
                    startColumnIndex: 1,
                    endColumnIndex: 1 + PKMN_BLOCK_WIDTH
                  },
                  pasteType: 'PASTE_NORMAL',
                  pasteOrientation: 'NORMAL'
                }
              }
            ]
          })
        }
      );
      senderCleared = copyRes.ok;
    }

    // Fallback cleanup if Sender had no other empty template slot or copyPaste failed
    if (!senderCleared) {
      const clearedGrid: any[][] = [];
      for (let r = 0; r < PKMN_BLOCK_HEIGHT; r++) {
        const srcRow = srcGrid[r] || [];
        const outRow: any[] = [];
        for (let c = 0; c < PKMN_BLOCK_WIDTH; c++) {
          const val = srcRow[c];
          if (typeof val === 'string' && val.startsWith('=')) {
            outRow.push(val);
          } else if (val === true || String(val).trim().toUpperCase() === 'TRUE') {
            outRow.push(false);
          } else if (val === false || String(val).trim().toUpperCase() === 'FALSE') {
            outRow.push(false);
          } else if (
            typeof val === 'string' &&
            PKMN_TEMPLATE_LABELS.has(val.trim().toUpperCase())
          ) {
            outRow.push(val);
          } else {
            outRow.push('');
          }
        }
        clearedGrid.push(outRow);
      }

      const clearSrcUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanSourceId)}/values/${encodeURIComponent(srcA1)}?valueInputOption=USER_ENTERED`;
      const clearSrcRes = await fetch(clearSrcUrl, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          range: srcA1,
          majorDimension: 'ROWS',
          values: clearedGrid
        })
      });

      if (!clearSrcRes.ok) {
        return {
          success: false,
          message: `Pokémon copiato su ${targetTrnrName} (${dstSlot.rangeBToDS}), ma errore nello svuotamento dello slot ${srcSlot.rangeBToDS} sul tuo foglio.`
        };
      }
    }

    return {
      success: true,
      message: `${pokemon.name} trasferito a ${targetTrnrName} (da ${srcSlot.rangeBToDS} a Slot #${dstSlot.slotNumber} · ${dstSlot.rangeBToDS}).`,
      transferredRange: srcSlot.rangeBToDS,
      targetRange: dstSlot.rangeBToDS
    };
  } catch (err: any) {
    console.error('transferPokemonBetweenTrnrSheets error:', err);
    return {
      success: false,
      message: err?.message || 'Errore durante il trasferimento del Pokémon.'
    };
  }
}

/**
 * Dedicated fetcher for trainer status from TRNR sheet using Google Sheets values:batchGet
 * for exact coordinate extraction without index offset issues:
 * - STR: AG3:AH4
 * - DEX: AG6:AH7
 * - VIT: AG9:AH10
 * - INS: AG12:AH13
 * - TOU: AG17:AH18
 * - COO: AG20:AH21
 * - BEA: AG23:AH24
 * - CUT: AG26:AH27
 * - CLE: AG29:AH30
 * - HP Current: B33:D33 (target cell: B33)
 * - HP Max: E33:G33
 * - Will Current: H33:J33 (target cell: H33)
 * - Will Max: K33:M33
 * - SKILL: AR3:AV21 (rows 3..21, columns AR..AV containing skill labels and values)
 * - NAME: F23:M23
 * - AGE: F25:H25
 * - RANK: I26:M27
 * - NATURE: F28:M28
 * - PLAYER IMAGE: B7:M20
 */
export async function fetchTrainerStatusFromSheet(
  accessToken: string | null,
  spreadsheetId: string
): Promise<TrainerStatus | null> {
  let token = accessToken;
  if (!token) token = await getAccessToken();
  if (!token) return null;

  const cleanId = extractSpreadsheetId(spreadsheetId);
  if (!cleanId) return null;

  try {
    const metaUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}?fields=sheets.properties.title`;
    const metaRes = await fetch(metaUrl, { headers: { Authorization: `Bearer ${token}` } });
    if (!metaRes.ok) {
      console.warn('fetchTrainerStatusFromSheet: metaRes failed', metaRes.status);
      return null;
    }
    const metaData = await metaRes.json();
    const availableSheets: string[] = (metaData.sheets || []).map((s: any) => s.properties?.title || '');
    const trnrSheetName = availableSheets.find((name) => {
      const up = name.trim().toUpperCase();
      return up === 'TRNR' || up.includes('TRNR') || up === 'TRAINER' || up.includes('TRAINER') || up === 'ALLENATORE';
    });
    if (!trnrSheetName) {
      console.warn('fetchTrainerStatusFromSheet: no TRNR sheet found in sheets:', availableSheets);
      return null;
    }

    const escTrnr = trnrSheetName.replace(/'/g, "''");

    // Exact cell ranges requested by user:
    const targetRanges = [
      `'${escTrnr}'!AG3:AH4`,    // 0: STR
      `'${escTrnr}'!AG6:AH7`,    // 1: DEX
      `'${escTrnr}'!AG9:AH10`,   // 2: VIT
      `'${escTrnr}'!AG12:AH13`,  // 3: INS
      `'${escTrnr}'!AG17:AH18`,  // 4: TOU
      `'${escTrnr}'!AG20:AH21`,  // 5: COO
      `'${escTrnr}'!AG23:AH24`,  // 6: BEA
      `'${escTrnr}'!AG26:AH27`,  // 7: CUT
      `'${escTrnr}'!AG29:AH30`,  // 8: CLE
      `'${escTrnr}'!B33:D33`,    // 9: HP Current
      `'${escTrnr}'!E33:G33`,    // 10: HP Max
      `'${escTrnr}'!H33:J33`,    // 11: Will Current
      `'${escTrnr}'!K33:M33`,    // 12: Will Max
      `'${escTrnr}'!AM3:AP23`,   // 13: Skill Names (AM3:AP23: columns AM, AN, AO, AP; rows 3 to 23)
      `'${escTrnr}'!AV3:AV23`,   // 14: Skill Values (AV3:AV23: column AV; rows 3 to 23)
      `'${escTrnr}'!F23:M23`,    // 15: Name
      `'${escTrnr}'!F25:H25`,    // 16: Age
      `'${escTrnr}'!I26:M27`,    // 17: Rank
      `'${escTrnr}'!F28:M28`,    // 18: Nature
      `'${escTrnr}'!B7:M20`      // 19: Image
    ];

    const queryString = targetRanges.map((r) => `ranges=${encodeURIComponent(r)}`).join('&');
    const batchUrl = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values:batchGet?${queryString}&valueRenderOption=FORMATTED_VALUE`;

    const res = await fetch(batchUrl, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) {
      console.warn('values:batchGet failed with status', res.status);
      // Fallback to single sheet fetch if batchGet has issue
      const rangeTrainer = encodeURIComponent(`'${escTrnr}'!A1:BA50`);
      const fallbackRes = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(cleanId)}/values/${rangeTrainer}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (fallbackRes.ok) {
        const fbData = await fallbackRes.json();
        return parseTrainerStatusFromSheet(fbData.values || []);
      }
      return null;
    }

    const data = await res.json();
    const vRanges: Array<{ range: string; values?: any[][] }> = data.valueRanges || [];

    // Cell Number Parsing Helper
    const parseCellNumberValue = (val: any): number | null => {
      if (val === undefined || val === null) return null;
      if (typeof val === 'number') return val;
      if (typeof val === 'boolean') return val ? 1 : 0;
      const str = String(val).trim();
      if (!str) return null;

      // Filled dot characters (●, ★, ■, ◆, *, ✓)
      const dotMatches = str.match(/[●★■◆*✓xX]/g);
      if (dotMatches && dotMatches.length > 0 && !/\d/.test(str)) {
        return dotMatches.length;
      }

      const clean = str.replace(/[^0-9-]/g, '');
      if (clean.length > 0) {
        const n = parseInt(clean, 10);
        if (!isNaN(n)) return n;
      }
      return null;
    };

    const extractFirstNumber = (matrix?: any[][], minVal = 0, maxVal = 999): number | null => {
      if (!matrix || matrix.length === 0) return null;
      for (const row of matrix) {
        if (!row) continue;
        for (const cell of row) {
          const n = parseCellNumberValue(cell);
          if (n !== null && n >= minVal && n <= maxVal) {
            return n;
          }
        }
      }
      return null;
    };

    const extractFirstString = (matrix?: any[][], ignoreWords: string[] = []): string | null => {
      if (!matrix || matrix.length === 0) return null;
      for (const row of matrix) {
        if (!row) continue;
        for (const cell of row) {
          if (cell === undefined || cell === null) continue;
          const str = String(cell).trim();
          if (!str) continue;
          const up = str.toUpperCase();
          if (ignoreWords.some((w) => up === w || up.startsWith(w + ':') || up.endsWith(':' + w))) continue;
          return str;
        }
      }
      return null;
    };

    const extractImage = (matrix?: any[][]): string | null => {
      if (!matrix || matrix.length === 0) return null;
      for (const row of matrix) {
        if (!row) continue;
        for (const cell of row) {
          if (!cell) continue;
          const str = String(cell).trim();
          if (!str) continue;
          if (str.startsWith('http://') || str.startsWith('https://')) {
            const driveMatch = str.match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([a-zA-Z0-9_-]+)/i);
            if (driveMatch && driveMatch[1]) {
              return `https://lh3.googleusercontent.com/d/${driveMatch[1]}`;
            }
            return str;
          }
          const formulaMatch = str.match(/=IMAGE\(\s*["']([^"']+)["']/i);
          if (formulaMatch && formulaMatch[1]) {
            const u = formulaMatch[1];
            const driveMatch = u.match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([a-zA-Z0-9_-]+)/i);
            if (driveMatch && driveMatch[1]) {
              return `https://lh3.googleusercontent.com/d/${driveMatch[1]}`;
            }
            return u;
          }
          if (str.startsWith('data:image/')) {
            return str;
          }
        }
      }
      return null;
    };

    // 1. Primary & Social Attributes
    const strVal = extractFirstNumber(vRanges[0]?.values, 0, 20);
    const dexVal = extractFirstNumber(vRanges[1]?.values, 0, 20);
    const vitVal = extractFirstNumber(vRanges[2]?.values, 0, 20);
    const insVal = extractFirstNumber(vRanges[3]?.values, 0, 20);

    const touVal = extractFirstNumber(vRanges[4]?.values, 0, 20);
    const cooVal = extractFirstNumber(vRanges[5]?.values, 0, 20);
    const beaVal = extractFirstNumber(vRanges[6]?.values, 0, 20);
    const cutVal = extractFirstNumber(vRanges[7]?.values, 0, 20);
    const cleVal = extractFirstNumber(vRanges[8]?.values, 0, 20);

    const stats = {
      strength: strVal !== null ? strVal : 2,
      dexterity: dexVal !== null ? dexVal : 2,
      vitality: vitVal !== null ? vitVal : 2,
      special: 1,
      insight: insVal !== null ? insVal : 2,
      accuracy: 0
    };

    const socialStats = {
      tough: touVal !== null ? touVal : 1,
      cool: cooVal !== null ? cooVal : 1,
      beauty: beaVal !== null ? beaVal : 1,
      cute: cutVal !== null ? cutVal : 1,
      clever: cleVal !== null ? cleVal : 1
    };

    // 2. Vital Parameters (HP & WILL)
    const hpCurrentVal = extractFirstNumber(vRanges[9]?.values, 0, 100);
    const hpMaxVal = extractFirstNumber(vRanges[10]?.values, 1, 100);
    const willCurrentVal = extractFirstNumber(vRanges[11]?.values, 0, 50);
    const willMaxVal = extractFirstNumber(vRanges[12]?.values, 1, 50);

    const hpMax = hpMaxVal !== null ? hpMaxVal : 10;
    const hpCurrent = hpCurrentVal !== null ? Math.min(hpMax, hpCurrentVal) : hpMax;
    const willMax = willMaxVal !== null ? willMaxVal : 6;
    const willCurrent = willCurrentVal !== null ? Math.min(willMax, willCurrentVal) : willMax;

    // 3. Bio & Image
    // 3. Bio & Image
    const nameVal = extractFirstString(vRanges[15]?.values, ['NOME', 'NAME', 'TRAINER']);
    const ageVal = extractFirstString(vRanges[16]?.values, ['ETA', 'ETÀ', 'AGE', 'ANNI']);
    const rankVal = extractFirstString(vRanges[17]?.values, ['RANK', 'LIVELLO', 'GRADO']);
    const natureVal = extractFirstString(vRanges[18]?.values, ['NATURA', 'NATURE', 'CARATTERE']);
    const imageVal = extractImage(vRanges[19]?.values);

    // 4. Skills Parsing from AM3:AP23 (Names) and AV3:AV23 (Values)
    const skillNamesMatrix = vRanges[13]?.values || [];
    const skillValuesMatrix = vRanges[14]?.values || [];
    const skills: Record<string, number> = {};
    const skillList: TrainerSkillEntry[] = [];

    // Helper to calculate base attribute pool
    const getBaseAttrVal = (attrName: string): number => {
      if (attrName === 'STR') return stats.strength;
      if (attrName === 'DEX') return stats.dexterity;
      if (attrName === 'VIT') return stats.vitality;
      if (attrName === 'INS') return stats.insight;
      if (attrName === 'CUT') return socialStats.cute;
      if (attrName === 'BEA') return socialStats.beauty;
      if (attrName === 'TOU') return socialStats.tough;
      if (attrName === 'COO') return socialStats.cool;
      if (attrName === 'CLE') return socialStats.clever;
      if (attrName === 'STR/DEX') return Math.max(stats.strength, stats.dexterity);
      if (attrName === 'STR/TOU') return Math.max(stats.strength, socialStats.tough);
      return stats.insight;
    };

    // Iterate across 21 rows (sheet rows 3 to 23)
    let activeCategoryHeader: 'FIGHT' | 'SURVIVE' | 'SOCIAL' | 'KNOW' | 'EXTRA' | null = null;

    for (let r = 0; r < 21; r++) {
      const nameRow = skillNamesMatrix[r] || [];
      const valRow = skillValuesMatrix[r] || [];
      const rowNumberInSheet = 3 + r;

      // Extract non-empty text strings from AM..AP
      const textCells: string[] = [];
      for (const cell of nameRow) {
        if (cell === undefined || cell === null) continue;
        const str = String(cell).trim();
        if (str.length > 0 && !['SKILL', 'ABILITÀ', 'POKÉROLE', 'SPECIALI', 'NOME', 'NAME'].includes(str.toUpperCase())) {
          textCells.push(str);
        }
      }

      if (textCells.length === 0) continue;

      // Check for explicit category in the row
      let rowCategory: 'FIGHT' | 'SURVIVE' | 'SOCIAL' | 'KNOW' | 'EXTRA' | null = null;
      let skillName: string | null = null;

      for (const text of textCells) {
        const up = text.toUpperCase();
        if (['FIGHT', 'COMBAT', 'COMBATTIMENTO', 'LOTTA'].includes(up)) {
          rowCategory = 'FIGHT';
        } else if (['SURVIVE', 'SURVIVAL', 'SOPRAVVIVENZA'].includes(up)) {
          rowCategory = 'SURVIVE';
        } else if (['SOCIAL', 'SOCIALE', 'SOCIALI'].includes(up)) {
          rowCategory = 'SOCIAL';
        } else if (['KNOW', 'KNOWLEDGE', 'CONOSCENZA', 'CONOSCENZE'].includes(up)) {
          rowCategory = 'KNOW';
        } else if (['EXTRA', 'SPECIAL', 'SPECIALI', 'ALTRO'].includes(up)) {
          rowCategory = 'EXTRA';
        } else if (!skillName) {
          skillName = text;
        }
      }

      // If row is a pure category header, save it for following rows
      if (rowCategory && !skillName) {
        activeCategoryHeader = rowCategory;
        continue;
      }

      if (!skillName) continue;

      // Extract skill value from AV
      let val = 0;
      for (const cell of valRow) {
        const n = parseCellNumberValue(cell);
        if (n !== null && n >= 0 && n <= 10) {
          val = n;
          break;
        }
      }

      // Determine category:
      // 1. Explicit in row
      // 2. Or from preceding header row
      // 3. Or positional 5-category rule: first 4 in FIGHT, next 4 in SURVIVE, then SOCIAL, then KNOW, then EXTRA
      let category: 'FIGHT' | 'SURVIVE' | 'SOCIAL' | 'KNOW' | 'EXTRA';
      if (rowCategory) {
        category = rowCategory;
      } else if (activeCategoryHeader) {
        category = activeCategoryHeader;
      } else {
        const skillIdx = skillList.length;
        if (skillIdx < 4) category = 'FIGHT';
        else if (skillIdx < 8) category = 'SURVIVE';
        else if (skillIdx < 12) category = 'SOCIAL';
        else if (skillIdx < 16) category = 'KNOW';
        else category = 'EXTRA';
      }

      const up = skillName.toUpperCase();
      let baseAttrName = 'INS';

      if (category === 'FIGHT') {
        if (up.includes('BRAWL') || up.includes('RISSA') || up.includes('LOTTA') || up.includes('PUGILATO') || up.includes('CLASH') || up.includes('SCONTRO')) baseAttrName = 'STR';
        else if (up.includes('EVASION') || up.includes('SCHIVATA') || up.includes('DODGE') || up.includes('RIFLESSI')) baseAttrName = 'DEX';
        else if (up.includes('ATHLETIC') || up.includes('ATLETICA')) baseAttrName = 'STR/DEX';
        else if (up.includes('CHANNEL') || up.includes('CANALIZZ')) baseAttrName = 'INS';
        else baseAttrName = 'STR';
      } else if (category === 'SURVIVE') {
        if (up.includes('STEALTH') || up.includes('FURTIV') || up.includes('NASCOND')) baseAttrName = 'DEX';
        else if (up.includes('ALERT') || up.includes('ALLERTA') || up.includes('PERCEZ')) baseAttrName = 'INS';
        else if (up.includes('NATURE') || up.includes('NATURA') || up.includes('TRACCE')) baseAttrName = 'INS';
        else if (up.includes('SURVIVAL') || up.includes('SOPRAVVIV')) baseAttrName = 'INS';
        else if (up.includes('ATHLETIC') || up.includes('ATLETICA')) baseAttrName = 'STR/DEX';
        else baseAttrName = 'INS';
      } else if (category === 'SOCIAL') {
        if (up.includes('CHARM') || up.includes('FASCINO') || up.includes('SIMPATIA') || up.includes('SEDUZ') || up.includes('GRAZIA') || up.includes('CUTE')) baseAttrName = 'CUT';
        else if (up.includes('PERFORM') || up.includes('ESIBIRSI') || up.includes('SPETTACOLO') || up.includes('BELEZZA') || up.includes('BEAUTY') || up.includes('DANZA') || up.includes('CANTO')) baseAttrName = 'BEA';
        else if (up.includes('INTIMIDATE') || up.includes('INTIMIDIRE') || up.includes('MINACCIA') || up.includes('TOUGH') || up.includes('TOSTO')) baseAttrName = 'STR/TOU';
        else if (up.includes('ETIQUETTE') || up.includes('ETICHETTA') || up.includes('GALATEO') || up.includes('DIPLOMAZIA')) baseAttrName = 'INS';
        else if (up.includes('DECEPTION') || up.includes('INGANNO') || up.includes('RAGGIRARE') || up.includes('ASTUZIA') || up.includes('CLEVER')) baseAttrName = 'CLE';
        else if (up.includes('PERSUAS') || up.includes('NEGOZ')) baseAttrName = 'CLE';
        else baseAttrName = 'INS';
      } else if (category === 'KNOW') {
        if (up.includes('TACTICS') || up.includes('TATTICA') || up.includes('STRATEGIA')) baseAttrName = 'INS';
        else if (up.includes('SCIENCE') || up.includes('SCIENZA') || up.includes('CHIMICA') || up.includes('BIOLOG')) baseAttrName = 'INS';
        else if (up.includes('MEDICINE') || up.includes('MEDICINA') || up.includes('CURA') || up.includes('SOCCORSO')) baseAttrName = 'INS';
        else if (up.includes('LORE') || up.includes('CONOSCENZA') || up.includes('POKÉMON') || up.includes('POKEMON') || up.includes('STORIA')) baseAttrName = 'INS';
        else if (up.includes('TECH') || up.includes('TECNOLOGIA') || up.includes('INFORMATICA')) baseAttrName = 'INS';
        else baseAttrName = 'INS';
      } else {
        if (up.includes('CRAFT') || up.includes('ARTIGIANATO') || up.includes('MECCANICA') || up.includes('GUIDA') || up.includes('PILOTA')) baseAttrName = 'DEX';
        else baseAttrName = 'INS';
      }

      const key = skillName.toLowerCase().replace(/[^a-z0-9]/g, '_');
      skills[key] = val;
      skillList.push({
        name: skillName,
        key,
        value: val,
        category,
        baseAttrName,
        baseAttrVal: getBaseAttrVal(baseAttrName),
        rowInSheet: rowNumberInSheet
      });
    }

    // Diagnostics report
    const diagnostics: Record<string, CellDiagnosticEntry> = {
      STR: { cell: 'AG3:AH4', rawValues: vRanges[0]?.values, interpretedValue: strVal, status: strVal !== null ? 'ok' : 'empty' },
      DEX: { cell: 'AG6:AH7', rawValues: vRanges[1]?.values, interpretedValue: dexVal, status: dexVal !== null ? 'ok' : 'empty' },
      VIT: { cell: 'AG9:AH10', rawValues: vRanges[2]?.values, interpretedValue: vitVal, status: vitVal !== null ? 'ok' : 'empty' },
      INS: { cell: 'AG12:AH13', rawValues: vRanges[3]?.values, interpretedValue: insVal, status: insVal !== null ? 'ok' : 'empty' },
      TOU: { cell: 'AG17:AH18', rawValues: vRanges[4]?.values, interpretedValue: touVal, status: touVal !== null ? 'ok' : 'empty' },
      COO: { cell: 'AG20:AH21', rawValues: vRanges[5]?.values, interpretedValue: cooVal, status: cooVal !== null ? 'ok' : 'empty' },
      BEA: { cell: 'AG23:AH24', rawValues: vRanges[6]?.values, interpretedValue: beaVal, status: beaVal !== null ? 'ok' : 'empty' },
      CUT: { cell: 'AG26:AH27', rawValues: vRanges[7]?.values, interpretedValue: cutVal, status: cutVal !== null ? 'ok' : 'empty' },
      CLE: { cell: 'AG29:AH30', rawValues: vRanges[8]?.values, interpretedValue: cleVal, status: cleVal !== null ? 'ok' : 'empty' },
      HP_CURRENT: { cell: 'B33:D33', rawValues: vRanges[9]?.values, interpretedValue: hpCurrentVal, status: hpCurrentVal !== null ? 'ok' : 'empty' },
      HP_MAX: { cell: 'E33:G33', rawValues: vRanges[10]?.values, interpretedValue: hpMaxVal, status: hpMaxVal !== null ? 'ok' : 'empty' },
      WILL_CURRENT: { cell: 'H33:J33', rawValues: vRanges[11]?.values, interpretedValue: willCurrentVal, status: willCurrentVal !== null ? 'ok' : 'empty' },
      WILL_MAX: { cell: 'K33:M33', rawValues: vRanges[12]?.values, interpretedValue: willMaxVal, status: willMaxVal !== null ? 'ok' : 'empty' },
      SKILL_NAMES: { cell: 'AM3:AP23', rawValues: vRanges[13]?.values, interpretedValue: `${skillList.length} nomi trovati`, status: skillList.length > 0 ? 'ok' : 'empty' },
      SKILL_VALUES: { cell: 'AV3:AV23', rawValues: vRanges[14]?.values, interpretedValue: `${skillList.length} valori letti`, status: skillList.length > 0 ? 'ok' : 'empty' },
      NAME: { cell: 'F23:M23', rawValues: vRanges[15]?.values, interpretedValue: nameVal, status: nameVal ? 'ok' : 'empty' },
      AGE: { cell: 'F25:H25', rawValues: vRanges[16]?.values, interpretedValue: ageVal, status: ageVal ? 'ok' : 'empty' },
      RANK: { cell: 'I26:M27', rawValues: vRanges[17]?.values, interpretedValue: rankVal, status: rankVal ? 'ok' : 'empty' },
      NATURE: { cell: 'F28:M28', rawValues: vRanges[18]?.values, interpretedValue: natureVal, status: natureVal ? 'ok' : 'empty' },
      IMAGE: { cell: 'B7:M20', rawValues: vRanges[19]?.values, interpretedValue: imageVal, status: imageVal ? 'ok' : 'empty' }
    };

    return {
      name: nameVal || 'Allenatore',
      age: ageVal || '16',
      rank: rankVal || 'Rookie',
      nature: natureVal || 'Determinato',
      concept: natureVal || 'Determinato',
      imageUrl: imageVal || undefined,
      hpCurrent,
      hpMax,
      hpCell: 'B33',
      willCurrent,
      willMax,
      willCell: 'H33',
      stats,
      socialStats,
      skills: skills as any,
      skillList,
      rawSheetFound: true,
      diagnostics,
      sheetTitleUsed: trnrSheetName
    };
  } catch (e: any) {
    console.warn('fetchTrainerStatusFromSheet exception:', e);
    return null;
  }
}
