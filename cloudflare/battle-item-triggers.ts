import {
  itemMoveCategory,
  parseHeldProfile,
  type HeldMoveCategory,
  type HeldMoveRef,
  type HeldProfile
} from './battle-held-passives.ts';

/**
 * Pure TypeScript port of capture/teach item trigger validation and evaluation from:
 * - public/api/item_triggers.php
 * - public/api/item-trigger-contracts.json (embedded to avoid filesystem I/O)
 *
 * No D1, R2, network, filesystem or RNG access. All functions return fresh copies
 * without mutating inputs.
 */

export type ItemTriggerKind='capture'|'teach';
export type ItemAnyTriggerKind='held'|ItemTriggerKind;
export type TeachMedium='MT'|'TR';

export type ItemTriggerEffect={kind:string}&Record<string,unknown>;

export type ItemTriggerProfile<T extends ItemTriggerKind=ItemTriggerKind>={
  version:1;
  trigger:T;
  effects:ItemTriggerEffect[];
};

export type AnyItemProfile=HeldProfile|ItemTriggerProfile<'capture'>|ItemTriggerProfile<'teach'>;

export type ItemTriggerParseResult<T extends ItemTriggerKind=ItemTriggerKind>=
  |{status:'absent'}
  |{status:'other_trigger';trigger:string|null}
  |{status:'unsupported';reason:string}
  |{status:'ok';profile:ItemTriggerProfile<T>};

export type ItemDefinitionValidationResult=
  |{status:'absent'}
  |{status:'unsupported';reason:string}
  |{status:'ok';profile:AnyItemProfile};

export type CaptureSealTarget={
  stats?:Readonly<Record<string,unknown>>;
  weightKg?:number|string|null;
};

export type CaptureSealContext={
  weightKg?:number|string|null;
  cave?:boolean;
  night?:boolean;
  [key:string]:unknown;
};

export type CaptureSealDecision=
  |{code:'TARGET_STAT_REQUIRED';stat:string;message:string}
  |{code:'TARGET_WEIGHT_REQUIRED';message:string};

export type CaptureSealResult=
  |{status:'ok';pool:number;guaranteed:boolean;happinessBonus:number}
  |{status:'decision_needed';decision:CaptureSealDecision};

export type TeachMoveRef=HeldMoveRef&{power?:number|string|null};

/** Embedded mirror of public/api/item-trigger-contracts.json (duplicate sealDice:4 deduplicated). */
const ITEM_TRIGGER_CONTRACTS:Readonly<Record<ItemTriggerKind,Readonly<Record<string,readonly Readonly<Record<string,unknown>>[]>>>>={
  capture:{
    guaranteedSeal:[{kind:'guaranteedSeal'}],
    sealDice:[
      {kind:'sealDice',amount:3},
      {kind:'sealDice',amount:4}
    ],
    sealDiceFromTargetStat:[{kind:'sealDiceFromTargetStat',stat:'dex',maxDice:9}],
    sealDiceByWeight:[{kind:'sealDiceByWeight',unit:'kg',per:25,amount:1,maxBonus:5}],
    sealDiceIfContext:[
      {kind:'sealDiceIfContext',context:'cave',amount:4},
      {kind:'sealDiceIfContext',context:'night',amount:5}
    ],
    sealDiceByRound:[{kind:'sealDiceByRound',firstRound:9,step:-2}],
    captureHappiness:[{kind:'captureHappiness',amount:1}]
  },
  teach:{
    teachMove:[
      {kind:'teachMove',medium:'tm',consumeOnLearn:false,requiresMasterMoveChoice:true,moveCategories:['physical','special'],minPower:1,maxPower:3},
      {kind:'teachMove',medium:'tm',consumeOnLearn:false,requiresMasterMoveChoice:true,moveCategories:['physical','special'],minPower:4},
      {kind:'teachMove',medium:'tm',consumeOnLearn:false,requiresMasterMoveChoice:true,moveCategories:['support']},
      {kind:'teachMove',medium:'tr',consumeOnLearn:true,requiresMasterMoveChoice:true,moveCategories:['physical','special'],minPower:1,maxPower:3},
      {kind:'teachMove',medium:'tr',consumeOnLearn:true,requiresMasterMoveChoice:true,moveCategories:['physical','special'],minPower:4},
      {kind:'teachMove',medium:'tr',consumeOnLearn:true,requiresMasterMoveChoice:true,moveCategories:['support']}
    ]
  }
};

function isPlainObject(value:unknown):value is Record<string,unknown>{
  if(value===null||typeof value!=='object'||Array.isArray(value))return false;
  const proto=Object.getPrototypeOf(value);
  return proto===Object.prototype||proto===null;
}

function isStrictInt(value:unknown):value is number{
  return typeof value==='number'&&Number.isInteger(value)&&Number.isSafeInteger(value);
}

function cloneValue<T>(value:T):T{
  if(Array.isArray(value))return value.map(cloneValue) as unknown as T;
  if(isPlainObject(value)){
    const out:Record<string,unknown>={};
    for(const key of Object.keys(value))out[key]=cloneValue(value[key]);
    return out as T;
  }
  return value;
}

