/**
 * Pure TypeScript planners for Pokémon/Trainer Progression (3.01)
 * and Skill Roll / Pushing Fate input validation (1.07 gap: POST /api/activities/skill/roll).
 *
 * Ports:
 * - public/api/progression.php:194-281, 301-317, 652-687, 793-815
 * - public/api/activity_will.php (pokelar_activity_skill_roll validation)
 *
 * Reuses existing shared constants/helpers:
 * - POKELAR_RANKS, TRAINER_ATTRIBUTE_LIMIT, progressionRankIndex (battle-progression-helpers.ts)
 * - socialKeys, trainerAttributeFields (item-progression.ts)
 * - pokemonSkillGroups, trainerSkillGroups (../src/data/pokeroleSkills.ts)
 * - statusSlug (battle-rules.ts)
 * - applyActivityFateRoll (battle-activity-will.ts)
 *
 * Purity contract:
 * - No D1, R2, network, filesystem, RNG, or clock access.
 * - Never mutates caller-supplied objects.
 */

import {applyActivityFateRoll,type ActivityRoll} from './battle-activity-will.ts';
import {
  POKELAR_RANKS,
  TRAINER_ATTRIBUTE_LIMIT,
  progressionRankIndex,
} from './battle-progression-helpers.ts';
import {statusSlug} from './battle-rules.ts';
import {socialKeys,trainerAttributeFields} from './item-progression.ts';
import {pokemonSkillGroups,trainerSkillGroups} from '../src/data/pokeroleSkills.ts';

export type ProgressionBucket='attributes'|'social'|'skills';
const BUCKETS:readonly ProgressionBucket[]=['attributes','social','skills'];
const POKEMON_SKILL_KEYS=pokemonSkillGroups.flatMap((g)=>g.keys);
const TRAINER_SKILL_KEYS=trainerSkillGroups.flatMap((g)=>g.keys);

export type ProgressionTraits={
  attributes:Record<string,number>;
  social:Record<string,number>;
  skills:Record<string,number>;
};

export type ProgressionState={
  pending:Record<ProgressionBucket,number>;
  allocated:Partial<Record<ProgressionBucket,Record<string,number>>>;
  limits?:Record<string,number>;
  freeMoveRank:number|null;
  readyEvolution:unknown;
  [key:string]:unknown;
};

export type ProgressionRouteMatch=
  |{kind:'me';targetId:null}
  |{kind:'pokemon'|'trainer';targetId:number};

export type SkillRollRequest=
  |{ok:false;status:400;error:string}
  |{ok:true;requestId:string;pool:number;kind:'test';pokemonId:number|null;pushFate:true};

export type KnownMoveEntry={
  id:number;
  move_id:number;
  move_name:string;
  learning_source:string;
};

export type MoveCatalogEntry={
  id:number;
  name_it:string;
  name_en?:string|null;
  move_type?:string|null;
  category?:string|null;
  accuracy_formula?:string|null;
  damage_formula?:string|null;
  effect_description?:string|null;
};

function isPlainObject(value:unknown):value is Record<string,unknown>{
  return value!==null&&typeof value==='object'&&!Array.isArray(value);
}

/**
 * Pure route matcher matching pokelar_handle_progression (progression.php:793).
 */
export function matchProgressionRoute(method:string,route:string):ProgressionRouteMatch|null{
  if(method!=='GET'&&method!=='POST')return null;
  if(route==='/progression/me')return {kind:'me',targetId:null};
  const m=route.match(/^\/progression\/(pokemon|trainer)\/([1-9]\d*)$/);
  if(!m)return null;
  return {kind:m[1] as 'pokemon'|'trainer',targetId:Number(m[2])};
}

/**
 * Pure port of pokelar_progression_state (progression.php:194-199).
 */
