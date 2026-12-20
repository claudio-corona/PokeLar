import {playerDistribution} from './distribution-player.ts';
import {masterDistribution} from './distribution-admin.ts';
import {machineryMedia} from './machinery-media.ts';
import {Hono,type Context} from 'hono';
import {ok,type ApiEnv} from './http.ts';
import {masterEntities} from './entities.ts';
import {masterTerminal} from './terminals.ts';
import {playerTerminal} from './terminal-player.ts';
import {entityOperations} from './entity-operations.ts';
import {room,sceneChanged} from './sync.ts';

export const entitiesRouter=new Hono<ApiEnv>();
function inventoryChanged(c:Context<ApiEnv>,campaignId:string){
  return (trainerId:string)=>c.executionCtx.waitUntil(room(c.env,campaignId).fetch('https://room/inventory',{
    method:'POST',body:JSON.stringify(['master',trainerId])
  }).then(()=>{}));
}

entitiesRouter.all('/admin/entities',async c=>{
  const member=c.get('member');
  return ok(await masterEntities(c.env.DB,member,c.get('session').account.id,c.req.raw,inventoryChanged(c,member.campaignId),
    sceneChanged(c.env,c.executionCtx,member.campaignId)));
});

for(const path of ['/entities/operations','/admin/entities/operations']){
  entitiesRouter.all(path,async c=>{
    const member=c.get('member');
    return ok(await entityOperations(c.env.DB,member,c.get('session').account.id,c.req.raw,
      path.startsWith('/admin/'),inventoryChanged(c,member.campaignId),sceneChanged(c.env,c.executionCtx,member.campaignId)));
  });
}

entitiesRouter.all('/admin/entities/:id/terminal',async(c,next)=>{
  const raw=c.req.path.split('/')[3];
  if(!/^[1-9]\d{0,14}$/.test(raw))return next();
  return ok(await masterTerminal(c.env.DB,c.get('member'),c.get('session').account.id,Number(raw),c.req.raw));
});

for(const path of ['/entities/:id/terminal','/media/terminal/:id/:document']){
  entitiesRouter.all(path,async(c,next)=>{
    const parts=c.req.path.split('/'),media=path.startsWith('/media/');
    const raw=media?parts[3]:parts[2],doc=media?parts[4]:undefined;
    if(!/^[1-9]\d{0,14}$/.test(raw)||media&&!/^[1-9]\d{0,14}$/.test(doc??''))return next();
    const m=c.get('member');
    const result=await playerTerminal(c.env,m,c.get('session').account.id,Number(raw),c.req.raw,tags=>{
      c.executionCtx.waitUntil(room(c.env,m.campaignId).fetch('https://room/archive',{
        method:'POST',body:JSON.stringify(tags)
      }).then(()=>{}));
    },doc===undefined?undefined:Number(doc));
    return result instanceof Response?result:ok(result);
  });
}


entitiesRouter.get('/media/asset/:id',async(c,next)=>{
  const raw=c.req.param('id');
  if(!/^[1-9]\d{0,14}$/.test(raw))return next();
  return await machineryMedia(c.env,c.get('member'),Number(raw))??await next();
});

entitiesRouter.all('/admin/distribution',async c=>
  ok(await masterDistribution(c.env.DB,c.get('member'),c.get('session').account.id,c.req.raw)));

entitiesRouter.all('/distribution',async c=>{
  const member=c.get('member');
  return ok(await playerDistribution(c.env.DB,member,c.get('session').account.id,c.req.raw,inventoryChanged(c,member.campaignId)));
});
