import {platform} from './platform.ts';
import {Hono,type Context} from 'hono';
import {fail,hash,identity,login,membershipSQL,type Env,type Member} from './auth.ts';
import {connect,room,ticket} from './sync.ts';

export const headers={'cache-control':'private, no-store','x-content-type-options':'nosniff'};
export const ok=(data:unknown,status=200)=>Response.json({ok:true,...data as object},{status,headers});

export type Session={
  account:Omit<Awaited<ReturnType<typeof identity>>,'platformRole'>;
  platformRole:Awaited<ReturnType<typeof identity>>['platformRole'];
  token:string;
};
export type ApiEnv={Bindings:Env;Variables:{session:Session;member:Member}};

// Only authenticated handlers supply the audience. Campaign and room are always
// derived from the membership checked by the middleware.
export function notifyCampaign(c:Context<ApiEnv>,channel:'inventory'|'archive'|'publish'){
  return (tags:readonly string[])=>{
    const roomId=c.get('member').campaignId;
    c.executionCtx.waitUntil(room(c.env,roomId).fetch('https://room/'+channel,{
      method:'POST',body:JSON.stringify([...new Set(tags)])
    }).then(()=>{}));
  };
}

export function createApi(){
  const api=new Hono<ApiEnv>({getPath:req=>new URL(req.url).pathname.slice('/api'.length)||'/'});
  api.onError(error=>{
    // Hono may wrap thrown Response objects in Error.cause.
    throw error.cause instanceof Response?error.cause:error;
  });

  api.all('/health',async(c,next)=>{
    if(c.req.raw.method!=='GET')return next();
    const ready=!!await c.env.DB.prepare('SELECT 1 FROM active_members LIMIT 1').first();
    return ok({dbConnected:true,schemaReady:ready,dataMode:'db_only',runtime:'cloudflare'});
  });
  api.all('/sync/connect',(c,next)=>c.req.raw.method==='GET'?connect(c.env,c.req.raw):next());

  api.use('*',async(c,next)=>{
    const req=c.req.raw;
    const exchange=req.method==='POST'&&c.req.path==='/auth/google';
    const token=exchange?await login(c.env,req):req.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1]??'';
    const {platformRole,...account}=await identity(c.env.DB,token);
    c.set('session',{account,platformRole,token});
    await next();
  });

  api.all('/auth/google',async(c,next)=>c.req.raw.method==='POST'?sessionView(c.env,c.get('session'),true):next());
  api.post('/auth/logout',async c=>{
    const {token,account}=c.get('session');
    await c.env.DB.prepare('DELETE FROM sessions WHERE digest=? AND account=?').bind(await hash(token),account.id).run();
    return ok({});
  });
  api.all('/auth/me',async(c,next)=>c.req.raw.method==='GET'?sessionView(c.env,c.get('session'),false):next());
  api.route('/platform',platform);

  api.use('*',async(c,next)=>{
    const {account}=c.get('session');
    const req=c.req.raw;
    const campaign=req.headers.get('x-pokelar-campaign');
    const member=await c.env.DB.prepare(membershipSQL+' AND m.account=? AND c.id=?')
      .bind(account.id,campaign).first<Member>();
    if(!member)fail(403,'CAMPAIGN_NOT_AVAILABLE');
    if(member.revision!==req.headers.get('x-pokelar-context-revision'))fail(409,'CONTEXT_STALE');
    if(req.method!=='GET'&&member.status!=='active')fail(403,'CAMPAIGN_ARCHIVED');
    c.set('member',member);
    await next();
  });
  api.get('/sync/ticket',async(c,next)=>c.req.raw.method==='GET'
    ?ok(await ticket(c.env,c.get('member'),c.get('session').token)):next());
  return api;
}

async function sessionView(env:Env,{account,platformRole,token}:Session,exchange:boolean){
  const {results:campaigns}=await env.DB.prepare(`SELECT campaignId,name,status,role,trainerId,revision FROM (${membershipSQL})
    WHERE account=? ORDER BY name,campaignId`).bind(account.id).all<Member>();
  return ok({sessionKind:'campaign',account,platformRole,campaigns,selectedCampaignId:campaigns.length===1?campaigns[0].campaignId:null,
    sessionToken:exchange?token:undefined});
}
