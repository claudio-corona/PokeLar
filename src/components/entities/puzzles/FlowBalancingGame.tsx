// Ported from Terminale-Silph 859f63e; campaign-scoped adapter.
import React, { useState } from 'react';
import { SanitizedPuzzleConfig } from './types';
import { soundEngine } from './sound';

interface Props {
  puzzle: SanitizedPuzzleConfig;
  onSubmit: (submission: Record<string, unknown>) => Promise<{ solved: boolean; message: string }>;
}

export const FlowBalancingGame: React.FC<Props> = ({ puzzle, onSubmit }) => {
  const totalBudget = puzzle.params.flowTotalPower || 120;
  const circuits = puzzle.params.flowCircuits || [];
  const [allocations, setAllocations] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    circuits.forEach((c) => {
      init[c.id] = 20;
    });
    return init;
  });
  const [feedback, setFeedback] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const totalUsed = circuits.reduce((acc, c) => acc + (allocations[c.id] || 0), 0);
  const remaining = totalBudget - totalUsed;

  const updateCircuit = (id: string, val: number) => {
    soundEngine.play('click');
    setAllocations((prev) => ({ ...prev, [id]: Math.max(0, Math.min(totalBudget, val)) }));
  };

  const handleVerify = async () => {
    setSubmitting(true);
    const res = await onSubmit({ allocations });
    setFeedback(res.message);
    setSubmitting(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 p-3 bg-slate-950 border border-slate-800 rounded-lg text-xs font-mono">
        <span className="text-slate-300">Potenza massima disponibile: {totalBudget} kW</span>
        <span className={remaining < 0 ? 'text-rose-400 font-bold' : 'text-cyan-400 font-bold'}>
          Residuo: {remaining} kW (Utilizzati: {totalUsed} kW)
        </span>
      </div>

      <div className="space-y-3">
        {circuits.map((c) => {
          const val = allocations[c.id] || 0;
          const under = val < c.minPower;
          const over = val > c.maxPower;
          const ok = !under && !over;

          return (
            <div key={c.id} className="p-3 bg-slate-900/70 border border-slate-800 rounded-lg space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                <span className="text-slate-100 font-medium">{c.name}</span>
                <div className="flex items-center gap-3">
                  <span className="text-slate-400">
                    Range: {c.minPower}–{c.maxPower} kW
                  </span>
                  <span className={ok ? 'text-emerald-400 font-bold' : over ? 'text-rose-400 font-bold' : 'text-amber-400 font-bold'}>
                    {val} kW {under ? '(Basso)' : over ? '(Sovraccarico)' : '(OK)'}
                  </span>
                </div>
              </div>
              <input
                type="range"
                min={0}
                max={totalBudget}
                step={5}
                value={val}
                onChange={(e) => updateCircuit(c.id, Number(e.target.value))}
                className="w-full accent-cyan-500"
              />
            </div>
          );
        })}
      </div>

      {feedback && (
        <div className="text-xs font-mono px-3 py-2 rounded border border-amber-500/40 bg-amber-950/40 text-amber-200">
          {feedback}
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="button"
          onClick={handleVerify}
          disabled={submitting}
          className="px-5 py-2 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-sm font-medium rounded"
        >
          {submitting ? 'Verifica...' : 'Applica distribuzione'}
        </button>
      </div>
    </div>
  );
};
