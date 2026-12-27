import {evaluateMachineCircuit,type MachineCellOverride} from './battle-machine-circuit.ts';
import type {CircuitGridConfig} from '../src/components/entities/circuitTypes.ts';
import {fail} from './auth.ts';

const cellTypes=['empty','source','destination','elemental_cell','conductor','battery','resistor','switch','diverter',
  'converter','accumulator','damaged','slot'];
const energies=['standard','psico','fuoco','elettro'];
const rotations=[0,90,180,270];
const safeCellKeys=['row','col','type','rotation','shape','energyType','energyAmount','requiredAmount','requiredType',
  'convertToType','switchClosed','locked'];

export function circuitGrid(input:unknown):CircuitGridConfig|null{
  if(!input||typeof input!=='object'||Array.isArray(input))return null;
  const {rows,cols,cells}=input as CircuitGridConfig;
  if(Object.keys(input).some(key=>!['rows','cols','cells'].includes(key))||!Number.isInteger(rows)||!Number.isInteger(cols)||
    rows<1||rows>10||cols<1||cols>10||!Array.isArray(cells)||cells.length>rows*cols)return null;
  const occupied=new Set<string>();
  for(const cell of cells){
    if(!cell||typeof cell!=='object'||Array.isArray(cell)||Object.keys(cell).some(key=>!safeCellKeys.includes(key))||
      !Number.isInteger(cell.row)||!Number.isInteger(cell.col)||cell.row<0||cell.row>=rows||cell.col<0||cell.col>=cols||
      !rotations.includes(cell.rotation)||!cellTypes.includes(cell.type)||
      cell.shape!==undefined&&!['straight','corner','tee','cross'].includes(cell.shape)||
      [cell.energyType,cell.requiredType,cell.convertToType].some(value=>value!==undefined&&!energies.includes(value))||
      [cell.energyAmount,cell.requiredAmount].some(value=>value!==undefined&&(!Number.isInteger(value)||value<1||value>200))||
      [cell.switchClosed,cell.locked].some(value=>value!==undefined&&typeof value!=='boolean'))return null;
    const key=`${cell.row},${cell.col}`;
    if(occupied.has(key))return null;
    occupied.add(key);
  }
  if(!cells.some(cell=>cell.type==='source')||!cells.some(cell=>cell.type==='destination'))return null;
  return {rows,cols,cells};
}

export const standardCircuit:CircuitGridConfig={rows:4,cols:4,cells:[
  {row:0,col:0,type:'source',rotation:0,energyType:'elettro',energyAmount:100,locked:true},
  {row:0,col:1,type:'conductor',rotation:0,shape:'straight'},{row:0,col:2,type:'conductor',rotation:0,shape:'corner'},
  {row:0,col:3,type:'damaged',rotation:0,locked:true},
  {row:1,col:0,type:'conductor',rotation:0,shape:'corner'},{row:1,col:1,type:'resistor',rotation:0,shape:'straight'},
  {row:1,col:2,type:'conductor',rotation:90,shape:'tee'},{row:1,col:3,type:'conductor',rotation:0,shape:'corner'},
  {row:2,col:0,type:'empty',rotation:0},{row:2,col:1,type:'conductor',rotation:90,shape:'straight'},
  {row:2,col:2,type:'battery',rotation:90,shape:'straight'},{row:2,col:3,type:'conductor',rotation:90,shape:'straight'},
  {row:3,col:0,type:'empty',rotation:0},{row:3,col:1,type:'conductor',rotation:0,shape:'corner'},
  {row:3,col:2,type:'conductor',rotation:180,shape:'tee'},
  {row:3,col:3,type:'destination',rotation:0,requiredType:'elettro',requiredAmount:80,locked:true}
]};

export function checkCircuit(grid:CircuitGridConfig,input:unknown){
  if(!input||typeof input!=='object'||Array.isArray(input))fail(400,'INVALID_CIRCUIT_CONTROLS');
  const result=evaluateMachineCircuit(grid,input as Record<string,MachineCellOverride>);
  if(!result.ok)fail(400,'INVALID_CIRCUIT_CONTROLS');
  return {total:result.total,satisfied:result.satisfied,success:result.success};
}
