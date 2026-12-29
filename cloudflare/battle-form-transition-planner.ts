/**
 * Pure TypeScript planners for battle form transitions and HP restoration.
 *
 * Ports:
 * - public/api/battle_effects.php:1863-1915 (pokelar_battle_form_id / pokelar_battle_set_form)
 * - public/api/battle_wounds.php:85-91 (pokelar_battle_form_restore_hp)
 * - Persistence envelopes from battle_effects.php:2045-2078 (Zen Mode, Ice Face, Power Construct)
 *
 * Purity contract:
 * - No D1, R2, network, filesystem, RNG, or clock access.
 * - Never mutates caller-supplied objects.
 */

import {statusSlug} from './battle-rules.ts';

type AbilityEntry=string|{slug?:string|null;name?:string|null;nameEn?:string|null;isActive?:boolean|number|null};

function slugText(raw:string):string{
  return statusSlug(raw);
}

function hasAnyAbility(entries:ReadonlyArray<AbilityEntry>|undefined,targets:readonly string[]):boolean{
  if(!entries?.length)return false;
  const set=new Set(targets.map(slugText));
  return entries.some((entry)=>{
    if(typeof entry==='string')return set.has(slugText(entry));
    if(entry.isActive===false||entry.isActive===0)return false;
    return [entry.slug,entry.name,entry.nameEn].some((v)=>typeof v==='string'&&set.has(slugText(v)));
  });
}

export type FormTransitionCard={
  dbId:number;
  dexNumber?:string|number|null;
  hpCurrent:number;
  hpMax:number;
  willMax:number;
  abilities?:ReadonlyArray<string|{slug?:string|null;name?:string|null;nameEn?:string|null;isActive?:boolean|number|null}>;
  battleProfile?:Record<string,unknown>|null;
};

export type FormOverrideEntry={
  speciesId:number;
  slug:string;
  rank:string|null;
  sharedHp?:number;
};

export type PersistentFormEntry=FormOverrideEntry&{
  expiresAt?:number;
};

export type FormTransitionParticipant={
  key:string;
  pokemonId?:number|null;
};

export type FormTransitionState={
  battleForms?:Readonly<Record<string,{mega?:unknown;speciesId?:number;slug?:string;rank?:string|null;sharedHp?:number}|undefined>>;
  will?:Readonly<Record<string,{spentLast?:boolean}|undefined>>;
};

export type FormRestoreHpResult=number;

/**
 * Pure port of pokelar_battle_form_restore_hp (public/api/battle_wounds.php:85-91).
 * Keeps the new maximum, but preserves missing HP while recovery is blocked.
 */
export function planFormRestoreHp(opts:{
  previous:Pick<FormTransitionCard,'hpCurrent'|'hpMax'>;
  nextForm:Pick<FormTransitionCard,'hpMax'>;
  healBlocked:boolean;
}):FormRestoreHpResult{
  const {previous,nextForm,healBlocked}=opts;
  if(!healBlocked)return nextForm.hpMax;
  if(previous.hpCurrent<=0)return 0;
  return Math.max(1,nextForm.hpMax-Math.max(0,previous.hpMax-previous.hpCurrent));
}

export type SetFormPlanResult=
  |{ok:false;reason:'mega_locked'|'missing_species'|'missing_pokemon'|'missing_target_card'|'missing_opposite_card'|'participant_mismatch'|'scoped_restore_unsupported'}
  |{
    ok:true;
    pokemonId:number;
    override:FormOverrideEntry;
    initialHpWrite:number|null;
    restorePlan:null|{
      statusLabel:'Sano';
      hpWrite:number;
      willWrite:number;
      clearSpentLastForKey:string;
    };
  };

/**
 * Pure port of pokelar_battle_set_form (public/api/battle_effects.php:1871-1915).
 * Caller resolves target speciesId (via battle-form-catalog or D1), target card,
 * optional opposite form card (for #681 Stance Change initial sharedHp), and healBlocked.
 */
