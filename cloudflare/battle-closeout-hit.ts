import {BATTLE_CONDITIONS,statusKeyFromLabel,TYPE_CHART,typeKey} from './battle-rules.ts';
import {
  battleCloseoutMode,
  battleIsClosePhysical,
  type ProtectionActor,
  type ProtectionMoveRef,
  type ProtectionMoveRules
} from './battle-protection.ts';

/**
 * Pure TypeScript port of closeoutHit planning and lifecycle helpers from
 * public/api/battle_closeout_moves.php (all 54 closeoutHit modes, including
 * arm/trigger for Bide and Shell Trap, Venom Drench, Encore capture, Sleep
 * Talk options and roll-outcome resolution).
 *
 * No D1, R2, network, filesystem or implicit RNG access. Never mutates inputs.
 * Random selections (randomBoost, conversion2, sleepTalk) accept optional
 * deterministic selector callbacks and fall back to index 0.
 */

export const CLOSEOUT_HIT_MODES=[
  'willOne','willThree','grounded','growth','transform','clearBurn','transferConditions',
  'chargeElectric','normalElectric','airborne','noDodge','airborneNoDodge','sacrifice','statPenalty',
  'halfHpPower','halfHpAll','strengthKo','freezeDry','fireWeakness','extraDodges','minimize',
  'present','perish','pollen','lifeDew','endure','foresight','autotomize','randomBoost',
  'minimumStat','electrify','lockOn','mindReader','laserFocus','glaive','jealousy',
  'venomDrench','uproar','destiny','miracleEye','clearEvade','nightmare','curse',
  'conversion2','powder','rage','grudge','upperHand','futureSight','physicalShell',
  'bide','shellTrap','encore','sleepTalk'
] as const;

export type CloseoutHitMode=(typeof CLOSEOUT_HIT_MODES)[number];

export const CLOSEOUT_HIT_HOOK_MODES=[
  'sacrifice','freezeDry','upperHand','futureSight','physicalShell',
  'bide','shellTrap','encore','sleepTalk'
] as const;

export type CloseoutHitHookMode=(typeof CLOSEOUT_HIT_HOOK_MODES)[number];

/** Mirror of POKELAR_V6_AILMENTS from public/api/battle_moves_v6.php. */
export const CLOSEOUT_V6_AILMENTS=[
  'burn','majorBurn','severeBurn','freeze','paralysis','poison','toxic','sleep'
] as const;

const CLOSEOUT_HIT_MODE_SET=new Set<string>(CLOSEOUT_HIT_MODES);
const CLOSEOUT_HOOK_MODE_SET=new Set<string>(CLOSEOUT_HIT_HOOK_MODES);

export function isCloseoutHitMode(value:unknown):value is CloseoutHitMode{
  return typeof value==='string'&&CLOSEOUT_HIT_MODE_SET.has(value);
}

const RANDOM_BOOST_LABELS:Readonly<Record<string,string>>={
  str:'Forza',
  dex:'Destrezza',
  spe:'Speciale',
  defense:'Difesa',
  specialDefense:'Difesa speciale',
  accuracyDice:'Precisione',
  evasion:'Schivata'
};

const MINIMUM_STAT_LABELS:Readonly<Record<string,string>>={
  str:'Forza',
  dex:'Destrezza',
  spe:'Speciale',
  defense:'Difesa',
  specialDefense:'Difesa speciale',
  vit:'Vitalità',
  ins:'Intuito',
  tough:'Grinta',
  cool:'Classe',
  beauty:'Bellezza',
  cute:'Grazia',
  clever:'Acume'
};

const GROWTH_WEATHERS=new Set(['sole-cocente','desertico']);
const BURN_CONDITIONS=['burn','majorBurn','severeBurn'] as const;

function splitTypes(raw:string|null|undefined):string[]{
  const seen=new Set<string>();
  const out:string[]=[];
  for(const token of String(raw??'').split(/[\s/,;|]+/u)){
    const key=typeKey(token);
    if(key&&!seen.has(key)){
      seen.add(key);
      out.push(key);
    }
  }
  return out;
}

