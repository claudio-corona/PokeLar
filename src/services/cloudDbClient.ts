import { getBackendSessionToken, isCurrentUserMaster } from './googleAuth';
import type {
  ModuleResponseTier,
  MasterDexTarget,
  MovePropertyNoteEntry,
  MensaItemEntry
} from './adminMasterSheet';
import type {
  ItalianItemEntry,
  ItalianMoveEntry,
  ItalianAbilityEntry
} from '../data/encyclopediaData';
import type { MagazzinoSilphItem } from '../data/pokeroleItemsDatabase';
import type {
  BorsaItem,
  PokelarSheetConfig,
  PokemonMember,
  TrainerStatus
} from './googleDrivePokemon';

export interface CloudDbHealth {
  available: boolean;
  dbConnected: boolean;
  schemaReady: boolean;
  dataMode: 'hybrid' | 'db_only';
  migrationCompletedAt: string | null;
  counts: Record<string, number>;
  error?: string | null;
}

export interface CloudMasterBootstrap {
  campaignConfig: {
    campaignName: string;
    masterSpreadsheetId: string | null;
    archiveFolderId: string | null;
    dataMode: 'hybrid' | 'db_only';
    migrationCompletedAt: string | null;
    updatedByEmail?: string | null;
    updatedAt?: string | null;
  } | null;
  moduleResponses: Record<string, { tiers: Record<number, ModuleResponseTier>; lastUpdated: string }>;
  dexTarget: (MasterDexTarget & { lastUpdated?: string }) | null;
  encyclopedias: {
    items: ItalianItemEntry[];
    warehouse: MagazzinoSilphItem[];
    mensa: MensaItemEntry[];
    moves: ItalianMoveEntry[];
    movePropertyNotes: MovePropertyNoteEntry[];
    abilities: ItalianAbilityEntry[];
    lastUpdated?: string;
  };
}

export interface CloudTrainerBundle {
  trainerId: number;
  trnrCode: string;
  spreadsheetId: string | null;
  spreadsheetTitle: string | null;
  trainerStatus: TrainerStatus;
  members: PokemonMember[];
  borsaItems: BorsaItem[];
  pokedexUpdates: Array<{
    dexNumber: string;
    name: string;
    gen?: number;
    seen: boolean;
    caught: boolean;
    notes?: string;
  }>;
  pokelarConfig: PokelarSheetConfig;
  archiveDocuments: Array<{
    id: number;
    title: string;
    category: string;
    contentType?: string | null;
    contentText?: string | null;
    externalUrl?: string | null;
    legacyDriveFileId?: string | null;
    copiedFromDocId?: number | null;
    createdAt: string;
  }>;
}

let cachedHealth: CloudDbHealth | null = null;
let cachedHealthAt = 0;

let cachedBootstrap: CloudMasterBootstrap | null = null;
let cachedBootstrapAt = 0;
let inFlightBootstrap: Promise<CloudMasterBootstrap | null> | null = null;

export function invalidateCloudMasterCache(): void {
  cachedBootstrap = null;
  cachedBootstrapAt = 0;
  inFlightBootstrap = null;
  cachedHealthAt = 0;
}

async function apiJsonFetch<T = any>(
  path: string,
  options: { method?: 'GET' | 'POST'; body?: unknown; auth?: boolean } = {}
): Promise<{ ok: boolean; status: number; isPhpBackend: boolean; data: T | null; error?: string }> {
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

  try {
    const res = await fetch(path, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined
    });
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      return { ok: false, status: res.status, isPhpBackend: false, data: null };
    }
    const data = await res.json();
    return {
      ok: res.ok && Boolean(data?.ok ?? true),
      status: res.status,
      isPhpBackend: true,
      data,
      error: data?.error
    };
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      isPhpBackend: false,
      data: null,
      error: err?.message || 'Errore di rete'
    };
  }
}

