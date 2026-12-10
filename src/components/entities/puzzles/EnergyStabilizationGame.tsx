// Ported from Terminale-Silph 859f63e; campaign-scoped adapter.
import React, { useEffect, useState } from 'react';
import { SanitizedPuzzleConfig } from './types';
import { soundEngine } from './sound';

interface Props {
  puzzle: SanitizedPuzzleConfig;
  onSubmit: (submission: Record<string, unknown>) => Promise<{ solved: boolean; message: string }>;
}

export const EnergyStabilizationGame: React.FC<Props> = ({ puzzle, onSubmit }) => {
  const params = puzzle.params.stabilizationParams || [];
  const requiredHold = puzzle.params.stabilizationHoldSeconds ?? 5;

  const [values, setValues] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    params.forEach((p, idx) => {
      init[p.id] = idx % 2 === 0 ? p.safeMin - 12 : p.safeMax + 12;
    });
    return init;
  });

  const [heldSeconds, setHeldSeconds] = useState(0);
  const [accessibleSlow, setAccessibleSlow] = useState(puzzle.accessibleMode);
  const [submitted, setSubmitted] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const allSafe = params.every((p) => {
    const v = values[p.id] ?? 0;
    return v >= p.safeMin && v <= p.safeMax;
  });

  useEffect(() => {
    if (submitted) return;
    const interval = setInterval(() => {
      setValues((prev) => {
        const next: Record<string, number> = {};
        params.forEach((p, idx) => {
          const cur = prev[p.id] ?? (p.safeMin + p.safeMax) / 2;
          const speedFactor = accessibleSlow ? 0.35 : 1;
          const dir = idx % 2 === 0 ? 1 : -1;
          const drift = Math.sin(Date.now() / 1200 + idx) * p.driftRate * speedFactor + dir * 0.35 * speedFactor;
          next[p.id] = Math.max(p.min, Math.min(p.max, Number((cur + drift).toFixed(1))));
        });
        return next;
      });
    }, 200);
    return () => clearInterval(interval);
  }, [params, accessibleSlow, submitted]);

  useEffect(() => {
    if (submitted) return;
    const timer = setInterval(() => {
      setHeldSeconds((prev) => {
        if (!allSafe) return Math.max(0, Number((prev - 0.2).toFixed(1)));
        const next = Number((prev + 0.2).toFixed(1));
        if (next >= requiredHold && !submitted) {
          setSubmitted(true);
          onSubmit({ values, heldSeconds: next }).then((res) => {
            setFeedback(res.message);
            if (!res.solved) setSubmitted(false);
          });
        }
        return next;
      });
    }, 200);
    return () => clearInterval(timer);
  }, [allSafe, requiredHold, submitted, values, onSubmit]);

  const adjustParam = (id: string, delta: number, min: number, max: number) => {
    soundEngine.play('click');
    setValues((prev) => ({
      ...prev,
      [id]: Math.max(min, Math.min(max, Number(((prev[id] ?? 50) + delta).toFixed(1)))),
    }));
  };

  const progressPct = Math.min(100, Math.round((heldSeconds / requiredHold) * 100));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-slate-300">
          Mantieni tutti i parametri nella fascia verde per <strong className="font-mono">{requiredHold}s</strong> consecutivi.
        </span>
        <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={accessibleSlow}
            onChange={(e) => setAccessibleSlow(e.target.checked)}
            className="accent-cyan-500"
          />
          Deriva rallentata (accessibile)
        </label>
      </div>

      <div className="space-y-3">
        {params.map((p) => {
          const val = values[p.id] ?? 50;
          const inRange = val >= p.safeMin && val <= p.safeMax;
          const safeLeftPct = ((p.safeMin - p.min) / (p.max - p.min)) * 100;
          const safeWidthPct = ((p.safeMax - p.safeMin) / (p.max - p.min)) * 100;
          const curPct = ((val - p.min) / (p.max - p.min)) * 100;

          return (
            <div key={p.id} className="p-3 bg-slate-950 border border-slate-800 rounded-lg space-y-2">
              <div className="flex items-center justify-between text-xs font-mono">
                <span className="text-slate-200 font-medium">{p.name}</span>
                <div className="flex items-center gap-3">
                  <span className="text-slate-400">
                    Soglia: {p.safeMin}–{p.safeMax} {p.unit}
                  </span>
                  <span className={inRange ? 'text-emerald-400 font-bold' : 'text-rose-400 font-bold'}>
                    {val.toFixed(1)} {p.unit}
                  </span>
                </div>
              </div>

              <div className="relative h-5 bg-slate-900 rounded overflow-hidden border border-slate-800">
                <div
                  className="absolute top-0 bottom-0 bg-emerald-500/25 border-x border-emerald-500/50"
                  style={{ left: `${safeLeftPct}%`, width: `${safeWidthPct}%` }}
                />
                <div
                  className={`absolute top-0 bottom-0 w-2 rounded-sm ${
                    inRange ? 'bg-emerald-400' : 'bg-rose-500'
                  }`}
                  style={{ left: `calc(${curPct}% - 4px)` }}
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => adjustParam(p.id, -8, p.min, p.max)}
                  className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded text-xs font-mono text-slate-200"
                >
                  -8
                </button>
                <input
                  type="range"
                  min={p.min}
                  max={p.max}
                  step={0.5}
                  value={val}
                  onChange={(e) => setValues((prev) => ({ ...prev, [p.id]: Number(e.target.value) }))}
                  className="flex-1 accent-cyan-500"
                />
                <button
                  type="button"
                  onClick={() => adjustParam(p.id, +8, p.min, p.max)}
                  className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded text-xs font-mono text-slate-200"
                >
                  +8
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="space-y-1">
        <div className="flex justify-between text-xs font-mono text-slate-300">
          <span>Stabilità sostenuta</span>
          <span>
            {heldSeconds.toFixed(1)}s / {requiredHold}s ({progressPct}%)
          </span>
        </div>
        <div className="h-3 bg-slate-900 border border-slate-800 rounded overflow-hidden">
          <div
            className="h-full bg-emerald-500 transition-all duration-150"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {feedback && (
        <div className="text-xs font-mono px-3 py-2 rounded border border-emerald-500/40 bg-emerald-950/40 text-emerald-200">
          {feedback}
        </div>
      )}
    </div>
  );
};
