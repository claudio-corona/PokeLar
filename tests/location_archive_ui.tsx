import {createRoot} from 'react-dom/client';
import {useState} from 'react';
import {MasterLocationArchive} from '../src/components/locations/react/MasterLocationArchive';
import type {BoundCampaignClient} from '../src/services/campaignSession';
const client:BoundCampaignClient={
 scoped:async<T,>(path:string,method='GET',body?:unknown)=>{const r=await fetch(path,{method,headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});const v=await r.json();if(!r.ok)throw new Error(v.error??'Errore');return v as T;},
 media:async(path)=>URL.createObjectURL(await (await fetch(path)).blob()),
 archiveFile:async()=>{throw new Error('not supported');},
 upload:async()=>{throw new Error('not supported');},
 releaseMedia:URL.revokeObjectURL,
};
function Fixture(){const [readOnly,setReadOnly]=useState(false);
return <><button type="button" onClick={()=>setReadOnly(v=>!v)}>Alterna sola lettura</button><MasterLocationArchive key={String(readOnly)} client={client} readOnly={readOnly}/></>;}
createRoot(document.getElementById('root')!).render(<Fixture/>);
