import assert from 'node:assert/strict';
import {
  COMMANDER_STAT_KEYS,
  getActiveShield,
  planCommanderScan,
  planPairCommander,
  planReleaseCommander,
  planShieldAttempt,
  planSynchronize,
} from './battle-commander-and-shields.ts';

// 1. getActiveShield
const shieldState = {
  round: 3,
  combatEffects: {
    p1: { shield: { round: 3, name: 'Protezione' } },
    p2: { shield: { round: 2, name: 'Individua' } },
  },
};
assert.equal(getActiveShield({ state: shieldState, targetKey: 'p1', rules: { slug: 'tackle' } }), 'Protezione');
assert.equal(getActiveShield({ state: shieldState, targetKey: 'p1', rules: { slug: 'feint' } }), null);
assert.equal(getActiveShield({ state: shieldState, targetKey: 'p1', rules: { slug: 'sonic-boom' } }), null);
assert.equal(getActiveShield({ state: shieldState, targetKey: 'p2', rules: { slug: 'tackle' } }), null);
assert.equal(
  getActiveShield({ state: shieldState, pending: { shields: { p2: 'Scudo Reale' } }, targetKey: 'p2', rules: { slug: 'tackle' } }),
  'Scudo Reale',
);

// 2. planShieldAttempt (non-shield, streak 0, duplicate round error, consecutive streak)
const nonShield = planShieldAttempt({ state: { round: 1, participants: { a: { key: "a", team: "A", active: true, pokemonId: 1 }, b: { key: "b", team: "B", active: true, pokemonId: 2 } } }, key: 'p1', rules: { slug: 'tackle' } });
assert.equal(nonShield.ok, true);
assert.equal(nonShield.penaltyDice, 0);

const first = planShieldAttempt({ state: { round: 1 }, key: 'p1', rules: { slug: 'protect' } });
assert.equal(first.ok, true);
assert.equal(first.penaltyDice, 0);

const dup = planShieldAttempt({ state: { round: 1, combatEffects: first.nextCombatEffects }, key: 'p1', rules: { slug: 'detect' } });
assert.equal(dup.ok, false);
assert.equal(dup.code, 'already_used_round');

const second = planShieldAttempt({ state: { round: 2, combatEffects: first.nextCombatEffects }, key: 'p1', rules: { slug: 'detect' } });
assert.equal(second.ok, true);
assert.equal(second.penaltyDice, 2);

const third = planShieldAttempt({
  state: { round: 3, combatEffects: second.nextCombatEffects },
  key: 'p1',
  rules: { slug: 'custom', mechanicsProfile: { mechanics: [{ kind: 'shieldProfile' }] } },
});
assert.equal(third.ok, true);
assert.equal(third.penaltyDice, 4);

const reset = planShieldAttempt({ state: { round: 5, combatEffects: third.nextCombatEffects }, key: 'p1', rules: { slug: 'protect' } });
assert.equal(reset.ok, true);
assert.equal(reset.penaltyDice, 0);

// 3. planCommanderScan: single Dondozo auto-pairs
const singleState = {
  round: 1,
  sceneBattleId: 42,
  participants: {
    t1: { key: 't1', name: 'Tatsugiri', team: 'A', active: true, pokemonId: 1 },
    d1: { key: 'd1', name: 'Dondozo', team: 'A', active: true, pokemonId: 2 },
    e1: { key: 'e1', name: 'Nemico', team: 'B', active: true, pokemonId: 3 },
  },
  combatEffects: {},
};
const cards = {
  1: { dbId: 1, dexNumber: 978, hpCurrent: 8, abilities: ['torre-di-comando'] },
  2: { dbId: 2, dexNumber: '#977', hpCurrent: 12, abilities: ['unaware'], battleProfile: {} },
  3: { dbId: 3, dexNumber: 977, hpCurrent: 12, abilities: ['unaware'], battleProfile: {} },
};
const singleSnap = JSON.stringify(singleState);
const scanned = planCommanderScan({ state: singleState, cardsByPokemonId: cards, scoped: true, battleExists: true });
assert.equal(scanned.messages.length, 1);
assert.equal(scanned.messages[0], 'Tatsugiri · Torre di Comando · Dondozo');
assert.equal(scanned.nextCombatEffects.t1.commanderTarget, 'd1');
assert.equal(scanned.nextCombatEffects.d1.commanderBlocked, true);
for (const stat of COMMANDER_STAT_KEYS) {
  assert.equal(scanned.nextCombatEffects.d1.abilityStats.commander[stat], 2);
}
assert.deepEqual(scanned.profileWrites, [{ dbId: 2, battleProfile: { commanderScene: 42 } }]);
assert.equal(JSON.stringify(singleState), singleSnap, 'Input state must not mutate');

