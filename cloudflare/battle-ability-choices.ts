// Pure TypeScript port of pokelar_battle_ability_choices (lines 1399-1539)
// and pokelar_battle_choose_ability (lines 1541-1808) from
// public/api/battle_effects.php.
// Zero DB/PDO/network/filesystem/RNG access and zero input mutation.

import {TYPE_CHART, statusKeyFromLabel} from './battle-rules.ts';
import {heldBonus, isSupportMove, type HeldCarrier} from './battle-held-passives.ts';
import {passiveAbilityStats} from './battle-ability-combat.ts';
import {activeTerrainType, opportunityPoolSize} from './battle-combat-modifiers.ts';
import {planSetWeather, type FieldEffectEntry} from './battle-field-events.ts';
import {planPairCommander, type FormAbilityCard, type FormAbilityState} from './battle-form-abilities.ts';

type AbilityRef=string|{
  slug?:string;
  name?:string;
  nameEn?:string;
  catalogName?:string;
  isActive?:boolean;
  [key:string]:unknown;
};

export type ChoiceEntryOption={
  label:string;
  options:Record<string,string>;
  numeric?:boolean;
};

export type ChoiceParticipant={
  key:string;
  name?:string;
  team:string;
  active?:boolean;
  pokemonId?:number|null;
  trainerId?:number|null;
  [key:string]:unknown;
};

export type ChoiceMove={
  id?:number|string;
  name?:string;
  isLearned?:boolean;
  category?:string;
  rules?:{power?:number|string|null;[key:string]:unknown};
};

export type ChoiceCard=HeldCarrier&{
  dbId?:number|null;
  dexNumber?:string|number|null;
  species?:string|null;
  types?:string|null;
  hpCurrent:number;
  hpMax?:number;
  willCurrent?:number;
  weightKg?:number|null;
  statusCondition?:string|null;
  heldItemId?:number|string|null;
  heldItemName?:string|null;
  heldIdentity?:string|null;
  abilities?:readonly AbilityRef[];
  moves?:readonly ChoiceMove[];
  battleProfile?:{
    inheritedAbilities?:Readonly<Record<string,{ability?:{name?:string;nameEn?:string;[key:string]:unknown}}>>;
    battlePersistentForm?:string;
    battleInheritedActive?:string;
    [key:string]:unknown;
  };
  [key:string]:unknown;
};

export type ChoiceCombatEffect={
  enteredRound?:number|null;
  actedRound?:number|null;
  noGuardRound?:number|null;
  stanceRound?:number|null;
  teraShiftRound?:number|null;
  commanderOptions?:Record<string,string>;
  fusionUsed?:boolean;
  fusionOptions?:Record<string,string>;
  runAwayDice?:number;
  hospitalityUsed?:boolean;
  hospitalityOptions?:Record<string,string>;
  lethalHp?:number;
  schoolingDue?:number|null;
  schoolingCancelled?:boolean;
  coreApplied?:boolean;
  recycleBerryRound?:number|null;
  recycleBerryUses?:number;
  cudChew?:Array<{name:string;rule:Record<string,unknown>;healing:number}>;
  gluttonyLocked?:boolean;
  gluttonyOptions?:Record<string,string>;
  danceRound?:number|null;
  dance?:{name:string;options:Record<string,string>};
  escapeOptions?:Record<string,string>;
  illusionUsed?:boolean;
  illusionOptions?:Record<string,Record<string,unknown>&{id?:string|number;name?:string}>;
  imposterUsed?:boolean;
  imposterOptions?:Record<string,string>;
  symbiosisOptions?:Record<string,string>;
  magicianChoices?:Record<string,string>;
  ripenHealing?:number;
  abilityWeight?:{ability:string;kg:number};
  healerRound?:number|null;
  healerOptions?:Record<string,string>;
  abilityStats?:Record<string,Record<string,number>>;
  copiedAlly?:boolean;
  defiant?:boolean;
  competitive?:boolean;
  speedBoost?:number;
  gorillaMove?:number;
  frisk?:boolean;
  forewarn?:boolean;
  snowChoice?:string;
  battleType?:string;
  [key:string]:unknown;
};

export type ChoiceState={
  round:number;
  turnSequence?:number;
  airLock?:boolean;
  terrainSuppressed?:boolean;
  sceneBattleId?:number|null;
  effects?:Readonly<Record<string,FieldEffectEntry&{owner?:string|null;presetId?:string}>>;
  participants:Readonly<Record<string,ChoiceParticipant>>;
  combatEffects?:Readonly<Record<string,ChoiceCombatEffect>>;
  conditions?:Readonly<Record<string,{sleep?:{origin?:string;earlyBirdTurns?:number;[key:string]:unknown};[key:string]:unknown}>>;
  statEffects?:Readonly<Record<string,Readonly<Record<string,{up?:{amount?:number};down?:{amount?:number}}>>>>;
  usedBerries?:Readonly<Record<string,{name:string;rule:{hp?:number;[key:string]:unknown}}>>;
  heldChoices?:Readonly<Record<number,Readonly<Record<string,Record<string,unknown>>>>>;
  heldOverrides?:Readonly<Record<number,Record<string,unknown>>>;
  illusions?:Readonly<Record<string,Record<string,unknown>>>;
  will?:Readonly<Record<string,{spentLast?:boolean;[key:string]:unknown}>>;
  commanderPairs?:Readonly<Record<string,string>>;
  commanderHidden?:Readonly<Record<string,unknown>>;
  battleForms?:Readonly<Record<number,string>>;
};

