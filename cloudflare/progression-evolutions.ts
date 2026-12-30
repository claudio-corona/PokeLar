// Mega sheet + shared evolution battle block (spec B.2/B.3, PROGRESSION_SPEC.md).
// PHP contract: public/api/pokemon_mega.php — catalog :43-72, options :74-105,
// profile validation :107-136, sheet summary :138-170, preview build :241-248 —
// plus the shared battle block public/api/pokemon_evolution.php:220-234 and
// pokelar_initial_moves (progression.php:348-373).
// Validation is pure (planMegaProfile, buildMegaPreviewCard); D1 reads stay in
// the catalog/option/ability/pool/summary builders. Evolution candidates (B.6)
// ship in the next iteration.
//
// D1 deviations (documented):
// - items.slug does not exist: mega stones resolve via scene_loot_catalog by
//   catalog id or name (COLLATE NOCASE). PHP's combined `(id OR name OR slug)`
//   query is split in two; the id path is a PK lookup.
// - pokemon_species columns map to dex_species profile fields (camelCase);
//   catalog_form_key has no counterpart, isMegaSpecies sees name/formName only.
// - The sheet summary mirrors PHP's held-inventory stone check via the trainer
//   bag equippedTo entries (cards carry no held_item_id column).
// - The verified check drops PHP's per-type validity probe (no exported type
//   list in CF): non-empty string types stand in.

import {POKELAR_RANKS,calculateDerivedStats} from './battle-progression-helpers.ts';
import {computeProgressionLimits,parseLearnset,type ProgressionState} from './progression-planner.ts';
import {itemAttributeKeys,socialKeys} from './item-progression.ts';
import {statusSlug} from './battle-rules.ts';
import {isMegaSpecies,isMegaItemCategory,stripMegaPreviewCard} from './battle-mega-helpers.ts';
import {bag} from './inventory.ts';
import {speciesProfile,catalogMove} from './progression-moves.ts';
import {pokemonSkillKeys} from './training-catalog.ts';

type Fields=Record<string,unknown>;

function isPlainObject(value:unknown):value is Fields{
  return value!==null&&typeof value==='object'&&!Array.isArray(value);
}
function asObject(value:unknown):Fields{
  return isPlainObject(value)?value:{};
}
function asInt(value:unknown):number|null{
  return typeof value==='number'&&Number.isSafeInteger(value)?value:null;
}
function asString(value:unknown):string|null{
  return typeof value==='string'?value:null;
}
function hasOwn(value:Fields,key:string):boolean{
  return Object.prototype.hasOwnProperty.call(value,key);
}

/** PHP is_numeric + intval: numeric strings accepted, values truncated. */
function truncNumeric(raw:unknown):number|null{
  const num=typeof raw==='number'?raw
    :typeof raw==='string'&&raw.trim()!==''?Number(raw)
    :NaN;
  return Number.isFinite(num)?Math.trunc(num):null;
}

/** Defensive normalizer for species profile maps: baseStats/attrLimits/socialBase
 *  may be stored as a Record or as [key,value] pairs (admin writers persist []
 *  for empty forms). Numeric-only values mirror PHP is_numeric. */
export function traitsMap(value:unknown):Record<string,number>{
  const out:Record<string,number>={};
  const entries:Iterable<[string,unknown]>=Array.isArray(value)
    ?(value as unknown[]).flatMap((pair)=>
        Array.isArray(pair)?[[String(pair[0]),pair[1]] as [string,unknown]]:[])
    :Object.entries(asObject(value));
  for(const [key,raw] of entries){
    const num=typeof raw==='number'?raw
      :typeof raw==='string'&&raw.trim()!==''?Number(raw)
      :NaN;
    if(Number.isFinite(num))out[key]=num;
  }
  return out;
}

const SOCIAL_SHORT:Readonly<Record<string,string>>={tough:'tou',cool:'coo',beauty:'bea',cute:'cut',clever:'cle'};

