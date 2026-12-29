/**
 * Pure TypeScript planners for battle initial state, settings updates,
 * participant configuration, and automatic/manual turn ordering.
 *
 * Ports: public/api/battle_routes.php:1168-1345
 * (pokelar_battle_initial_state, pokelar_battle_setup_settings,
 *  pokelar_battle_configure_participant, pokelar_battle_configure_order).
 *
 * Purity contract:
 * - No D1, R2, network, filesystem, RNG, or clock access.
 * - Never mutates caller-supplied objects.
 */

import {V6_TERRAINS,v6NaturalIds} from './battle-v6-helpers.ts';

export type SetupBattleParticipant={
  key:string;
  kind?:'trainer'|'pokemon';
  team?:string;
  trainerId?:number|null;
  pokemonId?:number|null;
  visible?:boolean;
  active?:boolean;
  pendingArena?:boolean;
  initiative?:number|null;
  initiativeBase?:number|null;
  turnOrder?:number;
  modifiers?:string[];
  [key:string]:unknown;
};

export type SetupBattleState={
  round:number;
  participants:Record<string,SetupBattleParticipant>;
  effects:Record<string,unknown>;
  pending:Record<string,{kind?:string}>;
  activeKey:string|null;
  turnSequence?:number;
  allowNormal?:boolean;
  location?:string;
  description?:string;
  notes?:string;
  outcome?:string;
  awards?:unknown[];
  moduleRules?:Record<string,unknown>;
  moduleGrants?:unknown[];
  registerDex?:boolean;
  official?:boolean;
  ambush?:unknown;
  environment?:{
    v6?:string[];
    v6Night?:boolean;
    legacyTerrainV6?:string[];
  };
};

const MAX_PARTICIPANT_MODIFIERS=20;

function clipText(value:unknown,max:number):string{
  if(typeof value!=='string')return '';
  const trimmed=value.replace(/[\r\n\t]+/g,' ').trim();
  return trimmed.length>max?trimmed.slice(0,max):trimmed;
}

function parseBoundedInt(value:unknown,min:number,max:number):number|null{
  if(typeof value==='boolean'||value===null||value===undefined||value==='')return null;
  const num=Number(value);
  if(!Number.isInteger(num)||num<min||num>max)return null;
  return num;
}

function hasOrdinaryTurn(p:SetupBattleParticipant):boolean{
  return Boolean(p.active)&&(p.kind==='pokemon'||p.kind==='trainer');
}

/**
 * Pure port of pokelar_battle_initial_state (public/api/battle_routes.php:1168-1171).
 */
export function createInitialBattleState():SetupBattleState{
  return {
    round:1,
    participants:{},
    effects:{},
    pending:{},
    activeKey:null,
    allowNormal:false,
    location:'',
    description:'',
    notes:'',
    outcome:'',
    awards:[],
    moduleRules:{},
    moduleGrants:[],
  };
}

/**
 * Pure port of pokelar_battle_setup_settings (public/api/battle_routes.php:1172-1191).
 */
export function planSetupSettings(opts:{
  rowName:string;
  state:Readonly<SetupBattleState>;
  status:string;
  body:Readonly<Record<string,unknown>>;
}):{
  rowName:string;
  state:SetupBattleState;
  validateOfficialLineup:boolean;
}{
  const {state,status,body}=opts;
  const nextName=clipText(body.name,120)||opts.rowName;
  const nextState:SetupBattleState={
    ...state,
    environment:state.environment?{...state.environment}:undefined,
  };

  if(Array.isArray(body.environmentsV6)){
    const terrainSet=new Set<string>(V6_TERRAINS);
    const prevEnv=nextState.environment??{};
    const merged=new Set<string>([
      ...(prevEnv.legacyTerrainV6??[]),
      ...(prevEnv.v6??[]).filter((id)=>terrainSet.has(id)),
      ...body.environmentsV6.filter((id):id is string=>typeof id==='string'&&terrainSet.has(id)),
    ]);
    nextState.environment={
      ...prevEnv,
      legacyTerrainV6:[...merged],
      v6:v6NaturalIds(body.environmentsV6),
    };
  }
  if(body.nightV6!==undefined){
    nextState.environment={
      ...(nextState.environment??{}),
      v6Night:body.nightV6===true,
    };
  }
  for(const [field,max] of [
    ['location',150],
    ['description',1000],
    ['notes',2000],
  ] as const){
    if(Object.prototype.hasOwnProperty.call(body,field)){
      nextState[field]=clipText(body[field],max);
    }
  }
  if(Object.prototype.hasOwnProperty.call(body,'registerDex')){
    nextState.registerDex=body.registerDex===true;
  }
  let validateOfficialLineup=false;
  if(Object.prototype.hasOwnProperty.call(body,'official')){
    nextState.official=body.official===true;
    if(status!=='draft'){
      validateOfficialLineup=true;
    }
  }

  return {rowName:nextName,state:nextState,validateOfficialLineup};
}

