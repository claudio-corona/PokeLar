import assert from 'node:assert/strict';
import {
  closeoutTerrainType,
  computeCloseoutDice,
  computeCloseoutPool,
  planCloseoutApply,
  planCloseoutSacrifice,
  rollCloseoutDie,
} from './battle-closeout-apply.ts';

function rulesFor(kind, mode, extra = {}) {
  return {
    id: 1,
    slug: extra.slug ?? 'test-move',
    name_it: extra.name_it ?? 'Mossa Test',
    mechanicsProfile: { mechanics: [{ kind, mode }] },
  };
}

const source = { key: 'p1', team: 'A', active: true, pokemonId: 10 };
const target = { key: 'p2', team: 'B', active: true, pokemonId: 20 };
const ally = { key: 'p3', team: 'A', active: true, pokemonId: 30 };

// 1. Immutability & willOne / willThree
const baseState = {
  round: 2,
  participants: { p1: source, p2: target, p3: ally },
  will: { p2: { spentLast: false, roundMode: 'reroll' } },
  closeout: {},
};
const stateSnapshot = JSON.stringify(baseState);
const willOneRes = planCloseoutApply({
  state: baseState,
  rules: rulesFor('closeoutHit', 'willOne'),
  source,
  target,
  user: { dbId: 10, hpCurrent: 8, hpMax: 10, willCurrent: 3 },
  card: { dbId: 20, hpCurrent: 6, hpMax: 10, willCurrent: 4 },
});
assert.equal(willOneRes.applied, true);
assert.equal(willOneRes.willUpdates[0].willAfter, 1);
assert.equal(willOneRes.willUpdates[0].clearWillState, true);
assert.equal(willOneRes.nextWill.p2, undefined);
assert.equal(JSON.stringify(baseState), stateSnapshot, 'Input state must not mutate');

const willThreeRes = planCloseoutApply({
  state: baseState,
  rules: rulesFor('closeoutHit', 'willThree'),
  source,
  target,
  user: { dbId: 10, hpCurrent: 8, willCurrent: 2 },
  card: { dbId: 20, hpCurrent: 6, willCurrent: 2 },
});
assert.equal(willThreeRes.willUpdates[0].willAfter, 0);
assert.equal(willThreeRes.notes[0], 'Volontà residua: 0');

// 2. minimize, autotomize, perish, foresight, endure, clearEvade
const minRes = planCloseoutApply({
  state: baseState,
  rules: rulesFor('closeoutHit', 'minimize'),
  source,
  target,
  user: { dbId: 10, hpCurrent: 8 },
  card: { dbId: 20, hpCurrent: 6 },
});
assert.equal(minRes.nextCloseout['10'].extraDodges, true);
assert.equal(minRes.nextCloseout['10'].minimized, true);
assert.equal(minRes.nextCloseout['10'].halfWeight, true);

const clearRes = planCloseoutApply({
  state: { ...baseState, closeout: { 20: { extraDodges: true, minimized: true, halfWeight: true } } },
  rules: rulesFor('closeoutHit', 'clearEvade'),
  source,
  target,
  user: { dbId: 10, hpCurrent: 8 },
  card: { dbId: 20, hpCurrent: 6 },
});
assert.equal(clearRes.nextCloseout['20'].extraDodges, undefined);
assert.equal(clearRes.nextCloseout['20'].minimized, undefined);
assert.equal(clearRes.nextCloseout['20'].halfWeight, true);

const autoRes = planCloseoutApply({
  state: baseState,
  rules: rulesFor('closeoutHit', 'autotomize'),
  source,
  target,
  user: { dbId: 10, hpCurrent: 8 },
  card: { dbId: 20, hpCurrent: 6 },
});
assert.equal(autoRes.nextCloseout['10'].halfWeight, true);
assert.equal(autoRes.statChanges[0].stat, 'dex');
assert.equal(autoRes.statChanges[0].amount, 2);

const perishRes = planCloseoutApply({
  state: { ...baseState, closeout: { 20: { perishAt: 9 } } },
  rules: rulesFor('closeoutHit', 'perish'),
  source,
  target,
  user: { dbId: 10, hpCurrent: 8 },
  card: { dbId: 20, hpCurrent: 6 },
});
assert.equal(perishRes.nextCloseout['20'].perishAt, 9, 'perishAt must preserve existing value (??=)');

