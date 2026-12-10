import {DeviceHeaderButton} from '../../DeviceHeader';
import {useEffect,useRef,useState} from 'react';
import {CampaignSessionError,type BoundCampaignClient} from '../../../services/campaignSession';
import type {PlayerScene,LocationAction,ActionReceipt,Point,PokemonCommand,SquadPresence} from '../ts/contracts';
import {PlayerTerminal} from '../../entities/TerminalPanel';
import {PlayerDistribution} from '../../entities/distribution/PlayerDistribution';
import {EntityRollInput,type EntityRoll} from '../../entities/EntityRollInput';
import {PuzzleAttempt,type Challenge} from '../../entities/puzzles/PuzzleAttempt';
import {PlayerMachinery,type MachineInput} from '../../entities/MachineryPanel';
import {LocationMapViewport,type MapMarker} from './LocationMapViewport';
import {silphAction,silphSecondary} from '../../silphTheme';

const modeText={free:'Movimento libero',request:'Movimento su richiesta',locked:'Movimento bloccato'};
const commandText:Record<PokemonCommand,string>={release:'Esci dalla Poké Ball!',recall:'Rientra!',follow:'Seguimi!',stay:'Resta qui!',goto:'Vai lì!'};
const requestText={pending:'In attesa del Master',applied:'Applicata',rejected:'Rifiutata',cancelled:'Annullata'};
const typeText={move:'Movimento',transfer:'Accesso',pokemon_command:'Ordine Pokémon',collect_loot:'Raccolta oggetto'};
type Image={path:string;url:string};
function CurrentImage({client,scene,onPoint,busy}:{client:BoundCampaignClient;scene:PlayerScene;onPoint?:(p:Point)=>void;busy:boolean}){
 const path=scene.map?.imageUrl??null;
 const [image,setImage]=useState<Image|null>(null),[error,setError]=useState('');
 const [detail,setDetail]=useState<{key:string;label:string;description?:string|null}|null>(null);
 useEffect(()=>{let active=true;let url:string|null=null;setImage(null);setError('');if(path)void client.media(path).then(v=>{if(!active){client.releaseMedia(v);return;}url=v;setImage({path,url:v});}).catch(()=>{if(active)setError('Planimetria non disponibile.');});return()=>{active=false;if(url)client.releaseMedia(url);};},[client,path]);
 const markers:MapMarker[]=[];
 const {current,map}=scene;
 if(current?.x!=null&&current.y!=null)markers.push({key:'self',point:{x:current.x,y:current.y},label:'Tu',kind:'self',subjectKind:'pg',avatarUrl:scene.selfAvatarUrl,onSelect:()=>setDetail({key:'self',label:'Tu'})});
 for(const p of scene.presences)if(p.x!=null&&p.y!=null)markers.push({key:p.publicKey,point:{x:p.x,y:p.y},label:p.label,kind:'presence',...(p.visibility==='identified'?{avatarUrl:p.avatarUrl,subjectKind:p.subjectKind}:{}),onSelect:()=>setDetail({key:p.publicKey,label:p.label})});
 for(const p of scene.pois)if(p.x!=null&&p.y!=null)markers.push({key:'poi'+p.id,point:{x:p.x,y:p.y},label:p.name,kind:'poi',onSelect:()=>setDetail({key:'poi'+p.id,label:p.name,description:p.description})});
 for(const p of scene.links)if(p.x!=null&&p.y!=null)markers.push({key:'link'+p.id,point:{x:p.x,y:p.y},label:p.name,kind:'link',onSelect:()=>setDetail({key:'link'+p.id,label:p.name})});
 const detailAllowed=detail&&markers.some(m=>m.key===detail.key&&m.label===detail.label);
 const currentDescription=detail?.key.startsWith('poi')?scene.pois.find(p=>'poi'+p.id===detail.key)?.description:null;
 // Never reuse a previous scene image under a new authorized path.
 return <>{map&&image?.path===path&&current?.mapId===map.id?<div className="h-[min(60dvh,520px)] min-h-[300px]"><LocationMapViewport client={client} mapKey={String(map.id)} imageUrl={image.url} imageSize={{width:map.width,height:map.height}} markers={markers} center={markers.find(m=>m.kind==='self')?.point} onPoint={busy?undefined:onPoint}/></div>:map?<p className="text-xs">{error||'Caricamento planimetria autorizzata…'}</p>:<p className="text-xs">Nessuna planimetria disponibile.</p>}{detailAllowed&&<p className="text-xs">{detail.label}{currentDescription?' · '+currentDescription:''}</p>}</>;
}
export function PlayerLocationWorkspace({client,module}:{client:BoundCampaignClient;module?:string}){
 const [scene,setScene]=useState<PlayerScene|null>(null),[stale,setStale]=useState(true),[busy,setBusy]=useState(false),[refreshing,setRefreshing]=useState(false),[error,setError]=useState(''),[actionError,setActionError]=useState(''),[notice,setNotice]=useState(''),[goto,setGoto]=useState<{id:number;revision:number;version:string}|null>(null),[retry,setRetry]=useState<LocationAction|null>(null);
 const active=useRef(false),working=useRef(false),requestRef=useRef<LocationAction|null>(null);
 const load=async()=>{try{const next=await client.scoped<PlayerScene>('/api/locations/me');if(active.current){setScene(next);setStale(false);setError('');}}catch(e){if(active.current){setStale(true);setError(String(e));if(e instanceof CampaignSessionError&&[401,403,404,409].includes(e.status)){setScene(null);setGoto(null);setRetry(null);requestRef.current=null;}}}};
 const refresh=async()=>{if(working.current)return;working.current=true;setRefreshing(true);try{await load();}finally{working.current=false;if(active.current)setRefreshing(false);}};
 useEffect(()=>{active.current=true;void refresh();const t=window.setInterval(()=>{if(document.visibilityState==='visible')void refresh();},3000);const focus=()=>void refresh();window.addEventListener('focus',focus);return()=>{active.current=false;window.clearInterval(t);window.removeEventListener('focus',focus);};},[client]);
 const send=async(a:LocationAction)=>{
   if(working.current||!scene||stale)return;
   if(requestRef.current&&requestRef.current.requestKey!==a.requestKey)return;
   working.current=true;requestRef.current=a;setBusy(true);setRetry(null);setNotice('');setActionError('');
   try{const receipt=await client.scoped<ActionReceipt>('/api/locations/actions','POST',a);if(active.current){setNotice(requestText[receipt.status]);setGoto(null);}requestRef.current=null;}
   catch(e){if(active.current){setActionError(String(e));if(e instanceof CampaignSessionError&&e.status>=400&&e.status<500){requestRef.current=null;setRetry(null);}else setRetry(a);}}
   finally{await load();working.current=false;if(active.current)setBusy(false);}
 };
 const allowed=!!scene?.current&&!stale&&!busy&&!refreshing&&!retry&&!scene.suspended&&scene.movementMode!=='locked';
 const lootAllowed=!!scene?.current&&!stale&&!busy&&!refreshing&&!retry&&!scene.suspended;
 const [entityRequest,setEntityRequest]=useState<{entityId:number;type:string;requestKey:string;inventoryId?:number;pokemonId?:number;roll?:EntityRoll}&Partial<MachineInput>|null>(null);
 const [entityNotice,setEntityNotice]=useState('');
 const [view,setView]=useState<'interactions'|'squad'|'access'|'requests'>('interactions');
 const [terminal,setTerminal]=useState<{id:number;type:'ACCESS'|'NERO'}|null>(null);
 const [distribution,setDistribution]=useState<{id:number;title:string}|null>(null);
 const [history,setHistory]=useState<{id:number;type:string;status:string;result?:{response?:{title:string;description?:string;telemetry?:string}}}[]>([]);
 useEffect(()=>{let active=true;const load=()=>void client.scoped<{operations:typeof history}>('/api/entities/operations').then(r=>{if(active)setHistory(r.operations);}).catch(()=>{if(active)setHistory([]);});load();const t=window.setInterval(load,3000);return()=>{active=false;window.clearInterval(t);};},[client]);
 const [challenge,setChallenge]=useState<{entityId:number;value:Challenge}|null>(null);
 const [entityChoices,setEntityChoices]=useState<Record<string,{inventoryId?:number;pokemonId?:number}>>({});
 const interact=async(e:{entityId:number;type:string;requestKey:string;inventoryId?:number;pokemonId?:number;roll?:EntityRoll}&Partial<MachineInput>)=>{
   if(working.current||!lootAllowed)return;working.current=true;setBusy(true);setEntityRequest(e);setEntityNotice('');
   try{const r=await client.scoped<{challenge?:Challenge;operation:{status:string;result?:{successes:number;outcome:string}}}>('/api/entities/operations','POST',{action:'start',...e});setEntityRequest(null);if(r.challenge)setChallenge({entityId:e.entityId,value:r.challenge});setEntityNotice('Tentativo '+r.operation.status+(r.operation.result?(typeof r.operation.result.successes==='number'?' · '+r.operation.result.successes+' successi':' · '+r.operation.result.outcome):'')+' · decisione del Master');}
   catch(e){setEntityNotice(String(e));if(e instanceof CampaignSessionError&&e.status>=400&&e.status<500)setEntityRequest(null);}
   finally{await load();working.current=false;setBusy(false);}
 };
 const selected=goto&&goto.version===scene?.version?goto:null;
 const target=(p:Point)=>{if(!allowed||!scene?.map||!scene.current)return;
   if(goto&&!selected)return;
   const dest={mapId:scene.map.id,...p};
   if(selected)void send({requestKey:crypto.randomUUID(),type:'pokemon_command',command:'goto',pokemonId:selected.id,expectedPositionRevision:selected.revision,target:dest});
   else void send({requestKey:crypto.randomUUID(),type:'move',expectedPositionRevision:scene.current.positionRevision,target:dest});
 };
 const command=(p:SquadPresence,c:Exclude<PokemonCommand,'goto'>)=>{if(!allowed||p.positionRevision===null)return;setGoto(null);void send({requestKey:crypto.randomUUID(),type:'pokemon_command',pokemonId:p.pokemonId,command:c,expectedPositionRevision:p.positionRevision});};
 return <section className="silph-container space-y-3" aria-label="Luoghi giocatore">
   <div className="flex items-center justify-between gap-2"><h3 className="silph-titolo-container">{module??'Luoghi'} · {scene?.location?.name??'Posizione non disponibile'}</h3><DeviceHeaderButton kind="refresh" className={silphSecondary} disabled={busy} onClick={()=>void refresh()}>Aggiorna</DeviceHeaderButton></div>
   {error&&<p role="alert" className="text-xs text-amber-200">{error}</p>}{actionError&&<p role="alert" className="text-xs text-amber-200">{actionError}</p>}{notice&&<p role="status" className="text-xs text-cyan-200">{notice}</p>}
   {entityNotice&&<p role="status" className="text-xs">{entityNotice}</p>}{entityRequest&&<button className={silphSecondary} disabled={!lootAllowed} onClick={()=>void interact(entityRequest)}>Ripeti la stessa interazione</button>}
   {stale&&<p className="text-xs text-amber-200">Dati non aggiornati · azioni sospese.</p>}
   {retry&&<div className="text-xs space-y-2"><p>Esito non confermato. Ripeti la stessa richiesta senza generarne una nuova.</p><button className={silphAction} disabled={busy||stale||refreshing} onClick={()=>void send(retry)}>Ripeti richiesta</button></div>}
   {scene&&<>
     <p className="text-xs font-mono">{scene.suspended?'Esplorazione sospesa durante il combattimento':modeText[scene.movementMode]}</p>
     {scene.location?.description&&<p className="text-sm whitespace-pre-wrap">{scene.location.description}</p>}
     {goto&&<div className="flex flex-wrap gap-2 items-center text-xs"><span>{selected?'Seleziona un punto per il Pokémon, non per il PG.':'Scena aggiornata: scegli nuovamente il Pokémon.'}</span><button className={silphSecondary} onClick={()=>setGoto(null)}>Annulla «Vai lì»</button></div>}
     {!module&&<CurrentImage client={client} scene={scene} busy={!allowed||!!goto&&!selected} onPoint={target}/>}
     {!module&&<nav aria-label="Sezioni luogo" className="flex flex-wrap gap-1">{([['squad','Squadra'],['interactions','Interazioni'],['access','Accessi'],['requests','Richieste']] as const).map(([id,label])=><button type="button" key={id} aria-pressed={view===id} className={'silph-tasto-menu '+(view===id?'silph-tasto-menu-attivo':'')} onClick={()=>setView(id)}>{label}</button>)}</nav>}
     <div className="space-y-3">
       <div hidden={!module&&view!=='interactions'} className="space-y-2"><h4 className="text-sm font-bold">Presenze e punti di interesse</h4>{!module&&scene.presences.map(p=><p key={p.publicKey} className="text-xs">{p.label}</p>)}{scene.pois.filter(p=>!module||p.entity?.interactions?.some(a=>a.type===module)).map(p=><div key={p.id} className="rounded border border-slate-800 p-2 text-xs"><p className="font-bold">{p.name}{p.stateLabel?' · '+p.stateLabel:''}</p>{p.description&&<p className="whitespace-pre-wrap">{p.description}</p>}{!module&&p.entity?.category==='distribution'&&<button className={silphAction} disabled={!lootAllowed} onClick={()=>setDistribution({id:p.entity!.id,title:p.name})}>Apri distribuzione</button>}{p.entity?.category==='terminal'&&p.entity.interactions?.filter(a=>['ACCESS','NERO'].includes(a.type)&&(!module||module===a.type)).map(a=><button key={a.type} className={silphAction} disabled={!lootAllowed} onClick={()=>setTerminal({id:p.entity!.id,type:a.type as 'ACCESS'|'NERO'})}>{a.type} · Apri terminale</button>)}{p.entity?.interactions?.filter(a=>(p.entity?.category!=='terminal'||!['ACCESS','NERO'].includes(a.type))&&(!module||module===a.type)).map(a=>{const k=p.entity!.id+':'+a.type;const choice=entityChoices[k]??{};return <div key={a.type} className="space-y-1">
 {a.quantity>0&&<select aria-label="Componente richiesto" className="bg-slate-950 border border-slate-700 rounded p-1" value={choice.inventoryId??''} onChange={e=>setEntityChoices(old=>({...old,[k]:{...choice,inventoryId:e.target.value?Number(e.target.value):undefined}}))}><option value="">Componente × {a.quantity}</option>{a.components?.map(c=><option key={c.id} value={c.id}>{c.name} ({c.free})</option>)}</select>}
 {a.subject==='physical'&&<select aria-label="Soggetto fisico" className="bg-slate-950 border border-slate-700 rounded p-1" value={choice.pokemonId??''} onChange={e=>setEntityChoices(old=>({...old,[k]:{...choice,pokemonId:e.target.value?Number(e.target.value):undefined}}))}><option value="">PG</option>{scene.squad.filter(s=>s.mode==='follow'||s.mode==='stay').map(s=><option key={s.pokemonId} value={s.pokemonId}>{s.name??s.pokemonId}</option>)}</select>}
 {a.machinery?<PlayerMachinery config={a.machinery} disabled={!lootAllowed||!!entityRequest||(a.quantity>0&&!a.components?.some(c=>c.id===choice.inventoryId))} onSubmit={v=>void interact({entityId:p.entity!.id,type:a.type,requestKey:crypto.randomUUID(),...(a.quantity>0?{inventoryId:choice.inventoryId}:{}),...v})}/>:a.mode==='test'&&a.pool?<EntityRollInput pool={a.pool} disabled={!lootAllowed||!!entityRequest||(a.quantity>0&&!a.components?.some(c=>c.id===choice.inventoryId))} label={a.type+' · '+a.label} onSubmit={roll=>void interact({entityId:p.entity!.id,type:a.type,requestKey:crypto.randomUUID(),...(a.quantity>0?{inventoryId:choice.inventoryId}:{}),...(a.subject==='physical'?{pokemonId:choice.pokemonId}:{}),roll})}/>:<button className={silphAction} disabled={!lootAllowed||!!entityRequest||(a.quantity>0&&!a.components?.some(c=>c.id===choice.inventoryId))} onClick={()=>void interact({entityId:p.entity!.id,type:a.type,requestKey:crypto.randomUUID(),...(a.quantity>0?{inventoryId:choice.inventoryId}:{}),...(a.subject==='physical'?{pokemonId:choice.pokemonId}:{})})}>{a.type} · {a.label}</button>}</div>;})}</div>)}
        {!module&&<>
        <h4 className="text-sm font-bold">Oggetti</h4>{(scene.loot??[]).map(l=><div key={l.id} className="flex flex-wrap justify-between items-center gap-1 text-xs"><span>{l.name} × {l.quantity}</span><button className={silphAction} disabled={!lootAllowed} onClick={()=>{if(scene.current)void send({requestKey:crypto.randomUUID(),type:'collect_loot',lootId:l.id,expectedPositionRevision:scene.current.positionRevision});}}>Richiedi raccolta</button></div>)}<p className="text-[10px] text-slate-400">La raccolta richiede sempre l'approvazione Master.</p></>}
       </div>
        {!module&&<div hidden={view!=='access'} className="space-y-2"><h4 className="text-sm font-bold">Accessi</h4>{scene.links.map(l=><div key={l.id} className="flex flex-wrap justify-between gap-1 items-center text-xs"><span>{l.name} · {l.accessDenied?'Richiede ACCESS LV '+l.minAccessLevel:l.accessState==='blocked'?'Bloccato':'Disponibile'}{!l.accessDenied&&l.minAccessLevel?' · ACCESS LV '+l.minAccessLevel:''}</span><button className={silphAction} disabled={!allowed||l.accessState!=='available'} onClick={()=>{if(scene.current)void send({requestKey:crypto.randomUUID(),type:'transfer',linkId:l.id,expectedPositionRevision:scene.current.positionRevision});}}>Attraversa</button></div>)}</div>}
       {!module&&<div hidden={view!=='squad'} className="space-y-2"><h4 className="text-sm font-bold">Squadra Pokémon</h4>{scene.squad.map(p=><article key={p.pokemonId} className="rounded border border-slate-800 p-2 text-xs space-y-1"><p className="font-bold">{p.name??'Pokémon '+p.pokemonId} · {p.mode==='ball'?'In Poké Ball':p.mode==='follow'?'Segue':p.mode==='stay'?'Resta':'Non collocato'}</p><div className="flex flex-wrap gap-1">{(['release','recall','follow','stay','goto'] as const).map(c=><button key={c} className={silphSecondary} disabled={!allowed||p.positionRevision===null||p.mode===null||(c==='release'?p.mode!=='ball':p.mode==='ball')||(c==='goto'&&!scene.map)} onClick={()=>{if(c==='goto'){if(p.positionRevision!==null)setGoto({id:p.pokemonId,revision:p.positionRevision,version:scene.version});}else command(p,c);}}>{commandText[c]}</button>)}</div></article>)}</div>}
     </div>
     {distribution&&!scene.suspended&&!stale&&scene.current&&scene.pois.some(p=>p.entity?.id===distribution.id)&&<PlayerDistribution key={distribution.id} client={client} id={distribution.id} title={distribution.title} onClose={()=>setDistribution(null)} onChanged={load}/>}
     {challenge&&!scene.suspended&&!stale&&scene.pois.some(p=>p.entity?.id===challenge.entityId)&&<PuzzleAttempt key={challenge.value.operationId} client={client} initial={challenge.value} onClose={()=>setChallenge(null)}/>}
     {terminal!==null&&!scene.suspended&&!stale&&scene.pois.some(p=>p.entity?.id===terminal.id)&&<PlayerTerminal key={terminal.id+terminal.type} client={client} id={terminal.id} actionType={terminal.type} onClose={()=>setTerminal(null)}/>}
     {module&&!scene.pois.some(p=>p.entity?.interactions?.some(a=>a.type===module))&&<p className="text-xs">Nessun bersaglio contestuale disponibile. Le azioni narrative restano al Master.</p>}
     {history.filter(o=>!module||o.type===module).filter(o=>o.status==='applied'&&o.result?.response).map(o=><div key={o.id} className="border border-slate-700 p-2 text-xs"><b>{o.result!.response!.title}</b><p>{o.result!.response!.description}</p><p>{o.result!.response!.telemetry}</p></div>)}
     <div hidden={!module&&view!=='requests'} className="space-y-2"><h4 className="text-sm font-bold">Richieste</h4><div className="space-y-1 max-h-48 overflow-auto">{scene.requests.map(r=><p key={r.id} className="text-xs">{typeText[r.type]} · {requestText[r.status]}</p>)}</div></div>
   </>}
 </section>;
}
