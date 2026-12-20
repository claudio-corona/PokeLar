import {Hono} from 'hono';
import {fail} from './auth.ts';
import {createBattle,deleteBattle,getBattle,getMyBattle,listBattles,mutateBattle} from './battle.ts';
import {ok,type ApiEnv} from './http.ts';
import {room,sceneChanged} from './sync.ts';

export const battleRouter=new Hono<ApiEnv>();

const notifyInventory=(c:{env:ApiEnv['Bindings'];executionCtx:ExecutionContext;get:(k:'member')=>ApiEnv['Variables']['member']})=>
  (tags:string[])=>{
    c.executionCtx.waitUntil(room(c.env,c.get('member').campaignId).fetch('https://room/inventory',{
      method:'POST',body:JSON.stringify([...new Set(tags)])
    }).then(()=>{}));
  };

battleRouter.get('/battle',async c=>ok(await listBattles(c.env.DB,c.get('member'))));
battleRouter.post('/battle',async c=>ok(await createBattle(c.env.DB,c.get('member'),c.get('session').account.id,c.req.raw)));
battleRouter.get('/battle/me',async c=>ok(await getMyBattle(c.env.DB,c.get('member'),c.req.raw)));
battleRouter.post('/battle/capture',async()=>{
  fail(501,'BATTLE_CAPTURE_NOT_MIGRATED','Cattura in lotta prevista nel blocco 7C.');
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
    notifyInventory(c),sceneChanged(c.env,c.executionCtx,member.campaignId)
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
  fail(501,'BATTLE_DEX_NOT_MIGRATED','Scansione DEX in combattimento prevista nel blocco 7C.');
});
