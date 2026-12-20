import {Hono} from 'hono';
import {ok,type ApiEnv} from './http.ts';
import {
  createSynergyRequest,
  deleteSynergyResponse,
  getSynergyDashboard,
  getSynergyDexScans,
  listSynergyResponses,
  mutateSynergyOperation,
  saveSynergyResponse,
  synergySettings,
  updateSynergySettings
} from './synergies.ts';
import {fail} from './auth.ts';
import {room} from './sync.ts';

export const synergyRouter=new Hono<ApiEnv>();

const notifyArchive=(c:{env:ApiEnv['Bindings'];executionCtx:ExecutionContext;get:(k:'member')=>ApiEnv['Variables']['member']})=>
  (tags:string[])=>{
    const campaign=c.get('member').campaignId;
    c.executionCtx.waitUntil(room(c.env,campaign).fetch('https://room/archive',{
      method:'POST',body:JSON.stringify([...new Set(tags)])
    }).then(()=>{}));
  };

synergyRouter.get('/synergies',async c=>ok(await getSynergyDashboard(c.env.DB,c.get('member'),false,c.req.raw)));
synergyRouter.get('/synergies/dex-scans',async c=>ok(await getSynergyDexScans(c.env.DB,c.get('member'))));
synergyRouter.post('/synergies/request',async c=>ok(await createSynergyRequest(c.env.DB,c.get('member'),false,c.req.raw)));
synergyRouter.post('/synergies/operations/:id/:action',async(c,next)=>{
  const id=c.req.param('id'),action=c.req.param('action');
  if(!/^[1-9]\d{0,14}$/.test(id)||!/^[a-z]+$/.test(action))return next();
  return ok(await mutateSynergyOperation(c.env.DB,c.get('member'),c.get('session').account.id,false,Number(id),action,c.req.raw,notifyArchive(c)));
});

synergyRouter.get('/admin/synergies/settings',async c=>{
  const member=c.get('member');
  if(member.role!=='master')fail(403,'MASTER_ONLY');
  return ok({ready:true,definitions:await synergySettings(c.env.DB,member.campaignId)});
});
synergyRouter.get('/admin/synergies',async c=>ok(await getSynergyDashboard(c.env.DB,c.get('member'),true,c.req.raw)));
synergyRouter.post('/admin/synergies/detection',async c=>ok(await createSynergyRequest(c.env.DB,c.get('member'),true,c.req.raw)));
synergyRouter.put('/admin/synergies/:id/settings',async(c,next)=>{
  const id=c.req.param('id');
  if(!/^[A-Za-z+]+$/.test(id))return next();
  return ok(await updateSynergySettings(c.env.DB,c.get('member'),c.get('session').account.id,id,c.req.raw));
});
synergyRouter.get('/admin/synergies/:id/responses',async(c,next)=>{
  const id=c.req.param('id');
  if(!/^[A-Za-z+]+$/.test(id))return next();
  return ok(await listSynergyResponses(c.env.DB,c.get('member'),id));
});
synergyRouter.post('/admin/synergies/:id/responses',async(c,next)=>{
  const id=c.req.param('id');
  if(!/^[A-Za-z+]+$/.test(id))return next();
  return ok(await saveSynergyResponse(c.env.DB,c.get('member'),c.get('session').account.id,id,c.req.raw));
});
synergyRouter.delete('/admin/synergies/:id/responses/:responseId',async(c,next)=>{
  const id=c.req.param('id'),responseId=c.req.param('responseId');
  if(!/^[A-Za-z+]+$/.test(id)||!/^[1-9]\d{0,14}$/.test(responseId))return next();
  return ok(await deleteSynergyResponse(c.env.DB,c.get('member'),c.get('session').account.id,id,Number(responseId)));
});
synergyRouter.post('/admin/synergies/operations/:id/:action',async(c,next)=>{
  const id=c.req.param('id'),action=c.req.param('action');
  if(!/^[1-9]\d{0,14}$/.test(id)||!/^[a-z]+$/.test(action))return next();
  return ok(await mutateSynergyOperation(c.env.DB,c.get('member'),c.get('session').account.id,true,Number(id),action,c.req.raw,notifyArchive(c)));
});
