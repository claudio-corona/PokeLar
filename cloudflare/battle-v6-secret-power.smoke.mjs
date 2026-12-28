import assert from 'node:assert/strict';
import {
  SECRET_POWER_BURN_CHOICES,
  planV6SecretPower,
} from './battle-v6-secret-power.ts';
import {V6_ENVIRONMENTS} from './battle-v6-helpers.ts';

assert.equal(Object.keys(V6_ENVIRONMENTS).length, 15);
assert.deepEqual(Object.keys(SECRET_POWER_BURN_CHOICES), ['burn', 'majorBurn', 'severeBurn']);

const pA = {key: 'a1', team: 'A', pokemonId: 1, active: true};
const pB = {key: 'b1', team: 'B', pokemonId: 2, active: true};
const baseState = {
  round: 1,
  participants: {a1: pA, b1: pB},
  effects: {},
  flinchRound: {},
  statEffects: {},
  conditions: {},
  combatEffects: {},
  rosterAbilities: {},
};
const user = {hpCurrent: 8, types: 'normal', abilities: []};
const victim = {hpCurrent: 8, types: 'normal', statusCondition: 'Sano', abilities: []};
const rules = {slug: 'secret-power', name_it: 'Forzasegreta', properties_text: ''};

// 1. Every environment in V6_ENVIRONMENTS maps to an effect (15/15)
for (const envId of Object.keys(V6_ENVIRONMENTS)) {
  const res = planV6SecretPower({
    state: baseState,
    move: {v6Environment: envId},
    rules,
    source: pA,
    target: pB,
    userCard: user,
    victimCard: victim,
    v6Condition: 'burn',
    faces: [6, 1, 2],
  });
  assert.equal(res.status, 'applied', `Environment ${envId} failed: ${JSON.stringify(res)}`);
}

// 2. desert / desert-ground requires manual burn choice
const desertNeed = planV6SecretPower({
  state: baseState,
  move: {v6Environment: 'desert'},
  rules,
  source: pA,
  target: pB,
  userCard: user,
  victimCard: victim,
  faces: [6, 1, 2],
});
assert.equal(desertNeed.status, 'error');
assert.equal(desertNeed.needsDecision, 'v6Condition');

// 3. No proc when no 6 in opportunity faces
const noProc = planV6SecretPower({
  state: baseState,
  move: {v6Environment: 'city'},
  rules,
  source: pA,
  target: pB,
  userCard: user,
  victimCard: victim,
  faces: [1, 3, 5],
});
assert.equal(noProc.status, 'no_proc');

// 4. pending_roll when faces and roller omitted
const pending = planV6SecretPower({
  state: baseState,
  move: {v6Environment: 'snow'},
  rules,
  source: pA,
  target: pB,
  userCard: user,
  victimCard: victim,
});
assert.equal(pending.status, 'pending_roll');
assert.equal(pending.pool, 3);

// 5. snow gets +1 chance die during neve/bufera/grandine
const pendingSnow = planV6SecretPower({
  state: {...baseState, weather: 'neve'},
  move: {v6Environment: 'snow'},
  rules,
  source: pA,
  target: pB,
  userCard: user,
  victimCard: victim,
});
assert.equal(pendingSnow.status, 'pending_roll');
assert.equal(pendingSnow.pool, 4);

// 6. water reduces str by -2 and triggers restoreLoweredTraits held item (White Herb)
const waterDrop = planV6SecretPower({
  state: baseState,
  move: {v6Environment: 'water'},
  rules,
  source: pA,
  target: pB,
  userCard: user,
  victimCard: victim,
  faces: [6, 1, 1],
});
assert.equal(waterDrop.status, 'applied');
assert.equal(waterDrop.kind, 'stat');
assert.equal(waterDrop.statChange.applied, -2);
assert.equal(waterDrop.statChange.nextStatEffects.b1.str.down, -2);

const waterHerb = planV6SecretPower({
  state: baseState,
  move: {v6Environment: 'water'},
  rules,
  source: pA,
  target: pB,
  userCard: user,
  victimCard: {...victim, heldEffects: [{kind: 'restoreLoweredTraits'}]},
  faces: [6, 1, 1],
});
assert.equal(waterHerb.status, 'applied');
assert.equal(waterHerb.statChange.restoredLoweredByHeld, true);
assert.equal(waterHerb.statChange.consumeHeldItem, true);
assert.equal(waterHerb.statChange.nextStatEffects.b1.str.down, undefined);

