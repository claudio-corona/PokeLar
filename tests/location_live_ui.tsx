import {createRoot} from 'react-dom/client';
import {MasterLocationLive} from '../src/components/locations/react/MasterLocationLive';
import type {BoundCampaignClient} from '../src/services/campaignSession';
const client:BoundCampaignClient={scoped:async<T,>(path:string,method='GET',body?:unknown)=>{const r=await fetch(path,{method,headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});const v=await r.json();if(!r.ok)throw new Error(v.error??'Errore');return v as T;},media:async()=>{throw new Error('No image in fixture');},archiveFile:async()=>{throw new Error('not supported');},upload:async()=>{throw new Error('not supported');},releaseMedia:URL.revokeObjectURL};
createRoot(document.getElementById('root')!).render(<MasterLocationLive client={client}/>);
