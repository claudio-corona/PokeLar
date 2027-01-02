// POST /api/progression/* action runner (ROADMAP 3.01).
//
// PHP contract: public/api/progression.php:806-1156 (pokelar_progression_service).
// Pipeline order, permission gates and user-facing Italian texts follow the PHP
// verbatim. Storage/layout decisions are documented in PROGRESSION_SPEC.md, section D:
//   D.1  trainer TP is never persisted; trainer spends validate against 0 points
//        (PHP parity, progression.php:892) — retrain on a trainer always answers
//        "Training Points insufficienti.";
//   D.2  pokemon TP lives in roster values.trainingPoints, mirrored to the card;
//   D.3  train_* answers a hard 409 (the secondary-activity cutover is complete
//        in this build; the as_training_cutover table does not exist in D1);
//   D.4  learning_source is not stored in D1;
//   D.5  technicalMoveList omits entries lacking catalog/inventory parity.
//
// Concurrency: the whole mutation runs as a single D1 batch. Statement 0 re-reads
// every guarded row inside its own WHERE clause (full-row CAS); later statements
// hang off the nonce written by statement 0, so a lost race produces zero writes
// and a CONTEXT_STALE answer (a retry re-reads and self-heals).

import {fail,hash} from './auth.ts';
import {alphaHpBonus,parseRelationshipValue,POKELAR_RANKS,promotionPreview} from './battle-progression-helpers.ts';
import {planPokemonSkillCleanup} from './battle-pokemon-skill-cleanup.ts';
import {bag,snapshot} from './inventory.ts';
import {effectiveTrainerSkills,itemAttributeKeys} from './item-progression.ts';
import {pokemonSkillKeys,trainerSkillKeys} from './training-catalog.ts';
import {
  POKEMON_SKILL_BLOCK,
  TRAINER_ATTRIBUTE_KEYS,
  TRAINER_SKILL_BLOCK,
  asInt,
  asObject,
  asRecord,
  derivedFor,
  loadDefenseMode,
  loadRulesSettings,
  loadState,
  megaDeviceOptions,
  rankName,
  rosterPokemon,
  trainerRankIndex,
} from './progression-payload.ts';
import {
  computeProgressionLimits,
  defaultProgressionState,
  planApplyDistribution,
  planTeachMove,
  promoteProgressionState,
  type KnownMoveEntry,
  type MoveCatalogEntry,
  type ProgressionState,
} from './progression-planner.ts';
import {pokemonMoveOptions,speciesProfile,technicalMoveList} from './progression-moves.ts';
import {evolutionItems,evolutionOptions} from './progression-evolution-options.ts';
import {
  buildMegaPreviewCard,
  evolutionBattleBlock,
  megaCatalog,
  megaSpeciesOptions,
  planMegaProfile,
  type MegaOption,
} from './progression-evolutions.ts';
import {dexFields,playerFields,project} from './pokemon-editor.ts';

type Fields=Record<string,unknown>;
type Bucket='attributes'|'social'|'skills';
const BUCKETS:readonly Bucket[]=['attributes','social','skills'];

const CAM_DENY='Accesso o contesto campagna non disponibile.';
const REQUEST_ID=/^[a-zA-Z0-9_-]{12,64}$/;
const TRAINING_ACTIONS=new Set(['train_request','train_start','train_clear','train_fail','train_configure','train_roll']);
// progression.php:860 — the campaign allowlist, order included.
const ALLOWED_ACTIONS=['trainer_promote','rank_up','limits','document_traits','allocate','retrain','finish_rank_up','award','bonds','learn','tutor','train_request','train_start','train_clear','train_fail','train_configure','train_roll','technical','equip_mega_device','configure_mega','preview_mega','prepare_evolution','cancel_evolution','evolve'];
const MASTER_ACTIONS=new Set(['trainer_promote','limits','document_traits','award','bonds','train_start','train_clear','train_fail','train_configure','evolve','tutor']);
const TRAINER_ACTIONS=new Set(['trainer_promote','limits','allocate','document_traits','equip_mega_device']);
const POKEMON_REJECT=new Set(['trainer_promote','limits','equip_mega_device']);
const CLEANUP_ACTIONS=new Set(['document_traits','allocate','retrain']);
// Card skills outside the two catalogues are legacy/junk and get wiped on write (D.4).
const SKILL_UNION=new Set<string>([...pokemonSkillKeys,...trainerSkillKeys]);

function isPlainObject(value:unknown):value is Fields{
  return value!==null&&typeof value==='object'&&!Array.isArray(value);
}

/** PHP receipt stamp comparison: {actor,hash} of the original request body. */
function sameStamp(stored:unknown,stamp:{actor:string;hash:string}):boolean{
  const entry=isPlainObject(stored)?stored:null;
  return entry!==null&&entry.actor===stamp.actor&&entry.hash===stamp.hash;
}

async function loadProfileRaw(db:D1Database,campaign:string,kind:'trainer'|'pokemon',subject:number):Promise<{profile:string|null;state:ProgressionState}>{
  const row=await db.prepare('SELECT profile FROM item_progression WHERE campaign=? AND kind=? AND subject=?')
    .bind(campaign,kind,subject).first<{profile:string|null}>();
  let raw:unknown={};
  if(row&&row.profile!==null){try{raw=JSON.parse(row.profile);}catch{raw={};}}
  return {profile:row?.profile??null,state:defaultProgressionState(raw)};
}

async function loadCatalogMove(db:D1Database,moveId:number):Promise<MoveCatalogEntry|null>{
  const row=await db.prepare('SELECT record FROM battle_move_catalog WHERE id=?')
    .bind(moveId).first<{record:string}>();
  if(!row)return null;
  try{
    const parsed=asObject(JSON.parse(row.record));
    const id=asInt(parsed.id);
    if(id===null||typeof parsed.name_it!=='string')return null;
    return {
      id,
      name_it:parsed.name_it,
      name_en:typeof parsed.name_en==='string'?parsed.name_en:null,
      move_type:typeof parsed.move_type==='string'?parsed.move_type:null,
      category:typeof parsed.category==='string'?parsed.category:null,
      accuracy_formula:typeof parsed.accuracy_formula==='string'?parsed.accuracy_formula:null,
      damage_formula:typeof parsed.damage_formula==='string'?parsed.damage_formula:null,
      effect_description:typeof parsed.effect_description==='string'?parsed.effect_description:null,
    };
  }catch{return null;}
}

/** Campi catalogo di una mossa appresa: stessa forma che scrive l'editor Master. */
function teachMoveFields(move:MoveCatalogEntry):Fields{
  return {name:move.name_it,type:move.move_type,category:move.category,
    accuracyFormula:move.accuracy_formula,accuracyDice:null,
    damageFormula:move.damage_formula,damageDice:null,effects:move.effect_description};
}

/**
 * PHP teach_move persistence (progression.php:652-687): the forgotten row flips
 * isLearned (and isPrepared when present); an unlearned row with the same moveId
 * is reactivated, otherwise a fresh row is appended. learning_source is not
 * stored in D1 (D.4). La card è l'unica fonte delle mosse: le righe nuove sono
 * arricchite dal catalogo (come assignments() dell'editor Master) e le righe
 * legacy scritte senza campi catalogo vengono completate alla riattivazione.
 */