// 7. fairy applies attraction referencing source.key, blocked by Aroma Veil
const fairyOk = planV6SecretPower({
  state: baseState,
  move: {v6Environment: 'fairy'},
  rules,
  source: pA,
  target: pB,
  userCard: user,
  victimCard: victim,
  faces: [6, 2, 2],
});
assert.equal(fairyOk.status, 'applied');
assert.equal(fairyOk.kind, 'attraction');
assert.equal(fairyOk.conditionChange.params.sourceKey, 'a1');

const fairyBlocked = planV6SecretPower({
  state: {...baseState, rosterAbilities: {b1: ['aroma-veil']}},
  move: {v6Environment: 'fairy'},
  rules,
  source: pA,
  target: pB,
  userCard: user,
  victimCard: victim,
  faces: [6, 2, 2],
});
assert.equal(fairyBlocked.status, 'noop');

// 8. mountain flinch deduplicates per round and triggers Steadfast
const flinch1 = planV6SecretPower({
  state: baseState,
  move: {v6Environment: 'mountain'},
  rules,
  source: pA,
  target: pB,
  userCard: user,
  victimCard: {...victim, abilities: ['steadfast']},
  faces: [6, 2, 2],
});
assert.equal(flinch1.status, 'applied');
assert.equal(flinch1.conditionChange.nextFlinchRound.b1, 1);
assert.deepEqual(flinch1.conditionChange.nextCombatEffects.b1.abilityStats.steadfast, {dex: 1});

const flinch2 = planV6SecretPower({
  state: {...baseState, flinchRound: flinch1.conditionChange.nextFlinchRound},
  move: {v6Environment: 'mountain'},
  rules,
  source: pA,
  target: pB,
  userCard: user,
  victimCard: victim,
  faces: [6, 2, 2],
});
assert.equal(flinch2.status, 'no_proc');

// 9. Burn escalation: burn -> majorBurn -> severeBurn, blocked in rain
const burnEsc = planV6SecretPower({
  state: baseState,
  move: {v6Environment: 'desert'},
  rules,
  source: pA,
  target: pB,
  userCard: user,
  victimCard: {...victim, statusCondition: 'Scottatura I'},
  v6Condition: 'burn',
  faces: [6, 1, 1],
});
assert.equal(burnEsc.status, 'applied');
assert.equal(burnEsc.conditionChange.conditionKind, 'majorBurn');

const burnRain = planV6SecretPower({
  state: {...baseState, weather: 'pioggia'},
  move: {v6Environment: 'desert'},
  rules,
  source: pA,
  target: pB,
  userCard: user,
  victimCard: victim,
  v6Condition: 'majorBurn',
  faces: [6, 1, 1],
});
assert.equal(burnRain.status, 'noop');

// 10. Corrosion bypasses Poison/Steel immunity on forest/forest-poison
const poisonSteel = planV6SecretPower({
  state: baseState,
  move: {v6Environment: 'forest'},
  rules,
  source: pA,
  target: pB,
  userCard: {...user, abilities: ['corrosion']},
  victimCard: {...victim, types: 'steel'},
  faces: [6, 1, 1],
});
assert.equal(poisonSteel.status, 'applied');
assert.equal(poisonSteel.conditionChange.corroded, true);

// 11. Shield Dust zeroes opportunity pool for enemy moves
const sd = planV6SecretPower({
  state: baseState,
  move: {v6Environment: 'city'},
  rules,
  source: pA,
  target: pB,
  userCard: user,
  victimCard: {...victim, abilities: ['shield-dust']},
});
assert.equal(sd.status, 'no_proc');

// 12. Faint target returns noop
assert.equal(planV6SecretPower({
  state: baseState,
  move: {v6Environment: 'city'},
  rules,
  source: pA,
  target: pB,
  userCard: user,
  victimCard: {...victim, hpCurrent: 0},
  faces: [6, 6, 6],
}).status, 'noop');

console.log('battle-v6-secret-power smoke OK');
