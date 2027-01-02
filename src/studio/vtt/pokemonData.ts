export const HUMAN_PLAYER_HEIGHT_M = 1.7;

export type PokemonArchetype =
  | 'quadruped_bulb'
  | 'biped_lizard'
  | 'dragon'
  | 'turtle'
  | 'caterpillar'
  | 'cocoon'
  | 'butterfly'
  | 'bee'
  | 'bird'
  | 'rodent'
  | 'serpent'
  | 'mouse_electric'
  | 'pangolin'
  | 'nido_quad'
  | 'nido_biped'
  | 'fairy_round'
  | 'fox'
  | 'bat'
  | 'plant_bulb'
  | 'crab_mushroom'
  | 'moth'
  | 'diglett';

export interface PokemonSpecies {
  dexId: number;
  name: string;
  /** Altezza ufficiale Pokédex in metri (per i serpenti rappresenta la lunghezza totale) */
  heightMeters: number;
  /** Altezza visiva in posa eretta usata per la normalizzazione del bounding box 3D */
  modelHeightMeters: number;
  types: string[];
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  eyeColor: string;
  archetype: PokemonArchetype;
  /** Dettagli anatomici per rendere ogni specie riconoscibile */
  wings?: boolean;
  flameTail?: boolean;
  flowerBack?: 'bulb' | 'bud' | 'flower' | 'shroom_small' | 'shroom_big';
  shellCannons?: boolean;
  multiTails?: number;
  hornSize?: number;
  earStyle?: 'round' | 'long' | 'pointed' | 'tufted' | 'none';
  flyingOffsetMeters?: number;
  shinyPrimary?: string;
  shinyAccent?: string;
}

export const POKEMON_MAP: Record<number,PokemonSpecies> = {};
export function formatDexId(dexId: number): string {
  return `#${String(dexId).padStart(3, '0')}`;
}