function canonicalJson(value:unknown):string{
  if(Array.isArray(value)){
    return `[${value.map(canonicalJson).join(',')}]`;
  }
  if(isPlainObject(value)){
    const keys=Object.keys(value).sort();
    return `{${keys.map(k=>`${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/**
 * Pure port of pokelar_item_contract_matches from public/api/item_triggers.php.
 * Matches exact key sets; arrays must be unique lists matching expected length
 * and values (order-insensitive, matching PHP in_array + count checks).
 */
export function itemContractMatches(effect:unknown,template:Readonly<Record<string,unknown>>):boolean{
  if(!isPlainObject(effect))return false;
  const effectKeys=Object.keys(effect);
  const templateKeys=Object.keys(template);
  if(effectKeys.length!==templateKeys.length||effectKeys.some(k=>!Object.hasOwn(template,k)))return false;

  for(const key of templateKeys){
    const expected=template[key];
    const value=effect[key];
    if(Array.isArray(expected)){
      if(!Array.isArray(value)||value.length!==expected.length)return false;
      const seen=new Set<string>();
      for(const item of value){
        const token=canonicalJson(item);
        if(seen.has(token)||!expected.includes(item))return false;
        seen.add(token);
      }
    }else if(value!==expected){
      return false;
    }
  }
  return true;
}

function effectMatchesTriggerContract(trigger:ItemTriggerKind,effect:Record<string,unknown>):boolean{
  const kind=typeof effect.kind==='string'?effect.kind:'';
  const group=ITEM_TRIGGER_CONTRACTS[trigger];
  if(!Object.hasOwn(group,kind))return false;
  return group[kind].some(template=>itemContractMatches(effect,template));
}

function validateTriggerEffects(
  trigger:ItemTriggerKind,
  parsed:Record<string,unknown>,
  rejectDuplicates:boolean
):{ok:true;profile:ItemTriggerProfile<ItemTriggerKind>}|{ok:false;reason:string}{
  const topKeys=Object.keys(parsed);
  if(parsed.version!==1||topKeys.some(k=>!['version','trigger','effects'].includes(k))||
    !Array.isArray(parsed.effects)||parsed.effects.length===0){
    return {ok:false,reason:'Profilo strumento non supportato.'};
  }
  const seen=new Set<string>();
  const effects:ItemTriggerEffect[]=[];
  for(const entry of parsed.effects){
    if(!isPlainObject(entry))return {ok:false,reason:'Effetto strumento non valido.'};
    if(rejectDuplicates){
      const token=canonicalJson(entry);
      if(seen.has(token))return {ok:false,reason:'Effetto strumento duplicato.'};
      seen.add(token);
    }
    if(!effectMatchesTriggerContract(trigger,entry)){
      return {ok:false,reason:'Contratto dello strumento non supportato.'};
    }
    effects.push(cloneValue(entry) as ItemTriggerEffect);
  }
  return {ok:true,profile:{version:1,trigger,effects}};
}

/**
 * Pure port of pokelar_item_trigger_profile from public/api/item_triggers.php.
 * Distinguishes absent, other_trigger, unsupported, and ok profiles.
 * Never returns a partial profile.
 */
export function parseItemTriggerProfile<T extends ItemTriggerKind>(
  raw:string|null|undefined,
  trigger:T
):ItemTriggerParseResult<T>{
  if(raw===null||raw===undefined||raw==='')return {status:'absent'};
  if(typeof raw!=='string')return {status:'unsupported',reason:'Profilo strumento non valido.'};
  let parsed:unknown;
  try{
    parsed=JSON.parse(raw);
  }catch{
    return {status:'unsupported',reason:'JSON del profilo strumento non valido.'};
  }
  if(!isPlainObject(parsed))return {status:'unsupported',reason:'Profilo strumento non valido.'};
  if(parsed.trigger!==trigger){
    return {status:'other_trigger',trigger:typeof parsed.trigger==='string'?parsed.trigger:null};
  }
  const checked=validateTriggerEffects(trigger,parsed,true);
  if(!checked.ok)return {status:'unsupported',reason:checked.reason};
  return {status:'ok',profile:checked.profile as ItemTriggerProfile<T>};
}

/**
 * Pure port of pokelar_item_validate_definition from public/api/item_triggers.php.
 * Validates definitions for 'held', 'capture', and 'teach' triggers without mutating inputs.
 */
export function validateItemDefinition(raw:unknown):ItemDefinitionValidationResult{
  if(raw===null||raw===undefined)return {status:'absent'};
  if(!isPlainObject(raw))return {status:'unsupported',reason:'Profilo strumento non supportato.'};
  const trigger=raw.trigger;
  if(trigger!=='held'&&trigger!=='capture'&&trigger!=='teach'){
    return {status:'unsupported',reason:'Profilo strumento non supportato.'};
  }
  if(trigger==='held'){
    let json:string;
    try{
      json=JSON.stringify(raw);
    }catch{
      return {status:'unsupported',reason:'Effetto tenuto non implementato o non valido.'};
    }
    const parsed=parseHeldProfile(json);
    if(parsed.status!=='ok'){
      return {status:'unsupported',reason:'Effetto tenuto non implementato o non valido.'};
    }
    return {status:'ok',profile:parsed.profile};
  }
  const checked=validateTriggerEffects(trigger,raw,true);
  if(!checked.ok)return {status:'unsupported',reason:checked.reason};
  return {status:'ok',profile:checked.profile};
}

function parseNonNegativeWeight(value:unknown):number|null{
  if(typeof value==='number'){
    return Number.isFinite(value)&&value>=0?value:null;
  }
  if(typeof value==='string'){
    const trimmed=value.trim();
    if(!/^\d+(?:\.\d+)?$/.test(trimmed))return null;
    const parsed=Number(trimmed);
    return Number.isFinite(parsed)&&parsed>=0?parsed:null;
  }
  return null;
}

/**
 * Pure port of pokelar_item_capture_seal from public/api/item_triggers.php.
 * Does not roll dice and returns decision_needed instead of throwing when
 * required target stat or weight is missing.
 */
export function computeCaptureSeal(
  profile:ItemTriggerProfile<'capture'>|null|undefined,
  target:CaptureSealTarget,
  round:number,
  context:CaptureSealContext={}
):CaptureSealResult{
  let pool=0;
  let guaranteed=false;
  let happinessBonus=0;
  const safeRound=isStrictInt(round)?round:1;

  for(const e of profile?.effects??[]){
    switch(e.kind){
      case 'guaranteedSeal':
        guaranteed=true;
        break;
      case 'sealDice':
        if(isStrictInt(e.amount))pool+=e.amount;
        break;
      case 'sealDiceFromTargetStat':{
        const stat=typeof e.stat==='string'?e.stat:'';
        const stats=target.stats;
        const value=stats&&Object.hasOwn(stats,stat)?stats[stat]:undefined;
        if(!isStrictInt(value)){
          return {
            status:'decision_needed',
            decision:{
              code:'TARGET_STAT_REQUIRED',
              stat,
              message:'Destrezza del bersaglio non disponibile.'
            }
          };
        }
        const maxDice=isStrictInt(e.maxDice)?e.maxDice:0;
        pool+=Math.min(maxDice,Math.max(0,value));
        break;
      }
      case 'sealDiceByWeight':{
        const rawKg=target.weightKg!==undefined&&target.weightKg!==null
          ?target.weightKg
          :context.weightKg;
        const kg=parseNonNegativeWeight(rawKg);
        if(kg===null){
          return {
            status:'decision_needed',
            decision:{
              code:'TARGET_WEIGHT_REQUIRED',
              message:'Il Master deve indicare il peso del bersaglio.'
            }
          };
        }
        const per=typeof e.per==='number'&&e.per>0?e.per:1;
        const amount=isStrictInt(e.amount)?e.amount:0;
        const maxBonus=isStrictInt(e.maxBonus)?e.maxBonus:0;
        pool+=Math.min(maxBonus,Math.floor(kg/per)*amount);
        break;
      }
      case 'sealDiceIfContext':{
        const ctxKey=typeof e.context==='string'?e.context:'';
        if(ctxKey&&Object.hasOwn(context,ctxKey)&&context[ctxKey]===true&&isStrictInt(e.amount)){
          pool+=e.amount;
        }
        break;
      }
      case 'sealDiceByRound':{
        const firstRound=isStrictInt(e.firstRound)?e.firstRound:0;
        const step=isStrictInt(e.step)?e.step:0;
        pool+=Math.max(0,firstRound+Math.max(0,safeRound-1)*step);
        break;
      }
      case 'captureHappiness':
        if(isStrictInt(e.amount))happinessBonus+=e.amount;
        break;
    }
  }

  return {
    status:'ok',
    pool:Math.max(0,pool),
    guaranteed,
    happinessBonus
  };
}

/**
 * Pure port of pokelar_item_teach_allowed from public/api/item_triggers.php.
 * Returns true when profile is absent (preserving legacy Master fallback).
 */
export function isTeachAllowed(
  profile:ItemTriggerProfile<'teach'>|null|undefined,
  move:TeachMoveRef,
  medium:TeachMedium|string
):boolean{
  if(!profile)return true;
  if(profile.effects.length!==1)return false;
  const e=profile.effects[0];
  if(e.kind!=='teachMove')return false;
  const expectedMedium=e.medium==='tm'?'MT':e.medium==='tr'?'TR':null;
  if(expectedMedium!==medium)return false;
  const category=itemMoveCategory(move);
  const allowedCategories=Array.isArray(e.moveCategories)?e.moveCategories:[];
  if(!category||!allowedCategories.includes(category as HeldMoveCategory|'support'))return false;

  const rawPower=String(move.power??'').trim();
  if(Object.hasOwn(e,'minPower')&&isStrictInt(e.minPower)){
    if(!/^\d+$/.test(rawPower)||Number(rawPower)<e.minPower)return false;
  }
  if(Object.hasOwn(e,'maxPower')&&isStrictInt(e.maxPower)){
    if(!/^\d+$/.test(rawPower)||Number(rawPower)>e.maxPower)return false;
  }
  return true;
}
