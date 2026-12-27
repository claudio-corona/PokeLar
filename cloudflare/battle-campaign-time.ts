import {isValidActivityRequestKey,normalizeActivityCommand as normalize} from './battle-activity-operations-helpers.ts';
// Pure TypeScript port of pure helpers from public/api/campaign_time.php
// and public/api/campaign_activity_operations.php.
// Zero DB/PDO/network/filesystem/RNG access and zero input mutation.

export function campaignHealBlockExpiry(hour:number):number{
  return (Math.trunc(hour/24)+1)*24;
}

export function campaignHealBlockMessage(expiry:number):string{
  return `Cure bloccate fino al giorno ${Math.trunc(expiry/24)}.`;
}

export function requireHealingDay(
  clock:{campaign_hour?:number|null}|null|undefined
):{ok:true;hour:number}|{ok:false;reason:string}{
  if(clock?.campaign_hour===undefined||clock.campaign_hour===null){
    return {ok:false,reason:'Imposta il tempo di campagna prima di consumare questo strumento.'};
  }
  return {ok:true,hour:Math.trunc(clock.campaign_hour)};
}

export function validateActivityRequestKey(key:string):{ok:true}|{ok:false;code:400;reason:string}{
  if(!isValidActivityRequestKey(key)){
    return {ok:false,code:400,reason:'Identificativo attività non valido.'};
  }
  return {ok:true};
}

export function normalizeActivityCommand(
  value:unknown
):{ok:true;value:unknown}|{ok:false;code:400;reason:string}{
  const result=normalize(value);
  return result.ok?result:{...result,code:400};
}

export function serializeActivityCommand(
  kind:string,
  command:Record<string,unknown>
):{ok:true;json:string}|{ok:false;code:400;reason:string}{
  const normalized=normalizeActivityCommand(command);
  if(!normalized.ok) return normalized;
  return {ok:true,json:JSON.stringify([kind,normalized.value])};
}
