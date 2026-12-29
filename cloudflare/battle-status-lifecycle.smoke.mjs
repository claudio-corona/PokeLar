import assert from 'node:assert/strict';
import {
  computeStatusDamage,
  isStatusImmune,
  isWeatherDamageBlocked,
  planEndRoundEffects,
  planRecoverStatus,
} from './battle-status-lifecycle.ts';

// 1. isStatusImmune
assert.equal(isStatusImmune({ hpCurrent: 10, types: 'fire' }, 'burn'), true);
assert.equal(isStatusImmune({ hpCurrent: 10, types: 'fire', ignoreStatusImmunity: true }, 'burn'), false);
assert.equal(isStatusImmune({ hpCurrent: 10, types: 'steel' }, 'toxic'), true);
assert.equal(isStatusImmune({ hpCurrent: 10, types: 'steel', ignorePoisonImmunity: true }, 'toxic'), false);
assert.equal(isStatusImmune({ hpCurrent: 10, types: 'normal', abilities: ['insonnia'] }, 'sleep'), true);
assert.equal(isStatusImmune({ hpCurrent: 10, types: 'normal', abilities: ['comatose'] }, 'paralysis'), true);
assert.equal(isStatusImmune({ hpCurrent: 10, types: 'normal' }, 'burn'), false);

// 2. computeStatusDamage & isWeatherDamageBlocked
assert.equal(computeStatusDamage('burn', 0) >= 0, true);
assert.equal(computeStatusDamage('toxic', 2) > computeStatusDamage('toxic', 0), true);
assert.equal(isWeatherDamageBlocked({ hpCurrent: 10, abilities: ['overcoat'] }, 'tempesta-di-sabbia'), true);
assert.equal(isWeatherDamageBlocked({ hpCurrent: 10, abilities: ['sand-rush'] }, 'tempesta-di-sabbia'), true);
assert.equal(isWeatherDamageBlocked({ hpCurrent: 10, abilities: ['ice-body'] }, 'grandine'), true);
assert.equal(isWeatherDamageBlocked({ hpCurrent: 10, abilities: [] }, 'grandine'), false);

// 3. planEndRoundEffects: poison heal, sandstorm damage, healer options, ongoing damage
const state = {
  round: 2,
  weather: 'sandstorm',
  participants: {
    p1: { key: 'p1', name: 'Gliscor', team: 'A', active: true, pokemonId: 1 },
    p2: { key: 'p2', name: 'Chansey', team: 'A', active: true, pokemonId: 2 },
    e1: { key: 'e1', name: 'Pikachu', team: 'B', active: true, pokemonId: 3 },
  },
  conditions: {
    p1: { poison: { poisonHealRounds: 2 } },
  },
  combatEffects: {
    e1: { ongoingDamage: { dice: 2, remaining: 1 } },
  },
};
const cards = {
  1: { dbId: 1, hpCurrent: 8, hpMax: 10, types: 'ground/flying', abilities: ['poison-heal'], statusCondition: 'Avvelenamento' },
  2: { dbId: 2, hpCurrent: 12, hpMax: 12, types: 'normal', abilities: ['healer'], statusCondition: '' },
  3: { dbId: 3, hpCurrent: 6, hpMax: 10, types: 'electric', abilities: [], statusCondition: 'Paralisi' },
};
const res = planEndRoundEffects({
  state,
  cardsByPokemonId: cards,
  ongoingRoller: () => [5, 2],
});
const gliscor = res.results.find((r) => r.key === 'p1');
assert.equal(gliscor.healing, 1);
assert.deepEqual(gliscor.cures, ['poison']);
assert.equal(gliscor.nextStatusCondition, '');
assert.equal(res.nextConditions.p1.poison.poisonHealRounds, 3);

const pika = res.results.find((r) => r.key === 'e1');
assert.equal(pika.effects['Danno continuato'], 1);
assert.equal(pika.effects['tempesta-di-sabbia'], 1);
assert.equal(pika.netHpDelta, -2);
assert.equal(res.nextCombatEffects.e1.ongoingDamage, undefined);

assert.equal(res.nextCombatEffects.p2.healerRound, 3);
assert.equal(res.nextCombatEffects.p2.healerOptions['p1|poison'], 'Gliscor · Avvelenamento');

// 4. planEndRoundEffects: Bad Dreams + Magic Guard immunity
const bdRes = planEndRoundEffects({
  state: {
    round: 1,
    participants: {
      d1: { key: 'd1', name: 'Darkrai', team: 'A', active: true, pokemonId: 10 },
      s1: { key: 's1', name: 'Snorlax', team: 'B', active: true, pokemonId: 11 },
      m1: { key: 'm1', name: 'Alakazam', team: 'B', active: true, pokemonId: 12 },
    },
  },
  cardsByPokemonId: {
    10: { dbId: 10, hpCurrent: 10, types: 'dark', abilities: ['bad-dreams'] },
    11: { dbId: 11, hpCurrent: 10, types: 'normal', statusCondition: 'Sonno' },
    12: { dbId: 12, hpCurrent: 10, types: 'psychic', abilities: ['magic-guard'], statusCondition: 'Sonno' },
  },
});
assert.equal(bdRes.results.find((r) => r.key === 's1').effects.Sogniamari, 1);
assert.equal(bdRes.results.find((r) => r.key === 'm1'), undefined);

// 5. planRecoverStatus: early-bird sleep, nightmare fail, attraction turn-only
const recState = {
  round: 2,
  turnSequence: 1,
  activeKey: 'p1',
  pending: {},
  participants: { p1: { key: 'p1', name: 'Kangaskhan', team: 'A', active: true, pokemonId: 5, trainerId: 7 } },
  conditions: { p1: { sleep: { origin: 'Sonnifero', successes: 0 } } },
  closeout: { 5: { nightmare: true } },
};
const eb = planRecoverStatus({
  state: recState,
  participant: recState.participants.p1,
  pokemon: { dbId: 5, hpCurrent: 8, abilities: ['early-bird'], statusCondition: 'Sonno' },
  condition: 'sleep',
  pool: 2,
  faces: [5, 6],
});
assert.equal(eb.ok, true);
assert.equal(eb.target, 2);
assert.equal(eb.cleared, true);
assert.equal(eb.nextCloseout['5'].nightmare, undefined);

const nightFail = planRecoverStatus({
  state: recState,
  participant: recState.participants.p1,
  pokemon: { dbId: 5, hpCurrent: 8, abilities: [], statusCondition: 'Sonno' },
  condition: 'sleep',
  pool: 2,
  faces: [1, 2],
});
assert.equal(nightFail.ok, true);
assert.equal(nightFail.cleared, false);
assert.equal(nightFail.nightmareDamage, 1);
assert.equal(nightFail.event.countsAction, true);

const attrState = {
  ...recState,
  conditions: { p1: { attraction: {} } },
};
const attrOk = planRecoverStatus({
  state: attrState,
  participant: attrState.participants.p1,
  pokemon: { dbId: 5, hpCurrent: 8, statusCondition: 'Innamoramento' },
  condition: 'attraction',
  pool: 3,
  faces: [4, 5, 6],
});
assert.equal(attrOk.ok, true);
assert.equal(attrOk.clearTurnOnly, true);
assert.equal(attrOk.nextConditions.p1.attraction.clearTurn, 1);

console.log('battle-status-lifecycle smoke OK');
