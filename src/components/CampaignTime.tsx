import {CampaignCleanup} from './CampaignCleanup';
import { Sun, Sunset, Moon, Utensils, ShieldCheck, HeartPulse, Clock, Heart, FileText } from 'lucide-react';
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
type Clock={campaign_hour:number|null;campaign_time_revision:number;battery_drain_rate?:number|null};
export function CampaignTimePanel({onChanged,client,readOnly=false}: {onChanged?: () => Promise<void> | void;client?:BoundCampaignClient;readOnly?:boolean}) {
  const request=<T,>(path:string,method='GET',body?:unknown)=>client?client.scoped<T>(path,method,body):apiRequest<T>(path,{method:method as 'GET'|'PUT',body});
  const [clock,setClock]=useState<Clock>();
  const [devices,setDevices]=useState<{id:number;name:string;battery_percent:number|null}[]|null>(null),[rate,setRate]=useState(11),[delta,setDelta]=useState(20),[selected,setSelected]=useState<number[]>([]);
  const receipt=useRef<{payload:string;key:string}|null>(null);
  const [effects,setEffects]=useState<{id:number;item_name:string;target_name?:string;state:string;activate_hour:number;expire_hour:number|null;effect_json?:string}[]>([]);
  const [day,setDay]=useState(0),[phase,setPhase]=useState(0),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  async function load() {
    const data=await request<{campaign:Clock|null;effects:typeof effects;devices?:typeof devices}>('/api/admin/campaign');
    setClock(data.campaign ?? {campaign_hour:null,campaign_time_revision:0});
    if (data.campaign?.campaign_hour!=null) {
      setDay(Math.floor(data.campaign.campaign_hour/24));setPhase(Math.floor(data.campaign.campaign_hour%24/8));
    }
    setEffects(data.effects);setDevices(data.devices??null);if(data.campaign?.battery_drain_rate!=null)setRate(Number(data.campaign.battery_drain_rate));
  }
  useEffect(()=>{void load().catch(e=>setMessage(String(e)));},[]);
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
    <section className="silph-container"><h4 className="silph-titolo-container">Sopravvivenza · pasto collettivo</h4><button disabled={readOnly||busy||clock?.campaign_hour==null} onClick={()=>change(true)} className={silphCompactAction}><Utensils className="inline size-4 mr-1"/>Pasto collettivo</button><p className="mt-1 text-xs text-slate-400">PG e Pokémon · 8 ore di protezione</p><p className="mt-2 text-xs text-slate-400">Protezione alimentare individuale: consultare le schede Allenatori e Pokémon.</p></section>
    {devices!==null&&client&&<section className="silph-container space-y-2"><h4 className="silph-titolo-container">Batteria PokéLar · media {devices.filter(d=>d.battery_percent!=null).length?Math.round(devices.reduce((n,d)=>n+(d.battery_percent??0),0)/devices.filter(d=>d.battery_percent!=null).length):"—"}%</h4>
      <label className="text-sm">Scarica ogni 8 ore (%) <input aria-label="Scarica ogni 8 ore" type="number" min={1} max={100} step={1} value={rate} onChange={e=>setRate(Number(e.target.value))} className="w-24 rounded bg-slate-950 p-2"/></label>
      <button className={silphCompactAction} disabled={readOnly||busy||!Number.isInteger(rate)||rate<1||rate>100} onClick={()=>void battery(false)}>Salva scarica</button>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"><button className={silphCompactAction} disabled={busy||readOnly} onClick={()=>setSelected(devices.map(d=>Number(d.id)))}>Seleziona tutti</button>{devices.map(d=><label key={d.id} className={"flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm "+(selected.includes(Number(d.id))?"border-cyan-400 bg-cyan-950/30":"border-slate-700 bg-slate-950")}><input type="checkbox" disabled={busy||readOnly} checked={selected.includes(Number(d.id))} onChange={e=>setSelected(old=>e.target.checked?[...old,Number(d.id)]:old.filter(id=>id!==Number(d.id)))}/><span className="min-w-0 flex-1">{d.name}<span className="block text-xs">{d.battery_percent==null?'Non disponibile':d.battery_percent+'%'}</span><span className="mt-1 block h-2 overflow-hidden rounded bg-slate-800"><span className={'block h-full '+((d.battery_percent??0)<=15?'bg-red-400':(d.battery_percent??0)<=30?'bg-amber-400':'bg-emerald-400')} style={{width:(d.battery_percent??0)+'%'}}/></span></span></label>)}</div>
      <div className="flex flex-wrap gap-1">{[-20,-10,10,20].map(n=><button type="button" key={n} className="silph-tasto-menu" disabled={busy||readOnly} onClick={()=>setDelta(n)}>{n>0?"+":""}{n}%</button>)}</div><label>Variazione (+/−) <input aria-label="Variazione batteria" type="number" min={-100} max={100} step={1} value={delta} onChange={e=>setDelta(Number(e.target.value))} className="w-24 rounded bg-slate-950 p-2"/></label>
      <button className={silphCompactAction} disabled={busy||readOnly||!selected.length||!Number.isInteger(delta)||delta===0||Math.abs(delta)>100} onClick={()=>{if(window.confirm(`Applicare ${delta>0?"+":""}${delta}% a ${selected.length} dispositivi?`))void battery(true);}}>Applica variazione</button>
    </section>}
    {message && <p role="status">{message}</p>}
    {([false,true] as const).map(history=>{const rows=effects.filter(row=>(row.expire_hour!=null&&clock?.campaign_hour!=null&&Number(row.expire_hour)<=clock.campaign_hour)===history);const content=<ul className="grid gap-3 md:grid-cols-2">{rows.map(row=><li key={row.id} className="silph-container text-sm">{row.item_name} · {row.target_name} · {row.state==='active' ? 'Attivo' : 'In attesa'}
      {' · attivazione '}{campaignDeadline(Number(row.activate_hour))}
      {row.expire_hour!=null && <> · scadenza {campaignDeadline(Number(row.expire_hour))}</>}
      {row.effect_json && JSON.parse(row.effect_json).type==='restHealing' && <button className={silphCompactAction} disabled={readOnly||busy} onClick={async()=>{if(readOnly)return;setBusy(true);try {await request('/api/admin/campaign/rest/'+row.id,'PUT');await load();}catch(e){setMessage(String(e));}finally{setBusy(false);}}}>Conferma almeno un’ora di riposo e ferite normali</button>}</li>)}</ul>;return history?<details key="history" className="silph-container"><summary className="cursor-pointer text-xs text-slate-400">Storico effetti scaduti · {rows.length}</summary>{content}</details>:<section key="active" className="space-y-2"><h4 className="silph-titolo-container">Effetti attivi e in attesa · {rows.length}</h4>{content}</section>;})}

  </div>;
}
