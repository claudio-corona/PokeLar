import {BATTLE_CONDITIONS,typeKey,statusSlug} from './battle-rules.ts';
import {abilitySlugs} from './battle-held.ts';
export type ConditionSubject={types?:string;species?:string;abilities?:string[]};
const has=(subject:ConditionSubject,...names:string[])=>abilitySlugs(subject.abilities).some(name=>names.includes(name));

// Ported from status_immune/new_condition_blocked in the source battle engine.
export function battleConditionImmune(subject:ConditionSubject,kind:string,weather:string|null,newCondition=true){
  if(has(subject,'comatose','sonno-assoluto'))return true;
  const blockedTypes:Record<string,string[]>={poison:['poison','steel'],toxic:['poison','steel'],
    burn:['fire'],majorBurn:['fire'],severeBurn:['fire'],freeze:['ice'],paralysis:['electric']};
  const types=(subject.types??'').split(/[\s/,;|]+/).map(typeKey);
  if((blockedTypes[kind]??[]).some(type=>types.includes(type as ReturnType<typeof typeKey>)))return true;
  const abilities:Record<string,string[]>={
    burn:['water-veil','idrovelo','thermal-exchange','termoscambio'],majorBurn:['water-veil','idrovelo','thermal-exchange','termoscambio'],
    severeBurn:['water-veil','idrovelo','thermal-exchange','termoscambio'],freeze:['magma-armor','magmascudo'],
    paralysis:['limber','scioltezza'],sleep:['insomnia','insonnia','vital-spirit','spiritovivo','sweet-veil','dolcevelo'],
    confusion:['own-tempo','mente-locale'],flinch:['inner-focus','forza-interiore'],attraction:['oblivious','indifferenza']
  };
  if(has(subject,...abilities[kind]??[]))return true;
  if(!newCondition)return false;
  if(weather==='sole-cocente'&&has(subject,'leaf-guard','fogliamanto'))return true;
  if(BATTLE_CONDITIONS[kind]?.category!=='volatile'&&(has(subject,'purifying-salt','sale-purificante')||
    statusSlug(subject.species??'').includes('core')&&has(subject,'shields-down','scudosoglia')))return true;
  return false;
}
export function battleStatusDamageSuppressed(subject:ConditionSubject,kind:string,bypassed=false){
  return has(subject,'magic-guard','magicscudo')||
    ['poison','toxic'].includes(kind)&&(has(subject,'poison-heal','velencura')||(!bypassed&&has(subject,'immunity','immunita')))||
    ['burn','majorBurn'].includes(kind)&&has(subject,'water-bubble','bolladacqua','heatproof','antifuoco');
}
export function battlePoisonHeal(subject:ConditionSubject){return has(subject,'poison-heal','velencura');}
