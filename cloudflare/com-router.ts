import {Hono} from 'hono';
import {ok,notifyCampaign,type ApiEnv} from './http.ts';
import {fail} from './auth.ts';
import {radio} from './com.ts';

export const comRouter=new Hono<ApiEnv>();

for(const path of ['/com/*','/admin/com/*']){
  comRouter.all(path,async c=>{
    const m=c.get('member'),db=c.env.DB;
    if(m.trainerId&&!await db.prepare('SELECT 1 FROM trainers WHERE campaign=? AND id=? AND powered=1').bind(m.campaignId,m.trainerId).first())
      fail(403,'DEVICE_OFF');
    const result=await radio(db,m,c.req.raw,c.req.path,c.get('session').account.id,notifyCampaign(c,'publish'));
    return ok(result,c.req.raw.method==='POST'&&c.req.path.endsWith('/messages')?201:200);
  });
}
