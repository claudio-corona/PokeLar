import assert from 'node:assert/strict';
import {
  computeMechanicDamageDice,
  evaluateMechanicCondition,
  getAccuracyTrait,
  mechanicRequiresConditionSatisfied,
  resolveMechanicHeal,
  resolveMechanicWeight,
  validateDamageWhen,
  validateHealMechanic,
} from './battle-move-profile-helpers.ts';

// 1. validateHealMechanic
assert.equal(
  validateHealMechanic({
    kind: 'heal',
    recipient: 'resolved_target',
    amount: 3,
    willCost: 1,
    healClass: 'basic',
    overrides: [{ when: { weather: 'sun' }, amount: 5, healClass: 'complete' }],
  }).ok,
  true,
);
assert.equal(
  validateHealMechanic({ kind: 'heal', recipient: 'resolved_target', amount: 2, willCost: 1, healClass: 'basic' }).ok,
  false,
);
assert.equal(
  validateHealMechanic({
    kind: 'heal',
    recipient: 'resolved_target',
    amount: 3,
    willCost: 1,
    healClass: 'basic',
    overrides: [{ when: { weather: 'fog' }, amount: 5, healClass: 'complete' }],
  }).ok,
  false,
);

// 2. validateDamageWhen
assert.equal(validateDamageWhen({ weather: 'snow', targetWeakToType: 'electric' }).ok, true);
assert.equal(validateDamageWhen({ targetHpAtMostFraction: [1, 2] }).ok, true);
assert.equal(validateDamageWhen({ targetHpAtMostFraction: [3, 2] }).ok, false);
assert.equal(validateDamageWhen({}).ok, false);

// 3. resolveMechanicWeight
assert.equal(resolveMechanicWeight({ weightKg: 100, abilities: [] }).weightKg, 100);
assert.equal(resolveMechanicWeight({ weightKg: 100, abilityWeight: 200, abilities: ['heavy-metal'] }).weightKg, 200);
assert.equal(resolveMechanicWeight({ weightKg: 100, abilities: ['light-metal'] }).ok, false);

// 4. evaluateMechanicCondition & resolveMechanicHeal
const state = {
  round: 1,
  weather: 'sun',
  effects: { t1: { kind: 'Terreno', name: 'Campo Erboso' } },
  statEffects: { p1: { accuracyDice: { up: { amount: 2 }, down: { amount: -1 } } } },
};
assert.equal(
  evaluateMechanicCondition({ weather: 'sun', terrain: 'grass' }, state, {}, {}),
  true,
);
assert.equal(
  evaluateMechanicCondition(
    { targetWeakToType: 'electric' },
    state,
    {},
    { types: 'water' },
  ),
  true,
);
const heal = resolveMechanicHeal(
  {
    mechanicsProfile: {
      mechanics: [
        {
          kind: 'heal',
          amount: 3,
          healClass: 'basic',
          overrides: [{ when: { weather: 'sun' }, amount: 5, healClass: 'complete' }],
        },
      ],
    },
  },
  state,
  {},
);
assert.equal(heal.amount, 5);
assert.equal(heal.healClass, 'complete');

// 5. computeMechanicDamageDice (damageDice + damageDiceScaled + missing happiness)
const dmg = computeMechanicDamageDice({
  rules: {
    mechanicsProfile: {
      mechanics: [
        { kind: 'damageDice', when: { weather: 'sun' }, amount: 2 },
        { kind: 'damageDiceScaled', source: 'userMissingHp', amountPerUnit: 1, maxMagnitude: 4 },
        { kind: 'damageDiceScaled', source: 'targetWeight50kg', amountPerUnit: 1, maxMagnitude: 5 },
      ],
    },
  },
  state,
  user: { hpCurrent: 7, hpMax: 10 },
  target: { weightKg: 160 },
});
assert.equal(dmg.ok, true);
assert.equal(dmg.dice['Meccanica mossa'], 8);

const missingHappy = computeMechanicDamageDice({
  rules: {
    mechanicsProfile: {
      mechanics: [{ kind: 'damageDiceScaled', source: 'userHappiness', amountPerUnit: 1, maxMagnitude: 5 }],
    },
  },
  state,
  user: {},
  target: {},
});
assert.equal(missingHappy.ok, false);

// 6. mechanicRequiresConditionSatisfied (Comatose satisfies sleep)
assert.equal(
  mechanicRequiresConditionSatisfied(
    { mechanicsProfile: { mechanics: [{ kind: 'requiresCondition', condition: 'sleep' }] } },
    { abilities: ['comatose'], statusCondition: '' },
  ),
  true,
);
assert.equal(
  mechanicRequiresConditionSatisfied(
    { mechanicsProfile: { mechanics: [{ kind: 'requiresCondition', condition: 'sleep' }] } },
    { abilities: [], statusCondition: '' },
  ),
  false,
);

// 7. getAccuracyTrait
assert.equal(getAccuracyTrait(state, 'p1', 'accuracyDice'), 1);

console.log('battle-move-profile-helpers smoke OK');
