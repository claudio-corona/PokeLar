import {craftingReceipt,resolveCrafting} from './crafting-resolve.ts';
import {prepareCrafting} from './crafting-preview.ts';
import {saveCraftingRecipe,saveCraftingStation} from './crafting-editor.ts';
import {masterCraftingRecipes,playerCraftingCatalogue} from './crafting-catalogue.ts';
import {foragingCooperation,foragingInviteHistory,inviteForaging,updateForagingInvite} from './foraging-invites.ts';
import {activityHistory} from './activity-history.ts';
import {foragingReceipt,resolveForaging} from './foraging-resolve.ts';
import {foragingSupport} from './foraging-preview.ts';
import {authorizedForaging,decideForagingReview,listForagingReviews,requestForagingReview} from './foraging-reviews.ts';
import {equippedModuleLevel,type Module} from './devices.ts';
import {masterForaging,provisionForagingMaterials,saveForaging} from './foraging-config.ts';
import {activityDay,updateActivityDay} from './activity-day.ts';
import {trainingCatalog} from './training-catalog.ts';
import {trainingRequest,trainingSessionStart,trainingRoll,trainingDecide,trainingReconcile} from './training.ts';
import {TRAINING_ERRORS} from './training-types.ts';
import {repairCatalog,repairConfigure,repairPreview,repairStart,repairFinish,repairReconcile} from './repair.ts';
import {sceneChanged} from './sync.ts';
import {Hono} from 'hono';
import {fail} from './auth.ts';
import {ok,notifyCampaign,type ApiEnv} from './http.ts';
import {locationCover,roomAllowed,trainerInBattle} from './locations.ts';

export const activitiesRouter=new Hono<ApiEnv>();
for(const master of [false,true]){
  const path=(master?'/admin':'')+'/activities/history';
  activitiesRouter.get(path,async c=>ok(await activityHistory(c.env.DB,c.get('member'),master)));
  activitiesRouter.get(path+'/:before',async c=>ok(await activityHistory(c.env.DB,c.get('member'),master,c.req.param('before'))));
}

activitiesRouter.post('/activities/cf/preview',async c=>{
  const body=await c.req.json<{kind?:unknown;command?:unknown}>().catch(()=>null);
  if(body?.kind==='crafting')return ok((await prepareCrafting(c.env.DB,c.get('member'),c.get('session').account.id,body.command)).summary);
  const {plan}=await authorizedForaging(c.env.DB,c.get('member'),c.get('session').account.id,body?.kind,body?.command);
  return ok(plan.summary);
});
activitiesRouter.get('/activities/cf/reviews',async c=>ok(await listForagingReviews(
  c.env.DB,c.get('member'),c.get('session').account.id,false)));
activitiesRouter.get('/admin/activities/cf/reviews',async c=>ok(await listForagingReviews(
  c.env.DB,c.get('member'),c.get('session').account.id,true)));
activitiesRouter.post('/activities/cf/request-review',async c=>ok(await requestForagingReview(
  c.env.DB,c.get('member'),c.get('session').account.id,await c.req.json().catch(()=>null))));
activitiesRouter.post('/admin/activities/cf/decide-review',async c=>ok(await decideForagingReview(
  c.env.DB,c.get('member'),c.get('session').account.id,await c.req.json().catch(()=>null))));
for(const cooperative of [false,true]){
  activitiesRouter.post('/activities/cf/'+(cooperative?'execute-invite':'resolve'),async c=>{
    const member=c.get('member');
    const body=await c.req.json<Record<string,unknown>>().catch(()=>null);
    const notify=(helper?:string)=>notifyCampaign(c,'inventory')([
      'master',...(member.trainerId?[member.trainerId]:[]),...(helper?[helper]:[])
    ]);
    if(!cooperative&&body?.kind==='crafting')return ok(await resolveCrafting(
      c.env.DB,member,c.get('session').account,body,notify));
    return ok(await resolveForaging(c.env.DB,member,c.get('session').account,body,notify,cooperative));
  });
}
activitiesRouter.get('/activities/cf/collaboration',async c=>ok(await foragingCooperation(
  c.env.DB,c.get('member'),c.get('session').account.id)));
activitiesRouter.post('/activities/cf/invite',async c=>ok(await inviteForaging(
  c.env.DB,c.get('member'),c.get('session').account.id,await c.req.json().catch(()=>null))));
