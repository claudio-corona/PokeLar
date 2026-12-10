// Ported from Terminale-Silph 859f63e; campaign-scoped adapter.
import React from 'react';
import { X } from 'lucide-react';
import { SanitizedPuzzleConfig, VirtualItem } from './types';
import { DIFFICULTY_LABELS, PUZZLE_TYPE_LABELS } from './labels';
import { RotatingCircuitsGame } from './RotatingCircuitsGame';
import { MemorySequenceGame } from './MemorySequenceGame';
import { CipherDecodeGame } from './CipherDecodeGame';
import { MastermindGame } from './MastermindGame';
import { DataReconstructionGame } from './DataReconstructionGame';
import { FrequencySyncGame } from './FrequencySyncGame';
import { EnergyStabilizationGame } from './EnergyStabilizationGame';
import { TimingPrecisionGame } from './TimingPrecisionGame';
import { SystemRepairGame } from './SystemRepairGame';
import { FlowBalancingGame } from './FlowBalancingGame';
import { GeneticRecompositionGame } from './GeneticRecompositionGame';

interface Props {
  onChallenge: () => Promise<string[]>;
  round: number;
  puzzle: SanitizedPuzzleConfig;
  inventoryItems: VirtualItem[];
  circuitOverrides: Record<string, { rotation?: 0 | 90 | 180 | 270; switchClosed?: boolean; insertedItemId?: string }>;
  onCircuitUpdate: (
    cellKey: string,
    patch: { rotation?: 0 | 90 | 180 | 270; switchClosed?: boolean; insertedItemId?: string }
  ) => void;
  onSubmit: (submission: Record<string, unknown>) => Promise<{ solved: boolean; message: string; feedback?: Record<string, unknown> }>;
  onClose?: () => void;
}

export const PuzzleHost: React.FC<Props> = ({
  onChallenge,round,
  puzzle,
  inventoryItems,
  circuitOverrides,
  onCircuitUpdate,
  onSubmit,
  onClose,
}) => {
  return (
    <div className="bg-slate-900/95 border border-slate-700 rounded-lg overflow-hidden">
      <div className="px-3 py-3 sm:px-5 sm:py-4 border-b border-slate-800 flex items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-cyan-400">
            <span>{PUZZLE_TYPE_LABELS[puzzle.type] || puzzle.type}</span>
            <span aria-hidden="true">·</span>
            <span>Difficoltà: {DIFFICULTY_LABELS[puzzle.difficulty] || puzzle.difficulty}</span>
          </div>
          <h3 className="text-lg font-semibold text-white mt-0.5">{puzzle.title}</h3>
          <p className="text-sm text-slate-300 mt-1">{puzzle.description}</p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 shrink-0"
            title="Chiudi modulo" aria-label="Chiudi modulo"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="min-w-0 overflow-x-auto p-2.5 sm:p-5">
        {(puzzle.type === 'rotating_circuits' || puzzle.type === 'energy_circuit') && (
          <RotatingCircuitsGame
            puzzle={puzzle}
            overrides={circuitOverrides}
            inventoryItems={inventoryItems}
            onCellUpdate={onCircuitUpdate}
            onSubmit={onSubmit}
          />
        )}
        {puzzle.type === 'memory_sequence' && (
          <MemorySequenceGame onChallenge={onChallenge} round={round} puzzle={puzzle} onSubmit={onSubmit} />
        )}
        {puzzle.type === 'cipher_decode' && <CipherDecodeGame puzzle={puzzle} onSubmit={onSubmit} />}
        {puzzle.type === 'mastermind' && <MastermindGame puzzle={puzzle} onSubmit={onSubmit} />}
        {puzzle.type === 'data_reconstruction' && <DataReconstructionGame puzzle={puzzle} onSubmit={onSubmit} />}
        {puzzle.type === 'frequency_sync' && <FrequencySyncGame puzzle={puzzle} onSubmit={onSubmit} />}
        {puzzle.type === 'energy_stabilization' && <EnergyStabilizationGame puzzle={puzzle} onSubmit={onSubmit} />}
        {puzzle.type === 'timing_precision' && <TimingPrecisionGame puzzle={puzzle} onSubmit={onSubmit} />}
        {puzzle.type === 'system_repair' && (
          <SystemRepairGame puzzle={puzzle} inventoryItems={inventoryItems} onSubmit={onSubmit} />
        )}
        {puzzle.type === 'flow_balancing' && <FlowBalancingGame puzzle={puzzle} onSubmit={onSubmit} />}
        {puzzle.type === 'genetic_recomposition' && <GeneticRecompositionGame puzzle={puzzle} onSubmit={onSubmit} />}
      </div>
    </div>
  );
};
