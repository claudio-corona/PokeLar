// Evolution candidates for the GET payload (spec B.6) and the evolution POST
// actions (prepare/evolve/cancel). PHP contract: public/api/pokemon_evolution.php —
// pokelar_evolution_items (:105), pokelar_evolution_requirements (:139),
// pokelar_evolution_plan (:257), pokelar_evolution_options (:330).
// Pure ports (link parsing, ability plans, item names, gender) live in
// battle-evolution-helpers.ts; species profile resolution in
// progression-evolutions.ts; limits/derived/stats in progression-planner.ts and
// battle-progression-helpers.ts.
//
// D1 deviations (documented where they occur):
// - bag items carry no slug/effect columns: name matching uses the alias list
//   from evolutionItemNames plus slugText normalisation; single-use detection
//   falls back to the item `consumable` flag.
// - known moves come from card.moves (D.4 ruling), not a DB table.
// - the token binds card.derived where PHP binds trainer_pokemon.progression_json.

import {
  POKELAR_RANKS,
  alphaHpBonus,
  calculateDerivedStats,
  parseRelationshipValue,
} from './battle-progression-helpers.ts';
import {typeKey,typeMatchups} from './battle-rules.ts';
import {slugText} from './battle-medicine-rules.ts';
import {
  type EvolutionAbilityEntry,
  type EvolutionLink,
  type EvolutionSpeciesRow,
  evolutionItemNames,
  isTemporarySpecies,
  normalizeEvolutionGender,
  parseSpeciesEvolution,
  planEvolutionAbilities,
} from './battle-evolution-helpers.ts';
import {isMegaDeviceName,isMegaItemCategory} from './battle-mega-helpers.ts';
import {hash} from './auth.ts';
import {bag} from './inventory.ts';
import {catalogMove,speciesProfile} from './progression-moves.ts';
import {computeProgressionLimits,parseLearnset,type ProgressionState} from './progression-planner.ts';
import {itemAttributeKeys} from './item-progression.ts';
import {
  evolutionBattleBlock,
  pokemonTraits,
  speciesAbilities,
  speciesByNameWithId,
  traitsMap,
  trimDexPrefix,
} from './progression-evolutions.ts';

type Fields=Record<string,unknown>;

function isPlainObject(value:unknown):value is Fields{
  return value!==null&&typeof value==='object'&&!Array.isArray(value);
}
function asObject(value:unknown):Fields{
  return isPlainObject(value)?value:{};
}
function asInt(value:unknown):number|null{
  return typeof value==='number'&&Number.isSafeInteger(value)?value:null;
}
function asString(value:unknown):string|null{
  return typeof value==='string'?value:null;
}
function hasOwn(value:Fields,key:string):boolean{
  return Object.prototype.hasOwnProperty.call(value,key);
}
/** PHP is_numeric + (int) cast: numeric strings accepted, truncated. */
function numericOf(value:unknown):number|null{
  const num=typeof value==='number'?value
    :typeof value==='string'&&value.trim()!==''?Number(value)
    :NaN;
  return Number.isFinite(num)?num:null;
}
/** PHP (string) cast for scalars: true -> '1', false -> ''. */
function phpString(value:unknown):string{
  if(value===true)return '1';
  if(value===false)return '';
  return String(value);
}

export type KnownMove={id:number;move_id:number;move_name:string;learning_source:null};

/** PHP pokelar_known_moves: D1 keeps learned moves on the card (D.4 ruling). */
export function knownMovesFor(card:Fields):KnownMove[]{
  return (Array.isArray(card.moves)?card.moves as unknown[]:[])
    .map((entry)=>asObject(entry))
    .filter((entry)=>entry.isLearned===true)
    .map((entry)=>({
      id:asInt(entry.id)??asInt(entry.moveId)??0,
      move_id:asInt(entry.moveId)??asInt(entry.id)??0,
      move_name:typeof entry.name==='string'?entry.name:'',
      learning_source:null, // not stored in D1 (D.4 ruling)
    }));
}

