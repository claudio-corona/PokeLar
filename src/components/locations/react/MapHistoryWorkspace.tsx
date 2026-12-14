import {sameScene} from '../../../services/sceneSync';
import {visiblePoll} from '../../../services/visiblePoll';
import {DeviceHeaderButton} from '../../DeviceHeader';
import {useEffect,useRef,useState} from 'react';
import type {BoundCampaignClient} from '../../../services/campaignSession';
import type {PublicMap} from '../ts/contracts';
import {silphSecondary} from '../../silphTheme';
import {LocationMapViewport} from './LocationMapViewport';
type Entry=Omit<PublicMap,'imageUrl'>&{current:boolean};
export function MapHistoryWorkspace({client}:{client:BoundCampaignClient}){
 const [list,setList]=useState<Entry[]>([]),[selected,setSelected]=useState<number|null>(null),[map,setMap]=useState<(PublicMap&{current:boolean})|null>(null),[error,setError]=useState(''),[image,setImage]=useState<{path:string;url:string}|null>(null);
 const sequence=useRef(0),[reload,setReload]=useState(0);
 useEffect(()=>{let active=true,working=false;const load=async()=>{if(working)return;working=true;const ticket=++sequence.current;
   try{const r=await client.scoped<{equipped:boolean;maps:Entry[]}>('/api/locations/map-history');if(!active||ticket!==sequence.current)return;setList(old=>sameScene(old,r.maps));if(!r.equipped||!r.maps.some(m=>m.id===selected)){setMap(null);if(!r.equipped){setError('MAP non equipaggiato.');setSelected(null);}else{setError('');setSelected(r.maps.find(m=>m.current)?.id??null);}return;}
    const v=await client.scoped<{map:PublicMap&{current:boolean}}>('/api/locations/map-history/'+selected);if(active&&ticket===sequence.current){setMap(old=>sameScene(old,v.map));setError('');}}
   catch(e){if(active&&ticket===sequence.current){setMap(null);setList([]);setError(String(e));}}finally{working=false;}};
   const stop=visiblePoll(load,3000);return()=>{active=false;sequence.current++;stop();};
 },[client,selected,reload]);
 const path=map?.imageUrl??null;
 useEffect(()=>{let active=true,url:string|null=null;setImage(null);if(path)void client.media(path).then(v=>{if(!active){client.releaseMedia(v);return;}url=v;setImage({path,url:v});}).catch(()=>{if(active)setError('Immagine non disponibile.');});return()=>{active=false;if(url)client.releaseMedia(url);};},[client,path]);
 return <section className="silph-container space-y-3" aria-label="MAP planimetrie"><div className="silph-titolo-container"><h3>MAP · planimetrie</h3><DeviceHeaderButton kind="refresh" className={silphSecondary} onClick={()=>setReload(n=>n+1)}>Aggiorna Mappa</DeviceHeaderButton></div><p className="text-xs">Mappa corrente completa e mappe precedenti autorizzate. Nessuna presenza live, movimento o raccolta a distanza.</p>{error&&<p role="alert" className="text-xs text-amber-200">{error}</p>}{list.map(m=><button key={m.id} className={silphSecondary} aria-pressed={selected===m.id} onClick={()=>{if(selected!==m.id){setMap(null);setImage(null);setSelected(m.id);}}}>{m.current?'Corrente · ':''}{m.name}</button>)}{!list.length&&<p className="text-xs">Nessuna planimetria disponibile.</p>}{map&&map.id===selected&&image?.path===path&&<div className="h-[400px]"><LocationMapViewport mapKey={'history:'+map.id} imageUrl={image.url} imageSize={{width:map.width,height:map.height}} markers={[]}/></div>}</section>;
}
