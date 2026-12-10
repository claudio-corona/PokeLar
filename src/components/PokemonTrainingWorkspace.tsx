import {useEffect,useState} from 'react';
import type {BoundCampaignClient,Membership} from '../services/campaignSession';
import {ProgressionPanel} from './ProgressionPanel';
import {masterField} from './MasterRecordFields';
import type {PokemonMember} from '../types/pokelar';

export function PokemonTrainingWorkspace({client,membership,onChanged,requests=[]}:{client:BoundCampaignClient;membership:Membership;onChanged:()=>void;requests?:{pokemonId:number;name:string;activity:string}[]}){
  const master=membership.role==='master';
  const [pokemon,setPokemon]=useState<PokemonMember[]>([]);
  const [requested,setRequested]=useState<number[]>([]),[description,setDescription]=useState(''),[busy,setBusy]=useState(false);
  const [selected,setSelected]=useState(0);
  const [error,setError]=useState('');
  useEffect(()=>{
    let active=true;
    const load=master
      ?client.scoped<{pokemon:PokemonMember[]}>('/api/admin/pokemon').then(result=>result.pokemon)
      :client.scoped<{trainer:{members:PokemonMember[]}|null}>('/api/trainers/me').then(result=>result.trainer?.members??[]);
    void load.then(rows=>{if(active){setPokemon(rows.filter(p=>p.dbId&&p.trainerId!==null));setError('');}}).catch(reason=>{if(active)setError(String(reason));});
    return()=>{active=false;};
  },[client,master]);
  const subject=pokemon.find(p=>p.dbId===selected);
  return <section className="space-y-3" aria-label="Allenamento Pokémon">
    {!master&&<div className="silph-container space-y-2">
      {pokemon.map(p=><label key={p.dbId} className="flex gap-2 text-sm"><input type="checkbox" disabled={busy} checked={requested.includes(p.dbId!)} onChange={event=>setRequested(old=>event.target.checked?[...old,p.dbId!]:old.filter(id=>id!==p.dbId))}/>{p.name}</label>)}
      <label className="block text-xs">Attività per il gruppo<textarea className={masterField} maxLength={1000} value={description} disabled={busy} onChange={event=>setDescription(event.target.value)}/></label>
      <button type="button" className="silph-tasto-menu" disabled={busy||!requested.length||!description.trim()} onClick={async()=>{
        setBusy(true);setError('');try{await client.scoped('/api/activities/training/request','POST',{requestKey:crypto.randomUUID(),command:{pokemonIds:requested,description}});setRequested([]);setDescription('');onChanged();}catch(reason){setError(String(reason));}finally{setBusy(false);}
      }}>Richiedi allenamento · {2*requested.length} UT ({requested.length} Pokémon)</button>
    </div>}
    {master&&requests.map(request=><button type="button" className="silph-tasto-menu" key={request.pokemonId} onClick={()=>setSelected(request.pokemonId)}>Richiesta · {request.name} · {request.activity}</button>)}
    {error&&<p role="alert" className="text-sm text-amber-200">{error}</p>}
    <label className="block text-xs">Pokémon da allenare<select className={masterField} value={selected} onChange={e=>setSelected(Number(e.target.value))}>
      <option value={0}>Seleziona Pokémon</option>
      {pokemon.map(p=><option key={p.dbId} value={p.dbId}>{p.name}{p.species?' · '+p.species:''}{master&&p.trainerName?' · '+p.trainerName:''}</option>)}
    </select></label>
    {subject&&<ProgressionPanel client={client} key={subject.dbId} pokemonId={subject.dbId} master={master} trainingOnly title={'Allenamento · '+subject.name} onChanged={onChanged}/>}
  </section>;
}
