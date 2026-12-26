import assert from 'node:assert/strict';
import {
  HELD_STAT_KEYS,
  applyHeldAddedGroups,
  applyHeldMoveRules,
  areHeldEffectsAllowed,
  collectHeldDecisions,
  extendedHeldValid,
  filterApplicableHeldEffects,
  hasMoveProperty,
  heldBlocksAdded,
  heldBonus,
  heldChanceDice,
  heldTraits,
  isSupportMove,
  itemMoveCategory,
  parseHeldProfile,
  resolveHeldProfile
} from './battle-held-passives.ts';

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.freeze(value);
    for (const v of Object.values(value)) deepFreeze(v);
  }
  return value;
}

// 1. parseHeldProfile: absent, unsupported, duplicates with reordered keys/arrays, valid.
assert.deepEqual(parseHeldProfile(null), { status: 'absent' });
assert.deepEqual(parseHeldProfile(undefined), { status: 'absent' });
assert.equal(parseHeldProfile('').status, 'unsupported');
assert.equal(parseHeldProfile('{bad json').status, 'unsupported');
assert.equal(parseHeldProfile(JSON.stringify({ version: 2, trigger: 'held', effects: [{ kind: 'initiative', amount: 1 }] })).status, 'unsupported');
assert.equal(parseHeldProfile(JSON.stringify({ version: 1, trigger: 'capture', effects: [{ kind: 'initiative', amount: 1 }] })).status, 'unsupported');
assert.equal(parseHeldProfile(JSON.stringify({ version: 1, trigger: 'held', effects: [] })).status, 'unsupported');
assert.equal(parseHeldProfile(JSON.stringify({ version: 1, trigger: 'held', extra: true, effects: [{ kind: 'initiative', amount: 1 }] })).status, 'unsupported');

// Partial profile with 1 valid + 1 unsupported effect must be rejected completely.
assert.equal(parseHeldProfile(JSON.stringify({
  version: 1,
  trigger: 'held',
  effects: [
    { kind: 'initiative', amount: 1 },
    { kind: 'unknownEffect', amount: 1 }
  ]
})).status, 'unsupported');

// Duplicate detection with reordered keys and reordered array values.
assert.equal(parseHeldProfile(JSON.stringify({
  version: 1,
  trigger: 'held',
  effects: [
    { kind: 'damageDice', amount: 1, moveType: 'fire', moveCategories: ['special', 'physical'], speciesDex: [10, 2] },
    { speciesDex: [2, 10], moveCategories: ['physical', 'special'], moveType: 'fire', amount: 1, kind: 'damageDice' }
  ]
})).status, 'unsupported');

// Duplicate detection for extended effects with reordered keys.
assert.equal(parseHeldProfile(JSON.stringify({
  version: 1,
  trigger: 'held',
  effects: [
    { kind: 'typeImmunity', moveType: 'ground' },
    { moveType: 'ground', kind: 'typeImmunity' }
  ]
})).status, 'unsupported');

// Base field validation rules.
assert.equal(parseHeldProfile(JSON.stringify({ version: 1, trigger: 'held', effects: [{ kind: 'stat', stat: 'str', amount: 0 }] })).status, 'unsupported');
assert.equal(parseHeldProfile(JSON.stringify({ version: 1, trigger: 'held', effects: [{ kind: 'stat', stat: 'unknown', amount: 1 }] })).status, 'unsupported');
assert.equal(parseHeldProfile(JSON.stringify({ version: 1, trigger: 'held', effects: [{ kind: 'damageDice', moveType: 'Fuoco', amount: 1 }] })).status, 'unsupported');
assert.equal(parseHeldProfile(JSON.stringify({ version: 1, trigger: 'held', effects: [{ kind: 'damageDice', requiresMultiAction: 'yes', amount: 1 }] })).status, 'unsupported');
assert.equal(parseHeldProfile(JSON.stringify({ version: 1, trigger: 'held', effects: [{ kind: 'damageDice', moveCategories: ['physical', 'physical'], amount: 1 }] })).status, 'unsupported');
assert.equal(parseHeldProfile(JSON.stringify({ version: 1, trigger: 'held', effects: [{ kind: 'highCritical', moveCategories: ['physical'], amount: 1 }] })).status, 'unsupported');
assert.equal(parseHeldProfile(JSON.stringify({ version: 1, trigger: 'held', effects: [{ kind: 'initiative', amount: 101 }] })).status, 'unsupported');
assert.equal(HELD_STAT_KEYS.length, 12);

