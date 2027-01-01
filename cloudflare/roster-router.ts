import {editPokemon,duplicatePokemon,createPokemon} from './pokemon-editor.ts';
import {trainerIndex} from './trainer-sheets.ts';
import {deletePokemon} from './pokemon-delete.ts';
import {Hono} from 'hono';
import {ok,notifyCampaign,type ApiEnv} from './http.ts';
import {sceneChanged} from './sync.ts';
import {gift,slots,masterTransfer} from './team.ts';
import {adminPokemon,speciesMoves} from './admin-pokemon.ts';
import {createTrainer} from './trainer-editor.ts';
import {archiveTrainer} from './trainer-archive.ts';
import {deleteTrainer} from './trainer-delete.ts';
import {roster,sheet} from './roster.ts';
import {changePersonalScreensaver,personalScreensaver} from './screensaver-media.ts';

export const rosterRouter=new Hono<ApiEnv>();
for(const path of ['/player/screensaver-upload','/player/screensaver']){
  rosterRouter.all(path,async c=>{
    const member=c.get('member');
    const remove=path==='/player/screensaver';
    return ok(await changePersonalScreensaver(c.env,member,c.get('session').account.id,c.req.raw,
      ()=>notifyCampaign(c,'inventory')(['master',...(member.trainerId?[member.trainerId]:[])]),remove),remove?200:201);
  });
}
rosterRouter.get('/media/screensaver/:id',async(c,next)=>{
  const raw=c.req.param('id');
  if(!/^[1-9]\d{0,14}$/.test(raw))return next();
  return personalScreensaver(c.env,c.get('member'),Number(raw));
});

rosterRouter.get('/admin/trainers',async c=>ok(await trainerIndex(c.env.DB,c.get('member'))));
for(const path of ['/admin/trainers','/admin/trainers/:source{[1-9][0-9]*}/duplicate']){
  rosterRouter.post(path,async c=>{
    const member=c.get('member');
    const {id,state}=await createTrainer(c.env.DB,member,c.get('session').account.id,c.req.raw,
      c.req.param('source')?Number(c.req.param('source')):undefined);
    notifyCampaign(c,'inventory')(['master']);
    sceneChanged(c.env,c.executionCtx,member.campaignId)();
    return ok({trainerId:Number(id),...await sheet(c.env,member,state,id,0)},201);
  });
}
// PATCH /admin/trainers/:id/archive — master archive toggle (trainer-archive.ts).
rosterRouter.all('/admin/trainers/:id{[1-9][0-9]*}/archive',async c=>
  ok(await archiveTrainer(c.env.DB,c.get('member'),c.get('session').account.id,c.req.param('id'),c.req.raw)));
// DELETE /admin/trainers/:id — master trainer deletion (trainer-delete.ts): the team is released
// to the wild and the trainer is removed; must stay registered before the generic .all() roster loop.
rosterRouter.delete('/admin/trainers/:id{[1-9][0-9]*}',async c=>{
  const member=c.get('member');
  const result=await deleteTrainer(c.env.DB,member,c.get('session').account.id,c.req.param('id'),c.req.raw);
  notifyCampaign(c,'inventory')(['master']);
  sceneChanged(c.env,c.executionCtx,member.campaignId)();
  return ok(result);
});
rosterRouter.get('/admin/pokemon',async c=>ok(await adminPokemon(c.env.DB,c.get('member'),null)));
rosterRouter.get('/admin/pokemon/movepool',async c=>ok(await speciesMoves(c.env.DB,c.get('member'),c.req.query('speciesId'))));
rosterRouter.get('/admin/pokemon/:id{[1-9][0-9]*}',async c=>ok(await adminPokemon(c.env.DB,c.get('member'),Number(c.req.param('id')))));

