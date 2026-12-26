import assert from 'node:assert/strict';
import {
  logTypeTrace,
  logTypeSnapshot,
  logSimpleBase,
  logBaseSnapshot,
  logScaledDetail,
} from './battle-log-details.ts';

// Dual type weakness trace
const waterVsFireRock=logTypeTrace('Acqua','Fuoco / Roccia',{},false,2);
assert.equal(waterVsFireRock.attackLabel,'Acqua');
assert.equal(waterVsFireRock.chartResult,2);
assert.deepEqual(waterVsFireRock.contributions,[
  {label:'Fuoco',modifier:1},
  {label:'Roccia',modifier:1},
]);
assert.equal(waterVsFireRock.note,'Contributi della tabella difensiva prima di eventuali eccezioni.');

// Ignored immunity trace
const groundIgnored=logTypeTrace('Terra','Volante',{},true,0);
assert.equal(groundIgnored.note,'Contributi della tabella effettiva; immunità di tipo ignorata.');

// Custom override
const customOverride=logTypeTrace('Fuoco','Erba',{fire:'immune'},false,null);
assert.equal(customOverride.contributions,undefined);
assert.equal(customOverride.note,'Modificatore personalizzato del profilo difensivo.');

// Non-decomposable mismatch
const mismatch=logTypeTrace('Acqua','Fuoco',{},false,0);
assert.equal(mismatch.note,'Calcolo della tabella non scomponibile.');

// Snapshots
const masterSnap=logTypeSnapshot(waterVsFireRock,1,true,null,false);
assert.equal(masterSnap.contributions,undefined);
assert.match(masterSnap.note,/Master/);

const specialSnap=logTypeSnapshot(waterVsFireRock,2,false,null,true);
assert.match(specialSnap.note,/doppio tipo offensivo/);

const noChartSnap=logTypeSnapshot({},0,false,null,false);
assert.match(noChartSnap.note,/senza tabella/);

// Simple base decomposition
const base=logSimpleBase('Forza + Potenza',{stats:{str:4}},3,7);
assert.deepEqual(base,[
  {label:'Forza',value:4},
  {label:'Potenza effettiva',value:3},
]);
assert.deepEqual(logSimpleBase('Forza + 3',{stats:{str:4}},99,7),[
  {label:'Forza',value:4},
  {label:'Potenza effettiva',value:3},
]);
assert.deepEqual(logSimpleBase('Forza + 3',{stats:{str:4}},99,8),[]);
assert.deepEqual(logSimpleBase('Forza + Destrezza + 2',{stats:{str:4,dex:2}},2,8),[]);

// Base snapshot
assert.deepEqual(logBaseSnapshot(base,7,7,false,true),{
  baseBreakdown:base,
  baseNote:'Riserva indicata coincidente con la formula calcolata.',
});
assert.match(logBaseSnapshot(base,7,5,false,false).baseNote,/non scomponibile/);
assert.match(logBaseSnapshot(base,7,7,true,false).baseNote,/speciale o progressiva/);
assert.deepEqual(logScaledDetail('targetWeight50kg',3),{label:'Peso del bersaglio',value:3});
assert.equal(logScaledDetail('userMissingHp',3),null);
assert.equal(logScaledDetail('targetWeight50kg',0),null);