for(const cancel of [false,true]){
  activitiesRouter.post('/activities/cf/'+(cancel?'cancel-invite':'decide-invite'),async c=>ok(await updateForagingInvite(
    c.env.DB,c.get('member'),c.get('session').account.id,await c.req.json().catch(()=>null),cancel)));
}
for(const master of [false,true]){
  const path=(master?'/admin':'')+'/activities/invites';
  activitiesRouter.get(path,async c=>ok(await foragingInviteHistory(c.env.DB,c.get('member'),c.get('session').account.id,master)));
  activitiesRouter.get(path+'/:before',async c=>ok(await foragingInviteHistory(
    c.env.DB,c.get('member'),c.get('session').account.id,master,c.req.param('before'))));
}
activitiesRouter.get('/activities/cf/receipt/:key',async c=>{
  const args=[c.env.DB,c.get('member'),c.get('session').account.id,c.req.param('key')] as const;
  const receipt=await craftingReceipt(...args);
  return ok(receipt??await foragingReceipt(...args));
});
activitiesRouter.get('/admin/activities/cf/recipes',async c=>ok(await masterCraftingRecipes(c.env.DB,c.get('member'))));
activitiesRouter.put('/admin/activities/cf/recipes',async c=>ok(await saveCraftingRecipe(c.env.DB,c.get('member'),c.get('session').account.id,await c.req.json().catch(()=>null))));
activitiesRouter.put('/admin/activities/cf/station',async c=>ok(await saveCraftingStation(c.env.DB,c.get('member'),c.get('session').account.id,await c.req.json().catch(()=>null))));
activitiesRouter.get('/admin/activities/cf',async c=>ok(await masterForaging(c.env.DB,c.get('member'))));
activitiesRouter.put('/admin/activities/cf/resources',async c=>ok(await saveForaging(c.env.DB,c.get('member'),c.get('session').account.id,c.req.raw)));
activitiesRouter.put('/admin/activities/cf/materials',async c=>ok(await provisionForagingMaterials(c.env.DB,c.get('member'),c.get('session').account.id,c.req.raw)));

activitiesRouter.get('/activities/day',async c=>{
  const member=c.get('member');
  if(member.role!=='trainer')fail(403,'TRAINER_REQUIRED');
  return ok(await activityDay(c.env.DB,member));
});
activitiesRouter.get('/admin/activities/day',async c=>{
  const member=c.get('member');
  if(member.role!=='master')fail(403,'MASTER_ONLY');
  return ok(await activityDay(c.env.DB,member));
});
for(const kind of ['window','budget'] as const){
  activitiesRouter.put('/admin/activities/'+(kind==='budget'?'budgets':kind),async c=>
    ok(await updateActivityDay(c.env.DB,c.get('member'),c.get('session').account.id,c.req.raw,kind)));
}
activitiesRouter.get('/activities/training',async c=>ok(await trainingCatalog(
  c.env.DB,c.get('member'),c.get('session').account.id)));
activitiesRouter.get('/admin/activities/training',async c=>ok(await trainingCatalog(
  c.env.DB,c.get('member'),c.get('session').account.id,true)));
