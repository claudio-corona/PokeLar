import {Hono} from 'hono';
import {fail} from './auth.ts';
import {type ApiEnv} from './http.ts';

// Name-based distribution was retired in favour of station operations (R04-D).
// The routes stay registered so the client receives the retired-service
// contract instead of the generic 501: 409 + code, with no stock,
// transaction or balance side effects. Contract: tests/item_effects_integration.py.
export function retiredDistribution():never{
  fail(409,'LOCATION_SERVICE_REQUIRED','La distribuzione non è più disponibile per questo articolo. Chiedi al Master uno scambio in loco.');
}

export const legacyDistributionRouter=new Hono<ApiEnv>();
legacyDistributionRouter.post('/mensa/purchase',retiredDistribution);
legacyDistributionRouter.post('/warehouse/withdraw',retiredDistribution);