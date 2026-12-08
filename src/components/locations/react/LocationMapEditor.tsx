import {useState} from 'react';
import {silphMasterAction} from '../../silphTheme';
import {masterField} from '../../MasterRecordFields';
import type {Id,Point} from '../ts/contracts';
import type {EditorMap,EditorDraft,EditorChange} from '../ts/editor';
import {startArea,startPoint,addPoint,undoVertex,buildChange} from '../ts/editor';
import {LocationMapViewport} from './LocationMapViewport';
import type {MapMarker,MapPolygon} from './LocationMapViewport';
interface Props {
 map:EditorMap; imageUrl:string; imageSize:{width:number;height:number}; rooms:{id:Id;name:string}[];
 // Parent owns authorized Master read, save dispatch, refresh/revision, and navigation guard.
 onSave:(change:EditorChange)=>Promise<void>; onDirtyChange?:(dirty:boolean)=>void;
}
/** Master preparation only. Explicit save, no movement API; no automatic scene mutation.
 * Host loads master image via protected route, revokes blob, checks dirty before switching. */
export function LocationMapEditor(props:Props){return <Editor key={props.map.id} {...props}/>;}
function Editor({map,imageUrl,imageSize,rooms,onSave,onDirtyChange}:Props){
 const [draft,setDraft]=useState<EditorDraft|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[room,setRoom]=useState<number|null>(null);
 const stale=!!draft&&draft.baseRevision!==map.revision;
 const change=(d:EditorDraft|null)=>{setDraft(d);setError('');onDirtyChange?.(d!==null);};
 const attempt=(fn:()=>EditorDraft)=>{try{change(fn());}catch{setError('Modifica non valida.');}};
 const point=(p:Point)=>{if(!busy&&!stale&&draft)attempt(()=>addPoint(draft,p));};
 const save=async()=>{if(!draft||busy||stale)return;let payload:EditorChange;try{payload=buildChange(draft,map);}catch{setError('Completa una geometria valida prima di salvare.');return;}setBusy(true);setError('');try{await onSave(payload);change(null);}catch{setError('Salvataggio non riuscito. Rileggi lo stato prima di riprovare.');}finally{setBusy(false);}};
 const shapes:MapPolygon[]=map.areas.filter(a=>!(draft?.kind==='area'&&draft.areaId===a.id)).map(a=>({key:`area-${a.id}`,points:a.polygon}));
 if(draft?.kind==='area')shapes.push({key:'draft',points:draft.polygon,draft:true,closed:false});
 const markers:MapMarker[]=map.points.filter(p=>p.mapId===map.id&&p.point&&!(draft?.kind==='point'&&draft.item.id===p.id&&draft.item.kind===p.kind)).map(p=>({key:`${p.kind}-${p.id}`,point:p.point!,label:p.label,kind:p.kind==='poi'?'poi':'link',onSelect:()=>{if(!draft&&!busy)attempt(()=>startPoint(map,p));}}));
 if(draft?.kind==='point'&&draft.point)markers.push({key:'draft-point',point:draft.point,label:'Bozza',kind:draft.item.kind==='poi'?'poi':'link'});
 return <section className="grid gap-3 lg:grid-cols-[1fr_19rem]" aria-label="Editor planimetria Master">
  <div className="min-h-[480px]"><LocationMapViewport mapKey={`editor-${map.id}`} imageUrl={imageUrl} imageSize={imageSize} markers={markers} polygons={shapes} onPoint={draft&&!busy&&!stale?point:undefined}/></div>
  <aside className="silph-container space-y-3 text-xs"><h2 className="silph-titolo-container">Editor planimetria</h2><p>Le modifiche restano in bozza fino a Salva.</p>
  {!draft?<><label>Ambiente <select className={masterField} value={room??''} onChange={e=>setRoom(e.target.value?Number(e.target.value):null)}><option value="">Seleziona</option>{rooms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label><button type="button" className={silphMasterAction} disabled={busy||room===null} onClick={()=>attempt(()=>startArea(map,room!))}>Nuovo poligono</button>
    <h3>Ambienti</h3>{map.areas.map(a=><button type="button" className={silphMasterAction} key={a.id} onClick={()=>attempt(()=>startArea(map,a.locationId,a.id))}>Modifica {rooms.find(r=>r.id===a.locationId)?.name??a.locationId}</button>)}
    <h3>POI e accessi esistenti</h3>{map.points.filter(p=>p.mapId===null||p.mapId===map.id).map(p=><button type="button" className={silphMasterAction} key={`${p.kind}-${p.id}`} onClick={()=>attempt(()=>startPoint(map,p))}>{p.label} ({p.kind})</button>)}<p>Crea prima la scheda POI/accesso nell’archivio; qui ne posizioni la rappresentazione.</p></>:
    <><p>{draft.kind==='area'?`Vertici: ${draft.polygon.length}. Tocca la mappa per aggiungere un vertice.`:'Tocca la mappa per collocare il punto.'}</p>
    {draft.kind==='area'&&<><label><input type="checkbox" disabled={busy||stale} checked={draft.defaultVisible} onChange={e=>change({...draft,defaultVisible:e.target.checked})}/> Visibile inizialmente</label><button type="button" className={silphMasterAction} disabled={busy||stale} onClick={()=>change({...draft,polygon:[]})}>Ridisegna poligono</button></>}
    <button type="button" className={silphMasterAction} disabled={busy||stale} onClick={()=>change(undoVertex(draft))}>Annulla ultimo punto</button><button type="button" className={silphMasterAction} disabled={busy||stale} onClick={()=>void save()}>Salva</button><button type="button" className={silphMasterAction} disabled={busy} onClick={()=>change(null)}>Scarta bozza</button></>}
  {stale&&<p role="alert">La mappa è cambiata. Scarta la bozza e ricarica.</p>}{error&&<p role="alert">{error}</p>}</aside>
 </section>;
}
