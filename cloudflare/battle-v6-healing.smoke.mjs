import assert from 'node:assert/strict';
import {
  V6_AILMENTS,
  planV6Cure,
  planV6Heal,
  planV6HealingMove,
  planV6WillSpend,
  resolveV6HealRecipient,
} from './battle-v6-healing.ts';

assert.deepEqual([...V6_AILMENTS], [
  'burn', 'majorBurn', 'severeBurn', 'freeze', 'paralysis', 'poison', 'toxic', 'sleep',
]);

const pA = {key: 'a1', team: 'A', pokemonId: 1, active: true};
const pA2 = {key: 'a2', team: 'A', pokemonId: 2, active: true};
const pB = {key: 'b1', team: 'B', pokemonId: 3, active: true};

const baseState = {
  round: 2,
  participants: {a1: pA, a2: pA2, b1: pB},
  combatEffects: {},
  healing: {},
  v6Actions: {},
};

// Standard heal respects lethalHp, lockedWounds, and 3 PS/round cap
const h1 = planV6Heal({
  state: {...baseState, combatEffects: {a1: {lethalHp: 2}}, healing: {a1: 2}},
  member: pA,
  card: {hpCurrent: 4, hpMax: 10, lockedWounds: 1},
  amount: 5,
});
assert.equal(h1.delta, 1);
assert.equal(h1.after, 5);
assert.equal(h1.nextHealing.a1, 3);

// Heal blocked by healBlockedUntil >= round
const hBlocked = planV6Heal({
  state: {...baseState, combatEffects: {a1: {healBlockedUntil: 2}}},
  member: pA,
  card: {hpCurrent: 4, hpMax: 10},
  amount: 5,
});
assert.equal(hBlocked.applied, false);
assert.equal(hBlocked.delta, 0);

// Faint check: complete=true does not revive; revive=true does
const hFaint = planV6Heal({
  state: baseState,
  member: pA,
  card: {hpCurrent: 0, hpMax: 10},
  amount: 5,
  complete: true,
});
assert.equal(hFaint.applied, false);
const hRevive = planV6Heal({
  state: baseState,
  member: pA,
  card: {hpCurrent: 0, hpMax: 10},
  amount: 5,
  complete: true,
  revive: true,
});
assert.equal(hRevive.applied, true);
assert.equal(hRevive.delta, 5);
assert.equal(hRevive.nextHealing.a1, 3);

// Selective cure ignores volatile unless all=true
const c1 = planV6Cure({member: pA, statusCondition: 'Paralisi, Confusione'});
assert.equal(c1.removed, 1);
assert.deepEqual(c1.removedKinds, ['paralysis']);
assert.equal(c1.afterStatus, 'Confusione');
const cAll = planV6Cure({member: pA, statusCondition: 'Paralisi, Confusione', all: true});
assert.equal(cAll.removed, 2);
assert.equal(cAll.afterStatus, 'Sano');

// Will spend edge cases
assert.equal(planV6WillSpend({source: pA, hpCurrent: 0, willCurrent: 2}).ok, false);
assert.equal(planV6WillSpend({source: pA, hpCurrent: 3, willCurrent: 0}).ok, false);
const ws = planV6WillSpend({source: pA, hpCurrent: 3, willCurrent: 1});
assert.equal(ws.ok, true);
assert.equal(ws.spend.spentLast, true);
assert.equal(ws.spend.after, 0);

// Snatch recipient resolution
assert.equal(resolveV6HealRecipient(baseState, pA, 'b1').key, 'b1');
assert.equal(resolveV6HealRecipient(baseState, pA, 'missing').key, 'a1');

// pain-split fails above half HP without spending Will, and marks action
const psFail = planV6HealingMove({
  slug: 'pain-split',
  state: baseState,
  actionId: 'act-ps-fail',
  source: pA,
  target: pB,
  cardsByPokemonId: {
    1: {hpCurrent: 6, hpMax: 10, willCurrent: 2},
    3: {hpCurrent: 8, hpMax: 10},
  },
  body: {activateHealing: true, v6Amount: 2},
});
assert.equal(psFail.status, 'fail');
assert.equal(psFail.nextV6Actions['act-ps-fail'], true);

// pain-split succeeds, redirects heal to Snatch thief, leaves target >= 1 HP
const psOk = planV6HealingMove({
  slug: 'pain-split',
  state: baseState,
  actionId: 'act-ps-ok',
  source: pA,
  target: pB,
  cardsByPokemonId: {
    1: {hpCurrent: 5, hpMax: 10, willCurrent: 2},
    3: {hpCurrent: 2, hpMax: 10},
  },
  body: {activateHealing: true, v6Amount: 3},
  stolenHealKey: 'a2',
});
assert.equal(psOk.status, 'applied');
assert.equal(psOk.details.damage.delta, -1); // leaves target at 1 HP
assert.equal(psOk.recipientKey, 'a2');
assert.equal(psOk.willSpends.length, 1);

// Duplicate action prevented
const psDup = planV6HealingMove({
  slug: 'pain-split',
  state: {...baseState, v6Actions: psOk.nextV6Actions},
  actionId: 'act-ps-ok',
  source: pA,
  target: pB,
  cardsByPokemonId: {1: {hpCurrent: 4, hpMax: 10, willCurrent: 2}, 3: {hpCurrent: 6, hpMax: 10}},
  body: {activateHealing: true, v6Amount: 2},
});
assert.equal(psDup.status, 'noop');

