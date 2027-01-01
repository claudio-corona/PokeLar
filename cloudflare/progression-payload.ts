// GET payload assembly for /api/progression/{me,pokemon/:id,trainer/:id} (3.01).
// PHP contract: public/api/progression.php (pokelar_progression_payload, lines 522+);
// field-by-field mapping in cloudflare/PROGRESSION_SPEC.md sections B.1–B.4.
// Permissions, ownership and idempotency live in the router; this module only reads.
// Pure helpers come from progression-planner.ts / battle-progression-helpers.ts.

import {
  POKELAR_RANKS,
  TRAINER_ATTRIBUTE_LIMIT,
  alphaHpBonus,
  calculateDerivedStats,
  disobedienceLevelForRanks,
  healPokemonSkills,
  parseRelationshipValue,
  progressionRankIndex,
  promotionPreview,
} from './battle-progression-helpers.ts';
import {
  defaultProgressionState,
  computeProgressionLimits,
  type ProgressionState,
} from './progression-planner.ts';
import {itemAttributeKeys,socialKeys} from './item-progression.ts';
import {planPokemonSkillCleanup} from './battle-pokemon-skill-cleanup.ts';
import {parseSpeciesEvolution} from './battle-evolution-helpers.ts';
import {isMegaDeviceName,stripMegaPreviewCard} from './battle-mega-helpers.ts';
import {bag} from './inventory.ts';
import {pokemonMoveOptions,speciesStage,technicalMoveList} from './progression-moves.ts';
import {
  buildMegaPreviewCard,
  evolutionBattleBlock,
  megaCatalog,
  megaSheetSummary,
  megaSpeciesOptions,
  planMegaProfile,
} from './progression-evolutions.ts';
import {evolutionOptions,knownMovesFor} from './progression-evolution-options.ts';

// PHP progression.php:64–68 skill-key gating.
export const POKEMON_SKILL_BLOCK=new Set(['throw','weapon','crafts','lore','science','cooking','empathy','medicine']);
export const TRAINER_SKILL_BLOCK=new Set(['channel','charm','clash']);
// Trainer attributes never include spe (PHP pokelar_trainer_traits).
export const TRAINER_ATTRIBUTE_KEYS=itemAttributeKeys.filter((k)=>k!=='spe');

type Fields=Record<string,unknown>;

export function asObject(value:unknown):Fields{
  return value!==null&&typeof value==='object'&&!Array.isArray(value)?value as Fields:{};
}
export function asRecord(value:unknown):Record<string,number>{
  const result:Record<string,number>={};
  for(const [key,entry] of Object.entries(asObject(value))){
    if(typeof entry==='number'&&Number.isFinite(entry))result[key]=entry;
  }
  return result;
}
export function asInt(value:unknown):number|null{
  return typeof value==='number'&&Number.isSafeInteger(value)?value:null;
}
export function asString(value:unknown):string|null{
  return typeof value==='string'?value:null;
}
export function rankName(index:number|null):string|null{
  return index===null||index<0||index>=POKELAR_RANKS.length?null:POKELAR_RANKS[index].name;
}
/** PHP leggeva il rango dell'allenatore da trainers.rank_label (progression.php:525): la
 *  colonna trainers.rank è il campo unico — schermata stato, editor e pannello lo leggono —
 *  mentre profile.rank è solo specchio. Sul profilo importato senza colonna si ripiega
 *  sullo specchio, che la prima promozione riallinea alla colonna. */
export async function trainerRankIndex(db:D1Database,campaign:string,trainer:number,state:ProgressionState):Promise<number|null>{
  const row=await db.prepare('SELECT rank FROM trainers WHERE campaign=? AND id=?')
    .bind(campaign,trainer).first<{rank:string|null}>();
  const live=row?progressionRankIndex(row.rank):null;
  if(live!==null)return live;
  return asInt(state.rank);
}

