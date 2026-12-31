import {Trash2,Pencil} from 'lucide-react';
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
const reason=(e:unknown,fallback:string)=>e instanceof Error&&e.message?e.message:fallback;
function Editor({map,imageUrl,imageSize,rooms,onSave,onDirtyChange}:Props){
 const [draft,setDraft]=useState<EditorDraft|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[room,setRoom]=useState<number|null>(null);
 const stale=!!draft&&draft.baseRevision!==map.revision;
 const change=(d:EditorDraft|null)=>{setDraft(d);setError('');onDirtyChange?.(d!==null);};
 const attempt=(fn:()=>EditorDraft)=>{try{change(fn());}catch{setError('Modifica non valida.');}};
 const point=(p:Point)=>{if(!busy&&!stale&&draft)attempt(()=>addPoint(draft,p));};
 const save=async()=>{if(!draft||busy||stale)return;let payload:EditorChange;try{payload=buildChange(draft,map);}catch{setError('Completa una geometria valida prima di salvare.');return;}setBusy(true);setError('');try{await onSave(payload);change(null);}catch(e){setError(reason(e,'Salvataggio non riuscito. Rileggi lo stato prima di riprovare.'));}finally{setBusy(false);}};
 const deleteArea=async(areaId:Id,locationId:Id)=>{
   if(busy||draft)return;
   const name=rooms.find(r=>r.id===locationId)?.name??String(locationId);
   if(!window.confirm('Eliminare il poligono di '+name+'? Verrà rimossa solo la geometria dalla planimetria, comprese le sue impostazioni di visibilità. Il luogo e i suoi POI e accessi resteranno.'))return;
   setBusy(true);setError('');onDirtyChange?.(true);
   try{await onSave({type:'delete_area',mapId:map.id,areaId,baseRevision:map.revision});}
   catch(e){setError(reason(e,'Impossibile eliminare il poligono. Aggiorna i luoghi e riprova.'));}
   finally{setBusy(false);onDirtyChange?.(false);}
 };
 const shapes:MapPolygon[]=map.areas.filter(a=>!(draft?.kind==='area'&&draft.areaId===a.id)).map(a=>({key:`area-${a.id}`,points:a.polygon}));
 if(draft?.kind==='area')shapes.push({key:'draft',points:draft.polygon,draft:true,closed:false});
 const markers:MapMarker[]=map.points.filter(p=>p.mapId===map.id&&p.point&&!(draft?.kind==='point'&&draft.item.id===p.id&&draft.item.kind===p.kind)).map(p=>({key:`${p.kind}-${p.id}`,point:p.point!,label:p.label,kind:p.kind==='poi'?'poi':'link',onSelect:()=>{if(!draft&&!busy)attempt(()=>startPoint(map,p));}}));
 if(draft?.kind==='point'&&draft.point)markers.push({key:'draft-point',point:draft.point,label:'Bozza',kind:draft.item.kind==='poi'?'poi':'link'});
 return <section className="grid gap-3 lg:grid-cols-[1fr_19rem]" aria-label="Editor planimetria Master">
  <div className="min-h-[480px]"><LocationMapViewport mapKey={`editor-${map.id}`} imageUrl={imageUrl} imageSize={imageSize} markers={markers} polygons={shapes} onPoint={draft&&!busy&&!stale?point:undefined}/></div>
  <aside className="silph-container space-y-3 text-xs"><h2 className="silph-titolo-container">Editor planimetria</h2><p>Le modifiche restano in bozza fino a Salva.</p>
  {!draft?<><label>Ambiente <select className={masterField} value={room??''} onChange={e=>setRoom(e.target.value?Number(e.target.value):null)}><option value="">Seleziona</option>{rooms.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}</select></label><button type="button" className={silphMasterAction} disabled={busy||room===null} onClick={()=>attempt(()=>startArea(map,room!))}>Nuovo poligono</button>
    <h3 className="font-bold text-slate-200">Poligoni salvati</h3>
    {!map.areas.length&&<p className="text-slate-400">Nessun poligono su questa mappa.</p>}
    {map.areas.map(a=>{const name=rooms.find(r=>r.id===a.locationId)?.name??String(a.locationId);return <div key={a.id} className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/70 p-2">
      <span className="min-w-0 flex-1 break-words"><strong className="block text-slate-200">{name}</strong><span className="text-[10px] font-mono text-slate-400">#{a.id} · {a.polygon.length} vertici</span></span>
      <button type="button" className={silphMasterAction} aria-label={'Modifica '+name+' · poligono '+a.id} title="Modifica poligono" disabled={busy} onClick={()=>attempt(()=>startArea(map,a.locationId,a.id))}><Pencil size={14}/></button>
      <button type="button" className={silphMasterAction+' !text-rose-300 hover:!border-rose-500/60'} aria-label={'Elimina poligono '+name+' · '+a.id} title="Elimina poligono" disabled={busy} onClick={()=>void deleteArea(a.id,a.locationId)}><Trash2 size={14}/></button>
    </div>;})}
    <h3>POI e accessi esistenti</h3>{map.points.filter(p=>p.mapId===null||p.mapId===map.id).map(p=><button type="button" className={silphMasterAction} key={`${p.kind}-${p.id}`} onClick={()=>attempt(()=>startPoint(map,p))}>{p.label} ({p.kind})</button>)}<p>Crea prima la scheda POI/accesso nell’archivio; qui ne posizioni la rappresentazione.</p></>:
    <><p>{draft.kind==='area'?`Vertici: ${draft.polygon.length}. Tocca la mappa per aggiungere un vertice.`:'Tocca la mappa per collocare il punto.'}</p>
    {draft.kind==='area'&&<><label><input type="checkbox" disabled={busy||stale} checked={draft.defaultVisible} onChange={e=>change({...draft,defaultVisible:e.target.checked})}/> Visibile inizialmente</label><button type="button" className={silphMasterAction} disabled={busy||stale} onClick={()=>change({...draft,polygon:[]})}>Ridisegna poligono</button></>}
    <button type="button" className={silphMasterAction} disabled={busy||stale} onClick={()=>change(undoVertex(draft))}>Annulla ultimo punto</button><button type="button" className={silphMasterAction} disabled={busy||stale} onClick={()=>void save()}>Salva</button><button type="button" className={silphMasterAction} disabled={busy} onClick={()=>change(null)}>Scarta bozza</button></>}
  {stale&&<p role="alert">La mappa è cambiata. Scarta la bozza e ricarica.</p>}{error&&<p role="alert">{error}</p>}</aside>
 </section>;
}
