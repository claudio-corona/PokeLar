import { findMatchingAbilityInEncyclopedia, type ItalianAbilityEntry } from '../data/encyclopediaData';
import type { PokemonAbility } from '../types/pokelar';

type Details = { trigger?: string | null; mechanicalEffects?: string | null; description?: string | null };

function abilityText(value?: string | null) {
  const text = value?.trim();
  return text && !/^[-–—]+$/.test(text) ? text : undefined;
}

export function pokemonAbilityDetails(ability: PokemonAbility, catalog: ItalianAbilityEntry[] = []) {
  const byId = ability.abilityId == null ? undefined : catalog.find((entry) => entry.dbId === ability.abilityId);
  const entry = byId ?? (ability.catalogName ? undefined : findMatchingAbilityInEncyclopedia(ability.name, catalog));
  return {
    name: entry?.name ?? ability.catalogName ?? ability.name,
    nameEn: entry?.nameEn ?? ability.nameEn,
    type: entry?.type ?? ability.type,
    trigger: abilityText(entry ? entry.trigger : ability.trigger),
    mechanicalEffects: abilityText(entry ? entry.mechanicalEffects : ability.mechanicalEffects),
    description: abilityText(entry ? entry.description : ability.catalogDescription) ?? abilityText(ability.description),
  };
}

export function AbilityDetails({ trigger, mechanicalEffects, description }: Details) {
  const activation = abilityText(trigger);
  const effect = abilityText(mechanicalEffects);
  const narrative = abilityText(description);
  return <div className="space-y-2">
    {activation && <div className="space-y-0.5 rounded-lg border border-slate-800 bg-slate-900 p-2 font-mono text-[10px]">
      <span className="block text-[9px] uppercase text-slate-400">Innesco</span>
      <p className="whitespace-pre-line font-medium text-cyan-300">{activation}</p>
    </div>}
    {effect && <div className="space-y-0.5">
      <span className="block font-mono text-[9px] uppercase text-slate-400">Effetto meccanico</span>
      <p className="whitespace-pre-line text-[11px] leading-relaxed text-slate-200">{effect}</p>
    </div>}
    {narrative && narrative !== effect && narrative !== activation &&
      <p className="whitespace-pre-line text-[11px] leading-relaxed text-slate-300">{narrative}</p>}
    {!activation && !effect && !narrative && <p className="font-mono text-[10px] italic text-slate-500">Nessuna descrizione disponibile.</p>}
  </div>;
}

export function PokemonAbilityList({ abilities, catalog }: { abilities: PokemonAbility[]; catalog?: ItalianAbilityEntry[] }) {
  return <ul className="space-y-2">{abilities.map((ability, index) => {
    const details = pokemonAbilityDetails(ability, catalog);
    return <li key={ability.id ?? index} className="space-y-1.5 rounded-lg border border-slate-800 px-2.5 py-2">
      <strong className="block font-mono text-xs text-slate-100">{details.name}</strong>
      <AbilityDetails {...details} />
    </li>;
  })}</ul>;
}
