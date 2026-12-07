import {useEffect,useState} from 'react';
import type {LocationClient} from '../ts/client';
/** Caller must provide viewer/session scope and authorization version; never reuse old
 * image while a new context is loading. Do not expose originals or cache Blob URLs. */
export function useAuthorizedMap(client:LocationClient,scope:string,path:string|null,version:string|null){
  const [state,setState]=useState<{client:LocationClient;scope:string;path:string;version:string|null;url:string|null;error:boolean}|null>(null);
  useEffect(()=>{if(!path)return;const controller=new AbortController();let url:string|null=null,active=true;
    void client.mapImage(path,controller.signal).then(blob=>{if(!active)return;url=URL.createObjectURL(blob);setState({client,scope,path,version,url,error:false});}).catch(()=>{if(active)setState({client,scope,path,version,url:null,error:true});});
    return()=>{active=false;controller.abort();if(url)URL.revokeObjectURL(url);};
  },[client,scope,path,version]);
  return state?.client===client&&state.scope===scope&&state.path===path&&state.version===version?{url:state.url,error:state.error}:{url:null,error:false};
}
