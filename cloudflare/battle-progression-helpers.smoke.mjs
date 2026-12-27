import assert from 'node:assert/strict';
import {
  POKELAR_RANKS,TRAINER_AGE_BONUSES,
  progressionRankIndex,
  parseRelationshipValue,
  disobedienceLevelForRanks,
  promotionPreview,
  alphaHpBonus,
  calculateDerivedStats,
} from './battle-progression-helpers.ts';

assert.equal(POKELAR_RANKS.length,8);
assert.equal(progressionRankIndex('Principiante'),0);
assert.equal(progressionRankIndex('Esordiente'),1);
assert.deepEqual(TRAINER_AGE_BONUSES.Senior,{attributes:3,social:6});
assert.equal(progressionRankIndex('Master'),6);
assert.equal(progressionRankIndex('Asso'),5);
assert.equal(progressionRankIndex('Unknown'),null);

assert.equal(parseRelationshipValue('3'),3);
assert.equal(parseRelationshipValue(6),null);

assert.equal(disobedienceLevelForRanks('Standard','Standard'),'none');
assert.equal(disobedienceLevelForRanks('Advanced','Standard'),'low');
assert.equal(disobedienceLevelForRanks('Expert','Standard'),'high');

const preview=promotionPreview(0);
assert.equal(preview?.current,'Starter');
assert.equal(preview?.next.name,'Rookie');
assert.deepEqual(preview?.gains,{attributes:2,social:2,skills:5});
assert.equal(promotionPreview(7),null);

assert.equal(alphaHpBonus({alpha:true}),2);
assert.equal(alphaHpBonus({alpha:false}),0);

const derived=calculateDerivedStats({
  attributes:{str:4,dex:3,vit:3,spe:2,ins:4},
  skills:{evasion:2,clash:1,alert:1},
  rank:'Master',
  baseHp:5,
  mode:'classic',
});
assert.equal(derived.defense,6);
assert.equal(derived.specialDefense,7);
assert.equal(derived.evasion,7);
assert.equal(derived.maxHp,11);
assert.equal(derived.targetLimit,8);