export type ConfigureParticipantPlan=
  |{ok:false;reason:string}
  |{
    ok:true;
    participant:SetupBattleParticipant;
    activeKey:string|null;
    turnSequence:number;
    endFuryForKey:string|null;
    coverTurnForKey:string|null;
    validateOfficialLineup:boolean;
    initiativeDetail:{initiativeBase:number;die:number;initiative:number;mode:'digital'}|null;
    vitalsWrite:{hp:number|null;will:number|null}|null;
    conditionToApply:string|null;
    effectMessages:string[];
    label:string|null;
  };

/**
 * Pure port of pokelar_battle_configure_participant (public/api/battle_routes.php:1217-1325).
 * Caller injects initiativeBase, dieFace (1..6), vitals, healBlockMessage, and master flag.
 */
export function planConfigureParticipant(opts:{
  state:Readonly<SetupBattleState>;
  status:string;
  key:string;
  body:Readonly<Record<string,unknown>>;
  master:boolean;
  initiativeBase?:number|null;
  initiativeDieFace?:number|null;
  vitals?:{hpCurrent:number;hpMax:number;willCurrent:number;willMax:number}|null;
  healBlockMessage?:string|null;
}):ConfigureParticipantPlan{
  const {
    state,
    status,
    key,
    body,
    master,
    initiativeBase=null,
    initiativeDieFace=null,
    vitals=null,
    healBlockMessage=null,
  }=opts;
  const current=state.participants[key];
  if(!current){
    return {ok:false,reason:'Partecipante non disponibile.'};
  }

  const next:SetupBattleParticipant={...current};
  if(Object.prototype.hasOwnProperty.call(body,'visible')){
    next.visible=body.visible===true;
  }
  if(Object.prototype.hasOwnProperty.call(body,'active')){
    next.active=body.active===true;
  }
  if(!next.active){
    delete next.pendingArena;
  }

  const hasAmbush=
    state.ambush!==undefined
    ||Object.values(state.pending).some((p)=>p?.kind==='ambush');
  if(
    hasAmbush
    &&(
      Object.prototype.hasOwnProperty.call(body,'initiative')
      ||Boolean(body.rollInitiative)
      ||Boolean(body.focus)
    )
  ){
    return {ok:false,reason:'Completa prima l’azione anticipata di Imboscata.'};
  }

  let activeKey=state.activeKey;
  let turnSequence=state.turnSequence??0;
  let endFuryForKey:string|null=null;
  let coverTurnForKey:string|null=null;

  if(body.focus){
    if(!hasOrdinaryTurn(next)){
      return {ok:false,reason:'Il partecipante non ha un turno ordinario.'};
    }
    if(Object.keys(state.pending).length>0){
      return {ok:false,reason:'Risolvi le azioni in attesa prima di cambiare turno.'};
    }
    if(activeKey!==key){
      endFuryForKey=activeKey??null;
      turnSequence+=1;
      coverTurnForKey=key;
    }
    activeKey=key;
  }

  if(Object.prototype.hasOwnProperty.call(body,'initiative')){
    const initVal=parseBoundedInt(body.initiative,-99,999);
    if(initVal===null){
      return {ok:false,reason:'Iniziativa non valida.'};
    }
    next.initiative=initVal;
  }

  let initiativeDetail:Extract<ConfigureParticipantPlan,{ok:true}>['initiativeDetail']=null;
  let label:string|null=null;
  if(body.rollInitiative){
    if(initiativeBase===null||!Number.isInteger(initiativeBase)){
      return {ok:false,reason:'Iniziativa base mancante. Inserisci il risultato del tavolo.'};
    }
    const face=parseBoundedInt(initiativeDieFace,1,6);
    if(face===null){
      return {ok:false,reason:'Dado iniziativa non valido.'};
    }
    next.initiative=initiativeBase+face;
    next.initiativeBase=initiativeBase;
    initiativeDetail={
      initiativeBase,
      die:face,
      initiative:initiativeBase+face,
      mode:'digital',
    };
    label='Iniziativa registrata';
  }

  if(Object.prototype.hasOwnProperty.call(body,'modifier')){
    const mod=clipText(body.modifier,150);
    next.modifiers=mod===''?[]:[mod];
  }
  if(Object.prototype.hasOwnProperty.call(body,'modifiers')){
    const mods=body.modifiers;
    if(
      !Array.isArray(mods)
      ||mods.length>MAX_PARTICIPANT_MODIFIERS
      ||mods.some((item)=>typeof item!=='string'||item.trim()==='')
    ){
      return {ok:false,reason:'Elenco dei modificatori non valido.'};
    }
    next.modifiers=mods.map((item)=>clipText(item,150));
  }

  let vitalsWrite:{hp:number|null;will:number|null}|null=null;
  let conditionToApply:string|null=null;
  const effectMessages:string[]=[];

  const hasHpDelta=Object.prototype.hasOwnProperty.call(body,'hpDelta');
  const hasWillDelta=Object.prototype.hasOwnProperty.call(body,'willDelta');
  if(hasHpDelta||hasWillDelta){
    if(
      !vitals
      ||Object.prototype.hasOwnProperty.call(body,'hp')
      ||Object.prototype.hasOwnProperty.call(body,'will')
    ){
      return {ok:false,reason:'Variazione dei parametri vitali non valida.'};
    }
    const hpD=hasHpDelta?parseBoundedInt(body.hpDelta,-1,1):null;
    const willD=hasWillDelta?parseBoundedInt(body.willDelta,-1,1):null;
    if((hasHpDelta&&hpD===null)||(hasWillDelta&&willD===null)){
      return {ok:false,reason:'Variazione dei parametri vitali non valida.'};
    }
    const hp=hpD!==null?Math.max(0,Math.min(vitals.hpMax,vitals.hpCurrent+hpD)):null;
    const will=willD!==null?Math.max(0,Math.min(vitals.willMax,vitals.willCurrent+willD)):null;
    if(hp!==null&&hp>vitals.hpCurrent&&healBlockMessage){
      if(!master){
        return {ok:false,reason:healBlockMessage};
      }
      effectMessages.push(`Forzatura del Master · ${healBlockMessage}`);
    }
    vitalsWrite={hp,will};
    label='Parametri vitali aggiornati';
  }

  const hasDirectVitals=
    Object.prototype.hasOwnProperty.call(body,'hp')
    ||Object.prototype.hasOwnProperty.call(body,'will')
    ||Object.prototype.hasOwnProperty.call(body,'condition');
  if(current.pokemonId&&hasDirectVitals){
    if(!vitals){
      return {ok:false,reason:'Esemplare non disponibile.'};
    }
    const hp=Object.prototype.hasOwnProperty.call(body,'hp')
      ?parseBoundedInt(body.hp,0,vitals.hpMax)
      :null;
    const will=Object.prototype.hasOwnProperty.call(body,'will')
      ?parseBoundedInt(body.will,0,vitals.willMax)
      :null;
    if(
      (Object.prototype.hasOwnProperty.call(body,'hp')&&hp===null)
      ||(Object.prototype.hasOwnProperty.call(body,'will')&&will===null)
    ){
      return {ok:false,reason:'Parametri vitali non validi.'};
    }
    if(hp!==null&&hp>vitals.hpCurrent&&healBlockMessage){
      if(!master){
        return {ok:false,reason:healBlockMessage};
      }
      effectMessages.push(`Forzatura del Master · ${healBlockMessage}`);
    }
    vitalsWrite={hp,will};
    if(Object.prototype.hasOwnProperty.call(body,'condition')){
      conditionToApply=clipText(body.condition,255)||'Sano';
    }
  }

  return {
    ok:true,
    participant:next,
    activeKey,
    turnSequence,
    endFuryForKey,
    coverTurnForKey,
    validateOfficialLineup:status!=='draft',
    initiativeDetail,
    vitalsWrite,
    conditionToApply,
    effectMessages,
    label,
  };
}

