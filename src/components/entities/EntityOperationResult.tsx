import {CheckCircle2,AlertCircle,Cpu,Package,Zap} from 'lucide-react';
import {machineKinds,type MachineryConfig} from './machinery/types';

type Result={pokemonName?:string;formula?:string;outcome?:string;reported?:boolean;requiresMasterReview?:boolean;forced?:boolean;dice?:number[];successes?:number;difficulty?:number;operational?:Record<string,boolean>;circuit?:{total:number;satisfied:number;success:boolean}|null;slots?:string[]};
const controlStatus=(type:string,ok:boolean)=>{
 switch(type){
  case 'knob':case 'gauge':case 'stability_meter':return ok?'Nell’intervallo richiesto':'Fuori dall’intervallo richiesto';
  case 'item_slot':return ok?'Componente compatibile presente':'Componente mancante o incompatibile';
  case 'circuit_grid':return ok?'Circuito completato':'Circuito non completato';
  case 'lever':return ok?'Inserita · prerequisiti soddisfatti':'Disinserita o prerequisiti non soddisfatti';
  case 'button':return ok?'Premuto':'Non premuto';
  case 'display':return 'Elemento informativo';
  default:return ok?'Controllo soddisfatto':'Controllo non soddisfatto';
 }
};

export function EntityOperationResult({result,label,machinery}:{result:Result;label:string;machinery?:MachineryConfig}){
 const controls=Object.entries(result.operational??{}).filter(([,value])=>typeof value==='boolean');
 const element=(id:string)=>machinery?.elements.find(e=>e.id===id);
 const name=(id:string)=>{const e=element(id),index=controls.findIndex(([key])=>key===id);return e?.label?.trim()||(e?machineKinds[e.type]:'Controllo '+(index>=0?index+1:Math.max(1,(result.slots??[]).indexOf(id)+1)));};
 const circuit=result.circuit,success=result.outcome==='success',machine=controls.length>0;
 return <section className="silph-container space-y-3 text-xs">
  <h4 className="font-mono text-cyan-200 uppercase">Risultato registrato</h4>
  <div className={'flex items-start gap-2 rounded-lg border p-3 '+(success?'border-emerald-500/30 bg-emerald-950/20 text-emerald-200':'border-amber-500/30 bg-amber-950/20 text-amber-200')}>
   {success?<CheckCircle2 className="size-5 shrink-0"/>:<AlertCircle className="size-5 shrink-0"/>}<div><strong className="block text-sm">{label}</strong>{machine&&<p className="mt-1">{success?'La configurazione del pannello soddisfa le condizioni di avvio.':'La configurazione del pannello non soddisfa tutte le condizioni di avvio.'} Le conseguenze restano da confermare dal Master.</p>}{result.reported&&<p>Esito dichiarato dal giocatore.</p>}{result.requiresMasterReview&&<p>Verifica del Master richiesta.</p>}{result.forced&&<p>Esito forzato dal Master.</p>}</div>
  </div>
  {result.pokemonName&&<p>Pokémon: <strong>{result.pokemonName}</strong>{result.formula&&<> · <span className="font-mono">{result.formula}</span></>}</p>}
  {Array.isArray(result.dice)&&result.dice.length>0&&<p>Dadi: <strong className="font-mono">{result.dice.join(', ')}</strong></p>}
  {typeof result.successes==='number'&&<p>Successi: <strong>{result.successes}</strong>{typeof result.difficulty==='number'&&<> · Difficoltà: <strong>{result.difficulty}</strong></>}</p>}
  {circuit&&<div className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-950 p-2.5"><Zap className={'size-4 shrink-0 '+(circuit.success?'text-emerald-300':'text-amber-300')}/><div><strong>Circuito · {circuit.success?'Completato':'Non completato'}</strong><p className="text-slate-400">Destinazioni alimentate correttamente: {circuit.satisfied} su {circuit.total}.</p></div></div>}
  {machine&&<div className="space-y-2"><h5 className="flex items-center gap-1.5 font-mono text-cyan-200"><Cpu className="size-4"/>Controlli del macchinario</h5><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{controls.map(([id,ok])=>{const e=element(id),informational=e?.type==='display';return <article key={id} className="min-w-0 rounded-lg border border-slate-700 bg-slate-950 p-2.5"><div className="flex items-start gap-2">{informational?<Cpu className="size-4 shrink-0 text-slate-400"/>:ok?<CheckCircle2 className="size-4 shrink-0 text-emerald-300"/>:<AlertCircle className="size-4 shrink-0 text-amber-300"/>}<strong className="break-words">{name(id)}</strong></div>{e&&<p className="mt-1 text-[10px] font-mono text-slate-400">{machineKinds[e.type]}</p>}<p className={'mt-1 '+(informational?'text-slate-400':ok?'text-emerald-300':'text-amber-300')}>{controlStatus(e?.type??'',ok)}</p>{!e&&<p className="mt-1 text-[10px] text-slate-400">Nome non disponibile nella configurazione attuale.</p>}</article>;})}</div></div>}
  {Array.isArray(result.slots)&&result.slots.length>0&&<div className="rounded-lg border border-cyan-500/30 bg-cyan-950/20 p-2.5"><h5 className="flex items-center gap-1.5 font-mono text-cyan-200"><Package className="size-4"/>Componenti innestati provvisoriamente · {result.slots.length}</h5><ul className="mt-2 list-inside list-disc text-slate-200">{result.slots.map(id=><li key={id}>{name(id)}</li>)}</ul><p className="mt-1 text-slate-400">L’installazione definitiva richiede la conferma del Master.</p></div>}
  <details className="text-slate-400"><summary className="cursor-pointer text-[10px]">Dettagli tecnici (diagnostica)</summary><pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words [scrollbar-color:#334155_#020617]">{JSON.stringify(result,null,2)}</pre></details>
 </section>;
}
