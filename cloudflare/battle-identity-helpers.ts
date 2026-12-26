// Pure TypeScript port of the pure helpers in public/api/battle_identity_abilities.php.
// Zero DB/PDO/network/filesystem/RNG access and zero input mutation.

import {abilitySlugs} from './battle-held.ts';

export type IdentityAbility={
  slug?:string;
  name?:string;
  nameEn?:string;
  isActive?:boolean;
  [key:string]:unknown;
};

export type InheritedAbilityEntry={
  expiresAt:number;
  ability:IdentityAbility;
};

export type IdentityProfile={
  battleInheritedAbilities?:Readonly<Record<string,InheritedAbilityEntry>>;
  battleInheritedActive?:string;
  [key:string]:unknown;
};

export type IdentityPokemon={
  dexNumber?:string|number;
  abilities?:readonly IdentityAbility[];
  battleProfile?:IdentityProfile;
  hpCurrent?:number;
  moves?:readonly {id?:string|number;moveId?:string|number;isLearned?:boolean;[key:string]:unknown}[];
};

export type IdentityParticipant={
  key:string;
  name:string;
  team:string;
  active?:boolean;
  pokemonId?:number|null;
};

export type FusionOption={
  key:string;
  label:string;
  allyKey:string;
  primaryIndex:number;
  partnerIndex:number;
};

export function dexNumberInt(raw:string|number|undefined|null):number{
  if(raw===undefined||raw===null) return 0;
  const cleaned=String(raw).replace(/^#+/,'').trim();
  const parsed=Number.parseInt(cleaned,10);
  return Number.isFinite(parsed)?parsed:0;
}

export function activeInheritedAbilities(
  profile:IdentityProfile|null|undefined,
  nowUnixSec:number
):Record<string,InheritedAbilityEntry>{
  const entries=profile?.battleInheritedAbilities??{};
  const out:Record<string,InheritedAbilityEntry>={};
  for(const [slug,entry] of Object.entries(entries)){
    if((entry.expiresAt??0)>nowUnixSec&&entry.ability){
      out[slug]={expiresAt:entry.expiresAt,ability:{...entry.ability}};
    }
  }
  return out;
}

export function applyInheritedAbility<T extends IdentityPokemon>(
  pokemon:T,
  nowUnixSec:number
):T{
  const entries=activeInheritedAbilities(pokemon.battleProfile,nowUnixSec);
  const activeSlug=pokemon.battleProfile?.battleInheritedActive??'';
  if(activeSlug&&entries[activeSlug]){
    return {
      ...pokemon,
      abilities:[{...entries[activeSlug].ability}],
    };
  }
  return {...pokemon};
}

export function computeFusionOptions(
  participant:IdentityParticipant,
  pokemon:IdentityPokemon,
  candidates:readonly {participant:IdentityParticipant;card:IdentityPokemon}[]
):FusionOption[]{
  if(dexNumberInt(pokemon.dexNumber)!==898) return [];
  if(!abilitySlugs(pokemon.abilities).includes('as-one')&&!abilitySlugs(pokemon.abilities).includes('sintonia-equina')){
    return [];
  }
  const options:FusionOption[]=[];
  for(const {participant:cand,card} of candidates){
    if(cand.team!==participant.team||!cand.active||!cand.pokemonId) continue;
    if((card.hpCurrent??0)<=0) continue;
    const dex=dexNumberInt(card.dexNumber);
    if(dex!==896&&dex!==897) continue;
    const primaryAbilities=pokemon.abilities??[];
    const partnerAbilities=card.abilities??[];
    for(let first=0;first<primaryAbilities.length;first++){
      const primary=primaryAbilities[first];
      const primarySlugs=abilitySlugs([{...primary,isActive:true}]);
      if(primarySlugs.includes('as-one')||primarySlugs.includes('sintonia-equina')) continue;
      for(let second=0;second<partnerAbilities.length;second++){
        const partner=partnerAbilities[second];
        options.push({
          key:`${cand.key}|${first}|${second}`,
          label:`${cand.name} · ${primary.name??primary.slug??''} + ${partner.name??partner.slug??''}`,
          allyKey:cand.key,
          primaryIndex:first,
          partnerIndex:second,
        });
      }
    }
  }
  return options;
}

export function fusionFormForSteedDex(steedDexNumber:string|number):'calyrex-ice-rider'|'calyrex-shadow-rider'|null{
  const dex=dexNumberInt(steedDexNumber);
  if(dex===896) return 'calyrex-ice-rider';
  if(dex===897) return 'calyrex-shadow-rider';
  return null;
}

export function mergeFusionMoves(
  primary:IdentityPokemon,
  partner:IdentityPokemon
):Record<string,unknown>[]{
  const merged=new Map<string,Record<string,unknown>>();
  for(const component of [primary,partner]){
    for(const move of component.moves??[]){
      if(!move.isLearned) continue;
      const key=move.moveId!==undefined&&move.moveId!==null?String(move.moveId):`custom-${String(move.id??'')}`;
      if(!merged.has(key)) merged.set(key,{...move});
    }
  }
  return [...merged.values()];
}
