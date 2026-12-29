import assert from 'node:assert/strict';
import {
  addCharges,
  assertCharges,
  computeAccuracyMinimum,
  isEntryCharged,
  planCommandCharges,
  planCoverCharges,
  planInvalidateIntegralCover,
  planMedicineCharges,
  planRequestCover,
} from './battle-charges-and-cover.ts';

// 1. addCharges valid & invalid
const added = addCharges({ t1: 1 }, [{ key: 't1', cost: 2 }, { key: 'p1', cost: 1 }]);
assert.equal(added.ok, true);
assert.deepEqual(added.nextCounts, { t1: 3, p1: 1 });
assert.equal(addCharges({}, 'bad').ok, false);
assert.equal(addCharges({}, [{ key: '', cost: 1 }]).ok, false);
assert.equal(addCharges({}, [{ key: 't1', cost: 6 }]).ok, false);
assert.equal(addCharges({}, [{ key: 't1', cost: 0 }]).ok, false);

// 2. isEntryCharged
assert.equal(isEntryCharged({ actionCharges: [{ key: 't1', cost: 1 }] }, 't1'), true);
assert.equal(isEntryCharged({ actionCharges: [{ key: 't1', cost: 1 }] }, 'p1'), false);
assert.equal(isEntryCharged({ actionKey: 'p1' }, 'p1'), true);
assert.equal(isEntryCharged({ key: 'p2' }, 'p2'), true);

// 3. planCommandCharges & planCoverCharges
const trainerOut = { key: 't1', team: 'A', active: true, trainerId: 7, inArena: false };
const trainerIn = { key: 't1', team: 'A', active: true, trainerId: 7, inArena: true };
assert.deepEqual(planCommandCharges({ activeKey: 'p1' }, trainerOut), { ok: true, charges: [] });
assert.equal(planCommandCharges({ activeKey: 'p1' }, trainerIn).ok, false);
assert.deepEqual(planCommandCharges({ activeKey: 't1' }, trainerIn), {
  ok: true,
  charges: [{ key: 't1', cost: 1 }],
});
assert.equal(planCoverCharges({ activeKey: 't1', official: false }, trainerOut).ok, false);
assert.equal(planCoverCharges({ activeKey: 't1', official: true }, trainerIn).ok, false);
assert.equal(planCoverCharges({ activeKey: 't1', official: false }, { ...trainerIn, coverTurnDeferred: true }).ok, false);
assert.equal(planCoverCharges({ activeKey: 't1', official: false }, trainerIn).ok, true);

// 4. planRequestCover & immutability
const state = {
  round: 2,
  activeKey: 't1',
  turnSequence: 4,
  official: false,
  participants: {
    t1: { ...trainerIn, coverLocated: 'rock-1' },
    p1: { key: 'p1', team: 'A', active: true, pokemonId: 10, trainerId: 7 },
  },
  pending: {},
};
const snap = JSON.stringify(state);
assert.equal(
  planRequestCover({
    state,
    roundEvents: [],
    trainer: { ...trainerIn, coverLocated: null },
    trainerHpCurrent: 5,
    kind: 'reach_cover',
    requestId: 'r1',
  }).error.code,
  'cover_required',
);
assert.equal(
  planRequestCover({
    state,
    roundEvents: [],
    trainer: state.participants.t1,
    trainerHpCurrent: 0,
    kind: 'search_cover',
    requestId: 'r1',
  }).error.code,
  'trainer_fainted',
);

const reqOk = planRequestCover({
  state,
  roundEvents: [],
  trainer: state.participants.t1,
  trainerHpCurrent: 6,
  kind: 'reach_cover',
  requestId: 'r1',
});
assert.equal(reqOk.ok, true);
assert.equal(reqOk.nextPending.r1.coverCandidate, 'rock-1');
assert.equal(reqOk.event.label, 'Raggiungi copertura');
assert.equal(JSON.stringify(state), snap, 'Input state must not mutate');

assert.equal(
  planRequestCover({
    state: { ...state, pending: reqOk.nextPending },
    roundEvents: [],
    trainer: state.participants.t1,
    trainerHpCurrent: 6,
    kind: 'search_cover',
    requestId: 'r2',
  }).error.code,
  'cover_pending',
);

// 5. assertCharges & computeAccuracyMinimum
const events = [{ kind: 'resolve', decision: 'approve', actionCharges: [{ key: 't1', cost: 1 }] }];
assert.equal(computeAccuracyMinimum(state, events, 't1'), 2);
assert.equal(assertCharges(state, events, [{ key: 't1', cost: 1 }]).ok, true);
assert.equal(assertCharges(state, events, [{ key: 't1', cost: 5 }]).error.code, 'actions_exhausted');

// 6. planInvalidateIntegralCover
assert.equal(planInvalidateIntegralCover(state, '').error.code, 'invalid_cover_ref');
assert.equal(planInvalidateIntegralCover(state, 'missing').error.code, 'cover_unavailable');
const invState = {
  participants: {
    t1: { key: 't1', team: 'A', active: true, trainerId: 7, inArena: false, coverRef: 'wall-1', coverLocated: 'wall-1', pendingArena: true },
    t2: { key: 't2', team: 'B', active: true, trainerId: 8, inArena: true, coverLocated: 'wall-1' },
  },
};
const invRes = planInvalidateIntegralCover(invState, 'wall-1');
assert.equal(invRes.ok, true);
assert.equal(invRes.affected, 3);
assert.equal(invRes.nextParticipants.t1.inArena, true);
assert.equal(invRes.nextParticipants.t1.coverTurnDeferred, true);
assert.equal(invRes.nextParticipants.t1.coverRef, undefined);
assert.equal(invRes.nextParticipants.t2.coverLocated, undefined);

// 7. planMedicineCharges
const p1 = { key: 'p1', team: 'A', active: true, pokemonId: 10, trainerId: 7 };
const enemyP = { key: 'e1', team: 'B', active: true, pokemonId: 20, trainerId: 9 };
assert.equal(planMedicineCharges({ activeKey: 't1' }, trainerIn, enemyP).error.code, 'incompatible_recipient');
assert.deepEqual(planMedicineCharges({ activeKey: 't1' }, trainerIn, p1), {
  ok: true,
  charges: [{ key: 't1', cost: 1 }],
});
assert.equal(planMedicineCharges({ activeKey: 't1' }, trainerOut, p1).error.code, 'wait_pokemon_turn');
assert.deepEqual(planMedicineCharges({ activeKey: 'p1' }, trainerOut, p1), {
  ok: true,
  charges: [{ key: 't1', cost: 1 }, { key: 'p1', cost: 1 }],
});

console.log('battle-charges-and-cover smoke OK');
