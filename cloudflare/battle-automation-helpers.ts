// Pure TypeScript port of the pure helpers in public/api/battle_automation.php.
// Zero DB/PDO/network/filesystem/RNG access and zero input mutation.

export type AutomationState={
  finishedActions?:Readonly<Record<string,unknown>>;
  combatRules?:{actionLimit?:number};
};

export function battleActionLimit(state:AutomationState,key:string):number{
  if(state.finishedActions&&Object.prototype.hasOwnProperty.call(state.finishedActions,key)) return 0;
  return state.combatRules?.actionLimit??5;
}

export function normalizeDigitalCommand(rawBody:Record<string,unknown>):Record<string,unknown>{
  const body:Record<string,unknown>={...rawBody};
  const kind=typeof body.kind==='string'?body.kind:'';
  const main=
    body.action==='submit'&&
    (kind==='move'||kind==='evade'||kind==='clash'||kind==='specialClash'||kind==='capture');
  if(main){
    const prevRoll=body.roll&&typeof body.roll==='object'&&!Array.isArray(body.roll)
      ?(body.roll as Record<string,unknown>)
      :{};
    const nextRoll:Record<string,unknown>={mode:'digital'};
    if(Object.prototype.hasOwnProperty.call(prevRoll,'jumpFly')) nextRoll.jumpFly=prevRoll.jumpFly;
    body.roll=nextRoll;
  }
  const fields=['roll','captureRoll','damageRoll','medicineRoll'];
  const stripped=['faces','successes','automatic','willRerollFace','luckyRerollFace'];
  for(const field of fields){
    const current=body[field];
    if(!current||typeof current!=='object'||Array.isArray(current)) continue;
    const copy:Record<string,unknown>={...(current as Record<string,unknown>),mode:'digital'};
    for(const key of stripped) delete copy[key];
    body[field]=copy;
  }
  return body;
}
