import {useEffect,useRef,useState} from 'react';
import type {PlayerScene} from '../ts/contracts';
import {LocationClient,LocationApiError} from '../ts/client';
interface Snapshot {client:LocationClient;scope:string;scene:PlayerScene|null;stale:boolean;error:string|null}
/** Poll only active authenticated player views. Parent changes scope on session/account
 * change and unmounts view on logout. Refresh callback never overlaps a running poll. */
export function usePlayerLocation(client:LocationClient,scope:string,enabled:boolean,intervalMs=3000){
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
  const refreshRef=useRef<()=>void>(()=>{});
  useEffect(()=>{
    setSnapshot(null);
    if(!enabled)return;
    let active=true,revoked=false,running=false,queued=false,timer:ReturnType<typeof setTimeout>|undefined,scene:PlayerScene|null=null;
    const controller=new AbortController();
    const clear=()=>{if(timer!==undefined){clearTimeout(timer);timer=undefined;}};
    const publish=(stale:boolean,error:string|null)=>{if(active)setSnapshot({client,scope,scene,stale,error});};
    const refresh=async()=>{
      if(!active||revoked)return;clear();if(running){queued=true;return;}if(document.visibilityState!=='visible')return;
      running=true;try{
        const result=await client.scene(scene?.version,controller.signal);if(!active)return;
        if('unchanged'in result){if(!scene)throw Error('MISSING_SNAPSHOT');}else scene=result;
        publish(false,null);
      }catch(e){if(!active)return;if(e instanceof LocationApiError&&(e.status===401||e.status===403)){scene=null;revoked=true;publish(true,'Accesso non disponibile');}else publish(true,'Connessione non disponibile');}
      finally{running=false;if(active&&!revoked){if(queued){queued=false;void refresh();}else timer=setTimeout(()=>void refresh(),Math.max(1000,intervalMs));}}
    };
    const trigger=()=>{void refresh();};refreshRef.current=trigger;
    document.addEventListener('visibilitychange',trigger);window.addEventListener('focus',trigger);trigger();
    return()=>{active=false;controller.abort();clear();refreshRef.current=()=>{};document.removeEventListener('visibilitychange',trigger);window.removeEventListener('focus',trigger);};
  },[client,scope,enabled,intervalMs]);
  const current=enabled&&snapshot?.client===client&&snapshot.scope===scope?snapshot:null;
  return {scene:current?.scene??null,stale:current?.stale??true,error:current?.error??null,refresh:()=>refreshRef.current()};
}
