import assert from 'node:assert/strict';
import {
  machineCellPorts,
  evaluateMachineCircuit,
  evaluateMachineState,
} from './battle-machine-circuit.ts';

assert.deepEqual(machineCellPorts({type:'pipe',shape:'straight',rotation:0}),[0,2]);
assert.deepEqual(machineCellPorts({type:'pipe',shape:'straight',rotation:90}),[1,3]);
assert.deepEqual(machineCellPorts({type:'switch',rotation:0,switchClosed:false}),[]);

const grid={
  cells:[
    {row:0,col:0,type:'source',rotation:0,energyAmount:50,energyType:'standard'},
    {row:0,col:1,type:'battery',rotation:0},
    {row:0,col:2,type:'converter',rotation:0,convertToType:'electric'},
    {row:0,col:3,type:'destination',rotation:0,requiredType:'electric',requiredAmount:70},
  ],
};
const res=evaluateMachineCircuit(grid);
assert.deepEqual(res,{ok:true,total:1,satisfied:1,success:true});

// Locked cell override rejected
const lockedGrid={cells:[{row:0,col:0,type:'pipe',rotation:0,locked:true}]};
assert.equal(evaluateMachineCircuit(lockedGrid,{'0,0':{rotation:90}}).code,400);

assert.equal(evaluateMachineCircuit(lockedGrid,{'0,0':{}}).ok,true);
assert.equal(evaluateMachineCircuit(grid,{'0,0':null}).ok,false);
assert.deepEqual(machineCellPorts({type:'switch',shape:'corner',rotation:90}),[1,3]);

// Full panel evaluation
const panel=evaluateMachineState({
  config:{
    requiredStabilityMin:40,
    requiredStabilityMax:60,
    circuitGrid:grid,
    elements:[
      {id:'k1',type:'knob'},
      {id:'m1',type:'stability_meter',linkedKnobId:'k1'},
      {id:'g1',type:'circuit_grid'},
      {id:'s1',type:'item_slot',itemId:7},
      {id:'b1',type:'button',requiresElementIds:['k1','g1','s1']},
    ],
  },
  values:{k1:50,s1:true,b1:true},
  itemId:7,
  quantity:1,
});
assert.equal(panel.ok,true);
assert.equal(panel.outcome,'success');
assert.deepEqual(panel.slots,['s1']);
