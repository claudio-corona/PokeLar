import {Hono} from 'hono';
import {ok,type ApiEnv} from './http.ts';
import {masterEntities} from './entities.ts';
import {masterTerminal} from './terminals.ts';
import {entityOperations} from './entity-operations.ts';
import {room} from './sync.ts';

export const entitiesRouter=new Hono<ApiEnv>();
entitiesRouter.all('/admin/entities',async c=>
  ok(await masterEntities(c.env.DB,c.get('member'),c.get('session').account.id,c.req.raw)));

for(const path of ['/entities/operations','/admin/entities/operations']){
  entitiesRouter.all(path,async c=>{
    const member=c.get('member');
    return ok(await entityOperations(c.env.DB,member,c.get('session').account.id,c.req.raw,path.startsWith('/admin/'),()=>{
      c.executionCtx.waitUntil(room(c.env,member.campaignId).fetch('https://room/inventory',{
        method:'POST',body:JSON.stringify(['master',member.trainerId])
      }).then(()=>{}));
    }));
  });
}

entitiesRouter.all('/admin/entities/:id/terminal',async(c,next)=>{
  const raw=c.req.path.split('/')[3];
  if(!/^[1-9]\d{0,14}$/.test(raw))return next();
  return ok(await masterTerminal(c.env.DB,c.get('member'),c.get('session').account.id,Number(raw),c.req.raw));
});