/** Port of pokelar_pokemon_traits (progression.php:162-180). `row` fields may
 *  be null (mega options pass no card → species-only traits). PHP `+` merge:
 *  card values win over species base; is_numeric filters at the end, so a
 *  non-numeric card value drops the entry instead of falling back. */
export function pokemonTraits(row:{stats?:unknown;socialStats?:unknown;skills?:unknown},species:Fields){
  const cardStats=isPlainObject(row.stats)?row.stats:{};
  const cardSocial=isPlainObject(row.socialStats)?row.socialStats:{};
  const base=traitsMap(species.baseStats);
  const baseSocial=traitsMap(species.socialBase);
  const attributes:Record<string,number>={};
  const merged:Fields={...base,...cardStats};
  for(const key of itemAttributeKeys){
    const num=truncNumeric(merged[key]);
    if(num!==null)attributes[key]=num;
  }
  const social:Record<string,number>={};
  for(const key of socialKeys){
    const short=SOCIAL_SHORT[key];
    const raw=hasOwn(cardSocial,key)&&cardSocial[key]!=null
      ?cardSocial[key]
      :cardStats[short]??baseSocial[key]??baseSocial[short]??null;
    const num=truncNumeric(raw);
    if(num!==null)social[key]=num;
  }
  const skills:Record<string,number>={};
  for(const [key,value] of Object.entries(traitsMap(row.skills)))skills[key]=Math.trunc(value);
  return {attributes,social,skills};
}

// ---------------------------------------------------------------------------
// Shared evolution/mega battle block
// ---------------------------------------------------------------------------

/** Shared evolution/mega battle block (spec A.7 step 4; progression.php:862,
 *  pokemon_evolution.php:220-234). Returns the block message or null.
 *  Extracted from progression-actions.ts so the GET payload can mirror it. */
