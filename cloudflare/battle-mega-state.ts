/**
 * Pure TypeScript port of public/api/battle_mega.php:
 * - pokelar_battle_has_mega (lines 4-7)
 * - pokelar_battle_mega_check (lines 9-63)
 * - pokelar_battle_mega (lines 70-110)
 * - pokelar_battle_end_mega (lines 112-135)
 *
 * No D1, R2, network, filesystem or RNG access. Never mutates inputs.
 */

export type MegaParticipant={
  key:string;
  name:string;
  team:string;
  active?:boolean;
  pokemonId?:number|null;
  trainerId?:number|null;
};

export type MegaProfile={
  speciesId:number;
  name:string;
  abilityId:number;
  abilities?:readonly Record<string,unknown>[];
  originalConditions?:Record<string,unknown>;
  originalWill?:Record<string,unknown>;
  originalWounds?:Record<string,unknown>;
  vitals?:{status:string;hp?:number;will?:number};
  [key:string]:unknown;
};

export type MegaBattleForm={
  speciesId?:number;
  mega?:MegaProfile;
  [key:string]:unknown;
};

export type MegaCombatEffect={
  charge?:unknown;
  lethalHp?:unknown;
  shadowLethalHp?:unknown;
  stabilized?:unknown;
  [key:string]:unknown;
};

export type MegaState={
  round:number;
  turnSequence?:number;
  activeKey?:string|null;
  pending?:Readonly<Record<string,unknown>>;
  megaUsed?:Readonly<Record<string,number>>;
  megaRequests?:Readonly<Record<string,readonly [number,number]>>;
  megaRestored?:Readonly<Record<string,boolean>>;
  battleForms?:Readonly<Record<string,MegaBattleForm>>;
  transformations?:Readonly<Record<string,unknown>>;
  heldOverrides?:Readonly<Record<string,unknown>>;
  abilityOverrides?:Readonly<Record<string,unknown>>;
  conditions?:Readonly<Record<string,Record<string,unknown>>>;
  will?:Readonly<Record<string,Record<string,unknown>>>;
  flinchRound?:Readonly<Record<string,number>>;
  illusions?:Readonly<Record<string,unknown>>;
  combatEffects?:Readonly<Record<string,MegaCombatEffect>>;
  participants?:Readonly<Record<string,MegaParticipant>>;
};

export type MegaCheckInput={
  state:MegaState;
  member:MegaParticipant|null|undefined;
  card:{
    hpCurrent:number;
    willCurrent:number;
    speciesId:number;
    hpMax?:number;
    willMax?:number;
  }|null|undefined;
  rechargeDue?:number;
  hasCatalogLinks:boolean;
  deviceValid:boolean;
  deviceEquipped:boolean;
  stoneId:number;
  heldItemName?:string|null;
  stoneMatchesLink:boolean;
  equipmentLinked:boolean;
  formProfile?:MegaProfile|null;
  formReasons?:readonly string[];
};

export type MegaCheckResult={
  reasons:string[];
  profile:MegaProfile|null;
};

export type MegaTransitionResult=
  |{status:'error';reason:string}
  |{
    status:'requested';
    nextMegaRequests:Record<string,[number,number]>;
    event:{
      kind:'mega_request';
      label:string;
      key:string;
      trainerId:number|null;
      public:false;
    };
  }
  |{
    status:'activated';
    nextState:MegaState;
    willChange:{pokemonId:number;before:number;after:number};
    event:{
      kind:'mega';
      label:string;
      key:string;
      public:true;
      details:{transformationWill:{before:number;after:number}};
    };
  };

export type EndMegaResult={
  nextState:MegaState;
  exhausted:string[];
  zeroHpPokemonIds:number[];
};

export function hasMegaForm(
  state:Pick<MegaState,'battleForms'>,
  pokemonId:number
):boolean{
  return Boolean(state.battleForms?.[String(pokemonId)]?.mega);
}

