import assert from 'node:assert/strict';
import {
  canUseStockpileFollowup,
  planV6StockpileMove,
} from './battle-v6-stockpile.ts';

const pA = {key: 'a1', team: 'A', pokemonId: 1, active: true};
const pB = {key: 'b1', team: 'B', pokemonId: 2, active: true};

const baseState = {
  round: 1,
  participants: {a1: pA, b1: pB},
  combatEffects: {},
  statEffects: {},
  healing: {},
  v6Actions: {},
};

// 1. spit-up / swallow blocked before stockpile
assert.equal(canUseStockpileFollowup(baseState, 'a1', 'spit-up').ok, false);
assert.equal(canUseStockpileFollowup(baseState, 'a1', 'swallow').ok, false);
assert.equal(canUseStockpileFollowup(baseState, 'a1', 'stockpile').ok, true);

// 2. stockpile sets boolean flag and raises defense / specialDefense by +1
const st1 = planV6StockpileMove({
  slug: 'stockpile',
  state: baseState,
  actionId: 'act-1',
  source: pA,
  cardsByPokemonId: {1: {hpCurrent: 6, hpMax: 10, willCurrent: 2}},
});
assert.equal(st1.status, 'applied');
assert.equal(st1.stockpileAfter, true);
assert.equal(st1.nextCombatEffects.a1.stockpile, true);
assert.equal(st1.nextStatEffects.a1.defense.up, 1);
assert.equal(st1.nextStatEffects.a1.specialDefense.up, 1);
assert.equal(st1.willSpend, null);

// 3. Duplicate stockpile while active is noop (not 2x/3x stack like main-series!)
const stDup = planV6StockpileMove({
  slug: 'stockpile',
  state: {...baseState, combatEffects: st1.nextCombatEffects, statEffects: st1.nextStatEffects},
  actionId: 'act-2',
  source: pA,
  cardsByPokemonId: {1: {hpCurrent: 6, hpMax: 10, willCurrent: 2}},
});
assert.equal(stDup.status, 'noop');

// 4. spit-up consumes stockpile, applies -1 def/-1 spDef, does NOT spend Will or deal flat dmg
const sp = planV6StockpileMove({
  slug: 'spit-up',
  state: {...baseState, combatEffects: st1.nextCombatEffects, statEffects: st1.nextStatEffects},
  actionId: 'act-sp',
  source: pA,
  cardsByPokemonId: {1: {hpCurrent: 6, hpMax: 10, willCurrent: 2}},
});
assert.equal(sp.status, 'applied');
assert.equal(sp.stockpileAfter, false);
assert.equal(sp.nextCombatEffects.a1.stockpile, undefined);
assert.equal(sp.nextStatEffects.a1.defense.down, -1);
assert.equal(sp.nextStatEffects.a1.specialDefense.down, -1);
assert.equal(sp.willSpend, null);
assert.equal(sp.healing, null);

// 5. Duplicate spit-up action id is noop
const spDup = planV6StockpileMove({
  slug: 'spit-up',
  state: {...baseState, combatEffects: st1.nextCombatEffects, v6Actions: sp.nextV6Actions},
  actionId: 'act-sp',
  source: pA,
  cardsByPokemonId: {1: {hpCurrent: 6, hpMax: 10, willCurrent: 2}},
});
assert.equal(spDup.status, 'noop');

// 6. spit-up without stockpile returns error
assert.equal(planV6StockpileMove({
  slug: 'spit-up',
  state: baseState,
  actionId: 'act-sp-err',
  source: pA,
  cardsByPokemonId: {1: {hpCurrent: 6, hpMax: 10, willCurrent: 2}},
}).status, 'error');

// 7. swallow requires activateHealing, spends 1 Will, heals 5 PS (complete), Snatch-aware, clears stockpile
const swNoop = planV6StockpileMove({
  slug: 'swallow',
  state: {...baseState, combatEffects: st1.nextCombatEffects, statEffects: st1.nextStatEffects},
  actionId: 'act-sw-noop',
  source: pA,
  cardsByPokemonId: {1: {hpCurrent: 4, hpMax: 10, willCurrent: 2}},
  activateHealing: false,
});
assert.equal(swNoop.status, 'noop');

const swNoWill = planV6StockpileMove({
  slug: 'swallow',
  state: {...baseState, combatEffects: st1.nextCombatEffects, statEffects: st1.nextStatEffects},
  actionId: 'act-sw-nw',
  source: pA,
  cardsByPokemonId: {1: {hpCurrent: 4, hpMax: 10, willCurrent: 0}},
  activateHealing: true,
});
assert.equal(swNoWill.status, 'error');

const swOk = planV6StockpileMove({
  slug: 'swallow',
  state: {...baseState, combatEffects: st1.nextCombatEffects, statEffects: st1.nextStatEffects},
  actionId: 'act-sw',
  source: pA,
  cardsByPokemonId: {
    1: {hpCurrent: 4, hpMax: 10, willCurrent: 1},
    2: {hpCurrent: 2, hpMax: 10},
  },
  activateHealing: true,
  stolenHealKey: 'b1',
});
assert.equal(swOk.status, 'applied');
assert.equal(swOk.willSpend.spentLast, true);
assert.equal(swOk.recipientKey, 'b1');
assert.equal(swOk.healing.delta, 5);
assert.equal(swOk.stockpileAfter, false);
assert.equal(swOk.nextStatEffects.a1.defense.down, -1);
assert.equal(swOk.nextStatEffects.a1.specialDefense.down, -1);

// 8. Input immutability
assert.deepEqual(baseState.combatEffects, {});
assert.deepEqual(baseState.statEffects, {});
assert.deepEqual(baseState.v6Actions, {});

console.log('battle-v6-stockpile smoke OK');
