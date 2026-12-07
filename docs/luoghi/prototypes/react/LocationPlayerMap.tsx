import {useState} from 'react';
import type {PlayerScene,Point,LocationAction} from '../ts/contracts';
import type {LocationClient} from '../ts/client';
import {LocationMapViewport} from './LocationMapViewport';
import type {MapMarker} from './LocationMapViewport';
import {useAuthorizedMap} from './useAuthorizedMap';
interface Props {scene:PlayerScene;client:LocationClient;scope:string;onAction:(a:LocationAction)=>void;onSelect:(type:'presence'|'poi'|'link',key:string|number)=>void;busy:boolean;stale:boolean}
/** Current scene only. Previous plans belong to MAP. Parent owns serial polling,
 * request keys/retry lifecycle, auth loss and errors. No local optimistic markers. */
export function LocationPlayerMap({scene,client,scope,onAction,onSelect,busy,stale}:Props){
  const {map,current}=scene;const image=useAuthorizedMap(client,scope,map?.imageUrl??null,scene.version);
  const [selection,setSelection]=useState<{scope:string;version:string;pokemonId:number;revision:number}|null>(null);
  const selected=selection?.scope===scope&&selection.version===scene.version?selection:null;
  const expiredSelection=selection!==null&&selected===null;
  const allowed=!expiredSelection&&!!current&&!busy&&!stale&&scene.movementMode!=='locked';
  const markers:MapMarker[]=[];
  if(current&&map&&current.mapId===map.id&&current.x!==null&&current.y!==null)markers.push({key:'self',point:{x:current.x,y:current.y},label:'Tu',kind:'self'});
  for(const p of scene.presences)if(p.x!==null&&p.y!==null)markers.push({key:'p-'+p.publicKey,point:{x:p.x,y:p.y},label:p.label,kind:'presence',onSelect:()=>onSelect('presence',p.publicKey)});
  for(const p of scene.pois)if(p.x!==null&&p.y!==null)markers.push({key:'poi-'+p.id,point:{x:p.x,y:p.y},label:p.name,kind:'poi',onSelect:()=>onSelect('poi',p.id)});
  for(const p of scene.links)if(p.x!==null&&p.y!==null)markers.push({key:'link-'+p.id,point:{x:p.x,y:p.y},label:p.name,kind:'link',onSelect:()=>onSelect('link',p.id)});
  const target=(p:Point)=>{if(!allowed||!map||!current||current.mapId!==map.id)return;const key=crypto.randomUUID();if(selected){onAction({type:'pokemon_command',command:'goto',pokemonId:selected.pokemonId,expectedPositionRevision:selected.revision,requestKey:key,target:{mapId:map.id,...p}});setSelection(null);}else onAction({type:'move',expectedPositionRevision:current.positionRevision,requestKey:key,target:{mapId:map.id,...p}});};
  return <div className="flex h-full flex-col gap-2"><header>{scene.location?.name??'Posizione non assegnata'} · {stale?'Dati non aggiornati':scene.movementMode==='locked'?'Movimento bloccato':scene.movementMode==='request'?'Su richiesta':'Movimento libero'}</header>
    {map&&image.url&&current?.mapId===map.id?<div className="flex-1 min-h-[320px]"><LocationMapViewport mapKey={`${scope}:${map.id}`} imageUrl={image.url} imageSize={{width:map.width,height:map.height}} markers={markers} center={markers.find(m=>m.kind==='self')?.point} onPoint={allowed?target:undefined}/></div>:<p>{map?(image.error?'Immagine non disponibile':'Caricamento planimetria…'):scene.location?.description??'Nessuna mappa'}</p>}
    {!map&&<div>{scene.pois.map(p=><button key={p.id} onClick={()=>onSelect('poi',p.id)}>{p.name}</button>)}{scene.links.map(p=><button key={p.id} onClick={()=>onSelect('link',p.id)}>{p.name}</button>)}{scene.presences.map(p=><button key={p.publicKey} onClick={()=>onSelect('presence',p.publicKey)}>{p.label}</button>)}</div>}
    <div>{expiredSelection?<button onClick={()=>setSelection(null)}>Scena aggiornata · annulla ordine precedente</button>:selected?<button onClick={()=>setSelection(null)}>Annulla «Vai lì»</button>:scene.squad.map(p=><button key={p.pokemonId} disabled={!allowed||!map||!image.url||p.mode==='ball'||p.mode===null||p.positionRevision===null} onClick={()=>{if(p.positionRevision!==null)setSelection({scope,version:scene.version,pokemonId:p.pokemonId,revision:p.positionRevision});}}>Vai lì · Pokémon {p.pokemonId}</button>)}</div>
  </div>;
}
