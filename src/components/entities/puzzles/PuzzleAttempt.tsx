import {useEffect,useRef,useState} from 'react';
import type {BoundCampaignClient} from '../../../services/campaignSession';
import type {SanitizedPuzzleConfig,VirtualItem} from './types';
import {PuzzleHost} from './PuzzleHost';
export type Challenge={operationId:number;step:number;total:number;version:number;generation:number;round:number;errors:number;deadline:number|null;serverNow:number;message:string;hints:string[];items:VirtualItem[];puzzle:SanitizedPuzzleConfig};
type Response={challenge:Challenge|null;evaluation?:{solved:boolean;message:string;feedback?:Record<string,unknown>}};
export function PuzzleAttempt({client,initial,onClose}:{client:BoundCampaignClient;initial:Challenge;onClose:()=>void}){
 const [challenge,setChallenge]=useState<Challenge|null>(initial),[error,setError]=useState(''),[notice,setNotice]=useState(''),[remaining,setRemaining]=useState<number|null>(null);
 const [overrides,setOverrides]=useState<Record<string,{rotation?:0|90|180|270;switchClosed?:boolean;insertedItemId?:string}>>({});
 const current=useRef(initial),working=useRef(false),alive=useRef(true),retry=useRef<{fingerprint:string;key:string;version:number}|null>(null);
 const accept=(c:Challenge|null)=>{if(!alive.current)return;if(c&&(c.generation!==current.current.generation||c.step!==current.current.step))setOverrides({});if(c)current.current=c;setChallenge(c);};
 useEffect(()=>{alive.current=true;const poll=async()=>{if(working.current)return;working.current=true;try{const r=await client.scoped<Response>('/api/entities/operations','POST',{action:'puzzle_poll',id:initial.operationId});accept(r.challenge);if(!r.challenge)setNotice('Tentativo concluso · decisione Master');}catch(e){if(alive.current){setError(String(e));setChallenge(null);}}finally{working.current=false;}};void poll();const timer=window.setInterval(poll,2000);return()=>{alive.current=false;window.clearInterval(timer);};},[client,initial.operationId]);
 useEffect(()=>{if(!challenge||challenge.deadline===null){setRemaining(null);return;}const end=performance.now()+Math.max(0,challenge.deadline-challenge.serverNow)*1000;const tick=()=>setRemaining(Math.max(0,Math.ceil((end-performance.now())/1000)));tick();const t=window.setInterval(tick,250);return()=>window.clearInterval(t);},[challenge]);
 async function submit(submission:Record<string,unknown>){if(working.current||!challenge)return {solved:false,message:'Richiesta in corso.'};working.current=true;try{
 const stamp=JSON.stringify(submission);if(retry.current?.fingerprint!==stamp||retry.current.version!==current.current.version)retry.current={fingerprint:stamp,key:crypto.randomUUID(),version:current.current.version};
 const r=await client.scoped<Response>('/api/entities/operations','POST',{action:'puzzle_submit',id:initial.operationId,version:retry.current.version,requestKey:retry.current.key,submission});
 retry.current=null;accept(r.challenge);if(!r.challenge)setNotice('Tentativo concluso · decisione Master');return r.evaluation??{solved:false,message:'Tentativo chiuso.'};
 }catch(e){return {solved:false,message:String(e)};}finally{working.current=false;}}
 async function memory(){if(working.current)throw new Error('Richiesta in corso');working.current=true;try{return (await client.scoped<{sequence:string[]}>('/api/entities/operations','POST',{action:'puzzle_memory',id:initial.operationId})).sequence;}finally{working.current=false;}}
 return <div className="space-y-2 border border-slate-700 rounded p-2">{challenge&&<><p className="text-xs">Sequenza {challenge.step+1}/{challenge.total} · Errori {challenge.errors}{remaining!==null?' · '+remaining+'s':''}</p>{challenge.message&&<p>{challenge.message}</p>}{challenge.hints.map((h,i)=><p key={i} className="text-amber-300 text-xs">{h}</p>)}<PuzzleHost key={challenge.puzzle.id} puzzle={challenge.puzzle} round={challenge.round} onChallenge={memory} inventoryItems={challenge.items} circuitOverrides={overrides} onCircuitUpdate={(key,patch)=>setOverrides(old=>({...old,[key]:{...old[key],...patch}}))} onSubmit={submit} onClose={onClose}/></>}
 {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}{!challenge&&<button onClick={onClose}>Chiudi</button>}</div>;
}
