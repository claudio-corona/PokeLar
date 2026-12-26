import assert from 'node:assert/strict';
import {
  computeCaptureSeal,
  isTeachAllowed,
  itemContractMatches,
  parseItemTriggerProfile,
  validateItemDefinition
} from './battle-item-triggers.ts';

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

// 1. itemContractMatches: exact keys, order-insensitive unique arrays, no duplicates/extras.
const tmTpl = deepFreeze({
  kind: 'teachMove',
  medium: 'tm',
  consumeOnLearn: false,
  requiresMasterMoveChoice: true,
  moveCategories: ['physical', 'special'],
  minPower: 1,
  maxPower: 3
});
assert.equal(itemContractMatches({ ...tmTpl, moveCategories: ['special', 'physical'] }, tmTpl), true);
assert.equal(itemContractMatches({ ...tmTpl, moveCategories: ['physical', 'physical'] }, tmTpl), false);
assert.equal(itemContractMatches({ ...tmTpl, moveCategories: ['physical'] }, tmTpl), false);
assert.equal(itemContractMatches({ ...tmTpl, extra: 1 }, tmTpl), false);
assert.equal(itemContractMatches({ kind: 'sealDice', amount: 3 }, { kind: 'sealDice', amount: 4 }), false);

// 2. parseItemTriggerProfile: absent, other_trigger, unsupported, duplicate, valid.
assert.deepEqual(parseItemTriggerProfile(null, 'capture'), { status: 'absent' });
assert.deepEqual(parseItemTriggerProfile('', 'capture'), { status: 'absent' });
assert.equal(parseItemTriggerProfile('{bad', 'capture').status, 'unsupported');
assert.deepEqual(
  parseItemTriggerProfile(JSON.stringify({ version: 1, trigger: 'held', effects: [{ kind: 'initiative', amount: 1 }] }), 'capture'),
  { status: 'other_trigger', trigger: 'held' }
);
assert.equal(parseItemTriggerProfile(JSON.stringify({
  version: 1,
  trigger: 'capture',
  effects: [
    { kind: 'sealDice', amount: 3 },
    { amount: 3, kind: 'sealDice' }
  ]
}), 'capture').status, 'unsupported');
assert.equal(parseItemTriggerProfile(JSON.stringify({
  version: 1,
  trigger: 'capture',
  effects: [{ kind: 'sealDice', amount: 99 }]
}), 'capture').status, 'unsupported');

const captureProfile = parseItemTriggerProfile(JSON.stringify({
  version: 1,
  trigger: 'capture',
  effects: [
    { kind: 'sealDice', amount: 4 },
    { kind: 'sealDiceIfContext', context: 'cave', amount: 4 },
    { kind: 'captureHappiness', amount: 1 }
  ]
}), 'capture');
assert.equal(captureProfile.status, 'ok');

// 3. validateItemDefinition across held, capture, teach.
assert.deepEqual(validateItemDefinition(null), { status: 'absent' });
assert.equal(validateItemDefinition({ trigger: 'unknown', version: 1, effects: [] }).status, 'unsupported');
assert.equal(validateItemDefinition({ version: 1, trigger: 'held', effects: [{ kind: 'initiative', amount: 2 }] }).status, 'ok');
assert.equal(validateItemDefinition({ version: 1, trigger: 'held', effects: [{ kind: 'initiative', amount: 0 }] }).status, 'unsupported');
assert.equal(validateItemDefinition({
  version: 1,
  trigger: 'teach',
  effects: [{ kind: 'teachMove', medium: 'tr', consumeOnLearn: true, requiresMasterMoveChoice: true, moveCategories: ['support'] }]
}).status, 'ok');

// 4. computeCaptureSeal: all effect kinds + decision_needed + immutability.
assert.deepEqual(
  computeCaptureSeal(deepFreeze(captureProfile.profile), deepFreeze({}), 1, deepFreeze({ cave: true })),
  { status: 'ok', pool: 8, guaranteed: false, happinessBonus: 1 }
);
assert.deepEqual(
  computeCaptureSeal(deepFreeze(captureProfile.profile), deepFreeze({}), 1, deepFreeze({ cave: false })),
  { status: 'ok', pool: 4, guaranteed: false, happinessBonus: 1 }
);

