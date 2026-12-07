import {useId} from 'react';
import type {FieldDraft} from './fieldForm';
import {previewField,type RuntimeStatus} from './fieldPreview';
/** Master-only informational component. Never mutates field or grants permission. */
export function FieldEffectPreview({draft,scopeLabel,confirmedStatus}:{draft:FieldDraft;scopeLabel:string;confirmedStatus?:Readonly<Record<string,RuntimeStatus>>}){
  const heading=useId();
  const p=previewField(draft,scopeLabel,confirmedStatus);
  if(!p)return null;
  return <section aria-labelledby={heading} className="space-y-2 rounded-lg border border-cyan-800 bg-slate-950/70 p-3 text-sm text-slate-200">
    <header><h3 id={heading} className="font-semibold text-cyan-200">{p.label}</h3><p>{p.description}</p></header>
    <p className="text-xs" role="status">Automazione effettiva: {p.runtimeLabel}</p>
    <ul className="space-y-2">{p.effects.map((effect,i)=><li key={`${p.id}:${i}`}><p>{effect.text}</p><p className="text-xs text-slate-400">Audit baseline: {effect.statusLabel}</p></li>)}</ul>
    <div className="space-y-1 text-xs text-amber-200">{p.notes.map((note,i)=><p key={i}>{note}</p>)}</div>
    <p className="text-xs text-slate-300">{p.scope} · {p.duration}{p.secret?' · Segreto':''}{p.penalty!==null?` · Penalità configurata: ${p.penalty}`:''}</p>
    <p className="text-xs text-slate-400">{p.source}</p>
  </section>;
}
