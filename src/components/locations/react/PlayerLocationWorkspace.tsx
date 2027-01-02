import {StudioButton} from '../../../studio/StudioButton';
import {visiblePoll} from '../../../services/visiblePoll';
import {SceneSync,sameScene} from '../../../services/sceneSync';
import {DeviceHeaderButton} from '../../DeviceHeader';
import {useEffect,useId,useMemo,useRef,useState} from 'react';
import {CampaignSessionError,type BoundCampaignClient} from '../../../services/campaignSession';
import type {PlayerScene,LocationAction,ActionReceipt,Point,PokemonCommand,SquadPresence} from '../ts/contracts';
import {PlayerTerminal} from '../../entities/TerminalPanel';
import {PlayerDistribution} from '../../entities/distribution/PlayerDistribution';
import {SilphDialog} from '../../SilphTransferDialog';
import {EntityItemImage} from '../../entities/EntityMasterFields';
import {PackageOpen,Lock,ScanEye,RefreshCw as DexRefresh} from 'lucide-react';
import {DexScanCard} from '../../touchscreen/DexTouchScreen';
import {mapMasterDexTarget,type MasterDexTarget} from '../../../services/masterCatalog';
import type {MasterDexTarget as CloudDexTarget} from '../../../types/pokelar';
import type {fetchMasterBootstrapFromCloudDb} from '../../../services/cloudDbClient';
import {pokelarAudio} from '../../../utils/audio';
import {EntityRollInput,type EntityRoll} from '../../entities/EntityRollInput';
import {PuzzleAttempt,type Challenge} from '../../entities/puzzles/PuzzleAttempt';
import {PlayerMachinery,type MachineInput} from '../../entities/MachineryPanel';
import {PlayerLocationMap} from './PlayerLocationMap';
import {LocationIcon,LocationPortrait,categoryName} from './PlayerLocationCards';
import {X,PanelRight,MapPin,Compass,MousePointer2,LocateFixed,DoorOpen,CircleDot,ChevronDown,ChevronUp,RefreshCw,Cog,Wrench,Info} from 'lucide-react';
import {silphAction,silphSecondary} from '../../silphTheme';

