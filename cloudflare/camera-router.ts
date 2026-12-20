import {Hono} from 'hono';
import {fail} from './auth.ts';
import {captureCamera,currentCamera,serveCameraMedia} from './camera.ts';
import {ok,type ApiEnv} from './http.ts';
import {room} from './sync.ts';

export const cameraRouter=new Hono<ApiEnv>();

cameraRouter.all('/camera/current',async c=>{
  const member=c.get('member');
  if(c.req.raw.method==='GET')return ok(await currentCamera(c.env.DB,member));
  if(c.req.raw.method==='POST'){
    return ok(await captureCamera(c.env,member,c.get('session').account.id,c.req.raw,tags=>{
      c.executionCtx.waitUntil(room(c.env,member.campaignId).fetch('https://room/archive',{
        method:'POST',body:JSON.stringify([...new Set(tags)])
      }).then(()=>{}));
    }));
  }
  fail(405,'METHOD');
});

cameraRouter.get('/media/camera/:assetId',async(c,next)=>{
  const raw=c.req.param('assetId');
  if(!/^[1-9]\d{0,14}$/.test(raw))return next();
  return serveCameraMedia(c.env,c.get('member'),Number(raw));
});
