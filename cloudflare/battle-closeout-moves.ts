import {CLOSEOUT_HIT_MODES} from './battle-closeout-hit.ts';
import {typeKey} from './battle-rules.ts';
import {battleCloseoutMode,type ProtectionMoveRules} from './battle-protection.ts';

/**
 * Pure TypeScript port of validation, dice, pool, partner lookup, and Encore
 * enforcement helpers from public/api/battle_closeout_moves.php.
 *
 * No D1, R2, network, filesystem or RNG access. Never mutates inputs.
 */

export type CloseoutValidationResult=
  |{status:'ok'}
  |{status:'invalid';reason:string};

export type CloseoutFaintRecord={
  id:number;
  round:number;
};

export type CloseoutCounterRecord={
  pool?:number;
  special?:boolean;
};

export type CloseoutEncoreRecord={
  round?:number;
  sequence?:readonly {kind:string;move:number|null;reaction:boolean}[];
};

export type CloseoutPokemonRecord={
  actionRound?:number;
  lastMiss?:boolean;
  loweredRound?:number;
  echo?:number;
  electricCharge?:boolean;
  normalElectric?:boolean;
  laserFocus?:boolean;
  miracleEye?:boolean;
  lockOn?:boolean;
  mindReader?:Record<string,boolean>;
  endure?:{round:number;consumedTurn:number|null};
  venomDrench?:{round:number;source:string};
  identifiedBy?:Record<string,boolean>;
  noDodge?:boolean;
  grounded?:boolean;
  airborne?:boolean;
  airborneUntil?:number;
  fireWeakness?:boolean;
  halfWeight?:boolean;
  perishAt?:number;
  lifeDewUntil?:number;
  lifeDew?:number;
  attempted?:Readonly<Record<string,number>>;
  retaliated?:Readonly<Record<string,boolean>>;
  incoming?:Readonly<Record<string,CloseoutCounterRecord>>;
  encore?:CloseoutEncoreRecord;
};

export type CloseoutPendingAction={
  key:string;
  move?:{closeoutRound?:boolean;closeoutSynchronized?:boolean}|null;
  damageByTarget?:Readonly<Record<string,unknown>>|null;
};

export type CloseoutState={
  round:number;
  terrainType?:string|null;
  closeout?:Readonly<Record<string,CloseoutPokemonRecord>>;
  closeoutFaints?:Readonly<Record<string,readonly CloseoutFaintRecord[]>>;
  participants?:Readonly<Record<string,{team?:string}>>;
  pending?:Readonly<Record<string,CloseoutPendingAction>>;
};

export type CloseoutMember={
  key:string;
  team?:string;
  pokemonId?:number|null;
};

export type CloseoutMoveRef={
  type?:string|null;
  closeoutSynchronized?:boolean;
  closeoutElectricCharge?:boolean;
};

export type CloseoutCard={
  dbId?:number|null;
  hpCurrent?:number|null;
  hpMax?:number|null;
  loyalty?:number|null;
};

export type EncoreCheckResult=
  |{status:'not_active'}
  |{status:'allowed';enforced:boolean}
  |{status:'blocked';reason:string};

const CLOSEOUT_OPTIONS:Readonly<Record<string,readonly (string|number)[]>>={
  sceneAbility:['insomnia','simple','suppress','copy','give','swap','conditionalSuppress'],
  sceneStatExchange:[
    'powerSwap','guardSwap','powerSplit','guardSplit','speedSwap','powerTrick',
    'swapModifiers','copyModifiers','reverseModifiers','stealIncreases'
  ],
  sceneTypeExchange:['copy','randomPrimary','dropFire','dropElectric'],
  moveRestriction:['support','previousRound','knownByOpponent','allOtherMoves'],
  closeoutHit:CLOSEOUT_HIT_MODES,
  closeoutDice:[
    'firstAction','lastMiss','fusionFire','fusionElectric','misty','psychic',
    'lastRespects','lashOut','retaliate','echo','synchronized'
  ],
  closeoutPool:[
    'targetCurrentPlusFour','targetMax','endeavor','targetAttack',
    'knockout','superEffective','lastPhysical','lastSpecial','lastDamage'
  ],
  missRecoil:[4,5],
  immunityBypass:['all','type']
};