/**
 * Pure port of pokelar_battle_configure_order (public/api/battle_routes.php:1326-1345).
 * Caller passes the expected active turn keys (e.g. from planTurnOrder / pokelar_battle_turn_order).
 */
export function planConfigureOrder(opts:{
  participants:Readonly<Record<string,SetupBattleParticipant|undefined>>;
  activeOrderKeys:readonly string[];
  body:Readonly<Record<string,unknown>>;
  status:string;
}):
  |{ok:false;reason:string}
  |{
    ok:true;
    participants:Record<string,SetupBattleParticipant>;
    label:'Ordine dei turni aggiornato';
    public:boolean;
  }{
  const next:Record<string,SetupBattleParticipant>={};
  for(const [k,member] of Object.entries(opts.participants)){
    if(!member)continue;
    const copy:SetupBattleParticipant={...member};
    delete copy.turnOrder;
    next[k]=copy;
  }

  if(!opts.body.automatic){
    const keys=opts.body.keys;
    const activeSet=new Set(opts.activeOrderKeys);
    if(
      !Array.isArray(keys)
      ||keys.length!==opts.activeOrderKeys.length
      ||keys.some((k)=>typeof k!=='string'||!activeSet.has(k))
      ||new Set(keys).size!==opts.activeOrderKeys.length
    ){
      return {ok:false,reason:'Il campo è cambiato. Aggiorna l’ordine dei partecipanti.'};
    }
    keys.forEach((entryKey,position)=>{
      next[entryKey].turnOrder=position;
    });
  }

  return {
    ok:true,
    participants:next,
    label:'Ordine dei turni aggiornato',
    public:opts.status!=='draft',
  };
}
