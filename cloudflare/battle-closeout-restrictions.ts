import {typeKey} from './battle-rules.ts';
import {battleCloseoutMode,type ProtectionMoveRules} from './battle-protection.ts';
import {isSupportMove} from './battle-held-passives.ts';
import type {CloseoutPokemonRecord} from './battle-closeout-moves.ts';

/**
 * Pure TypeScript port of pokelar_battle_closeout_usage (lines 39-67) and
 * pokelar_battle_closeout_attempt (lines 69-83) from
 * public/api/battle_closeout_moves.php, plus the successful-move recorder from
 * public/api/battle_routes.php (lines 4810-4813).
 *
 * Covers Provocazione (taunt), Attaccalite (torment), Esclusiva (imprison),
 * Ultimascelta (allOtherMoves), attempted-move history, successful-move
 * history, lastMiss tracking, Echo stacking/reset, and consumption of
 * laserFocus, electrify, and electricCharge.
 *
 * No D1, R2, network, filesystem or RNG access. Never mutates inputs.
 */

export type CloseoutRestrictionMove={
  id?:number|string|null;
  moveId?:number|string|null;
  category?:string|null;
  type?:string|null;
  closeoutElectricCharge?:boolean;
  [key:string]:unknown;
};

export type CloseoutKnownMove={
  id?:number|string|null;
  moveId?:number|string|null;
  isLearned?:boolean;
};

export type CloseoutRestrictionCard={
  hpCurrent?:number|null;
  moves?:readonly CloseoutKnownMove[];
};

export type CloseoutRestrictionMember={
  key?:string;
  team?:string;
  active?:boolean;
  pokemonId?:number|null;
};

export type CloseoutRestrictionRules=ProtectionMoveRules&{
  slug?:string|null;
};

export type CloseoutRestrictionRecord=Omit<CloseoutPokemonRecord,'attempted'>&{
  supportUntil?:number;
  previousRoundUntil?:number;
  imprison?:boolean;
  electrify?:boolean;
  attempted?:Readonly<Record<string,number>>;
  successful?:Readonly<Record<string,boolean>>;
};

export type CloseoutRestrictionMap=Readonly<Record<string,CloseoutRestrictionRecord>>;

export type CloseoutUsageState={
  round:number;
  closeout?:CloseoutRestrictionMap;
  participants?:Readonly<Record<string,CloseoutRestrictionMember>>;
};

export type CloseoutPendingRoll={
  passed?:boolean;
};

export type CloseoutAttemptPending={
  counted?:boolean;
  move?:CloseoutRestrictionMove|null;
  roll?:CloseoutPendingRoll|null;
};

export type CloseoutUsageResult=
  |{status:'allowed'}
  |{
    status:'blocked';
    restriction:'taunt'|'torment'|'imprison'|'lastResort';
    reason:string;
    blockerKey?:string;
    blockerPokemonId?:number;
    missingMoveId?:number|string;
  };

export type CloseoutConsumedModifier='echo'|'laserFocus'|'electrify'|'electricCharge';

export type CloseoutAttemptResult={
  applied:boolean;
  skippedReason:'no_pokemon_id'|'already_counted'|null;
  pokemonId:number|null;
  nextCloseout:Record<string,CloseoutRestrictionRecord>;
  nextRecord:CloseoutRestrictionRecord|null;
  attemptedSlug:string|null;
  lastMiss:boolean|null;
  actionRound:number|null;
  echoBefore:number;
  echoAfter:number|null;
  consumed:CloseoutConsumedModifier[];
};

export type CloseoutSuccessResult={
  applied:boolean;
  nextCloseout:Record<string,CloseoutRestrictionRecord>;
  pokemonId:number|null;
  moveKey:string|null;
};

function cloneRecord(record:CloseoutRestrictionRecord|undefined):CloseoutRestrictionRecord{
  if(!record)return {};
  const copy:CloseoutRestrictionRecord={...record};
  if(record.attempted!==undefined){
    copy.attempted={...record.attempted};
  }
  if(record.successful!==undefined){
    copy.successful={...record.successful};
  }
  if(record.retaliated!==undefined){
    copy.retaliated={...record.retaliated};
  }
  if(record.mindReader!==undefined){
    copy.mindReader={...record.mindReader};
  }
  if(record.identifiedBy!==undefined){
    copy.identifiedBy={...record.identifiedBy};
  }
  if(record.incoming!==undefined){
    const incoming:Record<string,{pool?:number;special?:boolean}>={};
    for(const [k,v] of Object.entries(record.incoming)){
      incoming[k]={...v};
    }
    copy.incoming=incoming;
  }
  if(record.endure!==undefined){
    copy.endure={...record.endure};
  }
  if(record.venomDrench!==undefined){
    copy.venomDrench={...record.venomDrench};
  }
  if(record.encore!==undefined){
    copy.encore={
      ...record.encore,
      ...(record.encore.sequence!==undefined
        ?{sequence:record.encore.sequence.map((s)=>({...s}))}
        :{})
    };
  }
  return copy;
}

