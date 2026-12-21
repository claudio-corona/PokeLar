import {BATTLE_CONDITIONS,statusKeyFromLabel,statusSlug} from './battle-rules.ts';

export function battleStatusParts(raw:unknown){
  const known=new Set<string>(),unknown:string[]=[];
  for(const label of (typeof raw==='string'?raw:'').split(/\s*[,;|/]\s*/u).map(label=>label.trim()).filter(Boolean)){
    const kind=statusKeyFromLabel(label);
    if(kind)known.add(kind);
    else if(statusSlug(label)!=='sano')unknown.push(label);
  }
  return {known,unknown};
}
export function battleStatusLabel(conditions:string[],original:unknown){
  const {unknown}=battleStatusParts(original);
  return [...new Set([...unknown,...conditions.map(id=>BATTLE_CONDITIONS[id]?.label).filter(Boolean)])].join(', ')||'Sano';
}
export const conditionKeys=(conditions:Record<string,unknown>|undefined)=>Object.keys(conditions??{}).sort().join('|');