export async function loadState(db:D1Database,campaign:string,kind:'trainer'|'pokemon',subject:number):Promise<ProgressionState>{
  const row=await db.prepare('SELECT profile FROM item_progression WHERE campaign=? AND kind=? AND subject=?')
    .bind(campaign,kind,subject).first<{profile:string}>();
  const raw=row?JSON.parse(row.profile) as unknown:{};
  return defaultProgressionState(raw);
}

export async function loadDefenseMode(db:D1Database,campaign:string):Promise<string>{
  const row=await db.prepare('SELECT settings FROM rules WHERE campaign=?').bind(campaign)
    .first<{settings:string}>();
  const mode=row?asObject(JSON.parse(row.settings)).defenseMode:undefined;
  return typeof mode==='string'&&mode!==''?mode:'tabletop';
}

export async function loadRoster(db:D1Database,campaign:string,trainer:number){
  const row=await db.prepare('SELECT state FROM roster WHERE campaign=? AND trainer=?')
    .bind(campaign,trainer).first<{state:string}>();
  return row?JSON.parse(row.state) as Fields:null;
}

export function rosterPokemon(state:Fields|null,speciesDbId:number):Fields|null{
  const list=Array.isArray(state?.pokemon)?state.pokemon as unknown[]:[];
  for(const entry of list){
    const values=asObject(asObject(entry).values);
    if(asInt(values.dbId)===speciesDbId)return values;
  }
  return null;
}

/** Mega devices available in the trainer bag (spec B.2), reservations applied by bag(). */
export async function megaDeviceOptions(db:D1Database,campaign:string,trainer:number){
  const options:{id:number;name:string}[]=[];
  let current;
  try{
    current=await bag(db,campaign,String(trainer));
  }catch{
    return options;
  }
  for(const item of current.items){
    if(isMegaDeviceName(item.name)&&item.availableQuantity>0)options.push({id:item.dbId,name:item.name});
  }
  return options;
}

export function derivedFor(state:ProgressionState,opts:{
  attributes:Record<string,number>;
  skills:Record<string,number>;
  rank:string|null;
  mode:string;
  baseHp:number|null;
  maxHp?:number|null;
  maxWill?:number|null;
}){
  const derived=calculateDerivedStats({
    attributes:opts.attributes,
    skills:opts.skills,
    rank:opts.rank,
    baseHp:opts.baseHp,
    mode:opts.mode,
  });
  // Roster-materialized vitals win over the pure projection (spec B.1 derived).
  if(asInt(opts.maxHp)!==null)derived.maxHp=opts.maxHp as number;
  if(asInt(opts.maxWill)!==null)derived.maxWill=opts.maxWill as number;
  return derived;
}

/**
 * Full GET payload for a trainer subject (spec B.1 + B.2). No `points`/`history`
 * keys: PHP never persisted trainer TP (D.2) — the panel gates Re-Training off
 * via `(data.points ?? 0)`, mirrored as-is.
 */
