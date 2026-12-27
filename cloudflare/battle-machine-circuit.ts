// Pure TypeScript port of the circuit & panel evaluation engine in public/api/entity_machinery.php.
// Zero DB/PDO/network/filesystem/RNG access and zero input mutation.

export type MachineCell={
  row:number;
  col:number;
  type:string;
  shape?:string|null;
  rotation:number;
  locked?:boolean;
  switchClosed?:boolean;
  energyAmount?:number;
  energyType?:string;
  convertToType?:string;
  requiredType?:string;
  requiredAmount?:number;
};

export type MachineGrid={
  cells:readonly MachineCell[];
};

export type MachineCellOverride={
  rotation?:0|90|180|270;
  switchClosed?:boolean;
};

export type MachineCircuitResult=
  |{ok:false;code:400;reason:string}
  |{ok:true;total:number;satisfied:number;success:boolean};

export type MachineElement={
  id:string;
  type:string;
  linkedKnobId?:string|null;
  itemId?:number|null;
  requiredForStart?:boolean;
  requiresElementIds?:readonly string[];
};

export type MachineConfig={
  elements:readonly MachineElement[];
  requiredStabilityMin:number;
  requiredStabilityMax:number;
  circuitGrid:MachineGrid|null;
};

export type MachineEvaluateResult=
  |{ok:false;code:400|409;reason:string}
  |{
    ok:true;
    outcome:'success'|'failure';
    operational:Record<string,boolean>;
    circuit:{total:number;satisfied:number;success:boolean}|null;
    slots:string[];
  };

const DELTAS:readonly [number,number][]=[[-1,0],[0,1],[1,0],[0,-1]];

export function machineCellPorts(cell:Pick<MachineCell,'type'|'shape'|'rotation'|'switchClosed'>):number[]{
  const t=cell.type;
  if(
    t==='empty'||t==='damaged'||t==='slot'||t==='elemental_cell'||
    (t==='switch'&&cell.switchClosed===false)
  ){
    return [];
  }
  if(t==='source'||t==='destination') return [0,1,2,3];
  const shape=cell.shape??null;
  let base:number[];
  if(t==='switch') base=[0,2];
  else if(t==='diverter'||shape==='corner') base=[0,1];
  else if(shape==='tee') base=[0,1,2];
  else if(shape==='cross'||(shape===null&&['accumulator','battery','converter','resistor'].includes(t))){
    base=[0,1,2,3];
  }else{
    base=[0,2];
  }
  const rot=Math.trunc(cell.rotation/90);
  return base.map((p)=>((p+rot)%4+4)%4);
}

export function evaluateMachineCircuit(
  grid:MachineGrid,
  overrides:Readonly<Record<string,MachineCellOverride>>={}
):MachineCircuitResult{
  const cells:Record<string,MachineCell>={};
  const states:Record<string,{power:number;type:string;ports:number[];energized:boolean}>={};
  const queue:Array<{key:string;power:number;type:string;used:string[]}>=[];
  const bestFlows=new Map<string,number>();

  const enqueue=(key:string,power:number,type:string,used:string[]):void=>{
    const flowKey=`${key}|${type}|${used.join(';')}`;
    const prev=bestFlows.get(flowKey)??-1;
    if(prev>=power) return;
    bestFlows.set(flowKey,power);
    queue.push({key,power,type,used});
  };

  for(const rawCell of grid.cells){
    const key=`${rawCell.row},${rawCell.col}`;
    const ov=overrides[key];
    if(Object.hasOwn(overrides,key)){
      if(!ov||typeof ov!=='object'||Array.isArray(ov)||rawCell.locked&&Object.keys(ov).length) return {ok:false,code:400,reason:'Controllo circuito non valido.'};
      for(const k of Object.keys(ov)){
        if(k!=='rotation'&&k!=='switchClosed') return {ok:false,code:400,reason:'Controllo circuito non valido.'};
      }
      if(ov.rotation!==undefined&&![0,90,180,270].includes(ov.rotation)){
        return {ok:false,code:400,reason:'Controllo circuito non valido.'};
      }
      if(ov.switchClosed!==undefined&&(rawCell.type!=='switch'||typeof ov.switchClosed!=='boolean')){
        return {ok:false,code:400,reason:'Controllo circuito non valido.'};
      }
    }
    const cell:MachineCell={...rawCell,...(ov??{})};
    cells[key]=cell;
    const isSource=cell.type==='source';
    const power=isSource?(cell.energyAmount??100):0;
    const type=cell.energyType??'standard';
    states[key]={power,type,ports:machineCellPorts(cell),energized:isSource};
    if(isSource) enqueue(key,power,type,[]);
  }

  for(const key of Object.keys(overrides)){
    if(!Object.prototype.hasOwnProperty.call(cells,key)){
      return {ok:false,code:400,reason:'Cella non disponibile.'};
    }
  }

  let idx=0;
  for(;idx<queue.length&&idx<2000;idx++){
    const item=queue[idx];
    const cell=cells[item.key];
    if(cell.type==='destination') continue;
    let power=item.power;
    let type=item.type;
    let used=item.used;
    if(cell.type==='converter'){
      type=cell.convertToType??type;
    }else if(cell.type==='resistor'){
      power=Math.max(10,power-20);
    }else if((cell.type==='battery'||cell.type==='accumulator')&&!used.includes(item.key)){
      power=Math.min(200,power+25);
      used=[...used,item.key].sort();
    }
    for(const port of states[item.key].ports){
      const [dr,dc]=DELTAS[port];
      const nextKey=`${cell.row+dr},${cell.col+dc}`;
      const nextCell=cells[nextKey];
      if(!nextCell||['source','slot','elemental_cell'].includes(nextCell.type)) continue;
      const opposite=(port+2)%4;
      if(!states[nextKey].ports.includes(opposite)) continue;
      const req=nextCell.type==='destination'?(nextCell.requiredType??null):null;
      const specific=req!==null&&req!=='standard';
      const incomingMatches=!specific||type===req;
      const storedMatches=!specific||states[nextKey].type===req;
      if(
        !states[nextKey].energized||
        (incomingMatches&&!storedMatches)||
        (incomingMatches===storedMatches&&states[nextKey].power<power)
      ){
        states[nextKey].power=power;
        states[nextKey].type=type;
        states[nextKey].energized=true;
      }
      if(nextCell.type!=='destination') enqueue(nextKey,power,type,used);
    }
  }

  let total=0;
  let satisfied=0;
  for(const [key,cell] of Object.entries(cells)){
    if(cell.type!=='destination') continue;
    total++;
    const req=cell.requiredType??'standard';
    if(
      states[key].energized&&
      states[key].power>=(cell.requiredAmount??40)&&
      (req==='standard'||states[key].type===req)
    ){
      satisfied++;
    }
  }
  return {ok:true,total,satisfied,success:idx>=queue.length&&total>0&&total===satisfied};
}

