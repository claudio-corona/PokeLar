import {TYPE_CHART,statusSlug,typeKey} from './battle-rules.ts';
import {isHeldBlockedByAbility} from './battle-held.ts';

/**
 * Pure TypeScript port of held-item passive validation and evaluation from:
 * - public/api/item_passives.php
 * - public/api/item_held_events.php
 * - public/api/item-held-contracts.json (embedded to avoid filesystem I/O)
 *
 * No D1, R2, network, filesystem or RNG access. All functions return fresh copies
 * without mutating inputs.
 */

export const HELD_STAT_KEYS=[
  'str','dex','vit','spe','ins',
  'tough','cool','beauty','cute','clever',
  'defense','specialDefense'
] as const;

export type HeldStatKey=(typeof HELD_STAT_KEYS)[number];
export type HeldMoveCategory='physical'|'special';
export type HeldFullMoveCategory=HeldMoveCategory|'support';
export type HeldEvolutionStage=1|2|3;

export type HeldBaseKind=
  |'damageDice'
  |'stat'
  |'initiative'
  |'incomingLowAccuracy'
  |'accuracyDice'
  |'lowAccuracyReduction'
  |'highCritical';

export type HeldExtendedKind=
  |'typeImmunity'
  |'consumeHeld'
  |'battleMoneyMultiplier'
  |'chosenMovePower'
  |'chosenMoveReaction'
  |'preventExternalStatReduction'
  |'reflectCondition'
  |'switcher'
  |'damageFlat'
  |'entryHazardImmunity'
  |'removeTypeImmunity'
  |'addedConditionChance'
  |'roundEndHeal'
  |'grantMoveProperty'
  |'chanceDiceBonus'
  |'skipCharge'
  |'chosenStat'
  |'suppressContactTriggers'
  |'reactiveDamage'
  |'addedEffectImmunity'
  |'roundEndDamage'
  |'transferHeldOnHit'
  |'ignoreWeatherEffects'
  |'restoreLoweredTraits'
  |'changeMoveType'
  |'entryCondition'
  |'surviveMoveKO'
  |'removeTypeImmunities'
  |'afterSoundMoveStat'
  |'onSuperEffectiveHitStats';

export type HeldEffect={kind:HeldBaseKind|HeldExtendedKind}&Record<string,unknown>;

export type HeldProfile={
  version:1;
  trigger:'held';
  effects:HeldEffect[];
};

export type HeldProfileParseResult=
  |{status:'absent'}
  |{status:'unsupported';reason:string}
  |{status:'ok';profile:HeldProfile};

export type HeldSpeciesData={
  id?:number;
  name:string;
  dexNumber?:string|number|null;
  isCustom?:boolean|number;
  catalogFormKey?:string|null;
  formName?:string|null;
  evolutionStage?:number|null;
  evolutionJson?:unknown;
};

export type HeldMoveRef={
  id?:number|string;
  name?:string;
  slug?:string;
  type?:string;
  category?:string;
  isLearned?:boolean;
};

export type HeldChoice={
  chargeMove?:number;
  move?:number|string|null;
  stat?:string|null;
  confirmReactionOverride?:boolean;
};

export type HeldCarrier={
  dbId?:number;
  heldItemId?:number|null;
  heldInventoryId?:number|null;
  heldItemName?:string|null;
  heldItemCategory?:string|null;
  originalHolder?:number|null;
  species?:string|null;
  speciesId?:number|null;
  speciesData?:HeldSpeciesData|null;
  abilities?:readonly string[];
  magicRoom?:boolean;
  /** Explicit server-computed allowance (overrides local magicRoom/klutz check). */
  heldAllowed?:boolean;
  moves?:readonly HeldMoveRef[];
  heldEffects?:readonly HeldEffect[];
  heldChoice?:HeldChoice|null;
};

export type HeldMoveRules={
  slug?:string|null;
  properties_text?:string|null;
  reaction?:string|null;
  power?:string|number|null;
  heldPowerNeedsMaster?:boolean;
  heldPowerDelta?:number;
  [key:string]:unknown;
};

export type HeldTraitEntry={amount:number;source:string};
export type HeldTraitsMap=Partial<Record<HeldStatKey,{up?:HeldTraitEntry;down?:HeldTraitEntry}>>;

export type ExcludedHeldEffect={
  effect:HeldEffect;
  reason:'species_missing'|'species_custom'|'species_mismatch'|'species_form'|'species_dex_mismatch'|'evolution_stage_missing'|'evolution_stage_mismatch';
};

