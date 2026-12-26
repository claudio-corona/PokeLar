import assert from 'node:assert/strict';
import {
  buildPotionStabilizationRecord,
  buildStabilizationState,
  computeBattleHpRoom,
  computeBattleWounds,
  computeFormRestoreHp,
  computePotionWoundTreatment
} from './battle-wounds.ts';

// 1. computeBattleWounds: overlap deduction, Mega exemption, untreatedLethal fallback.
assert.deepEqual(
  computeBattleWounds({ lethalRecord: 3, hpCurrent: 2, hpMax: 8, lockedWounds: 2, shadowLethalHp: 1 }),
  { lethal: 4, verified: true, reported: 4, locked: 2, overlap: 1 }
);
assert.deepEqual(
  computeBattleWounds({ lethalRecord: 3, hpCurrent: 2, hpMax: 8, isMega: true, lockedWounds: 5, shadowLethalHp: 2 }),
  { lethal: 3, verified: true, reported: 3, locked: 0, overlap: 0 }
);
assert.deepEqual(
  computeBattleWounds({ lethalRecord: null, untreatedLethal: 4, hpCurrent: 0, hpMax: 3 }),
  { lethal: 3, verified: true, reported: 4, locked: 0, overlap: 0 }
);
assert.deepEqual(
  computeBattleWounds({ lethalRecord: null, untreatedLethal: 4, hpCurrent: 1, hpMax: 5 }),
  { lethal: 0, verified: false, reported: 0, locked: 0, overlap: 0 }
);

// 2. computeBattleHpRoom: healBlockedUntil, campaign block, locked wounds, Mega.
assert.equal(computeBattleHpRoom({ round: 3, healBlockedUntil: 3, hpCurrent: 2, hpMax: 8 }), 0);
assert.equal(computeBattleHpRoom({ round: 4, healBlockedUntil: 3, hpCurrent: 2, hpMax: 8, lockedWounds: 2 }), 4);
assert.equal(computeBattleHpRoom({ round: 4, campaignHealBlocked: true, hpCurrent: 2, hpMax: 8 }), 0);
assert.equal(computeBattleHpRoom({ round: 4, isMega: true, hpCurrent: 2, hpMax: 8, lockedWounds: 5 }), 6);

// 3. computePotionWoundTreatment: valid mix, odd lethal units, locked/remaining caps.
assert.deepEqual(computePotionWoundTreatment(6, 3, 1, 5, 5), { status: 'ok', normal: 3, lethal: 1 });
assert.equal(computePotionWoundTreatment(6, 3, 1, 5, 4).status, 'invalid'); // Odd lethal units (1 remaining).
assert.equal(computePotionWoundTreatment(6, 3, 2, 5, 7).status, 'invalid'); // Treated lethal 2 > curabile 1.
assert.equal(computePotionWoundTreatment(6, 2, 0, 2, 6).status, 'invalid'); // normal(4)+lethal(1)=5 > remaining(2).
assert.equal(computePotionWoundTreatment(6, 2, 0, 5, -1).status, 'invalid');

// 4. computeFormRestoreHp.
assert.equal(computeFormRestoreHp({ hpCurrent: 2, hpMax: 8, newFormHpMax: 12, campaignHealBlocked: false }), 12);
assert.equal(computeFormRestoreHp({ hpCurrent: 2, hpMax: 8, newFormHpMax: 12, campaignHealBlocked: true }), 6);
assert.equal(computeFormRestoreHp({ hpCurrent: 1, hpMax: 20, newFormHpMax: 10, campaignHealBlocked: true }), 1);
assert.equal(computeFormRestoreHp({ hpCurrent: 0, hpMax: 8, newFormHpMax: 12, campaignHealBlocked: true }), 0);

// 5. Pure stabilization record builders.
assert.deepEqual(buildStabilizationState(42), { campaignHour: 42 });
assert.deepEqual(buildStabilizationState(null), { campaignHour: null });
assert.deepEqual(
  buildPotionStabilizationRecord({ campaignHour: 12, treatment: { normal: 2, lethal: 1 }, untreatedLethal: 1 }),
  { campaignHour: 12, treatment: { normal: 2, lethal: 1 }, untreatedLethal: 1 }
);
