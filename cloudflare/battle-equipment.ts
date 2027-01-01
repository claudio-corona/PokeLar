import {fail} from './auth.ts';
import {heldItemIdentity} from './battle-move-items.ts';
import {applyHeldMoveRules,heldTraits,itemMoveCategory,resolveHeldProfile,
  type HeldCarrier,type HeldChoice,type HeldMoveRef} from './battle-held-passives.ts';
import {traitLabels,type TraitEffects} from './battle-added-effects.ts';

type Member={key:string;pokemonId:number|null;trainerId:number|null;heldItem?:string;abilities?:string[]};
type State={heldSources?:Record<string,string|null>;participants:Record<string,Member>;heldChoices?:Record<string,HeldChoice>;effects:Record<string,{kind:string;presetId?:string}>};
type Context={carrier:HeldCarrier;identity:string;choices:Record<string,{label:string;options:Record<string,string>}>;missing?:string};
type Read={trainer:number;revision:number;pokemon:number;profile:string;item:number;inventory:number|null;
  metadata:string;species:number|null;name:string;dex:string;form:string|null;formKey:string|null;base:number;custom:number|null;stage:number|null};
// Request-local only. Never serialize the catalogue or a hidden carrier into the encounter.
const contexts=new WeakMap<Member,Context>();
export function equipment(p:Member|undefined):HeldCarrier{
  return p?.heldItem?contexts.get(p)?.carrier??{}:{};
}
export function equipmentChoices(p:Member){
  return p.heldItem?contexts.get(p)?.choices??{}:{};
}
export function chooseEquipment(state:State,p:Member,ability:string,value:unknown){
  const ctx=contexts.get(p),option=equipmentChoices(p)[ability];
  if(!ctx||!option||typeof value!=='string'&&typeof value!=='number'||!Object.hasOwn(option.options,value))
    fail(400,'INVALID_HELD_CHOICE');
  state.heldChoices??={};
  const current=state.heldChoices[ctx.identity]??={};
  if(ability==='held-move'){current.move=Number(value);current.confirmReactionOverride=true;}
  else if(ability==='held-charge')current.chargeMove=Number(value);
  else current.stat=String(value);
  return option.label;
}
export async function readEquipment(db:D1Database,campaign:string,state:State,tx?:{targetRevisions:Map<number,number>;profileReads:Map<number,string>}){
  const ids=Object.values(state.participants).flatMap(p=>{
    const owner=state.participants[state.heldSources?.[p.key]??p.key];
    return p.heldItem&&p.pokemonId&&owner?.trainerId&&owner.pokemonId?[[owner.trainerId,p.pokemonId,owner.pokemonId]]:[];
  });
  if(!ids.length)return;
  // A roster overlay with an explicit null means that the item was removed or consumed.
  const {results}=await db.prepare(`WITH cards AS (
    SELECT r.trainer,r.revision,p.pokemon,p.profile,
      CASE WHEN json_type(m.value,'$.values.heldItemId') IS NULL THEN original.profile ELSE m.value->'$.values' END AS gear
    FROM json_each(?) j JOIN roster r ON r.campaign=? AND r.trainer=j.value->>0
    JOIN profiles p ON p.campaign=r.campaign AND p.pokemon=j.value->>1
    JOIN profiles original ON original.campaign=r.campaign AND original.pokemon=j.value->>2
    JOIN json_each(r.state,'$.pokemon') m ON m.value->>'$.values.dbId'=original.pokemon
  ) SELECT c.trainer,c.revision,c.pokemon,c.profile,h.item,h.metadata,c.gear->>'$.heldInventoryId' inventory,
      s.id species,s.name,s.dex,s.form,s.base,f.form_key formKey,b.custom,b.stage FROM cards c
    JOIN held_catalog h ON h.campaign=? AND h.item=c.gear->>'$.heldItemId'
    LEFT JOIN species s ON s.id=c.profile->>'$.speciesId' LEFT JOIN battle_species b ON b.species=s.id LEFT JOIN battle_form_keys f ON f.species=s.id`)
    .bind(JSON.stringify(ids),campaign,campaign).all<Read>();
  const magicRoom=Object.values(state.effects).some(e=>e.kind==='magic-room'||e.presetId==='magic-room');
  for(const row of results){
    const p=state.participants['p:'+row.pokemon],item=JSON.parse(row.metadata);
    if(!p||state.participants[state.heldSources?.[p.key]??p.key]?.trainerId!==row.trainer||item.kind!=='held'||item.name!==p.heldItem||!item.heldEffects?.length)continue;
    tx?.targetRevisions.set(row.trainer,row.revision);
    tx?.profileReads.set(row.pokemon,row.profile);
    const card=JSON.parse(row.profile);
    const carrier:HeldCarrier={dbId:row.pokemon,heldItemId:row.item,heldInventoryId:row.inventory,heldItemName:item.name,
      species:card.species,abilities:p.abilities,magicRoom,moves:card.moves??[],
      speciesData:row.species&&row.custom!==null?{id:row.species,name:row.name,isCustom:row.custom,dexNumber:row.dex,
        formName:row.form,catalogFormKey:row.formKey??(row.base===1?'':'variant'),evolutionStage:row.stage}:null};
    const identity=heldItemIdentity(carrier);
    carrier.heldChoice=state.heldChoices?.[identity];
    const resolved=resolveHeldProfile(JSON.stringify({version:1,trigger:'held',effects:item.heldEffects}),carrier);
    if(resolved.status==='absent')continue;
    const ctx:Context={carrier,identity,choices:{}};
    contexts.set(p,ctx);
    if(resolved.status==='unsupported'){ctx.missing=resolved.reason;continue;}
    if(resolved.status==='decision_needed')ctx.missing=resolved.choices[0].message;
    else carrier.heldEffects=resolved.effects;
    for(const e of resolved.effects){
      if(e.kind==='skipCharge'){
        const options=Object.fromEntries((carrier.moves??[]).filter(m=>m.id&&m.isLearned).map(m=>[m.id,m.name??String(m.id)]));
        if(Object.keys(options).length)ctx.choices['held-charge']={label:item.name+' · scegli la mossa a carica',options};
      }
      if(e.kind==='chosenStat'){
        const labels={...traitLabels,tough:'Grinta',cool:'Classe',beauty:'Bellezza',cute:'Grazia',clever:'Acume'};
        const available={...card.stats,...card.socialStats,...card.derived};
        const options=Object.fromEntries(Object.entries(labels).filter(([stat])=>typeof available[stat]==='number'&&
          !stat.startsWith('accuracy')&&!(Array.isArray(e.excludeStats)&&e.excludeStats.includes(stat))));
        if(Object.keys(options).length)ctx.choices['held-stat']={label:item.name+' · scegli il parametro',options};
      }
      if(e.kind==='chosenMovePower'||e.kind==='chosenMoveReaction'){
        const options=Object.fromEntries((carrier.moves??[]).filter(m=>m.id&&m.isLearned&&(!e.choiceCategory||itemMoveCategory(m)===e.choiceCategory))
          .map(m=>[m.id,m.name??String(m.id)]));
        const label=item.name+' · scegli la mossa'+(e.kind==='chosenMoveReaction'?' e conferma la sostituzione con Reazione '+e.reaction:'');
        if(Object.keys(options).length)ctx.choices['held-move']={label,options};
      }
    }
  }
}