function cloneCloseoutMap(
  source:CloseoutRestrictionMap|undefined
):Record<string,CloseoutRestrictionRecord>{
  const out:Record<string,CloseoutRestrictionRecord>={};
  for(const [k,v] of Object.entries(source??{})){
    out[k]=cloneRecord(v);
  }
  return out;
}

function recordFor(
  map:CloseoutRestrictionMap|undefined,
  pokemonId:number
):CloseoutRestrictionRecord|undefined{
  const key=String(pokemonId);
  return map&&Object.hasOwn(map,key)?map[key]:undefined;
}

function moveIdentity(move:CloseoutKnownMove|CloseoutRestrictionMove):number|string|null{
  if(move.moveId!==undefined&&move.moveId!==null)return move.moveId;
  if(move.id!==undefined&&move.id!==null)return move.id;
  return null;
}

function isMoveSuccessful(
  effects:CloseoutRestrictionRecord|undefined,
  moveId:number|string|null|undefined
):boolean{
  if(moveId===null||moveId===undefined)return false;
  const key=String(moveId);
  return Boolean(effects?.successful&&Object.hasOwn(effects.successful,key)&&effects.successful[key]);
}

/**
 * Pure port of pokelar_battle_closeout_usage (public/api/battle_closeout_moves.php:39-67).
 * Caller can pass `opponentCardsByPokemonId` (keyed by String(pokemonId)) or
 * `opponentCardsByKey` (keyed by participant key) for Esclusiva checks.
 */
export function checkCloseoutUsage(opts:{
  state:CloseoutUsageState;
  member:CloseoutRestrictionMember;
  card:CloseoutRestrictionCard|null|undefined;
  rules:CloseoutRestrictionRules;
  move:CloseoutRestrictionMove;
  opponentCardsByPokemonId?:Readonly<Record<string,CloseoutRestrictionCard|null|undefined>>;
  opponentCardsByKey?:Readonly<Record<string,CloseoutRestrictionCard|null|undefined>>;
  struggle?:boolean;
}):CloseoutUsageResult{
  const {state,member,card,rules,move,struggle=false}=opts;
  if(struggle)return {status:'allowed'};

  const id=member.pokemonId??0;
  const round=state.round;
  const effects=recordFor(state.closeout,id);

  // 1. Provocazione (Taunt)
  if((effects?.supportUntil??0)>=round&&isSupportMove({category:move.category??undefined})){
    return {
      status:'blocked',
      restriction:'taunt',
      reason:'Provocazione impedisce di usare mosse di supporto.'
    };
  }

  // 2. Attaccalite (Torment)
  const slug=rules.slug??'';
  if(
    (effects?.previousRoundUntil??0)>=round&&
    round>1&&!!slug&&effects?.attempted&&Object.hasOwn(effects.attempted,slug)&&effects.attempted[slug]===round-1
  ){
    return {
      status:'blocked',
      restriction:'torment',
      reason:'Attaccalite impedisce di ripetere una mossa del round precedente.'
    };
  }

  // 3. Esclusiva (Imprison)
  const targetMoveId=moveIdentity(move);
  for(const [otherKey,other] of Object.entries(state.participants??{})){
    if(!other?.active||other.team===member.team)continue;
    const otherId=other.pokemonId??0;
    if(!otherId)continue;
    const otherEffects=recordFor(state.closeout,otherId);
    if(!otherEffects?.imprison)continue;
    const opponent=
      opts.opponentCardsByPokemonId&&Object.hasOwn(opts.opponentCardsByPokemonId,String(otherId))
        ?opts.opponentCardsByPokemonId[String(otherId)]
        :(opts.opponentCardsByKey&&Object.hasOwn(opts.opponentCardsByKey,otherKey)
          ?opts.opponentCardsByKey[otherKey]
          :undefined);
    if((opponent?.hpCurrent??0)<=0)continue;
    if(targetMoveId===null)continue;
    const knowsMove=(opponent?.moves??[]).some(
      (known)=>Boolean(known?.isLearned)&&moveIdentity(known)===targetMoveId
    );
    if(knowsMove){
      return {
        status:'blocked',
        restriction:'imprison',
        blockerKey:other.key??otherKey,
        blockerPokemonId:otherId,
        reason:'Esclusiva impedisce di usare una mossa conosciuta dall’avversario.'
      };
    }
  }

  // 4. Ultimascelta (Last Resort)
  if(battleCloseoutMode(rules,'moveRestriction')==='allOtherMoves'){
    for(const known of card?.moves??[]){
      if(!known?.isLearned)continue;
      if(known.id===move.id)continue;
      if(!isMoveSuccessful(effects,known.id)){
        return {
          status:'blocked',
          restriction:'lastResort',
          ...(known.id!==undefined&&known.id!==null?{missingMoveId:known.id}:{}),
          reason:'Ultimascelta richiede che tutte le altre mosse conosciute siano già riuscite.'
        };
      }
    }
  }

  return {status:'allowed'};
}

