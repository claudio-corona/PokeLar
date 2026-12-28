import assert from 'node:assert/strict';
import {
  planResolveProfile,
  planStatusFollowup,
  validateFieldRule,
  validateTimingRule,
} from './battle-move-profile-resolver.ts';

// 1. Contract validators ignore object key ordering
assert.equal(validateTimingRule({a: 1, b: 2}, [{b: 2, a: 1}]).ok, true);
assert.equal(validateTimingRule({a: 1, b: 3}, [{b: 2, a: 1}]).ok, false);
assert.equal(validateFieldRule({kind: 'fieldSwap'}, [{kind: 'fieldSwap'}]).ok, true);
assert.equal(validateFieldRule({kind: 'unknown'}, [{kind: 'fieldSwap'}]).ok, false);

// 2. Poison Puppeteer + Synchronize follow-up
const f = planStatusFollowup({
  sourceAbilities: ['poison-puppeteer'],
  victimAbilities: ['synchronize'],
  applied: true,
  conditionLabel: 'Avvelenamento',
  sourceTeam: 'A',
  victimTeam: 'B',
});
assert.equal(f.poisonPuppeteerConfusion, true);
assert.equal(f.synchronizePropagate, true);
assert.equal(f.messages.length, 2);

// 3. Profile resolver rolls once per group, deduplicates, checks recipientTypes & chanceDice bonus
const res = planResolveProfile({
  rules: {
    mechanicsProfile: {mechanics: [{kind: 'recipientTypes', types: ['grass']}]},
    addedProfile: {
      groups: [{
        id: 'g1',
        recipient: 'target',
        chanceDice: 2,
        effects: [
          {kind: 'condition', condition: 'poison'},
          {kind: 'stat', stat: 'defense', amount: -1},
        ],
      }],
    },
  },
  move: {category: 'special'},
  source: {key: 'a1', team: 'A', pokemonId: 1},
  target: {key: 'b1', team: 'B', pokemonId: 2},
  sourceCard: {abilities: ['poison-puppeteer'], _heldEffects: [{kind: 'chanceDiceBonus', amount: 1}]},
  targetCard: {types: 'Grass', abilities: ['synchronize']},
  roller: (pool) => {
    assert.equal(pool, 3); // 2 base + 1 chanceDiceBonus
    return [6, 2, 1];
  },
});
assert.equal(res.journal.length, 1);
assert.equal(res.journal[0].effects.length, 2);
assert.deepEqual(res.journal[0].followups, ['Malia Tossica', 'Sincronismo · stato propagato all’attaccante']);

// Dedupe blocks second resolution
const dup = planResolveProfile({
  rules: {
    addedProfile: {groups: [{id: 'g1', recipient: 'target', chanceDice: 0, effects: [{kind: 'condition', condition: 'burn'}]}]},
  },
  move: {category: 'special'},
  source: {key: 'a1', team: 'A', pokemonId: 1},
  target: {key: 'b1', team: 'B', pokemonId: 2},
  sourceCard: {},
  targetCard: {types: 'Grass'},
  profileResolved: res.nextProfileResolved,
});
assert.equal(dup.journal.length, 0);

// recipientTypes mismatch skips profile
const mismatch = planResolveProfile({
  rules: {
    mechanicsProfile: {mechanics: [{kind: 'recipientTypes', types: ['water']}]},
    addedProfile: {groups: [{id: 'g2', recipient: 'target', chanceDice: 0, effects: [{kind: 'condition', condition: 'burn'}]}]},
  },
  move: {category: 'special'},
  source: {key: 'a1', team: 'A', pokemonId: 1},
  target: {key: 'b1', team: 'B', pokemonId: 2},
  sourceCard: {},
  targetCard: {types: 'Fire'},
});
assert.equal(mismatch.journal.length, 0);

console.log('battle-move-profile-resolver smoke OK');
