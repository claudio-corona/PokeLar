import { getBackendSessionToken } from './googleAuth';
import type { UploadedMediaAsset } from '../types/pokelar';

const API_BASE = ((import.meta as any)?.env?.VITE_API_BASE_URL || '').replace(/\/+$/, '');

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number = 0, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

export async function apiRequest<T = any>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    auth?: boolean;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json'
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.auth !== false) {
    const token = getBackendSessionToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  }

  const body = options.body !== undefined ? JSON.stringify(options.body) : undefined;
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { method: options.method || 'GET', headers, body });
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    throw new ApiError('Connessione al server non disponibile.', 0, 'NETWORK_ERROR');
  }

  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('application/json')) {
    throw new ApiError('Risposta non valida dal server MariaDB.', res.status);
  }

  const data = await res.json().catch((error: unknown) => {
    if (!(error instanceof TypeError)) throw error;
    throw new ApiError('Connessione interrotta durante la risposta del server.', 0, 'NETWORK_ERROR');
  });
  if (!res.ok || data?.ok === false) {
    throw new ApiError(data?.error || `Errore API (${res.status})`, res.status, data?.code);
  }
  return data as T;
}

export async function uploadFileToApi(
  path: string,
  file: File,
  kind:
    | 'trainer_avatar'
    | 'species_sprite'
    | 'item_icon'
    | 'location_image'
    | 'screensaver'
    | 'archive_doc'
    | 'general'
): Promise<UploadedMediaAsset> {
  const token = getBackendSessionToken();
  const form = new FormData();
  form.append('file', file);
  form.append('assetType', kind);

  const res = await fetch(`${API_BASE}${path}`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    body: form
  });

  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('application/json')) {
    throw new ApiError('Errore upload file su Cloudways.', res.status);
  }
  const data = await res.json();
  if (!res.ok || !data?.ok || !data?.asset) {
    throw new ApiError(data?.error || 'Upload file fallito.', res.status, data?.code);
  }
  return data.asset as UploadedMediaAsset;
}