/**
 * Pure port of pokelar_battle_closeout_attempt (public/api/battle_closeout_moves.php:69-83).
 */
export function recordCloseoutAttempt(opts:{
  state:Pick<CloseoutUsageState,'round'|'closeout'>;
  source:Pick<CloseoutRestrictionMember,'pokemonId'>|null|undefined;
  pending:CloseoutAttemptPending;
  rules:CloseoutRestrictionRules;
}):CloseoutAttemptResult{
  const {state,source,pending,rules}=opts;
  const nextCloseout=cloneCloseoutMap(state.closeout);

  const pid=source?.pokemonId??0;
  if(!pid){
    return {
      applied:false,
      skippedReason:'no_pokemon_id',
      pokemonId:null,
      nextCloseout,
      nextRecord:null,
      attemptedSlug:null,
      lastMiss:null,
      actionRound:null,
      echoBefore:0,
      echoAfter:null,
      consumed:[]
    };
  }
  if(pending.counted){
    const existing=nextCloseout[String(pid)]??null;
    return {
      applied:false,
      skippedReason:'already_counted',
      pokemonId:pid,
      nextCloseout,
      nextRecord:existing,
      attemptedSlug:null,
      lastMiss:null,
      actionRound:null,
      echoBefore:existing?.echo??0,
      echoAfter:existing?.echo??null,
      consumed:[]
    };
  }

  const idKey=String(pid);
  const entry:CloseoutRestrictionRecord=nextCloseout[idKey]??{};
  const consumed:CloseoutConsumedModifier[]=[];
  const slug=rules.slug?String(rules.slug):'';
  if(slug){
    entry.attempted={...(entry.attempted??{}),[slug]:state.round};
  }

  const hasRoll=pending.roll!==undefined&&pending.roll!==null;
  const lastMiss=hasRoll&&!pending.roll!.passed;
  entry.lastMiss=lastMiss;
  entry.actionRound=state.round;

  const echoBefore=entry.echo??0;
  let echoAfter:number|null;
  if(slug==='echoed-voice'){
    echoAfter=echoBefore+1;
    entry.echo=echoAfter;
  }else{
    if(Object.hasOwn(entry,'echo')){
      consumed.push('echo');
    }
    delete entry.echo;
    echoAfter=null;
  }

  const move=pending.move??{};
  const support=isSupportMove({category:move.category??undefined});
  if(!support){
    if(Object.hasOwn(entry,'laserFocus')&&entry.laserFocus!==undefined){
      consumed.push('laserFocus');
    }
    if(Object.hasOwn(entry,'electrify')&&entry.electrify!==undefined){
      consumed.push('electrify');
    }
    delete entry.laserFocus;
    delete entry.electrify;
  }

  if(
    entry.electricCharge&&
    !support&&
    (Boolean(move.closeoutElectricCharge)||typeKey(String(move.type??''))==='electric')
  ){
    consumed.push('electricCharge');
    delete entry.electricCharge;
  }

  nextCloseout[idKey]=entry;
  return {
    applied:true,
    skippedReason:null,
    pokemonId:pid,
    nextCloseout,
    nextRecord:entry,
    attemptedSlug:slug||null,
    lastMiss,
    actionRound:state.round,
    echoBefore,
    echoAfter,
    consumed
  };
}

/**
 * Pure helper mirroring battle_routes.php:4810-4813 so successful moves
 * feeding Ultimascelta (allOtherMoves) are recorded without mutating state.
 */
export function recordCloseoutSuccess(opts:{
  closeout:CloseoutRestrictionMap|undefined;
  source:Pick<CloseoutRestrictionMember,'pokemonId'>|null|undefined;
  hasVictim:boolean;
  move:Pick<CloseoutRestrictionMove,'id'>|null|undefined;
  stagedDamage?:{details?:{effect?:number|null}}|null;
}):CloseoutSuccessResult{
  const nextCloseout=cloneCloseoutMap(opts.closeout);
  const pid=opts.source?.pokemonId??0;
  const moveId=opts.move?.id;
  if(
    !opts.move||
    !pid||
    !opts.hasVictim||
    moveId===undefined||
    moveId===null||
    (opts.stagedDamage&&opts.stagedDamage.details?.effect===null)
  ){
    return {applied:false,nextCloseout,pokemonId:pid||null,moveKey:null};
  }
  const idKey=String(pid);
  const moveKey=String(moveId);
  const entry=nextCloseout[idKey]??{};
  entry.successful={...(entry.successful??{}),[moveKey]:true};
  nextCloseout[idKey]=entry;
  return {applied:true,nextCloseout,pokemonId:pid,moveKey};
}
