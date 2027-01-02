import {calculateDerivedStats,alphaHpBonus} from './battle-progression-helpers.ts';
import {mergeVisiblePokemonSkills,filterRemovedPokemonSkills} from './battle-pokemon-skill-cleanup.ts';
import {canonicalSkill,pokemonSkillGroups,skillValue} from '../src/data/pokeroleSkills.ts';
import {fail,membershipSQL,type Member} from './auth.ts';
import {dexNumberInt} from './battle-identity-helpers.ts';
import {rankIndex} from './battle-catalog-moves.ts';
import {typeKey,typeMatchups} from './battle-rules.ts';
import {itemAttributeKeys,socialKeys,type ItemProgression} from './item-progression.ts';
import {generateTraits,initialMoves,type RankBudget} from './pokemon-generation.ts';
import {speciesMoves} from './admin-pokemon.ts';
import {changeEquipment,snapshot} from './inventory.ts';
import {wildEntry} from './team.ts';
import {moveToSlot,type State} from './roster.ts';
import {planTeamScene,teamLockArgs,teamUnlockedSQL} from './team-scene.ts';

type Fields=Record<string,unknown>;
type Progress=ItemProgression&{vitals:Record<string,{hp:number;will:number;hpAttribute:string}>};
type Card=Fields&{
  name:string;rank:string;types:string;hpBase:number;hpMax:number;willMax:number;
  hpCurrent:number;willCurrent:number;isReserve:boolean;slotNumber:number;
  skills:Fields;attrLimits:Record<string,number>;baseStats:Fields;
  battleProfile:Fields&{typeOverrides?:Record<string,number|'immune'>};
};
function fields(value:unknown){
  if(!value||typeof value!=='object'||Array.isArray(value))fail(400,'INVALID_POKEMON_DATA');
  return value as Fields;
}
function text(value:unknown,max=50000){
  if(value==null)return '';
  if(typeof value!=='string'||value.length>max)fail(400,'INVALID_POKEMON_TEXT');
  return value.trim();
}
function points(value:unknown,max=100000){
  if(typeof value==='string'&&/^\d+$/.test(value))value=Number(value);
  if(typeof value!=='number'||!Number.isSafeInteger(value)||value<0||value>max)fail(400,'INVALID_POKEMON_VALUE');
  return value;
}
function patchSkills(previous:Fields,body:Fields){
  const before=fields(body.expectedSkills),next=fields(body.skills);
  const merge=mergeVisiblePokemonSkills(previous,before,next);
  if(!merge.ok)fail(merge.code,merge.code===409?'SKILLS_CHANGED':'INVALID_POKEMON_SKILL',merge.reason);
  const result={...previous};
  const visible=new Set(pokemonSkillGroups.flatMap(g=>g.keys));
  for(const [alias,value] of Object.entries(filterRemovedPokemonSkills(merge.merged))){
    if(Object.hasOwn(previous,alias)&&previous[alias]===value)continue;
    const key=canonicalSkill(alias);
    if(!key||!visible.has(key)||alias!==key)fail(400,'INVALID_POKEMON_SKILL');
    // Keep historical fields outside the editor. Only replace aliases of the skill actually edited.
    for(const old of Object.keys(result))if(canonicalSkill(old)===key)delete result[old];
    result[key]=points(value);
  }
  return result;
}
function patchEncounter(card:Card,raw:unknown){
  const input=fields(raw),profile={...card.battleProfile};
  if('state' in input){
    const state=text(input.state);
    if(!['libero','incontrato','in combattimento','fuggito','catturato','KO'].includes(state))fail(400,'INVALID_ENCOUNTER');
    profile.state=state;
  }
  if('location' in input)profile.location=text(input.location,150);
  if('behavior' in input)profile.behavior=text(input.behavior,1000);
  for(const key of ['alpha','capturable'])if(key in input){
    if(typeof input[key]!=='boolean')fail(400,'INVALID_ENCOUNTER');
    profile[key]=input[key];
  }
  if('typeOverrides' in input){
    const raw=input.typeOverrides;
    const overrides:Record<string,number|'immune'>={};
    for(const [key,value] of Object.entries(Array.isArray(raw)&&!raw.length?{}:fields(raw))){
      const type=typeKey(key);
      if(!type||!(value==='immune'||typeof value==='number'&&[-2,-1,0,1,2].includes(value)))fail(400,'INVALID_MATCHUP');
      overrides[type]=value;
    }
    profile.typeOverrides=overrides;
  }
  card.battleProfile=profile;
}

function updateTraits(card:Card,progress:Progress,body:Fields,mode:string){
  const rank=rankIndex(card.rank);
  if(rank===null)fail(400,'INVALID_POKEMON_RANK');
  const oldRank=progress.rank;
  const bonus=rank>=6?3:0;
  progress.rank=rank;
  const stats='stats' in body?fields(body.stats):{};
  const social='socialStats' in body?fields(body.socialStats):{};
  const limits='attrLimits' in body?fields(body.attrLimits):{};
  const attributes=progress.attributes;
  for(const key of itemAttributeKeys){
    if(key in stats)attributes[key]=points(stats[key]);
    if(typeof attributes[key]!=='number')fail(409,'POKEMON_ATTRIBUTES_INCOMPLETE');
    const field=key+'Max';
    if(field in limits)card.attrLimits[field]=points(limits[field]);
    if(field in limits||oldRank!==rank){
      const base=card.attrLimits[field]??card.attrLimits[key];
      if(base!=null)progress.limits[key]=base+(rank===7?2:0);
    }
  }
  for(const key of socialKeys)if(key in social)progress.social[key]=points(social[key]);
  const skills=card.skills??{};
  const hpBase=points(card.hpBase)+alphaHpBonus({alpha:card.battleProfile?.alpha===true});
  const computed=calculateDerivedStats({attributes,rank:card.rank,mode,baseHp:hpBase,skills:{
    alert:skillValue(skills,'alert'),evasion:skillValue(skills,'evasion'),clash:skillValue(skills,'clash')
  }});
  const will=computed.maxWill!;
  const base=hpBase+bonus;
  const preferInsight=card.attrLimits.ins!=null&&card.attrLimits.vit!=null?
    card.attrLimits.ins>card.attrLimits.vit:progress.vitals.separate_hp_limit?.hpAttribute==='ins';
  for(const key of ['tabletop','separate','separate_hp_limit']){
    const hpAttribute=key==='separate_hp_limit'&&preferInsight?'ins':'vit';
    progress.vitals[key]={hp:Math.max(1,base+attributes[hpAttribute]),will,hpAttribute};
  }
  const derived={...computed,maxHp:progress.vitals[mode].hp};
  card.derived=derived;
  card.stats=card.baseStats={...card.baseStats,...attributes,...('acc' in stats?{acc:points(stats.acc)}:{}),
    ...Object.fromEntries(socialKeys.map(k=>[k.slice(0,3),progress.social[k]])),
    def:derived.defense,spDef:derived.specialDefense,evasion:derived.evasion,clashP:derived.physicalClash,
    clashS:derived.specialClash,initiative:String(derived.initiative)};
  card.socialStats=card.baseSocialStats=progress.social;
  card.hpMax=derived.maxHp;
  card.willMax=will;
  return bonus;
}

