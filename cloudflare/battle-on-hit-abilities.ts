// Pure TypeScript port of pokelar_battle_contact_ability (lines 2184-2205)
// and pokelar_battle_on_hit_abilities (lines 644-846) from
// public/api/battle_effects.php.
// Zero DB/PDO/network/filesystem/RNG access and zero input mutation.

import {typeKey} from './battle-rules.ts';
import {hasMoveProperty, isSupportMove, heldBonus, type HeldCarrier, type HeldMoveRef, type HeldMoveRules} from './battle-held-passives.ts';
import {activeTerrainType, opportunityPoolSize} from './battle-combat-modifiers.ts';
import {
  applyTerrainEffect,
  contactDamageAbility,
  firstCopyableAbility,
  isClosePhysicalMove,
  type CopyableAbility,
} from './battle-effects-helpers.ts';
import {planSetWeather} from './battle-field-events.ts';
import {
  planAbilityCondition,
  type EntryCard,
  type EntryCombatEffect,
  type EntryFieldEffect,
  type EntryParticipant,
  type EntryState,
  type PendingAbilityConditionResult,
} from './battle-entry-abilities.ts';

type AbilityRef=string|{
  slug?:string;
  name?:string;
  nameEn?:string;
  catalogName?:string;
  type?:string|null;
  isActive?:boolean;
  [key:string]:unknown;
};

export type OnHitCard=EntryCard&{
  hpMax?:number;
  stats?:Readonly<Record<string,number>>;
  liveStats?:Readonly<Record<string,number>>;
};

export type OnHitMove={
  id?:number|string;
  name?:string;
  type?:string;
  category?:string;
  [key:string]:unknown;
};

export type OnHitCombatEffect=EntryCombatEffect&{
  electricCharge?:string;
  battleType?:string;
  perishBodyRound?:number;
  flashFire?:boolean;
  cursedMoves?:(number|string)[];
  gulpMissile?:string;
  gooey?:boolean;
  tanglingHair?:boolean;
  [key:string]:unknown;
};

export type OnHitState=Omit<EntryState,'combatEffects'|'effects'>&{
  effects?:Readonly<Record<string,EntryFieldEffect>>;
  combatEffects?:Readonly<Record<string,OnHitCombatEffect>>;
  battleForms?:Readonly<Record<number,string>>;
  conditions?:Readonly<Record<string,{disable?:{moveIds?:readonly (number|string)[]};[key:string]:unknown}>>;
};

export type ContactAbilityResult={
  label:string|null;
  nextAbilityOverrides:Record<number,CopyableAbility[]>;
};

export type OnHitHpChange={
  participantKey:string;
  pokemonId:number|null;
  delta:number;
  reason:string;
};

export type OnHitTraitChange={
  participantKey:string;
  pokemonId:number|null;
  stat:string;
  delta:number;
  label:string;
  originKey:string;
};

export type OnHitConditionEdit={
  recipientKey:string;
  originKey:string;
  label:string;
  payload:Record<string,unknown>;
};

export type OnHitPendingRoll={
  type:'contactDamage'|'abilityCondition'|'cursedBody'|'gulpMissile';
  slug:string;
  label:string;
  pool:number;
  form?:string;
};

export type OnHitPendingChoice={
  type:'abilityCondition';
  slug:string;
  label:string;
  candidates:string[];
};

export type OnHitFormChange={
  participantKey:string;
  pokemonId:number|null;
  form:string;
  clear?:boolean;
};

export type OnHitAbilitiesResult={
  messages:string[];
  nextEffects:Record<string,EntryFieldEffect>;
  effectsChanged:boolean;
  nextCombatEffects:Record<string,OnHitCombatEffect>;
  nextAbilityOverrides:Record<number,CopyableAbility[]>;
  nextBattleForms:Record<number,string>;
  hpChanges:OnHitHpChange[];
  traitChanges:OnHitTraitChange[];
  conditionEdits:OnHitConditionEdit[];
  opportunistCopies:Array<{victimKey:string;stat:string;amount:number}>;
  formChanges:OnHitFormChange[];
  heldHitRequest:boolean;
  pendingRolls:OnHitPendingRoll[];
  pendingChoices:OnHitPendingChoice[];
};