function persistTeachMove(movesRaw:unknown,forgetMoveRowId:number|null,move:MoveCatalogEntry):unknown[]{
  const moves=Array.isArray(movesRaw)?[...(movesRaw as unknown[])]:[];
  const objects=moves.map((entry)=>({...asObject(entry)}));
  if(forgetMoveRowId!==null){
    for(const entry of objects){
      if(asInt(entry.id)===forgetMoveRowId){
        entry.isLearned=false;
        if('isPrepared' in entry)entry.isPrepared=false;
      }
    }
  }
  const reactivatable=objects.find((entry)=>asInt(entry.moveId)===move.id&&entry.isLearned!==true);
  if(reactivatable){
    reactivatable.isLearned=true;
    const fill=teachMoveFields(move);
    for(const key of Object.keys(fill))if(reactivatable[key]==null)reactivatable[key]=fill[key];
    return objects;
  }
  let maxId=0;
  for(const entry of objects)maxId=Math.max(maxId,asInt(entry.id)??0);
  objects.push({id:maxId+1,moveId:move.id,...teachMoveFields(move),isLearned:true,isPrepared:true});
  return objects;
}

function findRosterEntry(state:Fields,pokemonId:number):{index:number;entry:Fields}|null{
  const list=Array.isArray(state.pokemon)?state.pokemon as unknown[]:[];
  for(let index=0;index<list.length;index++){
    const entry=asObject(list[index]);
    if(asInt(asObject(entry.values).dbId)===pokemonId)return {index,entry};
  }
  return null;
}

/**
 * PHP inventory_consume (inventory.php:472-492): one unit of a reserved-free,
 * dose-less device. The pre-checks run immediately; the actual write rides the
 * main batch (guarded by token CAS + the card nonce) so a failed progression
 * never consumes the device.
 */
async function planDeviceConsumption(db:D1Database,campaign:string,trainer:number|null,dbId:number):Promise<{trainer:string;token:string;newItems:string;newToken:string}>{
  if(trainer===null)fail(409,'TECHNICAL_DEVICE_REQUIRED','Serve una MT o TR compatibile e registrata per la specie.');
  const current=await bag(db,campaign,String(trainer));
  const item=current.items.find((candidate)=>candidate.dbId===dbId);
  if(!item)fail(409,'TECHNICAL_DEVICE_UNAVAILABLE','Strumento riservato o dosi da verificare.');
  const reserved=await db.prepare('SELECT COALESCE(SUM(quantity),0) AS reserved FROM reservations WHERE campaign=? AND trainer=? AND inventory=?')
    .bind(campaign,String(trainer),dbId).first<{reserved:number}>();
  if(item.maxUses!==null||item.quantity<=(reserved?.reserved??0))
    fail(409,'TECHNICAL_DEVICE_UNAVAILABLE','Strumento riservato o dosi da verificare.');
  if(item.quantity<=0)fail(409,'TECHNICAL_DEVICE_UNAVAILABLE','Strumento non disponibile.');
  if(item.usedCount>0||(Array.isArray(item.units)&&item.units.length>0))
    fail(409,'TECHNICAL_DEVICE_USED','Fai verificare gli utilizzi dello strumento dal Master.');
  const updated=current.items.map((candidate)=>candidate.dbId===dbId
    ?{...candidate,quantity:candidate.quantity-1,availableQuantity:Math.max(0,candidate.availableQuantity-1)}
    :candidate);
  const snap=await snapshot({...current,items:updated});
  return {trainer:String(trainer),token:current.token,newItems:snap.items,newToken:snap.token};
}

/**
 * PHP pokelar_inventory_consume (progression.php:472-492) for evolution
 * tools: one unit of a reserved-free, dose-less item, same guard order as
 * planDeviceConsumption. The write rides the main batch (token CAS + card
 * nonce); when the stock hits zero the equippedTo links are dropped, and the
 * held card fields are cleared by the evolve action itself (PHP :442-445,
 * :487-489 — cross-card stale links are re-validated at battle time).
 */
async function planEvolutionItemConsumption(db:D1Database,campaign:string,trainer:number|null,dbId:number,pokemonId:number,held:boolean):Promise<{trainer:string;token:string;newItems:string;newToken:string}>{
  if(trainer===null)fail(409,'EVOLUTION_ITEM_UNAVAILABLE','Strumento non disponibile.');
  const current=await bag(db,campaign,String(trainer));
  const item=current.items.find((candidate)=>candidate.dbId===dbId);
  if(!item)fail(409,'EVOLUTION_ITEM_UNAVAILABLE','Strumento non disponibile.');
  const reserved=await db.prepare('SELECT COALESCE(SUM(quantity),0) AS reserved FROM reservations WHERE campaign=? AND trainer=? AND inventory=?')
    .bind(campaign,String(trainer),dbId).first<{reserved:number}>();
  if(item.maxUses!==null||item.quantity<=(reserved?.reserved??0))
    fail(409,'EVOLUTION_ITEM_RESERVED','Strumento riservato o dosi da verificare.');
  if(item.quantity<=0)fail(409,'EVOLUTION_ITEM_UNAVAILABLE','Strumento non disponibile.');
  if(item.usedCount>0||(Array.isArray(item.units)&&item.units.length>0))
    fail(409,'EVOLUTION_ITEM_USED','Fai verificare gli utilizzi dello strumento dal Master.');
  const quantity=item.quantity-1;
  const updated=current.items.map((candidate)=>candidate.dbId===dbId
    ?{...candidate,quantity,
      availableQuantity:Math.max(0,candidate.availableQuantity-(item.quantity-quantity)),
      equippedTo:quantity===0?[]:candidate.equippedTo.filter((entry)=>!(held&&entry.pokemonId===pokemonId))}
    :candidate);
  const snap=await snapshot({...current,items:updated});
  return {trainer:String(trainer),token:current.token,newItems:snap.items,newToken:snap.token};
}

/** PHP pokelar_mega_options (pokemon_mega.php:36-105) lookup shared by
 *  preview_mega and configure_mega: the verified mega form of this species at
 *  the current rank, or null when no association exists. */
async function findMegaOption(db:D1Database,state:ProgressionState,rankIndex:number|null,card:Fields|null,speciesId:number|null):Promise<MegaOption|null>{
  if(speciesId===null||rankIndex===null)return null;
  const rankLabel=rankName(rankIndex);
  if(rankLabel===null)return null;
  const speciesRow=await db.prepare('SELECT profile FROM dex_species WHERE species=?')
    .bind(asInt(card?.speciesId)??-1).first<{profile:string|null}>();
  const speciesProfile=speciesRow?.profile?asObject(JSON.parse(speciesRow.profile)):{};
  const catalog=await megaCatalog(db,speciesProfile);
  const options=await megaSpeciesOptions(db,{
    species:speciesProfile,state,rankIndex,rankLabel,catalog,
  });
  return options.find((option)=>option.id===speciesId)??null;
}

export type ProgressionResult={delta:number}|{alreadySaved:true}|{preview:Fields|null};

