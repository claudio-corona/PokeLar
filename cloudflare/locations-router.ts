import {masterPlacement} from './location-placement.ts';
import {entityRecord} from './entity-config.ts';
import {changeVisibility} from './location-visibility.ts';
import {changePersonalPortrait,personalPortrait,selfImportedPortrait,servePortrait,type Portrait} from './portrait-media.ts';
import {broadcastStatus,masterBroadcast} from './silph-live.ts';
import {sceneChanged} from './sync.ts';
import {lootEditor} from './location-loot.ts';
import {Hono} from 'hono';
import {ok,notifyCampaign,type ApiEnv} from './http.ts';
import {broadcastProjection,locationCover,locationDirectory,locationPreview,masterScene,physicalPortrait,playerLocation,playerMapRoute,playerMove,resolveMove,setMovementMode} from './locations.ts';

export const locationsRouter=new Hono<ApiEnv>();
for(const path of ['/locations/published','/admin/locations']){
  locationsRouter.all(path,async c=>ok(await locationDirectory(c.env.DB,c.get('member'),c.req.path,c.req.raw)));
}
locationsRouter.all('/admin/location-editor',async c=>{
  const member=c.get('member');
  const result=await lootEditor(c.env.DB,member,c.get('session').account.id,c.req.raw);
  if(c.req.method==='POST')sceneChanged(c.env,c.executionCtx,member.campaignId)();
  return ok(result);
});
for(const path of ['/admin/location-preview/:viewer','/admin/location-preview/:viewer/image',
  '/admin/location-preview/:viewer/avatar/:key']){
  locationsRouter.get(path,async c=>{
    const result=await locationPreview(c.env.DB,c.env.MEDIA,c.get('member'),c.req.raw,c.req.param('viewer')!,
      path.endsWith('/image')?'image':path.endsWith('/:key')?'avatar/'+c.req.param('key'):undefined);
    return result instanceof Response?result:ok(result);
  });
}
locationsRouter.all('/locations/me',async c=>ok(await playerLocation(c.env.DB,c.get('member'),c.req.raw)));
locationsRouter.all('/locations/actions',async c=>{
  const member=c.get('member');
  return ok(await playerMove(c.env.DB,member,c.get('session').account.id,c.req.raw,
    sceneChanged(c.env,c.executionCtx,member.campaignId)));
});
locationsRouter.all('/admin/location-live',async c=>{
  const {DB}=c.env,member=c.get('member'),req=c.req.raw;
  if(req.method!=='POST')return ok(await masterScene(DB,member,req));
  const body=await req.json().catch(()=>null);
  if(entityRecord(body)&&body.type==='place')
    return ok(await masterPlacement(DB,member,c.get('session').account.id,body,sceneChanged(c.env,c.executionCtx,member.campaignId)));
  if(entityRecord(body)&&(body.type==='visibility'||body.type==='mask'))
    return ok(await changeVisibility(DB,member,c.get('session').account.id,body,sceneChanged(c.env,c.executionCtx,member.campaignId)));
  return ok(await setMovementMode(DB,member,body));
});
locationsRouter.all('/admin/location-live/requests/:id',async(c,next)=>{
  const id=c.req.path.split('/').at(-1)??'';
  if(!/^[1-9]\d{0,14}$/.test(id))return next();
  const member=c.get('member');
  return ok(await resolveMove(c.env.DB,member,Number(id),c.req.raw,c.get('session').account.id,trainer=>{
    notifyCampaign(c,'inventory')(['master',trainer]);
  },sceneChanged(c.env,c.executionCtx,member.campaignId)));
});
for(const route of ['/locations/me/image/:version','/locations/map-history','/locations/map-history/:id',
  '/locations/map-history/:id/image/:version']){
  locationsRouter.all(route,(c,next)=>{
    const path=c.req.path;
    if(!/^\/locations\/(?:me\/image\/[a-f0-9]{64}|map-history(?:\/[1-9]\d{0,14}(?:\/image\/[a-f0-9]{64})?)?)$/.test(path))return next();
    return playerMapRoute(c.env.DB,c.env.MEDIA,c.get('member'),path,c.req.raw);
  });
}


locationsRouter.all('/admin/location-live/broadcast',async c=>{
  const member=c.get('member');
  return ok(await masterBroadcast(c.env.DB,member,c.get('session').account.id,c.req.raw,
    sceneChanged(c.env,c.executionCtx,member.campaignId)));
});
locationsRouter.get('/locations/silph-live/status',async c=>ok(await broadcastStatus(c.env.DB,c.get('member').campaignId)));
locationsRouter.get('/locations/silph-live',async c=>ok(await broadcastProjection(c.env.DB,c.env.MEDIA,c.get('member'))));
locationsRouter.get('/locations/silph-live/image/:version',async (c,next)=>{
  const version=c.req.param('version');
  if(!/^[a-f0-9]{64}$/.test(version))return next();
  const result=await broadcastProjection(c.env.DB,c.env.MEDIA,c.get('member'),version);
  return result instanceof Response?result:ok(result);
});


const portraitToken=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
locationsRouter.get('/locations/me/avatar/:key/:version?',async(c,next)=>{
  const key=c.req.param('key');
  if(key!=='self'&&!portraitToken.test(key))return next();
  return physicalPortrait(c.env.DB,c.env.MEDIA,c.get('member'),key,c.req.param('version'));
});
locationsRouter.get('/locations/silph-live/avatar/:key/:version?',async(c,next)=>{
  const key=c.req.param('key');
  if(!portraitToken.test(key))return next();
  const result=await broadcastProjection(c.env.DB,c.env.MEDIA,c.get('member'),undefined,key,c.req.param('version'));
  return result instanceof Response?result:ok(result);
});


for(const path of ['/player/avatar-upload','/player/avatar']){
  locationsRouter.all(path,async c=>{
    const member=c.get('member');
    return ok(await changePersonalPortrait(c.env,member,c.get('session').account.id,c.req.raw,
      sceneChanged(c.env,c.executionCtx,member.campaignId),path==='/player/avatar'),path==='/player/avatar'?200:201);
  });
}
locationsRouter.get('/media/admin/portrait/:id',async c=>{
  const member=c.get('member'),id=c.req.param('id');
  if(member.role!=='master'||!(/^[1-9]\d{0,14}$/).test(id))return servePortrait(c.env.MEDIA,undefined);
  const portrait=await c.env.DB.prepare(`SELECT p.object_key,p.mime FROM scene_portraits p
    JOIN trainers t ON t.campaign=p.campaign AND t.id=p.trainer
    WHERE p.campaign=? AND p.trainer=? AND NOT EXISTS(
      SELECT 1 FROM scene_portrait_overrides o WHERE o.campaign=p.campaign AND o.trainer=p.trainer)`)
    .bind(member.campaignId,Number(id)).first<Pick<Portrait,'object_key'|'mime'>>();
  return servePortrait(c.env.MEDIA,portrait??undefined);
});
locationsRouter.get('/media/portrait/self',c=>selfImportedPortrait(c.env,c.get('member')));
locationsRouter.get('/media/portrait/:id',async(c,next)=>{
  const raw=c.req.param('id');
  if(!/^[1-9]\d{0,14}$/.test(raw))return next();
  return personalPortrait(c.env,c.get('member'),Number(raw));
});


locationsRouter.get('/media/cover/:location/:asset',async(c,next)=>{
  const {location,asset}=c.req.param();
  if(![location,asset].every(id=>/^[1-9]\d{0,14}$/.test(id)))return next();
  return locationCover(c.env.DB,c.env.MEDIA,c.get('member'),Number(location),Number(asset));
});
