// Pure TypeScript port of public/api/battle_log_details.php.
// Observational log helpers only: never recomputes or mutates past events.

import {TYPE_CHART,typeKey,typeModifier} from './battle-rules.ts';

export type TypeContribution={
  label:string;
  modifier:number|null;
};

export type TypeTrace={
  attackLabel?:string;
  chartResult?:number|null;
  contributions?:TypeContribution[];
  note?:string;
};

export type TypeSnapshot={
  attackLabel?:string;
  contributions?:TypeContribution[];
  note:string;
};

export type BaseBreakdownEntry={
  label:string;
  value:number;
};

export type BaseSnapshot={
  baseBreakdown?:BaseBreakdownEntry[];
  baseNote?:string;
};

export type ScaledDetail={
  label:string;
  value:number;
};

export type AttackerStatsCarrier={
  stats?:Readonly<Record<string,number|string|null|undefined>>|null;
};

function slugText(raw:string):string{
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g,'')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g,'-')
    .replace(/^-+|-+$/g,'');
}

function isValidOverrideValue(value:unknown):value is 'immune'|number{
  return value==='immune'||(typeof value==='number'&&Number.isInteger(value)&&Math.abs(value)<=2);
}

/** Observational only. Called at the real chart lookup, never recompute a past event. */
export function logTypeTrace(
  attack:string,
  defense:string,
  overrides:Readonly<Record<string,number|'immune'>>|null|undefined,
  ignoreImmunities:boolean,
  chartResult:number|null
):TypeTrace{
  const key=typeKey(attack);
  if(key===null) return {};
  const entry=TYPE_CHART[key];
  const trace:TypeTrace={attackLabel:entry.name,chartResult};
  if(overrides&&Object.prototype.hasOwnProperty.call(overrides,key)&&isValidOverrideValue(overrides[key])){
    trace.note='Modificatore personalizzato del profilo difensivo.';
    return trace;
  }
  const tokens=defense.split(/[\s/,;|]+/u).filter(Boolean);
  const seen=new Set<string>();
  const types:string[]=[];
  for(const token of tokens){
    const k=typeKey(token);
    if(k&&!seen.has(k)){
      seen.add(k);
      types.push(k);
    }
  }
  if(!types.length) return trace;
  const contributions:TypeContribution[]=[];
  let ignored=false;
  for(const type of types){
    const native=typeModifier(key,type,{},true,false);
    const value=typeModifier(key,type,{},true,ignoreImmunities);
    if(native===null&&ignoreImmunities) ignored=true;
    contributions.push({label:TYPE_CHART[type].name,modifier:value});
  }
  const hasNull=contributions.some((c)=>c.modifier===null);
  const sum=hasNull?null:contributions.reduce((acc,c)=>acc+(c.modifier as number),0);
  if(sum!==chartResult){
    return {...trace,note:'Calcolo della tabella non scomponibile.'};
  }
  trace.contributions=contributions;
  trace.note=ignored
    ?'Contributi della tabella effettiva; immunità di tipo ignorata.'
    :'Contributi della tabella difensiva prima di eventuali eccezioni.';
  return trace;
}

/** Final result is supplied by the existing resolver, not derived here. */
export function logTypeSnapshot(
  trace:TypeTrace,
  final:number|null,
  masterOverride:boolean,
  immunity:string|null,
  special=false
):TypeSnapshot{
  const out:TypeSnapshot={note:''};
  if(trace.attackLabel!==undefined) out.attackLabel=trace.attackLabel;
  if(trace.contributions!==undefined) out.contributions=trace.contributions.map((c)=>({...c}));
  if(trace.note!==undefined) out.note=trace.note;
  if(masterOverride){
    delete out.contributions;
    out.note='Efficacia impostata dal Master; eventuali regole successive restano applicate.';
    return out;
  }
  if(!Object.prototype.hasOwnProperty.call(trace,'chartResult')){
    out.note='Calcolo speciale o senza tabella dei tipi; si riporta il risultato effettivo.';
    return out;
  }
  if(special){
    out.note=`${out.note} Mossa a doppio tipo offensivo: i contributi mostrati riguardano il primo tipo, non la somma finale.`.trim();
  }
  if(trace.chartResult!==final||special||immunity!==null){
    out.note=`${out.note} Regole o eccezioni della mossa, abilità, strumenti o campo possono modificare il risultato finale.`.trim();
  }
  return out;
}

/** Recognise only an unambiguous single attribute + power expression matching the actual base. */
export function logSimpleBase(
  formula:string|null|undefined,
  attacker:AttackerStatsCarrier,
  power:unknown,
  base:number|null
):BaseBreakdownEntry[]{
  if(!formula||base===null) return [];
  const match=/^\s*(Forza|Strength|Speciale|Special|Destrezza|Dexterity|Vitalità|Vitality|Intuito|Insight)\s*\+\s*(\d+|Potenza|Power)\s*$/iu.exec(formula);
  if(!match) return [];
  const key=slugText(match[1]);
  let stat:string|null=null;
  let label:string|null=null;
  switch(key){
    case 'forza':
    case 'strength':
      stat='str'; label='Forza'; break;
    case 'speciale':
    case 'special':
      stat='spe'; label='Speciale'; break;
    case 'destrezza':
    case 'dexterity':
      stat='dex'; label='Destrezza'; break;
    case 'vitalita':
    case 'vitality':
      stat='vit'; label='Vitalità'; break;
    case 'intuito':
    case 'insight':
      stat='ins'; label='Intuito'; break;
    default:
      return [];
  }
  const rawStat=attacker.stats?.[stat];
  if(rawStat===null||rawStat===undefined||rawStat===''||!Number.isFinite(Number(rawStat))) return [];
  const attribute=Math.trunc(Number(rawStat));
  const powerToken=match[2];
  let p:number|null=null;
  if(/^\d+$/.test(powerToken)) p=Number(powerToken);
  else if(power!==null&&power!==undefined&&/^\d+$/.test(String(power))) p=Number(String(power));
  if(p===null||attribute+p!==base) return [];
  return [{label,value:attribute},{label:'Potenza effettiva',value:p}];
}

/** A provided reserve can differ from the calculated base. Don't attribute its value to stats. */
export function logBaseSnapshot(
  trace:readonly BaseBreakdownEntry[],
  computed:number|null,
  used:unknown,
  special:boolean,
  manual:boolean
):BaseSnapshot{
  if(special){
    return {baseNote:'Riserva speciale o progressiva: valore registrato, senza scomposizione presunta.'};
  }
  if(typeof used!=='number'||!Number.isInteger(used)||computed===null||computed!==used){
    return {baseNote:'Riserva indicata dal Master o non scomponibile automaticamente.'};
  }
  const sum=trace.reduce((acc,entry)=>acc+entry.value,0);
  if(!trace.length||sum!==used){
    return {baseNote:'Riserva aggregata registrata; formula non scomponibile con certezza.'};
  }
  return {
    baseBreakdown:trace.map((entry)=>({...entry})),
    ...(manual?{baseNote:'Riserva indicata coincidente con la formula calcolata.'}:{}),
  };
}

/** Per-rule trace from the existing mechanic resolver, not another weight formula. */
export function logScaledDetail(source:string,amount:unknown):ScaledDetail|null{
  if((source!=='targetWeight50kg'&&source!=='userWeightAboveTarget50kg')||typeof amount!=='number'||!Number.isInteger(amount)||amount===0){
    return null;
  }
  return {label:source==='targetWeight50kg'?'Peso del bersaglio':'Differenza di peso',value:amount};
}
