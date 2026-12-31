import type {CatalogShieldContactSpec} from './battle-catalog-effects.ts';
import {isCloseoutHitMode,type CloseoutHitMode} from './battle-closeout-hit.ts';
import {validateCatalogMoveRule} from './battle-catalog-moves.ts';
import {validateHealMechanic,validateDamageWhen,type MechanicRule} from './battle-move-mechanics.ts';
import {validateCloseoutRule} from './battle-closeout-moves.ts';
import {validateMoveExtension} from './battle-move-extensions.ts';
import {addedGroups} from './battle-added-effects.ts';
import {fail} from './auth.ts';

// Exact contracts from battle-field-contracts.json.
const shields=[
  {kind:'shieldProfile',scope:'resolvedRecipients',reduction:3,negateAdded:true},
  {kind:'shieldProfile',scope:'resolvedRecipients',reduction:3,negateAdded:true,damageRequiresPriority:true,addedRequiresReaction:true},
  {kind:'shieldProfile',scope:'resolvedRecipients',reduction:0,negateAdded:true},
  {kind:'shieldProfile',scope:'resolvedRecipients',reduction:3,negateAdded:false}
] as const;
function shieldRule(rule:Record<string,unknown>|undefined){
  return rule&&shields.find(template=>Object.keys(template).length===Object.keys(rule).length&&
    Object.entries(template).every(([key,value])=>rule[key]===value));
}

// The planner knows additional modes whose decisions or lifecycle are not wired yet.
const activeHits=new Set<CloseoutHitMode>([
  'willOne','willThree','growth','strengthKo','halfHpPower','halfHpAll','statPenalty','autotomize',
  'grounded','airborne','noDodge','airborneNoDodge','fireWeakness','freezeDry','foresight','miracleEye',
  'chargeElectric','normalElectric','laserFocus','present','sacrifice','lifeDew','perish','upperHand',
  'jealousy','transferConditions','clearBurn','pollen','venomDrench','lockOn','mindReader','endure','randomBoost','minimumStat','grudge','futureSight'
]);

const advancedMoves=['pain-split','jungle-healing','lunar-blessing','purify','sparkly-swirl','heal-block',
  'psychic-noise','aqua-ring','ingrain','magma-storm','sappy-seed','secret-power','nature-s-power','stockpile','spit-up','swallow'] as const;
export type AdvancedMove=typeof advancedMoves[number];
const advanced=(slug:unknown):slug is AdvancedMove=>advancedMoves.some(id=>id===slug);

export type SceneRule={kind:'moveRestriction'|'sceneStatExchange'|'sceneAbility'|'sceneTypeExchange';mode:string};

function supportedSceneRule(rule:Record<string,unknown>|undefined):rule is SceneRule{
  if(!rule||validateCloseoutRule(rule).status!=='ok')return false;
  switch(rule.kind){
    case 'moveRestriction':return true;
    case 'sceneStatExchange':return rule.mode!=='stealIncreases';
    case 'sceneAbility':return rule.mode!=='conditionalSuppress';
    case 'sceneTypeExchange':return rule.mode==='randomPrimary';
    default:return false;
  }
}

function damageRule(rule:Record<string,unknown>){
  const valid=(n:unknown):n is number=>typeof n==='number'&&Number.isInteger(n)&&Math.abs(n)<=100;
  const keys=(allowed:string[])=>Object.keys(rule).every(k=>allowed.includes(k));
  if(rule.kind==='damageDiceScaled')return keys(['kind','source','amountPerUnit','maxMagnitude'])&&
    valid(rule.amountPerUnit)&&rule.amountPerUnit!==0&&valid(rule.maxMagnitude)&&rule.maxMagnitude>0&&
    typeof rule.source==='string'&&['userMissingHp','targetMissingHp','userDexAboveTarget','targetDexAboveUser',
      'userMissingHappiness','userHappiness','userRaisedAttributes','targetRaisedAttributes','targetHpAboveFour',
      'targetWeight50kg','userWeightAboveTarget50kg'].includes(rule.source);
  return rule.kind==='damageDice'&&keys(['kind','amount','when','overrides'])&&valid(rule.amount)&&rule.amount!==0&&
    validateDamageWhen(rule.when).ok&&(!Object.hasOwn(rule,'overrides')||Array.isArray(rule.overrides)&&
    rule.overrides.length<=4&&rule.overrides.every(o=>o&&Object.keys(o).every(k=>k==='amount'||k==='when')&&
      valid(o.amount)&&validateDamageWhen(o.when).ok));
}

