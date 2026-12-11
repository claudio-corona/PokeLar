import { useEffect, useId, useState } from 'react';
import { BookOpen, Eye, Heart, Shield, Star, Users, Zap } from 'lucide-react';
import type { CloudTrainerBundle, PokemonMember } from '../types/pokelar';
import { trainerSkillEntries, trainerSkillGroups, canonicalSkill } from '../data/pokeroleSkills';
import { explainPokeroleMoveDicePool } from '../data/encyclopediaData';
import { PokemonCardStats } from './PokemonCardStats';
import { HeldEquipmentDetails } from './ItemEffects';
import { SilphDialog } from './SilphTransferDialog';
import { silphMasterAction } from './silphTheme';
import {MasterFreeRoll,type FreeRollSeed,type PrivateRequest} from './MasterPrivateWorkspace';

export type MasterRecordRef = { kind:'trainer'|'pokemon'; id:number };
export type MasterRecordData = {kind:'trainer'; bundle:CloudTrainerBundle}|{kind:'pokemon'; pokemon:PokemonMember};
export type MasterRecordLoader = (record:MasterRecordRef)=>Promise<MasterRecordData>;
export const recordKey=(record:MasterRecordRef)=>record.kind+':'+record.id;
export function pokemonSpecies(record:{species?:string|null;formName?:string|null}){
  return [record.species,record.formName&&record.formName!==record.species?record.formName:null].filter(Boolean).join(' · ')||'—';
}
export const recordName=(data:MasterRecordData)=>data.kind==='trainer'?data.bundle.trainerStatus.name:data.pokemon.name;
function Section({title,children}:{title:string;children:React.ReactNode}){
  return <section className="silph-container space-y-2"><div className="silph-titolo-container"><h4 className="flex items-center gap-2 text-xs font-mono font-bold uppercase text-cyan-300"><BookOpen size={16}/>{title}</h4></div>{children}</section>;
}
function Vitals({hp,max,will,willMax}:{hp:number;max:number;will?:number;willMax?:number}){
  const pct=(value:number,total:number)=>total>0?Math.max(0,Math.min(100,value/total*100)):0;
  const hpPct=pct(hp,max);
  return <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs font-mono">
    <div className="p-3.5 rounded-xl bg-slate-950 border border-rose-500/30 space-y-2.5 relative overflow-hidden shadow-sm">
      <div className="flex items-center justify-between gap-2"><span className="flex items-center gap-1.5 text-rose-300"><Heart size={16}/> PS</span><strong className="text-lg text-slate-100">{hp}<span className="text-xs text-slate-500">/{max}</span></strong></div>
      <div role="meter" aria-label="Punti salute" aria-valuemin={0} aria-valuemax={Math.max(1,max)} aria-valuenow={Math.max(0,Math.min(Math.max(1,max),hp))} className="h-2.5 rounded-full bg-slate-800 overflow-hidden"><div className={'h-full rounded-full '+(hpPct>50?'bg-emerald-500':hpPct>20?'bg-amber-500':'bg-rose-500')} style={{width:hpPct+'%'}}/></div>
    </div>
    <div className="p-3.5 rounded-xl bg-slate-950 border border-purple-500/30 space-y-2.5 relative overflow-hidden shadow-sm">
      <div className="flex items-center justify-between gap-2"><span className="flex items-center gap-1.5 text-purple-300"><Zap size={16}/> Volontà</span><strong className="text-lg text-slate-100">{will??'—'}<span className="text-xs text-slate-500">/{willMax??'—'}</span></strong></div>
      {will!=null&&willMax!=null&&<div role="meter" aria-label="Volontà" aria-valuemin={0} aria-valuemax={Math.max(1,willMax)} aria-valuenow={Math.max(0,Math.min(Math.max(1,willMax),will))} className="h-2.5 rounded-full bg-slate-800 overflow-hidden"><div className="h-full rounded-full bg-purple-500" style={{width:pct(will,willMax)+'%'}}/></div>}
    </div>
  </div>;
}
const quickSkillColors:Record<string,string>={FIGHT:'text-rose-400',SURVIVE:'text-emerald-400',SOCIAL:'text-amber-400',KNOW:'text-sky-400',EXTRA:'text-purple-400'};
function moveBasePool(p:PokemonMember,formula:string|null|undefined):number|null{
  if(!formula?.trim())return null;
  const result=explainPokeroleMoveDicePool({formula,stats:p.stats,skills:p.skills});
  if(!result)return null;
  const skillBonus=formula.split(/[+()−–-]|\b(?:o|or|oppure)\b/i).some(term=>canonicalSkill(term.trim()))?(p.derived?.skillBonus??0):0;
  const pool=result.total+skillBonus;
  return Number.isInteger(pool)&&pool>0&&pool<=50?pool:null;
}
export function MasterQuickContent({data,onOpen,onRoll}:{data:MasterRecordData;onOpen:(r:MasterRecordRef)=>void;onRoll?:(seed:FreeRollSeed)=>void}){
  const [tab,setTab]=useState('Statistiche');
  const id=useId();
  const tabs=data.kind==='pokemon'?['Statistiche','Competenze','Mosse','Condizioni','Note']:['Statistiche','Competenze','Squadra','Inventario','Note'];
  const navigation=<div role="tablist" aria-label="Sezioni scheda rapida" className="flex flex-wrap gap-1">{tabs.map((name,i)=><button type="button" key={name} id={id+'-tab-'+i} role="tab" aria-selected={tab===name} aria-controls={id+'-panel-'+i} tabIndex={tab===name?0:-1} className={'silph-tasto-menu '+(tab===name?'silph-tasto-menu-attivo':'')} onClick={()=>setTab(name)} onKeyDown={e=>{const next=e.key==='ArrowRight'?(i+1)%tabs.length:e.key==='ArrowLeft'?(i+tabs.length-1)%tabs.length:e.key==='Home'?0:e.key==='End'?tabs.length-1:-1;if(next<0)return;e.preventDefault();setTab(tabs[next]);document.getElementById(id+'-tab-'+next)?.focus();}}>{name}</button>)}</div>;
  const panel=(name:string,children:React.ReactNode)=>{const i=tabs.indexOf(name);return <div role="tabpanel" id={id+'-panel-'+i} aria-labelledby={id+'-tab-'+i} hidden={tab!==name} className="space-y-3">{children}</div>;};
  if(data.kind==='pokemon'){
    const p=data.pokemon;
    return <div className="space-y-3">
      <Section title={p.name}><p className="text-xs text-cyan-200">{pokemonSpecies(p)} · {p.types||'Tipo non impostato'}</p>
        <p className="text-sm">{p.rank??'Rango —'} · {p.nature??'Natura —'} · {p.statusCondition||'—'}</p>
        <Vitals hp={p.hpCurrent} max={p.hpMax} will={p.willCurrent} willMax={p.willMax}/>
        <p className="text-xs">Felicità {p.happiness??'—'}/5 · Affiatamento {p.loyalty??'—'}/5 · Sazietà {p.hungerPercent==null?'—':p.hungerPercent+'%'}</p>
        <p className="text-xs">TP {p.trainingPoints??0} · {p.trainerName??(p.trainerId?'Allenatore associato':'Selvatico')}</p>
        {!!p.trainerId&&<button type="button" className={silphMasterAction} onClick={()=>onOpen({kind:'trainer',id:p.trainerId!})}>Scheda allenatore</button>}
      </Section>
      {navigation}
      {panel('Statistiche',<>{/* Shared stat renderer, no extra requests */}<PokemonCardStats view="stats" pokemon={p} currentStats={p.stats??{}} readOnly={!onRoll} onLaunchCustomDice={onRoll?(label,base)=>onRoll({label,base}):undefined}/><Section title="Statistiche sociali"><div className="grid grid-cols-2 gap-2 text-xs">{Object.entries(p.socialStats??{}).map(([k,v])=><p key={k}>{({tough:'Grinta',cool:'Classe',beauty:'Bellezza',cute:'Grazia',clever:'Acume'} as Record<string,string>)[k]??k} · {v}</p>)}</div></Section></>)}
      {panel('Competenze',<PokemonCardStats view="skills" pokemon={p} currentStats={p.stats??{}} readOnly={!onRoll} onLaunchCustomDice={onRoll?(label,base)=>onRoll({label,base}):undefined}/>)}
      {panel('Mosse',<><div className="space-y-2"><Section title="Mosse e abilità">{p.moves?.map((m,i)=><details key={m.id??i} className="text-xs"><summary className="cursor-pointer text-cyan-200">{m.name} · {m.type} · {m.category}</summary><p>{m.accuracyFormula??'—'} / {m.damageFormula??'—'}</p>{onRoll&&<div className="flex flex-wrap gap-2">{([{label:'Precisione base',formula:m.accuracyFormula,mode:'test'},{label:'Danno base',formula:m.damageFormula,mode:'damage'}] as const).map(f=>{const base=moveBasePool(p,f.formula);return base===null||f.mode==='damage'&&['Stato','Supporto'].includes(m.category)?null:<button type="button" className={silphMasterAction} key={f.mode} onClick={()=>onRoll({label:p.name+' · '+m.name+' · '+f.label+' ('+f.formula+')',base,mode:f.mode})}>{f.label} · {base}d6</button>;})}</div>}<p className="whitespace-pre-wrap">{m.effects}</p></details>)}{p.abilities?.map((a,i)=><details key={a.id??i} className="text-xs"><summary className="cursor-pointer">{a.name}</summary><p className="whitespace-pre-wrap">{a.mechanicalEffects??a.description}</p></details>)}</Section></div>{p.heldEquipment&&<Section title="Strumento tenuto"><HeldEquipmentDetails equipment={p.heldEquipment} compact/></Section>}</>)}
      {panel('Condizioni',<Section title="Condizioni"><p>{p.statusCondition||'—'}</p><p className="text-xs">Felicità e affiatamento sono riportati nel riepilogo sopra.</p></Section>)}
      {panel('Note',<>{(p.notes||p.masterNotes)&&<Section title="Note della scheda">{p.notes&&<p className="text-sm whitespace-pre-wrap">{p.notes}</p>}{p.masterNotes&&<p className="text-sm whitespace-pre-wrap text-amber-200">Master · {p.masterNotes}</p>}</Section>}{!p.notes&&!p.masterNotes&&<p className="text-xs text-slate-400">Nessuna nota disponibile.</p>}</>)}
    </div>;
  }
  const b=data.bundle,t=b.trainerStatus,entries=trainerSkillEntries(t);
  return <div className="space-y-3">
    <Section title={t.name}><p className="text-xs text-cyan-200">{b.trnrCode} · {b.trainerType??t.trainerType??'—'} · {t.rank??'—'} · {t.nature??'—'}</p>
      <Vitals hp={t.hpCurrent} max={t.hpMax} will={t.willCurrent} willMax={t.willMax}/>
      <p className="text-sm">{t.concept}</p>
    </Section>
    {navigation}
    {panel('Statistiche',<Section title="Attributi e statistiche sociali"><div className="grid grid-cols-2 gap-2 text-xs font-mono">
      {Object.entries({...t.stats,...t.socialStats}).map(([k,v])=><div key={k} className="rounded border border-slate-800 bg-slate-900 p-2">{({strength:'Forza',dexterity:'Destrezza',vitality:'Vitalità',special:'Speciale',insight:'Intuizione',accuracy:'Precisione',tough:'Grinta',cool:'Classe',beauty:'Bellezza',cute:'Grazia',clever:'Acume'} as Record<string,string>)[k]??k} <strong className="float-right text-cyan-200">{v}</strong></div>)}
    </div></Section>)}
    {panel('Competenze',<Section title="Competenze"><div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs font-mono">{trainerSkillGroups.map(group=><div className="rounded border border-slate-800 bg-slate-900 p-2" key={group.category}><strong className={quickSkillColors[group.category]??"text-slate-300"}>{group.label}</strong>{entries.filter(e=>e.category===group.category).map(e=><p key={e.key} className="flex justify-between gap-2">{onRoll?<button type="button" className={"text-left hover:underline "+(quickSkillColors[group.category]??"text-slate-300")} onClick={()=>onRoll({label:t.name+' · '+e.baseAttrName+' '+e.baseAttrVal+' + '+e.name+' '+e.value,base:e.baseAttrVal+e.value+(t.derived?.skillBonus??0)})}>{e.name}</button>:<span>{e.name}</span>}<span>{e.value}</span></p>)}</div>)}</div></Section>)}
    {panel('Squadra',<Section title="Squadra e riserva">{b.members.map(p=><button type="button" className="silph-tasto-menu w-full text-left" key={p.dbId??p.id} disabled={!p.dbId} onClick={()=>onOpen({kind:'pokemon',id:p.dbId!})}>{p.name} · {pokemonSpecies(p)} · {p.isReserve?'Riserva':'Squadra'} · PS {p.hpCurrent}/{p.hpMax}</button>)}
      {!b.members.length&&<p className="text-xs">Nessun Pokémon.</p>}</Section>)}
    {panel('Inventario',<Section title="Inventario">{b.borsaItems.map(item=><p key={item.id} className="text-xs">{item.name} ×{item.quantity}</p>)}{!b.borsaItems.length&&<p className="text-xs">Inventario vuoto.</p>}</Section>)}
    {panel('Note',<>{(t.publicNotes||t.masterNotes)&&<Section title="Note della scheda">{t.publicNotes&&<p className="whitespace-pre-wrap text-sm">{t.publicNotes}</p>}{t.masterNotes&&<p className="whitespace-pre-wrap text-sm text-amber-200">Master · {t.masterNotes}</p>}</Section>}{!t.publicNotes&&!t.masterNotes&&<p className="text-xs text-slate-400">Nessuna nota disponibile.</p>}</>)}
  </div>;
}
export function MasterQuickView({record,load,onClose,onOpen,favorite,onFavorite,privateRequest,readOnly=false}:{record:MasterRecordRef;load:MasterRecordLoader;onClose:()=>void;onOpen:(r:MasterRecordRef)=>void;favorite?:boolean;onFavorite?:()=>void;privateRequest?:PrivateRequest;readOnly?:boolean}){
  const [data,setData]=useState<MasterRecordData>();
  const [rollSeed,setRollSeed]=useState<FreeRollSeed>();
  const [showRoll,setShowRoll]=useState(false);
  const [error,setError]=useState(''),[revision,setRevision]=useState(0);
  useEffect(()=>{let alive=true;setData(undefined);setError('');setShowRoll(false);setRollSeed(undefined);void load(record).then(value=>{if(alive)setData(value);}).catch(()=>{if(alive)setError('Scheda non disponibile o accesso non consentito.');});return()=>{alive=false;};},[record.kind,record.id,load,revision]);
  return <SilphDialog icon={Eye} title={data?recordName(data):'Scheda rapida'} subtitle="Consultazione Master · non modifica la scheda" onClose={onClose}>
    <div className="flex flex-wrap gap-2">
      <button type="button" className={silphMasterAction} onClick={()=>setRevision(n=>n+1)}>Aggiorna</button>
      {onFavorite&&<button type="button" className={silphMasterAction} aria-pressed={favorite} disabled={!data&&!favorite} onClick={onFavorite}><Star size={14}/>{favorite?'Rimuovi preferito':'Aggiungi preferito'}</button>}
    </div>
    {data&&!readOnly&&<button type="button" className={silphMasterAction} onClick={()=>setShowRoll(v=>!v)}>Tiro libero</button>}
    {showRoll&&data&&<MasterFreeRoll request={privateRequest} seed={rollSeed} readOnly={readOnly}/>}
    {error?<p role="alert" className="text-xs text-amber-200">{error}</p>:data?<MasterQuickContent key={recordKey(record)} data={data} onOpen={onOpen} onRoll={readOnly?undefined:seed=>{setRollSeed(seed);setShowRoll(true);}}/>:<p role="status" className="text-xs">Caricamento…</p>}
  </SilphDialog>;
}
