import {abilitySlugs} from './battle-held.ts';

/**
 * Pure TypeScript port of identity/escape/inheritance planners from
 * public/api/battle_identity_abilities.php:
 * - pokelar_battle_entry_identity_choices (lines 26-58)
 * - pokelar_battle_imposter (lines 60-89)
 * - pokelar_battle_escape_abilities (lines 154-194)
 * - pokelar_battle_inherited_abilities (lines 196-200)
 * - pokelar_battle_inheritance (lines 211-252)
 *
 * No D1, R2, network, filesystem or implicit RNG/clock access. Never mutates inputs.
 */

type AbilityObj={
  slug?:string;
  name?:string;
  nameEn?:string;
  isActive?:boolean;
  [key:string]:unknown;
};

export type IdentityParticipant={
  key:string;
  name:string;
  team:string;
  active?:boolean;
  pokemonId?:number|null;
  trainerId?:number|null;
};

export type IdentityCard={
  dbId?:number|null;
  species?:string|null;
  formName?:string|null;
  spriteUrl?:string|null;
  types?:string|null;
  hpCurrent:number;
  hpMax?:number;
  abilities?:readonly (string|AbilityObj)[];
  abilitiesSuppressed?:boolean;
  moves?:readonly {id?:number|string;slug?:string;isLearned?:boolean;[key:string]:unknown}[];
  stats?:Readonly<Record<string,number>>;
  heldStatBonuses?:Readonly<Record<string,number>>;
  battleProfile?:{
    battleInheritedAbilities?:Readonly<Record<string,{expiresAt:number;ability:AbilityObj}>>;
    battleInheritedActive?:string;
    [key:string]:unknown;
  };
};

export type IdentityCombatEffect={
  illusionOptions?:Record<string,Record<string,unknown>>;
  hospitalityOptions?:Record<string,string>;
  hospitalityUsed?:boolean;
  lethalHp?:number;
  imposterOptions?:Record<string,string>;
  imposterUsed?:boolean;
  escapePriorHp?:number;
  escapeOptions?:Record<string,string>;
  inheritanceHandled?:boolean;
  abilityStats?:unknown;
  [key:string]:unknown;
};

const CORE_ATTRS=['str','dex','vit','spe','ins'] as const;

function slugText(raw:string):string{
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g,'')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g,'-')
    .replace(/^-|-$/g,'');
}

function hasAbility(card:Pick<IdentityCard,'abilities'>|undefined,...names:string[]):boolean{
  const slugs=new Set(abilitySlugs(card?.abilities));
  return names.some((n)=>slugs.has(slugText(n)));
}

export function planEntryIdentityChoices(opts:{
  participant:IdentityParticipant;
  pokemon:IdentityCard;
  participants:Readonly<Record<string,IdentityParticipant>>;
  cardsByPokemonId:Readonly<Record<string,IdentityCard|undefined>>;
  combatEffects?:Readonly<Record<string,IdentityCombatEffect>>;
  trainerBenchForIllusion?:readonly (Record<string,unknown>&{id:number|string})[];
}):IdentityCombatEffect{
  const {participant,pokemon,participants,cardsByPokemonId}=opts;
  const record:IdentityCombatEffect={...(opts.combatEffects?.[participant.key]??{})};

  if(participant.trainerId&&hasAbility(pokemon,'illusion','illusione')){
    const map:Record<string,Record<string,unknown>>={};
    for(const row of opts.trainerBenchForIllusion??[]){
      map[String(row.id)]={...row};
    }
    record.illusionOptions=map;
  }

  if(hasAbility(pokemon,'hospitality','ospitalita')){
    const hosp:Record<string,string>={};
    for(const candidate of Object.values(participants)){
      if(candidate.key===participant.key||candidate.team!==participant.team||!candidate.active||!candidate.pokemonId)continue;
      const card=cardsByPokemonId[String(candidate.pokemonId)];
      if(!card||card.hpCurrent<=0)continue;
      const lethal=opts.combatEffects?.[candidate.key]?.lethalHp??0;
      const maxHeal=Math.min(3,(card.hpMax??card.hpCurrent)-card.hpCurrent-lethal);
      for(let hp=1;hp<=maxHeal;hp++){
        hosp[`${candidate.key}|${hp}`]=`${candidate.name} · ${hp} PS`;
      }
    }
    record.hospitalityOptions=hosp;
    delete record.hospitalityUsed;
  }

  if(hasAbility(pokemon,'imposter','sosia')){
    const imp:Record<string,string>={};
    for(const candidate of Object.values(participants)){
      if(candidate.key===participant.key||!candidate.active||!candidate.pokemonId)continue;
      const card=cardsByPokemonId[String(candidate.pokemonId)];
      if(card&&card.hpCurrent>0)imp[candidate.key]=candidate.name;
    }
    record.imposterOptions=imp;
  }

  return record;
}

