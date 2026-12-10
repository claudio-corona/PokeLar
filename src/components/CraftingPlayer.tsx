import {useEffect,useRef,useState} from 'react';
import {CampaignSessionError,type BoundCampaignClient,type Membership} from '../services/campaignSession';
import {masterField} from './MasterRecordFields';
import {silphAction,silphSecondary,silphPanel} from './silphTheme';

type Kind='crafting'|'foraging';
type Review={id:string;kind:Kind;status:string;day:number;note:string|null;command:unknown;summary:{label:string;mode:string;costUT:number;pool:number|null;support:{pokemonId:number|null;bonusDice:number;substitution:string|null}}};
type Cooperation={ready:boolean;candidates:{id:number;name:string}[];proposals:{id:string;status:string;day:number;direction:'incoming'|'outgoing';principalName:string;helperName:string;summary:{label:string;target:string|null;pool:number;costUT:number;inputs:Record<string,number>}}[]};
type Ref={slug:string;name:string};
type Ingredient={quantity:number;slug?:string;name?:string;group?:string;allowed_items?:Ref[];distinct_items?:boolean};
type Station={kind:'entity'|'portable';id:number;name:string;specialization:string;level:number;capabilities:string[];revision?:string;entityRevision?:string};
type Recipe={id:string;name:string;category:string;costUT:number;station:{specialization:string;min_level:number;extra_capabilities:string[]};ingredients:Ingredient[];module:string|null;mode:'digital'|'no_roll';masterReview:boolean;situational?:boolean};
type Day={day:number|null;available:boolean;trainerId:number;window:{revision:string}|null;budget:{revision:string;remainingUT:number}|null};
type ForagingLocation={locationId:number;name:string;revision:string;remaining:number|null;activities:string[];materials?:Record<string,Ref[]>};
type Catalogue={ready:boolean;day:Day;current:{locationId:number;positionRevision:number}|null;recipes:Recipe[];stations:Station[];portable:Station[];resources:{revision:string;remaining:number|null;activities:string[]}|null;foragingLocations:ForagingLocation[];suspended?:boolean;modules:string[];items:Ref[];supportPokemon?:{id:number;name:string}[]};
type Preview={kind:Kind;costUT:number;mode:string;token:string;pool:number|null;difficulty?:number;timeBonus?:number;targetMinimum?:number|null;breakdown:{attribute:string;attributeValue:number;skill:string;skillValue:number;moduleBonus:number;module:string|null};inputs?:Record<string,number>};
type Receipt={id:string;kind:Kind;requestKey:string;status:'succeeded'|'failed';costUT:number;result:{roll:{mode:string;dice:number[]|null;successes:number|null};critical?:boolean;outputs:Record<string,number>;consumed?:Record<string,number>}};
const activityNames:Record<string,string>={collection:'Raccolta',extraction:'Estrazione',recovery:'Recupero',recycling:'Riciclo ambientale'};
const attrs:Record<string,string>={dexterity:'Destrezza',insight:'Intuito',clever:'Astuzia',crafts:'Artigianato',science:'Scienza',medicine:'Medicina',cooking:'Cucina',nature:'Natura',alert:'Allerta'};
const stationKey=(s:Station)=>s.kind+':'+s.id;
const errorText=(e:unknown)=>e instanceof CampaignSessionError?e.message:'Richiesta non confermata. Verifica lo stato prima di riprovare.';
function parseCatalogue(v:Catalogue,member:Membership):Catalogue{
  if(v?.ready===false)return v;
  if(v?.ready!==true||String(v.day?.trainerId)!==member.trainerId||!Array.isArray(v.recipes)||!Array.isArray(v.stations)||!Array.isArray(v.portable)||!Array.isArray(v.items)||!Array.isArray(v.modules))throw new Error('Catalogo non valido.');
  return v;
}
function readPending(key:string):string|null{
  try{const v=sessionStorage.getItem(key);return v&&/^[A-Za-z0-9_-]{16,80}$/.test(v)?v:null;}catch{return null;}
}
function savePending(key:string,value:string|null){
  // Only an opaque request ID, never the command, token, player sheet or
  // result. A receipt is always fetched through the authenticated actor.
  try{if(value)sessionStorage.setItem(key,value);else sessionStorage.removeItem(key);}catch{/* current mount retains ID */}
}
export function CraftingPlayer({client,membership,onChanged,requestedKind}:{client:BoundCampaignClient;membership:Membership;onChanged:()=>void;requestedKind?:Kind}){
  const [data,setData]=useState<Catalogue|null>(null),[kind,setKind]=useState<Kind>(requestedKind??'crafting'),[recipeId,setRecipeId]=useState(''),[stationId,setStationId]=useState(''),[groups,setGroups]=useState<Record<number,string[]>>({}),[module,setModule]=useState(''),[activity,setActivity]=useState(''),[ut,setUt]=useState(1),[target,setTarget]=useState('');
  const [foragingLocation,setForagingLocation]=useState('');
  const [preview,setPreview]=useState<{value:Preview;kind:Kind;command:unknown}|null>(null),[receipt,setReceipt]=useState<Receipt|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const storage='pokelar.cf.pending:'+membership.campaignId+':'+membership.trainerId;
  const [pending,setPending]=useState<string|null>(()=>readPending(storage)),[checkedMissing,setCheckedMissing]=useState(false);
  const live=useRef(false),lock=useRef(false);
  const [reviews,setReviews]=useState<Review[]>([]),[reviewMode,setReviewMode]=useState('digital'),[pokemon,setPokemon]=useState(''),[supportMode,setSupportMode]=useState('die'),[evidence,setEvidence]=useState('');
  async function loadReviews(){const v=await client.scoped<{ready:boolean;reviews:Review[]}>('/api/activities/cf/reviews');if(live.current)setReviews(v.reviews);}
  const [cooperation,setCooperation]=useState<Cooperation|null>(null),[helper,setHelper]=useState('');
  async function loadCooperation(){const v=await client.scoped<Cooperation>('/api/activities/cf/collaboration');if(live.current)setCooperation(v);}
  async function load(){
    const value=parseCatalogue(await client.scoped<Catalogue>('/api/activities/cf'),membership);
    if(live.current){setData(value);setPreview(null);}
  }
  async function run(work:()=>Promise<void>){
    if(lock.current)return;lock.current=true;setBusy(true);setError('');
    try{await work();}catch(e){if(live.current)setError(errorText(e));}
    finally{lock.current=false;if(live.current)setBusy(false);}
  }
  useEffect(()=>{live.current=true;void run(load);return()=>{live.current=false;};},[client]);
  const clear=()=>{setPreview(null);setReceipt(null);setError('');};
  const [recipeQuery,setRecipeQuery]=useState('');
  const lastRequestedKind=useRef(requestedKind);
  useEffect(()=>{if(requestedKind&&requestedKind!==lastRequestedKind.current&&requestedKind!==kind){setKind(requestedKind);setPreview(null);setModule('');}if(requestedKind)lastRequestedKind.current=requestedKind;},[requestedKind,kind]);
  const r=data?.recipes?.find(x=>x.id===recipeId);
  const stations=r?[...(data?.stations??[]),...(data?.portable??[])].filter(s=>s.specialization===r.station.specialization&&s.level>=r.station.min_level&&r.station.extra_capabilities.every(c=>s.capabilities.includes(c)||(r.id==='CUC-011'&&!!pokemon&&supportMode==='requirement'&&c==='cooling'))):[];
  const selected=stations.find(s=>stationKey(s)===stationId);
  const groupsValid=!!r&&r.ingredients.every((g,i)=>!g.group||((groups[i]?.length===g.quantity)&&groups[i].every(x=>g.allowed_items?.some(a=>a.slug===x))&&(!g.distinct_items||new Set(groups[i]).size===g.quantity)));
  const day=data?.day,current=data?.current,resources=data?.foragingLocations?.find(x=>String(x.locationId)===foragingLocation);
  const canPreview=!!(data?.ready&&day?.available&&day.day!==null&&day.window&&day.budget&&!data.suspended&&(kind==='foraging'||!!current)&&!busy&&(!pending||checkedMissing)&&
    (kind==='crafting'?r&&groupsValid&&(r.station.min_level===0||selected)&&r.costUT<=day.budget.remainingUT:resources&&resources.activities.includes(activity)&&(!target||resources.materials?.[activity]?.some(m=>m.slug===target))&&ut>=1&&ut<=(activity==='collection'?3:4)&&(!target||ut>=2)&&ut<=day.budget.remainingUT&&(resources.remaining===null||ut<=resources.remaining)));
  async function invite(){
    if(!preview||!helper)return;
    await client.scoped('/api/activities/cf/invite','POST',{kind:preview.kind,command:preview.command,token:preview.value.token,requestKey:crypto.randomUUID(),helperId:Number(helper)});
    if(live.current){setPreview(null);setHelper('');await loadCooperation();}
  }
  async function executeInvite(id:string){
    const key=pending??crypto.randomUUID();savePending(storage,key);setPending(key);setCheckedMissing(false);
    const r=await client.scoped<Receipt>('/api/activities/cf/execute-invite','POST',{id,requestKey:key});
    await finish(r,key);await loadCooperation();
  }
  async function decideInvite(id:string,accept:boolean|null){
    await client.scoped('/api/activities/cf/'+(accept===null?'cancel-invite':'decide-invite'),'POST',accept===null?{id}:{id,accept});
    await loadCooperation();
  }
  function command(){
    if(!day||day.day===null||!day.window||!day.budget||data?.suspended||(kind==='crafting'&&!current))throw new Error('Contesto non disponibile.');
    const common={day:day.day,windowRevision:day.window.revision,budgetRevision:day.budget.revision,positionRevision:current?.positionRevision??0,module:module||null};
    if(kind==='foraging'){if(!resources||!resources.activities.includes(activity))throw new Error('Seleziona un luogo abilitato.');return {...common,mode:'digital',locationId:resources.locationId,resourceRevision:resources.revision,activity,ut,target:target||null};}
    const counts:Record<number,Record<string,number>>={};
    for(const [index,choices] of Object.entries(groups)){const row:Record<string,number>={};for(const slug of choices)row[slug]=(row[slug]??0)+1;counts[Number(index)]=row;}
    return {...common,recipeId:r!.id,groups:counts,mode:r!.mode,station:r!.station.min_level===0?null:selected?.kind==='entity'?{kind:'entity',id:selected.id,revision:selected.revision,entityRevision:selected.entityRevision}:{kind:'portable',id:selected!.id}};
  }
  async function requestReview(){
    const base=command();const mode=kind==='crafting'&&r?.mode==='no_roll'?'no_roll':reviewMode;
    const support=pokemon?{pokemonId:Number(pokemon),mode:supportMode,...(supportMode==='requirement'?{requirementKey:'cooling'}:{})}:undefined;
    const cmd={...base,mode,...(support?{support}:{}),...(mode==='manual'?{evidence:evidence.trim()?evidence.trim().split(/[\s,]+/).map(Number):[]}:mode==='successes'?{evidence:Number(evidence)}:{})};
    await client.scoped('/api/activities/cf/request-review','POST',{kind,command:cmd,requestKey:crypto.randomUUID()});
    if(live.current){setPreview(null);await loadReviews();}
  }
  async function previewReview(r:Review){
    const value=await client.scoped<Preview>('/api/activities/cf/preview','POST',{kind:r.kind,command:r.command});
    if(live.current){setPreview({kind:r.kind,command:r.command,value});setReceipt(null);}
  }
  async function requestPreview(){
    const cmd=command();const value=await client.scoped<Preview>('/api/activities/cf/preview','POST',{kind,command:cmd});
    if(value.kind!==kind||!(/^[a-f0-9]{64}$/.test(value.token))||!Number.isInteger(value.costUT)||value.costUT<1)throw new Error('Anteprima non valida.');
    if(live.current){setPreview({value,kind,command:cmd});setReceipt(null);}
  }
  async function finish(result:Receipt,key:string){
    if(result.requestKey!==key||!['succeeded','failed'].includes(result.status)||!['crafting','foraging'].includes(result.kind))throw new Error('Ricevuta non valida.');
    savePending(storage,null);
    if(!live.current)return;
    setPending(null);setCheckedMissing(false);setReceipt(result);setPreview(null);onChanged();
    try{await load();}catch{if(live.current)setError('Ricevuta acquisita. Aggiorna il catalogo.');}
  }
  async function resolve(){
    if(!preview)return;
    const key=pending??crypto.randomUUID();
    savePending(storage,key);setPending(key);setCheckedMissing(false);
    const result=await client.scoped<Receipt>('/api/activities/cf/resolve','POST',{kind:preview.kind,command:preview.command,token:preview.value.token,requestKey:key});
    await finish(result,key);
  }
  async function lookup(){
    if(!pending)return;
    try{await finish(await client.scoped<Receipt>('/api/activities/cf/receipt/'+pending),pending);}
    catch(e){if(e instanceof CampaignSessionError&&e.status===404&&live.current){setCheckedMissing(true);setPreview(null);setError('Nessuna ricevuta trovata. Puoi creare una nuova anteprima mantenendo lo stesso identificativo.');}else throw e;}
  }
  const name=(slug:string)=>data?.items?.find(i=>i.slug===slug)?.name??slug;
  return <section aria-label="Crafting e Foraging giocatore" className={silphPanel+' p-3 space-y-3 min-w-0'}>
    <div className="flex flex-wrap justify-between gap-2"><h5 className="font-mono text-cyan-200">{kind==='foraging'?'Foraging':'Crafting e cucina'}</h5><button className={silphSecondary} disabled={busy} onClick={()=>void run(load)}>Aggiorna catalogo</button></div>
    {error&&<p role="alert" className="text-sm text-amber-300 break-words">{error}</p>}
    {pending&&<div className="space-y-2 border border-amber-500/40 rounded-lg p-2"><p className="text-sm">Operazione da verificare. Nessuna ripetizione automatica.</p><button className={silphSecondary} disabled={busy} onClick={()=>void run(lookup)}>Verifica ricevuta</button></div>}
    {!data&&busy&&<p role="status">Caricamento…</p>}
    {data?.ready===false&&<p>Crafting e Foraging non ancora inizializzati.</p>}
    {data?.ready&&<>
      {data.suspended&&<p>Attività sospese durante il combattimento.</p>}
      {!data.suspended&&kind==='crafting'&&!current&&<p>Posizione non disponibile per il crafting.</p>}
      {!data.suspended&&(current||kind==='foraging'||!requestedKind)&&<>
        {!requestedKind&&<div className="flex flex-wrap gap-2">{(['crafting','foraging'] as Kind[]).map(k=><button key={k} className={silphSecondary} aria-pressed={kind===k} disabled={busy} onClick={()=>{clear();setKind(k);setModule('');}}>{k==='crafting'?'Crafting e Cooking':'Foraging'}</button>)}</div>}
        {!day?.available&&<p className="text-sm text-amber-300">Finestra attività chiusa.</p>}
        {kind==='crafting'?<>
          <label className="block text-xs">Cerca ricetta<input type="search" className={masterField} value={recipeQuery} onChange={e=>setRecipeQuery(e.target.value)}/></label>
          <label className="block text-xs">Ricetta<select aria-label="Ricetta" className={masterField} value={recipeId} disabled={busy} onChange={e=>{clear();setRecipeId(e.target.value);setStationId('');setGroups({});setModule('');}}><option value="">Scegli una ricetta</option>{data.recipes.filter(x=>x.id===recipeId||(x.name+" "+x.category).toLocaleLowerCase('it').includes(recipeQuery.toLocaleLowerCase('it'))).map(x=><option key={x.id} value={x.id}>{x.category} · {x.name} ({x.costUT} UT){x.masterReview?' · Master':''}</option>)}</select></label>
          {r&&<>
            {r.masterReview&&<p className="text-xs text-amber-300">Richiede autorizzazione specifica del Master.</p>}
            {r.station.min_level>0&&<label className="block text-xs">Postazione<select aria-label="Postazione" className={masterField} value={stationId} disabled={busy} onChange={e=>{clear();setStationId(e.target.value);}}><option value="">Scegli postazione · LV {r.station.min_level}+</option>{stations.map(s=><option key={stationKey(s)} value={stationKey(s)}>{s.name} · LV {s.level}{s.kind==='portable'?' · portatile':''}</option>)}</select></label>}
            <p className="text-sm">{r.costUT} UT · {r.mode==='no_roll'?'Senza prova':'Prova digitale'}</p>
            {r.ingredients.map((g,i)=><div key={i} className="space-y-1">
              <p className="text-sm">{g.quantity} × {g.group??g.name}</p>
              {g.group&&Array.from({length:g.quantity},(_,n)=><label key={n} className="block text-xs">{g.group} · {n+1}<select className={masterField} value={groups[i]?.[n]??''} disabled={busy} onChange={e=>{clear();setGroups(old=>{const values=Array.from({length:g.quantity},(_,j)=>old[i]?.[j]??'');values[n]=e.target.value;return {...old,[i]:values};});}}><option value="">Seleziona ingrediente</option>{g.allowed_items?.map(x=><option key={x.slug} value={x.slug}>{x.name}</option>)}</select></label>)}
            </div>)}
          </>}
        </>:<>
          <label className="block text-xs">Luogo di raccolta<select aria-label="Luogo di raccolta" className={masterField} value={foragingLocation} disabled={busy} onChange={e=>{clear();setForagingLocation(e.target.value);setActivity('');setUt(1);setTarget('');setModule('');setPokemon('');setHelper('');}}><option value="">Scegli un luogo</option>{(data.foragingLocations??[]).map(l=><option key={l.locationId} value={l.locationId}>{l.name}{l.remaining===0?' · Esaurito':''}</option>)}</select></label>
          <p className="text-xs text-slate-400">Luoghi autorizzati dal Master per le attività secondarie. La posizione sulla mappa non cambia.</p>
          {!resources?<p>{data.foragingLocations?.length?'Seleziona il luogo in cui fare Foraging.':'Nessun luogo abilitato dal Master.'}</p>:<>
            <p className="text-sm">Capacità locale: {resources.remaining===null?'illimitata':resources.remaining+' UT'}</p>
            <label className="block text-xs">Tipo di ricerca<select aria-label="Tipo di ricerca" className={masterField} value={activity} disabled={busy} onChange={e=>{clear();setActivity(e.target.value);setUt(1);setModule('');setTarget('');}}><option value="">Scegli attività</option>{resources.activities.map(x=><option key={x} value={x}>{activityNames[x]??x}</option>)}</select></label>
            {activity&&<details className="text-xs space-y-1"><summary className="cursor-pointer">Materiali ottenibili in questo luogo</summary><p className="text-slate-400">{(resources.materials?.[activity]??[]).map(x=>x.name).join(' · ')||'Nessun materiale disponibile'}</p></details>}
            <label className="block text-xs">UT ricerca<input className={masterField} type="number" min={target?2:1} max={activity==='collection'?3:4} step={1} value={ut} disabled={busy} onChange={e=>{clear();setUt(Number(e.target.value));}}/></label>
            <label className="block text-xs">Ricerca mirata (facoltativa)<select aria-label="Ricerca mirata (facoltativa)" className={masterField} value={target} disabled={busy} onChange={e=>{clear();setTarget(e.target.value);if(e.target.value&&ut<2)setUt(2);}}><option value="">Ricerca generica</option>{(resources.materials?.[activity]??[]).map(x=><option key={x.slug} value={x.slug}>{x.name}</option>)}</select></label>
          </>}
        </>}
        <label className="block text-xs">Modulo facoltativo<select aria-label="Modulo facoltativo" className={masterField} value={module} disabled={busy} onChange={e=>{clear();setModule(e.target.value);}}><option value="">Nessuno</option>{data.modules.filter(x=>kind==='crafting'?r?.mode==='digital'&&x===r.module:x==='SCAN'||(x==='REPAIR'&&['recovery','recycling'].includes(activity))).map(x=><option key={x} value={x}>{x}</option>)}</select></label>
        <button className={silphAction} disabled={!canPreview||(kind==='crafting'&&!!r?.masterReview)} onClick={()=>void run(requestPreview)}>Calcola anteprima</button>
        <details className="space-y-2"><summary className="cursor-pointer">Autorizzazioni Master e supporto Pokémon</summary>
          <label className="block text-xs">Modalità richiesta<select className={masterField} value={reviewMode} disabled={busy} onChange={e=>{clear();setReviewMode(e.target.value);}}><option value="digital">Digitale</option><option value="manual">Dadi fisici dichiarati</option><option value="successes">Successi dichiarati</option>{kind==='crafting'&&r?.situational&&<option value="no_roll">Senza prova (situazionale)</option>}</select></label>
          {['manual','successes'].includes(reviewMode)&&<label className="block text-xs">{reviewMode==='manual'?'Dadi separati da virgola':'Successi'}<input className={masterField} value={evidence} disabled={busy} onChange={e=>setEvidence(e.target.value)}/></label>}
          <label className="block text-xs">Pokémon presente<select className={masterField} value={pokemon} disabled={busy} onChange={e=>{clear();setPokemon(e.target.value);setSupportMode('die');}}><option value="">Nessuno</option>{data.supportPokemon?.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          {pokemon&&kind==='crafting'&&r?.id==='CUC-011'&&<label className="block text-xs">Supporto<select className={masterField} value={supportMode} disabled={busy} onChange={e=>{clear();setSupportMode(e.target.value);}}><option value="die">+1 dado</option><option value="requirement">Refrigerazione al posto della capacità</option></select></label>}
          <p className="text-xs">Il Master verifica la pertinenza della mossa o abilità, la compatibilità dei materiali e le eventuali prove fisiche. Nessun costo prima della conferma.</p>
          <button className={silphSecondary} disabled={!canPreview||!!pending} onClick={()=>void run(requestReview)}>Richiedi autorizzazione</button>
        </details>
        {preview&&<div className="rounded-lg border border-cyan-500/40 p-3 space-y-2">
          <p className="font-mono text-cyan-200">Anteprima · {preview.value.costUT} UT</p>
          <p className="text-sm">{preview.value.pool===null?'Nessun tiro':preview.value.pool+' dadi D6'}{preview.value.difficulty!==undefined&&preview.value.pool!==null?' · Difficoltà '+preview.value.difficulty:''}</p>
          {preview.value.pool!==null&&<p className="text-xs">{attrs[preview.value.breakdown.attribute]??preview.value.breakdown.attribute} {preview.value.breakdown.attributeValue} + {attrs[preview.value.breakdown.skill]??preview.value.breakdown.skill} {preview.value.breakdown.skillValue} + modulo {preview.value.breakdown.moduleBonus}{preview.value.timeBonus!==undefined?' + tempo '+preview.value.timeBonus:''}</p>}
          {preview.value.targetMinimum!=null&&<p className="text-xs">Soglia minima ricerca mirata: {preview.value.targetMinimum}</p>}
          <p className="text-xs">Confermare consuma le UT anche in caso di fallimento.</p>
          <button className={silphAction} disabled={busy||!!pending&&!checkedMissing} onClick={()=>void run(resolve)}>Conferma attività</button>
          {preview.value.mode==='digital'&&cooperation?.ready&&<div className="space-y-2"><label className="block text-xs">Aiutante<select aria-label="Aiutante" className={masterField} value={helper} disabled={busy} onChange={e=>setHelper(e.target.value)}><option value="">Nessuno</option>{cooperation.candidates.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><button className={silphSecondary} disabled={busy||!helper||!!pending} onClick={()=>void run(invite)}>Invita · +1 dado</button></div>}
        </div>}
      </>}
    </>}
    {data?.ready&&<div className="border-t border-slate-700 pt-2 space-y-2"><button className={silphSecondary} disabled={busy} onClick={()=>void run(loadReviews)}>Aggiorna autorizzazioni</button>
      {reviews.map(r=><article key={r.id} className="border border-slate-700 rounded p-2 space-y-1"><p className="text-sm">{r.summary.label} · {r.summary.costUT} UT · {r.status==='pending'?'In attesa':r.status==='approved'?'Approvata':'Rifiutata'}</p>{r.note&&<p className="text-xs">{r.note}</p>}{r.status==='approved'&&<button className={silphAction} disabled={busy||!!pending&&!checkedMissing} onClick={()=>void run(()=>previewReview(r))}>Anteprima autorizzata</button>}</article>)}
    </div>}
    {data?.ready&&<div className="border-t border-slate-700 pt-2 space-y-2"><button className={silphSecondary} disabled={busy} onClick={()=>void run(loadCooperation)}>Aggiorna collaborazioni</button>
      {cooperation?.ready===false&&<p className="text-xs">Collaborazione non inizializzata.</p>}
      {cooperation?.ready&&cooperation.proposals.map(p=><article key={p.id} className="border border-slate-700 rounded p-2 space-y-1">
        <p className="font-mono text-cyan-200">{p.summary.label}{p.summary.target?' · '+name(p.summary.target):''}</p>
        <p className="text-xs">{p.principalName} → {p.helperName} · giorno {p.day} · {p.summary.costUT} UT ciascuno · {p.summary.pool} dadi</p>
        <p className="text-xs">{Object.entries(p.summary.inputs).map(([s,q])=>q+' × '+name(s)).join(', ')} · Un solo risultato al principale</p>
        <p className="text-xs">{({pending:'In attesa',accepted:'Accettato',declined:'Rifiutato',cancelled:'Annullato',used:'Utilizzato'} as Record<string,string>)[p.status]??p.status}</p>
        {p.direction==='incoming'&&p.status==='pending'&&<button className={silphAction} disabled={busy} onClick={()=>void run(()=>decideInvite(p.id,true))}>Accetta collaborazione</button>}
        {['pending','accepted'].includes(p.status)&&<button className={silphSecondary} disabled={busy} onClick={()=>void run(()=>decideInvite(p.id,p.direction==='incoming'?false:null))}>{p.direction==='incoming'?'Rifiuta collaborazione':'Annulla invito'}</button>}
        {p.direction==='outgoing'&&p.status==='accepted'&&<button className={silphAction} disabled={busy||!!pending&&!checkedMissing} onClick={()=>void run(()=>executeInvite(p.id))}>Avvia collaborazione · {p.summary.costUT} UT ciascuno</button>}
      </article>)}
    </div>}
    {receipt&&<div role="status" className="border border-cyan-500/40 rounded-lg p-3 space-y-1"><p className="font-mono text-cyan-200">{receipt.status==='succeeded'?'Attività completata':receipt.result.critical?'Fallimento critico':'Attività fallita'} · {receipt.costUT} UT</p>
      {receipt.result.roll.successes!==null&&<p className="text-sm">Successi: {receipt.result.roll.successes}{receipt.result.roll.dice?' · Dadi '+receipt.result.roll.dice.join(', '):''}</p>}
      <p className="text-sm">Ottenuto: {Object.entries(receipt.result.outputs).map(([s,q])=>q+' × '+name(s)).join(', ')||'Nessun oggetto'}</p>
      {!!receipt.result.consumed&&<p className="text-xs">Consumati: {Object.entries(receipt.result.consumed).map(([s,q])=>q+' × '+name(s)).join(', ')||'Nessun ingrediente'}</p>}
    </div>}
  </section>;
}
