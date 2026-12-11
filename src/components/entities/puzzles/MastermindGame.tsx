// Ported from Terminale-Silph 859f63e; campaign-scoped adapter.
import React, { useState } from 'react';
import { Delete, Send } from 'lucide-react';
import { SanitizedPuzzleConfig } from './types';
import { soundEngine } from './sound';

interface Props {
  puzzle: SanitizedPuzzleConfig;
  onSubmit: (submission: Record<string, unknown>) => Promise<{ solved: boolean; message: string; feedback?: Record<string, unknown> }>;
}

interface GuessRecord {
  guess: string[];
  exact: number;
  partial: number;
}

export const MastermindGame: React.FC<Props> = ({ puzzle, onSubmit }) => {
  const length = puzzle.params.mastermindLength || 4;
  const symbols = puzzle.params.mastermindSymbols || ['α', 'β', 'γ', 'δ', 'Ω'];
  const [currentGuess, setCurrentGuess] = useState<string[]>([]);
  const [history, setHistory] = useState<GuessRecord[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleAddSymbol = (sym: string) => {
    if (currentGuess.length >= length) return;
    soundEngine.play('click');
    setCurrentGuess((prev) => [...prev, sym]);
  };

  const handleSubmitGuess = async () => {
    if (currentGuess.length !== length) return;
    setSubmitting(true);
    const res = await onSubmit({ guess: currentGuess });
    setFeedback(res.message);
    if (res.feedback) {
      const exact = Number(res.feedback.exact || 0);
      const partial = Number(res.feedback.partial || 0);
      setHistory((prev) => [{ guess: [...currentGuess], exact, partial }, ...prev]);
    }
    setCurrentGuess([]);
    setSubmitting(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-center gap-2">
        {Array.from({ length }).map((_, idx) => (
          <div
            key={idx}
            className="w-12 h-12 rounded border-2 border-cyan-500/50 bg-slate-950 flex items-center justify-center text-xl font-mono text-cyan-300"
          >
            {currentGuess[idx] || '·'}
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        {symbols.map((sym) => (
          <button
            key={sym}
            type="button"
            onClick={() => handleAddSymbol(sym)}
            className="min-w-[48px] min-h-[48px] px-3 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded text-lg font-mono text-slate-100"
          >
            {sym}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setCurrentGuess((prev) => prev.slice(0, -1))}
          className="min-h-[48px] px-3 py-2 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded text-slate-300"
          title="Cancella ultimo"
        >
          <Delete className="w-4 h-4" />
        </button>
        <button
          type="button"
          disabled={currentGuess.length !== length || submitting}
          onClick={handleSubmitGuess}
          className="min-h-[48px] px-4 py-2 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-sm font-medium rounded flex items-center gap-1.5"
        >
          <Send className="w-4 h-4" />
          Verifica
        </button>
      </div>

      {feedback && (
        <div className="text-xs font-mono px-3 py-2 rounded border border-slate-700 bg-slate-900 text-cyan-200">
          {feedback}
        </div>
      )}

      {history.length > 0 && (
        <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
          {history.map((h, i) => (
            <div
              key={i}
              className="flex items-center justify-between px-3 py-2 bg-slate-950 border border-slate-800 rounded text-xs font-mono"
            >
              <div className="flex items-center gap-2 text-base text-slate-100">
                {h.guess.map((g, gi) => (
                  <span key={gi} className="w-6 text-center">
                    {g}
                  </span>
                ))}
              </div>
              <div className="flex items-center gap-3">
                <span className="text-emerald-400">Esatti: {h.exact}</span>
                <span className="text-amber-400">Presenti: {h.partial}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