export function planMegaCheck(input:MegaCheckInput):MegaCheckResult|null{
  const {state,member,card}=input;
  if(!member?.pokemonId||!member.trainerId||!input.hasCatalogLinks){
    return null;
  }
  const id=member.pokemonId;
  const idKey=String(id);
  const trainer=member.trainerId;
  const reasons:string[]=[];

  if(!member.active)reasons.push('Il Pokémon non è schierato.');
  if(member.key!==(state.activeKey??null))reasons.push('Attendi il turno del Pokémon.');
  if(state.megaUsed&&Object.hasOwn(state.megaUsed,String(trainer))){
    reasons.push('L’Allenatore ha già usato la Megaevoluzione.');
  }
  if(state.battleForms?.[idKey]||state.transformations?.[idKey]){
    reasons.push('È già attiva una trasformazione.');
  }
  if(state.pending&&Object.keys(state.pending).length>0){
    reasons.push('Risolvi le azioni in attesa.');
  }
  if(state.combatEffects?.[member.key]?.charge){
    reasons.push('Il Pokémon è in carica.');
  }
  if((input.rechargeDue??0)>0){
    reasons.push('Il Pokémon deve ricaricare.');
  }
  if(!card||card.hpCurrent<=0){
    reasons.push('Il Pokémon è svenuto o non disponibile.');
  }
  if(card&&card.willCurrent<1){
    reasons.push('Serve almeno 1 punto Volontà.');
  }
  if(!input.deviceEquipped){
    reasons.push('L’Allenatore deve equipaggiare un dispositivo Mega.');
  }else if(!input.deviceValid){
    reasons.push('Il dispositivo Mega equipaggiato non è valido.');
  }
  if(!input.stoneId&&!input.heldItemName){
    reasons.push('Equipaggia la Megapietra richiesta.');
  }else if(!input.stoneMatchesLink){
    reasons.push('La Megapietra equipaggiata è errata o priva di collegamento al catalogo.');
  }else if(state.heldOverrides?.[idKey]||!input.equipmentLinked){
    reasons.push('La Megapietra deve essere collegata a uno strumento disponibile nell’inventario.');
  }

  let profile:MegaProfile|null=input.formProfile??null;
  if(!profile){
    for(const r of input.formReasons??[]){
      if(!reasons.includes(r))reasons.push(r);
    }
  }
  const uniqueReasons=[...new Set(reasons)];
  return {
    reasons:uniqueReasons,
    profile:uniqueReasons.length===0?profile:null
  };
}

