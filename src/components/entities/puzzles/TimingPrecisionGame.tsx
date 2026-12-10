// Ported from Terminale-Silph 859f63e; campaign-scoped adapter.
import React, { useEffect, useRef, useState } from 'react';
import { Crosshair } from 'lucide-react';
import { SanitizedPuzzleConfig } from './types';
import { soundEngine } from './sound';

interface Props {
  puzzle: SanitizedPuzzleConfig;
  onSubmit: (submission: Record<string, unknown>) => Promise<{ solved: boolean; message: string }>;
}

export const TimingPrecisionGame: React.FC<Props> = ({ puzzle, onSubmit }) => {
  const speed = puzzle.params.timingSpeed || 1.6;
  const zoneWidth = puzzle.params.timingZoneWidth || 18;
  const requiredHits = puzzle.params.timingRequiredHits || 3;

  const [pos, setPos] = useState(0);
  const [zoneStart, setZoneStart] = useState(40);
  const [hits, setHits] = useState(0);
  const [accessibleStepMode, setAccessibleStepMode] = useState(puzzle.accessibleMode);
  const [feedback, setFeedback] = useState<string | null>(null);
  const dirRef = useRef(1);

  useEffect(() => {
    if (accessibleStepMode) return;
    let frame: number;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      setPos((prev) => {
        let next = prev + dirRef.current * speed * 52 * dt;
        if (next >= 100) {
          next = 100;
          dirRef.current = -1;
        } else if (next <= 0) {
          next = 0;
          dirRef.current = 1;
        }
        return next;
      });
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [speed, accessibleStepMode]);

  const handleLockPulse = async () => {
    const inside = pos >= zoneStart && pos <= zoneStart + zoneWidth;
    if (inside) {
      soundEngine.play('access_granted');
      const nextHits = hits + 1;
      setHits(nextHits);
      setZoneStart(Math.floor(15 + Math.random() * (75 - zoneWidth)));
      if (nextHits >= requiredHits) {
        const res = await onSubmit({ hits: nextHits });
        setFeedback(res.message);
      } else {
        setFeedback(`Impulso agganciato (${nextHits}/${requiredHits}).`);
      }
    } else {
      soundEngine.play('access_denied');
      setFeedback('Fuori finestra! Attendere l’allineamento nella banda verde.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-mono text-slate-300">
          Impulsi confermati: <strong className="text-cyan-400">{hits}/{requiredHits}</strong>
        </span>
        <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={accessibleStepMode}
            onChange={(e) => setAccessibleStepMode(e.target.checked)}
            className="accent-cyan-500"
          />
          Modalità passo-passo (accessibile senza riflessi)
        </label>
      </div>

      <div className="p-4 bg-slate-950 border border-slate-800 rounded-lg space-y-4">
        <div className="relative h-12 bg-slate-900 border border-slate-700 rounded overflow-hidden">
          <div
            className="absolute top-0 bottom-0 bg-emerald-500/30 border-x-2 border-emerald-400"
            style={{ left: `${zoneStart}%`, width: `${zoneWidth}%` }}
          />
          <div
            className="absolute top-0 bottom-0 w-2 bg-cyan-400 shadow-[0_0_12px_rgba(6,182,212,0.8)]"
            style={{ left: `calc(${pos}% - 4px)` }}
          />
        </div>

        {accessibleStepMode && (
          <div className="space-y-1">
            <div className="text-xs text-slate-400">Regolazione manuale cursore (Accessibile)</div>
            <input
              type="range"
              min={0}
              max={100}
              value={pos}
              onChange={(e) => setPos(Number(e.target.value))}
              className="w-full accent-cyan-500"
            />
          </div>
        )}

        <div className="flex justify-center">
          <button
            type="button"
            onClick={handleLockPulse}
            className="px-6 py-3 bg-cyan-600 hover:bg-cyan-500 text-white font-medium rounded-lg flex items-center gap-2 text-sm active:scale-95 transition-transform"
          >
            <Crosshair className="w-4 h-4" />
            Attiva impulso ora
          </button>
        </div>
      </div>

      {feedback && (
        <div className="text-xs font-mono px-3 py-2 rounded border border-slate-700 bg-slate-900 text-slate-200">
          {feedback}
        </div>
      )}
    </div>
  );
};