function isPlainObject(value:unknown):value is Record<string,unknown>{
  if(value===null||typeof value!=='object'||Array.isArray(value))return false;
  const proto=Object.getPrototypeOf(value);
  return proto===Object.prototype||proto===null;
}

/** Pure port of pokelar_battle_validate_closeout. */
export function validateCloseoutRule(rule:unknown):CloseoutValidationResult{
  if(!isPlainObject(rule)||typeof rule.kind!=='string'){
    return {status:'invalid',reason:'Profilo del completamento mosse non valido.'};
  }
  const keys=Object.keys(rule);
  if(rule.kind==='masterMove'){
    const ok=keys.length===2&&keys[0]==='kind'&&keys[1]==='instruction'&&
      typeof rule.instruction==='string'&&
      rule.instruction.length>=5&&rule.instruction.length<=1000;
    return ok?{status:'ok'}:{status:'invalid',reason:'Profilo del completamento mosse non valido.'};
  }
  if(rule.kind==='unrestrictedReach'||rule.kind==='furiousChain'){
    return keys.length===1&&keys[0]==='kind'
      ?{status:'ok'}
      :{status:'invalid',reason:'Profilo del completamento mosse non valido.'};
  }
  if(!Object.hasOwn(CLOSEOUT_OPTIONS,rule.kind)){
    return {status:'invalid',reason:'Profilo del completamento mosse non valido.'};
  }
  const allowed=CLOSEOUT_OPTIONS[rule.kind];
  const validKeys=keys.every(k=>k==='kind'||k==='mode');
  const mode=rule.mode;
  const validMode=(typeof mode==='string'||typeof mode==='number')&&allowed.includes(mode);
  return validKeys&&validMode
    ?{status:'ok'}
    :{status:'invalid',reason:'Profilo del completamento mosse non valido.'};
}

/** Pure port of pokelar_battle_closeout_dice. */
export function closeoutDiceBonus(
  state:Pick<CloseoutState,'round'|'terrainType'|'closeoutFaints'>&{
    closeout?:Readonly<Record<string,Pick<CloseoutPokemonRecord,
      'actionRound'|'lastMiss'|'attempted'|'loweredRound'|'retaliated'|'echo'|'electricCharge'>>>;
  },
  source:Pick<CloseoutMember,'pokemonId'|'team'>,
  rules:ProtectionMoveRules,
  move:CloseoutMoveRef,
  card:Pick<CloseoutCard,'loyalty'>={}
):number{
  const round=state.round;
  const pid=source.pokemonId??0;
  const pidKey=String(pid);
  const effects=state.closeout&&Object.hasOwn(state.closeout,pidKey)?state.closeout[pidKey]:undefined;
  const hasFusion=(slug:string):boolean=>{
    for(const record of Object.values(state.closeout??{})){
      if((record?.attempted&&Object.hasOwn(record.attempted,slug)?record.attempted[slug]:0)===round)return true;
    }
    return false;
  };
  const team=source.team??'';
  const rawFaints=state.closeoutFaints&&Object.hasOwn(state.closeoutFaints,team)?state.closeoutFaints[team]:[];
  const allies=rawFaints.filter(f=>f.id!==pid);
  const recent=allies.some(f=>f.round>=round-1&&!(effects?.retaliated?.[String(f.id)]));

  let dice=0;
  switch(battleCloseoutMode(rules,'closeoutDice')){
    case 'firstAction': dice=(effects?.actionRound??0)!==round?2:0; break;
    case 'lastMiss': dice=effects?.lastMiss?2:0; break;
    case 'fusionFire': dice=hasFusion('fusion-flare')?4:0; break;
    case 'fusionElectric': dice=hasFusion('fusion-bolt')?4:0; break;
    case 'misty': dice=state.terrainType==='fairy'?4:0; break;
    case 'lastRespects': dice=Math.min(8,2*allies.length); break;
    case 'retaliate': dice=recent?Math.min(5,Math.trunc(Number(card.loyalty??0))):0; break;
    case 'lashOut': dice=(effects?.loweredRound??0)===round?3:0; break;
    case 'synchronized': dice=move.closeoutSynchronized?3:0; break;
    case 'echo': dice=Math.min(8,1+(effects?.echo??0)); break;
    case 'psychic': dice=state.terrainType==='psychic'?2:0; break;
    default: dice=0;
  }

  if((effects?.electricCharge||move.closeoutElectricCharge)&&typeKey(String(move.type??''))==='electric'){
    dice+=2;
  }
  return dice;
}

