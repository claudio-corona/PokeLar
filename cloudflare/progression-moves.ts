// Move options for progression (spec PROGRESSION_SPEC.md §B.5, PHP
// pokelar_move_options progression.php:410-470). Shared by the GET `moves`
// section and the learn action. Pure D1 reads only; no writes.

import {POKELAR_RANKS} from './battle-progression-helpers.ts';
import {parseSpeciesEvolution,type EvolutionLink} from './battle-evolution-helpers.ts';
import {parseLearnset,type MoveCatalogEntry} from './progression-planner.ts';
import {statusSlug} from './battle-rules.ts';
import {bag} from './inventory.ts';

type Fields=Record<string,unknown>;

export type MoveOption={
  id:number;
  name:string;
  rank:string|null;
  source:string;
  cost:number|null;
  reason:string|null;
};

type Candidate={slug:string;name:string;rank:number|null;pre:boolean};

function isPlainObject(value:unknown):value is Fields{
  return value!==null&&typeof value==='object'&&!Array.isArray(value);
}

export async function speciesProfile(db:D1Database,speciesId:number):Promise<Fields|null>{
  const row=await db.prepare('SELECT profile FROM dex_species WHERE species=?')
    .bind(speciesId).first<{profile:string|null}>();
  if(!row||!row.profile)return null;
  try{
    const parsed=JSON.parse(row.profile);
    return isPlainObject(parsed)?parsed:null;
  }catch{return null;}
}

function evolutionLinks(profile:Fields):EvolutionLink[]{
  const evolution=profile.evolution;
  const parsed=parseSpeciesEvolution({
    evolution_json:typeof evolution==='string'||evolution===undefined?evolution as string|null:evolution as Fields,
  });
  return parsed?.from??[];
}

async function linkSpeciesIds(db:D1Database,links:readonly EvolutionLink[]):Promise<number[]>{
  const ids:number[]=[];
  for(const link of links){
    if(typeof link.speciesId==='number'&&Number.isSafeInteger(link.speciesId)&&link.speciesId>0){
      ids.push(link.speciesId);
      continue;
    }
    if(typeof link.name==='string'&&link.name.trim()){
      const row=await db.prepare(`SELECT species FROM dex_species
        WHERE profile->>'$.name'=? COLLATE NOCASE OR profile->>'$.catalogName'=? COLLATE NOCASE LIMIT 1`)
        .bind(link.name,link.name).first<{species:number}>();
      if(row)ids.push(row.species);
    }
  }
  return ids;
}

/**
 * Learnset source for B.5. `dex_species.profile.learnset` wins when present
 * (master-edited species, PHP learnset_json shape); imported packages carry
 * the same data only as species_moves entries ([catalogue moveId, rank index],
 * species-moves.php), so fall back to it with parseLearnset dedup semantics.
 */
async function speciesLearnset(db:D1Database,speciesId:number,profile:Fields|null):Promise<Record<string,{name:string;rank:number|null}>>{
  const raw=profile?profile.learnset:undefined;
  if(raw!==undefined&&raw!==null)return parseLearnset(raw,true);
  const row=await db.prepare('SELECT entries FROM species_moves WHERE species=?')
    .bind(speciesId).first<{entries:string|null}>();
  if(!row||!row.entries)return {};
  let entries:unknown=null;
  try{entries=JSON.parse(row.entries);}catch{return {};}
  if(!Array.isArray(entries))return {};
  const ids:number[]=[];
  for(const entry of entries){
    if(Array.isArray(entry)&&typeof entry[0]==='number'&&Number.isSafeInteger(entry[0]))ids.push(entry[0]);
  }
  const names=new Map<number,string>();
  for(let i=0;i<ids.length;i+=90){
    const chunk=ids.slice(i,i+90);
    const rows=await db.prepare(`SELECT id,record FROM battle_move_catalog WHERE id IN (${chunk.map(()=>'?').join(',')})`)
      .bind(...chunk).all<{id:number;record:string}>();
    for(const item of rows.results){
      try{
        const parsed=JSON.parse(item.record) as Fields;
        if(typeof parsed.name_it==='string'&&parsed.name_it)names.set(item.id,parsed.name_it);
      }catch{/* invalid catalogue record */}
    }
  }
  const result:Record<string,{name:string;rank:number|null}>={};
  for(const entry of entries){
    if(!Array.isArray(entry))continue;
    const name=names.get(entry[0]);
    if(!name)continue;
    const rank=typeof entry[1]==='number'&&Number.isSafeInteger(entry[1])?entry[1]:null;
    const key=statusSlug(name);
    if(!result[key]||(rank!==null&&(result[key].rank===null||rank<result[key].rank)))result[key]={name,rank};
  }
  return result;
}