// Valid base + extended profile.
const validProfileJson = JSON.stringify({
  version: 1,
  trigger: 'held',
  effects: [
    { kind: 'damageDice', moveType: 'fire', moveCategories: ['special'], amount: 1 },
    { kind: 'stat', stat: 'spe', amount: -2 },
    { kind: 'highCritical', moveCategories: ['physical'] },
    { kind: 'chanceDiceBonus', amount: 2, existingChanceOnly: true },
    { kind: 'addedEffectImmunity', propertyWords: ['spore', 'powder', 'pollen'] },
    { kind: 'surviveMoveKO', remainingHp: 1, oncePerBattle: true, consumeOnTrigger: true }
  ]
});
const parsedValid = parseHeldProfile(validProfileJson);
assert.equal(parsedValid.status, 'ok');
assert.equal(parsedValid.profile.effects.length, 6);

// 2. extendedHeldValid: flexible integer range vs locked kinds/keys.
assert.equal(extendedHeldValid({ kind: 'chosenMovePower', choiceCategory: 'physical', chosenAmount: 5, otherAmount: -2 }), true);
assert.equal(extendedHeldValid({ kind: 'chosenMovePower', choiceCategory: 'physical', chosenAmount: 0, otherAmount: -2 }), false);
assert.equal(extendedHeldValid({ kind: 'chosenMovePower', choiceCategory: 'physical', chosenAmount: 5, otherAmount: 2 }), false);
assert.equal(extendedHeldValid({ kind: 'chosenMovePower', choiceCategory: 'physical', chosenAmount: 101, otherAmount: -2 }), false);
assert.equal(extendedHeldValid({ kind: 'chosenMovePower', choiceCategory: 'physical', chosenAmount: true, otherAmount: -2 }), false);
assert.equal(extendedHeldValid({ kind: 'surviveMoveKO', remainingHp: 2, oncePerBattle: true, consumeOnTrigger: true }), false);
assert.equal(extendedHeldValid({ kind: 'onSuperEffectiveHitStats', stats: ['spe', 'str'], amount: 1, consumeOnTrigger: true }), false);
assert.equal(extendedHeldValid({ kind: 'switcher', event: 'damage_received', recipient: 'holder', maxPerRound: 2 }), false);
assert.equal(extendedHeldValid({ kind: 'consumeHeld', event: 'damage_received', minDamage: 2 }), false);
assert.equal(extendedHeldValid({ kind: 'changeMoveType', moveSlug: 'techno-blast', moveType: 'water', speciesDex: [649] }), true);
assert.equal(extendedHeldValid({ kind: 'changeMoveType', moveSlug: 'techno-blast', moveType: 'water', speciesDex: [25] }), false);
assert.equal(extendedHeldValid({ kind: 'afterSoundMoveStat', stat: 'spe', amount: 1, consumeOnTrigger: true }), true);
assert.equal(extendedHeldValid({ kind: 'afterSoundMoveStat', stat: 'spe', amount: 2, consumeOnTrigger: true }), false);

// 3. Applicability: speciesDex, evolutionStages, magicRoom, klutz exemptions.
const restrictedJson = JSON.stringify({
  version: 1,
  trigger: 'held',
  effects: [
    { kind: 'stat', stat: 'spe', amount: 2, speciesDex: [25] },
    { kind: 'stat', stat: 'vit', amount: 1, evolutionStages: [1] },
    { kind: 'initiative', amount: 1 }
  ]
});
const pikachu = deepFreeze({
  species: 'Pikachu',
  speciesData: { id: 25, name: 'Pikachu', dexNumber: '#025', isCustom: false, evolutionStage: 2 }
});
const pikaResolved = resolveHeldProfile(restrictedJson, pikachu);
assert.equal(pikaResolved.status, 'ok');
assert.equal(pikaResolved.effects.length, 2);
assert.equal(pikaResolved.excludedEffects.length, 1);
assert.equal(pikaResolved.excludedEffects[0].reason, 'evolution_stage_mismatch');

const alolanPika = deepFreeze({
  species: 'Pikachu',
  speciesData: { id: 25, name: 'Pikachu', dexNumber: '#025', isCustom: false, formName: 'Alola', evolutionJson: '{"stage":1}' }
});
const formResolved = resolveHeldProfile(restrictedJson, alolanPika);
assert.equal(formResolved.status, 'ok');
assert.equal(formResolved.excludedEffects.some(e => e.reason === 'species_form'), true);
assert.equal(formResolved.effects.some(e => e.kind === 'stat' && e.stat === 'vit'), true);