export function planImposter(opts:{
  participant:IdentityParticipant;
  pokemon:IdentityCard;
  opponent:IdentityParticipant|null|undefined;
  opponentCard:IdentityCard|null|undefined;
  fromAbility?:boolean;
}):
  |{status:'error';reason:string}
  |{
    status:'applied';
    pokemonId:number;
    imposterUsed:boolean;
    transformation:{
      species:string|null;
      formName:string|null;
      spriteUrl:string|null;
      types:string|null;
      stats:Record<string,number>;
      moves:Array<Record<string,unknown>>;
    };
    abilityOverrides:Array<string|AbilityObj>;
    clearStatEffects:true;
    clearAbilityStats:true;
  }{
  const {pokemon,opponent,opponentCard,fromAbility=true}=opts;
  if(!opponent?.active||!opponentCard||opponentCard.hpCurrent<=0){
    return {status:'error',reason:'Il Pokémon da copiare non è più in campo.'};
  }
  const learned:Array<Record<string,unknown>>=[];
  for(const m of opponentCard.moves??[]){
    if(m.isLearned)learned.push({...m});
  }
  for(const ownMove of pokemon.moves??[]){
    if(ownMove.slug==='transform'){
      learned.push({...ownMove,isLearned:true});
      break;
    }
  }
  const cleanedOpponentStats:Record<string,number>={...(opponentCard.stats??{})};
  for(const [stat,amount] of Object.entries(opponentCard.heldStatBonuses??{})){
    if(Object.hasOwn(cleanedOpponentStats,stat)){
      cleanedOpponentStats[stat]-=amount;
    }
  }
  const mergedStats:Record<string,number>={...(pokemon.stats??{})};
  for(const attr of CORE_ATTRS){
    if(Object.hasOwn(cleanedOpponentStats,attr)){
      mergedStats[attr]=cleanedOpponentStats[attr];
    }
  }
  return {
    status:'applied',
    pokemonId:pokemon.dbId??opts.participant.pokemonId??0,
    imposterUsed:fromAbility,
    transformation:{
      species:opponentCard.species??null,
      formName:opponentCard.formName??null,
      spriteUrl:opponentCard.spriteUrl??null,
      types:opponentCard.types??null,
      stats:mergedStats,
      moves:learned
    },
    abilityOverrides:[...(opponentCard.abilities??[])],
    clearStatEffects:true,
    clearAbilityStats:true
  };
}

export function planEscapeAbilities(opts:{
  participants:Readonly<Record<string,IdentityParticipant>>;
  previousParticipants:Readonly<Record<string,Pick<IdentityParticipant,'active'>|undefined>>;
  cardsByPokemonId:Readonly<Record<string,IdentityCard|undefined>>;
  combatEffects?:Readonly<Record<string,IdentityCombatEffect>>;
  trainerBenchByKey?:Readonly<Record<string,Readonly<Record<string,string>>>>;
}):{
  nextCombatEffects:Record<string,IdentityCombatEffect>;
  autoReplacements:Array<{leavingKey:string;choice:string;label:string}>;
  pendingChoices:Array<{leavingKey:string;options:Record<string,string>;label:string}>;
  events:string[];
}{
  const nextCombatEffects:Record<string,IdentityCombatEffect>={};
  for(const [k,v] of Object.entries(opts.combatEffects??{})){
    nextCombatEffects[k]={...v};
  }
  const autoReplacements:Array<{leavingKey:string;choice:string;label:string}>=[];
  const pendingChoices:Array<{leavingKey:string;options:Record<string,string>;label:string}>=[];
  const events:string[]=[];

  for(const [key,member] of Object.entries(opts.participants)){
    if(!member.active||!member.pokemonId||!opts.previousParticipants[key]?.active)continue;
    const card=opts.cardsByPokemonId[String(member.pokemonId)];
    const label=hasAbility(card,'wimp-out','fuggifuggi')
      ?'Fuggifuggi'
      :(hasAbility(card,'emergency-exit','passoindietro')?'Passoindietro':null);
    if(!label||!card||card.hpCurrent<=0)continue;
    const hpMax=card.hpMax??card.hpCurrent;
    const rec=nextCombatEffects[key]??(nextCombatEffects[key]={});
    const prior=rec.escapePriorHp??hpMax;
    rec.escapePriorHp=card.hpCurrent;
    if(card.hpCurrent*2>hpMax||prior*2<=hpMax)continue;

    const options:Record<string,string>={};
    if(member.trainerId&&opts.trainerBenchByKey?.[key]){
      for(const [id,name] of Object.entries(opts.trainerBenchByKey[key])){
        const onField=Object.values(opts.participants).some(
          (c)=>c.pokemonId&&String(c.pokemonId)===id&&(c.active||c.team!==member.team)
        );
        if(!onField)options[id]=name;
      }
    }else{
      for(const candidate of Object.values(opts.participants)){
        if(candidate.active||!candidate.pokemonId||candidate.team!==member.team)continue;
        const cCard=opts.cardsByPokemonId[String(candidate.pokemonId)];
        if(cCard&&cCard.hpCurrent>0)options[candidate.key]=candidate.name;
      }
    }
    const keys=Object.keys(options);
    if(keys.length<2){
      autoReplacements.push({leavingKey:key,choice:keys[0]??'none',label});
    }else{
      rec.escapeOptions=options;
      pendingChoices.push({leavingKey:key,options,label});
    }
    events.push(`${member.name} · ${label} · rientra nella Poké Ball`);
  }

  return {nextCombatEffects,autoReplacements,pendingChoices,events};
}

