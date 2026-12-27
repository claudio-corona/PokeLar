import assert from 'node:assert/strict';
import {
  isDanceMove,
  buildDanceOptions,
  sanitizeDanceMoveCopy,
  clearManeuverCoverForTurn,
  grantHelpAnotherDice,
} from './battle-dance-and-maneuvers.ts';

assert.equal(isDanceMove('Swords Dance'),true);
assert.equal(isDanceMove('Dragon Dance'),true);
assert.equal(isDanceMove('Thunderbolt'),false);

assert.deepEqual(
  buildDanceOptions({mode:'single',targets:['p2','p3'],participantNames:{p2:'Pikachu',p3:'Eevee'}}),
  {skip:'Rinuncia',p2:'Pikachu',p3:'Eevee'}
);
assert.deepEqual(
  buildDanceOptions({mode:'area',targets:['p2'],participantNames:{}}),
  {skip:'Rinuncia',all:'Bersagli a portata'}
);

const orig={name:'Danze',sheerForce:true,defeatist:true,power:3};
const cleaned=sanitizeDanceMoveCopy(orig);
assert.equal(cleaned.sheerForce,undefined);
assert.equal(cleaned.defeatist,undefined);
assert.equal(cleaned.power,3);
assert.equal(orig.sheerForce,true);

const cleared=clearManeuverCoverForTurn({p1:{maneuverCover:'p2',other:1},p3:{maneuverCover:'p4'}},'p2');
assert.equal(cleared.p1.maneuverCover,undefined);
assert.equal(cleared.p1.other,1);
assert.equal(cleared.p3.maneuverCover,'p4');

assert.deepEqual(grantHelpAnotherDice({existingHelp:{},helperKey:'a',faces:[1,4,5]}),
  {ok:true,granted:0,nextHelp:{a:0}});
const h1=grantHelpAnotherDice({existingHelp:{a:4},helperKey:'b',faces:[6,6,6,1]});
assert.equal(h1.ok,true);
assert.equal(h1.granted,2);
assert.deepEqual(h1.nextHelp,{a:4,b:2});

assert.equal(grantHelpAnotherDice({existingHelp:{a:1,b:1,c:1},helperKey:'d',faces:[6]}).ok,false);