const noStageCarrier = deepFreeze({
  species: 'Eevee',
  speciesData: { id: 133, name: 'Eevee', dexNumber: '133', isCustom: false }
});
const noStageResult = resolveHeldProfile(restrictedJson, noStageCarrier);
assert.equal(noStageResult.status, 'ok');
assert.equal(noStageResult.warnings.length, 1);
assert.equal(noStageResult.excludedEffects.some(e => e.reason === 'evolution_stage_missing'), true);

const customCarrier = deepFreeze({
  species: 'FakeMon',
  speciesData: { id: 999, name: 'FakeMon', dexNumber: '#025', isCustom: true, evolutionStage: 1 }
});
assert.equal(filterApplicableHeldEffects(parsedValid.profile.effects, { ...customCarrier, magicRoom: true }).effects.length, 0);
assert.equal(areHeldEffectsAllowed({ abilities: ['klutz'], heldItemName: 'Bendascelta' }), false);
assert.equal(areHeldEffectsAllowed({ abilities: ['impaccio'], heldItemName: 'Lastra Fiamma' }), true);
assert.equal(areHeldEffectsAllowed({ abilities: ['klutz'], heldItemName: 'Pietra', heldItemCategory: 'Mega Stones' }), true);
assert.equal(areHeldEffectsAllowed({ abilities: ['klutz'], heldItemName: 'Pietra', heldItemCategory: 'Mega Stones', heldAllowed: false }), false);

// 4. Missing choice -> decision_needed.
const choiceJson = JSON.stringify({
  version: 1,
  trigger: 'held',
  effects: [
    { kind: 'chosenStat', amount: 2, excludeStats: ['dex'] },
    { kind: 'chosenMovePower', choiceCategory: 'physical', chosenAmount: 3, otherAmount: -3 }
  ]
});
const carrierNoChoice = deepFreeze({
  heldItemName: 'Strumento Test',
  heldChoice: { stat: 'dex' },
  moves: [{ id: 10, name: 'Azione', category: 'Fisico', isLearned: true }]
});
const missingChoice = resolveHeldProfile(choiceJson, carrierNoChoice);
assert.equal(missingChoice.status, 'decision_needed');
assert.equal(missingChoice.choices.length, 2);
assert.equal(missingChoice.choices[0].code, 'HELD_STAT_CHOICE_REQUIRED');
assert.equal(missingChoice.choices[1].code, 'HELD_MOVE_CHOICE_REQUIRED');

const carrierWithChoices = deepFreeze({
  heldItemName: 'Strumento Test',
  heldChoice: { stat: 'str', move: 10 },
  moves: [{ id: 10, name: 'Azione', category: 'Fisico', isLearned: true }]
});
assert.equal(resolveHeldProfile(choiceJson, carrierWithChoices).status, 'ok');
assert.deepEqual(collectHeldDecisions(missingChoice.effects, carrierWithChoices), []);

// 5. heldBonus: move type, category, multi-action requirements.
const bonusEffects = deepFreeze([
  { kind: 'damageDice', moveType: 'fire', moveCategories: ['special'], amount: 2 },
  { kind: 'damageDice', requiresMultiAction: true, amount: 1 },
  { kind: 'initiative', amount: 3 }
]);
assert.equal(heldBonus(bonusEffects, 'damageDice', { type: 'Fuoco', category: 'Speciale' }, {}), 2);
assert.equal(heldBonus(bonusEffects, 'damageDice', { type: 'Acqua', category: 'Speciale' }, {}), 0);
assert.equal(heldBonus(bonusEffects, 'damageDice', { type: 'Fuoco', category: 'Fisico' }, { properties_text: 'Azione doppia' }), 1);
assert.equal(heldBonus(bonusEffects, 'damageDice', { type: 'Fuoco', category: 'Speciale' }, { properties_text: 'Successive actions' }), 3);
assert.equal(heldBonus(bonusEffects, 'damageDice', { type: 'Fuoco', category: 'Supporto' }, { properties_text: 'Azione doppia' }), 1);
assert.equal(heldBonus(bonusEffects, 'initiative'), 3);
assert.equal(itemMoveCategory({ category: 'Fisica' }), 'physical');
assert.equal(isSupportMove({ category: 'Stato' }), true);
assert.equal(hasMoveProperty({ properties_text: 'Contatto, Azione doppia' }, 'azione-doppia'), true);

