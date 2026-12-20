import {itemThumbnail} from '../services/itemThumbnail';
import {DeviceHeaderButton} from './DeviceHeader';
import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,BookOpen,CheckCircle2,ChevronRight,Clock,Hammer,Hand,Package,RefreshCw,Search,SlidersHorizontal,Wrench,AlertTriangle,MapPin,Archive,ArchiveRestore,X} from 'lucide-react';
import {ProtectedImage} from './ProtectedImage';
import {resolveMergedItemImageUrl} from '../services/pokeApiItemService';
import {CampaignSessionError,type BoundCampaignClient,type Membership} from '../services/campaignSession';
import {EntitySegments} from './entities/EntityMasterFields';
import {masterField,NumberStepper} from './MasterRecordFields';
import {silphAction,silphSecondary,silphPanel} from './silphTheme';

type Kind='crafting'|'foraging';
type Review={id:string;kind:Kind;status:string;day:number;note:string|null;command:unknown;summary:{label:string;mode:string;costUT:number;pool:number|null;support:{pokemonId:number|null;bonusDice:number;substitution:string|null}}};
type Cooperation={ready:boolean;candidates:{id:number;name:string}[];proposals:{id:string;status:string;day:number;direction:'incoming'|'outgoing';principalName:string;helperName:string;summary:{label:string;target:string|null;pool:number;costUT:number;inputs:Record<string,number>}}[]};
type Ref={slug:string;name:string};
type Ingredient={quantity:number;slug?:string;name?:string;group?:string;allowed_items?:Ref[];distinct_items?:boolean};
type Station={kind:'entity'|'portable';id:number;name:string;specialization:string;level:number;capabilities:string[];revision?:string;entityRevision?:string};
type Recipe={id:string;name:string;category:string;costUT:number;station:{specialization:string;min_level:number;extra_capabilities:string[]};ingredients:Ingredient[];module:string|null;mode:'digital'|'no_roll';masterReview:boolean;situational?:boolean};
type Day={day:number|null;available:boolean;trainerId:number;window:{revision:string}|null;budget:{revision:string;remainingUT:number}|null};
type ForagingLocation={locationId:number;name:string;revision:string;remaining:number|null;activities:string[];materials?:Record<string,Ref[]>;description?:string|null;imageUrl?:string|null};
type CraftPresentation={
  items:Record<string,{name:string;description:string;imageUrl:string|null}>;
  recipes:Record<string,{mainSlug:string|null;outputs:{slug:string;name:string;quantity:number}[][]}>;
  stations?:Record<string,{itemSlug:string}>;
  availableByStation:Record<string,Record<string,number>>;
};
type Catalogue={readOnly?:boolean;craftingPreview?:boolean;foragingDigital?:boolean;willCurrent?:number;ready:boolean;day:Day;current:{locationId:number;positionRevision:number}|null;recipes:Recipe[];stations:Station[];portable:Station[];resources:{revision:string;remaining:number|null;activities:string[]}|null;foragingLocations:ForagingLocation[];suspended?:boolean;modules:string[];items:Ref[];supportPokemon?:{id:number;name:string}[];craftingPresentation?:CraftPresentation};
type Preview={kind:Kind;costUT:number;mode:string;token:string;pool:number|null;difficulty?:number;timeBonus?:number;targetMinimum?:number|null;breakdown:{attribute:string;attributeValue:number;skill:string;skillValue:number;moduleBonus:number;module:string|null;pokemonBonus?:number};inputs?:Record<string,number>};
type Receipt={id:string;kind:Kind;requestKey:string;status:'succeeded'|'failed';costUT:number;result:{roll:{mode:string;dice:number[]|null;successes:number|null};critical?:boolean;outputs:Record<string,number>;consumed?:Record<string,number>}};
const activityNames:Record<string,string>={collection:'Raccolta',extraction:'Estrazione',recovery:'Recupero',recycling:'Riciclo ambientale'};
const attrs:Record<string,string>={dexterity:'Destrezza',insight:'Intuito',clever:'Astuzia',crafts:'Artigianato',science:'Scienza',medicine:'Medicina',cooking:'Cucina',nature:'Natura',alert:'Allerta'};
const stationKey=(s:Station)=>s.kind+':'+s.id;
const FREE_STATION='free';
const stationLabels:Record<string,string>={crafts:'Artigianato',cooking:'Cucina',medicine:'Medicina',technology:'Tecnologia',balls:'Poké Ball',chemistry:'Chimica'};
type RecipeFilter='all'|'materials'|'missing'|'check'|'review';
const filterLabels:Record<RecipeFilter,string>={all:'Tutte',materials:'Materiali disponibili',missing:'Materiali mancanti',check:'Da verificare',review:'Autorizzazione Master'};
function stationRecipeState(recipe:Recipe,station:Station|undefined,stationId:string,hasSupport:boolean):'compatible'|'support'|'excluded'{
  if(stationId===FREE_STATION)return recipe.station.min_level===0?'compatible':'excluded';
  if(!station||recipe.station.min_level===0||station.specialization!==recipe.station.specialization||station.level<recipe.station.min_level)return 'excluded';
  const missing=recipe.station.extra_capabilities.filter(c=>!station.capabilities.includes(c));
  if(!missing.length)return 'compatible';
  return recipe.id==='CUC-011'&&hasSupport&&missing.every(c=>c==='cooling')?'support':'excluded';
}
function materialState(recipe:Recipe,stock:Record<string,number>|undefined):'materials'|'missing'|'check'{
  if(!stock)return 'check';
  const fixed:Record<string,number>={};
  for(const g of recipe.ingredients)if(!g.group&&g.slug)fixed[g.slug]=(fixed[g.slug]??0)+g.quantity;
  if(Object.entries(fixed).some(([slug,q])=>Number.isSafeInteger(stock[slug])&&stock[slug]<q))return 'missing';
  if(recipe.ingredients.some(g=>!!g.group||!g.slug)||Object.keys(fixed).some(slug=>!Number.isSafeInteger(stock[slug])))return 'check';
  return 'materials';
}
function CraftImage({item,large=false,station=false,reward=false}:{item?:CraftPresentation['items'][string];large?:boolean;station?:boolean;reward?:boolean}){
  const src=item?resolveMergedItemImageUrl(item.name,item.imageUrl):undefined;
  const [failed,setFailed]=useState(false);
  useEffect(()=>setFailed(false),[src]);
  const Fallback=station?Wrench:Package;
  return <div className={(reward?'size-14 sm:size-16 shrink-0 rounded-lg border border-slate-800 bg-slate-950 p-1':' '+(large?'size-28 sm:size-36':'size-16 sm:size-20')+' shrink-0 rounded-lg border border-slate-800 bg-slate-900 p-2')+' flex items-center justify-center overflow-hidden'}>
    {src&&!failed?<ProtectedImage loading="lazy" decoding="async" src={itemThumbnail(src)} alt={item?.name??''} className={"w-full h-full object-contain"+(reward?" filter drop-shadow-[0_2px_4px_rgba(0,0,0,0.7)]":"")} style={reward?{imageRendering:src.startsWith("/assets/aistudio/")?"auto":"pixelated"}:undefined} onError={()=>setFailed(true)}/>:<Fallback className="size-8 text-slate-500"/>}
  </div>;
}
export function ForagingCover({client,path,refreshKey}:{client:BoundCampaignClient;path?:string|null;refreshKey?:unknown}){
  const [image,setImage]=useState<{path:string;url:string}|null>(null),[failed,setFailed]=useState(false);
  useEffect(()=>{let active=true,blob:string|null=null;setImage(null);setFailed(false);
    if(path)void client.media(path).then(url=>{if(!active){client.releaseMedia(url);return;}blob=url;setImage({path,url});}).catch(()=>{if(active)setFailed(true);});
    return()=>{active=false;if(blob)client.releaseMedia(blob);};
  },[client,path,refreshKey]);
  return <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-slate-800 bg-slate-950 flex items-center justify-center">
    {image&&image.path===path?<img src={image.url} alt="" className="size-full object-cover" onError={()=>{setImage(null);setFailed(true);}}/>:<div className="flex flex-col gap-2 items-center justify-center size-full bg-gradient-to-br from-emerald-950/60 to-slate-950"><MapPin className="size-9 text-emerald-400/60"/>{failed&&<span className="text-[10px] text-amber-300">Copertina non disponibile · aggiorna la vista</span>}</div>}
  </div>;
}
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
// UI-only archive: store opaque identifiers, never requests, notes or tokens.
function readArchived(key:string):string[]{
  try{const v:unknown=JSON.parse(localStorage.getItem(key)??'[]');return Array.isArray(v)?v.filter((x):x is string=>typeof x==='string'&&/^(review|invite):[0-9]+$/.test(x)).slice(-500):[];}catch{return [];}
}
function obsoleteReview(r:Review,day:Day|undefined):boolean{
  if(!day||day.day===null)return false;
  if(r.day!==day.day)return true;
  if(r.status!=='approved'||!r.command||typeof r.command!=='object')return false;
  const cmd=r.command as {windowRevision?:string;budgetRevision?:string};
  return (!!day.window&&typeof cmd.windowRevision==='string'&&cmd.windowRevision!==day.window.revision)||
    (!!day.budget&&typeof cmd.budgetRevision==='string'&&cmd.budgetRevision!==day.budget.revision);
}
export function CraftingPlayer({client,membership,onChanged,requestedKind}:{client:BoundCampaignClient;membership:Membership;onChanged:()=>void;requestedKind?:Kind}){
  const [data,setData]=useState<Catalogue|null>(null),[kind,setKind]=useState<Kind>(requestedKind??'crafting'),[recipeId,setRecipeId]=useState(''),[stationId,setStationId]=useState(''),[groups,setGroups]=useState<Record<number,string[]>>({}),[module,setModule]=useState(''),[activity,setActivity]=useState(''),[ut,setUt]=useState(1),[target,setTarget]=useState('');
  const [pushFate,setPushFate]=useState(false);
  const [foragingLocation,setForagingLocation]=useState('');
  const [preview,setPreview]=useState<{value:Preview;kind:Kind;command:unknown}|null>(null),[receipt,setReceipt]=useState<Receipt|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const storage='pokelar.cf.pending:'+membership.campaignId+':'+membership.trainerId;
  const [pending,setPending]=useState<string|null>(()=>readPending(storage)),[checkedMissing,setCheckedMissing]=useState(false);
  const archiveKey='pokelar.cf.archive:'+membership.campaignId+':'+membership.trainerId;
  const [archiveState,setArchiveState]=useState(()=>({key:archiveKey,ids:readArchived(archiveKey)}));
  const archived=archiveState.key===archiveKey?archiveState.ids:readArchived(archiveKey);
  const [showReviewArchive,setShowReviewArchive]=useState(false),[showInviteArchive,setShowInviteArchive]=useState(false);
  function archive(id:string,hide:boolean){
    const ids=(hide?[...new Set([...archived,id])]:archived.filter(x=>x!==id)).slice(-500);
    setArchiveState({key:archiveKey,ids});
    try{localStorage.setItem(archiveKey,JSON.stringify(ids));}catch{/* keep current mount's archive */}
  }
  const live=useRef(false),lock=useRef(false);
  const [reviews,setReviews]=useState<Review[]>([]),[reviewMode,setReviewMode]=useState('digital'),[pokemon,setPokemon]=useState(''),[supportMode,setSupportMode]=useState('die'),[evidence,setEvidence]=useState('');
  async function loadReviews(){const v=await client.scoped<{ready:boolean;reviews:Review[]}>('/api/activities/cf/reviews');if(live.current)setReviews(v.reviews);}
  const [cooperation,setCooperation]=useState<Cooperation|null>(null),[helper,setHelper]=useState('');
  async function loadCooperation(){const v=await client.scoped<Cooperation>('/api/activities/cf/collaboration');if(live.current)setCooperation(v);}
  async function refreshAll(){const catalogue=await load();if(!catalogue.readOnly||catalogue.foragingDigital)await Promise.all([loadReviews(),loadCooperation()]);}
  async function load(){
    const value=parseCatalogue(await client.scoped<Catalogue>('/api/activities/cf'),membership);
    if(live.current){setData(value);setPreview(null);setReviewSummary(false);}
    return value;
  }
  async function run(work:()=>Promise<void>){
    if(lock.current)return;lock.current=true;setBusy(true);setError('');
    try{await work();}catch(e){if(live.current)setError(errorText(e));}
    finally{lock.current=false;if(live.current)setBusy(false);}
  }
  useEffect(()=>{live.current=true;void run(refreshAll);return()=>{live.current=false;};},[client]);
  const clear=()=>{setPreview(null);setReceipt(null);setError('');setReviewSummary(false);};
  const [recipeQuery,setRecipeQuery]=useState('');
  const [recipeFilter,setRecipeFilter]=useState<RecipeFilter>('all');
  const [reviewSummary,setReviewSummary]=useState(false);
  const lastRequestedKind=useRef(requestedKind);
  useEffect(()=>{if(requestedKind&&requestedKind!==lastRequestedKind.current&&requestedKind!==kind){setKind(requestedKind);setPreview(null);setReviewSummary(false);setModule('');}if(requestedKind)lastRequestedKind.current=requestedKind;},[requestedKind,kind]);
  const r=data?.recipes?.find(x=>x.id===recipeId);
  const allStations=[...(data?.stations??[]),...(data?.portable??[])];
  const chosenStation=allStations.find(s=>stationKey(s)===stationId);
  const stationValid=stationId===FREE_STATION||!!chosenStation;
  const hasSupport=!!data?.supportPokemon?.length;
  const recipeStationState=r?stationRecipeState(r,chosenStation,stationId,hasSupport):'excluded';
  const presentation=data?.craftingPresentation;
  const stock=stationValid?presentation?.availableByStation?.[stationId]:undefined;
  const visibleRecipes=(data?.recipes??[]).filter(x=>stationRecipeState(x,chosenStation,stationId,hasSupport)!=='excluded')
    .filter(x=>(x.name+' '+x.category+' '+x.id).toLocaleLowerCase('it').includes(recipeQuery.trim().toLocaleLowerCase('it')))
    .filter(x=>recipeFilter==='all'||(recipeFilter==='review'?(x.masterReview||stationRecipeState(x,chosenStation,stationId,hasSupport)==='support'):materialState(x,stock)===recipeFilter));
  const craftingNeedsReview=!!r&&(r.masterReview||r.mode!=='no_roll'&&reviewMode!=='digital'||!!pokemon);
  const navigationLocked=busy||!!pending&&!checkedMissing;
  function resetRecipe(next=''){
    clear();setRecipeId(next);setGroups({});setModule('');setPokemon('');setSupportMode('die');setReviewMode('digital');setEvidence('');setHelper('');
  }
  function chooseStation(next:string){
    resetRecipe();setStationId(next);setRecipeQuery('');setRecipeFilter('all');
  }
  const stations=r?[...(data?.stations??[]),...(data?.portable??[])].filter(s=>s.specialization===r.station.specialization&&s.level>=r.station.min_level&&r.station.extra_capabilities.every(c=>s.capabilities.includes(c)||(r.id==='CUC-011'&&!!pokemon&&supportMode==='requirement'&&c==='cooling'))):[];
  const selected=stations.find(s=>stationKey(s)===stationId);
  const groupsValid=!!r&&r.ingredients.every((g,i)=>!g.group||((groups[i]?.length===g.quantity)&&groups[i].every(x=>g.allowed_items?.some(a=>a.slug===x))&&(!g.distinct_items||new Set(groups[i]).size===g.quantity)));
  const day=data?.day,current=data?.current,resources=data?.foragingLocations?.find(x=>String(x.locationId)===foragingLocation);
  const foragingDigital=kind==='foraging'&&data?.readOnly&&data.foragingDigital;
  const craftingPreviewOnly=kind==='crafting'&&data?.readOnly&&data.craftingPreview;
  const canPreview=!!(data?.ready&&(!data.readOnly||foragingDigital||craftingPreviewOnly)&&day?.available&&day.day!==null&&day.window&&day.budget&&!data.suspended&&(kind==='foraging'||!!current)&&!busy&&(!pending||checkedMissing)&&
    (kind==='crafting'?r&&stationValid&&recipeStationState!=='excluded'&&groupsValid&&(r.station.min_level===0||selected)&&r.costUT<=day.budget.remainingUT:resources&&resources.activities.includes(activity)&&(!target||resources.materials?.[activity]?.some(m=>m.slug===target))&&ut>=1&&ut<=(activity==='collection'?3:4)&&(!target||ut>=2)&&ut<=day.budget.remainingUT&&(resources.remaining===null||ut<=resources.remaining)));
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
    const common={day:day.day,windowRevision:day.window.revision,budgetRevision:day.budget.revision,positionRevision:current?.positionRevision??0,pushFate:pushFate&&(kind==='foraging'||r?.mode!=='no_roll'),module:module||null};
    if(kind==='foraging'){if(!resources||!resources.activities.includes(activity))throw new Error('Seleziona un luogo abilitato.');return {...common,mode:'digital',locationId:resources.locationId,resourceRevision:resources.revision,activity,ut,target:target||null};}
    const counts:Record<number,Record<string,number>>={};
    for(const [index,choices] of Object.entries(groups)){const row:Record<string,number>={};for(const slug of choices)row[slug]=(row[slug]??0)+1;counts[Number(index)]=row;}
    return {...common,recipeId:r!.id,groups:counts,mode:r!.mode,station:r!.station.min_level===0?null:selected?.kind==='entity'?{kind:'entity',id:selected.id,revision:selected.revision,entityRevision:selected.entityRevision}:{kind:'portable',id:selected!.id}};
  }
  async function requestReview(){
    const base=command();const mode=kind==='crafting'&&r?.mode==='no_roll'?'no_roll':reviewMode;
    const support=pokemon?{pokemonId:Number(pokemon),mode:supportMode,...(supportMode==='requirement'?{requirementKey:'cooling'}:{})}:undefined;
    const cmd={...base,mode,pushFate:mode!=='no_roll'&&pushFate,...(support?{support}:{}),...(mode==='manual'?{evidence:evidence.trim()?evidence.trim().split(/[\s,]+/).map(Number):[]}:mode==='successes'?{evidence:Number(evidence)}:{})};
    await client.scoped('/api/activities/cf/request-review','POST',{kind,command:cmd,requestKey:crypto.randomUUID()});
    if(live.current){setPreview(null);setReviewSummary(false);await loadReviews();}
  }
  async function previewReview(r:Review){
    const value=await client.scoped<Preview>('/api/activities/cf/preview','POST',{kind:r.kind,command:r.command});
    if(live.current){setPreview({kind:r.kind,command:r.command,value});setReviewSummary(false);setReceipt(null);}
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
    try{const catalogue=await load();if(!catalogue.readOnly||catalogue.foragingDigital)await loadReviews();}catch{if(live.current)setError('Ricevuta acquisita. Aggiorna il catalogo.');}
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
  const craftStep=receipt?.kind==='crafting'||preview?.kind==='crafting'||reviewSummary?4:!stationId||!stationValid?1:!r||recipeStationState==='excluded'?2:3;
  const previewCmd=preview?.command as {recipeId?:string;station?:{kind:string;id:number}|null;support?:{pokemonId:number;mode:string};mode?:string;module?:string|null}|undefined;
  const previewRecipe=preview?.kind==='crafting'?data?.recipes.find(x=>x.id===previewCmd?.recipeId):undefined;
  const previewStation=previewCmd?.station?allStations.find(x=>stationKey(x)===previewCmd.station!.kind+':'+previewCmd.station!.id):undefined;
  const prepVisible=kind==='foraging'||(craftStep===3&&!!r);
  const picture=(recipe:Recipe)=>{const slug=presentation?.recipes?.[recipe.id]?.mainSlug;return slug?presentation?.items?.[slug]:undefined;};
  const fixedAndChosen:Record<string,number>={};
  if(r)r.ingredients.forEach((g,i)=>{if(g.group){for(const slug of groups[i]??[])if(slug)fixedAndChosen[slug]=(fixedAndChosen[slug]??0)+1;}else if(g.slug)fixedAndChosen[g.slug]=(fixedAndChosen[g.slug]??0)+g.quantity;});
  const knownMissing=Object.entries(fixedAndChosen).some(([slug,q])=>Number.isSafeInteger(stock?.[slug])&&stock![slug]<q);
  const currentReviews=reviews.filter(r=>r.kind===kind);
  const reviewIsArchived=(r:Review)=>obsoleteReview(r,day)||(r.status!=='pending'&&archived.includes('review:'+r.id));
  const activeReviews=currentReviews.filter(r=>!reviewIsArchived(r)),pastReviews=currentReviews.filter(reviewIsArchived);
  const proposals=cooperation?.proposals??[];
  const inviteIsArchived=(p:Cooperation['proposals'][number])=>p.status==='used'||(!['pending','accepted'].includes(p.status)&&archived.includes('invite:'+p.id));
  const activeInvites=proposals.filter(p=>!inviteIsArchived(p)),pastInvites=proposals.filter(inviteIsArchived);
  const renderReview=(r:Review,past:boolean)=>{
    const obsolete=obsoleteReview(r,day),status=obsolete&&r.status!=='declined'?'Superata':r.status==='pending'?'In attesa':r.status==='approved'?'Approvata':r.status==='declined'?'Rifiutata':r.status==='used'?'Utilizzata':r.status;
    return <article key={r.id} className="rounded-lg border border-slate-800 bg-slate-900 p-2.5 space-y-2">
      <div className="flex items-start gap-2"><div className="flex-1 min-w-0"><p className="text-sm font-semibold break-words">{activityNames[r.summary.label]??r.summary.label} · {r.summary.costUT} UT</p><p className="text-[11px] font-mono text-slate-400">Giorno {r.day}</p></div><span className={'text-xs font-mono '+(obsolete?'text-slate-400':r.status==='approved'?'text-emerald-300':r.status==='pending'?'text-amber-300':'text-rose-300')}>{status}</span>
      {!past&&r.status!=='pending'&&<button type="button" className="silph-tasto-menu" title="Archivia autorizzazione" aria-label="Archivia autorizzazione" disabled={busy||!!pending} onClick={()=>archive('review:'+r.id,true)}><Archive className="size-4"/></button>}
      {past&&!obsolete&&<button type="button" className="silph-tasto-menu" title="Ripristina autorizzazione" aria-label="Ripristina autorizzazione" disabled={busy} onClick={()=>archive('review:'+r.id,false)}><ArchiveRestore className="size-4"/></button>}</div>
      {r.note&&<p className="text-xs break-words text-slate-300">{r.note}</p>}
      {obsolete&&r.status!=='declined'&&<p className="text-[11px] text-slate-400">Il contesto dell'attività è cambiato. Questa autorizzazione non è più utilizzabile.</p>}
      {!past&&!obsolete&&r.status==='approved'&&<button type="button" className={silphAction} disabled={busy||!!pending&&!checkedMissing} onClick={()=>void run(()=>previewReview(r))}>Anteprima autorizzata</button>}
    </article>;
  };
  return <section aria-label="Crafting e Foraging giocatore" className={kind==='crafting'?'silph-container min-w-0':silphPanel+' p-3 space-y-3 min-w-0'}>
    <div className="silph-titolo-container gap-2"><h5 className={'flex items-center gap-2 font-mono text-xs font-bold uppercase '+(kind==='crafting'?'text-orange-400':'text-emerald-400')}><Hammer className="size-4 shrink-0"/>{kind==='crafting'?'Crafting e cucina':'Foraging'}</h5><DeviceHeaderButton kind="refresh" className="silph-tasto-menu" disabled={busy} onClick={()=>void run(refreshAll)}><RefreshCw className="size-3"/>Aggiorna catalogo</DeviceHeaderButton></div>
    {error&&<p role="alert" className="text-sm text-amber-300 break-words">{error}</p>}
    {pending&&<div className="space-y-2 border border-amber-500/40 rounded-lg p-2"><p className="text-sm">Operazione da verificare. Nessuna ripetizione automatica.</p><button className={silphSecondary} disabled={busy} onClick={()=>void run(lookup)}>Verifica ricevuta</button></div>}
    {!data&&busy&&<p role="status">Caricamento…</p>}
    {data?.ready===false&&<p>Crafting e Foraging non ancora inizializzati.</p>}
    {data?.ready&&<>
      {data.readOnly&&!foragingDigital&&<p role="status">{craftingPreviewOnly?'Anteprima delle lavorazioni ordinarie disponibile. La risoluzione e le autorizzazioni Crafting sono in migrazione.':'Catalogo in consultazione.'}</p>}
      {data.suspended&&<p>Attività sospese durante il combattimento.</p>}
      {!data.suspended&&kind==='crafting'&&!current&&<p>Posizione non disponibile per il crafting.</p>}
      {!data.suspended&&(current||kind==='foraging'||!requestedKind)&&<>
        {!requestedKind&&<div className="flex flex-wrap gap-2">{(['crafting','foraging'] as Kind[]).map(k=><button key={k} className={silphSecondary} aria-pressed={kind===k} disabled={busy} onClick={()=>{clear();setKind(k);setModule('');}}>{k==='crafting'?'Crafting e Cooking':'Foraging'}</button>)}</div>}
        {!day?.available&&<p className="text-sm text-amber-300">Finestra attività chiusa.</p>}
        {kind==='crafting'?<>
          <div className="grid grid-cols-4 gap-1 font-mono text-[10px]">
            {['Postazione','Ricettario','Preparazione','Conferma'].map((label,i)=><div key={label} aria-current={craftStep===i+1?'step':undefined} className="min-w-0"><div className={'h-1 rounded-full '+(craftStep===i+1?'bg-orange-400':craftStep>i+1?'bg-emerald-500':'bg-slate-700')}/><span className={'block break-words pt-1 '+(craftStep===i+1?'text-orange-300':'text-slate-400')}>{i+1}. {label}</span></div>)}
          </div>
          {craftStep===1&&<div className="silph-container">
            <div className="silph-titolo-container"><h6 className="flex items-center gap-2 font-mono text-xs font-bold uppercase text-orange-400"><Wrench className="size-4"/>Postazioni accessibili</h6></div>
            {stationId&&!stationValid&&<p role="alert" className="text-sm text-amber-300">La postazione selezionata non è più disponibile. Scegline un'altra.</p>}
            {allStations.map(st=><button type="button" key={stationKey(st)} disabled={navigationLocked} className="flex w-full min-w-0 items-center gap-3 rounded-xl border border-slate-800 bg-slate-900 p-3 text-left hover:border-orange-400/60 focus-visible:outline-2 focus-visible:outline-orange-400 disabled:opacity-50" onClick={()=>chooseStation(stationKey(st))}>
              <CraftImage station item={presentation?.items?.[presentation?.stations?.[stationKey(st)]?.itemSlug??'']}/><span className="min-w-0 flex-1"><strong className="block text-sm break-words">{st.name}</strong><span className="block text-xs text-orange-300">{stationLabels[st.specialization]??st.specialization} · LV {st.level}</span><span className="block text-xs text-slate-400">{st.kind==='portable'?'Strumento portatile':'Postazione fissa'}</span><span className="block text-xs text-emerald-400">Accessibile</span></span><ChevronRight className="size-4 shrink-0 text-slate-500"/>
            </button>)}
            {data.recipes.some(x=>x.station.min_level===0)&&<button type="button" disabled={navigationLocked} className="flex w-full min-w-0 items-center gap-3 rounded-xl border border-slate-800 bg-slate-900 p-3 text-left hover:border-orange-400/60 disabled:opacity-50" onClick={()=>chooseStation(FREE_STATION)}><span className="size-16 shrink-0 rounded-lg border border-slate-800 bg-slate-950 grid place-items-center"><Hand className="size-7 text-slate-400"/></span><span className="flex-1"><strong className="block text-sm">Senza postazione</strong><span className="block text-xs text-slate-400">Solo ricette di livello 0</span></span><ChevronRight className="size-4 text-slate-500"/></button>}
            {!allStations.length&&!data.recipes.some(x=>x.station.min_level===0)&&<p className="text-sm text-slate-400">Nessuna postazione accessibile.</p>}
          </div>}
          {(craftStep===2||craftStep===3)&&<div className="flex items-center gap-2 rounded-lg border border-orange-500/30 bg-slate-900 p-2.5">
            <Wrench className="size-5 shrink-0 text-orange-400"/><div className="min-w-0 flex-1"><p className="text-sm font-bold break-words">{chosenStation?.name??'Senza postazione'}</p><p className="text-xs text-slate-400">{chosenStation?(stationLabels[chosenStation.specialization]??chosenStation.specialization)+' · LV '+chosenStation.level:'LV 0'}</p></div><button className="silph-tasto-menu" disabled={navigationLocked} onClick={()=>chooseStation('')}>Cambia</button>
          </div>}
          {craftStep===2&&<div className="silph-container">
            <div className="silph-titolo-container"><h6 className="flex items-center gap-2 font-mono text-xs font-bold uppercase text-orange-400"><BookOpen className="size-4"/>Ricettario</h6><span className="text-xs text-slate-400">{visibleRecipes.length} ricette</span></div>
            <label className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 px-2.5"><Search className="size-4 text-slate-500"/><input type="search" aria-label="Cerca nel ricettario" placeholder="Cerca nel ricettario…" value={recipeQuery} onChange={e=>setRecipeQuery(e.target.value)} className="w-full min-w-0 bg-transparent py-2 text-sm outline-none focus-visible:outline-cyan-400"/></label>
            <div className="flex flex-wrap gap-1">{(Object.keys(filterLabels) as RecipeFilter[]).map(f=><button key={f} type="button" className={'silph-tasto-menu '+(recipeFilter===f?'silph-tasto-menu-attivo':'')} aria-pressed={recipeFilter===f} onClick={()=>setRecipeFilter(f)}>{filterLabels[f]}</button>)}</div>
            <div className="grid gap-2 sm:grid-cols-2">{visibleRecipes.map(recipe=>{const state=materialState(recipe,stock),support=stationRecipeState(recipe,chosenStation,stationId,hasSupport)==='support';return <button key={recipe.id} type="button" disabled={navigationLocked} onClick={()=>resetRecipe(recipe.id)} className="flex w-full min-w-0 items-center gap-2.5 rounded-xl border border-slate-800 bg-slate-900 p-2.5 text-left hover:border-orange-400/60 focus-visible:outline-2 focus-visible:outline-orange-400 disabled:opacity-50"><CraftImage item={picture(recipe)}/><span className="min-w-0 flex-1 space-y-1"><strong className="block text-sm break-words">{recipe.name}</strong><span className="block text-[10px] font-mono text-slate-400">{recipe.category} · LV {recipe.station.min_level}</span><span className={'block text-xs '+(state==='materials'?'text-emerald-400':'text-amber-300')}>{filterLabels[state]}</span>{(recipe.masterReview||support)&&<span className="block text-[10px] text-amber-300">Autorizzazione Master</span>}</span><span className="flex shrink-0 flex-col items-end gap-2 text-xs font-mono font-bold text-cyan-200"><span>{recipe.costUT} UT</span><ChevronRight className="size-4 text-slate-500"/></span></button>;})}</div>
            {!visibleRecipes.length&&<p className="text-sm text-slate-400">Nessuna ricetta compatibile con i filtri.</p>}
          </div>}
          {craftStep===3&&r&&<>
            <div className="silph-container">
              <div className="silph-titolo-container"><button className="silph-tasto-menu" disabled={navigationLocked} onClick={()=>resetRecipe()}><ArrowLeft className="size-3"/>Ricettario</button><span className="text-[10px] font-mono text-orange-300">{r.id}</span></div>
              <div className="flex min-w-0 items-start gap-3"><CraftImage item={picture(r)} large/><div className="min-w-0 flex-1 space-y-2"><h6 className="text-base sm:text-lg font-bold font-display break-words">{r.name}</h6><p className="text-xs text-slate-400">{r.category} · LV {r.station.min_level}</p>{picture(r)?.description&&<p className="text-sm text-slate-300 whitespace-pre-wrap break-words">{picture(r)?.description}</p>}<p className="font-mono text-sm font-bold text-cyan-200">{r.costUT} UT</p></div></div>
              <div className="grid gap-2 sm:grid-cols-2"><div className="rounded-lg border border-slate-800 bg-slate-900 p-2.5"><p className="font-mono text-[10px] text-slate-400 uppercase">Postazione</p><p className={recipeStationState==='support'?'text-sm text-amber-300':'text-sm text-emerald-400'}>{recipeStationState==='support'?'Refrigerazione: serve Pokémon autorizzato':'Compatibile'}</p></div><div className="rounded-lg border border-slate-800 bg-slate-900 p-2.5"><p className="font-mono text-[10px] text-slate-400 uppercase">Prova</p><p className="text-sm">{r.mode==='no_roll'?'Senza prova':r.situational?'Situazionale':'Richiesta'}</p></div></div>
              <div className="rounded-lg border border-slate-800 bg-slate-900 p-2.5 space-y-1"><p className="font-mono text-[10px] font-bold text-orange-300 uppercase">Risultati possibili</p>{(presentation?.recipes?.[r.id]?.outputs??[]).map((out,i)=><p key={i} className="text-sm">{out.map(o=>o.quantity+' × '+o.name).join(' · ')}</p>)}{!presentation?.recipes?.[r.id]?.outputs?.length&&<p className="text-xs text-slate-400">Dettaglio non disponibile.</p>}<p className="text-[10px] text-slate-400">L'esito dipende dalla prova e dalle regole della ricetta.</p></div>
              {r.masterReview&&<p className="text-xs text-amber-300">Richiede autorizzazione specifica del Master.</p>}
            </div>
            <div className="silph-container">
              <div className="silph-titolo-container"><h6 className="flex items-center gap-2 font-mono text-xs font-bold uppercase text-orange-400"><Package className="size-4"/>Materiali necessari</h6></div>
              {r.ingredients.map((g,i)=>{const available=g.slug?stock?.[g.slug]:undefined;const required=g.slug?fixedAndChosen[g.slug]??g.quantity:g.quantity;const known=Number.isSafeInteger(available);return <div key={i} className="rounded-lg border border-slate-800 bg-slate-900 p-2 space-y-2"><div className="flex items-center gap-2"><CraftImage item={g.slug?presentation?.items?.[g.slug]:undefined}/><div className="min-w-0 flex-1"><p className="text-sm font-medium break-words">{g.group??g.name}</p><p className="text-xs text-slate-400">Richiesti: {g.quantity}{!g.group?' · Disponibili: '+(known?available:'da verificare'):''}</p>{!g.group&&known&&<div className="mt-1 h-1 rounded-full bg-slate-800 overflow-hidden"><div className={'h-full '+(available!>=required?'bg-emerald-400':'bg-amber-400')} style={{width:Math.min(100,100*available!/Math.max(1,required))+'%'}}/></div>}</div>{!g.group&&(known?(available!>=required?<CheckCircle2 className="size-4 text-emerald-400"/>:<AlertTriangle className="size-4 text-amber-400"/>):<span className="text-xs text-slate-500">?</span>)}</div>
              {g.group&&Array.from({length:g.quantity},(_,n)=><label key={n} className="block text-xs">{g.group} · {n+1}<select className={masterField} value={groups[i]?.[n]??''} disabled={navigationLocked} onChange={e=>{clear();setGroups(old=>{const values=Array.from({length:g.quantity},(_,j)=>old[i]?.[j]??'');values[n]=e.target.value;return {...old,[i]:values};});}}><option value="">Seleziona ingrediente</option>{g.allowed_items?.map(x=><option key={x.slug} value={x.slug}>{x.name}{Number.isSafeInteger(stock?.[x.slug])?' · '+stock![x.slug]+' disponibili':''}</option>)}</select></label>)}</div>;})}
              {knownMissing&&<p role="status" className="text-xs text-amber-300">Alcuni materiali selezionati non sono sufficienti. Aggiorna il catalogo se la Borsa è cambiata.</p>}
            </div>
          </>}
        </>:<>
          <section className="silph-container space-y-2" aria-label="Luogo di raccolta">
            <div className="silph-titolo-container"><h6 className="flex items-center gap-2 font-mono text-xs font-bold uppercase text-emerald-300"><MapPin className="size-4"/>Luogo di raccolta</h6></div>
            <div className="grid gap-2 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
              {(data.foragingLocations??[]).map(l=>{const chosen=String(l.locationId)===foragingLocation;return <button key={l.locationId} type="button" aria-pressed={chosen} disabled={navigationLocked} className={'flex min-w-0 flex-col gap-2 rounded-xl border p-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-emerald-400 disabled:opacity-50 '+(chosen?'border-emerald-400/80 bg-emerald-950/40 ring-1 ring-emerald-400/30':'border-slate-800 bg-slate-900/90 hover:border-emerald-500/50')} onClick={()=>{if(chosen)return;clear();setForagingLocation(String(l.locationId));setActivity('');setUt(1);setTarget('');setModule('');setPokemon('');setHelper('');}}>
                <ForagingCover client={client} path={l.imageUrl} refreshKey={data}/>
                <div className="flex items-start gap-2"><strong className="min-w-0 flex-1 text-sm break-words text-slate-100">{l.name}</strong>{chosen?<CheckCircle2 className="size-4 shrink-0 text-emerald-300"/>:<ChevronRight className="size-4 shrink-0 text-slate-500"/>}</div>
                {l.description&&<span className="text-xs text-slate-300 whitespace-pre-wrap break-words line-clamp-3">{l.description}</span>}
                <span className="text-[10px] font-mono text-slate-400 break-words">{l.activities.map(a=>activityNames[a]??a).join(' · ')}</span>
                <span className={'font-mono text-xs '+(l.remaining===0?'text-amber-300':'text-emerald-300')}>{l.remaining===null?'Capacità illimitata':l.remaining===0?'Esaurito':l.remaining+' UT disponibili'}</span>
              </button>;})}
            </div>
          </section>
          <p className="text-xs text-slate-400">Luoghi autorizzati dal Master per le attività secondarie. La posizione sulla mappa non cambia.</p>
          {!resources?<p>{data.foragingLocations?.length?'Seleziona il luogo in cui fare Foraging.':'Nessun luogo abilitato dal Master.'}</p>:<>
            <section className="silph-container space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2"><h6 className="font-mono text-xs font-bold uppercase text-emerald-300">Prepara la ricerca</h6><span className={'rounded border px-2 py-1 font-mono text-xs '+(resources.remaining===0?'border-amber-500/30 text-amber-300':'border-emerald-500/30 text-emerald-300')}>{resources.remaining===null?'Risorse illimitate':resources.remaining===0?'Risorse esaurite':resources.remaining+' UT locali disponibili'}</span></div>
              <EntitySegments label="Tipo di ricerca" value={activity} options={resources.activities.map(x=>[x,activityNames[x]??x])} disabled={busy} onChange={v=>{clear();setActivity(v);setUt(1);setModule('');setTarget('');}}/>
              <div className="grid items-start gap-3 sm:grid-cols-[minmax(150px,1fr)_2fr]"><NumberStepper label="UT ricerca" value={ut} min={target?2:1} max={activity==='collection'?3:4} master={false} disabled={busy} onChange={v=>{clear();setUt(Number(v??1));}}/><label className="block text-xs">Ricerca mirata · facoltativa<select aria-label="Ricerca mirata (facoltativa)" className={masterField} value={target} disabled={busy||!activity} onChange={e=>{clear();setTarget(e.target.value);if(e.target.value&&ut<2)setUt(2);}}><option value="">Ricerca generica</option>{(resources.materials?.[activity]??[]).map(x=><option key={x.slug} value={x.slug}>{x.name}</option>)}</select></label></div>
              {activity&&<details className="text-xs space-y-1"><summary className="cursor-pointer text-emerald-200">Materiali ottenibili in questo luogo</summary><p className="text-slate-400">{(resources.materials?.[activity]??[]).map(x=>x.name).join(' · ')||'Nessun materiale disponibile'}</p></details>}
            </section>
          </>}
        </>}
        {(!data.readOnly||foragingDigital||craftingPreviewOnly)&&prepVisible&&<div className={kind==='crafting'?'silph-container':'space-y-2'}>
        {kind==='crafting'&&<div className="silph-titolo-container"><h6 className="flex items-center gap-2 font-mono text-xs font-bold uppercase text-orange-400"><SlidersHorizontal className="size-4"/>Opzioni aggiuntive</h6></div>}
        {kind==='foraging'?<EntitySegments label="Modulo facoltativo" value={module} options={[["","Nessuno"],...data.modules.filter(x=>x==='SCAN'||x==='REPAIR'&&['recovery','recycling'].includes(activity)).map(x=>[x,x] as [string,string])]} disabled={busy} onChange={v=>{clear();setModule(v);}}/>:<label className="block text-xs">Modulo facoltativo<select aria-label="Modulo facoltativo" className={masterField} value={module} disabled={busy} onChange={e=>{clear();setModule(e.target.value);}}><option value="">Nessuno</option>{data.modules.filter(x=>kind==='crafting'?r?.mode==='digital'&&x===r.module:x==='SCAN'||(x==='REPAIR'&&['recovery','recycling'].includes(activity))).map(x=><option key={x} value={x}>{x}</option>)}</select></label>}
        {(foragingDigital||craftingPreviewOnly&&r?.mode==='digital')&&<label className="flex gap-2 text-xs"><input type="checkbox" checked={pushFate}
          disabled={busy||data.willCurrent===0&&!pushFate} onChange={event=>{setPushFate(event.target.checked);setPreview(null);}}/>
          Pushing Fate · 1 WP allenatore · +1 successo protetto</label>}
        {kind==='foraging'&&<button className={silphAction} disabled={!canPreview} onClick={()=>void run(requestPreview)}>Calcola anteprima</button>}
        {!craftingPreviewOnly&&<details className={kind==='foraging'?'silph-container space-y-3':'space-y-2'} open={kind==='crafting'&&(r?.masterReview||recipeStationState==='support')?true:undefined}><summary className="cursor-pointer text-sm font-medium">Autorizzazioni Master e supporto Pokémon</summary>
          {kind==='foraging'?<EntitySegments label="Modalità richiesta" value={reviewMode} options={[["digital","Digitale"],["manual","Dadi fisici"],["successes","Successi dichiarati"]]} disabled={busy} onChange={v=>{clear();setReviewMode(v);}}/>:<label className="block text-xs">Modalità richiesta<select className={masterField} value={reviewMode} disabled={busy} onChange={e=>{clear();setReviewMode(e.target.value);}}><option value="digital">Digitale</option><option value="manual">Dadi fisici dichiarati</option><option value="successes">Successi dichiarati</option>{kind==='crafting'&&r?.situational&&<option value="no_roll">Senza prova (situazionale)</option>}</select></label>}
          {['manual','successes'].includes(reviewMode)&&<label className="block text-xs">{reviewMode==='manual'?'Dadi separati da virgola':'Successi'}<input className={masterField} value={evidence} disabled={busy} onChange={e=>{clear();setEvidence(e.target.value);}}/></label>}
          {kind==='foraging'?<div className="rounded-lg border border-emerald-500/25 bg-emerald-950/15 p-3 space-y-2"><h6 className="font-mono text-xs text-emerald-300">Supporto Pokémon · +1 dado su autorizzazione</h6><EntitySegments label="Pokémon della squadra" value={pokemon} options={[["","Nessuno"],...(data.supportPokemon??[]).map(p=>[String(p.id),p.name] as [string,string])]} disabled={busy} onChange={v=>{clear();setPokemon(v);setSupportMode('die');}}/><p className="text-xs text-slate-400">Scegli un Pokémon della tua squadra, non in riserva, con PS maggiori di zero e non impegnato in combattimento. Non serve farlo uscire dalla Ball o collocarlo sulla mappa.</p>{!hasSupport&&<p className="text-xs text-amber-300">Nessun Pokémon della squadra disponibile.</p>}<p className="text-[11px] text-slate-400">La scelta di un luogo di Foraging non sposta il PG o i Pokémon sulla mappa.</p></div>:<label className="block text-xs">Pokémon della squadra<select className={masterField} value={pokemon} disabled={busy} onChange={e=>{clear();setPokemon(e.target.value);setSupportMode('die');}}><option value="">Nessuno</option>{data.supportPokemon?.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
          {pokemon&&kind==='crafting'&&r?.id==='CUC-011'&&<label className="block text-xs">Supporto<select className={masterField} value={supportMode} disabled={busy} onChange={e=>{clear();setSupportMode(e.target.value);}}><option value="die">+1 dado</option><option value="requirement">Refrigerazione al posto della capacità</option></select></label>}
          <p className="text-xs">Il Master verifica la pertinenza della mossa o abilità, la compatibilità dei materiali e le eventuali prove fisiche. Nessun costo prima della conferma.</p>
          {kind==='foraging'&&<button className={silphSecondary} disabled={!canPreview||!!pending} onClick={()=>void run(requestReview)}>Richiedi autorizzazione</button>}
        </details>}
        {kind==='crafting'&&<div className="space-y-2 border-t border-slate-800 pt-3"><div className="flex items-center justify-between gap-2"><span className="text-xs text-slate-400">Costo previsto</span><strong className="font-mono text-cyan-200">{r?.costUT} UT</strong></div><button className={silphAction+' w-full min-h-11'} disabled={!canPreview||knownMissing||(craftingNeedsReview&&(!!pending||craftingPreviewOnly))} onClick={()=>craftingNeedsReview?setReviewSummary(true):void run(requestPreview)}>{craftingNeedsReview?'Riepiloga richiesta':'Calcola anteprima'}<ChevronRight className="size-4"/></button></div>}
        </div>}
        {kind==='crafting'&&reviewSummary&&r&&<div className="silph-container">
          <div className="silph-titolo-container"><h6 className="font-mono text-xs font-bold uppercase text-amber-300">Riepilogo richiesta Master</h6></div>
          <div className="flex items-center gap-3"><CraftImage item={picture(r)}/><div><p className="font-bold">{r.name}</p><p className="text-xs text-slate-400">{chosenStation?.name??'Senza postazione'}</p><p className="font-mono text-cyan-200">{r.costUT} UT previste</p></div></div>
          {Object.entries(fixedAndChosen).map(([slug,q])=><p key={slug} className="text-sm">{q} × {name(slug)}</p>)}
          <label className="flex gap-2 text-xs"><input type="checkbox" checked={pushFate&&r?.mode!=='no_roll'} disabled={busy||r?.mode==='no_roll'||data.willCurrent===0&&!pushFate} onChange={event=>{setPushFate(event.target.checked);setPreview(null);}}/>Pushing Fate · 1 WP allenatore · +1 successo protetto</label>
          <p className="text-xs">Modalità: {r.mode==='no_roll'?'Senza prova':({digital:'Digitale',manual:'Dadi fisici dichiarati',successes:'Successi dichiarati',no_roll:'Senza prova'} as Record<string,string>)[reviewMode]}{pokemon?' · Supporto: '+(data.supportPokemon?.find(p=>String(p.id)===pokemon)?.name??'Pokémon selezionato'):''}{module?' · '+module:''}</p>
          <p className="text-xs text-amber-300">Nessun addebito ora. Il Master deve autorizzare il comando esatto.</p>
          <div className="flex flex-wrap gap-2"><button className="silph-tasto-menu" disabled={navigationLocked} onClick={()=>setReviewSummary(false)}><ArrowLeft className="size-3"/>Modifica preparazione</button><button className={silphAction} disabled={!canPreview||knownMissing||!!pending} onClick={()=>void run(requestReview)}>Richiedi autorizzazione</button></div>
        </div>}
        {preview&&<div className="rounded-lg border border-cyan-500/40 p-3 space-y-2">
          {preview.kind==='crafting'&&<><div className="silph-titolo-container"><h6 className="flex items-center gap-2 font-mono text-xs font-bold uppercase text-cyan-300"><CheckCircle2 className="size-4"/>Riepilogo lavorazione</h6></div><div className="flex gap-3 items-center"><CraftImage item={previewRecipe?picture(previewRecipe):undefined}/><div className="min-w-0"><p className="font-bold break-words">{previewRecipe?.name??'Lavorazione autorizzata'}</p><p className="text-xs text-slate-400">{previewCmd?.station?previewStation?.name??'Postazione selezionata':'Senza postazione'}</p></div></div><div className="grid grid-cols-2 gap-2"><div className="rounded-lg border border-slate-800 bg-slate-900 p-2"><p className="text-xs text-slate-400">Costo effettivo</p><p className="font-mono font-bold text-lg text-orange-300">{preview.value.costUT} UT</p></div><div className="rounded-lg border border-slate-800 bg-slate-900 p-2"><p className="text-xs text-slate-400">Residuo previsto</p><p className="font-mono font-bold text-lg text-cyan-200">{day?.budget?Math.max(0,day.budget.remainingUT-preview.value.costUT):'—'} UT</p></div></div>{Object.entries(preview.value.inputs??{}).map(([slug,q])=><p className="text-sm" key={slug}>{q} × {name(slug)}</p>)}{previewRecipe&&presentation?.recipes?.[previewRecipe.id]?.outputs?.map((out,i)=><p key={i} className="text-xs text-emerald-300">Risultato possibile: {out.map(o=>o.quantity+' × '+o.name).join(' · ')}</p>)}</>}
          {preview.kind==='foraging'&&<p className="font-mono text-cyan-200">Anteprima · {preview.value.costUT} UT</p>}
          <p className="text-sm">{preview.value.pool===null?'Nessun tiro':preview.value.pool+' dadi D6'}{preview.value.difficulty!==undefined&&preview.value.pool!==null?' · Difficoltà '+preview.value.difficulty:''}</p>
          {preview.value.pool!==null&&<p className="text-xs">{attrs[preview.value.breakdown.attribute]??preview.value.breakdown.attribute} {preview.value.breakdown.attributeValue} + {attrs[preview.value.breakdown.skill]??preview.value.breakdown.skill} {preview.value.breakdown.skillValue} + modulo {preview.value.breakdown.moduleBonus}{preview.value.timeBonus!==undefined?' + tempo '+preview.value.timeBonus:''}{preview.value.breakdown.pokemonBonus?' + supporto '+preview.value.breakdown.pokemonBonus:''}</p>}
          {preview.value.targetMinimum!=null&&<p className="text-xs">Soglia minima ricerca mirata: {preview.value.targetMinimum}</p>}
          {!craftingPreviewOnly&&<><p className="text-xs">Confermare consuma le UT anche in caso di fallimento.</p>
          <div className="flex flex-wrap gap-2">{preview.kind==='crafting'&&<button className="silph-tasto-menu" disabled={navigationLocked} onClick={()=>setPreview(null)}><ArrowLeft className="size-3"/>Modifica preparazione</button>}<button className={silphAction} disabled={busy||!!pending&&!checkedMissing} onClick={()=>void run(resolve)}>{preview.kind==='crafting'?'Conferma lavorazione':'Conferma attività'}</button></div>
          </>}
          {!craftingPreviewOnly&&preview.value.mode==='digital'&&!(preview.command as {approvalId?:string})?.approvalId&&cooperation?.ready&&<div className="space-y-2"><label className="block text-xs">Aiutante<select aria-label="Aiutante" className={masterField} value={helper} disabled={busy} onChange={e=>setHelper(e.target.value)}><option value="">Nessuno</option>{cooperation.candidates.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label><button className={silphSecondary} disabled={busy||!helper||!!pending} onClick={()=>void run(invite)}>Invita · +1 dado</button></div>}
        </div>}
      </>}
    </>}
    {data?.ready&&(activeReviews.length>0||pastReviews.length>0)&&<div className="silph-container">
      <div className="silph-titolo-container flex flex-wrap items-center justify-between gap-2"><h6 className="text-xs font-mono font-bold uppercase text-amber-300">Autorizzazioni Master{activeReviews.length>0?' · '+activeReviews.length:''}</h6>{pastReviews.length>0&&<button type="button" className={'silph-tasto-menu '+(showReviewArchive?'silph-tasto-menu-attivo':'')} aria-expanded={showReviewArchive} onClick={()=>setShowReviewArchive(v=>!v)}><Archive className="inline size-3.5"/> Archiviate ({pastReviews.length})</button>}</div>
      <div className="space-y-2">{activeReviews.map(r=>renderReview(r,false))}</div>
      {showReviewArchive&&pastReviews.length>0&&<div className="space-y-2">{pastReviews.map(r=>renderReview(r,true))}</div>}
    </div>}
    {data?.ready&&(cooperation?.ready===false||activeInvites.length>0||pastInvites.length>0)&&<div className="silph-container"><div className="silph-titolo-container flex flex-wrap items-center justify-between gap-2"><h6 className="text-xs font-mono font-bold uppercase text-cyan-300">Collaborazioni{activeInvites.length>0?' · '+activeInvites.length:''}</h6>{pastInvites.length>0&&<button type="button" className={'silph-tasto-menu '+(showInviteArchive?'silph-tasto-menu-attivo':'')} aria-expanded={showInviteArchive} onClick={()=>setShowInviteArchive(v=>!v)}><Archive className="inline size-3.5"/> Archiviate ({pastInvites.length})</button>}</div>
      {cooperation?.ready===false&&<p className="text-xs">Collaborazione non inizializzata.</p>}
      {cooperation?.ready&&[...activeInvites,...(showInviteArchive?pastInvites:[])].map(p=>{const past=inviteIsArchived(p);return <article key={p.id} className="border border-slate-800 bg-slate-900 rounded-lg p-2.5 space-y-1">
        <div className="flex items-start justify-between gap-2"><p className="font-mono text-cyan-200 break-words">{activityNames[p.summary.label]??p.summary.label}{p.summary.target?' · '+name(p.summary.target):''}</p>{!past&&!['pending','accepted'].includes(p.status)&&<button type="button" className="silph-tasto-menu" title="Archivia collaborazione" aria-label="Archivia collaborazione" disabled={busy} onClick={()=>archive('invite:'+p.id,true)}><Archive className="size-4"/></button>}{past&&p.status!=='used'&&<button type="button" className="silph-tasto-menu" title="Ripristina collaborazione" aria-label="Ripristina collaborazione" disabled={busy} onClick={()=>archive('invite:'+p.id,false)}><ArchiveRestore className="size-4"/></button>}</div>
        <p className="text-xs">{p.principalName} → {p.helperName} · giorno {p.day} · {p.summary.costUT} UT ciascuno · {p.summary.pool} dadi</p>
        <p className="text-xs">{Object.entries(p.summary.inputs).map(([s,q])=>q+' × '+name(s)).join(', ')} · Un solo risultato al principale</p>
        <p className="text-xs">{({pending:'In attesa',accepted:'Accettato',declined:'Rifiutato',cancelled:'Annullato',used:'Utilizzato'} as Record<string,string>)[p.status]??p.status}</p>
        {p.direction==='incoming'&&p.status==='pending'&&<button className={silphAction} disabled={busy} onClick={()=>void run(()=>decideInvite(p.id,true))}>Accetta collaborazione</button>}
        {['pending','accepted'].includes(p.status)&&<button className={silphSecondary} disabled={busy} onClick={()=>void run(()=>decideInvite(p.id,p.direction==='incoming'?false:null))}>{p.direction==='incoming'?'Rifiuta collaborazione':'Annulla invito'}</button>}
        {p.direction==='outgoing'&&p.status==='accepted'&&<button className={silphAction} disabled={busy||!!pending&&!checkedMissing} onClick={()=>void run(()=>executeInvite(p.id))}>Avvia collaborazione · {p.summary.costUT} UT ciascuno</button>}
      </article>;})}
    </div>}
    {receipt&&<div role="status" className="border border-cyan-500/40 rounded-lg p-3 space-y-1"><div className="flex items-center justify-between gap-2"><p className="font-mono text-cyan-200">{receipt.status==='succeeded'?'Attività completata':receipt.result.critical?'Fallimento critico':'Attività fallita'} · {receipt.costUT} UT</p>{receipt.kind==='foraging'&&<button type="button" title="Chiudi esito" aria-label="Chiudi esito" className="silph-tasto-menu" disabled={busy} onClick={()=>setReceipt(null)}><X className="size-4"/></button>}</div>
      {receipt.result.roll.successes!==null&&<p className="text-sm">Successi: {receipt.result.roll.successes}{receipt.result.roll.dice?' · Dadi '+receipt.result.roll.dice.join(', '):''}</p>}
      <div className="space-y-2 border-t border-slate-800 pt-3 mt-2">
        <div className="flex items-center justify-between gap-2">
          <h6 className="flex items-center gap-1.5 font-mono text-xs font-bold uppercase text-emerald-300"><Package className="size-4 shrink-0" aria-hidden="true"/>Oggetti ottenuti</h6>
          <span className="text-xs font-mono text-slate-400">{Object.values(receipt.result.outputs).reduce((total,quantity)=>total+quantity,0)} unità</span>
        </div>
        {Object.keys(receipt.result.outputs).length>0?<ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 list-none m-0 p-0">
          {Object.entries(receipt.result.outputs).map(([slug,quantity])=>{
            const item=presentation?.items?.[slug]??{name:name(slug),description:'',imageUrl:null};
            return <li key={slug} className="relative flex min-w-0 flex-col items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/90 px-2 pb-2.5 pt-7 text-center">
              <span className="absolute right-2 top-2 rounded border border-emerald-500/40 bg-emerald-950 px-1.5 font-mono text-xs font-bold text-emerald-300" aria-label={quantity+' unità ottenute'}>+{quantity}</span>
              <CraftImage item={item} reward/>
              <span className="w-full break-words text-xs font-bold text-slate-100">{item.name}</span>
            </li>;
          })}
        </ul>:<p className="text-sm text-slate-400">Nessun oggetto ottenuto.</p>}
      </div>
      {!!receipt.result.consumed&&<p className="text-xs">Consumati: {Object.entries(receipt.result.consumed).map(([s,q])=>q+' × '+name(s)).join(', ')||'Nessun ingrediente'}</p>}
      {kind==='crafting'&&receipt.kind==='crafting'&&<button className="silph-tasto-menu" disabled={busy} onClick={()=>resetRecipe()}>Torna al ricettario</button>}
    </div>}
  </section>;
}
