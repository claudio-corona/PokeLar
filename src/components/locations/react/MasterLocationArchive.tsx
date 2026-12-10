import {useEffect,useRef,useState} from 'react';
import {v6Environments,v6TerrainIds} from '../../battle/BattleActions';
import {CampaignSessionError,type BoundCampaignClient} from '../../../services/campaignSession';
import {masterField} from '../../MasterRecordFields';
import {silphMasterAction} from '../../silphTheme';
import {LocationMapEditor} from './LocationMapEditor';
import {LocationMapViewport} from './LocationMapViewport';
import type {EditorMap,EditorChange,EditorPoint} from '../ts/editor';
import type {Point} from '../ts/contracts';

type Kind='location'|'map'|'area'|'poi'|'link'|'loot';
type Row=Record<string,unknown>;
type Snapshot={ok:true;revision:number;items?:Row[]}&Record<Kind,Row[]>;
type Draft={kind:Exclude<Kind,'area'>;id:number|null;fields:Record<string,unknown>;revision:number;baseRow?:Row};
const endpoint='/api/admin/location-editor';
const num=(v:unknown)=>v==null?null:Number(v);
const str=(v:unknown)=>v==null?'':String(v);
const bool=(v:unknown)=>v===true||Number(v)===1;
const id=(r:Row)=>Number(r.id);
const label=(r:Row)=>str(r.name)||'#'+id(r);
const names:Record<Kind,string>={location:'Luogo',map:'Mappa',area:'Ambiente',poi:'POI',link:'Accesso',loot:'Oggetto'};
function point(x:unknown,y:unknown):Point|null{return x==null||y==null?null:{x:Number(x),y:Number(y)};}
function fields(kind:Draft['kind'],r?:Row,loc:number|null=null):Record<string,unknown>{
 if(kind==='loot')return {name:str(r?.item_name),locationId:num(r?.location_id)??loc,poiId:num(r?.poi_id),itemId:num(r?.item_id),quantity:Number(r?.quantity??1),notes:str(r?.notes),isCollected:bool(r?.is_collected)};
 if(kind==='location')return {name:str(r?.name),parentId:num(r?.parent_id)??loc,publicName:str(r?.public_name),category:str(r?.category),battleEnvironments:r?.battle_environments_json==null?null:JSON.parse(str(r.battle_environments_json)),description:str(r?.description),masterNotes:str(r?.master_notes),isPublished:bool(r?.is_published),isSecret:r?bool(r.is_secret):true,sortOrder:Number(r?.sort_order??0)};
 if(kind==='map')return {name:str(r?.name),locationId:num(r?.location_id)??loc,assetId:num(r?.asset_id),defaultVisible:bool(r?.default_visible),initialVisibility:str(r?.initial_visibility)||'hidden',sortOrder:Number(r?.sort_order??0)};
 if(kind==='poi')return {name:str(r?.name),locationId:num(r?.location_id)??loc,poiType:str(r?.poi_type),description:str(r?.description),masterNotes:str(r?.master_notes),defaultVisible:bool(r?.default_visible)};
 return {name:str(r?.name),linkType:str(r?.link_type),from:{locationId:num(r?.from_location_id)??loc},to:{locationId:num(r?.to_location_id)},bidirectional:r?bool(r.is_bidirectional):true,accessState:str(r?.access_state)||'blocked',minAccessLevel:Number(r?.min_access_level??0),requiresMasterApproval:r?bool(r.requires_master_approval):true,defaultVisible:bool(r?.default_visible),requirementsNote:str(r?.requirements_note)};
}
export function MasterLocationArchive({client,readOnly=false,onDirty}:{client:BoundCampaignClient;readOnly?:boolean;onDirty?:(v:boolean)=>void}){
 const [snapshot,setSnapshot]=useState<Snapshot>(),[loc,setLoc]=useState<number|null>(null),[map,setMap]=useState<number|null>(null),[draft,setDraft]=useState<Draft|null>(null);
 const [file,setFile]=useState<File|null>(null),[asset,setAsset]=useState<number|null>(null),[geometryDirty,setGeometryDirty]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[image,setImage]=useState<string|null>(null),[query,setQuery]=useState('');
 const alive=useRef(true),working=useRef(false);
 const dirty=!!draft||geometryDirty||busy;
 useEffect(()=>{onDirty?.(dirty);},[dirty,onDirty]);
 useEffect(()=>{if(!dirty)return;const guard=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',guard);return()=>window.removeEventListener('beforeunload',guard);},[dirty]);
 const load=async()=>{const result=await client.scoped<Snapshot>(endpoint);if(alive.current)setSnapshot(result);return result;};
 const run=async(fn:()=>Promise<void>)=>{if(working.current)return;working.current=true;setBusy(true);setError('');try{await fn();}catch(e){if(alive.current)setError(String(e));}finally{working.current=false;if(alive.current)setBusy(false);}};
 useEffect(()=>{alive.current=true;void run(async()=>{await load();});return()=>{alive.current=false;};},[client]);
 const selectedMap=snapshot?.map.find(r=>id(r)===map);
 const assetId=num(selectedMap?.asset_id);
 useEffect(()=>{let active=true;let url:string|null=null;setImage(null);
   if(assetId!=null)void client.media('/api/media/asset/'+assetId).then(v=>{if(!active){client.releaseMedia(v);return;}url=v;setImage(v);}).catch(()=>{if(active)setError('Immagine privata non disponibile.');});
   return()=>{active=false;if(url)client.releaseMedia(url);};
 },[client,assetId,map]);
 const mayLeave=()=>!working.current&&(!draft&&!geometryDirty||window.confirm('Scartare la bozza non salvata?'));
 const clear=()=>{setDraft(null);setFile(null);setAsset(null);setGeometryDirty(false);};
 const select=(value:number|null)=>{if(!mayLeave())return;clear();setLoc(value);setMap(null);};
 const edit=(kind:Draft['kind'],row?:Row)=>{if(readOnly||!snapshot||!mayLeave())return;clear();const f=fields(kind,row,kind==='location'&&!row?loc:loc);if(kind==='location'&&row)f.parentId=num(row.parent_id);setDraft({kind,id:row?id(row):null,fields:f,revision:snapshot.revision,baseRow:row?{...row}:undefined});};
 const update=(key:string,value:unknown)=>setDraft(d=>d?{...d,fields:{...d.fields,[key]:value}}:d);
 const mutate=async(kind:Kind,target:number|null,operation:'create'|'patch'|'delete',rev:number,values?:Record<string,unknown>)=>{
   const result=await client.scoped<{ok:true;id:number;revision:number}>(endpoint,'POST',{kind,id:target,operation,expectedRevision:rev,...(values?{fields:values}:{})});
   await load();return result;
 };
 const submit=()=>void run(async()=>{
   if(!draft||readOnly||!snapshot)return;
   if(draft.revision!==snapshot.revision)throw new Error('Bozza obsoleta. Scarta e ricarica.');
   const payload={...draft.fields};
   // Upload is explicit and never silently repeated after a failed save.
   if(draft.kind==='map'){
     let uploaded=asset;
     if(file&&!uploaded){const result=await client.upload('/api/admin/upload',file,'location_image');uploaded=Number(result.id);if(!alive.current)return;setAsset(uploaded);}
     payload.assetId=uploaded??payload.assetId;
     if(!payload.assetId)throw new Error('Carica una planimetria privata.');
   }
   if(draft.kind==='poi'&&draft.id!==null){const old=snapshot.poi.find(r=>id(r)===draft.id);if(old&&num(old.location_id)!==payload.locationId){payload.mapId=null;payload.x=null;payload.y=null;}}
   if(draft.kind==='link'&&draft.id!==null){const old=snapshot.link.find(r=>id(r)===draft.id);for(const side of ['from','to']){const end=payload[side] as Record<string,unknown>;if(old&&num(old[side+'_location_id'])!==end.locationId)payload[side]={...end,mapId:null,x:null,y:null};}}
   let result:{ok:true;id:number;revision:number};
   try{
     result=await mutate(draft.kind,draft.id,draft.id===null?'create':'patch',draft.revision,payload);
   }catch(e){
     if(!(e instanceof CampaignSessionError)||e.code!=='STALE_EDITOR')throw e;
     // Live movement and visibility also increment the shared revision.
     // Retry a rejected patch only if the entire target row is unchanged.
     // A real concurrent edit or deletion must never be overwritten.
     const fresh=await load();
     if(!alive.current)return;
     const current=draft.id===null?undefined:fresh[draft.kind].find(r=>id(r)===draft.id);
     const equal=(left:Row,right:Row)=>Object.keys(left).length===Object.keys(right).length&&Object.keys(left).every(k=>Object.prototype.hasOwnProperty.call(right,k)&&JSON.stringify(left[k])===JSON.stringify(right[k]));
     if(!current||!draft.baseRow||!equal(draft.baseRow,current)){
       throw new Error('Archivio aggiornato nel frattempo. La scheda è stata conservata: verifica le modifiche, poi annulla e riapri la scheda prima di salvare.');
     }
     setDraft(d=>d?{...d,revision:fresh.revision}:d);
     try{result=await mutate(draft.kind,draft.id,'patch',fresh.revision,payload);}
     catch(retry){
       if(retry instanceof CampaignSessionError&&retry.code==='STALE_EDITOR')throw new Error('La scena è cambiata ancora. La bozza è conservata: premi nuovamente Salva scheda.');
       throw retry;
     }
   }
   if(!alive.current)return;if(draft.kind==='location')setLoc(result.id);if(draft.kind==='map')setMap(result.id);clear();
 });
 const remove=(kind:Kind,row:Row)=>{if(!snapshot||readOnly||!mayLeave()||!window.confirm('Eliminare '+names[kind]+' '+label(row)+'? Le risorse referenziate sono protette.'))return;void run(async()=>{await mutate(kind,id(row),'delete',snapshot.revision);clear();if(kind==='location'&&loc===id(row)){setLoc(null);setMap(null);}if(kind==='map'&&map===id(row))setMap(null);});};
 const ancestry=(child:number,root:number)=>{const seen=new Set<number>();let current:number|null=child;while(current!=null&&!seen.has(current)){if(current===root)return true;seen.add(current);current=num(snapshot?.location.find(r=>id(r)===current)?.parent_id);}return false;};
 const places=snapshot?.location??[];
 const descendants=loc===null?[]:places.filter(r=>ancestry(id(r),loc));
 const mapRows=snapshot?.map.filter(r=>num(r.location_id)===loc)??[];
 const room=places.find(r=>id(r)===loc);
 const poiRows=snapshot?.poi.filter(r=>loc!==null&&ancestry(Number(r.location_id),loc))??[];
 const lootRows=(snapshot?.loot??[]).filter(r=>loc!==null&&ancestry(Number(r.location_id),loc));
 const linkRows=snapshot?.link.filter(r=>loc!==null&&(['from','to'] as const).some(side=>ancestry(Number(r[side+'_location_id']),loc)))??[];
 const points:EditorPoint[]=selectedMap?[
   ...poiRows.filter(r=>num(r.map_id)===map||num(r.map_id)===null).map(r=>({id:id(r),kind:'poi' as const,label:label(r),locationId:Number(r.location_id),mapId:num(r.map_id),point:point(r.x,r.y)})),
   ...linkRows.flatMap(r=>(['from','to'] as const).filter(s=>loc!==null&&ancestry(Number(r[s+'_location_id']),loc)&&(num(r[s+'_map_id'])===map||num(r[s+'_map_id'])===null)).map(s=>({id:id(r),kind:s==='from'?'link_from' as const:'link_to' as const,label:label(r)+' · '+(s==='from'?'partenza':'arrivo'),locationId:Number(r[s+'_location_id']),mapId:num(r[s+'_map_id']),point:point(r[s+'_x'],r[s+'_y'])})))
 ]:[];
 const editorMap:EditorMap|undefined=selectedMap&&snapshot?{id:id(selectedMap),revision:String(snapshot.revision),areas:snapshot.area.filter(r=>num(r.map_id)===map).map(r=>({id:id(r),locationId:Number(r.location_id),polygon:JSON.parse(str(r.polygon_json)) as Point[],defaultVisible:bool(r.default_visible)})),points}:undefined;
 const saveGeometry=async(change:EditorChange)=>{
   if(!snapshot||readOnly||working.current)throw new Error('Editor occupato');
   working.current=true;setBusy(true);setError('');
   try{
     if(change.type==='delete_area'){
       if(!snapshot.area.some(r=>id(r)===change.areaId&&num(r.map_id)===change.mapId)||map!==change.mapId)throw new Error('Poligono non presente nella mappa selezionata.');
       await mutate('area',change.areaId,'delete',Number(change.baseRevision));
     }
     else if(change.type==='save_area')await mutate('area',change.areaId,change.areaId===null?'create':'patch',Number(change.baseRevision),{locationId:change.locationId,mapId:change.mapId,polygon:change.polygon,defaultVisible:change.defaultVisible});
     else if(change.kind==='poi')await mutate('poi',change.id,'patch',Number(change.baseRevision),{mapId:change.mapId,...change.point});
     else await mutate('link',change.id,'patch',Number(change.baseRevision),{[change.kind==='link_from'?'from':'to']:{mapId:change.mapId,...change.point}});
   }finally{working.current=false;if(alive.current)setBusy(false);}
 };
 const input=(key:string,title:string,multi=false)=><label className="block text-xs">{title}{multi?<textarea className={masterField} value={str(draft?.fields[key])} onChange={e=>update(key,e.target.value)}/>:<input className={masterField} value={str(draft?.fields[key])} onChange={e=>update(key,e.target.value)}/>}</label>;
 const flag=(key:string,title:string)=><label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={bool(draft?.fields[key])} onChange={e=>update(key,e.target.checked)}/>{title}</label>;
 const locationSelect=(title:string,value:unknown,change:(v:number|null)=>void,allowEmpty=false)=><label className="block text-xs">{title}<select className={masterField} value={value==null?'':String(value)} onChange={e=>change(e.target.value?Number(e.target.value):null)}><option value="">{allowEmpty?'Nessun genitore':'Seleziona'}</option>{places.map(r=><option key={id(r)} value={id(r)}>{label(r)} · #{id(r)}</option>)}</select></label>;
 const actions=(kind:Draft['kind'],r:Row)=><>{!readOnly&&<><button type="button" className={silphMasterAction} disabled={busy} onClick={()=>edit(kind,r)}>Modifica</button><button type="button" className={silphMasterAction} disabled={busy} onClick={()=>remove(kind,r)}>Elimina</button></>}</>;
 return <section className="space-y-3" aria-label="Luoghi Master">
   <p className="text-xs text-slate-400">Preparazione privata · nessun movimento o rivelazione automatica ai giocatori.</p>
   <div className="flex flex-wrap gap-2"><button type="button" className={silphMasterAction} disabled={busy} onClick={()=>{if(mayLeave()){clear();void run(async()=>{await load();});}}}>Aggiorna luoghi</button>{!readOnly&&snapshot&&<button type="button" className={silphMasterAction} disabled={busy} onClick={()=>edit('location')}>Nuovo luogo</button>}</div>
   {error&&<p role="alert" className="text-xs text-amber-200">{error}</p>}
   {!snapshot&&<p className="text-xs">{busy?'Caricamento…':'Archivio non ancora disponibile: verifica la fondazione R03.'}</p>}
   {snapshot&&<div className="grid gap-3 lg:grid-cols-[15rem_minmax(0,1fr)]">
     <aside className="silph-container space-y-2"><label className="block text-xs">Cerca luogo<input type="search" className={masterField} value={query} onChange={e=>setQuery(e.target.value)}/></label>
       {(()=>{const seen=new Set<number>();const branch=(parent:number|null,ancestors:Set<number>):React.ReactNode[]=>places.filter(p=>num(p.parent_id)===parent&&!ancestors.has(id(p))).map(p=>{const key=id(p);seen.add(key);const next=new Set([...ancestors,key]);const children=branch(key,next);const matches=label(p).toLocaleLowerCase('it').includes(query.toLocaleLowerCase('it'));const hasChildren=children.some(Boolean);if(query&&!matches&&!hasChildren)return null;return <div key={key} className="min-w-0 space-y-1"><button type="button" className={'silph-tasto-menu w-full text-left break-words '+(loc===key?'silph-tasto-menu-attivo':'')} aria-pressed={loc===key} onClick={()=>select(key)}>{label(p)}{!bool(p.is_published)?' · Bozza':''}</button>{hasChildren&&<details open={query?true:undefined} className="ml-2 border-l border-slate-700 pl-2"><summary className="cursor-pointer text-xs text-slate-400">Sottoluoghi</summary>{children}</details>}</div>});const tree=branch(null,new Set());return <>{tree}{places.filter(p=>!seen.has(id(p))&&label(p).toLocaleLowerCase('it').includes(query.toLocaleLowerCase('it'))).map(p=><button key={id(p)} className="silph-tasto-menu w-full text-left" aria-pressed={loc===id(p)} onClick={()=>select(id(p))}>{label(p)} · Gerarchia da verificare</button>)}</>})()}
     </aside>
     <div className="min-w-0 space-y-3">
       {draft&&<fieldset disabled={busy||readOnly} className="silph-container space-y-2"><legend className="px-2 text-cyan-200 text-sm">{draft.id===null?'Crea':'Modifica'} {names[draft.kind]}</legend>
         {input('name','Nome')}
         {draft.kind==='location'&&<>{locationSelect('Luogo genitore',draft.fields.parentId,v=>update('parentId',v),true)}{input('publicName','Nome pubblico')}{input('category','Categoria')}<details className="space-y-1 text-xs"><summary>Ambienti naturali per le lotte</summary><p>Proposta al Master quando prepara una lotta qui. Non attiva meteo, terreno o bonus.</p>{Object.entries(v6Environments).filter(([id])=>!v6TerrainIds.includes(id)).map(([id,label])=><label key={id} className="flex gap-2"><input type="checkbox" checked={((draft.fields.battleEnvironments??[]) as string[]).includes(id)} onChange={e=>{const current=(draft.fields.battleEnvironments??[]) as string[];const next=e.target.checked?[...current,id]:current.filter(v=>v!==id);update('battleEnvironments',next.length?next:null);}}/>{label}</label>)}</details>{input('description','Descrizione',true)}{input('masterNotes','Note Master',true)}{flag('isPublished','Pubblicato')}{flag('isSecret','Segreto')}</>}
         {draft.kind==='map'&&<>{locationSelect('Luogo della mappa',draft.fields.locationId,v=>update('locationId',v))}<label className="block text-xs">File planimetria<input className="block max-w-full" type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{setFile(e.target.files?.[0]??null);setAsset(null);}}/></label>{asset!=null&&<p className="text-xs">Asset già caricato: #{asset}</p>}{flag('defaultVisible','Visibile inizialmente')}<label className="block text-xs">Copertura<select className={masterField} value={str(draft.fields.initialVisibility)} onChange={e=>update('initialVisibility',e.target.value)}><option value="hidden">Nascosta</option><option value="partial">Parziale</option><option value="full">Completa</option></select></label></>}
         {draft.kind==='poi'&&<>{locationSelect('Luogo',draft.fields.locationId,v=>update('locationId',v))}{input('poiType','Tipo POI')}{input('description','Descrizione',true)}{input('masterNotes','Note Master',true)}{flag('defaultVisible','Visibile inizialmente')}</>}
         {draft.kind==='loot'&&<>{locationSelect('Luogo fisico oggetto',draft.fields.locationId,v=>{setDraft(d=>d?{...d,fields:{...d.fields,locationId:v,poiId:null}}:d);})}<label className="block text-xs">POI associato<select className={masterField} value={str(draft.fields.poiId)} onChange={e=>update('poiId',e.target.value?Number(e.target.value):null)}><option value="">Oggetto visibile nel luogo</option>{snapshot.poi.filter(p=>num(p.location_id)===draft.fields.locationId).map(p=><option key={id(p)} value={id(p)}>{label(p)}</option>)}</select></label><label className="block text-xs">Strumento enciclopedia<select className={masterField} value={str(draft.fields.itemId)} onChange={e=>{const selected=(snapshot.items??[]).find(i=>id(i)===Number(e.target.value));setDraft(d=>d?{...d,fields:{...d.fields,itemId:selected?id(selected):null,...(selected?{name:label(selected)}:{})}}:d);}}><option value="">Oggetto manuale</option>{(snapshot.items??[]).map(i=><option key={id(i)} value={id(i)}>{label(i)}</option>)}</select></label><label className="block text-xs">Quantità<input type="number" min={1} step={1} className={masterField} value={str(draft.fields.quantity)} onChange={e=>update('quantity',Number(e.target.value))}/></label>{input('notes','Note Master',true)}{draft.id!==null&&flag('isCollected','Segna raccolto senza consegnare (correzione storico)')}<p className="text-xs text-slate-400">La visibilità dipende dal luogo e dal POI; nessuna consegna prima dell’approvazione.</p></>}
         {draft.kind==='link'&&<>{(['from','to'] as const).map(s=><div key={s}>{locationSelect(s==='from'?'Partenza':'Arrivo',(draft.fields[s] as Row).locationId,v=>update(s,{locationId:v}))}</div>)}{input('linkType','Tipo accesso')}{flag('bidirectional','Bidirezionale')}{flag('requiresMasterApproval','Richiede conferma Master')}{flag('defaultVisible','Visibile inizialmente')}<label className="block text-xs">Stato<select className={masterField} aria-label="Stato accesso" value={str(draft.fields.accessState)} disabled={draft.baseRow?.controller_poi_id!=null} onChange={e=>update('accessState',e.target.value)}><option value="blocked">Bloccato</option><option value="available">Disponibile</option></select></label><label className="block text-xs">Livello minimo ACCESS<select className={masterField} value={String(draft.fields.minAccessLevel??0)} onChange={e=>update('minAccessLevel',Number(e.target.value))}><option value="0">Nessun requisito</option>{[1,2,3].map(n=><option key={n} value={n}>ACCESS LV {n}</option>)}</select></label>{draft.baseRow?.controller_poi_id!=null&&<p className="text-xs text-slate-400">Porta associata: lo stato fisico è controllato dall'entità; il livello ACCESS si applica comunque.</p>}{input('requirementsNote','Requisiti aggiuntivi (richiedono conferma Master)',true)}</>}
         <div className="flex gap-2"><button type="button" className={silphMasterAction} disabled={!str(draft.fields.name).trim()||draft.revision!==snapshot.revision} onClick={submit}>Salva scheda</button><button type="button" className={silphMasterAction} onClick={clear}>Annulla scheda</button></div>
       </fieldset>}
       {room&&<section className="silph-container space-y-2"><h4 className="silph-titolo-container">{label(room)}</h4><p className="text-xs whitespace-pre-wrap">{str(room.description)}</p><div className="flex flex-wrap gap-2">{actions('location',room)}{!readOnly&&<><button type="button" className={silphMasterAction} disabled={busy} onClick={()=>edit('map')}>Aggiungi mappa</button><button type="button" className={silphMasterAction} disabled={busy} onClick={()=>edit('poi')}>Nuovo POI</button><button type="button" className={silphMasterAction} disabled={busy} onClick={()=>edit('link')}>Nuovo accesso</button><button type="button" className={silphMasterAction} disabled={busy} onClick={()=>edit('loot')}>Nuovo oggetto</button></>}</div>
         <h5 className="text-xs font-bold">Mappe</h5>{mapRows.map(r=><div className="flex flex-wrap gap-2" key={id(r)}><button type="button" className={silphMasterAction} aria-pressed={map===id(r)} onClick={()=>{if(mayLeave()){clear();setMap(id(r));}}}>{label(r)}{r.asset_id==null?' · Da verificare':''}</button>{actions('map',r)}</div>)}
         <h5 className="text-xs font-bold">Punti di interesse</h5>{poiRows.map(r=><div className="flex flex-wrap items-center gap-2 text-xs" key={id(r)}><span>{label(r)}</span>{actions('poi',r)}</div>)}
         <h5 className="text-xs font-bold">Oggetti recuperabili</h5>{lootRows.map(r=><div key={id(r)} className="flex flex-wrap items-center gap-2 text-xs"><span>{str(r.item_name)} × {str(r.quantity)} · {bool(r.is_collected)?'Raccolto':'Disponibile'}{r.poi_id!=null?' · '+label(snapshot.poi.find(p=>id(p)===Number(r.poi_id))??{id:r.poi_id}):''}</span>{r.collected_by_trainer_id==null?actions('loot',{...r,name:r.item_name}):<span className="text-slate-400">Consegna registrata · storico protetto</span>}</div>)}
         <h5 className="text-xs font-bold">Accessi</h5>{linkRows.map(r=><div data-location-link-id={id(r)} className="flex flex-wrap items-center gap-2 text-xs" key={id(r)}><span>{label(r)}</span>{actions('link',r)}</div>)}
       </section>}
       {selectedMap&&editorMap&&image&&num(selectedMap.width_px)&&num(selectedMap.height_px)&&(readOnly||draft?<div className="h-[480px]"><LocationMapViewport mapKey={String(map)} imageUrl={image} imageSize={{width:Number(selectedMap.width_px),height:Number(selectedMap.height_px)}} markers={[]} polygons={editorMap.areas.map(a=>({key:String(a.id),points:a.polygon}))}/></div>:<LocationMapEditor map={editorMap} imageUrl={image} imageSize={{width:Number(selectedMap.width_px),height:Number(selectedMap.height_px)}} rooms={descendants.map(r=>({id:id(r),name:label(r)}))} onSave={saveGeometry} onDirtyChange={setGeometryDirty}/>)}
       {selectedMap&&assetId===null&&<p className="text-xs text-amber-200">Mappa storica nascosta: carica un'immagine privata verificata usando Modifica.</p>}
     </div>
   </div>}
 </section>;
}
