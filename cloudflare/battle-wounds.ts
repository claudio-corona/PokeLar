/**
 * Pure TypeScript port of wound, lethal damage, HP room, stabilization, and
 * potion treatment calculations from public/api/battle_wounds.php.
 *
 * No D1, R2, network, filesystem or RNG access. Never mutates inputs.
 */

export type BattleWoundsInput={
  lethalRecord?:number|null;
  untreatedLethal?:number|null;
  hpCurrent:number;
  hpMax:number;
  isMega?:boolean;
  lockedWounds?:number|null;
  shadowLethalHp?:number|null;
};

export type BattleWoundsResult={
  lethal:number;
  verified:boolean;
  reported:number;
  locked:number;
  overlap:number;
};

export type BattleHpRoomInput={
  round?:number|null;
  healBlockedUntil?:number|null;
  campaignHealBlocked?:boolean;
  isMega?:boolean;
  hpCurrent:number;
  hpMax:number;
  lockedWounds?:number|null;
};

export type PotionWoundTreatmentResult=
  |{status:'ok';normal:number;lethal:number}
  |{status:'invalid';reason:string};

export type FormRestoreHpInput={
  hpCurrent:number;
  hpMax:number;
  newFormHpMax:number;
  campaignHealBlocked?:boolean;
};

export type PotionStabilizationRecord={
  campaignHour:number|null;
  treatment:{normal:number;lethal:number}|null;
  untreatedLethal:number|null;
};

/** Mirror of pokelar_battle_wounds from public/api/battle_wounds.php. */
export function computeBattleWounds(input:BattleWoundsInput):BattleWoundsResult{
  const record=input.lethalRecord!==undefined&&input.lethalRecord!==null
    ?input.lethalRecord
    :(input.hpCurrent===0&&input.untreatedLethal!==undefined&&input.untreatedLethal!==null
      ?input.untreatedLethal
      :null);
  const locked=input.isMega?0:Math.max(0,input.lockedWounds??0);
  const shadow=Math.max(0,input.shadowLethalHp??0);
  const overlap=Math.min(locked,record??0,shadow);
  const reported=(record??0)+locked-overlap;
  const maxMissing=Math.max(0,input.hpMax-input.hpCurrent);
  return {
    lethal:Math.min(reported,maxMissing),
    verified:record!==null,
    reported,
    locked,
    overlap
  };
}

/** Mirror of pokelar_battle_hp_room from public/api/battle_wounds.php. */
export function computeBattleHpRoom(input:BattleHpRoomInput):number{
  const round=input.round??Number.MAX_SAFE_INTEGER;
  if(input.healBlockedUntil!==undefined&&input.healBlockedUntil!==null&&input.healBlockedUntil>=round){
    return 0;
  }
  if(input.campaignHealBlocked)return 0;
  const locked=input.isMega?0:Math.max(0,input.lockedWounds??0);
  return Math.max(0,input.hpMax-input.hpCurrent-locked);
}

/**
 * Pure port of pokelar_potion_wound_treatment from public/api/battle_wounds.php.
 * Returns a discriminated union instead of throwing DomainException.
 */
export function computePotionWoundTreatment(
  missing:number,
  lethal:number,
  locked:number,
  remaining:number,
  units:number
):PotionWoundTreatmentResult{
  if(![missing,lethal,locked,remaining,units].every(n=>typeof n==='number'&&Number.isInteger(n))||units<0){
    return {status:'invalid',reason:'Adegua le unità alle ferite curabili e alla capacità curativa residua.'};
  }
  const normal=Math.min(Math.max(0,missing-lethal),units);
  const lethalUnits=units-normal;
  const treatedLethal=Math.floor(lethalUnits/2);
  if(lethalUnits%2!==0||treatedLethal>Math.max(0,lethal-locked)||normal+treatedLethal>remaining){
    return {status:'invalid',reason:'Adegua le unità alle ferite curabili e alla capacità curativa residua.'};
  }
  return {status:'ok',normal,lethal:treatedLethal};
}

/** Mirror of pokelar_battle_form_restore_hp from public/api/battle_wounds.php. */
export function computeFormRestoreHp(input:FormRestoreHpInput):number{
  if(!input.campaignHealBlocked)return input.newFormHpMax;
  if(input.hpCurrent>0){
    return Math.max(1,input.newFormHpMax-Math.max(0,input.hpMax-input.hpCurrent));
  }
  return 0;
}

/** Pure builder matching pokelar_battle_stabilize payload. */
export function buildStabilizationState(campaignHour:number|null):{campaignHour:number|null}{
  return {campaignHour:typeof campaignHour==='number'&&Number.isInteger(campaignHour)?campaignHour:null};
}

/** Pure builder matching pokelar_record_potion_stabilization payload. */
export function buildPotionStabilizationRecord(input:{
  campaignHour:number|null;
  treatment:{normal:number;lethal:number}|null;
  untreatedLethal?:number|null;
}):PotionStabilizationRecord{
  return {
    campaignHour:typeof input.campaignHour==='number'&&Number.isInteger(input.campaignHour)?input.campaignHour:null,
    treatment:input.treatment?{normal:input.treatment.normal,lethal:input.treatment.lethal}:null,
    untreatedLethal:input.untreatedLethal===undefined?null:input.untreatedLethal
  };
}
