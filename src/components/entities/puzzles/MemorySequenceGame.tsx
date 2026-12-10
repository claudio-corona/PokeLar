// Ported from Terminale-Silph 859f63e; campaign-scoped adapter.
import React, { useEffect, useState } from 'react';
import { Play, RotateCcw } from 'lucide-react';
import { SanitizedPuzzleConfig } from './types';
import { soundEngine } from './sound';

interface Props {
  onChallenge: () => Promise<string[]>;
  round: number;
  puzzle: SanitizedPuzzleConfig;
  onSubmit: (submission: Record<string, unknown>) => Promise<{ solved: boolean; message: string }>;
}

const PAD_META: Record<string, { label: string; symbol: string; colorClass: string; activeClass: string }> = {
  CYAN: {
    label: 'Ciano (1)',
    symbol: '△',
    colorClass: 'border-cyan-500/50 bg-cyan-950/40 text-cyan-300',
    activeClass: 'bg-cyan-400 text-slate-950 border-white scale-95',
  },
  AMBER: {
    label: 'Ambra (2)',
    symbol: '◇',
    colorClass: 'border-amber-500/50 bg-amber-950/40 text-amber-300',
    activeClass: 'bg-amber-400 text-slate-950 border-white scale-95',
  },
  EMERALD: {
    label: 'Smeraldo (3)',
    symbol: '⬡',
    colorClass: 'border-emerald-500/50 bg-emerald-950/40 text-emerald-300',
    activeClass: 'bg-emerald-400 text-slate-950 border-white scale-95',
  },
  CRIMSON: {
    label: 'Cremisi (4)',
    symbol: '⊕',
    colorClass: 'border-rose-500/50 bg-rose-950/40 text-rose-300',
    activeClass: 'bg-rose-400 text-slate-950 border-white scale-95',
  },
};

export const MemorySequenceGame: React.FC<Props> = ({ onChallenge, round, puzzle, onSubmit }) => {
  const length = puzzle.params.sequenceLength || 5;
  const speedMs = puzzle.params.sequenceSpeedMs || 650;
  const rounds = puzzle.params.sequenceRounds || 2;
  const tokens = ['CYAN', 'AMBER', 'EMERALD', 'CRIMSON'];

  const [phase, setPhase] = useState<'idle' | 'showing' | 'input'>('idle');
  const currentRound=round;
  const [activeFlash, setActiveFlash] = useState<string | null>(null);
  const [userSeq, setUserSeq] = useState<string[]>([]);
  const [serverSeq, setServerSeq] = useState<string[]>([]);
  const [accessibleSlow, setAccessibleSlow] = useState(puzzle.accessibleMode);
  const [feedback, setFeedback] = useState<string | null>(null);

  const roundLen = Math.min(length, Math.max(3, Math.ceil((length * currentRound) / rounds)));

  const startPlayback = async () => {
    setUserSeq([]);
    setFeedback(null);
    try {const seq=await onChallenge();if(!seq.length)throw new Error('Sequenza non disponibile');setServerSeq(seq);}catch(e){setFeedback(String(e));return;}
    setPhase('showing');
  };

  useEffect(() => {
    if (phase !== 'showing' || serverSeq.length === 0) return;
    let cancelled = false;
    const stepDelay = accessibleSlow ? Math.max(900, speedMs * 1.5) : speedMs;

    const run = async () => {
      for (let i = 0; i < roundLen; i++) {
        if (cancelled) return;
        const tok = serverSeq[i % serverSeq.length];
        setActiveFlash(tok);
        soundEngine.play('hint');
        await new Promise((r) => setTimeout(r, stepDelay * 0.65));
        if (cancelled) return;
        setActiveFlash(null);
        await new Promise((r) => setTimeout(r, stepDelay * 0.35));
      }
      if (!cancelled) {
        setPhase('input');
      }
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [phase, currentRound, accessibleSlow, serverSeq]);

  const handlePadClick = async (tok: string) => {
    if (phase !== 'input') return;
    soundEngine.play('click');
    setActiveFlash(tok);
    setTimeout(() => setActiveFlash(null), 180);

    const next = [...userSeq, tok];
    setUserSeq(next);

    if (next.length === roundLen) {
      setPhase('idle');
      const res=await onSubmit({sequence:next});setFeedback(res.message);setUserSeq([]);setServerSeq([]);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs font-mono text-slate-300">
          Ciclo {currentRound}/{rounds} · Lunghezza target: {roundLen} segnali
        </div>
        <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={accessibleSlow}
            onChange={(e) => setAccessibleSlow(e.target.checked)}
            className="accent-cyan-500"
          />
          Modalità accessibile (ritmo rallentato + simboli)
        </label>
      </div>

      <div className="grid grid-cols-2 gap-3 max-w-md mx-auto">
        {tokens.map((tok) => {
          const meta = PAD_META[tok];
          const isLit = activeFlash === tok;
          return (
            <button
              key={tok}
              type="button"
              disabled={phase !== 'input'}
              onClick={() => handlePadClick(tok)}
              className={`min-h-[88px] rounded-lg border-2 flex flex-col items-center justify-center gap-1 transition-all ${
                isLit ? meta.activeClass : meta.colorClass
              } ${phase !== 'input' ? 'opacity-85 cursor-default' : 'cursor-pointer hover:brightness-110'}`}
            >
              <span className="text-2xl font-bold">{meta.symbol}</span>
              <span className="text-xs font-mono">{meta.label}</span>
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-center gap-2">
        {Array.from({ length: roundLen }).map((_, idx) => (
          <div
            key={idx}
            className={`w-6 h-2 rounded-sm ${
              idx < userSeq.length ? 'bg-cyan-400' : 'bg-slate-800'
            }`}
          />
        ))}
      </div>

      {feedback && (
        <div className="text-xs font-mono px-3 py-2 rounded border border-slate-700 bg-slate-900 text-slate-200">
          {feedback}
        </div>
      )}

      <div className="flex justify-center gap-3">
        <button
          type="button"
          onClick={startPlayback}
          className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white text-sm font-medium rounded flex items-center gap-2"
        >
          <Play className="w-4 h-4" />
          {phase === 'idle' ? 'Avvia sequenza' : 'Riproduci di nuovo'}
        </button>
        <button
          type="button"
          onClick={() => {
            setUserSeq([]);
            // Server owns round; local reset clears only input.
            setPhase('idle');
            setFeedback(null);
          }}
          className="px-3 py-2 border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 text-sm rounded flex items-center gap-1.5"
        >
          <RotateCcw className="w-4 h-4" />
          Ripristina
        </button>
      </div>
    </div>
  );
};
