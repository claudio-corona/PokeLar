import {lazy,Suspense,useState} from 'react';
import {createPortal} from 'react-dom';
import type {BoundCampaignClient} from '../services/campaignSession';
const Studio=lazy(()=>import('./Studio'));
export type StudioProps={client:BoundCampaignClient;location:number;master?:boolean};
export function StudioButton(props:StudioProps){
  const [open,setOpen]=useState(false);
  return <><button type="button" className="rounded border border-cyan-800 bg-cyan-950 px-3 py-1 text-xs text-cyan-200" onClick={()=>setOpen(true)}>{props.master?'Map Studio':'Mappa 2D / 3D'}</button>
    {open&&createPortal(<div className="fixed inset-0 z-[9999] flex flex-col bg-slate-950 text-white" role="dialog" aria-modal aria-label="Map Studio">
      <Suspense fallback="Caricamento Map Studio…"><Studio {...props} onClose={()=>setOpen(false)}/></Suspense>
    </div>,document.body)}</>;
}
