import assert from 'node:assert/strict';
import {
  checkEncoreEnforcement,
  closeoutCounterPool,
  closeoutDiceBonus,
  closeoutPool,
  findCloseoutPartner,
  validateCloseoutRule
} from './battle-closeout-moves.ts';

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

assert.equal(validateCloseoutRule({ kind: 'masterMove', instruction: 'Effetto narrativo' }).status, 'ok');
assert.equal(validateCloseoutRule({ kind: 'masterMove', instruction: 'no' }).status, 'invalid');
assert.equal(validateCloseoutRule({ kind: 'unrestrictedReach' }).status, 'ok');
assert.equal(validateCloseoutRule({ kind: 'unrestrictedReach', mode: 'x' }).status, 'invalid');
assert.equal(validateCloseoutRule({ kind: 'missRecoil', mode: 4 }).status, 'ok');
assert.equal(validateCloseoutRule({ kind: 'missRecoil', mode: 3 }).status, 'invalid');
assert.equal(validateCloseoutRule({ kind: 'closeoutDice', mode: 'retaliate' }).status, 'ok');
assert.equal(validateCloseoutRule({ kind: 'closeoutPool', mode: 'endeavor' }).status, 'ok');
assert.equal(validateCloseoutRule({ kind: 'unknown' }).status, 'invalid');

const state = deepFreeze({
  round: 3,
  terrainType: 'fairy',
  closeout: {
    '10': { actionRound: 2, echo: 2, electricCharge: true, incoming: { '20': { pool: 5, special: false } }, encore: { round: 3, sequence: [{ kind: 'move', move: 101, reaction: false }] } },
    '11': { attempted: { 'fusion-flare': 3 } }
  },
  closeoutFaints: {
    blu: [{ id: 12, round: 2 }, { id: 13, round: 1 }]
  },
  participants: { 'p:1': { team: 'blu' }, 'p:2': { team: 'blu' }, 'p:3': { team: 'rosso' } },
  pending: { a1: { key: 'p:2', move: { closeoutRound: true, closeoutSynchronized: false }, damageByTarget: {} } }
});

assert.equal(closeoutDiceBonus(state, { pokemonId: 10, team: 'blu' }, { mechanicsProfile: { mechanics: [{ kind: 'closeoutDice', mode: 'firstAction' }] } }, { type: 'Elettro' }), 4);
assert.equal(closeoutDiceBonus(state, { pokemonId: 10, team: 'blu' }, { mechanicsProfile: { mechanics: [{ kind: 'closeoutDice', mode: 'fusionFire' }] } }, {}), 4);
assert.equal(closeoutDiceBonus(state, { pokemonId: 10, team: 'blu' }, { mechanicsProfile: { mechanics: [{ kind: 'closeoutDice', mode: 'misty' }] } }, {}), 4);
assert.equal(closeoutDiceBonus(state, { pokemonId: 10, team: 'blu' }, { mechanicsProfile: { mechanics: [{ kind: 'closeoutDice', mode: 'lastRespects' }] } }, {}), 4);
assert.equal(closeoutDiceBonus(state, { pokemonId: 10, team: 'blu' }, { mechanicsProfile: { mechanics: [{ kind: 'closeoutDice', mode: 'retaliate' }] } }, {}, { loyalty: 4 }), 4);
assert.equal(closeoutDiceBonus(state, { pokemonId: 10, team: 'blu' }, { mechanicsProfile: { mechanics: [{ kind: 'closeoutDice', mode: 'echo' }] } }, {}), 3);

assert.equal(closeoutCounterPool({ pool: 5, special: false }, 'lastPhysical'), 7);
assert.equal(closeoutCounterPool({ pool: 5, special: true }, 'lastPhysical'), null);
assert.equal(closeoutPool(state, { mechanicsProfile: { mechanics: [{ kind: 'closeoutPool', mode: 'endeavor' }] } }, { dbId: 10, hpCurrent: 2 }, { dbId: 20, hpMax: 15 }), 10);
assert.equal(closeoutPool(state, { mechanicsProfile: { mechanics: [{ kind: 'closeoutPool', mode: 'lastPhysical' }] } }, { dbId: 10 }, { dbId: 20 }), 7);
assert.equal(findCloseoutPartner(state, { key: 'p:1', team: 'blu' }), 'a1');
assert.equal(findCloseoutPartner(state, { key: 'p:2', team: 'blu' }), null);

assert.deepEqual(checkEncoreEnforcement(state, { pokemonId: 10 }, 'move', 101, false), { status: 'allowed', enforced: true });
assert.equal(checkEncoreEnforcement(state, { pokemonId: 10 }, 'move', 202, false).status, 'blocked');
assert.deepEqual(checkEncoreEnforcement(state, { pokemonId: 10 }, 'move', 202, false, true), { status: 'allowed', enforced: true });
assert.deepEqual(checkEncoreEnforcement(state, { pokemonId: 10 }, 'noDefense', null, false), { status: 'allowed', enforced: false });
