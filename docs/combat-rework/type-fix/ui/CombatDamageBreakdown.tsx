import { damagePoolLines, effectivenessLines, type DamageDetails } from './combatLogView';

// Pass only the already-redacted details of one resolved target.
export function CombatDamageBreakdown({details}:{details:DamageDetails}) {
  const pool=damagePoolLines(details), effect=effectivenessLines(details);
  if(!pool.length&&!effect.length)return null;
  return <details className="mt-1 rounded border border-slate-800 p-2 text-xs">
    <summary className="cursor-pointer text-cyan-200">Dettaglio calcolo del danno{effect[0]?` · ${effect[0].value}`:''}</summary>
    {([['Riserva e difese',pool],['Efficacia',effect]] as const).map(([title,lines])=>lines.length>0&&<div key={title} className="mt-2">
      <h5 className="font-semibold text-slate-300">{title}</h5>
      <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-1">{lines.map((l,i)=><div key={i} className="contents"><dt className="break-words text-slate-400">{l.label}</dt><dd className="max-w-[14rem] break-words text-right">{l.value}</dd></div>)}</dl>
    </div>)}
  </details>;
}
