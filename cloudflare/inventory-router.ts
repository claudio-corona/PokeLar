import {Hono} from 'hono';
import {ok,notifyCampaign,type ApiEnv} from './http.ts';
import {fail} from './auth.ts';
import {inventory,inventoryPath,bag,useItem,adminInventory,adminAddItem} from './inventory.ts';
import {sheet} from './roster.ts';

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
// POST /admin/trainers/:trainer/inventory — master adds a catalog item to the
// trainer bag (PHP parity: adminAddItem). The roster row is checked before the
// bag write so a failed check cannot leave a partial inventory; the reply
// rebuilds the trainer bundle like the admin edit route (no roster revision
// bump: the team state is untouched by an inventory edit).
inventoryRouter.all('/admin/trainers/:trainer{[1-9][0-9]*}/inventory',async c=>{
  const db=c.env.DB,m=c.get('member'),trainer=c.req.param('trainer');
  const row=await db.prepare('SELECT revision,state FROM roster WHERE campaign=? AND trainer=?')
    .bind(m.campaignId,trainer).first<{revision:number;state:string}>();
  if(!row)fail(404,'TRAINER_NOT_AVAILABLE');
  const {inventoryId}=await adminAddItem(db,m,c.get('session').account.id,trainer,c.req.raw);
  notifyCampaign(c,'inventory')(['master',trainer]);
  const bundle=await sheet(c.env,m,JSON.parse(row.state),trainer,row.revision);
  return ok({inventoryId,trainer:bundle.trainer},201);
});
// PATCH/DELETE /admin/inventory/:id — master item editing with PHP parity. The
// reply rebuilds the trainer bundle exactly like the equip route (no roster
// revision bump: the team state is untouched by an inventory edit).
inventoryRouter.all('/admin/inventory/:id{[1-9][0-9]*}',async c=>{
  const db=c.env.DB,m=c.get('member');
  const {trainer}=await adminInventory(db,m,c.get('session').account.id,c.req.param('id'),c.req.raw);
  const row=await db.prepare('SELECT revision,state FROM roster WHERE campaign=? AND trainer=?')
    .bind(m.campaignId,trainer).first<{revision:number;state:string}>();
  if(!row)fail(404,'TRAINER_NOT_AVAILABLE');
  notifyCampaign(c,'inventory')(['master',trainer]);
  return ok(await sheet(c.env,m,JSON.parse(row.state),trainer,row.revision));
});
