// Ported from Terminale-Silph 859f63e; campaign-scoped adapter.
import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Wrench } from 'lucide-react';
import { SanitizedPuzzleConfig, VirtualItem } from './types';
import { soundEngine } from './sound';

interface Props {
  puzzle: SanitizedPuzzleConfig;
  inventoryItems: VirtualItem[];
  onSubmit: (submission: Record<string, unknown>) => Promise<{ solved: boolean; message: string }>;
}

export const SystemRepairGame: React.FC<Props> = ({ puzzle, inventoryItems, onSubmit }) => {
  const diagnostics = puzzle.params.repairDiagnostics || [];
  const [installed, setInstalled] = useState<Record<string, string>>({});
  const [activeSlotId, setActiveSlotId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleAssignItem = (slotId: string, itemId: string) => {
    soundEngine.play('click');
    setInstalled((prev) => ({ ...prev, [slotId]: itemId }));
    setActiveSlotId(null);
    setFeedback(null);
  };

  const handleVerify = async () => {
    setSubmitting(true);
    const res = await onSubmit({ installed });
    setFeedback(res.message);
    setSubmitting(false);
  };

  return (
    <div className="space-y-4">
      <p className="text-xs text-slate-400">
        Esamina la diagnostica di sistema per individuare esclusivamente i moduli danneggiati e sostituirli con il componente compatibile.
      </p>

      <div className="space-y-2.5">
        {diagnostics.map((d) => {
          const placedId = installed[d.slotId];
          const placedItem = inventoryItems.find((i) => i.id === placedId);
          return (
            <div
              key={d.slotId}
              className={`p-3 rounded-lg border ${
                d.damaged ? 'border-amber-500/40 bg-amber-950/20' : 'border-emerald-800/50 bg-emerald-950/15'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {d.damaged ? (
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  )}
                  <span className="text-sm font-medium text-slate-100">{d.componentName}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveSlotId(activeSlotId === d.slotId ? null : d.slotId)}
                  className="px-3 py-1.5 text-xs bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded text-cyan-300 flex items-center gap-1.5"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  {placedItem ? placedItem.name : 'Sostituisci modulo'}
                </button>
              </div>
              <p className="text-xs font-mono text-slate-300 mt-1.5">{d.diagnosticLog}</p>

              {activeSlotId === d.slotId && (
                <div className="mt-3 pt-3 border-t border-slate-800 flex flex-wrap gap-2">
                  {inventoryItems.map((it) => (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => handleAssignItem(d.slotId, it.id)}
                      className="px-2.5 py-1.5 text-xs bg-slate-900 hover:bg-cyan-950 border border-slate-700 hover:border-cyan-500 rounded text-slate-200"
                    >
                      {it.name}
                    </button>
                  ))}
                  {placedId && (
                    <button
                      type="button"
                      onClick={() => {
                        setInstalled((prev) => {
                          const next = { ...prev };
                          delete next[d.slotId];
                          return next;
                        });
                        setActiveSlotId(null);
                      }}
                      className="px-2.5 py-1.5 text-xs bg-rose-950/60 border border-rose-800 rounded text-rose-200"
                    >
                      Rimuovi
                    </button>
                  )}
                </div>
              )}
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
          {submitting ? 'Diagnostica...' : 'Esegui test diagnostico'}
        </button>
      </div>
    </div>
  );
};