export function filterActiveInheritedAbilities(
  profile:IdentityCard['battleProfile'],
  nowEpochSec:number
):Record<string,{expiresAt:number;ability:AbilityObj}>{
  const out:Record<string,{expiresAt:number;ability:AbilityObj}>={};
  for(const [slug,entry] of Object.entries(profile?.battleInheritedAbilities??{})){
    if((entry.expiresAt??0)>nowEpochSec&&entry.ability){
      out[slug]={expiresAt:entry.expiresAt,ability:{...entry.ability}};
    }
  }
  return out;
}

export function planInheritance(opts:{
  participants:Readonly<Record<string,IdentityParticipant>>;
  cardsByPokemonId:Readonly<Record<string,IdentityCard|undefined>>;
  combatEffects?:Readonly<Record<string,IdentityCombatEffect>>;
  nowEpochSec:number;
}):{
  nextCombatEffects:Record<string,IdentityCombatEffect>;
  profileUpdates:Array<{pokemonId:number;profile:Record<string,unknown>}>;
  messages:string[];
}{
  const nextCombatEffects:Record<string,IdentityCombatEffect>={};
  for(const [k,v] of Object.entries(opts.combatEffects??{})){
    nextCombatEffects[k]={...v};
  }
  const profileUpdates:Array<{pokemonId:number;profile:Record<string,unknown>}>=[];
  const messages:string[]=[];

  for(const [key,member] of Object.entries(opts.participants)){
    if(!member.active||!member.pokemonId)continue;
    const fainted=opts.cardsByPokemonId[String(member.pokemonId)];
    if(!fainted||fainted.hpCurrent>0){
      if(nextCombatEffects[key])delete nextCombatEffects[key].inheritanceHandled;
      continue;
    }
    const rec=nextCombatEffects[key]??(nextCombatEffects[key]={});
    if(rec.inheritanceHandled)continue;
    rec.inheritanceHandled=true;

    for(const ally of Object.values(opts.participants)){
      if(ally.key===key||ally.team!==member.team||!ally.active||!ally.pokemonId)continue;
      const recipient=opts.cardsByPokemonId[String(ally.pokemonId)];
      if(!recipient||recipient.hpCurrent<=0||recipient.abilitiesSuppressed)continue;
      const isReceiver=hasAbility(recipient,'receiver','ricezione');
      if(!isReceiver&&!hasAbility(recipient,'power-of-alchemy','forza-chimica'))continue;

      const profile:Record<string,unknown>={...(recipient.battleProfile??{})};
      const entries=filterActiveInheritedAbilities(recipient.battleProfile,opts.nowEpochSec);
      if(isReceiver&&Object.keys(entries).length>0)continue;

      for(const ab of fainted.abilities??[]){
        if(typeof ab==='string'||!ab.isActive)continue;
        const slug=slugText(String(ab.nameEn??ab.name??ab.slug??''));
        if(!slug||['receiver','ricezione','power-of-alchemy','forza-chimica'].includes(slug))continue;
        entries[slug]={expiresAt:opts.nowEpochSec+86400,ability:{...ab}};
        if(isReceiver){
          profile.battleInheritedActive=slug;
          break;
        }
      }
      const entryKeys=Object.keys(entries);
      if(entryKeys.length===0)continue;
      profile.battleInheritedAbilities=entries;
      if(entryKeys.length===1)profile.battleInheritedActive=entryKeys[0];
      profileUpdates.push({pokemonId:recipient.dbId??ally.pokemonId,profile});
      messages.push(`${ally.name} · ${isReceiver?'Ricezione':'Forza Chimica'}`);
    }
  }

  return {nextCombatEffects,profileUpdates,messages};
}
