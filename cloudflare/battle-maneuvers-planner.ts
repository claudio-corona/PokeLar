/**
 * Pure TypeScript port of public/api/battle_maneuvers.php:
 * - pokelar_battle_maneuver_guard (lines 12-30)
 * - pokelar_battle_maneuver_input (lines 32-97)
 * - pokelar_battle_maneuver_resolve (lines 99-226)
 * - pokelar_battle_cover_turn (lines 228-234)
 *
 * Reuses battleFormulaPool (battle-formulas.ts), effectiveBattleSuccesses /
 * hasOrdinaryTurn (battle-rules.ts), isSupportMove (battle-held-passives.ts),
 * and grantHelpAnotherDice / clearManeuverCoverForTurn (battle-dance-and-maneuvers.ts).
 *
 * Zero D1/PDO/R2/network/filesystem/RNG/clock access. Never mutates inputs.
 */

import {battleFormulaPool} from './battle-formulas.ts';
import {
  effectiveBattleSuccesses,
  hasOrdinaryTurn,
  type BattleRoll,
  type TurnParticipant,
} from './battle-rules.ts';
import {isSupportMove} from './battle-held-passives.ts';
import {
  clearManeuverCoverForTurn,
  grantHelpAnotherDice,
} from './battle-dance-and-maneuvers.ts';

export type ManeuverKind=
  |'ambush'
  |'cover-an-ally'
  |'grapple'
  |'help-another'
  |'stabilize-an-ally'
  |'flee';

export type ManeuverParticipant=TurnParticipant&{
  key:string;
  name?:string;
  team:string;
  pokemonId?:number|null;
  trainerId?:number|null;
  active?:boolean;
  inArena?:boolean;
  initiative?:number;
  outOfRange?:readonly string[];
  manualOutOfRange?:boolean;
};

export type ManeuverCard={
  hpCurrent?:number;
  loyalty?:number;
  stats?:Readonly<Record<string,number>>;
  skills?:Readonly<Record<string,unknown>>;
  abilities?:readonly (string|{slug?:string;name?:string;nameEn?:string;isActive?:boolean})[];
  [key:string]:unknown;
};

export type ManeuverPendingAction={
  id?:string;
  key:string;
  kind:string;
  maneuver?:boolean;
  maneuverParent?:string|null;
  maneuverHour?:number|null;
  targets?:string[];
  originalTargets?:string[];
  roll?:BattleRoll;
  deferredSkill?:{formula?:string};
  move?:{category?:string;accuracyFormula?:string;targetAccuracyPenalties?:Readonly<Record<string,unknown>>};
  damageByTarget?:Readonly<Record<string,unknown>>;
  responsesByTarget?:Readonly<Record<string,unknown>>;
  maneuverHelp?:Record<string,number>;
  reactionRule?:{timing?:string;number?:number};
  reactionTo?:string;
  reactionRoot?:string;
};

export type ManeuverState={
  round:number;
  activeKey?:string|null;
  participants:Readonly<Record<string,ManeuverParticipant>>;
  pending:Readonly<Record<string,ManeuverPendingAction>>;
  maneuverUses?:Readonly<Record<string,Record<string,number>>>;
  combatEffects?:Readonly<Record<string,Record<string,unknown>>>;
  effects?:Readonly<Record<string,Record<string,unknown>>>;
  ambush?:{source:string;target:string}|null;
};

export const MANEUVER_FORMULAS:Readonly<Record<Exclude<ManeuverKind,'help-another'>,string>>={
  ambush:'Destrezza + Furtività',
  'cover-an-ally':'Volontà',
  grapple:'Forza + Atletica/Lotta',
  'stabilize-an-ally':'Acume + Medicina',
  flee:'Destrezza + Atletica',
};

function isReactionManeuver(kind:ManeuverKind):boolean{
  return kind==='cover-an-ally'||kind==='help-another';
}

function isAccessible(source:ManeuverParticipant,target:ManeuverParticipant):boolean{
  if(source.key===target.key)return true;
  if(source.outOfRange?.includes(target.key))return false;
  if(target.manualOutOfRange)return false;
  return true;
}

