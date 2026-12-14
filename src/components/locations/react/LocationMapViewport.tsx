import {ZoomIn,ZoomOut,Scan,LocateFixed,Maximize,Minimize,Tags,MapPin,Package,Monitor,Cog,DoorOpen,Nfc,CircleHelp,User,Users,CircleDot,Backpack,EyeOff,Eye,PackageOpen,Hammer} from 'lucide-react';
import {useEffect,useRef,useState} from 'react';
import {silphMasterAction} from '../../silphTheme';
import type {PointerEvent,ReactNode} from 'react';
import type {Point,PresenceKind} from '../ts/contracts';
import type {BoundCampaignClient} from '../../../services/campaignSession';
import {fit,project,unproject,pan,zoomAt,centerOn,beginGesture,updateGesture,isTap} from '../ts/viewport';
import type {Viewport,Size,Gesture} from '../ts/viewport';
export interface MapMarker {key:string; point:Point; label:string; kind:'self'|'presence'|'poi'|'link'; category?:string; selected?:boolean; unavailable?:boolean; avatarUrl?:string; subjectKind?:PresenceKind; onSelect?:()=>void; onMenu?:(x:number,y:number)=>void; detail?:string; masterVisibility?:'visible'|'hidden'|'partial'}
export interface MapPolygon {key:string; points:Point[]; draft?:boolean; closed?:boolean}
interface Props {fill?:boolean;player?:boolean;compactMobile?:boolean;masterControls?:boolean;masterLabels?:'always'|'hover'|'none'; focusTarget?:{point:Point;nonce:number}; client?:BoundCampaignClient; polygons?:MapPolygon[]; mapKey:string; imageUrl:string; imageSize:Size; markers:MapMarker[]; onPoint?:(p:Point)=>void; center?:Point; overlay?:ReactNode}
function MarkerAvatar({marker,client,player=false,master=false}:{marker:MapMarker;client?:BoundCampaignClient;player?:boolean;master?:boolean}){
  const path=marker.avatarUrl;
  const [media,setMedia]=useState<{path:string;url:string}|null>(null),[failed,setFailed]=useState<string|null>(null);
  useEffect(()=>{
    let active=true;let blob:string|null=null;
    if(path?.startsWith('/api/')&&client)void client.media(path).then(url=>{if(!active){client.releaseMedia(url);return;}blob=url;setMedia({path,url});}).catch(()=>{if(active)setFailed(path);});
    return()=>{active=false;if(blob)client?.releaseMedia(blob);};
  },[path,client]);
  const src=path?.startsWith('/api/')?(media?.path===path?media.url:undefined):path;
  const color=marker.kind==='self'?'border-cyan-300 ring-2 ring-cyan-400/40':marker.subjectKind==='pg'?'border-cyan-400':marker.subjectKind==='png'?'border-amber-400':'border-emerald-400';
  const Icon=marker.kind==='self'?User:marker.kind==='presence'?(marker.subjectKind==='pokemon'?CircleDot:marker.subjectKind?Users:CircleHelp):marker.kind==='link'?DoorOpen:marker.category==='distribution'?Package:marker.category==='terminal'?Monitor:(marker.category==='machine'||marker.category==='machinery')?Cog:marker.category==='door'?Nfc:marker.category==='loot'?Backpack:master&&marker.category==='container'?PackageOpen:master&&marker.category==='crafting'?Hammer:MapPin;
  const fallback=marker.kind==='self'?'Tu':marker.kind==='presence'?'●':marker.kind==='poi'?'◇':'↔';
  return src&&failed!==path?<span className={'flex size-10 items-center justify-center overflow-hidden rounded-full border-2 bg-slate-950 shadow-lg '+color}>
    <img src={src} alt="" draggable={false} referrerPolicy="no-referrer" className={'pointer-events-none h-full w-full '+(marker.subjectKind==='pokemon'?'object-contain':'object-cover')} onError={()=>setFailed(path??null)}/>
  </span>:<span className={player||master?'flex size-10 items-center justify-center rounded-full border-2 shadow-lg bg-slate-950 '+(master&&marker.category==='container'?'border-violet-400 text-violet-300':master&&marker.category==='crafting'?'border-orange-400 text-orange-300':master&&marker.category==='loot'?'border-violet-400 text-violet-300':marker.unavailable?'border-rose-500 text-rose-300':marker.subjectKind==='pokemon'||marker.category==='distribution'?'border-emerald-500 text-emerald-300':marker.subjectKind==='png'||marker.category==='machine'||marker.category==='machinery'?'border-amber-500 text-amber-300':marker.kind==='presence'&&!marker.subjectKind?'border-slate-500 text-slate-300':'border-cyan-500 text-cyan-300'):'block rounded-full border border-white bg-slate-800 px-2 py-1 text-xs shadow-lg'}>{player||master?<Icon className="size-5"/>:fallback}</span>;
}
/** Prototype: imageUrl must be a locally created Blob URL of already authorized pixels.
 * No fog CSS; no secret original. Client never authorizes or optimistically moves. */
