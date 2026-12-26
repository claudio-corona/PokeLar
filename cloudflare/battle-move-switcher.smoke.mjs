import assert from 'node:assert/strict';
import {
  canUseSwitcher,
  isSwitcherWildEndAllowed,
  planPursuitEvent,
  switcherOwnerToken,
  switcherRule
} from './battle-move-switcher.ts';

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

assert.deepEqual(switcherRule({ properties_text: 'Cambio forzato' }), { recipient: 'resolved_target', wildEndAllowed: false });
assert.equal(switcherRule({ properties_text: 'Contatto' }), null);
assert.equal(switcherOwnerToken({ trainerId: 5, pokemonId: 10 }), 'trainer:5');
assert.equal(switcherOwnerToken({ trainerId: null, pokemonId: 10 }), 'pokemon:10');

const state = deepFreeze({
  round: 2,
  official: false,
  switcherRound: { 'trainer:5': 1 },
  pending: {},
  pursuitMarks: { '10': true },
  pursuitEvents: {}
});
const member = deepFreeze({ key: 'p:10', trainerId: 5, pokemonId: 10, active: true });
assert.equal(canUseSwitcher(state, member, { hpCurrent: 5, abilities: ['Ventose'] }, { forced: true, breaker: false }), false);
assert.equal(canUseSwitcher(state, member, { hpCurrent: 5, abilities: ['Ventose'] }, { forced: true, breaker: true }), true);
assert.equal(canUseSwitcher({ ...state, switcherRound: { 'trainer:5': 2 } }, member, { hpCurrent: 5 }, { forced: false }), false);
assert.equal(canUseSwitcher({ ...state, pending: { a1: { key: 'p:10' } } }, member, { hpCurrent: 5 }, { forced: false }), false);

assert.equal(isSwitcherWildEndAllowed(state, { trainerId: null, active: true }, { hpCurrent: 3 }, { wildEndAllowed: true }), true);
assert.equal(isSwitcherWildEndAllowed({ official: true }, { trainerId: null, active: true }, { hpCurrent: 3 }, { wildEndAllowed: true }), false);
assert.equal(isSwitcherWildEndAllowed(state, { trainerId: 5, active: true }, { hpCurrent: 3 }, { wildEndAllowed: true }), false);

const pursuit = planPursuitEvent(state, member, { hpCurrent: 5 }, 'ev1');
assert.equal(pursuit.trigger, true);
assert.equal(pursuit.delta, -2);
assert.equal(pursuit.pursuitEvents.ev1['10'], true);
assert.deepEqual(state.pursuitEvents, {}); // Input untouched.
assert.equal(planPursuitEvent({ ...state, pursuitEvents: pursuit.pursuitEvents }, member, { hpCurrent: 5 }, 'ev1').trigger, false);
assert.equal(planPursuitEvent(state, member, { hpCurrent: 0 }, 'ev2').trigger, false);
