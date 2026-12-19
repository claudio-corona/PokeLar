import {Hono} from 'hono';
import {ok,type ApiEnv} from './http.ts';
import {masterEntities} from './entities.ts';
import {entityOperations} from './entity-operations.ts';

export const entitiesRouter=new Hono<ApiEnv>();
entitiesRouter.all('/admin/entities',async c=>
  ok(await masterEntities(c.env.DB,c.get('member'),c.get('session').account.id,c.req.raw)));

for(const path of ['/entities/operations','/admin/entities/operations']){
  entitiesRouter.all(path,async c=>ok(await entityOperations(c.env.DB,c.get('member'),c.get('session').account.id,
    c.req.raw,path.startsWith('/admin/'))));
}
