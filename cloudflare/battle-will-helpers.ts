import {effectiveBattleSuccesses,type BattleRoll} from './battle-rules.ts';

/**
 * Pure TypeScript port of Will state, pain penalty, spend validation, and
 * Fate roll helpers from public/api/battle_will.php.
 *
 * No D1, R2, network, filesystem or RNG access. Never mutates inputs.
 */

export type WillPurpose='pain'|'reroll'|'fate';

export type WillVitals={
  hpCurrent:number;
  hpMax:number;
  willCurrent:number;
  willMax:number;
};

export type WillUsageRecord={
  painIgnored?:number;
  spentLast?:boolean;
  roundMode?:'reroll'|'fate'|null;
  round?:number;
};

export type WillHelperState={
  round:number;
  will?:Readonly<Record<string,WillUsageRecord>>;
};

export type WillParticipant={
  key:string;
  name:string;
  trainerId:number|null;
  active?:boolean;
};

export type WillEvent={
  kind:'will';
  label:string;
  trainerId:number|null;
  key:string;
  public:false;
  will:{purpose:WillPurpose;before:number;after:number};
};

export type SpendWillPlan=
  |{
    status:'ok';
    willBefore:number;
    willAfter:number;
    nextWillEntry:Required<WillUsageRecord>;
    event:WillEvent;
  }
  |{status:'blocked';reason:string};

/** Mirror of pokelar_battle_pain from public/api/battle_will.php. */
export function battlePainPenaltyFromVitals(vitals:Pick<WillVitals,'hpCurrent'|'hpMax'>):number{
  return vitals.hpCurrent<=1?3:(2*vitals.hpCurrent<=vitals.hpMax?1:0);
}

/** Mirror of pokelar_battle_will_state from public/api/battle_will.php. */
export function readWillState(
  state:WillHelperState,
  key:string
):{painIgnored:number;spentLast:boolean;roundMode:'reroll'|'fate'|null}{
  const uses=state.will&&Object.hasOwn(state.will,key)?state.will[key]:undefined;
  const sameRound=uses?.round===state.round;
  return {
    painIgnored:typeof uses?.painIgnored==='number'?Math.trunc(uses.painIgnored):0,
    spentLast:Boolean(uses?.spentLast),
    roundMode:sameRound?(uses?.roundMode??null):null
  };
}

/** Mirror of pokelar_battle_will_event from public/api/battle_will.php. */
export function buildWillEvent(
  participant:Pick<WillParticipant,'key'|'name'|'trainerId'>,
  spend:{purpose:WillPurpose;before:number;after:number}
):WillEvent{
  const suffix=spend.purpose==='pain'
    ?'Ignora una penalità da dolore'
    :spend.purpose==='reroll'
      ?'Ritira un dado fallito per tiro nel round'
      :'Forza il destino · +1 successo';
  return {
    kind:'will',
    label:`${participant.name} · ${suffix}`,
    trainerId:participant.trainerId,
    key:participant.key,
    public:false,
    will:{...spend}
  };
}

/** Pure non-mutating validation & planning port of pokelar_battle_spend_will. */
export function planSpendWill(
  state:WillHelperState,
  participant:WillParticipant|null|undefined,
  vitals:WillVitals|null|undefined,
  purpose:string
):SpendWillPlan{
  if(!participant||!participant.active){
    return {status:'blocked',reason:'Puoi usare la Volontà soltanto per un tuo partecipante in campo.'};
  }
  if(!vitals||vitals.hpCurrent<1||vitals.willCurrent<1){
    return {status:'blocked',reason:'Il partecipante non può spendere altri Punti Volontà.'};
  }
  const uses=readWillState(state,participant.key);
  let {painIgnored,roundMode}=uses;

  if(purpose==='pain'){
    if(painIgnored>=battlePainPenaltyFromVitals(vitals)){
      return {status:'blocked',reason:'Non ci sono altre penalità da dolore da ignorare.'};
    }
    painIgnored+=1;
  }else if(purpose==='reroll'){
    if(roundMode!==null){
      return {status:'blocked',reason:'Hai già usato la Volontà per modificare i tiri di questo round.'};
    }
    roundMode='reroll';
  }else if(purpose==='fate'){
    if(roundMode==='reroll'){
      return {status:'blocked',reason:'In questo round è già attivo il ritiro dei dadi.'};
    }
    roundMode='fate';
  }else{
    return {status:'blocked',reason:'Uso della Volontà non valido.'};
  }

  const willBefore=vitals.willCurrent;
  const willAfter=willBefore-1;
  const spentLast=willAfter===0;
  const nextWillEntry:Required<WillUsageRecord>={
    painIgnored,
    spentLast,
    roundMode,
    round:state.round
  };
  return {
    status:'ok',
    willBefore,
    willAfter,
    nextWillEntry,
    event:buildWillEvent(participant,{purpose,before:willBefore,after:willAfter})
  };
}

/** Pure non-mutating port of pokelar_battle_fate_roll from public/api/battle_will.php. */
export function applyFateRoll(roll:BattleRoll):BattleRoll{
  const next:BattleRoll={
    ...roll,
    faces:[...roll.faces],
    automatic:roll.automatic+1,
    willFate:true
  };
  delete next.effectiveSuccesses;
  const effective=effectiveBattleSuccesses(next);
  next.effectiveSuccesses=effective;
  next.passed=effective>=next.difficulty;
  return next;
}
