import {useEffect,useState} from 'react';
import {Package,Monitor,Cog,MapPin,User,Users,CircleHelp,CircleDot,Backpack,DoorClosed,Box} from 'lucide-react';
import type {BoundCampaignClient} from '../../../services/campaignSession';
export function LocationIcon({category}:{category?:string}){const Icon=category==='distribution'?Package:category==='terminal'?Monitor:(category==='machine'||category==='machinery')?Cog:category==='door'?DoorClosed:category==='container'?Box:category==='loot'?Backpack:MapPin;return <Icon aria-hidden="true" className="size-5 shrink-0 text-cyan-300"/>;}
export function LocationPortrait({client,path,label,kind}:{client:BoundCampaignClient;path?:string;label:string;kind?:string}){
 const [image,setImage]=useState<{path:string;url:string}|null>(null),[failed,setFailed]=useState<string>();
 useEffect(()=>{let active=true;let url:string|undefined;if(path?.startsWith('/api/'))void client.media(path).then(v=>{if(!active){client.releaseMedia(v);return;}url=v;setImage({path,url:v});}).catch(()=>{if(active)setFailed(path);});return()=>{active=false;if(url)client.releaseMedia(url);};},[client,path]);
 const src=path?.startsWith('/api/')?(image?.path===path?image.url:undefined):path;
 const Icon=kind==='pokemon'?CircleDot:kind==='pg'?User:kind==='png'?Users:CircleHelp;
 return <span className={'flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-slate-950 '+(kind==='pokemon'?'border-emerald-500/40':kind==='png'?'border-amber-500/40':'border-cyan-500/40')}>{src&&failed!==path?<img src={src} alt={label} className={'size-full '+(kind==='pokemon'?'object-contain':'object-cover')} onError={()=>setFailed(path)}/>:<Icon aria-hidden="true" className="size-5 text-slate-400"/>}</span>;
}
export const categoryName=(category?:string)=>category==='distribution'?'Distribuzione':category==='terminal'?'Terminale':(category==='machine'||category==='machinery')?'Macchinario':category==='door'?'Porta':category==='container'?'Contenitore':'Punto di interesse';
