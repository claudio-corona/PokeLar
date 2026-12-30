import {masterRequests} from './master-requests.ts';
import {craftingReceipt,resolveCrafting} from './crafting-resolve.ts';
import {saveCraftingRecipe,saveCraftingStation} from './crafting-editor.ts';
import {masterCraftingRecipes,playerCraftingCatalogue} from './crafting-catalogue.ts';
import {foragingCooperation,foragingInviteHistory,inviteForaging,updateForagingInvite} from './foraging-invites.ts';
import {craftingInviteRows,inviteCrafting,isCraftingInviteId,updateCraftingInvite} from './crafting-invites.ts';
import {authorizedCrafting,decideCraftingReview,hasCraftingReview,listCraftingReviews,requestCraftingReview} from './crafting-reviews.ts';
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
for(const master of [false,true])for(const mode of ['history','sessions']){
  const path=(master?'/admin':'')+'/activities/'+mode;
  activitiesRouter.get(path+'/:before?',async c=>ok(await activityHistory(
    c.env.DB,c.get('member'),master,c.req.param('before'),mode==='sessions')));
}

activitiesRouter.post('/activities/cf/preview',async c=>{
  const body=await c.req.json<{kind?:unknown;command?:unknown}>().catch(()=>null);
  if(body?.kind==='crafting'){
    const {plan}=await authorizedCrafting(c.env.DB,c.get('member'),c.get('session').account.id,body.kind,body.command);
    return ok(plan.summary);
  }
  const {plan}=await authorizedForaging(c.env.DB,c.get('member'),c.get('session').account.id,body?.kind,body?.command);
  return ok(plan.summary);
});
const mergedReviews=async(db:D1Database,member:Parameters<typeof listForagingReviews>[1],account:string,master:boolean)=>{
  const [foraging,crafting]=await Promise.all([
    listForagingReviews(db,member,account,master),
    listCraftingReviews(db,member,account,master),
  ]);
  const reviews=[...foraging.reviews,...crafting].sort((a,b)=>{
    const ap=a.status==='pending'?0:1,bp=b.status==='pending'?0:1;
    if(ap!==bp)return ap-bp;
    return b.id.localeCompare(a.id);
  }).slice(0,100);
  return {ready:true,writable:foraging.writable,reviews};
};
activitiesRouter.get('/admin/requests',async c=>ok(await masterRequests(c.env.DB,c.get('member'),
  ()=>mergedReviews(c.env.DB,c.get('member'),c.get('session').account.id,true))));
activitiesRouter.get('/activities/cf/reviews',async c=>ok(await mergedReviews(
  c.env.DB,c.get('member'),c.get('session').account.id,false)));
activitiesRouter.get('/admin/activities/cf/reviews',async c=>ok(await mergedReviews(
  c.env.DB,c.get('member'),c.get('session').account.id,true)));
activitiesRouter.post('/activities/cf/request-review',async c=>{
  const body=await c.req.json<{kind?:unknown}>().catch(()=>null);
  return ok(body?.kind==='crafting'
    ?await requestCraftingReview(c.env.DB,c.get('member'),c.get('session').account.id,body)
    :await requestForagingReview(c.env.DB,c.get('member'),c.get('session').account.id,body));
});
activitiesRouter.post('/admin/activities/cf/decide-review',async c=>{
  const body=await c.req.json<{id?:unknown}>().catch(()=>null);
  const member=c.get('member');
  if(await hasCraftingReview(c.env.DB,member.campaignId,body?.id)){
    return ok(await decideCraftingReview(c.env.DB,member,c.get('session').account.id,body));
  }
  return ok(await decideForagingReview(c.env.DB,member,c.get('session').account.id,body));
});
for(const cooperative of [false,true]){
  activitiesRouter.post('/activities/cf/'+(cooperative?'execute-invite':'resolve'),async c=>{
    const member=c.get('member');
    const body=await c.req.json<Record<string,unknown>>().catch(()=>null);
    const notify=(helper?:string)=>notifyCampaign(c,'inventory')([
      'master',...(member.trainerId?[member.trainerId]:[]),...(helper?[helper]:[])
    ]);
    if((!cooperative&&body?.kind==='crafting')||(cooperative&&isCraftingInviteId(body?.id)))
      return ok(await resolveCrafting(c.env.DB,member,c.get('session').account,body,notify,cooperative));
    return ok(await resolveForaging(c.env.DB,member,c.get('session').account,body,notify,cooperative));
  });
}
activitiesRouter.get('/activities/cf/collaboration',async c=>{
  const member=c.get('member'),account=c.get('session').account.id;
  const [foraging,crafting]=await Promise.all([
    foragingCooperation(c.env.DB,member,account),
    craftingInviteRows(c.env.DB,member,account,false),
  ]);
  return ok({...foraging,proposals:[...foraging.proposals,...crafting]});
});
activitiesRouter.post('/activities/cf/invite',async c=>{
  const body=await c.req.json<{kind?:unknown}>().catch(()=>null);
  return ok(body?.kind==='crafting'
    ?await inviteCrafting(c.env.DB,c.get('member'),c.get('session').account.id,body)
    :await inviteForaging(c.env.DB,c.get('member'),c.get('session').account.id,body));
});
for(const cancel of [false,true]){
  activitiesRouter.post('/activities/cf/'+(cancel?'cancel-invite':'decide-invite'),async c=>{
    const body=await c.req.json<{id?:unknown}>().catch(()=>null);
    return ok(isCraftingInviteId(body?.id)
      ?await updateCraftingInvite(c.env.DB,c.get('member'),c.get('session').account.id,body,cancel)
      :await updateForagingInvite(c.env.DB,c.get('member'),c.get('session').account.id,body,cancel));
  });
}
for(const master of [false,true]){
  const path=(master?'/admin':'')+'/activities/invites';
  activitiesRouter.get(path+'/:before?',async c=>{
    const member=c.get('member'),account=c.get('session').account.id;
    const before=c.req.param('before');
    // Keep independent cursors when both histories have more pages.
    const pair=before?.match(/^([1-9]\d{0,14})~(c:[1-9]\d{0,14})$/);
    const f=pair?.[1]??(isCraftingInviteId(before)?undefined:before);
    const k=pair?.[2]??(isCraftingInviteId(before)?before:undefined);
    const [foraging,crafting]=await Promise.all([
      before&&!f?{rows:[],nextBefore:null}:foragingInviteHistory(c.env.DB,member,account,master,f),
      before&&!k?[]:craftingInviteRows(c.env.DB,member,account,master,k),
    ]);
    const next=[foraging.nextBefore,crafting.length>20?crafting[19].id:null].filter(Boolean).join('~');
    return ok({ready:true,rows:[...foraging.rows,...crafting.slice(0,20)],nextBefore:next||null});
  });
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
  return ok({ready:true,readOnly:false,willCurrent:state.will_current??0,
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

activitiesRouter.post('/activities/skill/roll',async c=>{
  const {performSkillRoll}=await import('./skill-roll.ts');
  const member=c.get('member');
  const result=await performSkillRoll(c.env.DB,member,c.get('session').account,await c.req.json().catch(()=>null));
  notifyCampaign(c,'inventory')(['master',...(member.trainerId?[member.trainerId]:[])]);
  return ok(result);
});