function splitStatuses(raw:string|null|undefined):string[]{
  const out:string[]=[];
  for(const token of String(raw??'').split(/\s*[,;|/]\s*/u)){
    const trimmed=token.trim();
    if(!trimmed)continue;
    out.push(statusKeyFromLabel(trimmed));
  }
  return out;
}

function pickIndex(length:number,selector?:(length:number)=>number):number{
  if(length<=0)return 0;
  const raw=selector?selector(length):0;
  if(!Number.isFinite(raw))return 0;
  const idx=Math.trunc(raw);
  return idx<0?0:idx>=length?length-1:idx;
}

export type CloseoutHitMember={
  key:string;
  team?:string;
  pokemonId:number;
  active?:boolean;
  name?:string;
};

export type CloseoutHitCard={
  dbId?:number;
  hpCurrent:number;
  hpMax:number;
  loyalty?:number;
  types?:string;
  statusCondition?:string;
  willCurrent?:number;
  stats?:Readonly<Record<string,number>>;
  derived?:Readonly<Record<string,number>>;
  socialStats?:Readonly<Record<string,number>>;
  moves?:readonly {id:number;moveId?:number;name:string;isLearned?:boolean}[];
  _battleRaisedAttributes?:number;
};

export type CloseoutHitPending={
  id:string;
  key:string;
  targets?:readonly string[];
  originalTargets?:readonly string[];
  reactionTo?:string|null;
  move?:ProtectionMoveRef&{
    id?:number;
    closeoutPreparation?:string;
    closeoutRelease?:boolean;
    closeoutBidePool?:number;
    [key:string]:unknown;
  };
  responseByTarget?:unknown;
  responsesByTarget?:unknown;
  counted?:boolean;
  accuracyLocked?:boolean;
  [key:string]:unknown;
};

export type CloseoutHitState={
  round:number;
  weather?:string|null;
  participants?:Readonly<Record<string,CloseoutHitMember>>;
  combatEffects?:Readonly<Record<string,{switchGeneration?:number}>>;
  closeout?:Readonly<Record<string,Readonly<Record<string,unknown>>>>;
  statEffects?:Readonly<Record<string,Readonly<Record<string,{up?:{source?:string}}>>>>;
  pending?:Readonly<Record<string,{reactionTo?:string|null}>>;
};

export type CloseoutHitEffect=
  |{kind:'setWill';targetKey:string;value:number;clearWillState:boolean}
  |{kind:'sacrifice';targetKey:string;pokemonId:number}
  |{kind:'rollDie';label:string;pool:number;purpose:'present'|'curse'|'halfHpPower'|'halfHpAll'}
  |{kind:'hpDelta';targetKey:string;pokemonId:number;delta:number;ignoreProtection:boolean}
  |{kind:'fieldHeal';targetKey:string;pokemonId:number;amount:number}
  |{kind:'fieldSpend';targetKey:string}
  |{kind:'statMove';targetKey:string;stat:string;delta:number;positive:boolean;label:string;penalty:number;replacePriorSource?:string}
  |{kind:'cureStatus';targetKey:string;condition:string}
  |{kind:'extraStatus';targetKey:string;sourceKey:string;conditionLabel:string;chanceDice:number;moveId:number|null;clearSourceConditionOnApply?:string}
  |{kind:'venomDrench';targetKey:string;sourceKey:string}
  |{kind:'changeType';pokemonId:number;replace:string;candidates:string[]}
  |{kind:'transform';sourceKey:string;targetKey:string;copyAbilities:false}
  |{kind:'encore';targetKey:string}
  |{kind:'hook';mode:CloseoutHitHookMode;parentHasReaction?:boolean};

export type CloseoutHitPlan=
  |{status:'noop'}
  |{status:'error';reason:string}
  |{
    status:'ok';
    mode:CloseoutHitMode;
    hookOnly:boolean;
    sourcePatches:Record<string,unknown>;
    targetPatches:Record<string,unknown>;
    sourceUnsets:string[];
    targetUnsets:string[];
    allyLifeDewIds:number[];
    fieldPatches:Record<string,unknown>;
    notes:string[];
    effects:CloseoutHitEffect[];
  };

