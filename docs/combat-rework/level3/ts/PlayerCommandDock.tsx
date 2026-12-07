import {useId,type ReactNode} from 'react';
export type DockMode='compact'|'normal'|'expanded';
/** Presentation only. Render inside the player's scroll layout; no global portal or duplicate submit. */
export function PlayerCommandDock({mode,onMode,actorLabel,turnLabel,categories,actions,details,notifications}:{mode:DockMode;onMode:(mode:DockMode)=>void;actorLabel:string;turnLabel:string;categories:ReactNode;actions:ReactNode;details:ReactNode;notifications?:ReactNode}){
  const heading=useId();
  return <section aria-labelledby={heading} className="sticky bottom-0 z-10 min-w-0 rounded-xl border border-cyan-800 bg-slate-950 text-slate-100 shadow-lg pb-[env(safe-area-inset-bottom)]">
    <header className="flex flex-wrap items-center justify-between gap-2 p-2">
      <div className="min-w-0"><h3 id={heading} className="break-words font-semibold">{actorLabel}</h3><p className="text-xs text-cyan-200">{turnLabel}</p></div>
      <nav aria-label="Dimensione pannello comandi" className="flex flex-wrap gap-1">
        {([['compact','Ridotto'],['normal','Normale'],['expanded','Espanso']] as const).map(([id,label])=><button key={id} type="button" aria-pressed={mode===id} onClick={()=>onMode(id)} className="min-h-9 rounded border border-slate-700 px-2 text-xs aria-pressed:border-cyan-400">{label}</button>)}
      </nav>
    </header>
    {notifications&&<div className="px-2" role="status">{notifications}</div>}
    <div className="max-h-[25dvh] overflow-auto px-2 pb-2" aria-label="Categorie azioni">{categories}</div>
    {/* Keep mounted so local form input survives collapsing; hidden also removes focus targets. */}
    <div hidden={mode==='compact'} className="max-h-[26dvh] overflow-auto border-t border-slate-800 p-2">{actions}</div>
    <div hidden={mode!=='expanded'} className="max-h-[30dvh] overflow-auto border-t border-slate-800 p-2">{details}</div>
  </section>;
}
