import {Hono} from 'hono';
import {
  captureBattleDirect,
  createBattle,
  deleteBattle,
  getBattle,
  getMyBattle,
  listBattles,
  mutateBattle,
  scanBattleDex
} from './battle.ts';
import {ok,notifyCampaign,type ApiEnv} from './http.ts';
import {sceneChanged} from './sync.ts';

export const battleRouter=new Hono<ApiEnv>();

battleRouter.get('/battle',async c=>ok(await listBattles(c.env.DB,c.get('member'))));
battleRouter.post('/battle',async c=>ok(await createBattle(c.env.DB,c.get('member'),c.get('session').account.id,c.req.raw)));
battleRouter.get('/battle/me',async c=>ok(await getMyBattle(c.env.DB,c.get('member'),c.req.raw)));
battleRouter.post('/battle/capture',async c=>{
  const member=c.get('member');
  return ok(await captureBattleDirect(
    c.env.DB,member,c.get('session').account.id,c.req.raw,
    notifyCampaign(c,'inventory'),sceneChanged(c.env,c.executionCtx,member.campaignId)
  ));
});
battleRouter.get('/battle/:id',async(c,next)=>{
  const raw=c.req.param('id');
  if(!/^[1-9]\d{0,14}$/.test(raw))return next();
  return ok(await getBattle(c.env.DB,c.get('member'),Number(raw)));
});
battleRouter.post('/battle/:id',async(c,next)=>{
  const raw=c.req.param('id');
  if(!/^[1-9]\d{0,14}$/.test(raw))return next();
  const member=c.get('member');
  return ok(await mutateBattle(
    c.env.DB,member,c.get('session').account.id,Number(raw),c.req.raw,
    notifyCampaign(c,'inventory'),sceneChanged(c.env,c.executionCtx,member.campaignId)
  ));
});
battleRouter.delete('/battle/:id',async(c,next)=>{
  const raw=c.req.param('id');
  if(!/^[1-9]\d{0,14}$/.test(raw))return next();
  const member=c.get('member');
  return ok(await deleteBattle(c.env.DB,member,c.get('session').account.id,Number(raw),sceneChanged(c.env,c.executionCtx,member.campaignId)));
});
battleRouter.post('/battle/:id/dex',async(c,next)=>{
  const raw=c.req.param('id');
  if(!/^[1-9]\d{0,14}$/.test(raw))return next();
  return ok(await scanBattleDex(c.env.DB,c.get('member'),Number(raw),c.req.raw,c.get('session').account.id));
});