export type EvolutionItem={id:number;name:string;consume:boolean};

/** Port of pokelar_evolution_items (pokemon_evolution.php:105-130). Bag rows
 *  replace trainer_inventory JOIN items; `selected` filters to one inventory id
 *  (PHP also locks the row FOR UPDATE — D1 consumption lives in the POST action). */
export async function evolutionItems(db:D1Database,opts:{
  campaign:string;
  trainer:number;
  pokemonId:number;
  card:Fields;
  name:string;
  mode:string;
  consume:boolean|null;
  selected?:number|null;
}):Promise<EvolutionItem[]>{
  const aliases=evolutionItemNames(opts.name);
  const slugAliases=new Set(aliases.map(slugText));
  let current;
  try{
    current=await bag(db,opts.campaign,String(opts.trainer));
  }catch{
    return [];
  }
  const result:EvolutionItem[]=[];
  for(const item of current.items){
    if(!aliases.includes(item.name)&&!slugAliases.has(slugText(item.name)))continue;
    if(item.quantity<=0)continue; // PHP i.quantity>0
    if(opts.selected!=null&&item.dbId!==opts.selected)continue;
    // PHP wearing filter: 'held' = this pokemon holds it; 'bag' = nobody holds
    // it (NOT EXISTS holder); equippedTo mirrors held_inventory_id.
    if(opts.mode==='held'&&!item.equippedTo.some((entry)=>entry.pokemonId===opts.pokemonId))continue;
    if(opts.mode==='bag'&&item.equippedTo.length>0)continue;
    const equipment=isMegaItemCategory(item.category??'')||isMegaDeviceName(item.name);
    // PHP: $consume ?? (mode==='bag' && is_consumable && effect~single-use).
    // D1 bag items expose the consumable flag instead of is_consumable/effect.
    const used=!equipment&&(opts.consume??(opts.mode==='bag'&&item.consumable===true));
    if(used&&(item.usedCount>0||item.units.length>0))continue;
    result.push({id:item.dbId,name:item.name,consume:used});
  }
  result.sort((a,b)=>a.id-b.id); // PHP ORDER BY i.id
  return result;
}

export type EvolutionRequirements={
  cost:number|null;
  items:EvolutionItem[];
  requiresMaster:boolean;
  checks:string[];
  masterChecks:string[];
  itemMode:string|null;
  _itemName:string;
  _consume:unknown;
  consumeItem:boolean;
  reason:string|null;
};