const CONTACT_CONDITION_DEFENDERS:readonly [string,string,number,readonly string[],boolean][]=[
  ['static','Statico',3,['paralysis'],false],
  ['flame-body','Corpodifuoco',3,['majorBurn'],false],
  ['poison-point','Velenopunto',3,['poison'],false],
  ['effect-spore','Spargispora',3,['poison','paralysis','sleep'],false],
  ['cute-charm','Incantevole',3,['attraction'],false],
  ['stench','Tanfo',1,['flinch'],true],
];

const CONTACT_CONDITION_ATTACKERS:readonly [string,string,number,string][]=[
  ['poison-touch','Velentocco',2,'poison'],
  ['toxic-chain','Catena Tossica',3,'toxic'],
];

const ON_HIT_STAT_TRIGGERS:readonly [string,string,Record<string,number>][]=[
  ['Paura','rattled',{dex:1}],
  ['Sopportazione','stamina',{defense:1,specialDefense:1}],
  ['Sottilguscio','weak-armor',{dex:1,defense:-1}],
  ['Vapormacchina','steam-engine',{dex:3}],
  ['Parafulmine','lightning-rod',{spe:1}],
  ['Acquascolo','storm-drain',{spe:1}],
  ['Elettrorapid','motor-drive',{dex:1}],
  ['Mangiaerba','sap-sipper',{str:1}],
  ['Bentostato','well-baked-body',{defense:2}],
  ['Idrorinforzo','water-compaction',{defense:2}],
  ['Termoscambio','thermal-exchange',{str:1}],
];

const KO_ATTACKER_BOOSTS:readonly [string,string,'str'|'spe'][]=[
  ['Arroganza','moxie','str'],
  ['Nitrito Bianco','chilling-neigh','str'],
  ['Cuoreanima','soul-heart','spe'],
  ['Nitrito Nero','grim-neigh','spe'],
];

const PRIMARY_STATS=['str','dex','vit','spe','ins'] as const;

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

function toCopyableList(abilities:readonly AbilityRef[]|undefined):CopyableAbility[]{
  return (abilities??[]).map((a)=>
    typeof a==='string'?{slug:a,name:a,isActive:true}:a
  );
}

function activeWeatherSlug(state:Pick<OnHitState,'airLock'|'effects'>):string{
  if(state.airLock)return '';
  const effects=Object.values(state.effects??{}).reverse();
  for(const effect of effects){
    if(effect?.kind!=='Meteo')continue;
    return slugText(String(effect.name??''));
  }
  return '';
}

function hasFieldAbility(
  state:OnHitState,
  cards:Readonly<Record<string,OnHitCard|undefined>>,
  ...abilities:string[]
):boolean{
  if(state.terrainSuppressed)return false;
  for(const [key,member] of Object.entries(state.participants)){
    if(!member.active||!member.pokemonId)continue;
    const card=cards[key];
    if(!card||card.hpCurrent<=0)continue;
    if(hasAbility(card.abilities,...abilities))return true;
  }
  return false;
}

function statChangeSelf(card:OnHitCard,stat:string,amount:number):number{
  if(amount<0&&stat==='defense'&&hasAbility(card.abilities,'big-pecks','pettinfuori'))return 0;
  const isAttr=(PRIMARY_STATS as readonly string[]).includes(stat);
  let next=amount;
  if(isAttr&&hasAbility(card.abilities,'contrary','inversione'))next=-next;
  if(isAttr&&hasAbility(card.abilities,'simple','disinvoltura'))next+=Math.sign(next);
  return next;
}

