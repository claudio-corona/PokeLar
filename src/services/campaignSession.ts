import {connectCampaign} from './cloudflareSync';
import {CampaignRequestContext, StaleCampaignResponse, type CampaignMembership} from './campaignContext';
import type {UploadedMediaAsset} from '../types/pokelar';

export type Membership = CampaignMembership & {name:string};
export type CampaignSession = {sessionKind:'campaign';account:{id:string;email:string;displayName:string};platformRole:'admin'|'standard';campaigns:Membership[];selectedCampaignId:string|null};
export type SessionState = {session:CampaignSession|null;selected:Membership|null;selectionEpoch:number};
export interface BoundCampaignClient {
  scoped<T>(path:string,method?:string,body?:unknown):Promise<T>;
  media(path:string):Promise<string>;
  archiveFile(id:number,master:boolean):Promise<string>;
  upload(path:string,file:File,kind:'trainer_avatar'|'screensaver'|'location_image'|'archive_doc'|'item_icon'|'machinery_image'):Promise<UploadedMediaAsset>;
  releaseMedia(url:string):void;
}
export class CampaignSessionError extends Error {
  constructor(public readonly status:number,public readonly code:string,message:string){super(message);}
}
function parseSession(value:any):CampaignSession{
  if(value?.sessionKind!=='campaign'||!value.account||typeof value.account.id!=='string'||
    typeof value.account.email!=='string'||typeof value.account.displayName!=='string'||
    !['admin','standard'].includes(value.platformRole)||!Array.isArray(value.campaigns))throw new Error('Sessione multicampagna non valida.');
  const ids=new Set<string>();
  for(const m of value.campaigns){
    if(!m||typeof m.campaignId!=='string'||!/^(master|[a-f0-9]{32})$/.test(m.campaignId)||ids.has(m.campaignId)||
      typeof m.name!=='string'||!['master','trainer'].includes(m.role)||!['active','archived'].includes(m.status)||
      typeof m.revision!=='string'||!/^\d+:\d+:\d+$/.test(m.revision)||
      (m.role==='master'?m.trainerId!==null:typeof m.trainerId!=='string'||!/^\d+$/.test(m.trainerId)||m.status!=='active'))throw new Error('Membership non valida.');
    ids.add(m.campaignId);
  }
  return {sessionKind:'campaign',account:{...value.account},platformRole:value.platformRole,
    campaigns:value.campaigns.map((m:Membership)=>({...m})),selectedCampaignId:value.campaigns.length===1?value.campaigns[0].campaignId:null};
}
// Revalidate only repeatable projections. No credentials, writes, files or one-shot reads.
const projectionPath = /^\/api\/(?:locations\/(?:me|silph-live|map-history)|admin\/(?:location-live|requests|entities\/operations)|entities\/operations|com\/(?:messages|unread)|battle\/[1-9]\d*)$/;
type Projection = {hash:string; value:unknown};

const tabKey='pokelar.session.tab';
function rememberTab(id?:string){
  if(import.meta.env?.VITE_CF_SYNC!=='1')return;
  try{
    if(id&&/^[a-f0-9]{32}$/.test(id))sessionStorage.setItem(tabKey,id);
    else sessionStorage.removeItem(tabKey);
  }catch{/* Storage disabled: the session still works in memory. */}
}

