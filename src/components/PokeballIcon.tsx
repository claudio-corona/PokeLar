import { resolveMergedItemImageUrl } from '../services/pokeApiItemService';
import type { PokemonMember } from '../types/pokelar';

export function PokeballIcon({ pokemon }: {
  pokemon?: Pick<PokemonMember, 'pokeballName' | 'pokeballImageUrl'> | null;
}) {
  const name = pokemon?.pokeballName;
  if (!name) return null;
  const src = resolveMergedItemImageUrl(name, pokemon?.pokeballImageUrl);
  return src ? <img src={src} alt={name} title={name} className="ml-1 inline-block size-4 shrink-0 object-contain align-middle" /> : null;
}
