import assert from 'node:assert/strict';
import {planFieldApply} from './battle-field-apply.ts';

const pA = {key: 'a1', team: 'A', pokemonId: 1, active: true};
const pA2 = {key: 'a2', team: 'A', pokemonId: 2, active: true};
const pB = {key: 'b1', team: 'B', pokemonId: 3, active: true};

const baseState = {
  round: 1,
  participants: {a1: pA, a2: pA2, b1: pB},
  effects: {},
  combatEffects: {},
  statEffects: {},
  fieldActions: {},
};

// 1. Aurora Veil requires Snow/Hail
const avFail = planFieldApply({
  state: {...baseState, weather: 'pioggia'},
  pending: {id: 'p1'},
  rules: {
    slug: 'aurora-veil',
    name_it: 'Velaurora',
    mechanicsProfile: {mechanics: [{kind: 'fieldEffect', effect: 'forceField', scope: 'userSide', durationRounds: 4, requiresWeather: ['snow', 'hail']}]},
  },
  source: pA,
  target: pA,
});
assert.equal(avFail.status, 'applied');
assert.match(avFail.summary, /Velaurora richiede neve o grandine/);
assert.equal(avFail.nextEffects['aurora-veil:A'], undefined);

// 2. Grassy Terrain healing spends 1 Will and upgrades existing terrain
const gt1 = planFieldApply({
  state: baseState,
  pending: {id: 'p-gt1'},
  rules: {
    slug: 'grassy-terrain',
    name_it: 'Campo Erboso',
    mechanicsProfile: {mechanics: [{kind: 'fieldEffect', effect: 'terrain', scope: 'userSide', terrain: 'grass', durationRounds: 4}]},
  },
  source: pA,
  target: pA,
  sourceCard: {hpCurrent: 6, willCurrent: 2},
  choices: {healing: false},
});
assert.equal(gt1.status, 'applied');
assert.equal(gt1.willSpends.length, 0);
assert.equal(gt1.nextEffects['managed-terrain'].healingActive, false);
assert.equal(gt1.triggerTerrainConditions, true);

const gtUp = planFieldApply({
  state: {...baseState, effects: gt1.nextEffects},
  pending: {id: 'p-gt2'},
  rules: {
    slug: 'grassy-terrain',
    name_it: 'Campo Erboso',
    mechanicsProfile: {mechanics: [{kind: 'fieldEffect', effect: 'terrain', scope: 'userSide', terrain: 'grass', durationRounds: 4}]},
  },
  source: pA,
  target: pA,
  sourceCard: {hpCurrent: 6, willCurrent: 2},
  choices: {healing: true},
});
assert.equal(gtUp.status, 'applied');
assert.equal(gtUp.willSpends.length, 1);
assert.equal(gtUp.nextEffects['managed-terrain'].healingActive, true);
assert.equal(gtUp.nextEffects['managed-terrain'].team, 'A');

// 3. Court Change (fieldSwap) swaps hazards & barriers between teams
const cc = planFieldApply({
  state: {
    ...baseState,
    effects: {
      'spikes:A': {key: 'spikes:A', kind: 'Pericolo', team: 'A', fieldRule: {effect: 'entryHazard'}},
      'reflect:B': {key: 'reflect:B', kind: 'Barriera', team: 'B', fieldRule: {effect: 'forceField'}},
    },
  },
  pending: {id: 'p-cc'},
  rules: {slug: 'court-change', name_it: 'Cambiocampo', mechanicsProfile: {mechanics: [{kind: 'fieldSwap'}]}},
  source: pA,
  target: pB,
});
assert.equal(cc.status, 'applied');
assert.equal(cc.nextEffects['spikes:B'].team, 'B');
assert.equal(cc.nextEffects['reflect:A'].team, 'A');