// 3. present (roller >=4 heals, <4 damages, missing roller -> pending)
const presPending = planCloseoutApply({
  state: baseState,
  rules: rulesFor('closeoutHit', 'present', { name_it: 'Regalino' }),
  source,
  target,
  user: { dbId: 10, hpCurrent: 8 },
  card: { dbId: 20, hpCurrent: 6 },
});
assert.equal(presPending.pendingDecisions[0].type, 'dieRoll');

const presHeal = planCloseoutApply({
  state: baseState,
  rules: rulesFor('closeoutHit', 'present', { name_it: 'Regalino' }),
  source,
  target,
  user: { dbId: 10, hpCurrent: 8 },
  card: { dbId: 20, hpCurrent: 6 },
  roller: () => [5],
});
assert.equal(presHeal.fieldHeals[0].amount, 2);

const presDmg = planCloseoutApply({
  state: baseState,
  rules: rulesFor('closeoutHit', 'present', { name_it: 'Regalino' }),
  source,
  target,
  user: { dbId: 10, hpCurrent: 8 },
  card: { dbId: 20, hpCurrent: 6 },
  roller: () => [2],
});
assert.equal(presDmg.hpChanges[0].delta, -2);

// 4. lifeDew spend & fail without will
const dewFail = planCloseoutApply({
  state: baseState,
  rules: rulesFor('closeoutHit', 'lifeDew'),
  source,
  target: ally,
  user: { dbId: 10, hpCurrent: 8, willCurrent: 0 },
  card: { dbId: 30, hpCurrent: 6 },
});
assert.equal(dewFail.error?.code, 'field_spend_unavailable');
assert.equal(dewFail.applied, false);

const dewOk = planCloseoutApply({
  state: baseState,
  rules: rulesFor('closeoutHit', 'lifeDew'),
  source,
  target: ally,
  user: { dbId: 10, hpCurrent: 8, willCurrent: 1 },
  card: { dbId: 30, hpCurrent: 6 },
});
assert.equal(dewOk.applied, true);
assert.equal(dewOk.willUpdates[0].willAfter, 0);
assert.equal(dewOk.nextWill.p1.spentLast, true);
assert.equal(dewOk.nextCloseout['10'].lifeDewUntil, 5);
assert.equal(dewOk.nextCloseout['30'].lifeDew, 5);

// 5. grudge & sacrifice
const grudgeRes = planCloseoutApply({
  state: baseState,
  rules: rulesFor('closeoutHit', 'grudge'),
  source,
  target,
  user: { dbId: 10, hpCurrent: 7 },
  card: { dbId: 20, hpCurrent: 6 },
});
assert.equal(grudgeRes.willUpdates[0].willAfter, 0);
assert.equal(grudgeRes.nextCloseout['20'].grudgeDifficulty, 1);
assert.equal(grudgeRes.hpChanges[0].delta, -7);
assert.equal(planCloseoutSacrifice(source, 0), null);

// 6. curse requires ghost
const curseErr = planCloseoutApply({
  state: baseState,
  rules: rulesFor('closeoutHit', 'curse', { name_it: 'Maledizione' }),
  source,
  target,
  user: { dbId: 10, hpCurrent: 6, types: 'normal' },
  card: { dbId: 20, hpCurrent: 6 },
});
assert.equal(curseErr.error?.code, 'ghost_required');

const curseOk = planCloseoutApply({
  state: baseState,
  rules: rulesFor('closeoutHit', 'curse', { name_it: 'Maledizione' }),
  source,
  target,
  user: { dbId: 10, hpCurrent: 6, types: 'ghost/poison' },
  card: { dbId: 20, hpCurrent: 6 },
  roller: (pool) => Array(pool).fill(6),
});
assert.equal(curseOk.error, null);
assert.equal(curseOk.hpChanges[0].delta, -3);
assert.equal(curseOk.hpChanges[0].lethalAllowed, false);
assert.equal(curseOk.nextCloseout['20'].curse, true);

