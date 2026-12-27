import assert from 'node:assert/strict';
import {
  heldIdentity,
  unprojectHeldStats,
  heldItemChoices,
} from './battle-held-event-helpers.ts';

assert.equal(heldIdentity({heldItemId:12,heldInventoryId:99,originalHolder:5,dbId:8}),'12:99:5');
assert.equal(heldIdentity({dbId:8}),'0:0:8');

const card={
  stats:{str:5,dex:4},
  socialStats:{cool:3},
  derived:{physicalClash:7,evasion:6,initiative:5,defense:4},
  _heldStatBonuses:{str:2,dex:1,cool:1,defense:1},
};
const unprojected=unprojectHeldStats(card);
assert.equal(unprojected.stats.str,3);
assert.equal(unprojected.stats.dex,3);
assert.equal(unprojected.socialStats.cool,2);
assert.equal(unprojected.derived.physicalClash,5);
assert.equal(unprojected.derived.evasion,5);
assert.equal(unprojected.derived.initiative,4);
assert.equal(unprojected.derived.defense,3);
assert.deepEqual(unprojected._heldStatBonuses,{});
// Ensure input was not mutated.
assert.equal(card.stats.str,5);
assert.equal(card.derived.physicalClash,7);

const choices=heldItemChoices({
  heldItemName:'Bendascelta',
  _heldChargeMoves:{'10':'Solarraggio'},
  _heldEffects:[
    {kind:'chosenMovePower',choiceCategory:'physical'},
    {kind:'chosenStat',excludeStats:['dex']},
  ],
  moves:[
    {id:1,name:'Azione',category:'Fisica',isLearned:true},
    {id:2,name:'Fogliamagica',category:'Speciale',isLearned:true},
    {id:3,name:'Scontro',category:'Fisica',isLearned:false},
  ],
  stats:{str:4,dex:3},
  derived:{defense:2},
});
assert.deepEqual(choices['held-charge'].options,{'10':'Solarraggio'});
assert.deepEqual(choices['held-move'].options,{'1':'Azione'});
assert.deepEqual(choices['held-stat'].options,{str:'Forza',defense:'Difesa'});