for(const path of ['/admin/pokemon','/admin/trainers/:id{[1-9][0-9]*}/pokemon']){
  rosterRouter.post(path,async c=>{
    const member=c.get('member');
    const {id,tags}=await createPokemon(c.env.DB,member,c.get('session').account.id,c.req.raw,c.req.param('id'));
    notifyCampaign(c,'inventory')(tags);
    sceneChanged(c.env,c.executionCtx,member.campaignId)();
    return ok(await adminPokemon(c.env.DB,member,id),201);
  });
}

rosterRouter.put('/admin/pokemon/:id{[1-9][0-9]*}',async c=>{
  const id=Number(c.req.param('id')),member=c.get('member');
  const tags=await editPokemon(c.env.DB,member,c.get('session').account.id,id,c.req.raw);
  if(tags.length){
    notifyCampaign(c,'inventory')(tags);
    sceneChanged(c.env,c.executionCtx,member.campaignId)();
  }
  return ok(await adminPokemon(c.env.DB,member,id));
});

rosterRouter.post('/admin/pokemon/:id{[1-9][0-9]*}/duplicate',async c=>{
  const member=c.get('member');
  const {id,tags}=await duplicatePokemon(c.env.DB,member,c.get('session').account.id,Number(c.req.param('id')));
  notifyCampaign(c,'inventory')(tags);
  return ok(await adminPokemon(c.env.DB,member,id),201);
});

rosterRouter.delete('/admin/pokemon/:id{[1-9][0-9]*}',async c=>{
  const member=c.get('member');
  const tags=await deletePokemon(c.env.DB,member,c.get('session').account.id,Number(c.req.param('id')));
  notifyCampaign(c,'inventory')(tags);
  sceneChanged(c.env,c.executionCtx,member.campaignId)();
  return ok({});
});

rosterRouter.post('/admin/pokemon/:id{[1-9][0-9]*}/transfer',async c=>{
  const id=Number(c.req.param('id')),member=c.get('member');
  const tags=await masterTransfer(c.env.DB,member,c.get('session').account.id,id,c.req.raw);
  if(tags.length){
    notifyCampaign(c,'inventory')(tags);
    sceneChanged(c.env,c.executionCtx,member.campaignId)();
  }
  return ok(await adminPokemon(c.env.DB,member,id));
});

rosterRouter.get('/trainers/peers',async(c,next)=>{
  if(c.req.raw.method!=='GET')return next();
  // Solo personaggi con scheda: una riga trainers senza trainer_sheets è un residuo (scheda e
  // roster già eliminati) e non deve restare assegnabile come PG. Gli archiviati restano
  // esclusi come in PHP (is_archived=0 in pokelar_cam_http_peers).
  const peers=await c.env.DB.prepare(`SELECT id,name,trnrCode,trainerType,rank,NULL imageUrl FROM trainers t
    WHERE t.campaign=? AND EXISTS(SELECT 1 FROM trainer_sheets ts WHERE ts.campaign=t.campaign AND ts.trainer=t.id
      AND coalesce(CAST(ts.summary->>'$.is_archived' AS INTEGER),0)=0)
    ORDER BY t.trainerType,t.name,t.id`)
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
  sceneChanged(c.env,c.executionCtx,c.get('member').campaignId)();
  return ok({});
});
for(const path of ['/admin/trainers/:id{[1-9][0-9]*}/skills','/admin/trainers/:id{[1-9][0-9]*}/pokedex','/admin/trainers/:id{[1-9][0-9]*}/pokemon/reorder','/admin/inventory/:id{[1-9][0-9]*}/equip','/admin/trainers/:id{[0-9]+}',
  '/trainers/me','/trainers/me/modules','/trainers/me/sync','/trainers/me/vitals',
  '/trainers/me/pokemon/:id{[0-9]+}/vitals','/trainers/me/pokemon/:id{[0-9]+}/transfer']){
  rosterRouter.all(path,async c=>ok(await roster(c.env,c.get('member'),c.get('session').account.id,c.req.raw,c.req.path,
    (id,scene)=>{
      notifyCampaign(c,'inventory')(['master',id]);
      if(scene)sceneChanged(c.env,c.executionCtx,c.get('member').campaignId)();
    })));
}