// 6. heldTraits: strongest magnitude per (stat, direction), chosenStat support.
const traits = heldTraits(deepFreeze({
  heldItemName: 'Stivali Test',
  heldChoice: { stat: 'vit' },
  heldEffects: [
    { kind: 'stat', stat: 'str', amount: 1 },
    { kind: 'stat', stat: 'str', amount: 3 },
    { kind: 'stat', stat: 'str', amount: -2 },
    { kind: 'chosenStat', amount: 2, excludeStats: ['dex'] }
  ]
}));
assert.deepEqual(traits, {
  str: {
    up: { amount: 3, source: 'Stivali Test' },
    down: { amount: -2, source: 'Stivali Test' }
  },
  vit: {
    up: { amount: 2, source: 'Stivali Test' }
  }
});

// 7. applyHeldMoveRules: recoil grant, missing choice (no partial apply), incompatible reaction, power clamp.
const baseRules = deepFreeze({ power: '2', properties_text: 'Contatto', reaction: 'Reazione 2' });
const reactionCarrierMissing = deepFreeze({
  heldItemName: 'Strumento Reazione',
  heldEffects: [
    { kind: 'grantMoveProperty', property: 'recoil', moveCategories: ['physical', 'special'] },
    { kind: 'chosenMoveReaction', reaction: 5, otherPowerAmount: -3 }
  ],
  moves: [{ id: 1, name: 'Colpo', category: 'Fisico', isLearned: true }]
});
const missingMoveRes = applyHeldMoveRules(baseRules, { id: 1, name: 'Colpo', category: 'Fisico' }, reactionCarrierMissing);
assert.equal(missingMoveRes.status, 'decision_needed');
assert.equal(missingMoveRes.decision.code, 'HELD_MOVE_CHOICE_REQUIRED');
assert.equal(baseRules.properties_text, 'Contatto'); // No mutation.

const reactionCarrierNoOverride = deepFreeze({
  ...reactionCarrierMissing,
  heldChoice: { move: 1 }
});
const incompatibleRes = applyHeldMoveRules(baseRules, { id: 1, name: 'Colpo', category: 'Fisico' }, reactionCarrierNoOverride);
assert.equal(incompatibleRes.status, 'decision_needed');
assert.equal(incompatibleRes.decision.code, 'HELD_REACTION_OVERRIDE_REQUIRED');
assert.equal(incompatibleRes.decision.existingReaction, 'Reazione 2');
assert.equal(incompatibleRes.decision.requestedReaction, 'Reazione 5');

const reactionCarrierConfirmed = deepFreeze({
  ...reactionCarrierMissing,
  heldChoice: { move: 1, confirmReactionOverride: true }
});
const confirmedRes = applyHeldMoveRules(baseRules, { id: 1, name: 'Colpo', category: 'Fisico' }, reactionCarrierConfirmed);
assert.equal(confirmedRes.status, 'ok');
assert.equal(confirmedRes.rules.reaction, 'Reazione 5');
assert.equal(confirmedRes.rules.properties_text, 'Contatto, Contraccolpo');

// Calling again with Contraccolpo already present must not duplicate it.
const noDupRecoil = applyHeldMoveRules(confirmedRes.rules, { id: 1, name: 'Colpo', category: 'Fisico' }, reactionCarrierConfirmed);
assert.equal(noDupRecoil.status, 'ok');
assert.equal(noDupRecoil.rules.properties_text, 'Contatto, Contraccolpo');

// Other damaging move gets -3 -> clamped to heldPowerNeedsMaster + null power.
const otherMoveLowPower = applyHeldMoveRules(deepFreeze({ power: '2', properties_text: '' }), { id: 2, name: 'Altro', category: 'Fisico' }, reactionCarrierConfirmed);
assert.equal(otherMoveLowPower.status, 'ok');
assert.equal(otherMoveLowPower.rules.heldPowerNeedsMaster, true);
assert.equal(otherMoveLowPower.rules.power, null);

