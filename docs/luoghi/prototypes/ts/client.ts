import type { ActionReceipt, LocationAction, SceneRead } from './contracts';
export class LocationApiError extends Error {
  constructor(public readonly status: number, public readonly code: string) { super(code); }
}
/** Isolated transport, inject actual API origin/token getter. Do not copy session storage. */
export class LocationClient {
  private readonly origin: string;
  constructor(origin: string, private readonly token: () => string | null, private readonly fetcher: typeof fetch = fetch) {
    const u = new URL(origin); if (!['https:','http:'].includes(u.protocol)||u.username||u.password||u.pathname!=='/'||u.search||u.hash) throw new Error('INVALID_ORIGIN');
    this.origin=u.origin;
  }
  private async request(path: string, method: 'GET'|'POST'|'PATCH', signal?: AbortSignal, body?: unknown): Promise<Response> {
    const token=this.token();if(!token)throw new LocationApiError(401,'UNAUTHENTICATED');
    const res=await this.fetcher(this.origin+path,{method,signal,redirect:'error',cache:'no-store',headers:{Authorization:`Bearer ${token}`,...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
    if(!res.ok)throw new LocationApiError(res.status,'LOCATION_REQUEST_FAILED');
    return res;
  }
  async scene(version?: string,signal?:AbortSignal):Promise<SceneRead>{
    return (await this.request('/api/locations/me'+(version?'?version='+encodeURIComponent(version):''),'GET',signal)).json();
  }
  async submit(action:LocationAction,signal?:AbortSignal):Promise<ActionReceipt>{
    return (await this.request('/api/locations/me/actions','POST',signal,action)).json();
  }
  async resolve(id:number,decision:'approve'|'reject'|'cancel',signal?:AbortSignal):Promise<ActionReceipt>{
    if(!Number.isSafeInteger(id)||id<1)throw new Error('INVALID_ID');
    return (await this.request(`/api/admin/locations/live/requests/${id}`,'PATCH',signal,{decision})).json();
  }
  async mapImage(path:string,signal?:AbortSignal):Promise<Blob>{
    // Never attach bearer to arbitrary links, filenames, original assets or redirects.
    if(!/^\/api\/locations\/maps\/[1-9][0-9]*\/image$/.test(path))throw new Error('INVALID_MAP_URL');
    const res=await this.request(path,'GET',signal);
    if(!['image/png','image/jpeg','image/webp'].includes((res.headers.get('Content-Type')??'').split(';')[0].trim()))throw new Error('INVALID_IMAGE_TYPE');
    return res.blob();
  }
}