export type CloseoutHitInput={
  state:CloseoutHitState;
  rules:ProtectionMoveRules&{id?:number;name_it?:string};
  source:CloseoutHitMember;
  target:CloseoutHitMember;
  user:CloseoutHitCard;
  victim:CloseoutHitCard;
  /** Optional live stats snapshot for minimumStat/jealousy. Falls back to user/victim. */
  liveUser?:CloseoutHitCard;
  liveVictim?:CloseoutHitCard;
  /** Optional weather resolved for the user (pokelar_battle_weather). Falls back to state.weather. */
  userWeather?:string|null;
  /** Optional pending reaction id for upperHand check. */
  pendingReactionTo?:string|null;
  /** Optional deterministic selector (length) => index for randomBoost and conversion2. */
  pick?:(length:number)=>number;
};

/**
 * Pure non-mutating planner for all 54 `closeoutHit` modes from
 * public/api/battle_closeout_moves.php and its hook call sites in battle_routes.php.
 */
export function planCloseoutHit(input:CloseoutHitInput):CloseoutHitPlan{
  const rawMode=battleCloseoutMode(input.rules,'closeoutHit');
  if(!isCloseoutHitMode(rawMode))return {status:'noop'};
  const mode=rawMode;
  const {state,rules,source,target,user,victim}=input;
  const round=state.round;
  const id=source.pokemonId;
  const other=target.pokemonId;
  const srcKey=String(id);
  const tgtKey=String(other);
  const srcCloseout=(state.closeout&&Object.hasOwn(state.closeout,srcKey)?state.closeout[srcKey]:{})??{};
  const tgtCloseout=(state.closeout&&Object.hasOwn(state.closeout,tgtKey)?state.closeout[tgtKey]:{})??{};
  const moveName=String(rules.name_it??'');
  const moveId=typeof rules.id==='number'?rules.id:null;

  const sourcePatches:Record<string,unknown>={};
  const targetPatches:Record<string,unknown>={};
  const sourceUnsets:string[]=[];
  const targetUnsets:string[]=[];
  const allyLifeDewIds:number[]=[];
  const fieldPatches:Record<string,unknown>={};
  const notes:string[]=[];
  const effects:CloseoutHitEffect[]=[];

  switch(mode){
    case 'willOne':{
      const will=victim.willCurrent??0;
      const after=Math.min(1,will);
      effects.push({kind:'setWill',targetKey:target.key,value:after,clearWillState:true});
      notes.push(`Volontà residua: ${after}`);
      break;
    }
    case 'willThree':{
      const will=victim.willCurrent??0;
      const after=Math.max(0,will-3);
      effects.push({kind:'setWill',targetKey:target.key,value:after,clearWillState:false});
      notes.push(`Volontà residua: ${after}`);
      break;
    }
    case 'extraDodges':
      sourcePatches.extraDodges=true;
      break;
    case 'minimize':
      sourcePatches.extraDodges=true;
      sourcePatches.minimized=true;
      sourcePatches.halfWeight=true;
      break;
    case 'autotomize':
      sourcePatches.halfWeight=true;
      effects.push({
        kind:'statMove',
        targetKey:source.key,
        stat:'dex',
        delta:2,
        positive:true,
        label:'Destrezza',
        penalty:0
      });
      break;
    case 'perish':
      if(!Object.hasOwn(tgtCloseout,'perishAt')||tgtCloseout.perishAt===undefined||tgtCloseout.perishAt===null){
        targetPatches.perishAt=round+3;
      }
      break;
    case 'foresight':{
      const prev=tgtCloseout.identifiedBy&&typeof tgtCloseout.identifiedBy==='object'
        ?{...(tgtCloseout.identifiedBy as Record<string,boolean>)}
        :{};
      prev[srcKey]=true;
      targetPatches.identifiedBy=prev;
      break;
    }
    case 'endure':
      sourcePatches.endure={round,consumedTurn:null};
      break;
    case 'present':
      if(victim.hpCurrent>0){
        effects.push({kind:'rollDie',label:moveName,pool:1,purpose:'present'});
      }
      break;
    case 'lifeDew':{
      const until=typeof srcCloseout.lifeDewUntil==='number'?srcCloseout.lifeDewUntil:0;
      if(until<round){
        effects.push({kind:'fieldSpend',targetKey:source.key});
        sourcePatches.lifeDewUntil=round+3;
        for(const ally of Object.values(state.participants??{})){
          if(ally.team===source.team&&ally.active&&ally.pokemonId){
            const allyKey=String(ally.pokemonId);
            const allyRecord=state.closeout&&Object.hasOwn(state.closeout,allyKey)?state.closeout[allyKey]:{};
            if(!allyRecord||allyRecord.lifeDew===undefined||allyRecord.lifeDew===null){
              allyLifeDewIds.push(ally.pokemonId);
            }
          }
        }
      }
      break;
    }
    case 'pollen':
      if(source.team===target.team){
        effects.push({kind:'fieldSpend',targetKey:source.key});
        effects.push({kind:'fieldHeal',targetKey:target.key,pokemonId:other,amount:2});
      }
      break;
    case 'nightmare':
      targetPatches.nightmare=true;
      break;
    case 'powder':
      targetPatches.powder=true;
      break;
    case 'rage':
      sourcePatches.rageRound=round;
      break;
    case 'grudge':
      effects.push({kind:'setWill',targetKey:target.key,value:0,clearWillState:true});
      targetPatches.grudgeDifficulty=1;
      effects.push({kind:'sacrifice',targetKey:source.key,pokemonId:id});
      break;
    case 'curse':{
      const types=splitTypes(user.types);
      if(!types.includes('ghost')){
        return {status:'error',reason:'Questa versione di Maledizione richiede il tipo Spettro.'};
      }
      const pool=Math.trunc(user.hpCurrent/2);
      if(pool>0){
        effects.push({kind:'rollDie',label:moveName,pool,purpose:'curse'});
      }
      targetPatches.curse=true;
      break;
    }
    case 'conversion2':{
      const last=typeof srcCloseout.lastIncomingType==='string'?srcCloseout.lastIncomingType:'';
      const candidates=Object.entries(TYPE_CHART)
        .filter(([,entry])=>entry.resist.includes(last))
        .map(([key])=>key);
      if(candidates.length===0){
        return {status:'error',reason:'Conversione2 richiede una mossa subita con un tipo resistibile.'};
      }
      const old=splitTypes(user.types);
      const chosen=candidates[pickIndex(candidates.length,input.pick)];
      const nextTypes=old.length>0?[chosen,...old.slice(1)]:[chosen];
      const unique=[...new Set(nextTypes)];
      effects.push({
        kind:'changeType',
        pokemonId:id,
        replace:unique.join('/'),
        candidates
      });
      break;
    }
    case 'electrify':
      targetPatches.electrify=true;
      break;
    case 'lockOn':
      sourcePatches.lockOn=true;
      break;
    case 'mindReader':{
      const prev=srcCloseout.mindReader&&typeof srcCloseout.mindReader==='object'
        ?{...(srcCloseout.mindReader as Record<string,boolean>)}
        :{};
      prev[tgtKey]=true;
      sourcePatches.mindReader=prev;
      break;
    }
    case 'laserFocus':
      sourcePatches.laserFocus=true;
      break;
    case 'glaive':
      sourcePatches.glaive=true;
      break;
    case 'destiny':
      sourcePatches.destiny=round;
      break;
    case 'miracleEye':
      sourcePatches.miracleEye=true;
      break;
    case 'clearEvade':
      targetUnsets.push('extraDodges','minimized');
      break;
    case 'uproar':
      fieldPatches.uproar=round;
      for(const member of Object.values(state.participants??{})){
        if(member.active&&member.pokemonId){
          effects.push({kind:'cureStatus',targetKey:member.key,condition:'sleep'});
        }
      }
      break;
    case 'jealousy':{
      const live=input.liveVictim??victim;
      if((live._battleRaisedAttributes??0)>0){
        effects.push({
          kind:'extraStatus',
          targetKey:target.key,
          sourceKey:source.key,
          conditionLabel:BATTLE_CONDITIONS.burn.label,
          chanceDice:0,
          moveId
        });
      }
      break;
    }
    case 'venomDrench':
      targetPatches.venomDrench={round,source:source.key};
      effects.push({kind:'venomDrench',targetKey:target.key,sourceKey:source.key});
      break;
    case 'randomBoost':{
      const keys=Object.keys(RANDOM_BOOST_LABELS);
      const stat=keys[pickIndex(keys.length,input.pick)];
      const prior=typeof srcCloseout.randomBoost==='string'?srcCloseout.randomBoost:undefined;
      const priorSource=prior?state.statEffects?.[source.key]?.[prior]?.up?.source:undefined;
      sourcePatches.randomBoost=stat;
      effects.push({
        kind:'statMove',
        targetKey:source.key,
        stat,
        delta:1,
        positive:true,
        label:RANDOM_BOOST_LABELS[stat],
        penalty:0,
        ...(prior&&priorSource===moveName?{replacePriorSource:prior}:{})
      });
      break;
    }
    case 'minimumStat':{
      const live=input.liveUser??user;
      // PHP array union preserves the first value and the insertion order on ties.
      const candidates:Array<[string,number]>=[];
      const seen=new Set<string>();
      for(const row of [live.stats,live.derived,live.socialStats]){
        for(const [stat,value] of Object.entries(row??{})){
          if(!seen.has(stat)&&Object.hasOwn(MINIMUM_STAT_LABELS,stat)&&Number.isFinite(value)){
            candidates.push([stat,value]);
            seen.add(stat);
          }
        }
      }
      if(candidates.length===0)break;
      const maxVal=Math.max(...candidates.map(([,v])=>v));
      if(maxVal>=6)break;
      candidates.sort((a,b)=>a[1]-b[1]);
      const chosen=candidates[0][0];
      effects.push({
        kind:'statMove',
        targetKey:source.key,
        stat:chosen,
        delta:2,
        positive:true,
        label:MINIMUM_STAT_LABELS[chosen],
        penalty:0
      });
      break;
    }
    case 'transform':
      effects.push({kind:'transform',sourceKey:source.key,targetKey:target.key,copyAbilities:false});
      break;
    case 'grounded':
      targetPatches.grounded=true;
      break;
    case 'airborne':
      targetPatches.airborne=true;
      break;
    case 'noDodge':
      targetPatches.noDodge=true;
      break;
    case 'airborneNoDodge':{
      const until=typeof tgtCloseout.airborneUntil==='number'?tgtCloseout.airborneUntil:0;
      if(until<round){
        targetPatches.airborneUntil=round+1;
      }
      break;
    }
    case 'fireWeakness':
      targetPatches.fireWeakness=true;
      effects.push({
        kind:'statMove',
        targetKey:target.key,
        stat:'dex',
        delta:-1,
        positive:false,
        label:'Destrezza',
        penalty:0
      });
      break;
    case 'growth':{
      const weather=input.userWeather===undefined?state.weather:input.userWeather;
      const amount=GROWTH_WEATHERS.has(weather??'')?2:1;
      effects.push({
        kind:'statMove',
        targetKey:source.key,
        stat:'str',
        delta:amount,
        positive:true,
        label:'Forza',
        penalty:0
      });
      effects.push({
        kind:'statMove',
        targetKey:source.key,
        stat:'spe',
        delta:amount,
        positive:true,
        label:'Speciale',
        penalty:0
      });
      break;
    }
    case 'statPenalty':
      effects.push({
        kind:'statMove',
        targetKey:target.key,
        stat:'accuracySuccesses',
        delta:-5,
        positive:false,
        label:'Precisione',
        penalty:0
      });
      break;
    case 'strengthKo':
      if(victim.hpCurrent<=0){
        effects.push({
          kind:'statMove',
          targetKey:source.key,
          stat:'str',
          delta:2,
          positive:true,
          label:'Forza',
          penalty:0
        });
      }
      break;
    case 'clearBurn':
      for(const burn of BURN_CONDITIONS){
        effects.push({kind:'cureStatus',targetKey:target.key,condition:burn});
      }
      break;
    case 'chargeElectric':
      sourcePatches.electricCharge=true;
      break;
    case 'normalElectric':
      sourcePatches.normalElectric=true;
      break;
    case 'halfHpPower':{
      const pool=Math.trunc(user.hpCurrent/2);
      if(pool>0){
        effects.push({kind:'rollDie',label:moveName,pool,purpose:'halfHpPower'});
      }
      effects.push({
        kind:'statMove',
        targetKey:source.key,
        stat:'str',
        delta:3,
        positive:true,
        label:'Forza',
        penalty:0
      });
      break;
    }
    case 'halfHpAll':{
      const pool=Math.trunc(user.hpMax/2);
      if(pool>0){
        effects.push({kind:'rollDie',label:moveName,pool,purpose:'halfHpAll'});
      }
      const stats:Array<[string,string]>=[
        ['str','Forza'],
        ['dex','Destrezza'],
        ['spe','Speciale'],
        ['defense','Difesa'],
        ['specialDefense','Difesa speciale']
      ];
      for(const [stat,label] of stats){
        effects.push({
          kind:'statMove',
          targetKey:source.key,
          stat,
          delta:1,
          positive:true,
          label,
          penalty:0
        });
      }
      break;
    }
    case 'transferConditions':{
      const present=new Set(splitStatuses(user.statusCondition));
      for(const status of CLOSEOUT_V6_AILMENTS){
        if(!present.has(status))continue;
        effects.push({
          kind:'extraStatus',
          targetKey:target.key,
          sourceKey:source.key,
          conditionLabel:BATTLE_CONDITIONS[status].label,
          chanceDice:0,
          moveId,
          clearSourceConditionOnApply:status
        });
      }
      break;
    }
    case 'encore':
      effects.push({kind:'encore',targetKey:target.key});
      effects.push({kind:'hook',mode:'encore'});
      break;
    case 'upperHand':{
      const parent=input.pendingReactionTo?state.pending?.[input.pendingReactionTo]:undefined;
      const parentHasReaction=Boolean(parent?.reactionTo);
      if(parentHasReaction){
        effects.push({
          kind:'extraStatus',
          targetKey:target.key,
          sourceKey:source.key,
          conditionLabel:'Tentennamento',
          chanceDice:0,
          moveId
        });
      }
      effects.push({kind:'hook',mode:'upperHand',parentHasReaction});
      break;
    }
    case 'sacrifice':
    case 'freezeDry':
    case 'futureSight':
    case 'physicalShell':
    case 'bide':
    case 'shellTrap':
    case 'sleepTalk':
      effects.push({kind:'hook',mode});
      break;
  }

  return {
    status:'ok',
    mode,
    hookOnly:CLOSEOUT_HOOK_MODE_SET.has(mode),
    sourcePatches,
    targetPatches,
    sourceUnsets,
    targetUnsets,
    allyLifeDewIds,
    fieldPatches,
    notes,
    effects
  };
}

