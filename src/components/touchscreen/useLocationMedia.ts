import {useEffect,useState} from 'react';
import {fetchLocationMedia} from '../../services/locationMedia';

type Result = {source:string;session:string;revision:number;url:string|null;error:string|null};

// Old requests cannot replace a newer selection; object URLs are scoped to this view.
export function useLocationMedia(source:string|null,session:string|null,revision:number) {
  const [result,setResult]=useState<Result|null>(null);
  useEffect(()=>{
    if (!source || !session) {setResult(null);return;}
    const controller=new AbortController();
    let ownedUrl:string|null=null;
    let active=true;
    setResult(null);
    void fetchLocationMedia(source,session,controller.signal).then(image=>{
      if(!active){if(image.owned)URL.revokeObjectURL(image.url);return;}
      if(image.owned)ownedUrl=image.url;
      setResult({source,session,revision,url:image.url,error:null});
    }).catch(error=>{if(active&&!controller.signal.aborted)setResult({source,session,revision,url:null,error:String(error)});});
    return ()=>{active=false;controller.abort();if(ownedUrl)URL.revokeObjectURL(ownedUrl);};
  },[source,session,revision]);
  const matches=result?.source===source && result?.session===session && result?.revision===revision;
  return {url:matches?result!.url:null,error:matches?result!.error:null,loading:Boolean(source && session && !matches)};
}