// 7. conversion2
const convErr = planCloseoutApply({
  state: baseState,
  rules: rulesFor('closeoutHit', 'conversion2'),
  source,
  target,
  user: { dbId: 10, hpCurrent: 6, types: 'normal' },
  card: { dbId: 20, hpCurrent: 6 },
});
assert.equal(convErr.error?.code, 'conversion2_unavailable');

const convPending = planCloseoutApply({
  state: { ...baseState, closeout: { 10: { lastIncomingType: 'fire' } } },
  rules: rulesFor('closeoutHit', 'conversion2'),
  source,
  target,
  user: { dbId: 10, hpCurrent: 6, types: 'normal/flying' },
  card: { dbId: 20, hpCurrent: 6 },
});
assert.equal(convPending.pendingDecisions[0].type, 'conversion2Type');
assert.ok(convPending.pendingDecisions[0].candidates.includes('water'));

const convOk = planCloseoutApply({
  state: { ...baseState, closeout: { 10: { lastIncomingType: 'fire' } } },
  rules: rulesFor('closeoutHit', 'conversion2'),
  source,
  target,
  user: { dbId: 10, hpCurrent: 6, types: 'normal/flying' },
  card: { dbId: 20, hpCurrent: 6 },
  selectedConversion2Type: 'water',
});
assert.equal(convOk.nextMoveTypeChanges[10].replace, 'water/flying');

// 8. uproar, jealousy, randomBoost, minimumStat, growth, halfHpPower, transferConditions
const uproarRes = planCloseoutApply({
  state: baseState,
  rules: rulesFor('closeoutHit', 'uproar'),
  source,
  target,
  user: { dbId: 10, hpCurrent: 6 },
  card: { dbId: 20, hpCurrent: 6 },
});
assert.equal(uproarRes.nextCloseoutField.uproar, 2);
assert.equal(uproarRes.cureRequests.length, 3);

const jealRes = planCloseoutApply({
  state: baseState,
  rules: rulesFor('closeoutHit', 'jealousy', { name_it: 'Fiamminvidia' }),
  source,
  target,
  user: { dbId: 10, hpCurrent: 6 },
  card: { dbId: 20, hpCurrent: 6, battleRaisedAttributes: 1 },
});
assert.equal(jealRes.statusInflictions[0].condition, 'burn');

const rndRes = planCloseoutApply({
  state: {
    ...baseState,
    closeout: { 10: { randomBoost: 'str' } },
    statEffects: { p1: { str: { up: { source: 'Acupressione', amount: 1 } } } },
  },
  rules: rulesFor('closeoutHit', 'randomBoost', { name_it: 'Acupressione' }),
  source,
  target,
  user: { dbId: 10, hpCurrent: 6 },
  card: { dbId: 20, hpCurrent: 6 },
  selectedRandomStat: 'dex',
});
assert.equal(rndRes.nextStatEffects.p1.str.up, undefined);
assert.equal(rndRes.nextCloseout['10'].randomBoost, 'dex');
assert.equal(rndRes.statChanges[0].stat, 'dex');

const minStatRes = planCloseoutApply({
  state: baseState,
  rules: rulesFor('closeoutHit', 'minimumStat', { name_it: 'Pianopiano' }),
  source,
  target,
  user: { dbId: 10, hpCurrent: 6, stats: { str: 4, dex: 3, spe: 5 }, socialStats: { cool: 1 } },
  card: { dbId: 20, hpCurrent: 6 },
});
assert.equal(minStatRes.statChanges[0].stat, 'cool');
assert.equal(minStatRes.statChanges[0].amount, 2);

const growthSun = planCloseoutApply({
  state: { ...baseState, weather: 'sun' },
  rules: rulesFor('closeoutHit', 'growth'),
  source,
  target,
  user: { dbId: 10, hpCurrent: 6 },
  card: { dbId: 20, hpCurrent: 6 },
});
assert.equal(growthSun.statChanges[0].amount, 2);
assert.equal(growthSun.statChanges[1].amount, 2);

const halfRes = planCloseoutApply({
  state: baseState,
  rules: rulesFor('closeoutHit', 'halfHpPower'),
  source,
  target,
  user: { dbId: 10, hpCurrent: 8, hpMax: 12 },
  card: { dbId: 20, hpCurrent: 6 },
  roller: (pool) => Array(pool).fill(5),
});
assert.equal(halfRes.hpChanges[0].delta, -4);
assert.equal(halfRes.statChanges[0].stat, 'str');
assert.equal(halfRes.statChanges[0].amount, 3);