export function LocationMapViewport({fill=false,player=false,compactMobile=false,masterControls=false,masterLabels='hover',focusTarget,client,mapKey,imageUrl,imageSize,markers,onPoint,center,overlay,polygons=[]}:Props){
  const frame=useRef<HTMLElement>(null);
  const explorer=()=>compactMobile?frame.current?.closest<HTMLElement>('[data-explorer]'):null;
  const [fullscreen,setFullscreen]=useState(false),[names,setNames]=useState(false);
  useEffect(()=>{const onChange=()=>setFullscreen(document.fullscreenElement===(explorer()?document.documentElement:frame.current));document.addEventListener('fullscreenchange',onChange);return()=>document.removeEventListener('fullscreenchange',onChange);},[]);
  const host=useRef<HTMLDivElement>(null),viewRef=useRef<Viewport|null>(null),size=useRef<Size|null>(null);
  const [view,setView]=useState<Viewport|null>(null);
  const fingers=useRef(new Map<number,Point>()),gesture=useRef<Gesture|null>(null);
  const apply=(v:Viewport)=>{viewRef.current=v;setView(v);};
  useEffect(()=>{
    const el=host.current;if(!el)return;
    fingers.current.clear();gesture.current=null;viewRef.current=null;
    const resize=()=>{const r=el.getBoundingClientRect();if(r.width>0&&r.height>0){const oldSize=size.current,oldView=viewRef.current;size.current={width:r.width,height:r.height};const anchor=oldView&&oldSize?unproject(oldView,{x:oldSize.width/2,y:oldSize.height/2}):null;const fitted=fit(imageSize,size.current);
      if(player&&oldView)apply(centerOn(oldView,size.current,anchor??{x:.5,y:.5}));
      else if(compactMobile&&center){
        const scale=Math.min(fitted.scale*3,Math.max(fitted.scale*1.5,r.width/imageSize.width,r.height/imageSize.height));
        apply(centerOn({...fitted,scale},size.current,center));
      }else apply(fitted);}};
    resize();const observer=new ResizeObserver(resize);observer.observe(el);
    return()=>{observer.disconnect();fingers.current.clear();gesture.current=null;};
  },[mapKey,imageSize.width,imageSize.height]);
  useEffect(()=>{if((player||masterControls)&&focusTarget&&viewRef.current&&size.current)apply(centerOn(viewRef.current,size.current,focusTarget.point));},[focusTarget?.nonce]);
  const local=(e:{clientX:number;clientY:number})=>{const r=host.current!.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top};};
  const bounds=()=>{const scale=fit(imageSize,size.current!).scale;return [scale*0.5,scale*5] as const;};
  const down=(e:PointerEvent<HTMLDivElement>)=>{
    if(e.button!==0||!viewRef.current)return;const p=local(e);host.current!.setPointerCapture(e.pointerId);
    fingers.current.set(e.pointerId,p);
    gesture.current=gesture.current?updateGesture(gesture.current,p,fingers.current.size):beginGesture(p);
  };
  const move=(e:PointerEvent<HTMLDivElement>)=>{
    const old=fingers.current.get(e.pointerId),v=viewRef.current,g=gesture.current;if(!old||!v||!g)return;
    const p=local(e),others=[...fingers.current.entries()].filter(([id])=>id!==e.pointerId);fingers.current.set(e.pointerId,p);
    const next=updateGesture(g,p,fingers.current.size);gesture.current=next;
    if(others.length===1){const q=others[0][1],d0=Math.hypot(old.x-q.x,old.y-q.y),d1=Math.hypot(p.x-q.x,p.y-q.y);if(d0>0&&d1>0){const mid={x:(old.x+q.x)/2,y:(old.y+q.y)/2};apply(pan(zoomAt(v,mid,d1/d0,...bounds()),{x:(p.x-old.x)/2,y:(p.y-old.y)/2}));}}
    else if(others.length===0&&next.moved){const prev=g.moved?old:g.start;apply(pan(v,{x:p.x-prev.x,y:p.y-prev.y}));}
  };
  const end=(e:PointerEvent<HTMLDivElement>,cancelled=false)=>{
    if(!fingers.current.has(e.pointerId))return;const g=gesture.current,p=local(e);
    const final=g?updateGesture(g,p,fingers.current.size):null;
    fingers.current.delete(e.pointerId);
    if(fingers.current.size===0){gesture.current=null;if(final&&isTap(final,cancelled)&&viewRef.current&&onPoint){const target=unproject(viewRef.current,p);if(target)onPoint(target);}}
    else if(final)gesture.current={...final,multi:true};
  };
  // Passive wheel behavior is explicitly overridden by a native listener.
  useEffect(()=>{const el=host.current;if(!el)return;const wheel=(e:globalThis.WheelEvent)=>{if(!viewRef.current||!size.current)return;e.preventDefault();apply(zoomAt(viewRef.current,local(e),Math.exp(-Math.max(-120,Math.min(120,e.deltaY))/500),...bounds()));};el.addEventListener('wheel',wheel,{passive:false});return()=>el.removeEventListener('wheel',wheel);},[mapKey,imageSize.width,imageSize.height]);
  const adjust=(factor:number)=>{if(viewRef.current&&size.current)apply(zoomAt(viewRef.current,{x:size.current.width/2,y:size.current.height/2},factor,...bounds()));};
  return <section ref={frame} className={"relative h-full bg-slate-950 text-slate-100 overflow-hidden "+(fill?"min-h-0":"min-h-[320px]")}>
    <div ref={host} className="absolute inset-0 overflow-hidden" style={{touchAction:'none'}} aria-label="Planimetria" onPointerDown={down} onPointerMove={move} onPointerUp={e=>end(e)} onPointerCancel={e=>end(e,true)} onLostPointerCapture={e=>end(e,true)}>
      {view&&<>{imageUrl&&<img alt="Planimetria autorizzata" draggable={false} src={imageUrl} style={{position:'absolute',left:view.offset.x,top:view.offset.y,width:view.image.width*view.scale,height:view.image.height*view.scale,maxWidth:'none',pointerEvents:'none'}}/>}
        {polygons.length>0&&<svg aria-hidden="true" style={{position:'absolute',inset:0,width:'100%',height:'100%',pointerEvents:'none'}}>{polygons.map(shape=>{const points=shape.points.map(p=>project(view,p));const coords=points.map(p=>`${p.x},${p.y}`).join(' ');const color=shape.draft?'#fbbf24':'#38bdf8';return <g key={shape.key}>{shape.closed===false?<polyline points={coords} fill="none" stroke={color} strokeWidth={2}/>:<polygon points={coords} fill={color} fillOpacity={.13} stroke={color} strokeWidth={2}/>} {shape.draft&&points.map((p,i)=><circle key={i} cx={p.x} cy={p.y} r={3} fill={color}/>)}</g>;})}</svg>}
        {markers.map(m=>{
          const p=project(view,m.point);
          // Followers share their owner's exact coordinates. Offset only their
          // visual tokens (never their real position or movement target).
          const group=markers.filter(other=>((masterControls||compactMobile)?other.key!=='draft':(other.kind==='presence'||(other.kind==='self'&&other.key!=='draft')))&&other.point.x===m.point.x&&other.point.y===m.point.y);
          const index=group.findIndex(other=>other.key===m.key);
          const angle=group.length>1?2*Math.PI*index/group.length-Math.PI/2:0;
          const radius=index>=0&&group.length>1?Math.max(23,44/(2*Math.sin(Math.PI/group.length))):0;
          const x=p.x+Math.cos(angle)*radius,y=p.y+Math.sin(angle)*radius;
          return <button key={m.key} type="button" title={masterControls?(masterLabels==='none'?undefined:m.detail??m.label):m.label} aria-label={m.detail??m.label} onPointerDown={e=>e.stopPropagation()} onPointerUp={e=>e.stopPropagation()} onContextMenu={m.onMenu?e=>{e.preventDefault();e.stopPropagation();m.onMenu!(e.clientX,e.clientY);}:undefined} onClick={e=>{m.onSelect?.();if(m.onMenu){const r=e.currentTarget.getBoundingClientRect();m.onMenu(r.right,r.bottom);}}} className={'group absolute rounded-full '+(compactMobile&&m.kind!=='self'?'[&>span:first-child>span]:size-8 md:[&>span:first-child>span]:size-7 ':'')+(m.selected?'z-20 ring-4 ring-cyan-300 ring-offset-2 ring-offset-slate-950 ':'')+'focus-visible:outline-2 focus-visible:outline-cyan-300 hover:z-10 '+(masterControls&&m.masterVisibility==='partial'?'ring-2 ring-amber-400 ':'')} style={{left:x,top:y,transform:'translate(-50%,-50%)'}}><span className={masterControls&&m.masterVisibility==='hidden'?'block opacity-45':'block'}><MarkerAvatar key={m.avatarUrl??'fallback'} marker={m} client={client} player={player} master={masterControls}/></span>{masterControls&&m.masterVisibility&&m.masterVisibility!=='visible'&&<span className={'absolute -right-1 -bottom-1 rounded-full bg-slate-950 p-1 '+(m.masterVisibility==='hidden'?'text-slate-300':'text-amber-300')}>{m.masterVisibility==='hidden'?<EyeOff className="size-3"/>:<Eye className="size-3"/>}</span>}{(player&&names||masterControls&&masterLabels!=='none')&&<span className={'pointer-events-none absolute left-1/2 top-full mt-1 max-w-40 -translate-x-1/2 truncate rounded bg-slate-950/95 px-1 text-[10px] text-slate-100 '+(masterControls&&masterLabels==='hover'?'hidden group-hover:block group-focus-visible:block':'')}>{m.label}</span>}</button>;
        })}
      </>}
    </div>
    {player||masterControls?<div className={"absolute right-2 top-2 flex flex-wrap gap-1 pointer-events-none "+(compactMobile?"z-20 max-h-[92%] flex-col content-end max-md:gap-0.5":"left-2 justify-end")}>
      {([{label:'Ingrandisci',Icon:ZoomIn,run:()=>adjust(1.25)},{label:'Riduci',Icon:ZoomOut,run:()=>adjust(.8)},
      {label:'Adatta alla finestra',Icon:Scan,run:()=>{if(size.current)apply(fit(imageSize,size.current));}},
      {label:masterControls?'Centra selezione':'Centra sul personaggio',Icon:LocateFixed,run:()=>{if(center&&viewRef.current&&size.current)apply(centerOn(viewRef.current,size.current,center));}},
      {label:fullscreen?'Esci da schermo intero':'Espandi a schermo intero',Icon:fullscreen?Minimize:Maximize,run:()=>{void (fullscreen?document.exitFullscreen():(explorer()?document.documentElement:frame.current)?.requestFullscreen?.())?.catch(()=>{});}},
      ...(masterControls?[]:[{label:names?'Nascondi nomi':'Mostra nomi',Icon:Tags,run:()=>setNames(v=>!v)}])]).map(({label,Icon,run})=><button key={label} type="button" title={label} aria-label={label} className={"silph-tasto-menu pointer-events-auto min-h-9 min-w-9 flex items-center justify-center bg-slate-950/90 "+(compactMobile?"max-md:min-h-8 max-md:min-w-8":"")} onClick={run}><Icon className="size-4"/></button>)}
    </div>:<>    <div className="absolute right-2 top-2 flex gap-2 rounded bg-slate-900 p-2"><button type="button" className={silphMasterAction} onClick={()=>adjust(1.25)} aria-label="Ingrandisci">+</button><button type="button" className={silphMasterAction} onClick={()=>adjust(0.8)} aria-label="Riduci">−</button><button type="button" className={silphMasterAction} onClick={()=>{if(viewRef.current&&size.current)apply(center?centerOn(viewRef.current,size.current,center):fit(imageSize,size.current));}}>Centra</button></div>
</>}
    {overlay}
  </section>;
}
