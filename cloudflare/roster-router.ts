import {Hono} from 'hono';
import {ok,notifyCampaign,type ApiEnv} from './http.ts';
import {gift,slots} from './team.ts';
import {adminPokemon} from './admin-pokemon.ts';
import {roster} from './roster.ts';

export const rosterRouter=new Hono<ApiEnv>();

rosterRouter.get('/admin/pokemon',async c=>ok(await adminPokemon(c.env.DB,c.get('member'),null)));
rosterRouter.get('/admin/pokemon/:id{[1-9][0-9]*}',async c=>ok(await adminPokemon(c.env.DB,c.get('member'),Number(c.req.param('id')))));

rosterRouter.get('/trainers/peers',async(c,next)=>{
  if(c.req.raw.method!=='GET')return next();
  const peers=await c.env.DB.prepare('SELECT id,name,trnrCode,trainerType,rank,NULL imageUrl FROM trainers WHERE campaign=? ORDER BY trainerType,name,id')
    .bind(c.get('member').campaignId).all();
  return ok({peers:peers.results});
});
rosterRouter.get('/trainers/peers/:peer/slots',async(c,next)=>{
  const peer=c.req.path.split('/')[3];
  if(c.req.raw.method!=='GET'||!/^[1-9]\d*$/.test(peer))return next();
  return ok(await slots(c.env.DB,c.get('member').campaignId,peer));
});
rosterRouter.post('/trainers/me/pokemon/:id/gift',async(c,next)=>{
  const id=c.req.path.split('/')[4];
  if(!/^[1-9]\d*$/.test(id)||!Number.isSafeInteger(Number(id)))return next();
  const tags=await gift(c.env.DB,c.get('member'),c.get('session').account.id,Number(id),c.req.raw);
  notifyCampaign(c,'inventory')(tags);
  return ok({});
});
for(const path of ['/admin/trainers/:id{[1-9][0-9]*}/pokemon/reorder','/admin/inventory/:id{[1-9][0-9]*}/equip','/admin/trainers/:id{[0-9]+}',
  '/trainers/me','/trainers/me/modules','/trainers/me/sync','/trainers/me/vitals',
  '/trainers/me/pokemon/:id{[0-9]+}/vitals','/trainers/me/pokemon/:id{[0-9]+}/transfer']){
  rosterRouter.all(path,async c=>ok(await roster(c.env,c.get('member'),c.get('session').account.id,c.req.raw,c.req.path,
    id=>notifyCampaign(c,'inventory')(['master',id]))));
}
