export type Member = {campaignId:string; role:'master'|'trainer'; trainerId:string|null; name:string; status:string; revision:string};
export type Env = {
  ASSETS:Fetcher; MEDIA:R2Bucket; DB:D1Database; ROOMS:DurableObjectNamespace; GOOGLE_CLIENT_ID:string;
};
export function fail(status:number,code:string,error:string=code):never {
  throw Response.json({ok:false,code,error},{status,headers:{'Cache-Control':'private, no-store'}});
}
export async function hash(text:string) {
  const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
}
export const secret = () => crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');

async function google(url:string,token?:string) {
  // workerd supports only manual/follow. Never forward credentials across redirects.
  const response = await fetch(url,{headers:token?{Authorization:'Bearer '+token}:{},redirect:'manual',cf:{cacheTtl:0}});
  if(!response.ok) fail(401,'INVALID_GOOGLE_TOKEN');
  return response.json<Record<string,unknown>>();
}
export const sessionBearer=(proof:string)=>hash('pokelar/session/'+proof);

export async function login(env:Env,request:Request) {
  const {accessToken} = await request.json<{accessToken:string}>();
  if(typeof accessToken!=='string'||!accessToken||accessToken.length>8192)fail(400,'MISSING_TOKEN');
  const info=await google('https://oauth2.googleapis.com/tokeninfo?access_token='+encodeURIComponent(accessToken));
  if(!env.GOOGLE_CLIENT_ID || (info.aud??info.azp)!==env.GOOGLE_CLIENT_ID ||
    (info.azp!==undefined && info.azp!==env.GOOGLE_CLIENT_ID) || !(Number(info.expires_in)>0) ||
    typeof info.sub!=='string'||!info.sub)fail(401,'INVALID_GOOGLE_TOKEN');
  const profile=await google('https://www.googleapis.com/oauth2/v3/userinfo',accessToken);
  if(profile.sub!==info.sub || profile.email_verified!==true || typeof profile.email!=='string')fail(401,'UNVERIFIED_IDENTITY');
  const email=profile.email.trim().toLowerCase();
  if(info.email!==undefined && String(info.email).toLowerCase()!==email)fail(401,'UNVERIFIED_IDENTITY');
  const proof=secret();
  const token=await sessionBearer(proof);
  const [, ,result]=await env.DB.batch([
    env.DB.prepare(`UPDATE accounts SET google_sub=?,active=1,inactive_status='disabled',revision=revision+1
      WHERE email=? AND inactive_status='pending' AND active=0 AND platform_role='standard'
      AND google_sub LIKE 'invite:%' AND NOT EXISTS(SELECT 1 FROM accounts WHERE google_sub=?)
      AND EXISTS(SELECT 1 FROM platform_audit WHERE action='cam.account.invite' AND entity_id=accounts.id)`)
      .bind(info.sub,email,info.sub),
    env.DB.prepare(`INSERT INTO platform_audit(actor,action,entity_type,entity_id)
      SELECT id,'cam.account.verify','account',id FROM accounts WHERE email=? AND changes()=1`).bind(email),
    env.DB.prepare(`INSERT INTO sessions SELECT ?,id,revision,unixepoch()+3600
      FROM accounts WHERE google_sub=? AND email=? AND active=1 AND google_sub NOT LIKE 'invite:%'`)
      .bind(await hash(token),info.sub,email)
  ]);
  if(!result.meta.changes)fail(403,'ACCOUNT_NOT_AVAILABLE');
  return {token,proof};
}

export const membershipSQL = `SELECT m.account,c.id campaignId,c.name,c.status,m.role,m.trainer trainerId,
 a.revision||':'||m.revision||':'||c.revision revision FROM active_members m
 JOIN campaigns c ON c.id=m.campaign JOIN accounts a ON a.id=m.account
 WHERE a.active=1 AND (m.role='master' OR (c.status='active' AND EXISTS(
 SELECT 1 FROM active_members gm JOIN accounts u ON u.id=gm.account
 WHERE gm.campaign=m.campaign AND gm.role='master' AND u.active=1)))`;

export async function identity(db:D1Database,token:string) {
  if(!/^[a-f0-9]{64}$/.test(token))fail(401,'SESSION_INVALID');
  const account=await db.prepare(`SELECT a.id,a.email,a.display_name displayName,a.platform_role platformRole
    FROM sessions s JOIN accounts a ON a.id=s.account WHERE s.digest=? AND s.expires>unixepoch()
    AND s.revision=a.revision AND a.active=1`).bind(await hash(token)).first<{id:string;email:string;displayName:string;platformRole:string}>();
  if(!account)fail(401,'SESSION_INVALID');
  return account;
}
