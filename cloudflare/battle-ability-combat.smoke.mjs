import assert from 'node:assert/strict';
import {
  lowHpAbility,
  sheerForceAvailable,
  ripenDice,
  applyRivalryStrength,
  damageAbilityDice,
  damageAbilityAdjustment,
  passiveAbilityStats,
  isWeatherDamageBlocked,
  isCriticalBlocked,
} from './battle-ability-combat.ts';

assert.equal(lowHpAbility({abilities:['blaze']},{type:'Fuoco'}),'Aiutofuoco');
assert.equal(lowHpAbility({abilities:['blaze']},{type:'Acqua'}),null);

assert.equal(sheerForceAvailable({
  move:{category:'Fisica'},
  rules:{slug:'flare-blitz'},
  pokemon:{abilities:['sheer-force']},
  sheerForceCatalog:['flare-blitz'],
}),true);
assert.equal(sheerForceAvailable({
  move:{category:'Fisica'},
  rules:{slug:'flare-blitz',fixedDamage:2},
  pokemon:{abilities:['sheer-force']},
  sheerForceCatalog:['flare-blitz'],
}),false);

assert.equal(ripenDice({slug:'pluck'},{abilities:['ripen']},{heldItemName:'Baccacedro'}),2);

const boosted=applyRivalryStrength({gender:'M',stats:{str:4},abilities:['rivalry']},{gender:'Maschio'});
assert.equal(boosted.stats.str,5);
const lowered=applyRivalryStrength({gender:'M',stats:{str:4},abilities:['rivalry']},{gender:'F'});
assert.equal(lowered.stats.str,3);

assert.deepEqual(
  damageAbilityDice({
    weather:'tempesta-di-sabbia',
    move:{type:'Roccia',category:'Fisica',sheerForce:true},
    rules:{properties_text:'Contraccolpo'},
    attacker:{types:'Roccia',abilities:['adaptability','sand-force','reckless']},
  }),
  {adattabilita:1,temerarieta:2,silicoforza:1,Forzabruta:2}
);

assert.deepEqual(
  damageAbilityAdjustment({
    move:{type:'Fuoco',category:'Fisica'},
    rules:{},
    target:{hpCurrent:10,hpMax:10,abilities:['fluffy','multiscale']},
    effect:1,
    enemy:true,
  }),
  {Morbidone:0,Multisquame:-1}
);

const stats=passiveAbilityStats({
  weather:'sole-cocente',
  terrain:'electric',
  pokemon:{hpCurrent:4,hpMax:8,stats:{str:3,dex:5,vit:2,spe:4,ins:2},abilities:['chlorophyll','quark-drive','anger-shell']},
});
assert.equal(stats.dex,2);
assert.equal(stats.defense,-1);

assert.equal(isWeatherDamageBlocked({abilities:['sand-veil']},'tempesta-di-sabbia'),true);
assert.equal(isWeatherDamageBlocked({abilities:['sand-veil']},'grandine'),false);
assert.equal(isCriticalBlocked({abilities:['shell-armor']}),true);
