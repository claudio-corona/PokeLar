// Ported from Terminale-Silph 859f63e; campaign-scoped adapter.
import React, { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { SanitizedPuzzleConfig } from './types';
import { soundEngine } from './sound';

interface Props {
  puzzle: SanitizedPuzzleConfig;
  onSubmit: (submission: Record<string, unknown>) => Promise<{ solved: boolean; message: string }>;
}

export const DataReconstructionGame: React.FC<Props> = ({ puzzle, onSubmit }) => {
  const gridSize = puzzle.params.gridSize || 3;
  const imageUrl = puzzle.params.reconstructionImageUrl;
  const fragments = puzzle.params.reconstructionFragments;
  const initialOrder =
    puzzle.params.reconstructionShuffledOrder ||
    Array.from({ length: gridSize * gridSize }, (_, i) => i).reverse();

  const [order, setOrder] = useState<number[]>(initialOrder);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleTileClick = (idx: number) => {
    soundEngine.play('click');
    if (selectedIdx === null) {
      setSelectedIdx(idx);
      return;
    }
    if (selectedIdx === idx) {
      setSelectedIdx(null);
      return;
    }
    const next = [...order];
    [next[selectedIdx], next[idx]] = [next[idx], next[selectedIdx]];
    setOrder(next);
    setSelectedIdx(null);
  };

  const handleVerify = async () => {
    setSubmitting(true);
    const res = await onSubmit({ order });
    setFeedback(res.message);
    setSubmitting(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>Seleziona due frammenti per scambiarne la posizione e ricostruire il file.</span>
        <button
          type="button"
          onClick={() => {
            setOrder(initialOrder);
            setSelectedIdx(null);
            setFeedback(null);
          }}
          className="px-2.5 py-1 border border-slate-700 bg-slate-900 rounded text-slate-300 flex items-center gap-1"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Ripristina
        </button>
      </div>

      {fragments && fragments.length > 0 ? (
        <div className="space-y-2 max-w-lg mx-auto">
          {order.map((origIdx, posIdx) => (
            <button
              key={posIdx}
              type="button"
              onClick={() => handleTileClick(posIdx)}
              className={`w-full text-left px-3 py-2.5 rounded border font-mono text-xs transition-colors ${
                selectedIdx === posIdx
                  ? 'border-cyan-400 bg-cyan-950/60 text-white'
                  : 'border-slate-800 bg-slate-900 text-slate-200 hover:border-slate-600'
              }`}
            >
              <span className="text-slate-500 mr-2">#{posIdx + 1}</span>
              {fragments[origIdx]}
            </button>
          ))}
        </div>
      ) : (
        <div
          className="grid gap-1 mx-auto max-w-md bg-slate-950 p-2 border border-slate-800 rounded-lg"
          style={{ gridTemplateColumns: `repeat(${gridSize}, minmax(0, 1fr))` }}
        >
          {order.map((origIdx, posIdx) => {
            const origRow = Math.floor(origIdx / gridSize);
            const origCol = origIdx % gridSize;
            const bgPosX = gridSize > 1 ? (origCol / (gridSize - 1)) * 100 : 0;
            const bgPosY = gridSize > 1 ? (origRow / (gridSize - 1)) * 100 : 0;

            return (
              <button
                key={posIdx}
                type="button"
                onClick={() => handleTileClick(posIdx)}
                className={`aspect-[4/3] relative rounded overflow-hidden border-2 transition-transform ${
                  selectedIdx === posIdx
                    ? 'border-cyan-400 scale-95 z-10'
                    : 'border-slate-800 hover:border-slate-600'
                }`}
                style={{
                  backgroundImage: imageUrl ? `url("${imageUrl}")` : undefined,
                  backgroundSize: `${gridSize * 100}% ${gridSize * 100}%`,
                  backgroundPosition: `${bgPosX}% ${bgPosY}%`,
                }}
              >
                <span className="absolute bottom-1 right-1 text-[10px] font-mono bg-slate-950/80 text-slate-300 px-1 rounded">
                  {origIdx + 1}
                </span>
              </button>
            );
          })}
        </div>
      )}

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
          {submitting ? 'Ricostruzione...' : 'Conferma ricostruzione'}
        </button>
      </div>
    </div>
  );
};
