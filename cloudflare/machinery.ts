import {fail} from './auth.ts';
import {circuitGrid,checkCircuit} from './circuit-puzzles.ts';
import {machineKinds,type MachineryConfig,type MachineryElement} from '../src/components/entities/machinery/types.ts';

const assetPrefix='/api/media/asset/';
export function machineryAssetId(url:unknown){
  if(typeof url!=='string'||!url.startsWith(assetPrefix)||!/^[1-9]\d{0,14}$/.test(url.slice(assetPrefix.length)))return null;
  return Number(url.slice(assetPrefix.length));
}

export function machineryPlan(raw:unknown,installed:unknown,component:number|null,amount:number){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
  const config=raw as MachineryConfig;
  if(!Array.isArray(config.elements)||config.elements.length<1||config.elements.length>30||
    !Number.isInteger(config.requiredStabilityMin)||!Number.isInteger(config.requiredStabilityMax)||
    config.requiredStabilityMin<0||config.requiredStabilityMax>100||config.requiredStabilityMin>config.requiredStabilityMax)return null;
  const grid=config.circuitGrid==null?null:circuitGrid(config.circuitGrid);
  if(config.circuitGrid!=null&&!grid)return null;
  const ids=new Map<string,MachineryConfig['elements'][number]>();
  for(const element of config.elements){
    if(!element||typeof element.id!=='string'||!/^[A-Za-z0-9_-]{1,48}$/.test(element.id)||ids.has(element.id)||
      !Object.hasOwn(machineKinds,element.type)||typeof element.label!=='string'||typeof element.requiredForStart!=='boolean'||
      !Array.isArray(element.requiresElementIds)||element.requiresElementIds.some(id=>typeof id!=='string'))return null;
    ids.set(element.id,element);
  }
  for(const element of ids.values()){
    if(element.linkedKnobId&&ids.get(element.linkedKnobId)?.type!=='knob'||
      element.requiresElementIds.some(id=>id===element.id||!ids.has(id)))return null;
  }
  const slots=config.elements.filter(element=>element.type==='item_slot');
  const stored=new Map(Object.entries(installed&&typeof installed==='object'?installed:{}));
  const parts=new Set(slots.map(slot=>slot.itemId));
  if(slots.length&&(parts.size!==1||!Number.isSafeInteger(slots[0].itemId)||Number(slots[0].itemId)<1||
    component!==null&&component!==slots[0].itemId))return null;
  if([...stored].some(([slot,id])=>ids.get(slot)?.type!=='item_slot'||ids.get(slot)?.itemId!==id))return null;
  const quantity=slots.length?slots.filter(slot=>!stored.has(slot.id)).length:amount;
  const itemId=quantity>0?(slots[0]?.itemId??component):null;
  return {itemId,quantity,machinery:{...config,circuitGrid:grid,installed:Object.fromEntries(stored) as Record<string,number>}};
}

function isObject(value:unknown):value is Record<string,unknown>{
  return !!value&&typeof value==='object'&&!Array.isArray(value);
}

export function evaluateMachine(config:MachineryConfig,values:unknown,overrides:unknown,itemId:number|null,quantity:number){
  if(!isObject(values))fail(400,'INVALID_MACHINE_CONTROLS','Controlli del macchinario mancanti.');
  const controls=overrides??{};
  if(!isObject(controls)||!config.circuitGrid&&Object.keys(controls).length)
    fail(400,'INVALID_CIRCUIT_CONTROLS','Griglia non disponibile.');
  const elements=new Map(config.elements.map(element=>[element.id,element]));
  if(Object.keys(values).some(id=>!elements.has(id)))fail(400,'UNKNOWN_MACHINE_CONTROL');
  const circuit=config.circuitGrid?checkCircuit(config.circuitGrid,controls):null;
  const first=config.elements.find(element=>element.type==='knob')?.id;
  const operational:Record<string,boolean>=Object.create(null);
  const slots:string[]=[];
  const within=(value:unknown)=>typeof value==='number'&&
    value>=config.requiredStabilityMin&&value<=config.requiredStabilityMax;
  for(const element of config.elements){
    const value=values[element.id];
    const type:MachineryElement['type']=element.type;
    if(type==='knob'){
      if(value!=null&&(typeof value!=='number'||!Number.isInteger(value)||value<0||value>100))
        fail(400,'INVALID_MACHINE_KNOB');
    }else if(type==='lever'||type==='button'||type==='item_slot'){
      if(value!=null&&typeof value!=='boolean')fail(400,'INVALID_MACHINE_CONTROL');
    }else if(value!=null)fail(400,'READ_ONLY_MACHINE_CONTROL');
    const dial=element.linkedKnobId??first;
    const installed=config.installed?.[element.id];
    switch(type){
      case 'knob':operational[element.id]=within(value??35);break;
      case 'gauge':
      case 'stability_meter':operational[element.id]=!!dial&&within(values[dial]??35);break;
      case 'circuit_grid':operational[element.id]=!!circuit?.success;break;
      case 'lever':
      case 'button':operational[element.id]=value===true;break;
      case 'item_slot':
        operational[element.id]=installed!==undefined?installed===element.itemId:value===true&&itemId===element.itemId;
        if(installed===undefined&&value===true){
          if(!operational[element.id])fail(409,'INCOMPATIBLE_MACHINE_COMPONENT');
          slots.push(element.id);
        }
        break;
      default:operational[element.id]=true;
    }
  }
  if(slots.length!==quantity)fail(409,'MACHINE_COMPONENT_COUNT','Le unità innestate devono coincidere con la riserva reale.');
  for(const type of ['lever','button']){
    for(const element of elements.values()){
      if(element.type===type&&operational[element.id])
        operational[element.id]=element.requiresElementIds.every(id=>operational[id]);
    }
  }
  const start=config.elements.some(element=>element.type==='button'&&operational[element.id]);
  const ready=config.elements.every(element=>
    !(element.requiredForStart||['knob','stability_meter','circuit_grid','item_slot'].includes(element.type))||operational[element.id]);
  return {outcome:start&&ready?'success':'failure',operational,circuit,slots};
}