export async function checkCloudDbHealth(forceRefresh: boolean = false): Promise<CloudDbHealth> {
  if (!forceRefresh && cachedHealth && Date.now() - cachedHealthAt < 20_000) {
    return cachedHealth;
  }
  const res = await apiJsonFetch<any>('/api/health', { auth: false });
  if (!res.isPhpBackend || !res.data) {
    cachedHealth = {
      available: false,
      dbConnected: false,
      schemaReady: false,
      dataMode: 'hybrid',
      migrationCompletedAt: null,
      counts: {}
    };
  } else {
    cachedHealth = {
      available: true,
      dbConnected: Boolean(res.data.dbConnected),
      schemaReady: Boolean(res.data.schemaReady),
      dataMode: res.data.dataMode === 'db_only' ? 'db_only' : 'hybrid',
      migrationCompletedAt: res.data.migrationCompletedAt || null,
      counts: res.data.counts || {},
      error: res.data.error || null
    };
  }
  cachedHealthAt = Date.now();
  return cachedHealth;
}

export async function fetchMasterBootstrapFromCloudDb(
  forceRefresh: boolean = false
): Promise<CloudMasterBootstrap | null> {
  if (!getBackendSessionToken()) return null;
  if (!forceRefresh && cachedBootstrap && Date.now() - cachedBootstrapAt < 8_000) {
    return cachedBootstrap;
  }
  if (!forceRefresh && inFlightBootstrap) {
    return inFlightBootstrap;
  }

  inFlightBootstrap = (async () => {
    const res = await apiJsonFetch<any>('/api/master/bootstrap');
    if (!res.ok || !res.data) return null;
    const boot: CloudMasterBootstrap = {
      campaignConfig: res.data.campaignConfig || null,
      moduleResponses: res.data.moduleResponses || {},
      dexTarget: res.data.dexTarget || null,
      encyclopedias: res.data.encyclopedias || {
        items: [],
        warehouse: [],
        mensa: [],
        moves: [],
        movePropertyNotes: [],
        abilities: []
      }
    };
    cachedBootstrap = boot;
    cachedBootstrapAt = Date.now();
    return boot;
  })();

  try {
    return await inFlightBootstrap;
  } finally {
    inFlightBootstrap = null;
  }
}

export async function fetchMasterModuleFromCloudDb(
  moduleId: string,
  forceRefresh: boolean = false
): Promise<{
  tiers?: Record<number, ModuleResponseTier>;
  dexTarget?: MasterDexTarget;
  lastUpdated: string;
} | null> {
  if (!getBackendSessionToken()) return null;
  const upper = moduleId.toUpperCase();
  if (!forceRefresh && cachedBootstrap && Date.now() - cachedBootstrapAt < 8_000) {
    if (upper === 'DEX' && cachedBootstrap.dexTarget) {
      return {
        dexTarget: cachedBootstrap.dexTarget,
        lastUpdated: cachedBootstrap.dexTarget.lastUpdated || ''
      };
    }
    const mod = cachedBootstrap.moduleResponses[upper];
    if (mod) {
      return { tiers: mod.tiers, lastUpdated: mod.lastUpdated || '' };
    }
  }
  const res = await apiJsonFetch<any>(`/api/master/modules/${encodeURIComponent(upper)}`);
  if (!res.ok || !res.data) return null;
  return {
    tiers: res.data.tiers,
    dexTarget: res.data.dexTarget,
    lastUpdated: res.data.lastUpdated || ''
  };
}

export async function syncMasterToCloudDb(payload: {
  masterSpreadsheetId?: string;
  dataMode?: 'hybrid' | 'db_only';
  moduleResponses?: Record<string, Record<number, ModuleResponseTier>>;
  dexTarget?: Partial<MasterDexTarget>;
  encyclopedias?: {
    items?: ItalianItemEntry[];
    warehouse?: MagazzinoSilphItem[];
    mensa?: MensaItemEntry[];
    moves?: ItalianMoveEntry[];
    movePropertyNotes?: MovePropertyNoteEntry[];
    abilities?: ItalianAbilityEntry[];
  };
}): Promise<{ ok: boolean; error?: string }> {
  if (!isCurrentUserMaster() || !getBackendSessionToken()) {
    return { ok: false, error: 'Sessione Master non attiva sul server Cloudways.' };
  }
  const res = await apiJsonFetch<any>('/api/master/sync', {
    method: 'POST',
    body: payload
  });
  if (!res.isPhpBackend) {
    return { ok: false, error: 'Backend PHP Cloudways non attivo su questo host.' };
  }
  if (res.ok) {
    invalidateCloudMasterCache();
  }
  return { ok: res.ok, error: res.error };
}

