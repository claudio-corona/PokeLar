import {CampaignCleanup} from './CampaignCleanup';
import { Sun, Sunset, Moon, Utensils, ShieldCheck, HeartPulse, Clock, Heart, FileText, Search, Users, ChevronDown, Zap, Trash2, ShieldOff } from 'lucide-react';
import { silphCompactAction } from './silphTheme';
import {useEffect,useId,useState,useRef} from 'react';
import {apiRequest} from '../services/apiClient';
import type {BoundCampaignClient} from '../services/campaignSession';
import {invalidateCloudMasterCache} from '../services/cloudDbClient';
import type { PokemonMember } from '../types/pokelar';
import {ConditionTile} from './ConditionTile';

const phases=['Mattina','Pomeriggio','Sera'];
export const campaignDeadline=(hour:number) => `Giorno ${Math.floor(hour/24)} · ${phases[Math.floor(hour%24/8)]} · ora ${hour%24}`;
export type CampaignEffect={id:number;item:string;expires:number|null;effect:{type:string;stat?:string;amount?:number;flag?:string}};
const names:Record<string,string>={str:'Forza',dex:'Destrezza',vit:'Vitalità',spe:'Speciale',ins:'Intuito',tough:'Grinta',cool:'Classe',beauty:'Bellezza',cute:'Grazia',clever:'Acume',defense:'Difesa',specialDefense:'Difesa speciale',baseHp:'PS base',willMax:'Volontà massima'};

function campaignEffectLabel(row: CampaignEffect): string {
  return row.effect.type === 'healingBlock' && row.expires != null
    ? `Cure bloccate fino al giorno ${Math.floor(row.expires / 24)}.`
    : conditionLabel(row.effect);
}

function conditionLabel({type,stat,amount,flag}: CampaignEffect['effect']): string {
  if (type === 'satiety') return 'Protezione dalla fame';
  if (type === 'restHealing') return 'Cura in attesa di riposo confermato';
  if (type === 'campaignFlag' && flag === 'repelWildPokemon') return 'Repellente';
  if ((type === 'campaignTrait' || type === 'rareCandy') && stat && amount != null) {
    const sign = amount < 0 ? '−' : '+';
    return `${names[stat] ?? 'Attributo'} ${sign}${Math.abs(amount)}`;
  }
  return 'Effetto di campagna';
}

function TrainerCampaignEffectDetails({ row, campaignHour }: { row: CampaignEffect; campaignHour?: number | null }) {
  const hours = row.expires !== null && campaignHour != null ? Math.max(0, row.expires - campaignHour) : null;
  return <div className="space-y-0.5 text-cyan-200">
    <p>Origine · {row.item}</p>
    {row.effect.type === 'restHealing' && row.effect.amount != null && <p>Cura · {row.effect.amount} PS</p>}
    {row.expires === null ? (
      <p>{row.effect.type === 'restHealing' ? 'Scadenza legata alla conferma del riposo' : 'Senza scadenza'}</p>
    ) : <>
      {hours !== null && <p>Durata residua · {hours} {hours === 1 ? 'ora' : 'ore'}</p>}
      <p>Scadenza · {campaignDeadline(row.expires)}</p>
    </>}
  </div>;
}

