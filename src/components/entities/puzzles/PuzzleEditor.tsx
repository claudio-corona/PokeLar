import {masterField as field,FieldGroup} from '../../MasterRecordFields';
import {silphSecondary} from '../../silphTheme';
import {DIFFICULTY_LABELS,PUZZLE_TYPE_LABELS} from './labels';
export type PuzzleSpec={type:string;difficulty:string;timeLimitSeconds:number;maxErrors:number;hints:string[];accessibleMode:boolean;phrase?:string;fragments?:string[]};
export function PuzzleEditor({value,onChange}:{value:PuzzleSpec[];onChange:(v:PuzzleSpec[])=>void}){
 const move=(i:number,delta:number)=>{const j=i+delta;if(j<0||j>=value.length)return;const next=[...value];[next[i],next[j]]=[next[j],next[i]];onChange(next);};
 const edit=(i:number,patch:Partial<PuzzleSpec>)=>onChange(value.map((p,j)=>j===i?{...p,...patch}:p));
 return <FieldGroup title="Sequenza minigiochi (ordine di esecuzione)">{value.map((p,i)=><div key={i} className="border border-slate-700 rounded-xl bg-slate-950/70 p-3 space-y-2"><div className="flex items-center justify-between gap-2"><strong className="font-mono text-xs text-cyan-300">Passo {i+1} · {PUZZLE_TYPE_LABELS[p.type as keyof typeof PUZZLE_TYPE_LABELS]??p.type}</strong><div className="flex gap-1"><button type="button" className={silphSecondary} disabled={i===0} aria-label={`Anticipa passo ${i+1}`} onClick={()=>move(i,-1)}>↑</button><button type="button" className={silphSecondary} disabled={i===value.length-1} aria-label={`Posticipa passo ${i+1}`} onClick={()=>move(i,1)}>↓</button></div></div>
 <label>Tipo<select className={field} value={p.type} onChange={e=>{const next={...p,type:e.target.value};delete next.phrase;delete next.fragments;onChange(value.map((x,j)=>j===i?next:x));}}>{Object.entries(PUZZLE_TYPE_LABELS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <label>Difficoltà<select className={field} value={p.difficulty} onChange={e=>edit(i,{difficulty:e.target.value})}>{Object.entries(DIFFICULTY_LABELS).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <label>Tempo reale (0 = libero)<input className={field} type="number" min={0} max={86400} value={p.timeLimitSeconds} onChange={e=>edit(i,{timeLimitSeconds:Number(e.target.value)})}/></label>
 <label>Errori massimi (0 = illimitati)<input className={field} type="number" min={0} max={100} value={p.maxErrors} onChange={e=>edit(i,{maxErrors:Number(e.target.value)})}/></label>
 <label>Suggerimenti (uno per riga)<textarea className={field} value={p.hints.join('\n')} onChange={e=>edit(i,{hints:e.target.value.split('\n')})}/></label>
 <label><input type="checkbox" checked={p.accessibleMode} onChange={e=>edit(i,{accessibleMode:e.target.checked})}/> Modalità accessibile</label>
 {p.type==='cipher_decode'&&<label>Frase privata<input className={field} value={p.phrase??''} onChange={e=>edit(i,{phrase:e.target.value||undefined})}/></label>}
 {p.type==='data_reconstruction'&&<label>Frammenti ordinati (uno per riga)<textarea className={field} value={p.fragments?.join('\n')??''} onChange={e=>edit(i,{fragments:e.target.value?e.target.value.split('\n'):undefined})}/></label>}
 {p.type==='system_repair'&&<p className="text-xs">Configura due unità dello stesso componente nell'interazione.</p>}
 <button className={silphSecondary} onClick={()=>onChange(value.filter((_,j)=>i!==j))}>Rimuovi</button></div>)}
 <button className={silphSecondary} disabled={value.length>=8} onClick={()=>onChange([...value,{type:'rotating_circuits',difficulty:'normale',timeLimitSeconds:0,maxErrors:3,hints:[],accessibleMode:false}])}>Aggiungi minigioco</button></FieldGroup>;
}
