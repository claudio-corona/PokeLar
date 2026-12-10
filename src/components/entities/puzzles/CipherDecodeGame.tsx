// Ported from Terminale-Silph 859f63e; campaign-scoped adapter.
import React, { useState } from 'react';
import { SanitizedPuzzleConfig } from './types';
import { soundEngine } from './sound';

interface Props {
  puzzle: SanitizedPuzzleConfig;
  onSubmit: (submission: Record<string, unknown>) => Promise<{ solved: boolean; message: string }>;
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export const CipherDecodeGame: React.FC<Props> = ({ puzzle, onSubmit }) => {
  const encrypted = puzzle.params.cipherEncryptedText || '';
  const [shiftPreview, setShiftPreview] = useState<number>(0);
  const [decodedInput, setDecodedInput] = useState<string>('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const previewText = encrypted
    .split('')
    .map((ch) => {
      const idx = ALPHABET.indexOf(ch);
      if (idx === -1) return ch;
      return ALPHABET[(idx - shiftPreview + 26) % 26];
    })
    .join('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    soundEngine.play('click');
    const res = await onSubmit({ decodedText: decodedInput });
    setFeedback(res.message);
    setSubmitting(false);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="p-4 bg-slate-950 border border-slate-800 rounded-lg space-y-2">
        <div className="text-xs font-mono text-slate-400">Testo cifrato intercettato</div>
        <div className="text-xl md:text-2xl font-mono tracking-widest text-cyan-300 break-words">
          {encrypted}
        </div>
      </div>

      <div className="p-4 bg-slate-900/70 border border-slate-800 rounded-lg space-y-3">
        <div className="flex items-center justify-between text-xs text-slate-300">
          <span>Strumento di traslazione alfabetica (prova slittamento: -{shiftPreview})</span>
          <button
            type="button"
            onClick={() => setDecodedInput(previewText)}
            className="text-cyan-400 hover:underline font-mono"
          >
            Copia anteprima nella risposta
          </button>
        </div>
        <input
          type="range"
          min={0}
          max={25}
          value={shiftPreview}
          onChange={(e) => setShiftPreview(Number(e.target.value))}
          className="w-full accent-cyan-500"
        />
        <div className="font-mono text-base tracking-wider text-amber-300 bg-slate-950 px-3 py-2 rounded border border-slate-800">
          {previewText}
        </div>
      </div>

      <div className="space-y-1.5">
        <label className="block text-xs font-medium text-slate-300">Testo decodificato finale</label>
        <input
          type="text"
          value={decodedInput}
          onChange={(e) => setDecodedInput(e.target.value.toUpperCase())}
          placeholder="Inserisci la frase decifrata..."
          className="w-full px-3 py-2.5 bg-slate-950 border border-slate-700 rounded text-sm font-mono text-white focus:outline-none focus:border-cyan-400"
        />
      </div>

      {feedback && (
        <div className="text-xs font-mono px-3 py-2 rounded border border-amber-500/40 bg-amber-950/40 text-amber-200">
          {feedback}
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={submitting || !decodedInput.trim()}
          className="px-5 py-2 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-sm font-medium rounded"
        >
          {submitting ? 'Verifica...' : 'Decifra documento'}
        </button>
      </div>
    </form>
  );
};
