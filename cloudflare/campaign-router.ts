import {Hono} from 'hono';
import {ok,notifyCampaign,type ApiEnv} from './http.ts';
import {confirmRest} from './item-effects.ts';
import {battery,pokemonCenter,collectiveMeal,advanceClock,cancelCampaignEffects} from './battery.ts';
import {rules} from './rules.ts';

export const campaignRouter=new Hono<ApiEnv>();

campaignRouter.all('/progression/rules',async c=>ok(await rules(c.env.DB,c.get('member'),c.get('session').account.id,c.req.raw)));
for(const [path,run] of Object.entries({
  center:pokemonCenter,feed:collectiveMeal,time:advanceClock,'effects/cancel':cancelCampaignEffects
})){
  campaignRouter.all('/admin/campaign/'+path,async c=>ok(await run(c.env.DB,c.get('member'),c.req.raw,notifyCampaign(c,'inventory'))));
}
campaignRouter.all('/admin/campaign/rest/:id',async(c,next)=>{
  const raw=c.req.path.split('/').at(-1)??'';
  if(!/^[1-9]\d*$/.test(raw)||!Number.isSafeInteger(Number(raw)))return next();
  return ok(await confirmRest(c.env.DB,c.get('member'),c.req.raw,Number(raw),notifyCampaign(c,'inventory')));
});
for(const path of ['/admin/campaign','/admin/campaign/battery-rate','/admin/campaign/battery-adjust','/trainers/me/device']){
  campaignRouter.all(path,async(c,next)=>{
    if(path==='/trainers/me/device'&&c.req.raw.method!=='GET')return next();
    return ok(await battery(c.env.DB,c.get('member'),c.get('session').account.id,path,c.req.raw));
  });
}