// 4. Haze (resetBattleModifiers) clears attributes & abilityStats
const hz = planFieldApply({
  state: {
    ...baseState,
    statEffects: {a1: {str: {up: 2}, defense: {up: 1}}},
    combatEffects: {a1: {abilityStats: {intimidate: -1}, other: true}},
  },
  pending: {id: 'p-hz'},
  rules: {
    slug: 'haze',
    name_it: 'Nube',
    mechanicsProfile: {mechanics: [{kind: 'resetBattleModifiers', scope: 'battlefield', stats: 'attributes'}]},
  },
  source: pA,
  target: pB,
});
assert.equal(hz.status, 'applied');
assert.equal(hz.nextStatEffects.a1.str, undefined);
assert.ok(hz.nextStatEffects.a1.defense);
assert.equal(hz.nextCombatEffects.a1.abilityStats, undefined);
assert.equal(hz.nextCombatEffects.a1.other, true);

// 5. Leech Seed skips Grass target, spends 1 Will & clears oozeSeed on valid target
const lsGrass = planFieldApply({
  state: baseState,
  pending: {id: 'p-ls1'},
  rules: {slug: 'leech-seed', name_it: 'Parassiseme', mechanicsProfile: {mechanics: [{kind: 'leechSeed'}]}},
  source: pA,
  target: pB,
  sourceCard: {hpCurrent: 6, willCurrent: 2},
  targetCard: {hpCurrent: 6, types: 'grass'},
  choices: {seed: true},
});
assert.equal(lsGrass.nextEffects['leech-seed:b1'], undefined);

const lsOk = planFieldApply({
  state: {...baseState, combatEffects: {b1: {oozeSeed: true}}},
  pending: {id: 'p-ls2'},
  rules: {slug: 'leech-seed', name_it: 'Parassiseme', mechanicsProfile: {mechanics: [{kind: 'leechSeed'}]}},
  source: pA,
  target: pB,
  sourceCard: {hpCurrent: 6, willCurrent: 2},
  targetCard: {hpCurrent: 6, types: 'water'},
  choices: {seed: true},
});
assert.equal(lsOk.willSpends.length, 1);
assert.equal(lsOk.nextCombatEffects.b1.oozeSeed, undefined);
assert.ok(lsOk.nextEffects['leech-seed:b1']);

// 6. Spotlight (redirectToAlly) + initiativePlacement (Trick Room override guard)
const spot = planFieldApply({
  state: baseState,
  pending: {id: 'p-spot'},
  rules: {slug: 'spotlight', name_it: 'Riflettore', mechanicsProfile: {mechanics: [{kind: 'redirectToAlly'}]}},
  source: pA,
  target: pA2,
});
assert.equal(spot.nextCombatEffects.a2.redirect.slug, 'spotlight');

assert.equal(planFieldApply({
  state: {...baseState, effects: {'trick-room': {kind: 'Altro'}}},
  pending: {id: 'p-ip'},
  rules: {slug: 'after-you', name_it: 'Cortesia', mechanicsProfile: {mechanics: [{kind: 'initiativePlacement', position: 'first', persistOnSwitch: false}]}},
  source: pA,
  target: pA2,
}).needsDecision, 'placementOverridesRoom');

const ipOk = planFieldApply({
  state: baseState,
  pending: {id: 'p-ip2'},
  rules: {slug: 'after-you', name_it: 'Cortesia', mechanicsProfile: {mechanics: [{kind: 'initiativePlacement', position: 'first', persistOnSwitch: false}]}},
  source: pA,
  target: pA2,
  choices: {placementOverridesRoom: true},
});
assert.equal(ipOk.nextParticipants.a2.turnOrder, -100000);

// 7. baddy-bad / glitzy-glow canonical screen keys
const bb = planFieldApply({
  state: baseState,
  pending: {id: 'p-bb'},
  rules: {
    slug: 'baddy-bad',
    name_it: 'Malosguardo',
    mechanicsProfile: {mechanics: [{kind: 'phaseSix', move: 'baddy-bad'}, {kind: 'fieldEffect', effect: 'forceField', scope: 'userSide', durationRounds: 4, categories: ['physical'], reduction: 1}]},
  },
  source: pA,
  target: pA,
});
assert.ok(bb.nextEffects['reflect:A']);

console.log('battle-field-apply smoke OK');