export function evaluateMachineState(opts:{
  config:MachineConfig;
  values:Readonly<Record<string,unknown>>;
  overrides?:Readonly<Record<string,MachineCellOverride>>;
  itemId:number|null;
  quantity:number;
  installed?:Readonly<Record<string,number>>;
}):MachineEvaluateResult{
  const {config,values,overrides={},itemId,quantity,installed={}}=opts;
  const byId=new Map<string,MachineElement>();
  let firstKnobId:string|null=null;
  for(const el of config.elements){
    byId.set(el.id,el);
    if(firstKnobId===null&&el.type==='knob') firstKnobId=el.id;
  }
  for(const key of Object.keys(values)){
    if(!byId.has(key)) return {ok:false,code:400,reason:'Controllo non disponibile.'};
  }
  if(config.circuitGrid===null&&Object.keys(overrides).length>0){
    return {ok:false,code:400,reason:'Griglia non disponibile.'};
  }
  let circuit:{total:number;satisfied:number;success:boolean}|null=null;
  if(config.circuitGrid!==null){
    const res=evaluateMachineCircuit(config.circuitGrid,overrides);
    if(!res.ok) return res;
    circuit={total:res.total,satisfied:res.satisfied,success:res.success};
  }

  const operational:Record<string,boolean>={};
  let used=0;
  const slots:string[]=[];
  for(const el of config.elements){
    const val=Object.prototype.hasOwnProperty.call(values,el.id)?values[el.id]:null;
    if(['lever','button','item_slot'].includes(el.type)){
      if(val!==null&&typeof val!=='boolean') return {ok:false,code:400,reason:'Controllo non valido.'};
    }else if(el.type==='knob'){
      if(val!==null&&(typeof val!=='number'||!Number.isInteger(val)||val<0||val>100)){
        return {ok:false,code:400,reason:'Manopola non valida.'};
      }
    }else if(val!==null){
      return {ok:false,code:400,reason:'Controllo di sola lettura.'};
    }

    let ok=true;
    switch(el.type){
      case 'knob':{
        const num=val===null?35:(val as number);
        ok=num>=config.requiredStabilityMin&&num<=config.requiredStabilityMax;
        break;
      }
      case 'gauge':
      case 'stability_meter':{
        const linked=el.linkedKnobId??firstKnobId;
        if(linked===null) ok=false;
        else{
          const linkedVal=values[linked];
          const num=linkedVal===null||linkedVal===undefined?35:Number(linkedVal);
          ok=num>=config.requiredStabilityMin&&num<=config.requiredStabilityMax;
        }
        break;
      }
      case 'item_slot':
        ok=Object.prototype.hasOwnProperty.call(installed,el.id)
          ?installed[el.id]===el.itemId
          :val===true&&itemId===el.itemId;
        break;
      case 'circuit_grid':
        ok=circuit?.success??false;
        break;
      case 'lever':
      case 'button':
        ok=val===true;
        break;
      default:
        ok=true;
    }
    operational[el.id]=ok;
    if(el.type==='item_slot'&&!Object.prototype.hasOwnProperty.call(installed,el.id)&&val===true){
      if(!ok) return {ok:false,code:409,reason:'Componente incompatibile.'};
      used++;
      slots.push(el.id);
    }
  }
  if(used!==quantity){
    return {ok:false,code:409,reason:'Le unità innestate devono coincidere con la riserva reale.'};
  }
  for(const el of config.elements){
    if(el.type==='lever'&&operational[el.id]){
      if((el.requiresElementIds??[]).some((req)=>!operational[req])) operational[el.id]=false;
    }
  }
  for(const el of config.elements){
    if(el.type==='button'&&operational[el.id]){
      if((el.requiresElementIds??[]).some((req)=>!operational[req])) operational[el.id]=false;
    }
  }
  let success=true;
  let start=false;
  for(const el of config.elements){
    if(el.type==='button'&&operational[el.id]) start=true;
    if(
      (el.requiredForStart||['knob','stability_meter','circuit_grid','item_slot'].includes(el.type))&&
      !operational[el.id]
    ){
      success=false;
    }
  }
  return {ok:true,outcome:success&&start?'success':'failure',operational,circuit,slots};
}
