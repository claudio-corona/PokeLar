import { actionDescription, chargeLabels, type ActionQuote } from './actionPreview';

/** Presentational component; integrate with the live BattleActions form, no new submit endpoint. */
export function CombatActionInfo({ kind, quote, labelFor, formula, reason }: {kind:string; quote?:ActionQuote; labelFor:(key:string)=>string; formula?:string;reason?:string}) {
  const info=actionDescription(kind==='modules'?'module':kind);
  if (!info) return <p className="text-xs text-amber-200" role="status">Descrizione non disponibile per questa azione: consulta il Master.</p>;
  return <section className="space-y-2 rounded-xl border border-cyan-500/35 bg-slate-950/40 p-3" aria-label={`Regole: ${info.label}`}>
    <h4 className="font-bold text-cyan-200">{info.label}</h4>
    <p className="text-sm">{info.description}</p>
    <dl className="grid grid-cols-2 gap-2 text-xs">
      <div><dt className="text-slate-400">Costo</dt><dd>{quote?chargeLabels(quote,labelFor).join(' · '):['pass','noDefense','release_grapple'].includes(kind)?'Gratuita':'Dipende dal profilo e dalla situazione'}</dd></div>
      {(formula||info.formula)&&<div><dt className="text-slate-400">Prova</dt><dd>{formula||info.formula}</dd></div>}
      {info.opposition&&<div><dt className="text-slate-400">Opposizione</dt><dd>{info.opposition}</dd></div>}
      {info.limit&&<div><dt className="text-slate-400">Limite</dt><dd>{info.limit}</dd></div>}
      {quote?.freeRemaining!==undefined&&<div><dt className="text-slate-400">Operazioni gratuite residue</dt><dd>{quote.freeRemaining}</dd></div>}
    </dl>
    {info.restrictions.filter(r=>! /^(Non inventare|Conservare|Formula rilevata|Verificare flusso)/.test(r)).length>0&&<ul className="list-disc pl-4 text-xs text-slate-300">{info.restrictions.filter(r=>! /^(Non inventare|Conservare|Formula rilevata|Verificare flusso)/.test(r)).map(r=><li key={r}>{r}</li>)}</ul>}
    {quote&&<p className="text-xs text-slate-400">Anteprima del server: costo e disponibilità sono ricontrollati all’invio.</p>}
    {reason&&<p role="status" className="text-xs text-amber-200">{reason}</p>}
    {quote&&!quote.available&&<p role="status" className="text-sm text-rose-200">{quote.reasonLabel||'Azione non disponibile.'}</p>}
    {info.sourcePages.length>0&&<p className="text-xs text-slate-400">Pokérole 3.0 · pp. {info.sourcePages.join(', ')}</p>}
  </section>;
}