export class CampaignSessionClient {
  private projections = new Map<string,Projection>();
  private pending = new Map<string,Promise<unknown>>();
  private invalidateReads(){
    this.projections = new Map();
    this.pending.clear();
  }
  private readProjection(path:string,headers:Record<string,string>,signal?:AbortSignal):Promise<unknown>{
    const pending=this.pending.get(path);
    if(pending)return pending;
    const cache=this.projections;
    const previous=cache.get(path);
    headers['X-Pokelar-Snapshot']=previous?.hash??'initial';
    const task=this.json(path,headers,'GET',undefined,signal).then(response=>{
      if(previous && response.snapshotMatch===previous.hash)return previous.value;
      const hash=response.snapshotHash;
      delete response.snapshotHash;
      if(typeof hash==='string' && /^[a-f0-9]{64}$/.test(hash)){
        if(cache.size>=8 && !cache.has(path))cache.delete(cache.keys().next().value!);
        cache.set(path,{hash,value:response});
      }
      return response;
    }).finally(()=>{if(this.pending.get(path)===task)this.pending.delete(path);});
    this.pending.set(path,task);
    return task;
  }
  private token:string|null=null;
  private session:CampaignSession|null=null;
  private selected:Membership|null=null;
  private authEpoch=0;
  private selectionEpoch=0;
  private refreshEpoch=0;
  private readonly context=new CampaignRequestContext();
  private readonly platformReads=new Set<AbortController>();
  private listeners=new Set<(state:SessionState)=>void>();
  private blobs=new Set<string>();
  constructor(private readonly request:typeof fetch=(input,init)=>globalThis.fetch(input,init)){}
  snapshot():SessionState{return {session:this.session,selected:this.selected,selectionEpoch:this.selectionEpoch};}
  subscribe(fn:(state:SessionState)=>void){this.listeners.add(fn);return ()=>{this.listeners.delete(fn);};}
  private emit(){for(const fn of this.listeners)fn(this.snapshot());}
  private clearBlobs(){for(const b of this.blobs)URL.revokeObjectURL(b);this.blobs.clear();}
  private disconnect?:()=>void;
  private setSelected(m:Membership|null){
    this.disconnect?.();
    this.disconnect=undefined;
    ++this.selectionEpoch;
    this.invalidateReads();
    this.clearBlobs();
    this.context.select(m);
    this.selected=m;
    if(m && import.meta.env?.VITE_CF_SYNC==='1'){
      this.disconnect=connectCampaign(()=>this.scoped('/api/sync/ticket'));
    }
    this.emit();
  }
  private clearPlatformReads(){for(const read of this.platformReads)read.abort();this.platformReads.clear();}
  signOut(){
    const token=this.token;
    this.logout();
    // Revocation may finish after the document reloads. Offline logout still clears local state.
    if(token && import.meta.env?.VITE_CF_SYNC==='1'){
      return this.request('/api/auth/logout',{method:'POST',headers:{Authorization:'Bearer '+token},
        keepalive:true,redirect:'error',cache:'no-store'}).catch(()=>undefined);
    }
  }
  logout(){rememberTab();this.clearPlatformReads();++this.authEpoch;++this.refreshEpoch;this.token=null;this.session=null;this.setSelected(null);}
  private async json(path:string,headers:Record<string,string>,method='GET',body?:unknown,signal?:AbortSignal):Promise<any>{
    const binary=(path==='/api/audio/upload'||/^\/api\/studio\/\d+\/library\?revision=\d+$/.test(path)) && method==='POST' && body instanceof Blob;
    if(binary){delete headers['Content-Type'];headers['X-Pokelar-Length']=String(body.size);}
    const res=await this.request(path,{method,headers,body:binary?body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',redirect:'error',signal});
    const v=await res.json().catch(()=>{throw new CampaignSessionError(res.status,'API_INVALID_RESPONSE','Il server non ha restituito JSON per '+path+' (HTTP '+res.status+'). Verificare il routing API.');});
    if(!res.ok||!v?.ok)throw new CampaignSessionError(res.status,String(v?.code??''),String(v?.error??'Richiesta non disponibile.'));
    return v;
  }
  async login(getAccessToken:()=>Promise<string>):Promise<void>{
    this.logout();const epoch=this.authEpoch;
    const accessToken=await getAccessToken();
    if(epoch!==this.authEpoch)throw new StaleCampaignResponse(false);
    const v=await this.json('/api/auth/google',{'Content-Type':'application/json',Accept:'application/json'},'POST',{accessToken});
    if(epoch!==this.authEpoch)throw new StaleCampaignResponse(false);
    this.acceptSession(v);
  }
  async restore():Promise<void>{
    if(import.meta.env?.VITE_CF_SYNC!=='1'||this.session)return;
    let id:string|null;
    try{id=sessionStorage.getItem(tabKey);}catch{return;}
    if(!id||!/^[a-f0-9]{32}$/.test(id))return;
    const epoch=++this.authEpoch;
    try{
      const v=await this.json('/api/auth/restore',{'X-Pokelar-Tab':id,Accept:'application/json'},'POST');
      if(epoch!==this.authEpoch)return;
      if(v.tabId!==id)throw new Error('Sessione non valida.');
      this.acceptSession(v);
    }catch(error){
      if(epoch!==this.authEpoch)return;
      if(error instanceof CampaignSessionError&&[401,403].includes(error.status)){rememberTab();return;}
      throw error;
    }
  }
  private acceptSession(v:any){
    const session=parseSession(v);
    if(typeof v.sessionToken!=='string'||!v.sessionToken)throw new Error('Token sessione non valido.');
    rememberTab(v.tabId);
    this.token=v.sessionToken;this.session=session;
    this.setSelected(session.campaigns.length===1?session.campaigns[0]:null);
  }
  select(id:string|null){
    const m=id===null?null:this.session?.campaigns.find(x=>x.campaignId===id);
    if(id!==null&&!m)throw new Error('Campagna non autorizzata.');
    ++this.refreshEpoch;this.setSelected(m??null);
  }
  async refresh():Promise<void>{
    const token=this.token,epoch=this.authEpoch,seq=++this.refreshEpoch;if(!token)return;
    try{
      const v=await this.json('/api/auth/me',{Authorization:'Bearer '+token,Accept:'application/json'});
      if(epoch!==this.authEpoch||seq!==this.refreshEpoch)return;
      const next=parseSession(v);
      if(next.account.id!==this.session?.account.id){this.logout();throw new Error('Identità sessione cambiata.');}
      const selected=this.selected?next.campaigns.find(m=>m.campaignId===this.selected?.campaignId)??null:null;
      const changed=!!this.selected&&(!selected||selected.revision!==this.selected.revision||selected.role!==this.selected.role||selected.trainerId!==this.selected.trainerId||selected.status!==this.selected.status);
      if(next.platformRole!=='admin')this.clearPlatformReads();
      if(!changed && JSON.stringify(this.session)===JSON.stringify(next))return;
      this.session=next;
      if(changed)this.setSelected(selected);else{this.selected=selected;this.emit();}
    }catch(e){
      if(epoch===this.authEpoch&&seq===this.refreshEpoch){
        if(e instanceof CampaignSessionError&&[401,403,409].includes(e.status))this.logout();
        else {this.clearPlatformReads();this.session=null;this.token=null;++this.authEpoch;this.setSelected(null);} // offline/invalid metadata: no stale private projection
      }
      throw e;
    }
  }
  // Bind a mounted workspace to its original selection. A delayed handler
  // from an unmounted screen must never start a request in the new campaign,
  // even when the user has left and returned to the same campaign/revision.
  bindSelection(epoch:number):BoundCampaignClient{
    const assert=()=>{if(epoch!==this.selectionEpoch||!this.selected||!this.token)throw new StaleCampaignResponse(false);};
    return {
      scoped:async <T>(path:string,method='GET',body?:unknown)=>{assert();return this.scoped<T>(path,method,body);},
      media:async(path:string)=>{assert();return this.media(path);},
      archiveFile:async(id:number,master:boolean)=>{assert();return this.archiveFile(id,master);},
      upload:async(path,file,kind)=>{assert();return this.upload(path,file,kind);},
      releaseMedia:(url:string)=>this.releaseMedia(url),
    };
  }
  async scoped<T>(path:string,method='GET',body?:unknown):Promise<T>{
    const [pathname]=path.split('?');
    if(!/^\/api\/(?!auth\/|platform\/)[a-zA-Z0-9_/.:+-]+$/.test(pathname)||pathname.includes('..')||path.includes('#')||/[\r\n]/.test(path))throw new Error('Rotta di campagna non valida.');
    if(!this.token)throw new Error('Sessione assente.');
    const mutation=method!=='GET',req=this.context.begin(mutation),token=this.token;
    try{
      if(mutation)this.invalidateReads();
      const headers={Authorization:'Bearer '+token,Accept:'application/json','Content-Type':'application/json',...req.headers};
      const v=!mutation && projectionPath.test(path) && body===undefined
        ? structuredClone(await this.readProjection(path,headers,req.signal))
        : await this.json(path,headers,method,body,req.signal);
      this.context.assertCurrent(req,mutation);return v as T;
    }catch(e){
      this.context.assertCurrent(req,mutation);
      if(e instanceof CampaignSessionError&&[401,403,404,409].includes(e.status)){
        // Never retry a write with new context. Refresh metadata only, without
        // applying any old response to another campaign.
        if(e.status===401)this.logout();
        else if(['CONTEXT_STALE','SESSION_STALE','CAMPAIGN_NOT_AVAILABLE','CAMPAIGN_NO_MASTER','ACCOUNT_INACTIVE'].includes(e.code)){
          this.setSelected(null);await this.refresh().catch(()=>{});
        }
      }
      throw e;
    }finally{if(mutation)this.invalidateReads();req.finish();}
  }
  async platform<T>(path:string,method='GET',body?:unknown):Promise<T>{
    const base=path.split('?')[0];
    const query=path.includes('?')?path.slice(base.length+1):'';
    const params=new URLSearchParams(query);
    const validSearch=base==='/api/platform/users'&&method==='GET'&&Array.from(params.keys()).every(k=>k==='q'||k==='after');
    if(!/^\/api\/platform\/(?:campaigns(?:\/(?:master|[a-f0-9]{32})(?:\/status|\/deletion-impact|\/masters(?:\/[1-9]\d*)?)?)?|users(?:\/[1-9]\d*)?|status|catalog\/(?:items|species|natures|moves|abilities|move-properties)(?:\/[1-9]\d*)?)$/.test(base)||
       (path.includes('?')&&!validSearch)||path.includes('#')||
       (!['GET','PATCH','PUT','DELETE'].includes(method)&&!(method==='POST'&&['/api/platform/campaigns','/api/platform/users','/api/platform/catalog/items'].includes(base))))throw new Error('Rotta amministrativa non valida.');
    if(!this.token||this.session?.platformRole!=='admin')throw new Error('Accesso Admin richiesto.');
    const token=this.token,epoch=this.authEpoch,mutation=method!=='GET';
    const controller=mutation?undefined:new AbortController();
    if(controller)this.platformReads.add(controller);
    const current=()=>epoch===this.authEpoch&&this.token===token&&this.session?.platformRole==='admin';
    try{
      const value=await this.json(path,{Authorization:'Bearer '+token,Accept:'application/json','Content-Type':'application/json'},method,body,controller?.signal);
      if(!current())throw new StaleCampaignResponse(mutation);
      return value as T;
    }catch(e){
      if(!current())throw new StaleCampaignResponse(mutation);
      if(e instanceof CampaignSessionError&&(e.status===401||['SESSION_STALE','ACCOUNT_INACTIVE','PLATFORM_ADMIN_REQUIRED'].includes(e.code)))this.logout();
      throw e;
    }finally{if(controller)this.platformReads.delete(controller);}
  }
  private async scopedBinary(path:string,mime:RegExp):Promise<string>{
    if(!this.token)throw new Error('Sessione assente.');
    const req=this.context.begin(),token=this.token;
    try{
      const res=await this.request(path,{headers:{Authorization:'Bearer '+token,...req.headers},cache:'no-store',redirect:'error',signal:req.signal});
      this.context.assertCurrent(req);
      if(!res.ok){
        let code='';
        if((res.headers.get('content-type')||'').includes('application/json')){
          const value=await res.json().catch(()=>null);
          this.context.assertCurrent(req);
          code=String(value?.code??'');
        }
        if(res.status===401)this.logout();
        else if(['CONTEXT_STALE','SESSION_STALE','CAMPAIGN_NOT_AVAILABLE','CAMPAIGN_NO_MASTER','ACCOUNT_INACTIVE'].includes(code)){
          this.setSelected(null);await this.refresh().catch(()=>{});
        }
        throw new Error('File non disponibile.');
      }
      if(!mime.test(res.headers.get('content-type')||''))throw new Error('Tipo file non consentito.');
      const blob=await res.blob();this.context.assertCurrent(req);
      const url=URL.createObjectURL(blob);this.blobs.add(url);return url;
    }catch(e){this.context.assertCurrent(req);throw e;}finally{req.finish();}
  }
  async media(path:string):Promise<string>{
    if(/^\/api\/studio\/\d+\/library$/.test(path))return this.scopedBinary(path,/^application\/zip$/);
    if(/^\/api\/audio\/file\/[a-f0-9]{32}$/.test(path))return this.scopedBinary(path,/^audio\/(mpeg|wav|ogg)(?:;|$)/i);
    if(/^\/api\/(?:media\/(?:camera\/[1-9]\d*|cover\/[1-9]\d*\/[1-9]\d*)|activities\/cf\/cover\/[1-9]\d*\/[1-9]\d*)$/.test(path))return this.scopedBinary(path,/^image\/(png|jpeg|webp|gif)(?:;|$)/i);
    if(/^\/api\/media\/terminal\/[1-9]\d*\/[1-9]\d*$/.test(path))return this.scopedBinary(path,/^(image\/(png|jpeg|webp|gif)|application\/pdf|text\/plain)(?:;|$)/i);
    if(!/^\/api\/(?:media\/(?:(?:asset|item|portrait|admin\/portrait|screensaver)\/[1-9]\d*|portrait\/self)|admin\/location-preview\/[1-9]\d*\/(?:image|avatar\/(?:self|[a-f0-9-]{36}))|locations\/me\/avatar\/(?:self|[a-f0-9-]{36})(?:\/[1-9]\d*)?|locations\/silph-live\/(?:image\/[a-f0-9]{64}|avatar\/[a-f0-9-]{36}(?:\/[1-9]\d*)?)|locations\/me\/image\/[a-f0-9]{64}|locations\/map-history\/[1-9]\d*\/image\/[a-f0-9]{64})$/.test(path))throw new Error('Asset non valido.');
    return this.scopedBinary(path,/^image\/(png|jpeg|webp|gif)(?:;|$)/i);
  }
  async archiveFile(id:number,master:boolean):Promise<string>{
    if(!Number.isSafeInteger(id)||id<1)throw new Error('Documento non valido.');
    return this.scopedBinary('/api/media/'+(master?'admin/':'')+'archive/'+id,/^(image\/(png|jpeg|webp|gif)|application\/pdf|text\/plain)(?:;|$)/i);
  }
  async upload(path:string,file:File,kind:'trainer_avatar'|'screensaver'|'location_image'|'archive_doc'|'item_icon'|'machinery_image'):Promise<UploadedMediaAsset>{
    const valid=(path==='/api/admin/upload'&&['location_image','machinery_image','archive_doc','item_icon','trainer_avatar','screensaver'].includes(kind))||
      (path==='/api/player/avatar-upload'&&kind==='trainer_avatar')||
      (path==='/api/player/screensaver-upload'&&kind==='screensaver');
    if(!valid||!this.token)throw new Error('Upload non consentito.');
    if(kind==='trainer_avatar'&&!(file.type?/^image\/(png|jpeg|webp|gif)$/i.test(file.type):/\.(png|jpe?g|webp|gif)$/i.test(file.name)))
      throw new Error('Formato avatar non supportato. Usa PNG, JPEG, WebP o GIF.');
    this.invalidateReads();
    const req=this.context.begin(true),token=this.token;
    try{
      const form=new FormData();form.append('file',file);form.append('assetType',kind);
      const res=await this.request(path,{method:'POST',headers:{Authorization:'Bearer '+token,Accept:'application/json',...req.headers},body:form,cache:'no-store',redirect:'error'});
      this.context.assertCurrent(req,true);
      const value=await res.json();this.context.assertCurrent(req,true);
      if(!res.ok||!value?.ok||!value?.asset){
        const code=String(value?.code??'');
        if(res.status===401)this.logout();
        else if(['CONTEXT_STALE','SESSION_STALE','CAMPAIGN_NOT_AVAILABLE','CAMPAIGN_NO_MASTER','ACCOUNT_INACTIVE'].includes(code)){
          this.setSelected(null);await this.refresh().catch(()=>{});
        }
        throw new CampaignSessionError(res.status,code,String(value?.error??'Upload non riuscito.'));
      }
      return value.asset as UploadedMediaAsset;
    }catch(e){this.context.assertCurrent(req,true);throw e;}finally{this.invalidateReads();req.finish();}
  }
  releaseMedia(url:string){if(this.blobs.delete(url))URL.revokeObjectURL(url);}
}