function cloneCombatEffects(
  source:Readonly<Record<string,OnHitCombatEffect>>|undefined
):Record<string,OnHitCombatEffect>{
  const out:Record<string,OnHitCombatEffect>={};
  for(const [key,val] of Object.entries(source??{})){
    const stats:Record<string,Record<string,number>>={};
    for(const [slug,map] of Object.entries(val?.abilityStats??{})){
      stats[slug]={...map};
    }
    out[key]={
      ...val,
      ...(val?.abilityStats!==undefined?{abilityStats:stats}:{}),
      ...(val?.cursedMoves!==undefined?{cursedMoves:[...val.cursedMoves]}:{}),
    };
  }
  return out;
}

function cloneEffects(
  source:Readonly<Record<string,EntryFieldEffect>>|undefined
):Record<string,EntryFieldEffect>{
  const out:Record<string,EntryFieldEffect>={};
  for(const [k,v] of Object.entries(source??{})){
    out[k]={...v};
  }
  return out;
}

function cloneOverrides(
  source:Readonly<Record<number,readonly CopyableAbility[]>>|undefined
):Record<number,CopyableAbility[]>{
  const out:Record<number,CopyableAbility[]>={};
  for(const [idStr,list] of Object.entries(source??{})){
    out[Number(idStr)]=list.map((a)=>({...a}));
  }
  return out;
}

/** 1. Pure port of pokelar_battle_contact_ability (lines 2184-2205). */
export function planContactAbility(opts:{
  abilityOverrides?:Readonly<Record<number,readonly CopyableAbility[]>>;
  sourcePokemonId:number;
  victimPokemonId:number;
  attacker:Pick<OnHitCard,'abilities'>;
  target:Pick<OnHitCard,'abilities'>;
}):ContactAbilityResult{
  const nextAbilityOverrides=cloneOverrides(opts.abilityOverrides);
  const used=firstCopyableAbility({abilities:toCopyableList(opts.attacker.abilities)});
  const received=firstCopyableAbility({abilities:toCopyableList(opts.target.abilities)});
  if(!used||!received){
    return {label:null,nextAbilityOverrides};
  }
  if(hasAbility(opts.attacker.abilities,'wandering-spirit','anima-errante')){
    nextAbilityOverrides[opts.sourcePokemonId]=[received];
    nextAbilityOverrides[opts.victimPokemonId]=[used];
    return {label:'Anima Errante',nextAbilityOverrides};
  }
  for(const [slug,label] of [['mummy','Mummia'],['lingering-aroma','Odore Tenace']] as const){
    const labelSlug=slugText(label);
    if(hasAbility(opts.attacker.abilities,slug,labelSlug)){
      nextAbilityOverrides[opts.victimPokemonId]=[used];
      return {label,nextAbilityOverrides};
    }
    if(hasAbility(opts.target.abilities,slug,labelSlug)){
      nextAbilityOverrides[opts.sourcePokemonId]=[received];
      return {label,nextAbilityOverrides};
    }
  }
  return {label:null,nextAbilityOverrides};
}

