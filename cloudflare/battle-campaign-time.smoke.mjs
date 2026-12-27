import assert from 'node:assert/strict';
import {
  campaignHealBlockExpiry,
  campaignHealBlockMessage,
  requireHealingDay,
  validateActivityRequestKey,
  serializeActivityCommand,
} from './battle-campaign-time.ts';

assert.equal(campaignHealBlockExpiry(0),24);
assert.equal(campaignHealBlockExpiry(25),48);
assert.equal(campaignHealBlockMessage(48),'Cure bloccate fino al giorno 2.');
assert.deepEqual(requireHealingDay({campaign_hour:12}),{ok:true,hour:12});
assert.equal(requireHealingDay({}).ok,false);

assert.equal(validateActivityRequestKey('req_1234567890abcdef').ok,true);
assert.equal(validateActivityRequestKey('short').code,400);

const a=serializeActivityCommand('craft',{b:2,a:1});
const b=serializeActivityCommand('craft',{a:1,b:2});
assert.equal(a.ok,true);
assert.equal(b.ok,true);
assert.equal(a.json,b.json);
assert.equal(serializeActivityCommand('craft',{x:1.5}).code,400);
