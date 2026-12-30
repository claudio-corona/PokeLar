// Pure TypeScript port of the validation & planning core of public/api/battle_disobedience.php.
// Zero DB/PDO/network/RNG access and zero input mutation.

import {ledgerKind} from './battle-routes-helpers.ts';

export function disobedienceLevel(rank:number|null,owner:number|null){
  if(rank===null||owner===null)return null;
  return rank<=owner?'none':rank===owner+1?'low':'high';
}

export type DisobedienceLevel='none'|'low'|'high'|string;

export type DisobedienceMove={
  id?:string|number;
  name?:string;
  isLearned?:boolean;
  [key:string]:unknown;
};

export type DisobedienceParticipant={
  key:string;
  trainerId:number;
  active?:boolean;
  readyRound?:number;
};

export type DisobediencePokemon={
  name:string;
  nature?:string|null;
  hpCurrent?:number;
  moves?:readonly DisobedienceMove[];
};

export type DisobediencePendingEntry={
  id:string;
  key:string;
  trainerId:number;
  kind:string;
  label?:string;
  note?:string;
  targets?:readonly string[];
  reactionTo?:string|null;
  move?:DisobedienceMove|null;
  roll?:{passed?:boolean};
  damageByTarget?:Readonly<Record<string,unknown>>;
  responsesByTarget?:Readonly<Record<string,unknown>>;
  disobedience?:{
    level:DisobedienceLevel;
    nature:string|null;
    requestedKind:string;
    round:number;
    turn:number;
  };
  requestedBody?:Record<string,unknown>;
  actionKey?:string;
  actionCharges?:readonly unknown[];
};

export type DisobedienceState={
  round:number;
  turnSequence?:number;
  obedience?:Readonly<Record<string,boolean>>;
  pending:Readonly<Record<string,DisobediencePendingEntry>>;
  participants?:Readonly<Record<string,Omit<DisobedienceParticipant,'trainerId'>&{trainerId:number|null}>>;
};

export type DisobedienceRequestPlan=
  |{status:'obey'}
  |{status:'blocked';reason:string}
  |{status:'pending';entry:DisobediencePendingEntry;logLabel:string;level:DisobedienceLevel};

export type DisobedienceDecisionPlan=
  |{ok:false;code:400|403;reason:string}
  |{
    ok:true;
    choice:'lose';
    removePendingId:string;
    attackToNoDefense?:{attackId:string;targetKey:string};
    logEntry:Record<string,unknown>;
  }
  |{
    ok:true;
    choice:'execute'|'replace';
    removePendingId:string;
    actor:{role:'trainer'|'master';trainerId?:number};
    order:Record<string,unknown>;
    isMasterReplacement:boolean;
  };

export function planDisobedienceRequest(opts:{
  level:DisobedienceLevel;
  state:DisobedienceState;
  participant:DisobedienceParticipant;
  pokemon:DisobediencePokemon;
  body:Record<string,unknown>;
  requestId:string;
  hasPendingResponses?:boolean;
}):DisobedienceRequestPlan{
  const {level,state,participant,pokemon,body,requestId,hasPendingResponses=false}=opts;
  const key=participant.key;
  if(level==='low'&&!Object.prototype.hasOwnProperty.call(state.obedience??{},key)){
    return {status:'blocked',reason:'Effettua prima la prova di Lealtà: il risultato non è ancora disponibile.'};
  }
  if(level!=='high'&&(level!=='low'||state.obedience?.[key]!==false)){
    return {status:'obey'};
  }
  if((pokemon.hpCurrent??0)<=0||(participant.readyRound??0)>state.round){
    return {status:'blocked',reason:'Il Pokémon non può agire.'};
  }
  const reaction=body.reactionTo??null;
  for(const pending of Object.values(state.pending)){
    if(pending.key===key&&pending.kind==='disobedience'&&(pending.reactionTo??null)===reaction){
      return {status:'blocked',reason:'Questo ordine è già in attesa del Master.'};
    }
  }
  const kind=String(body.kind??'');
  let move:DisobedienceMove|null=null;
  if(kind==='move'||kind==='clash'||kind==='specialClash'){
    move=(pokemon.moves??[]).find((m)=>m.id===body.moveId&&Boolean(m.isLearned))??null;
    if(!move||move.id==null) return {status:'blocked',reason:'Seleziona una mossa appresa.'};
  }
  if(reaction!==null){
    if(typeof reaction!=='string') return {status:'blocked',reason:'Reazione non valida.'};
    const attack=state.pending[reaction];
    if(!attack||attack.kind==='disobedience'){
      return {status:'blocked',reason:'Questa reazione non è più disponibile.'};
    }
    if(
      (kind==='evade'||kind==='clash'||kind==='specialClash')&&
      (
        attack.kind!=='move'||
        !attack.roll?.passed||
        !(attack.targets??[]).includes(key)||
        Boolean(attack.damageByTarget&&Object.prototype.hasOwnProperty.call(attack.damageByTarget,key))||
        Boolean(attack.responsesByTarget&&Object.prototype.hasOwnProperty.call(attack.responsesByTarget,key))||
        hasPendingResponses
      )
    ){
      return {status:'blocked',reason:'Questa difesa non è più disponibile.'};
    }
  }
  const moveName=move?.name??kind;
  const label=`Disobbedienza · ${pokemon.name} · ${moveName}`;
  const note=typeof body.note==='string'?body.note.trim().slice(0,500):'';
  const targets=Array.isArray(body.targets)?[...body.targets.map(String)]:[];
  const entry:DisobediencePendingEntry={
    id:requestId,
    key,
    trainerId:Math.trunc(participant.trainerId),
    kind:'disobedience',
    label,
    note,
    targets,
    reactionTo:reaction as string|null,
    move:move?{...move}:null,
    disobedience:{
      level,
      nature:pokemon.nature??null,
      requestedKind:kind,
      round:state.round,
      turn:state.turnSequence??0,
    },
    requestedBody:{...body},
    actionKey:key,
    actionCharges:[],
  };
  return {
    status:'pending',
    entry,
    logLabel:`${label} · rifiuta l’ordine, in attesa del Master`,
    level,
  };
}