export function equippedMove<T extends HeldMoveRef&{power?:number;properties?:string;reaction?:string;damageFormula?:string|null}>(p:Member,move:T,preview=false):T{
  const ctx=contexts.get(p);
  if(!ctx||!p.heldItem)return move;
  if(ctx.missing&&!preview)fail(409,'HELD_DECISION_REQUIRED',ctx.missing);
  const result=applyHeldMoveRules({power:move.power,properties_text:move.properties,reaction:move.reaction},move,ctx.carrier);
  if(result.status!=='ok'||result.rules.heldPowerNeedsMaster){
    if(preview)return move;
    fail(409,'HELD_MOVE_NEEDS_MASTER','Il Master deve risolvere la potenza o la reazione dello strumento.');
  }
  const {properties_text,reaction,power,heldPowerDelta}=result.rules;
  const next={...move,properties:properties_text??undefined,reaction:reaction??undefined};
  if(heldPowerDelta){
    next.power=Number(power);
    const parts=move.damageFormula?.match(/^(.+?\+\s*)(\d+|potenza|power)\s*$/iu);
    if(parts&&(!/^\d+$/.test(parts[2])||Number(parts[2])===move.power))next.damageFormula=parts[1]+next.power;
    else if(!preview)fail(501,'HELD_POWER_FORMULA_NOT_MIGRATED');
  }
  return next;
}

// PHP takes the strongest effect for each direction before combining signs.
export function equippedTraits(p:Member,base?:TraitEffects){
  const effects=heldTraits(equipment(p));
  if(!Object.keys(effects).length)return base;
  const out={...base};
  for(const [key,e] of Object.entries(effects)){
    out[key]={up:Math.max(base?.[key]?.up??0,e.up?.amount??0),down:Math.min(base?.[key]?.down??0,e.down?.amount??0)};
  }
  return out;
}
