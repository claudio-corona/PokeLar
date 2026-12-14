import {visiblePoll} from '../../services/visiblePoll';
import {sameScene} from '../../services/sceneSync';
import {useEffect,useRef,useState} from 'react';
import type {BoundCampaignClient} from '../../services/campaignSession';
import {pokelarAudio} from '../../utils/audio';
import {silphAction} from '../silphTheme';
type Image={name:string;assetId:number;locationId:number;path:string};
export function CameraWorkspace({client}:{client:BoundCampaignClient}){
 const [image,setImage]=useState<Image|null>(null),[url,setUrl]=useState<string|null>(null),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const ref=useRef<{image:string;key:string}|null>(null),working=useRef(false);
 useEffect(()=>{let alive=true,running=false;const load=async()=>{if(running)return;running=true;try{const r=await client.scoped<{image:Image|null}>('/api/camera/current');if(alive){setImage(old=>sameScene(old,r.image));setError('');}}catch(e){if(alive){setImage(null);setError(String(e));}}finally{running=false;}};const stop=visiblePoll(load,2000);return()=>{alive=false;stop();};},[client]);
 useEffect(()=>{let alive=true,v:string|null=null;setUrl(null);if(image?.path)void client.media(image.path).then(u=>{if(!alive){client.releaseMedia(u);return;}v=u;setUrl(u);}).catch(e=>{if(alive)setError(String(e));});return()=>{alive=false;if(v)client.releaseMedia(v);};},[client,image?.path,image?.locationId]);
 const capture=async()=>{if(!image||!url||working.current)return;working.current=true;setBusy(true);setError('');try{
 const stamp=image.locationId+':'+image.assetId;if(ref.current?.image!==stamp)ref.current={image:stamp,key:crypto.randomUUID()};
 const r=await client.scoped<{documentId:number}>('/api/camera/current','POST',{locationId:image.locationId,assetId:image.assetId,requestKey:ref.current.key});
 ref.current=null;pokelarAudio.playCameraShutter();setNotice('Foto salvata in ARCHIVE · documento #'+r.documentId);
 }catch(e){setError(String(e));}finally{working.current=false;setBusy(false);}};
 return <section className="silph-container space-y-2"><h3 className="silph-titolo-container">CAMERA</h3>{image&&url?<><p>{image.name}</p><img src={url} alt={image.name} className="w-full max-h-80 object-contain"/><button className={silphAction} disabled={busy} onClick={()=>void capture()}>Scatta e salva in ARCHIVE</button></>:<p className="text-xs">Nessuna immagine autorizzata disponibile nel luogo corrente.</p>}{notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}</section>;
}
