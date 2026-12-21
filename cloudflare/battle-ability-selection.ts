export type BattleAbility={id:number;name:string;slug?:string;nameEn?:string};

// Possession, rather than the sheet's on/off flag, determines available choices.
export function battleAbilityOptions(raw:unknown):BattleAbility[]{
  if(!Array.isArray(raw))return [];
  const options=new Map<number,BattleAbility>();
  for(const entry of raw){
    if(!entry||typeof entry!=='object'||!Number.isSafeInteger(entry.id)||entry.id<1||
      typeof entry.name!=='string'||!entry.name.trim())continue;
    options.set(entry.id,{id:entry.id,name:entry.name,
      ...(typeof entry.slug==='string'?{slug:entry.slug}:{}),
      ...(typeof entry.nameEn==='string'?{nameEn:entry.nameEn}:{})});
  }
  return [...options.values()];
}
