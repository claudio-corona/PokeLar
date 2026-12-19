import {Hono} from 'hono';
import {ok,type ApiEnv} from './http.ts';
import {masterEntities} from './entities.ts';

export const entitiesRouter=new Hono<ApiEnv>();
entitiesRouter.all('/admin/entities',async c=>
  ok(await masterEntities(c.env.DB,c.get('member'),c.get('session').account.id,c.req.raw)));