// The sheet uses assignment IDs for battle commands. Catalogue IDs are a different namespace.
async function assignments(db:D1Database,kind:'moves'|'abilities',raw:unknown,previous:unknown){
  if(!Array.isArray(raw)||raw.length>1000)fail(400,'INVALID_POKEMON_ASSIGNMENTS');
  const moves=kind==='moves',key=moves?'moveId':'abilityId';
  const old:Fields[]=Array.isArray(previous)?previous:[];
  const rows=raw.map(fields);
  const ids=new Set(rows.flatMap(r=>r[key]==null?[]:[points(r[key],Number.MAX_SAFE_INTEGER)]));
  const table=moves?'battle_move_catalog':'battle_ability_catalog';
  const catalogue=new Map<number,Fields>();
  if(ids.size){
    const data=await db.prepare(`SELECT id,record FROM ${table} WHERE id IN (SELECT value FROM json_each(?))`)
      .bind(JSON.stringify([...ids])).all<{id:number;record:string}>();
    for(const row of data.results)catalogue.set(row.id,JSON.parse(row.record));
  }
  const used=new Set<number>(),links=new Set<number>();
  const result:Fields[]=[];
  for(const row of rows){
    const existing=row.id==null?undefined:old.find(o=>o.id===row.id);
    if(row.id!=null&&(!existing||existing[key]!==row[key]||used.has(Number(row.id))))fail(409,'ASSIGNMENT_CHANGED');
    const id=existing?Number(existing.id):crypto.getRandomValues(new Uint32Array(1))[0]+4294967296;
    if(used.has(id))fail(409,'ASSIGNMENT_CHANGED');
    used.add(id);
    const link=row[key]==null?null:Number(row[key]);
    const record=link==null?undefined:catalogue.get(link);
    if(link!==null){
      if(!record&&!existing||links.has(link)&&!existing)fail(400,'INVALID_CATALOGUE_LINK');
      links.add(link);
    }
    const name=text(row.name,255);
    if(!name)fail(400,'MISSING_ASSIGNMENT_NAME');
    const entry:Fields={...existing,id,[key]:link,name};
    for(const field of moves?['isLearned','isPrepared']:['isActive']){
      if(field in row&&typeof row[field]!=='boolean')fail(400,'INVALID_ASSIGNMENT_FLAG');
      entry[field]=row[field]??true;
    }
    if(moves){
      for(const field of ['type','category','accuracyFormula','damageFormula','effects'])
        entry[field]=text(row[field])||null;
      for(const field of ['accuracyDice','damageDice'])
        entry[field]=row[field]==null||row[field]===''?null:points(row[field]);
    }else{
      entry.description=text(row.description)||null;
      if(record)Object.assign(entry,{catalogName:record.name_it,slug:record.slug,nameEn:record.name_en,
        type:record.ability_type,trigger:record.trigger_text,mechanicalEffects:record.mechanical_effects,
        catalogDescription:record.description});
    }
    result.push(entry);
  }
  return result;
}

const strings=['name','nickname','gender','rank','level','nature','types','size','statusCondition','evolutionLine',
  'learnsetSummary','notes','masterNotes','spriteUrl'];
const editable=[...strings,'trainerId','speciesId','species','formName','dexNumber','pokeballItemId','moves','abilities','hpCurrent','willCurrent','happiness','loyalty','hungerPercent','slotNumber','isReserve',
  'stats','attrLimits','socialStats','skills','battleProfile'];
// Esportati per la coda di progressione (progression-actions.ts): le proiezioni
// delle schede seguono la stessa mappa e lo stesso proiettore dell'editor Master.
export const dexFields=['speciesId','species','formName','dexNumber','hpBase','willBase','trainingPoints','moves','abilities','name','nickname','gender','rank','level','nature','types','size','hpCurrent','hpMax','derived',
  'willCurrent','willMax','statusCondition','stats','attrLimits','socialStats','skills','evolutionLine','learnsetSummary','spriteUrl','notes'];
export const playerFields=['pokeballItemId','pokeballName','pokeballImageUrl',...dexFields.filter(k=>k!=='spriteUrl'),'baseStats','baseSocialStats','hpPercent','happiness','loyalty','hungerPercent',
  'slotNumber','isReserve','progressionVersion','typeMatchups'];
export function project(source:Record<string,unknown>,profile:string,keys:string[]){
  const result=JSON.parse(profile);
  for(const key of keys)if(Object.hasOwn(source,key))result[key]=source[key];
  if(result.skills)result.skills=filterRemovedPokemonSkills(result.skills);
  if(Object.hasOwn(result,'spriteUrl'))result.spriteUrl=source.spriteUrl;
  delete result.masterNotes;
  delete result.battleProfile;
  return JSON.stringify(result);
}

async function loadPokemon(db:D1Database,m:Member,pid:number){
  if(m.role!=='master')fail(403,'MASTER_REQUIRED');
  if(!Number.isSafeInteger(pid))fail(404,'POKEMON_NOT_AVAILABLE');
  const c=m.campaignId;
  const row=await db.prepare(`SELECT a.card,h.trainer,r.revision,r.state,
      coalesce(p.porygon,w.porygon,0) porygon,
      CASE WHEN h.trainer IS NULL THEN w.profile ELSE p.profile END profile,
      CASE WHEN h.trainer IS NULL THEN w.blocked ELSE h.blocked END blocked,
      g.profile progression,d.profile dex,coalesce(rule.settings->>'$.defenseMode','tabletop') mode,
      (SELECT count(*) FROM imports WHERE name IN ('adminPokemon','wildProfiles','trainingLocks')) ready
    FROM admin_pokemon a LEFT JOIN holders h USING(campaign,pokemon)
    LEFT JOIN roster r ON r.campaign=a.campaign AND r.trainer=h.trainer
    LEFT JOIN profiles p ON p.campaign=a.campaign AND p.pokemon=a.pokemon
    LEFT JOIN wild_profiles w ON w.campaign=a.campaign AND w.pokemon=a.pokemon
    LEFT JOIN dex_members d ON d.campaign=a.campaign AND d.pokemon=a.pokemon
    LEFT JOIN item_progression g ON g.campaign=a.campaign AND g.subject=a.pokemon AND g.kind='pokemon'
    LEFT JOIN rules rule ON rule.campaign=a.campaign
    WHERE a.campaign=? AND a.pokemon=?`).bind(c,pid)
    .first<{card:string;trainer:number|null;revision:number|null;state:string|null;profile:string|null;
      porygon:number;blocked:string|null;progression:string|null;dex:string|null;mode:string;ready:number}>();
  if(!row)fail(404,'POKEMON_NOT_AVAILABLE');
  if(row.ready!==3||!row.profile||!row.progression||!row.dex)fail(503,'ROSTER_IMPORT_REQUIRED');
  const owner=row.trainer,state:State|null=row.state?JSON.parse(row.state):null;
  const entry=state?.pokemon.find(p=>p.values.dbId===pid);
  const card:Card=JSON.parse(row.card);
  // Il card è uno specchio della proprietà: per un selvatico (nessun holder) i riferimenti
  // denormalizzati vengono allineati subito, così vista e salvataggio non riportano più un
  // allenatore inesistente (residui di eliminazioni parziali).
  const cardOwner=card.trainerId==null?null:Number(card.trainerId);
  if(owner===null){
    card.trainerId=null;
    card.trainerName=null;
    card.trnrCode=null;
  }
  // L'holder è l'unica fonte autorevole della proprietà: un holder il cui allenatore non ha più
  // la riga roster (residuo di schede eliminate prima della correzione) resta caricabile così il
  // Master può riassegnarlo; un disallineamento reale squadra/roster continua a fallire. Un
  // selvatico non viene mai bloccato dal suo card specchio.
  if(owner!==null&&row.revision!==null&&!entry)fail(409,'ROSTER_STALE');
  if(row.blocked||entry?.transferBlock||entry?.mega||card._battleMega)fail(409,'POKEMON_LOCKED','Scheda temporaneamente bloccata.');
  const progress=(entry?.values.progression??JSON.parse(row.progression)) as Progress;
  return {row:{...row,profile:row.profile,progression:row.progression,dex:row.dex},owner,state,entry,card,progress,cardOwner};
}

