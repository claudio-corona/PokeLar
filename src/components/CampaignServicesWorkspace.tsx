import {useCallback,useEffect,useRef,useState} from 'react';
import type {BoundCampaignClient,Membership} from '../services/campaignSession';
import type {AdminTrainerListRow,ArchiveDocumentEntry,BorsaItem,CloudTrainerBundle,ComMessageEntry} from '../types/pokelar';
import type {CloudMasterBootstrap} from '../services/cloudDbClient';
import {MasterComEditor} from './MasterComEditor';
import {ComMessageList} from './ComMessageList';
import {CampaignTimePanel} from './CampaignTime';
import {MasterFreeRoll,MasterPrivateNotes} from './MasterPrivateWorkspace';
import {MasterLocationArchive} from './locations/react/MasterLocationArchive';
import {MasterLocationLive} from './locations/react/MasterLocationLive';
import {MasterEntities} from './MasterEntities';
import {PlayerLocationWorkspace} from './locations/react/PlayerLocationWorkspace';
import {CameraWorkspace} from './entities/CameraWorkspace';
import {MapHistoryWorkspace} from './locations/react/MapHistoryWorkspace';
import {masterField} from './MasterRecordFields';
import {silphAction,silphSecondary} from './silphTheme';
import {ActivitiesWorkspace} from './ActivitiesWorkspace';
import {BorsaTouchScreen} from './touchscreen/BorsaTouchScreen';
import {BattleControl} from './battle/BattleControl';
import {BattleAbilitySelection} from './battle/BattleAbilitySelection';
import {BattleBoard} from './battle/BattleBoard';
import {BattlePlayer} from './battle/BattlePlayer';
import {BattleHeaderCard,BattleLog} from './battle/BattleView';
import {BattleWillControls} from './battle/BattleWill';
import type {Battle} from './battle/battleModel';