/** Evolution stage for cost maths: profile.evolution first, then the imported
 * battle_species.stage column, then pokemon_templates.evolutionLine for D1 rows
 * exported before dex.php included evolution and before species-moves.php
 * derived stage from From/To links. */
export async function speciesStage(db:D1Database,speciesId:number,profile:Fields):Promise<number|null>{
  const stage=evolutionStage(profile);
  if(stage!==null)return stage;
  if(!Number.isSafeInteger(speciesId)||speciesId<=0)return null;
  const row=await db.prepare('SELECT stage FROM battle_species WHERE species=?')
    .bind(speciesId).first<{stage:number|null}>();
  const value=row===null?NaN:Number(row.stage);
  if(Number.isSafeInteger(value)&&value>=1&&value<=3)return value;
  if(Object.hasOwn(profile,'evolution'))return null;
  const fallback=await db.prepare(`SELECT t.template->>'$.evolutionLine' AS evolutionLine,
      COALESCE(s.name,t.template->>'$.name') AS name,
      COALESCE(s.form,t.template->>'$.formName') AS form,
      f.form_key AS formKey
    FROM pokemon_templates t
    LEFT JOIN species s ON s.id=t.species
    LEFT JOIN battle_form_keys f ON f.species=t.species
    WHERE t.species=?`)
    .bind(speciesId)
    .first<{evolutionLine:string|null;name:string|null;form:string|null;formKey:string|null}>();
  if(!fallback||typeof fallback.evolutionLine!=='string'||!fallback.evolutionLine.trim())return null;
  const derived=parseSpeciesEvolution({
    name:fallback.name,
    form_name:fallback.form,
    catalog_form_key:fallback.formKey,
    evolution_json:{description:fallback.evolutionLine},
  })?.stage;
  return typeof derived==='number'&&derived>=1&&derived<=3?derived:null;
}

/** Catalogue move by IT/EN name or slug (admin-catalog-router.ts lookup idiom). */
export async function catalogMove(db:D1Database,name:string):Promise<MoveCatalogEntry|null>{
  const row=await db.prepare(`SELECT id,record FROM battle_move_catalog
    WHERE record->>'$.name_en'=? COLLATE NOCASE OR record->>'$.name_it'=? COLLATE NOCASE OR record->>'$.slug'=? COLLATE NOCASE
    ORDER BY id LIMIT 1`)
    .bind(name,name,statusSlug(name)).first<{id:number;record:string}>();
  if(!row)return null;
  let record:Fields;
  try{record=JSON.parse(row.record) as Fields;}catch{return null;}
  if(typeof record.name_it!=='string'||!record.name_it)return null;
  return {
    id:row.id,
    name_it:record.name_it,
    name_en:typeof record.name_en==='string'?record.name_en:null,
    move_type:typeof record.move_type==='string'?record.move_type:null,
    category:typeof record.category==='string'?record.category:null,
    accuracy_formula:typeof record.accuracy_formula==='string'?record.accuracy_formula:null,
    damage_formula:typeof record.damage_formula==='string'?record.damage_formula:null,
    effect_description:typeof record.effect_description==='string'?record.effect_description:null,
  };
}

const OVER_RANK_COST:Readonly<Record<number,number>>={1:5,2:15,3:20};
const PRE_EVOLUTION_COST:Readonly<Record<number,number>>={2:5,3:10};

