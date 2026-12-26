import assert from 'node:assert/strict';
import {
  evaluateProfileShield,
  fieldChoices,
  fieldHas,
  fieldRecords,
  fieldWeatherName,
  fieldWeatherSlug
} from './battle-field-profiles.ts';

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

assert.equal(fieldWeatherSlug('sun'), 'sole-cocente');
assert.equal(fieldWeatherName('snow'), 'Neve');
assert.equal(fieldWeatherSlug('custom'), 'custom');

const state = deepFreeze({
  round: 2,
  terrainSuppressed: false,
  effects: {
    f1: { team: 'blu', fieldRule: { effect: 'terrain', terrain: 'grass' } },
    f2: { team: 'blu', protectedKey: 'p:2', fieldRule: { effect: 'room' } },
    f3: { team: '', fieldRule: { effect: 'weather' } }
  },
  combatEffects: {
    'p:1': {
      profileShield: {
        round: 2,
        contactId: 'c1',
        rule: { reduction: 2, damageRequiresPriority: true, negateAdded: true, addedRequiresReaction: true }
      }
    }
  }
});
assert.equal(fieldRecords(state, 'terrain', { key: 'p:1', team: 'blu' }).length, 1);
assert.equal(fieldHas(state, 'room', { key: 'p:1', team: 'blu' }), false);
assert.equal(fieldHas(state, 'room', { key: 'p:2', team: 'blu' }), true);
assert.equal(fieldHas(state, 'weather', { key: 'p:9', team: 'rosso' }), true);
assert.equal(fieldHas({ ...state, terrainSuppressed: true }, 'terrain', { key: 'p:1', team: 'blu' }), false);

assert.deepEqual(
  fieldChoices(deepFreeze({
    mechanicsProfile: {
      mechanics: [
        { kind: 'field', effect: 'terrain', terrain: 'grass', requiresEnvironment: true },
        { kind: 'leechSeed' },
        { kind: 'fieldRemove', scope: 'userAndUserSide' }
      ]
    }
  })),
  {
    environment: 'L’ambiente permette questo meteo',
    healing: 'Attiva la cura del lato · 1 Volontà',
    seed: 'Attiva Parassiseme · 1 Volontà',
    removeGlobalTerrain: 'Conferma rimozione del terreno globale'
  }
);

assert.deepEqual(
  evaluateProfileShield(state, 'p:1', { properties_text: 'Precedenza', reaction: 'Reazione 3' }),
  { reduction: 2, negate: true, contactId: 'c1' }
);
assert.deepEqual(
  evaluateProfileShield(state, 'p:1', { properties_text: '' }),
  { reduction: 0, negate: false, contactId: 'c1' }
);
assert.deepEqual(
  evaluateProfileShield(state, 'p:1', { slug: 'feint', properties_text: 'Precedenza' }),
  { reduction: 0, negate: false }
);
assert.deepEqual(
  evaluateProfileShield(state, 'p:1', { mechanicsProfile: { mechanics: [{ kind: 'pierceBattleProtection', layers: ['shield'] }] } }),
  { reduction: 0, negate: false }
);