export function planMegaTransition(opts:{
  battleStatus:string;
  master:boolean;
  request:boolean;
  bondConfirmed?:boolean;
  check:MegaCheckResult|null;
  state:MegaState;
  member:MegaParticipant|null|undefined;
  originalCard:{hpCurrent:number;willCurrent:number;hpMax:number;willMax:number}|null|undefined;
  megaAbility?:Record<string,unknown>|null;
  megaCardVitals?:{hpMax:number;willMax:number}|null;
}):MegaTransitionResult{
  const {battleStatus,master,request,check,state,member,originalCard}=opts;
  if(battleStatus!=='active'||!member||(!request&&!master)){
    return {status:'error',reason:'Megaevoluzione non disponibile.'};
  }
  const id=member.pokemonId??0;
  const key=member.key;
  const profile=check?.profile??null;
  if(!profile){
    return {
      status:'error',
      reason:(check?.reasons??['Megaevoluzione non disponibile.']).join(' ')
    };
  }
  if(request){
    const nextMegaRequests:Record<string,[number,number]>={};
    for(const [k,v] of Object.entries(state.megaRequests??{})){
      nextMegaRequests[k]=[v[0],v[1]];
    }
    nextMegaRequests[key]=[state.round,state.turnSequence??0];
    return {
      status:'requested',
      nextMegaRequests,
      event:{
        kind:'mega_request',
        label:`Richiesta Megaevoluzione · ${profile.name}`,
        key,
        trainerId:member.trainerId??null,
        public:false
      }
    };
  }
  if(opts.bondConfirmed!==true){
    return {
      status:'error',
      reason:'Il Master deve verificare il legame e valutare il controllo della forma Mega.'
    };
  }
  if(!opts.megaAbility){
    return {status:'error',reason:'L’abilità Mega non è più disponibile.'};
  }
  if(!originalCard){
    return {status:'error',reason:'Megaevoluzione non disponibile.'};
  }

  const willBefore=originalCard.willCurrent;
  const willAfter=willBefore-1;
  const idKey=String(id);
  const prevEffects:MegaCombatEffect={...(state.combatEffects?.[key]??{})};
  const originalWounds:Record<string,unknown>={};
  for(const wk of ['lethalHp','shadowLethalHp','stabilized'] as const){
    if(prevEffects[wk]!==undefined)originalWounds[wk]=prevEffects[wk];
    delete prevEffects[wk];
  }

  const nextConditions:Record<string,Record<string,unknown>>={...(state.conditions??{})};
  const originalConditions={...(nextConditions[key]??{})};
  nextConditions[key]={};

  const nextWill:Record<string,Record<string,unknown>>={...(state.will??{})};
  const originalWill={...(nextWill[key]??{}),spentLast:willAfter===0};
  nextWill[key]={};

  const nextFlinch={...(state.flinchRound??{})};
  delete nextFlinch[key];
  const nextAbilityOverrides={...(state.abilityOverrides??{})};
  delete nextAbilityOverrides[idKey];
  const nextMegaRequests:Record<string,[number,number]>={};
  for(const [k,v] of Object.entries(state.megaRequests??{})){
    if(k!==key)nextMegaRequests[k]=[v[0],v[1]];
  }
  const nextIllusions={...(state.illusions??{})};
  delete nextIllusions[key];

  const megaProfile:MegaProfile={
    ...profile,
    abilities:[{...opts.megaAbility,id:Number(opts.megaAbility.abilityId??profile.abilityId),isActive:true}],
    originalConditions,
    originalWill,
    originalWounds,
    vitals:{
      status:'Sano',
      hp:opts.megaCardVitals?.hpMax??originalCard.hpMax,
      will:opts.megaCardVitals?.willMax??originalCard.willMax
    }
  };

  const nextState:MegaState={
    ...state,
    conditions:nextConditions,
    will:nextWill,
    combatEffects:{...(state.combatEffects??{}),[key]:prevEffects},
    flinchRound:nextFlinch,
    abilityOverrides:nextAbilityOverrides,
    megaRequests:nextMegaRequests,
    illusions:nextIllusions,
    battleForms:{
      ...(state.battleForms??{}),
      [idKey]:{speciesId:profile.speciesId,mega:megaProfile}
    },
    megaUsed:{
      ...(state.megaUsed??{}),
      ...(member.trainerId?{[String(member.trainerId)]:id}:{})
    }
  };

  return {
    status:'activated',
    nextState,
    willChange:{pokemonId:id,before:willBefore,after:willAfter},
    event:{
      kind:'mega',
      label:`${member.name} · ${profile.name}`,
      key,
      public:true,
      details:{transformationWill:{before:willBefore,after:willAfter}}
    }
  };
}

export function planEndMega(state:MegaState):EndMegaResult{
  const nextForms:Record<string,MegaBattleForm>={...(state.battleForms??{})};
  const nextAbilityOverrides={...(state.abilityOverrides??{})};
  const nextConditions:Record<string,Record<string,unknown>>={...(state.conditions??{})};
  const nextWill:Record<string,Record<string,unknown>>={...(state.will??{})};
  const nextRestored:Record<string,boolean>={...(state.megaRestored??{})};
  const nextCombatEffects:Record<string,MegaCombatEffect>={...(state.combatEffects??{})};
  const exhausted:string[]=[];
  const zeroHpPokemonIds:number[]=[];

  for(const [key,member] of Object.entries(state.participants??{})){
    const id=member.pokemonId??0;
    if(!id)continue;
    const idKey=String(id);
    const mega=nextForms[idKey]?.mega;
    if(!mega)continue;

    const hp=mega.vitals?.hp??0;
    const will=mega.vitals?.will??0;
    delete nextForms[idKey];
    delete nextAbilityOverrides[idKey];
    nextConditions[key]={...(mega.originalConditions??{})};
    nextWill[key]={...(mega.originalWill??{})};
    nextRestored[idKey]=true;

    const eff:MegaCombatEffect={...(nextCombatEffects[key]??{})};
    delete eff.lethalHp;
    delete eff.shadowLethalHp;
    delete eff.stabilized;
    nextCombatEffects[key]={...(mega.originalWounds??{}),...eff};

    if(hp<=0||will<=0){
      zeroHpPokemonIds.push(id);
      exhausted.push(member.name);
    }
  }

  return {
    nextState:{
      ...state,
      battleForms:nextForms,
      abilityOverrides:nextAbilityOverrides,
      conditions:nextConditions,
      will:nextWill,
      megaRestored:nextRestored,
      combatEffects:nextCombatEffects
    },
    exhausted,
    zeroHpPokemonIds
  };
}
