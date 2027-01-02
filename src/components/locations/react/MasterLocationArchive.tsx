import {StudioPicker} from '../../../studio/StudioButton';
import {LocationAudio} from '../../audio/RegiaAudio';
import {useEffect,useRef,useState} from 'react';
import {v6Environments,v6TerrainIds} from '../../battle/BattleActions';
import {CampaignSessionError,type BoundCampaignClient} from '../../../services/campaignSession';
import {masterField,NumberStepper} from '../../MasterRecordFields';
import {FolderTree,FolderOpen,MapPin,Map as MapIcon,Diamond,Package,DoorOpen,ChevronRight,ChevronDown,Pencil,Trash2,Plus,RefreshCw,Lock,Eye,Image as ImageIcon,ArrowRight,ArrowLeftRight,Link2,Unlink,Boxes} from 'lucide-react';
import {SilphDialog} from '../../SilphTransferDialog';
import {ProtectedImage} from '../../ProtectedImage';
import {CatalogPicker,EntitySegments,EntityItemPicker,EntityItemImage,entityIcon} from '../../entities/EntityMasterFields';
import {silphMasterAction} from '../../silphTheme';
import {LocationMapEditor} from './LocationMapEditor';
import {MasterContainerContents} from '../../entities/MasterContainerContents';
import {LocationMapViewport} from './LocationMapViewport';
import type {EditorMap,EditorChange,EditorPoint} from '../ts/editor';
import type {Point} from '../ts/contracts';

