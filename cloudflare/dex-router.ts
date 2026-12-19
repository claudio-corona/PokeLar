import {Hono} from 'hono';
import {ok,type ApiEnv} from './http.ts';
import {fail} from './auth.ts';
import {dexView} from './dex.ts';
import {readTarget,saveTarget} from './target.ts';

export const dexRouter=new Hono<ApiEnv>();
dexRouter.post('/dex/scan',async c=>ok(await dexView(c.env.DB,c.get('member'),c.req.raw,c.get('session').account.id)));
dexRouter.all('/master/modules/DEX',async(c,next)=>c.req.raw.method==='GET'
  ?ok(await dexView(c.env.DB,c.get('member'))):next());
dexRouter.all('/admin/dex-target',async c=>{
  const member=c.get('member'),db=c.env.DB;
  if(member.role!=='master')fail(403,'MASTER_ONLY');
  if(c.req.raw.method==='GET')return ok({dexTarget:(await readTarget(db,member)).dexTarget});
  if(c.req.raw.method!=='PUT')fail(405,'METHOD');
  await saveTarget(db,member.campaignId,c.req.raw);
  return ok({});
});