/** Port of pokelar_evolution_requirements (pokemon_evolution.php:139-218). */
export async function planEvolutionRequirements(db:D1Database,opts:{
  campaign:string;
  trainer:number;
  pokemonId:number;
  card:Fields;
  species:Fields;
  entry:EvolutionLink;
  known:readonly KnownMove[];
}):Promise<EvolutionRequirements>{
  const conditions=opts.entry.conditions;
  const label=(key:string):string=>{
    const value=conditions[key];
    if(value===null||typeof value==='object'||typeof value==='function')return '';
    return phpString(value).trim();
  };
  const speedCost:Readonly<Record<string,number>>={fast:10,medium:30,slow:50};
  const cost=speedCost[label('speed').toLowerCase()]??null;
  let reason:string|null=null;
  const checks:string[]=[];
  const master:string[]=[];
  if(hasOwn(conditions,'speed')&&conditions.speed!=null&&cost===null)reason='Velocità di evoluzione non verificata.';
  if(cost!==null)checks.push('Preparazione: '+cost+' TP');
  const special=label('special');
  let item=label('item')||label('stone');
  let mode=label('itemmode')||'bag';
  const tradeMatch=/^(?:Trade while holding|Wearing)\s+(?:an?\s+)?(.+)$/i.exec(special);
  if(tradeMatch){
    if(item&&slugText(item)!==slugText(tradeMatch[1]))reason??='Strumento richiesto da verificare nel catalogo.';
    item=tradeMatch[1];
    mode='held';
  }
  const consume=conditions.consumeitem??null;
  if(!['bag','held','possess'].includes(mode)||(mode==='possess'&&consume===true)
    ||(hasOwn(conditions,'consumeitem')&&typeof consume!=='boolean')
    ||(!item&&['item','stone','itemmode','consumeitem'].some((key)=>hasOwn(conditions,key)))){
    reason??='Requisito dello strumento incompleto.';
  }
  const items=item&&reason===null
    ?await evolutionItems(db,{
        campaign:opts.campaign,trainer:opts.trainer,pokemonId:opts.pokemonId,
        card:opts.card,name:item,mode,consume:typeof consume==='boolean'?consume:null,selected:null,
      })
    :[];
  if(item&&items.length===0)reason??=mode==='held'
    ?'Il Pokémon deve tenere lo strumento compatibile collegato all\u2019inventario.'
    :'Serve uno strumento compatibile disponibile in Borsa.';
  if(item)checks.push((mode==='held'?'Strumento tenuto: ':mode==='possess'?'Strumento posseduto: ':'Strumento in Borsa: ')+item);

  const stat=label('stat').toLowerCase();
  const value=label('value');
  const traits=pokemonTraits({stats:opts.card.stats,socialStats:opts.card.socialStats,skills:opts.card.skills},opts.species);
  const score=stat==='happiness'||stat==='loyalty'
    ?parseRelationshipValue(opts.card[stat])
    :stat==='beauty'?traits.social.beauty??null:null;
  if(['happiness','loyalty','beauty'].includes(stat)&&/^[0-9]+$/.test(value)&&Number(value)<=99
    &&(stat==='beauty'||Number(value)<=5)){
    const statLabel=stat==='happiness'?'Felicità':stat==='loyalty'?'Lealtà':'Bellezza';
    checks.push(statLabel+' almeno '+value);
    if(score===null||score<Number(value))reason??=statLabel+' insufficiente o non documentata.';
  }
  else if((hasOwn(conditions,'stat')&&conditions.stat!=null)||(hasOwn(conditions,'value')&&conditions.value!=null)){
    master.push((label('stat')+' '+value).trim());
  }
  let move=label('move');
  const learnMatch=/^(?:Learn(?:ing)?)\s+(.+?)(?:\s+and use it in battle)?$/i.exec(special);
  if(learnMatch)move=move||learnMatch[1];
  if(move){
    const catalog=await catalogMove(db,move);
    const aliases=[move,asString(catalog?.name_it)??'',asString(catalog?.name_en)??'']
      .filter((name)=>name!=='').map(slugText);
    const knownMatch=opts.known.some((learned)=>
      (catalog!=null&&learned.move_id===catalog.id)||aliases.includes(slugText(learned.move_name)));
    if(!knownMatch)reason??='Il Pokémon deve conoscere '+move+'.';
    checks.push('Mossa appresa: '+(catalog?asString(catalog.name_it)??move:move));
  }
  else if(hasOwn(conditions,'move')){
    reason??='Mossa richiesta non documentata.';
  }
  let gender=label('gender');
  if(!gender&&normalizeEvolutionGender(special)!==null)gender=special;
  if(gender){
    const required=normalizeEvolutionGender(gender);
    if(required===null)master.push(gender);
    else if(normalizeEvolutionGender(typeof opts.card.gender==='string'?opts.card.gender:'')!==required)
      reason??='Genere richiesto assente o diverso.';
    if(required!==null)checks.push(required==='female'?'Femmina':'Maschio');
  }
  if(special&&normalizeEvolutionGender(special)===null&&!/^Learn(?:ing)?\s+(?!.*and use it in battle$).+$/i.test(special)){
    master.push(special);
  }
  const knownConditionKeys=new Set(['speed','item','stone','itemmode','consumeitem','stat','value','move','gender','special']);
  for(const [key,condition] of Object.entries(conditions)){
    if(knownConditionKeys.has(key))continue;
    master.push(typeof condition==='string'||typeof condition==='number'||typeof condition==='boolean'
      ?key+': '+phpString(condition)
      :key);
  }
  if(Object.keys(conditions).length===0&&opts.entry.text.trim()!=='')master.push(opts.entry.text);
  const masterChecks=[...new Set(master.filter((text)=>text.trim()!==''))];
  if((checks.length===0&&masterChecks.length===0)
    ||/^(?:\?+|unknown|tbd|n\/a)$/i.test(special||opts.entry.text.trim())){
    reason??='Condizioni evolutive assenti o da documentare nel catalogo.';
  }
  return {
    cost:cost??(conditions.speed!=null?null:0),
    items,
    requiresMaster:masterChecks.length>0,
    checks,
    masterChecks,
    itemMode:item?mode:null,
    _itemName:item,
    _consume:consume,
    consumeItem:items.some((entry)=>entry.consume),
    reason,
  };
}

