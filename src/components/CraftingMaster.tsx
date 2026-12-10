import {useEffect,useRef,useState} from 'react';
import {CampaignSessionError,type BoundCampaignClient} from '../services/campaignSession';
import {masterField} from './MasterRecordFields';
import {silphAction,silphSecondary,silphPanel} from './silphTheme';
type Id=string|number;
type Ref={slug:string;name?:string;status:string;itemId:string|null;usable?:boolean;issue?:string};
type Station={entity_id:Id;specialization:string;station_level:Id;capabilities_json:string;enabled:Id;revision:Id};
type ForageMaterial={slug:string;name:string;minSuccess:number;maxQuantity:number;rareFamilies:string[]};
type Policy={profile:string;enabledRare:string[];excluded:string[]};
type Resource={location_id:Id;biome:string;capacity_ut:Id|null;remaining_ut:Id|null;activities_json:string;enabled:Id;revision:Id};
type MasterData={ready:boolean;foragingProfiles:Record<string,ForageMaterial[]>;locations:{id:Id;name:string}[];entities:{id:Id;name:string;location_id:Id}[];stations:Station[];resources:Resource[];bindings:Record<string,string>;references:{rows:Ref[];counts:Record<string,number>};specializations:{key:string;levels:{level:number;name:string}[]}[];biomes:Record<string,Record<string,string>>;rareFamilies:string[];profiles:Record<string,string>};
type Save=(path:string,body:unknown)=>void;
const acts:Record<string,string>={collection:'Raccolta',extraction:'Estrazione',recovery:'Recupero',recycling:'Riciclo ambientale'};
const biomeNames:Record<string,string>={forest:'Bosco',grassland:'Prateria',mountain:'Montagna',cave:'Grotta',water:'Acqua',ruins:'Rovine',base:'Campo base',mine:'Miniera',lab:'Laboratorio',abandoned_station:'Stazione abbandonata',scrapyard:'Discarica',settlement:'Insediamento',snow_exposed:'Neve esposta',cave_mining:'Grotta mineraria'};
const profileNames:Record<string,string>={forest_collect:'Raccolta nel bosco',grass_collect:'Raccolta in prateria',mountain_collect:'Raccolta in montagna',cave_collect:'Raccolta in grotta',cave_extract:'Estrazione mineraria',water_collect:'Raccolta acquatica',water_extract:'Estrazione acquatica',ruins_recover:'Recupero nelle rovine',ruins_recycle:'Riciclo nelle rovine',settlement_recover:'Recupero negli insediamenti',industrial_recover:'Recupero industriale',industrial_recycle:'Riciclo industriale',lab_recover:'Recupero in laboratorio'};
const statusNames:Record<string,string>={matched:'Pronto',proposed_missing:'Da creare',proposed_match_review:'Da associare',missing:'Assente dall’enciclopedia',collision:'Conflitto di nome/slug',metadata_mismatch:'Dati non corrispondenti',diagnostic_id_mismatch:'Identificativo da verificare'};
const specs:Record<string,string>={crafts:'Artigianato',medicine:'Medicina',technology:'Tecnologia',balls:'Poké Ball',cooking:'Cucina',chemistry:'Chimica'};
function StationForm({id,row,data,disabled,save}:{id:number;row?:Station;data:MasterData;disabled:boolean;save:Save}){
  const [spec,setSpec]=useState(row?.specialization??data.specializations[0]?.key??''),[level,setLevel]=useState(Number(row?.station_level??1)),[enabled,setEnabled]=useState(!!Number(row?.enabled??0)),[cool,setCool]=useState(row?JSON.parse(row.capabilities_json).includes('cooling'):false);
  return <form className="space-y-2" onSubmit={e=>{e.preventDefault();save('station',{entityId:id,specialization:spec,level,capabilities:cool?['cooling']:[],enabled,expectedRevision:row?String(row.revision):null});}}>
    <label className="block text-xs">Specializzazione<select aria-label="Specializzazione" className={masterField} value={spec} disabled={disabled} onChange={e=>setSpec(e.target.value)}>{data.specializations.map(s=><option key={s.key} value={s.key}>{specs[s.key]??s.key}</option>)}</select></label>
    <label className="block text-xs">Livello<select aria-label="Livello" className={masterField} value={level} disabled={disabled} onChange={e=>setLevel(Number(e.target.value))}>{[1,2,3].map(n=><option key={n} value={n}>{n} · {data.specializations.find(s=>s.key===spec)?.levels.find(l=>l.level===n)?.name}</option>)}</select></label>
    <label className="flex gap-2 text-sm"><input type="checkbox" checked={cool} disabled={disabled} onChange={e=>setCool(e.target.checked)}/>Raffreddamento</label>
    <label className="flex gap-2 text-sm"><input type="checkbox" checked={enabled} disabled={disabled} onChange={e=>setEnabled(e.target.checked)}/>Postazione abilitata</label>
    <button className={silphAction} type="submit" disabled={disabled}>Salva postazione</button>
  </form>;
}
function ResourceForm({id,row,data,disabled,save}:{id:number;row?:Resource;data:MasterData;disabled:boolean;save:Save}){
  const first=Object.keys(data.biomes)[0]??'';
  const [biome,setBiome]=useState(row?.biome??first),[capacity,setCapacity]=useState(row?row.capacity_ut===null?'unlimited':String(row.capacity_ut):'8'),[enabled,setEnabled]=useState(!!Number(row?.enabled??0)),[restock,setRestock]=useState(false);
  const [policies,setPolicies]=useState<Record<string,Policy>>(()=>row?JSON.parse(row.activities_json):Object.fromEntries(Object.entries(data.biomes[first]??{}).map(([a,p])=>[a,{profile:p,enabledRare:[],excluded:[]}])));
  const update=(a:string,fn:(p:Policy)=>Policy)=>setPolicies(old=>({...old,[a]:fn(old[a])}));
  return <form className="space-y-3" onSubmit={e=>{e.preventDefault();save('resources',{locationId:id,biome,capacity:capacity==='unlimited'?null:Number(capacity),activities:policies,enabled,restock,prepareMaterials:enabled,expectedRevision:row?String(row.revision):null});}}>
    {row&&<p className="text-sm">Risorse residue: {row.remaining_ut===null?'illimitate':row.remaining_ut+' UT'}</p>}
    <label className="block text-xs">Ambiente<select aria-label="Ambiente" className={masterField} value={biome} disabled={disabled} onChange={e=>{setBiome(e.target.value);setPolicies(Object.fromEntries(Object.entries(data.biomes[e.target.value]??{}).map(([a,p])=>[a,{profile:p,enabledRare:[],excluded:[]}])));}}>{Object.keys(data.biomes).map(b=><option key={b} value={b}>{biomeNames[b]??b.replaceAll('_',' ')}</option>)}</select></label>
    <label className="block text-xs">Capacità UT<select aria-label="Capacità UT" className={masterField} value={capacity} disabled={disabled} onChange={e=>setCapacity(e.target.value)}>{['4','8','16','32','unlimited'].map(c=><option key={c} value={c}>{c==='unlimited'?'Illimitata':c}</option>)}</select></label>
    {Object.entries(acts).map(([a,label])=><div key={a} className="rounded border border-slate-800 p-2 space-y-2">
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={!!policies[a]} disabled={disabled} onChange={e=>{if(e.target.checked){const profile=data.biomes[biome]?.[a]??Object.keys(data.profiles).find(p=>data.profiles[p]===a);if(profile)setPolicies(old=>({...old,[a]:{profile,enabledRare:[],excluded:[]}}));}else setPolicies(old=>Object.fromEntries(Object.entries(old).filter(([k])=>k!==a)));}}/>{label}</label>
      {policies[a]&&<>
        <label className="block text-xs">Profilo<select className={masterField} value={policies[a].profile} disabled={disabled} onChange={e=>update(a,p=>({...p,profile:e.target.value}))}>{Object.entries(data.profiles).filter(([,v])=>v===a).map(([p])=><option key={p} value={p}>{profileNames[p]??p.replaceAll('_',' ')}</option>)}</select></label>
        <p className="text-xs">Famiglie rare (opt-in)</p>
        <div className="flex flex-wrap gap-2">{data.rareFamilies.map(f=><label key={f} className="text-xs flex gap-1"><input type="checkbox" checked={policies[a].enabledRare.includes(f)} disabled={disabled} onChange={e=>update(a,p=>({...p,enabledRare:e.target.checked?[...p.enabledRare,f]:p.enabledRare.filter(x=>x!==f)}))}/>{f.replaceAll('_',' ')}</label>)}</div>
        <div className="space-y-1">
          <h6 className="font-semibold text-sm">Materiali ottenibili</h6>
          <p className="text-xs text-slate-400">Deseleziona i materiali da escludere. La quantità è il massimo per singola estrazione; la soglia è il primo livello di successi in cui compare.</p>
          {(data.foragingProfiles?.[policies[a].profile]??[]).filter(m=>m.rareFamilies.every(f=>policies[a].enabledRare.includes(f))).map(m=>{
            const ref=data.references.rows.find(r=>r.slug===m.slug);
            const status=ref?.usable?'Pronto':ref?.issue?'Da riconciliare':statusNames[ref?.status??'']??'Da verificare';
            return <label key={m.slug} className="flex items-start gap-2 rounded border border-slate-800 p-2 text-xs">
              <input type="checkbox" checked={!policies[a].excluded.includes(m.slug)} disabled={disabled} onChange={e=>update(a,p=>({...p,excluded:e.target.checked?p.excluded.filter(x=>x!==m.slug):[...p.excluded,m.slug]}))}/>
              <span className="flex-1"><strong className="block text-slate-100">{m.name}</strong><span className="text-slate-400">{m.minSuccess}+ successi · max {m.maxQuantity}{m.rareFamilies.length?' · Raro':''}</span></span>
              <span title={ref?.issue} className={status==='Pronto'?'text-emerald-300':'text-amber-300'}>{status}</span>
            </label>;
          })}
          {!((data.foragingProfiles?.[policies[a].profile]??[]).some(m=>m.rareFamilies.every(f=>policies[a].enabledRare.includes(f))))&&<p className="text-xs text-amber-300">Nessun materiale disponibile con questo profilo.</p>}
        </div>
      </>}
    </div>)}
    <label className="flex gap-2 text-sm"><input type="checkbox" checked={enabled} disabled={disabled} onChange={e=>setEnabled(e.target.checked)}/>Abilita questo luogo al Foraging</label>
    <label className="flex gap-2 text-sm"><input type="checkbox" checked={restock} disabled={disabled} onChange={e=>setRestock(e.target.checked)}/>Ripristina esplicitamente le risorse</label>
    <button className={silphAction} disabled={disabled} type="submit">{enabled?'Salva luogo e prepara materiali':'Salva risorse'}</button>
    <p className="text-xs text-slate-400">Al salvataggio di un luogo abilitato vengono creati o associati soltanto i materiali previsti e mancanti. Nessun oggetto viene consegnato ai giocatori. Eventuali conflitti di catalogo vengono segnalati senza sovrascrivere strumenti.</p>
  </form>;
}
type Review={id:string;kind:'crafting'|'foraging';revision:string;trainerName:string;status:string;day:number;summary:Record<string,unknown>;command:unknown;note:string|null};
function ReviewDecision({r,disabled,save}:{r:Review;disabled:boolean;save:(approve:boolean,note:string)=>void}){const [note,setNote]=useState('');return <article className="space-y-2 border border-slate-700 rounded p-2"><p className="text-sm">{r.trainerName} · giorno {r.day} · {r.status}</p><dl className="grid gap-2 sm:grid-cols-2 text-xs">{Object.entries(r.summary).filter(([,v])=>v!==null&&v!==undefined).map(([k,v])=><div key={k} className="min-w-0 rounded border border-slate-800 bg-slate-950 p-2"><dt className="font-mono text-cyan-300">{({label:"Attività",costUT:"UT richieste",pool:"Riserva dadi",mode:"Modalità",inputs:"Materiali",allocation:"Allocazione",support:"Supporto",target:"Bersaglio",evidence:"Evidenza",notes:"Note"} as Record<string,string>)[k]??k}</dt><dd className="mt-1 whitespace-pre-wrap break-words">{typeof v==="object"?JSON.stringify(v):String(v)}</dd></div>)}</dl><details><summary className="text-xs">Comando esatto</summary><pre className="text-xs whitespace-pre-wrap break-all">{JSON.stringify(r.command,null,2)}</pre></details>{r.status==='pending'&&<><label className="block text-xs">Motivazione e capacità/compatibilità verificata<textarea className={masterField} value={note} maxLength={1000} disabled={disabled} onChange={e=>setNote(e.target.value)}/></label><button className={silphAction} disabled={disabled||!note.trim()} onClick={()=>save(true,note)}>Autorizza</button> <button className={silphSecondary} disabled={disabled||!note.trim()} onClick={()=>save(false,note)}>Rifiuta</button></>}{r.note&&<p className="text-xs">{r.note}</p>}</article>}
export function CraftingMaster({client,readOnly,section='both'}:{client:BoundCampaignClient;readOnly:boolean;section?:'crafting'|'foraging'|'both'}){
  const [data,setData]=useState<MasterData|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[selected,setSelected]=useState<string[]>([]),[entity,setEntity]=useState(''),[location,setLocation]=useState('');
  const live=useRef(false),lock=useRef(false);
  const [reviews,setReviews]=useState<Review[]>([]);
  async function reviewAction(r?:Review,approve?:boolean,note?:string){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{if(r)await client.scoped('/api/admin/activities/cf/decide-review','POST',{id:r.id,revision:r.revision,approve,note});const v=await client.scoped<{reviews:Review[]}>('/api/admin/activities/cf/reviews');if(live.current)setReviews(v.reviews);}catch(e){if(live.current)setError(e instanceof CampaignSessionError?e.message:'Richiesta non confermata.');}finally{lock.current=false;if(live.current)setBusy(false);}}
  async function load(){const value=await client.scoped<MasterData>('/api/admin/activities/cf');if(live.current)setData(value);}
  async function run(path?:string,body?:unknown){
    if(lock.current)return;lock.current=true;setBusy(true);setError('');
    try{if(path)await client.scoped('/api/admin/activities/cf/'+path,'PUT',body);await load();if(path==='materials'&&live.current)setSelected([]);}
    catch(e){if(live.current){setError(e instanceof CampaignSessionError?e.message:'Configurazione non confermata. Aggiorna prima di riprovare.');}}
    finally{lock.current=false;if(live.current)setBusy(false);}
  }
  useEffect(()=>{live.current=true;void run();return()=>{live.current=false;};},[client]);
  const title=section==='foraging'?'Foraging':section==='crafting'?'Crafting e cucina':'Crafting / Foraging';
  const disabled=busy||readOnly;const save:Save=(path,body)=>{if(!disabled)void run(path,body);};
  const station=data?.stations?.find(s=>String(s.entity_id)===entity),resource=data?.resources?.find(r=>String(r.location_id)===location);
  return <section aria-label={'Configurazione '+title} className={silphPanel+' p-3 space-y-3 min-w-0'}>
    <div className="flex flex-wrap justify-between gap-2"><h5 className="font-mono text-cyan-200">Configurazione {title}</h5><button className={silphSecondary} disabled={busy} onClick={()=>void run()}>Aggiorna configurazione</button></div>
    {error&&<p role="alert" className="text-sm text-amber-300">{error}</p>}{data?.ready===false&&<p>Registro non ancora inizializzato.</p>}
    {data?.ready&&<>
      <details className="space-y-2"><summary className="cursor-pointer">Autorizzazioni speciali e Pokémon</summary><button className={silphSecondary} disabled={busy} onClick={()=>void reviewAction()}>Aggiorna richieste</button>{reviews.filter(r=>section==='both'||r.kind===section).map(r=><ReviewDecision key={r.id+':'+r.revision} r={r} disabled={disabled} save={(approve,note)=>void reviewAction(r,approve,note)}/>)}</details>
      <details className="space-y-2"><summary className="cursor-pointer">Materiali e riferimenti</summary>
        <p className="text-sm">{data.references.rows.filter(r=>r.usable).length}/{data.references.rows.length} riferimenti pronti. {Object.keys(data.bindings).length} materiali personalizzati associati.</p>
        {Object.entries(data.references.counts).map(([k,v])=><p key={k} className="text-xs">{statusNames[k]??k}: {v}</p>)}
        {data.references.rows.filter(r=>['proposed_missing','proposed_match_review'].includes(r.status)&&!data.bindings[r.slug]).map(r=><label key={r.slug} className="flex gap-2 text-sm"><input type="checkbox" checked={selected.includes(r.slug)} disabled={disabled} onChange={e=>setSelected(old=>e.target.checked?[...old,r.slug]:old.filter(x=>x!==r.slug))}/>{r.name??r.slug}</label>)}
        <button className={silphSecondary} disabled={disabled} onClick={()=>setSelected(data.references.rows.filter(r=>['proposed_missing','proposed_match_review'].includes(r.status)&&!data.bindings[r.slug]).map(r=>r.slug))}>Seleziona tutti i materiali mancanti</button>
        <button className={silphAction} disabled={disabled||!selected.length} onClick={()=>save('materials',{slugs:selected,createMissing:true})}>Crea / associa selezionati</button>
        <p className="text-xs">Nessun oggetto viene consegnato alla Borsa.</p>
        <details><summary className="cursor-pointer text-xs">Riferimenti da verificare manualmente</summary>{data.references.rows.filter(r=>!r.usable&&(r.issue||!['proposed_missing','proposed_match_review'].includes(r.status))).map(r=><p key={r.slug} className="text-xs text-amber-300">{r.name??r.slug} · {r.issue??statusNames[r.status]??r.status}</p>)}</details>
      </details>
      {section!=='foraging'&&<details open={section==='crafting'} className="space-y-2"><summary className="cursor-pointer">Postazioni di lavorazione</summary>
        <label className="block text-xs">Entità<select aria-label="Entità" className={masterField} value={entity} disabled={busy} onChange={e=>setEntity(e.target.value)}><option value="">Seleziona entità</option>{data.entities.map(e=><option key={e.id} value={e.id}>{e.name} · {data.locations.find(l=>String(l.id)===String(e.location_id))?.name}</option>)}</select></label>
        {entity&&<StationForm key={entity+':'+(station?.revision??'new')} id={Number(entity)} row={station} data={data} disabled={disabled} save={save}/>}
      </details>}
      {section!=='crafting'&&<details open={section==='foraging'} className="space-y-2"><summary className="cursor-pointer">Luoghi abilitati al Foraging</summary>
        <p className="text-xs text-slate-400">Scegli un luogo esistente, configura le risorse e abilitalo. Tutti i PG potranno selezionarlo durante le attività secondarie, anche se non sono fisicamente lì. Il nome pubblico (o il nome del luogo se non impostato) sarà visibile nella scelta.</p>
        <div className="flex flex-wrap gap-1">{data.locations.filter(l=>data.resources.some(r=>String(r.location_id)===String(l.id)&&Number(r.enabled))).map(l=><button type="button" className={silphSecondary} key={l.id} disabled={busy} onClick={()=>setLocation(String(l.id))}>{l.name} · Abilitato</button>)}</div>
        <label className="block text-xs">Luogo<select aria-label="Luogo" className={masterField} value={location} disabled={busy} onChange={e=>setLocation(e.target.value)}><option value="">Seleziona luogo</option>{data.locations.map(l=><option key={l.id} value={l.id}>{l.name}{data.resources.some(r=>String(r.location_id)===String(l.id)&&Number(r.enabled))?' · Abilitato':' · Non abilitato'}</option>)}</select></label>
        {location&&<ResourceForm key={location+':'+(resource?.revision??'new')} id={Number(location)} row={resource} data={data} disabled={disabled} save={save}/>}
      </details>}
    </>}
  </section>;
}