export function planDisobedienceDecision(opts:{
  state:DisobedienceState;
  actorRole:string|null|undefined;
  body:Record<string,unknown>;
}):DisobedienceDecisionPlan{
  const {state,actorRole,body}=opts;
  if(actorRole!=='master') return {ok:false,code:403,reason:'Decisione riservata al Master.'};
  const pendingId=typeof body.pendingId==='string'?body.pendingId:null;
  const pending=pendingId?state.pending[pendingId]:undefined;
  if(!pending||pending.kind!=='disobedience'||!pending.disobedience||!pendingId){
    return {ok:false,code:400,reason:'Richiesta di disobbedienza non disponibile.'};
  }
  const participant=state.participants?.[pending.key];
  if(
    !participant||
    !participant.active||
    pending.disobedience.round!==state.round||
    (!pending.reactionTo&&pending.disobedience.turn!==(state.turnSequence??0))
  ){
    return {ok:false,code:400,reason:'L’ordine non è più valido.'};
  }
  const choice=body.choice;
  if(choice!=='execute'&&choice!=='replace'&&choice!=='lose'){
    return {ok:false,code:400,reason:'Scegli la decisione del Master.'};
  }
  if(choice==='lose'){
    let attackToNoDefense:{attackId:string;targetKey:string}|undefined;
    if(pending.reactionTo){
      const attack=state.pending[pending.reactionTo];
      if(!attack||Boolean(attack.responsesByTarget&&Object.prototype.hasOwnProperty.call(attack.responsesByTarget,participant.key))){
        return {ok:false,code:400,reason:'Questa reazione non è più disponibile.'};
      }
      if((attack.targets??[]).includes(participant.key)){
        attackToNoDefense={attackId:pending.reactionTo,targetKey:participant.key};
      }
    }
    return {
      ok:true,
      choice:'lose',
      removePendingId:pendingId,
      attackToNoDefense,
      logEntry:{
        kind:'resolve',
        label:`${pending.label??'Disobbedienza'} · il Master fa perdere l’azione`,
        public:true,
        key:participant.key,
        trainerId:pending.trainerId,
        decision:'confirm',
        countsAction:true,
        actionKey:participant.key,
        actionCost:1,
        actionKind:ledgerKind(pending.disobedience.requestedKind),
        actionMoveId:pending.move?.id??null,
        actionTargets:[...(pending.targets??[])],
        actionTurn:state.turnSequence??0,
        actionReaction:Boolean(pending.reactionTo),
        disobedienceDecision:'lose',
      },
    };
  }
  const rawOrder=choice==='replace'?body.replacement:pending.requestedBody;
  if(!rawOrder||typeof rawOrder!=='object'||Array.isArray(rawOrder)){
    return {ok:false,code:400,reason:'Configura l’azione sostitutiva.'};
  }
  const order:Record<string,unknown>={...(rawOrder as Record<string,unknown>),key:participant.key};
  if(pending.reactionTo) order.reactionTo=pending.reactionTo;
  const actor=choice==='execute'
    ?{role:'trainer' as const,trainerId:pending.trainerId}
    :{role:'master' as const};
  return {
    ok:true,
    choice,
    removePendingId:pendingId,
    actor,
    order,
    isMasterReplacement:choice==='replace',
  };
}