export function TrainerCampaignConditions({ effects = [], hunger, campaignHour, pokemon }: {
  effects?: CampaignEffect[];
  hunger?: number | null;
  campaignHour?: number | null;
  pokemon?: PokemonMember;
}) {
  const generatedId = useId();
  const idPrefix = pokemon ? generatedId : 'trainer';
  const protection = effects.filter(row => row.effect.type === 'satiety');
  const otherEffects = effects.filter(row => row.effect.type !== 'satiety');
  const sections = [
    {
      id: `${idPrefix}-conditions`,
      title: 'Condizioni attive',
      status: pokemon?.statusCondition,
      stabilized: pokemon?.potionStabilized,
      icon: HeartPulse,
      color: 'text-rose-400',
      empty: 'Nessuna condizione attiva',
      rows: otherEffects.filter(row => row.expires === null),
    },
    {
      id: `${idPrefix}-temporary-effects`,
      title: 'Effetti temporanei',
      status: undefined,
      stabilized: false,
      icon: Clock,
      color: 'text-purple-400',
      empty: 'Nessun effetto temporaneo',
      rows: otherEffects.filter(row => row.expires !== null),
    },
  ];

  const satietyId = `${idPrefix}-satiety`;
  const satiety = <section aria-labelledby={satietyId} className="silph-container">
      <div className="silph-titolo-container">
        <h3 id={satietyId} className="text-xs font-mono font-bold uppercase text-emerald-400 flex items-center gap-2">
          <Utensils className="w-4 h-4 text-emerald-400" />Sazietà
        </h3>
      </div>
      <div><SatietyBar hunger={hunger} /></div>
      {protection.length > 0 && <div>
        <h4 className="mb-1 font-bold text-slate-300 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-cyan-400" />{conditionLabel(protection[0].effect)}
        </h4>
        <ul className="space-y-2">
          {protection.map(row => <li key={row.id}><TrainerCampaignEffectDetails row={row} campaignHour={campaignHour} /></li>)}
        </ul>
      </div>}
    </section>;

  return <div className="space-y-4 font-mono text-[10px]">
    {pokemon ? <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
      {satiety}
      <section className="silph-container">
        <div className="silph-titolo-container">
          <h3 className="text-xs font-mono font-bold uppercase text-amber-400 flex items-center gap-2">
            <Heart className="w-4 h-4 text-amber-400" /> Felicità e Affiatamento
          </h3>
        </div>
        <div className="text-amber-400 font-bold text-xs">
          <p>Felicità · {pokemon.happiness ?? '—'}</p>
          <p>Affiatamento · {pokemon.loyalty ?? '—'}</p>
        </div>
      </section>
    </div> : satiety}
    {sections.map(({ id, title, icon: Icon, color, empty, rows, status, stabilized }) => <section key={id} aria-labelledby={id} className="silph-container">
      <div className="silph-titolo-container">
        <h3 id={id} className={`text-xs font-mono font-bold uppercase ${color} flex items-center gap-2`}>
          <Icon className={`w-4 h-4 ${color}`} />{title}
        </h3>
      </div>
      {status && <ConditionTile label="Stato">
        <p className="mt-1 text-cyan-200">{status}</p>
      </ConditionTile>}
      {stabilized && <p className="text-cyan-200">Ferite stabilizzate – il Pokémon rimane svenuto.</p>}
      {rows.length === 0 ? !status && !stabilized && <p className="text-slate-400">{empty}</p> :
        <ul className="grid gap-2 sm:grid-cols-2">
          {rows.map(row => <li key={row.id}><ConditionTile label={campaignEffectLabel(row)}>
            <div className="mt-1"><TrainerCampaignEffectDetails row={row} campaignHour={campaignHour} /></div>
          </ConditionTile></li>)}
        </ul>}
    </section>)}
    {pokemon?.notes && <section className="silph-container">
      <div className="silph-titolo-container">
        <h3 className="text-xs font-mono font-bold uppercase text-cyan-400 flex items-center gap-2">
          <FileText className="w-4 h-4 text-cyan-400" /> Note
        </h3>
      </div>
      <p className="text-slate-300 text-[10px] leading-relaxed">{pokemon.notes}</p>
    </section>}
  </div>;
}

export function SatietyBar({hunger}: {hunger?:number|null}) {
  if (hunger == null) return <span className="text-slate-400">—</span>;
  const value = Math.max(0,Math.min(100,hunger));
  const [label,textColor,barColor] = value === 100 ? ['Sazio','text-emerald-300','bg-emerald-500'] :
    value >= 67 ? ['Appetito','text-lime-300','bg-lime-400'] :
    value >= 34 ? ['Affamato','text-yellow-300','bg-yellow-400'] :
    value > 0 ? ['Molto affamato','text-orange-300','bg-orange-500'] : ['Digiuno estremo','text-red-300','bg-red-500'];
  return <>
    <div className={`text-xs font-bold ${textColor}`}>{value}% · {label}</div>
    <div role="progressbar" aria-label="Sazietà" aria-valuenow={value} aria-valuetext={`${value}% · ${label}`}
      className={`mt-1 h-2.5 w-full overflow-hidden rounded-full border ${value === 0 ? 'border-red-500/70 bg-red-950' : 'border-slate-800/80 bg-slate-900'}`}>
      <div className={`h-full ${barColor}`} style={{width:`${value}%`}} />
    </div>
  </>;
}