export async function fetchMyTrainerFromCloudDb(): Promise<CloudTrainerBundle | null> {
  if (!getBackendSessionToken()) return null;
  const res = await apiJsonFetch<{ ok: boolean; trainer: CloudTrainerBundle | null }>('/api/trainers/me');
  if (!res.ok || !res.data?.trainer) return null;
  return res.data.trainer;
}

export async function syncMyTrainerToCloudDb(payload: {
  installedSlots?: [string | null, string | null, string | null];
  borsaItems?: BorsaItem[];
  trainerStatus?: TrainerStatus;
}): Promise<boolean> {
  if (!getBackendSessionToken()) return false;
  const res = await apiJsonFetch('/api/trainers/me/sync', {
    method: 'POST',
    body: payload
  });
  return res.ok;
}

export async function adjustWarehouseStockInCloudDb(
  itemName: string,
  delta: number
): Promise<{ ok: boolean; stockQty?: number; error?: string }> {
  if (!getBackendSessionToken()) {
    return { ok: false, error: 'Sessione server non attiva.' };
  }
  const res = await apiJsonFetch<any>('/api/warehouse/adjust', {
    method: 'POST',
    body: { itemName, delta }
  });
  return {
    ok: res.ok,
    stockQty: res.data?.stockQty,
    error: res.error
  };
}

export async function fetchAllTrainersFromCloudDb(): Promise<{
  trainers: Array<{
    id: number;
    trnr_code: string;
    name: string;
    rank_label: string | null;
    nature: string | null;
    legacy_spreadsheet_id: string | null;
    pokemon_count: number;
    inventory_count: number;
    linked_emails: string | null;
  }>;
  users: Array<{
    id: number;
    email: string;
    display_name: string | null;
    role: 'master' | 'trainer';
    trainer_id: number | null;
    last_login_at: string | null;
  }>;
} | null> {
  if (!isCurrentUserMaster() || !getBackendSessionToken()) return null;
  const res = await apiJsonFetch<any>('/api/trainers');
  if (!res.ok || !res.data) return null;
  return {
    trainers: res.data.trainers || [],
    users: res.data.users || []
  };
}

export async function assignUserToTrainerInCloudDb(
  email: string,
  trainerId: number | null
): Promise<{ ok: boolean; error?: string }> {
  if (!isCurrentUserMaster() || !getBackendSessionToken()) {
    return { ok: false, error: 'Sessione Master non attiva.' };
  }
  const res = await apiJsonFetch<any>('/api/trainers/assign-user', {
    method: 'POST',
    body: { email, trainerId }
  });
  return { ok: res.ok, error: res.error };
}

export async function importFullMigrationToCloudDb(payload: Record<string, any>): Promise<{
  ok: boolean;
  dataMode?: string;
  tiersSaved?: number;
  encyclopediasSaved?: Record<string, number>;
  trainersCount?: number;
  archiveDocumentsSaved?: number;
  error?: string;
}> {
  if (!isCurrentUserMaster() || !getBackendSessionToken()) {
    return { ok: false, error: 'Sessione Master su server Cloudways non attiva.' };
  }
  const res = await apiJsonFetch<any>('/api/migration/import', {
    method: 'POST',
    body: payload
  });
  if (!res.isPhpBackend) {
    return {
      ok: false,
      error: 'API PHP non raggiungibile su questo ambiente. Scarica il file .SQL e importalo su Cloudways phpMyAdmin, oppure esegui la migrazione direttamente dal tuo dominio Cloudways.'
    };
  }
  if (res.ok) {
    invalidateCloudMasterCache();
  }
  return {
    ok: res.ok,
    dataMode: res.data?.dataMode,
    tiersSaved: res.data?.tiersSaved,
    encyclopediasSaved: res.data?.encyclopediasSaved,
    trainersCount: res.data?.trainersCount,
    archiveDocumentsSaved: res.data?.archiveDocumentsSaved,
    error: res.error
  };
}