export async function trainerProgressionPayload(
  db:D1Database,campaign:string,trainer:number
):Promise<Record<string,unknown>>{
  const [state,mode,roster]=await Promise.all([
    loadState(db,campaign,'trainer',trainer),
    loadDefenseMode(db,campaign),
    loadRoster(db,campaign,trainer),
  ]);
  const sheetRow=await db.prepare('SELECT player_sheet FROM trainer_sheets WHERE campaign=? AND trainer=?')
    .bind(campaign,trainer).first<{player_sheet:string|null}>();
  const sheet=sheetRow?.player_sheet?asObject(JSON.parse(sheetRow.player_sheet)):{};
  const trainerStatus=asObject(sheet.trainerStatus);

  const rankIndex=await trainerRankIndex(db,campaign,trainer,state);
  const rank=rankName(rankIndex);
  const attributes=asRecord(state.attributes);
  const trainerAttributes:Record<string,number>={};
  for(const key of TRAINER_ATTRIBUTE_KEYS)if(key in attributes)trainerAttributes[key]=attributes[key];
  const skills:Record<string,number>={};
  for(const [key,value] of Object.entries(asRecord(trainerStatus.skills))){
    if(!TRAINER_SKILL_BLOCK.has(key))skills[key]=value;
  }
  const trainerStats=asObject(roster?.trainer);
  const derived=derivedFor(state,{
    attributes:trainerAttributes,
    skills,
    rank,
    mode,
    baseHp:null,
    maxHp:asInt(trainerStats.hpMax),
    maxWill:asInt(trainerStats.willMax),
  });
  if('physicalClash' in derived)derived.physicalClash=null; // PHP progression.php:532

  const megaDevices=await megaDeviceOptions(db,campaign,trainer);
  const rawDevice=asInt(state.megaDevice);
  const megaDevice=rawDevice!==null&&megaDevices.some((d)=>d.id===rawDevice)?rawDevice:null;

  return {
    rank:rankIndex===null?null:POKELAR_RANKS[rankIndex], // spec B.1: POKELAR_RANKS[index] o null.
    promotion:promotionPreview(rankIndex),
    pending:{...state.pending},
    allocated:{
      attributes:{...(state.allocated.attributes??{})},
      social:{...(state.allocated.social??{})},
      skills:{...(state.allocated.skills??{})},
    },
    baseBreakdown:asObject(state.baseBreakdown),
    limits:computeProgressionLimits({
      state,attributeKeys:TRAINER_ATTRIBUTE_KEYS,isPokemon:false,rank:rankIndex,
    }),
    values:{attributes:trainerAttributes,social:asRecord(state.social),skills},
    derived,
    skillList:Array.isArray(trainerStatus.skillList)?trainerStatus.skillList:undefined,
    megaDevices,
    megaDevice,
  };
}

/**
 * Full GET payload for a Pokémon subject (spec B.1 + B.3 + B.4).
 * Heavy catalog sections (move options B.5, evolution previews B.6, mega forms)
 * ship as empty placeholders in this first pass and are filled next iteration.
 */