export type HeldDecisionRequirement=
  |{code:'HELD_STAT_CHOICE_REQUIRED';effectKind:'chosenStat';excludeStats:HeldStatKey[];message:string}
  |{code:'HELD_MOVE_CHOICE_REQUIRED';effectKind:'chosenMovePower'|'chosenMoveReaction';choiceCategory?:HeldMoveCategory;reaction?:number;message:string}
  |{code:'HELD_REACTION_OVERRIDE_REQUIRED';effectKind:'chosenMoveReaction';existingReaction:string;requestedReaction:string;message:string};

export type HeldApplicabilityResult={
  effects:HeldEffect[];
  excludedEffects:ExcludedHeldEffect[];
  warnings:string[];
};

export type HeldResolveResult=
  |{status:'absent'}
  |{status:'unsupported';reason:string}
  |{status:'decision_needed';profile:HeldProfile;effects:HeldEffect[];excludedEffects:ExcludedHeldEffect[];warnings:string[];choices:HeldDecisionRequirement[]}
  |{status:'ok';profile:HeldProfile;effects:HeldEffect[];excludedEffects:ExcludedHeldEffect[];warnings:string[]};

export type HeldMoveRulesResult=
  |{status:'ok';rules:HeldMoveRules}
  |{status:'decision_needed';decision:HeldDecisionRequirement};

export type AddedGroupEffectV1=
  |{kind:'condition';condition:string}
  |{kind:'stat';stat:string;amount:number}
  |{kind:'accuracy_dice'|'accuracy_successes';amount:number}
  |(Record<string,unknown>&{kind:string});

export type AddedGroupV1={
  id:string;
  recipient:'user'|'resolved_target'|string;
  rollScope:'per_action'|'per_recipient'|string;
  chanceDice:number;
  effects:AddedGroupEffectV1[];
  [key:string]:unknown;
};

const BASE_KIND_KEYS:Record<HeldBaseKind,readonly string[]>={
  damageDice:['moveType','requiresMultiAction','moveCategories','amount'],
  stat:['stat','amount'],
  initiative:['amount'],
  incomingLowAccuracy:['amount'],
  accuracyDice:['amount'],
  lowAccuracyReduction:['amount'],
  highCritical:['moveCategories']
};

const STAT_KEY_SET=new Set<string>(HELD_STAT_KEYS);
const LOCKED_CONTRACT_KINDS=new Set<string>(['surviveMoveKO','afterSoundMoveStat','onSuperEffectiveHitStats']);
const LOCKED_CONTRACT_KEYS=new Set<string>(['maxPerRound','minDamage','remainingHp']);
const MULTI_ACTION_PATTERN=/azione-doppia|azione-tripla|azioni-successive|successive-actions/;
const ADDED_IMMUNITY_PATTERN=/(?:^|-)(spore|spora|powder|polvere|polveri|pollen|polline)(?:-|$)/;
const EXEMPT_HELD_CATEGORIES=new Set<string>(['mega-stones','mega-stone','z-crystals','z-crystal','dynamax','gigantamax']);

