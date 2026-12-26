import assert from 'node:assert/strict';
import {
  validateCatalogMoveRule,
  applyCatalogMoveProfile,
  catalogDamagePool,
  catalogHitDice,
  checkCatalogMoveUsage,
  checkCatalogReaction,
  piercesBattleProtection,
} from './battle-catalog-moves.ts';

// Rule validation
assert.equal(validateCatalogMoveRule({
  kind:'catalogMove',
  category:'Fisica',
  moveType:'Fuoco',
  accuracy:'Forza + Rissa',
  damage:'Forza + 3',
  properties:'Contatto',
  reaction:'',
  power:'3',
  penalty:0,
}).ok,true);
assert.equal(validateCatalogMoveRule({kind:'catalogMove',category:'Magic'}).ok,false);
assert.equal(validateCatalogMoveRule({kind:'dynamicDamagePool',source:'halfTargetHp',requiresTwoHp:true}).ok,true);
assert.equal(validateCatalogMoveRule({kind:'dynamicDamagePool',source:'userRank',requiresTwoHp:true}).ok,false);
assert.equal(validateCatalogMoveRule({kind:'battleDamageDice',source:'hitsTaken',amount:2,maximum:8}).ok,true);
assert.equal(validateCatalogMoveRule({kind:'battleDamageDice',source:'hitsTaken',amount:2,maximum:2}).ok,false);
assert.equal(validateCatalogMoveRule({kind:'pierceBattleProtection',layers:['shield','forceField']}).ok,true);
assert.equal(validateCatalogMoveRule({kind:'shieldContact',condition:'burn'}).ok,true);

// Profile application & physical shell override
const rules={mechanicsProfile:{mechanics:[{
  kind:'catalogMove',
  category:'Speciale',
  moveType:'Acqua',
  accuracy:'Speciale + Rissa',
  damage:'Speciale + 4',
  power:'4',
}]}};
const shell=applyCatalogMoveProfile({name:'Giroguscio',closeoutPhysicalShell:true},rules);
assert.equal(shell.category,'Fisica');
assert.equal(shell.damageFormula,'Forza + 4');

// Damage pool
assert.deepEqual(catalogDamagePool({source:'userRank'},{rank:'Asso'},null),{ok:true,pool:10});
assert.deepEqual(catalogDamagePool({source:'halfTargetHp',requiresTwoHp:true},null,{hpCurrent:7}),{ok:true,pool:3});
assert.equal(catalogDamagePool({source:'halfTargetHp',requiresTwoHp:true},null,{hpCurrent:1}).ok,false);

// Hit dice
assert.equal(
  catalogHitDice(
    {round:2,participants:{p1:{key:'p1',pokemonId:10},p2:{key:'p2',pokemonId:20}},combatEffects:{p1:{damageTaken:{round:2,count:3}}}},
    {source:'hitsTaken',amount:2,maximum:8},
    {dbId:10},
    {dbId:20}
  ),
  6
);

// Usage window
assert.equal(
  checkCatalogMoveUsage(
    {round:2,firstPokemonRound:{'10':1}},
    {mechanicsProfile:{mechanics:[{kind:'usageWindow',window:'entryRound'}]}},
    {key:'p1',pokemonId:10}
  ).ok,
  false
);
assert.equal(
  checkCatalogMoveUsage(
    {round:3,catalogMoveRounds:{'10':{'giga-impact':2}}},
    {slug:'giga-impact',mechanicsProfile:{mechanics:[{kind:'usageWindow',window:'skipPreviousRound'}]}},
    {key:'p1',pokemonId:10}
  ).ok,
  false
);

// Reaction & pierce
assert.equal(
  checkCatalogReaction(
    {mechanicsProfile:{mechanics:[{kind:'attackReactionOnly'}]}},
    {pending:{a1:{key:'p2',kind:'move',move:{category:'Fisica'}}},participants:{p2:{team:'B'}}},
    {team:'A'},
    ['p2'],
    'a1'
  ).ok,
  true
);
assert.equal(
  piercesBattleProtection({mechanicsProfile:{mechanics:[{kind:'pierceBattleProtection',layers:['shield']}]}},'shield'),
  true
);
assert.equal(
  piercesBattleProtection({mechanicsProfile:{mechanics:[{kind:'pierceBattleProtection',layers:['shield']}]}},'forceField'),
  false
);
for(const [i,rank] of ['Principiante','Rookie','Intermedio','Advanced','Esperto','Ace','Maestro','Campione'].entries()){
  assert.equal(catalogDamagePool({source:'userRank'},{rank},null).pool,[1,2,4,6,8,10,10,10][i]);
}