export function defaultProgressionState(raw:unknown):ProgressionState{
  const obj=isPlainObject(raw)?raw:{};
  const rawPending=isPlainObject(obj.pending)?obj.pending:{};
  const rawAllocated=isPlainObject(obj.allocated)?obj.allocated:{};
  const allocated:Partial<Record<ProgressionBucket,Record<string,number>>>={};
  for(const bucket of BUCKETS){
    const bucketObj=rawAllocated[bucket];
    if(isPlainObject(bucketObj)){
      const copy:Record<string,number>={};
      for(const [k,v] of Object.entries(bucketObj)){
        if(typeof v==='number'&&Number.isFinite(v))copy[k]=v;
      }
      allocated[bucket]=copy;
    }
  }
  return {
    ...obj,
    pending:{
      attributes:typeof rawPending.attributes==='number'?rawPending.attributes:0,
      social:typeof rawPending.social==='number'?rawPending.social:0,
      skills:typeof rawPending.skills==='number'?rawPending.skills:0,
    },
    allocated,
    freeMoveRank:typeof obj.freeMoveRank==='number'?obj.freeMoveRank:null,
    readyEvolution:Object.prototype.hasOwnProperty.call(obj,'readyEvolution')?obj.readyEvolution:null,
  };
}

/**
 * Pure port of pokelar_promote (progression.php:201-206).
 */
export function promoteProgressionState(state:ProgressionState,rank:number):ProgressionState{
  if(!POKELAR_RANKS[rank]||!POKELAR_RANKS[rank+1]){
    throw new Error('Rango successivo non disponibile.');
  }
  const current=POKELAR_RANKS[rank];
  const next=POKELAR_RANKS[rank+1];
  return {
    ...state,
    pending:{
      attributes:state.pending.attributes+(next.attributes-current.attributes),
      social:state.pending.social+(next.social-current.social),
      skills:state.pending.skills+(next.skills-current.skills),
    },
  };
}

/**
 * Pure port of pokelar_progression_limits (progression.php:217-228).
 */
export function computeProgressionLimits(opts:{
  state:Pick<ProgressionState,'limits'>;
  attributeKeys:readonly string[];
  isPokemon:boolean;
  rank:number|null;
  pokemonLimits?:Readonly<Record<string,unknown>>|null;
  speciesLimits?:Readonly<Record<string,unknown>>|null;
}):Record<string,number>{
  const configured:Record<string,unknown>=opts.isPokemon
    ?{...(opts.speciesLimits??{}),...(opts.pokemonLimits??{})}
    :{...(opts.state.limits??{})};
  const limits:Record<string,number>={};
  const championBonus=opts.rank===7?2:0;
  for(const key of opts.attributeKeys){
    const rawLimit=configured[key+'Max']??configured[key]??(opts.isPokemon?null:TRAINER_ATTRIBUTE_LIMIT);
    const num=typeof rawLimit==='number'?rawLimit:typeof rawLimit==='string'&&rawLimit.trim()!==''?Number(rawLimit):NaN;
    if(Number.isFinite(num)&&num>0){
      limits[key]=Math.trunc(num)+championBonus;
    }
  }
  return limits;
}

/**
 * Pure port of pokelar_trainer_editor_limits (progression.php:230-239).
 */
export function computeTrainerEditorLimits(state:Pick<ProgressionState,'limits'>={limits:undefined}):Record<string,Record<string,number>>{
  const trainerAttrKeys=Object.keys(trainerAttributeFields).filter((k)=>k!=='spe');
  const result:Record<string,Record<string,number>>={};
  POKELAR_RANKS.forEach((rankSpec,index)=>{
    const limits=computeProgressionLimits({
      state,
      attributeKeys:trainerAttrKeys,
      isPokemon:false,
      rank:index,
    });
    const mapped:Record<string,number>={};
    for(const [key,limit] of Object.entries(limits)){
      mapped[trainerAttributeFields[key]]=limit;
    }
    result[rankSpec.name]=mapped;
  });
  return result;
}

/**
 * Pure port of pokelar_apply_distribution (progression.php:241-281).
 */
