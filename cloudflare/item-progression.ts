import {fail} from './auth.ts';

export const socialKeys=['tough','cool','beauty','cute','clever'];
export const itemAttributeKeys=['str','dex','spe','vit','ins'];
export const itemProgressionKeys=[...socialKeys,...itemAttributeKeys];
export const trainerAttributeFields:Record<string,string>={str:'strength',dex:'dexterity',spe:'special',vit:'vitality',ins:'insight'};
export type ItemProgression = {
  rank:number|null;
  attributes:Record<string,number>;
  social:Record<string,number>;
  skills?:Record<string,number>;
  pending:Record<string,number>;
  allocated:Record<string,Record<string,number>>;
  limits:Record<string,number>;
};

/** Skill correnti dell'allenatore: il profilo è la fonte autorevole; se la mappa
 *  non c'è ancora, la scheda fa da seed senza azzerare i valori storici. */
export function effectiveTrainerSkills(
  profileSkills:unknown,sheetSkills:Record<string,number>
):Record<string,number>{
  if(profileSkills&&typeof profileSkills==='object'&&!Array.isArray(profileSkills)){
    const out:Record<string,number>={};
    for(const [key,value] of Object.entries(profileSkills as Record<string,unknown>)){
      if(typeof value==='number'&&Number.isFinite(value))out[key]=value;
    }
    return out;
  }
  return {...sheetSkills};
}

export function spendItemPoints(progress:ItemProgression,stat:string,amount:number){
  if(progress.rank===null)fail(409,'TRAIT_RANK_REQUIRED','Imposta prima il rango per applicare un incremento permanente.');
  const bucket=socialKeys.includes(stat)?'social':'attributes';
  const available=progress.pending[bucket]??0;
  if(!itemProgressionKeys.includes(stat)||!Number.isSafeInteger(amount)||amount<1||amount>available||
    (bucket==='attributes'&&!Object.hasOwn(progress.attributes,stat)))
    fail(409,'TRAIT_POINTS_UNAVAILABLE','Punti disponibili o campo non validi.');
  const value=(progress[bucket][stat]??0)+amount;
  if(bucket==='attributes'&&(!(progress.limits[stat]>0)||value>progress.limits[stat]))
    fail(409,'TRAIT_LIMIT','Limite dell’attributo non configurato o superato.');
  progress[bucket]={...progress[bucket],[stat]:value};
  progress.pending={...progress.pending,[bucket]:available-amount};
  const allocation=progress.allocated[bucket]??{};
  progress.allocated={...progress.allocated,[bucket]:{...allocation,[stat]:(allocation[stat]??0)+amount}};
}

type Effect={type?:string;stat?:string;amount?:number;respectAttributeLimit?:boolean};

export function projectItemTraits(
  data:ItemProgression,effects:Effect[],bucket:'social'|'attributes',pokemon:boolean
){
  const values={...data[bucket]};
  const totals=new Map<string,{capped:number;unlimited:number}>();
  for(const effect of effects){
    if((effect.type!=='campaignTrait'&&effect.type!=='rareCandy')||!effect.stat||
      !itemProgressionKeys.includes(effect.stat)||!Object.hasOwn(values,effect.stat)||typeof effect.amount!=='number')continue;
    const total=totals.get(effect.stat)??{capped:0,unlimited:0};
    total[pokemon&&effect.respectAttributeLimit?'capped':'unlimited']+=effect.amount;
    totals.set(effect.stat,total);
  }
  for(const [stat,{capped,unlimited}] of totals){
    const base=values[stat],limit=data.limits[stat];
    values[stat]=Math.max(1,base+unlimited+(limit==null?0:Math.min(capped,Math.max(0,limit-base))));
  }
  return values;
}
