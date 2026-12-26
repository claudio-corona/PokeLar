import assert from 'node:assert/strict';
import {
  chainContext,
  chargeAccess,
  chargeActions,
  consumeRecharge,
  manualRangeAccess,
  rechargeDue,
  recordOngoingHit,
  recordRechargeHit,
  repeatModifier,
  targetAccess
} from './battle-move-timing.ts';

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

// 1. chainContext & repeatModifier.
const chainState = deepFreeze({
  round: 2,
  turnSequence: 4,
  combatEffects: {
    'p:1': { moveChains: { '2:4:101:p:2': { attempts: 1, hits: 1 } } }
  }
});
assert.deepEqual(
  chainContext(chainState, 'p:1', { id: 101 }, ['p:2']),
  { chainKey: '2:4:101:p:2', repeatAttempt: 2, priorSuccessfulHits: 1 }
);
assert.deepEqual(
  chainContext(chainState, 'p:1', { id: 101, randomEnemyTarget: true }, ['p:2']),
  { chainKey: '2:4:101:', repeatAttempt: 1, priorSuccessfulHits: 0 }
);

const repeatRules = deepFreeze({
  mechanicsProfile: {
    mechanics: [
      {
        kind: 'repeatModifiers',
        hits: [
          { attempt: 2, damageDice: 2, accuracyPenalty: 1 },
          { attempt: 2, priorSuccessfulHits: 1, damageDice: 1 }
        ]
      }
    ]
  }
});
assert.deepEqual(repeatModifier(repeatRules, { repeatAttempt: 2, priorSuccessfulHits: 1 }), { damageDice: 3, accuracyPenalty: 1 });
assert.deepEqual(repeatModifier(repeatRules, { repeatAttempt: 2, priorSuccessfulHits: 0 }), { damageDice: 2, accuracyPenalty: 1 });
assert.deepEqual(repeatModifier(repeatRules, { repeatAttempt: 1, priorSuccessfulHits: 0 }), { damageDice: 0, accuracyPenalty: 0 });

// 2. chargeActions with weather overrides.
const solarRules = deepFreeze({
  mechanicsProfile: {
    mechanics: [{ kind: 'charge', chargeActions: 2, weatherOverrides: { sun: 0, rain: 3 } }]
  }
});
assert.equal(chargeActions(solarRules, 'sole-cocente'), 0);
assert.equal(chargeActions(solarRules, 'pioggia'), 3);
assert.equal(chargeActions(solarRules, null), 2);
assert.equal(chargeActions({}, 'sole-cocente'), 0);

// 3. manualRangeAccess, chargeAccess (incl. sky-drop & chargeRelease), targetAccess.
assert.equal(manualRangeAccess({ key: 'p:1', outOfRange: ['p:2'] }, { key: 'p:1', manualOutOfRange: true }).status, 'ok');
assert.equal(manualRangeAccess({ key: 'p:1', outOfRange: ['p:2'] }, { key: 'p:2' }).status, 'blocked');
assert.equal(manualRangeAccess({ key: 'p:1' }, { key: 'p:2', manualOutOfRange: true }).status, 'blocked');
assert.equal(manualRangeAccess({ key: 'p:1' }, { key: 'p:2', manualOutOfRange: true }, 'p:2').status, 'ok');

const skyDropState = deepFreeze({
  combatEffects: {
    'p:3': {
      charge: {
        slug: 'sky-drop',
        moveId: 507,
        targets: ['p:2'],
        rule: { outOfRange: { allowedMoves: ['thunder', 'gust'], vulnerable: true } }
      }
    }
  },
  pending: {}
});
assert.equal(chargeAccess(skyDropState, { key: 'p:2' }, { slug: 'tackle' }).status, 'blocked');
assert.deepEqual(chargeAccess(skyDropState, { key: 'p:2' }, { slug: 'thunder' }), { status: 'ok', vulnerable: true });
assert.deepEqual(chargeAccess(skyDropState, { key: 'p:2' }, { slug: 'sonic-boom' }), { status: 'ok', vulnerable: false });
assert.deepEqual(
  chargeAccess(
    { ...skyDropState, pending: { a1: { key: 'p:3', kind: 'move', chargeRelease: true, move: { id: 507 } } } },
    { key: 'p:2' },
    { slug: 'tackle' }
  ),
  { status: 'ok', vulnerable: false }
);
assert.equal(targetAccess(skyDropState, { key: 'p:1', outOfRange: ['p:2'] }, { key: 'p:2' }, { slug: 'thunder' }).status, 'blocked');

// 4. Recharge debts (non-mutating).
const debtState = deepFreeze({
  round: 2,
  rechargeDebts: { '10': { '1': 1, '2': 1, '3': 2 } },
  combatEffects: {}
});
assert.equal(rechargeDue(debtState.rechargeDebts, 10, 2), 2);
const consumed = consumeRecharge(debtState.rechargeDebts, 10, 2);
assert.equal(consumed.status, 'ok');
assert.equal(consumed.remaining, 1);
assert.equal(consumed.rechargeDebts['10']['1'], undefined);
assert.equal(debtState.rechargeDebts['10']['1'], 1); // Input untouched.
assert.equal(consumeRecharge(debtState.rechargeDebts, 99, 2).status, 'none');

const hitRules = deepFreeze({
  name_it: 'Fragortempo',
  mechanicsProfile: {
    mechanics: [{ kind: 'recharge' }, { kind: 'actionWillCost', amount: 1, durationRounds: 2 }]
  }
});
const rec = recordRechargeHit(debtState, {}, hitRules, { pokemonId: 10 }, { key: 'p:2' });
assert.equal(rec.rechargeRecorded, true);
assert.equal(rec.rechargeDebts['10']['3'], 3);
assert.deepEqual(rec.actionWillCost, { amount: 1, untilRound: 3, origin: 'Fragortempo' });
const recAgain = recordRechargeHit(debtState, { rechargeRecorded: true }, hitRules, { pokemonId: 10 }, { key: 'p:2' });
assert.equal(recAgain.rechargeDebts['10']['3'], 2); // Not double-recorded.

// 5. Ongoing damage (preserves first source while adding independent block).
const ongoingRules = deepFreeze({
  slug: 'fire-spin',
  name_it: 'Turbofuoco',
  mechanicsProfile: {
    mechanics: [{ kind: 'ongoingDamage', dice: 2, durationRounds: 3, damageType: 'fire', block: { recipients: ['target'], durationRounds: 2 } }]
  }
});
const ogState = deepFreeze({
  round: 2,
  combatEffects: { 'p:2': { ongoingDamage: { sourceKey: 'p:9', move: 'bind', dice: 1, remaining: 2, damageType: 'normal', extraFlatDamage: null } } },
  effects: {}
});
const ogRes = recordOngoingHit(ogState, ongoingRules, { key: 'p:1', team: 'blu' }, { key: 'p:2', team: 'rosso' });
assert.equal(ogRes.ongoingDamage.sourceKey, 'p:9'); // First source preserved.
assert.equal(ogRes.addedBlocks.length, 1);
assert.equal(ogRes.addedBlocks[0].key, 'ongoing-block:p:2:p:1:fire-spin');
assert.equal(ogRes.addedBlocks[0].untilRound, 3);
assert.equal(Object.keys(ogState.effects).length, 0); // Input untouched.