export async function pokemonProgressionPayload(
  db:D1Database,campaign:string,pokemonId:number
):Promise<Record<string,unknown>>{
  const cardRow=await db.prepare('SELECT card FROM admin_pokemon WHERE campaign=? AND pokemon=?')
    .bind(campaign,pokemonId).first<{card:string}>();
  if(!cardRow)return null as never; // caller guards existence first
  const card=JSON.parse(cardRow.card) as Fields;

  const [state,mode,profileRow,speciesRow,ownerRow]=await Promise.all([
    loadState(db,campaign,'pokemon',pokemonId),
    loadDefenseMode(db,campaign),
    db.prepare('SELECT rank_index FROM profiles WHERE campaign=? AND pokemon=?')
      .bind(campaign,pokemonId).first<{rank_index:number|null}>(),
    db.prepare('SELECT profile FROM dex_species WHERE species=?')
      .bind(asInt(card.speciesId)??-1).first<{profile:string|null}>(),
    db.prepare('SELECT trainer FROM holders WHERE campaign=? AND pokemon=?')
      .bind(campaign,pokemonId).first<{trainer:number|null}>(),
  ]);
  const speciesProfile=speciesRow?.profile?asObject(JSON.parse(speciesRow.profile)):{};
  const owner=asInt(ownerRow?.trainer);
  const roster=owner===null?null:await loadRoster(db,campaign,owner);
  const liveValues=rosterPokemon(roster,pokemonId);

  const rankIndex=asInt(profileRow?.rank_index);
  const rank=rankName(rankIndex);
  const ownerState=owner===null?null:await loadState(db,campaign,'trainer',owner);
  const ownerRankIndex=owner===null||ownerState===null?null:await trainerRankIndex(db,campaign,owner,ownerState);
  const ownerRank=rankName(ownerRankIndex);

  const attributes=asRecord(card.stats);
  const rawSkills:Record<string,number>={};
  for(const [key,value] of Object.entries(asRecord(card.skills))){
    if(!POKEMON_SKILL_BLOCK.has(key))rawSkills[key]=value;
  }
  // Punto unico di lettura: i valori della scheda si riparano sulla dotazione
  // di rango prima di esporli al pannello e al calcolo dei derived.
  const skills=healPokemonSkills(rawSkills,rankIndex);
  const alpha=card.battleProfile!=null&&asObject(card.battleProfile).alpha===true;
  const baseHp=asInt(card.hpBase);
  const derived=derivedFor(state,{
    attributes,
    skills,
    rank,
    mode,
    baseHp:baseHp===null?null:baseHp+alphaHpBonus({alpha}),
  });
  if(alpha)derived.maxHp=derived.maxHp===null?null:derived.maxHp+2; // alpha bonus, PHP 505–511
  const limits=computeProgressionLimits({
    state,
    attributeKeys:itemAttributeKeys,
    isPokemon:true,
    rank:rankIndex,
    pokemonLimits:asObject(card.attrLimits),
    speciesLimits:asObject(speciesProfile.attrLimits),
  });

  // Runtime TP is roster truth; card.trainingPoints is the master snapshot (D.2 ruling).
  const liveTp=asInt(liveValues?.trainingPoints);
  const points=liveTp!==null?liveTp:(asInt(card.trainingPoints)??0);

  const knownMoves=knownMovesFor(card);

  // Skill cleanup on the projected state (spec B.3).
  const cleanup=planPokemonSkillCleanup(asObject(card.skills),state as unknown as Record<string,unknown>);
  const skillCleanupRequired=cleanup.warnings.length>0||Object.keys(cleanup.removed).length>0;

  const evolutionJson=speciesProfile.evolution;
  const speciesEvolution=parseSpeciesEvolution({
    name:typeof speciesProfile.name==='string'?speciesProfile.name:null,
    form_name:typeof speciesProfile.formName==='string'?speciesProfile.formName:null,
    evolution_json:typeof evolutionJson==='string'||evolutionJson===undefined?evolutionJson as string|null:asObject(evolutionJson),
  });
  const technicalMoves=await technicalMoveList(db,{
    campaign,
    trainerId:owner,
    speciesId:asInt(card.speciesId)??0,
    settings:await loadRulesSettings(db,campaign),
  });

  const historyRows=await db.prepare(`SELECT action,points_delta AS delta,points_after AS balance,
      created_at AS createdAt,details FROM pokemon_training_history
    WHERE campaign=? AND pokemon=? ORDER BY id DESC LIMIT 20`)
    .bind(campaign,pokemonId).all<{action:string;delta:number;balance:number;createdAt:string;details:string|null}>();
  const history=historyRows.results.map((row)=>{
    const details=row.details===null?null:asObject(JSON.parse(row.details));
    const willRecovery=details===null?null:details.willRecovery;
    return {
      action:row.action,
      delta:row.delta,
      balance:row.balance,
      createdAt:row.createdAt,
      wp:willRecovery!=null&&typeof willRecovery==='object'
        ?{spent:asInt(asObject(willRecovery).spent)??0,recovered:asInt(asObject(willRecovery).recovered)??0}
        :null,
    };
  });

  const dayRow=await db.prepare('SELECT CAST(hour/24 AS INTEGER) day FROM campaign_clock WHERE campaign=?')
    .bind(campaign).first<{day:number|null}>();

  const willCurrent=asInt(liveValues?.willCurrent)??asInt(card.willCurrent);
  const happy=parseRelationshipValue(card.happiness);
  const loyal=parseRelationshipValue(card.loyalty);

  // Mega sheet (spec B.2/B.3): catalog → options → GET previews. The evolution
  // candidates (B.6) stay empty until the next iteration.
  const megaLinks=await megaCatalog(db,speciesProfile);
  const megaOptions=rankIndex===null||rank===null?[]:await megaSpeciesOptions(db,{
    species:speciesProfile,state,rankIndex,rankLabel:rank,catalog:megaLinks,
  });
  const megaForms=megaOptions.map((option)=>{
    const rest:Fields={...option};
    delete rest._species;
    const saved=option.saved;
    let preview:Fields|null=null;
    let profileError:string|undefined;
    if(saved!==null&&rank!==null&&asString(saved.rank)===rank){
      const planned=planMegaProfile(option,saved);
      if(planned.ok)preview=buildMegaPreviewCard(card,option,planned,mode);
      else profileError=planned.error;
    }
    return profileError===undefined?{...rest,preview}:{...rest,preview,profileError};
  });
  const megaNormal=megaForms.length>0?stripMegaPreviewCard({
    name:asString(card.name)??'',
    species:asString(card.species)??asString(speciesProfile.name)??'',
    dexNumber:card.dexNumber??null,
    spriteUrl:asString(card.spriteUrl),
    types:asString(card.types)??'',
    stats:asRecord(card.stats),
    socialStats:asRecord(card.socialStats),
    skills,
    hpMax:derived.maxHp,
    willMax:derived.maxWill,
    abilities:Array.isArray(card.abilities)?card.abilities:[],
    moves:Array.isArray(card.moves)?card.moves:[],
  }):null;
  const megaSaveBlock=megaForms.length>0
    ?await evolutionBattleBlock(db,{campaign,owner,targetId:pokemonId,card})
    :null;
  const megaDevices=owner===null?[]:await megaDeviceOptions(db,campaign,owner);
  const ownerMegaDevice=asInt(ownerState===null?null:ownerState.megaDevice);
  const megaDevice=ownerMegaDevice!==null&&megaDevices.some((d)=>d.id===ownerMegaDevice)?ownerMegaDevice:null;
  const megaSummary=rankIndex===null||rank===null?null:await megaSheetSummary(db,{
    campaign,owner,pokemonId,state,options:megaOptions,devices:megaDevices,
  });

  return {
    rank:rankIndex===null?null:POKELAR_RANKS[rankIndex], // spec B.1: POKELAR_RANKS[index] o null.
    promotion:promotionPreview(rankIndex),
    pending:{...state.pending},
    allocated:{
      attributes:{...(state.allocated.attributes??{})},
      social:{...(state.allocated.social??{})},
      skills:{...(state.allocated.skills??{})},
    },
    baseBreakdown:asObject(state.baseBreakdown),
    limits,
    values:{attributes,social:asRecord(card.socialStats),skills},
    derived,
    skillCleanupRequired,
    points,
    freeMoveRank:asInt(state.freeMoveRank),
    ownerRank,
    canRankUp:rankIndex!==null&&ownerRankIndex!==null&&rankIndex<ownerRankIndex,
    knownMoves,
    happiness:happy,
    loyalty:loyal,
    disobedience:disobedienceLevelForRanks(rank,ownerRank),
    stage:asInt(card.speciesId)===null?speciesEvolution.stage:await speciesStage(db,asInt(card.speciesId) as number,speciesProfile),
    moves:await pokemonMoveOptions(db,{
      speciesId:asInt(card.speciesId)??0,
      rank:rankIndex,
      pendingAttributes:state.pending.attributes,
      freeMoveRank:asInt(state.freeMoveRank),
      knownMoves:knownMoves.map((move)=>({id:move.id,moveId:move.move_id,name:move.move_name})),
      moveLimit:derived.moveLimit,
      bond:happy===null||loyal===null?null:happy+loyal,
    }),
    evolutions:asInt(card.speciesId)===null?[]:await evolutionOptions(db,{
      campaign,
      pokemonId,
      speciesId:asInt(card.speciesId) as number,
      card,
      species:speciesProfile,
      state,
      owner,
      rank:rankIndex,
      points,
      mode,
    }),
    readyEvolution:state.readyEvolution,
    technicalMoves,
    megaForms,
    megaNormal,
    megaSaveBlock,
    megaSummary,
    megaDevices,
    megaDevice,
    megaTrainerId:owner,
    training:null,
    trainingRequest:null,
    trainingPreview:null,
    trainingWill:{pokemon:Math.max(0,willCurrent??0),trainer:0},
    activityDay:dayRow?.day??null,
    history,
  };
}

export async function loadRulesSettings(db:D1Database,campaign:string):Promise<Fields>{
  const row=await db.prepare('SELECT settings FROM rules WHERE campaign=?').bind(campaign)
    .first<{settings:string}>();
  return row?asObject(JSON.parse(row.settings)):{};
}