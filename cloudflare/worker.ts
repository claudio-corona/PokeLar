import {locationDirectory,masterMapAsset,masterScene,playerLocation,playerMapRoute,playerMove,resolveMove,setMovementMode} from './locations.ts';
import {confirmRest} from './item-effects.ts';
import {battery,pokemonCenter,collectiveMeal,advanceClock,cancelCampaignEffects} from './battery.ts';
import {saveTarget,readTarget} from './target.ts';
import {devices,devicePath,projection} from './devices.ts';
import {gift,slots} from './team.ts';
import {inventory,inventoryPath,bag,useItem} from './inventory.ts';
import {rules} from './rules.ts';
import {archive,upload} from './archive.ts';
import {modules,dexView} from './dex.ts';
import {roster} from './roster.ts';
import {audio} from './audio.ts';
import {fail,hash,identity,login,membershipSQL,type Env,type Member} from './auth.ts';
import {room,ticket,connect} from './sync.ts';
import {radio} from './com.ts';
export {CampaignRoom} from './sync.ts';

const headers={'cache-control':'private, no-store','x-content-type-options':'nosniff'};
const ok=(data:unknown,status=200)=>Response.json({ok:true,...data as object},{status,headers});

async function notes(db:D1Database,m:Member,req:Request){
  if(!m.trainerId)fail(403,'TRAINER_REQUIRED');
  const args=[m.campaignId,m.trainerId];
  const empty=await hash('');
  if(req.method==='GET'){
    return ok(await db.prepare('SELECT id,body text,version FROM notes WHERE campaign=? AND trainer=?').bind(...args).first()
      ?? {id:null,text:'',version:empty});
  }
  if(req.method!=='PUT')fail(405,'METHOD');
  const {text,version}=await req.json<{text:string;version:string}>();
  if(typeof text!=='string'||[...text].length>100000||typeof version!=='string')fail(400,'INVALID_NOTE');
  // Compare-and-swap also guards the first save racing another tab.
  const row=await db.prepare(`INSERT INTO notes(campaign,trainer,body,version)
    SELECT ?,?,?,? WHERE ?=? OR EXISTS(SELECT 1 FROM notes WHERE campaign=? AND trainer=?)
    ON CONFLICT(campaign,trainer) DO UPDATE SET body=excluded.body,version=excluded.version
    WHERE notes.version=? RETURNING id,body text,version`).bind(...args,text,await hash(text),version,empty,...args,version).first();
  if(!row)fail(409,'NOTE_CONFLICT','NOTE aggiornate in un’altra finestra. Riapri il documento prima di salvare.');
  return ok(row);
}

