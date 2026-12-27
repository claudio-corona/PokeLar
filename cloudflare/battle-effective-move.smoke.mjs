import assert from 'node:assert/strict';
import {
  resolveEffectiveMove,
  weightAbilityDice,
  absorbsDamageByAbility,
} from './battle-effective-move.ts';

// Pixilate converts Normal to Fairy
const pix=resolveEffectiveMove({
  state:{},
  move:{type:'Normale',category:'Speciale'},
  rules:{slug:'hyper-voice'},
  attacker:{abilities:['pixilate']},
});
assert.equal(pix.type,'fairy');

// Pixilate grants +1 die when already Fairy
const pixSame=resolveEffectiveMove({
  state:{},
  move:{type:'Folletto',category:'Speciale'},
  rules:{slug:'moonblast'},
  attacker:{abilities:['pixilate']},
});
assert.deepEqual(pixSame.abilityTypeDice,{Pellefolletto:1});

// Weather Ball
assert.equal(
  resolveEffectiveMove({
    state:{weather:'pioggia'},
    move:{type:'Normale',category:'Speciale'},
    rules:{slug:'weather-ball'},
    attacker:{},
  }).type,
  'water'
);

// Liquid Voice on sound move
assert.equal(
  resolveEffectiveMove({
    state:{},
    move:{type:'Normale',category:'Speciale'},
    rules:{properties_text:'Sonora'},
    attacker:{abilities:['liquid-voice']},
  }).type,
  'water'
);

// Long Reach sets abilityRanged
assert.equal(
  resolveEffectiveMove({
    state:{},
    move:{type:'Erba',category:'Fisica'},
    rules:{},
    attacker:{abilities:['long-reach']},
  }).abilityRanged,
  true
);

// Weight ability dice
assert.deepEqual(
  weightAbilityDice({slug:'heavy-slam'},{weightKg:100,abilityWeight:220,abilities:['heavy-metal']},{weightKg:50}),
  {ok:true,dice:3}
);
assert.equal(
  weightAbilityDice({slug:'heavy-slam'},{weightKg:100,abilities:['heavy-metal']},{weightKg:50}).ok,
  false
);

// Absorbing abilities
assert.equal(absorbsDamageByAbility('Assorbacqua'),true);
assert.equal(absorbsDamageByAbility('Levitazione'),false);
