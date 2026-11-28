import { ALL_1025_POKEMON } from '../data/all1025Pokemon';

export interface PokemonOnlineDetails {
  id: number;
  dexNumber: string;
  name: string;
  italianName: string;
  category: string;
  types: string[];
  height: string;
  weight: string;
  abilities: string[];
  stats: { name: string; value: number }[];
  flavorText: string;
  artworkUrl: string;
  animatedSpriteUrl?: string;
  cryAudioUrl?: string;
  source: 'pokeapi_online' | 'local_fallback';
}

const TYPE_TRANSLATIONS_IT: Record<string, string> = {
  normal: 'Normale',
  fire: 'Fuoco',
  water: 'Acqua',
  grass: 'Erba',
  electric: 'Elettro',
  ice: 'Ghiaccio',
  fighting: 'Lotta',
  poison: 'Veleno',
  ground: 'Terra',
  flying: 'Volante',
  psychic: 'Psico',
  bug: 'Coleottero',
  rock: 'Roccia',
  ghost: 'Spettro',
  dragon: 'Drago',
  steel: 'Acciaio',
  dark: 'Buio',
  fairy: 'Folletto'
};

const STAT_TRANSLATIONS_IT: Record<string, string> = {
  hp: 'PS',
  attack: 'Attacco',
  defense: 'Difesa',
  'special-attack': 'Att. Sp.',
  'special-defense': 'Dif. Sp.',
  speed: 'Velocità'
};

/**
 * Normalizes query string for PokeAPI (e.g., "#025" -> "25", "Mr. Mime" -> "mr-mime")
 */
function cleanQueryForPokeApi(raw: string): string {
  const trimmed = raw.trim();
  // Check if matching any Pokemon in ALL_1025_POKEMON by name or # number
  const matched = ALL_1025_POKEMON.find(
    (p) =>
      p.name.toLowerCase() === trimmed.toLowerCase() ||
      p.dexNumber.toLowerCase() === trimmed.toLowerCase() ||
      p.name.toLowerCase().replace(/[\s-]/g, '') === trimmed.toLowerCase().replace(/[\s-]/g, '') ||
      String(p.id) === trimmed.replace('#', '')
  );
  if (matched) {
    return String(matched.id);
  }

  let q = trimmed.toLowerCase();
  if (q.startsWith('#')) {
    const num = parseInt(q.replace('#', ''), 10);
    if (!isNaN(num)) return String(num);
  }
  // Replace spaces and special punctuation with hyphens for PokeAPI slugs
  q = q.replace(/[.']/g, '');
  q = q.replace(/\s+/g, '-');
  return q;
}

/**
 * Fetches real-time online Pokémon details from official PokeAPI with caching and local fallback
 */
export async function fetchPokemonOnlineData(query: string): Promise<PokemonOnlineDetails | null> {
  if (!query || !query.trim()) return null;

  const cleanSlug = cleanQueryForPokeApi(query);
  const cacheKey = `pokelar_pokeapi_${cleanSlug}`;

  // Check localStorage cache
  try {
    const cached = localStorage.getItem(cacheKey);
    if (cached) {
      return JSON.parse(cached);
    }
  } catch {}

  try {
    // 1. Fetch main pokemon record
    const pokeRes = await fetch(`https://pokeapi.co/api/v2/pokemon/${cleanSlug}`);
    if (!pokeRes.ok) {
      throw new Error(`PokeAPI pokemon query returned ${pokeRes.status}`);
    }
    const pokeData = await pokeRes.json();

    // 2. Fetch species record for localized texts
    let speciesData: any = null;
    try {
      const speciesRes = await fetch(`https://pokeapi.co/api/v2/pokemon-species/${pokeData.id}`);
      if (speciesRes.ok) {
        speciesData = await speciesRes.json();
      }
    } catch (e) {
      console.warn('Could not fetch species data:', e);
    }

    // Italian name or capitalized English
    let italianName = pokeData.name.charAt(0).toUpperCase() + pokeData.name.slice(1);
    if (speciesData?.names) {
      const itNameObj = speciesData.names.find((n: any) => n.language?.name === 'it');
      if (itNameObj?.name) italianName = itNameObj.name;
    }

    // Italian genus / category
    let category = 'Pokémon';
    if (speciesData?.genera) {
      const itGenus = speciesData.genera.find((g: any) => g.language?.name === 'it');
      if (itGenus?.genus) {
        category = itGenus.genus;
      } else {
        const enGenus = speciesData.genera.find((g: any) => g.language?.name === 'en');
        if (enGenus?.genus) category = enGenus.genus;
      }
    }

    // Italian flavor text
    let flavorText = 'Nessuna voce Pokedex disponibile.';
    if (speciesData?.flavor_text_entries) {
      const itEntries = speciesData.flavor_text_entries.filter((f: any) => f.language?.name === 'it');
      if (itEntries.length > 0) {
        flavorText = itEntries[itEntries.length - 1].flavor_text.replace(/[\n\f]/g, ' ');
      } else {
        const enEntries = speciesData.flavor_text_entries.filter((f: any) => f.language?.name === 'en');
        if (enEntries.length > 0) {
          flavorText = enEntries[enEntries.length - 1].flavor_text.replace(/[\n\f]/g, ' ');
        }
      }
    }

    // Types
    const types: string[] = (pokeData.types || []).map((t: any) => {
      const raw = t.type?.name || '';
      return TYPE_TRANSLATIONS_IT[raw] || (raw.charAt(0).toUpperCase() + raw.slice(1));
    });

    // Abilities
    const abilities: string[] = (pokeData.abilities || []).map((a: any) => {
      const raw = a.ability?.name || '';
      return raw.split('-').map((w: string) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
    });

    // Stats
    const stats = (pokeData.stats || []).map((s: any) => {
      const rawName = s.stat?.name || '';
      return {
        name: STAT_TRANSLATIONS_IT[rawName] || rawName.toUpperCase(),
        value: s.base_stat || 0
      };
    });

    // Artwork & Sprites
    const artworkUrl =
      pokeData.sprites?.other?.['official-artwork']?.front_default ||
      pokeData.sprites?.other?.home?.front_default ||
      pokeData.sprites?.front_default ||
      '';

    const animatedSpriteUrl =
      pokeData.sprites?.other?.showdown?.front_default ||
      pokeData.sprites?.front_default ||
      '';

    // Cry Audio
    const cryAudioUrl = pokeData.cries?.latest || pokeData.cries?.legacy || undefined;

    const dexNumber = '#' + String(pokeData.id).padStart(3, '0');
    const height = `${(pokeData.height / 10).toFixed(1)} m`;
    const weight = `${(pokeData.weight / 10).toFixed(1)} kg`;

    const result: PokemonOnlineDetails = {
      id: pokeData.id,
      dexNumber,
      name: pokeData.name.charAt(0).toUpperCase() + pokeData.name.slice(1),
      italianName,
      category,
      types,
      height,
      weight,
      abilities,
      stats,
      flavorText,
      artworkUrl,
      animatedSpriteUrl,
      cryAudioUrl,
      source: 'pokeapi_online'
    };

    // Save to cache
    try {
      localStorage.setItem(cacheKey, JSON.stringify(result));
    } catch {}

    return result;
  } catch (err) {
    console.warn(`Online fetch failed for "${query}":`, err);
    return null;
  }
}
