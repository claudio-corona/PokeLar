// Pure TypeScript port of pure helpers from public/api/battle_followup_abilities.php
// and public/api/battle_maneuvers.php.
// Zero DB/PDO/network/filesystem/RNG access and zero input mutation.

function slugText(raw:string):string{
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g,'')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g,'-')
    .replace(/^-+|-+$/g,'');
}

export function isDanceMove(nameEn:string|null|undefined):boolean{
  return /(?:^|-)dance(?:-|$)/.test(slugText(String(nameEn??'')));
}

export function buildDanceOptions(opts:{
  mode:string;
  targets:readonly string[];
  participantNames:Readonly<Record<string,string>>;
}):Record<string,string>{
  const options:Record<string,string>={skip:'Rinuncia'};
  if(opts.mode==='randomEnemy'){
    options.random='Sorteggia un nemico';
  }else if(['area','enemies','allies','selfAndAllies'].includes(opts.mode)){
    options.all='Bersagli a portata';
  }else{
    for(const targetKey of opts.targets){
      options[targetKey]=opts.participantNames[targetKey]??targetKey;
    }
  }
  return options;
}

const STRIPPED_DANCE_FIELDS=[
  'sheerForce',
  'defeatist',
  'abilityCannotEvade',
  'abilityCannotEvadeTargets',
  'targetAccuracyPenalties',
  'chargedAbility',
] as const;

export function sanitizeDanceMoveCopy<T extends Record<string,unknown>>(move:T):Record<string,unknown>{
  const copy:Record<string,unknown>={...move};
  for(const field of STRIPPED_DANCE_FIELDS){
    delete copy[field];
  }
  return copy;
}

export function clearManeuverCoverForTurn(
  combatEffects:Readonly<Record<string,Record<string,unknown>>>|undefined,
  arrivingKey:string|null
):Record<string,Record<string,unknown>>{
  const next:Record<string,Record<string,unknown>>={};
  for(const [covered,effects] of Object.entries(combatEffects??{})){
    const copy={...effects};
    if(arrivingKey!==null&&copy.maneuverCover===arrivingKey){
      delete copy.maneuverCover;
    }
    next[covered]=copy;
  }
  return next;
}

/** Grants up to 6 total Help Another dice across at most 3 helpers from faces equal to 6. */
export function grantHelpAnotherDice(opts:{
  existingHelp:Readonly<Record<string,number>>|undefined;
  helperKey:string;
  faces:readonly number[];
}):{ok:true;granted:number;nextHelp:Record<string,number>}|{ok:false;reason:string}{
  const existing={...(opts.existingHelp??{})};
  if(Object.keys(existing).length>=3){
    return {ok:false,reason:'Il tiro non può più ricevere Aiuto.'};
  }
  const sixes=opts.faces.filter((f)=>f===6).length;
  const totalSoFar=Object.values(existing).reduce((acc,n)=>acc+n,0);
  const granted=Math.min(sixes,Math.max(0,6-totalSoFar));
  existing[opts.helperKey]=granted;
  return {ok:true,granted,nextHelp:existing};
}