export type EvolutionVital={before:number;beforeMax:number;after:number;afterMax:number};

export type EvolutionPreview={
  from:string;
  to:string;
  form:string|null;
  typesBefore:string;
  typesAfter:string;
  attributes:Record<string,{before:number|null;after:number|null;beforeLimit:number|null;afterLimit:number|null}>;
  vitals:{hp:EvolutionVital;will:EvolutionVital};
  abilities:{retained:string[];added:string[];removed:string[]};
  knownMoves:string[];
  moveLimitBefore:number|null;
  moveLimitAfter:number|null;
  newLearnset:string[];
};

/** Port of pokelar_evolution_plan (pokemon_evolution.php:257-328). Pure: builds
 *  the projected record and the preview card; never mutates the inputs. */
export function planEvolution(opts:{
  card:Fields;
  species:Fields;
  target:Fields;
  targetId:number;
  state:ProgressionState;
  mode:string;
  known:readonly KnownMove[];
  changes:{retained:EvolutionAbilityEntry[];added:EvolutionAbilityEntry[];removed:EvolutionAbilityEntry[]};
  rank:number|null;
}):{record:Fields;reason:string|null;preview:EvolutionPreview}{
  const traits=pokemonTraits({stats:opts.card.stats,socialStats:opts.card.socialStats,skills:opts.card.skills},opts.species);
  const previous={...traits.attributes};
  const oldBase=traitsMap(opts.species.baseStats);
  const newBase=traitsMap(opts.target.baseStats);
  const limits:Record<string,number>={...traitsMap(opts.target.attrLimits)};
  const decodedTypes=Array.isArray(opts.target.types)?opts.target.types as unknown[]:[];
  let reason:string|null=null;
  for(const key of itemAttributeKeys){
    const limit=limits[key+'Max']??limits[key]??null;
    const prev=previous[key];
    const ob=oldBase[key];
    const nb=newBase[key];
    if(prev===undefined||ob===undefined||ob<1||nb===undefined||nb<1||limit===null||limit<nb){
      // PHP plain assignment: any attribute gap overwrites earlier reasons.
      reason='Basi o limiti degli attributi non documentati per questo passaggio.';
      continue;
    }
    // Keep allocated points and permanent changes while replacing only the species base.
    traits.attributes[key]=Math.max(1,nb+prev-ob);
    limits[key]=limit;
    limits[key+'Max']=limit;
  }
  let types:unknown[]=decodedTypes;
  const baseHp=numericOf(opts.target.baseHp);
  if(baseHp===null||Math.trunc(baseHp)<=0||decodedTypes.length===0
    ||decodedTypes.some((type)=>typeof type!=='string'||typeKey(type)===null)){
    reason??='PS base o tipi della specie di arrivo da documentare.';
    types=decodedTypes.filter((type)=>typeof type==='string');
  }
  if(opts.changes.retained.length===0&&opts.changes.added.length===0)
    reason??='Abilità della specie di arrivo da documentare.';
  const name=(asString(opts.target.catalogName)??'')||(asString(opts.target.name)??'');
  const stats:Fields={...asObject(opts.card.stats),...traits.attributes};
  // PHP `+`: card social values win, traits fill the gaps.
  const social:Fields={...traits.social,...asObject(opts.card.socialStats)};
  const after:Fields={
    ...opts.card,
    speciesId:opts.targetId,
    speciesName:name,
    formName:opts.target.formName??null,
    dexNumber:opts.target.dexNumber??null,
    stats,
    socialStats:social,
    hpBase:opts.target.baseHp,
    attrLimits:limits,
    types:types.map((type)=>String(type)).join(' / '),
    spriteUrl:opts.target.spriteUrl,
  };
  const cardName=asString(opts.card.name);
  const nicknameEmpty=typeof opts.card.nickname!=='string'||opts.card.nickname==='';
  if(nicknameEmpty&&cardName!==null
    &&[asString(opts.species.name),asString(opts.species.catalogName),asString(opts.card.speciesName)]
      .some((value)=>value===cardName)){
    after.name=name;
  }
  // Alpha persists through the transformation (battleProfile is inherited).
  const alpha=opts.card.battleProfile!=null&&asObject(opts.card.battleProfile).alpha===true;
  const alphaBonus=alphaHpBonus({alpha});
  const rankLabel=opts.rank!==null&&opts.rank>=0&&opts.rank<POKELAR_RANKS.length?POKELAR_RANKS[opts.rank].name:null;
  const cardHpBase=numericOf(opts.card.hpBase);
  const beforeDerived=calculateDerivedStats({
    attributes:previous,
    skills:traits.skills,
    rank:rankLabel,
    mode:opts.mode,
    baseHp:cardHpBase===null?null:Math.trunc(cardHpBase)+alphaBonus,
  });
  if(alpha&&beforeDerived.maxHp!==null)beforeDerived.maxHp+=2; // PHP 505-511
  const afterTraits=pokemonTraits({stats:after.stats,socialStats:after.socialStats,skills:after.skills},opts.target);
  const afterDerived=calculateDerivedStats({
    attributes:afterTraits.attributes,
    skills:afterTraits.skills,
    rank:rankLabel,
    mode:opts.mode,
    baseHp:baseHp===null?null:Math.trunc(baseHp)+alphaBonus,
  });
  if(alpha&&afterDerived.maxHp!==null)afterDerived.maxHp+=2;
  const vitals:{hp:EvolutionVital;will:EvolutionVital}={
    hp:{before:0,beforeMax:0,after:0,afterMax:0},
    will:{before:0,beforeMax:0,after:0,afterMax:0},
  };
  {
    const oldMax=Math.max(1,beforeDerived.maxHp??asInt(opts.card.hpMax)??0);
    const afterMax=Math.max(1,afterDerived.maxHp??asInt(opts.card.hpMax)??0);
    const oldCurrent=Math.min(oldMax,Math.max(0,asInt(opts.card.hpCurrent)??0));
    const afterCurrent=Math.min(afterMax,oldCurrent);
    after.hpMax=afterMax;
    after.hpCurrent=afterCurrent;
    vitals.hp={before:oldCurrent,beforeMax:oldMax,after:afterCurrent,afterMax};
  }
  {
    const oldMax=Math.max(1,beforeDerived.maxWill??asInt(opts.card.willMax)??0);
    const afterMax=Math.max(1,afterDerived.maxWill??asInt(opts.card.willMax)??0);
    const oldCurrent=Math.min(oldMax,Math.max(0,asInt(opts.card.willCurrent)??0));
    const afterCurrent=Math.min(afterMax,oldCurrent);
    after.willMax=afterMax;
    after.willCurrent=afterCurrent;
    vitals.will={before:oldCurrent,beforeMax:oldMax,after:afterCurrent,afterMax};
  }
  const newLimits=computeProgressionLimits({
    state:opts.state,
    attributeKeys:itemAttributeKeys,
    isPokemon:true,
    rank:opts.rank,
    pokemonLimits:limits,
    speciesLimits:traitsMap(opts.target.attrLimits),
  });
  const oldLimits=computeProgressionLimits({
    state:opts.state,
    attributeKeys:itemAttributeKeys,
    isPokemon:true,
    rank:opts.rank,
    pokemonLimits:asObject(opts.card.attrLimits),
    speciesLimits:traitsMap(opts.species.attrLimits),
  });
  const attributes:EvolutionPreview['attributes']={};
  for(const [key,value] of Object.entries(traits.attributes)){
    attributes[key]={
      before:previous[key]??null,
      after:value,
      beforeLimit:oldLimits[key]??null,
      afterLimit:newLimits[key]??null,
    };
  }
  const oldLearnset=parseLearnset(opts.species.learnset,true);
  const newLearnset=parseLearnset(opts.target.learnset,true);
  const summary=Object.values(newLearnset).map((entry)=>
    (entry.rank===null||POKELAR_RANKS[entry.rank]===undefined?'':POKELAR_RANKS[entry.rank].name+': ')+entry.name);
  after.learnsetSummary=summary.length>0?summary.join('\n'):null;
  const targetEvolution=typeof opts.target.evolution==='string'
    ?(()=>{try{const parsed=JSON.parse(opts.target.evolution as string);return asObject(parsed);}catch{return {};}})()
    :asObject(opts.target.evolution);
  after.evolutionLine=asString(targetEvolution.description)??null;
  after.typeMatchups=typeMatchups(String(after.types),
    asObject(asObject(opts.card.battleProfile).typeOverrides) as Record<string,number|'immune'>);
  return {
    record:after,
    reason,
    preview:{
      from:(asString(opts.card.speciesName)??'')||(asString(opts.species.name)??''),
      to:name,
      form:asString(after.formName),
      typesBefore:asString(opts.card.types)??'',
      typesAfter:String(after.types),
      attributes,
      vitals,
      abilities:{
        retained:opts.changes.retained.map((ability)=>ability.name),
        added:opts.changes.added.map((ability)=>ability.name),
        removed:opts.changes.removed.map((ability)=>ability.name),
      },
      knownMoves:opts.known.map((entry)=>entry.move_name),
      moveLimitBefore:beforeDerived.moveLimit,
      moveLimitAfter:afterDerived.moveLimit,
      newLearnset:Object.keys(newLearnset).filter((key)=>!(key in oldLearnset)).map((key)=>newLearnset[key].name),
    },
  };
}