const trfRes = planCloseoutApply({
  state: baseState,
  rules: rulesFor('closeoutHit', 'transferConditions'),
  source,
  target,
  user: { dbId: 10, hpCurrent: 6, statusCondition: 'Paralisi, Scottatura I' },
  card: { dbId: 20, hpCurrent: 6 },
  transferConditionResults: { paralysis: true, burn: false },
});
assert.equal(trfRes.statusTransfers.length, 2);
assert.deepEqual(trfRes.cureRequests.map((c) => c.status), ['paralysis']);

// 9. sceneAbility delegation check (no duplication)
const sceneRes = planCloseoutApply({
  state: baseState,
  rules: rulesFor('sceneAbility', 'insomnia'),
  source,
  target,
  user: { dbId: 10, hpCurrent: 6 },
  card: { dbId: 20, hpCurrent: 6, abilities: [{ name: 'Prepotenza', nameEn: 'Intimidate', isActive: true }] },
});
assert.equal(sceneRes.applied, true);
assert.equal(sceneRes.nextAbilityOverrides[20][0].nameEn, 'Insomnia');

// 10. computeCloseoutDice & closeoutTerrainType
const terrainState = {
  ...baseState,
  effects: { e1: { kind: 'Terreno', name: 'Campo Nebbioso' } },
  closeout: { 10: { electricCharge: true, loweredRound: 2, echo: 2 } },
  closeoutFaints: { A: [{ id: 99, round: 1 }, { id: 98, round: 2 }, { id: 10, round: 2 }] },
};
assert.equal(closeoutTerrainType(terrainState), 'fairy');
assert.equal(closeoutTerrainType({ ...terrainState, terrainSuppressed: true }), null);
assert.equal(
  computeCloseoutDice({ state: terrainState, source, rules: rulesFor('closeoutDice', 'misty'), move: { type: 'electric' } }),
  6,
  'misty (4) + electricCharge (2)',
);
assert.equal(
  computeCloseoutDice({ state: terrainState, source, rules: rulesFor('closeoutDice', 'lastRespects'), move: { type: 'ghost' } }),
  4,
);
assert.equal(
  computeCloseoutDice({ state: terrainState, source, rules: rulesFor('closeoutDice', 'retaliate'), move: { type: 'normal' }, card: { loyalty: 4 } }),
  4,
);
assert.equal(
  computeCloseoutDice({ state: terrainState, source, rules: rulesFor('closeoutDice', 'echo'), move: { type: 'normal' } }),
  3,
);
assert.equal(
  computeCloseoutDice({ state: terrainState, source, rules: rulesFor('closeoutDice', 'lashOut'), move: { type: 'dark' } }),
  3,
);

// 11. computeCloseoutPool (including delegation to closeoutCounterPool)
assert.equal(
  computeCloseoutPool({ state: baseState, rules: rulesFor('closeoutPool', 'targetCurrentPlusFour'), user: { dbId: 10, hpCurrent: 5 }, target: { dbId: 20, hpCurrent: 7 } }),
  11,
);
assert.equal(
  computeCloseoutPool({ state: baseState, rules: rulesFor('closeoutPool', 'endeavor'), user: { dbId: 10, hpCurrent: 2 }, target: { dbId: 20, hpMax: 20 } }),
  10,
);
const counterState = { ...baseState, closeout: { 10: { incoming: { 20: { pool: 6, special: false } } } } };
assert.equal(
  computeCloseoutPool({ state: counterState, rules: rulesFor('closeoutPool', 'lastPhysical'), user: { dbId: 10 }, target: { dbId: 20 } }),
  8,
);
assert.equal(
  computeCloseoutPool({ state: counterState, rules: rulesFor('closeoutPool', 'lastSpecial'), user: { dbId: 10 }, target: { dbId: 20 } }),
  null,
);
assert.equal(rollCloseoutDie(2, 'Test', null), null);
assert.equal(rollCloseoutDie(2, 'Test', () => [4, 6]).successes, 2);

console.log('battle-closeout-apply smoke OK');
