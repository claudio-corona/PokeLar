import type { OperationalSynergy } from '../data/synergies';
import type { AdminModuleResponse, saveAdminModuleResponse } from './cloudDbClient';
import { apiRequest } from './apiClient';

export type OperationStatus = 'pending' | 'authorized' | 'rolled' | 'published' | 'rejected' | 'cancelled';
export type ResultFields = Record<string, string | number>;
export interface SynergyResult { title: string; description: string; fields: ResultFields }
export interface SynergyOperation {
  id: number;
  trainerId: number;
  trainerName?: string;
  trainerCode?: string;
  synergyId: string;
  target: string;
  intention: string;
  status: OperationStatus;
  createdAt: string;
  input: { imageDocumentId?: number; subjectOperationId?: number; reusedFields?: ResultFields };
  trial: { formula: string; dice: number; difficulty: number; modifiers: string } | null;
  roll: { dice: number[]; successes: number; passed: boolean } | null;
  result: SynergyResult | null;
  decision: string | null;
  acknowledged: boolean;
  archiveDocumentId: number | null;
}
export interface SynergyDashboard {
  ready: boolean;
  available: OperationalSynergy[];
  definitions: OperationalSynergy[];
  operations: SynergyOperation[];
  latest?: SynergyOperation[];
  detection?: SynergyOperation | null;
  nextBefore: number | null;
}

export const operationLabels: Record<OperationStatus, string> = {
  pending: 'In attesa', authorized: 'Prova autorizzata', rolled: 'Risultato da pubblicare',
  published: 'Pubblicata', rejected: 'Rifiutata', cancelled: 'Annullata',
};

const path = (master: boolean) => master ? '/api/admin/synergies' : '/api/synergies';

export function loadSynergies(master = false, before?: number) {
  return apiRequest<SynergyDashboard>(path(master) + (before ? `?before=${before}` : ''));
}

export function synergyAction(master: boolean, id: number, action: string, body: object = {}) {
  return apiRequest(`${path(master)}/operations/${id}/${action}`, { method: 'POST', body });
}

export function requestSynergy(body: object, detection = false) {
  return apiRequest<{ id: number }>(path(detection) + (detection ? '/detection' : '/request'), { method: 'POST', body });
}

export function saveSynergySettings(id: string, description: string, enabled: boolean) {
  return apiRequest(`${path(true)}/${id}/settings`, { method: 'PUT', body: { description, enabled } });
}

export async function fetchSynergyResponses(id: string) {
  const { responses } = await apiRequest<{ responses: AdminModuleResponse[] }>(`${path(true)}/${id}/responses`);
  return responses;
}

export async function saveSynergyResponse(payload: Parameters<typeof saveAdminModuleResponse>[0]) {
  await apiRequest(`${path(true)}/${payload.moduleId}/responses`, { method: 'POST', body: payload });
}

export async function deleteSynergyResponse(synergyId: string, id: number) {
  await apiRequest(`${path(true)}/${synergyId}/responses/${id}`, { method: 'DELETE' });
}

export function loadSynergySettings() {
  return apiRequest<Pick<SynergyDashboard, 'ready' | 'definitions'>>(`${path(true)}/settings`);
}

export function loadSynergyDexScans() {
  return apiRequest<{ scans: { id: number; name: string; dexNumber?: string; createdAt: string }[] }>('/api/synergies/dex-scans');
}
