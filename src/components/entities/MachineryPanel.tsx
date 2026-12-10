import {useState} from 'react';
import {FieldGroup,masterField as field} from '../MasterRecordFields';
import {silphSecondary,silphCompactAction} from '../silphTheme';
import type {CircuitGridConfig,CircuitCell} from './circuitTypes';
import {RotatingCircuitsGame} from './puzzles/RotatingCircuitsGame';
type Element={id:string;type:string;label:string;displayText:string;linkedKnobId:string|null;requiresElementIds:string[];requiredForStart:boolean;itemId:number|null};
export type MachineryConfig={elements:Element[];requiredStabilityMin:number;requiredStabilityMax:number;circuitGrid:CircuitGridConfig|null;startupSequenceText:string;completionMessage:string;installed?:Record<string,number>};
export type MachineInput={machineValues:Record<string,number|boolean>;circuitOverrides:Record<string,{rotation?:0|90|180|270;switchClosed?:boolean}>};
const kinds=['button','lever','knob','display','gauge','item_slot','circuit_grid','stability_meter'];
const cellKinds=['empty','source','destination','conductor','battery','resistor','switch','diverter','converter','accumulator','damaged','slot','elemental_cell'] as const;
const initial=():MachineryConfig=>({elements:[],requiredStabilityMin:40,requiredStabilityMax:60,circuitGrid:null,startupSequenceText:'',completionMessage:''});
export function MasterMachinery({value,onChange}:{value?:MachineryConfig;onChange:(v:MachineryConfig|undefined)=>void}){
 if(!value)return <button className={silphSecondary} onClick={()=>onChange(initial())}>Configura pannello macchinario</button>;
 const change=(p:Partial<MachineryConfig>)=>onChange({...value,...p});
 const update=(id:string,p:Partial<Element>)=>change({elements:value.elements.map(e=>e.id===id?{...e,...p}:e)});
 const grid=value.circuitGrid;const newGrid=(rows:number,cols:number)=>({rows,cols,cells:Array.from({length:rows*cols},(_,i):CircuitCell=>({row:Math.floor(i/cols),col:i%cols,type:'empty',rotation:0}))});
 function resize(rows:number,cols:number){const next=newGrid(rows,cols);if(grid){if(grid.cells.some(c=>c.type!=='empty'&&(c.row>=rows||c.col>=cols))&&!window.confirm('Le celle fuori dalla nuova griglia verranno rimosse dalla bozza. Continuare?'))return;next.cells=next.cells.map(c=>grid.cells.find(old=>old.row===c.row&&old.col===c.col)??c);}change({circuitGrid:next});}
 function cell(i:number,p:Partial<CircuitCell>){if(grid)change({circuitGrid:{...grid,cells:grid.cells.map((c,j)=>i===j?{...c,...p}:c)}});}
 return <FieldGroup title="Macchinario · controlli">
 <label>Stabilità minima<input type="number" min={0} max={100} className={field} value={value.requiredStabilityMin} onChange={e=>change({requiredStabilityMin:Number(e.target.value)})}/></label>
 <label>Stabilità massima<input type="number" min={0} max={100} className={field} value={value.requiredStabilityMax} onChange={e=>change({requiredStabilityMax:Number(e.target.value)})}/></label>
 <label>Sequenza di avvio<textarea className={field} value={value.startupSequenceText} onChange={e=>change({startupSequenceText:e.target.value})}/></label>
 <label>Messaggio conclusivo<textarea className={field} value={value.completionMessage} onChange={e=>change({completionMessage:e.target.value})}/></label>
 {value.elements.map(el=><div key={el.id} className="border border-slate-800 rounded p-2 text-xs space-y-1"><b>{el.type}</b><button className={silphSecondary} onClick={()=>change({elements:value.elements.filter(e=>e.id!==el.id).map(e=>({...e,linkedKnobId:e.linkedKnobId===el.id?null:e.linkedKnobId,requiresElementIds:e.requiresElementIds.filter(id=>id!==el.id)}))})}>Rimuovi</button>
 <label>Etichetta<input className={field} value={el.label} onChange={e=>update(el.id,{label:e.target.value})}/></label>
 {el.type==='display'&&<input className={field} value={el.displayText} onChange={e=>update(el.id,{displayText:e.target.value})}/>}
 {['gauge','stability_meter'].includes(el.type)&&<label>Manopola collegata<select className={field} value={el.linkedKnobId??''} onChange={e=>update(el.id,{linkedKnobId:e.target.value||null})}><option value="">Prima manopola</option>{value.elements.filter(e=>e.type==='knob').map(e=><option key={e.id} value={e.id}>{e.label}</option>)}</select></label>}
 {el.type==='lever'&&<><label><input type="checkbox" checked={el.requiredForStart} onChange={e=>update(el.id,{requiredForStart:e.target.checked})}/> Obbligatoria all'avvio</label>{value.elements.filter(e=>e.id!==el.id&&e.type!=='lever').map(e=><label key={e.id} className="block"><input type="checkbox" checked={el.requiresElementIds.includes(e.id)} onChange={ev=>update(el.id,{requiresElementIds:ev.target.checked?[...el.requiresElementIds,e.id]:el.requiresElementIds.filter(id=>id!==e.id)})}/> Richiede {e.label}</label>)}</>}
 {el.type==='item_slot'&&<label>ID componente reale<input className={field} type="number" min={1} value={el.itemId??''} onChange={e=>update(el.id,{itemId:e.target.value?Number(e.target.value):null})}/></label>}</div>)}
 <div className="flex flex-wrap gap-1">{kinds.map(k=><button key={k} className={silphSecondary} onClick={()=>change({elements:[...value.elements,{id:crypto.randomUUID(),type:k,label:k,displayText:'',linkedKnobId:null,requiresElementIds:[],requiredForStart:false,itemId:null}],...(k==='circuit_grid'&&!grid?{circuitGrid:newGrid(3,3)}:{})})}>+ {k}</button>)}</div>
 {grid&&<details><summary className="font-mono text-cyan-300">Griglia circuito</summary><RotatingCircuitsGame gridConfig={grid} machineMode embedded disabled inventoryItems={[]} overrides={{}} onCellUpdate={()=>{}}/><label>Righe<input type="number" min={1} max={10} value={grid.rows} onChange={e=>{const n=Number(e.target.value);if(Number.isInteger(n)&&n>=1&&n<=10)resize(n,grid.cols);}}/></label><label>Colonne<input type="number" min={1} max={10} value={grid.cols} onChange={e=>{const n=Number(e.target.value);if(Number.isInteger(n)&&n>=1&&n<=10)resize(grid.rows,n);}}/></label>
 {grid.cells.map((c,i)=><div key={i} className="flex flex-wrap gap-1 text-xs"><span>{c.row+1},{c.col+1}</span><select className={field} value={c.type} onChange={e=>cell(i,{type:e.target.value as CircuitCell['type']})}>{cellKinds.map(k=><option key={k}>{k}</option>)}</select><select value={c.rotation} onChange={e=>cell(i,{rotation:Number(e.target.value) as CircuitCell['rotation']})}>{[0,90,180,270].map(n=><option key={n}>{n}</option>)}</select><select value={c.shape??'straight'} onChange={e=>cell(i,{shape:e.target.value as CircuitCell['shape']})}>{['straight','corner','tee','cross'].map(k=><option key={k}>{k}</option>)}</select><label><input type="checkbox" checked={!!c.locked} onChange={e=>cell(i,{locked:e.target.checked})}/> Fissa</label></div>)}</details>}
 <button className={silphSecondary} onClick={()=>onChange(undefined)}>Rimuovi pannello</button></FieldGroup>;
}
export function PlayerMachinery({config,disabled,onSubmit}:{config:MachineryConfig;disabled:boolean;onSubmit:(v:MachineInput)=>void}){
 const [values,setValues]=useState<MachineInput['machineValues']>({}),[overrides,setOverrides]=useState<MachineInput['circuitOverrides']>({});
 const grid=config.circuitGrid;
 const first=config.elements.find(e=>e.type==='knob');
 const set=(id:string,v:number|boolean)=>setValues(old=>({...old,[id]:v}));
 return <div className="space-y-3 border rounded-xl border-slate-700 bg-slate-950/80 p-3"><p className="font-mono text-xs text-cyan-200">{config.startupSequenceText}</p><div className="grid gap-2 sm:grid-cols-2">
 {config.elements.map(e=><div key={e.id} className="space-y-2 text-xs rounded-lg border border-slate-700 bg-slate-900 p-3"><b className="font-mono text-cyan-200">{e.label}</b>
 {e.type==='knob'&&<><output className="block font-mono text-xl text-cyan-300">{Number(values[e.id]??35)}%</output><input className="w-full accent-cyan-400" disabled={disabled} aria-label={e.label} type="range" min={0} max={100} value={Number(values[e.id]??35)} onChange={ev=>set(e.id,Number(ev.target.value))}/></>}
 {['gauge','stability_meter'].includes(e.type)&&(()=>{const v=Number(values[e.linkedKnobId??first?.id??'']??35);const within=v>=config.requiredStabilityMin&&v<=config.requiredStabilityMax;return <div className="space-y-2"><p className={'text-lg font-bold font-mono '+(within?'text-emerald-300':'text-amber-300')}>{v}% · {within?'In banda':'Fuori banda'}</p><div role="meter" aria-label={e.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={v} className="relative h-3 rounded bg-slate-800 overflow-hidden"><div className="absolute inset-y-0 bg-emerald-900/80" style={{left:config.requiredStabilityMin+'%',width:Math.max(0,config.requiredStabilityMax-config.requiredStabilityMin)+'%'}}/><div className="absolute inset-y-0 w-1 bg-slate-100" style={{left:'calc('+v+'% - 2px)'}}/></div><p className="font-mono text-slate-400">Banda: {config.requiredStabilityMin}–{config.requiredStabilityMax}%</p></div>})()}
 {e.type==='display'&&<p>{e.displayText}</p>}
 {['lever','button','item_slot'].includes(e.type)&&<label><input type="checkbox" checked={values[e.id]===true||!!config.installed?.[e.id]} disabled={disabled||!!config.installed?.[e.id]} onChange={ev=>set(e.id,ev.target.checked)}/> {e.type==='item_slot'?(config.installed?.[e.id]?'Componente installato':'Innesta unità selezionata'):'Attiva'}</label>}
 </div>)}</div>
 {grid&&<RotatingCircuitsGame gridConfig={grid} machineMode embedded disabled={disabled} inventoryItems={[]} overrides={overrides} onCellUpdate={(key,patch)=>setOverrides(old=>({...old,[key]:{...old[key],...(patch.rotation!==undefined?{rotation:patch.rotation}:{}),...(patch.switchClosed!==undefined?{switchClosed:patch.switchClosed}:{})}}))}/>}
 <button className={silphCompactAction} disabled={disabled} onClick={()=>onSubmit({machineValues:values,circuitOverrides:overrides})}>Invia controllo al Master</button></div>;
}
