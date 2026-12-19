import {createRoot} from 'react-dom/client';
import {AudioProvider, RegiaAudio} from '../src/components/audio/RegiaAudio';
import type {BoundCampaignClient} from '../src/services/campaignSession';
const client:BoundCampaignClient={
  scoped:async<T,>(path:string,method='GET',body?:unknown)=>{
    const response=await fetch(path,{method,headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
    if(!response.ok)throw Error('Errore fixture');
    return await response.json() as T;
  },
  media:async()=>{throw Error('No media');},
  archiveFile:async()=>{throw Error('Unsupported');},
  upload:async()=>{throw Error('Unsupported');},
  releaseMedia:URL.revokeObjectURL,
};
createRoot(document.getElementById('root')!).render(<main className="p-3"><AudioProvider client={client}><RegiaAudio/></AudioProvider></main>);
