import {TrainingPokemonCard} from './TrainingPokemonCard';
import {DeviceHeaderButton} from './DeviceHeader';
import {useEffect,useState} from 'react';
import type {BoundCampaignClient,Membership} from '../services/campaignSession';
import {ProgressionPanel} from './ProgressionPanel';
import {masterField} from './MasterRecordFields';
import type {PokemonMember} from '../types/pokelar';

function readTrainingResults(key:string):string[]{
  try{const value:unknown=JSON.parse(localStorage.getItem(key)??'[]');return Array.isArray(value)?value.filter((v):v is string=>typeof v==='string').slice(-200):[];}catch{return [];}
}
export function PokemonTrainingWorkspace({client,membership,onChanged,requests=[],sessions=[]}:{client:BoundCampaignClient;membership:Membership;onChanged:()=>void;sessions?:{pokemonId:number;phase:string;revision:string}[];requests?:{pokemonId:number;name:string;activity:string}[]}){
  const master=membership.role==='master';
  const [pokemon,setPokemon]=useState<PokemonMember[]>([]);
  const [requested,setRequested]=useState<number[]>([]),[description,setDescription]=useState(''),[sent,setSent]=useState(false),[busy,setBusy]=useState(false);
  const [selected,setSelected]=useState(0);
  const archiveKey='pokelar.training.results:'+membership.campaignId+':'+membership.trainerId;
  const [hiddenResults,setHiddenResults]=useState<{key:string;ids:string[]}>(()=>({key:archiveKey,ids:readTrainingResults(archiveKey)}));
  const hidden=hiddenResults.key===archiveKey?hiddenResults.ids:readTrainingResults(archiveKey);
  const [showHistory,setShowHistory]=useState(false);
  const resultKey=(s:{pokemonId:number;revision:string})=>s.pokemonId+':'+s.revision;
  const dismiss=(id:string)=>{const ids=[...new Set([...hidden,id])].slice(-200);setHiddenResults({key:archiveKey,ids});try{localStorage.setItem(archiveKey,JSON.stringify(ids));}catch{/* local state remains */}};
  const archivedSessions=sessions.filter(s=>['complete','failed'].includes(s.phase)&&hidden.includes(resultKey(s))&&pokemon.some(p=>p.dbId===s.pokemonId));
  const [error,setError]=useState(''),[reload,setReload]=useState(0);
  useEffect(()=>{
    let active=true;
    const load=master
      ?client.scoped<{pokemon:PokemonMember[]}>('/api/admin/pokemon').then(result=>result.pokemon)
      :client.scoped<{trainer:{members:PokemonMember[]}|null}>('/api/trainers/me').then(result=>result.trainer?.members??[]);
    void load.then(rows=>{if(active){const eligible=rows.filter(p=>p.dbId&&p.trainerId!==null);setPokemon(eligible);setRequested(old=>old.filter(id=>eligible.some(p=>p.dbId===id)));setSelected(old=>eligible.some(p=>p.dbId===old)?old:0);setError('');}}).catch(reason=>{if(active)setError(String(reason));});
    return()=>{active=false;};
  },[client,master,reload]);
  const subject=pokemon.find(p=>p.dbId===selected);
  return <section className="space-y-3" aria-label="Allenamento Pokémon">
    {!master&&<div className="silph-container space-y-2">
      <div className="silph-titolo-container"><h5 className="font-mono text-xs uppercase text-amber-300">Seleziona Pokémon</h5><DeviceHeaderButton kind="refresh" className="silph-tasto-menu" disabled={busy} onClick={()=>setReload(n=>n+1)}>Aggiorna allenamento</DeviceHeaderButton></div>
      <p className="font-mono text-xs text-cyan-200">{requested.length} selezionati · {2*requested.length} UT</p>
      <div role="group" aria-label="Pokémon da allenare" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">{pokemon.map(p=><TrainingPokemonCard key={p.dbId} pokemon={p} checked={requested.includes(p.dbId!)} disabled={busy} onChange={checked=>setRequested(old=>checked?[...old,p.dbId!]:old.filter(id=>id!==p.dbId))} onOpen={()=>setSelected(p.dbId!)} opened={selected===p.dbId}/>)}</div>
      {!pokemon.length&&<p className="text-xs text-slate-400">Nessun Pokémon disponibile.</p>}
      <label className="block text-xs">Attività per uno o più Pokémon<textarea className={masterField} maxLength={1000} value={description} disabled={busy} onChange={event=>setDescription(event.target.value)}/></label>
      <button type="button" className="silph-tasto-menu" disabled={busy||!requested.length||!description.trim()} onClick={async()=>{
        setBusy(true);setSent(false);setError('');try{await client.scoped('/api/activities/training/request','POST',{requestKey:crypto.randomUUID(),command:{pokemonIds:requested,description}});setRequested([]);setDescription('');setSent(true);onChanged();}catch(reason){setError(String(reason));}finally{setBusy(false);}
      }}>Richiedi allenamento · {2*requested.length} UT ({requested.length} Pokémon)</button>
      {sent&&<p role="status" className="text-xs text-cyan-200">Richiesta inviata al Master.</p>}
    </div>}
    {master&&requests.map(request=><button type="button" className="silph-tasto-menu" key={request.pokemonId} onClick={()=>setSelected(request.pokemonId)}>Richiesta · {request.name} · {request.activity}</button>)}
    {error&&<p role="alert" className="text-sm text-amber-200">{error}</p>}
    {master&&<label className="block text-xs">Pokémon da allenare<select className={masterField} value={selected} onChange={e=>setSelected(Number(e.target.value))}>
      <option value={0}>Seleziona Pokémon</option>
      {pokemon.map(p=><option key={p.dbId} value={p.dbId}>{p.name}{p.species?' · '+p.species:''}{p.trainerName?' · '+p.trainerName:''}</option>)}
    </select></label>}
    {master&&subject&&<ProgressionPanel trainingRevision={sessions.find(s=>s.pokemonId===subject.dbId)?.revision} client={client} key={subject.dbId} pokemonId={subject.dbId} master={master} trainingOnly title={'Allenamento · '+subject.name} onChanged={onChanged}/>}
    {!master&&archivedSessions.length>0&&<button type="button" className={'silph-tasto-menu '+(showHistory?'silph-tasto-menu-attivo':'')} aria-expanded={showHistory} onClick={()=>setShowHistory(v=>!v)}>{showHistory?'Nascondi esiti archiviati':'Esiti archiviati'} ({archivedSessions.length})</button>}
    {!master&&pokemon.map(p=>{const session=sessions.find(s=>s.pokemonId===p.dbId&&['pokemon','trainer','complete','failed'].includes(s.phase));if(!session)return null;const finished=['complete','failed'].includes(session.phase),archived=finished&&hidden.includes(resultKey(session));if(archived&&!showHistory)return null;return <ProgressionPanel key={p.dbId} client={client} pokemonId={p.dbId} master={false} trainingOnly trainingRevision={session.revision} title={'Allenamento · '+p.name} onChanged={onChanged} onDismissTraining={finished&&!archived?()=>dismiss(resultKey(session)):undefined}/>;})}
  </section>;
}