function isDrain(rule:Record<string,unknown>|undefined){
  return rule?.kind==='drain'&&rule.recipient==='user'&&rule.numerator===1&&rule.denominator===2&&
    rule.rounding==='floor'&&rule.source==='directDamageApplied'&&rule.willCost===0&&
    (rule.targetSelection===undefined||rule.targetSelection==='one_resolved_target')&&
    Object.keys(rule).every(k=>['kind','recipient','numerator','denominator','rounding','source','willCost','targetSelection'].includes(k));
}

const seedRule:Record<string,unknown>={kind:'leechSeed',duration:'scene',willCost:1,damageDice:2,
  damageType:'typeless',ignoreDefense:true,immuneType:'grass',healPerDamage:1,
  healRequiresActiveSource:true,removeOnTargetWithdraw:true};

// The roster also includes moves that still require unsupported mechanics.
// Avoid evaluating effect profiles and constructing API errors for every refresh.
export function cataloguePreview(record:Record<string,unknown>){
  const flags:{missRecoil?:number;poolMode?:string;timingRule?:import('./battle-protection.ts').ProtectionMechanic;chargeRule?:import('./battle-protection.ts').ProtectionMechanic;masterMove?:string;healRule?:MechanicRule;fieldRule?:import('./battle-protection.ts').ProtectionMechanic;heldLoss?:'lost'|'destroyed';recharge?:boolean;forcedCritical?:boolean;shieldContact?:CatalogShieldContactSpec;shieldRule?:typeof shields[number];advancedMove?:AdvancedMove;furiousChain?:boolean;sceneRule?:SceneRule;optionalEffect?:'strength-sap'|'leech-seed'|'wish';drain?:'one'|'each';closeoutHit?:CloseoutHitMode;closeoutDice?:string;forbidUserType?:string;mechanic?:MechanicRule}={};
  let catalog:Record<string,unknown>|undefined;
  if(record.mechanics_json!=null&&record.mechanics_json!==''){
    let profile:unknown;
    try{profile=typeof record.mechanics_json==='string'?JSON.parse(record.mechanics_json):record.mechanics_json;}
    catch{return null;}
    const p=profile as {version?:number;mechanics?:Record<string,unknown>[]}|null;
    if(p?.version!==1||!Array.isArray(p.mechanics)||!p.mechanics.length||p.mechanics.length>3)return null;
    // Accept only whole combinations with an implemented lifecycle.
    const [first,second,third]=p.mechanics;
    const base=first?.kind==='catalogMove';
    const contact=base?third:second;
    if(contact?.kind==='shieldContact'){
      const rule=shieldRule(base?second:first);
      if(!rule||!rule.reduction||!validateCatalogMoveRule(contact).ok||(!base&&third))return null;
      flags.shieldRule=rule;
      flags.shieldContact=contact;
    }else if(p.mechanics.length>2)return null;
    if(first?.kind==='catalogMove'){
      if(!validateCatalogMoveRule(first).ok)return null;
      catalog=first;
      if(p.mechanics.length===2){
        if(shieldRule(second))flags.shieldRule=shieldRule(second);
        else if(supportedSceneRule(second))flags.sceneRule=second;
        else if(second?.kind==='masterMove'&&validateCloseoutRule(second).status==='ok')flags.masterMove=String(second.instruction);
        else if(second?.kind==='furiousChain'&&validateCloseoutRule(second).status==='ok'&&
          ['thrash','outrage','raging-fury','petal-dance'].includes(String(record.slug)))flags.furiousChain=true;
        else if(isDrain(second))flags.drain=second.targetSelection?'one':'each';
        else if(second?.kind==='closeoutHit'&&isCloseoutHitMode(second.mode)&&activeHits.has(second.mode)&&
          validateCloseoutRule(second).status==='ok')flags.closeoutHit=second.mode;
        else if(second?.kind==='missRecoil'&&typeof second.mode==='number'&&validateCloseoutRule(second).status==='ok')
          flags.missRecoil=second.mode;
        else if(second?.kind==='closeoutPool'&&typeof second.mode==='string'&&
          ['knockout','targetAttack','targetCurrentPlusFour','targetMax','endeavor','lastPhysical','lastSpecial','lastDamage'].includes(second.mode)&&
          validateCloseoutRule(second).status==='ok')flags.poolMode=second.mode;
        else if(second?.kind==='closeoutDice'&&typeof second.mode==='string'&&
          ['firstAction','lastMiss','fusionFire','fusionElectric','echo','misty','psychic'].includes(second.mode)&&
          validateCloseoutRule(second).status==='ok')flags.closeoutDice=second.mode;
        else if((second?.kind==='dynamicDamagePool'||second?.kind==='pierceBattleProtection')&&validateCatalogMoveRule(second).ok)
          flags.mechanic=second;
        else return null;
      }
    }else if(flags.shieldContact){
      // The standalone shield and contact pair is complete.
    }else if(p.mechanics.length===1&&shieldRule(first)){
      flags.shieldRule=shieldRule(first);
    }else if(p.mechanics.length===1&&record.slug==='leech-seed'&&first?.kind==='leechSeed'&&
      Object.keys(first).length===Object.keys(seedRule).length&&Object.entries(seedRule).every(([k,v])=>first[k]===v)){
      flags.optionalEffect='leech-seed';
    }else if(p.mechanics.length===1&&(record.slug==='strength-sap'||record.slug==='wish')&&first?.kind==='phaseSix'&&
      first.move===record.slug&&Object.keys(first).length===2){
      flags.optionalEffect=record.slug;
    }else if(p.mechanics.length===1&&advanced(record.slug)&&first?.kind==='phaseSix'&&
      first.move===record.slug&&Object.keys(first).length===2){
      flags.advancedMove=record.slug;
    }else if(p.mechanics.length===1&&isDrain(first)){
      flags.drain=first.targetSelection?'one':'each';
    }else if(p.mechanics.length===1&&first?.kind==='heal'&&validateHealMechanic(first).ok){
      flags.healRule=first;
    }else if(p.mechanics.length===1&&first?.kind==='fieldEffect'&&
      ['weather','terrain','initiativeReverse','forceField','entryHazard'].includes(String(first.effect))){
      flags.fieldRule={...first,kind:'fieldEffect'};
    }else if(p.mechanics.length===1&&first?.kind==='fieldRemove'&&Array.isArray(first.remove)){
      flags.fieldRule={...first,kind:'fieldRemove'};
    }else if(p.mechanics.length===1&&first?.kind==='heldLoss'&&first.holder==='resolved_target'&&
      (first.disposition==='lost'||first.disposition==='destroyed')){
      flags.heldLoss=first.disposition;
    }else if(p.mechanics.length===1&&first?.kind==='forcedCritical'&&Object.keys(first).length===1){
      flags.forcedCritical=true;
    }else if(p.mechanics.length===1&&first?.kind==='recharge'&&first.actions===1&&first.due==='next_round'&&
      first.trigger==='successful_direct_hit'&&first.persistsOnRecall===true){
      flags.recharge=true;
    }else if(p.mechanics.length===1&&first?.kind==='charge'&&first.chargeActions===1&&first.releaseActions===1){
      flags.chargeRule={...first,kind:'charge'};
    }else if(p.mechanics.length===1&&first?.kind==='ongoingDamage'&&first.tick==='end_round'&&
      first.stackPolicy==='first_source'&&first.ignoreDefense===true&&first.dice===2&&first.durationRounds===4){
      flags.timingRule={...first,kind:'ongoingDamage'};
    }else if(p.mechanics.length===1&&first?.kind==='sceneBlock'&&validateMoveExtension(first).status==='ok'){
      flags.timingRule={...first,kind:'sceneBlock'};
    }else if(p.mechanics.length===1&&first&&damageRule(first)){
      flags.mechanic=first;
    }else if(p.mechanics.length===1&&first?.kind==='forbidUserType'&&validateMoveExtension(first).status==='ok'){
      flags.forbidUserType=String(first.type);
    }else return null;
  }
  const power=catalog?.power??record.power;
  const penalty=String(catalog?.penalty??record.accuracy_penalty??'').trim().match(/^[−-]?(\d+)$/u);
  const common={...flags,
    ...(penalty?{printedPenalty:Math.min(100,Number(penalty[1]))}:{}),
    ...(typeof record.slug==='string'?{slug:record.slug}:{}),
    reaction:typeof (catalog?.reaction??record.reaction)==='string'?String(catalog?.reaction??record.reaction):undefined,
    properties:typeof (catalog?.properties??record.properties_text)==='string'?String(catalog?.properties??record.properties_text):undefined
  };
  if(!catalog)return {...common,...(/^\d+$/.test(String(power))?{power:Number(power)}:{})};
  return {...common,
    ...(typeof catalog.moveType==='string'?{type:catalog.moveType}:{}),
    ...(typeof catalog.category==='string'?{category:catalog.category}:{}),
    ...(/^\d+$/.test(String(power))?{power:Number(power)}:{}),
    accuracyFormula:typeof catalog.accuracy==='string'?catalog.accuracy:undefined,
    damageFormula:typeof catalog.damage==='string'?catalog.damage:undefined
  };
}

export function battleCatalogueMetadata(record:Record<string,unknown>){
  const metadata=cataloguePreview(record);
  if(!metadata)fail(501,'MOVE_MECHANICS_NOT_MIGRATED');
  const groups=addedGroups(record.effects_json,String(record.slug??''));
  return {...metadata,...(groups.length?{groups}:{})};
}