/**
 * Turns a resolved die roll for `present`, `curse`, `halfHpPower`, or `halfHpAll`
 * into concrete HP/heal effects (mirror of lines 260-262, 290-291, 375-376).
 */
export function resolveCloseoutHitRollOutcome(
  purpose:'present'|'curse'|'halfHpPower'|'halfHpAll',
  roll:{faces?:readonly number[];successes?:number},
  target:{key:string;pokemonId:number},
  source:{key:string;pokemonId:number}
):CloseoutHitEffect[]{
  if(purpose==='present'){
    const face=roll.faces?.[0]??0;
    if(face>=4){
      return [{kind:'fieldHeal',targetKey:target.key,pokemonId:target.pokemonId,amount:2}];
    }
    return [{kind:'hpDelta',targetKey:target.key,pokemonId:target.pokemonId,delta:-2,ignoreProtection:false}];
  }
  const damage=Math.max(0,Math.trunc(roll.successes??0));
  if(damage<=0)return [];
  return [{kind:'hpDelta',targetKey:source.key,pokemonId:source.pokemonId,delta:-damage,ignoreProtection:true}];
}

export type CloseoutHeldMoveRecord={
  mode:'bide'|'shellTrap';
  pending:CloseoutHitPending;
  generation:number;
  hits:number;
  loss:number;
};