/** Embedded mirror of public/api/item-held-contracts.json (no filesystem access). */
const EXTENDED_HELD_CONTRACTS:Readonly<Record<string,readonly Readonly<Record<string,unknown>>[]>>={
  typeImmunity:[{kind:'typeImmunity',moveType:'ground'}],
  consumeHeld:[{kind:'consumeHeld',event:'damage_received',minDamage:1}],
  battleMoneyMultiplier:[{kind:'battleMoneyMultiplier',multiplier:2}],
  chosenMovePower:[
    {kind:'chosenMovePower',choiceCategory:'physical',chosenAmount:3,otherAmount:-3},
    {kind:'chosenMovePower',choiceCategory:'special',chosenAmount:3,otherAmount:-3}
  ],
  chosenMoveReaction:[{kind:'chosenMoveReaction',reaction:5,otherPowerAmount:-3}],
  preventExternalStatReduction:[{kind:'preventExternalStatReduction'}],
  reflectCondition:[{kind:'reflectCondition',condition:'attraction',event:'condition_applied',recipient:'origin'}],
  switcher:[
    {kind:'switcher',event:'damage_received',recipient:'holder',maxPerRound:1},
    {kind:'switcher',event:'damage_received',recipient:'attacker',maxPerRound:1}
  ],
  damageFlat:[{kind:'damageFlat',amount:1,requiresSuperEffective:true}],
  entryHazardImmunity:[{kind:'entryHazardImmunity'}],
  removeTypeImmunity:[{kind:'removeTypeImmunity',moveType:'ground'}],
  addedConditionChance:[
    {kind:'addedConditionChance',condition:'flinch',chanceDice:1,moveCategories:['special']},
    {kind:'addedConditionChance',condition:'flinch',chanceDice:1,moveCategories:['physical']}
  ],
  roundEndHeal:[{kind:'roundEndHeal',amount:1,lifetimeHealedLimit:3}],
  grantMoveProperty:[{kind:'grantMoveProperty',property:'recoil',moveCategories:['physical','special']}],
  chanceDiceBonus:[{kind:'chanceDiceBonus',amount:2,existingChanceOnly:true}],
  skipCharge:[{kind:'skipCharge',consumeOnTrigger:true}],
  chosenStat:[{kind:'chosenStat',amount:2,excludeStats:['dex']}],
  suppressContactTriggers:[{kind:'suppressContactTriggers',moveCategories:['physical'],requiresNonRanged:true}],
  reactiveDamage:[{kind:'reactiveDamage',event:'hit_received',recipient:'attacker',amount:1,moveCategories:['physical'],requiresNonRanged:true}],
  addedEffectImmunity:[{kind:'addedEffectImmunity',propertyWords:['spore','powder','pollen']}],
  roundEndDamage:[{kind:'roundEndDamage',amount:1}],
  transferHeldOnHit:[{kind:'transferHeldOnHit',recipient:'attacker',moveCategories:['physical'],requiresNonRanged:true}],
  ignoreWeatherEffects:[{kind:'ignoreWeatherEffects',weathers:['sunny','rain','hail']}],
  restoreLoweredTraits:[{kind:'restoreLoweredTraits',consumeOnTrigger:true}],
  changeMoveType:[
    {kind:'changeMoveType',moveSlug:'techno-blast',moveType:'electric',speciesDex:[649]},
    {kind:'changeMoveType',moveSlug:'techno-blast',moveType:'fire',speciesDex:[649]},
    {kind:'changeMoveType',moveSlug:'techno-blast',moveType:'ice',speciesDex:[649]},
    {kind:'changeMoveType',moveSlug:'techno-blast',moveType:'water',speciesDex:[649]}
  ],
  entryCondition:[
    {kind:'entryCondition',condition:'burn'},
    {kind:'entryCondition',condition:'poison'}
  ],
  surviveMoveKO:[{kind:'surviveMoveKO',remainingHp:1,oncePerBattle:true,consumeOnTrigger:true}],
  removeTypeImmunities:[{kind:'removeTypeImmunities'}],
  afterSoundMoveStat:[{kind:'afterSoundMoveStat',stat:'spe',amount:1,consumeOnTrigger:true}],
  onSuperEffectiveHitStats:[{kind:'onSuperEffectiveHitStats',stats:['str','spe'],amount:1,consumeOnTrigger:true}]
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

function strictEqual(a:unknown,b:unknown):boolean{
  if(a===b)return true;
  if(Array.isArray(a)&&Array.isArray(b)){
    if(a.length!==b.length)return false;
    for(let i=0;i<a.length;i++)if(!strictEqual(a[i],b[i]))return false;
    return true;
  }
  if(isPlainObject(a)&&isPlainObject(b)){
    const aKeys=Object.keys(a),bKeys=Object.keys(b);
    if(aKeys.length!==bKeys.length)return false;
    for(const key of aKeys){
      if(!Object.hasOwn(b,key)||!strictEqual(a[key],b[key]))return false;
    }
    return true;
  }
  return false;
}

function compareCanonicalValues(a:unknown,b:unknown):number{
  if(typeof a==='number'&&typeof b==='number')return a-b;
  const sa=canonicalJson(a),sb=canonicalJson(b);
  return sa<sb?-1:sa>sb?1:0;
}

function canonicalJson(value:unknown):string{
  if(Array.isArray(value)){
    const sorted=value.map(cloneValue).sort(compareCanonicalValues);
    return `[${sorted.map(canonicalJson).join(',')}]`;
  }
  if(isPlainObject(value)){
    const keys=Object.keys(value).sort();
    return `{${keys.map(k=>`${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function effectIdentityKey(effect:Record<string,unknown>):string{
  // Mirrors PHP ksort($identity) + sort($value) for array fields.
  return canonicalJson(effect);
}

/** Mirror of pokelar_item_move_category from public/api/item_triggers.php. */
export function itemMoveCategory(move:Pick<HeldMoveRef,'category'>|null|undefined):HeldFullMoveCategory|null{
  if(!move||typeof move.category!=='string')return null;
  switch(statusSlug(move.category)){
    case 'physical':
    case 'fisico':
    case 'fisica':
      return 'physical';
    case 'special':
    case 'speciale':
      return 'special';
    case 'support':
    case 'supporto':
      return 'support';
    default:
      return null;
  }
}

/** Mirror of pokelar_battle_is_support from public/api/battle_routes.php. */
export function isSupportMove(move:Pick<HeldMoveRef,'category'>|null|undefined):boolean{
  if(!move||typeof move.category!=='string')return false;
  return ['support','supporto','status','stato'].includes(statusSlug(move.category));
}

/** Mirror of pokelar_battle_has_move_property from public/api/battle_effects.php. */
export function hasMoveProperty(rules:Pick<HeldMoveRules,'properties_text'>|null|undefined,...properties:string[]):boolean{
  const raw=typeof rules?.properties_text==='string'?rules.properties_text:'';
  if(!raw||!properties.length)return false;
  const labels=raw.split(/[,;|\n]+/u).map(statusSlug).filter(Boolean);
  if(!labels.length)return false;
  const labelSet=new Set(labels);
  return properties.some(prop=>labelSet.has(prop));
}

/** Pure check mirroring pokelar_battle_held_effects_allowed. */
export function areHeldEffectsAllowed(carrier:HeldCarrier):boolean{
  if(typeof carrier.heldAllowed==='boolean')return carrier.heldAllowed;
  if(carrier.magicRoom)return false;
  if(!isHeldBlockedByAbility(carrier.abilities))return true;
  const nameSlug=statusSlug(String(carrier.heldItemName??''));
  if(nameSlug.startsWith('lastra-')||nameSlug.startsWith('maschera-')||nameSlug.endsWith('-rom'))return true;
  const catSlug=statusSlug(String(carrier.heldItemCategory??''));
  return EXEMPT_HELD_CATEGORIES.has(catSlug);
}

/** Mirror of pokelar_item_extended_held_valid from public/api/item_held_events.php. */
export function extendedHeldValid(effect:unknown):boolean{
  if(!isPlainObject(effect))return false;
  const kind=typeof effect.kind==='string'?effect.kind:'';
  if(!Object.hasOwn(EXTENDED_HELD_CONTRACTS,kind))return false;
  const templates=EXTENDED_HELD_CONTRACTS[kind];
  const effectKeys=Object.keys(effect);
  for(const template of templates){
    const templateKeys=Object.keys(template);
    if(effectKeys.length!==templateKeys.length||effectKeys.some(k=>!Object.hasOwn(template,k)))continue;
    let valid=true;
    for(const key of templateKeys){
      const expected=template[key];
      const value=effect[key];
      if(LOCKED_CONTRACT_KINDS.has(kind)||LOCKED_CONTRACT_KEYS.has(key)){
        valid=valid&&strictEqual(value,expected);
      }else if(isStrictInt(expected)){
        valid=valid&&isStrictInt(value)&&Math.abs(value)<=100&&(expected<0?value<0:value>0);
      }else{
        valid=valid&&strictEqual(value,expected);
      }
    }
    if(valid)return true;
  }
  return false;
}

/**
 * Pure port of pokelar_item_held_profile from public/api/item_passives.php.
 * Distinguishes absent (`null`/`undefined`), unsupported (invalid JSON, schema,
 * duplicates, unknown fields/kinds/contracts), and valid (`ok`) profiles.
 * Never returns a partial profile.
 */
export function parseHeldProfile(raw:string|null|undefined):HeldProfileParseResult{
  if(raw===null||raw===undefined)return {status:'absent'};
  if(typeof raw!=='string')return {status:'unsupported',reason:'Profilo passivo non supportato.'};
  let parsed:unknown;
  try{
    parsed=JSON.parse(raw);
  }catch{
    return {status:'unsupported',reason:'JSON del profilo passivo non valido.'};
  }
  if(!isPlainObject(parsed))return {status:'unsupported',reason:'Profilo passivo non supportato.'};
  const topKeys=Object.keys(parsed);
  if(topKeys.some(k=>!['version','trigger','effects'].includes(k))||
    parsed.version!==1||parsed.trigger!=='held'||
    !Array.isArray(parsed.effects)||parsed.effects.length===0){
    return {status:'unsupported',reason:'Profilo passivo non supportato.'};
  }

  const seen=new Set<string>();
  const validatedEffects:HeldEffect[]=[];

  for(const effect of parsed.effects){
    if(!isPlainObject(effect))return {status:'unsupported',reason:'Effetto passivo non valido.'};
    const identity=effectIdentityKey(effect);
    if(seen.has(identity))return {status:'unsupported',reason:'Effetto passivo duplicato.'};
    seen.add(identity);

    const kind=typeof effect.kind==='string'?effect.kind:'';
    if(!Object.hasOwn(BASE_KIND_KEYS,kind)){
      if(!extendedHeldValid(effect)){
        return {status:'unsupported',reason:'Effetto passivo non supportato.'};
      }
      validatedEffects.push(cloneValue(effect) as HeldEffect);
      continue;
    }

    const baseKind=kind as HeldBaseKind;
    const allowedKeys=new Set<string>(['kind','speciesDex','evolutionStages',...BASE_KIND_KEYS[baseKind]]);
    if(Object.keys(effect).some(k=>!allowedKeys.has(k))){
      return {status:'unsupported',reason:'Campi passivi non supportati.'};
    }

    if(baseKind!=='highCritical'){
      const amount=effect.amount;
      if(!isStrictInt(amount)||(baseKind==='stat'?amount===0:amount<1)||Math.abs(amount)>100){
        return {status:'unsupported',reason:'Bonus passivo non valido.'};
      }
    }

    if(baseKind==='stat'&&(typeof effect.stat!=='string'||!STAT_KEY_SET.has(effect.stat))){
      return {status:'unsupported',reason:'Statistica passiva non supportata.'};
    }

    if(Object.hasOwn(effect,'moveType')){
      if(typeof effect.moveType!=='string'||!Object.hasOwn(TYPE_CHART,effect.moveType)){
        return {status:'unsupported',reason:'Tipo passivo non valido.'};
      }
    }

    if(Object.hasOwn(effect,'requiresMultiAction')&&typeof effect.requiresMultiAction!=='boolean'){
      return {status:'unsupported',reason:'Proprietà passiva non valida.'};
    }

    for(const key of ['speciesDex','evolutionStages','moveCategories'] as const){
      if(!Object.hasOwn(effect,key))continue;
      const values=effect[key];
      if(!Array.isArray(values)||values.length===0){
        return {status:'unsupported',reason:'Restrizione passiva non valida.'};
      }
      const uniqueCheck=new Set<string>();
      for(const value of values){
        const canonical=canonicalJson(value);
        if(uniqueCheck.has(canonical)){
          return {status:'unsupported',reason:'Restrizione passiva non valida.'};
        }
        uniqueCheck.add(canonical);
        const valid=
          key==='speciesDex'?isStrictInt(value)&&value>0:
          key==='evolutionStages'?isStrictInt(value)&&(value===1||value===2||value===3):
          value==='physical'||value==='special';
        if(!valid)return {status:'unsupported',reason:'Restrizione passiva non supportata.'};
      }
    }

    validatedEffects.push(cloneValue(effect) as HeldEffect);
  }

  return {
    status:'ok',
    profile:{version:1,trigger:'held',effects:validatedEffects}
  };
}

function readEvolutionStage(species:HeldSpeciesData):unknown{
  if(species.evolutionStage!==undefined)return species.evolutionStage;
  const raw=species.evolutionJson;
  if(raw===null||raw===undefined)return null;
  if(isPlainObject(raw))return raw.stage??null;
  if(typeof raw==='string'){
    try{
      const parsed=JSON.parse(raw);
      return isPlainObject(parsed)?(parsed.stage??null):null;
    }catch{
      return null;
    }
  }
  return null;
}

/**
 * Pure applicability filter for speciesDex and evolutionStages restrictions,
 * mirroring pokelar_item_held_effects from public/api/item_passives.php.
 */
export function filterApplicableHeldEffects(
  effects:readonly HeldEffect[],
  carrier:HeldCarrier
):HeldApplicabilityResult{
  if(!areHeldEffectsAllowed(carrier))return {effects:[],excludedEffects:[],warnings:[]};
  const applicable:HeldEffect[]=[];
  const excludedEffects:ExcludedHeldEffect[]=[];
  const warnings:string[]=[];
  const warnedSpecies=new Set<string>();

  for(const effect of effects){
    const needsSpecies=Object.hasOwn(effect,'speciesDex')||Object.hasOwn(effect,'evolutionStages');
    if(needsSpecies){
      const species=carrier.speciesData;
      if(!species){
        excludedEffects.push({effect:cloneValue(effect),reason:'species_missing'});
        continue;
      }
      if(Boolean(species.isCustom)){
        excludedEffects.push({effect:cloneValue(effect),reason:'species_custom'});
        continue;
      }
      if((carrier.species??'')!==species.name){
        excludedEffects.push({effect:cloneValue(effect),reason:'species_mismatch'});
        continue;
      }
      if(Object.hasOwn(effect,'speciesDex')){
        if(Boolean(species.catalogFormKey)||Boolean(species.formName)){
          excludedEffects.push({effect:cloneValue(effect),reason:'species_form'});
          continue;
        }
        const match=String(species.dexNumber??'').match(/^#?(\d+)$/);
        const allowedDex=Array.isArray(effect.speciesDex)?effect.speciesDex:[];
        if(!match||!allowedDex.includes(Number(match[1]))){
          excludedEffects.push({effect:cloneValue(effect),reason:'species_dex_mismatch'});
          continue;
        }
      }
      if(Object.hasOwn(effect,'evolutionStages')){
        const stage=readEvolutionStage(species);
        if(stage!==1&&stage!==2&&stage!==3){
          const key=String(species.id??species.name);
          if(!warnedSpecies.has(key)){
            warnedSpecies.add(key);
            warnings.push(`Stadio evolutivo esplicito mancante per species_id=${key}`);
          }
          excludedEffects.push({effect:cloneValue(effect),reason:'evolution_stage_missing'});
          continue;
        }
        const allowedStages=Array.isArray(effect.evolutionStages)?effect.evolutionStages:[];
        if(!allowedStages.includes(stage)){
          excludedEffects.push({effect:cloneValue(effect),reason:'evolution_stage_mismatch'});
          continue;
        }
      }
    }
    applicable.push(cloneValue(effect));
  }

  return {effects:applicable,excludedEffects,warnings};
}

function validChosenMoveIds(carrier:HeldCarrier,choiceCategory:HeldMoveCategory|undefined):Set<number>{
  const ids=new Set<number>();
  for(const move of carrier.moves??[]){
    if(!move.isLearned)continue;
    const cat=itemMoveCategory(move);
    if(choiceCategory!==undefined&&cat!==choiceCategory)continue;
    const id=Number(move.id);
    if(Number.isInteger(id)&&id>0)ids.add(id);
  }
  return ids;
}

/** Collect missing or invalid choices required before applying effects. */
export function collectHeldDecisions(
  effects:readonly HeldEffect[],
  carrier:HeldCarrier
):HeldDecisionRequirement[]{
  const choices:HeldDecisionRequirement[]=[];
  const choice=carrier.heldChoice??null;
  const itemName=String(carrier.heldItemName??'Strumento tenuto');

  for(const effect of effects){
    if(effect.kind==='chosenStat'){
      const exclude=Array.isArray(effect.excludeStats)
        ?(effect.excludeStats.filter((s):s is HeldStatKey=>typeof s==='string'&&STAT_KEY_SET.has(s)))
        :[];
      const stat=choice?.stat;
      if(typeof stat!=='string'||!STAT_KEY_SET.has(stat)||exclude.includes(stat as HeldStatKey)){
        choices.push({
          code:'HELD_STAT_CHOICE_REQUIRED',
          effectKind:'chosenStat',
          excludeStats:exclude,
          message:`${itemName} · scegli il parametro`
        });
      }
    }else if(effect.kind==='chosenMovePower'||effect.kind==='chosenMoveReaction'){
      const choiceCategory=typeof effect.choiceCategory==='string'
        ?(effect.choiceCategory as HeldMoveCategory)
        :undefined;
      const validIds=validChosenMoveIds(carrier,choiceCategory);
      const selected=Number(choice?.move);
      if(!choice?.move||!Number.isInteger(selected)||!validIds.has(selected)){
        choices.push({
          code:'HELD_MOVE_CHOICE_REQUIRED',
          effectKind:effect.kind,
          ...(choiceCategory?{choiceCategory}:{}),
          ...(effect.kind==='chosenMoveReaction'&&isStrictInt(effect.reaction)?{reaction:effect.reaction}:{}),
          message:'Scegli prima la mossa dello strumento tenuto.'
        });
      }
    }
  }

  return choices;
}

/**
 * Full pure resolution pipeline: parse profile -> filter by carrier applicability ->
 * report missing choices without applying partial results.
 */
export function resolveHeldProfile(
  raw:string|null|undefined,
  carrier:HeldCarrier
):HeldResolveResult{
  const parsed=parseHeldProfile(raw);
  if(parsed.status!=='ok')return parsed;
  const {effects,excludedEffects,warnings}=filterApplicableHeldEffects(parsed.profile.effects,carrier);
  const choices=collectHeldDecisions(effects,carrier);
  if(choices.length>0){
    return {
      status:'decision_needed',
      profile:cloneValue(parsed.profile),
      effects,
      excludedEffects,
      warnings,
      choices
    };
  }
  return {
    status:'ok',
    profile:cloneValue(parsed.profile),
    effects,
    excludedEffects,
    warnings
  };
}

/** Mirror of pokelar_item_held_bonus from public/api/item_passives.php. */
export function heldBonus(
  effectsOrCarrier:readonly HeldEffect[]|HeldCarrier,
  kind:string,
  move:HeldMoveRef={},
  rules:HeldMoveRules={}
):number{
  const effects:readonly HeldEffect[]=Array.isArray(effectsOrCarrier)
    ?effectsOrCarrier
    :((effectsOrCarrier as HeldCarrier).heldEffects??[]);
  let bonus=0;
  for(const effect of effects){
    if(effect.kind!==kind)continue;
    if(Object.hasOwn(effect,'moveType')){
      if(effect.moveType!==typeKey(String(move.type??'')))continue;
    }
    if(Boolean(effect.requiresMultiAction)){
      const propsSlug=statusSlug(String(rules.properties_text??''));
      if(!MULTI_ACTION_PATTERN.test(propsSlug))continue;
    }
    if(Object.hasOwn(effect,'moveCategories')&&Array.isArray(effect.moveCategories)){
      const cat=itemMoveCategory(move);
      const mapped=cat==='physical'||cat==='special'?cat:null;
      if(!mapped||!effect.moveCategories.includes(mapped))continue;
    }
    bonus+=isStrictInt(effect.amount)?effect.amount:1;
  }
  return bonus;
}

/** Mirror of pokelar_item_held_traits from public/api/item_held_events.php. */
export function heldTraits(carrier:HeldCarrier):HeldTraitsMap{
  const traits:HeldTraitsMap={};
  const source=String(carrier.heldItemName??'');
  const chosenStat=carrier.heldChoice?.stat;

  for(const effect of carrier.heldEffects??[]){
    let stat:HeldStatKey|null=null;
    if(effect.kind==='chosenStat'){
      const exclude=Array.isArray(effect.excludeStats)?effect.excludeStats:[];
      if(typeof chosenStat!=='string'||!STAT_KEY_SET.has(chosenStat)||exclude.includes(chosenStat))continue;
      stat=chosenStat as HeldStatKey;
    }else if(effect.kind==='stat'){
      if(typeof effect.stat!=='string'||!STAT_KEY_SET.has(effect.stat))continue;
      stat=effect.stat as HeldStatKey;
    }else{
      continue;
    }
    if(!isStrictInt(effect.amount)||effect.amount===0)continue;
    const direction:'up'|'down'=effect.amount>0?'up':'down';
    const current=traits[stat]??{};
    const previous=current[direction]?.amount??0;
    if(Math.abs(effect.amount)>Math.abs(previous)){
      current[direction]={amount:effect.amount,source};
      traits[stat]=current;
    }
  }

  return traits;
}

/**
 * Pure port of pokelar_item_move_rules from public/api/item_held_events.php.
 * Never mutates input rules/move/carrier and never returns partially modified rules
 * when a choice or reaction override confirmation is missing.
 */
export function applyHeldMoveRules(
  rules:HeldMoveRules,
  move:HeldMoveRef,
  carrier:HeldCarrier
):HeldMoveRulesResult{
  const nextRules=cloneValue(rules);
  const moveCategory=itemMoveCategory(move);
  const choice=carrier.heldChoice??null;

  for(const effect of carrier.heldEffects??[]){
    if(Object.hasOwn(effect,'moveCategories')&&Array.isArray(effect.moveCategories)){
      if(!moveCategory||!effect.moveCategories.includes(moveCategory))continue;
    }
    if(effect.kind==='grantMoveProperty'&&effect.property==='recoil'){
      if(!hasMoveProperty(nextRules,'contraccolpo','recoil')){
        nextRules.properties_text=`${typeof nextRules.properties_text==='string'?nextRules.properties_text:''}, Contraccolpo`;
      }
    }
    if(effect.kind!=='chosenMovePower'&&effect.kind!=='chosenMoveReaction')continue;

    const choiceCategory=typeof effect.choiceCategory==='string'
      ?(effect.choiceCategory as HeldMoveCategory)
      :undefined;
    const validIds=validChosenMoveIds(carrier,choiceCategory);
    const chosenId=Number(choice?.move);
    if(!choice?.move||!Number.isInteger(chosenId)||!validIds.has(chosenId)){
      return {
        status:'decision_needed',
        decision:{
          code:'HELD_MOVE_CHOICE_REQUIRED',
          effectKind:effect.kind,
          ...(choiceCategory?{choiceCategory}:{}),
          ...(effect.kind==='chosenMoveReaction'&&isStrictInt(effect.reaction)?{reaction:effect.reaction}:{}),
          message:'Scegli prima la mossa dello strumento tenuto.'
        }
      };
    }

    const isChosen=Number(move.id??0)===chosenId;
    if(effect.kind==='chosenMoveReaction'&&isChosen){
      const targetReaction=`Reazione ${String(effect.reaction)}`;
      const existingReaction=typeof nextRules.reaction==='string'?nextRules.reaction:'';
      if(existingReaction&&statusSlug(existingReaction)!==`reazione-${String(effect.reaction)}`&&!choice?.confirmReactionOverride){
        return {
          status:'decision_needed',
          decision:{
            code:'HELD_REACTION_OVERRIDE_REQUIRED',
            effectKind:'chosenMoveReaction',
            existingReaction,
            requestedReaction:targetReaction,
            message:'Il Master deve risolvere le Reazioni incompatibili.'
          }
        };
      }
      nextRules.reaction=targetReaction;
    }else if(!isSupportMove(move)){
      const rawPower=String(nextRules.power??'').trim();
      if(!/^\d+$/.test(rawPower)){
        nextRules.heldPowerNeedsMaster=true;
        nextRules.power=null;
        continue;
      }
      const power=Number(rawPower);
      const delta=effect.kind==='chosenMovePower'
        ?(isChosen?Number(effect.chosenAmount):Number(effect.otherAmount))
        :Number(effect.otherPowerAmount);
      if(power+delta<=0&&delta<0){
        nextRules.heldPowerNeedsMaster=true;
        nextRules.power=null;
        continue;
      }
      nextRules.power=String(power+delta);
      nextRules.heldPowerDelta=(typeof nextRules.heldPowerDelta==='number'?nextRules.heldPowerDelta:0)+delta;
    }
  }

  return {status:'ok',rules:nextRules};
}

/** Mirror of pokelar_item_chance_dice from public/api/item_held_events.php. Does not roll dice. */
export function heldChanceDice(dice:number,source:HeldCarrier|readonly HeldEffect[]):number{
  return dice>0?dice+heldBonus(source,'chanceDiceBonus'):0;
}

/** Mirror of pokelar_item_blocks_added from public/api/item_held_events.php. */
export function heldBlocksAdded(
  target:HeldCarrier|readonly HeldEffect[],
  rules:Pick<HeldMoveRules,'slug'|'properties_text'>
):boolean{
  if(!heldBonus(target,'addedEffectImmunity'))return false;
  const combined=statusSlug(`${typeof rules.slug==='string'?rules.slug:''}-${typeof rules.properties_text==='string'?rules.properties_text:''}`);
  return ADDED_IMMUNITY_PATTERN.test(combined);
}

/**
 * Pure port of pokelar_item_added_groups from public/api/item_held_events.php.
 * Operates on original v1 groups (before Worker conversion), preserving IDs,
 * recipient, rollScope and existing effects. Never rolls dice and never double-applies.
 */
export function applyHeldAddedGroups(
  groups:readonly AddedGroupV1[],
  carrier:HeldCarrier,
  move:HeldMoveRef
):AddedGroupV1[]{
  const cloned=cloneValue(groups) as AddedGroupV1[];
  const category=itemMoveCategory(move);
  let bonus=0;
  for(const effect of carrier.heldEffects??[]){
    if(effect.kind!=='addedConditionChance')continue;
    if(!Array.isArray(effect.moveCategories)||!category||!effect.moveCategories.includes(category))continue;
    if(isStrictInt(effect.chanceDice))bonus+=effect.chanceDice;
  }
  if(!bonus||isSupportMove(move))return cloned;

  for(const group of cloned){
    if(group.recipient!=='resolved_target')continue;
    if(group.effects.some(e=>e.kind==='condition'&&e.condition==='flinch')){
      if(group.chanceDice>0)group.chanceDice+=bonus;
      return cloned;
    }
  }

  cloned.push({
    id:'held_flinch',
    recipient:'resolved_target',
    rollScope:'per_recipient',
    chanceDice:bonus,
    effects:[{kind:'condition',condition:'flinch'}]
  });
  return cloned;
}