export type EvolutionCandidate=EvolutionRequirements&{
  id:number;
  branch:string;
  name:string;
  form:string|null;
  conditions:string;
  reason:string|null;
  ready:boolean;
  costPaid:boolean;
  previewToken:string;
  preview:EvolutionPreview;
  _record:Fields;
  _abilities:{retained:EvolutionAbilityEntry[];added:EvolutionAbilityEntry[];removed:EvolutionAbilityEntry[]};
};

function speciesRowOf(profile:Fields):EvolutionSpeciesRow{
  return {
    name:asString(profile.name)??null,
    form_name:asString(profile.formName)??null,
    evolution_json:profile.evolution as string|Record<string,unknown>|undefined,
  };
}

/** Port of pokelar_evolution_options (pokemon_evolution.php:330-376): one
 *  candidate per reachable evolution link, each with requirements, ability
 *  changes, projected record and preview token. The `_record`/`_abilities`
 *  keys are consumed by the POST evolve action (PHP array_replace leaks them
 *  into the payload as-is). */
export async function evolutionOptions(db:D1Database,opts:{
  campaign:string;
  pokemonId:number;
  speciesId:number;
  card:Fields;
  species:Fields;
  state:ProgressionState;
  owner:number|null;
  rank:number|null;
  points:number;
  mode:string;
}):Promise<EvolutionCandidate[]>{
  if(Object.keys(opts.species).length===0)return [];
  const speciesRow=speciesRowOf(opts.species);
  if(isTemporarySpecies(speciesRow))return [];
  const links=parseSpeciesEvolution(speciesRow).to;
  if(links.length===0)return [];
  const known=knownMovesFor(opts.card);
  const abilities=(Array.isArray(opts.card.abilities)?opts.card.abilities as unknown[]:[])
    .filter((ability):ability is EvolutionAbilityEntry=>
      isPlainObject(ability)&&typeof ability.name==='string');
  const trainer=opts.owner??0;
  let unavailable=await evolutionBattleBlock(db,{
    campaign:opts.campaign,owner:opts.owner,targetId:opts.pokemonId,card:opts.card,
  });
  if(asInt(opts.card.heldInventoryId)!=null
    &&(await evolutionItems(db,{
        campaign:opts.campaign,trainer,pokemonId:opts.pokemonId,card:opts.card,
        name:'Everstone',mode:'held',consume:false,
      })).length>0){
    unavailable??='Rimuovi la Pietrastante prima di evolvere.';
  }
  const request=opts.state.evolutionRequest==null?null:asObject(opts.state.evolutionRequest);
  const result:EvolutionCandidate[]=[];
  for(const entry of links){
    let target:{species:number;profile:Fields}|null=null;
    if(entry.speciesId!=null){
      const profile=await speciesProfile(db,entry.speciesId);
      if(profile)target={species:entry.speciesId,profile};
    }else if(typeof entry.name==='string'&&entry.name.trim()!==''){
      target=await speciesByNameWithId(db,entry.name);
    }
    if(!target)continue;
    const targetProfile=target.profile;
    const targetDex=trimDexPrefix(targetProfile.dexNumber);
    const speciesDex=trimDexPrefix(opts.species.dexNumber);
    if(target.species===opts.speciesId||isTemporarySpecies(speciesRowOf(targetProfile))
      ||(targetDex!==''&&speciesDex!==''&&targetDex===speciesDex))continue;
    const requirements=await planEvolutionRequirements(db,{
      campaign:opts.campaign,trainer,pokemonId:opts.pokemonId,card:opts.card,species:opts.species,entry,known,
    });
    const targetId=target.species;
    const branch=await hash(JSON.stringify([opts.speciesId,targetId,entry.conditions,entry.text]));
    const changes=planEvolutionAbilities(abilities,await speciesAbilities(db,targetProfile));
    const plan=planEvolution({
      card:opts.card,species:opts.species,target:targetProfile,targetId,
      state:opts.state,mode:opts.mode,known,changes,rank:opts.rank,
    });
    const preview=plan.preview;
    const isReady=asInt(opts.state.readyEvolution)===targetId
      &&(request===null||asString(request.branch)===branch);
    const costPaid=isReady&&request===null;
    const token=await hash(JSON.stringify([
      branch,opts.pokemonId,opts.owner,opts.points,opts.card.derived??null,
      preview,changes,requirements,unavailable,
    ]));
    const reason=requirements.reason??plan.reason??unavailable;
    result.push({
      ...requirements,
      id:targetId,
      branch,
      name:preview.to,
      form:preview.form,
      conditions:entry.text,
      reason,
      ready:isReady,
      costPaid,
      previewToken:token,
      preview,
      _record:plan.record,
      _abilities:changes,
    });
  }
  // Old requests had only a species ID. A duplicate destination requires a
  // fresh branch selection (PHP :368-374).
  if(request===null&&result.filter((entry)=>entry.ready).length>1){
    for(const candidate of result){
      if(!candidate.ready)continue;
      candidate.ready=false;
      candidate.costPaid=false;
    }
  }
  return result;
}