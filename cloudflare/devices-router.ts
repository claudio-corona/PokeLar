import {Hono} from 'hono';
import {ok,notifyCampaign,type ApiEnv} from './http.ts';
import {devices,devicePath,projection} from './devices.ts';

export const devicesRouter=new Hono<ApiEnv>();

for(const path of ['/admin/modules','/admin/modules/operations','/admin/responses','/admin/responses/:id',
  '/admin/dex-logs','/admin/trainers/:id/modules','/trainers/me/modules/:id/transfer']){
  devicesRouter.all(path,async(c,next)=>{
    if(!devicePath.test(c.req.path))return next();
    return ok(await devices(c.env.DB,c.get('member'),c.get('session').account.id,c.req.path,c.req.raw,notifyCampaign(c,'inventory')));
  });
}
devicesRouter.get('/master/modules/:module',async(c,next)=>{
  if(c.req.raw.method!=='GET'||c.req.path==='/master/modules/DEX')return next();
  const moduleId=c.req.path.slice('/master/modules/'.length).toUpperCase();
  const {moduleResponses}=await projection(c.env.DB,c.get('member'),moduleId);
  return ok({moduleId,...moduleResponses[moduleId]??{tiers:{},lastUpdated:''}});
});
