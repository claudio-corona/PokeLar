import {fail} from './auth.ts';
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

// As in campaign_modules.php, NERO must use the terminal selected in the current scene.
devicesRouter.on(['GET','POST'],'/rocket/terminal',async c=>{
  const member=c.get('member');
  if(member.role!=='trainer'||!member.trainerId)fail(403,'TRAINER_REQUIRED');
  if(!await c.env.DB.prepare('SELECT 1 FROM trainers WHERE campaign=? AND id=? AND powered=1')
    .bind(member.campaignId,member.trainerId).first())fail(403,'DEVICE_OFF');
  fail(409,'TERMINAL_REQUIRED','Seleziona un terminale presente tramite NERO.');
});