export function planApplyDistribution(opts:{
  state:ProgressionState;
  traits:ProgressionTraits;
  limits:Readonly<Record<string,number>>;
  rank:number;
  allocation:unknown;
  retrain:boolean;
  isPokemon:boolean;
}):
  |{ok:false;error:string}
  |{ok:true;state:ProgressionState;traits:ProgressionTraits;totalSpent:number}{
  if(!isPlainObject(opts.allocation)){
    return {ok:false,error:'Categoria di progressione non valida.'};
  }
  const bucketSet=new Set<string>(BUCKETS);
  if(Object.keys(opts.allocation).some((k)=>!bucketSet.has(k))){
    return {ok:false,error:'Categoria di progressione non valida.'};
  }
  const rankSpec=POKELAR_RANKS[opts.rank];
  if(!rankSpec){
    return {ok:false,error:'Rango non valido.'};
  }

  const nextState:ProgressionState={
    ...opts.state,
    pending:{...opts.state.pending},
    allocated:{
      attributes:{...(opts.state.allocated.attributes??{})},
      social:{...(opts.state.allocated.social??{})},
      skills:{...(opts.state.allocated.skills??{})},
    },
  };
  const nextTraits:ProgressionTraits={
    attributes:{...opts.traits.attributes},
    social:{...opts.traits.social},
    skills:{...opts.traits.skills},
  };

  let totalSpent=0;
  for(const bucket of BUCKETS){
    let pending=nextState.pending[bucket]??0;
    const previous=nextState.allocated[bucket]??{};
    const changes=opts.allocation[bucket]??{};
    if(!isPlainObject(changes)){
      return {ok:false,error:'Distribuzione non valida.'};
    }
    if(opts.retrain){
      for(const [key,val] of Object.entries(previous)){
        if((nextTraits[bucket][key]??0)<val){
          return {ok:false,error:'La scheda è stata modificata. Fai verificare i punti dal Master.'};
        }
        nextTraits[bucket][key]=(nextTraits[bucket][key]??0)-val;
      }
      pending+=Object.values(previous).reduce((sum,n)=>sum+n,0);
      nextState.allocated[bucket]={};
    }
    const allowed=new Set<string>(
      bucket==='skills'
        ?(opts.isPokemon?POKEMON_SKILL_KEYS:TRAINER_SKILL_KEYS)
        :bucket==='social'
          ?socialKeys
          :Object.keys(nextTraits.attributes),
    );
    const allocatedBucket=nextState.allocated[bucket]!;
    for(const [key,amount] of Object.entries(changes)){
      if(typeof amount!=='number'||!Number.isInteger(amount)||amount<0||!allowed.has(key)||amount>pending){
        return {ok:false,error:'Punti disponibili o campo non validi.'};
      }
      if(amount===0)continue;
      const value=(nextTraits[bucket][key]??0)+amount;
      const cap=bucket==='attributes'
        ?(opts.limits[key]??null)
        :bucket==='skills'
          ?rankSpec.skillCap
          :null;
      if(bucket==='attributes'&&cap===null){
        return {ok:false,error:'Manca il limite di un attributo. Chiedi al Master di configurarlo.'};
      }
      if(cap!==null&&value>cap){
        return {ok:false,error:`Limite superato per ${key}.`};
      }
      nextTraits[bucket][key]=value;
      pending-=amount;
      totalSpent+=amount;
      allocatedBucket[key]=(allocatedBucket[key]??0)+amount;
    }
    if(opts.retrain&&pending!==0){
      return {ok:false,error:'Distribuisci tutti i punti prima di confermare il Re-Training.'};
    }
    nextState.pending[bucket]=pending;
  }

  if(totalSpent===0){
    return {ok:false,error:'Seleziona almeno un punto da distribuire.'};
  }
  return {ok:true,state:nextState,traits:nextTraits,totalSpent};
}

/**
 * Pure port of pokelar_learnset (progression.php:301-317).
 */
export function parseLearnset(rawGroups:unknown,includeUnranked=false):Record<string,{name:string;rank:number|null}>{
  const result:Record<string,{name:string;rank:number|null}>={};
  if(!Array.isArray(rawGroups))return result;
  for(const group of rawGroups){
    const groupObj=isPlainObject(group)?group:null;
    const rank=groupObj&&typeof groupObj.rank==='string'?progressionRankIndex(groupObj.rank):null;
    if(rank===null&&!includeUnranked)continue;
    const moves=groupObj
      ?(Array.isArray(groupObj.moves)?groupObj.moves:[])
      :(typeof group==='string'?[group]:[]);
    for(const name of moves){
      if(typeof name!=='string'||!name.trim())continue;
      const key=statusSlug(name);
      if(!result[key]||(rank!==null&&(result[key].rank===null||rank<result[key].rank!))){
        result[key]={name,rank};
      }
    }
  }
  return result;
}

