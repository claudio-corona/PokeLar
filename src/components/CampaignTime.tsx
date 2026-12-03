import {useEffect,useState} from 'react';
import {apiRequest} from '../services/apiClient';
import {invalidateCloudMasterCache} from '../services/cloudDbClient';

const phases=['Mattina','Pomeriggio','Sera'];
export const campaignDeadline=(hour:number) => `Giorno ${Math.floor(hour/24)} · ${phases[Math.floor(hour%24/8)]} · ora ${hour%24}`;
export type CampaignEffect={id:number;item:string;expires:number|null;effect:{type:string;stat?:string;amount?:number;flag?:string}};
const names:Record<string,string>={str:'Forza',dex:'Destrezza',vit:'Vitalità',spe:'Speciale',ins:'Intuito',tough:'Grinta',cool:'Classe',beauty:'Bellezza',cute:'Grazia',clever:'Acume',defense:'Difesa',specialDefense:'Difesa speciale',baseHp:'PS base',willMax:'Volontà massima'};
export function CampaignEffects({effects=[],hunger}: {effects?:CampaignEffect[];hunger?:number|null}) {
  return <div className="space-y-1 text-[10px] text-cyan-200">
    {hunger!=null && <p>Fame · {hunger}% sazio</p>}
    {effects.map(row=><p key={row.id}>{row.effect.type==='satiety' ? 'Sazietà' : row.effect.type==='campaignFlag' ? 'Repellente · promemoria Master' : row.effect.type==='restHealing' ? 'Cura in attesa di riposo confermato' : `${names[row.effect.stat!] ?? row.effect.stat} ${row.effect.amount!>0 ? '+' : ''}${row.effect.amount}`}
      {' · '}{row.item}{row.expires===null ? (row.effect.type==='restHealing' ? ' · in attesa di conferma' : ' · permanente') : ' · fino a '+campaignDeadline(row.expires)}</p>)}
  </div>;
}
type Clock={campaign_hour:number|null;campaign_time_revision:number};
export function CampaignTimePanel({onChanged}: {onChanged?: () => Promise<void> | void}) {
  const [clock,setClock]=useState<Clock>();
  const [effects,setEffects]=useState<{id:number;item_name:string;target_name?:string;state:string;activate_hour:number;expire_hour:number|null;effect_json?:string}[]>([]);
  const [day,setDay]=useState(0),[phase,setPhase]=useState(0),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
  async function load() {
    const data=await apiRequest<{campaign:Clock|null;effects:typeof effects}>('/api/admin/campaign');
    setClock(data.campaign ?? {campaign_hour:null,campaign_time_revision:0});
    if (data.campaign?.campaign_hour!=null) {
      setDay(Math.floor(data.campaign.campaign_hour/24));setPhase(Math.floor(data.campaign.campaign_hour%24/8));
    }
    setEffects(data.effects);
  }
  useEffect(()=>{void load().catch(e=>setMessage(String(e)));},[]);
  async function change(feed=false,advance=false) {
    if (!clock || busy) return;
    setBusy(true);setMessage('');
    const hour=(clock.campaign_hour ?? 0)+8;
    try {
      await apiRequest('/api/admin/campaign/'+(feed ? 'feed' : 'time'),{method:'PUT',body:{
        expectedRevision:Number(clock.campaign_time_revision),
        day:advance ? Math.floor(hour/24) : day,phase:advance ? Math.floor(hour%24/8) : phase}});
      if (feed) {
        invalidateCloudMasterCache();
        await onChanged?.();
      }
      await load();
      if (feed) setMessage('Pasto collettivo registrato: sazietà al 100% per tutti i PG non archiviati e i loro Pokémon, con protezione dalla fame per 24 ore.');
    } catch(e) {setMessage(String(e));} finally {setBusy(false);}
  }
  return <div className="space-y-3">
    <p>{clock?.campaign_hour!=null ? campaignDeadline(clock.campaign_hour) : 'Tempo di campagna da impostare'}</p>
    <div className="flex flex-wrap gap-2">
      <label>Giorno <input aria-label="Giorno" className="w-24 rounded bg-slate-950 p-2" type="number" min={0} step={1} value={day} onChange={e=>setDay(Number(e.target.value))}/></label>
      <label>Fase <select aria-label="Fase" className="rounded bg-slate-950 p-2" value={phase} onChange={e=>setPhase(Number(e.target.value))}>{phases.map((p,i)=><option key={p} value={i}>{p}</option>)}</select></label>
      <button disabled={busy||!clock} onClick={()=>change()} className="rounded border border-cyan-500/40 px-3 py-2">Salva</button>
      <button disabled={busy||clock?.campaign_hour==null} onClick={()=>change(false,true)} className="rounded border border-cyan-500/40 px-3 py-2">Avanza 8 ore</button>
    </div>
    <button disabled={busy||clock?.campaign_hour==null} onClick={()=>change(true)} className="rounded border border-emerald-500/40 px-3 py-2">Tutti i PG e Pokémon hanno mangiato oggi</button>
    {message && <p role="status">{message}</p>}
    <ul className="space-y-2">{effects.map(row=><li key={row.id} className="rounded border border-slate-700 p-2 text-sm">{row.item_name} · {row.target_name} · {row.state==='active' ? 'Attivo' : 'In attesa'}
      {' · attivazione '}{campaignDeadline(Number(row.activate_hour))}
      {row.expire_hour!=null && <> · scadenza {campaignDeadline(Number(row.expire_hour))}</>}
      {row.effect_json && JSON.parse(row.effect_json).type==='restHealing' && <button className="ml-2 rounded border border-cyan-500/40 px-2 py-1" disabled={busy} onClick={async()=>{setBusy(true);try {await apiRequest('/api/admin/campaign/rest/'+row.id,{method:'PUT'});await load();}catch(e){setMessage(String(e));}finally{setBusy(false);}}}>Conferma almeno un’ora di riposo e ferite normali</button>}</li>)}</ul>
  </div>;
}
