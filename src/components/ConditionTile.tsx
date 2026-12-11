import type { ReactNode } from 'react';

export function ConditionTile({ label, children }: { label: string; children: ReactNode }) {
  return <div className="p-2 bg-slate-950 rounded border border-slate-800">
    <div className="text-slate-400">{label}</div>
    {children}
  </div>;
}