/** Pure mirror of pokelar_battle_closeout_arm. */
export function planCloseoutHeldMoveArm(
  state:Pick<CloseoutHitState,'closeout'|'combatEffects'>,
  source:Pick<CloseoutHitMember,'key'|'pokemonId'>,
  pending:CloseoutHitPending,
  mode:'bide'|'shellTrap'
):CloseoutHeldMoveRecord|null{
  const key=String(source.pokemonId);
  const existing=state.closeout&&Object.hasOwn(state.closeout,key)
    ?state.closeout[key]?.heldMove
    :undefined;
  if(existing)return null;
  const generation=state.combatEffects?.[source.key]?.switchGeneration??0;
  return {
    mode,
    pending:structuredClone(pending),
    generation,
    hits:0,
    loss:0
  };
}

export type CloseoutHeldMoveTriggerResult=
  |{status:'noop'}
  |{status:'clear'}
  |{status:'update';record:CloseoutHeldMoveRecord}
  |{status:'release';releaseId:string;pending:CloseoutHitPending};

/** Pure mirror of pokelar_battle_closeout_trigger. */
export function planCloseoutHeldMoveTrigger(opts:{
  state:Pick<CloseoutHitState,'closeout'|'combatEffects'|'participants'>;
  source:CloseoutHitMember;
  victim:CloseoutHitMember;
  victimHpCurrent:number;
  impact:CloseoutHitPending;
  impactRules:ProtectionMoveRules;
  attacker:ProtectionActor;
  loss:number;
  /** Optional hpCurrent lookup for the originally chosen target. */
  chosenTargetHpCurrent?:number|null;
  /** Optional catalog shaping transform mirroring pokelar_battle_catalog_move. */
  shapeMove?:(move:NonNullable<CloseoutHitPending['move']>)=>NonNullable<CloseoutHitPending['move']>;
}):CloseoutHeldMoveTriggerResult{
  const {state,source,victim,impact,impactRules,attacker,loss}=opts;
  const key=String(victim.pokemonId);
  const raw=state.closeout&&Object.hasOwn(state.closeout,key)
    ?state.closeout[key]?.heldMove
    :undefined;
  if(!raw||typeof raw!=='object')return {status:'noop'};
  const record=raw as CloseoutHeldMoveRecord;
  const category=String(impact.move?.category??'').toLowerCase();
  if(category==='supporto'||category==='support'||impact.id===record.pending.id){
    return {status:'noop'};
  }
  const currentGen=state.combatEffects?.[victim.key]?.switchGeneration??0;
  if(currentGen!==record.generation){
    return {status:'clear'};
  }
  let nextHits=record.hits;
  let nextLoss=record.loss;
  if(record.mode==='shellTrap'){
    if(!battleIsClosePhysical(impact.move??{},impactRules,attacker)){
      return {status:'noop'};
    }
  }else{
    nextHits+=1;
    nextLoss+=loss;
    if(nextHits<2){
      return {
        status:'update',
        record:{...record,hits:nextHits,loss:nextLoss}
      };
    }
  }
  if(opts.victimHpCurrent<=0){
    return {status:'clear'};
  }
  const cloned=structuredClone(record.pending);
  const originalKey=cloned.targets?.[0]??'';
  const chosen=originalKey?state.participants?.[originalKey]:undefined;
  const chosenAlive=Boolean(chosen?.active)&&(opts.chosenTargetHpCurrent??0)>0;
  const resolvedKey=chosenAlive&&chosen?chosen.key:source.key;
  const move:NonNullable<CloseoutHitPending['move']>=opts.shapeMove
    ?opts.shapeMove({...cloned.move})
    :{...(cloned.move??{})};
  delete move.closeoutPreparation;
  move.closeoutRelease=true;
  if(record.mode==='bide'){
    move.closeoutBidePool=Math.min(100,2*nextLoss);
  }
  const releaseId=`${cloned.id}-rilascio`;
  const pending:CloseoutHitPending={
    ...cloned,
    id:releaseId,
    targets:[resolvedKey],
    originalTargets:[resolvedKey],
    move,
    counted:true,
    accuracyLocked:true
  };
  delete pending.responseByTarget;
  delete pending.responsesByTarget;
  delete pending.reactionTo;
  return {status:'release',releaseId,pending};
}