export async function editPokemon(db:D1Database,m:Member,account:string,pid:number,req:Request){
  if(m.role!=='master')fail(403,'MASTER_REQUIRED');
  if(!Number.isSafeInteger(pid))fail(404,'POKEMON_NOT_AVAILABLE');
  const body=fields(await req.json()),c=m.campaignId;
  if('dbId' in body&&body.dbId!==pid)fail(400,'INVALID_POKEMON_ID');
  const {row,owner,state,entry,card,progress,cardOwner}=await loadPokemon(db,m,pid);
  if(!body.progressionVersion||body.progressionVersion!==card.progressionVersion)
    fail(409,'PROGRESSION_CHANGED','La progressione è cambiata. Riapri la scheda prima di salvare.');
  const keys=Object.keys(body).filter(k=>!['dbId','progressionVersion','expectedSkills'].includes(k));
  if(!keys.length)return [];
  if(keys.some(k=>!editable.includes(k)))fail(501,'POKEMON_FIELD_NOT_MIGRATED','Modifica non ancora disponibile sul Worker.');
  let nextOwner=owner;
  if('trainerId' in body){
    if(body.trainerId===null||body.trainerId==='')nextOwner=null;
    else{
      nextOwner=points(body.trainerId,Number.MAX_SAFE_INTEGER);
      if(nextOwner<1)fail(400,'INVALID_TRAINER');
    }
  }
  const reassigned=nextOwner!==owner;
  const previousHp=card.hpCurrent;
  const previousName=card.name,previousAlpha=!!card.battleProfile?.alpha;
  const previousReserve=entry?.values.isReserve??Boolean(card.isReserve);
  const previousHeldInventoryId=((entry?.values as Fields|undefined)?.heldInventoryId as number|null|undefined)??(card.heldInventoryId as number|null|undefined)??null;
  if(entry){
    for(const key of ['hpCurrent','hpMax','willCurrent','willMax','slotNumber','isReserve','hungerPercent','happiness','notes','statusCondition'] as const)
      if(Object.hasOwn(entry.values,key))Object.assign(card,{[key]:entry.values[key]});
  }
  let dest:{name:string;trnrCode:string|null;revision:number;state:string;archived:number}|null=null;
  let destState:State|null=null;
  let bagToken:string|null=null;
  let bagSnapshot:{items:string;token:string}|null=null;
  let activeEntry=entry??null;
  if(reassigned){
    const openEnded=await db.prepare(`SELECT 1 FROM battle_encounters e,json_each(e.state_json,'$.participants') ep
      WHERE e.campaign=? AND e.status='ended' AND json_extract(e.state_json,'$.sceneEnded') IS 0
        AND (CAST(ep.value->>'$.pokemonId' AS INTEGER)=?
          OR (ep.value->>'$.kind'='pokemon' AND CAST(ep.value->>'$.sourceId' AS INTEGER)=?)
          OR CAST(ep.value->>'$.trainerId' AS INTEGER) IN (?,?)
          OR (ep.value->>'$.kind'='trainer' AND CAST(ep.value->>'$.sourceId' AS INTEGER) IN (?,?))) LIMIT 1`)
      .bind(c,pid,pid,owner??-1,nextOwner??-1,owner??-1,nextOwner??-1).first();
    if(openEnded)fail(409,'BATTLE_SCENE_OPEN','Chiudi la scena di combattimento prima di riassegnare il Pokémon.');
    if(nextOwner!==null){
      dest=await db.prepare(`SELECT t.name,t.trnrCode,r.revision,r.state,
          coalesce(CAST(ts.summary->>'$.is_archived' AS INTEGER),0) archived
        FROM trainers t JOIN roster r ON r.campaign=t.campaign AND r.trainer=t.id
        LEFT JOIN trainer_sheets ts ON ts.campaign=t.campaign AND ts.trainer=t.id
        WHERE t.campaign=? AND t.id=?`).bind(c,nextOwner)
        .first<{name:string;trnrCode:string|null;revision:number;state:string;archived:number}>();
      if(!dest)fail(404,'TRAINER_NOT_AVAILABLE','Allenatore non disponibile.');
      if(dest.archived)fail(409,'TRAINER_ARCHIVED','Allenatore archiviato.');
      destState=JSON.parse(dest.state) as State;
      if(destState.pokemon.some(p=>p.values.dbId===pid))fail(409,'ROSTER_STALE');
    }
    if(owner!==null&&state&&entry){
      const eq=await changeEquipment(db,c,String(owner),pid,null);
      bagToken=eq.layout.token;
      bagSnapshot=await snapshot(eq.layout);
      Object.assign(entry.values,eq.fields);
      Object.assign(card,{heldInventoryId:null,heldItemId:null,heldItemName:null});
      const index=state.pokemon.findIndex(p=>p.values.dbId===pid);
      if(index<0)fail(409,'ROSTER_STALE');
      state.pokemon.splice(index,1);
      state.trainer.porygonInsideIds=(state.trainer.porygonInsideIds??[]).filter(id=>id!=='db-pkmn-'+pid);
    }else if(nextOwner!==null){
      // Pokémon allo stato selvatico o residuo (holder senza roster): si costruisce una nuova
      // voce di squadra dal profilo corrente.
      activeEntry=wildEntry(row.profile,!!row.porygon);
      Object.assign(activeEntry.values,{heldInventoryId:null,heldItemId:null,heldItemName:null,heldEquipment:null});
    }
    card.trainerId=nextOwner;
    card.trainerName=dest?dest.name:null;
    card.trnrCode=dest?(dest.trnrCode??null):null;
  }
  const speciesChanged='speciesId' in body&&body.speciesId!==card.speciesId;
  if(speciesChanged){
    if(!Number.isSafeInteger(body.speciesId))fail(400,'SPECIES_REQUIRED');
    const template=await db.prepare(`SELECT template FROM pokemon_templates WHERE species=?
      AND EXISTS(SELECT 1 FROM imports WHERE name='pokemonCreation')`).bind(body.speciesId).first<string>('template');
    if(!template)fail(404,'SPECIES_NOT_AVAILABLE');
    const model=JSON.parse(template);
    // Changing species never reallocates the individual's training, skills or moves.
    for(const key of ['species','formName','dexNumber','weightKg','types','hpBase','spriteUrl'])card[key]=model[key];
    card.speciesId=body.speciesId;
    if(activeEntry){
      activeEntry.porygon=!!isPorygon(card);
      if(!activeEntry.porygon&&state&&!reassigned)
        state.trainer.porygonInsideIds=(state.trainer.porygonInsideIds??[]).filter(id=>id!=='db-pkmn-'+pid);
    }
  }
  for(const key of ['species','formName','dexNumber'])if(key in body&&text(body[key],150)!==String(card[key]??''))
    fail(400,'SPECIES_MISMATCH','Seleziona specie e forma dal catalogo.');
  if(reassigned){
    let targetReserve=Boolean(card.isReserve);
    if('isReserve' in body){
      if(typeof body.isReserve!=='boolean')fail(400,'INVALID_DESTINATION');
      targetReserve=body.isReserve;
    }
    let slot:number;
    if(nextOwner!==null&&destState){
      const destGroup=destState.pokemon.filter(p=>Boolean(p.values.isReserve)===targetReserve);
      if(!targetReserve&&destGroup.length>=6)fail(409,'TEAM_FULL','Squadra piena (max 6 Pokémon attivi).');
      if('slotNumber' in body&&body.slotNumber!=null){
        slot=points(body.slotNumber);
        if(slot<1||(!targetReserve&&slot>12)||destGroup.some(p=>p.values.slotNumber===slot))
          fail(409,'INVALID_SLOT','Slot non disponibile.');
      }else{
        slot=Math.max(0,...destGroup.map(p=>Number(p.values.slotNumber)||0))+1;
      }
      if(!activeEntry)fail(409,'ROSTER_STALE');
      card.slotNumber=slot;
      card.isReserve=targetReserve;
      activeEntry.values.slotNumber=slot;
      activeEntry.values.isReserve=targetReserve;
      destState.pokemon.push(activeEntry);
      if(targetReserve)destState.trainer.porygonInsideIds=(destState.trainer.porygonInsideIds??[]).filter(id=>id!=='db-pkmn-'+pid);
    }else{
      if('slotNumber' in body&&body.slotNumber!=null){
        slot=points(body.slotNumber);
        if(slot<1)fail(409,'INVALID_SLOT','Slot non disponibile.');
      }else{
        const maxWild=await db.prepare(`SELECT coalesce(max(CAST(a.card->>'$.slotNumber' AS INTEGER)),0)+1 slot
          FROM admin_pokemon a LEFT JOIN holders h USING(campaign,pokemon)
          WHERE a.campaign=? AND h.trainer IS NULL AND a.pokemon<>? AND coalesce(CAST(a.card->>'$.isReserve' AS INTEGER),0)=?`)
          .bind(c,pid,Number(targetReserve)).first<number>('slot');
        slot=maxWild??1;
      }
      card.slotNumber=slot;
      card.isReserve=targetReserve;
    }
  }else if('slotNumber' in body||'isReserve' in body){
    if(!state||!entry)fail(400,'TRAINER_REQUIRED');
    moveToSlot(state,entry,{slotNumber:'slotNumber' in body?body.slotNumber:card.slotNumber,
      isReserve:'isReserve' in body?body.isReserve:card.isReserve});
    card.slotNumber=entry.values.slotNumber;
    card.isReserve=entry.values.isReserve;
  }
  for(const key of strings)if(key in body)card[key]=text(body[key],['name','nickname','rank','statusCondition','types'].includes(key)?150:50000)||null;
  if(!card.name||!card.types||!card.rank)fail(400,'POKEMON_REQUIRED_FIELDS');
  if('spriteUrl' in body&&card.spriteUrl&&!/^\/(?:api\/media\/asset\/\d+|sprites\/[a-zA-Z0-9._/-]+)$/.test(String(card.spriteUrl)))
    fail(400,'INVALID_POKEMON_SPRITE');
  for(const kind of ['moves','abilities'] as const)if(kind in body){
    const live=(reassigned?activeEntry:entry)?.values as Fields|undefined;
    card[kind]=await assignments(db,kind,body[kind],live?.[kind]??card[kind]);
  }
  if('pokeballItemId' in body)await chooseBall(db,card,body.pokeballItemId);
  if('skills' in body)card.skills=patchSkills(card.skills??{},body);
  if('battleProfile' in body)patchEncounter(card,body.battleProfile);
  if(speciesChanged||'types' in body||'battleProfile' in body)card.typeMatchups=typeMatchups(card.types,card.battleProfile?.typeOverrides);
  for(const key of ['happiness','loyalty'])if(key in body)
    card[key]=body[key]==null||body[key]===''?null:String(points(body[key],5));
  if('hungerPercent' in body)card.hungerPercent=points(body.hungerPercent,100);
  if('statusCondition' in body&&!card.statusCondition)card.statusCondition='Sano';
  const recalculate=speciesChanged||keys.some(k=>['stats','attrLimits','skills','rank','socialStats'].includes(k))||previousAlpha!==!!card.battleProfile?.alpha;
  const bonus=recalculate?updateTraits(card,progress,body,row.mode):0;
  const hpCeiling=reassigned?card.hpMax:(entry?.values.hpMax??card.hpMax);
  const willCeiling=reassigned?card.willMax:(entry?.values.willMax??card.willMax);
  if('hpCurrent' in body){
    const hp=points(body.hpCurrent,hpCeiling);
    if(activeEntry&&(hp>0)!==(activeEntry.values.hpCurrent>0))activeEntry.values.potionStabilized=false;
    card.hpCurrent=hp;
  }
  if('willCurrent' in body)card.willCurrent=points(body.willCurrent,willCeiling);
  if(!entry||reassigned){
    card.hpCurrent=Math.min(card.hpMax,card.hpCurrent);
    card.willCurrent=Math.min(card.willMax,card.willCurrent);
  }
  card.hpPercent=Math.round(100*card.hpCurrent/card.hpMax);
  const targetEntry=nextOwner===null?null:activeEntry;
  if(targetEntry){
    // Leave effective maxima to the roster trigger, which also includes time-limited effects.
    for(const key of ['hpCurrent','hpMax','willCurrent','willMax','hpPercent','notes','statusCondition','hungerPercent','happiness'] as const){
      if(!recalculate&&(key==='hpMax'||key==='willMax'))continue;
      if(reassigned||key in body||key==='hpPercent')Object.assign(targetEntry.values,{[key]:key==='happiness'&&card[key]!=null?Number(card[key]):card[key]});
    }
    for(const key of playerFields)if(Object.hasOwn(targetEntry.values,key)&&!['hpMax','willMax','happiness'].includes(key))
      Object.assign(targetEntry.values,{[key]:card[key]});
  }
  const scene=reassigned||previousName!==card.name||nextOwner!==null&&previousReserve!==card.isReserve?
    await planTeamScene(db,c,[{id:pid,name:card.name,trainer:nextOwner,reserve:Boolean(card.isReserve)}]):null;
  const sourceTable=owner===null?'wild_profiles':'profiles';
  const newPorygon=speciesChanged?isPorygon(card):row.porygon;
  // This fresh, server-generated marker gates every statement inside the same atomic batch.
  const version=crypto.randomUUID();
  card.progressionVersion=version;
  const guard="EXISTS(SELECT 1 FROM admin_pokemon WHERE campaign=? AND pokemon=? AND card->>'$.progressionVersion'=?)";
  const args=[c,pid,version];
  const profileBase=speciesChanged?JSON.stringify({...JSON.parse(row.profile),megaSummary:null,spriteUrl:card.spriteUrl}):row.profile;
  const nextProfile=project({...card,dbId:pid},profileBase,[...playerFields,'dbId']);
  const mainGuardParts=[
    `EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE account=? AND campaignId=? AND role='master' AND revision=? AND status='active')`,
    `(SELECT trainer FROM holders WHERE campaign=? AND pokemon=?) IS ?`,
    `(SELECT revision FROM roster WHERE campaign=? AND trainer=?) IS ?`,
    ...(reassigned&&nextOwner!==null&&dest?[
      `EXISTS(SELECT 1 FROM trainers t JOIN roster r ON r.campaign=t.campaign AND r.trainer=t.id
        LEFT JOIN trainer_sheets ts ON ts.campaign=t.campaign AND ts.trainer=t.id
        WHERE t.campaign=? AND t.id=? AND r.revision=? AND coalesce(CAST(ts.summary->>'$.is_archived' AS INTEGER),0)=0)`
    ]:[]),
    ...(reassigned&&owner!==null&&row.revision!==null?[
      `EXISTS(SELECT 1 FROM bags WHERE campaign=? AND trainer=? AND token=?)`,
      ...(previousHeldInventoryId!==null?[`NOT EXISTS(SELECT 1 FROM reservations WHERE campaign=? AND trainer=? AND inventory=?)`]:[])
    ]:[]),
    `(SELECT profile FROM ${sourceTable} WHERE campaign=? AND pokemon=?)=?`,
    `(SELECT profile FROM item_progression WHERE campaign=? AND kind='pokemon' AND subject=?)=?`,
    `(SELECT profile FROM dex_members WHERE campaign=? AND pokemon=?)=?`,
    `coalesce((SELECT settings->>'$.defenseMode' FROM rules WHERE campaign=?),'tabletop')=?`,
    `(?=0 OR NOT EXISTS(SELECT 1 FROM campaign_clock k,json_each(k.effects) e WHERE k.campaign=?
      AND CAST(e.value->>'$.pokemon_id' AS INTEGER)=? AND e.value->>'$.state'='active'
      AND json_extract(e.value->>'$.effect_json','$.type')='healingBlock'
      AND (k.hour IS NULL OR CAST(e.value->>'$.expire_hour' AS INTEGER)>k.hour)))`,
    `NOT EXISTS(SELECT 1 FROM pokemon_training_locks WHERE campaign=? AND pokemon=?)`,
    ...(reassigned?[`NOT EXISTS(SELECT 1 FROM battle_encounters e,json_each(e.state_json,'$.participants') ep
      WHERE e.campaign=? AND e.status='ended' AND json_extract(e.state_json,'$.sceneEnded') IS 0
        AND (CAST(ep.value->>'$.pokemonId' AS INTEGER)=?
          OR (ep.value->>'$.kind'='pokemon' AND CAST(ep.value->>'$.sourceId' AS INTEGER)=?)
          OR CAST(ep.value->>'$.trainerId' AS INTEGER) IN (?,?)
          OR (ep.value->>'$.kind'='trainer' AND CAST(ep.value->>'$.sourceId' AS INTEGER) IN (?,?))))`]:[]),
    teamUnlockedSQL,
    scene?.guard??'1'
  ];
  const mainBinds:unknown[]=[
    JSON.stringify(card),c,pid,row.card,
    account,c,m.revision,
    c,pid,owner,
    c,owner,row.revision,
    ...(reassigned&&nextOwner!==null&&dest?[c,nextOwner,dest.revision]:[]),
    ...(reassigned&&owner!==null&&row.revision!==null?[c,owner,bagToken,...(previousHeldInventoryId!==null?[c,owner,previousHeldInventoryId]:[])]:[]),
    c,pid,row.profile,
    c,pid,row.progression,
    c,pid,row.dex,
    c,row.mode,
    Number(card.hpCurrent>(entry?.values.hpCurrent??previousHp)),c,pid,
    c,pid,
    ...(reassigned?[c,pid,pid,owner??-1,nextOwner??-1,owner??-1,nextOwner??-1]:[]),
    ...teamLockArgs(c,owner,nextOwner,pid),
    ...scene?.params??[]
  ];
  const writes:D1PreparedStatement[]=[
    db.prepare(`UPDATE admin_pokemon SET card=? WHERE campaign=? AND pokemon=? AND card=? AND ${mainGuardParts.join(' AND ')}`)
      .bind(...mainBinds),
  ];
  const rosterWrites:D1PreparedStatement[]=[];
  if(!reassigned){
    writes.push(
      db.prepare(`UPDATE ${sourceTable} SET profile=?,rank_index=?,porygon=?${owner===null?'':',master_notes=?'} WHERE campaign=? AND pokemon=? AND ${guard}`)
        .bind(nextProfile,rankIndex(card.rank),newPorygon,...owner===null?[]:[card.masterNotes??null],c,pid,...args)
    );
    if(state||(owner!==null&&row.revision===null)){
      writes.push(db.prepare(`UPDATE holders SET name=? WHERE campaign=? AND pokemon=? AND ${guard}`).bind(card.name,c,pid,...args));
    }
    if(state){
      rosterWrites.push(db.prepare(`UPDATE roster SET revision=revision+1,state=? WHERE campaign=? AND trainer=? AND ${guard}`)
        .bind(JSON.stringify(state),c,owner,...args));
    }
  }else if(owner===null&&nextOwner!==null&&destState){
    // Se il vecchio card specchio puntava allo stesso destinatario, il suo roster obsoleto può
    // elencare ancora questo Pokémon: la voce va esclusa prima di costruire il nuovo stato.
    if(cardOwner===nextOwner)destState.pokemon=destState.pokemon.filter(p=>p.values.dbId!==pid);
    writes.push(
      db.prepare(`INSERT INTO holders(campaign,trainer,pokemon,name,blocked) SELECT ?,?,?,?,NULL WHERE ${guard}`)
        .bind(c,nextOwner,pid,card.name,...args),
      db.prepare(`INSERT INTO profiles(campaign,pokemon,rank_index,porygon,profile,master_notes) SELECT ?,?,?,?,?,? WHERE ${guard}`)
        .bind(c,pid,rankIndex(card.rank),newPorygon,nextProfile,card.masterNotes??null,...args),
      db.prepare(`DELETE FROM wild_profiles WHERE campaign=? AND pokemon=? AND ${guard}`)
        .bind(c,pid,...args)
    );
    rosterWrites.push(db.prepare(`UPDATE roster SET revision=revision+1,state=? WHERE campaign=? AND trainer=? AND ${guard}`)
      .bind(JSON.stringify(destState),c,nextOwner,...args));
  }else if(owner!==null&&row.revision===null&&nextOwner!==null&&destState){
    // Residuo: holder e profili esistono ma l'allenatore non ha roster. Lo holder passa al
    // nuovo proprietario e la voce viene accodata al suo roster; i profili sono keyed per
    // Pokémon, non per allenatore, quindi restano dove sono.
    writes.push(
      db.prepare(`UPDATE holders SET trainer=?,name=? WHERE campaign=? AND pokemon=? AND ${guard}`)
        .bind(nextOwner,card.name,c,pid,...args),
      db.prepare(`DELETE FROM wild_profiles WHERE campaign=? AND pokemon=? AND ${guard}`)
        .bind(c,pid,...args)
    );
    rosterWrites.push(db.prepare(`UPDATE roster SET revision=revision+1,state=? WHERE campaign=? AND trainer=? AND ${guard}`)
      .bind(JSON.stringify(destState),c,nextOwner,...args));
  }else if(owner!==null&&row.revision===null&&nextOwner===null){
    // Residuo rilasciato allo stato selvatico: via holder e profili, profilo in wild_profiles.
    writes.push(
      db.prepare(`DELETE FROM profiles WHERE campaign=? AND pokemon=? AND ${guard}`).bind(c,pid,...args),
      db.prepare(`DELETE FROM holders WHERE campaign=? AND pokemon=? AND ${guard}`).bind(c,pid,...args),
      db.prepare(`INSERT INTO wild_profiles(campaign,pokemon,rank_index,porygon,profile,blocked) SELECT ?,?,?,?,?,NULL WHERE ${guard}
        ON CONFLICT(campaign,pokemon) DO UPDATE SET rank_index=excluded.rank_index,porygon=excluded.porygon,profile=excluded.profile,blocked=NULL`)
        .bind(c,pid,rankIndex(card.rank),newPorygon,nextProfile,...args)
    );
  }else if(owner!==null&&nextOwner===null&&state&&bagSnapshot){
    writes.push(
      // Delete profiles before holders because profiles.pokemon references holders(campaign,pokemon).
      db.prepare(`DELETE FROM profiles WHERE campaign=? AND pokemon=? AND ${guard}`).bind(c,pid,...args),
      db.prepare(`DELETE FROM holders WHERE campaign=? AND pokemon=? AND ${guard}`).bind(c,pid,...args),
      db.prepare(`INSERT INTO wild_profiles(campaign,pokemon,rank_index,porygon,profile,blocked) SELECT ?,?,?,?,?,NULL WHERE ${guard}
        ON CONFLICT(campaign,pokemon) DO UPDATE SET rank_index=excluded.rank_index,porygon=excluded.porygon,profile=excluded.profile,blocked=NULL`)
        .bind(c,pid,rankIndex(card.rank),newPorygon,nextProfile,...args),
      db.prepare(`UPDATE bags SET items=?,token=? WHERE campaign=? AND trainer=? AND ${guard}`)
        .bind(bagSnapshot.items,bagSnapshot.token,c,owner,...args)
    );
    rosterWrites.push(db.prepare(`UPDATE roster SET revision=revision+1,state=? WHERE campaign=? AND trainer=? AND ${guard}`)
      .bind(JSON.stringify(state),c,owner,...args));
  }else if(owner!==null&&nextOwner!==null&&state&&destState&&bagSnapshot){
    writes.push(
      db.prepare(`UPDATE holders SET trainer=?,name=? WHERE campaign=? AND pokemon=? AND ${guard}`)
        .bind(nextOwner,card.name,c,pid,...args),
      db.prepare(`UPDATE profiles SET profile=?,rank_index=?,porygon=?,master_notes=? WHERE campaign=? AND pokemon=? AND ${guard}`)
        .bind(nextProfile,rankIndex(card.rank),newPorygon,card.masterNotes??null,c,pid,...args),
      db.prepare(`UPDATE bags SET items=?,token=? WHERE campaign=? AND trainer=? AND ${guard}`)
        .bind(bagSnapshot.items,bagSnapshot.token,c,owner,...args)
    );
    rosterWrites.push(
      db.prepare(`UPDATE roster SET revision=revision+1,state=? WHERE campaign=? AND trainer=? AND ${guard}`)
        .bind(JSON.stringify(state),c,owner,...args),
      db.prepare(`UPDATE roster SET revision=revision+1,state=? WHERE campaign=? AND trainer=? AND ${guard}`)
        .bind(JSON.stringify(destState),c,nextOwner,...args)
    );
  }else{
    fail(409,'ROSTER_STALE');
  }
  // Residui di eliminazioni parziali possono lasciare il Pokémon ancora elencato nel roster del
  // vecchio allenatore (holder ormai assente): la voce obsoleta viene rimossa da qui, così il
  // roster residuo non blocca più la vista squadra di quel trainer.
  if(owner===null&&cardOwner!==null){
    writes.push(db.prepare(`UPDATE roster SET revision=revision+1,
      state=json_set(state,'$.pokemon',json(coalesce((SELECT json_group_array(value) FROM json_each(state,'$.pokemon')
        WHERE CAST(value->>'$.values.dbId' AS INTEGER)<>?),json_array())))
      WHERE campaign=? AND trainer=? AND ${guard}
      AND EXISTS(SELECT 1 FROM json_each(state,'$.pokemon') WHERE CAST(value->>'$.values.dbId' AS INTEGER)=?)`)
      .bind(pid,c,cardOwner,...args,pid));
  }
  writes.push(
    db.prepare(`UPDATE dex_members SET profile=? WHERE campaign=? AND pokemon=? AND ${guard}`)
      .bind(project(card,row.dex,dexFields),c,pid,...args)
  );
  if(recalculate){
    writes.push(db.prepare(`UPDATE item_progression SET profile=? WHERE campaign=? AND kind='pokemon' AND subject=? AND ${guard}`)
      .bind(JSON.stringify(progress),c,pid,...args));
    writes.push(...traitWrites(db,c,pid,card,progress,bonus,guard,args));
  }
  writes.push(...rosterWrites);
  if('happiness' in body)writes.push(db.prepare(`INSERT INTO pokemon_happiness_baseline SELECT ?,?,? WHERE ${guard}
    ON CONFLICT(campaign,pokemon) DO UPDATE SET score=excluded.score`)
    .bind(c,pid,card.happiness==null?null:Number(card.happiness),...args));
  if('statusCondition' in body)writes.push(db.prepare(`UPDATE battle_condition_state SET revision=revision+1,record='{}'
    WHERE campaign=? AND pokemon=? AND ${guard}`).bind(c,pid,...args));
  writes.push(db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE ${guard}`)
    .bind(c,account,'update_pokemon/'+pid,...args),...scene?.writes??[]);
  const [result]=await db.batch(writes);
  if(!result.meta.changes)fail(409,'POKEMON_EDIT_CONFLICT','Verifica incontri e allenamenti aperti, poi aggiorna la scheda.');
  return [...new Set(['master',...(owner!==null?[String(owner)]:[]),...(nextOwner!==null?[String(nextOwner)]:[])])];
}

function traitWrites(db:D1Database,c:string,pid:number,card:Card,progress:Progress,bonus:number,guard:string,args:unknown[]){
  const writes:D1PreparedStatement[]=[];
  for(const mode of ['tabletop','separate','separate_hp_limit']){
    const {hp,will}=progress.vitals[mode];
    writes.push(db.prepare(`INSERT INTO vital_traits(campaign,pokemon,mode,hp,will,hp_base) SELECT ?,?,?,?,?,? WHERE ${guard}
      ON CONFLICT(campaign,pokemon,mode) DO UPDATE SET hp=excluded.hp,will=excluded.will,hp_base=excluded.hp_base`)
      .bind(c,pid,mode,hp,will,card.hpBase,...args));
    if(mode==='separate_hp_limit')continue;
    const special=mode==='tabletop'?'vit':'ins';
    const cap=(key:string)=>progress.limits[key]==null?null:progress.limits[key]+bonus;
    writes.push(db.prepare(`INSERT INTO defensive_traits SELECT ?,?,?,?,?,?,? WHERE ${guard}
      ON CONFLICT(campaign,pokemon,mode) DO UPDATE SET defense=excluded.defense,special_defense=excluded.special_defense,
        defense_limit=excluded.defense_limit,special_defense_limit=excluded.special_defense_limit`)
      .bind(c,pid,mode,progress.attributes.vit+bonus,progress.attributes[special]+bonus,cap('vit'),cap(special),...args));
  }
  return writes;
}

export async function duplicatePokemon(db:D1Database,m:Member,account:string,source:number){
  const {row,owner,state,entry,card,progress}=await loadPokemon(db,m,source);
  const live=entry?.values as Fields|undefined;
  const battleProfile=card.battleProfile??{};
  card.battleProfile={};
  for(const key of ['state','location','behavior','alpha','capturable','typeOverrides'])
    if(Object.hasOwn(battleProfile,key))card.battleProfile[key]=battleProfile[key];
  const bonus=updateTraits(card,progress,{},row.mode);
  progress.pending={attributes:0,social:0,skills:0};
  progress.allocated={};
  Object.assign(card,{name:card.name+' (Copia)',isReserve:true,
    statusCondition:'Sano',hpCurrent:card.hpMax,willCurrent:card.willMax,hpPercent:100,
    campaignEffects:[],pendingProgression:progress.pending,potionStabilized:false,heldItemId:null,heldInventoryId:null,
    heldItemName:null,pokeballItemId:null,pokeballName:null,pokeballImageUrl:null});
  for(const key of ['happiness','hungerPercent','notes','trainingPoints'])if(live&&Object.hasOwn(live,key))card[key]=live[key];
  for(const kind of ['moves','abilities']){
    const children=live?.[kind]??card[kind];
    card[kind]=Array.isArray(children)?children.map(child=>({...child,id:crypto.getRandomValues(new Uint32Array(1))[0]+4294967296})):[];
  }
  const {megaSummary}=JSON.parse(row.profile);
  if(megaSummary){
    delete megaSummary.deviceName;
    delete megaSummary.invalidDevice;
    for(const form of megaSummary.forms??[])form.stoneEquipped=false;
  }
  return insertPokemon(db,m,account,{owner,state,revision:row.revision,porygon:row.porygon,card,progress,bonus,
    source,original:row.card,mode:row.mode,megaSummary});
}

type Insert={
  owner:number|null;state:State|null;revision:number|null;porygon:number;card:Card;progress:Progress;
  bonus:number;mode:string;original?:string;source?:number;megaSummary?:unknown;requestedSlot?:number;
};
async function insertPokemon(db:D1Database,m:Member,account:string,data:Insert){
  const {owner,state,revision,porygon,card,progress,bonus,mode,source=null,original=null,megaSummary=null}=data;
  const c=m.campaignId,reserve=card.isReserve;
  // Do not recycle sequential IDs from deleted cards referenced by combat history.
  const id=crypto.getRandomValues(new Uint32Array(1))[0]+4294967296;
  const group=state?.pokemon.filter(p=>p.values.isReserve===reserve);
  const slot=data.requestedSlot??(group?Math.max(0,...group.map(p=>p.values.slotNumber))+1:
    await db.prepare(`SELECT coalesce(max(a.card->>'$.slotNumber'),0)+1 slot FROM admin_pokemon a
      LEFT JOIN holders h USING(campaign,pokemon) WHERE a.campaign=? AND h.trainer IS NULL AND a.card->>'$.isReserve'=?`)
      .bind(c,Number(reserve)).first<number>('slot'));
  if(!slot||!Number.isSafeInteger(slot)||slot<1||group?.some(p=>p.values.slotNumber===slot))fail(409,'INVALID_SLOT');
  if(group&&!reserve&&group.length>=6)fail(409,'TEAM_FULL','Squadra piena o slot non valido.');
  const version=crypto.randomUUID();
  // trainerId riflette la proprietà effettiva della copia: se non c'è stato di squadra la copia
  // è selvatica (anche per i residui senza roster), altrimenti un trainerId obsoleto la
  // renderebbe di nuovo non caricabile.
  Object.assign(card,{id:'db-pkmn-'+id,dbId:id,trainerId:state?owner:null,slotNumber:slot,progressionVersion:version});
  const scene=source===null&&!reserve?await planTeamScene(db,c,[{id,name:card.name,trainer:owner,reserve}]):null;
  const profile=project(card,JSON.stringify({megaSummary,spriteUrl:card.spriteUrl}),[...playerFields,'dbId','id','campaignEffects','pendingProgression',
    'potionStabilized','heldItemId','heldInventoryId','heldItemName','pokeballItemId','pokeballName','modifiers']);
  const guard="EXISTS(SELECT 1 FROM admin_pokemon WHERE campaign=? AND pokemon=? AND card->>'$.progressionVersion'=?)";
  const args=[c,id,version];
  const writes=[db.prepare(`INSERT INTO admin_pokemon SELECT ?,?,? WHERE
    EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE account=? AND campaignId=? AND role='master' AND revision=? AND status='active')
    AND (SELECT card FROM admin_pokemon WHERE campaign=? AND pokemon=?) IS ?
    AND (? IS NULL OR (SELECT trainer FROM holders WHERE campaign=? AND pokemon=?) IS ?)
    AND coalesce((SELECT settings->>'$.defenseMode' FROM rules WHERE campaign=?),'tabletop')=?
    AND ${scene?.guard??'1'}
    AND (SELECT revision FROM roster WHERE campaign=? AND trainer=?) IS ?
    AND NOT EXISTS(SELECT 1 FROM admin_pokemon WHERE pokemon=?)
    AND (? IS NOT NULL OR NOT EXISTS(SELECT 1 FROM admin_pokemon a LEFT JOIN holders h USING(campaign,pokemon)
      WHERE a.campaign=? AND h.trainer IS NULL AND a.card->>'$.isReserve'=? AND a.card->>'$.slotNumber'=?))
    AND NOT EXISTS(SELECT 1 FROM pokemon_training_locks WHERE campaign=? AND pokemon=?)
    AND ${teamUnlockedSQL}`).bind(c,id,JSON.stringify(card),account,c,m.revision,c,source,original,source,c,source,owner,c,mode,
      ...scene?.params??[],c,owner,revision,id,owner,c,Number(reserve),slot,c,source,...teamLockArgs(c,null,owner,source)),
    db.prepare(`INSERT INTO dex_members SELECT ?,?,? WHERE ${guard}`).bind(c,id,project(card,'{}',dexFields),...args),
    db.prepare(`INSERT INTO item_progression SELECT ?,'pokemon',?,? WHERE ${guard}`).bind(c,id,JSON.stringify(progress),...args),
    db.prepare(`INSERT INTO pokemon_happiness_baseline SELECT ?,?,? WHERE ${guard}`)
      .bind(c,id,card.happiness==null?null:Number(card.happiness),...args),
    ...traitWrites(db,c,id,card,progress,bonus,guard,args)];
  if(state){
    const copy=wildEntry(profile,!!porygon);
    Object.assign(copy.values,{isReserve:reserve,slotNumber:slot});
    state.pokemon.push(copy);
    writes.push(db.prepare(`INSERT INTO holders SELECT ?,?,?,?,NULL WHERE ${guard}`).bind(c,owner,id,card.name,...args),
      db.prepare(`INSERT INTO profiles SELECT ?,?,?,?,?,? WHERE ${guard}`)
        .bind(c,id,progress.rank,porygon,profile,card.masterNotes??null,...args),
      db.prepare(`UPDATE roster SET revision=revision+1,state=? WHERE campaign=? AND trainer=? AND ${guard}`)
        .bind(JSON.stringify(state),c,owner,...args));
  }else writes.push(db.prepare(`INSERT INTO wild_profiles SELECT ?,?,?,?,?,NULL WHERE ${guard}`)
    .bind(c,id,progress.rank,porygon,profile,...args));
  writes.push(db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE ${guard}`)
    .bind(c,account,source?'duplicate_pokemon/'+source+'/'+id:'create_pokemon/'+id,...args),...scene?.writes??[]);
  const [result]=await db.batch(writes);
  if(!result.meta.changes)fail(409,'POKEMON_INSERT_CONFLICT','Verifica incontri e allenamenti aperti, poi aggiorna la scheda.');
  return {id,tags:owner===null?['master']:['master',String(owner)]};
}