/**
 * Pure port of pokelar_teach_move guards and decision (progression.php:652-687).
 */
export function planTeachMove(opts:{
  known:readonly KnownMoveEntry[];
  move:MoveCatalogEntry;
  source:string;
  forgetId?:unknown;
  limit:number|null;
}):
  |{ok:false;error:string}
  |{ok:true;forgetMoveRowId:number|null;learningSource:string;move:MoveCatalogEntry}{
  if(opts.limit===null){
    return {ok:false,error:'Manca Intuizione sulla scheda.'};
  }
  const moveItSlug=statusSlug(opts.move.name_it);
  const moveEnSlug=opts.move.name_en?statusSlug(opts.move.name_en):'';
  for(const entry of opts.known){
    const entrySlug=statusSlug(entry.move_name);
    if(entry.move_id===opts.move.id||entrySlug===moveItSlug||(moveEnSlug&&entrySlug===moveEnSlug)){
      return {ok:false,error:'Il Pokémon conosce già questa mossa.'};
    }
  }
  let forget:unknown=opts.forgetId??null;
  if(opts.source==='over_rank'){
    const oldOver=opts.known.filter((row)=>row.learning_source==='over_rank');
    if(oldOver.length>0){
      if(oldOver.length!==1){
        return {ok:false,error:'Fai verificare le mosse Over-Ranking dal Master.'};
      }
      forget=oldOver[0].id;
    }
  }
  const knownIds=new Set(opts.known.map((row)=>row.id));
  if(forget!==null&&forget!==undefined&&forget!==0){
    if(typeof forget!=='number'||!Number.isInteger(forget)||!knownIds.has(forget)){
      return {ok:false,error:'Seleziona una mossa conosciuta.'};
    }
  }else{
    forget=null;
  }
  if(opts.known.length-(forget!==null?1:0)>=opts.limit){
    return {ok:false,error:'Scegli una mossa da dimenticare e verifica il limite di mosse conosciute.'};
  }
  return {
    ok:true,
    forgetMoveRowId:forget as number|null,
    learningSource:opts.source,
    move:opts.move,
  };
}

/**
 * Pure validator for POST /api/activities/skill/roll (public/api/activity_will.php).
 */
export function validateSkillRollRequest(body:unknown):SkillRollRequest{
  if(!isPlainObject(body)){
    return {ok:false,status:400,error:'Prova non valida.'};
  }
  const requestId=body.requestId;
  const pool=body.pool;
  const kind=body.kind===undefined?'test':body.kind;
  const pokemonId=body.pokemonId===undefined?null:body.pokemonId;
  if(
    typeof requestId!=='string'
    ||!/^[A-Za-z0-9_-]{16,80}$/.test(requestId)
    ||typeof pool!=='number'
    ||!Number.isInteger(pool)
    ||pool<1
    ||pool>100
    ||(kind!=='test'&&kind!=='damage'&&kind!=='chance')
    ||(pokemonId!==null&&(typeof pokemonId!=='number'||!Number.isInteger(pokemonId)||pokemonId<1))
  ){
    return {ok:false,status:400,error:'Prova non valida.'};
  }
  if(body.pushFate!==true||kind!=='test'){
    return {ok:false,status:400,error:'Pushing Fate è disponibile solo per le prove, esclusi danni e Chance Dice.'};
  }
  return {ok:true,requestId,pool,kind:'test',pokemonId,pushFate:true};
}

/**
 * Pure helper shaping a Pushing Fate skill roll result using battle-activity-will.ts.
 */
export function finalizeSkillRoll(baseRoll:ActivityRoll,willSpent:Record<string,unknown>):{
  roll:ActivityRoll;
  actionName:'Prova · Pushing Fate';
  outcome:'1 WP · +1 successo protetto';
}{
  return {
    roll:applyActivityFateRoll(baseRoll,willSpent),
    actionName:'Prova · Pushing Fate',
    outcome:'1 WP · +1 successo protetto',
  };
}
