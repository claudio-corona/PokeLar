import registry from '../../public/api/module-synergies.json';

export type SynergyState = 'operational' | 'planned' | 'deferred' | 'none';
export type SynergyMode = 'monitoring' | 'request' | 'none';
export interface SynergyPair {
  id: string;
  modules: string[];
  name: string;
  effect: string;
  mode: SynergyMode;
  state: SynergyState;
  access: string;
  resultType: 'detection' | 'biological' | 'technical' | 'evidence' | 'none';
  archive: boolean;
  fields: { key: string; label: string }[];
}
export interface OperationalSynergy extends SynergyPair {
  enabled: boolean;
}

export const SYNERGY_MATRIX = registry as SynergyPair[];
export const synergyById = new Map(SYNERGY_MATRIX.map(pair => [pair.id, pair]));
export const synergyStates: Record<SynergyState, string> = {
  operational: 'Operativa', planned: 'Da implementare', deferred: 'Rimandata', none: 'Nessuna sinergia diretta',
};
export const synergyModes: Record<SynergyMode, string> = {
  monitoring: 'Monitoraggio e richieste al Master', request: 'Richiesta al Master', none: '—',
};
export const detectionStates = {
  presence: 'Presenza rilevata', identified: 'Presenza identificata', threat: 'Minaccia rilevata',
} as const;
