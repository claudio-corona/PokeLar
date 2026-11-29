import type { MasterDexTarget as CloudDexTarget, PokemonNatureEntry } from '../types/pokelar';
import type { ItalianAbilityEntry, ItalianItemEntry, ItalianMoveEntry } from '../data/encyclopediaData';
import type { MagazzinoSilphItem } from '../data/pokeroleItemsDatabase';
import { fetchMasterModuleFromCloudDb } from './cloudDbClient';

export type MensaItemEntry = ItalianItemEntry & { scorta?: number };
export interface MovePropertyNoteEntry { label: string; comment: string }
export type MasterDataSource = 'cloudways_db';

export interface MasterEncyclopediasData {
  items?: ItalianItemEntry[];
  natures?: PokemonNatureEntry[];
  warehouse?: MagazzinoSilphItem[];
  mensa?: MensaItemEntry[];
  moves?: ItalianMoveEntry[];
  movePropertyNotes?: MovePropertyNoteEntry[];
  abilities?: ItalianAbilityEntry[];
  source: MasterDataSource;
  lastUpdated: string;
  tabsConnected: {
    items: boolean;
    warehouse: boolean;
    mensa: boolean;
    moves: boolean;
    abilities: boolean;
  };
}

export interface MasterDexStatEntry {
  key: string;
  label: string;
  value: string;
  numericValue?: number;
  category: 'combat' | 'social' | 'other';
}

export interface MasterDexHpInfo {
  baseHp?: string;
  maxHp?: string;
  currentHp?: string;
}

export interface MasterDexSkillEntry {
  key: string;
  label: string;
  value: string;
  numericValue?: number;
}

export interface MasterDexMoveEntry {
  name: string;
  type?: string;
  category?: string;
  accuracy?: string;
  damage?: string;
  effect?: string;
}

export interface MasterDexTarget {
  authorizedDexLevel?: 1 | 2 | 3;
  currentHp?: number;
  speciesId?: number | null;
  speciesProfile?: import('../types/pokelar').PokemonSpeciesEntry;
  pokemon?: import('../types/pokelar').DexPokemonDetails;
  pokemonName: string;
  dexNumber: string;
  variant?: string;
  contextNotes?: string;
  rankNature?: string;
  rank?: string;
  nature?: string;
  dexLevel?: 1 | 2 | 3;
  levelStatus?: string;
  sheetStats?: MasterDexStatEntry[];
  sheetHp?: MasterDexHpInfo;
  sheetSkills?: MasterDexSkillEntry[];
  sheetMoves?: MasterDexMoveEntry[];
  source: MasterDataSource;
  lastUpdated: string;
}

export async function fetchMasterDexTarget(): Promise<MasterDexTarget | null> {
  const target = (await fetchMasterModuleFromCloudDb('DEX', true))?.dexTarget;
  return target ? mapMasterDexTarget(target) : null;
}

export function mapMasterDexTarget(target: CloudDexTarget): MasterDexTarget {
  const dexLevel = target.dexLevel === 1 || target.dexLevel === 2 || target.dexLevel === 3 ? target.dexLevel : undefined;
  return {
    authorizedDexLevel: target.authorizedDexLevel, currentHp: target.currentHp, speciesId: target.speciesId, speciesProfile: target.speciesProfile,
    pokemon: target.pokemon, pokemonName: target.pokemonName, dexNumber: target.dexNumber, variant: target.variant ?? undefined,
    contextNotes: target.contextNotes ?? undefined, rank: target.rank ?? undefined, nature: target.nature ?? undefined,
    rankNature: target.rankNature ?? undefined, levelStatus: target.levelStatus ?? undefined,
    dexLevel, lastUpdated: target.lastUpdated ?? '', source: 'cloudways_db',
    sheetStats: target.sheetStats?.map((entry) => {
      const value = String(entry.base ?? '');
      return {
        key: entry.label.toLowerCase(), label: entry.label, value,
        numericValue: value !== '' && Number.isFinite(Number(value)) ? Number(value) : undefined,
        category: 'combat'
      };
    }),
    sheetHp: target.sheetHp ? {
      baseHp: String(target.sheetHp.max ?? ''), maxHp: String(target.sheetHp.max ?? ''), currentHp: String(target.sheetHp.current ?? '')
    } : undefined,
    sheetSkills: target.sheetSkills?.map((entry) => ({
      key: entry.name.toLowerCase(), label: entry.name, value: String(entry.rank), numericValue: Number.isFinite(Number(entry.rank)) ? Number(entry.rank) : undefined
    })),
    sheetMoves: target.sheetMoves?.map((entry) => ({ name: entry.name, type: entry.type, category: entry.category, accuracy: entry.accuracy, damage: entry.damage, effect: entry.effect }))
  };
}
