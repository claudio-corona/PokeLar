import {useEffect,useState} from 'react';
import {EntityOperationQueue} from './EntityOperationQueue';
import {MasterDistribution} from './entities/distribution/MasterDistribution';
import {PuzzleEditor,type PuzzleSpec} from './entities/puzzles/PuzzleEditor';
import {MasterTerminal} from './entities/TerminalPanel';
import {MasterMachinery,type MachineryConfig} from './entities/MachineryPanel';
import type {BoundCampaignClient} from '../services/campaignSession';
import {masterField as field,FieldGroup} from './MasterRecordFields';
import {silphCompactAction,silphSecondary} from './silphTheme';
type Interaction={type:string;label:string;mode:string;limit:number|null;level:number;pool:number|null;difficulty:number|null;itemId:number|null;quantity:number;subject:string;puzzles?:PuzzleSpec[]};
type Config={name:string;description:string;masterNotes:string;interactions?:Interaction[];machinery?:MachineryConfig};
type States=Record<string,string>;
type Model={id:number;category:string;revision:number;config:Config;initialState:States};
type Instance=Model&{model_id:number;poi_id:number|null;location_id:number|null;state:States;installed?:Record<string,number>};
type Data={ready:boolean;models:Model[];instances:Instance[];pois:{id:number;name:string;location_id:number;location_name:string}[];links:{id:number;name:string;from_location_id:number;to_location_id:number;controller_poi_id:number|null}[];categories:Record<string,string>;dimensions:Record<string,Record<string,string[]>>};
const blank=():Config=>({name:'',description:'',masterNotes:''});
const labels:Record<string,string>={integrity:'Integrità',power:'Alimentazione',access:'Serratura',opening:'Apertura',alarm:'Allarme',intact:'Integra',damaged:'Danneggiata',destroyed:'Distrutta',on:'Accesa / attivo',off:'Spenta / disattivato',locked:'Bloccata',free:'Libera',open:'Aperta',closed:'Chiusa'};
export function MasterEntities({client,readOnly}:{client:BoundCampaignClient;readOnly:boolean}){
 const [data,setData]=useState<Data|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [mode,setMode]=useState<'model'|'instance'>('model'),[record,setRecord]=useState<Model|Instance|null>(null);
 const [query,setQuery]=useState(''),[categoryFilter,setCategoryFilter]=useState('');
 const [category,setCategory]=useState('terminal'),[config,setConfig]=useState<Config>(blank),[initial,setInitial]=useState<States>({}),[state,setState]=useState<States>({});
 const [modelId,setModelId]=useState<number|null>(null),[poiId,setPoiId]=useState<number|null>(null),[linkId,setLinkId]=useState<number|null>(null),[recipient,setRecipient]=useState('');
 async function load(){setData(await client.scoped<Data>('/api/admin/entities'));}
 useEffect(()=>{void load().catch(e=>setError(String(e)));},[client]);
 const fresh=(m:'model'|'instance')=>{setMode(m);setRecord(null);setConfig(blank());setInitial({});setState({});setPoiId(null);setModelId(null);setLinkId(null);};
 function select(m:Model|Instance){setMode('state' in m?'instance':'model');setRecord(m);setCategory(m.category);setConfig({...m.config});setInitial({...m.initialState});setState('state' in m?{...m.state}:{});setPoiId('poi_id' in m&&m.poi_id!=null?Number(m.poi_id):null);setModelId('model_id' in m?Number(m.model_id):null);setLinkId(null);}
 async function write(body:unknown){if(busy||readOnly)return;setBusy(true);setError('');try{await client.scoped('/api/admin/entities','POST',body);await load();fresh(mode);}catch(e){setError(String(e));}finally{setBusy(false);}}
 const dims=data?.dimensions[category]??{};
 const complete=(s:States)=>Object.fromEntries(Object.entries(dims).map(([k,v])=>[k,s[k]??v[0]]));
 const stateFields=(s:States,set:(v:States)=>void)=><div className="grid gap-2 sm:grid-cols-2">{Object.entries(dims).map(([key,values])=><label key={key} className="text-sm">{labels[key]??key}<select className={field} disabled={readOnly||busy} value={s[key]??values[0]} onChange={e=>set({...s,[key]:e.target.value})}>{values.map(v=><option key={v} value={v}>{labels[v]??v}</option>)}</select></label>)}</div>;
 const instance=record&&'state' in record?record:null;
 const editAction=(i:number,patch:Partial<Interaction>)=>setConfig(old=>({...old,interactions:(old.interactions??[]).map((a,j)=>j===i?{...a,...patch}:a)}));
 const submit=()=>{
  const existing=record?{id:Number(record.id),expectedRevision:Number(record.revision)}:{};
  if(mode==='model')return write(record?{action:'model_update',...existing,config,initialState:complete(initial)}:{action:'model_create',category,config,initialState:complete(initial)});
  return write(record?{action:'instance_update',...existing,config,poiId,initialState:complete(initial),state:complete(state)}:{action:'instance_create',poiId,config,initialState:complete(initial),...(modelId===null?{newModel:{category,config,initialState:complete(initial)}}:{modelId})});
 };
 if(!data)return <p role="status">{error||'Caricamento Entità…'}</p>;
 if(!data.ready)return <p>Archivio Entità non inizializzato.</p>;
 return <div className="space-y-3">
 <div className="flex flex-wrap gap-2"><button className={silphSecondary} onClick={()=>fresh('model')}>Nuovo modello</button><button className={silphSecondary} onClick={()=>fresh('instance')}>Nuova istanza</button><button className={silphSecondary} onClick={()=>void load().catch(e=>setError(String(e)))}>Aggiorna</button></div>
 <div className="grid gap-2 sm:grid-cols-2"><label className="text-xs">Cerca Entità<input type="search" className={field} value={query} onChange={e=>setQuery(e.target.value)}/></label><label className="text-xs">Categoria<select className={field} value={categoryFilter} onChange={e=>setCategoryFilter(e.target.value)}><option value="">Tutte</option>{Object.entries(data.categories).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label></div>
 <div className="grid sm:grid-cols-2 gap-3"><FieldGroup title="Modelli">{data.models.filter(m=>(!categoryFilter||m.category===categoryFilter)&&m.config.name.toLocaleLowerCase('it').includes(query.toLocaleLowerCase('it'))).map(m=><button key={m.id} className={silphCompactAction} onClick={()=>select(m)}>{m.config.name} · {data.categories[m.category]}</button>)}</FieldGroup>
 <FieldGroup title="Istanze">{data.instances.filter(i=>(!categoryFilter||i.category===categoryFilter)&&(i.config.name+" "+(data.pois.find(p=>Number(p.id)===Number(i.poi_id))?.location_name??"")).toLocaleLowerCase('it').includes(query.toLocaleLowerCase('it'))).map(i=><button key={i.id} className={silphCompactAction} onClick={()=>select(i)}>{i.config.name} · {i.poi_id==null?'Bozza':data.pois.find(p=>Number(p.id)===Number(i.poi_id))?.location_name}</button>)}</FieldGroup></div>
 <FieldGroup title={(record?'Modifica ':'Crea ')+(mode==='model'?'modello':'istanza')}>
 <fieldset disabled={readOnly||busy} className="space-y-2">
 {mode==='instance'&&!record&&<label>Modello<select className={field} value={modelId??''} onChange={e=>{const m=data.models.find(m=>Number(m.id)===Number(e.target.value));setModelId(m?Number(m.id):null);if(m){setCategory(m.category);setConfig({...m.config});setInitial({...m.initialState});}else{setConfig(blank());setInitial({});}}}><option value="">Crea modello contestualmente</option>{data.models.map(m=><option key={m.id} value={m.id}>{m.config.name}</option>)}</select></label>}
 <label>Categoria<select className={field} disabled={!!record||modelId!==null} value={category} onChange={e=>{setCategory(e.target.value);setInitial({});setState({});}}>{Object.entries(data.categories).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <label>Nome<input className={field} value={config.name} onChange={e=>setConfig({...config,name:e.target.value})}/></label>
 <label>Descrizione<textarea className={field} value={config.description} onChange={e=>setConfig({...config,description:e.target.value})}/></label>
 <label>Note Master<textarea className={field} value={config.masterNotes} onChange={e=>setConfig({...config,masterNotes:e.target.value})}/></label>
 {mode==='instance'&&<label>POI primario<select className={field} value={poiId??''} onChange={e=>setPoiId(e.target.value?Number(e.target.value):null)}><option value="">Bozza non collocata</option>{data.pois.filter(p=>!data.instances.some(i=>Number(i.poi_id)===Number(p.id)&&Number(i.id)!==Number(record?.id))).map(p=><option key={p.id} value={p.id}>{p.location_name} · {p.name}</option>)}</select></label>}
 <FieldGroup title="Interazioni abilitate">
 {(config.interactions??[]).map((a,i)=><div key={a.type} className="grid gap-2 sm:grid-cols-2 border border-slate-800 rounded p-2 text-xs">
 <strong>{a.type}</strong><button className={silphSecondary} onClick={()=>setConfig({...config,interactions:config.interactions?.filter((_,j)=>i!==j)})}>Rimuovi</button>
 <label>Nome<input className={field} value={a.label} onChange={e=>editAction(i,{label:e.target.value})}/></label>
 <label>Modalità<select className={field} value={a.mode} onChange={e=>editAction(i,{mode:e.target.value,pool:e.target.value==='test'?3:null,difficulty:e.target.value==='test'?1:null,puzzles:e.target.value==='minigame'?(a.puzzles?.length?a.puzzles:[{type:'rotating_circuits',difficulty:'normale',timeLimitSeconds:0,maxErrors:3,hints:[],accessibleMode:false}]):undefined})}><option value="simple">Semplice</option><option value="test">Prova</option><option value="minigame">Minigioco</option></select></label>
 {a.type==='ACCESS'&&category!=='terminal'&&<label>Soggetto<select className={field} value={a.subject} onChange={e=>editAction(i,{subject:e.target.value})}><option value="trainer">PG</option><option value="physical">PG o Pokémon presente</option></select></label>}
 <label>ID strumento canonico (facoltativo)<input className={field} type="number" min={1} value={a.itemId??''} onChange={e=>editAction(i,{itemId:e.target.value?Number(e.target.value):null,quantity:e.target.value?Math.max(1,a.quantity):0})}/></label>
 {a.itemId!==null&&<label>Unità richieste<input className={field} type="number" min={1} max={100} value={a.quantity} onChange={e=>editAction(i,{quantity:Number(e.target.value)})}/></label>}
 <label>Livello minimo<input className={field} type="number" min={1} max={3} value={a.level} onChange={e=>editAction(i,{level:Number(e.target.value)})}/></label>
 <label>Tentativi (vuoto = illimitati)<input className={field} type="number" min={1} max={1000} value={a.limit??''} onChange={e=>editAction(i,{limit:e.target.value?Number(e.target.value):null})}/></label>
 {a.mode==='minigame'&&<PuzzleEditor value={a.puzzles??[]} onChange={puzzles=>editAction(i,{puzzles})}/>}
 {a.mode==='test'&&<><label>Riserva dadi (Master)<input className={field} type="number" min={1} max={50} value={a.pool??3} onChange={e=>editAction(i,{pool:Number(e.target.value)})}/></label><label>Successi richiesti<input className={field} type="number" min={1} max={50} value={a.difficulty??1} onChange={e=>editAction(i,{difficulty:Number(e.target.value)})}/></label></>}
 </div>)}
 <div className="flex flex-wrap gap-1">{['ACCESS','REPAIR','SCAN','TRACE','NERO'].filter(t=>!(config.interactions??[]).some(a=>a.type===t)&&(t==='ACCESS'||t==='TRACE'||t==='REPAIR'&&category==='machine'||t==='SCAN'&&category==='other'||t==='NERO'&&['door','terminal'].includes(category))).map(t=><button key={t} className={silphSecondary} onClick={()=>setConfig({...config,interactions:[...(config.interactions??[]),{type:t,label:t,mode:'simple',limit:null,level:1,pool:null,difficulty:null,itemId:null,quantity:0,subject:'trainer'}]})}>+ {t}</button>)}</div>
 </FieldGroup>
 {category==='machine'&&<MasterMachinery value={config.machinery} onChange={v=>setConfig(old=>{const next={...old};if(v)next.machinery=v;else delete next.machinery;return next;})}/>}
 <p className="text-sm font-bold">Stato iniziale</p>{stateFields(initial,setInitial)}
 {instance&&<><p className="text-sm font-bold">Stato attuale</p>{stateFields(state,setState)}</>}
 <div className="flex flex-wrap gap-2"><button className={silphCompactAction} disabled={!config.name.trim()} onClick={()=>void submit()}>Salva</button>
 {record&&!instance&&<button className={silphSecondary} onClick={()=>void write({action:'model_create',category:record.category,config:{...record.config,name:record.config.name+' (copia)',masterNotes:''},initialState:record.initialState})}>Duplica modello</button>}
 {instance&&<button className={silphSecondary} onClick={()=>void write({action:'instance_duplicate',id:Number(instance.id),expectedRevision:Number(instance.revision),name:instance.config.name+' (copia)'})}>Duplica come bozza</button>}
 {record&&<button className={silphSecondary} onClick={()=>{if(window.confirm('Eliminare il record?'))void write({action:mode==='model'?'model_delete':'instance_delete',id:Number(record.id),expectedRevision:Number(record.revision)});}}>Elimina</button>}</div>
 {instance?.category==='door'&&instance.poi_id!=null&&<FieldGroup title="Varco controllato"><select className={field} value={linkId??''} onChange={e=>setLinkId(e.target.value?Number(e.target.value):null)}><option value="">Seleziona varco</option>{data.links.filter(l=>[Number(l.from_location_id),Number(l.to_location_id)].includes(Number(instance.location_id))).map(l=><option key={l.id} value={l.id}>{l.name}{Number(l.controller_poi_id)===Number(instance.poi_id)?' · collegato':''}</option>)}</select><button className={silphCompactAction} disabled={linkId===null} onClick={()=>void write({action:'door_link',id:Number(instance.id),expectedRevision:Number(instance.revision),linkId,attach:Number(data.links.find(l=>Number(l.id)===linkId)?.controller_poi_id)!==Number(instance.poi_id)})}>Collega / scollega</button></FieldGroup>}
 </fieldset></FieldGroup>{error&&<p role="alert">{error}</p>}
 {instance?.category==='machine'&&Object.keys(instance.installed??{}).length>0&&<FieldGroup title="Componenti installati"><label>ID PG destinatario presente<input className={field} value={recipient} onChange={e=>setRecipient(e.target.value)}/></label>{Object.entries(instance.installed??{}).map(([slot,item])=><div key={slot} className="text-xs">{config.machinery?.elements.find(e=>e.id===slot)?.label??slot} · #{item} <button className={silphSecondary} disabled={readOnly||busy||!Number.isSafeInteger(Number(recipient))||Number(recipient)<1} onClick={()=>void write({action:'remove_component',id:Number(instance.id),expectedRevision:Number(instance.revision),slotId:slot,recipientTrainerId:Number(recipient)})}>Rimuovi e restituisci</button></div>)}</FieldGroup>}
 {instance?.category==='terminal'&&<MasterTerminal key={instance.id} client={client} id={Number(instance.id)} readOnly={readOnly}/>}
 {instance?.category==='distribution'&&<MasterDistribution key={instance.id} client={client} id={Number(instance.id)} revision={Number(instance.revision)} readOnly={readOnly}/>}
 <EntityOperationQueue client={client} readOnly={readOnly} instances={data.instances} dimensions={data.dimensions} onChanged={load}/>
 </div>;
}