/**
 * Full B.5 algorithm. `knownMoves` are the learned card entries (assignment
 * ids + catalogue link + name). `moveLimit` is ins+3; when it is reached and
 * no attribute points are pending, the free rank-up slot is suppressed
 * (spec B.5 step 8, PHP 595-596/982-983).
 */
export async function pokemonMoveOptions(db:D1Database,opts:{
  speciesId:number;
  rank:number|null;
  pendingAttributes:number;
  freeMoveRank:number|null;
  knownMoves:readonly {id:number;moveId:number|null;name:string}[];
  moveLimit:number|null;
  bond:number|null;
}):Promise<MoveOption[]>{
  const own=await speciesProfile(db,opts.speciesId);
  if(!own)return[];
  const stage=await speciesStage(db,opts.speciesId,own);

  // Candidates: own learnset (ranked + unranked), then two levels of pre-evolutions.
  const candidates=new Map<string,Candidate>();
  for(const [slug,entry] of Object.entries(await speciesLearnset(db,opts.speciesId,own))){
    if(!candidates.has(slug))candidates.set(slug,{slug,name:entry.name,rank:entry.rank,pre:false});
  }
  const seen=new Set<number>([opts.speciesId]);
  let frontier=await linkSpeciesIds(db,evolutionLinks(own));
  for(let depth=0;depth<2&&frontier.length;depth++){
    const next:EvolutionLink[]=[];
    for(const id of frontier){
      if(seen.has(id))continue;
      seen.add(id);
      const profile=await speciesProfile(db,id);
      if(!profile)continue;
      for(const [slug,entry] of Object.entries(await speciesLearnset(db,id,profile))){
        if(!candidates.has(slug))candidates.set(slug,{slug,name:entry.name,rank:entry.rank,pre:true});
      }
      next.push(...evolutionLinks(profile));
    }
    frontier=await linkSpeciesIds(db,next);
  }

  // Known set by catalogue id and by slug of either name.
  const knownIds=new Set<number>();
  const knownSlugs=new Set<string>();
  for(const move of opts.knownMoves){
    if(move.moveId!==null)knownIds.add(move.moveId);
    knownSlugs.add(statusSlug(move.name));
  }

  // Panel gating parity (B.5 step 8).
  const freeMoveRank=opts.pendingAttributes===0&&opts.knownMoves.length>=(opts.moveLimit??0)
    ?null
    :opts.freeMoveRank;
  const rank=opts.rank;

  const options:MoveOption[]=[];
  for(const candidate of candidates.values()){
    if(knownIds.size&&knownSlugs.has(candidate.slug))continue;
    const move=await catalogMove(db,candidate.name);
    if(!move||knownIds.has(move.id))continue;
    if(knownSlugs.has(statusSlug(move.name_it))||(move.name_en&&knownSlugs.has(statusSlug(move.name_en))))continue;

    if(candidate.rank===null){
      options.push({id:move.id,name:move.name_it,rank:null,
        source:candidate.pre?'pre_evolution':'learnset',cost:null,
        reason:'Rango di apprendimento non documentato per questa forma.'});
      continue;
    }
    const distance=rank===null?null:candidate.rank-rank;
    const eligibleForRankUp=!candidate.pre&&distance!==null&&distance<=0&&freeMoveRank===rank;
    const attributesPending=eligibleForRankUp&&opts.pendingAttributes>0;
    const free=eligibleForRankUp&&!attributesPending;
    const source=candidate.pre?'pre_evolution':distance!==null&&distance>0?'over_rank':free?'rank_up':'learnset';

    let cost:number|null=null;
    if(source==='rank_up')cost=0;
    else if(source==='over_rank'&&distance!==null&&stage!==null){
      const unit=OVER_RANK_COST[stage];
      cost=unit===undefined?null:unit*distance;
    }else if(source==='pre_evolution'&&stage!==null)cost=PRE_EVOLUTION_COST[stage]??null;
    else if(source==='learnset'&&stage!==null&&distance!==null)cost=stage*(distance===0?2:1);

    let reason:string|null=null;
    if(attributesPending)reason='Distribuisci prima i punti attributo del nuovo rango.';
    else if(candidate.pre&&distance!==null&&distance>0)reason='Rango insufficiente per la mossa esclusiva.';
    else if(source==='over_rank'&&opts.bond!==null&&opts.bond<7)reason='Servono Felicità e Lealtà per un totale di almeno 7.';
    else if(cost===null)reason='Stadio evolutivo da verificare nel catalogo Pokérole.';

    options.push({
      id:move.id,
      name:move.name_it,
      rank:POKELAR_RANKS[candidate.rank]?.name??null,
      source,
      cost,
      reason,
    });
  }
  return options;
}