// jungle-healing spends Will only once across multi-target
const jh1 = planV6HealingMove({
  slug: 'jungle-healing',
  state: baseState,
  actionId: 'act-jh',
  source: pA,
  target: pA,
  cardsByPokemonId: {1: {hpCurrent: 4, hpMax: 10, willCurrent: 2, statusCondition: 'Avvelenamento'}},
  body: {activateHealing: true},
});
assert.equal(jh1.status, 'applied');
assert.equal(jh1.willSpends.length, 1);
assert.equal(jh1.cures[0].removed, 1);

const jh2 = planV6HealingMove({
  slug: 'jungle-healing',
  state: {...baseState, v6Actions: jh1.nextV6Actions, healing: jh1.nextHealing},
  actionId: 'act-jh',
  source: pA,
  target: pA2,
  cardsByPokemonId: {
    1: {hpCurrent: 5, hpMax: 10, willCurrent: 1},
    2: {hpCurrent: 4, hpMax: 10, statusCondition: 'Paralisi'},
  },
  body: {activateHealing: true},
});
assert.equal(jh2.status, 'applied');
assert.equal(jh2.willSpends.length, 0);
assert.equal(jh2.healings[0].delta, 1);

// jungle-healing rejects enemy target
assert.equal(planV6HealingMove({
  slug: 'jungle-healing',
  state: baseState,
  actionId: 'act-jh-bad',
  source: pA,
  target: pB,
  cardsByPokemonId: {1: {hpCurrent: 4, hpMax: 10, willCurrent: 2}, 3: {hpCurrent: 4, hpMax: 10}},
  body: {activateHealing: true},
}).status, 'error');

// lunar-blessing heals ally 5 PS (complete), cures, marks enemy v6LunarPenalty
const lb = planV6HealingMove({
  slug: 'lunar-blessing',
  state: baseState,
  actionId: 'act-lb',
  source: pA,
  target: pB,
  cardsByPokemonId: {
    1: {hpCurrent: 5, hpMax: 10, willCurrent: 2},
    2: {hpCurrent: 3, hpMax: 10, statusCondition: 'Sonno'},
    3: {hpCurrent: 8, hpMax: 10},
  },
  body: {activateHealing: true, v6Target: 'a2'},
});
assert.equal(lb.status, 'applied');
assert.equal(lb.healings[0].delta, 5);
assert.equal(lb.cures[0].removed, 1);
assert.equal(lb.nextCombatEffects.b1.v6LunarPenalty, true);

// purify requires manual decision when >1 ailment, cures even without activateHealing
const purChoice = planV6HealingMove({
  slug: 'purify',
  state: baseState,
  actionId: 'act-pur',
  source: pA,
  target: pB,
  cardsByPokemonId: {
    1: {hpCurrent: 5, hpMax: 10, willCurrent: 2},
    3: {hpCurrent: 5, hpMax: 10, statusCondition: 'Paralisi, Scottatura I'},
  },
  body: {activateHealing: true},
});
assert.equal(purChoice.status, 'error');
assert.equal(purChoice.needsDecision, 'v6Condition');
assert.deepEqual(purChoice.eligible, ['paralysis', 'burn']);

const purNoWill = planV6HealingMove({
  slug: 'purify',
  state: baseState,
  actionId: 'act-pur2',
  source: pA,
  target: pB,
  cardsByPokemonId: {
    1: {hpCurrent: 5, hpMax: 10, willCurrent: 2},
    3: {hpCurrent: 5, hpMax: 10, statusCondition: 'Paralisi'},
  },
  body: {activateHealing: false},
});
assert.equal(purNoWill.status, 'applied');
assert.equal(purNoWill.cures[0].removed, 1);
assert.equal(purNoWill.willSpends.length, 0);
assert.equal(purNoWill.healings.length, 0);

// sparkly-swirl cures self + selected allies once, rejects enemies
const ss = planV6HealingMove({
  slug: 'sparkly-swirl',
  state: baseState,
  actionId: 'act-ss',
  source: pA,
  target: pB,
  cardsByPokemonId: {
    1: {hpCurrent: 5, hpMax: 10, statusCondition: 'Sonno'},
    2: {hpCurrent: 5, hpMax: 10, statusCondition: 'Avvelenamento'},
  },
  body: {v6Allies: ['a2']},
});
assert.equal(ss.status, 'applied');
assert.deepEqual(ss.details.conditions, {a1: 1, a2: 1});
assert.equal(planV6HealingMove({
  slug: 'sparkly-swirl',
  state: baseState,
  actionId: 'act-ss-bad',
  source: pA,
  target: pB,
  cardsByPokemonId: {},
  body: {v6Allies: ['b1']},
}).status, 'error');

// heal-block (+3) and psychic-noise (+1), no re-apply if already >= round
const hb = planV6HealingMove({
  slug: 'heal-block',
  state: baseState,
  actionId: 'act-hb',
  source: pA,
  target: pB,
  cardsByPokemonId: {},
});
assert.equal(hb.status, 'applied');
assert.equal(hb.nextCombatEffects.b1.healBlockedUntil, 5);
const pnNoop = planV6HealingMove({
  slug: 'psychic-noise',
  state: {...baseState, combatEffects: hb.nextCombatEffects},
  actionId: 'act-pn',
  source: pA,
  target: pB,
  cardsByPokemonId: {},
});
assert.equal(pnNoop.status, 'noop');
const pnOk = planV6HealingMove({
  slug: 'psychic-noise',
  state: baseState,
  actionId: 'act-pn2',
  source: pA,
  target: pB,
  cardsByPokemonId: {},
});
assert.equal(pnOk.status, 'applied');
assert.equal(pnOk.nextCombatEffects.b1.healBlockedUntil, 3);

// Input immutability check
assert.deepEqual(baseState.combatEffects, {});
assert.deepEqual(baseState.healing, {});
assert.deepEqual(baseState.v6Actions, {});

console.log('battle-v6-healing smoke OK');
