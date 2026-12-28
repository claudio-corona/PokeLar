import assert from 'node:assert/strict';
import {
  planCatalogApply,
  planCatalogShieldContact,
  planCatalogStartRound,
} from './battle-catalog-effects.ts';

const baseState = {
  round: 1,
  participants: {
    a1: {key: 'a1', pokemonId: 1, active: true},
    b1: {key: 'b1', pokemonId: 2, active: true},
  },
  catalogDelayedConditions: {},
  combatEffects: {},
};

// 1. Yawn delayedCondition + start_round trigger
const yawn = planCatalogApply({
  state: baseState,
  pending: {key: 'a1', move: {id: 10, slug: 'yawn'}},
  rules: {name_it: 'Sbadiglio', mechanicsProfile: {version: 1, mechanics: [{kind: 'delayedCondition'}]}},
  source: {key: 'a1', pokemonId: 1},
  sourceHpCurrent: 8,
  target: {key: 'b1', pokemonId: 2},
});
assert.equal(yawn.nextCatalogDelayedConditions.b1.due, 2);

// Round 1: not due yet
const r1 = planCatalogStartRound({state: {...baseState, catalogDelayedConditions: yawn.nextCatalogDelayedConditions}});
assert.equal(r1.triggers.length, 0);
assert.ok(r1.nextCatalogDelayedConditions.b1);

// Round 2: triggers sleep
const r2 = planCatalogStartRound({state: {...baseState, round: 2, catalogDelayedConditions: yawn.nextCatalogDelayedConditions}});
assert.equal(r2.triggers.length, 1);
assert.equal(r2.triggers[0].condition, 'Sonno');
assert.equal(r2.nextCatalogDelayedConditions.b1, undefined);

// Switched-out pokemonId mismatch skips trigger
const rSwitched = planCatalogStartRound({
  state: {
    ...baseState,
    round: 2,
    participants: {a1: {key: 'a1', pokemonId: 1, active: true}, b1: {key: 'b1', pokemonId: 99, active: true}},
    catalogDelayedConditions: yawn.nextCatalogDelayedConditions,
  },
});
assert.equal(rSwitched.triggers.length, 0);

// 2. sacrificeUser & healTeamConditions (exceptSleep)
const sac = planCatalogApply({
  state: baseState,
  pending: {key: 'a1', move: {id: 11}},
  rules: {mechanicsProfile: {version: 1, mechanics: [{kind: 'sacrificeUser'}]}},
  source: {key: 'a1', pokemonId: 1},
  sourceHpCurrent: 5,
  target: {key: 'b1', pokemonId: 2},
});
assert.equal(sac.sacrificeUserKey, 'a1');

const healEx = planCatalogApply({
  state: baseState,
  pending: {key: 'a1', move: {id: 12}},
  rules: {mechanicsProfile: {version: 1, mechanics: [{kind: 'healTeamConditions', scope: 'exceptSleep'}]}},
  source: {key: 'a1', pokemonId: 1},
  sourceHpCurrent: 5,
  target: {key: 'b1', pokemonId: 2},
  targetStatusCondition: 'Sonno, Paralisi',
});
assert.equal(healEx.cure.removed, 1);
assert.equal(healEx.cure.afterStatus, 'Sonno');

// 3. Shield contact: Baneful Bunker condition, King's Shield stat, Spiky Shield damage, Magic Guard block, Feint pierce
const shieldCondState = {
  round: 2,
  combatEffects: {b1: {profileShield: {round: 2, name: 'Fortebunker', move: {id: 77}, contact: {condition: 'poison'}}}},
};
const sc = planCatalogShieldContact({
  state: shieldCondState,
  targetKey: 'b1',
  move: {category: 'physical'},
  rules: {slug: 'tackle', properties_text: 'contatto'},
  attacker: {},
});
assert.equal(sc.status, 'condition');
assert.equal(sc.conditionKind, 'poison');
assert.equal(sc.nextCombatEffects.b1.profileShield, undefined);

const scStat = planCatalogShieldContact({
  state: {round: 2, combatEffects: {b1: {profileShield: {round: 2, contact: {stat: 'str'}}}}},
  targetKey: 'b1',
  move: {category: 'physical'},
  rules: {slug: 'tackle', properties_text: 'contatto'},
  attacker: {},
});
assert.equal(scStat.status, 'stat');
assert.equal(scStat.delta, -2);
assert.equal(scStat.label, 'Forza');

const scDmg = planCatalogShieldContact({
  state: {round: 2, combatEffects: {b1: {profileShield: {round: 2, name: 'Agodifesa', contact: {dice: 3}}}}},
  targetKey: 'b1',
  move: {category: 'physical'},
  rules: {slug: 'tackle', properties_text: 'contatto'},
  attacker: {},
  roll: [4, 6, 1],
});
assert.equal(scDmg.status, 'damage');
assert.equal(scDmg.damage, 2);

const scMagicGuard = planCatalogShieldContact({
  state: {round: 2, combatEffects: {b1: {profileShield: {round: 2, contact: {dice: 3}}}}},
  targetKey: 'b1',
  move: {category: 'physical'},
  rules: {slug: 'tackle', properties_text: 'contatto'},
  attacker: {abilities: ['magic-guard']},
  roll: [6, 6, 6],
});
assert.equal(scMagicGuard.status, 'consumed_no_contact');

const scFeint = planCatalogShieldContact({
  state: shieldCondState,
  targetKey: 'b1',
  move: {category: 'physical'},
  rules: {slug: 'feint', properties_text: 'contatto'},
  attacker: {},
});
assert.equal(scFeint.status, 'noop');

console.log('battle-catalog-effects smoke OK');
