// Ported from Terminale-Silph 859f63e; campaign-scoped adapter.
import React, { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { SanitizedPuzzleConfig } from './types';
import { soundEngine } from './sound';

interface Props {
  puzzle: SanitizedPuzzleConfig;
  onSubmit: (submission: Record<string, unknown>) => Promise<{ solved: boolean; message: string }>;
}

const BASE_COLORS: Record<string, string> = {
  'α-Ciano': 'border-cyan-500 bg-cyan-950/60 text-cyan-200',
  'β-Ambra': 'border-amber-500 bg-amber-950/60 text-amber-200',
  'γ-Smeraldo': 'border-emerald-500 bg-emerald-950/60 text-emerald-200',
  'δ-Argento': 'border-slate-400 bg-slate-800/80 text-slate-100',
};

export const GeneticRecompositionGame: React.FC<Props> = ({ puzzle, onSubmit }) => {
  const targetLen = puzzle.params.geneticLength || 6;
  const fragments = puzzle.params.geneticAvailableFragments || [
    ['α-Ciano', 'δ-Argento'],
    ['β-Ambra', 'γ-Smeraldo'],
  ];
  const promptPattern = puzzle.params.geneticPromptPattern || [];

  const [sequence, setSequence] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const addFragment = (frag: string[]) => {
    soundEngine.play('click');
    setSequence((prev) => [...prev, ...frag].slice(0, targetLen));
    setFeedback(null);
  };

  const handleVerify = async () => {
    setSubmitting(true);
    const res = await onSubmit({ sequence });
    setFeedback(res.message);
    setSubmitting(false);
  };

  return (
    <div className="space-y-4">
      <div className="p-3 bg-slate-950 border border-slate-800 rounded-lg space-y-2">
        <div className="text-xs font-mono text-slate-400">
          Profilo di riferimento ({targetLen} marcatori · ??? = segmento da ricomporre)
        </div>
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: targetLen }).map((_, idx) => {
            const hint = promptPattern[idx] || '???';
            return (
              <div
                key={idx}
                className={`px-2.5 py-1.5 rounded border text-xs font-mono ${
                  hint === '???'
                    ? 'border-dashed border-slate-700 text-slate-500 bg-slate-900/40'
                    : BASE_COLORS[hint] || 'border-slate-700 text-slate-200'
                }`}
              >
                #{idx + 1}: {hint}
              </div>
            );
          })}
        </div>
      </div>

      {/* Double-helix visual assembly */}
      <div className="p-4 bg-slate-950 border border-slate-800 rounded-lg space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-mono text-cyan-300">Catena assemblata ({sequence.length}/{targetLen})</span>
          <button
            type="button"
            onClick={() => {
              setSequence([]);
              setFeedback(null);
            }}
            className="text-slate-400 hover:text-slate-200 flex items-center gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Svuota catena
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2 pt-1">
          {Array.from({ length: targetLen }).map((_, idx) => {
            const base = sequence[idx];
            return (
              <div
                key={idx}
                className={`h-16 rounded border flex flex-col items-center justify-center text-xs font-mono ${
                  base ? BASE_COLORS[base] || 'border-cyan-500 bg-cyan-950/40 text-white' : 'border-slate-800 bg-slate-900/50 text-slate-600'
                }`}
              >
                <span className="text-[10px] opacity-70">Locus {idx + 1}</span>
                <span className="font-semibold mt-0.5">{base || '—'}</span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="space-y-2">
        <div className="text-xs text-slate-400">Frammenti genetici disponibili (tocca per innestare in sequenza):</div>
        <div className="flex flex-wrap gap-2">
          {fragments.map((frag, idx) => (
            <button
              key={idx}
              type="button"
              disabled={sequence.length >= targetLen}
              onClick={() => addFragment(frag)}
              className="px-3 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-40 border border-slate-700 rounded text-xs font-mono text-slate-100 flex items-center gap-1.5"
            >
              {frag.map((b, bi) => (
                <span key={bi} className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700">
                  {b}
                </span>
              ))}
            </button>
          ))}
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
          onClick={handleVerify}
          disabled={submitting || sequence.length !== targetLen}
          className="px-5 py-2 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-sm font-medium rounded"
        >
          {submitting ? 'Sequenziamento...' : 'Verifica sequenza genetica'}
        </button>
      </div>
    </div>
  );
};
