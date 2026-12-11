import {useMemo} from 'react';
import {CampaignSessionError,type BoundCampaignClient} from '../../../services/campaignSession';
import {PlayerController,Journal,type Scope} from './v04/ts/player';
import {DistributionPlayer} from './v04/react/DistributionPlayer';
const sessions=new WeakMap<BoundCampaignClient,{key:string;journal:Journal}>();
function session(client:BoundCampaignClient){let s=sessions.get(client);if(!s){s={key:crypto.randomUUID(),journal:new Journal()};sessions.set(client,s);}return s;}
export function PlayerDistribution({client,id,title,onClose,onChanged}:{client:BoundCampaignClient;id:number;title:string;onClose:()=>void;onChanged:()=>Promise<void>}){
 // Scope is a non-secret local cache key only. Bound client supplies real ACL.
 const s=session(client);const scope:Scope={sessionKey:s.key,campaignId:s.key,trainerId:1,stationId:id,contextRevision:s.key};
 const controller=useMemo(()=>new PlayerController({
 catalog:(scope)=>client.scoped('/api/distribution','POST',{action:'catalog',stationId:scope.stationId}),
 owned:async(scope)=>(await client.scoped<{owned:unknown}>('/api/distribution','POST',{action:'owned',stationId:scope.stationId})).owned,
 submit:async(_scope,request)=>{try{return {kind:'receipt',body:await client.scoped('/api/distribution','POST',{action:'submit',...request})};}
 catch(e){if(e instanceof CampaignSessionError&&[400,403,404,409].includes(e.status)){const r=await client.scoped<{status:string|null;requestKey:string;ok:boolean}>('/api/distribution','POST',{action:'receipt',requestKey:request.requestKey});if(r.status===null)return {kind:'not_applied'};return {kind:'receipt',body:r};}throw e;}},
 refreshCanonical:async()=>{await onChanged();},
 newKey:()=>crypto.randomUUID()
 },s.journal),[client,id]);
 return <DistributionPlayer controller={controller} scope={scope} title={title} onClose={onClose}/>;
}