export type ExternalAbilityAction={
  kind:
    |'as-one'
    |'schooling-arrive'
    |'set-form'
    |'store-profile'
    |'recycle-berry'
    |'cud-chew'
    |'gluttony'
    |'dancer'
    |'escape-replacement'
    |'imposter'
    |'symbiosis'
    |'magician'
    |'remove-condition'
    |'apply-hp'
    |'apply-will';
  [key:string]:unknown;
};

export type ChooseAbilityResult=
  |{status:'error';reason:string}
  |{status:'pending_roll';ability:'healer';pool:number}
  |{
    status:'applied';
    event:{
      kind:'ability_choice';
      key:string;
      public:false;
      trainerId?:number|null;
      label:string;
      details?:Record<string,unknown>;
    };
    nextCombatEffects:Record<string,ChoiceCombatEffect>;
    nextConditions:Record<string,Record<string,unknown>>;
    nextEffects:Record<string,FieldEffectEntry&{owner?:string|null;presetId?:string}>;
    nextHeldChoices:Record<number,Record<string,Record<string,unknown>>>;
    nextHeldOverrides:Record<number,Record<string,unknown>>;
    nextIllusions:Record<string,Record<string,unknown>>;
    nextWill:Record<string,{spentLast?:boolean;[key:string]:unknown}>;
    externalActions:ExternalAbilityAction[];
    commanderPlan?:ReturnType<typeof planPairCommander>;
  };

const MINIOR_COLORS:Record<string,string>={
  red:'Rosso',orange:'Arancione',yellow:'Giallo',green:'Verde',blue:'Blu',indigo:'Indaco',violet:'Viola',
};

function slugText(raw:string):string{
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g,'')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g,'-')
    .replace(/^-|-$/g,'');
}

function normalizeAbilitySlugs(abilities:readonly AbilityRef[]|undefined):string[]{
  if(!abilities?.length)return [];
  const out:string[]=[];
  for(const ref of abilities){
    if(typeof ref==='string'){
      const s=slugText(ref);
      if(s)out.push(s);
      continue;
    }
    if(ref.isActive===false)continue;
    for(const raw of [ref.slug,ref.nameEn,ref.name,ref.catalogName]){
      if(typeof raw==='string'&&raw.trim()){
        const s=slugText(raw);
        if(s)out.push(s);
      }
    }
  }
  return [...new Set(out)];
}

function hasAbility(abilities:readonly AbilityRef[]|undefined,...candidates:string[]):boolean{
  const slugs=normalizeAbilitySlugs(abilities);
  return candidates.some((c)=>slugs.includes(slugText(c)));
}

