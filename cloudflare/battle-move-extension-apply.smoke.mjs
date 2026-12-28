import assert from 'node:assert/strict';
import {
  matchesExtensionProfileTarget,
  planExtensionApply,
  resolveExtensionCard,
} from './battle-move-extension-apply.ts';

const baseState = {
  moveTypeChanges: {},
  moveSoundLocks: {},
  combatEffects: {},
  effects: {},
};
const src = {key: 'a1', name: 'Gengar', team: 'A', pokemonId: 1};
const dst = {key: 'b1', name: 'Blissey', team: 'B', pokemonId: 2};

// 1. clearAilments + moveSelfDamage
const res1 = planExtensionApply({
  state: baseState,
  rules: {
    slug: 'refresh-boom',
    mechanicsProfile: {
      version: 1,
      mechanics: [
        {kind: 'clearAilments'},
        {kind: 'moveSelfDamage', amount: 2},
      ],
    },
  },
  source: src,
  target: dst,
  sourceCard: {hpCurrent: 8, statusCondition: 'Paralisi, Confusione'},
  targetCard: {hpCurrent: 10},
});
assert.equal(res1.sourceCure.removed, 1);
assert.equal(res1.sourceCure.afterStatus, 'Confusione');
assert.equal(res1.sourceSelfDamage, 2);

// 2. sceneMoveBoost (soundLock, highCritical, closePhysicalDice)
const resBoost = planExtensionApply({
  state: baseState,
  rules: {
    slug: 'throat-chop',
    mechanicsProfile: {
      version: 1,
      mechanics: [
        {kind: 'sceneMoveBoost', effect: 'soundLock'},
        {kind: 'sceneMoveBoost', effect: 'highCritical'},
      ],
    },
  },
  source: src,
  target: dst,
  sourceCard: {hpCurrent: 8},
  targetCard: {hpCurrent: 6},
});
assert.equal(resBoost.nextMoveSoundLocks[2], true);
assert.equal(resBoost.nextCombatEffects.b1.highCriticalScene, true);

// soundLock ignored if target fainted
const resFaint = planExtensionApply({
  state: baseState,
  rules: {mechanicsProfile: {version: 1, mechanics: [{kind: 'sceneMoveBoost', effect: 'soundLock'}]}},
  source: src,
  target: dst,
  targetCard: {hpCurrent: 0},
});
assert.equal(resFaint.nextMoveSoundLocks[2], undefined);

// 3. cureTargetOnHit
const resWake = planExtensionApply({
  state: baseState,
  rules: {mechanicsProfile: {version: 1, mechanics: [{kind: 'cureTargetOnHit', condition: 'sleep'}]}},
  source: src,
  target: dst,
  targetCard: {hpCurrent: 6, statusCondition: 'Sonno, Paralisi'},
});
assert.equal(resWake.targetRemovedCondition.afterStatus, 'Paralisi');

// 4. sceneType replace & add (no duplicate type added)
const resTypeAdd = planExtensionApply({
  state: baseState,
  rules: {mechanicsProfile: {version: 1, mechanics: [{kind: 'sceneType', mode: 'add', type: 'ghost'}]}},
  source: src,
  target: dst,
  targetCard: {hpCurrent: 6, types: 'normal'},
});
assert.equal(resTypeAdd.nextMoveTypeChanges[2].add, 'ghost');

const overlaid = resolveExtensionCard({moveTypeChanges: resTypeAdd.nextMoveTypeChanges}, {dbId: 2, types: 'normal'});
assert.equal(overlaid.types, 'normal/ghost');

const resTypeDup = planExtensionApply({
  state: baseState,
  rules: {mechanicsProfile: {version: 1, mechanics: [{kind: 'sceneType', mode: 'add', type: 'ghost'}]}},
  source: src,
  target: dst,
  targetCard: {hpCurrent: 6, types: 'ghost'},
});
assert.equal(resTypeDup.nextMoveTypeChanges[2], undefined);

// 5. sceneBlock
const resBlock = planExtensionApply({
  state: baseState,
  rules: {
    slug: 'jaw-lock',
    name_it: 'Blocco',
    mechanicsProfile: {version: 1, mechanics: [{kind: 'sceneBlock', recipients: ['user', 'resolved_target']}]},
  },
  source: src,
  target: dst,
  sourceCard: {hpCurrent: 6},
  targetCard: {hpCurrent: 6},
});
assert.ok(resBlock.nextEffects['scene-block:jaw-lock:a1']);
assert.ok(resBlock.nextEffects['scene-block:jaw-lock:b1']);

// 6. matchesExtensionProfileTarget
assert.equal(
  matchesExtensionProfileTarget({mechanicsProfile: {version: 1, mechanics: [{kind: 'recipientTypes', types: ['grass']}]}}, {types: 'grass/poison'}),
  true
);

console.log('battle-move-extension-apply smoke OK');
