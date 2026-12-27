import assert from 'node:assert/strict';
import {
  isRemovedPokemonSkill,
  filterRemovedPokemonSkills,
  assertPokemonSkillInput,
  planPokemonSkillCleanup,
  mergeVisiblePokemonSkills,
} from './battle-pokemon-skill-cleanup.ts';

assert.equal(isRemovedPokemonSkill('Empatia'),true);
assert.equal(isRemovedPokemonSkill('Medicina (test)'),true);
assert.equal(isRemovedPokemonSkill('Atletica'),false);
assert.deepEqual(filterRemovedPokemonSkills({Atletica:2,Empatia:1}),{Atletica:2});
assert.equal(assertPokemonSkillInput({Atletica:2,Medicina:1}).ok,false);

// Clean refund plan
const clean=planPokemonSkillCleanup(
  {Atletica:2,Empatia:2,medicine:1},
  {allocated:{skills:{Empatia:1}},pending:{skills:1}}
);
assert.deepEqual(clean.warnings,[]);
assert.equal(clean.refund,3);
assert.equal(clean.skills.Empatia,undefined);
assert.equal(clean.skills.medicine,undefined);
assert.equal(clean.skills.Atletica,2);
assert.equal(clean.state.pending.skills,4);

// Discordant values -> no-op
const conflict=planPokemonSkillCleanup(
  {Empatia:2,empathy:1},
  {pending:{skills:0}}
);
assert.equal(conflict.refund,0);
assert.equal(conflict.skills.Empatia,2);
assert.equal(conflict.warnings.length,1);

// Non-zero master origin -> no-op
const originBlocked=planPokemonSkillCleanup(
  {Medicina:2},
  {baseBreakdown:{skills:{Medicina:{master:1}}}}
);
assert.equal(originBlocked.refund,0);
assert.match(originBlocked.warnings[0],/Origine/);

// Active training blocks cleanup
const trainBlocked=planPokemonSkillCleanup(
  {Atletica:2},
  {training:{phase:'pokemon',pokemonTest:['ins','Empatia']}}
);
assert.match(trainBlocked.warnings[0],/Allenamento/);

// Merge preserves historical hidden skills
const merged=mergeVisiblePokemonSkills(
  {Atletica:2,Empatia:1},
  {Atletica:2},
  {Atletica:3}
);
assert.equal(merged.ok,true);
assert.deepEqual(merged.merged,{Atletica:3,Empatia:1});
