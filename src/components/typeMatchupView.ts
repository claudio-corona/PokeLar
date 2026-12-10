import { pokemonTypes, typeEffectiveness, typeModifier, type PokemonType } from '../data/typeEffectiveness';

export type TypeSelection = { primary: PokemonType; secondary: PokemonType | '' };
export type MatchupGroup = { modifier: number | null; label: string; types: { key: PokemonType; name: string }[] };
export function selectPrimary(s: TypeSelection, primary: PokemonType): TypeSelection {
  return { primary, secondary: s.secondary === primary ? '' : s.secondary };
}
export function selectSecondary(s: TypeSelection, secondary: PokemonType | ''): TypeSelection {
  return { ...s, secondary: secondary === s.primary ? '' : secondary };
}
export function matchupGroups(s: TypeSelection): MatchupGroup[] {
  const defense = s.secondary && s.secondary !== s.primary ? [s.primary,s.secondary] : [s.primary];
  const groups: MatchupGroup[] = [
    {modifier:2,label:'Doppia debolezza (+2)',types:[]},
    {modifier:1,label:'Debolezza (+1)',types:[]},
    {modifier:0,label:'Neutro (0)',types:[]},
    {modifier:-1,label:'Resistenza (−1)',types:[]},
    {modifier:-2,label:'Doppia resistenza (−2)',types:[]},
    {modifier:null,label:'Immunità',types:[]},
  ];
  for(const key of pokemonTypes) {
    const group = groups.find(g=>g.modifier===typeModifier(key,defense));
    if(!group) throw new Error('Modificatore base fuori intervallo');
    group.types.push({key,name:typeEffectiveness[key].name});
  }
  return groups;
}