/** Pure validation port of pokelar_battle_maneuver_input (battle_maneuvers.php:32-97). */
export function planManeuverInput(opts:{
  kind:ManeuverKind;
  state:ManeuverState;
  source:ManeuverParticipant;
  card:ManeuverCard;
  targets:readonly string[];
  parentId?:string|null;
  campaignHour?:number|null;
  cannotSwitchReason?:string|null;
  roll?:BattleRoll;
  accuracyMinimum?:number;
  hasPendingResponseForAlly?:boolean;
  hasRunAwayAbility?:boolean;
}):
  |{status:'error';reason:string}
  |{
    status:'ready';
    formula:string;
    pool:number;
    difficulty:number;
    maneuverParent:string|null;
    maneuverHour:number|null;
    reactionRule:null|{timing:'early';number:1};
    reactionTo:string|null;
    consumedRunAwayDice:boolean;
  }{
  const {kind,state,source,card,targets}=opts;
  const key=source.key;
  const reaction=isReactionManeuver(kind);
  const hour=kind==='stabilize-an-ally'?(opts.campaignHour??null):null;

  for(const action of Object.values(state.pending)){
    if(action.key===key&&action.maneuver){
      return {status:'error',reason:'Risolvi prima la manovra già in attesa.'};
    }
  }
  const usageToken=hour??state.round;
  if(state.maneuverUses?.[key]?.[kind]===usageToken){
    return {status:'error',reason:'Manovra già utilizzata.'};
  }

  const turn=state.activeKey?state.participants[state.activeKey]:undefined;
  const trainerFlee=
    kind==='flee'&&
    !source.pokemonId&&
    !source.inArena&&
    Boolean(source.trainerId)&&
    Boolean(turn?.active)&&
    Boolean(turn?.pokemonId)&&
    turn?.trainerId===source.trainerId&&
    turn?.team===source.team;

  if(kind!=='ambush'&&!reaction&&!trainerFlee&&(state.activeKey??key)!==key){
    return {status:'error',reason:'Attendi il turno del combattente.'};
  }
  if(kind==='ambush'&&Object.values(state.participants).some((p)=>p.initiative!==undefined)){
    return {status:'error',reason:'Dichiara Imboscata prima dell’iniziativa.'};
  }
  if(kind==='flee'&&opts.cannotSwitchReason){
    return {status:'error',reason:`${opts.cannotSwitchReason} impedisce la fuga.`};
  }
  if(kind==='cover-an-ally'&&source.pokemonId&&(card.loyalty??0)<=2){
    return {status:'error',reason:'Lealtà insufficiente per proteggere un alleato.'};
  }

  if(kind!=='flee'&&kind!=='help-another'){
    const tKey=targets[0]??'';
    const target=state.participants[tKey];
    const expectsAlly=kind==='cover-an-ally'||kind==='stabilize-an-ally';
    if(targets.length!==1||!target||target.key===key||(target.team===source.team)!==expectsAlly){
      return {status:'error',reason:'Scegli un bersaglio valido per la manovra.'};
    }
    if(!isAccessible(source,target)){
      return {status:'error',reason:'Bersaglio fuori portata.'};
    }
  }

  const parentId=opts.parentId??'';
  const parent=parentId?state.pending[parentId]:undefined;
  if(reaction){
    const ally=kind==='help-another'?(parent?.key??''):(targets[0]??'');
    const allyMember=ally?state.participants[ally]:undefined;
    if(!parent||!allyMember||ally===key||allyMember.team!==source.team){
      return {status:'error',reason:'Scegli l’azione e l’alleato coinvolto.'};
    }
    if(kind==='help-another'&&!isAccessible(source,allyMember)){
      return {status:'error',reason:'Bersaglio fuori portata.'};
    }
    if(parent.reactionRule?.timing==='late'){
      return {status:'error',reason:'Una manovra di Reazione normale non può rispondere a una Reazione tardiva.'};
    }
    if(kind==='help-another'){
      const hasFormula=Boolean(parent.move?.accuracyFormula??parent.deferredSkill?.formula);
      if(
        parent.roll||
        (parent.kind!=='move'&&!parent.deferredSkill)||
        Boolean(parent.maneuverHelp?.[key])||
        Object.keys(parent.maneuverHelp??{}).length>=3||
        !hasFormula
      ){
        return {status:'error',reason:'Il tiro dell’alleato non può ricevere altro Aiuto.'};
      }
    }
    if(kind==='cover-an-ally'){
      const attacker=state.participants[parent.key];
      if(
        !parent.targets?.includes(ally)||
        parent.kind!=='move'||
        isSupportMove(parent.move??{})||
        Boolean(parent.damageByTarget?.[ally])||
        Boolean(parent.responsesByTarget?.[ally])||
        Boolean(opts.hasPendingResponseForAlly)||
        attacker?.team===source.team
      ){
        return {status:'error',reason:'L’attacco non può essere deviato.'};
      }
    }
  }

  const formula=kind==='help-another'
    ?String(parent?.move?.accuracyFormula??parent?.deferredSkill?.formula??'')
    :MANEUVER_FORMULAS[kind];
  const basePool=battleFormulaPool(formula,card);
  if(basePool===null){
    return {status:'error',reason:'Registra il tiro della manovra.'};
  }
  let pool=basePool;
  let consumedRunAwayDice=false;
  if(kind==='flee'&&opts.hasRunAwayAbility){
    const bonus=typeof state.combatEffects?.[key]?.runAwayDice==='number'
      ?(state.combatEffects[key].runAwayDice as number)
      :0;
    pool+=bonus;
    consumedRunAwayDice=true;
  }
  pool=Math.min(100,pool);
  const difficulty=kind==='ambush'||kind==='help-another'?1:(opts.accuracyMinimum??1);
  return {
    status:'ready',
    formula,
    pool,
    difficulty,
    maneuverParent:reaction?parentId:null,
    maneuverHour:hour,
    reactionRule:reaction?{timing:'early',number:1}:null,
    reactionTo:reaction?parentId:null,
    consumedRunAwayDice,
  };
}

