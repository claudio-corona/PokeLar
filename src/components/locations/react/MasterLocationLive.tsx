import {SceneSync,sameScene} from '../../../services/sceneSync';
import {CampaignSessionError} from '../../../services/campaignSession';
import {useEffect,useMemo,useRef,useState} from 'react';
import type {BoundCampaignClient} from '../../../services/campaignSession';
import type {PlayerScene,Point,MovementMode} from '../ts/contracts';
import {masterField} from '../../MasterRecordFields';
import {campaignDeadline} from '../../CampaignTime';
import {v6Environments} from '../../battle/BattleActions';
import {silphMasterAction} from '../../silphTheme';
import {LocationMapViewport,type MapMarker} from './LocationMapViewport';

type Row=Record<string,unknown>;
type Scene={revision:number;mode:MovementMode;locations:Row[];maps:Row[];areas:Row[];pois:Row[];links:Row[];positions:Row[];visibility:Row[];trainers:Row[];pokemon:Row[];requests?:Row[]};
type Kind='trainer'|'pokemon';
type Target='location'|'map'|'area'|'poi'|'link'|'position';
const endpoint='/api/admin/location-live';
const n=(v:unknown)=>v==null?null:Number(v);
const id=(r:Row)=>Number(r.id);
const str=(v:unknown)=>v==null?'':String(v);
const name=(r:Row|undefined)=>r?str(r.name)||'#'+id(r):'—';
const point=(r:Row):Point|null=>r.x==null||r.y==null?null:{x:Number(r.x),y:Number(r.y)};
const modes:MovementMode[]=['free','request','locked'];
const modeNames={free:'Libero',request:'Su richiesta',locked:'Bloccato'};
const targets:Record<Target,string>={location:'Luogo',map:'Mappa',area:'Ambiente',poi:'POI',link:'Accesso',position:'Presenza'};
function useMedia(client:BoundCampaignClient,path:string|null,refreshKey?:number){
 const [media,setMedia]=useState<{path:string;refreshKey?:number;url:string}|null>(null);
 useEffect(()=>{let active=true;let blob:string|null=null;
   if(path)void client.media(path).then(v=>{if(!active){client.releaseMedia(v);return;}blob=v;setMedia({path,refreshKey,url:v});}).catch(()=>{if(active)setMedia(null);});
   return()=>{active=false;if(blob)client.releaseMedia(blob);};
 },[client,path,refreshKey]);
 return media?.path===path&&media?.refreshKey===refreshKey?media.url:null;
}
function Preview({client,viewer,revision}:{client:BoundCampaignClient;viewer:number;revision:number}){
 const [dto,setDto]=useState<Omit<PlayerScene,'version'>|null>(null),[error,setError]=useState('');
 useEffect(()=>{setDto(null);},[client,viewer]);
 useEffect(()=>{let live=true;setError('');void client.scoped<Omit<PlayerScene,'version'>>('/api/admin/location-preview/'+viewer).then(v=>{if(live)setDto(v);}).catch(e=>{if(live){setDto(null);setError(String(e));}});return()=>{live=false;};},[client,viewer,revision]);
 // Keep the viewport mounted while the same authorized map refreshes.
 return <section className="silph-container space-y-2" aria-label="Anteprima PG"><h3 className="silph-titolo-container">Anteprima PG · proiezione server</h3>{error&&<p role="alert">{error}</p>}{dto?.map?.obscured&&<p className="rounded border border-amber-500/30 p-3 text-xs text-amber-300">La copia PG è interamente oscurata. Verifica in Luoghi → Mappe la copertura iniziale e, in Visibilità e identità, rivela al PG il luogo e gli ambienti/poligoni previsti. Il movimento nelle parti oscurate viene rifiutato.</p>}{dto&&<PreviewImage key={viewer+':'+(dto.map?.id??'none')} client={client} dto={dto} revision={revision}/>}</section>;
}
function PreviewImage({client,dto,revision}:{client:BoundCampaignClient;dto:Omit<PlayerScene,'version'>;revision:number}){
 const image=useMedia(client,dto.map?.imageUrl??null,revision);
 const markers:MapMarker[]=[];
 for(const p of dto.presences)if(p.x!=null&&p.y!=null)markers.push({key:p.publicKey,point:{x:p.x,y:p.y},label:p.label,kind:'presence',...(p.visibility==='identified'?{avatarUrl:p.avatarUrl,subjectKind:p.subjectKind}:{})});
 for(const p of dto.pois)if(p.x!=null&&p.y!=null)markers.push({key:'poi'+p.id,point:{x:p.x,y:p.y},label:p.name,kind:'poi'});
 for(const p of dto.links)if(p.x!=null&&p.y!=null)markers.push({key:'link'+p.id,point:{x:p.x,y:p.y},label:p.name,kind:'link'});
 if(dto.current?.x!=null&&dto.current.y!=null)markers.push({key:'self',point:{x:dto.current.x,y:dto.current.y},label:'Tu',kind:'self',subjectKind:'pg',avatarUrl:dto.selfAvatarUrl});
 return <><p className="text-sm">{dto.location?.name??'Nessun luogo visibile'} · {modeNames[dto.movementMode]}</p>{dto.location?.description&&<p className="whitespace-pre-wrap text-xs">{dto.location.description}</p>}{dto.map?<div className="h-[400px]"><LocationMapViewport client={client} mapKey={'preview'+dto.map.id} imageUrl={image??''} imageSize={{width:dto.map.width,height:dto.map.height}} markers={markers}/></div>:<p className="text-xs">Nessuna planimetria disponibile.</p>}<div className="flex flex-wrap gap-2 text-xs">{dto.presences.map(p=><span key={p.publicKey}>{p.label}</span>)}{dto.pois.map(p=><span key={'p'+p.id}>{p.name}</span>)}{dto.links.map(p=><span key={'l'+p.id}>{p.name} · {p.accessState==='blocked'?'Bloccato':'Disponibile'}</span>)}</div></>;
}
export function MasterLocationLive({client,readOnly=false,onDirty}:{client:BoundCampaignClient;readOnly?:boolean;onDirty?:(v:boolean)=>void}){
 const [scene,setScene]=useState<Scene|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[loc,setLoc]=useState<number|null>(null),[map,setMap]=useState<number|null>(null),[kind,setKind]=useState<Kind>('trainer'),[selected,setSelected]=useState<number[]>([]),[placement,setPlacement]=useState<Point|null>(null),[pm,setPm]=useState<'ball'|'follow'|'stay'>('stay');
 const [liveTab,setLiveTab]=useState<'party'|'requests'|'presence'|'battle'>('party');
 const [battlePicks,setBattlePicks]=useState<Record<number,string>>({}),[battleName,setBattleName]=useState(''),[battleCreated,setBattleCreated]=useState<{battleId:number;locationContext?:{naturalEnvironments:string[]|null;campaignHour:number|null}}|null>(null);
 const [stale,setStale]=useState(false),[pointRevision,setPointRevision]=useState<number|null>(null);
 const [targetKind,setTargetKind]=useState<Target>('location'),[targetId,setTargetId]=useState<number|null>(null),[viewer,setViewer]=useState<number|null>(null),[preview,setPreview]=useState<number|null>(null),[anon,setAnon]=useState('presence');
 const sync=useMemo(()=>new SceneSync(),[client]);
 const alive=useRef(true),working=useRef(false);
 useEffect(()=>{onDirty?.(busy||placement!==null||!!battleName.trim()||Object.values(battlePicks).some(Boolean));},[busy,placement,battleName,battlePicks,onDirty]);
 const run=async(fn:()=>Promise<void>)=>{if(working.current)return;working.current=true;sync.invalidate();setBusy(true);setError('');try{await fn();}catch(e){if(alive.current&&sync.isActive())setError(String(e));}finally{working.current=false;if(alive.current&&sync.isActive())setBusy(false);}};
 const load=()=>sync.read(()=>client.scoped<Scene>(endpoint),v=>{if(alive.current&&sync.isActive()){setScene(old=>sameScene(old,v));setStale(false);}},e=>{if(alive.current&&sync.isActive()){setStale(true);if(e instanceof CampaignSessionError&&[401,403,404,409].includes(e.status)){setScene(null);setSelected([]);setPlacement(null);setPreview(null);}setError(String(e));}throw e;});
 useEffect(()=>{alive.current=true;sync.activate();setScene(null);setStale(true);void load().catch(()=>{});const poll=()=>{if(document.visibilityState==='visible'&&!working.current)void load().catch(()=>{});};const timer=window.setInterval(poll,3000);window.addEventListener('focus',poll);return()=>{alive.current=false;sync.dispose();window.clearInterval(timer);window.removeEventListener('focus',poll);};},[client,sync]);
 const send=(b:Record<string,unknown>)=>{if(readOnly||!scene)return;void run(async()=>{await client.scoped(endpoint,'POST',{expectedRevision:scene.revision,...b});await load();if(alive.current&&sync.isActive())setPlacement(null);});};
 const locations=scene?.locations??[];
 const parents=(child:number,root:number)=>{let p:number|null=child;const seen=new Set<number>();while(p!==null&&!seen.has(p)){if(p===root)return true;seen.add(p);p=n(locations.find(l=>id(l)===p)?.parent_id);}return false;};
 const maps=scene?.maps.filter(m=>loc!==null&&parents(loc,Number(m.location_id)))??[];
 const selectedMap=maps.find(m=>id(m)===map);
 const image=useMedia(client,selectedMap?.asset_id!=null?'/api/media/asset/'+selectedMap.asset_id:null);
 const party=scene?.trainers.filter(t=>t.trainer_type==='PG')??[];
 const subjects=kind==='trainer'?scene?.trainers??[]:scene?.pokemon??[];
 const subjectFor=(p:Row)=>(p.trainer_id!=null?scene?.trainers:scene?.pokemon)?.find(r=>id(r)===Number(p.trainer_id??p.pokemon_id));
 const subjectName=(p:Row)=>name(subjectFor(p));
 const positionFor=(r:Row)=>scene?.positions.find(p=>n(p[kind==='trainer'?'trainer_id':'pokemon_id'])===id(r));
 const posLabel=(p:Row|undefined)=>p?.pokemon_mode==='ball'?'In Poké Ball':p?.location_id!=null?name(locations.find(l=>id(l)===n(p.location_id))):'Non collocato';
 const setSelection=(i:number)=>{setSelected(s=>s.includes(i)?s.filter(x=>x!==i):[...s,i]);setPlacement(null);};
 const selectContext=(v:number|null)=>{setLoc(v);setMap(null);setPlacement(null);setTargetId(v);setTargetKind('location');};
 const visibilityRows=scene?(targetKind==='location'?scene.locations:targetKind==='map'?scene.maps:targetKind==='area'?scene.areas:targetKind==='poi'?scene.pois:targetKind==='link'?scene.links:scene.positions):[];
 const targetName=(r:Row)=>targetKind==='position'?subjectName(r):targetKind==='area'?name(locations.find(l=>id(l)===n(r.location_id)))+' · #'+id(r):name(r);
 const markers:MapMarker[]=[];
 for(const p of scene?.positions??[]){const pt=point(p),subject=subjectFor(p);if(n(p.map_id)===map&&map!==null&&pt&&p.pokemon_mode!=='ball')markers.push({key:'pos'+id(p),point:pt,label:subjectName(p),kind:'presence',avatarUrl:str(subject?.avatarUrl)||undefined,subjectKind:p.trainer_id==null?'pokemon':subject?.trainer_type==='PG'?'pg':'png',onSelect:()=>{setTargetKind('position');setTargetId(id(p));setLiveTab('presence');}});}
 for(const p of scene?.pois??[]){const pt=point(p);if(n(p.map_id)===map&&map!==null&&pt)markers.push({key:'poi'+id(p),point:pt,label:name(p),kind:'poi',onSelect:()=>{setTargetKind('poi');setTargetId(id(p));setLiveTab('presence');}});}
 if(placement)markers.push({key:'draft',point:placement,label:'Destinazione da confermare',kind:'self'});
 const blocked=busy||readOnly||!scene||stale||placement!==null&&pointRevision!==scene.revision;
 const followOwner=kind==='pokemon'&&selected.length===1?scene?.pokemon.find(p=>id(p)===selected[0])?.trainer_id:null;
 const ownerPos=followOwner!=null?scene?.positions.find(p=>n(p.trainer_id)===Number(followOwner)):undefined;
 const place=()=>{
   if(!selected.length)return;
   const blank={locationId:null,mapId:null,x:null,y:null};
   const p=kind==='pokemon'&&pm==='ball'?blank:kind==='pokemon'&&pm==='follow'?{locationId:n(ownerPos?.location_id),mapId:n(ownerPos?.map_id),x:n(ownerPos?.x),y:n(ownerPos?.y)}:{locationId:loc,mapId:map,x:placement?.x??null,y:placement?.y??null};
   send({type:'place',kind,ids:selected,position:p,pokemonMode:kind==='pokemon'?pm:null});
 };
 const canPlace=selected.length>0&&(kind==='pokemon'&&pm==='ball'||kind==='pokemon'&&pm==='follow'&&ownerPos?.location_id!=null||!(kind==='pokemon'&&pm==='follow')&&loc!==null&&(map===null||placement!==null));
 return <section className="space-y-3" aria-label="Sessione in corso Luoghi">
  <div className="flex flex-wrap items-center gap-2"><h3 className="silph-titolo-container">Sessione in corso · Luoghi</h3><button className={silphMasterAction} disabled={busy} onClick={()=>{if(!working.current)void load().catch(()=>{});}}>Aggiorna scena</button></div>
  <p className="text-xs text-slate-400">Osservare un luogo non sposta nessuno. Seleziona i soggetti, il luogo fisico e una destinazione; conferma esplicitamente.</p>
  {error&&<p role="alert" className="text-xs text-amber-200">{error}</p>}
  {(stale||placement!==null&&scene?.revision!==pointRevision)&&<p role="alert" className="text-xs text-amber-200">Scena non aggiornata o destinazione obsoleta. Aggiorna e annulla il punto prima di proseguire.</p>}
  {scene&&preview!==null&&<div className="space-y-2"><button type="button" className={silphMasterAction} onClick={()=>setPreview(null)}>Torna alla vista Master</button><Preview key={preview} client={client} viewer={preview} revision={scene.revision}/></div>}
  {scene&&<div hidden={preview!==null} className={preview!==null?"hidden":"grid gap-3 lg:grid-cols-[minmax(0,1fr)_20rem]"}>
    <div className="space-y-3 min-w-0">
      <section className="silph-container space-y-2"><label className="block text-xs">Luogo fisico osservato<select className={masterField} disabled={busy} value={loc??''} onChange={e=>selectContext(e.target.value?Number(e.target.value):null)}><option value="">Seleziona luogo</option>{locations.map(l=><option key={id(l)} value={id(l)}>{name(l)}</option>)}</select></label>
       <label className="block text-xs">Planimetria<select className={masterField} disabled={busy||loc===null} value={map??''} onChange={e=>{setMap(e.target.value?Number(e.target.value):null);setPlacement(null);}}><option value="">Senza mappa</option>{maps.map(m=><option key={id(m)} value={id(m)}>{name(m)}</option>)}</select></label>
       {selectedMap&&selectedMap.width_px&&selectedMap.height_px?<div className="h-[clamp(280px,58dvh,720px)]"><LocationMapViewport client={client} mapKey={String(map)} imageUrl={image??''} imageSize={{width:Number(selectedMap.width_px),height:Number(selectedMap.height_px)}} markers={markers} polygons={scene.areas.filter(a=>n(a.map_id)===map).map(a=>({key:String(id(a)),points:JSON.parse(str(a.polygon_json))}))} onPoint={!blocked&&selected.length>0?p=>{setPlacement(p);setPointRevision(scene.revision);}:undefined}/></div>:<p className="text-xs text-slate-400">Vista narrativa / immagine non disponibile.</p>}
       {placement&&<p className="text-xs">Destinazione selezionata · {placement.x.toFixed(3)}, {placement.y.toFixed(3)} <button className={silphMasterAction} onClick={()=>setPlacement(null)}>Annulla punto</button></p>}
      </section>
    </div>
    <aside className="space-y-3 min-w-0"><nav aria-label="Regia Luoghi" className="flex flex-wrap gap-1">{([["party","Party"],["requests","Richieste · "+(scene.requests??[]).length],["presence","Presenze / POI"],["battle","Combattimento"]] as const).map(([v,label])=><button type="button" key={v} className={"silph-tasto-menu "+(liveTab===v?"silph-tasto-menu-attivo":"")} aria-pressed={liveTab===v} onClick={()=>setLiveTab(v)}>{label}</button>)}</nav>
      <section hidden={liveTab!=="party"} className="silph-container space-y-2"><h4>Movimento party · {modeNames[scene.mode]}</h4><div className="flex flex-wrap gap-1">{modes.map(m=><button key={m} className={silphMasterAction} disabled={blocked} onClick={()=>send({type:'movement',viewerId:null,mode:m})}>{modeNames[m]}</button>)}</div><p className="text-xs">Il comando di gruppo sostituisce le modalità individuali.</p>
       {party.map(t=>{const p=scene.positions.find(p=>n(p.trainer_id)===id(t));return <div key={id(t)} className="border-t border-slate-800 pt-2 text-xs"><p>{name(t)} · {posLabel(p)}</p><select aria-label={'Movimento '+name(t)} className={masterField} disabled={blocked||!p} value={str(p?.movement_mode_override)} onChange={e=>send({type:'movement',viewerId:id(t),mode:e.target.value||null})}><option value="">Default party</option>{modes.map(m=><option key={m} value={m}>{modeNames[m]}</option>)}</select><button className={silphMasterAction} onClick={()=>setPreview(id(t))}>Anteprima {name(t)}</button></div>;})}
      </section>
      <section hidden={liveTab!=="party"} className="silph-container space-y-2"><h4>Colloca / trasferisci</h4><select aria-label="Tipo soggetto" className={masterField} disabled={busy} value={kind} onChange={e=>{setKind(e.target.value as Kind);setSelected([]);setPlacement(null);}}><option value="trainer">Allenatori e PNG</option><option value="pokemon">Pokémon</option></select>
       {kind==='trainer'&&<button className={silphMasterAction} disabled={blocked} onClick={()=>{setSelected(party.map(id));setPlacement(null);}}>Seleziona party</button>}
       <div className="max-h-56 overflow-auto space-y-1">{subjects.map(r=><label key={id(r)} className="flex items-start gap-2 text-xs"><input type="checkbox" disabled={blocked} checked={selected.includes(id(r))} onChange={()=>setSelection(id(r))}/><span>{name(r)} · {posLabel(positionFor(r))}</span></label>)}</div>
       {kind==='pokemon'&&<label className="block text-xs">Comportamento<select className={masterField} disabled={blocked} value={pm} onChange={e=>setPm(e.target.value as typeof pm)}><option value="stay">Resta</option><option value="follow">Seguimi / Esci (singolo, presso proprietario)</option><option value="ball">In Poké Ball / Rientra</option></select></label>}
       <button className={silphMasterAction} disabled={blocked||!canPlace} onClick={place}>Conferma collocazione ({selected.length})</button>
       <button className={silphMasterAction} disabled={blocked||kind!=='trainer'||!selected.length} onClick={()=>{if(window.confirm('Rimuovere le presenze selezionate dalla scena? Le schede restano.'))send({type:'place',kind,ids:selected,position:{locationId:null},pokemonMode:null});}}>Rimuovi dalla scena</button>
      </section>
      <section hidden={liveTab!=="battle"} className="silph-container space-y-2"><h4>Prepara combattimento dalle presenze</h4><p className="text-xs">Crea la bozza nel motore Combattimenti. Schieramenti espliciti, nessuna zona dedotta dalla mappa. L'esecuzione Pokémon resta soggetta al gate CAM.</p>
       <label className="block text-xs">Nome combattimento<input className={masterField} value={battleName} onChange={e=>setBattleName(e.target.value)}/></label>
       {scene.positions.filter(p=>loc!==null&&n(p.location_id)===loc&&p.pokemon_mode!=='ball').map(p=><label key={id(p)} className="block text-xs">{subjectName(p)}<select className={masterField} value={battlePicks[id(p)]??''} onChange={e=>setBattlePicks(old=>({...old,[id(p)]:e.target.value}))}><option value="">Non includere</option><option value="A">Schieramento A</option><option value="B">Schieramento B</option></select></label>)}
       <button className={silphMasterAction} disabled={blocked||!battleName.trim()||scene.positions.filter(p=>n(p.location_id)===loc&&battlePicks[id(p)]&&p.pokemon_mode!=='ball').length<2} onClick={()=>void run(async()=>{const participants=scene.positions.filter(p=>loc!==null&&n(p.location_id)===loc&&p.pokemon_mode!=='ball'&&battlePicks[id(p)]).map(p=>({positionId:id(p),team:battlePicks[id(p)]}));const r=await client.scoped<{battleId:number;locationContext?:{naturalEnvironments:string[]|null;campaignHour:number|null}}>(endpoint+'/prepare-battle','POST',{name:battleName,expectedRevision:scene.revision,participants});if(alive.current&&sync.isActive()){setBattleCreated(r);setBattlePicks({});setBattleName('');}await load();})}>Prepara bozza lotta</button>
       {battleCreated!==null&&<p role="status" className="text-xs text-cyan-200">Bozza combattimento #{battleCreated.battleId} creata. Nessun avvio automatico.{battleCreated.locationContext&&<> Contesto proposto: {battleCreated.locationContext.naturalEnvironments?.map(id=>v6Environments[id as keyof typeof v6Environments]??id).join(', ')||'Ambiente non configurato'} · {battleCreated.locationContext.campaignHour===null?'Tempo non impostato':campaignDeadline(battleCreated.locationContext.campaignHour)}. Conferma nelle impostazioni della lotta.</>}</p>}
      </section>
      <section hidden={liveTab!=="requests"} className="silph-container space-y-2"><h4 className="silph-titolo-container">Richieste dei giocatori · {(scene.requests??[]).length}</h4>{!(scene.requests??[]).length&&<p className="text-xs">Nessuna richiesta in sospeso.</p>}{(scene.requests??[]).map(r=><article key={id(r)} className="border border-slate-800 rounded p-2 space-y-1 text-xs"><p className="font-bold">{name(scene.trainers.find(t=>id(t)===Number(r.requester_trainer_id)))} · {({move:'Movimento',transfer:'Accesso',pokemon_command:'Ordine Pokémon',collect_loot:'Raccolta oggetto'} as Record<string,string>)[str(r.action_type)]??str(r.action_type)} #{id(r)}</p><p>{str(r.command)} {r.loot_id!=null?(str(r.loot_name)||'Oggetto #'+r.loot_id)+' × '+str(r.loot_quantity):r.target_location_id!=null?name(locations.find(l=>id(l)===Number(r.target_location_id))):''}</p><div className="flex flex-wrap gap-1">{(['approve','reject','cancel'] as const).map(d=><button key={d} disabled={blocked} className={silphMasterAction} onClick={()=>void run(async()=>{await client.scoped(endpoint+'/requests/'+id(r),'PATCH',{decision:d});await load();})}>{d==='approve'?'Approva':d==='reject'?'Rifiuta':'Annulla richiesta'}</button>)}</div></article>)}</section>
      <section hidden={liveTab!=="presence"} className="silph-container space-y-2"><h4>Visibilità e identità</h4><label className="block text-xs">Tipo bersaglio<select className={masterField} value={targetKind} onChange={e=>{setTargetKind(e.target.value as Target);setTargetId(null);}}>{Object.entries(targets).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>
       <label className="block text-xs">Bersaglio<select className={masterField} value={targetId??''} onChange={e=>setTargetId(e.target.value?Number(e.target.value):null)}><option value="">Seleziona</option>{visibilityRows.map(r=><option key={id(r)} value={id(r)}>{targetName(r)}</option>)}</select></label>
       <label className="block text-xs">Destinatario<select className={masterField} value={viewer??''} onChange={e=>setViewer(e.target.value?Number(e.target.value):null)}><option value="">Tutto il party</option>{party.map(t=><option key={id(t)} value={id(t)}>{name(t)}</option>)}</select></label>
       <div className="flex flex-wrap gap-1">{(['hidden','identified'] as const).map(v=><button key={v} className={silphMasterAction} disabled={blocked||targetId===null} onClick={()=>send({type:'visibility',kind:targetKind,id:targetId,viewerId:viewer,visibility:v})}>{v==='hidden'?'Oscura':'Rivela'}</button>)}</div>
       {targetKind==='position'&&<><select aria-label="Tipo anonimo" className={masterField} value={anon} onChange={e=>setAnon(e.target.value)}><option value="presence">Presenza</option><option value="person">Persona</option><option value="pokemon">Pokémon</option></select><button className={silphMasterAction} disabled={blocked||targetId===null} onClick={()=>send({type:'visibility',kind:targetKind,id:targetId,viewerId:viewer,visibility:'unknown',anonymousKind:anon})}>Sconosciuto</button><button className={silphMasterAction} disabled={blocked||targetId===null||viewer===null} onClick={()=>send({type:'mask',id:targetId,viewerId:viewer,masked:true})}>Maschera identità</button><button className={silphMasterAction} disabled={blocked||targetId===null||viewer===null} onClick={()=>send({type:'mask',id:targetId,viewerId:viewer,masked:false})}>Togli maschera</button></>}
      </section>
    </aside>
  </div>}
 </section>;
}
