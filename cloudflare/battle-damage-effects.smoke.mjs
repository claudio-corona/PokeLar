import assert from 'node:assert/strict';
import {
  damageEffectDice,
  applyWeatherEffect,
  planLegacyMoveEffect,
} from './battle-damage-effects.ts';

const dice=damageEffectDice({
  state:{
    combatEffects:{p1:{flashFire:true,helpDamage:true,closePhysicalDice:true}},
    effects:{t1:{key:'t1',kind:'Terreno',name:'Campo Elettrico',rounds:4,team:'',secret:false}},
  },
  weather:'sole-cocente',
  sourceKey:'p1',
  move:{type:'Fuoco',category:'Fisica',fieldBreakDice:1},
  rules:{slug:'weather-ball'},
  attacker:{
    hpCurrent:2,
    hpMax:8,
    abilities:['flash-fire','blaze'],
    alliedAbilities:{'power-spot':true},
  },
  isClosePhysical:true,
});
assert.deepEqual(dice,{
  Breccia:1,
  pallaClima:2,
  fuocardore:1,
  altruismo:2,
  Danzavittoria:1,
  Aiutofuoco:2,
  'Fonte Energetica':1,
});

// Aura Break reversal
assert.equal(
  damageEffectDice({
    state:{},
    weather:null,
    sourceKey:'p1',
    move:{type:'Folletto',category:'Speciale'},
    rules:{},
    attacker:{abilities:['fairy-aura'],fieldAbilities:{'aura-break':true}},
  }).Aurafolletto,
  -2
);

// Extreme weather cannot be overridden by normal weather
const blocked=applyWeatherEffect({
  state:{effects:{w:{key:'w',kind:'Meteo',name:'Desertico',rounds:null,team:'',secret:false}}},
  currentWeather:'desertico',
  weatherName:'Pioggia',
  rounds:4,
  owner:null,
});
assert.equal(blocked.applied,false);

const replaced=applyWeatherEffect({
  state:{effects:{w:{key:'w',kind:'Meteo',name:'Sole Cocente',rounds:4,team:'',secret:false}}},
  currentWeather:'sole-cocente',
  weatherName:'Pioggia',
  rounds:4,
  owner:'p1',
});
assert.equal(replaced.applied,true);
assert.equal(replaced.nextEffects['managed-weather'].name,'Pioggia');

// Legacy move effects (protect, reflect, trick-room, helping-hand)
const baseState={round:2,effects:{},combatEffects:{}};
const prot=planLegacyMoveEffect({
  state:{...baseState,pending:{m1:{kind:'move',targets:['p1']}}},
  reactionTo:'m1',
  rules:{slug:'protect',name_it:'Protezione'},
  source:{key:'p1',team:'A'},
  target:{key:'p2',team:'B'},
});
assert.equal(prot.nextState.pending.m1.shields.p1,'Protezione');

const suppr=planLegacyMoveEffect({
  state:{...baseState,terrainSuppressed:true},
  rules:{slug:'reflect',name_it:'Riflesso'},
  source:{key:'p1',team:'A'},
  target:{key:'p2',team:'B'},
});
assert.match(suppr.note,/Zeroformazione/);

const help=planLegacyMoveEffect({
  state:baseState,
  rules:{slug:'helping-hand',name_it:'Altruismo'},
  source:{key:'p1',team:'A'},
  target:{key:'p3',team:'A'},
});
assert.equal(help.nextState.combatEffects.p3.helpDamage,true);
assert.equal(help.nextState.combatEffects.p3.helpAccuracy,true);