export async function evolutionBattleBlock(db:D1Database,opts:{
  campaign:string;
  owner:number|null;
  targetId:number;
  card:Fields|null;
}):Promise<string|null>{
  const form=asObject(asObject(opts.card?.battleProfile).battlePersistentForm);
  if(Object.keys(form).length>0){
    const expiresAt=asInt(form.expiresAt);
    if(expiresAt===null||expiresAt>Math.floor(Date.now()/1000))
      return 'Attendi la fine della trasformazione temporanea.';
  }
  if(opts.owner!==null){
    const encounters=await db.prepare(
      `SELECT b.state_json FROM battle_encounters b
       JOIN battle_memberships m ON m.battle=b.id
       WHERE m.campaign=? AND m.trainer=? AND b.campaign=? AND b.status IN ('draft','active','paused')`)
    .bind(opts.campaign,opts.owner,opts.campaign).all<{state_json:string}>();
    for(const row of encounters.results){
      let participants:Fields={};
      try{
        const parsed=asObject(JSON.parse(row.state_json));
        if(isPlainObject(parsed.participants))participants=parsed.participants;
      }catch{continue;}
      for(const member of Object.values(asObject(participants))){
        if(asInt(asObject(member).pokemonId)===opts.targetId)
          return 'Rimuovi il Pokémon dalla lotta in preparazione o concludi l\u2019incontro.';
      }
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// Species resolution (dex_species profiles)
// ---------------------------------------------------------------------------

/** Port of pokelar_evolution_species (pokemon_evolution.php:15-31): alias
 *  resolution by name, "X Form" suffix and regional-form mapping, returning the
 *  dex number next to the profile — the profile JSON does not always carry
 *  `id` and evolution targets need it as a key. Ambiguous matches resolve to
 *  null (PHP returns [] on multiple rows). */
export async function speciesByNameWithId(db:D1Database,name:string):Promise<{species:number;profile:Fields}|null>{
  const trimmed=name.trim();
  if(trimmed==='')return null;
  const form=trimmed.replace(/\s*\(([^()]+?)\s+Form\)$/i,'-$1');
  const regionalMap:Readonly<Record<string,string>>={galar:'Galarian',hisui:'Hisuian',alola:'Alolan',paldea:'Paldean'};
  const regional=form.replace(/-(Galar|Hisui|Alola|Paldea)$/i,(_match,region:string)=>
    '-'+(regionalMap[region.toLowerCase()]??region));
  const aliases=[...new Set([trimmed,form,regional])];
  for(const alias of aliases){
    const rows=await db.prepare(
      `SELECT species,profile FROM dex_species
       WHERE profile->>'$.name'=? COLLATE NOCASE
          OR profile->>'$.formName'=? COLLATE NOCASE
          OR profile->>'$.catalogName'=? COLLATE NOCASE`)
    .bind(alias,alias,alias).all<{species:number;profile:string|null}>();
    if(rows.results.length>0){
      if(rows.results.length!==1)return null;
      try{
        const parsed=JSON.parse(rows.results[0].profile??'null');
        return isPlainObject(parsed)?{species:rows.results[0].species,profile:parsed}:null;
      }catch{return null;}
    }
  }
  return null;
}

export async function speciesProfileByName(db:D1Database,name:string):Promise<Fields|null>{
  return (await speciesByNameWithId(db,name))?.profile??null;
}

function evolutionMeta(value:unknown):Fields{
  if(typeof value==='string'){
    try{
      const parsed=JSON.parse(value);
      return isPlainObject(parsed)?parsed:{};
    }catch{return {};}
  }
  return asObject(value);
}

// ---------------------------------------------------------------------------
// Species abilities / move pool
// ---------------------------------------------------------------------------

export type SpeciesAbility={
  abilityId:number|null;
  name:string;
  description:string;
  isActive:boolean;
};

/** Port of pokelar_species_abilities (pokemon_evolution.php:71-94). D1: ability
 *  records live in battle_ability_catalog (record JSON). Last write per key
 *  wins, mirroring PHP array-key overwrite. */
export async function speciesAbilities(db:D1Database,species:Fields):Promise<SpeciesAbility[]>{
  const result=new Map<string,SpeciesAbility>();
  const names=Array.isArray(species.abilities)?species.abilities as unknown[]:[];
  for(const raw of names){
    if(typeof raw!=='string'||raw.trim()==='')continue;
    const row=await db.prepare(
      `SELECT id,record FROM battle_ability_catalog
       WHERE record->>'$.name_en'=? COLLATE NOCASE OR record->>'$.name_it'=? COLLATE NOCASE
       ORDER BY id LIMIT 1`)
    .bind(raw,raw).first<{id:number;record:string|null}>();
    let ability:SpeciesAbility;
    if(row){
      let record:Fields={};
      if(row.record!==null){
        try{
          const parsed=JSON.parse(row.record);
          if(isPlainObject(parsed))record=parsed;
        }catch{}
      }
      ability={
        abilityId:row.id,
        name:typeof record.name_it==='string'?record.name_it:raw,
        description:typeof record.mechanical_effects==='string'
          ?record.mechanical_effects
          :(typeof record.description==='string'?record.description:''),
        isActive:true,
      };
    }else{
      ability={abilityId:null,name:raw,description:'',isActive:true};
    }
    result.set(row?`id:${row.id}`:statusSlug(raw),ability);
  }
  return [...result.values()];
}

export type SpeciesMovePoolEntry={
  id:number;
  name:string;
  nameEn:string|null;
  rank:number|null;
  type:string|null;
  category:string|null;
  accuracyFormula:string|null;
  damageFormula:string|null;
  effects:string|null;
};

/** Port of pokelar_species_move_pool (progression.php:332-346): catalog lookup
 *  per learnset entry, dedup by catalog id keeping the lowest learn rank.
 *  Deviation: PHP's `existing.rank <= rank` treats a null existing rank as 0;
 *  here a ranked entry always replaces an unranked one. */
export async function speciesMovePool(db:D1Database,species:Fields):Promise<SpeciesMovePoolEntry[]>{
  const pool=new Map<number,SpeciesMovePoolEntry>();
  for(const entry of Object.values(parseLearnset(species.learnset,true))){
    const move=await catalogMove(db,entry.name);
    if(!move)continue;
    const existing=pool.get(move.id);
    if(existing&&(entry.rank===null||existing.rank!==null&&existing.rank<=entry.rank))continue;
    pool.set(move.id,{
      id:move.id,
      name:move.name_it,
      nameEn:move.name_en??null,
      rank:entry.rank,
      type:move.move_type??null,
      category:move.category??null,
      accuracyFormula:move.accuracy_formula??null,
      damageFormula:move.damage_formula??null,
      effects:move.effect_description??null,
    });
  }
  return [...pool.values()];
}

// ---------------------------------------------------------------------------
// Mega catalog
// ---------------------------------------------------------------------------

export type MegaLink={
  species:Fields;
  stoneId:number;
  stoneName:string;
};

type StoneRow={id:number;name:string;category:string|null};

/** PHP `SELECT id,name,category FROM items WHERE (id=? OR name=? OR slug=?)`.
 *  D1: scene_loot_catalog has no slug column and no campaign scope. */
async function findMegaStone(db:D1Database,ref:{itemId:number|null;itemName:string}):Promise<StoneRow|null>{
  if(ref.itemId!==null&&ref.itemId>0){
    const row=await db.prepare('SELECT item AS id,name,category FROM scene_loot_catalog WHERE item=?')
      .bind(ref.itemId).first<StoneRow>();
    return row??null;
  }
  if(ref.itemName!==''){
    const rows=await db.prepare('SELECT item AS id,name,category FROM scene_loot_catalog WHERE name=? COLLATE NOCASE')
      .bind(ref.itemName).all<StoneRow>();
    if(rows.results.length===1)return rows.results[0];
  }
  return null;
}

/** PHP ltrim($dex,' #0') — dex numbers are stored padded ('017') or with '#'. */
export function trimDexPrefix(value:unknown):string{
  if(value===null||value===undefined)return '';
  return String(value).replace(/^[#0]+/,'');
}

function isMegaForm(form:Fields):boolean{
  return isMegaSpecies({
    name:asString(form.name)??'',
    form_name:asString(form.formName)??'',
  });
}

/** Port of pokelar_mega_catalog (pokemon_mega.php:43-72): the mega forms
 *  reachable from a species' evolution metadata, each paired with its stone.
 *  Structured entries carry speciesId+itemId; description lines carry
 *  "To: <name>, Item: <stone>" with the form resolved by name. */
export async function megaCatalog(db:D1Database,species:Fields):Promise<Map<number,MegaLink>>{
  const result=new Map<number,MegaLink>();
  const meta=evolutionMeta(species.evolution);
  const refs:{itemId:number|null;itemName:string;formId:number|null;name:string}[]=[];
  if(Array.isArray(meta.mega)&&meta.mega.length>0){
    for(const raw of meta.mega as unknown[]){
      const entry=asObject(raw);
      const formId=asInt(entry.speciesId);
      const itemId=asInt(entry.itemId);
      if(formId!==null&&itemId!==null)refs.push({itemId,itemName:'',formId,name:''});
    }
  }else{
    const description=typeof meta.description==='string'?meta.description:'';
    for(const line of description.split(/\r?\n/)){
      const match=/^To:\s*([^,]+),\s*Item:\s*([^,]+)\s*$/iu.exec(line);
      if(!match)continue;
      refs.push({itemId:null,itemName:match[2].trim(),formId:null,name:match[1].trim()});
    }
  }
  if(refs.length===0)return result;
  const speciesDex=trimDexPrefix(species.dexNumber);
  if(speciesDex==='')return result; // PHP empty($species['dex_number'])
  for(const ref of refs){
    const form=ref.formId!==null
      ?await speciesProfile(db,ref.formId)
      :await speciesProfileByName(db,ref.name);
    if(!form||!isMegaForm(form))continue;
    const formDex=trimDexPrefix(form.dexNumber);
    if(formDex===''||formDex!==speciesDex)continue;
    const stone=await findMegaStone(db,ref);
    if(!stone||!isMegaItemCategory(stone.category??''))continue;
    const formId=asInt(form.id)??ref.formId;
    if(formId===null)continue;
    result.set(formId,{species:form,stoneId:stone.id,stoneName:typeof stone.name==='string'?stone.name:''});
  }
  return result;
}

// ---------------------------------------------------------------------------
// Mega options
// ---------------------------------------------------------------------------

export type MegaOptionAbility={id:number;name:string};

export type MegaOption={
  id:number;
  name:string;
  types:string[];
  stoneId:number;
  stoneName:string;
  rank:string;
  rankIndex:number;
  base:{attributes:Record<string,number>;social:Record<string,number>;skills:Record<string,number>};
  limits:{attributes:Record<string,number>;social:Record<string,number>;skills:Record<string,number>};
  budget:Record<string,number>;
  abilities:MegaOptionAbility[];
  moves:SpeciesMovePoolEntry[];
  saved:Fields|null;
  reason:string|null;
  /** Internal: the form species profile (PHP `_species`), stripped for GET. */
  _species:Fields;
};

/** Port of pokelar_mega_options (pokemon_mega.php:74-105): one option per
 *  catalog link. Base traits come from the species form only (no card), social
 *  gets +1 per key and skills reset to zero. Limits are bucket-nested:
 *  attributes from the computed progression limits, social flat 5, skills the
 *  rank skill cap. */
export async function megaSpeciesOptions(db:D1Database,opts:{
  species:Fields;
  state:ProgressionState;
  rankIndex:number;
  rankLabel:string;
  catalog:Map<number,MegaLink>;
}):Promise<MegaOption[]>{
  const rankSpec=POKELAR_RANKS[opts.rankIndex];
  if(!rankSpec)return [];
  const options:MegaOption[]=[];
  const profilesStored=asObject(opts.state.megaProfiles);
  for(const [id,link] of opts.catalog){
    const form=link.species;
    const base=pokemonTraits({stats:null,socialStats:null,skills:null},form);
    for(const key of socialKeys)base.social[key]=(base.social[key]??0)+1;
    for(const key of pokemonSkillKeys)base.skills[key]=0;
    const attributeLimits=computeProgressionLimits({
      state:{limits:undefined} as Pick<ProgressionState,'limits'>,
      attributeKeys:itemAttributeKeys,
      isPokemon:true,
      rank:opts.rankIndex,
      pokemonLimits:null,
      speciesLimits:asObject(form.attrLimits),
    });
    const abilities=(await speciesAbilities(db,form))
      .filter((ability)=>ability.abilityId!==null)
      .map((ability)=>({id:ability.abilityId as number,name:ability.name}));
    const moves=(await speciesMovePool(db,form))
      .filter((move)=>move.rank!==null&&move.rank<=opts.rankIndex);
    const types=Array.isArray(form.types)
      ?(form.types as unknown[]).filter((type):type is string=>typeof type==='string')
      :[];
    const savedRaw=asObject(profilesStored[String(id)]);
    const saved=Object.keys(savedRaw).length>0?savedRaw:null;
    const verified=
      Object.keys(base.attributes).length===itemAttributeKeys.length&&
      Object.keys(attributeLimits).length===itemAttributeKeys.length&&
      asInt(form.baseHp)!==null&&
      types.length>0&&
      abilities.length>0&&
      moves.length>0&&
      Object.entries(base.attributes).every(([key,score])=>score>=1&&score<=(attributeLimits[key]??0));
    options.push({
      id,
      name:typeof form.catalogName==='string'?form.catalogName:(typeof form.name==='string'?form.name:''),
      types,
      stoneId:link.stoneId,
      stoneName:link.stoneName,
      rank:opts.rankLabel,
      rankIndex:opts.rankIndex,
      base,
      limits:{
        attributes:attributeLimits,
        social:Object.fromEntries(socialKeys.map((key)=>[key,5])),
        skills:Object.fromEntries(pokemonSkillKeys.map((key)=>[key,rankSpec.skillCap])),
      },
      budget:{attributes:rankSpec.attributes,social:rankSpec.social,skills:rankSpec.skills},
      abilities,
      moves,
      saved,
      reason:verified?null:'La forma Mega richiede basi, limiti, PS, tipi, abilità e repertorio verificati.',
      _species:form,
    });
  }
  return options;
}

// ---------------------------------------------------------------------------
// Mega profile validation (pure)
// ---------------------------------------------------------------------------

export type MegaProfileMove={
  id:number;
  moveId:number;
  name:string;
  type:string|null;
  category:string|null;
  accuracyFormula:string|null;
  damageFormula:string|null;
  effects:string|null;
  isLearned:boolean;
  isPrepared:boolean;
};

export type MegaProfile=
  |{ok:true;allocation:Fields;abilityId:number;moveIds:number[];
     traits:{attributes:Record<string,number>;social:Record<string,number>;skills:Record<string,number>};
     moves:MegaProfileMove[];rank:string}
  |{ok:false;error:string};

/** Port of pokelar_mega_profile (pokemon_mega.php:107-136) + the move checks of
 *  pokelar_initial_moves (progression.php:348-373). Pure: no D1 access. The
 *  five mega messages plus the two initial-moves messages are verbatim. */
export function planMegaProfile(option:MegaOption,draft:Fields):MegaProfile{
  const allocation=draft.allocation;
  if(!isPlainObject(allocation)||Object.keys(allocation).some((key)=>!hasOwn(option.base,key)))
    return {ok:false,error:'Distribuzione Mega non valida.'};
  const traits={
    attributes:{...option.base.attributes},
    social:{...option.base.social},
    skills:{...option.base.skills},
  };
  for(const bucket of ['attributes','social','skills'] as const){
    const values=traits[bucket];
    const raw=allocation[bucket];
    const points=raw==null?{}:raw;
    if(!isPlainObject(points)||Object.keys(points).some((key)=>!hasOwn(values,key)))
      return {ok:false,error:'Distribuzione Mega non valida.'};
    const budget=option.budget[bucket]??0;
    let total=0;
    for(const [key,amount] of Object.entries(points)){
      const limit=option.limits[bucket][key]??0;
      if(typeof amount!=='number'||!Number.isInteger(amount)||amount<0||amount>budget||values[key]+amount>limit)
        return {ok:false,error:'La distribuzione Mega supera i limiti della scheda.'};
      values[key]+=amount;
      total+=amount;
    }
    if(total!==budget)
      return {ok:false,error:'Distribuisci tutti i punti Mega previsti dal Rango.'};
  }
  const abilityId=asInt(draft.abilityId);
  if(abilityId===null||!option.abilities.some((ability)=>ability.id===abilityId))
    return {ok:false,error:'Scegli un\u2019abilità della forma Mega.'};
  const moveIds=draft.moveIds;
  if(!Array.isArray(moveIds)||moveIds.length===0
    ||(moveIds as unknown[]).some((id)=>typeof id!=='number'||!Number.isInteger(id)))
    return {ok:false,error:'Scegli le mosse della forma Mega.'};
  const limit=(traits.attributes.ins??0)+3;
  if((moveIds as number[]).length>limit)
    return {ok:false,error:'Verifica il rango e il limite di mosse iniziali (Intuizione + 3).'};
  const pool=new Map(option.moves.map((move)=>[move.id,move]));
  const selected:MegaProfileMove[]=[];
  const seen=new Set<number>();
  for(const id of moveIds as number[]){
    const entry=pool.get(id);
    if(!entry||entry.rank===null||entry.rank>option.rankIndex||seen.has(id))
      return {ok:false,error:'Scegli mosse distinte dal movepool della specie e forma, al rango attuale o inferiore.'};
    seen.add(id);
    selected.push({
      id:-10000-entry.id,
      moveId:entry.id,
      name:entry.name,
      type:entry.type,
      category:entry.category,
      accuracyFormula:entry.accuracyFormula,
      damageFormula:entry.damageFormula,
      effects:entry.effects,
      isLearned:true,
      isPrepared:true,
    });
  }
  return {
    ok:true,
    allocation:allocation as Fields,
    abilityId,
    moveIds:[...(moveIds as number[])],
    traits,
    moves:selected,
    rank:option.rank,
  };
}

// ---------------------------------------------------------------------------
// Mega preview card (pure)
// ---------------------------------------------------------------------------

/** Port of pokelar_mega_build_preview (pokemon_mega.php:241-248) + the
 *  mega_preview_card key projection: the mega form snapshot the panel renders.
 *  Vitals are the pure projection of the validated traits (no roster
 *  materialization, no alpha bonus). */
export function buildMegaPreviewCard(
  card:Fields,
  option:MegaOption,
  profile:Extract<MegaProfile,{ok:true}>,
  mode:string,
):Fields{
  const traits=profile.traits;
  const derived=calculateDerivedStats({
    attributes:traits.attributes,
    skills:traits.skills,
    rank:option.rank,
    baseHp:asInt(option._species.baseHp),
    mode,
  });
  const ability=option.abilities.find((entry)=>entry.id===profile.abilityId);
  const form=option._species;
  return stripMegaPreviewCard({
    name:asString(card.name)??'',
    species:option.name,
    dexNumber:form.dexNumber??null,
    spriteUrl:asString(form.spriteUrl),
    types:(Array.isArray(form.types)?form.types as unknown[]:[])
      .filter((type):type is string=>typeof type==='string')
      .join(' / '),
    stats:{...traits.attributes},
    socialStats:{...traits.social},
    skills:{...traits.skills},
    hpMax:derived.maxHp,
    willMax:derived.maxWill,
    abilities:ability?[{id:ability.id,name:ability.name}]:[],
    moves:profile.moves,
  });
}

// ---------------------------------------------------------------------------
// Mega sheet summary
// ---------------------------------------------------------------------------

export type MegaSummaryForm={
  id:number;
  name:string;
  stoneName:string;
  stoneEquipped:boolean;
  profileStatus:string;
};

export type MegaSummary={
  deviceName:string|null;
  invalidDevice:boolean;
  forms:MegaSummaryForm[];
};

/** Port of pokelar_mega_sheet_summary (pokemon_mega.php:138-170). The stone
 *  check mirrors PHP's held-inventory row via the trainer bag equippedTo
 *  entries. An invalid saved profile surfaces its validation message. */
export async function megaSheetSummary(db:D1Database,opts:{
  campaign:string;
  owner:number|null;
  pokemonId:number;
  state:ProgressionState;
  options:MegaOption[];
  devices:{id:number;name:string}[];
}):Promise<MegaSummary|null>{
  if(opts.options.length===0)return null;
  const rawDevice=asInt(opts.state.megaDevice);
  const deviceValid=rawDevice!==null&&opts.devices.some((entry)=>entry.id===rawDevice);
  const bagResult=opts.owner===null?null:await bag(db,opts.campaign,String(opts.owner)).catch(()=>null);
  const bagItems=bagResult?.items??[];
  const forms:MegaSummaryForm[]=[];
  for(const option of opts.options){
    let status='Scheda Mega da configurare';
    const saved=option.saved;
    if(saved!==null){
      if(asString(saved.rank)!==option.rank)status='Riconfigura la scheda per il rango attuale';
      else{
        const planned=planMegaProfile(option,saved);
        status=planned.ok
          ?'Scheda Mega valida'
          :`Scheda Mega da correggere \u00b7 ${planned.error}`;
      }
    }
    const stoneEquipped=bagItems.some((item)=>item.itemId===option.stoneId
      &&item.equippedTo.some((entry)=>entry.pokemonId===opts.pokemonId));
    forms.push({
      id:option.id,
      name:option.name,
      stoneName:option.stoneName,
      stoneEquipped,
      profileStatus:option.reason??status,
    });
  }
  return {
    deviceName:deviceValid&&rawDevice!==null
      ?(opts.devices.find((entry)=>entry.id===rawDevice)?.name??null)
      :null,
    invalidDevice:rawDevice!==null&&rawDevice!==0&&!deviceValid,
    forms,
  };
}