const modeText={free:'Movimento libero',request:'Movimento su richiesta',locked:'Movimento bloccato'};
const commandText:Record<PokemonCommand,string>={release:'Esci dalla Poké Ball!',recall:'Rientra!',follow:'Seguimi!',stay:'Resta qui!',goto:'Vai lì!'};
const requestText={pending:'In attesa del Master',applied:'Applicata',rejected:'Rifiutata',cancelled:'Annullata'};
const typeText={move:'Movimento',transfer:'Accesso',pokemon_command:'Ordine Pokémon',collect_loot:'Raccolta oggetto'};
type DexCatalog=NonNullable<Awaited<ReturnType<typeof fetchMasterBootstrapFromCloudDb>>>['encyclopedias'];
function LocationDex({client,presenceKey,label,level,hasMed,onClose,onRecorded}:{client:BoundCampaignClient;presenceKey:string;label:string;level:number;hasMed:boolean;onClose:()=>void;onRecorded?:()=>Promise<void>}){
 const [target,setTarget]=useState<MasterDexTarget|null>(null),[catalog,setCatalog]=useState<DexCatalog>(),[error,setError]=useState(''),[busy,setBusy]=useState(false),[playing,setPlaying]=useState(false);
 const mounted=useRef(false),lock=useRef(false),audio=useRef<HTMLAudioElement|null>(null);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;audio.current?.pause();};},[]);
 async function scan(){
   if(lock.current)return;lock.current=true;setBusy(true);setError('');setTarget(null);
   pokelarAudio.playScanningBeep();
   try{
     const r=await client.scoped<{dexTarget:CloudDexTarget;entry:unknown}>('/api/dex/scan','POST',{presenceKey});
     if(!mounted.current)return;
     setTarget(mapMasterDexTarget(r.dexTarget));pokelarAudio.playSuccessChirp(true);
     void client.scoped<{encyclopedias?:DexCatalog}>('/api/master/bootstrap').then(v=>{if(mounted.current)setCatalog(v.encyclopedias);}).catch(()=>{});
     if(r.entry)void onRecorded?.().catch(()=>{});
   }catch(e){if(mounted.current){setError(String(e));pokelarAudio.playFailBeep();}}
   finally{lock.current=false;if(mounted.current)setBusy(false);}
 }
 function cry(url:string){audio.current?.pause();const player=new Audio(url);audio.current=player;player.volume=.65;setPlaying(true);const end=()=>{if(mounted.current&&audio.current===player)setPlaying(false);};player.onended=end;player.onerror=end;void player.play().catch(end);}
 return <SilphDialog editor wide icon={ScanEye} title={'Modulo DEX · '+label} subtitle={'SILPH Bio-Scanner · Livello '+level} onClose={onClose}>
   <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-slate-400">Scansione contestuale · nessun tiro di dadi</p><button type="button" disabled={busy} className={silphAction+' !bg-rose-950 !border-rose-500/50 !text-rose-200'} onClick={()=>void scan()}>{busy?<DexRefresh className="size-4 motion-safe:animate-spin"/>:<ScanEye className="size-4"/>}{busy?'Analisi in corso…':target?'Ripeti scansione':'Identifica Pokémon'}</button></div>
   {error&&<p role="alert" className="rounded-lg border border-rose-500/30 bg-rose-950/30 p-3 text-xs text-rose-200">{error}</p>}
   {target&&<DexScanCard species={target.speciesProfile} target={hasMed?target:{...target,currentHp:undefined}} level={Math.min(level,target.authorizedDexLevel??1)} encyclopedias={catalog} audioPlaying={playing} onPlayCry={cry}/>}
   {!target&&!error&&!busy&&<p className="rounded-xl border border-rose-500/25 bg-rose-950/20 p-3 text-xs text-rose-200">Avvia l’analisi per acquisire i dati autorizzati del soggetto e registrarlo nel Pokédex.</p>}
 </SilphDialog>;
}
export function PlayerLocationWorkspace({client,module,fixedLayout=false,onDexRecorded,viewSwitch}:{viewSwitch?:React.ReactNode;client:BoundCampaignClient;module?:string;fixedLayout?:boolean;onDexRecorded?:()=>Promise<void>}){
 const [scene,setScene]=useState<PlayerScene|null>(null),[stale,setStale]=useState(true),[busy,setBusy]=useState(false),[refreshing,setRefreshing]=useState(false),[error,setError]=useState(''),[actionError,setActionError]=useState(''),[notice,setNotice]=useState(''),[goto,setGoto]=useState<{id:number;revision:number;version:string;mapId:number|null}|null>(null),[retry,setRetry]=useState<LocationAction|null>(null);
 const [movement,setMovement]=useState(false),[selection,setSelection]=useState<string|null>(null),[squadSelection,setSquadSelection]=useState<number|null>(null),[focusTarget,setFocusTarget]=useState<{point:Point;nonce:number}>();
 const [squadOpen,setSquadOpen]=useState(false);
 const [panelOpen,setPanelOpen]=useState(false),[locationInfoOpen,setLocationInfoOpen]=useState(false);
 const [anchor,setAnchor]=useState<Point|null>(null);
 const stage=useRef<HTMLDivElement>(null);
 const closePanel=()=>{setPanelOpen(false);setAnchor(null);};
 useEffect(()=>{
   if(!fixedLayout||!panelOpen)return;
   const escape=(event:KeyboardEvent)=>{
     if(event.key==='Escape'&&!document.querySelector('[role="dialog"]'))closePanel();
   };
   window.addEventListener('keydown',escape);
   return()=>window.removeEventListener('keydown',escape);
 },[fixedLayout,panelOpen]);
 const panelId=useId();
 const [dexPresence,setDexPresence]=useState<{key:string;level:number;med:boolean}|null>(null);
 const squadId=useId();
 const squadToggle=useRef<HTMLButtonElement>(null);
 const outsideCount=scene?.squad.filter(p=>p.mode==='follow'||p.mode==='stay').length??0;
 const sidebar=useRef<HTMLElement>(null);
 const sync=useMemo(()=>new SceneSync(),[client]);
 const active=useRef(false),working=useRef(false),requestRef=useRef<LocationAction|null>(null);
 const load=(force=false)=>{if(force)sync.invalidate();return sync.read(()=>client.scoped<PlayerScene>('/api/locations/me'),next=>{if(active.current&&sync.isActive()){setScene(old=>sameScene(old,next));setStale(false);setError('');}},e=>{if(active.current&&sync.isActive()){setStale(true);setError(String(e));if(e instanceof CampaignSessionError&&[401,403,404,409].includes(e.status)){setScene(null);setGoto(null);setRetry(null);requestRef.current=null;}}});};
 const refresh=async(manual=false)=>{if(working.current)return;if(manual)setRefreshing(true);try{await load();}finally{if(active.current&&sync.isActive()&&manual)setRefreshing(false);}};
 useEffect(()=>{active.current=true;sync.activate();setScene(null);setStale(true);const stop=visiblePoll(refresh,3000,0,"scene");return()=>{active.current=false;sync.dispose();stop();};},[client,sync]);
 const send=async(a:LocationAction)=>{
   if(working.current||!scene||stale)return;
   if(requestRef.current&&requestRef.current.requestKey!==a.requestKey)return;
   working.current=true;sync.invalidate();requestRef.current=a;setBusy(true);setRetry(null);setNotice('');setActionError('');
   try{const receipt=await client.scoped<ActionReceipt>('/api/locations/actions','POST',a);if(active.current&&sync.isActive()){setNotice(requestText[receipt.status]);setGoto(null);setMovement(false);}requestRef.current=null;}
   catch(e){if(active.current&&sync.isActive()){setActionError(String(e));if(e instanceof CampaignSessionError&&e.status>=400&&e.status<500){requestRef.current=null;setRetry(null);}else setRetry(a);}}
   finally{await load(true);working.current=false;if(active.current&&sync.isActive())setBusy(false);}
 };
 const allowed=!!scene?.current&&!stale&&!busy&&!retry&&!scene.suspended&&scene.movementMode!=='locked';
 const lootAllowed=!!scene?.current&&!stale&&!busy&&!retry&&!scene.suspended;
 const dexTarget=scene?.presences.find(p=>p.publicKey===dexPresence?.key&&p.visibility==='identified'&&p.subjectKind==='pokemon');
 const dexAllowed=lootAllowed&&!!scene?.dexLevel;
 useEffect(()=>{if(dexPresence&&(!scene?.current||stale||scene.suspended||!dexTarget||scene.dexLevel!==dexPresence.level||!!scene.dexMed!==dexPresence.med))setDexPresence(null);},[scene,stale,dexTarget,dexPresence]);
 const [entityRequest,setEntityRequest]=useState<{entityId:number;type:string;requestKey:string;inventoryId?:number;pokemonId?:number;roll?:EntityRoll}&Partial<MachineInput>|null>(null);
 const [entityNotice,setEntityNotice]=useState('');
 const [view,setView]=useState<'interactions'|'squad'|'access'|'requests'>('interactions');
 const [terminal,setTerminal]=useState<{id:number;type:'ACCESS'|'NERO'|'PORYGON'}|null>(null);
 const [distribution,setDistribution]=useState<{id:number;title:string}|null>(null);
 const [container,setContainer]=useState<number|null>(null);
 const openContainer=scene?.pois.find(p=>p.id===container&&p.entity?.category==='container'&&p.entity.containerAccessible);
 const groundLoot=(scene?.loot??[]).filter(l=>!l.inContainer);
 const [history,setHistory]=useState<{id:number;type:string;status:string;result?:{response?:{title:string;description?:string;telemetry?:string}}}[]>([]);
 useEffect(()=>{if(!module&&((fixedLayout&&!panelOpen)||view!=='requests'))return;const historySync=new SceneSync();const read=()=>historySync.read(()=>client.scoped<{operations:typeof history}>('/api/entities/operations'),r=>setHistory(old=>sameScene(old,r.operations)),()=>setHistory(old=>old.length?[]:old));const stop=visiblePoll(read,3000);return()=>{historySync.dispose();stop();};},[client,module,panelOpen,view]);
 const [challenge,setChallenge]=useState<{entityId:number;value:Challenge}|null>(null);
 const [entityChoices,setEntityChoices]=useState<Record<string,{inventoryId?:number;pokemonId?:number}>>({});
 const interact=async(e:{entityId:number;type:string;requestKey:string;inventoryId?:number;pokemonId?:number;roll?:EntityRoll}&Partial<MachineInput>)=>{
   if(working.current||!lootAllowed)return false;working.current=true;sync.invalidate();setBusy(true);setEntityRequest(e);setEntityNotice('');
   try{const r=await client.scoped<{challenge?:Challenge;operation:{status:string;result?:{successes:number;outcome:string}}}>('/api/entities/operations','POST',{action:'start',...e});if(!active.current||!sync.isActive())return false;setEntityRequest(null);if(r.challenge)setChallenge({entityId:e.entityId,value:r.challenge});setEntityNotice('Tentativo '+r.operation.status+(r.operation.result?(typeof r.operation.result.successes==='number'?' · '+r.operation.result.successes+' successi':' · '+r.operation.result.outcome):'')+' · decisione del Master');return true;}
   catch(e){setEntityNotice(String(e));if(e instanceof CampaignSessionError&&e.status>=400&&e.status<500)setEntityRequest(null);return false;}
   finally{await load(true);working.current=false;setBusy(false);}
 };
 useEffect(()=>{
   if(!scene||stale||scene.suspended){setSelection(null);setSquadSelection(null);setTerminal(null);setDistribution(null);setContainer(null);setChallenge(null);setMovement(false);setGoto(null);return;}
   const keys=new Set(['self',...scene.presences.map(p=>p.publicKey),...scene.pois.map(p=>'poi'+p.id),...scene.links.map(p=>'link'+p.id),...(scene.loot??[]).map(l=>'loot'+l.id)]);
   if(selection&&!keys.has(selection))setSelection(null);
   if(squadSelection!==null&&!scene.squad.some(p=>p.pokemonId===squadSelection))setSquadSelection(null);
   if(terminal&&!scene.pois.some(p=>p.entity?.id===terminal.id&&p.entity.interactions?.some(a=>a.type===terminal.type)))setTerminal(null);
   if(distribution&&!scene.pois.some(p=>p.entity?.id===distribution.id&&p.entity.category==='distribution'))setDistribution(null);
   if(container!==null&&!scene.pois.some(p=>p.id===container&&p.entity?.category==='container'&&p.entity.containerAccessible))setContainer(null);
   if(challenge&&!scene.pois.some(p=>p.entity?.id===challenge.entityId))setChallenge(null);
 },[scene,stale]);
 const selectElement=(key:string)=>{setSelection(key);setView(key.startsWith('link')?'access':'interactions');requestAnimationFrame(()=>{const card=Array.from(sidebar.current?.querySelectorAll<HTMLElement>('[data-scene-key]')??[]).find(el=>el.dataset.sceneKey===key);card?.scrollIntoView({block:'nearest',behavior:'smooth'});});};
 const openMarker=(key:string,x:number,y:number)=>{
   if(movement||goto)return;
   if(key==='self'){closePanel();setSelection(key);return;}
   const rect=stage.current?.getBoundingClientRect();
   if(!rect)return;
   setSelection(key);
   setView(scene?.links.some(l=>'link'+l.id===key)?'access':'interactions');
   setSquadOpen(false);
   setAnchor({x:x-rect.left,y:y-rect.top});
   setPanelOpen(true);
   requestAnimationFrame(()=>sidebar.current?.focus({preventScroll:true}));
 };
 useEffect(()=>{if(anchor&&!selection)closePanel();},[selection,anchor]);
 useEffect(()=>{closePanel();setSelection(null);setFocusTarget(undefined);},[scene?.location?.id,scene?.map?.id]);
 const contextual=!!anchor&&!!selection;
 const showKey=(key:string)=>!contextual||selection===key;
 const showAccess=(link:PlayerScene['links'][number])=>showKey('link'+link.id)||
   (link.doorPoiId!==undefined&&selection==='poi'+link.doorPoiId);
 const showLoot=groundLoot.filter(l=>showKey('loot'+l.id)||selection==='poi'+l.poiId);
 const people=scene?.presences.filter(p=>showKey(p.publicKey))??[];
 const selectedPoint=scene&&selection?(selection==='self'?scene.current:scene.presences.find(p=>p.publicKey===selection)??scene.pois.find(p=>'poi'+p.id===selection)??scene.links.find(p=>'link'+p.id===selection)??scene.pois.find(p=>p.id===(scene.loot??[]).find(l=>'loot'+l.id===selection)?.poiId)):null;
 const selected=goto&&goto.mapId===scene?.current?.mapId&&scene?.squad.some(p=>p.pokemonId===goto.id&&p.positionRevision===goto.revision)?goto:null;
 const target=(p:Point)=>{if(!allowed||!scene?.map||!scene.current)return;
   if(goto&&!selected)return;
   const dest={mapId:scene.map.id,...p};
   if(selected)void send({requestKey:crypto.randomUUID(),type:'pokemon_command',command:'goto',pokemonId:selected.id,expectedPositionRevision:selected.revision,target:dest});
   else if(movement)void send({requestKey:crypto.randomUUID(),type:'move',expectedPositionRevision:scene.current.positionRevision,target:dest});
 };
 const command=(p:SquadPresence,c:Exclude<PokemonCommand,'goto'>)=>{if(!allowed||p.positionRevision===null)return;setGoto(null);void send({requestKey:crypto.randomUUID(),type:'pokemon_command',pokemonId:p.pokemonId,command:c,expectedPositionRevision:p.positionRevision});};
 if(module){ return <section className="silph-container space-y-3" aria-label="Luoghi giocatore">
   <div className="flex items-center justify-between gap-2"><h3 className="silph-titolo-container">{module??'Luoghi'} · {scene?.location?.name??'Posizione non disponibile'}</h3><DeviceHeaderButton kind="refresh" className={silphSecondary} disabled={busy} onClick={()=>void refresh()}>Aggiorna</DeviceHeaderButton></div>
   {error&&<p role="alert" className="text-xs text-amber-200">{error}</p>}{actionError&&<p role="alert" className="text-xs text-amber-200">{actionError}</p>}{notice&&<p role="status" className="text-xs text-cyan-200">{notice}</p>}
   {entityNotice&&<p role="status" className="text-xs">{entityNotice}</p>}{entityRequest&&<button className={silphSecondary} disabled={!lootAllowed} onClick={()=>void interact(entityRequest)}>Ripeti la stessa interazione</button>}
   {stale&&<p className="text-xs text-amber-200">Dati non aggiornati · azioni sospese.</p>}
   {retry&&<div className="text-xs space-y-2"><p>Esito non confermato. Ripeti la stessa richiesta senza generarne una nuova.</p><button className={silphAction} disabled={busy||stale} onClick={()=>void send(retry)}>Ripeti richiesta</button></div>}
   {scene&&<>
     <p className="text-xs font-mono">{scene.suspended?'Esplorazione sospesa durante il combattimento':modeText[scene.movementMode]}</p>
     {scene.location?.description&&<p className="text-sm whitespace-pre-wrap">{scene.location.description}</p>}
     {goto&&<div className="flex flex-wrap gap-2 items-center text-xs"><span>{selected?'Seleziona un punto per il Pokémon, non per il PG.':'Scena aggiornata: scegli nuovamente il Pokémon.'}</span><button className={silphSecondary} onClick={()=>setGoto(null)}>Annulla «Vai lì»</button></div>}

     {!module&&<nav aria-label="Sezioni luogo" className="flex flex-wrap gap-1">{([['squad','Squadra'],['interactions','Interazioni'],['access','Accessi'],['requests','Richieste']] as const).map(([id,label])=><button type="button" key={id} aria-pressed={view===id} className={'silph-tasto-menu '+(view===id?'silph-tasto-menu-attivo':'')} onClick={()=>setView(id)}>{label}</button>)}</nav>}
     <div className="space-y-3">
       <div hidden={!module&&view!=='interactions'} className="space-y-2"><h4 className="text-sm font-bold">Presenze e punti di interesse</h4>{!module&&scene.presences.map(p=><p key={p.publicKey} className="text-xs">{p.label}</p>)}{scene.pois.filter(p=>!module||p.entity?.interactions?.some(a=>a.type===module)).map(p=><div key={p.id} className="rounded border border-slate-800 p-2 text-xs"><p className="font-bold">{p.name}{p.stateLabel?' · '+p.stateLabel:''}</p>{p.description&&<p className="whitespace-pre-wrap">{p.description}</p>}{!module&&p.entity?.category==='machine'&&p.entity.machineAvailability&&<div className="space-y-2">
 {p.entity.machineAvailability.panelReason&&<div className="flex flex-wrap items-center gap-2"><button type="button" className={silphSecondary} disabled><Cog className="size-4"/>Apri macchinario</button><span className="text-[11px] text-slate-400">{p.entity.machineAvailability.panelReason}</span></div>}
 {p.entity.machineAvailability.repairReason&&<div className="flex flex-wrap items-center gap-2"><button type="button" className={silphSecondary} disabled><Wrench className="size-4"/>REPAIR</button><span className="text-[11px] text-amber-200">{p.entity.machineAvailability.repairReason}</span></div>}
 </div>}{!module&&p.entity?.category==='container'&&(p.entity.containerAccessible?<button type="button" className={silphAction} disabled={!lootAllowed} onClick={()=>setContainer(p.id)}><PackageOpen className="size-4"/> Apri contenitore</button>:<p className="flex items-center gap-1 text-xs text-amber-300"><Lock className="size-3.5"/> Contenuto non accessibile</p>)}{!module&&p.entity?.category==='distribution'&&<button className={silphAction} disabled={!lootAllowed} onClick={()=>setDistribution({id:p.entity!.id,title:p.name})}>Apri distribuzione</button>}{p.entity?.category==='terminal'&&p.entity.interactions?.some(a=>['ACCESS','NERO','PORYGON'].includes(a.type)&&(!module||module===a.type))&&<button type="button" className={silphAction} disabled={!lootAllowed} onClick={()=>setTerminal({id:p.entity!.id,type:module==='NERO'?'NERO':module==='PORYGON'?'PORYGON':p.entity!.interactions?.some(a=>a.type==='ACCESS')?'ACCESS':p.entity!.interactions?.some(a=>a.type==='NERO')?'NERO':'PORYGON'})}>Apri terminale</button>}{p.entity?.interactions?.filter(a=>(p.entity?.category!=='terminal'||!['ACCESS','NERO','PORYGON'].includes(a.type))&&(!module||module===a.type)).map(a=>{const k=p.entity!.id+':'+a.type;const choice=entityChoices[k]??{};return <div key={a.type} className="space-y-1">
 {a.type==='REPAIR'&&<div className="flex items-center gap-1.5 text-xs font-mono text-amber-200"><Wrench className="size-3.5"/>REPAIR · {a.mode==='test'?'Prova':a.mode==='minigame'?'Minigioco':'Controlli / interazione'}</div>}
 {a.quantity>0&&!a.components?.length&&<p className="text-[11px] text-amber-200">Componente richiesto × {a.quantity} non disponibile in Borsa.</p>}
 {a.quantity>0&&<select aria-label="Componente richiesto" className="bg-slate-950 border border-slate-700 rounded p-1" value={choice.inventoryId??''} onChange={e=>setEntityChoices(old=>({...old,[k]:{...choice,inventoryId:e.target.value?Number(e.target.value):undefined}}))}><option value="">Componente × {a.quantity}</option>{a.components?.map(c=><option key={c.id} value={c.id}>{c.name} ({c.free})</option>)}</select>}
 {a.subject==='physical'&&<select aria-label="Soggetto fisico" className="bg-slate-950 border border-slate-700 rounded p-1" value={choice.pokemonId??''} onChange={e=>setEntityChoices(old=>({...old,[k]:{...choice,pokemonId:e.target.value?Number(e.target.value):undefined}}))}><option value="">PG</option>{scene.squad.filter(s=>s.mode==='follow'||s.mode==='stay').map(s=><option key={s.pokemonId} value={s.pokemonId}>{s.name??s.pokemonId}</option>)}</select>}
 {a.machinery?<PlayerMachinery title={p.name} actionType={a.type} config={a.machinery} components={a.components} inventoryId={choice.inventoryId} onSelectInventory={id=>setEntityChoices(old=>({...old,[k]:{...choice,inventoryId:id}}))} disabled={!lootAllowed||!!entityRequest} onSubmit={v=>interact({entityId:p.entity!.id,type:a.type,requestKey:crypto.randomUUID(),...(a.quantity>0?{inventoryId:choice.inventoryId}:{}),...(a.subject==='physical'?{pokemonId:choice.pokemonId}:{}),...v})}/>:a.mode==='test'&&a.pool?<EntityRollInput pool={a.pool} formula={a.formula} pokemonOptions={a.pokemonOptions} disabled={!lootAllowed||!!entityRequest||(a.quantity>0&&!a.components?.some(c=>c.id===choice.inventoryId))} label={a.type+' · '+a.label} onSubmit={roll=>void interact({entityId:p.entity!.id,type:a.type,requestKey:crypto.randomUUID(),...(a.quantity>0?{inventoryId:choice.inventoryId}:{}),...(a.subject==='physical'?{pokemonId:choice.pokemonId}:{}),roll})}/>:<button className={silphAction} disabled={!lootAllowed||!!entityRequest||(a.quantity>0&&!a.components?.some(c=>c.id===choice.inventoryId))} onClick={()=>void interact({entityId:p.entity!.id,type:a.type,requestKey:crypto.randomUUID(),...(a.quantity>0?{inventoryId:choice.inventoryId}:{}),...(a.subject==='physical'?{pokemonId:choice.pokemonId}:{})})}>{a.type} · {a.label}</button>}</div>;})}</div>)}
        {!module&&<>
        <h4 className="text-sm font-bold">Oggetti</h4>{groundLoot.map(l=><div key={l.id} className="flex flex-wrap justify-between items-center gap-1 text-xs"><span>{l.name} × {l.quantity}</span><button className={silphAction} disabled={!lootAllowed} onClick={()=>{if(scene.current)void send({requestKey:crypto.randomUUID(),type:'collect_loot',lootId:l.id,expectedPositionRevision:scene.current.positionRevision});}}>Richiedi raccolta</button></div>)}<p className="text-[10px] text-slate-400">La raccolta richiede sempre l'approvazione Master.</p></>}
       </div>
        {!module&&<div hidden={view!=='access'} className="space-y-2"><h4 className="text-sm font-bold">Accessi</h4>{scene.links.map(l=><div key={l.id} className="flex flex-wrap justify-between gap-1 items-center text-xs"><span>{l.name} · {l.accessDenied?'Richiede ACCESS LV '+l.minAccessLevel:l.accessState==='blocked'?'Bloccato':'Disponibile'}{!l.accessDenied&&l.minAccessLevel?' · ACCESS LV '+l.minAccessLevel:''}</span><button className={silphAction} disabled={!allowed||l.accessState!=='available'} onClick={()=>{if(scene.current)void send({requestKey:crypto.randomUUID(),type:'transfer',linkId:l.id,expectedPositionRevision:scene.current.positionRevision});}}>Attraversa</button></div>)}</div>}
       {!module&&<div hidden={view!=='squad'} className="space-y-2"><h4 className="text-sm font-bold">Squadra Pokémon</h4>{scene.squad.map(p=><article key={p.pokemonId} className="rounded border border-slate-800 p-2 text-xs space-y-1"><p className="font-bold">{p.name??'Pokémon '+p.pokemonId} · {p.mode==='ball'?'In Poké Ball':p.mode==='follow'?'Segue':p.mode==='stay'?'Resta':'Non collocato'}</p><div className="flex flex-wrap gap-1">{(['release','recall','follow','stay','goto'] as const).map(c=><button key={c} className={silphSecondary} disabled={!allowed||p.positionRevision===null||p.mode===null||(c==='release'?p.mode!=='ball':p.mode==='ball')||(c==='goto'&&!scene.map)} onClick={()=>{if(c==='goto'){if(p.positionRevision!==null)setGoto({id:p.pokemonId,revision:p.positionRevision,version:scene.version,mapId:scene.map?.id??null});}else command(p,c);}}>{commandText[c]}</button>)}</div></article>)}</div>}
     </div>
     {!module&&openContainer&&scene.current&&!stale&&!scene.suspended&&<SilphDialog icon={PackageOpen} title={openContainer.name} subtitle="Contenitore · SILPH" wide onClose={()=>setContainer(null)}>
       <div className="space-y-2"><p className="text-xs text-slate-400">Seleziona un articolo da recuperare. Il Master deve approvare il prelievo.</p>
       {!(scene.loot??[]).some(l=>l.inContainer&&l.poiId===openContainer.id)&&<p className="rounded-lg border border-slate-700 bg-slate-950 p-4 text-sm text-slate-400">Il contenitore è vuoto.</p>}
       {(scene.loot??[]).filter(l=>l.inContainer&&l.poiId===openContainer.id).map(l=><article key={l.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-700 bg-slate-900 p-3"><EntityItemImage item={{name:l.name}}/><div className="min-w-0 flex-1"><strong className="block text-sm">{l.name}</strong><span className="text-xs font-mono text-cyan-200">Disponibili: {l.quantity}</span></div><button type="button" className={silphAction} disabled={!lootAllowed} onClick={()=>{if(scene.current)void send({requestKey:crypto.randomUUID(),type:'collect_loot',lootId:l.id,expectedPositionRevision:scene.current.positionRevision});}}>Richiedi prelievo × {l.quantity}</button></article>)}
       {notice&&<p role="status" className="text-xs text-cyan-200">{notice}</p>}{actionError&&<p role="alert" className="text-xs text-amber-200">{actionError}</p>}</div>
     </SilphDialog>}
     {distribution&&!scene.suspended&&!stale&&scene.current&&scene.pois.some(p=>p.entity?.id===distribution.id)&&<PlayerDistribution key={distribution.id} client={client} id={distribution.id} title={distribution.title} onClose={()=>setDistribution(null)} onChanged={()=>load(true)}/>}
     {challenge&&!scene.suspended&&!stale&&scene.pois.some(p=>p.entity?.id===challenge.entityId)&&<PuzzleAttempt key={challenge.value.operationId} client={client} initial={challenge.value} modal={!module} onClose={()=>setChallenge(null)}/>}
     {terminal!==null&&!scene.suspended&&!stale&&scene.pois.some(p=>p.entity?.id===terminal.id)&&<PlayerTerminal key={terminal.id+terminal.type} client={client} id={terminal.id} actionType={terminal.type} onClose={()=>setTerminal(null)}/>}
     {module&&!scene.pois.some(p=>p.entity?.interactions?.some(a=>a.type===module))&&<p className="text-xs">Nessun bersaglio contestuale disponibile. Le azioni narrative restano al Master.</p>}
     {history.filter(o=>!module||o.type===module).filter(o=>o.status==='applied'&&o.result?.response).map(o=><div key={o.id} className="border border-slate-700 p-2 text-xs"><b>{o.result!.response!.title}</b><p>{o.result!.response!.description}</p><p>{o.result!.response!.telemetry}</p></div>)}
     <div hidden={!module&&view!=='requests'} className="space-y-2"><h4 className="text-sm font-bold">Richieste</h4><div className="space-y-1 max-h-48 overflow-auto">{scene.requests.map(r=><p key={r.id} className="text-xs">{typeText[r.type]} · {requestText[r.status]}</p>)}</div></div>
   </>}
 </section>;
 }
 return <section data-explorer={fixedLayout?'':undefined} className={fixedLayout?"flex h-full min-h-0 flex-1 flex-col gap-1 overflow-hidden bg-slate-950 p-1.5 sm:p-2":"silph-container space-y-3"} aria-label="Luoghi giocatore">
   <header className="flex flex-wrap shrink-0 items-center gap-1.5 pb-1 md:gap-3">
    <h3 className="flex min-w-0 items-center gap-1.5 font-display text-sm font-bold md:text-base"><MapPin className="size-4 shrink-0 text-cyan-300"/><span className="truncate">{scene?.location?.name??'Posizione non disponibile'}</span></h3>
    {scene?.location?.description&&<><p className={"order-4 basis-full min-w-0 text-sm whitespace-pre-wrap text-slate-300 md:order-2 md:basis-0 md:flex-1 "+(fixedLayout?"hidden":"")}>{scene.location.description}</p>{fixedLayout&&<button type="button" className="silph-tasto-menu shrink-0" title="Informazioni sul luogo" aria-label="Informazioni sul luogo" onClick={()=>setLocationInfoOpen(true)}><Info className="size-4"/></button>}</>}
    {viewSwitch}
    {scene?.studio&&scene.current&&!scene.suspended&&!stale&&<StudioButton key={scene.current.locationId} client={client} location={scene.current.locationId}/>}
    {scene&&<div className={"order-3 flex flex-wrap items-center gap-2 text-[11px] font-mono md:ml-auto "+(fixedLayout?"max-md:gap-1 max-md:text-[10px] max-md:[&>span]:px-1.5 max-md:[&>span]:py-0":"")}><span className={'rounded border px-2 py-1 '+(scene.suspended?'text-rose-200 border-rose-500/40 bg-rose-950/30':scene.movementMode==='free'?'text-emerald-200 border-emerald-500/40 bg-emerald-950/30':scene.movementMode==='request'?'text-amber-200 border-amber-500/40 bg-amber-950/30':'text-rose-200 border-rose-500/40 bg-rose-950/30')}>{scene.suspended?'Esplorazione sospesa durante il combattimento':modeText[scene.movementMode]}</span>{notice&&<span role="status" className={'rounded border px-2 py-1 '+(notice===requestText.applied?'text-emerald-200 border-emerald-500/40 bg-emerald-950/30':notice===requestText.pending?'text-amber-200 border-amber-500/40 bg-amber-950/30':notice===requestText.rejected?'text-rose-200 border-rose-500/40 bg-rose-950/30':'text-slate-300 border-slate-600 bg-slate-900')}>{notice}</span>}{scene.requests.some(r=>r.status==='pending')&&<span className="rounded border border-amber-500/30 px-2 py-1 text-amber-200">{scene.requests.filter(r=>r.status==='pending').length} richieste in attesa</span>}</div>}
    <DeviceHeaderButton kind="refresh" title="Aggiorna" aria-label="Aggiorna" className={silphSecondary+' order-4 ml-auto shrink-0 md:ml-0 '+(fixedLayout?'max-md:!p-1 max-md:!min-h-0 max-md:!min-w-0':'')} disabled={busy||refreshing} onClick={()=>void refresh(true)}><RefreshCw aria-hidden="true" className="size-4"/></DeviceHeaderButton>
   </header>
   {fixedLayout&&locationInfoOpen&&scene?.location?.description&&<SilphDialog icon={Info} title={scene.location.name} onClose={()=>setLocationInfoOpen(false)}><p className="text-sm whitespace-pre-wrap text-slate-300">{scene.location.description}</p></SilphDialog>}
   {error&&<p role="alert" className="text-xs text-amber-200">{error}</p>}{actionError&&<p role="alert" className="text-xs text-amber-200">{actionError}</p>}
   {entityNotice&&<p role="status" className="text-xs">{entityNotice}</p>}{entityRequest&&<button className={silphSecondary} disabled={!lootAllowed} onClick={()=>void interact(entityRequest)}>Ripeti la stessa interazione</button>}
   {stale&&<p className="text-xs text-amber-200">Dati non aggiornati · azioni sospese.</p>}
   {retry&&<div className="text-xs space-y-2"><p>Esito non confermato. Ripeti la stessa richiesta senza generarne una nuova.</p><button className={silphAction} disabled={busy||stale} onClick={()=>void send(retry)}>Ripeti richiesta</button></div>}
   {scene&&<>
     <div ref={stage} className={fixedLayout?'relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden':'grid min-w-0 grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1.85fr)_minmax(300px,1fr)]'}>
     {!module&&<section aria-label="Esplorazione" className={fixedLayout?"order-1 relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden":"min-w-0 order-1 space-y-2"}>
       <div className={fixedLayout?"absolute left-2 top-2 z-30 max-w-[calc(100%-4rem)] rounded-lg border border-slate-700 bg-slate-950/95 p-1 shadow-lg":"flex items-center justify-between"}>
        {!fixedLayout&&<h4 className="text-xs"><Compass className="inline size-4"/> Esplorazione</h4>}
        <div className="flex flex-wrap items-center gap-1 [&>button]:min-h-7 max-sm:[&>button]:!px-1"><button type="button" className={'silph-tasto-menu '+(!movement&&!goto?'silph-tasto-menu-attivo':'')} onClick={()=>{closePanel();setMovement(false);setGoto(null);}}><MousePointer2 className="inline size-3.5 mr-1 max-sm:hidden"/>Esplora</button><button type="button" className={'silph-tasto-menu '+(movement?'silph-tasto-menu-attivo':'')} disabled={!allowed||!scene.map} onClick={()=>{closePanel();setSquadOpen(false);setGoto(null);setMovement(true);}}>Sposta PG</button>
       <button ref={squadToggle} type="button" aria-expanded={squadOpen} aria-controls={squadOpen?squadId:undefined}
         className={'silph-tasto-menu inline-flex items-center gap-1 '+(squadOpen?'silph-tasto-menu-attivo':'')}
         onClick={()=>{closePanel();setSquadOpen(open=>!open);}}>
        <CircleDot aria-hidden="true" className="size-3.5"/>Squadra · {scene.squad.length}
        {outsideCount>0&&<><span aria-hidden="true" className="size-1.5 rounded-full bg-emerald-400"/>
          <span className="sr-only">, {outsideCount} fuori dalla Poké Ball</span></>}
        {squadOpen?<ChevronUp aria-hidden="true" className="size-3.5"/>:<ChevronDown aria-hidden="true" className="size-3.5"/>}
       </button>
       {fixedLayout&&<button type="button" className={'silph-tasto-menu '+(panelOpen&&!contextual?'silph-tasto-menu-attivo':'')} aria-expanded={panelOpen&&!contextual}
        onClick={()=>{setSquadOpen(false);setMovement(false);setGoto(null);setAnchor(null);setView('interactions');setPanelOpen(!panelOpen||contextual);}}>
        <PanelRight className="size-4"/><span className="max-sm:sr-only">Interazioni</span>
       </button>}
       {selectedPoint?.x!=null&&selectedPoint.y!=null&&<button type="button" title="Centra sull’elemento selezionato" className="silph-tasto-menu" onClick={()=>setFocusTarget({point:{x:selectedPoint.x!,y:selectedPoint.y!},nonce:Date.now()})}><LocateFixed className="inline size-3.5 mr-1 max-lg:mr-0"/><span className={fixedLayout?"max-lg:sr-only":""}>Centra selezione</span></button>}</div></div>
       <div aria-live="polite" className={goto||movement?"absolute bottom-2 left-2 z-30 max-w-[85%] rounded-lg bg-slate-950/95 p-2 text-xs text-cyan-200":"hidden"}>{goto?<span>{selected?'Seleziona la destinazione di '+(scene.squad.find(p=>p.pokemonId===goto.id)?.name??'Pokémon')+'.':'Scena aggiornata: scegli nuovamente il Pokémon.'} <button type="button" className="silph-tasto-menu" onClick={()=>setGoto(null)}>Annulla «Vai lì»</button></span>:movement?<span>Seleziona la destinazione del tuo personaggio. <button type="button" className="silph-tasto-menu" onClick={()=>setMovement(false)}>Annulla spostamento</button></span>:null}</div>
       <div className="flex min-h-0 flex-1 flex-col" onPointerDown={()=>{if(contextual)closePanel();}} onWheel={()=>{if(contextual)closePanel();}}>
       <PlayerLocationMap onMenu={fixedLayout?openMarker:undefined} fill={fixedLayout} client={client} scene={scene} selection={selection} focusTarget={focusTarget} onSelect={selectElement} onPoint={allowed&&(movement||!!selected)?target:undefined}/></div>
     </section>}
     {(!fixedLayout||panelOpen)&&<aside ref={sidebar} tabIndex={-1} aria-label={contextual?'Azioni sulla mappa':'Pannello operativo'}
       style={anchor?{left:'clamp(4px, '+anchor.x+'px, 100% - 21rem - 6px)',top:'clamp(4px, '+(anchor.y-32)+'px, 100% - min(27rem, 95%))'}:undefined}
       className={fixedLayout?'absolute z-40 flex min-h-0 flex-col gap-2 overflow-hidden rounded-xl border border-cyan-500/40 bg-slate-950 p-2 shadow-2xl outline-none [scrollbar-color:#155e75_#020617] max-md:!inset-x-1 max-md:!top-auto max-md:bottom-1 max-md:max-h-[65%] '+(contextual?'md:w-[21rem] md:max-h-[min(26rem,92%)]':'md:top-14 md:bottom-1 md:right-14 md:w-[23rem]'):"min-w-0 order-3 xl:order-2 space-y-3 rounded-xl border border-cyan-500/25 bg-slate-950 p-3 xl:max-h-[calc(62dvh+5rem)] xl:overflow-y-auto"}>
     <nav aria-label="Sezioni luogo" className="flex shrink-0 flex-wrap items-center gap-1">
       {contextual?<button className="silph-tasto-menu" onClick={()=>setAnchor(null)}><PanelRight className="size-3.5"/>Elenco completo</button>:<>{([['interactions','Interazioni',scene.pois.length+scene.presences.length+groundLoot.length],['access','Accessi',scene.links.length],['requests','Richieste',scene.requests.filter(r=>r.status==='pending').length]] as const).map(([id,label,count])=><button type="button" key={id} aria-pressed={view===id} className={'silph-tasto-menu '+(view===id?'silph-tasto-menu-attivo':'')} onClick={()=>{setView(id);}}>{label}{count?' ('+count+')':''}</button>)}</>}
       {fixedLayout&&<button type="button" className="silph-tasto-menu ml-auto" aria-label="Chiudi pannello" onClick={closePanel}><X className="size-4"/></button>}
     </nav>
     <div id={panelId} key={contextual?selection:view} className="min-h-0 space-y-2 overflow-y-auto overscroll-contain [overflow-wrap:anywhere]">
       <div hidden={!module&&view!=='interactions'} className="space-y-2">{scene.pois.filter(p=>showKey('poi'+p.id)).map(p=><article key={p.id} data-scene-key={'poi'+p.id} className={'rounded-xl border p-3 text-xs space-y-2 '+(selection==='poi'+p.id?'border-cyan-400 bg-cyan-950/20':'border-slate-700 bg-slate-900/70')} onClick={()=>setSelection('poi'+p.id)}><div className="flex gap-2 items-center"><LocationIcon category={p.entity?.category}/><div><span className="font-mono uppercase text-[9px] text-cyan-300">{categoryName(p.entity?.category)}</span><h4 className="font-bold text-sm"><button type="button" className="text-left" aria-pressed={selection==='poi'+p.id} onClick={()=>selectElement('poi'+p.id)}>{p.name}</button></h4></div></div>{p.stateLabel&&<div className="flex flex-wrap gap-1">{p.stateLabel.split(' · ').map((state,i)=><span key={i} className="rounded border border-slate-600 px-1.5 py-0.5 text-[10px] text-slate-300">{state}</span>)}</div>}{p.description&&<p className="whitespace-pre-wrap">{p.description}</p>}{!module&&p.entity?.category==='machine'&&p.entity.machineAvailability&&<div className="space-y-2">
 {p.entity.machineAvailability.panelReason&&<div className="flex flex-wrap items-center gap-2"><button type="button" className={silphSecondary} disabled><Cog className="size-4"/>Apri macchinario</button><span className="text-[11px] text-slate-400">{p.entity.machineAvailability.panelReason}</span></div>}
 {p.entity.machineAvailability.repairReason&&<div className="flex flex-wrap items-center gap-2"><button type="button" className={silphSecondary} disabled><Wrench className="size-4"/>REPAIR</button><span className="text-[11px] text-amber-200">{p.entity.machineAvailability.repairReason}</span></div>}
 </div>}{!module&&p.entity?.category==='container'&&(p.entity.containerAccessible?<button type="button" className={silphAction} disabled={!lootAllowed} onClick={()=>setContainer(p.id)}><PackageOpen className="size-4"/> Apri contenitore</button>:<p className="flex items-center gap-1 text-xs text-amber-300"><Lock className="size-3.5"/> Contenuto non accessibile</p>)}{!module&&p.entity?.category==='distribution'&&<button className={silphAction} disabled={!lootAllowed} onClick={()=>setDistribution({id:p.entity!.id,title:p.name})}>Apri distribuzione</button>}{p.entity?.category==='terminal'&&<div className="flex flex-wrap gap-2">
 {p.entity.interactions?.map(a=>{
   const type=a.type;
   if(type!=='ACCESS'&&type!=='NERO'&&type!=='PORYGON')return null;
   return <button key={type} type="button" className={type==='ACCESS'?silphAction:silphSecondary} disabled={!lootAllowed}
     onClick={()=>setTerminal({id:p.entity!.id,type})}>{type==='NERO'?'Modulo NERO':type==='PORYGON'?'Porygon · Accedi':'Apri terminale'}</button>;
 })}
 </div>}{p.entity?.interactions?.filter(a=>(p.entity?.category!=='terminal'||!['ACCESS','NERO','PORYGON'].includes(a.type))&&(!module||module===a.type)).map(a=>{const k=p.entity!.id+':'+a.type;const choice=entityChoices[k]??{};
 const slots=a.machinery?.elements.some(e=>e.type==='item_slot');
 const label=a.type===a.label?(a.type==='REPAIR'?(a.mode==='minigame'?'Avvia minigioco':a.mode==='test'?'Esegui prova':'Ripara'):a.type):a.type+' · '+a.label;return <div key={a.type} className="flex flex-wrap items-center gap-2 border-t border-slate-700/70 pt-2">
 {a.type==='REPAIR'&&!a.machinery&&<div className="flex items-center gap-1.5 text-xs font-mono text-amber-200"><Wrench className="size-3.5"/>REPAIR · {a.mode==='test'?'Prova':a.mode==='minigame'?'Minigioco':'Controlli / interazione'}</div>}
 {a.quantity>0&&!a.components?.length&&<p className="text-[11px] text-amber-200">Componente richiesto × {a.quantity} non disponibile in Borsa.</p>}
 {a.quantity>0&&!slots&&!!a.components?.length&&<select aria-label="Componente richiesto" className="w-full min-w-0 bg-slate-950 border border-slate-700 rounded p-1" value={choice.inventoryId??''} onChange={e=>setEntityChoices(old=>({...old,[k]:{...choice,inventoryId:e.target.value?Number(e.target.value):undefined}}))}><option value="">Componente × {a.quantity}</option>{a.components?.map(c=><option key={c.id} value={c.id}>{c.name} ({c.free})</option>)}</select>}
 {a.subject==='physical'&&<select aria-label="Soggetto fisico" className="bg-slate-950 border border-slate-700 rounded p-1" value={choice.pokemonId??''} onChange={e=>setEntityChoices(old=>({...old,[k]:{...choice,pokemonId:e.target.value?Number(e.target.value):undefined}}))}><option value="">PG</option>{scene.squad.filter(s=>s.mode==='follow'||s.mode==='stay').map(s=><option key={s.pokemonId} value={s.pokemonId}>{s.name??s.pokemonId}</option>)}</select>}
 {a.machinery?<PlayerMachinery compact title={p.name} actionType={a.type} config={a.machinery} components={a.components} inventoryId={choice.inventoryId} onSelectInventory={id=>setEntityChoices(old=>({...old,[k]:{...choice,inventoryId:id}}))} disabled={!lootAllowed||!!entityRequest} onSubmit={v=>interact({entityId:p.entity!.id,type:a.type,requestKey:crypto.randomUUID(),...(a.quantity>0?{inventoryId:choice.inventoryId}:{}),...(a.subject==='physical'?{pokemonId:choice.pokemonId}:{}),...v})}/>:a.mode==='test'&&a.pool?<EntityRollInput pool={a.pool} formula={a.formula} pokemonOptions={a.pokemonOptions} disabled={!lootAllowed||!!entityRequest||(a.quantity>0&&!a.components?.some(c=>c.id===choice.inventoryId))} label={label} onSubmit={roll=>void interact({entityId:p.entity!.id,type:a.type,requestKey:crypto.randomUUID(),...(a.quantity>0?{inventoryId:choice.inventoryId}:{}),...(a.subject==='physical'?{pokemonId:choice.pokemonId}:{}),roll})}/>:<button className={silphAction} disabled={!lootAllowed||!!entityRequest||(a.quantity>0&&!a.components?.some(c=>c.id===choice.inventoryId))} onClick={()=>void interact({entityId:p.entity!.id,type:a.type,requestKey:crypto.randomUUID(),...(a.quantity>0?{inventoryId:choice.inventoryId}:{}),...(a.subject==='physical'?{pokemonId:choice.pokemonId}:{})})}>{label}</button>}</div>;})}</article>)}
        {!module&&people.length>0&&<section className="space-y-2"><h4 className="text-xs font-mono uppercase text-cyan-200">Presenze</h4>{people.map(p=><article key={p.publicKey} data-scene-key={p.publicKey} className={'rounded-xl border '+(selection===p.publicKey?'border-cyan-400 bg-cyan-950/30':'border-slate-700 bg-slate-900/70')}><button type="button" aria-pressed={selection===p.publicKey} className="w-full flex items-center gap-3 p-2 text-left" onClick={()=>selectElement(p.publicKey)}><LocationPortrait client={client} path={p.visibility==='identified'?p.avatarUrl:undefined} label={p.label} kind={p.visibility==='identified'?p.subjectKind:undefined}/><span className="min-w-0 flex-1"><strong className="block text-xs break-words">{p.label}</strong><span className="text-[10px] text-slate-400">{p.visibility==='identified'?(p.subjectKind==='pg'?'Allenatore':p.subjectKind==='png'?'Personaggio':p.subjectKind==='pokemon'?'Pokémon':'Presenza'):'Presenza sconosciuta'}</span></span></button>{selection===p.publicKey&&p.visibility==='identified'&&p.subjectKind==='pokemon'&&!!scene.dexLevel&&<div className="px-2 pb-2"><button type="button" disabled={!dexAllowed} className="flex w-full items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-950/35 p-2 text-left text-rose-200 hover:bg-rose-950/70 disabled:opacity-40" onClick={()=>{if(dexAllowed)setDexPresence({key:p.publicKey,level:scene.dexLevel!,med:!!scene.dexMed});}}><ScanEye className="size-5 shrink-0 text-rose-400"/><span className="min-w-0 flex-1"><strong className="block text-xs">Analizza con DEX</strong><span className="block text-[10px] text-rose-300/80">Identificazione e profilo Pokémon</span></span><span className="shrink-0 text-[10px] font-mono">LV {scene.dexLevel}</span></button></div>}</article>)}</section>}
        {!module&&dexPresence&&dexAllowed&&dexTarget&&<LocationDex key={dexPresence.key+':'+dexPresence.level+':'+dexPresence.med} client={client} presenceKey={dexPresence.key} label={dexTarget.label} level={dexPresence.level} hasMed={dexPresence.med} onClose={()=>setDexPresence(null)} onRecorded={onDexRecorded}/>}

        {!module&&!scene.pois.length&&!scene.presences.length&&!(scene.loot??[]).length&&<p className="text-xs text-slate-400">Nessuna interazione disponibile.</p>}
        {!module&&showLoot.length>0&&<>
        <h4 className="text-xs font-mono uppercase text-cyan-200">Oggetti recuperabili</h4>{showLoot.map(l=><div key={l.id} data-scene-key={'loot'+l.id} onClick={()=>setSelection('loot'+l.id)} className={'flex flex-wrap justify-between items-center gap-2 rounded-xl border p-3 text-xs '+(selection==='loot'+l.id?'border-cyan-400 bg-cyan-950/20':'border-slate-700 bg-slate-900/70')}><span className="flex gap-2 items-center"><LocationIcon category="loot"/>{l.name} × {l.quantity}</span><button className={silphAction} disabled={!lootAllowed} onClick={()=>{if(scene.current)void send({requestKey:crypto.randomUUID(),type:'collect_loot',lootId:l.id,expectedPositionRevision:scene.current.positionRevision});}}>Richiedi raccolta</button></div>)}<p className="text-[10px] text-slate-400">La raccolta richiede sempre l'approvazione Master.</p></>}
       </div>
        {(!contextual||scene.links.some(showAccess))&&<div hidden={!contextual&&view!=='access'} className="space-y-2"><h4 className="text-sm font-bold">Accessi</h4>{scene.links.filter(showAccess).map(l=><div key={l.id} data-scene-key={'link'+l.id} onClick={()=>{if(!contextual)setSelection('link'+l.id);}} className={'flex flex-wrap justify-between gap-2 items-center rounded-xl border p-3 text-xs '+(selection==='link'+l.id?'border-cyan-400 bg-cyan-950/20':'border-slate-700 bg-slate-900/70')}><span><DoorOpen className="inline size-4 mr-1 text-cyan-300"/>{l.name}{l.destination?' → '+l.destination.name:''} · {l.accessDenied?'Richiede ACCESS LV '+l.minAccessLevel:l.accessState==='blocked'?'Bloccato':'Disponibile'}{!l.accessDenied&&l.minAccessLevel?' · ACCESS LV '+l.minAccessLevel:''}</span><button className={silphAction} disabled={!allowed||l.accessState!=='available'||l.accessDenied} onClick={()=>{if(scene.current)void send({requestKey:crypto.randomUUID(),type:'transfer',linkId:l.id,expectedPositionRevision:scene.current.positionRevision});}}>Attraversa</button></div>)}</div>}
     <div hidden={!module&&view!=='requests'} className="space-y-2"><h4 className="text-sm font-bold">Richieste</h4><div className={fixedLayout?"space-y-1":"space-y-1 max-h-48 overflow-auto"}>{scene.requests.map(r=><article key={r.id} className="rounded-xl border border-slate-700 bg-slate-900 p-2 text-xs space-y-1"><p className="font-bold">{typeText[r.type]} <span className="font-mono text-slate-400">#{r.id}</span></p><span className={'inline-block rounded border px-1.5 py-0.5 text-[10px] '+(r.status==='pending'?'border-amber-500/40 text-amber-200':r.status==='applied'?'border-emerald-500/40 text-emerald-200':r.status==='rejected'?'border-rose-500/40 text-rose-200':'border-slate-600 text-slate-400')}>{requestText[r.status]}</span>{r.publicMessage&&<p>{r.publicMessage}</p>}</article>)}</div>     {history.filter(o=>!module||o.type===module).filter(o=>o.status==='applied'&&o.result?.response).map(o=><div key={o.id} className="border border-slate-700 p-2 text-xs"><b>{o.result!.response!.title}</b><p>{o.result!.response!.description}</p><p>{o.result!.response!.telemetry}</p></div>)}</div>
     </div></aside>}
     {!module&&squadOpen&&<section id={squadId} aria-label="Squadra Pokémon" className={fixedLayout?"absolute bottom-1 left-1 z-30 max-h-[45%] max-w-[calc(100%-0.5rem)] overflow-auto rounded-xl border border-cyan-500/30 bg-slate-950/95 p-1.5 shadow-xl [scrollbar-color:#155e75_#020617]":"order-3 silph-container space-y-2 xl:col-span-2"}>
      <div className="flex justify-between gap-2 items-center mb-1 text-[11px] text-cyan-200"><h4 className="flex gap-2 items-center"><CircleDot className="size-4"/>Squadra Pokémon</h4><button type="button" className="silph-tasto-menu inline-flex items-center gap-1" onClick={()=>{setSquadOpen(false);squadToggle.current?.focus();}}><ChevronUp aria-hidden="true" className="size-3.5"/>Comprimi</button></div>
      <div className={fixedLayout?"flex min-w-0 gap-1 overflow-x-auto overscroll-contain [scrollbar-color:#155e75_#020617] [&>button]:w-36 [&>button]:shrink-0 [&>button]:!p-1 [&>button>span:first-child]:size-8":"grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2"}>{scene.squad.map(p=><button key={p.pokemonId} type="button" aria-pressed={squadSelection===p.pokemonId} className={'min-w-0 rounded-xl border p-2 text-left flex items-center gap-2 '+(squadSelection===p.pokemonId?'border-cyan-400 bg-cyan-950/40':'border-slate-700 bg-slate-900')} onClick={()=>{setSquadSelection(old=>old===p.pokemonId?null:p.pokemonId);if(p.publicKey&&scene.presences.some(m=>m.publicKey===p.publicKey))setSelection(p.publicKey);}}><LocationPortrait client={client} path={p.avatarUrl??undefined} label={p.name??'Pokémon'} kind="pokemon"/><span className="min-w-0"><strong className="block text-xs break-words">{p.name??'Pokémon '+p.pokemonId}</strong>{p.species&&<span className="block text-[10px] text-slate-400 truncate">{p.species}</span>}<span className="block text-[10px] font-mono text-cyan-200">{p.mode==='ball'?'In Poké Ball':p.mode==='follow'?'Segue':p.mode==='stay'?'Resta':'Non collocato'}</span></span></button>)}</div>
      {scene.squad.filter(p=>p.pokemonId===squadSelection).map(p=><div key={p.pokemonId} className="mt-1 flex flex-wrap gap-2 items-center text-xs"><strong>{p.name??'Pokémon '+p.pokemonId}</strong>{(p.mode==='ball'?['release'] as const:['follow','stay','goto','recall'] as const).map(c=><button key={c} className={silphSecondary} disabled={!allowed||p.positionRevision===null||p.mode===null||c===p.mode||(c==='goto'&&!scene.map)} onClick={()=>{if(c==='goto'){if(p.positionRevision!==null){setSquadOpen(false);setMovement(false);setGoto({id:p.pokemonId,revision:p.positionRevision,version:scene.version,mapId:scene.map?.id??null});}}else command(p,c);}}>{commandText[c]}</button>)}</div>)}
     </section>}
     </div>
     {!module&&openContainer&&scene.current&&!stale&&!scene.suspended&&<SilphDialog icon={PackageOpen} title={openContainer.name} subtitle="Contenitore · SILPH" wide onClose={()=>setContainer(null)}>
       <div className="space-y-2"><p className="text-xs text-slate-400">Seleziona un articolo da recuperare. Il Master deve approvare il prelievo.</p>
       {!(scene.loot??[]).some(l=>l.inContainer&&l.poiId===openContainer.id)&&<p className="rounded-lg border border-slate-700 bg-slate-950 p-4 text-sm text-slate-400">Il contenitore è vuoto.</p>}
       {(scene.loot??[]).filter(l=>l.inContainer&&l.poiId===openContainer.id).map(l=><article key={l.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-700 bg-slate-900 p-3"><EntityItemImage item={{name:l.name}}/><div className="min-w-0 flex-1"><strong className="block text-sm">{l.name}</strong><span className="text-xs font-mono text-cyan-200">Disponibili: {l.quantity}</span></div><button type="button" className={silphAction} disabled={!lootAllowed} onClick={()=>{if(scene.current)void send({requestKey:crypto.randomUUID(),type:'collect_loot',lootId:l.id,expectedPositionRevision:scene.current.positionRevision});}}>Richiedi prelievo × {l.quantity}</button></article>)}
       {notice&&<p role="status" className="text-xs text-cyan-200">{notice}</p>}{actionError&&<p role="alert" className="text-xs text-amber-200">{actionError}</p>}</div>
     </SilphDialog>}
     {distribution&&!scene.suspended&&!stale&&scene.current&&scene.pois.some(p=>p.entity?.id===distribution.id)&&<PlayerDistribution key={distribution.id} client={client} id={distribution.id} title={distribution.title} onClose={()=>setDistribution(null)} onChanged={()=>load(true)}/>}
     {challenge&&!scene.suspended&&!stale&&scene.pois.some(p=>p.entity?.id===challenge.entityId)&&<PuzzleAttempt key={challenge.value.operationId} client={client} initial={challenge.value} modal={!module} onClose={()=>setChallenge(null)}/>}
     {terminal!==null&&!scene.suspended&&!stale&&scene.pois.some(p=>p.entity?.id===terminal.id)&&<PlayerTerminal key={terminal.id+terminal.type} client={client} id={terminal.id} actionType={terminal.type} onClose={()=>setTerminal(null)}/>}
     {module&&!scene.pois.some(p=>p.entity?.interactions?.some(a=>a.type===module))&&<p className="text-xs">Nessun bersaglio contestuale disponibile. Le azioni narrative restano al Master.</p>}


   </>}
 </section>;
}