// pokelar_as_training_api POST routes. PHP line 78 gates the role first (the
// global middleware already rejects non-active members on every POST); then
// the api-layer body checks with the exact messages, then the domain call.
// The legacy pre-cutover request path (PHP 79-88) belongs to 3.01: absent.
activitiesRouter.post('/activities/training/request',async c=>{
  if(c.get('member').role!=='trainer')fail(403,'ACCESS_DENIED',TRAINING_ERRORS.accessDenied[1]);
  const body=await c.req.json<Record<string,unknown>>().catch(()=>null);
  if(!body||Object.keys(body).some(key=>!['requestKey','command'].includes(key))||
    typeof body.requestKey!=='string'||!body.command||typeof body.command!=='object'||Array.isArray(body.command))
    fail(400,'INVALID_BODY',TRAINING_ERRORS.invalidBody[1]);
  return ok(await trainingRequest(c.env.DB,c.get('member'),c.get('session').account.id,body.requestKey,body.command));
});
activitiesRouter.post('/activities/training/start',async c=>{
  if(c.get('member').role!=='trainer')fail(403,'ACCESS_DENIED',TRAINING_ERRORS.accessDenied[1]);
  const body=await c.req.json<Record<string,unknown>>().catch(()=>null);
  if(!body||Object.keys(body).some(key=>!['requestKey','command'].includes(key))||
    typeof body.requestKey!=='string'||!body.command||typeof body.command!=='object'||Array.isArray(body.command))
    fail(400,'INVALID_BODY',TRAINING_ERRORS.invalidBody[1]);
  return ok(await trainingSessionStart(c.env.DB,c.get('member'),c.get('session').account.id,body.requestKey,body.command));
});
activitiesRouter.post('/activities/training/roll',async c=>{
  if(c.get('member').role!=='trainer')fail(403,'ACCESS_DENIED',TRAINING_ERRORS.accessDenied[1]);
  const body=await c.req.json<Record<string,unknown>>().catch(()=>null);
  if(!body||Object.keys(body).some(key=>!['requestKey','sessionId','command'].includes(key))||
    typeof body.requestKey!=='string'||!body.command||typeof body.command!=='object'||Array.isArray(body.command))
    fail(400,'INVALID_BODY',TRAINING_ERRORS.invalidBody[1]);
  if(typeof body.sessionId!=='string')fail(400,'INVALID_SESSION',TRAINING_ERRORS.invalidSession[1]);
  return ok(await trainingRoll(c.env.DB,c.get('member'),c.get('session').account.id,body.sessionId,body.requestKey,body.command));
});
activitiesRouter.post('/admin/activities/training/decide',async c=>{
  if(c.get('member').role!=='master')fail(403,'ACCESS_DENIED',TRAINING_ERRORS.accessDenied[1]);
  const body=await c.req.json<Record<string,unknown>>().catch(()=>null);
  if(!body||Object.keys(body).some(key=>!['entryId','revision','approval'].includes(key))||
    typeof body.entryId!=='string'||typeof body.revision!=='string'||!('approval' in body)||
    (body.approval!==null&&typeof body.approval!=='object'))
    fail(400,'INVALID_DECISION',TRAINING_ERRORS.invalidDecision[1]);
  return ok(await trainingDecide(c.env.DB,c.get('member'),c.get('session').account.id,body.entryId,body.revision,body.approval));
});
activitiesRouter.post('/admin/activities/training/reconcile',async c=>{
  if(c.get('member').role!=='master')fail(403,'ACCESS_DENIED',TRAINING_ERRORS.accessDenied[1]);
  const body=await c.req.json<Record<string,unknown>>().catch(()=>null);
  if(!body||Object.keys(body).some(key=>!['sessionId','requestKey','command'].includes(key))||
    typeof body.sessionId!=='string'||typeof body.requestKey!=='string'||
    !body.command||typeof body.command!=='object'||Array.isArray(body.command))
    fail(400,'INVALID_DECISION',TRAINING_ERRORS.invalidDecision[1]);
  return ok(await trainingReconcile(c.env.DB,c.get('member'),c.get('session').account.id,body.sessionId,body.requestKey,body.command));
});


activitiesRouter.get('/activities/repair',async c=>ok(await repairCatalog(
  c.env.DB,c.get('member'),c.get('session').account.id,false)));
activitiesRouter.get('/admin/activities/repair',async c=>ok(await repairCatalog(
  c.env.DB,c.get('member'),c.get('session').account.id,true)));
activitiesRouter.put('/admin/activities/repair/config',async c=>ok(await repairConfigure(
  c.env.DB,c.get('member'),c.get('session').account.id,await c.req.json().catch(()=>null))));
activitiesRouter.post('/activities/repair/preview',async c=>ok(await repairPreview(
  c.env.DB,c.get('member'),await c.req.json().catch(()=>null))));
activitiesRouter.post('/activities/repair/start',async c=>{
  const member=c.get('member');
  const notify=(trainerId:string)=>notifyCampaign(c,'inventory')(['master',trainerId]);
  return ok(await repairStart(c.env.DB,member,c.get('session').account.id,await c.req.json().catch(()=>null),notify));
});
activitiesRouter.post('/admin/activities/repair/finish',async c=>{
  const member=c.get('member');
  const notify=(trainerId:string)=>notifyCampaign(c,'inventory')(['master',trainerId]);
  return ok(await repairFinish(c.env.DB,member,c.get('session').account.id,await c.req.json().catch(()=>null),
    notify,sceneChanged(c.env,c.executionCtx,member.campaignId)));
});
activitiesRouter.post('/admin/activities/repair/reconcile',async c=>{
  const member=c.get('member');
  const notify=(trainerId:string)=>notifyCampaign(c,'inventory')(['master',trainerId]);
  return ok(await repairReconcile(c.env.DB,member,c.get('session').account.id,await c.req.json().catch(()=>null),notify));
});

