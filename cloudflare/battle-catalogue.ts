import {addedGroups} from './battle-added-effects.ts';
import {fail} from './auth.ts';

// The roster also includes moves that still require unsupported mechanics.
// Avoid evaluating effect profiles and constructing API errors for every refresh.
export function cataloguePreview(record:Record<string,unknown>){
  let catalog:Record<string,unknown>|undefined;
  if(record.mechanics_json!=null&&record.mechanics_json!==''){
    let profile:unknown;
    try{profile=typeof record.mechanics_json==='string'?JSON.parse(record.mechanics_json):record.mechanics_json;}
    catch{return null;}
    const p=profile as {version?:number;mechanics?:Record<string,unknown>[]}|null;
    if(p?.version!==1||!Array.isArray(p.mechanics)||p.mechanics.length!==1||p.mechanics[0]?.kind!=='catalogMove')
      return null;
    catalog=p.mechanics[0];
  }
  const power=catalog?.power??record.power;
  const penalty=String(catalog?.penalty??record.accuracy_penalty??'').trim().match(/^[−-]?(\d+)$/u);
  const common={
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