export function CampaignEffects({effects=[],hunger,campaignHour}: {effects?:CampaignEffect[];hunger?:number|null;campaignHour?:number|null}) {
  return <div className="space-y-1 text-[10px] text-cyan-200">
    {hunger!=null && <SatietyBar hunger={hunger} />}
    {effects.map(row=>{
      const remaining = row.expires !== null && campaignHour != null ? Math.max(0,row.expires-campaignHour) : null;
      return <p key={row.id}>{campaignEffectLabel(row)} · {row.item}
        {row.effect.type === 'satiety' && remaining !== null && ` · ${remaining} ${remaining === 1 ? 'ora residua' : 'ore residue'}`}
        {row.expires===null ? (row.effect.type==='restHealing' ? ' · in attesa di conferma' : ' · permanente') : ' · fino a '+campaignDeadline(row.expires)}</p>;
    })}
  </div>;
}
type MasterEffectRow={id:number;item_name:string;item_id?:number|string|null;target_name?:string;trainer_id?:number|string|null;pokemon_id?:number|string|null;state:string;activate_hour:number;expire_hour:number|null;effect_json?:string};
type EffectGroup={key:string;rows:MasterEffectRow[];effect:CampaignEffect['effect']|null;state:'active'|'waiting'|'expired';};
function parseMasterEffect(row:MasterEffectRow):CampaignEffect['effect']|null{
  try{const e=JSON.parse(row.effect_json??'null');return e&&typeof e.type==='string'?e:null;}catch{return null;}
}
function masterEffectState(row:MasterEffectRow,effect:CampaignEffect['effect']|null,hour:number|null):EffectGroup['state']{
  if(row.expire_hour!=null&&hour!=null&&Number(row.expire_hour)<=hour)return 'expired';
  return row.state==='active'&&effect?.type!=='restHealing'?'active':'waiting';
}
function groupMasterEffects(rows:MasterEffectRow[],hour:number|null):EffectGroup[]{
  const groups=new Map<string,EffectGroup>();
  for(const row of rows){
    const effect=parseMasterEffect(row),state=masterEffectState(row,effect,hour);
    // Only identical effects with identical timing and actual state are grouped.
    // Rest confirmations remain individual, and unreadable payloads never merge.
    const normalized=effect?JSON.stringify(Object.entries(effect).sort(([a],[b])=>a.localeCompare(b))):null;
    const key=JSON.stringify([row.item_id??null,row.item_name,row.state,state,Number(row.activate_hour),row.expire_hour==null?null:Number(row.expire_hour),normalized,!effect||effect.type==='restHealing'?row.id:null]);
    const old=groups.get(key);
    if(old)old.rows.push(row);else groups.set(key,{key,rows:[row],effect,state});
  }
  return [...groups.values()].sort((a,b)=>{
    const rank={waiting:0,active:1,expired:2};
    const deadline=(g:EffectGroup)=>g.state==='waiting'?Number(g.rows[0].activate_hour):g.rows[0].expire_hour==null?Infinity:Number(g.rows[0].expire_hour);
    return rank[a.state]-rank[b.state]||(deadline(a)<deadline(b)?-1:deadline(a)>deadline(b)?1:0)||a.rows[0].item_name.localeCompare(b.rows[0].item_name,'it');
  });
}
function effectHeading(effect:EffectGroup['effect']){
  if(!effect)return 'Dettagli effetto non disponibili';
  if(effect.type==='healingBlock')return 'Cure bloccate';
  if(effect.type==='restHealing')return effect.amount!=null?'Cura di '+effect.amount+' PS dopo il riposo':'Cura dopo il riposo';
  return conditionLabel(effect);
}
const hourText=(hours:number)=>hours+' '+(hours===1?'ora':'ore');
function MasterEffectCard({group,hour,busy,readOnly,onCancel,onRest}:{group:EffectGroup;hour:number|null;busy:boolean;readOnly:boolean;onCancel:(rows:MasterEffectRow[])=>void;onRest:(row:MasterEffectRow)=>void}){
  const {rows,effect,state}=group,row=rows[0],rest=effect?.type==='restHealing';
  const start=Number(row.activate_hour),end=row.expire_hour==null?null:Number(row.expire_hour);
  const remaining=end!=null&&hour!=null?Math.max(0,end-hour):null;
  const untilStart=hour!=null?Math.max(0,start-hour):null;
  const color=effect?.type==='satiety'?'text-emerald-300':effect?.type==='healingBlock'?'text-rose-300':rest?'text-amber-300':'text-cyan-300';
  const Icon=effect?.type==='satiety'?Utensils:effect?.type==='healingBlock'?ShieldOff:rest?HeartPulse:effect?.type==='campaignTrait'||effect?.type==='rareCandy'?Zap:ShieldCheck;
  const status=state==='expired'?'Scaduto':rest?'Riposo da confermare':state==='waiting'?'In attesa':'Attivo';
  const timing=state==='expired'?'Scaduto':row.state==='pending'&&untilStart!=null&&untilStart>0?'Tra '+hourText(untilStart):remaining!=null?hourText(remaining)+' residue':rest?'Attende conferma':end==null?'Senza scadenza':'Scadenza programmata';
  const progress=state==='active'&&hour!=null&&end!=null&&end>start?Math.max(0,Math.min(100,(end-hour)/(end-start)*100)):null;
  const targetKey=(r:MasterEffectRow)=>r.pokemon_id!=null?'pokemon:'+r.pokemon_id:r.trainer_id!=null?'trainer:'+r.trainer_id:'effect:'+r.id;
  const targets=[...new Map(rows.map(r=>[targetKey(r),r])).values()];
  const trainers=targets.filter(r=>r.pokemon_id===null&&r.trainer_id!=null).length,pokemon=targets.filter(r=>r.pokemon_id!=null).length;
  return <article className="rounded-xl border border-slate-800 bg-slate-950 p-3 space-y-2 min-w-0">
    <div className="flex items-start gap-2">
      <span className={'flex size-9 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-slate-900 '+color}><Icon className="size-5"/></span>
      <div className="flex-1 min-w-0"><h5 className="text-sm font-bold break-words">{effectHeading(effect)}</h5><p className="text-xs text-slate-400 break-words">{row.item_name}</p></div>
      <span className={'shrink-0 rounded px-1.5 py-0.5 text-[10px] font-mono border '+(state==='active'?'border-emerald-500/30 text-emerald-300':state==='waiting'?'border-amber-500/30 text-amber-300':'border-slate-700 text-slate-400')}>{status}</span>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-1">
      <p className="flex items-center gap-1.5 text-xs text-slate-300"><Users className="size-3.5 text-slate-400"/>{targets.length===1?(targets[0].target_name??'Destinatario non disponibile'):targets.length+' destinatari'}{targets.length>1&&trainers+pokemon===targets.length&&<span className="text-[10px] text-slate-400">({trainers} allenatori · {pokemon} Pokémon)</span>}</p>
      <strong className={'text-xs font-mono '+(state==='expired'?'text-slate-400':state==='waiting'||remaining!=null&&remaining<=8?'text-amber-300':'text-cyan-200')}>{timing}</strong>
    </div>
    {targets.length>1&&<p className="text-xs text-slate-400 break-words">{targets.slice(0,3).map(r=>r.target_name??'Senza nome').join(', ')}{targets.length>3?' +'+(targets.length-3)+' altri':''}</p>}
    {progress!=null&&<div role="progressbar" aria-label="Durata residua" aria-valuenow={Math.round(progress)} aria-valuetext={timing} className="h-1.5 rounded-full overflow-hidden bg-slate-800"><div className={'h-full rounded-full '+(remaining!=null&&remaining<=8?'bg-amber-400':'bg-cyan-500')} style={{width:progress+'%'}}/></div>}
    {state==='active'&&!readOnly&&<div className="flex justify-end">
      <button type="button" className={silphCompactAction} disabled={busy} onClick={()=>onCancel(rows)}>
        <Trash2 className="size-3.5 text-rose-400"/>{rows.length===1?'Elimina effetto':`Elimina per tutti (${rows.length})`}
      </button>
    </div>}
    <details className="group border-t border-slate-800 pt-1.5">
      <summary className="flex cursor-pointer items-center justify-between gap-2 text-[11px] text-cyan-300 list-none"><span>{targets.length>1?'Destinatari e durata':'Dettagli durata'}{rows.length!==targets.length?' · '+rows.length+' effetti':''}</span><ChevronDown className="size-3.5 group-open:rotate-180"/></summary>
      <div className="pt-2 space-y-1.5 text-xs">
        <p className="text-slate-400">Attivazione · {campaignDeadline(start)}</p>
        <p className="text-slate-400">Scadenza · {end==null?(rest?'Conferma del riposo':'Senza scadenza'):campaignDeadline(end)}</p>
        <ul className="grid gap-1 sm:grid-cols-2">{rows.map(r=><li key={r.id} className="flex min-w-0 items-center gap-1.5 rounded-md bg-slate-900 px-2 py-1"><span className="flex-1 break-words">{r.target_name??'Destinatario non disponibile'}</span><span className="shrink-0 text-[10px] text-slate-400">{r.pokemon_id!=null?'Pokémon':r.trainer_id!=null?'Allenatore':''}</span>
          {rows.length>1&&state==='active'&&!readOnly&&<button type="button" className={silphCompactAction} disabled={busy} aria-label={'Elimina effetto per '+r.target_name} onClick={()=>onCancel([r])}><Trash2 className="size-3.5 text-rose-400"/></button>}
        </li>)}</ul>
      </div>
    </details>
    {rest&&state!=='expired'&&<button type="button" className={silphCompactAction} disabled={readOnly||busy} onClick={()=>onRest(row)}>Conferma almeno un’ora di riposo e ferite normali</button>}
  </article>;
}
function MasterCampaignEffects({effects,hour,busy,readOnly,onCancel,onRest}:{effects:MasterEffectRow[];hour:number|null;busy:boolean;readOnly:boolean;onCancel:(rows:MasterEffectRow[])=>void;onRest:(row:MasterEffectRow)=>void}){
  const [filter,setFilter]=useState<'all'|'active'|'waiting'>('all'),[query,setQuery]=useState('');
  const groups=groupMasterEffects(effects,hour),live=groups.filter(g=>g.state!=='expired'),expired=groups.filter(g=>g.state==='expired');
  const matches=(g:EffectGroup)=>[g.rows[0].item_name,effectHeading(g.effect),...g.rows.map(r=>r.target_name??'')].join(' ').toLocaleLowerCase('it').includes(query.trim().toLocaleLowerCase('it'));
  const visible=live.filter(g=>(filter==='all'||g.state===filter)&&matches(g));
  const count=(gs:EffectGroup[])=>gs.reduce((n,g)=>n+g.rows.length,0);
  return <section className="silph-container space-y-3">
    <div className="silph-titolo-container flex-wrap gap-2"><h4 className="flex items-center gap-1.5 text-xs font-mono uppercase text-cyan-400"><Clock className="size-4"/> Effetti attivi e in attesa</h4><span className="text-xs text-slate-400">{live.length} gruppi · {count(live)} effetti individuali</span></div>
    <div className="flex flex-wrap items-center gap-2">
      {([['all','Tutti',live],['active','Attivi',live.filter(g=>g.state==='active')],['waiting','In attesa',live.filter(g=>g.state==='waiting')]] as const).map(([v,label,gs])=><button type="button" key={v} aria-pressed={filter===v} onClick={()=>setFilter(v)} className={'silph-tasto-menu '+(filter===v?'silph-tasto-menu-attivo':'')}>{label} · {count(gs)}</button>)}
      <label className="relative min-w-0 flex-1 sm:min-w-48"><Search className="absolute left-2 top-1/2 size-4 -translate-y-1/2 text-slate-500"/><input type="search" aria-label="Cerca effetti o destinatari" placeholder="Cerca effetto, oggetto o destinatario…" value={query} onChange={e=>setQuery(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-8 pr-2 text-xs"/></label>
    </div>
    <div className="grid gap-2 lg:grid-cols-2 2xl:grid-cols-3 items-start">{visible.map(g=><MasterEffectCard key={g.key} group={g} hour={hour} busy={busy} readOnly={readOnly} onCancel={onCancel} onRest={onRest}/>)}</div>
    {!visible.length&&<p className="text-xs text-slate-400">{live.length?'Nessun effetto corrispondente.':'Nessun effetto attivo o in attesa.'}</p>}
    {expired.length>0&&<details className="border-t border-slate-800 pt-2"><summary className="cursor-pointer text-xs text-slate-400">Effetti scaduti restituiti dal registro · {count(expired)}</summary><div className="mt-2 grid gap-2 lg:grid-cols-2">{expired.filter(matches).map(g=><MasterEffectCard key={g.key} group={g} hour={hour} busy={busy} readOnly={readOnly} onCancel={onCancel} onRest={onRest}/>)}</div></details>}
  </section>;
}
type Clock={campaign_hour:number|null;campaign_time_revision:number;battery_drain_rate?:number|null};
export function CampaignTimePanel({onChanged,client,readOnly=false}: {onChanged?: () => Promise<void> | void;client?:BoundCampaignClient;readOnly?:boolean}) {
  const request=<T,>(path:string,method='GET',body?:unknown)=>client?client.scoped<T>(path,method,body):apiRequest<T>(path,{method:method as 'GET'|'PUT',body});
  const [clock,setClock]=useState<Clock>();
  const [devices,setDevices]=useState<{id:number;name:string;battery_percent:number|null}[]|null>(null),[rate,setRate]=useState(11),[delta,setDelta]=useState(20),[selected,setSelected]=useState<number[]>([]);
  const receipt=useRef<{payload:string;key:string}|null>(null);
  const [effects,setEffects]=useState<MasterEffectRow[]>([]);
  const [day,setDay]=useState(0),[phase,setPhase]=useState(0),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  async function cancelEffects(rows:MasterEffectRow[]) {
    if(readOnly||busy)return;
    const target=rows.length===1?(rows[0].target_name??'il destinatario'):`tutto il gruppo (${rows.length} effetti)`;
    if(!window.confirm(`Eliminare «${effectHeading(parseMasterEffect(rows[0]))}» per ${target}? L’effetto terminerà subito.`))return;
    setBusy(true);
    setMessage('');
    try {
      await request('/api/admin/campaign/effects/cancel','PUT',{ids:rows.map(r=>Number(r.id))});
      if(!client)invalidateCloudMasterCache();
      await Promise.all([load(),onChanged?.()]);
      setMessage(rows.length===1?'Effetto eliminato.':`Eliminati ${rows.length} effetti.`);
    } catch(e) {setMessage(String(e));} finally {setBusy(false);}
  }
  async function load() {
    const data=await request<{campaign:Clock|null;effects:typeof effects;devices?:typeof devices}>('/api/admin/campaign');
    setClock(data.campaign ?? {campaign_hour:null,campaign_time_revision:0});
    if (data.campaign?.campaign_hour!=null) {
      setDay(Math.floor(data.campaign.campaign_hour/24));setPhase(Math.floor(data.campaign.campaign_hour%24/8));
    }
    setEffects(data.effects);setDevices(data.devices??null);if(data.campaign?.battery_drain_rate!=null)setRate(Number(data.campaign.battery_drain_rate));
  }
  useEffect(()=>{void load().catch(e=>setMessage(String(e)));},[]);
  async function healPokemon() {
    if(!clock||readOnly||busy)return;
    if(!window.confirm('Ripristinare i PS e rimuovere le condizioni di stato di tutti i Pokémon dei PG non archiviati, inclusi quelli in riserva? La Volontà resta invariata.'))return;
    setBusy(true);
    setMessage('');
    try {
      const {pokemonCount}=await request<{pokemonCount:number}>('/api/admin/campaign/center','PUT',{
        expectedRevision:Number(clock.campaign_time_revision)
      });
      if(!client)invalidateCloudMasterCache();
      await Promise.all([load(),onChanged?.()]);
      setMessage(pokemonCount===0?'Nessun Pokémon dei PG da curare.':`Centro Pokémon · ${pokemonCount} Pokémon in piena salute.`);
    } catch(e) {setMessage(String(e));} finally {setBusy(false);}
  }
  async function change(feed=false,advance=false) {
    if (!clock || busy || readOnly) return;
    setBusy(true);setMessage('');
    const hour=(clock.campaign_hour ?? 0)+8;
    try {
      await request('/api/admin/campaign/'+(feed ? 'feed' : 'time'),'PUT',{
        expectedRevision:Number(clock.campaign_time_revision),
        day:advance ? Math.floor(hour/24) : day,phase:advance ? Math.floor(hour%24/8) : phase});
      if(!client)invalidateCloudMasterCache();
      await Promise.all([load(),onChanged?.()]);
      if (feed) setMessage('Pasto collettivo registrato. Sazietà al 100% per tutti i PG non archiviati e i loro Pokémon, con almeno 8 ore di protezione dalla fame.');
    } catch(e) {setMessage(String(e));} finally {setBusy(false);}
  }
  async function battery(adjust:boolean){
    if(readOnly||busy||!client)return;setBusy(true);setMessage('');
    try{
      const payload={trainerIds:[...selected].sort((a,b)=>a-b),delta};
      if(adjust){const stamp=JSON.stringify(payload);if(receipt.current?.payload!==stamp)receipt.current={payload:stamp,key:crypto.randomUUID()};
        await request('/api/admin/campaign/battery-adjust','PUT',{...payload,requestKey:receipt.current.key});receipt.current=null;
      }else await request('/api/admin/campaign/battery-rate','PUT',{rate});
      await Promise.all([load(),onChanged?.()]);setMessage('Batteria aggiornata.');
    }catch(e){setMessage(String(e));}finally{setBusy(false);}
  }
  return <div className="space-y-3">

    <p className="silph-container text-xl font-display font-bold text-cyan-200">{clock?.campaign_hour!=null ? campaignDeadline(clock.campaign_hour) : 'Tempo di campagna da impostare'}</p>
    <div className="flex flex-wrap gap-2">
      <label>Giorno <input aria-label="Giorno" className="w-24 rounded bg-slate-950 p-2" type="number" min={0} step={1} value={day} onChange={e=>setDay(Number(e.target.value))}/></label>
      <div className="flex gap-2">{phases.map((p,i)=>{const Icon=[Sun,Sunset,Moon][i];return <button type="button" key={p} className={"silph-tasto-menu "+(phase===i?"silph-tasto-menu-attivo":"")} onClick={()=>setPhase(i)}><Icon className="size-5"/>{p}</button>;})}</div>
      <button disabled={readOnly||busy||!clock} onClick={()=>change()} className={silphCompactAction}>Salva</button>
      <button disabled={readOnly||busy||clock?.campaign_hour==null} onClick={()=>change(false,true)} className={silphCompactAction}><Clock className="inline size-4 mr-1"/>Avanza 8 ore</button>
    </div>
    <section className="silph-container">
      <h4 className="silph-titolo-container">Sopravvivenza e cure</h4>
      <div className="flex flex-wrap gap-3 sm:gap-6">
        <div>
          <button type="button" disabled={readOnly||busy||clock?.campaign_hour==null} onClick={()=>change(true)} className={silphCompactAction}><Utensils className="inline size-4 mr-1"/>Pasto collettivo</button>
          <p className="mt-1 text-xs text-slate-400">PG e Pokémon · 8 ore di protezione</p>
        </div>
        <div>
          <button type="button" disabled={readOnly||busy||!clock} onClick={healPokemon} className={silphCompactAction}><HeartPulse className="inline size-4 mr-1"/>Centro Pokémon</button>
          <p className="mt-1 text-xs text-slate-400">Squadra e riserva dei PG · PS e condizioni di stato</p>
        </div>
      </div>
      <p className="mt-2 text-xs text-slate-400">Protezione alimentare individuale: consultare le schede Allenatori e Pokémon.</p>
    </section>
    {devices!==null&&client&&<section className="silph-container space-y-2"><h4 className="silph-titolo-container">Batteria PokéLar · media {devices.filter(d=>d.battery_percent!=null).length?Math.round(devices.reduce((n,d)=>n+(d.battery_percent??0),0)/devices.filter(d=>d.battery_percent!=null).length):"—"}%</h4>
      <label className="text-sm">Scarica ogni 8 ore (%) <input aria-label="Scarica ogni 8 ore" type="number" min={1} max={100} step={1} value={rate} onChange={e=>setRate(Number(e.target.value))} className="w-24 rounded bg-slate-950 p-2"/></label>
      <button className={silphCompactAction} disabled={readOnly||busy||!Number.isInteger(rate)||rate<1||rate>100} onClick={()=>void battery(false)}>Salva scarica</button>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"><button className={silphCompactAction} disabled={busy||readOnly} onClick={()=>setSelected(devices.map(d=>Number(d.id)))}>Seleziona tutti</button>{devices.map(d=><label key={d.id} className={"flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm "+(selected.includes(Number(d.id))?"border-cyan-400 bg-cyan-950/30":"border-slate-700 bg-slate-950")}><input type="checkbox" disabled={busy||readOnly} checked={selected.includes(Number(d.id))} onChange={e=>setSelected(old=>e.target.checked?[...old,Number(d.id)]:old.filter(id=>id!==Number(d.id)))}/><span className="min-w-0 flex-1">{d.name}<span className="block text-xs">{d.battery_percent==null?'Non disponibile':d.battery_percent+'%'}</span><span className="mt-1 block h-2 overflow-hidden rounded bg-slate-800"><span className={'block h-full '+((d.battery_percent??0)<=15?'bg-red-400':(d.battery_percent??0)<=30?'bg-amber-400':'bg-emerald-400')} style={{width:(d.battery_percent??0)+'%'}}/></span></span></label>)}</div>
      <div className="flex flex-wrap gap-1">{[-20,-10,10,20].map(n=><button type="button" key={n} className="silph-tasto-menu" disabled={busy||readOnly} onClick={()=>setDelta(n)}>{n>0?"+":""}{n}%</button>)}</div><label>Variazione (+/−) <input aria-label="Variazione batteria" type="number" min={-100} max={100} step={1} value={delta} onChange={e=>setDelta(Number(e.target.value))} className="w-24 rounded bg-slate-950 p-2"/></label>
      <button className={silphCompactAction} disabled={busy||readOnly||!selected.length||!Number.isInteger(delta)||delta===0||Math.abs(delta)>100} onClick={()=>{if(window.confirm(`Applicare ${delta>0?"+":""}${delta}% a ${selected.length} dispositivi?`))void battery(true);}}>Applica variazione</button>
    </section>}
    {message && <p role="status">{message}</p>}
    <MasterCampaignEffects effects={effects} hour={clock?.campaign_hour==null?null:Number(clock.campaign_hour)} busy={busy} readOnly={readOnly} onCancel={cancelEffects} onRest={async row=>{if(readOnly||busy)return;setBusy(true);try{await request('/api/admin/campaign/rest/'+row.id,'PUT');await load();}catch(e){setMessage(String(e));}finally{setBusy(false);}}}/>

  </div>;
}
