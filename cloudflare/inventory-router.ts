import {Hono} from 'hono';
import {ok,notifyCampaign,type ApiEnv} from './http.ts';
import {fail} from './auth.ts';
import {inventory,inventoryPath,bag,useItem} from './inventory.ts';

export const inventoryRouter=new Hono<ApiEnv>();

inventoryRouter.all('/trainers/me/inventory/adjust',()=>fail(403,'INVENTORY_ADJUST_FORBIDDEN'));
inventoryRouter.get('/trainers/me/inventory',async(c,next)=>{
  const m=c.get('member'),db=c.env.DB;
  if(c.req.raw.method!=='GET'||!m.trainerId)return next();
  const {items,token}=await bag(db,m.campaignId,m.trainerId);
  const row=await db.prepare('SELECT revision FROM roster WHERE campaign=? AND trainer=?').bind(m.campaignId,m.trainerId).first<{revision:number}>();
  return ok({items,token,teamVersion:row?.revision});
});
inventoryRouter.all('/items/use',async c=>ok(await useItem(c.env.DB,c.get('member'),c.get('session').account.id,c.req.raw,notifyCampaign(c,'inventory'))));
for(const path of ['/trainers/me/inventory/:id/:operation','/admin/trainers/:trainer/inventory/:id/:operation']){
  inventoryRouter.all(path,async(c,next)=>{
    if(!inventoryPath.test(c.req.path))return next();
    const {data,tags}=await inventory(c.env.DB,c.get('member'),c.get('session').account.id,c.req.path,c.req.raw);
    notifyCampaign(c,'inventory')(tags);
    return ok(data);
  });
}
