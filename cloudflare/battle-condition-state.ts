import {fail} from './auth.ts';
import {BATTLE_CONDITIONS} from './battle-rules.ts';

// Only the public condition-card fields enter encounter state. Private provenance stays in D1.
export function conditionRecord(kind:string,raw:unknown){
  if(raw!=null&&(typeof raw!=='object'||Array.isArray(raw)))fail(409,'BATTLE_CONDITION_STATE_INVALID');
  const record=raw&&typeof raw==='object'?raw as Record<string,unknown>:{};
  if(record.corroded||record.bypassedImmunity)fail(501,'BATTLE_CONDITION_VARIANT_NOT_MIGRATED');
  for(const key of ['appliedRound','elapsed','successes','iceHp','expiresRound','poisonHealRounds','earlyBirdTurns'])
    if(record[key]!=null&&(typeof record[key]!=='number'||!Number.isSafeInteger(record[key])||Number(record[key])<0))
      fail(409,'BATTLE_CONDITION_STATE_INVALID');
  const count=(key:string)=>typeof record[key]==='number'&&Number.isSafeInteger(record[key])&&Number(record[key])>=0?Number(record[key]):0;
  const nullable=(key:string)=>typeof record[key]==='number'&&Number.isSafeInteger(record[key])&&Number(record[key])>=0?Number(record[key]):null;
  return {id:kind,origin:typeof record.origin==='string'?record.origin:'Scheda Pokémon',appliedRound:nullable('appliedRound'),
    elapsed:count('elapsed'),successes:count('successes'),iceHp:nullable('iceHp'),expiresRound:nullable('expiresRound'),poisonHealRounds:count('poisonHealRounds'),...(kind==='sleep'&&record.earlyBirdTurns!=null?{earlyBirdTurns:count('earlyBirdTurns')}:{})};
}
export function persistentConditionRecords(raw:Record<string,unknown>){
  return Object.fromEntries(Object.keys(raw).sort().filter(kind=>BATTLE_CONDITIONS[kind]&&BATTLE_CONDITIONS[kind].category!=='volatile')
    .map(kind=>[kind,conditionRecord(kind,raw[kind])]));
}
