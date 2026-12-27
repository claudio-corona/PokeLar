import assert from 'node:assert/strict';
import {
  activeTerrainType,
  screenDamageReduction,
  printedAccuracyPenalty,
  activeShieldName,
  planShieldAttempt,
  opportunityPoolSize,
  reactionWithAbility,
} from './battle-combat-modifiers.ts';

assert.equal(activeTerrainType({effects:{t1:{kind:'Terreno',name:'Campo Erboso'}}}),'grass');
assert.equal(activeTerrainType({terrainSuppressed:true,effects:{t1:{kind:'Terreno',name:'Campo Erboso'}}}),null);

assert.equal(screenDamageReduction({effects:{'reflect:A':{team:'A'}},moveCategory:'Fisica',victimTeam:'A'}),1);
assert.equal(screenDamageReduction({effects:{'reflect:A':{team:'A'}},moveCategory:'Speciale',victimTeam:'A'}),0);
assert.equal(
  screenDamageReduction({
    effects:{f1:{team:'A',fieldRule:{categories:['special'],reduction:2}}},
    moveCategory:'Speciale',
    victimTeam:'A',
  }),
  2
);

assert.equal(printedAccuracyPenalty({weather:'pioggia',rules:{slug:'thunder',accuracy_penalty:'-2'}}),0);
assert.equal(printedAccuracyPenalty({weather:'sole-cocente',rules:{slug:'thunder',accuracy_penalty:'-2'}}),4);
assert.equal(printedAccuracyPenalty({weather:'neve',rules:{slug:'blizzard',accuracy_penalty:'-2'}}),0);

assert.equal(activeShieldName({round:2,combatShield:{round:2,name:'Protezione'},targetKey:'p1',moveSlug:'tackle'}),'Protezione');
assert.equal(activeShieldName({round:2,combatShield:{round:2,name:'Protezione'},targetKey:'p1',moveSlug:'feint'}),null);

assert.deepEqual(planShieldAttempt({round:2,rules:{slug:'protect'},prior:{round:1,streak:1}}),{
  ok:true,
  penalty:4,
  nextPrior:{round:2,streak:2},
});
assert.equal(planShieldAttempt({round:2,rules:{slug:'protect'},prior:{round:2,streak:0}}).ok,false);

assert.equal(opportunityPoolSize({baseDice:2,source:{abilities:['serene-grace']},target:{},enemy:true,isMove:true}),4);
assert.equal(opportunityPoolSize({baseDice:2,source:{abilities:['serene-grace']},target:{abilities:['shield-dust']},enemy:true,isMove:true}),0);
assert.equal(opportunityPoolSize({baseDice:3,source:{},target:{abilities:['wonder-skin']},enemy:true,isMove:true}),1);

assert.equal(
  reactionWithAbility({rules:{slug:'tailwind'},move:{category:'Supporto',type:'Volante'},pokemon:{abilities:['prankster']}}).reaction,
  'Reazione 1'
);
assert.equal(
  reactionWithAbility({rules:{slug:'spore'},move:{category:'Supporto',type:'Erba'},pokemon:{abilities:['mycelium-might','prankster']}}).reaction,
  'Reazione tardiva 1'
);
