import { ALL_1025_POKEMON } from '../data/all1025Pokemon';
import type { BorsaItem, PokedexEntry, PokelarConfig } from '../types/pokelar';

export const DEFAULT_POKEDEX_ENTRIES: PokedexEntry[] = ALL_1025_POKEMON.map((p) => ({
  speciesId: p.id,
  dexNumber: p.dexNumber,
  name: p.name,
  types: 'Normale',
  seen: false,
  caught: false,
  gen: p.gen
}));

export function hasSecretBlackModule(
  config?: PokelarConfig,
  borsaItems?: BorsaItem[]
): boolean {
  if (config?.hasBlackModule) return true;
  if (config?.installedSlots?.some((s) => s?.toUpperCase() === 'NERO' || s?.toUpperCase() === 'ROCKET')) {
    return true;
  }
  if (config?.installableModuleIds?.some((id) => ['NERO', 'ROCKET'].includes(id.toUpperCase()))) {
    return true;
  }
  if (config?.hasBlackModule === false) return false;
  if (
    borsaItems?.some((item) => {
      const n = (item.name || '').toLowerCase();
      return n.includes('modulo nero') || n.includes('modulo rocket');
    })
  ) {
    return true;
  }
  return false;
}

export function getPokemonSpriteUrl(
  dexNumber?: string | null,
  speciesName?: string | null,
  explicitSpriteUrl?: string | null
): string {
  if (explicitSpriteUrl && explicitSpriteUrl.trim() !== '') {
    return explicitSpriteUrl.trim();
  }
  const cleanNum = String(dexNumber || '').replace(/[^0-9]/g, '').replace(/^0+/, '');
  const numericId = Number(cleanNum);
  if (numericId >= 1 && numericId <= 1025) {
    return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${numericId}.png`;
  }
  if (speciesName && speciesName.trim() !== '') {
    const norm = speciesName.trim().toLowerCase();
    const match = ALL_1025_POKEMON.find((p) => p.name.toLowerCase() === norm);
    if (match) {
      return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${match.id}.png`;
    }
  }
  return '/Silph.PNG';
}

export const POKEROLE_RANK_ORDER = [
  'Principiante',
  'Dilettante',
  'Esperto',
  'Veterano',
  'Maestro',
  'Campione'
] as const;

export const POKEROLE_STATUS_CONDITIONS = [
  'Sano',
  'Avvelenato',
  'Avvelenamento Grave',
  'Scottato',
  'Paralizzato',
  'Congelato',
  'Addormentato',
  'Confuso',
  'Innamorato',
  'ESAUSTO (KO)'
] as const;