function parseDex(raw:string|number|null|undefined):number{
  if(raw===null||raw===undefined)return 0;
  const cleaned=String(raw).replace(/^#+/,'').trim();
  const n=Number.parseInt(cleaned,10);
  return Number.isFinite(n)?n:0;
}

function parseStrictInt(raw:string):number|null{
  if(!/^-?\d+$/.test(raw.trim()))return null;
  const n=Number.parseInt(raw.trim(),10);
  return Number.isSafeInteger(n)?n:null;
}

function splitStatuses(raw:string|null|undefined):string[]{
  if(!raw)return [];
  return raw.split(/\s*[,;|/]\s*/u).map((s)=>s.trim()).filter(Boolean);
}

function hasFieldAbility(
  state:ChoiceState,
  cards:Readonly<Record<string,ChoiceCard|undefined>>,
  ...abilities:string[]
):boolean{
  if(state.terrainSuppressed)return false;
  for(const [k,member] of Object.entries(state.participants)){
    if(!member.active||!member.pokemonId)continue;
    const card=cards[k];
    if(!card||card.hpCurrent<=0)continue;
    if(hasAbility(card.abilities,...abilities))return true;
  }
  return false;
}

function activeWeatherSlug(state:Pick<ChoiceState,'airLock'|'effects'>):string{
  if(state.airLock)return '';
  for(const effect of Object.values(state.effects??{}).reverse()){
    if(effect?.kind==='Meteo')return slugText(String(effect.name??''));
  }
  return '';
}

function hasHeldItem(card:ChoiceCard):boolean{
  return Boolean(card.heldItemId||card.heldItemName);
}

function cloneCombatEffects(
  src:Readonly<Record<string,ChoiceCombatEffect>>|undefined
):Record<string,ChoiceCombatEffect>{
  const out:Record<string,ChoiceCombatEffect>={};
  for(const [k,v] of Object.entries(src??{})){
    const stats:Record<string,Record<string,number>>={};
    for(const [slug,map] of Object.entries(v?.abilityStats??{})){
      stats[slug]={...map};
    }
    out[k]={
      ...v,
      ...(v?.abilityStats!==undefined?{abilityStats:stats}:{}),
      ...(v?.cudChew!==undefined?{cudChew:v.cudChew.map((b)=>({...b,rule:{...b.rule}}))}:{}),
      ...(v?.gluttonyOptions!==undefined?{gluttonyOptions:{...v.gluttonyOptions}}:{}),
      ...(v?.healerOptions!==undefined?{healerOptions:{...v.healerOptions}}:{}),
    };
  }
  return out;
}

/** 1. Pure port of pokelar_battle_ability_choices (lines 1399-1539). */
export function planAbilityChoices(opts:{
  state:ChoiceState;
  participant:ChoiceParticipant;
  pokemon:ChoiceCard;
  heldOptions?:Readonly<Record<string,ChoiceEntryOption>>;
  itemRestricted?:boolean;
}):Record<string,ChoiceEntryOption>{
  const {state,participant,pokemon,heldOptions={},itemRestricted=false}=opts;
  const record=state.combatEffects?.[participant.key]??{};
  const entryRound=record.enteredRound===state.round;
  const options:Record<string,ChoiceEntryOption>={};
  for(const [k,v] of Object.entries(heldOptions)){
    options[k]={label:v.label,options:{...v.options},...(v.numeric?{numeric:true}:{})};
  }
  const turnZero=(state.turnSequence??0)===0;
  const notActed=record.actedRound!==state.round;

  if(
    hasAbility(pokemon.abilities,'no-guard','nullodifesa')&&
    turnZero&&notActed&&record.noGuardRound!==state.round
  ){
    options['no-guard']={label:'Nullodifesa · rinuncia alle difese del round',options:{}};
  }

  const dex=parseDex(pokemon.dexNumber);
  if(
    dex===681&&turnZero&&notActed&&record.stanceRound!==state.round&&
    hasAbility(pokemon.abilities,'stance-change','accendilotta')
  ){
    options['stance-change']={
      label:'Accendilotta · scegli la forma',
      options:{shield:'Forma Scudo',blade:'Forma Spada'},
    };
  }
  if(
    dex===1024&&state.round>1&&turnZero&&notActed&&record.teraShiftRound!==state.round&&
    hasAbility(pokemon.abilities,'tera-shift','teramorfosi')
  ){
    options['tera-shift']={
      label:'Teramorfosi',
      options:{keep:'Mantieni la forma',transform:'Forma Teracristal'},
    };
  }

  const inherited=pokemon.battleProfile?.inheritedAbilities??{};
  const inheritedEntries=Object.entries(inherited);
  if(inheritedEntries.length>1){
    const choices:Record<string,string>={};
    for(const [slug,entry] of inheritedEntries){
      choices[slug]=String(entry.ability?.name??entry.ability?.nameEn??slug);
    }
    options['power-of-alchemy']={label:'Forza Chimica · scegli l’abilità attiva',options:choices};
  }

  if(record.commanderOptions&&Object.keys(record.commanderOptions).length>0&&
    hasAbility(pokemon.abilities,'commander','torre-di-comando')){
    options.commander={label:'Torre di Comando · scegli Dondozo',options:{...record.commanderOptions}};
  }
  if(!record.fusionUsed&&record.fusionOptions&&Object.keys(record.fusionOptions).length>0&&
    hasAbility(pokemon.abilities,'as-one','sintonia-equina')){
    options['as-one']={label:'Sintonia Equina · scegli alleato e abilità',options:{...record.fusionOptions}};
  }
  if(hasAbility(pokemon.abilities,'run-away','fugafacile')){
    options['run-away']={label:'Fugafacile · dadi bonus alla prossima fuga',options:{},numeric:true};
  }

  const sleep=state.conditions?.[participant.key]?.sleep;
  if(
    sleep&&Object.keys(sleep).length>0&&sleep.earlyBirdTurns===undefined&&
    slugText(String(sleep.origin??''))!=='riposo'&&
    hasAbility(pokemon.abilities,'early-bird','sveglialampo')
  ){
    options['early-bird']={
      label:'Sveglialampo · turni di sonno residui prima di dimezzarli',
      options:{},
      numeric:true,
    };
  }

  if(
    entryRound&&!record.hospitalityUsed&&record.hospitalityOptions&&
    Object.keys(record.hospitalityOptions).length>0&&
    hasAbility(pokemon.abilities,'hospitality','ospitalita')
  ){
    options.hospitality={
      label:'Ospitalità · cura danni normali spendendo 1 Volontà',
      options:{...record.hospitalityOptions},
    };
  }

  const hpMax=pokemon.hpMax??0;
  if(
    dex===746&&!record.schoolingDue&&!record.schoolingCancelled&&
    hpMax>0&&pokemon.hpCurrent*2<=hpMax&&
    !slugText(String(pokemon.species??'')).includes('school')&&
    hasAbility(pokemon.abilities,'schooling','banco')
  ){
    options.schooling={
      label:'Banco · round di attesa in base alla distanza dal mare',
      options:{},
      numeric:true,
    };
  }
  if(
    dex===774&&!record.coreApplied&&hpMax>0&&pokemon.hpCurrent*2<=hpMax&&
    !slugText(String(pokemon.species??'')).includes('core')&&
    hasAbility(pokemon.abilities,'shields-down','scudosoglia')
  ){
    options['shields-down']={label:'Scudosoglia · colore del nucleo',options:{...MINIOR_COLORS}};
  }

  if(record.recycleBerryRound===state.round&&state.usedBerries&&Object.keys(state.usedBerries).length>0){
    const berryOpts:Record<string,string>={};
    for(const [slug,berry] of Object.entries(state.usedBerries)){
      berryOpts[slug]=berry.name;
    }
    options['recycle-berry']={label:'Riciclo · scegli la Bacca per Ruminante',options:berryOpts};
  }

  if(!itemRestricted&&record.cudChew?.length&&hasAbility(pokemon.abilities,'cud-chew','ruminante')){
    const choices:Record<string,string>={};
    record.cudChew.forEach((berry,index)=>{choices[String(index)]=berry.name;});
    options['cud-chew']={label:'Ruminante · riattiva l’effetto della Bacca',options:choices};
  }

  if(
    entryRound&&!record.gluttonyLocked&&turnZero&&notActed&&
    record.gluttonyOptions&&Object.keys(record.gluttonyOptions).length>0&&
    hasAbility(pokemon.abilities,'gluttony','voracita')
  ){
    options.gluttony={label:'Voracità · aggiungi una Bacca tenuta',options:{...record.gluttonyOptions}};
  }

  if(record.danceRound===state.round&&record.dance&&hasAbility(pokemon.abilities,'dancer','sincrodanza')){
    options.dancer={
      label:`Sincrodanza · ${record.dance.name}`,
      options:{...record.dance.options},
    };
  }

  if(record.escapeOptions&&Object.keys(record.escapeOptions).length>0){
    options['escape-replacement']={
      label:'Scegli il Pokémon che entra in campo',
      options:{...record.escapeOptions},
    };
  }

  if(
    entryRound&&!record.illusionUsed&&record.illusionOptions&&
    Object.keys(record.illusionOptions).length>0&&
    hasAbility(pokemon.abilities,'illusion','illusione')
  ){
    const choices:Record<string,string>={};
    for(const item of Object.values(record.illusionOptions)){
      if(item.id!==undefined)choices[String(item.id)]=String(item.name??item.id);
    }
    options.illusion={label:'Illusione · scegli l’apparenza',options:choices};
  }

  if(
    entryRound&&!record.imposterUsed&&record.imposterOptions&&
    Object.keys(record.imposterOptions).length>0&&
    hasAbility(pokemon.abilities,'imposter','sosia')
  ){
    options.imposter={label:'Sosia · scegli il Pokémon da copiare',options:{...record.imposterOptions}};
  }

  if(
    record.symbiosisOptions&&Object.keys(record.symbiosisOptions).length>0&&
    hasHeldItem(pokemon)&&hasAbility(pokemon.abilities,'symbiosis','simbiosi')
  ){
    options.symbiosis={label:'Simbiosi · consegna lo strumento',options:{...record.symbiosisOptions}};
  }

  if(
    record.magicianChoices&&Object.keys(record.magicianChoices).length>0&&
    hasAbility(pokemon.abilities,'magician','prestigiatore')
  ){
    options.magician={label:'Prestigiatore · scambia gli strumenti',options:{...record.magicianChoices}};
  }

  if(hasAbility(pokemon.abilities,'ripen','maturazione')){
    options.ripen={label:'Maturazione · PS curati dalla Bacca',options:{},numeric:true};
  }

  for(const [slug,label] of [['heavy-metal','Metalpesante'],['light-metal','Metalleggero']] as const){
    if(hasAbility(pokemon.abilities,slug,slugText(label))){
      options[slug]={label:`${label} · peso effettivo in kg`,options:{},numeric:true};
    }
  }

  if(record.healerRound===state.round&&hasAbility(pokemon.abilities,'healer','curacuore')){
    options.healer={
      label:'Curacuore · scegli il problema di stato',
      options:{...(record.healerOptions??{})},
    };
  }

  if(entryRound&&!record.abilityStats?.download&&hasAbility(pokemon.abilities,'download')){
    options.download={label:'Download',options:{str:'Forza +1',spe:'Speciale +1'}};
  }

  if(entryRound&&!record.copiedAlly&&hasAbility(pokemon.abilities,'costar','coprotagonismo')){
    const allies:Record<string,string>={};
    for(const member of Object.values(state.participants)){
      if(!member.active||!member.pokemonId||member.key===participant.key||member.team!==participant.team)continue;
      allies[member.key]=member.name??member.key;
    }
    if(Object.keys(allies).length>0){
      options.costar={label:'Coprotagonismo · copia gli aumenti',options:allies};
    }
  }

  if(!record.gorillaMove&&hasAbility(pokemon.abilities,'gorilla-tactics','vigorilla')){
    const moves:Record<string,string>={};
    for(const move of pokemon.moves??[]){
      if(move.isLearned&&move.id!==undefined)moves[String(move.id)]=move.name??String(move.id);
    }
    if(Object.keys(moves).length>0){
      options['gorilla-tactics']={label:'Vigorilla · scegli la mossa della lotta',options:moves};
    }
  }

  if(entryRound&&participant.trainerId){
    const enemies:Record<string,string>={};
    for(const member of Object.values(state.participants)){
      if(!member.active||!member.pokemonId||member.team===participant.team)continue;
      enemies[member.key]=member.name??member.key;
    }
    if(Object.keys(enemies).length>0){
      if(!record.frisk&&hasAbility(pokemon.abilities,'frisk','indagine')){
        options.frisk={label:'Indagine · rivela lo strumento all’Allenatore',options:{...enemies}};
      }
      if(!record.forewarn&&hasAbility(pokemon.abilities,'forewarn','premonizione')){
        options.forewarn={
          label:'Premonizione · rivela la mossa più forte all’Allenatore',
          options:{...enemies},
        };
      }
    }
  }

  if(entryRound&&!record.snowChoice&&hasAbility(pokemon.abilities,'snow-warning','scendineve')){
    options['snow-warning']={label:'Scendineve',options:{snow:'Neve',hail:'Grandine'}};
  }

  if(dex===493&&hasAbility(pokemon.abilities,'multitype','multitipo')){
    const types:Record<string,string>={};
    for(const [k,v] of Object.entries(TYPE_CHART)){
      types[k]=v.name;
    }
    options.multitype={label:'Multitipo',options:types};
  }

  return options;
}

/** 2. Pure port of pokelar_battle_choose_ability (lines 1541-1808). */
export function planChooseAbility(opts:{
  state:ChoiceState;
  participant:ChoiceParticipant;
  pokemon:ChoiceCard;
  cards:Readonly<Record<string,ChoiceCard|undefined>>;
  ability:string;
  value:string;
  heldOptions?:Readonly<Record<string,ChoiceEntryOption>>;
  itemRestricted?:boolean;
  berryBlocked?:boolean;
  isMegaEquipment?:boolean;
  healerRollFaces?:readonly number[];
}):ChooseAbilityResult{
  const {state,participant,pokemon,cards,ability}=opts;
  const value=opts.value.trim();
  const key=participant.key;
  const choices=planAbilityChoices({
    state,participant,pokemon,heldOptions:opts.heldOptions,itemRestricted:opts.itemRestricted,
  });
  const choice=choices[ability];
  if(!choice)return {status:'error',reason:'Scelta abilità non disponibile.'};
  if(!choice.numeric&&Object.keys(choice.options).length>0&&!Object.hasOwn(choice.options,value)){
    return {status:'error',reason:'Valore non valido per la scelta abilità.'};
  }

  const nextCombatEffects=cloneCombatEffects(state.combatEffects);
  if(!nextCombatEffects[key])nextCombatEffects[key]={};
  const record=nextCombatEffects[key];

  const nextConditions:Record<string,Record<string,unknown>>={};
  for(const [k,v] of Object.entries(state.conditions??{})){
    nextConditions[k]={...v};
  }
  const nextEffects:Record<string,FieldEffectEntry&{owner?:string|null;presetId?:string}>={};
  for(const [k,v] of Object.entries(state.effects??{})){
    nextEffects[k]={...v};
  }
  const nextHeldChoices:Record<number,Record<string,Record<string,unknown>>>={};
  for(const [idStr,map] of Object.entries(state.heldChoices??{})){
    nextHeldChoices[Number(idStr)]=Object.fromEntries(
      Object.entries(map).map(([ik,iv])=>[ik,{...iv}])
    );
  }
  const nextHeldOverrides:Record<number,Record<string,unknown>>={};
  for(const [idStr,v] of Object.entries(state.heldOverrides??{})){
    nextHeldOverrides[Number(idStr)]={...v};
  }
  const nextIllusions:Record<string,Record<string,unknown>>={};
  for(const [k,v] of Object.entries(state.illusions??{})){
    nextIllusions[k]={...v};
  }
  const nextWill:Record<string,{spentLast?:boolean;[key:string]:unknown}>={};
  for(const [k,v] of Object.entries(state.will??{})){
    nextWill[k]={...v};
  }
  const externalActions:ExternalAbilityAction[]=[];
  const done=(
    label?:string,
    extra?:{trainerId?:number|null;details?:Record<string,unknown>;commanderPlan?:ReturnType<typeof planPairCommander>}
  ):ChooseAbilityResult=>({
    status:'applied',
    event:{
      kind:'ability_choice',
      key,
      public:false,
      ...(extra?.trainerId!==undefined?{trainerId:extra.trainerId}:{}),
      label:label??`${participant.name??key} · ${choice.label}${value===''?'':` · ${choice.options[value]??value}`}`,
      ...(extra?.details?{details:extra.details}:{}),
    },
    nextCombatEffects,
    nextConditions,
    nextEffects,
    nextHeldChoices,
    nextHeldOverrides,
    nextIllusions,
    nextWill,
    externalActions,
    ...(extra?.commanderPlan?{commanderPlan:extra.commanderPlan}:{}),
  });

  switch(ability){
    case 'held-move':
    case 'held-stat':
    case 'held-charge':{
      const dbId=pokemon.dbId??0;
      const ident=pokemon.heldIdentity??String(pokemon.heldItemId??pokemon.heldItemName??'');
      const field=ability==='held-move'?'move':(ability==='held-charge'?'chargeMove':'stat');
      if(!nextHeldChoices[dbId])nextHeldChoices[dbId]={};
      const entry={...(nextHeldChoices[dbId][ident]??{}),[field]:value};
      if(ability==='held-move'&&heldBonus(pokemon,'chosenMoveReaction')>0){
        entry.confirmReactionOverride=true;
      }
      nextHeldChoices[dbId][ident]=entry;
      return done();
    }
    case 'no-guard':
      record.noGuardRound=state.round;
      return done();
    case 'early-bird':{
      const turns=parseStrictInt(value);
      if(turns===null||turns<1||turns>100){
        return {status:'error',reason:'Indica la durata residua del sonno.'};
      }
      const sleep={...((nextConditions[key]?.sleep as Record<string,unknown>)??{})};
      sleep.earlyBirdTurns=Math.floor((turns+1)/2);
      nextConditions[key]={...(nextConditions[key]??{}),sleep};
      return done();
    }
    case 'as-one':
      if(hasFieldAbility(state,cards,'dark-aura','auratetra')){
        return {status:'error',reason:'Auratetra impedisce ai Pokémon alleati di collaborare.'};
      }
      externalActions.push({kind:'as-one',participantKey:key,value});
      return done();
    case 'run-away':{
      const dice=parseStrictInt(value);
      if(dice===null||dice<0||dice>100){
        return {status:'error',reason:'Indica un numero valido di dadi bonus.'};
      }
      record.runAwayDice=dice;
      return done();
    }
    case 'hospitality':{
      if(hasFieldAbility(state,cards,'dark-aura','auratetra')){
        return {status:'error',reason:'Auratetra impedisce la collaborazione tra alleati.'};
      }
      const sep=value.indexOf('|');
      if(sep<0)return {status:'error',reason:'L’alleato, i PS mancanti o la Volontà non sono più disponibili.'};
      const allyKey=value.slice(0,sep);
      const amount=parseStrictInt(value.slice(sep+1));
      const ally=state.participants[allyKey];
      const allyCard=ally?cards[allyKey]:undefined;
      const missing=allyCard?(allyCard.hpMax??0)-allyCard.hpCurrent-(state.combatEffects?.[allyKey]?.lethalHp??0):0;
      const willCurrent=pokemon.willCurrent??0;
      if(
        !ally?.active||ally.team!==participant.team||!allyCard||allyCard.hpCurrent<=0||
        amount===null||amount<=0||missing<amount||willCurrent<1
      ){
        return {status:'error',reason:'L’alleato, i PS mancanti o la Volontà non sono più disponibili.'};
      }
      const willAfter=willCurrent-1;
      nextWill[key]={...(nextWill[key]??{}),spentLast:willAfter===0};
      record.hospitalityUsed=true;
      externalActions.push({kind:'apply-will',participantKey:key,value:willAfter});
      externalActions.push({kind:'apply-hp',participantKey:allyKey,pokemonId:ally.pokemonId??null,delta:amount});
      return done(`Ospitalità · ${ally.name??allyKey} · +${amount} PS, −1 Volontà`);
    }
    case 'schooling':{
      const rounds=parseStrictInt(value);
      if(rounds===null||rounds<0||rounds>100){
        return {status:'error',reason:'Indica i round di attesa stabiliti dal Master.'};
      }
      if(rounds===0){
        externalActions.push({kind:'schooling-arrive',participantKey:key});
      }else{
        record.schoolingDue=state.round+rounds;
      }
      return done();
    }
    case 'shields-down':{
      const formSlug=`minior-${value}-core`;
      externalActions.push({kind:'set-form',participantKey:key,form:formSlug,persistProfile:true});
      record.coreApplied=true;
      return done();
    }
    case 'power-of-alchemy':
      externalActions.push({kind:'store-profile',participantKey:key,patch:{battleInheritedActive:value}});
      return done();
    case 'commander':{
      const cardsByPokemonId:Record<string,FormAbilityCard|undefined>={};
      for(const [mk,m] of Object.entries(state.participants)){
        if(m.pokemonId&&cards[mk]){
          const c=cards[mk]!;
          cardsByPokemonId[String(m.pokemonId)]={
            dbId:c.dbId??m.pokemonId,
            dexNumber:c.dexNumber??undefined,
            species:c.species??null,
            hpCurrent:c.hpCurrent,
            hpMax:c.hpMax??Math.max(1,c.hpCurrent),
            abilities:normalizeAbilitySlugs(c.abilities),
          };
        }
      }
      const formState:FormAbilityState={
        round:state.round,
        sceneBattleId:state.sceneBattleId??null,
        participants:Object.fromEntries(
          Object.entries(state.participants).map(([mk,m])=>[
            mk,
            {key:m.key,name:m.name??m.key,team:m.team,active:m.active,pokemonId:m.pokemonId??null},
          ])
        ),
        combatEffects:state.combatEffects as FormAbilityState['combatEffects'],
      };
      const plan=planPairCommander({state:formState,commanderKey:key,dondozoKey:value,cardsByPokemonId});
      if(plan.status==='error')return {status:'error',reason:plan.reason};
      return done(undefined,{commanderPlan:plan});
    }
    case 'recycle-berry':{
      if(opts.berryBlocked){
        return {status:'error',reason:'Agitazione impedisce di consumare la Bacca riciclata.'};
      }
      const berry=state.usedBerries?.[value];
      if(!berry)return {status:'error',reason:'Bacca non trovata.'};
      const healing=berry.rule.hp??0;
      record.recycleBerryUses=(record.recycleBerryUses??0)+1;
      delete record.recycleBerryRound;
      externalActions.push({kind:'recycle-berry',participantKey:key,slug:value,name:berry.name,healing});
      return done();
    }
    case 'cud-chew':{
      const idx=parseStrictInt(value);
      const berry=idx!==null?record.cudChew?.[idx]:undefined;
      if(!berry||idx===null)return {status:'error',reason:'Bacca non disponibile.'};
      record.cudChew=record.cudChew!.filter((_,i)=>i!==idx);
      externalActions.push({kind:'cud-chew',participantKey:key,name:berry.name,rule:berry.rule,healing:berry.healing});
      return done();
    }
    case 'gluttony':
      externalActions.push({kind:'gluttony',participantKey:key,value});
      return done();
    case 'dancer':
      externalActions.push({kind:'dancer',participantKey:key,value});
      return done();
    case 'escape-replacement':
      externalActions.push({kind:'escape-replacement',participantKey:key,value});
      return done();
    case 'illusion':{
      record.illusionUsed=true;
      const chosen=record.illusionOptions?.[value];
      if(chosen)nextIllusions[key]={...chosen};
      return done();
    }
    case 'imposter':
      externalActions.push({kind:'imposter',participantKey:key,value});
      return done();
    case 'symbiosis':{
      if(hasFieldAbility(state,cards,'dark-aura','auratetra')){
        return {status:'error',reason:'Auratetra impedisce la collaborazione tra alleati.'};
      }
      const ally=state.participants[value];
      const recipient=ally?cards[value]:undefined;
      if(!ally?.active||ally.team!==participant.team||!recipient||recipient.hpCurrent<=0||hasHeldItem(recipient)){
        return {status:'error',reason:'L’alleato non può ricevere lo strumento.'};
      }
      if(!hasHeldItem(pokemon)||opts.isMegaEquipment){
        return {status:'error',reason:'Lo strumento non può essere trasferito.'};
      }
      externalActions.push({
        kind:'symbiosis',
        fromKey:key,
        toKey:value,
        heldItemId:pokemon.heldItemId??null,
        heldItemName:pokemon.heldItemName??null,
      });
      return done();
    }
    case 'magician':
      externalActions.push({kind:'magician',participantKey:key,value});
      delete record.magicianChoices;
      return done();
    case 'ripen':{
      const amount=parseStrictInt(value);
      if(amount===null||amount<1||amount>999){
        return {status:'error',reason:'Indica la cura stabilita dal Master.'};
      }
      record.ripenHealing=amount;
      return done();
    }
    case 'heavy-metal':
    case 'light-metal':{
      const num=Number(value);
      if(!value||!Number.isFinite(num)||num<=0||
        (pokemon.weightKg!=null&&(ability==='heavy-metal'?num<pokemon.weightKg:num>pokemon.weightKg))){
        return {status:'error',reason:'Indica un peso positivo coerente con l’abilità.'};
      }
      record.abilityWeight={ability,kg:num};
      return done();
    }
    case 'stance-change':
      externalActions.push({kind:'set-form',participantKey:key,form:value==='blade'?'aegislash-blade':''});
      record.stanceRound=state.round;
      return done();
    case 'tera-shift':
      if(value==='transform'){
        externalActions.push({kind:'set-form',participantKey:key,form:'terapagos-terastal',restore:true});
      }
      record.teraShiftRound=state.round;
      return done();
    case 'healer':{
      if(hasFieldAbility(state,cards,'dark-aura','auratetra')){
        return {status:'error',reason:'Auratetra impedisce la collaborazione tra alleati.'};
      }
      const sep=value.indexOf('|');
      const targetKey=sep>=0?value.slice(0,sep):value;
      const kind=sep>=0?value.slice(sep+1):'';
      const ally=state.participants[targetKey];
      const allyCard=ally?cards[targetKey]:undefined;
      const statuses=splitStatuses(allyCard?.statusCondition).map(statusKeyFromLabel);
      if(!ally?.active||!allyCard||allyCard.hpCurrent<=0||!statuses.includes(kind)){
        return {status:'error',reason:'Il problema di stato non è più presente su un alleato in campo.'};
      }
      const pool=opportunityPoolSize({
        baseDice:3,
        source:{},
        target:{abilities:normalizeAbilitySlugs(allyCard.abilities)},
        enemy:false,
        isMove:false,
      });
      if(pool>0&&opts.healerRollFaces===undefined){
        return {status:'pending_roll',ability:'healer',pool};
      }
      delete record.healerRound;
      delete record.healerOptions;
      const faces=(opts.healerRollFaces??[]).slice(0,pool);
      const healed=faces.includes(6);
      if(healed){
        externalActions.push({kind:'remove-condition',participantKey:targetKey,condition:kind});
      }
      return done(
        `Curacuore · ${ally.name??targetKey}${healed?' · problema di stato curato':' · cura fallita'}`,
        {details:{opportunity:faces}}
      );
    }
    case 'download':{
      record.abilityStats={...(record.abilityStats??{}),download:{[value]:1}};
      const scanned:string[]=[];
      for(const [mk,member] of Object.entries(state.participants)){
        if(member.team===participant.team||!member.active||!member.pokemonId)continue;
        const c=cards[mk];
        if(c&&c.hpCurrent>0)scanned.push(`${c.species??member.name??mk} (${c.types??''})`);
      }
      return done(
        `Download · ${choice.options[value]??value}${scanned.length?` · ${scanned.join(', ')}`:''}`,
        {trainerId:participant.trainerId??null}
      );
    }
    case 'costar':{
      const allyCard=cards[value];
      if(!allyCard||allyCard.hpCurrent<=0){
        return {status:'error',reason:'L’alleato non è disponibile.'};
      }
      const weather=activeWeatherSlug(state);
      const terrain=activeTerrainType(state);
      const positive:Record<string,number>=passiveAbilityStats({
        weather:weather||null,
        terrain,
        pokemon:{
          hpCurrent:allyCard.hpCurrent,
          hpMax:allyCard.hpMax??allyCard.hpCurrent,
          statusCondition:allyCard.statusCondition??'',
          abilities:normalizeAbilitySlugs(allyCard.abilities),
        },
      });
      const allyRec=state.combatEffects?.[value];
      for(const boost of Object.values(allyRec?.abilityStats??{})){
        for(const [stat,amount] of Object.entries(boost)){
          if(amount>0)positive[stat]=Math.max(positive[stat]??0,amount);
        }
      }
      for(const [stat,dirs] of Object.entries(state.statEffects?.[value]??{})){
        const up=dirs?.up?.amount??0;
        if(up>0)positive[stat]=(positive[stat]??0)+up;
      }
      if(allyRec?.defiant)positive.str=(positive.str??0)+2;
      if(allyRec?.competitive)positive.spe=(positive.spe??0)+2;
      if(allyRec?.speedBoost)positive.dex=(positive.dex??0)+allyRec.speedBoost;
      const filtered:Record<string,number>={};
      for(const [stat,amount] of Object.entries(positive)){
        if(amount>0)filtered[stat]=amount;
      }
      if(Object.keys(filtered).length===0){
        return {status:'error',reason:'L’alleato non ha aumenti da copiare.'};
      }
      record.abilityStats={...(record.abilityStats??{}),costar:filtered};
      record.copiedAlly=true;
      return done();
    }
    case 'gorilla-tactics':{
      const moveId=parseStrictInt(value);
      record.gorillaMove=moveId??0;
      record.abilityStats={...(record.abilityStats??{}),'gorilla-tactics':{str:1}};
      return done();
    }
    case 'frisk':
    case 'forewarn':{
      const opponent=cards[value];
      if(!opponent||opponent.hpCurrent<=0){
        return {status:'error',reason:'L’avversario non è disponibile.'};
      }
      record[ability]=true;
      let label:string;
      if(ability==='frisk'){
        label=`Indagine · ${opponent.heldItemName||'nessuno strumento tenuto'}`;
      }else{
        let bestPower=-1;
        let strongest:string[]=[];
        for(const move of opponent.moves??[]){
          if(!move.isLearned||isSupportMove(move))continue;
          const p=move.rules?.power;
          if(p===null||p===undefined||!Number.isFinite(Number(p)))continue;
          const vp=Math.trunc(Number(p));
          if(vp>bestPower)strongest=[];
          if(vp>=bestPower)strongest.push(move.name??String(move.id??''));
          bestPower=Math.max(bestPower,vp);
        }
        label=`Premonizione · ${strongest.length?strongest.join(' / '):'nessuna mossa con potenza definita'}`;
      }
      return done(label,{trainerId:participant.trainerId??null});
    }
    case 'snow-warning':{
      const weatherName=value==='hail'?'Bufera':'Neve';
      record.snowChoice=weatherName;
      if(nextEffects['managed-weather']?.owner===key){
        const weatherRes=planSetWeather({
          state:{airLock:state.airLock,terrainSuppressed:state.terrainSuppressed,effects:nextEffects},
          weather:weatherName,
          rounds:null,
          owner:key,
        });
        if(weatherRes.status==='set'){
          for(const rm of weatherRes.removeEffectKeys)delete nextEffects[rm];
          nextEffects[weatherRes.effectKey]=weatherRes.effect;
        }
      }
      return done();
    }
    case 'multitype':
      record.battleType=value;
      return done();
    default:
      return {status:'error',reason:'Scelta abilità non gestita.'};
  }
}
