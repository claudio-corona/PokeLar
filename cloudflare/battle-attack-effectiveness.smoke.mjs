import assert from 'node:assert/strict';
import {
  breaksAbilityEffects,
  isGroundImmune,
  attackEffectiveness,
} from './battle-attack-effectiveness.ts';

assert.equal(breaksAbilityEffects({abilities:['teravolt']}),true);
assert.equal(breaksAbilityEffects({abilities:['blaze']}),false);

// Soundproof blocks sound move unless Mold Breaker
assert.deepEqual(
  attackEffectiveness({
    move:{type:'Normale',category:'Speciale'},
    target:{types:'Normale',abilities:['soundproof']},
    attacker:{},
    rules:{properties_text:'Sonora'},
  }),
  {modifier:null,immunity:'Antisuono'}
);
assert.equal(
  attackEffectiveness({
    move:{type:'Normale',category:'Speciale'},
    target:{types:'Normale',abilities:['soundproof']},
    attacker:{abilities:['mold-breaker']},
    rules:{properties_text:'Sonora'},
  }).modifier,
  0
);

// Levitate immunity vs Gravity & Mold Breaker
assert.deepEqual(
  attackEffectiveness({
    move:{type:'Terra',category:'Fisica'},
    target:{types:'Elettro',abilities:['levitate']},
    attacker:{},
  }),
  {modifier:null,immunity:'Levitazione'}
);
assert.equal(
  attackEffectiveness({
    move:{type:'Terra',category:'Fisica'},
    target:{types:'Volante',abilities:['levitate'],battleGravity:true,battleGroundVulnerable:true},
    attacker:{},
  }).modifier,
  0
);

// Scrappy & Tinted Lens
assert.equal(
  attackEffectiveness({
    move:{type:'Normale',category:'Fisica'},
    target:{types:'Spettro'},
    attacker:{abilities:['scrappy']},
  }).modifier,
  0
);
assert.equal(
  attackEffectiveness({
    move:{type:'Acqua',category:'Speciale'},
    target:{types:'Erba'},
    attacker:{abilities:['tinted-lens']},
  }).modifier,
  0
);

// Flying Press dual typing & trace
const fp=attackEffectiveness({
  move:{type:'Lotta',category:'Fisica'},
  target:{types:'Erba'},
  attacker:{},
  rules:{slug:'flying-press'},
  captureTrace:true,
});
assert.equal(fp.modifier,1);
assert.equal(fp.typeTrace?.attackLabel,'Lotta');

// Wonder Guard & Tera Shell
assert.equal(
  attackEffectiveness({
    move:{type:'Acqua',category:'Speciale'},
    target:{types:'Coleottero/Spettro',abilities:['wonder-guard']},
    attacker:{},
  }).immunity,
  'Magidifesa'
);
assert.equal(
  attackEffectiveness({
    move:{type:'Lotta',category:'Fisica'},
    target:{types:'Normale',dexNumber:'#1024',hpCurrent:10,hpMax:10,abilities:['tera-shell']},
    attacker:{},
  }).modifier,
  -1
);

// Ground immunity
assert.equal(isGroundImmune({types:'Volante'}),true);
assert.equal(isGroundImmune({types:'Volante',battleGravity:true}),false);
assert.equal(isGroundImmune({types:'Elettro',abilities:['levitate']}),true);