/** Mirror of pokelar_battle_closeout_counter_pool. */
export function closeoutCounterPool(
  last:CloseoutCounterRecord|null|undefined,
  mode:string
):number|null{
  if(typeof last?.pool!=='number')return null;
  if(mode==='lastPhysical'&&last.special)return null;
  if(mode==='lastSpecial'&&!last.special)return null;
  return last.pool+2;
}

/** Mirror of pokelar_battle_closeout_pool. */
export function closeoutPool(
  state:{closeout?:Readonly<Record<string,Pick<CloseoutPokemonRecord,'incoming'>>>},
  rules:ProtectionMoveRules,
  user:CloseoutCard,
  target:CloseoutCard
):number|null{
  const mode=battleCloseoutMode(rules,'closeoutPool');
  switch(mode){
    case 'targetCurrentPlusFour':
      return typeof target.hpCurrent==='number'?target.hpCurrent+4:null;
    case 'targetMax':
      return typeof target.hpMax==='number'?target.hpMax:null;
    case 'endeavor':
      return typeof target.hpMax==='number'&&typeof user.hpCurrent==='number'
        ?Math.min(10,Math.max(0,target.hpMax-user.hpCurrent))
        :null;
    case 'lastPhysical':
    case 'lastSpecial':
    case 'lastDamage':{
      const userId=String(user.dbId??0);
      const targetId=String(target.dbId??0);
      const last=state.closeout&&Object.hasOwn(state.closeout,userId)
        ?state.closeout[userId]?.incoming?.[targetId]
        :undefined;
      return closeoutCounterPool(last,mode);
    }
    default:
      return null;
  }
}

/** Mirror of pokelar_battle_closeout_partner. */
export function findCloseoutPartner(
  state:Pick<CloseoutState,'pending'|'participants'>,
  member:Pick<CloseoutMember,'key'|'team'>
):string|null{
  for(const [id,action] of Object.entries(state.pending??{})){
    const other=state.participants&&Object.hasOwn(state.participants,action.key)
      ?state.participants[action.key]
      :undefined;
    if(action.key!==member.key&&other?.team===member.team&&
      action.move?.closeoutRound&&!action.move.closeoutSynchronized&&
      (!action.damageByTarget||Object.keys(action.damageByTarget).length===0)){
      return id;
    }
  }
  return null;
}

/** Pure port of pokelar_battle_closeout_enforce_encore. */
export function checkEncoreEnforcement(
  state:Pick<CloseoutState,'round'|'closeout'>,
  member:Pick<CloseoutMember,'pokemonId'>,
  kind:string,
  moveId:number|null,
  hasReaction:boolean,
  override=false
):EncoreCheckResult{
  const pid=String(member.pokemonId??0);
  const record=state.closeout&&Object.hasOwn(state.closeout,pid)?state.closeout[pid]?.encore:undefined;
  const next=record?.sequence?.[0];
  if(!record||record.round!==state.round||!next)return {status:'not_active'};
  if(kind==='noDefense')return {status:'allowed',enforced:false};
  if(override)return {status:'allowed',enforced:true};
  if(kind!==next.kind||moveId!==next.move||Boolean(hasReaction)!==Boolean(next.reaction)){
    return {
      status:'blocked',
      reason:'Ripeti impone la prossima azione del round precedente. Il Master può annotare un’azione divenuta impossibile.'
    };
  }
  return {status:'allowed',enforced:true};
}