type ModuleTab='ACCESS'|'REPAIR'|'SCAN'|'TRACE'|'NERO'|'CAMERA';
type Tab=ModuleTab|'Combattimenti'|'Borsa'|'COM'|'ARCHIVE'|'Enciclopedie'|'Tempo'|'Tiri'|'Appunti'|'Luoghi'|'Luoghi Live'|'MAP'|'Entità'|'Attività Secondarie';
export default function CampaignServicesWorkspace({client,membership,onNotesDirty}:{client:BoundCampaignClient;membership:Membership;onNotesDirty?:(dirty:boolean)=>void}){
  const [tab,setTab]=useState<Tab|null>(null);
  const [dirty,setDirty]=useState(false);
  const request=useCallback(<T,>(path:string,method:'GET'|'POST'|'PUT'='GET',body?:unknown)=>client.scoped<T>(path,method,body),[client]);
  const reportDirty=useCallback((value:boolean)=>{setDirty(value);onNotesDirty?.(value);},[onNotesDirty]);
  const master=membership.role==='master',readOnly=membership.status==='archived';
  const [hasMap,setHasMap]=useState(false);
  const [modules,setModules]=useState<ModuleTab[]>([]);
  useEffect(()=>{if(master)return;let active=true;const load=()=>void client.scoped<{modules:{moduleId:string;equippedSlot:number|null;enabled:boolean}[]}>('/api/trainers/me/modules').then(r=>{if(active)setModules(r.modules.filter(m=>m.enabled&&m.equippedSlot!==null&&m.equippedSlot>=1&&m.equippedSlot<=3).map(m=>m.moduleId==='ROCKET'?'NERO':m.moduleId).filter((m):m is ModuleTab=>['REPAIR','SCAN','TRACE','NERO','CAMERA'].includes(m)));}).catch(()=>{if(active)setModules([]);});load();const t=window.setInterval(load,5000);return()=>{active=false;window.clearInterval(t);};},[client,master]);
  const [device,setDevice]=useState<{ready:boolean;batteryPercent:number|null;accessLevel:number|null}|null>(null);
  useEffect(()=>{if(master)return;let active=true,running=false;const check=async()=>{if(running)return;running=true;try{const d=await client.scoped<{ready:boolean;batteryPercent:number|null;accessLevel:number|null}>('/api/trainers/me/device');if(active)setDevice(d);}catch{if(active)setDevice(null);}finally{running=false;}};void check();const timer=window.setInterval(check,5000);return()=>{active=false;window.clearInterval(timer);};},[client,master]);
  const off=!master&&device?.ready===true&&device.batteryPercent===0;
  const moduleTabs:ModuleTab[]=!master&&!off&&device?.ready&&device.batteryPercent!==null&&device.batteryPercent>0?[...(device.accessLevel!==null?['ACCESS' as const]:[]),...modules]:[];
  useEffect(()=>{if(tab&&(off&&(tab==='COM'||tab==='MAP')||['ACCESS','REPAIR','SCAN','TRACE','NERO','CAMERA'].includes(tab)&&!moduleTabs.includes(tab as ModuleTab)))setTab(null);},[off,tab,moduleTabs.join(',')]);
  useEffect(()=>{if(master)return;let active=true;const check=()=>void client.scoped<{equipped:boolean}>('/api/locations/map-history').then(r=>{if(active)setHasMap(r.equipped);}).catch(()=>{if(active)setHasMap(false);});check();const timer=window.setInterval(check,15000);return()=>{active=false;window.clearInterval(timer);};},[client,master]);
  return <section className="silph-container space-y-2">
    <h3 className="silph-titolo-container">Servizi della campagna</h3>
    {!master&&device?.ready&&<p className="text-xs font-mono"><span className={device.batteryPercent==null||off?'text-slate-400':device.batteryPercent<=15?'text-red-400':device.batteryPercent<=30?'text-yellow-400':'text-emerald-400'}>{off?'PokéLar spento · ': 'Batteria · '}{device.batteryPercent==null?'Non disponibile':device.batteryPercent+'%'}</span>{device.accessLevel!=null&&<> · ACCESS LV {device.accessLevel}</>}</p>}
    <div className="flex flex-wrap gap-2">{(['COM','ARCHIVE','Enciclopedie','Attività Secondarie','Combattimenti',...(master?['Tempo','Tiri','Appunti','Luoghi','Luoghi Live','Entità']:['Luoghi',...(hasMap?['MAP']:[]),...moduleTabs,'Borsa'])] as Tab[]).filter(t=>!off||(t!=='COM'&&t!=='MAP')).map(t=>
      <button key={t} className={'silph-tasto-menu '+(tab===t?'silph-tasto-menu-attivo':'')} aria-pressed={tab===t} onClick={()=>{if(dirty&&!window.confirm('Modifiche non salvate. Abbandonare la bozza?'))return;reportDirty(false);setTab(tab===t?null:t);}}>{t}</button>)}</div>
    {tab==='Combattimenti'&&(master?<CampaignBattleMaster client={client} readOnly={readOnly}/>:<CampaignBattlePlayer client={client}/>)}
    {tab==='Borsa'&&!master&&<CampaignBorsa client={client} trainerId={membership.trainerId!} onBack={()=>setTab(null)}/>}
    {tab==='COM'&&!off&&(master?<MasterCom client={client} readOnly={readOnly}/>:<PlayerCom client={client} trainerId={membership.trainerId!}/>)}
    {tab==='ARCHIVE'&&<Archive client={client} master={master} readOnly={readOnly}/>}
    {tab==='Enciclopedie'&&<Catalog client={client}/>}
    {tab==='Attività Secondarie'&&<ActivitiesWorkspace client={client} membership={membership}/>}
    {tab==='Tempo'&&master&&<CampaignTimePanel client={client} readOnly={readOnly}/>}
    {tab==='Tiri'&&master&&<MasterFreeRoll request={request} readOnly={readOnly}/>}
    {tab==='Appunti'&&master&&<MasterPrivateNotes request={request} readOnly={readOnly} onDirty={reportDirty}/>}
    {tab==='Luoghi'&&(master?<MasterLocationArchive client={client} readOnly={readOnly} onDirty={reportDirty}/>:<PlayerLocationWorkspace client={client}/>)}
    {!master&&tab&&moduleTabs.includes(tab as ModuleTab)&&tab!=='CAMERA'&&<PlayerLocationWorkspace key={tab} client={client} module={tab}/>}
    {tab==='CAMERA'&&moduleTabs.includes('CAMERA')&&<CameraWorkspace client={client}/>}
    {tab==='MAP'&&!master&&!off&&hasMap&&<MapHistoryWorkspace client={client}/>}
    {tab==='Entità'&&master&&<MasterEntities client={client} readOnly={readOnly} onDirty={reportDirty}/>}
    {tab==='Luoghi Live'&&master&&<MasterLocationLive client={client} readOnly={readOnly} onDirty={reportDirty}/>}
  </section>;
}
function CampaignBattleMaster({client,readOnly}:{client:BoundCampaignClient;readOnly:boolean}){
  const [trainers,setTrainers]=useState<AdminTrainerListRow[]>();
  const [error,setError]=useState('');
  useEffect(()=>{
    let live=true;
    void client.scoped<{trainers:AdminTrainerListRow[]}>('/api/admin/trainers')
      .then(result=>{if(live)setTrainers(result.trainers.map(row=>({...row,id:Number(row.id)})));})
      .catch(reason=>{if(live)setError(String(reason));});
    return()=>{live=false;};
  },[client]);
  if(error)return <p role="alert">{error}</p>;
  if(!trainers)return <p role="status">Caricamento combattimenti…</p>;
  return <section aria-label="Battle Organizer"><BattleControl trainers={trainers} campaignClient={client} readOnly={readOnly}/></section>;
}
function CampaignBattlePlayer({client}:{client:BoundCampaignClient}){
  const [battle,setBattle]=useState<Battle|null>();
  const [error,setError]=useState('');
  const [actionError,setActionError]=useState('');
  const [busy,setBusy]=useState(false);
  const [selected,setSelected]=useState<string>();
  const lastAction=useRef<{intent:string;requestId:string;revision:number}|null>(null);
  const pending=useRef(false);
  useEffect(()=>{
    let live=true;
    let timer:number;
    let version='';
    const refresh=async()=>{
      try{
        const result=await client.scoped<{battle?:Battle|null;unchanged?:boolean}>(`/api/battle/me?version=${version}`);
        if(!live)return;
        if(!result.unchanged){
          const next=result.battle??null;
          version=next?`${next.id}-${next.revision}`:'';
          setBattle(next);
        }
        setError('');
      }catch(reason){
        if(!live)return;
        version='';
        setBattle(undefined);
        setError(String(reason));
      }finally{
        if(live)timer=window.setTimeout(refresh,4000);
      }
    };
    void refresh();
    return()=>{live=false;window.clearTimeout(timer);};
  },[client]);
  if(error)return <p role="alert">{error}</p>;
  if(battle===undefined)return <p role="status">Caricamento combattimenti…</p>;
  if(!battle)return <p>Nessun combattimento in corso.</p>;
  if(battle.status!=='draft'&&battle.state.unavailableDomains?.includes('advancedCombat')){
    return <section aria-label="Combattimento del giocatore">
      <BattlePlayer key={battle.id} battle={battle} campaignClient={client} installed={[]} onModule={()=>{}}/>
    </section>;
  }
  const focused=battle.state.participants.find(entry=>entry.own&&entry.key===(selected??battle.state.activeKey));
  const execute=async(action:string,body:Record<string,unknown>)=>{
    if(pending.current)return false;
    pending.current=true;
    setBusy(true);
    setActionError('');
    const intent=JSON.stringify([battle.id,action,body]);
    if(lastAction.current?.intent!==intent){
      lastAction.current={intent,requestId:crypto.randomUUID(),revision:battle.revision};
    }
    try{
      await client.scoped(`/api/battle/${battle.id}`,'POST',{
        ...body,action,requestId:lastAction.current.requestId,expectedRevision:lastAction.current.revision,
      });
      lastAction.current=null;
      return true;
    }catch(reason){
      setActionError(String(reason));
      return false;
    }finally{
      pending.current=false;
      setBusy(false);
    }
  };
  return <section aria-label="Combattimento del giocatore" className="space-y-3">
    <BattleHeaderCard battle={battle}/>
    {actionError&&<p role="alert">{actionError}</p>}
    <BattleAbilitySelection battle={battle} busy={busy} execute={execute} player/>
    <BattleBoard battle={battle} selected={selected} onSelect={entry=>setSelected(entry.key)}/>
    {focused&&<BattleWillControls combatant={focused} active={battle.status==='active'} busy={busy} execute={execute}/>}
    <BattleLog battle={battle}/>
  </section>;
}
function CampaignBorsa({client,trainerId,onBack}:{client:BoundCampaignClient;trainerId:string;onBack:()=>void}){
  const [bundle,setBundle]=useState<CloudTrainerBundle|null>(null);
  const [catalog,setCatalog]=useState<CloudMasterBootstrap['encyclopedias']['items']>();
  const [error,setError]=useState('');
  const live=useRef(false);
  const refresh=useCallback(async()=>{
    const result=await client.scoped<{trainer:CloudTrainerBundle|null}>('/api/trainers/me');
    if(!result.trainer||String(result.trainer.trainerId)!==trainerId)throw new Error('Borsa non disponibile.');
    if(live.current)setBundle(result.trainer);
  },[client,trainerId]);
  const refreshCatalog=useCallback(async()=>{
    const response=await client.scoped<CloudMasterBootstrap>('/api/master/bootstrap');
    if(live.current)setCatalog(response.encyclopedias.items);
  },[client]);
  useEffect(()=>{
    live.current=true;
    void refresh().catch(reason=>{if(live.current)setError(String(reason));});
    return()=>{live.current=false;};
  },[refresh]);
  if(error)return <p role="alert">{error}</p>;
  if(!bundle)return <p role="status">Caricamento Borsa…</p>;
  const adjust=async(change:Record<string,unknown>)=>{
    if(!bundle.inventorySnapshotToken)throw new Error('Aggiorna la Borsa prima di modificarla.');
    await client.scoped('/api/trainers/me/inventory/adjust','POST',{
      ...change,expectedTrainerId:bundle.trainerId,expectedInventoryToken:bundle.inventorySnapshotToken,
    });
    await refresh();
  };
  return <BorsaTouchScreen campaignClient={client} onBack={onBack} trainerStatus={bundle.trainerStatus}
    items={bundle.borsaItems} pokemon={bundle.members} masterEncyclopediaItems={catalog}
    onRefreshBorsa={refresh} onRefreshMasterEncyclopedias={refreshCatalog}
    onAdjustQuantity={(item,quantity)=>adjust({action:quantity?'upsert':'delete',dbId:item.dbId,quantity})}
    onAddCatalogItem={(item,quantity,section:BorsaItem['section'])=>adjust({itemId:item.dbId,name:item.name,quantity,section})}/>;
}
function MasterCom({client,readOnly}:{client:BoundCampaignClient;readOnly:boolean}){
  const [trainers,setTrainers]=useState<AdminTrainerListRow[]|null>(null),[error,setError]=useState('');
  useEffect(()=>{let live=true;void client.scoped<{trainers:AdminTrainerListRow[]}>('/api/admin/trainers').then(v=>{if(live)setTrainers(v.trainers.map(t=>({...t,id:Number(t.id)})));}).catch(e=>{if(live)setError(String(e));});return()=>{live=false;};},[client]);
  return error?<p role="alert">{error}</p>:trainers?<MasterComEditor trainers={trainers} client={client} readOnly={readOnly}/>:<p>Caricamento destinatari…</p>;
}
function PlayerCom({client,trainerId}:{client:BoundCampaignClient;trainerId:string}){
  const [messages,setMessages]=useState<ComMessageEntry[]>([]),[peers,setPeers]=useState<{id:number;name:string}[]>([]);
  const [recipient,setRecipient]=useState('base'),[message,setMessage]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[loaded,setLoaded]=useState(false);
  const live=useRef(true),working=useRef(false);
  useEffect(()=>{live.current=true;void refresh();return()=>{live.current=false;};},[client]);
  async function run(fn:()=>Promise<void>){if(working.current)return;working.current=true;setBusy(true);setError('');try{await fn();}catch(e){if(live.current)setError(String(e));}finally{working.current=false;if(live.current)setBusy(false);}}
  async function load(){const [m,p]=await Promise.all([client.scoped<{messages:ComMessageEntry[]}>('/api/com/messages'),client.scoped<{peers:{id:number;name:string}[]}>('/api/trainers/peers')]);if(live.current){setMessages(m.messages);setPeers(p.peers.filter(t=>String(t.id)!==trainerId));setLoaded(true);}}
  async function refresh(){await run(load);}
  const unread=messages.filter(m=>String(m.recipient_trainer_id)===trainerId&&!Number(m.recipient_has_read)).map(m=>Number(m.id));
  return <div className="space-y-2">
    {error&&<p role="alert">{error}</p>}
    <button className={silphSecondary} disabled={busy} onClick={()=>void refresh()}>Aggiorna COM</button>
    {loaded&&<>
      <form className="space-y-2" onSubmit={e=>{e.preventDefault();if(!message.trim())return;void run(async()=>{
        await client.scoped('/api/com/messages','POST',{message:message.trim(),...(recipient==='base'?{recipientIsBase:true}:{recipientTrainerId:Number(recipient)})});
        if(live.current){setMessage('');await load();}
      });}}>
        <label className="block text-sm">Destinatario<select className={masterField} value={recipient} disabled={busy} onChange={e=>setRecipient(e.target.value)}><option value="base">Campo Base</option>{peers.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label className="block text-sm">Messaggio<textarea className={masterField} maxLength={4000} value={message} disabled={busy} onChange={e=>setMessage(e.target.value)}/></label>
        <button className={silphAction} disabled={busy||!message.trim()} type="submit">Invia COM</button>
      </form>
      {unread.length>0&&<button className={silphSecondary} disabled={busy} onClick={()=>void run(async()=>{await client.scoped('/api/com/messages/read','POST',{messageIds:unread});if(live.current)await load();})}>Segna come letti ({unread.length})</button>}
      <ComMessageList messages={messages} busy={busy}/>
    </>}
  </div>;
}
function Archive({client,master,readOnly}:{client:BoundCampaignClient;master:boolean;readOnly:boolean}){
  const [docs,setDocs]=useState<ArchiveDocumentEntry[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false),[selected,setSelected]=useState<number|null>(null);
  const [file,setFile]=useState<File|null>(null),[title,setTitle]=useState(''),[url,setUrl]=useState<string|null>(null);
  const live=useRef(true),working=useRef(false),blob=useRef<string|null>(null);
  const release=()=>{if(blob.current)client.releaseMedia(blob.current);blob.current=null;};
  useEffect(()=>{live.current=true;void run(load);return()=>{live.current=false;release();};},[client]);
  async function run(fn:()=>Promise<void>){if(working.current)return;working.current=true;setBusy(true);setError('');try{await fn();}catch(e){if(live.current)setError(String(e));}finally{working.current=false;if(live.current)setBusy(false);}}
  async function load(){release();setUrl(null);setSelected(null);setDocs([]);const v=await client.scoped<{documents:ArchiveDocumentEntry[]}>(master?'/api/admin/archive':'/api/archive/my');if(live.current)setDocs(v.documents);}
  const doc=docs.find(d=>d.id===selected);
  return <div className="space-y-2">
    {error&&<p role="alert">{error}</p>}
    <button className={silphSecondary} disabled={busy} onClick={()=>void run(load)}>Aggiorna archivio</button>
    {!docs.length&&!busy&&<p className="text-xs">Nessun documento disponibile.</p>}
    {docs.map(d=><button key={d.id} className="silph-tasto-menu w-full text-left break-words" disabled={busy} onClick={()=>{release();setUrl(null);setSelected(d.id);}}>{d.title}</button>)}
    {doc&&<div className="silph-container space-y-2">
      <h4 className="break-words">{doc.title}</h4>
      {doc.description&&<p className="whitespace-pre-wrap break-words">{doc.description}</p>}
      {doc.contentText&&<p className="whitespace-pre-wrap break-words">{doc.contentText}</p>}
      {(doc.hasLocalFile||doc.fileUrl)&&<button className={silphSecondary} disabled={busy} onClick={()=>void run(async()=>{release();setUrl(null);const result=await client.archiveFile(doc.id,master);if(!live.current){client.releaseMedia(result);return;}blob.current=result;setUrl(result);})}>Prepara download autorizzato</button>}
      {url&&<a className="underline break-words" href={url} download={doc.originalFilename||doc.title}>Scarica documento</a>}
    </div>}
    {master&&!readOnly&&<form className="space-y-2" onSubmit={e=>{e.preventDefault();if(!file||!title.trim())return;void run(async()=>{
      const asset=await client.upload('/api/admin/upload',file,'archive_doc');
      if(!live.current)return;
      // The upload is never automatically repeated; document permissions are explicit.
      await client.scoped('/api/admin/archive','POST',{title:title.trim(),category:file.type==='application/pdf'?'pdf':file.type.startsWith('image/')?'image':'other',assetId:asset.id,assignedTrainerIds:[]});
      if(live.current){setFile(null);setTitle('');await load();}
    });}}>
      <label className="block text-sm">Titolo documento<input className={masterField} value={title} disabled={busy} onChange={e=>setTitle(e.target.value)}/></label>
      <label className="block text-sm">File privato<input type="file" className="block max-w-full" accept="application/pdf,image/png,image/jpeg,image/webp,image/gif,text/plain" disabled={busy} onChange={e=>setFile(e.target.files?.[0]??null)}/></label>
      <p className="text-xs">Il documento viene creato senza assegnazioni ai PG.</p>
      <button className={silphAction} disabled={busy||!file||!title.trim()} type="submit">Carica documento</button>
    </form>}
  </div>;
}
function Catalog({client}:{client:BoundCampaignClient}){
  const [catalog,setCatalog]=useState<CloudMasterBootstrap['encyclopedias']|null>(null),[error,setError]=useState(''),[query,setQuery]=useState('');
  const [kind,setKind]=useState<'species'|'natures'|'moves'|'abilities'|'items'>('items');
  useEffect(()=>{let live=true;void client.scoped<CloudMasterBootstrap>('/api/master/bootstrap').then(v=>{if(live)setCatalog(v.encyclopedias);}).catch(e=>{if(live)setError(String(e));});return()=>{live=false;};},[client]);
  const rows=(catalog?.[kind]??[]).filter(r=>r.name.toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="space-y-2">{error&&<p role="alert">{error}</p>}
    {catalog&&<>
      <label className="block text-sm">Catalogo<select className={masterField} value={kind} onChange={e=>{setKind(e.target.value as typeof kind);setQuery('');}}>
        <option value="items">Strumenti</option><option value="species">Specie Pokémon</option><option value="natures">Nature</option><option value="moves">Mosse</option><option value="abilities">Abilità</option>
      </select></label>
      <label className="block text-sm">Cerca<input className={masterField} value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <p className="text-xs">{rows.length} risultati · prime 50 voci</p>
      <ul className="max-h-72 overflow-auto space-y-1">{rows.slice(0,50).map((r,n)=><li className="break-words text-sm" key={n}>{r.name}</li>)}</ul>
    </>}
  </div>;
}
