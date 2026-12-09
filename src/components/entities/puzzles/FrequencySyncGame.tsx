// Ported from Terminale-Silph 859f63e; campaign-scoped adapter.
import React, { useMemo, useState } from 'react';
import { SanitizedPuzzleConfig } from './types';
import { soundEngine } from './sound';

interface Props {
  puzzle: SanitizedPuzzleConfig;
  onSubmit: (submission: Record<string, unknown>) => Promise<{ solved: boolean; message: string }>;
}

export const FrequencySyncGame: React.FC<Props> = ({ puzzle, onSubmit }) => {
  const targetWave = puzzle.params.targetWavePoints || [];
  const [frequency, setFrequency] = useState(35);
  const [amplitude, setAmplitude] = useState(45);
  const [phase, setPhase] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const playerPoints = useMemo(() => {
    const pts: number[] = [];
    for (let i = 0; i < 64; i++) {
      const x = (i / 63) * Math.PI * 4;
      const ampNorm = amplitude / 100;
      const freqScale = 0.5 + (frequency / 100) * 2.5;
      const phaseRad = (phase * Math.PI) / 180;
      pts.push(ampNorm * Math.sin(x * freqScale + phaseRad));
    }
    return pts;
  }, [frequency, amplitude, phase]);

  const toSvgPath = (points: number[]) => {
    if (points.length === 0) return '';
    return points
      .map((val, idx) => {
        const x = (idx / (points.length - 1)) * 580 + 10;
        const y = 100 - val * 75;
        return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const visualCoherence = useMemo(() => {
    if (targetWave.length === 0) return 0;
    let totalDiff = 0;
    for (let i = 0; i < targetWave.length; i++) {
      totalDiff += Math.abs(targetWave[i] - (playerPoints[i] || 0));
    }
    const avgDiff = totalDiff / targetWave.length;
    return Math.max(0, Math.min(100, Math.round((1 - avgDiff / 1.2) * 100)));
  }, [targetWave, playerPoints]);

  const handleSubmit = async () => {
    setSubmitting(true);
    soundEngine.play('click');
    const res = await onSubmit({ frequency, amplitude, phase });
    setFeedback(res.message);
    setSubmitting(false);
  };

  return (
    <div className="space-y-4">
      <div className="bg-slate-950 border border-slate-800 rounded-lg p-3">
        <div className="flex items-center justify-between text-xs font-mono mb-2">
          <span className="text-slate-400">Oscilloscopio armonico · Tratteggiata: Riferimento · Solida: Onda attiva</span>
          <span className={visualCoherence >= 90 ? 'text-emerald-400' : 'text-amber-400'}>
            Coerenza: {visualCoherence}%
          </span>
        </div>
        <svg viewBox="0 0 600 200" className="w-full h-44 bg-[#050810] rounded border border-slate-900">
          {/* Grid lines */}
          <line x1="0" y1="100" x2="600" y2="100" stroke="#1e293b" strokeWidth="1" />
          <line x1="300" y1="0" x2="300" y2="200" stroke="#1e293b" strokeWidth="1" />
          {/* Target reference wave */}
          <path
            d={toSvgPath(targetWave)}
            fill="none"
            stroke="#f59e0b"
            strokeWidth="2.5"
            strokeDasharray="6 4"
            opacity="0.85"
          />
          {/* Live player wave */}
          <path d={toSvgPath(playerPoints)} fill="none" stroke="#06b6d4" strokeWidth="3" />
        </svg>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-3 bg-slate-900/70 border border-slate-800 rounded space-y-2">
          <div className="flex justify-between text-xs font-mono">
            <span className="text-slate-300">Frequenza</span>
            <span className="text-cyan-400">{frequency} Hz</span>
          </div>
          <input
            type="range"
            min={10}
            max={100}
            value={frequency}
            onChange={(e) => setFrequency(Number(e.target.value))}
            className="w-full accent-cyan-500"
          />
        </div>

        <div className="p-3 bg-slate-900/70 border border-slate-800 rounded space-y-2">
          <div className="flex justify-between text-xs font-mono">
            <span className="text-slate-300">Ampiezza</span>
            <span className="text-cyan-400">{amplitude} dB</span>
          </div>
          <input
            type="range"
            min={15}
            max={100}
            value={amplitude}
            onChange={(e) => setAmplitude(Number(e.target.value))}
            className="w-full accent-cyan-500"
          />
        </div>

        <div className="p-3 bg-slate-900/70 border border-slate-800 rounded space-y-2">
          <div className="flex justify-between text-xs font-mono">
            <span className="text-slate-300">Sfasamento</span>
            <span className="text-cyan-400">{phase}°</span>
          </div>
          <input
            type="range"
            min={0}
            max={180}
            value={phase}
            onChange={(e) => setPhase(Number(e.target.value))}
            className="w-full accent-cyan-500"
          />
        </div>
      </div>

      {feedback && (
        <div className="text-xs font-mono px-3 py-2 rounded border border-amber-500/40 bg-amber-950/40 text-amber-200">
          {feedback}
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="button"
          onClick={handleSubmit}
          disabled={submitting}
          className="px-5 py-2 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-sm font-medium rounded"
        >
          {submitting ? 'Aggancio in corso...' : 'Aggancia frequenza'}
        </button>
      </div>
    </div>
  );
};
