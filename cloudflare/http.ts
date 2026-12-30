import {platform} from './platform.ts';
import {Hono,type Context} from 'hono';
import {getCookie,generateCookie} from 'hono/cookie';
import {fail,hash,identity,login,sessionBearer,membershipSQL,type Env,type Member} from './auth.ts';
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

// The tab holds only a public selector. The proof never enters JavaScript.
const restorePath='/auth/restore';
const cookieOptions={secure:true,httpOnly:true,sameSite:'Strict',path:'/api'+restorePath} as const;
const selector=async(token:string)=>(await hash('pokelar/tab/'+token)).slice(0,32);
const cookieName=(id:string)=>'__Secure-pokelar-'+id;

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

  api.post('/auth/google',async c=>{
    const req=c.req.raw;
    const origin=req.headers.get('origin');
    if(origin&&origin!==new URL(req.url).origin)fail(403,'INVALID_ORIGIN');
    const {token,proof}=await login(c.env,req);
    const {platformRole,...account}=await identity(c.env.DB,token);
    const id=await selector(token);
    const response=await sessionView(c.env,{account,platformRole,token},true,id);
    response.headers.set('Set-Cookie',generateCookie(cookieName(id),proof,{...cookieOptions,maxAge:3600}));
    return response;
  });

  // Cookie authentication is confined to this same-origin exchange. Never renew expiry.
  api.post(restorePath,async c=>{
    if(c.req.header('origin')!==new URL(c.req.url).origin)fail(403,'INVALID_ORIGIN');
    const id=c.req.header('x-pokelar-tab')??'';
    if(!/^[a-f0-9]{32}$/.test(id))fail(401,'SESSION_INVALID');
    const proof=getCookie(c,cookieName(id));
    if(!proof||!/^[a-f0-9]{64}$/.test(proof))fail(401,'SESSION_INVALID');
    const token=await sessionBearer(proof);
    if(await selector(token)!==id)fail(401,'SESSION_INVALID');
    const {platformRole,...account}=await identity(c.env.DB,token);
    return sessionView(c.env,{account,platformRole,token},true,id);
  });

  api.use('*',async(c,next)=>{
    const token=c.req.header('authorization')?.match(/^Bearer (.+)$/)?.[1]??'';
    const {platformRole,...account}=await identity(c.env.DB,token);
    c.set('session',{account,platformRole,token});
    await next();
  });

  api.post('/auth/logout',async c=>{
    const {token,account}=c.get('session');
    await c.env.DB.prepare('DELETE FROM sessions WHERE digest=? AND account=?').bind(await hash(token),account.id).run();
    const response=ok({});
    response.headers.set('Set-Cookie',generateCookie(cookieName(await selector(token)),'',{...cookieOptions,maxAge:0}));
    return response;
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

async function sessionView(env:Env,{account,platformRole,token}:Session,exchange:boolean,tabId?:string){
  const {results:campaigns}=await env.DB.prepare(`SELECT campaignId,name,status,role,trainerId,revision FROM (${membershipSQL})
    WHERE account=? ORDER BY name,campaignId`).bind(account.id).all<Member>();
  return ok({sessionKind:'campaign',account,platformRole,campaigns,selectedCampaignId:campaigns.length===1?campaigns[0].campaignId:null,
    tabId,sessionToken:exchange?token:undefined});
}