type Kind='location'|'map'|'area'|'poi'|'link'|'loot';
type Row=Record<string,unknown>;
type EntityModel={id:number;revision:number;category:string;config:Record<string,unknown>&{name:string}};
type EntityRow=EntityModel&{poi_id:number|null;state:Record<string,string>};
type EntityData={ready:boolean;models:EntityModel[];instances:EntityRow[];categories:Record<string,string>};
type EntityChoice={kind:'attach'|'model'|'detach';id:number;revision:number};
type EntityPickerMode='attach'|'model'|null;
type Tab='general'|'maps'|'poi'|'loot'|'links';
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
function CompactLocationChoice({title,value,rows,name,change,disabled,allowEmpty=false}:{title:string;value:unknown;rows:Row[];name:(r:Row)=>string;change:(v:number|null)=>void;disabled:boolean;allowEmpty?:boolean}){
 const [open,setOpen]=useState(()=>value==null&&!allowEmpty);
 const selected=rows.find(r=>id(r)===Number(value));
 const visible=open;
 return <div className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
   <div className="flex items-center gap-2"><MapPin className="size-4 shrink-0 text-cyan-300"/><div className="min-w-0 flex-1"><p className="text-[10px] font-mono text-slate-400">{title}</p><p className="text-xs font-medium break-words text-slate-100">{selected?name(selected):value==null?(allowEmpty?'Nessun genitore':'Nessun luogo selezionato'):'Luogo non disponibile'}</p></div><button type="button" className={silphMasterAction} disabled={disabled} aria-expanded={visible} onClick={()=>setOpen(!visible)}>{visible?'Chiudi':selected?'Cambia':'Seleziona'}</button></div>
   {visible&&<><CatalogPicker label={'Cerca '+title.toLocaleLowerCase('it')} rows={rows} name={name} disabled={disabled} choose={r=>{change(id(r));setOpen(false);}}/>{allowEmpty&&<button type="button" className={silphMasterAction} disabled={disabled} onClick={()=>{change(null);setOpen(false);}}>Nessun genitore</button>}</>}
 </div>;
}
export function MasterLocationArchive({client,readOnly=false,onDirty,fill=false}:{client:BoundCampaignClient;readOnly?:boolean;fill?:boolean;onDirty?:(v:boolean)=>void}){
 const [snapshot,setSnapshot]=useState<Snapshot>(),[loc,setLoc]=useState<number|null>(null),[map,setMap]=useState<number|null>(null),[draft,setDraft]=useState<Draft|null>(null);
 const [file,setFile]=useState<File|null>(null),[asset,setAsset]=useState<number|null>(null),[geometryDirty,setGeometryDirty]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[image,setImage]=useState<string|null>(null),[query,setQuery]=useState('');
 const [tab,setTab]=useState<Tab>('general'),[expanded,setExpanded]=useState<Set<number>>(()=>new Set()),[mapEditorOpen,setMapEditorOpen]=useState(false),[entityData,setEntityData]=useState<EntityData|null>(null);
 const [entityChoice,setEntityChoice]=useState<EntityChoice|null>(null),[entityPicker,setEntityPicker]=useState<EntityPickerMode>(null);
 const [poiSaved,setPoiSaved]=useState(false);
 const [lootPoiPicker,setLootPoiPicker]=useState(false),[containerDirty,setContainerDirty]=useState(false);
 const entityDataRef=useRef<EntityData|null>(null);
 const entities=entityData?.instances??[];
 const alive=useRef(true),working=useRef(false);
 const dirty=!!draft||geometryDirty||busy;
 useEffect(()=>{onDirty?.(dirty);},[dirty,onDirty]);
 useEffect(()=>{if(!dirty)return;const guard=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',guard);return()=>window.removeEventListener('beforeunload',guard);},[dirty]);
 const load=async()=>{const [result,entityData]=await Promise.all([client.scoped<Snapshot>(endpoint),client.scoped<EntityData>('/api/admin/entities').catch(()=>null)]);if(alive.current){setSnapshot(result);setEntityData(entityData);entityDataRef.current=entityData;}return result;};
 const run=async(fn:()=>Promise<void>)=>{if(working.current)return;working.current=true;setBusy(true);setError('');try{await fn();}catch(e){if(alive.current)setError(String(e));}finally{working.current=false;if(alive.current)setBusy(false);}};
 useEffect(()=>{alive.current=true;void run(async()=>{await load();});return()=>{alive.current=false;};},[client]);
 const selectedMap=snapshot?.map.find(r=>id(r)===map);
 const assetId=num(selectedMap?.asset_id);
 useEffect(()=>{let active=true;let url:string|null=null;setImage(null);
   if(assetId!=null)void client.media('/api/media/asset/'+assetId).then(v=>{if(!active){client.releaseMedia(v);return;}url=v;setImage(v);}).catch(()=>{if(active)setError('Immagine privata non disponibile.');});
   return()=>{active=false;if(url)client.releaseMedia(url);};
 },[client,assetId,map]);
 const mayLeave=()=>!working.current&&(!draft&&!geometryDirty||window.confirm('Scartare la bozza non salvata?'));
 const clear=()=>{setDraft(null);setFile(null);setAsset(null);setGeometryDirty(false);setEntityChoice(null);setEntityPicker(null);setPoiSaved(false);setLootPoiPicker(false);setContainerDirty(false);};
 const select=(value:number|null)=>{if(!mayLeave())return;clear();setLoc(value);setMap(null);setMapEditorOpen(false);setTab('general');};
 const edit=(kind:Draft['kind'],row?:Row,root=false)=>{if(readOnly||!snapshot||!mayLeave())return;clear();setError('');const f=fields(kind,row,loc);if(kind==='map')f.useAsCover=!!row&&places.some(l=>id(l)===num(row.location_id)&&num(l.cover_asset_id)===num(row.asset_id));if(kind==='location'&&root)f.parentId=null;if(kind==='location'&&row)f.parentId=num(row.parent_id);setDraft({kind,id:row?id(row):null,fields:f,revision:snapshot.revision,baseRow:row?{...row}:undefined});};
 const update=(key:string,value:unknown)=>{setPoiSaved(false);setDraft(d=>d?{...d,fields:{...d.fields,[key]:value}}:d);};
 const mutate=async(kind:Kind,target:number|null,operation:'create'|'patch'|'delete',rev:number,values?:Record<string,unknown>,onCommitted?:(result:{ok:true;id:number;revision:number})=>void)=>{
   const result=await client.scoped<{ok:true;id:number;revision:number}>(endpoint,'POST',{kind,id:target,operation,expectedRevision:rev,...(values?{fields:values}:{})});
   onCommitted?.(result);
   await load();return result;
 };
 const submit=()=>void run(async()=>{
   if(!draft||readOnly||!snapshot)return;
   if(draft.revision!==snapshot.revision)throw new Error('Bozza obsoleta. Scarta e ricarica.');
   const payload={...draft.fields};
   const choice=draft.kind==='poi'?entityChoice:null;
   // Validate against the same authoritative entity archive before writing the POI.
   const checkChoice=(target:number|null,archive:EntityData|null)=>{
     if(!choice)return;
     if(!archive?.ready)throw new Error('Archivio Entità non disponibile. Ricarica prima di collegare.');
     const linked=target===null?undefined:archive.instances.find(e=>e.poi_id!==null&&Number(e.poi_id)===target);
     if(choice.kind==='detach'){
       if(!linked||Number(linked.id)!==choice.id||Number(linked.revision)!==choice.revision)throw new Error('Associazione modificata nel frattempo. Riseleziona l’entità.');
     }else{
       if(linked)throw new Error('Il POI è già associato a un’entità.');
       const selected=choice.kind==='model'?archive.models.find(m=>Number(m.id)===choice.id):archive.instances.find(e=>Number(e.id)===choice.id&&e.poi_id==null);
       if(!selected||Number(selected.revision)!==choice.revision)throw new Error('Entità o modello non più disponibile nella versione selezionata. Riseleziona.');
     }
   };
   checkChoice(draft.id,entityDataRef.current);
   // Upload is explicit and never silently repeated after a failed save.
   if(draft.kind==='map'){
     let uploaded=asset;
     if(file&&!uploaded){const result=await client.upload('/api/admin/upload',file,'location_image');uploaded=Number(result.id);if(!alive.current)return;setAsset(uploaded);}
     payload.assetId=uploaded??payload.assetId;
     if(!payload.assetId)throw new Error('Carica una planimetria privata.');
   }
   if(draft.kind==='poi'&&draft.id!==null){const old=snapshot.poi.find(r=>id(r)===draft.id);if(old&&num(old.location_id)!==payload.locationId){payload.mapId=null;payload.x=null;payload.y=null;}}
   if(draft.kind==='link'&&draft.id!==null){const old=snapshot.link.find(r=>id(r)===draft.id);for(const side of ['from','to']){const end=payload[side] as Record<string,unknown>;if(old&&num(old[side+'_location_id'])!==end.locationId)payload[side]={...end,mapId:null,x:null,y:null};}}
   const rememberPoi=choice?(saved:{ok:true;id:number;revision:number})=>{if(alive.current){setPoiSaved(true);setDraft(d=>d?{...d,id:Number(saved.id),revision:Number(saved.revision)}:d);}}:undefined;
   let result:{ok:true;id:number;revision:number};
   try{
     if(draft.kind==='poi'&&poiSaved&&draft.id!==null)result={ok:true,id:draft.id,revision:snapshot.revision};
     else result=await mutate(draft.kind,draft.id,draft.id===null?'create':'patch',draft.revision,payload,rememberPoi);
   }catch(e){
     if(!(e instanceof CampaignSessionError)||e.code!=='STALE_EDITOR')throw e;
     // Live movement and visibility also increment the shared revision.
     // Retry a rejected patch only if the entire target row is unchanged.
     // A real concurrent edit or deletion must never be overwritten.
     const fresh=await load();
     if(!alive.current)return;
     const current=draft.id===null?undefined:fresh[draft.kind].find(r=>id(r)===draft.id);
     const equal=(left:Row,right:Row)=>Object.keys(left).length===Object.keys(right).length&&Object.keys(left).every(k=>Object.prototype.hasOwnProperty.call(right,k)&&JSON.stringify(left[k])===JSON.stringify(right[k]));
     const coverChanged=draft.kind==='map'&&[draft.baseRow?.location_id,payload.locationId].some(locationId=>num(snapshot.location.find(l=>id(l)===Number(locationId))?.cover_asset_id)!==num(fresh.location.find(l=>id(l)===Number(locationId))?.cover_asset_id));
     if(coverChanged||!current||!draft.baseRow||!equal(draft.baseRow,current)){
       throw new Error('Archivio aggiornato nel frattempo. La scheda è stata conservata: verifica le modifiche, poi annulla e riapri la scheda prima di salvare.');
     }
     setDraft(d=>d?{...d,revision:fresh.revision}:d);
     try{result=await mutate(draft.kind,draft.id,'patch',fresh.revision,payload,rememberPoi);}
     catch(retry){
       if(retry instanceof CampaignSessionError&&retry.code==='STALE_EDITOR')throw new Error('La scena è cambiata ancora. La bozza è conservata: premi nuovamente Salva scheda.');
       throw retry;
     }
   }
   if(!alive.current)return;
   if(draft.kind==='poi'&&choice){
     // The POI and the entity use separate existing transactions. Once the first
     // succeeds, keep its real ID: a retry must never create a second POI.
     const savedId=Number(result.id);
     setPoiSaved(true);
     setDraft(d=>d?{...d,id:savedId,revision:Number(result.revision)}:d);
     try{
       checkChoice(savedId,entityDataRef.current);
       const selected=entityDataRef.current!;
       if(choice.kind==='model'){
         const model=selected.models.find(m=>Number(m.id)===choice.id)!;
         await client.scoped('/api/admin/entities','POST',{action:'instance_create',modelId:choice.id,poiId:savedId,config:{...model.config,name:str(payload.name).trim()}});
       }else{
         await client.scoped('/api/admin/entities','POST',{action:'instance_update',id:choice.id,expectedRevision:choice.revision,poiId:choice.kind==='detach'?null:savedId});
       }
       clear();
       await load();
       return;
     }catch(e){
       try{
         const fresh=await load();
         const row=fresh.poi.find(r=>id(r)===savedId);
         if(alive.current&&row){setDraft(d=>d?{...d,id:savedId,revision:fresh.revision,baseRow:{...row}}:d);setEntityChoice(null);setEntityPicker(null);}
       }catch{/* keep saved POI id; no automatic retry */}
       throw new Error('POI salvato. Verifica l’associazione nell’archivio prima di riprovare: '+String(e));
     }
   }
   if(draft.kind==='location'){setLoc(result.id);setTab('general');}if(draft.kind==='map')setMap(result.id);clear();
 });
 const remove=(kind:Kind,row:Row)=>{if(!snapshot||readOnly||!mayLeave()||!window.confirm('Eliminare '+names[kind]+' '+label(row)+'? Le risorse referenziate sono protette.'))return;void run(async()=>{await mutate(kind,id(row),'delete',snapshot.revision);clear();if(kind==='location'&&loc===id(row)){setLoc(null);setMap(null);}if(kind==='map'&&map===id(row))setMap(null);});};
 const ancestry=(child:number,root:number)=>{const seen=new Set<number>();let current:number|null=child;while(current!=null&&!seen.has(current)){if(current===root)return true;seen.add(current);current=num(snapshot?.location.find(r=>id(r)===current)?.parent_id);}return false;};
 const places=snapshot?.location??[];
 useEffect(()=>{if(loc===null)return;const ancestors:number[]=[],seen=new Set<number>();let current=num(snapshot?.location.find(r=>id(r)===loc)?.parent_id);while(current!==null&&!seen.has(current)){seen.add(current);ancestors.push(current);current=num(snapshot?.location.find(r=>id(r)===current)?.parent_id);}setExpanded(old=>ancestors.every(key=>old.has(key))?old:new Set([...old,...ancestors]));},[loc,snapshot?.location]);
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
   }catch(e){
     // Lo stato scena può essere cambiato: ricarica per non bloccare i tentativi successivi su una revisione obsoleta.
     await load().catch(()=>{});throw e;
   }finally{working.current=false;if(alive.current)setBusy(false);}
 };
 const input=(key:string,title:string,multi=false)=><label className="block text-xs">{title}{multi?<textarea className={masterField} value={str(draft?.fields[key])} onChange={e=>update(key,e.target.value)}/>:<input className={masterField} value={str(draft?.fields[key])} onChange={e=>update(key,e.target.value)}/>}</label>;
 const flag=(key:string,title:string)=><EntitySegments label={title} value={bool(draft?.fields[key])?'yes':'no'} options={[["yes","Sì"],["no","No"]]} disabled={busy||readOnly} onChange={v=>update(key,v==='yes')}/>;
 const locationSelect=(title:string,value:unknown,change:(v:number|null)=>void,allowEmpty=false)=><CompactLocationChoice key={title} title={title} value={value} rows={places} name={r=>pathFor(id(r)).map(label).join(' / ')} disabled={busy||readOnly} allowEmpty={allowEmpty} change={change}/>;
 const linkedEntity=draft?.kind==='poi'&&draft.id!==null?entities.find(e=>e.poi_id!==null&&Number(e.poi_id)===draft.id):undefined;
 const selectedEntity=entityChoice?.kind==='model'?entityData?.models.find(m=>Number(m.id)===entityChoice.id):entityChoice?entities.find(e=>Number(e.id)===entityChoice.id):undefined;
 const categoryName=(e:EntityModel)=>entityData?.categories[e.category]??e.category;
 const selectAssociation=(e:EntityModel,kind:EntityChoice['kind'])=>{setEntityChoice({kind,id:Number(e.id),revision:Number(e.revision)});setEntityPicker(null);};
 const entitySection=()=> <section className="rounded-lg border border-cyan-500/25 bg-slate-950/60 p-3 space-y-2">
   <div className="flex items-center gap-2"><Boxes className="size-4 text-cyan-300"/><h5 className="font-mono text-xs font-bold uppercase text-cyan-200">Entità associata</h5></div>
   {!entityData?.ready?<p className="text-xs text-amber-300">Archivio Entità non disponibile. Puoi salvare il POI senza associazione.</p>:<>
   {linkedEntity?<div className="flex flex-wrap items-center gap-2 rounded-md border border-emerald-500/30 bg-slate-900 p-2">{(()=>{const Icon=entityIcon(linkedEntity.category);return <Icon className="size-5 shrink-0 text-cyan-300"/>;})()}<div className="min-w-0 flex-1"><strong className="block text-sm">{linkedEntity.config.name}</strong><p className="text-xs text-slate-400">{categoryName(linkedEntity)} · {entityChoice?.kind==='detach'?'Da scollegare al salvataggio':'Collegata'}</p></div><button type="button" className={silphMasterAction} disabled={busy||readOnly} onClick={()=>{if(entityChoice?.kind==='detach')setEntityChoice(null);else if(window.confirm('Scollegare l’istanza? L’entità e la sua configurazione resteranno nell’archivio.'))selectAssociation(linkedEntity,'detach');}}>{entityChoice?.kind==='detach'?'Annulla':<><Unlink className="size-3.5"/> Scollega</>}</button></div>:<>
   {selectedEntity&&entityChoice?.kind!=='detach'?<div className="flex items-center gap-2 rounded-md border border-cyan-500/40 bg-cyan-950/20 p-2">{(()=>{const Icon=entityIcon(selectedEntity.category);return <Icon className="size-5 shrink-0 text-cyan-300"/>;})()}<div className="min-w-0 flex-1"><strong className="block text-sm">{selectedEntity.config.name}</strong><p className="text-xs text-slate-400">{categoryName(selectedEntity)} · {entityChoice?.kind==='model'?'Nuova istanza da modello':'Istanza da collegare'}</p>{entityChoice?.kind==='model'&&<p className="text-[11px] text-cyan-200">Nome nuova istanza: {str(draft?.fields.name)||'Nome del POI'}</p>}</div><button type="button" className={silphMasterAction} disabled={busy||readOnly} onClick={()=>{setEntityChoice(null);setEntityPicker(null);}}>Annulla scelta</button></div>:<><p className="text-xs text-slate-400">Nessuna entità. Il POI può anche restare descrittivo.</p><div className="flex flex-wrap gap-2"><button type="button" className={'silph-tasto-menu '+(entityPicker==='attach'?'silph-tasto-menu-attivo':'')} disabled={busy||readOnly} aria-expanded={entityPicker==='attach'} onClick={()=>setEntityPicker(v=>v==='attach'?null:'attach')}><Link2 className="inline size-3.5 mr-1"/>Collega istanza</button><button type="button" className={'silph-tasto-menu '+(entityPicker==='model'?'silph-tasto-menu-attivo':'')} disabled={busy||readOnly} aria-expanded={entityPicker==='model'} onClick={()=>setEntityPicker(v=>v==='model'?null:'model')}><Plus className="inline size-3.5 mr-1"/>Crea da modello</button></div></>}
   {entityPicker==='attach'&&<CatalogPicker label="Cerca istanza non collocata" rows={entities.filter(e=>e.poi_id==null)} name={e=>e.config.name+' · '+categoryName(e)} disabled={busy||readOnly} choose={e=>selectAssociation(e,'attach')}/>}
   {entityPicker==='model'&&<CatalogPicker label="Cerca modello di entità" rows={entityData.models} name={e=>e.config.name+' · '+categoryName(e)} disabled={busy||readOnly} choose={e=>selectAssociation(e,'model')}/>}
   </>}
   </>}
 </section>;
 const actions=(kind:Draft['kind'],r:Row)=><div className="flex shrink-0 gap-1">{!readOnly&&<><button type="button" title="Modifica" aria-label={'Modifica '+names[kind]+' '+label(r)} className={silphMasterAction} disabled={busy} onClick={()=>edit(kind,r)}><Pencil className="size-3.5"/></button><button type="button" title="Elimina" aria-label={'Elimina '+names[kind]+' '+label(r)} className={silphMasterAction} disabled={busy} onClick={()=>remove(kind,r)}><Trash2 className="size-3.5"/></button></>}</div>;
 const pathFor=(value:number):Row[]=>{const result:Row[]=[],seen=new Set<number>();let current:number|null=value;while(current!==null&&!seen.has(current)){seen.add(current);const row=places.find(r=>id(r)===current);if(!row)break;result.unshift(row);current=num(row.parent_id);}return result;};
 const visibility=(r:Row)=><span className="font-mono text-[10px] text-slate-400">{bool(r.default_visible)?'Visibile inizialmente':'Nascosto inizialmente'}</span>;
 const add=(kind:Draft['kind'],title:string)=><button type="button" className={silphMasterAction} disabled={busy||readOnly} onClick={()=>edit(kind)}><Plus className="size-3.5"/>{title}</button>;
 const switchTab=(next:Tab)=>{if(next===tab||mayLeave()){if(next!==tab)clear();setTab(next);}};
 const stateNames:Record<string,string>={intact:'Integra',damaged:'Danneggiata',destroyed:'Distrutta',on:'Accesa / attivo',off:'Spenta / disattivato',locked:'Bloccata',free:'Libera',open:'Aperta',closed:'Chiusa'};
 const openMap=(row:Row)=>{if(mayLeave()){clear();setError('');setMap(id(row));setMapEditorOpen(true);}};
 return <section className={"flex min-w-0 flex-col gap-3 overflow-hidden "+(fill?"h-full min-h-0 flex-1":"h-[75dvh] min-h-[24rem]")} aria-label="Luoghi Master">
   <header className="flex shrink-0 flex-wrap items-center justify-between gap-2"><h3 className="silph-titolo-container flex items-center gap-2"><FolderTree className="size-4"/>Luoghi</h3><div className="flex gap-2"><button type="button" title="Aggiorna luoghi" aria-label="Aggiorna luoghi" className={silphMasterAction} disabled={busy} onClick={()=>{if(mayLeave()){clear();void run(async()=>{await load();});}}}><RefreshCw className="size-4"/></button>{!readOnly&&snapshot&&<button type="button" className={silphMasterAction} disabled={busy} onClick={()=>edit('location',undefined,true)}><Plus className="size-3.5"/>Nuovo luogo</button>}</div></header>
   {error&&!draft&&!mapEditorOpen&&<p role="alert" className="shrink-0 text-xs text-amber-200">{error}</p>}
   {!snapshot&&<p className="text-xs">{busy?'Caricamento…':'Archivio non ancora disponibile: verifica la fondazione R03.'}</p>}
   {snapshot&&<div className="grid min-h-0 flex-1 gap-3 overflow-hidden grid-rows-[minmax(7rem,0.35fr)_minmax(0,1fr)] lg:grid-rows-1 lg:grid-cols-[18rem_minmax(0,1fr)]">
     <aside className="silph-container flex min-h-0 min-w-0 flex-col gap-2 space-y-0 overflow-hidden"><label className="block shrink-0 text-xs">Cerca luogo<input type="search" className={masterField} value={query} onChange={e=>setQuery(e.target.value)}/></label>
       <nav aria-label="Gerarchia luoghi" className="min-h-0 flex-1 space-y-0.5 overflow-y-auto overscroll-contain">{(()=>{
         const seen=new Set<number>(),search=query.trim().toLocaleLowerCase('it');
         const branch=(parent:number|null,ancestors:Set<number>):React.ReactNode[]=>places.filter(p=>num(p.parent_id)===parent&&!ancestors.has(id(p))).map(p=>{const key=id(p);seen.add(key);const children=branch(key,new Set([...ancestors,key])),hasChildren=children.some(Boolean),matches=label(p).toLocaleLowerCase('it').includes(search);if(search&&!matches&&!hasChildren)return null;const open=!!search||expanded.has(key),selected=loc===key;return <div key={key} className="min-w-0"><div className={'flex min-w-0 items-center gap-1 rounded-md border px-1 py-1 text-xs '+(selected?'border-cyan-500/40 bg-cyan-950 text-cyan-200':'border-transparent text-slate-300 hover:bg-slate-800/60')}>
         {hasChildren?<button type="button" className="shrink-0 rounded p-1 hover:bg-slate-700" aria-label={(open?'Comprimi ':'Espandi ')+label(p)} aria-expanded={open} onClick={()=>setExpanded(old=>{const next=new Set(old);if(next.has(key))next.delete(key);else next.add(key);return next;})}>{open?<ChevronDown className="size-3.5"/>:<ChevronRight className="size-3.5"/>}</button>:<span className="w-6 shrink-0"/>}
         <button type="button" className="flex min-w-0 flex-1 items-start gap-1.5 py-1 text-left" aria-current={selected?'location':undefined} onClick={()=>select(key)}>{hasChildren?<FolderOpen className="size-4 shrink-0 text-cyan-300"/>:<MapPin className="size-4 shrink-0 text-cyan-300"/>}<span className="min-w-0 break-words">{label(p)}<span className="block text-[9px] text-slate-400">{!bool(p.is_published)?'Bozza':bool(p.is_secret)?'Segreto':'Pubblicato'}</span></span></button></div>{hasChildren&&open&&<div className="ml-3 border-l border-slate-700/70 pl-2">{children}</div>}</div>;});const tree=branch(null,new Set());return <>{tree}{places.filter(p=>!seen.has(id(p))&&label(p).toLocaleLowerCase('it').includes(search)).map(p=><button type="button" key={id(p)} className={'silph-tasto-menu w-full text-left '+(loc===id(p)?'silph-tasto-menu-attivo':'')} onClick={()=>select(id(p))}>{label(p)} · Gerarchia da verificare</button>)}</>;
       })()}</nav>
     </aside>
     <div className="flex min-h-0 min-w-0 flex-col gap-3 overflow-hidden">
       {room?<><header className="silph-container shrink-0 space-y-2"><div className="flex items-start gap-2"><MapPin className="mt-1 size-6 shrink-0 text-cyan-300"/><div className="min-w-0 flex-1"><h4 className="font-display text-lg font-bold text-slate-100">{label(room)}</h4><nav aria-label="Percorso del luogo" className="flex flex-wrap gap-1 font-mono text-[10px] text-slate-400">{pathFor(id(room)).map((r,i)=><span key={id(r)}>{i>0&&<ChevronRight className="mr-1 inline size-3"/>}<button type="button" className="hover:text-cyan-200" onClick={()=>select(id(r))}>{label(r)}</button></span>)}</nav></div>{actions('location',room)}</div><div className="flex flex-wrap gap-2 text-[10px] font-mono"><span className={bool(room.is_published)?'text-emerald-300':'text-amber-300'}>{bool(room.is_published)?'Pubblicato':'Bozza'}</span>{bool(room.is_secret)&&<span className="text-amber-300"><Lock className="mr-1 inline size-3"/>Segreto</span>}{([[MapIcon,mapRows.length,'Mappe'],[Diamond,poiRows.length,'POI'],[Package,lootRows.length,'Oggetti'],[DoorOpen,linkRows.length,'Accessi']] as const).map(([Icon,count,text])=><span key={text} className="rounded border border-cyan-500/20 bg-slate-950 px-2 py-1 text-cyan-200"><Icon className="mr-1 inline size-3"/>{count} {text}</span>)}</div></header>
       <nav aria-label="Schede del luogo" className="flex shrink-0 flex-wrap gap-1">{([['general','Generale'],['maps','Mappe'],['poi','Punti di interesse'],['loot','Oggetti recuperabili'],['links','Accessi']] as const).map(([key,title])=><button type="button" key={key} aria-pressed={tab===key} className={'silph-tasto-menu '+(tab===key?'silph-tasto-menu-attivo':'')} onClick={()=>switchTab(key)}>{title}</button>)}</nav>
       <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain pr-1">
       {tab==='general'&&<section className="silph-container space-y-3 text-xs"><div className="grid gap-3 sm:grid-cols-2"><div><span className="font-mono text-slate-400">Nome interno</span><p>{label(room)}</p></div><div><span className="font-mono text-slate-400">Nome pubblico</span><p>{str(room.public_name)||'Non impostato'}</p></div><div><span className="font-mono text-slate-400">Categoria</span><p>{str(room.category)||'Non impostata'}</p></div></div><div><h5 className="mb-1 flex gap-1 font-mono text-cyan-300"><Eye className="size-3.5"/>Descrizione</h5><p className="whitespace-pre-wrap text-slate-300">{str(room.description)||'Nessuna descrizione.'}</p></div><div className="rounded-xl border border-amber-500/30 bg-slate-950 p-3"><h5 className="mb-1 flex gap-1 font-mono text-amber-300"><Lock className="size-3.5"/>Note Master</h5><p className="whitespace-pre-wrap text-slate-300">{str(room.master_notes)||'Nessuna nota.'}</p></div>{add('location','Aggiungi sottoluogo')}{places.filter(r=>num(r.parent_id)===loc).map(r=><button type="button" key={id(r)} className="silph-tasto-menu flex w-full items-center gap-2 text-left" onClick={()=>{setExpanded(old=>new Set([...old,loc!]));select(id(r));}}><FolderOpen className="size-4"/>{label(r)}<ChevronRight className="ml-auto size-4"/></button>)}</section>}
       {tab==='general'&&loc&&<LocationAudio key={loc} id={loc}/>}
       {tab==='maps'&&<><div className="flex flex-wrap gap-2">{add('map','Aggiungi planimetria')}{loc&&!readOnly&&<StudioPicker key={loc} client={client} location={loc}/>}</div><div className="grid gap-3 sm:grid-cols-2">{mapRows.map(r=><article key={id(r)} className="silph-container min-w-0 space-y-2"><div className="flex items-center justify-between gap-2"><h5 className="flex items-center gap-1 text-sm font-bold"><MapIcon className="size-4 text-cyan-300"/>{label(r)}{num(room?.cover_asset_id)===num(r.asset_id)&&<span className="inline-flex items-center gap-1 rounded border border-emerald-500/40 px-1 text-[10px] text-emerald-300"><ImageIcon className="size-3"/>Copertina</span>}</h5>{actions('map',r)}</div>{num(r.asset_id)!==null?<ProtectedImage src={'/api/media/asset/'+r.asset_id} alt={label(r)} className="h-36 w-full rounded-lg border border-slate-700 bg-slate-950 object-contain"/>:<p className="flex h-36 items-center justify-center rounded-lg border border-dashed border-slate-700 text-xs text-amber-300">Planimetria da verificare</p>}<p className="text-xs text-slate-400">Copertura: {({hidden:'Nascosta',partial:'Parziale',full:'Completa'} as Record<string,string>)[str(r.initial_visibility)]??str(r.initial_visibility)} · {visibility(r)}</p><button type="button" className={silphMasterAction} disabled={busy} onClick={()=>openMap(r)}>Apri editor</button></article>)}</div>{!mapRows.length&&<p className="text-xs text-slate-400">Nessuna planimetria.</p>}</>}
       {tab==='poi'&&<><div>{add('poi','Nuovo punto di interesse')}</div><div className="grid gap-3 sm:grid-cols-2">{poiRows.map(r=>{const entity=entities.find(e=>Number(e.poi_id)===id(r)),Icon=entityIcon(entity?.category??str(r.poi_type));return <article key={id(r)} className="silph-container space-y-2"><div className="flex items-start gap-2"><Icon className="size-5 shrink-0 text-cyan-300"/><div className="min-w-0 flex-1"><h5 className="font-bold text-sm">{label(r)}</h5><p className="text-[10px] font-mono text-slate-400">{str(r.poi_type)||'Punto di interesse'} · {label(places.find(p=>id(p)===num(r.location_id))??{id:r.location_id})}</p></div>{actions('poi',r)}</div>{str(r.description)&&<p className="text-xs text-slate-300">{str(r.description)}</p>}{visibility(r)}{entity&&<div className="rounded-lg border border-cyan-500/30 bg-slate-950 p-2 text-xs"><strong className="text-cyan-200">Entità · {entity.config.name}</strong><p className="mt-1 text-slate-400">{Object.values(entity.state).map(v=>stateNames[v]??v).join(' · ')}</p></div>}</article>;})}</div>{!poiRows.length&&<p className="text-xs text-slate-400">Nessun punto di interesse.</p>}</>}
       {tab==='loot'&&<><div>{add('loot','Nuovo oggetto')}</div>{lootRows.map(r=>{const item=snapshot.items?.find(i=>id(i)===num(r.item_id));return <article key={id(r)} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-700 bg-slate-950/70 p-3"><EntityItemImage item={{name:str(item?.name)||str(r.item_name),imageUrl:str(item?.image_url)||undefined}}/><div className="min-w-0 flex-1"><h5 className="text-sm font-bold">{str(r.item_name)}</h5><p className="text-xs font-mono text-cyan-200">Quantità: {str(r.quantity)} · <span className={bool(r.is_collected)?'text-slate-400':'text-emerald-300'}>{bool(r.is_collected)?'Raccolto':'Disponibile'}</span></p><p className="text-[10px] text-slate-400">{label(places.find(p=>id(p)===num(r.location_id))??{id:r.location_id})}{r.poi_id!=null?' · '+label(snapshot.poi.find(p=>id(p)===Number(r.poi_id))??{id:r.poi_id}):''}</p></div>{r.collected_by_trainer_id==null?actions('loot',{...r,name:r.item_name}):<span className="text-[10px] text-slate-400">Consegna registrata · storico protetto</span>}</article>;})}{!lootRows.length&&<p className="text-xs text-slate-400">Nessun oggetto recuperabile.</p>}</>}
       {tab==='links'&&<><div>{add('link','Nuovo accesso')}</div>{linkRows.map(r=><article key={id(r)} data-location-link-id={id(r)} className="silph-container space-y-2"><div className="flex items-start gap-2"><DoorOpen className="size-5 shrink-0 text-cyan-300"/><h5 className="flex-1 text-sm font-bold">{label(r)}</h5>{actions('link',r)}</div><div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 p-2 text-xs"><span>{label(places.find(p=>id(p)===num(r.from_location_id))??{id:r.from_location_id})}</span>{bool(r.is_bidirectional)?<ArrowLeftRight className="size-4 text-cyan-300"/>:<ArrowRight className="size-4 text-cyan-300"/>}<span>{label(places.find(p=>id(p)===num(r.to_location_id))??{id:r.to_location_id})}</span></div><div className="flex flex-wrap gap-2 text-[10px] font-mono"><span className={r.access_state==='available'?'text-emerald-300':'text-amber-300'}>{r.access_state==='available'?'Disponibile':'Bloccato'}</span>{visibility(r)}{Number(r.min_access_level)>0&&<span className="text-cyan-200">ACCESS LV {str(r.min_access_level)}</span>}{bool(r.requires_master_approval)&&<span className="text-amber-300">Conferma Master</span>}{r.controller_poi_id!=null&&<span className="text-slate-400">Porta associata · {label(snapshot.poi.find(p=>id(p)===num(r.controller_poi_id))??{id:r.controller_poi_id})}</span>}</div>{str(r.requirements_note)&&<p className="text-xs text-slate-300">{str(r.requirements_note)}</p>}</article>)}{!linkRows.length&&<p className="text-xs text-slate-400">Nessun accesso.</p>}</>}
       </div></>:<div className="silph-container text-sm text-slate-400">Seleziona un luogo dall’albero.</div>}
     </div>
   </div>}
       {draft&&<SilphDialog icon={draft.kind==='location'?MapPin:draft.kind==='map'?MapIcon:draft.kind==='poi'?Diamond:draft.kind==='loot'?Package:DoorOpen} title={(draft.id===null?'Crea ':'Modifica ')+names[draft.kind]} wide onClose={()=>{if(mayLeave())clear();}} confirmation={{confirmLabel:draft.kind==='poi'&&entityChoice?(entityChoice.kind==='model'?'Salva e crea istanza':entityChoice.kind==='detach'?'Salva e scollega':'Salva e collega'):'Salva scheda',busyLabel:'Salvataggio…',busy,canConfirm:!readOnly&&!containerDirty&&!!str(draft.fields.name).trim()&&draft.revision===snapshot?.revision,onConfirm:submit}}>{error&&<p role="alert" className="text-xs text-amber-300">{error}</p>}<fieldset disabled={busy||readOnly} className="silph-container space-y-2">
         {input('name','Nome')}
         {draft.kind==='location'&&<>{locationSelect('Luogo genitore',draft.fields.parentId,v=>update('parentId',v),true)}{input('publicName','Nome pubblico')}{input('category','Categoria')}<details className="space-y-1 text-xs"><summary>Ambienti naturali per le lotte</summary><p>Proposta al Master quando prepara una lotta qui. Non attiva meteo, terreno o bonus.</p>{Object.entries(v6Environments).filter(([id])=>!v6TerrainIds.includes(id)).map(([id,label])=><label key={id} className="flex gap-2"><input type="checkbox" checked={((draft.fields.battleEnvironments??[]) as string[]).includes(id)} onChange={e=>{const current=(draft.fields.battleEnvironments??[]) as string[];const next=e.target.checked?[...current,id]:current.filter(v=>v!==id);update('battleEnvironments',next.length?next:null);}}/>{label}</label>)}</details>{input('description','Descrizione',true)}{input('masterNotes','Note Master',true)}{flag('isPublished','Pubblicato')}{flag('isSecret','Segreto')}</>}
         {draft.kind==='map'&&<>{draft.id!==null&&<p className="text-xs text-amber-300">Sostituire l’immagine mantiene poligoni, punti e coordinate: verifica che la nuova planimetria corrisponda.</p>}{locationSelect('Luogo della mappa',draft.fields.locationId,v=>update('locationId',v))}<label className="block text-xs">File planimetria<input className="block max-w-full" type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{setFile(e.target.files?.[0]??null);setAsset(null);}}/></label>{asset!=null&&<p className="text-xs">Asset già caricato: #{asset}</p>}{flag('useAsCover','Usa come copertina del luogo')}<p className="text-xs text-slate-400">Utilizza questa immagine nelle schede del luogo e nella selezione delle attività di Foraging. L’immagine completa sarà visibile ai giocatori autorizzati a vedere il luogo; planimetria, POI e aree nascoste restano protetti.</p>{flag('defaultVisible','Visibile inizialmente')}<EntitySegments label="Copertura iniziale" value={str(draft.fields.initialVisibility)} options={[["hidden","Nascosta"],["partial","Parziale"],["full","Completa"]]} disabled={busy||readOnly} onChange={v=>update('initialVisibility',v)}/></>}
         {draft.kind==='poi'&&<>{locationSelect('Luogo',draft.fields.locationId,v=>update('locationId',v))}{entitySection()}{linkedEntity?.category==='container'&&entityChoice===null&&draft.id!==null&&Number(draft.fields.locationId)===Number(draft.baseRow?.location_id)&&<MasterContainerContents key={draft.id} client={client} entityId={Number(linkedEntity.id)} poiId={draft.id} locationId={Number(draft.fields.locationId)} readOnly={readOnly||busy} onDirty={setContainerDirty} onChanged={async rev=>{const fresh=await load();if(fresh.revision===rev)setDraft(d=>d?{...d,revision:rev}:d);}}/>}{input('poiType','Tipo POI')}{input('description','Descrizione',true)}{input('masterNotes','Note Master',true)}{flag('defaultVisible','Visibile inizialmente')}</>}
         {draft.kind==='loot'&&<>{locationSelect('Luogo fisico oggetto',draft.fields.locationId,v=>{setDraft(d=>d?{...d,fields:{...d.fields,locationId:v,poiId:null}}:d);})}<div className="rounded-lg border border-slate-800 p-2 space-y-2"><div className="flex items-center gap-2"><Package className="size-4 text-cyan-300"/><div className="flex-1 min-w-0"><p className="text-[10px] font-mono text-slate-400">Collocazione oggetto</p><p className="text-xs">{draft.fields.poiId==null?'Nel luogo · direttamente recuperabile':(entities.some(e=>e.category==='container'&&Number(e.poi_id)===Number(draft.fields.poiId))?'Dentro il contenitore · ':'POI · ')+label(snapshot!.poi.find(r=>id(r)===Number(draft.fields.poiId))??{id:draft.fields.poiId})}</p></div><button type="button" className={silphMasterAction} onClick={()=>setLootPoiPicker(v=>!v)}>{lootPoiPicker?'Chiudi':'Cambia'}</button></div>{lootPoiPicker&&<><CatalogPicker label="Cerca contenitore o POI" rows={snapshot!.poi.filter(p=>num(p.location_id)===draft.fields.locationId)} name={p=>(entities.some(e=>e.category==='container'&&Number(e.poi_id)===id(p))?'Contenitore · ':'POI · ')+label(p)} disabled={busy||readOnly} choose={r=>{update('poiId',id(r));setLootPoiPicker(false);}}/><button type="button" className={silphMasterAction} onClick={()=>{update('poiId',null);setLootPoiPicker(false);}}>Nel luogo (nessun POI)</button></>}</div><EntityItemPicker label="Strumento enciclopedia" items={(snapshot!.items??[]).map(r=>({dbId:id(r),name:label(r),category:str(r.category)||'Strumenti',imageUrl:str(r.image_url)||null}))} disabled={busy||readOnly} value={num(draft.fields.itemId)} onChange={itemId=>{const selected=snapshot!.items?.find(i=>id(i)===itemId);setDraft(d=>d?{...d,fields:{...d.fields,itemId,...(selected?{name:label(selected)}:{})}}:d);}}/><NumberStepper label="Quantità" value={Number(draft.fields.quantity)} min={1} max={2147483647} disabled={busy||readOnly} onChange={n=>update('quantity',Math.round(n??1))}/>{input('notes','Note Master',true)}{draft.id!==null&&flag('isCollected','Segna raccolto senza consegnare (correzione storico)')}<p className="text-xs text-slate-400">La visibilità dipende dal luogo e dal POI; nessuna consegna prima dell’approvazione.</p></>}
         {draft.kind==='link'&&<>{(['from','to'] as const).map(s=><div key={s}>{locationSelect(s==='from'?'Partenza':'Arrivo',(draft.fields[s] as Row).locationId,v=>update(s,{locationId:v}))}</div>)}{input('linkType','Tipo accesso')}{flag('bidirectional','Bidirezionale')}{flag('requiresMasterApproval','Richiede conferma Master')}{flag('defaultVisible','Visibile inizialmente')}<EntitySegments label="Stato accesso" value={str(draft.fields.accessState)} options={[["blocked","Bloccato"],["available","Disponibile"]]} disabled={busy||readOnly||draft.baseRow?.controller_poi_id!=null} onChange={v=>update('accessState',v)}/><EntitySegments label="Livello minimo ACCESS" value={String(draft.fields.minAccessLevel??0)} options={[["0","Nessun requisito"],["1","LV 1"],["2","LV 2"],["3","LV 3"]]} disabled={busy||readOnly} onChange={v=>update('minAccessLevel',Number(v))}/>{draft.baseRow?.controller_poi_id!=null&&<p className="text-xs text-slate-400">Porta associata: lo stato fisico è controllato dall'entità; il livello ACCESS si applica comunque.</p>}{input('requirementsNote','Requisiti aggiuntivi (richiedono conferma Master)',true)}</>}
       </fieldset></SilphDialog>}

   {mapEditorOpen&&selectedMap&&editorMap&&<SilphDialog icon={MapIcon} title={'Editor planimetria · '+label(selectedMap)} wide onClose={()=>{if(mayLeave()){clear();setMapEditorOpen(false);setMap(null);}}}>
     {error&&<p role="alert" className="text-xs text-amber-300">{error}</p>}
     {image&&num(selectedMap.width_px)&&num(selectedMap.height_px)?(readOnly?<div className="h-[480px]"><LocationMapViewport mapKey={String(map)} imageUrl={image} imageSize={{width:Number(selectedMap.width_px),height:Number(selectedMap.height_px)}} markers={[]} polygons={editorMap.areas.map(a=>({key:String(a.id),points:a.polygon}))}/></div>:<LocationMapEditor map={editorMap} imageUrl={image} imageSize={{width:Number(selectedMap.width_px),height:Number(selectedMap.height_px)}} rooms={descendants.map(r=>({id:id(r),name:label(r)}))} onSave={saveGeometry} onDirtyChange={setGeometryDirty}/>):<p className="text-xs text-amber-200">{assetId===null?'Mappa storica nascosta: carica un’immagine privata verificata usando Modifica.':'Caricamento della planimetria privata…'}</p>}
   </SilphDialog>}
 </section>;
}