async function api(env:Env,req:Request,path:string,ctx:ExecutionContext){
  const db=env.DB;
  const get=req.method==='GET';
  if(get&&path==='/health'){
    const ready=!!await db.prepare('SELECT 1 FROM members LIMIT 1').first();
    return ok({dbConnected:true,schemaReady:ready,dataMode:'db_only',runtime:'cloudflare'});
  }
  if(get&&path==='/sync/connect')return connect(env,req);
  const exchange=req.method==='POST'&&path==='/auth/google';
  const token=exchange?await login(env,req):req.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1]??'';
  const {platformRole,...account}=await identity(db,token);
  if(exchange||get&&path==='/auth/me'){
    const {results:campaigns}=await db.prepare(`SELECT campaignId,name,status,role,trainerId,revision FROM (${membershipSQL})
      WHERE account=? ORDER BY name,campaignId`).bind(account.id).all<Member>();
    return ok({sessionKind:'campaign',account,platformRole,campaigns,selectedCampaignId:campaigns.length===1?campaigns[0].campaignId:null,
      sessionToken:exchange?token:undefined});
  }
  const campaign=req.headers.get('x-pokelar-campaign');
  const m=await db.prepare(membershipSQL+' AND m.account=? AND c.id=?').bind(account.id,campaign).first<Member>();
  if(!m)fail(403,'CAMPAIGN_NOT_AVAILABLE');
  if(m.revision!==req.headers.get('x-pokelar-context-revision'))fail(409,'CONTEXT_STALE');
  if(!get&&m.status!=='active')fail(403,'CAMPAIGN_ARCHIVED');
  const peer=/^\/trainers\/peers\/([1-9]\d*)\/slots$/.exec(path);
  if(get&&peer)return ok(await slots(db,m.campaignId,peer[1]));
  const transfer=/^\/trainers\/me\/pokemon\/([1-9]\d*)\/gift$/.exec(path);
  if(req.method==='POST'&&transfer){
    const tags=await gift(db,m,account.id,Number(transfer[1]),req);
    ctx.waitUntil(room(env,m.campaignId).fetch('https://room/inventory',{method:'POST',body:JSON.stringify(tags)}).then(()=>{}));
    return ok({});
  }
  if(path==='/progression/rules')return ok(await rules(db,m,account.id,req));
  if(path==='/trainers/me/inventory/adjust')fail(403,'INVENTORY_ADJUST_FORBIDDEN');
  if(get&&path==='/trainers/me/inventory'&&m.trainerId){
    const {items,token}=await bag(db,m.campaignId,m.trainerId);
    const row=await db.prepare('SELECT revision FROM roster WHERE campaign=? AND trainer=?').bind(m.campaignId,m.trainerId).first<{revision:number}>();
    return ok({items,token,teamVersion:row?.revision});
  }
  const notifyInventory=(tags:string[])=>{
    ctx.waitUntil(room(env,m.campaignId).fetch('https://room/inventory',{method:'POST',body:JSON.stringify(tags)}).then(()=>{}));
  };
  if(path==='/locations/published'||path==='/admin/locations')return ok(await locationDirectory(db,m,path,req));
  if(/^\/locations\/(?:me\/image\/[a-f0-9]{64}|map-history(?:\/[1-9]\d{0,14}(?:\/image\/[a-f0-9]{64})?)?)$/.test(path))
    return playerMapRoute(db,env.MEDIA,m,path,req);
  if(path==='/locations/actions')return ok(await playerMove(db,m,account.id,req));
  if(path==='/locations/me')return ok(await playerLocation(db,m,req));
  const moveRequest=/^\/admin\/location-live\/requests\/([1-9]\d{0,14})$/.exec(path);
  if(moveRequest)return ok(await resolveMove(db,m,Number(moveRequest[1]),req));
  if(path==='/admin/location-live')return ok(await (req.method==='POST'?setMovementMode(db,m,req):masterScene(db,m,req)));
  const mapAsset=get&&/^\/media\/asset\/([1-9]\d{0,14})$/.exec(path);
  if(mapAsset){const image=await masterMapAsset(db,env.MEDIA,m,Number(mapAsset[1]));if(image)return image;}
  if(path==='/items/use')return ok(await useItem(db,m,account.id,req,notifyInventory));
  if(path==='/admin/campaign/center')return ok(await pokemonCenter(db,m,req,notifyInventory));
  if(path==='/admin/campaign/feed')return ok(await collectiveMeal(db,m,req,notifyInventory));
  if(path==='/admin/campaign/time')return ok(await advanceClock(db,m,req,notifyInventory));
  if(path==='/admin/campaign/effects/cancel')return ok(await cancelCampaignEffects(db,m,req,notifyInventory));
  const rest=/^\/admin\/campaign\/rest\/([1-9]\d*)$/u.exec(path);
  if(rest&&Number.isSafeInteger(Number(rest[1])))return ok(await confirmRest(db,m,req,Number(rest[1]),notifyInventory));
  if((get&&path==='/trainers/me/device')||['/admin/campaign','/admin/campaign/battery-rate','/admin/campaign/battery-adjust'].includes(path))
    return ok(await battery(db,m,account.id,path,req));
  if(devicePath.test(path))return ok(await devices(db,m,account.id,path,req,notifyInventory));
  if(get&&path.startsWith('/master/modules/')&&path!=='/master/modules/DEX'){
    const moduleId=path.slice('/master/modules/'.length).toUpperCase();
    const {moduleResponses}=await projection(db,m,moduleId);
    return ok({moduleId,...moduleResponses[moduleId]??{tiers:{},lastUpdated:''}});
  }
  if(inventoryPath.test(path)){
    const {data,tags}=await inventory(db,m,account.id,path,req);
    notifyInventory(tags);
    return ok(data);
  }
  if(get&&path==='/sync/ticket')return ok(await ticket(env,m,token));
  if(/^\/admin\/inventory\/[1-9]\d*\/equip$/.test(path)||/^\/admin\/trainers\/\d+$/.test(path)||/^\/trainers\/me(?:\/(?:modules|sync|vitals|pokemon\/\d+\/(?:vitals|transfer)))?$/.test(path))
    return ok(await roster(env,m,account.id,req,path,id=>notifyInventory(['master',id])));
  if(path==='/archive/notes')return notes(db,m,req);
  if(path==='/admin/upload')return ok(await upload(env,m,account.id,req),201);
  if(['/archive/','/admin/archive','/media/archive/','/media/admin/archive/','/media/admin/attachment/'].some(prefix=>path.startsWith(prefix))){
    const result=await archive(env,m,account.id,req,path,tags=>{
      ctx.waitUntil(room(env,m.campaignId).fetch('https://room/archive',{method:'POST',body:JSON.stringify([...new Set(tags)])}).then(()=>{}));
    });
    return result instanceof Response?result:ok(result);
  }
  if(['/dice/logs','/trainers/me/pokedex'].includes(path))return ok(await modules(db,m,account.email,req,path));
  if(get&&path==='/trainers/peers'){
    const peers=await db.prepare('SELECT id,name,trnrCode,trainerType,rank,NULL imageUrl FROM trainers WHERE campaign=? ORDER BY trainerType,name,id').bind(campaign).all();
    return ok({peers:peers.results});
  }
  if(/^\/(admin\/)?com\//.test(path)){
    if(m.trainerId&&!await db.prepare('SELECT 1 FROM trainers WHERE campaign=? AND id=? AND powered=1').bind(campaign,m.trainerId).first())
      fail(403,'DEVICE_OFF');
    const result=await radio(db,m,req,path,account.id,tags=>{
      ctx.waitUntil(room(env,m.campaignId).fetch('https://room/publish',{method:'POST',body:JSON.stringify(tags)}).then(()=>{}));
    });
    return ok(result,req.method==='POST'&&path.endsWith('/messages')?201:200);
  }
  if(path.startsWith('/audio/'))return audio(env,req,m,path,ctx);
  const scan=path==="/dex/scan"&&req.method==="POST"&&m.role==="trainer";
  if(path==='/admin/dex-target'){
    if(m.role!=='master')fail(403,'MASTER_ONLY');
    if(get)return ok({dexTarget:(await readTarget(db,m)).dexTarget});
    if(req.method!=='PUT')fail(405,'METHOD');
    await saveTarget(db,m.campaignId,req);
    return ok({});
  }
  if(scan||get&&path==='/master/modules/DEX')return ok(await dexView(db,m,scan?req:undefined));
  if(get){
    const resource=await db.prepare(`SELECT object_key,mime FROM resources
      WHERE campaign=? AND account=? AND context=? AND route=?`).bind(campaign,account.id,m.revision,path).first<{object_key:string;mime:string}>();
    if(resource){
      const obj=await env.MEDIA.get(resource.object_key);
      if(!obj)fail(503,'RESOURCE_MISSING');
      if(path==='/master/bootstrap'){
        const data=await obj.json<object>();
        return ok({...data,...await projection(db,m),dexTarget:(await readTarget(db,m)).dexTarget});
      }
      if(path==='/admin/trainers'&&m.role==='master'){
        const data=await obj.json<{trainers:{id:number;hp_current:number;will_current:number}[]}>();
        const rows=await db.prepare(`SELECT trainer,json_extract(state,'$.trainer.hpCurrent') hp,
          (SELECT count(*) FROM json_each(state,'$.pokemon') WHERE value->>'$.values.isReserve'=0) active,
          (SELECT count(*) FROM json_each(state,'$.pokemon') WHERE value->>'$.values.isReserve'=1) reserve,
          json_extract(state,'$.trainer.willCurrent') will FROM roster WHERE campaign=?`).bind(campaign).all<{trainer:number;hp:number;will:number;active:number;reserve:number}>();
        const index=new Map(rows.results.map(r=>[r.trainer,r]));
        for(const t of data.trainers){
          const current=index.get(t.id);
          if(current){t.hp_current=current.hp;t.will_current=current.will;Object.assign(t,{team_count:current.active,reserve_count:current.reserve});}
        }
        return ok(data);
      }
      return new Response(obj.body,{headers:{...headers,'content-type':resource.mime,'content-length':String(obj.size)}});
    }
  }
  fail(501,'NOT_MIGRATED','Funzione non ancora disponibile nella versione Cloudflare.');
}

export default {
  async fetch(req:Request,env:Env,ctx:ExecutionContext) {
    const path=new URL(req.url).pathname;
    try {
      if(/^\/uploads(?:\/|$)/i.test(path))fail(404,'NOT_FOUND');
      if(/^\/api(?:\/|$)/.test(path))return await api(env,req,path.slice(4),ctx);
      return env.ASSETS.fetch(req);
    } catch(error) {
      if(error instanceof Response)return error;
      if(error instanceof SyntaxError)return Response.json({ok:false,error:'JSON non valido.'},{status:400,headers});
      return Response.json({ok:false,error:'Servizio temporaneamente non disponibile.'},{status:503,headers});
    }
  }
};