// chosenMovePower boosts chosen move (+3) and lowers other move (-3).
const powerCarrier = deepFreeze({
  heldItemName: 'Muscolbanda',
  heldChoice: { move: 10 },
  heldEffects: [{ kind: 'chosenMovePower', choiceCategory: 'physical', chosenAmount: 3, otherAmount: -3 }],
  moves: [
    { id: 10, name: 'Scelta', category: 'Fisico', isLearned: true },
    { id: 11, name: 'Altra', category: 'Fisico', isLearned: true }
  ]
});
const chosenPower = applyHeldMoveRules(deepFreeze({ power: '4' }), { id: 10, category: 'Fisico' }, powerCarrier);
assert.equal(chosenPower.status, 'ok');
assert.equal(chosenPower.rules.power, '7');
assert.equal(chosenPower.rules.heldPowerDelta, 3);
const otherPower = applyHeldMoveRules(deepFreeze({ power: '4' }), { id: 11, category: 'Fisico' }, powerCarrier);
assert.equal(otherPower.status, 'ok');
assert.equal(otherPower.rules.power, '1');
assert.equal(otherPower.rules.heldPowerDelta, -3);

// 8. heldChanceDice (no RNG).
const chanceSource = deepFreeze({ heldEffects: [{ kind: 'chanceDiceBonus', amount: 2, existingChanceOnly: true }] });
assert.equal(heldChanceDice(0, chanceSource), 0);
assert.equal(heldChanceDice(2, chanceSource), 4);

// 9. heldBlocksAdded.
const goggles = deepFreeze({ heldEffects: [{ kind: 'addedEffectImmunity', propertyWords: ['spore', 'powder', 'pollen'] }] });
assert.equal(heldBlocksAdded(goggles, { slug: 'sleep-powder', properties_text: '' }), true);
assert.equal(heldBlocksAdded(goggles, { slug: 'custom-move', properties_text: 'Polline tossico' }), true);
assert.equal(heldBlocksAdded(goggles, { slug: 'thunderbolt', properties_text: 'Speciale' }), false);
assert.equal(heldBlocksAdded({ heldEffects: [] }, { slug: 'sleep-powder', properties_text: '' }), false);

// 10. applyHeldAddedGroups: v1 format preserved, no double application, zero-dice guard.
const flinchCarrier = deepFreeze({
  heldEffects: [{ kind: 'addedConditionChance', condition: 'flinch', chanceDice: 1, moveCategories: ['physical'] }]
});
const groupsWithFlinch = deepFreeze([
  { id: 'g1', recipient: 'user', rollScope: 'per_action', chanceDice: 2, effects: [{ kind: 'condition', condition: 'flinch' }] },
  { id: 'g2', recipient: 'resolved_target', rollScope: 'per_recipient', chanceDice: 2, effects: [{ kind: 'condition', condition: 'flinch' }] },
  { id: 'g3', recipient: 'resolved_target', rollScope: 'per_recipient', chanceDice: 1, effects: [{ kind: 'condition', condition: 'flinch' }] }
]);
const boosted = applyHeldAddedGroups(groupsWithFlinch, flinchCarrier, { category: 'Fisico' });
assert.equal(boosted.length, 3); // No extra held_flinch appended.
assert.equal(boosted[0].chanceDice, 2); // User-recipient untouched.
assert.equal(boosted[1].id, 'g2');
assert.equal(boosted[1].recipient, 'resolved_target');
assert.equal(boosted[1].chanceDice, 3); // Boosted once.
assert.equal(boosted[2].chanceDice, 1); // No double application on second flinch group.
assert.equal(groupsWithFlinch[1].chanceDice, 2); // Input unchanged.

const zeroDiceFlinch = deepFreeze([
  { id: 'g1', recipient: 'resolved_target', rollScope: 'per_recipient', chanceDice: 0, effects: [{ kind: 'condition', condition: 'flinch' }] }
]);
const untouchedZero = applyHeldAddedGroups(zeroDiceFlinch, flinchCarrier, { category: 'Fisico' });
assert.equal(untouchedZero.length, 1);
assert.equal(untouchedZero[0].chanceDice, 0);

const groupsWithoutFlinch = deepFreeze([
  { id: 'g1', recipient: 'resolved_target', rollScope: 'per_recipient', chanceDice: 1, effects: [{ kind: 'condition', condition: 'burn' }] }
]);
const appended = applyHeldAddedGroups(groupsWithoutFlinch, flinchCarrier, { category: 'Fisico' });
assert.equal(appended.length, 2);
assert.deepEqual(appended[1], {
  id: 'held_flinch',
  recipient: 'resolved_target',
  rollScope: 'per_recipient',
  chanceDice: 1,
  effects: [{ kind: 'condition', condition: 'flinch' }]
});
assert.equal(applyHeldAddedGroups(groupsWithoutFlinch, flinchCarrier, { category: 'Supporto' }).length, 1);
assert.equal(applyHeldAddedGroups(groupsWithoutFlinch, flinchCarrier, { category: 'Speciale' }).length, 1);
