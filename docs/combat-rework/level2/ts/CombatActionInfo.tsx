import { actionDescription, chargeLabels, type ActionQuote } from './actionPreview';
import { toggleSelection, type SelectionRule, type TargetOption } from './targetSelection';

/** Presentational component; integrate with the live BattleActions form, no new submit endpoint. */
export function CombatActionInfo({ kind, quote, labelFor, formula }: {kind:string; quote?:ActionQuote; labelFor:(key:string)=>string; formula?:string}) {
  const info=actionDescription(kind);
  if (!info) return <p className="text-xs text-amber-200" role="status">Descrizione non disponibile per questa azione: consulta il Master.</p>;
  return <section className="space-y-2 rounded-xl border border-cyan-500/35 bg-slate-950/40 p-3" aria-label={`Regole: ${info.label}`}>
    <h4 className="font-bold text-cyan-200">{info.label}</h4>
    <p className="text-sm">{info.description}</p>
    <dl className="grid grid-cols-2 gap-2 text-xs">
      <div><dt className="text-slate-400">Costo</dt><dd>{quote?chargeLabels(quote,labelFor).join(' · '):'Da calcolare in base alla situazione'}</dd></div>
      {(formula||info.formula)&&<div><dt className="text-slate-400">Prova</dt><dd>{formula||info.formula}</dd></div>}
      {info.opposition&&<div><dt className="text-slate-400">Opposizione</dt><dd>{info.opposition}</dd></div>}
      {info.limit&&<div><dt className="text-slate-400">Limite</dt><dd>{info.limit}</dd></div>}
      {quote?.freeRemaining!==undefined&&<div><dt className="text-slate-400">Operazioni gratuite residue</dt><dd>{quote.freeRemaining}</dd></div>}
    </dl>
    {info.restrictions.length>0&&<ul className="list-disc pl-4 text-xs text-slate-300">{info.restrictions.map(r=><li key={r}>{r}</li>)}</ul>}
    {quote&&!quote.available&&<p role="status" className="text-sm text-rose-200">{quote.reasonLabel||'Azione non disponibile.'}</p>}
    {info.sourcePages.length>0&&<p className="text-xs text-slate-400">Pokérole 3.0 · pp. {info.sourcePages.join(', ')}</p>}
  </section>;
}
export type VisibleTarget = TargetOption & { label: string; teamLabel?:string; photo?:string };
export function CombatTargetPicker({ rule, options, selected, onChange, busy=false }: { rule:SelectionRule; options:VisibleTarget[]; selected:string[]; onChange:(keys:string[])=>void; busy?:boolean }) {
  if (rule.mode==='unresolved') return <p role="status">Definisci prima l’azione.</p>;
  if (rule.mode!=='manual') return null; // use existing context/automatic selectors
  return <fieldset className="space-y-2" disabled={busy}>
    <legend className="font-mono text-xs text-cyan-200">{rule.max===1?'Bersaglio':'Bersagli'} · {selected.length}/{rule.max}</legend>
    {options.map(o=><div key={o.key} className="rounded-lg border border-slate-700 p-2">
      <button type="button" className="flex w-full items-center gap-2 text-left disabled:opacity-50" aria-pressed={selected.includes(o.key)} disabled={!o.eligible}
        onClick={()=>onChange(toggleSelection(selected,o.key,rule,options))}>
        {o.photo&&<img src={o.photo} alt="" className="size-8 object-contain"/>}<span>{o.label}{o.teamLabel&&<small className="block text-slate-400">{o.teamLabel}</small>}</span>
      </button>
      {!o.eligible&&<p className="text-xs text-slate-400">{o.reasonLabel||'Non selezionabile'}</p>}
    </div>)}
  </fieldset>;
}