activitiesRouter.get('/activities/cf',async c=>{
  const member=c.get('member');
  if(member.role!=='trainer'||!member.trainerId||member.status!=='active')fail(403,'TRAINER_REQUIRED');
  const db=c.env.DB;
  const {campaignId,trainerId}=member;
  const state=await db.prepare(`SELECT CAST(clock.hour/24 AS INTEGER) day,
      w.enabled window_enabled,w.revision window_revision,b.enabled budget_enabled,
      b.budget,b.spent,b.revision budget_revision,
      p.location,p.revision position_revision,t.powered,
      r.state->'$.modules' equipped_modules,r.state->>'$.trainer.willCurrent' will_current,
      ${trainerInBattle} suspended
    FROM trainers t
    LEFT JOIN roster r ON r.campaign=t.campaign AND r.trainer=t.id
    LEFT JOIN campaign_clock clock ON clock.campaign=t.campaign
    LEFT JOIN activity_windows w ON w.campaign=t.campaign AND w.day=CAST(clock.hour/24 AS INTEGER)
    LEFT JOIN activity_budgets b ON b.campaign=t.campaign AND b.trainer=t.id AND b.day=CAST(clock.hour/24 AS INTEGER)
    LEFT JOIN scene_positions p ON p.campaign=t.campaign AND p.trainer=t.id
    WHERE t.campaign=? AND t.id=? AND t.trainerType='PG'`)
    .bind(campaignId,trainerId,campaignId,trainerId).first<{
      day:number|null;window_enabled:number|null;window_revision:number|null;budget_enabled:number|null;
      budget:number|null;spent:number|null;budget_revision:number|null;location:number|null;
      position_revision:number|null;suspended:number;powered:number;equipped_modules:string|null;will_current:number|null
    }>();
  if(!state)fail(403,'TRAINER_REQUIRED');
  const current=state.location===null?null:await db.prepare(`SELECT d.location locationId,? positionRevision
    FROM location_directory d LEFT JOIN scene_location_acl a
      ON a.campaign=d.campaign AND a.location=d.location AND a.trainer=?
    WHERE d.campaign=? AND d.location=?
      AND ${roomAllowed('d','a')}`)
    .bind(state.position_revision,trainerId,campaignId,state.location).first<{locationId:number;positionRevision:number}>();
  const day={trainerId:Number(trainerId),day:state.day,
    available:!!state.window_enabled&&!!state.budget_enabled,
    window:state.day===null?null:{enabled:!!state.window_enabled,revision:String(state.window_revision??0)},
    budget:state.day===null?null:{enabled:!!state.budget_enabled,revision:String(state.budget_revision??0),
      budgetUT:state.budget??8,spentUT:state.spent??0,remainingUT:(state.budget??8)-(state.spent??0)}};
  const rows=state.suspended?[]:(await db.prepare(`SELECT r.location,r.revision,r.remaining,r.materials,
      coalesce(nullif(d.master_view->>'$.public_name',''),d.master_view->>'$.name') name,
      d.master_view->>'$.description' description,d.master_view->>'$.cover_asset_id' asset
    FROM activity_resources r JOIN location_directory d USING(campaign,location)
    WHERE r.campaign=? AND r.enabled=1 AND EXISTS(SELECT 1 FROM json_each(r.materials))
    ORDER BY name,r.location`).bind(campaignId).all<{
      location:number;revision:number;remaining:number|null;materials:string;name:string;description:string|null;asset:number|null
    }>()).results;
  const foragingLocations=rows.map(row=>{
    const materials=JSON.parse(row.materials) as Record<string,{slug:string;name:string}[]>;
    return {locationId:row.location,name:row.name,description:row.description??undefined,revision:String(row.revision),
      remaining:row.remaining,activities:Object.keys(materials),materials,
      imageUrl:row.asset===null?undefined:`/api/activities/cf/cover/${row.location}/${row.asset}`};
  });
  const equipped=JSON.parse(state.equipped_modules??'[]') as Module[];
  const modules=state.powered&&!state.suspended?['SCAN','REPAIR','MED'].filter(id=>equippedModuleLevel(equipped,id)):[];
  const crafting=current&&!state.suspended?await playerCraftingCatalogue(db,member,current.locationId):null;
  return ok({ready:true,readOnly:true,foragingDigital:true,craftingDigital:true,willCurrent:state.will_current??0,
    day,current,foragingLocations,suspended:!!state.suspended,
    resources:foragingLocations.find(location=>location.locationId===current?.locationId)??null,
    recipes:crafting?.recipes??[],stations:crafting?.stations??[],portable:crafting?.portable??[],
    craftingPresentation:crafting?.craftingPresentation,modules,items:[...new Map([...(crafting?.craftingItems??[]),
      ...foragingLocations.flatMap(location=>Object.values(location.materials).flat())].map(item=>[item.slug,item])).values()],supportPokemon:state.suspended?[]:await foragingSupport(db,member)});
});

activitiesRouter.get('/activities/cf/cover/:location/:asset',async c=>{
  const {location,asset}=c.req.param();
  if(![location,asset].every(id=>/^[1-9]\d{0,14}$/.test(id)))fail(404,'MEDIA_NOT_AVAILABLE');
  return locationCover(c.env.DB,c.env.MEDIA,c.get('member'),Number(location),Number(asset),true);
});
