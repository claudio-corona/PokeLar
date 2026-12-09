import {masterField as field,FieldGroup} from '../../MasterRecordFields';
import {silphSecondary} from '../../silphTheme';
import {DIFFICULTY_LABELS,PUZZLE_TYPE_LABELS} from './labels';
export type PuzzleSpec={type:string;difficulty:string;timeLimitSeconds:number;maxErrors:number;hints:string[];accessibleMode:boolean;phrase?:string;fragments?:string[]};
export function PuzzleEditor({value,onChange}:{value:PuzzleSpec[];onChange:(v:PuzzleSpec[])=>void}){
 const edit=(i:number,patch:Partial<PuzzleSpec>)=>onChange(value.map((p,j)=>j===i?{...p,...patch}:p));
 return <FieldGroup title="Sequenza minigiochi (ordine di esecuzione)">{value.map((p,i)=><div key={i} className="border border-slate-700 rounded p-2 space-y-1">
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
