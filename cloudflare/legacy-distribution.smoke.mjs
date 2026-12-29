import assert from 'node:assert/strict';
import {retiredDistribution} from './legacy-distribution.ts';

// The retired name-based distribution must answer with the documented
// contract (409 + code) instead of the generic 501, and never succeed.
let response;
try {
  retiredDistribution();
  assert.fail('retiredDistribution must throw');
} catch (error) {
  response = error instanceof Error && error.cause instanceof Response ? error.cause : error;
}
assert.ok(response instanceof Response, 'the rejection must be a Response');
assert.equal(response.status, 409);
const body = await response.json();
assert.deepEqual(body, {
  ok: false,
  code: 'LOCATION_SERVICE_REQUIRED',
  error: 'La distribuzione non è più disponibile per questo articolo. Chiedi al Master uno scambio in loco.',
});