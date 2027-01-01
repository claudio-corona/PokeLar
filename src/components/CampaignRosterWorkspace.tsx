import {useCallback,useEffect,useRef,useState} from 'react';
import type {BoundCampaignClient,Membership} from '../services/campaignSession';
import type {AdminTrainerListRow,CloudTrainerBundle,TrainerStatus,PokemonMember} from '../types/pokelar';
import {CompactTable,EditorTabs,FieldGroup} from './MasterRecordFields';
import {TrainerFields,trainerDefaults,type TrainerCreationRules} from './MasterTrainerFields';
import {silphAction,silphSecondary} from './silphTheme';
import {MasterPokemonAutoFields} from './MasterPokemonFields';
import {MasterQuickView,pokemonSpecies,type MasterRecordRef,type MasterRecordLoader} from './MasterQuickView';

// Use the canonical trainer APIs and shared field editor. Do not mount
// legacy auth/cache/polling, battle, distribution or progression widgets.
export default function CampaignRosterWorkspace({client,membership,onRosterChanged,onDirty}:{client:BoundCampaignClient;membership:Membership;onRosterChanged:()=>void;onDirty?:(dirty:boolean)=>void}){
  const master=membership.role==='master',readOnly=membership.status==='archived';
  const [quick,setQuick]=useState<MasterRecordRef>();
  const privateRequest=useCallback(<T,>(path:string,method:'GET'|'POST'|'PUT'='GET',body?:unknown)=>client.scoped<T>(path,method,body),[client]);
  const loadQuick:MasterRecordLoader=useCallback(async record=>{
    if(!master)throw new Error('Accesso non disponibile');
    if(record.kind==='trainer')return {kind:'trainer',bundle:(await client.scoped<{trainer:CloudTrainerBundle}>('/api/admin/trainers/'+record.id)).trainer};
    return {kind:'pokemon',pokemon:(await client.scoped<{pokemon:PokemonMember}>('/api/admin/pokemon/'+record.id)).pokemon};
  },[client,master]);
  const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [rows,setRows]=useState<AdminTrainerListRow[]>([]),[bundle,setBundle]=useState<CloudTrainerBundle|null>(null);
  const [form,setForm]=useState<TrainerStatus|null>(null),[tab,setTab]=useState('Generali');
  const [rules,setRules]=useState<TrainerCreationRules|null>(null);
  const [pokemonDraft,setPokemonDraft]=useState<Record<string,unknown>|null>(null);
  useEffect(()=>{onDirty?.(form!==null||pokemonDraft!==null);},[form,pokemonDraft,onDirty]);
  const alive=useRef(true),working=useRef(false);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  const run=async(fn:()=>Promise<void>)=>{
    if(working.current)return;
    working.current=true;setBusy(true);setError('');
    try{await fn();}catch(e){if(alive.current)setError(String(e));}
    finally{working.current=false;if(alive.current)setBusy(false);}
  };
  const load=async()=>{
    setRows([]);setBundle(null);setForm(null);setPokemonDraft(null);
    if(master){
      const res=await client.scoped<{trainers:AdminTrainerListRow[]}>('/api/admin/trainers');
      if(alive.current)setRows(res.trainers);
    }else{
      const res=await client.scoped<{trainer:CloudTrainerBundle|null}>('/api/trainers/me');
      if(res.trainer&&String(res.trainer.trainerId)!==membership.trainerId)throw new Error('Scheda non corrispondente alla membership.');
      if(alive.current)setBundle(res.trainer);
    }
  };
  const prepare=(type:'PG'|'PNG')=>void run(async()=>{
    const result=await client.scoped<TrainerCreationRules>('/api/progression/rules');
    if(!alive.current)return;
    setRules(result);setPokemonDraft(null);setBundle(null);setForm({...trainerDefaults,trainerType:type});setTab('Generali');
  });
  const create=()=>void run(async()=>{
    if(!form||!master||readOnly||!form.name.trim())return;
    // The existing writer persists skillList atomically with the new sheet.
    // No implicit media, account membership or cross-campaign reference.
    const {imageUrl,screensaverUrl,...payload}=form;
    const result=await client.scoped<{trainer:CloudTrainerBundle}>('/api/admin/trainers','POST',payload);
    if(!alive.current)return;
    setForm(null);setBundle(result.trainer);onRosterChanged();
    const res=await client.scoped<{trainers:AdminTrainerListRow[]}>('/api/admin/trainers');
    if(alive.current)setRows(res.trainers);
  });
  const createPokemon=()=>void run(async()=>{
    if(!master||readOnly||!bundle||!pokemonDraft||!String(pokemonDraft.name??'').trim()||!Number.isSafeInteger(pokemonDraft.speciesId))return;
    const tid=bundle.trainerId;
    // Automatic creation delegates all initial stats and move selection to the existing writer.
    await client.scoped('/api/admin/trainers/'+tid+'/pokemon','POST',{
      name:pokemonDraft.name,speciesId:pokemonDraft.speciesId,rank:pokemonDraft.rank,autoGenerate:true
    });
    if(!alive.current)return;
    setPokemonDraft(null);setBundle(null);
    const res=await client.scoped<{trainer:CloudTrainerBundle}>('/api/admin/trainers/'+tid);
    if(alive.current)setBundle(res.trainer);
  });
  return <section className="silph-container space-y-3">
    <h3 className="silph-titolo-container">{master?'Allenatori della campagna':'Scheda del tuo PG'}</h3>
    {!open?<button className={silphAction} onClick={()=>{setOpen(true);void run(load);}}>{master?'Apri gestione allenatori':'Apri scheda personale'}</button>:<>
      <div className="flex flex-wrap gap-2">
        <button className={silphSecondary} disabled={busy} onClick={()=>void run(load)}>Ricarica schede</button>
        <button className={silphSecondary} disabled={busy} onClick={()=>{setOpen(false);setRows([]);setBundle(null);setForm(null);setPokemonDraft(null);setError('');}}>Chiudi schede</button>
        {master&&!readOnly&&<><button className={silphAction} disabled={busy} onClick={()=>prepare('PG')}>+ Nuovo PG</button><button className={silphSecondary} disabled={busy} onClick={()=>prepare('PNG')}>+ Nuovo PNG</button></>}
      </div>
      {error&&<p role="alert" className="text-sm text-rose-300">{error}</p>}
      {busy&&<p role="status" className="text-xs">Caricamento…</p>}
      {master&&<CompactTable headings={['Nome','Tipo','TRNR','']}>
        {rows.map(t=><tr key={t.id}><td className="p-2 break-words"><button type="button" className="text-cyan-200 text-left hover:underline" onClick={()=>setQuick({kind:'trainer',id:Number(t.id)})}>{t.name}</button>{t.residual?<span className="ml-1 rounded bg-rose-950/70 px-1 text-[10px] text-rose-300" title="Riga allenatore residua (scheda assente)">residuo</span>:null}</td><td className="p-2">{t.trainer_type}</td><td className="p-2 break-words">{t.trnr_code}</td><td className="p-2"><button className={silphSecondary} disabled={busy} onClick={()=>void run(async()=>{
          setForm(null);setPokemonDraft(null);setBundle(null);const res=await client.scoped<{trainer:CloudTrainerBundle}>('/api/admin/trainers/'+t.id);
          if(alive.current)setBundle(res.trainer);
        })}>Apri</button></td></tr>)}
        {!rows.length&&!busy&&<tr><td className="p-2" colSpan={4}>Nessun allenatore</td></tr>}
      </CompactTable>}
      {form&&<form className="space-y-3" onSubmit={event=>{event.preventDefault();create();}}>
        <h4 className="text-sm">Nuovo {form.trainerType}</h4>
        <EditorTabs tabs={['Generali','Attributi','Skill']} active={tab} onSelect={setTab}/>
        <fieldset disabled={busy||readOnly}><TrainerFields value={form} onChange={setForm} tab={tab} rules={rules} hideMedia/></fieldset>
        <div className="flex flex-wrap gap-2"><button className={silphAction} type="submit" disabled={busy||!form.name.trim()||readOnly}>Salva nuovo allenatore</button><button className={silphSecondary} type="button" disabled={busy} onClick={()=>setForm(null)}>Annulla</button></div>
      </form>}
      {bundle&&<div className="space-y-2">
        <FieldGroup title={bundle.trainerStatus.name}>
          <p className="text-xs">TRNR {bundle.trnrCode} · {bundle.trainerStatus.rank||'Rango non impostato'}</p>
          <p className="text-sm">PS {bundle.trainerStatus.hpCurrent}/{bundle.trainerStatus.hpMax} · Volontà {bundle.trainerStatus.willCurrent}/{bundle.trainerStatus.willMax}</p>
          {bundle.trainerStatus.publicNotes&&<p className="text-sm whitespace-pre-wrap break-words">{bundle.trainerStatus.publicNotes}</p>}
          {master&&bundle.trainerStatus.masterNotes&&<p className="text-sm whitespace-pre-wrap break-words">{bundle.trainerStatus.masterNotes}</p>}
        </FieldGroup>
        <FieldGroup title="Squadra e riserva">
          {bundle.members.map(p=><p key={p.dbId??p.id} className="text-sm break-words">{master&&p.dbId?<button type="button" className="text-cyan-200 hover:underline" onClick={()=>setQuick({kind:'pokemon',id:Number(p.dbId)})}>{p.name}</button>:p.name} · {pokemonSpecies(p)} · {p.isReserve?'Riserva':'Squadra'} · PS {p.hpCurrent}/{p.hpMax}</p>)}
          {!bundle.members.length&&<p className="text-xs">Nessun Pokémon</p>}
          {master&&!readOnly&&!pokemonDraft&&<button className={silphSecondary} disabled={busy} onClick={()=>setPokemonDraft({name:'',rank:'Starter'})}>Genera Pokémon</button>}
          {pokemonDraft&&master&&!readOnly&&<form onSubmit={event=>{event.preventDefault();createPokemon();}} className="space-y-2">
            <fieldset disabled={busy}><MasterPokemonAutoFields data={pokemonDraft} onChange={setPokemonDraft} client={client} ownerField={<p className="text-xs">Destinatario: {bundle.trainerStatus.name}</p>}/></fieldset>
            <p className="text-xs">Generazione iniziale automatica. Poké Ball, modifiche avanzate e progressione restano nei rispettivi editor.</p>
            <div className="flex flex-wrap gap-2"><button type="submit" className={silphAction} disabled={busy||!String(pokemonDraft.name??'').trim()||!Number.isSafeInteger(pokemonDraft.speciesId)}>Crea Pokémon</button><button type="button" className={silphSecondary} disabled={busy} onClick={()=>setPokemonDraft(null)}>Annulla</button></div>
          </form>}
        </FieldGroup>
        <FieldGroup title="Inventario">
          {bundle.borsaItems.map(i=><p key={i.id} className="text-sm break-words">{i.name} × {i.quantity}</p>)}
          {!bundle.borsaItems.length&&<p className="text-xs">Inventario vuoto</p>}
        </FieldGroup>
      </div>}
    </>}
    {master&&quick&&<MasterQuickView record={quick} load={loadQuick} privateRequest={privateRequest} readOnly={readOnly} onOpen={setQuick} onClose={()=>setQuick(undefined)}/>}
  </section>;
}