// 4. planCommanderScan: multiple Dondozo offers commanderOptions
const multiState = {
  ...singleState,
  participants: {
    ...singleState.participants,
    d2: { key: 'd2', name: 'Dondozo 2', team: 'A', active: true, pokemonId: 4 },
  },
};
const multiCards = {
  ...cards,
  4: { dbId: 4, dexNumber: 977, hpCurrent: 10, abilities: ['oblivious'], battleProfile: {} },
};
const multiRes = planCommanderScan({ state: multiState, cardsByPokemonId: multiCards });
assert.equal(multiRes.messages.length, 0);
assert.deepEqual(multiRes.nextCombatEffects.t1.commanderOptions, { d1: 'Dondozo', d2: 'Dondozo 2' });

// 5. planPairCommander scoped error checks
const err404 = planPairCommander({
  state: singleState,
  commanderKey: 't1',
  dondozoKey: 'd1',
  cardsByPokemonId: cards,
  scoped: true,
  battleExists: false,
});
assert.equal(err404.ok, false);
assert.equal(err404.code, 404);

const errTeam = planPairCommander({
  state: singleState,
  commanderKey: 't1',
  dondozoKey: 'e1',
  cardsByPokemonId: cards,
  scoped: true,
  battleExists: true,
});
assert.equal(errTeam.ok, false);
assert.equal(errTeam.code, 409);

const errScene = planPairCommander({
  state: singleState,
  commanderKey: 't1',
  dondozoKey: 'd1',
  cardsByPokemonId: { ...cards, 2: { ...cards[2], battleProfile: { commanderScene: 99 } } },
  scoped: true,
  battleExists: true,
});
assert.equal(errScene.ok, false);
assert.equal(errScene.code, 409);

// 6. planReleaseCommander
const released = planReleaseCommander({
  state: singleState,
  battleId: 42,
  cardsByPokemonId: {
    ...cards,
    2: { ...cards[2], battleProfile: { commanderScene: 42, note: 'keep' } },
    3: { ...cards[3], battleProfile: { commanderScene: 99 } },
  },
});
assert.deepEqual(released, [{ dbId: 2, battleProfile: { note: 'keep' } }]);

// 7. Re-exported planSynchronize works cleanly (no duplication)
assert.equal(typeof planSynchronize, 'function');
const syncRes = planSynchronize({
  state: { round: 1, participants: { a: { key: "a", team: "A", active: true, pokemonId: 1 }, b: { key: "b", team: "B", active: true, pokemonId: 2 } } },
  source: { key: 'a', team: 'A', active: true, pokemonId: 1 },
  target: { key: 'b', team: 'B', active: true, pokemonId: 2 },
  sourceCard: { dbId: 1, hpCurrent: 10, hpMax: 10, types: 'normal', abilities: [], statusCondition: '' },
  targetCard: { dbId: 2, hpCurrent: 10, hpMax: 10, types: 'psychic', abilities: ['sincronismo'], statusCondition: '' },
  conditionLabel: 'Paralisi',
});
assert.equal(syncRes.triggered, true);
assert.equal(syncRes.origin, 'Sincronismo');

console.log('battle-commander-and-shields smoke OK');
