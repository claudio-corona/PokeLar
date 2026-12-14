import {useEffect,useState} from 'react';
import {MapPin} from 'lucide-react';
import type {BoundCampaignClient} from '../../../services/campaignSession';
import type {PlayerScene,Point} from '../ts/contracts';
import {LocationMapViewport,type MapMarker} from './LocationMapViewport';
export function PlayerLocationMap({client,scene,onPoint,onMenu,onSelect,selection,focusTarget,fill=false,observer=false}:{client:BoundCampaignClient;scene:PlayerScene;onPoint?:(p:Point)=>void;onSelect:(key:string)=>void;onMenu?:(key:string,x:number,y:number)=>void;selection:string|null;focusTarget?:{point:Point;nonce:number};fill?:boolean;observer?:boolean}){
 const path=scene.map?.imageUrl??null;
 const [image,setImage]=useState<{path:string;url:string}|null>(null),[error,setError]=useState('');
 useEffect(()=>{let active=true;let url:string|null=null;setImage(null);setError('');if(path)void client.media(path).then(v=>{if(!active){client.releaseMedia(v);return;}url=v;setImage({path,url:v});}).catch(()=>{if(active)setError('Planimetria non disponibile.');});return()=>{active=false;if(url)client.releaseMedia(url);};},[client,path]);
 const markers:MapMarker[]=[];const {current,map}=scene;
 if(current?.mapId===map?.id&&current?.x!=null&&current.y!=null)markers.push({key:'self',point:{x:current.x,y:current.y},label:'Tu',kind:'self',subjectKind:'pg',avatarUrl:scene.selfAvatarUrl});
 for(const p of scene.presences)if(p.x!=null&&p.y!=null)markers.push({key:p.publicKey,point:{x:p.x,y:p.y},label:p.label,kind:'presence',...(p.visibility==='identified'?{avatarUrl:p.avatarUrl,subjectKind:p.subjectKind}:{})});
 for(const p of scene.pois)if(p.x!=null&&p.y!=null)markers.push({key:'poi'+p.id,point:{x:p.x,y:p.y},label:p.name,kind:'poi',category:p.entity?.category,unavailable:/spenta|spento|bloccata|bloccato|danneggiata|danneggiato/i.test(p.stateLabel??'')});
 for(const p of scene.links)if(p.x!=null&&p.y!=null)markers.push({key:'link'+p.id,point:{x:p.x,y:p.y},label:p.name,kind:'link',unavailable:p.accessState==='blocked'||p.accessDenied});
 for(const l of scene.loot??[]){if(l.inContainer)continue;const poi=scene.pois.find(p=>p.id===l.poiId);if(poi?.x!=null&&poi.y!=null)markers.push({key:'loot'+l.id,point:{x:poi.x,y:poi.y},label:l.name,kind:'poi',category:'loot'});}
 return <div className={(fill?"min-h-0 min-w-0 flex-1":"min-w-0 h-[clamp(320px,calc(55dvh+2rem),752px)] xl:h-[min(calc(62dvh+3rem),808px)]")+" rounded-xl border border-cyan-500/30 overflow-hidden bg-slate-950"}>
  {map&&(current||observer)?<LocationMapViewport fill={fill} player compactMobile={fill&&!observer} client={client} mapKey={String(map.id)} imageUrl={image?.path===path?image.url:''} overlay={map.obscured?<p className="absolute bottom-3 left-3 right-3 rounded bg-slate-950/95 p-3 text-xs text-amber-300">Planimetria oscurata dal Master. Le aree devono essere rivelate prima di esplorarle.</p>:image?.path===path?undefined:<p className="absolute bottom-3 left-3 right-3 pointer-events-none rounded bg-slate-950/90 p-2 text-xs text-cyan-200">{error||'Caricamento planimetria autorizzata…'}</p>} imageSize={{width:map.width,height:map.height}} markers={markers.map(m=>({...m,selected:m.key===selection,onSelect:onMenu?undefined:()=>onSelect(m.key),onMenu:onMenu?(x,y)=>onMenu(m.key,x,y):undefined}))} center={markers.find(m=>m.kind==='self')?.point} focusTarget={focusTarget} onPoint={onPoint}/>:<div className="h-full flex flex-col items-center justify-center gap-3 p-5 text-center text-sm text-slate-400"><MapPin className="size-10 text-cyan-500/60"/><p>{map?(error||'Caricamento planimetria autorizzata…'):'Nessuna planimetria disponibile.'}</p>{!observer&&<p className="text-xs">Le interazioni autorizzate restano disponibili nel pannello operativo.</p>}</div>}
 </div>;
}