function evolutionStage(profile:Fields):number|null{
  const stage=parseSpeciesEvolution({
    name:typeof profile.name==='string'?profile.name:null,
    form_name:typeof profile.formName==='string'?profile.formName:null,
    evolution_json:typeof profile.evolution==='string'||profile.evolution===undefined
      ?profile.evolution as string|null
      :profile.evolution as Fields,
  })?.stage;
  return typeof stage==='number'&&stage>=1&&stage<=3?stage:null;
}

function asInt(value:unknown):number|null{
  return typeof value==='number'&&Number.isSafeInteger(value)?value:null;
}

export type TechnicalMoveItem={
  id:number;
  moveId:number;
  name:string;
  itemName:string;
  type:'MT'|'TR';
  cost:number;
};

/**
 * rules.settings.technicalMoves entries with a compatible registered device
 * (PHP pokelar_technical_moves progression.php:688-710). The PHP campaign-scoped
 * moves join uses the global battle_move_catalog; the cam_item_access check and
 * teach_allowed trigger filter have no D1 counterpart (spec D.5).
 */
export async function technicalMoveList(db:D1Database,opts:{
  campaign:string;
  trainerId:number|null;
  speciesId:number;
  settings:Fields;
}):Promise<TechnicalMoveItem[]>{
  const result:TechnicalMoveItem[]=[];
  if(opts.trainerId===null)return result;
  const entries=Array.isArray(opts.settings.technicalMoves)?opts.settings.technicalMoves as unknown[]:[];
  if(!entries.length)return result;
  let current;
  try{
    current=await bag(db,opts.campaign,String(opts.trainerId));
  }catch{
    return result; // no bag row: PHP join yields nothing (spec D.5).
  }
  const reservedRows=await db.prepare(`SELECT inventory,COALESCE(SUM(quantity),0) AS reserved
    FROM reservations WHERE campaign=? AND trainer=? GROUP BY inventory`)
    .bind(opts.campaign,String(opts.trainerId)).all<{inventory:number;reserved:number}>();
  const reserved=new Map(reservedRows.results.map((row)=>[row.inventory,row.reserved]));
  for(const raw of entries){
    const entry=isPlainObject(raw)?raw:{};
    const speciesId=asInt(entry.speciesId);
    const type=entry.type;
    if(speciesId!==opts.speciesId||(type!=='MT'&&type!=='TR'))continue;
    const itemId=asInt(entry.itemId);
    const moveId=asInt(entry.moveId);
    if(itemId===null||moveId===null)continue;
    const catalogRow=await db.prepare('SELECT record FROM battle_move_catalog WHERE id=?')
      .bind(moveId).first<{record:string}>();
    if(!catalogRow)continue;
    let record:Fields;
    try{record=JSON.parse(catalogRow.record) as Fields;}catch{continue;}
    if(typeof record.name_it!=='string'||!record.name_it)continue;
    for(const item of current.items){
      if(item.itemId!==itemId||item.quantity<=0)continue;
      if((reserved.get(item.dbId)??0)>0)continue;
      result.push({id:item.dbId,moveId,name:record.name_it,itemName:item.name,type,cost:5});
    }
  }
  return result;
}
