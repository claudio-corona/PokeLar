import {useState} from 'react';
import {silphAction} from '../silphTheme';
export type EntityRoll=({mode:'digital'}|{mode:'physical';dice:number[]}|{mode:'successes';successes:number})&{pushFate?:boolean};
export function EntityRollInput({pool,disabled,onSubmit,label}:{pool:number;disabled:boolean;onSubmit:(roll:EntityRoll)=>void;label:string}){
 const [mode,setMode]=useState<EntityRoll['mode']>('digital'),[faces,setFaces]=useState(''),[successes,setSuccesses]=useState('');
 const [pushFate,setPushFate]=useState(false);
 const dice=faces.trim().split(/[ ,]+/).filter(Boolean).map(Number);
 const valid=mode==='digital'||(mode==='physical'?dice.length===pool&&dice.every(n=>Number.isInteger(n)&&n>=1&&n<=6):successes!==''&&Number.isInteger(Number(successes))&&Number(successes)>=0&&Number(successes)<=pool);
 return <div className="space-y-1"><label>Modalità prova ({pool} dadi)<select className="bg-slate-950 border border-slate-700 rounded p-1" value={mode} onChange={e=>setMode(e.target.value as EntityRoll['mode'])}><option value="digital">Digitale</option><option value="physical">Facce dadi fisici</option><option value="successes">Soli successi</option></select></label>
 {mode==='physical'&&<input className="bg-slate-950 border border-slate-700 rounded p-1" aria-label="Facce dadi fisici" value={faces} onChange={e=>setFaces(e.target.value)} placeholder="4 2 6 ..."/>}
 {mode==='successes'&&<input className="bg-slate-950 border border-slate-700 rounded p-1" aria-label="Successi dichiarati" type="number" min={0} max={pool} value={successes} onChange={e=>setSuccesses(e.target.value)}/>}
 <label className="flex gap-2 text-xs"><input type="checkbox" checked={pushFate} disabled={disabled||pool<1} onChange={event=>setPushFate(event.target.checked)}/>Pushing Fate · 1 WP · +1 successo protetto</label>
 <button className={silphAction} disabled={disabled||!valid} onClick={()=>onSubmit({...((mode==='digital'?{mode}:mode==='physical'?{mode,dice}:{mode,successes:Number(successes)}) as EntityRoll),...(pushFate?{pushFate:true}:{})})}>{label}</button></div>;
}
