import {fail} from './auth.ts';

// Only the metadata adapter is supported here. Other mechanics must not disappear silently.
export function battleCatalogueMetadata(record:Record<string,unknown>){
  let catalog:Record<string,unknown>|undefined;
  if(record.effects_json!=null&&record.effects_json!=='')fail(501,'MOVE_EFFECTS_NOT_MIGRATED');
  if(record.mechanics_json!=null&&record.mechanics_json!==''){
    let profile:unknown;
    try{profile=typeof record.mechanics_json==='string'?JSON.parse(record.mechanics_json):record.mechanics_json;}
    catch{fail(501,'MOVE_MECHANICS_NOT_MIGRATED');}
    const p=profile as {version?:number;mechanics?:Record<string,unknown>[]}|null;
    if(p?.version!==1||!Array.isArray(p.mechanics)||p.mechanics.length!==1||p.mechanics[0]?.kind!=='catalogMove')
      fail(501,'MOVE_MECHANICS_NOT_MIGRATED');
    catalog=p.mechanics[0];
  }
  const power=catalog?.power??record.power;
  const common={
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