export function planSetForm(opts:{
  state:FormTransitionState;
  participant:FormTransitionParticipant;
  pokemon:FormTransitionCard|null;
  form:string;
  targetSpeciesId:number|null;
  nextFormCard:Pick<FormTransitionCard,'hpMax'|'willMax'>|null;
  oppositeFormCard?:Pick<FormTransitionCard,'hpMax'>|null;
  oppositeFormExpected?:boolean;
  restore?:boolean;
  rank?:string|null;
  healBlocked?:boolean;
  scoped?:boolean;
}):SetFormPlanResult{
  const {
    state,
    participant,
    pokemon,
    form,
    targetSpeciesId,
    nextFormCard,
    oppositeFormCard=null,
    oppositeFormExpected=false,
    restore=false,
    rank=null,
    healBlocked=false,
    scoped=false,
  }=opts;

  if(!pokemon){
    return {ok:false,reason:'missing_pokemon'};
  }
  if(participant.pokemonId!==undefined&&participant.pokemonId!==null&&participant.pokemonId!==pokemon.dbId){
    return {ok:false,reason:'participant_mismatch'};
  }
  if(scoped&&restore){
    return {ok:false,reason:'scoped_restore_unsupported'};
  }
  const id=pokemon.dbId;
  if(state.battleForms?.[String(id)]?.mega){
    return {ok:false,reason:'mega_locked'};
  }
  if(targetSpeciesId===null||!Number.isInteger(targetSpeciesId)||targetSpeciesId<=0){
    return {ok:false,reason:'missing_species'};
  }
  if(!nextFormCard){
    return {ok:false,reason:'missing_target_card'};
  }

  const override:FormOverrideEntry={
    speciesId:targetSpeciesId,
    slug:form,
    rank,
  };

  let initialHpWrite:number|null=null;
  const hasExistingOverride=Boolean(state.battleForms?.[String(id)]);
  if(hasAnyAbility(pokemon.abilities,['stance-change','accendilotta'])){
    let sharedHp=Math.max(pokemon.hpMax,nextFormCard.hpMax);
    if(!hasExistingOverride){
      if(oppositeFormExpected&&!oppositeFormCard){
        return {ok:false,reason:'missing_opposite_card'};
      }
      if(oppositeFormCard){
        sharedHp=Math.max(sharedHp,oppositeFormCard.hpMax);
      }
      if(pokemon.hpCurrent>0&&sharedHp>pokemon.hpMax){
        initialHpWrite=pokemon.hpCurrent+sharedHp-pokemon.hpMax;
      }
    }
    override.sharedHp=sharedHp;
  }

  let restorePlan:Extract<SetFormPlanResult,{ok:true}>['restorePlan']=null;
  if(restore){
    restorePlan={
      statusLabel:'Sano',
      hpWrite:planFormRestoreHp({
        previous:{hpCurrent:pokemon.hpCurrent,hpMax:pokemon.hpMax},
        nextForm:{hpMax:nextFormCard.hpMax},
        healBlocked,
      }),
      willWrite:nextFormCard.willMax,
      clearSpentLastForKey:participant.key,
    };
  }

  return {
    ok:true,
    pokemonId:id,
    override,
    initialHpWrite,
    restorePlan,
  };
}

/**
 * Pure helper for formatting the exact catalog dex key queried by pokelar_battle_form_id.
 */
export function normalizeFormDexKey(dexNumber:string|number|null|undefined):string{
  const raw=String(dexNumber??'').trim().replace(/^#+/,'');
  return raw?`#${raw}`:'';
}

/**
 * Pure helper for deciding whether a persistent battle form should expire or stay active
 * (mirroring battlePersistentForm writes in battle_effects.php:2045-2078 and iceFace break).
 */
export function planPersistentFormPatch(opts:{
  action:'zenMode'|'iceFaceRestore'|'iceFaceBreak'|'powerConstruct';
  override?:FormOverrideEntry;
  profile:Readonly<Record<string,unknown>>|null|undefined;
  nextRomeMidnightUnix?:number;
}):{
  nextProfile:Record<string,unknown>;
  keepInBattleForms:boolean;
}{
  const nextProfile:Record<string,unknown>={...(opts.profile??{})};
  if(opts.action==='iceFaceRestore'){
    delete nextProfile.battlePersistentForm;
    return {nextProfile,keepInBattleForms:true};
  }
  if(!opts.override){
    return {nextProfile,keepInBattleForms:true};
  }
  if(opts.action==='zenMode'){
    const entry:PersistentFormEntry={...opts.override};
    if(typeof opts.nextRomeMidnightUnix==='number'&&Number.isFinite(opts.nextRomeMidnightUnix)){
      entry.expiresAt=opts.nextRomeMidnightUnix;
    }
    nextProfile.battlePersistentForm=entry;
    return {nextProfile,keepInBattleForms:false};
  }
  nextProfile.battlePersistentForm={...opts.override};
  return {nextProfile,keepInBattleForms:true};
}

/**
 * Pure helper returning the opposite Stance Change form slug for #681.
 */
export function oppositeStanceSlug(targetForm:string):''|'aegislash-blade'{
  return slugText(targetForm)===''?'aegislash-blade':'';
}