const dexBall = deepFreeze({ version: 1, trigger: 'capture', effects: [{ kind: 'sealDiceFromTargetStat', stat: 'dex', maxDice: 9 }] });
assert.equal(computeCaptureSeal(dexBall, deepFreeze({ stats: {} }), 1).status, 'decision_needed');
assert.deepEqual(computeCaptureSeal(dexBall, deepFreeze({ stats: { dex: 12 } }), 1), { status: 'ok', pool: 9, guaranteed: false, happinessBonus: 0 });
assert.deepEqual(computeCaptureSeal(dexBall, deepFreeze({ stats: { dex: 4 } }), 1), { status: 'ok', pool: 4, guaranteed: false, happinessBonus: 0 });

const heavyBall = deepFreeze({ version: 1, trigger: 'capture', effects: [{ kind: 'sealDiceByWeight', unit: 'kg', per: 25, amount: 1, maxBonus: 5 }] });
assert.equal(computeCaptureSeal(heavyBall, deepFreeze({}), 1, deepFreeze({})).status, 'decision_needed');
assert.equal(computeCaptureSeal(heavyBall, deepFreeze({ weightKg: -5 }), 1).status, 'decision_needed');
assert.deepEqual(computeCaptureSeal(heavyBall, deepFreeze({ weightKg: '74.9' }), 1), { status: 'ok', pool: 2, guaranteed: false, happinessBonus: 0 });
assert.deepEqual(computeCaptureSeal(heavyBall, deepFreeze({}), 1, deepFreeze({ weightKg: 200 })), { status: 'ok', pool: 5, guaranteed: false, happinessBonus: 0 });

const timerBall = deepFreeze({ version: 1, trigger: 'capture', effects: [{ kind: 'sealDiceByRound', firstRound: 9, step: -2 }] });
assert.deepEqual(computeCaptureSeal(timerBall, deepFreeze({}), 1), { status: 'ok', pool: 9, guaranteed: false, happinessBonus: 0 });
assert.deepEqual(computeCaptureSeal(timerBall, deepFreeze({}), 3), { status: 'ok', pool: 5, guaranteed: false, happinessBonus: 0 });
assert.deepEqual(computeCaptureSeal(timerBall, deepFreeze({}), 10), { status: 'ok', pool: 0, guaranteed: false, happinessBonus: 0 });

const masterBall = deepFreeze({ version: 1, trigger: 'capture', effects: [{ kind: 'guaranteedSeal' }] });
assert.deepEqual(computeCaptureSeal(masterBall, deepFreeze({}), 1), { status: 'ok', pool: 0, guaranteed: true, happinessBonus: 0 });

// 5. isTeachAllowed: legacy fallback, MT/TR, category & power bounds.
assert.equal(isTeachAllowed(null, deepFreeze({ category: 'Speciale', power: '5' }), 'MT'), true);
const tmLow = parseItemTriggerProfile(JSON.stringify({
  version: 1,
  trigger: 'teach',
  effects: [{ kind: 'teachMove', medium: 'tm', consumeOnLearn: false, requiresMasterMoveChoice: true, moveCategories: ['physical', 'special'], minPower: 1, maxPower: 3 }]
}), 'teach');
assert.equal(tmLow.status, 'ok');
assert.equal(isTeachAllowed(tmLow.profile, deepFreeze({ category: 'Fisica', power: 2 }), 'MT'), true);
assert.equal(isTeachAllowed(tmLow.profile, deepFreeze({ category: 'Fisica', power: 4 }), 'MT'), false);
assert.equal(isTeachAllowed(tmLow.profile, deepFreeze({ category: 'Fisica', power: 2 }), 'TR'), false);
assert.equal(isTeachAllowed(tmLow.profile, deepFreeze({ category: 'Supporto', power: null }), 'MT'), false);
assert.equal(isTeachAllowed(tmLow.profile, deepFreeze({ category: 'Speciale', power: 'var' }), 'MT'), false);

const trSupport = parseItemTriggerProfile(JSON.stringify({
  version: 1,
  trigger: 'teach',
  effects: [{ kind: 'teachMove', medium: 'tr', consumeOnLearn: true, requiresMasterMoveChoice: true, moveCategories: ['support'] }]
}), 'teach');
assert.equal(trSupport.status, 'ok');
assert.equal(isTeachAllowed(trSupport.profile, deepFreeze({ category: 'Supporto', power: null }), 'TR'), true);
assert.equal(isTeachAllowed(trSupport.profile, deepFreeze({ category: 'Speciale', power: 2 }), 'TR'), false);
