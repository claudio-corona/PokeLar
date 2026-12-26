import assert from 'node:assert/strict';
import {
  isTemporarySpecies,
  parseSpeciesEvolution,
  evolutionItemNames,
  normalizeEvolutionGender,
  planEvolutionAbilities,
} from './battle-evolution-helpers.ts';

assert.equal(isTemporarySpecies({name:'Charizard Mega X'}),true);
assert.equal(isTemporarySpecies({name:'Bulbasaur',evolution_json:{temporary:true}}),true);
assert.equal(isTemporarySpecies({name:'Ivysaur'}),false);

const parsed=parseSpeciesEvolution({
  name:'Ivysaur',
  evolution_json:{description:'From: Bulbasaur, level: 16\nTo: Venusaur, level: 32\nTo: Mega Venusaur, item: stone'},
});
assert.equal(parsed.stage,2);
assert.equal(parsed.from.length,1);
assert.equal(parsed.to.length,1);
assert.equal(parsed.to[0].name,'Venusaur');

const structured=parseSpeciesEvolution({
  name:'Pikachu',
  evolution_json:{
    description:'To: Ignored',
    to:[{speciesId:26,conditions:{Item:'Thunder Stone'}}],
  },
});
assert.equal(structured.to[0].speciesId,26);
assert.equal(structured.to[0].conditions.item,'Thunder Stone');
assert.equal(structured.stage,1);

assert.equal(evolutionItemNames('fire-stone').includes('Pietrafocaia'),true);
assert.equal(normalizeEvolutionGender('Femmina'),'female');
assert.equal(normalizeEvolutionGender('m'),'male');
assert.equal(normalizeEvolutionGender('genderless'),null);

const plan=planEvolutionAbilities(
  [{id:1,abilityId:10,name:'Erbaiuto'},{id:2,abilityId:11,name:'Clorofilla'}],
  [{abilityId:10,name:'Overgrow'},{abilityId:12,name:'Forza Solaire'}]
);
assert.equal(plan.retained.length,1);
assert.equal(plan.added.length,1);
assert.equal(plan.removed.length,1);