/** Pure mirror of pokelar_battle_closeout_venom check (returns stat moves or empty). */
export function planCloseoutVenomDrench(
  state:Pick<CloseoutHitState,'round'|'closeout'>,
  member:Pick<CloseoutHitMember,'key'|'pokemonId'>,
  card:Pick<CloseoutHitCard,'statusCondition'>
):{clear:boolean;sourceKey:string|null;effects:CloseoutHitEffect[]}{
  const key=String(member.pokemonId);
  const rec=state.closeout&&Object.hasOwn(state.closeout,key)
    ?state.closeout[key]?.venomDrench as {round?:number;source?:string}|undefined
    :undefined;
  if(!rec||rec.round!==state.round){
    return {clear:false,sourceKey:null,effects:[]};
  }
  const statuses=splitStatuses(card.statusCondition);
  if(!statuses.includes('poison')&&!statuses.includes('toxic')){
    return {clear:false,sourceKey:null,effects:[]};
  }
  const sourceKey=typeof rec.source==='string'?rec.source:null;
  const stats:Array<[string,string]>=[
    ['str','Forza'],
    ['spe','Speciale'],
    ['dex','Destrezza']
  ];
  return {
    clear:true,
    sourceKey,
    effects:stats.map(([stat,label])=>({
      kind:'statMove',
      targetKey:member.key,
      stat,
      delta:-1,
      positive:false,
      label,
      penalty:0
    }))
  };
}