/** Pure resolution port of pokelar_battle_maneuver_resolve (battle_maneuvers.php:99-226). */
export function planManeuverResolve(opts:{
  state:ManeuverState;
  source:ManeuverParticipant;
  pending:ManeuverPendingAction&{roll:BattleRoll};
  decision:'confirm'|'fail'|'cancel';
  campaignHour?:number|null;
  oppositionRolls?:Readonly<Record<string,'pass'|BattleRoll>>;
  lethalWounds?:number;
  woundsVerified?:boolean;
  fleeOutcome?:'end'|'withdraw';
  cannotSwitchReasons?:Readonly<Record<string,string|null>>;
  hpByKey?:Readonly<Record<string,number>>;
}):
  |{status:'error';reason:string}
  |{
    status:'resolved';
    decision:'confirm'|'fail'|'cancel';
    passed:boolean;
    helpDice:number|null;
    fleeEnd:boolean;
    recalledKeys:string[];
    locationExits:Array<{key:string;outcome:'recalled'|'fled'}>;
    stabilizedTargetKey:string|null;
    guidedWounds:boolean;
    nextParticipants:Record<string,ManeuverParticipant>;
    nextPending:Record<string,ManeuverPendingAction>;
    nextEffects:Record<string,Record<string,unknown>>;
    nextCombatEffects:Record<string,Record<string,unknown>>;
    nextAmbush:{source:string;target:string}|null|undefined;
    nextManeuverUses:Record<string,Record<string,number>>;
  }{
  const {state,source,pending,oppositionRolls={},hpByKey={},cannotSwitchReasons={}}=opts;
  const kind=pending.kind as ManeuverKind;
  const key=source.key;
  const targetKey=pending.targets?.[0]??'';

  if(kind==='stabilize-an-ally'&&(pending.maneuverHour??null)!==(opts.campaignHour??null)){
    return {status:'error',reason:'Ora di campagna cambiata: annulla e ripresenta Stabilizzare.'};
  }
  if(kind==='ambush'&&Object.values(state.participants).some((p)=>p.initiative!==undefined)){
    return {status:'error',reason:'L’iniziativa è già stata registrata: annulla Imboscata.'};
  }

  const nextParticipants:Record<string,ManeuverParticipant>=Object.fromEntries(
    Object.entries(state.participants).map(([k,v])=>[k,{...v}])
  );
  const nextPending:Record<string,ManeuverPendingAction>=Object.fromEntries(
    Object.entries(state.pending).map(([k,v])=>[
      k,
      {
        ...v,
        ...(v.targets?{targets:[...v.targets]}:{}),
        ...(v.originalTargets?{originalTargets:[...v.originalTargets]}:{}),
        ...(v.maneuverHelp?{maneuverHelp:{...v.maneuverHelp}}:{}),
      },
    ])
  );
  const nextEffects:Record<string,Record<string,unknown>>=Object.fromEntries(
    Object.entries(state.effects??{}).map(([k,v])=>[k,{...v}])
  );
  const nextCombatEffects:Record<string,Record<string,unknown>>=Object.fromEntries(
    Object.entries(state.combatEffects??{}).map(([k,v])=>[k,{...v}])
  );
  const nextManeuverUses:Record<string,Record<string,number>>=Object.fromEntries(
    Object.entries(state.maneuverUses??{}).map(([k,v])=>[k,{...v}])
  );
  let nextAmbush=state.ambush?{...state.ambush}:state.ambush;

  const successes=effectiveBattleSuccesses(pending.roll);
  let passed=opts.decision==='confirm'&&Boolean(pending.roll.passed);
  let helpDice:number|null=null;
  let fleeEnd=false;
  let recalledKeys:string[]=[];
  const locationExits:Array<{key:string;outcome:'recalled'|'fled'}>=[];
  let stabilizedTargetKey:string|null=null;
  let guidedWounds=false;

  if(passed&&kind!=='flee'){
    const recipient=kind==='help-another'
      ?(pending.maneuverParent?nextPending[pending.maneuverParent]?.key??'':'')
      :targetKey;
    const recMember=nextParticipants[recipient];
    if(!recMember?.active){
      return {status:'error',reason:'Il bersaglio della manovra non è più in campo.'};
    }
    if(!isAccessible(source,recMember)){
      return {status:'error',reason:'Bersaglio fuori portata.'};
    }
  }

  if(passed&&(kind==='ambush'||kind==='grapple'||kind==='flee')){
    const opponents=kind==='flee'
      ?Object.values(nextParticipants).filter((p)=>p.active&&p.team!==source.team)
      :(nextParticipants[targetKey]?[nextParticipants[targetKey]]:[]);
    for(const opp of opponents){
      if(hpByKey[opp.key]!==undefined&&hpByKey[opp.key]<=0)continue;
      const oppRoll=oppositionRolls[opp.key];
      if(oppRoll==='pass'&&kind==='flee')continue;
      if(!oppRoll||oppRoll==='pass'){
        return {status:'error',reason:`Registra la resistenza di ${opp.name??opp.key}.`};
      }
      if(successes<=effectiveBattleSuccesses(oppRoll))passed=false;
    }
  }

  if(passed&&kind==='stabilize-an-ally'){
    const lethal=opts.lethalWounds??0;
    const adjusted=successes-lethal;
    passed=adjusted>=(pending.roll.difficulty??1);
    if(pending.maneuverHour==null||!opts.woundsVerified)guidedWounds=true;
    if(passed)stabilizedTargetKey=targetKey;
  }

  if(passed&&kind==='grapple'){
    const effKey=`grapple:${key}`;
    nextEffects[effKey]={
      key:effKey,
      kind:'Blocco',
      name:'Lotta in presa',
      team:nextParticipants[targetKey]?.team??'',
      rounds:null,
      secret:false,
      protectedKey:targetKey,
      linkedTarget:key,
      timingBlock:true,
      owner:key,
      grapple:true,
    };
  }

  if(passed&&kind==='ambush'){
    if(nextAmbush){
      return {status:'error',reason:'Un’Imboscata è già pronta.'};
    }
    nextAmbush={source:key,target:targetKey};
  }

  if(passed&&kind==='flee'){
    if(cannotSwitchReasons[key]){
      return {status:'error',reason:`${cannotSwitchReasons[key]} impedisce la fuga.`};
    }
    if(!source.pokemonId){
      const leaving=[key];
      for(const member of Object.values(nextParticipants)){
        if(member.active&&member.pokemonId&&source.trainerId&&member.trainerId===source.trainerId){
          if(cannotSwitchReasons[member.key]){
            return {status:'error',reason:`${member.name??member.key} · ${cannotSwitchReasons[member.key]} impedisce il richiamo.`};
          }
          leaving.push(member.key);
        }
      }
      for(const other of Object.values(nextPending)){
        if(leaving.includes(other.key)||other.targets?.some((t)=>leaving.includes(t))){
          return {status:'error',reason:'Risolvi prima le azioni in attesa dei partecipanti in fuga.'};
        }
      }
      for(const lk of leaving)nextParticipants[lk].active=false;
      recalledKeys=leaving.slice(1);
      for(const rk of recalledKeys)locationExits.push({key:rk,outcome:'recalled'});
      const teams=new Set<string>();
      for(const member of Object.values(nextParticipants)){
        const hp=hpByKey[member.key]??1;
        if(hasOrdinaryTurn(member)&&hp>0)teams.add(member.team);
      }
      if(teams.size<2)fleeEnd=true;
    }else{
      const activeCount=Object.values(nextParticipants).filter((p)=>p.active&&(p.pokemonId||p.inArena)).length;
      const exit=activeCount<=2?'end':opts.fleeOutcome;
      if(exit==='end')fleeEnd=true;
      else if(exit==='withdraw')nextParticipants[key].active=false;
      else return {status:'error',reason:'Indica se ritirare il partecipante o concludere lo scontro.'};
    }
    locationExits.push({key,outcome:'fled'});
  }

  const parentId=pending.maneuverParent??'';
  if(passed&&kind==='cover-an-ally'){
    const parent=parentId?nextPending[parentId]:undefined;
    if(
      !parent||
      !parent.targets?.includes(targetKey)||
      Boolean(parent.damageByTarget?.[targetKey])||
      Boolean(parent.responsesByTarget?.[targetKey])||
      parent.targets.includes(key)
    ){
      return {status:'error',reason:'L’attacco non può più essere deviato.'};
    }
    parent.targets=parent.targets.map((id)=>id===targetKey?key:id);
    if(parent.originalTargets){
      parent.originalTargets=parent.originalTargets.map((id)=>id===targetKey?key:id);
    }
    if(parent.move?.targetAccuracyPenalties){
      const copy={...parent.move.targetAccuracyPenalties};
      delete copy[targetKey];
      parent.move={...parent.move,targetAccuracyPenalties:copy};
    }
    nextCombatEffects[targetKey]={...(nextCombatEffects[targetKey]??{}),maneuverCover:key};
  }

  if(kind==='help-another'&&opts.decision==='confirm'){
    const parent=parentId?nextPending[parentId]:undefined;
    if(!parent||parent.roll||Object.keys(parent.maneuverHelp??{}).length>=3){
      return {status:'error',reason:'Il tiro non può più ricevere Aiuto.'};
    }
    const faces=pending.roll.faces??[];
    const grant=grantHelpAnotherDice({
      existingHelp:parent.maneuverHelp,
      helperKey:key,
      faces,
    });
    if(!grant.ok){
      return {status:'error',reason:grant.reason};
    }
    parent.maneuverHelp=grant.nextHelp;
    helpDice=grant.granted;
    passed=true;
  }

  nextManeuverUses[key]={
    ...(nextManeuverUses[key]??{}),
    [kind]:pending.maneuverHour??state.round,
  };

  return {
    status:'resolved',
    decision:passed?opts.decision:'fail',
    passed,
    helpDice,
    fleeEnd,
    recalledKeys,
    locationExits,
    stabilizedTargetKey,
    guidedWounds,
    nextParticipants,
    nextPending,
    nextEffects,
    nextCombatEffects,
    nextAmbush,
    nextManeuverUses,
  };
}

/** Pure non-mutating wrapper reusing clearManeuverCoverForTurn (battle-dance-and-maneuvers.ts). */
export function planCoverTurnClear(
  combatEffects:Readonly<Record<string,Record<string,unknown>>>|undefined,
  arrivingKey:string|null
):Record<string,Record<string,unknown>>{
  return clearManeuverCoverForTurn(combatEffects,arrivingKey);
}