export async function runProgressionAction(db:D1Database,args:{
  campaign:string;
  actor:string;
  isMaster:boolean;
  subject:'pokemon'|'trainer';
  targetId:number;
  owner:number|null;
  body:unknown;
}):Promise<ProgressionResult>{
  const campaign=args.campaign;
  const body:Fields=isPlainObject(args.body)?args.body:{};
  const isPokemon=args.subject==='pokemon';
  const targetId=args.targetId;
  const action=body.action;

  // (1) Secondary-activity training cutover (progression.php:857). Hard 409 in
  // this build (D.3): the as_training_cutover table does not exist in D1.
  if(typeof action==='string'&&TRAINING_ACTIONS.has(action))
    fail(409,'TRAINING_CUTOVER','Usa Allenamento nelle Attività Secondarie.');

  // (2) Load the subject row (progression.php:853-856).
  let card:Fields|null=null;
  let cardRawText='';
  let profileOld:string|null=null;
  let state:ProgressionState;
  let rankIndex:number|null=null;
  let rankOld:number|null=null;
  let teamRankOld:number|null=null;
  let values:{attributes:Record<string,number>;social:Record<string,number>;skills:Record<string,number>};
  let trainerSkillsSeed:Record<string,number>={};
  let rosterRow:{revision:number;state:string}|null=null;
  let rosterState:Fields|null=null;
  let sheetRaw:string|null=null;
  // Basi delle proiezioni scheda (team/wild/DEX): la coda le riallinea alla card.
  let sheetProfileRaw:string|null=null;
  let wildProfileRaw:string|null=null;
  let dexProfileRaw:string|null=null;
  if(isPokemon){
    const cardRow=await db.prepare('SELECT card FROM admin_pokemon WHERE campaign=? AND pokemon=?')
      .bind(campaign,targetId).first<{card:string}>();
    if(!cardRow)fail(404,'POKEMON_NOT_AVAILABLE','Pokémon non disponibile.');
    cardRawText=cardRow.card;
    card=JSON.parse(cardRawText) as Fields;
    const profile=await loadProfileRaw(db,campaign,'pokemon',targetId);
    profileOld=profile.profile;
    state=profile.state;
    const rankRow=await db.prepare('SELECT rank_index,profile FROM profiles WHERE campaign=? AND pokemon=?')
      .bind(campaign,targetId).first<{rank_index:number|null;profile:string|null}>();
    rankIndex=asInt(rankRow?.rank_index);
    rankOld=rankIndex;
    sheetProfileRaw=rankRow?.profile??null;
    const owner=args.owner;
    if(owner!==null){
      rosterRow=await db.prepare('SELECT revision,state FROM roster WHERE campaign=? AND trainer=?')
        .bind(campaign,owner).first<{revision:number;state:string}>();
      if(rosterRow){try{rosterState=JSON.parse(rosterRow.state) as Fields;}catch{rosterState=null;}}
    }else{
      const wild=await db.prepare('SELECT profile FROM wild_profiles WHERE campaign=? AND pokemon=?')
        .bind(campaign,targetId).first<{profile:string|null}>();
      wildProfileRaw=wild?.profile??null;
    }
    const dex=await db.prepare('SELECT profile FROM dex_members WHERE campaign=? AND pokemon=?')
      .bind(campaign,targetId).first<{profile:string|null}>();
    dexProfileRaw=dex?.profile??null;
    const skills:Record<string,number>={};
    for(const [key,value] of Object.entries(asRecord(card.skills))){
      if(!POKEMON_SKILL_BLOCK.has(key))skills[key]=value;
    }
    values={attributes:asRecord(card.stats),social:asRecord(card.socialStats),skills};
  }else{
    const profile=await loadProfileRaw(db,campaign,'trainer',targetId);
    profileOld=profile.profile;
    state=profile.state;
    rankIndex=await trainerRankIndex(db,campaign,targetId,state);
    if(state.rank===null&&rankIndex!==null)state.rank=rankIndex; // heal an imported profile on the next write.
    rankOld=rankIndex;
    // Specchio letto dalla squadra (disobbedienza) e dai cancelli di allenamento:
    // va riallineato a trainers.rank al rank-up, come già fa l'editor Master.
    const teamRank=await db.prepare('SELECT rank_index FROM team_settings WHERE campaign=? AND trainer=?')
      .bind(campaign,targetId).first<{rank_index:number}>();
    teamRankOld=teamRank?.rank_index??null;
    const sheet=await db.prepare('SELECT player_sheet FROM trainer_sheets WHERE campaign=? AND trainer=?')
      .bind(campaign,targetId).first<{player_sheet:string|null}>();
    sheetRaw=sheet?.player_sheet??null;
    const sheetSkills:Record<string,number>={};
    if(sheetRaw!==null){
      try{
        const status=asObject(asObject(JSON.parse(sheetRaw)).trainerStatus);
        for(const [key,value] of Object.entries(asRecord(status.skills))){
          if(typeof value==='number'&&Number.isFinite(value))sheetSkills[key]=value;
        }
      }catch{}
    }
    const trainerAttributes:Record<string,number>={};
    for(const [key,value] of Object.entries(asRecord(state.attributes))){
      if(TRAINER_ATTRIBUTE_KEYS.includes(key))trainerAttributes[key]=value;
    }
    // Il profilo è la fonte autorevole delle skill; la scheda fa solo da seed.
    trainerSkillsSeed=effectiveTrainerSkills(state.skills,sheetSkills);
    const trainerSkills:Record<string,number>={};
    for(const [key,value] of Object.entries(trainerSkillsSeed)){
      if(!TRAINER_SKILL_BLOCK.has(key))trainerSkills[key]=value;
    }
    values={attributes:trainerAttributes,social:asRecord(state.social),skills:trainerSkills};
  }

  // (3) Skill-cleanup assert (progression.php:859) — single message on warnings
  // or removed entries; nothing is modified here.
  if(isPokemon&&typeof action==='string'&&CLEANUP_ACTIONS.has(action)){
    const cleanup=planPokemonSkillCleanup(asObject(card?.skills),state);
    if(cleanup.warnings.length>0||Object.keys(cleanup.removed).length>0)
      fail(409,'SKILL_CLEANUP_REQUIRED','Competenze storiche da riconciliare (MC02). Nessun punto è stato modificato.');
  }

  // (4) Campaign allowlist (progression.php:860-861).
  if(typeof action!=='string'||!ALLOWED_ACTIONS.includes(action))fail(503,'CAM_ROUTE_NOT_READY',CAM_DENY);

  // (5) Evolution battle block, pokemon only (progression.php:862;
  // pokemon_evolution.php:220-234). Shared with the GET payload (spec B.3).
  if(isPokemon){
    const block=await evolutionBattleBlock(db,{campaign,owner:args.owner,targetId,card:card??null});
    if(block!==null)fail(409,'EVOLUTION_BATTLE_BLOCK',block);
  }

  // (6) preview_mega (progression.php:864-869): read-only preview, before the
  // master gate and the receipt (no requestId, no write). PHP rebuilds the card
  // through the full admin fetch pipeline; here the preview is the pure
  // projection of the validated profile (buildMegaPreviewCard, documented
  // deviation — no roster materialization).
  if(action==='preview_mega'){
    const speciesId=isPokemon?asInt(body.speciesId):null;
    if(speciesId===null)fail(409,'MEGA_PREVIEW_INVALID','Seleziona una forma Mega.');
    const option=await findMegaOption(db,state,rankIndex,card,speciesId);
    if(!option)fail(409,'MEGA_FORM_INVALID','Forma Mega priva di associazione verificata.');
    const profile=planMegaProfile(option,body);
    if(!profile.ok)fail(409,'MEGA_PROFILE_INVALID',profile.error);
    const mode=await loadDefenseMode(db,campaign);
    return {preview:buildMegaPreviewCard(card??{},option,profile,mode)};
  }

  // (7) Master gate + route gates (progression.php:871-874).
  if(MASTER_ACTIONS.has(action)&&!args.isMaster)fail(403,'MASTER_ONLY','Operazione riservata al Master.');
  if(!isPokemon&&!TRAINER_ACTIONS.has(action))fail(409,'TRAINER_ACTION_NOT_ALLOWED','Operazione allenatore non valida.');
  if(isPokemon&&POKEMON_REJECT.has(action))fail(409,'POKEMON_ACTION_NOT_ALLOWED','Operazione Pokémon non valida.');

  // (8) requestId + receipt stamp (progression.php:875-877).
  const requestId=body.requestId;
  if(typeof requestId!=='string'||!REQUEST_ID.test(requestId))fail(409,'PROGRESSION_REQUEST_ID','Richiesta priva di identificativo.');
  const stamp={actor:String(args.actor),hash:await hash(JSON.stringify(body))};

  // (9) Receipt replay (progression.php:878-889).
  if(isPokemon){
    const receipt=await db.prepare('SELECT details FROM pokemon_training_history WHERE campaign=? AND pokemon=? AND request_id=?')
      .bind(campaign,targetId,requestId).first<{details:string|null}>();
    if(receipt){
      let stored:unknown=null;
      if(receipt.details!==null){try{stored=asObject(JSON.parse(receipt.details)).camRequest;}catch{stored=null;}}
      if(!sameStamp(stored,stamp))fail(409,'RECEIPT_NOT_AVAILABLE',CAM_DENY);
      return {alreadySaved:true};
    }
  }else{
    const previous=Array.isArray(state.requests)?state.requests as unknown[]:[];
    if(previous.some((entry)=>entry===requestId)){
      const stored=asObject(state.camRequestActors)[requestId];
      if(!sameStamp(stored,stamp))fail(409,'RECEIPT_NOT_AVAILABLE',CAM_DENY);
      return {alreadySaved:true};
    }
  }

  // (10) TP budget + spend closure (progression.php:890-896). Trainer points are
  // always 0 (D.1): trainer retrain always fails the spend check, PHP parity.
  let points=0;
  if(isPokemon){
    const liveTp=asInt(rosterPokemon(rosterState,targetId)?.trainingPoints);
    points=liveTp!==null?liveTp:(asInt(card?.trainingPoints)??0);
  }
  let delta=0;
  const detail:Fields={};
  const spend=(amount:number|null):void=>{
    if(amount===null)return; // free move: PHP subtracts null, which is 0.
    if(amount<0||amount>points)fail(409,'TP_INSUFFICIENT','Training Points insufficienti.');
    delta=-amount;
  };

  // (11) Mutable outputs of the action switch.
  let next:ProgressionState={...state};
  let rankChanged=false;
  let nextRank:string|null=rankName(rankIndex);
  let cardPatch:Fields|null=null;
  let sheetPatch:string|null=null;
  let deviceWrite:{trainer:string;token:string;newItems:string;newToken:string}|null=null;
  const knownMoves:KnownMoveEntry[]=isPokemon
    ?(Array.isArray(card?.moves)?card?.moves as unknown[]:[])
      .map((entry)=>asObject(entry))
      .filter((entry)=>entry.isLearned===true)
      .map((entry)=>({
        id:asInt(entry.id)??asInt(entry.moveId)??0,
        move_id:asInt(entry.moveId)??asInt(entry.id)??0,
        move_name:typeof entry.name==='string'?entry.name:'',
        learning_source:'', // D.4: not stored in D1.
      }))
    :[];

  // (12) Action switch (progression.php:898-1134).
  switch(action){
    case 'trainer_promote':
    case 'rank_up':{
      const promotion=promotionPreview(rankIndex);
      if(!promotion||body.fromRank!==rankName(rankIndex))
        fail(409,'PROMOTION_STALE','Il rango è cambiato o non ha un avanzamento disponibile.');
      if(isPokemon){
        const ownerState=args.owner===null?null:await loadState(db,campaign,'trainer',args.owner);
        const ownerRankIndex=args.owner===null||ownerState===null?null:await trainerRankIndex(db,campaign,args.owner,ownerState);
        if(!(rankIndex!==null&&ownerRankIndex!==null&&rankIndex<ownerRankIndex))
          fail(409,'POKEMON_RANK_BLOCKED','Il Pokémon non può superare il rango dell\u2019allenatore.');
        spend(promotion.next.rankCost);
        const promoted=promoteProgressionState(state,rankIndex!);
        promoted.freeMoveRank=rankIndex!+1;
        next=promoted;
      }else{
        const promoted=promoteProgressionState(state,rankIndex!);
        promoted.rank=rankIndex!+1; // trainer rank truth lives in the profile.
        next=promoted;
        // Lo specchio della scheda (Grado nella schermata stato) segue la promotion.
        if(sheetRaw!==null){
          try{
            const sheet=asObject(JSON.parse(sheetRaw));
            const status=asObject(sheet.trainerStatus);
            sheetPatch=JSON.stringify({...sheet,trainerStatus:{...status,rank:rankName(rankIndex!+1)}});
          }catch{}
        }
      }
      nextRank=rankName(rankIndex!+1);
      rankChanged=true;
      break;
    }
    case 'limits':{
      const limitsRaw=body.limits??[];
      if(!Array.isArray(limitsRaw)&&!isPlainObject(limitsRaw))fail(409,'LIMITS_INVALID','Attributi non validi.');
      const limits:Fields=isPlainObject(limitsRaw)?limitsRaw:{};
      const allowed=new Set(Object.keys(values.attributes));
      if(Object.keys(limits).some((key)=>!allowed.has(key)))fail(409,'LIMITS_INVALID','Attributi non validi.');
      const checked:Record<string,number>={};
      for(const [key,value] of Object.entries(limits)){
        if(typeof value!=='number'||!Number.isInteger(value)||value<1||value>99)
          fail(409,'LIMITS_INVALID','Indica limiti verificati sulla scheda.');
        checked[key]=value;
      }
      next.limits=checked;
      break;
    }
    case 'document_traits':{
      if(rankIndex===null)fail(409,'RANK_UNKNOWN','Rango non riconosciuto.');
      const reviewRaw=body.sources??[];
      if(!Array.isArray(reviewRaw)&&!isPlainObject(reviewRaw))fail(409,'DOC_SOURCES_INVALID','Origine dei punti non valida.');
      const review:Fields=isPlainObject(reviewRaw)?reviewRaw:{};
      if(Object.keys(review).some((key)=>!(BUCKETS as readonly string[]).includes(key)))
        fail(409,'DOC_SOURCES_INVALID','Origine dei punti non valida.');
      const tracked:Record<string,Record<string,number>>={attributes:{},social:{},skills:{}};
      const classified:Record<string,Record<string,{age:number;master:number}>>={attributes:{},social:{},skills:{}};
      for(const bucket of BUCKETS){
        const entriesRaw=review[bucket];
        if(Array.isArray(entriesRaw)&&entriesRaw.length>0)fail(409,'DOC_FIELD_INVALID','Campo della scheda non valido.');
        const entries=isPlainObject(entriesRaw)?entriesRaw:{};
        if(Object.keys(entries).some((key)=>!(key in values[bucket])))
          fail(409,'DOC_FIELD_INVALID','Campo della scheda non valido.');
        for(const [key,entryRaw] of Object.entries(entries)){
          if(!Array.isArray(entryRaw)&&!isPlainObject(entryRaw))fail(409,'DOC_ORIGIN_INVALID','Origine non valida.');
          const origin=isPlainObject(entryRaw)?entryRaw:{};
          if(Object.keys(origin).some((originKey)=>originKey!=='rank'&&originKey!=='age'&&originKey!=='master'))
            fail(409,'DOC_ORIGIN_INVALID','Origine non valida.');
          let sum=0;
          for(const value of Object.values(origin)){
            if(typeof value!=='number'||!Number.isInteger(value)||value<0)
              fail(409,'DOC_POINTS_INVALID','I punti devono essere interi.');
            sum+=value as number;
          }
          if(sum>(values[bucket][key]??0))fail(409,'DOC_EXCEEDS_VALUE','La ripartizione supera il valore registrato.');
          tracked[bucket][key]=typeof origin.rank==='number'?(origin.rank as number):0;
          classified[bucket][key]={
            age:typeof origin.age==='number'?(origin.age as number):0,
            master:typeof origin.master==='number'?(origin.master as number):0,
          };
        }
        let trackedSum=0;
        for(const value of Object.values(tracked[bucket]))trackedSum+=value;
        if(trackedSum+(state.pending[bucket]??0)>POKELAR_RANKS[rankIndex][bucket])
          fail(409,'DOC_EXCEEDS_RANK','La ripartizione supera la dotazione di rango.');
      }
      next.allocated=tracked;
      next.baseBreakdown=classified;
      break;
    }
    case 'allocate':
    case 'retrain':{
      if(rankIndex===null)fail(409,'RANK_UNKNOWN','Il rango della scheda non è riconosciuto.');
      if(action==='retrain'){
        let allocatedSum=0;
        for(const bucket of BUCKETS){
          for(const value of Object.values(state.allocated[bucket]??{}))allocatedSum+=value;
        }
        if(allocatedSum===0)fail(409,'NO_RETRAIN_POINTS','Nessun punto di rango tracciato da ridistribuire.');
        spend(POKELAR_RANKS[rankIndex].retrainCost);
      }
      if(!isPlainObject(body.allocation))fail(409,'ALLOCATION_INVALID','Distribuzione non valida.');
      let speciesLimits:Readonly<Record<string,unknown>>|null=null;
      if(isPokemon){
        const speciesRow=await db.prepare('SELECT profile FROM dex_species WHERE species=?')
          .bind(asInt(card?.speciesId)??-1).first<{profile:string|null}>();
        if(speciesRow?.profile!=null)speciesLimits=asObject(JSON.parse(speciesRow.profile));
      }
      const limits=computeProgressionLimits({
        state,
        attributeKeys:isPokemon?itemAttributeKeys:TRAINER_ATTRIBUTE_KEYS,
        isPokemon,
        rank:rankIndex,
        pokemonLimits:isPokemon?asObject(card?.attrLimits):undefined,
        speciesLimits,
      });
      const plan=planApplyDistribution({
        state,
        traits:{attributes:{...values.attributes},social:{...values.social},skills:{...values.skills}},
        limits,
        rank:rankIndex,
        allocation:body.allocation,
        retrain:action==='retrain',
        isPokemon,
      });
      if(!plan.ok)fail(409,'PROGRESSION_DISTRIBUTION',plan.error);
      // La distribuzione consuma i punti tracciati: pending/allocated del planner
      // viaggiano nel profilo (altrimenti i punti restano assegnabili all'infinito).
      next.pending=plan.state.pending;
      next.allocated=plan.state.allocated;
      if(isPokemon){
        const ins=plan.traits.attributes.ins;
        if(typeof ins==='number'&&knownMoves.length>ins+3)
          fail(409,'INS_MOVE_CONFLICT','La nuova Intuizione ridurrebbe il limite sotto le mosse conosciute.');
      }
      if(isPokemon){
        const junk:Record<string,number>={};
        for(const [key,value] of Object.entries(asRecord(card?.skills))){
          if(!SKILL_UNION.has(key))junk[key]=value;
        }
        cardPatch={
          stats:{...asRecord(card?.stats),...plan.traits.attributes},
          socialStats:{...asRecord(card?.socialStats),...plan.traits.social},
          skills:{...junk,...plan.traits.skills},
        };
      }else{
        next.attributes=plan.traits.attributes;
        next.social=plan.traits.social;
        next.skills={...trainerSkillsSeed,...plan.traits.skills};
        if(sheetRaw!==null){
          try{
            const sheet=asObject(JSON.parse(sheetRaw));
            const status=asObject(sheet.trainerStatus);
            const skills={...asRecord(status.skills),...plan.traits.skills};
            // La schermata legge i valori da skillList[].value (con la map come ripiego):
            // la distribuzione deve sincronizzare entrambe le rappresentazioni.
            const skillList=Array.isArray(status.skillList)?status.skillList.map((entry)=>{
              const sk=asObject(entry);
              const key=typeof sk.key==='string'?sk.key:'';
              return key in skills?{...sk,value:skills[key]}:sk;
            }):status.skillList;
            sheetPatch=JSON.stringify({
              ...sheet,
              trainerStatus:{...status,skills,skillList},
            });
          }catch{}
        }
      }
      break;
    }
    case 'finish_rank_up':{
      next.freeMoveRank=null;
      break;
    }
    case 'award':{
      const amount=body.points;
      if(typeof amount!=='number'||!Number.isInteger(amount)||amount===0
        ||points+amount<0||points+amount>4294967295)
        fail(409,'AWARD_INVALID','Variazione TP non valida.');
      delta=amount;
      detail.reason=(typeof body.reason==='string'?body.reason:'').trim().slice(0,200);
      break;
    }
    case 'bonds':{
      const happiness=parseRelationshipValue(body.happiness);
      const loyalty=parseRelationshipValue(body.loyalty);
      if(happiness===null||loyalty===null)
        fail(409,'BONDS_INVALID','Felicità e Lealtà devono essere comprese tra 0 e 5.');
      cardPatch={happiness,loyalty};
      break;
    }
    case 'learn':
    case 'technical':
    case 'tutor':{
      const moveId=asInt(body.moveId);
      if(moveId===null||moveId<1)fail(409,'MOVE_NOT_AVAILABLE','Scegli una mossa del catalogo.');
      const move=await loadCatalogMove(db,moveId);
      if(move===null)fail(409,'MOVE_NOT_AVAILABLE','Mossa non disponibile.');
      // PHP $payload['derived']['moveLimit'] — the original projection (progression.php:1001).
      const alpha=card?.battleProfile!=null&&asObject(card?.battleProfile).alpha===true;
      const hpBase=asInt(card?.hpBase);
      const derivedMoveLimit=derivedFor(state,{
        attributes:values.attributes,
        skills:values.skills,
        rank:rankName(rankIndex),
        mode:await loadDefenseMode(db,campaign),
        baseHp:hpBase===null?null:hpBase+alphaHpBonus({alpha}),
      }).moveLimit;
      let source='';
      if(action==='learn'){
        const happy=parseRelationshipValue(card?.happiness);
        const loyal=parseRelationshipValue(card?.loyalty);
        const bond=happy===null||loyal===null?null:happy+loyal;
        const learnState=state.pending.attributes>0||knownMoves.length>=(derivedMoveLimit??0)
          ?state
          :{...state,freeMoveRank:null}; // PHP :982-983.
        const options=await pokemonMoveOptions(db,{
          speciesId:asInt(card?.speciesId)??0,
          rank:rankIndex,
          pendingAttributes:state.pending.attributes,
          freeMoveRank:asInt(learnState.freeMoveRank),
          knownMoves:knownMoves.map((entry)=>({id:entry.id,moveId:entry.move_id,name:entry.move_name})),
          moveLimit:derivedMoveLimit,
          bond,
        });
        const option=options.find((candidate)=>candidate.id===moveId);
        if(!option||option.reason!==null)
          fail(409,'MOVE_NOT_LEARNABLE',option?.reason??'Mossa non apprendibile dalla specie.');
        spend(option.cost);
        source=option.source;
        const forgetId=body.forgetMoveId;
        if(source==='rank_up'&&forgetId!==undefined&&forgetId!==null&&forgetId!==0&&forgetId!=='')
          fail(409,'FREE_MOVE_CONFLICT','L\u2019apprendimento gratuito usa solo i posti liberi.');
        if(body.expectedCost!==undefined&&body.expectedCost!==option.cost)
          fail(409,'MOVE_COST_CHANGED','Il costo è cambiato. Riapri la scheda.');
      }else if(action==='technical'){
        const technicalMoves=await technicalMoveList(db,{
          campaign,
          trainerId:args.owner,
          speciesId:asInt(card?.speciesId)??0,
          settings:await loadRulesSettings(db,campaign),
        });
        const inventoryId=asInt(body.inventoryId);
        const item=technicalMoves.find((candidate)=>candidate.id===inventoryId&&candidate.moveId===moveId);
        if(!item)fail(409,'TECHNICAL_DEVICE_REQUIRED','Serve una MT o TR compatibile e registrata per la specie.');
        spend(5);
        source=item.type;
        if(item.type==='TR')deviceWrite=await planDeviceConsumption(db,campaign,args.owner,item.id);
      }else{
        source='tutor';
      }
      const teach=planTeachMove({
        known:knownMoves,
        move,
        source,
        forgetId:body.forgetMoveId,
        limit:derivedMoveLimit,
      });
      if(!teach.ok)fail(409,'MOVE_TEACH_FAILED',teach.error);
      cardPatch={moves:persistTeachMove(card?.moves,teach.forgetMoveRowId,move)};
      detail.moveId=moveId;
      detail.source=source;
      break;
    }
    case 'equip_mega_device':{
      // Trainer-only (the pokemon route gate rejects it), so targetId is the trainer.
      const inventoryId=body.inventoryId;
      if(inventoryId===undefined||inventoryId===null){
        delete next.megaDevice;
      }else{
        const id=asInt(inventoryId);
        const options=await megaDeviceOptions(db,campaign,targetId);
        if(id===null||!options.some((option)=>option.id===id))
          fail(409,'MEGA_DEVICE_INVALID','Scegli un dispositivo compatibile presente nell\u2019inventario dell\u2019Allenatore.');
        next.megaDevice=id;
      }
      break;
    }
    case 'configure_mega':{
      // PHP pokemon_mega.php:172-181: verify the association, validate the
      // profile, store {allocation,abilityId,moveIds,rank} under megaProfiles.
      // The battle block already ran at step (5). Delta stays 0; the detail
      // rides the receipt history.
      const option=await findMegaOption(db,state,rankIndex,card,asInt(body.speciesId));
      if(!option)fail(409,'MEGA_FORM_INVALID','Forma Mega priva di associazione verificata.');
      const profile=planMegaProfile(option,body);
      if(!profile.ok)fail(409,'MEGA_PROFILE_INVALID',profile.error);
      const profiles:Fields={...asObject(next.megaProfiles)};
      profiles[String(option.id)]={allocation:profile.allocation,abilityId:profile.abilityId,moveIds:profile.moveIds,rank:profile.rank};
      next.megaProfiles=profiles;
      detail.speciesId=option.id;
      break;
    }
    case 'prepare_evolution':
    case 'cancel_evolution':
    case 'evolve':{
      // PHP pokemon_evolution.php:393-454 (pokelar_evolution_action). The master
      // gate (evolve) and the battle block already ran at steps (5)/(7).
      const pending=state.evolutionRequest==null?null:asObject(state.evolutionRequest);
      const ready=state.readyEvolution==null?null:asInt(state.readyEvolution);
      if(action==='cancel_evolution'){
        // PHP :398-413 — drop the request; refund only the TP of the last
        // prepare_evolution receipt for this very branch.
        if(ready===null)fail(409,'EVOLUTION_REQUEST_MISSING','Nessuna richiesta di evoluzione in attesa.');
        let refund=0;
        if(pending===null){
          const previous=await db.prepare(`SELECT action,points_delta,details FROM pokemon_training_history
            WHERE campaign=? AND pokemon=? AND action IN ('prepare_evolution','evolve','cancel_evolution')
            ORDER BY id DESC LIMIT 1`)
            .bind(campaign,targetId)
            .first<{action:string;points_delta:number;details:string|null}>();
          if(previous!==null&&previous.action==='prepare_evolution'){
            let details:Fields={};
            if(previous.details!==null){
              try{details=asObject(JSON.parse(previous.details));}catch{details={};}
            }
            if(asInt(details.speciesId)===ready)refund=Math.max(0,-previous.points_delta);
          }
        }
        next.readyEvolution=null;
        next.evolutionRequest=null;
        delta=refund;
        detail.speciesId=ready;
        detail.branch=pending?.branch??null;
        detail.declined=args.isMaster;
        break;
      }
      const branch=body.branch;
      if(typeof branch!=='string'||!/^[a-f0-9]{64}$/.test(branch))
        fail(409,'EVOLUTION_BRANCH_INVALID','Seleziona un ramo evolutivo.');
      if(card===null)fail(404,'POKEMON_NOT_AVAILABLE','Pokémon non disponibile.'); // step (2) guard
      const speciesId=asInt(card.speciesId);
      const species=speciesId===null?{}:await speciesProfile(db,speciesId)??{};
      const candidates=await evolutionOptions(db,{
        campaign,
        pokemonId:targetId,
        speciesId:speciesId??0,
        card,
        species,
        state,
        owner:args.owner,
        rank:rankIndex,
        points,
        mode:await loadDefenseMode(db,campaign),
      });
      const candidate=candidates.find((entry)=>entry.branch===branch)??null;
      // PHP :416-421 — branch, preview token and cost checks.
      if(!candidate||candidate.reason)
        fail(409,'EVOLUTION_BRANCH_UNAVAILABLE',candidate?.reason??'Ramo evolutivo non disponibile.');
      const token=body.previewToken;
      if(typeof token!=='string'||token!==candidate.previewToken)
        fail(409,'EVOLUTION_STALE','La scheda è cambiata. Riapri l\u2019anteprima evolutiva.');
      const cost=candidate.costPaid?0:candidate.cost;
      if(cost===null||cost>points)
        fail(409,'EVOLUTION_COST_INVALID','Training Points insufficienti o costo non verificato.');
      if(action==='prepare_evolution'){
        // PHP :422-427 — park the branch request; no TP is spent.
        if(ready!==null)fail(409,'EVOLUTION_REQUEST_PENDING','Ritira la richiesta in attesa prima di selezionare un altro ramo.');
        next.readyEvolution=candidate.id;
        next.evolutionRequest={branch,sourceId:speciesId??0,targetId:candidate.id};
        detail.speciesId=candidate.id;
        detail.branch=branch;
        break;
      }
      // evolve (PHP :428-453): apply the projected record, swap the abilities,
      // consume the tool when required and clear the request.
      if(!candidate.ready)fail(409,'EVOLUTION_NOT_READY','Prima invia una richiesta per questo ramo.');
      if(candidate.requiresMaster&&body.conditionsConfirmed!==true)
        fail(409,'EVOLUTION_CONDITIONS_CONFIRM','Conferma le condizioni evolutive che richiedono una verifica del Master.');
      let itemId:number|null=null;
      let consumed=false;
      let heldCleared=false;
      if(candidate.items.length>0){
        itemId=asInt(body.inventoryId);
        const selected=candidate.items.find((entry)=>entry.id===itemId);
        if(itemId===null||!selected)
          fail(409,'EVOLUTION_ITEM_REQUIRED','Seleziona lo strumento evolutivo indicato.');
        const locked=await evolutionItems(db,{
          campaign,
          trainer:args.owner??0,
          pokemonId:targetId,
          card,
          name:candidate._itemName,
          mode:candidate.itemMode??'',
          consume:typeof candidate._consume==='boolean'?candidate._consume:null,
          selected:itemId,
        });
        // PHP :437-438 — the re-locked row must equal the previewed one.
        if(locked.length===0||JSON.stringify(locked[0])!==JSON.stringify(selected))
          fail(409,'EVOLUTION_ITEM_CHANGED','Strumento evolutivo cambiato o non più disponibile.');
        consumed=locked[0].consume;
        if(consumed){
          const held=candidate.itemMode==='held';
          deviceWrite=await planEvolutionItemConsumption(db,campaign,args.owner,itemId,targetId,held);
          heldCleared=held;
        }
      }
      // PHP pokelar_apply_evolution (:378-391): the projected record replaces
      // the card projection; retained abilities keep their rows, the new ones
      // are appended (removed ones drop out).
      cardPatch={...asObject(candidate._record),abilities:[...candidate._abilities.retained,...candidate._abilities.added]};
      if(heldCleared)Object.assign(cardPatch,{heldInventoryId:null,heldItemId:null,heldItemName:null});
      next.readyEvolution=null;
      next.evolutionRequest=null;
      delta=-cost;
      detail.speciesId=candidate.id;
      detail.previousSpeciesId=speciesId??0;
      detail.branch=branch;
      detail.inventoryId=candidate.items.length>0?itemId:null;
      detail.itemConsumed=consumed;
      detail.conditionsConfirmed=body.conditionsConfirmed===true;
      detail.changes=candidate.preview;
      break;
    }
    default:
      fail(409,'PROGRESSION_INVALID','Operazione di progressione non valida.');
  }

  // (13a) Pokémon tail (progression.php:1136-1155).
  if(isPokemon){
    if(points+delta<0||points+delta>4294967295)fail(409,'TP_RANGE','Saldo TP fuori intervallo.');
    const version=crypto.randomUUID();
    const newCard:Fields={...card,...(cardPatch??{}),progressionVersion:version};
    if(rankChanged)newCard.rank=nextRank;
    if(delta!==0)newCard.trainingPoints=points+delta;
    const profileText=JSON.stringify(next);
    // Roster mirror (D.2): runtime TP + progression projection when materialized.
    const rosterEntry=rosterState===null?null:findRosterEntry(rosterState,targetId);
    let rosterNewState:string|null=null;
    if(rosterEntry!==null&&rosterState!==null){
      const nextValues:Fields={...asObject(rosterEntry.entry.values)};
      let touched=false;
      if(delta!==0){nextValues.trainingPoints=points+delta;touched=true;}
      if('progression' in nextValues){nextValues.progression=next;touched=true;}
      if(touched){
        const list=[...(rosterState.pokemon as unknown[])];
        list[rosterEntry.index]={...rosterEntry.entry,values:nextValues};
        rosterNewState=JSON.stringify({...rosterState,pokemon:list});
      }
    }
    const statements:D1PreparedStatement[]=[];
    const checks:number[]=[];
    // s0: full-row CAS — every later statement hangs off the nonce below.
    const extraGuards:string[]=[];
    const extraBinds:unknown[]=[];
    extraGuards.push('(SELECT profile FROM item_progression WHERE campaign=? AND kind=\'pokemon\' AND subject=?) IS ?');
    extraBinds.push(campaign,targetId,profileOld);
    if(rankChanged){
      extraGuards.push('(SELECT rank_index FROM profiles WHERE campaign=? AND pokemon=?) IS ?');
      extraBinds.push(campaign,targetId,rankOld);
    }
    if(rosterNewState!==null&&rosterRow!==null){
      extraGuards.push('(SELECT revision FROM roster WHERE campaign=? AND trainer=?) IS ?');
      extraBinds.push(campaign,args.owner,rosterRow.revision);
    }
    if(deviceWrite!==null){
      extraGuards.push('(SELECT token FROM bags WHERE campaign=? AND trainer=?) IS ?');
      extraBinds.push(campaign,deviceWrite.trainer,deviceWrite.token);
    }
    // Le basi delle proiezioni scheda entrano nel CAS full-row di s0: una loro
    // modifica concorrente azzerà l'intero batch (nessuna scrittura parziale).
    if(sheetProfileRaw!==null){
      extraGuards.push('(SELECT profile FROM profiles WHERE campaign=? AND pokemon=?) IS ?');
      extraBinds.push(campaign,targetId,sheetProfileRaw);
    }
    if(wildProfileRaw!==null){
      extraGuards.push('(SELECT profile FROM wild_profiles WHERE campaign=? AND pokemon=?) IS ?');
      extraBinds.push(campaign,targetId,wildProfileRaw);
    }
    if(dexProfileRaw!==null){
      extraGuards.push('(SELECT profile FROM dex_members WHERE campaign=? AND pokemon=?) IS ?');
      extraBinds.push(campaign,targetId,dexProfileRaw);
    }
    statements.push(db.prepare(`UPDATE admin_pokemon SET card=?
      WHERE campaign=? AND pokemon=? AND card=?
      AND ${extraGuards.join(' AND ')}`)
      .bind(JSON.stringify(newCard),campaign,targetId,cardRawText,...extraBinds));
    checks.push(0);
    // s1: progression profile.
    if(profileOld!==null){
      statements.push(db.prepare(`UPDATE item_progression SET profile=?
        WHERE campaign=? AND kind='pokemon' AND subject=? AND profile=?
        AND EXISTS(SELECT 1 FROM admin_pokemon WHERE campaign=? AND pokemon=? AND card->>'$.progressionVersion'=?)`)
        .bind(profileText,campaign,targetId,profileOld,campaign,targetId,version));
    }else{
      statements.push(db.prepare(`INSERT INTO item_progression(campaign,kind,subject,profile)
        SELECT ?, 'pokemon', ?, ?
        WHERE EXISTS(SELECT 1 FROM admin_pokemon WHERE campaign=? AND pokemon=? AND card->>'$.progressionVersion'=?)
          AND NOT EXISTS(SELECT 1 FROM item_progression WHERE campaign=? AND kind='pokemon' AND subject=?)`)
        .bind(campaign,targetId,profileText,campaign,targetId,version,campaign,targetId));
    }
    // s2: rank truth.
    if(rankChanged){
      statements.push(db.prepare(`UPDATE profiles SET rank_index=?
        WHERE campaign=? AND pokemon=? AND rank_index=?
        AND EXISTS(SELECT 1 FROM admin_pokemon WHERE campaign=? AND pokemon=? AND card->>'$.progressionVersion'=?)`)
        .bind(rankIndex!+1,campaign,targetId,rankOld,campaign,targetId,version));
      checks.push(statements.length-1);
    }
    // s3: roster mirror.
    if(rosterNewState!==null&&rosterRow!==null){
      statements.push(db.prepare(`UPDATE roster SET revision=revision+1,state=?
        WHERE campaign=? AND trainer=? AND state=?
        AND EXISTS(SELECT 1 FROM admin_pokemon WHERE campaign=? AND pokemon=? AND card->>'$.progressionVersion'=?)`)
        .bind(rosterNewState,campaign,args.owner,rosterRow.state,campaign,targetId,version));
      checks.push(statements.length-1);
    }
    // s3b: proiezioni scheda (profiles, wild_profiles, dex_members). La card è la
    // fonte unica di mosse e statistiche: le schede lettrici (team, DEX giocatore,
    // selvatici) seguono la stessa mappa dell'editor Master e non divergono più
    // dopo un'azione di progressione. Guardia su valore vecchio + nonce.
    const projectionSource:Fields={...newCard,dbId:targetId};
    if(sheetProfileRaw!==null){
      statements.push(db.prepare(`UPDATE profiles SET profile=?
        WHERE campaign=? AND pokemon=? AND profile=?
        AND EXISTS(SELECT 1 FROM admin_pokemon WHERE campaign=? AND pokemon=? AND card->>'$.progressionVersion'=?)`)
        .bind(project(projectionSource,sheetProfileRaw,[...playerFields,'dbId']),campaign,targetId,sheetProfileRaw,campaign,targetId,version));
      checks.push(statements.length-1);
    }
    if(wildProfileRaw!==null){
      statements.push(db.prepare(`UPDATE wild_profiles SET profile=?
        WHERE campaign=? AND pokemon=? AND profile=?
        AND EXISTS(SELECT 1 FROM admin_pokemon WHERE campaign=? AND pokemon=? AND card->>'$.progressionVersion'=?)`)
        .bind(project(projectionSource,wildProfileRaw,[...playerFields,'dbId']),campaign,targetId,wildProfileRaw,campaign,targetId,version));
      checks.push(statements.length-1);
    }
    if(dexProfileRaw!==null){
      statements.push(db.prepare(`UPDATE dex_members SET profile=?
        WHERE campaign=? AND pokemon=? AND profile=?
        AND EXISTS(SELECT 1 FROM admin_pokemon WHERE campaign=? AND pokemon=? AND card->>'$.progressionVersion'=?)`)
        .bind(project(newCard,dexProfileRaw,dexFields),campaign,targetId,dexProfileRaw,campaign,targetId,version));
      checks.push(statements.length-1);
    }
    // s4: TR device consumption (token CAS + nonce).
    if(deviceWrite!==null){
      statements.push(db.prepare(`UPDATE bags SET items=?,token=?
        WHERE campaign=? AND trainer=? AND token=?
        AND EXISTS(SELECT 1 FROM admin_pokemon WHERE campaign=? AND pokemon=? AND card->>'$.progressionVersion'=?)`)
        .bind(deviceWrite.newItems,deviceWrite.newToken,campaign,deviceWrite.trainer,deviceWrite.token,campaign,targetId,version));
      checks.push(statements.length-1);
    }
    // s5: happiness baseline (bonds).
    if(cardPatch!==null&&typeof cardPatch.happiness==='number'){
      statements.push(db.prepare(`INSERT INTO pokemon_happiness_baseline(campaign,pokemon,score)
        SELECT ?,?,?
        WHERE EXISTS(SELECT 1 FROM admin_pokemon WHERE campaign=? AND pokemon=? AND card->>'$.progressionVersion'=?)
        ON CONFLICT(campaign,pokemon) DO UPDATE SET score=excluded.score`)
        .bind(campaign,targetId,cardPatch.happiness,campaign,targetId,version));
    }
    // s6: receipt history.
    const details=JSON.stringify({...detail,camRequest:stamp});
    statements.push(db.prepare(`INSERT INTO pokemon_training_history(campaign,pokemon,request_id,actor,action,points_delta,points_after,details)
      SELECT ?,?,?,?,?,?,?,?
      WHERE EXISTS(SELECT 1 FROM admin_pokemon WHERE campaign=? AND pokemon=? AND card->>'$.progressionVersion'=?)`)
      .bind(campaign,targetId,requestId,String(args.actor),action,delta,points+delta,details,campaign,targetId,version));
    // s7: audit trail.
    statements.push(db.prepare(`INSERT INTO audit(campaign,account,action)
      SELECT ?,?,?
      WHERE EXISTS(SELECT 1 FROM admin_pokemon WHERE campaign=? AND pokemon=? AND card->>'$.progressionVersion'=?)`)
      .bind(campaign,String(args.actor),`progression_${action}`,campaign,targetId,version));
    let result:D1Result[]=[];
    try{
      result=await db.batch(statements);
    }catch(error){
      // UNIQUE(campaign,pokemon,request_id): a concurrent identical request won.
      const receipt=await db.prepare('SELECT details FROM pokemon_training_history WHERE campaign=? AND pokemon=? AND request_id=?')
        .bind(campaign,targetId,requestId).first<{details:string|null}>();
      let stored:unknown=null;
      if(receipt&&receipt.details!==null){try{stored=asObject(JSON.parse(receipt.details)).camRequest;}catch{stored=null;}}
      if(!receipt||!sameStamp(stored,stamp))throw error;
      return {alreadySaved:true};
    }
    for(const index of checks){
      if(result[index].meta.changes!==1)fail(409,'CONTEXT_STALE','La scheda è cambiata. Aggiorna la scheda.');
    }
    return {delta};
  }

  // (13b) Trainer tail (progression.php:1145-1155): profile first, sheet/rank/audit
  // chained on the new profile text; TP is never persisted (D.1). The receipt list
  // (requests + camRequestActors, last 100) rides the profile.
  const requests=Array.isArray(state.requests)?[...(state.requests as unknown[])]:[];
  requests.push(requestId);
  next.requests=requests.slice(-100);
  const actors=isPlainObject(state.camRequestActors)?{...state.camRequestActors}:{};
  actors[requestId]=stamp;
  const prunedActors:Record<string,unknown>={};
  for(const id of requests){
    if(typeof id==='string'&&id in actors)prunedActors[id]=actors[id];
  }
  next.camRequestActors=prunedActors;
  const profileText=JSON.stringify(next);
  const statements:D1PreparedStatement[]=[];
  if(profileOld!==null){
    const guards=['profile=?'];
    const binds:unknown[]=[profileOld];
    if(sheetPatch!==null){
      guards.push('(SELECT player_sheet FROM trainer_sheets WHERE campaign=? AND trainer=?) IS ?');
      binds.push(campaign,targetId,sheetRaw);
    }
    statements.push(db.prepare(`UPDATE item_progression SET profile=?
      WHERE campaign=? AND kind='trainer' AND subject=? AND ${guards.join(' AND ')}`)
      .bind(profileText,campaign,targetId,...binds));
  }else{
    statements.push(db.prepare(`INSERT INTO item_progression(campaign,kind,subject,profile)
      SELECT ?, 'trainer', ?, ?
      WHERE NOT EXISTS(SELECT 1 FROM item_progression WHERE campaign=? AND kind='trainer' AND subject=?)`)
      .bind(campaign,targetId,profileText,campaign,targetId));
  }
  const checks=[0];
  if(sheetPatch!==null&&sheetRaw!==null){
    statements.push(db.prepare(`UPDATE trainer_sheets SET player_sheet=?
      WHERE campaign=? AND trainer=? AND player_sheet=?
      AND EXISTS(SELECT 1 FROM item_progression WHERE campaign=? AND kind='trainer' AND subject=? AND profile=?)`)
      .bind(sheetPatch,campaign,targetId,sheetRaw,campaign,targetId,profileText));
    checks.push(statements.length-1);
  }
  if(rankChanged){
    // La colonna è il campo unico del rango: il nome vecchio fa solo da guardia di
    // concorrenza; NULL (profilo importato senza rank_label) viene riallineato qui.
    statements.push(db.prepare(`UPDATE trainers SET rank=?
      WHERE campaign=? AND id=? AND (rank IS NULL OR rank=?)
      AND EXISTS(SELECT 1 FROM item_progression WHERE campaign=? AND kind='trainer' AND subject=? AND profile=?)`)
      .bind(nextRank,campaign,targetId,rankName(rankOld),campaign,targetId,profileText));
    checks.push(statements.length-1);
    // Lo specchio master (editor Master) segue la promotion, come trainer-archive.ts.
    statements.push(db.prepare(`UPDATE trainer_sheets SET master_sheet=json_set(master_sheet,'$.trainerStatus.rank',?)
      WHERE campaign=? AND trainer=?
      AND EXISTS(SELECT 1 FROM item_progression WHERE campaign=? AND kind='trainer' AND subject=? AND profile=?)`)
      .bind(nextRank,campaign,targetId,campaign,targetId,profileText));
    // Specchio team_settings: fonte della disobbedienza in squadra e dei cancelli di
    // allenamento. Se la riga non esiste si omette: l'editor Master la ricrea al salvo.
    if(teamRankOld!==null){
      statements.push(db.prepare(`UPDATE team_settings SET rank_index=?
        WHERE campaign=? AND trainer=? AND rank_index=?
        AND EXISTS(SELECT 1 FROM item_progression WHERE campaign=? AND kind='trainer' AND subject=? AND profile=?)`)
        .bind(rankIndex!+1,campaign,targetId,teamRankOld,campaign,targetId,profileText));
      checks.push(statements.length-1);
    }
  }
  statements.push(db.prepare(`INSERT INTO audit(campaign,account,action)
    SELECT ?,?,?
    WHERE EXISTS(SELECT 1 FROM item_progression WHERE campaign=? AND kind='trainer' AND subject=? AND profile=?)`)
    .bind(campaign,String(args.actor),`progression_${action}`,campaign,targetId,profileText));
  let result:D1Result[]=[];
  try{
    result=await db.batch(statements);
  }catch{
    fail(500,'PROGRESSION_WRITE_FAILED','Impossibile salvare la scheda. Riprova.');
  }
  for(const index of checks){
    if(result[index].meta.changes!==1)fail(409,'CONTEXT_STALE','La scheda è cambiata. Aggiorna la scheda.');
  }
  return {delta};
}