export type CloseoutRoundEvent={
  key?:string;
  countsAction?:boolean;
  decision?:string;
  actionKind?:string;
  actionMoveId?:number|null;
  actionReaction?:boolean;
};

/** Pure mirror of pokelar_battle_closeout_encore. */
export function planCloseoutEncoreSequence(
  previousRoundEvents:readonly CloseoutRoundEvent[],
  targetKey:string,
  currentRound:number,
  existingRecord?:{round?:number;sequence?:readonly {kind:string;move:number|null;reaction:boolean}[]}
):{ok:true;round:number;sequence:{kind:string;move:number|null;reaction:boolean}[];alreadyActive:boolean}|{ok:false}{
  if(existingRecord?.round===currentRound){
    return {
      ok:true,
      round:currentRound,
      sequence:(existingRecord.sequence??[]).map(s=>({...s})),
      alreadyActive:true
    };
  }
  const sequence:{kind:string;move:number|null;reaction:boolean}[]=[];
  for(const event of previousRoundEvents){
    if(event.key!==targetKey||!event.countsAction||event.decision==='cancel')continue;
    sequence.push({
      kind:String(event.actionKind??''),
      move:event.actionMoveId??null,
      reaction:Boolean(event.actionReaction)
    });
  }
  if(sequence.length===0)return {ok:false};
  return {ok:true,round:currentRound,sequence,alreadyActive:false};
}

