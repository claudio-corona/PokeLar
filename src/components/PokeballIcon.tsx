import { resolveMergedItemImageUrl } from '../services/pokeApiItemService';
import { ProtectedImage } from './ProtectedImage';
import type { PokemonMember } from '../types/pokelar';

export function PokeballIcon({ pokemon }: {
  pokemon?: Pick<PokemonMember, 'pokeballName' | 'pokeballImageUrl'> | null;
}) {
  const name = pokemon?.pokeballName;
  if (!name) return null;
  const src = resolveMergedItemImageUrl(name, pokemon?.pokeballImageUrl);
  // Le ball caricate dal Master sono asset protetti: un <img> semplice non porta
  // il token di sessione e otterrebbe 401; ProtectedImage le scarica autorizzate.
  return src ? <ProtectedImage src={src} alt={name} title={name} className="ml-1 inline-block size-4 shrink-0 object-contain align-middle" /> : null;
}
