import {servePortrait,type Portrait} from './portrait-media.ts';
import {Hono} from 'hono';
import {
  captureBattleDirect,
  createBattle,
  prepareLocationBattle,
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

battleRouter.post('/admin/location-live/prepare-battle',async c=>{
  const member=c.get('member');
  return ok(await prepareLocationBattle(c.env.DB,member,c.get('session').account.id,c.req.raw,
    notifyCampaign(c,'inventory'),sceneChanged(c.env,c.executionCtx,member.campaignId)),201);
});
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
battleRouter.get('/battle/:id/portrait/:trainer',async c=>{
  const m=c.get('member'),battle=Number(c.req.param('id')),trainer=Number(c.req.param('trainer'));
  if(!Number.isSafeInteger(battle)||!Number.isSafeInteger(trainer))return servePortrait(c.env.MEDIA,undefined);
  const asset=await c.env.DB.prepare(`SELECT
    CASE WHEN o.trainer IS NULL THEN p.object_key ELSE o.object_key END object_key,
    CASE WHEN o.trainer IS NULL THEN p.mime ELSE o.mime END mime
    FROM battle_encounters b
    LEFT JOIN scene_portraits p ON p.campaign=b.campaign AND p.trainer=?2
    LEFT JOIN scene_portrait_overrides o ON o.campaign=b.campaign AND o.trainer=?2
    WHERE b.campaign=?1 AND b.id=?3
    AND (?4='master' OR EXISTS(SELECT 1 FROM battle_memberships m WHERE m.campaign=b.campaign AND m.battle=b.id AND m.trainer=?5))
    AND EXISTS(SELECT 1 FROM json_each(b.state_json,'$.participants') j WHERE j.value->>'$.kind'='trainer'
      AND j.value->>'$.trainerId'=?2 AND (?4='master' OR ?2=?5 OR j.value->>'$.visible'=1))`)
    .bind(m.campaignId,trainer,battle,m.role,Number(m.trainerId??0)).first<Portrait>();
  return servePortrait(c.env.MEDIA,asset?.object_key?asset:undefined);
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