/** Pure mirror of pokelar_battle_closeout_sleep_options. */
export function planCloseoutSleepTalkOptions(opts:{
  card:Pick<CloseoutHitCard,'moves'>;
  sleepTalkMoveId:number;
  member:Pick<CloseoutHitMember,'team'>;
  participants:Readonly<Record<string,CloseoutHitMember&{hpCurrent?:number}>>;
  pickMove?:(length:number)=>number;
  pickTarget?:(length:number)=>number;
}):{ok:true;move:string;target:string;moveCandidates:string[];targetCandidates:string[]}|{ok:false;reason:string}{
  const moves=(opts.card.moves??[])
    .filter(m=>m.isLearned&&(m.moveId??m.id)!==opts.sleepTalkMoveId)
    .map(m=>m.name);
  const enemies=Object.values(opts.participants)
    .filter(t=>Boolean(t.active)&&Boolean(t.pokemonId)&&t.team!==opts.member.team&&(t.hpCurrent??0)>0)
    .map(t=>t.name??t.key);
  if(moves.length===0||enemies.length===0){
    return {ok:false,reason:'Sonnolalia richiede una mossa conosciuta e un nemico disponibile.'};
  }
  return {
    ok:true,
    move:moves[pickIndex(moves.length,opts.pickMove)],
    target:enemies[pickIndex(enemies.length,opts.pickTarget)],
    moveCandidates:moves,
    targetCandidates:enemies
  };
}
