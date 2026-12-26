import assert from 'node:assert/strict';
import {
  isMegaSpecies,
  isMegaItemCategory,
  isMegaDeviceName,
  stripMegaPreviewCard,
  hasBattleMega,
  checkMegaStateReasons,
} from './battle-mega-helpers.ts';

assert.equal(isMegaSpecies({name:'Charizard',form_name:'Mega X'}),true);
assert.equal(isMegaSpecies({name:'Meganium'}),false);
assert.equal(isMegaItemCategory('Megapietra'),true);
assert.equal(isMegaItemCategory('Bacche'),false);
assert.equal(isMegaDeviceName('Megabracciale'),true);
assert.equal(isMegaDeviceName('Key Stone'),true);
assert.equal(isMegaDeviceName('Pozione'),false);

const preview=stripMegaPreviewCard({name:'Mega Lucario',hpMax:12,secretField:'hidden'});
assert.deepEqual(preview,{name:'Mega Lucario',hpMax:12});
assert.equal(hasBattleMega({battleForms:{'10':{mega:{speciesId:99}}}},10),true);
assert.equal(hasBattleMega({battleForms:{}},10),false);

assert.deepEqual(
  checkMegaStateReasons({
    active:true,
    isTurnOwner:true,
    trainerAlreadyUsedMega:false,
    hasActiveTransformation:false,
    hasPendingActions:false,
    isCharging:false,
    rechargeDue:0,
    hpCurrent:8,
    willCurrent:2,
    speciesMatchesBase:true,
    hasValidMegaDevice:true,
    hasLinkedMegaStone:true,
  }),
  []
);
const bad=checkMegaStateReasons({
  active:false,
  isTurnOwner:false,
  trainerAlreadyUsedMega:true,
  hasActiveTransformation:false,
  hasPendingActions:false,
  isCharging:true,
  rechargeDue:1,
  hpCurrent:0,
  willCurrent:0,
  speciesMatchesBase:true,
  hasValidMegaDevice:true,
  hasLinkedMegaStone:false,
});
assert.equal(bad.length,8);