/** 2. Pure port of pokelar_battle_on_hit_abilities (lines 644-846). */
export function planOnHitAbilities(opts:{
  state:OnHitState;
  source:EntryParticipant;
  victim:EntryParticipant;
  attacker:OnHitCard;
  target:OnHitCard;
  cards:Readonly<Record<string,OnHitCard|undefined>>;
  move:OnHitMove;
  applied:{before:number;after:number};
  critical:number;
  immunity:string|null;
  rules:HeldMoveRules&{slug?:string;properties_text?:string|null;closePhysical?:boolean};
  rollContact?:boolean;
  contactRollSuccesses?:number;
  abilityConditionRolls?:Readonly<Record<string,readonly number[]>>;
  abilityConditionChoices?:Readonly<Record<string,string>>;
  cursedBodyRollFaces?:readonly number[];
  gulpMissileRollSuccesses?:number;
  disableBlocked?:boolean;
}):OnHitAbilitiesResult{
  const {
    state,source,victim,attacker,target,cards,move,applied,critical,immunity,rules,
    rollContact=false,
  }=opts;

  let nextEffects=cloneEffects(state.effects);
  let effectsChanged=false;
  const nextCombatEffects=cloneCombatEffects(state.combatEffects);
  let nextAbilityOverrides=cloneOverrides(state.abilityOverrides);
  const nextBattleForms:Record<number,string>={...(state.battleForms??{})};
  const messages:string[]=[];
  const hpChanges:OnHitHpChange[]=[];
  const traitChanges:OnHitTraitChange[]=[];
  const conditionEdits:OnHitConditionEdit[]=[];
  const opportunistCopies:Array<{victimKey:string;stat:string;amount:number}>=[];
  const formChanges:OnHitFormChange[]=[];
  const pendingRolls:OnHitPendingRoll[]=[];
  const pendingChoices:OnHitPendingChoice[]=[];
  let heldHitRequest=false;

  const empty=():OnHitAbilitiesResult=>({
    messages,nextEffects,effectsChanged,nextCombatEffects,nextAbilityOverrides,nextBattleForms,
    hpChanges,traitChanges,conditionEdits,opportunistCopies,formChanges,heldHitRequest,pendingRolls,pendingChoices,
  });

  if(isSupportMove(move)||applied.before<=0)return empty();

  const moveType=typeKey(String(move.type??''));
  const lost=applied.after<applied.before;
  const enemy=source.team!==victim.team;
  const categorySlug=slugText(String(move.category??''));
  const physical=categorySlug==='physical'||categorySlug==='fisico'||categorySlug==='fisica';
  const attackerCarrier:HeldCarrier={heldEffects:attacker.heldEffects};
  const closePhysical=isClosePhysicalMove(
    move as HeldMoveRef&{category?:string},
    rules,
    {abilities:normalizeAbilitySlugs(attacker.abilities)}
  );
  const contact=closePhysical&&heldBonus(attackerCarrier,'suppressContactTriggers',move as HeldMoveRef,rules)===0;
  const magicOrWonder=hasAbility(attacker.abilities,'magic-guard','magicscudo','wonder-guard','magidifesa');

  const ensureRecord=(key:string):OnHitCombatEffect=>{
    if(!nextCombatEffects[key])nextCombatEffects[key]={};
    return nextCombatEffects[key];
  };
  const currentEntryState=():EntryState=>({
    ...state,
    effects:nextEffects,
    combatEffects:nextCombatEffects,
    abilityOverrides:nextAbilityOverrides,
  });

  const handleConditionResult=(
    slug:string,
    label:string,
    res:PendingAbilityConditionResult
  )=>{
    if(res.status==='pending_roll'){
      pendingRolls.push({type:'abilityCondition',slug,label,pool:res.opportunityDice});
      return;
    }
    if(res.status==='pending_choice'){
      pendingChoices.push({type:'abilityCondition',slug,label,candidates:res.candidates});
      return;
    }
    if(res.applied&&res.conditionEdit){
      conditionEdits.push({
        recipientKey:res.conditionEdit.recipientKey,
        originKey:res.conditionEdit.originKey,
        label:res.conditionEdit.label,
        payload:res.conditionEdit.payload,
      });
      messages.push(label);
    }
  };

  if(immunity===null){
    if(contact&&!magicOrWonder){
      const contactLabel=contactDamageAbility(
        move as HeldMoveRef&{category?:string},
        rules,
        {abilities:normalizeAbilitySlugs(attacker.abilities)},
        {abilities:normalizeAbilitySlugs(target.abilities)}
      );
      if(contactLabel){
        if(rollContact&&opts.contactRollSuccesses===undefined){
          pendingRolls.push({type:'contactDamage',slug:slugText(contactLabel),label:contactLabel,pool:2});
        }else{
          const damage=rollContact?(opts.contactRollSuccesses??0):1;
          if(damage>0){
            hpChanges.push({
              participantKey:source.key,
              pokemonId:source.pokemonId??null,
              delta:-damage,
              reason:contactLabel,
            });
          }
          messages.push(`${contactLabel} · ${damage} danni`);
        }
      }
    }

    if(enemy){
      heldHitRequest=true;
    }

    if(contact&&enemy&&source.pokemonId&&victim.pokemonId){
      const swapped=planContactAbility({
        abilityOverrides:nextAbilityOverrides,
        sourcePokemonId:source.pokemonId,
        victimPokemonId:victim.pokemonId,
        attacker,
        target,
      });
      if(swapped.label){
        nextAbilityOverrides=swapped.nextAbilityOverrides;
        messages.push(swapped.label);
      }
    }

    if(lost&&applied.after>0){
      if(hasAbility(target.abilities,'electromorphosis','convertivolt')){
        ensureRecord(victim.key).electricCharge='Convertivolt';
      }
      if(hasMoveProperty(rules,'vento','wind')&&hasAbility(target.abilities,'wind-power','energia-eolica')){
        ensureRecord(victim.key).electricCharge='Energia Eolica';
      }
    }

    if(lost&&moveType&&applied.after>0&&hasAbility(target.abilities,'color-change','cambiacolore')){
      ensureRecord(victim.key).battleType=moveType;
      messages.push('Cambiacolore');
    }

    if(contact&&!state.terrainSuppressed&&hasAbility(target.abilities,'toxic-debris','mantossina')){
      const key=`toxic-spikes:${source.team}`;
      nextEffects[key]={
        key,kind:'Pericolo',name:'Fielepunte',rounds:null,team:source.team,secret:false,
      };
      effectsChanged=true;
      messages.push('Mantossina');
    }

    if(contact&&hasAbility(target.abilities,'perish-body','ultimotocco')){
      const srcRec=ensureRecord(source.key);
      if(srcRec.perishBodyRound===undefined&&state.round!==undefined){
        srcRec.perishBodyRound=state.round+2;
      }
      messages.push('Ultimotocco');
    }

    if(contact&&hasAbility(target.abilities,'cotton-down','lanugine')){
      for(const [memberKey,member] of Object.entries(state.participants)){
        if(!member.active||!member.pokemonId||memberKey===victim.key)continue;
        const memberCard=cards[memberKey];
        if(!memberCard||memberCard.hpCurrent<=0)continue;
        traitChanges.push({
          participantKey:memberKey,
          pokemonId:member.pokemonId,
          stat:'dex',
          delta:-1,
          label:'Lanugine',
          originKey:victim.key,
        });
      }
      messages.push('Lanugine');
    }

    if(contact&&enemy){
      for(const [slug,label] of [['gooey','Viscosità'],['tangling-hair','Boccolidoro']] as const){
        const victimRec=ensureRecord(victim.key);
        if(victimRec[slug]||!hasAbility(target.abilities,slug,slugText(label)))continue;
        victimRec[slug]=true;
        traitChanges.push({
          participantKey:source.key,
          pokemonId:source.pokemonId??null,
          stat:'dex',
          delta:-1,
          label,
          originKey:victim.key,
        });
        messages.push(label);
      }
    }

    if(contact){
      const latestCards={...cards,[source.key]:attacker,[victim.key]:target};
      for(const [slug,label,dice,conditions,enemyOnly] of CONTACT_CONDITION_DEFENDERS){
        if(enemyOnly&&!enemy)continue;
        if(!hasAbility(target.abilities,slug,slugText(label)))continue;
        const res=planAbilityCondition({
          state:currentEntryState(),
          origin:victim,
          recipient:source,
          card:attacker,
          cards:latestCards,
          dice,
          conditions,
          label,
          rollFaces:opts.abilityConditionRolls?.[slug],
          chosenCondition:opts.abilityConditionChoices?.[slug]??null,
        });
        handleConditionResult(slug,label,res);
      }
      if(enemy){
        for(const [slug,label,dice,cond] of CONTACT_CONDITION_ATTACKERS){
          if(!hasAbility(attacker.abilities,slug,slugText(label)))continue;
          const res=planAbilityCondition({
            state:currentEntryState(),
            origin:source,
            recipient:victim,
            card:target,
            cards:latestCards,
            dice,
            conditions:[cond],
            label,
            rollFaces:opts.abilityConditionRolls?.[slug],
            chosenCondition:opts.abilityConditionChoices?.[slug]??null,
          });
          handleConditionResult(slug,label,res);
        }
      }
    }

    if(
      contact&&
      activeWeatherSlug({airLock:state.airLock,effects:nextEffects})!=='tempesta-di-sabbia'&&
      hasAbility(target.abilities,'sand-spit','sputasabbia')
    ){
      const weatherRes=planSetWeather({
        state:{
          airLock:state.airLock,
          terrainSuppressed:state.terrainSuppressed,
          effects:nextEffects as Record<string,{key?:string;kind:string;name:string;rounds?:number|null;team?:string;secret?:boolean;owner?:string|null}>,
        },
        weather:'Tempesta di Sabbia',
        rounds:4,
        owner:null,
      });
      if(weatherRes.status==='set'){
        for(const rm of weatherRes.removeEffectKeys)delete nextEffects[rm];
        nextEffects[weatherRes.effectKey]=weatherRes.effect;
        effectsChanged=true;
        messages.push('Sputasabbia');
      }
    }

    if(
      activeTerrainType({terrainSuppressed:state.terrainSuppressed,effects:nextEffects})!=='grass'&&
      hasAbility(target.abilities,'seed-sower','spargisemi')
    ){
      const terrainRes=applyTerrainEffect({
        terrainSuppressed:state.terrainSuppressed,
        effects:nextEffects,
        name:'Campo Erboso',
        rounds:4,
        team:victim.team,
      });
      if(terrainRes.changed){
        nextEffects=terrainRes.nextEffects as Record<string,EntryFieldEffect>;
        effectsChanged=true;
      }
      messages.push('Spargisemi');
    }

    if(lost&&applied.after===0&&!hasAbility(attacker.abilities,'magic-guard','wonder-guard')){
      let dmg=0;
      if(
        contact&&
        hasAbility(target.abilities,'aftermath','scoppio')&&
        !hasFieldAbility(state,cards,'damp','umidita')
      ){
        dmg+=2;
        messages.push('Scoppio');
      }
      if(hasAbility(target.abilities,'innards-out','espellinterno')){
        dmg+=applied.before;
        messages.push('Espellinterno');
      }
      if(dmg>0){
        hpChanges.push({
          participantKey:source.key,
          pokemonId:source.pokemonId??null,
          delta:-dmg,
          reason:'aftermath-innards',
        });
      }
    }
  }

  if(immunity==='Fuocardore'){
    ensureRecord(victim.key).flashFire=true;
  }

  if(applied.after>0){
    if(moveType==='dark'&&immunity===null&&hasAbility(target.abilities,'justified','giustizia')){
      const victimRec=ensureRecord(victim.key);
      const prev=victimRec.abilityStats?.justified?.str??0;
      if(prev<3){
        const delta=Math.max(0,statChangeSelf(target,'str',1));
        const next=Math.min(3,prev+delta);
        victimRec.abilityStats={
          ...(victimRec.abilityStats??{}),
          justified:{...(victimRec.abilityStats?.justified??{}),str:next},
        };
        opportunistCopies.push({victimKey:victim.key,stat:'str',amount:next});
        messages.push(`Giustizia · Forza +${next}`);
      }
    }

    for(const [label,slug,stats] of ON_HIT_STAT_TRIGGERS){
      let triggered=false;
      switch(slug){
        case 'rattled': triggered=(moveType==='bug'||moveType==='dark'||moveType==='ghost')&&immunity===null; break;
        case 'stamina': triggered=lost; break;
        case 'weak-armor': triggered=physical&&immunity===null; break;
        case 'steam-engine': triggered=lost&&(moveType==='fire'||moveType==='water'); break;
        case 'lightning-rod': triggered=immunity==='Parafulmine'; break;
        case 'storm-drain': triggered=immunity==='Acquascolo'; break;
        case 'motor-drive': triggered=immunity==='Elettrorapid'; break;
        case 'sap-sipper': triggered=immunity==='Mangiaerba'; break;
        case 'well-baked-body': triggered=immunity==='Bentostato'; break;
        case 'water-compaction': triggered=immunity==='Idrorinforzo'; break;
        case 'thermal-exchange': triggered=moveType==='fire'&&immunity===null; break;
      }
      if(!triggered)continue;
      const victimRec=ensureRecord(victim.key);
      if(victimRec.abilityStats?.[slug])continue;
      if(!hasAbility(target.abilities,slug,slugText(label)))continue;
      victimRec.abilityStats={...(victimRec.abilityStats??{}),[slug]:{...stats}};
      messages.push(label);
    }

    if(critical>0&&enemy&&immunity===null&&hasAbility(target.abilities,'anger-point','grancollera')){
      const victimRec=ensureRecord(victim.key);
      victimRec.abilityStats={...(victimRec.abilityStats??{}),'anger-point':{str:3}};
      messages.push('Grancollera');
    }
  }

  // Cursed Body
  if(
    lost&&
    hasAbility(target.abilities,'cursed-body','corpofunesto')&&
    move.id!==undefined
  ){
    const victimRec=ensureRecord(victim.key);
    const cursed=victimRec.cursedMoves??[];
    const alreadyDisabled=(state.conditions?.[source.key]?.disable?.moveIds??[]).includes(move.id);
    if(cursed.length<3&&!alreadyDisabled){
      const dice=opportunityPoolSize({
        baseDice:3,
        source:{},
        target:{abilities:normalizeAbilitySlugs(attacker.abilities)},
        enemy,
        isMove:false,
      });
      if(dice>0&&opts.cursedBodyRollFaces===undefined){
        pendingRolls.push({type:'cursedBody',slug:'cursed-body',label:'Corpofunesto',pool:dice});
      }else if((opts.cursedBodyRollFaces??[]).slice(0,dice).includes(6)){
        const fresh=cards[source.key]??attacker;
        if((fresh.hpCurrent??0)>0&&!opts.disableBlocked){
          conditionEdits.push({
            recipientKey:source.key,
            originKey:victim.key,
            label:'Corpofunesto',
            payload:{condition:'disable',moveId:move.id,retainDisabledMoves:true},
          });
          victimRec.cursedMoves=[...cursed,move.id];
          messages.push('Corpofunesto');
        }
      }
    }
  }

  // Gulp Missile: loading (Surf/Dive)
  if(
    enemy&&
    lost&&
    (rules.slug==='surf'||rules.slug==='dive')&&
    hasAbility(attacker.abilities,'gulp-missile','inghiottimissile')
  ){
    const fresh=cards[source.key]??attacker;
    if((fresh.hpCurrent??0)>0){
      const hpMax=fresh.hpMax??Math.max(1,fresh.hpCurrent);
      const form=fresh.hpCurrent*2>hpMax?'Inghiottitutto':'Inghiottintero';
      ensureRecord(source.key).gulpMissile=form;
      const formSlug=form==='Inghiottitutto'?'cramorant-gulping':'cramorant-gorging';
      if(fresh.dbId){
        nextBattleForms[fresh.dbId]=formSlug;
      }
      formChanges.push({
        participantKey:source.key,
        pokemonId:source.pokemonId??null,
        form:formSlug,
      });
      messages.push(`Inghiottimissile · ${form}`);
    }
  }

  // Gulp Missile: retaliation when hit while carrying
  if(
    enemy&&
    lost&&
    nextCombatEffects[victim.key]?.gulpMissile&&
    hasAbility(target.abilities,'gulp-missile','inghiottimissile')
  ){
    const form=nextCombatEffects[victim.key].gulpMissile!;
    delete nextCombatEffects[victim.key].gulpMissile;
    if(target.dbId){
      delete nextBattleForms[target.dbId];
    }
    formChanges.push({
      participantKey:victim.key,
      pokemonId:victim.pokemonId??null,
      form:'',
      clear:true,
    });
    if(!magicOrWonder){
      if(opts.gulpMissileRollSuccesses===undefined){
        pendingRolls.push({
          type:'gulpMissile',slug:'gulp-missile',label:'Inghiottimissile',pool:2,form,
        });
      }else{
        const dmg=opts.gulpMissileRollSuccesses;
        if(dmg>0){
          hpChanges.push({
            participantKey:source.key,
            pokemonId:source.pokemonId??null,
            delta:-dmg,
            reason:'Inghiottimissile',
          });
        }
        messages.push(`Inghiottimissile · ${dmg} danni`);
      }
    }
    if(form==='Inghiottitutto'){
      traitChanges.push({
        participantKey:source.key,
        pokemonId:source.pokemonId??null,
        stat:'defense',
        delta:-1,
        label:'Inghiottimissile',
        originKey:victim.key,
      });
    }else{
      const paraRes=planAbilityCondition({
        state:currentEntryState(),
        origin:victim,
        recipient:source,
        card:attacker,
        cards:{...cards,[source.key]:attacker,[victim.key]:target},
        dice:0,
        conditions:['paralysis'],
        label:'Inghiottimissile',
      });
      if(paraRes.applied&&paraRes.conditionEdit){
        conditionEdits.push({
          recipientKey:paraRes.conditionEdit.recipientKey,
          originKey:paraRes.conditionEdit.originKey,
          label:paraRes.conditionEdit.label,
          payload:paraRes.conditionEdit.payload,
        });
      }
    }
  }

  // KO attacker boosts
  if(enemy&&lost&&applied.after===0){
    if(hasAbility(attacker.abilities,'beast-boost','ultraboost')){
      const rawStats=attacker.liveStats??attacker.stats??{};
      let bestStat:string|null=null;
      let bestVal=-Infinity;
      for(const stat of PRIMARY_STATS){
        if(rawStats[stat]===undefined)continue;
        if(rawStats[stat]>bestVal){
          bestVal=rawStats[stat];
          bestStat=stat;
        }
      }
      const srcRec=ensureRecord(source.key);
      const boost={...(srcRec.abilityStats?.['beast-boost']??{})};
      const total=Object.values(boost).reduce((a,b)=>a+b,0);
      if(bestStat!==null&&total<3){
        boost[bestStat]=(boost[bestStat]??0)+1;
        srcRec.abilityStats={...(srcRec.abilityStats??{}),'beast-boost':boost};
        messages.push('Ultraboost');
      }
    }
    for(const [label,slug,stat] of KO_ATTACKER_BOOSTS){
      if(!hasAbility(attacker.abilities,slug,slugText(label)))continue;
      const srcRec=ensureRecord(source.key);
      const prior=srcRec.abilityStats?.[slug]?.[stat]??0;
      if(prior<3){
        srcRec.abilityStats={
          ...(srcRec.abilityStats??{}),
          [slug]:{...(srcRec.abilityStats?.[slug]??{}),[stat]:prior+1},
        };
        messages.push(label);
      }
    }
  }

  return empty();
}
