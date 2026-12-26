import assert from 'node:assert/strict';
import {
  MOVE_EXTENSION_KINDS,
  addBattleType,
  battleTypeList,
  checkExtensionUser,
  matchesExtensionTarget,
  validateMoveExtension,
  validateOtherAlliesTargets
} from './battle-move-extensions.ts';

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

assert.equal(MOVE_EXTENSION_KINDS.length, 14);
assert.equal(validateMoveExtension({ kind: 'otherAllies' }).status, 'ok');
assert.equal(validateMoveExtension({ kind: 'recipientTypes', types: ['grass'], allActive: true }).status, 'ok');
assert.equal(validateMoveExtension({ kind: 'recipientTypes', types: ['dragon'], allActive: true }).status, 'invalid');
assert.equal(validateMoveExtension({ kind: 'recipientTypes', types: ['electric', 'steel'], includeUser: true }).status, 'ok');
assert.equal(validateMoveExtension({ kind: 'moveSelfDamage', amount: 2 }).status, 'ok');
assert.equal(validateMoveExtension({ kind: 'moveSelfDamage', amount: 1 }).status, 'invalid');
assert.equal(validateMoveExtension({ kind: 'sceneType', mode: 'add', type: 'ghost' }).status, 'ok');
assert.equal(validateMoveExtension({ kind: 'sceneType', mode: 'replace', type: 'ghost' }).status, 'invalid');
assert.equal(validateMoveExtension({ kind: 'sceneBlock', recipients: ['user', 'resolved_target'] }).status, 'ok');
assert.equal(validateMoveExtension({ kind: 'otherAllies', extra: true }).status, 'invalid');

assert.deepEqual(battleTypeList('Fuoco / Volante, Fuoco'), ['fire', 'flying']);
const card = deepFreeze({ dbId: 7, types: 'Acqua / Volante' });
const withExtra = addBattleType(deepFreeze({ moveTypeChanges: { '7': { add: 'grass' } } }), card);
assert.equal(withExtra.types, 'water/flying/grass');
assert.equal(card.types, 'Acqua / Volante');

const curseRules = deepFreeze({ mechanicsProfile: { mechanics: [{ kind: 'forbidUserType', type: 'ghost' }] } });
assert.equal(checkExtensionUser({}, { pokemonId: 1 }, { types: 'Spettro' }, curseRules).status, 'blocked');
assert.equal(checkExtensionUser({}, { pokemonId: 1 }, { types: 'Normale' }, curseRules).status, 'ok');
assert.equal(checkExtensionUser({ moveSoundLocks: { '1': true } }, { pokemonId: 1 }, { types: 'Normale' }, { properties_text: 'Sonora' }).status, 'blocked');

const grassTarget = deepFreeze({ mechanicsProfile: { mechanics: [{ kind: 'recipientTypes', types: ['grass'] }] } });
assert.equal(matchesExtensionTarget(grassTarget, { types: 'Erba/Veleno' }), true);
assert.equal(matchesExtensionTarget(grassTarget, { types: 'Fuoco' }), false);

const allyRules = deepFreeze({ mechanicsProfile: { mechanics: [{ kind: 'otherAllies' }] } });
const allyState = deepFreeze({ participants: { 'p:1': { key: 'p:1', team: 'blu' }, 'p:2': { key: 'p:2', team: 'blu' }, 'p:3': { key: 'p:3', team: 'rosso' } } });
assert.equal(validateOtherAlliesTargets(allyState, { key: 'p:1', team: 'blu' }, ['p:2'], allyRules).status, 'ok');
assert.equal(validateOtherAlliesTargets(allyState, { key: 'p:1', team: 'blu' }, ['p:1'], allyRules).status, 'blocked');
assert.equal(validateOtherAlliesTargets(allyState, { key: 'p:1', team: 'blu' }, ['p:3'], allyRules).status, 'blocked');
