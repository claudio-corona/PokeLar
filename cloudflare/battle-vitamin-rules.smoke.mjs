import assert from 'node:assert/strict';
import {
  VITAMIN_TRAITS,
  vitaminLimit,
  validateVitaminEffect,
  projectVitaminBonuses,
  vitaminExpiryClamp,
} from './battle-vitamin-rules.ts';

assert.deepEqual(VITAMIN_TRAITS,['defense','specialDefense','baseHp','willMax']);

const row={
  attributes:{vit:3,ins:2},
  derived:{defense:4,specialDefense:3,maxWill:5},
  limits:{vit:5,ins:4},
  baseHp:4,
  willMax:5,
};

// Defense limit derives from vit/ins + derived offset
assert.equal(vitaminLimit(row,'defense','classic'),6);
assert.equal(vitaminLimit(row,'specialDefense','classic'),5);
assert.equal(vitaminLimit(row,'specialDefense','tabletop'),5);
assert.equal(vitaminLimit(row,'baseHp','classic'),null);

// Validation
assert.deepEqual(
  validateVitaminEffect(row,{type:'campaignTrait',stat:'defense',amount:2,respectAttributeLimit:true},'classic'),
  {ok:true,current:4,limit:6}
);
assert.equal(
  validateVitaminEffect(row,{type:'campaignTrait',stat:'defense',amount:3,respectAttributeLimit:true},'classic').ok,
  false
);
assert.equal(
  validateVitaminEffect(row,{type:'campaignTrait',stat:'baseHp',amount:1,respectAttributeLimit:true},'classic').ok,
  false
);
assert.equal(
  validateVitaminEffect(row,{type:'campaignTrait',stat:'unknown',amount:1},'classic').ok,
  false
);

// Projection caps limited traits unless mega
assert.deepEqual(
  projectVitaminBonuses(row,[
    {effect:{type:'campaignTrait',stat:'defense',amount:4,respectAttributeLimit:true}},
    {effect:{type:'rareCandy',stat:'willMax',amount:1}},
    {effect:{type:'campaignTrait',stat:'str',amount:2}},
  ],'classic'),
  {willMax:1,defense:2}
);
assert.deepEqual(
  projectVitaminBonuses({...row,battleMega:true},[
    {effect:{type:'campaignTrait',stat:'defense',amount:4,respectAttributeLimit:true}},
  ],'classic'),
  {defense:4}
);

// Expiry clamp
assert.deepEqual(vitaminExpiryClamp('baseHp',10,8),{field:'hp_current',nextValue:8});
assert.deepEqual(vitaminExpiryClamp('willMax',4,6),{field:'will_current',nextValue:4});
assert.equal(vitaminExpiryClamp('defense',4,3),null);
assert.equal(vitaminExpiryClamp('baseHp',4,null),null);
