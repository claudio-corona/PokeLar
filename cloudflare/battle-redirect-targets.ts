// Pure TypeScript port of pokelar_battle_redirect_targets from public/api/battle_effects.php.
// Zero DB/PDO/network/filesystem/RNG access and zero input mutation.

import {typeKey} from './battle-rules.ts';
import {abilitySlugs} from './battle-held.ts';
import {isSupportMove} from './battle-held-passives.ts';
import {breaksAbilityEffects} from './battle-attack-effectiveness.ts';

export type RedirectParticipant={
  key:string;
  team:string;
  active?:boolean;
  pokemonId?:number|null;
  manualOutOfRange?:boolean;
};

export type RedirectCard={
  hpCurrent?:number;
  types?:string;
  abilities?:readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[];
};

export type RedirectResolution=
  |{ok:true;targets:string[];redirected:boolean}
  |{ok:false;reason:string;candidates:string[]};

function slugText(raw:string):string{
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g,'')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g,'-')
    .replace(/^-+|-+$/g,'');
}

function hasAbility(
  card:RedirectCard|null|undefined,
  ...slugs:string[]
):boolean{
  const active=abilitySlugs(card?.abilities);
  return slugs.some((s)=>active.includes(s));
}

function hasType(card:RedirectCard|null|undefined,expected:string):boolean{
  const key=typeKey(expected)??expected.toLowerCase();
  const types=(card?.types??'')
    .split(/[\s/,;|]+/u)
    .filter(Boolean)
    .map((t)=>typeKey(t)??t.toLowerCase());
  return types.includes(key);
}

export function resolveRedirectTargets(opts:{
  round:number;
  source:RedirectParticipant;
  sourceOutOfRange?:readonly string[];
  attacker:RedirectCard;
  move:{type?:string;category?:string};
  ruleSlug?:string;
  ruleTarget?:string;
  targets:readonly string[];
  participants:readonly {member:RedirectParticipant;card:RedirectCard|null;canBeTargeted?:boolean}[];
  redirectEffects?:Readonly<Record<string,{round?:number;slug?:string}>>;
}):RedirectResolution{
  const {
    round,
    source,
    sourceOutOfRange=[],
    attacker,
    move,
    ruleSlug='',
    ruleTarget='',
    targets,
    participants,
    redirectEffects={},
  }=opts;

  if(
    ruleSlug==='snipe-shot'||
    breaksAbilityEffects({abilities:abilitySlugs(attacker.abilities)})||
    hasAbility(attacker,'propeller-tail','elicopinna','stalwart','volonta-di-ferro')
  ){
    return {ok:true,targets:[...targets],redirected:false};
  }
  const targetSlug=slugText(ruleTarget);
  if(targets.length!==1||(targetSlug!=='un-bersaglio'&&targetSlug!=='single-target')){
    return {ok:true,targets:[...targets],redirected:false};
  }

  const moveType=typeKey(String(move.type??''));
  let abilityPair:string[]|null=null;
  if(moveType==='electric') abilityPair=['lightning-rod','parafulmine'];
  else if(moveType==='water') abilityPair=['storm-drain','acquascolo'];

  const redirectedTo:string[]=[];
  for(const {member,card,canBeTargeted=true} of participants){
    if(
      member.key===source.key||
      member.manualOutOfRange||
      sourceOutOfRange.includes(member.key)||
      !member.active||
      !member.pokemonId||
      !card||
      (card.hpCurrent??0)<=0||
      !canBeTargeted
    ){
      continue;
    }
    const effect=redirectEffects[member.key];
    const attracts=
      member.team!==source.team&&
      effect?.round===round&&
      (
        effect.slug==='follow-me'||
        effect.slug==='spotlight'||
        (!isSupportMove(move)&&!hasType(attacker,'grass'))
      );
    const byAbility=abilityPair!==null&&hasAbility(card,...abilityPair);
    if(attracts||byAbility) redirectedTo.push(member.key);
  }

  if(!redirectedTo.length||redirectedTo.includes(targets[0])){
    return {ok:true,targets:[...targets],redirected:false};
  }
  if(redirectedTo.length>1){
    return {
      ok:false,
      reason:'Più Pokémon attirano la mossa. Il Master deve scegliere quale di loro la intercetta.',
      candidates:redirectedTo,
    };
  }
  return {ok:true,targets:[redirectedTo[0]],redirected:true};
}