async function chooseBall(db:D1Database,card:Card,raw:unknown){
  const id=raw==null?null:points(raw,Number.MAX_SAFE_INTEGER);
  const ball=id===null?null:await db.prepare('SELECT name,image_url FROM pokeball_catalog WHERE item=?')
    .bind(id).first<{name:string;image_url:string|null}>();
  if(id!==null&&!ball)fail(400,'INVALID_POKEBALL','Seleziona una Poké Ball del catalogo.');
  Object.assign(card,{pokeballItemId:id,pokeballName:ball?.name??null,pokeballImageUrl:ball?.image_url??null});
}

export async function createPokemon(db:D1Database,m:Member,account:string,req:Request,trainer?:string){
  if(m.role!=='master')fail(403,'MASTER_REQUIRED');
  const input=fields(await req.json()),automatic=input.autoGenerate===true;
  const owner=trainer?Number(trainer):input.trainerId==null?null:points(input.trainerId,Number.MAX_SAFE_INTEGER);
  if(owner!==null&&(!Number.isSafeInteger(owner)||owner<1)||trainer&&input.trainerId!=null&&Number(input.trainerId)!==owner)
    fail(400,'INVALID_TRAINER');
  if(input.heldItemId||input.heldItemName||input.heldInventoryId)fail(409,'EQUIP_FROM_BAG','Assegna lo strumento dalla Borsa dopo la creazione.');
  if(!Number.isSafeInteger(input.speciesId))fail(400,'SPECIES_REQUIRED','Seleziona una specie dal catalogo.');
  const speciesId=Number(input.speciesId);
  const data=await db.prepare(`SELECT t.template,r.state,r.revision,rule.settings,
      (SELECT name FROM pokemon_natures ORDER BY random() LIMIT 1) nature,
      (SELECT count(*) FROM imports WHERE name IN ('adminPokemon','wildProfiles','trainingLocks','pokemonCreation')) ready
    FROM rules rule LEFT JOIN roster r ON r.campaign=rule.campaign AND r.trainer=?
    LEFT JOIN pokemon_templates t ON t.species=? WHERE rule.campaign=?`).bind(owner,speciesId,m.campaignId)
    .first<{template:string|null;settings:string;state:string|null;revision:number|null;nature:string|null;ready:number}>();
  if(!data||data.ready!==4)fail(503,'POKEMON_CREATION_IMPORT_REQUIRED','Importa i modelli delle specie e le Nature.');
  if(!data.template)fail(404,'SPECIES_NOT_AVAILABLE');
  if(owner!==null&&!data.state)fail(404,'TRAINER_NOT_AVAILABLE');
  const state:State|null=data.state?JSON.parse(data.state):null;
  const {defenseMode:mode,ranks}=JSON.parse(data.settings) as {defenseMode:string;ranks:RankBudget[]};
  const rank=rankIndex(text(input.rank??(automatic?'':'Starter')));
  if(rank===null||!ranks?.[rank])fail(400,'INVALID_POKEMON_RANK');
  const template=JSON.parse(data.template);
  const body:Fields=automatic?{}:input;
  const name=text(input.name??(automatic?'':template.name),150);
  if(!name)fail(400,'POKEMON_NAME_REQUIRED');
  if('isReserve' in body&&typeof body.isReserve!=='boolean')fail(400,'INVALID_DESTINATION');
  const active=state?.pokemon.filter(p=>!p.values.isReserve)??[];
  const free=[1,2,3,4,5,6].find(n=>!active.some(p=>p.values.slotNumber===n));
  const reserve=automatic?state!==null&&(active.length>=6||!free):body.isReserve===true;
  const requestedSlot=automatic?(state&&!reserve?free:undefined):body.slotNumber?points(body.slotNumber):undefined;
  const card:Card={...template,speciesId,trainerName:null,trnrCode:null,level:'1',gender:null,nickname:null,size:null,
    nature:null,happiness:null,loyalty:null,willBase:null,masterNotes:null,modifiers:{},_battleMega:false,
    heldItemId:null,heldItemName:null,heldInventoryId:null,potionStabilized:false,campaignEffects:[],
    battleProfile:{state:'libero',location:'',behavior:'',capturable:true,alpha:false,typeOverrides:{}},
    name,rank:ranks[rank].name,isReserve:reserve,baseStats:{...template.stats},attrLimits:{...template.attrLimits},
    trainingPoints:points(body.trainingPoints??0,4294967295),hungerPercent:points(body.hungerPercent??100,100)};
  for(const key of ['nickname','gender','level','nature','types','size','evolutionLine','learnsetSummary','notes','masterNotes'])
    if(key in body)card[key]=text(body[key])||null;
  card.types=card.types||'Normale';
  card.statusCondition=text(body.statusCondition,150)||'Sano';
  for(const key of ['happiness','loyalty'])if(body[key]!=null&&body[key]!=='')card[key]=String(points(body[key],5));
  if('battleProfile' in body)patchEncounter(card,body.battleProfile);
  card.typeMatchups=typeMatchups(card.types,card.battleProfile.typeOverrides);
  await chooseBall(db,card,body.pokeballItemId);
  const progress:Progress={rank,attributes:{},social:{},vitals:{},pending:{attributes:0,social:0,skills:0},allocated:{},limits:{}};
  const traits=(v:unknown)=>v==null||Array.isArray(v)&&!v.length?{}:fields(v);
  const stats=traits(body.stats),limits=traits(body.attrLimits),social=traits(body.socialStats);
  for(const key of itemAttributeKeys){
    progress.attributes[key]=points(stats[key]??template.stats[key]??(automatic?0:1));
    const max=limits[key+'Max']??limits[key]??card.attrLimits[key+'Max'];
    if(max!=null){
      card.attrLimits[key+'Max']=points(max);
      if(Number(max)>0)progress.limits[key]=Number(max)+(rank===7?2:0);
    }
  }
  if(stats.acc!=null)card.baseStats.acc=points(stats.acc);
  for(const key of socialKeys){
    const short=key.slice(0,3);
    progress.social[key]=points(social[key]??social[short]??template.socialStats[key]??template.socialStats[short]??template.stats[short]??1);
  }
  if(automatic){
    if(!data.nature)fail(409,'NATURES_REQUIRED');
    card.nature=data.nature;
    card.skills=generateTraits(progress,ranks[rank]);
  }else card.skills=patchSkills({},{expectedSkills:{},skills:traits(body.skills)});
  card.pendingProgression=progress.pending;
  const bonus=updateTraits(card,progress,{},mode);
  card.hpCurrent=Math.min(card.hpMax,points(body.hpCurrent??card.hpMax));
  card.willCurrent=Math.min(card.willMax,points(body.willCurrent??card.willMax));
  card.hpPercent=Math.round(100*card.hpCurrent/card.hpMax);
  const {moves}=await speciesMoves(db,m,String(speciesId));
  card.moves=await assignments(db,'moves',initialMoves(moves,rank,3+progress.attributes.ins,body.moves??[],automatic),[]);
  card.abilities=await assignments(db,'abilities',body.abilities??template.abilities,[]);
  const porygon=isPorygon(card);
  return insertPokemon(db,m,account,{owner,state,revision:data.revision,porygon,card,progress,bonus,mode,requestedSlot});
}

function isPorygon(card:Card){
  const dex=dexNumberInt(String(card.dexNumber??''));
  return Number([137,233,474].includes(dex)||!dex&&/^porygon(2|z)?$/.test(String(card.species).toLowerCase().replace(/[^a-z0-9]/g,'')));
}
