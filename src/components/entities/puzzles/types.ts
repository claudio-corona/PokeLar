// Safe player DTO adapted from Terminale-Silph 859f63e.
export type {EnergyType,VirtualItem,CircuitGridConfig} from '../circuitTypes';
import type {CircuitGridConfig} from '../circuitTypes';
export type DifficultyLevel =
  | 'molto_facile'
  | 'facile'
  | 'normale'
  | 'difficile'
  | 'estremo';

export type FailureConsequence = 'retry' | 'time_loss' | 'alarm' | 'lockout';

export type PuzzleType =
  | 'rotating_circuits'
  | 'memory_sequence'
  | 'cipher_decode'
  | 'mastermind'
  | 'data_reconstruction'
  | 'frequency_sync'
  | 'energy_stabilization'
  | 'timing_precision'
  | 'system_repair'
  | 'flow_balancing'
  | 'genetic_recomposition'
  | 'energy_circuit';

export interface SanitizedPuzzleConfig {
  id: string;
  title: string;
  type: PuzzleType;
  difficulty: DifficultyLevel;
  description: string;
  timeLimitSeconds: number;
  maxErrors: number;
  accessibleMode: boolean;
  failureConsequence: FailureConsequence;
  unlockDocumentIds: string[];
  // Safe public parameters only (never expected solutions)
  params: {
    gridSize?: number;
    pairs?: Array<{ id: string; color: string; symbol: string; a: [number, number]; b: [number, number] }>;
    circuitGrid?: CircuitGridConfig;
    sequenceLength?: number;
    sequenceSpeedMs?: number;
    sequenceRounds?: number;
    cipherEncryptedText?: string;
    cipherAlphabetSample?: string[];
    mastermindLength?: number;
    mastermindSymbols?: string[];
    reconstructionImageUrl?: string;
    reconstructionShuffledOrder?: number[];
    reconstructionFragments?: string[];
    targetWavePoints?: number[];
    stabilizationParams?: Array<{
      id: string;
      name: string;
      unit: string;
      min: number;
      max: number;
      safeMin: number;
      safeMax: number;
      driftRate: number;
    }>;
    stabilizationHoldSeconds?: number;
    timingSpeed?: number;
    timingZoneWidth?: number;
    timingRequiredHits?: number;
    repairDiagnostics?: Array<{
      slotId: string;
      componentName: string;
      diagnosticLog: string;
      damaged: boolean;
      requiredTag?: string;
    }>;
    flowTotalPower?: number;
    flowCircuits?: Array<{
      id: string;
      name: string;
      minPower: number;
      maxPower: number;
    }>;
    geneticLength?: number;
    geneticAvailableFragments?: string[][];
    geneticPromptPattern?: string[];
  };
}

