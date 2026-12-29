import {fail,hash,secret,membershipSQL,type Env,type Member} from './auth.ts';

// The room accepts no game commands. Only an authenticated Worker can publish invalidations.
export class CampaignRoom {
  state: DurableObjectState;
  constructor(state:DurableObjectState){ this.state=state; }
  async fetch(req:Request) {
    if(req.method==='POST'){
      const targets=await req.json<string[]>();
      const path=new URL(req.url).pathname;
      const audio=path==='/audio';
      const scene=path==='/scene';
      const sockets=audio||scene?this.state.getWebSockets():[...new Set(targets)].flatMap(tag=>this.state.getWebSockets(tag));
      for(const ws of sockets){
        try {
          if(ws.deserializeAttachment().expires<=Date.now())ws.close(1000);
          else ws.send(audio?'audio':scene?'scene':path==='/archive'?'archive':path==='/inventory'?'inventory':'com');
        } catch { ws.close(1011); }
      }
      return new Response(null,{status:204});
    }
    const pair=new WebSocketPair();
    pair[1].serializeAttachment({expires:Date.now()+600000});
    this.state.acceptWebSocket(pair[1],[req.headers.get('target')!]);
    return new Response(null,{status:101,webSocket:pair[0],headers:{'Sec-WebSocket-Protocol':'pokelar'}});
  }
  webSocketMessage(ws:WebSocket){ws.close(1008);}
  webSocketClose(ws:WebSocket,code:number){ws.close(code===1000?1000:1001);}
  webSocketError(ws:WebSocket){ws.close(1011);}
}
export const room=(env:Env,id:string)=>env.ROOMS.get(env.ROOMS.idFromName(id));
export function sceneChanged(env:Env,ctx:ExecutionContext,campaign:string){
  return ()=>ctx.waitUntil(room(env,campaign).fetch('https://room/scene',{method:'POST',body:'[]'}).then(()=>{}));
}

export async function ticket(env:Env,m:Member,token:string) {
  const value=secret();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM sync_tickets WHERE expires<=unixepoch()'),
    env.DB.prepare('DELETE FROM sessions WHERE expires<=unixepoch()'),
    env.DB.prepare('INSERT INTO sync_tickets VALUES(?,?,?,?,unixepoch()+30)').bind(await hash(value),await hash(token),m.campaignId,m.revision)
  ]);
  return {ticket:value};
}
export async function connect(env:Env,req:Request) {
  const protocol=req.headers.get('sec-websocket-protocol')||'';
  const value=/^pokelar,\s*([a-f0-9]{64})$/.exec(protocol)?.[1];
  if(!value||req.headers.get('upgrade')?.toLowerCase()!=='websocket'||req.headers.get('origin')!==new URL(req.url).origin)fail(403,'SYNC_DENIED');
  const t=await env.DB.prepare('DELETE FROM sync_tickets WHERE digest=? AND expires>unixepoch() RETURNING *')
    .bind(await hash(value)).first<{campaign:string;session:string;context:string}>();
  if(!t)fail(403,'SYNC_DENIED');
  const m=await env.DB.prepare(`SELECT x.* FROM (${membershipSQL}) x JOIN sessions s ON s.account=x.account
    WHERE s.digest=? AND s.expires>unixepoch() AND s.revision=(SELECT revision FROM accounts WHERE id=s.account) AND x.campaignId=? AND x.revision=?`).bind(t.session,t.campaign,t.context).first<Member>();
  if(!m)fail(403,'SYNC_DENIED');
  return room(env,m.campaignId).fetch('https://room/connect',{headers:{Upgrade:'websocket',target:m.trainerId??'master'}});
}
