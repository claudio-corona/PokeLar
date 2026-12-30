import { apiRequest, uploadFileToApi } from './apiClient';
import { getBackendSessionToken, isCurrentUserMaster, getCampaignClient } from './googleAuth';
import type {
  AdminTrainerListRow,
  AdminUserRow,
  ArchiveDocumentEntry,
  ArchiveFolderEntry,
  BorsaItem,
  CampaignConfigEntry,
  CloudTrainerBundle,
  ComMessageEntry,
  ComUnreadCounts,
  LocationEntry,
  MasterDexTarget,
  MensaItemEntry,
  ModuleDefinitionEntry,
  ModuleResponseTier,
  MovePropertyNoteEntry,
  OperationLogEntry,
  PeerTrainerSummary,
  PokemonMember,
  PokemonSpeciesEntry,
  PokemonNatureEntry,
  TrainerSkillEntry,
  TrainerStatus,
  UploadedMediaAsset,
  UserAccountStatus,
  UserRole,
  WarehouseItemEntry,
  PokelarConfig
} from '../types/pokelar';
import type { ItalianAbilityEntry, ItalianItemEntry, ItalianMoveEntry } from '../data/encyclopediaData';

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
  campaignConfig: CampaignConfigEntry | null;
  moduleDefinitions: ModuleDefinitionEntry[];
  moduleResponses: Record<string, { tiers: Record<number, ModuleResponseTier>; lastUpdated: string }>;
  dexTarget: MasterDexTarget | null;
  encyclopedias: {
    species: PokemonSpeciesEntry[];
    natures: PokemonNatureEntry[];
    items: ItalianItemEntry[];
    warehouse: WarehouseItemEntry[];
    mensa: MensaItemEntry[];
    moves: ItalianMoveEntry[];
    movePropertyNotes: MovePropertyNoteEntry[];
    abilities: ItalianAbilityEntry[];
    lastUpdated?: string;
  };
}

let cachedHealth: CloudDbHealth | null = null;
let cachedHealthAt = 0;

let cachedBootstrap: CloudMasterBootstrap | null = null;
let cachedBootstrapAt = 0;
let bootstrapSession: string | null = null;
let bootstrapGeneration = 0;
let inFlightBootstrap: Promise<CloudMasterBootstrap | null> | null = null;

export function invalidateCloudMasterCache(): void {
  bootstrapGeneration++;
  bootstrapSession = null;
  cachedBootstrap = null;
  cachedBootstrapAt = 0;
  inFlightBootstrap = null;
  cachedHealthAt = 0;
}

export async function checkCloudDbHealth(forceRefresh: boolean = false): Promise<CloudDbHealth> {
  if (!forceRefresh && cachedHealth && Date.now() - cachedHealthAt < 20_000) {
    return cachedHealth;
  }
  try {
    const data = await apiRequest<any>('/api/health', { auth: false });
    cachedHealth = {
      available: true,
      dbConnected: Boolean(data.dbConnected),
      schemaReady: Boolean(data.schemaReady),
      dataMode: data.dataMode === 'db_only' ? 'db_only' : 'hybrid',
      migrationCompletedAt: data.migrationCompletedAt || null,
      counts: data.counts || {},
      error: data.error || null
    };
  } catch (err: any) {
    cachedHealth = {
      available: false,
      dbConnected: false,
      schemaReady: false,
      dataMode: 'db_only',
      migrationCompletedAt: null,
      counts: {},
      error: err?.message || null
    };
  }
  cachedHealthAt = Date.now();
  return cachedHealth;
}

export async function fetchMasterBootstrapFromCloudDb(
  forceRefresh: boolean = false, retryInvalidated = true
): Promise<CloudMasterBootstrap | null> {
  const session = getBackendSessionToken();
  if (!session) return null;
  if (bootstrapSession !== session) {
    invalidateCloudMasterCache();
    bootstrapSession = session;
  }
  if (!forceRefresh && cachedBootstrap && Date.now() - cachedBootstrapAt < 8_000) return cachedBootstrap;
  if (inFlightBootstrap) return inFlightBootstrap;
  const generation = bootstrapGeneration;

  inFlightBootstrap = (async () => {
    try {
      const data = await apiRequest<any>('/api/master/bootstrap');
      const boot: CloudMasterBootstrap = {
        campaignConfig: data.campaignConfig || null,
        moduleDefinitions: data.moduleDefinitions || [],
        moduleResponses: data.moduleResponses || {},
        dexTarget: data.dexTarget || null,
        encyclopedias: {
          species: data.encyclopedias?.species || [],
          natures: data.encyclopedias?.natures || [],
          items: data.encyclopedias?.items || [],
          warehouse: data.encyclopedias?.warehouse || [],
          mensa: data.encyclopedias?.mensa || [],
          moves: data.encyclopedias?.moves || [],
          movePropertyNotes: data.encyclopedias?.movePropertyNotes || [],
          abilities: data.encyclopedias?.abilities || [],
          lastUpdated: data.encyclopedias?.lastUpdated
        }
      };
      if (session !== getBackendSessionToken()) return null;
      // Inventory sync can invalidate the catalogue while the initial request is in flight.
      // Join the current read, or reload once within this exact campaign selection.
      if (generation !== bootstrapGeneration) {
        return retryInvalidated ? fetchMasterBootstrapFromCloudDb(false, false) : null;
      }
      cachedBootstrap = boot;
      cachedBootstrapAt = Date.now();
      return boot;
    } catch {
      return null;
    }
  })();

  try {
    return await inFlightBootstrap;
  } finally {
    if (generation === bootstrapGeneration) inFlightBootstrap = null;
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
  if (import.meta.env?.VITE_CF_SYNC !== '1' && upper !== 'DEX' && !forceRefresh && bootstrapSession === getBackendSessionToken() && cachedBootstrap && Date.now() - cachedBootstrapAt < 8_000) {
    const mod = cachedBootstrap.moduleResponses[upper];
    if (mod) {
      return { tiers: mod.tiers, lastUpdated: mod.lastUpdated || '' };
    }
  }
  try {
    const data = await apiRequest<any>(`/api/master/modules/${encodeURIComponent(upper)}`);
    return {
      tiers: data.tiers,
      dexTarget: data.dexTarget,
      lastUpdated: data.lastUpdated || ''
    };
  } catch {
    return null;
  }
}

// =========================================================================
// PLAYER ENDPOINTS (100% MariaDB)
// =========================================================================

export async function fetchMyTrainerFromCloudDb(): Promise<CloudTrainerBundle | null> {
  if (!getBackendSessionToken()) return null;
  const data = await apiRequest<{ ok: boolean; trainer: CloudTrainerBundle | null }>('/api/trainers/me');
  return data.trainer || null;
}

export async function syncMyTrainerToCloudDb(payload: {
  installedSlots?: [string | null, string | null, string | null];
  borsaItems?: BorsaItem[];
  expectedTrainerId?: number;
  expectedInventoryToken?: string;
  trainerStatus?: Partial<TrainerStatus>;
  porygonInsideIds?: string[];
  screensaverUrl?: string | null;
}): Promise<boolean> {
  if (!getBackendSessionToken()) return false;
  await apiRequest('/api/trainers/me/sync', { method: 'POST', body: payload });
  return true;
}

export async function updateMyTrainerVitalsInDb(payload: {
  hpCurrent?: number;
  hpMax?: number;
  willCurrent?: number;
  willMax?: number;
  porygonInsideIds?: string[];
  publicNotes?: string | null;
}): Promise<void> {
  await apiRequest('/api/trainers/me/vitals', { method: 'PATCH', body: payload });
}

export function adjustMyPokemonVitalInDb(
  pokemonDbId: number,
  field: 'hp' | 'will',
  delta: -1 | 1,
) {
  return apiRequest<{ hpCurrent: number; hpMax: number; willCurrent: number; willMax: number; healingOverride?: string | null }>(`/api/trainers/me/pokemon/${pokemonDbId}/vitals`, {
    method: 'PATCH',
    body: field === 'hp' ? { hpDelta: delta } : { willDelta: delta },
  });
}

export async function transferMyPokemonReserveInDb(
  pokemonDbId: number,
  isReserve: boolean,
  slotNumber?: number
): Promise<CloudTrainerBundle | null> {
  const res = await apiRequest<{ ok: boolean; trainer: CloudTrainerBundle | null }>(
    `/api/trainers/me/pokemon/${pokemonDbId}/transfer`,
    { method: 'POST', body: { isReserve, slotNumber } }
  );
  return res.trainer || null;
}

export async function adjustMyInventoryInDb(payload: {
  action?: 'upsert' | 'delete';
  expectedTrainerId?: number;
  expectedInventoryToken?: string;
  itemId?: number;
  dbId?: number;
  name?: string;
  section?: 'BORSA' | 'HEALING' | 'TASCA';
  category?: string;
  description?: string;
  quantity?: number;
  maxUses?: number | null;
  usedCount?: number;
  units?: any[];
  imageUrl?: string | null;
}): Promise<{ ok: boolean; dbId?: number }> {
  return apiRequest('/api/trainers/me/inventory/adjust', { method: 'POST', body: payload });
}

export async function upsertMyPokedexEntryInDb(payload: {
  speciesId?: number;
  dexNumber: string;
  name: string;
  field: 'seen' | 'caught';
  value: boolean;
}) {
  return apiRequest<{ trainerId: number; entry: CloudTrainerBundle['pokedexUpdates'][number] }>(
    '/api/trainers/me/pokedex', { method: 'POST', body: payload }
  );
}

export async function logDexScanInDb() {
  return apiRequest<{ trainerId: number | null; entry: CloudTrainerBundle['pokedexUpdates'][number] | null; dexTarget: MasterDexTarget }>(
    '/api/dex/scan', { method: 'POST' }
  );
}

export async function fetchTrainerPeersFromDb(): Promise<PeerTrainerSummary[]> {
  const res = await apiRequest<{ ok: boolean; peers: PeerTrainerSummary[] }>('/api/trainers/peers');
  return res.peers || [];
}

export async function fetchPeerAvailableSlots(trainerId: number): Promise<number[]> {
  const response = await apiRequest<{ available: number[] }>(`/api/trainers/peers/${trainerId}/slots`);
  return response.available;
}

export async function transferMyPokemonToTrainer(
  pokemonId: number, targetTrainerId: number, slotNumber: number
): Promise<void> {
  await apiRequest(`/api/trainers/me/pokemon/${pokemonId}/gift`, { method: 'POST', body: { targetTrainerId, slotNumber } });
}

export async function fetchComMessagesFromDb(master = false): Promise<ComMessageEntry[]> {
  const { messages } = await apiRequest<{ messages: ComMessageEntry[] }>(master ? '/api/admin/com/messages' : '/api/com/messages');
  return messages;
}

export function fetchComUnreadFromDb(): Promise<ComUnreadCounts> {
  return apiRequest<ComUnreadCounts>('/api/com/unread');
}

export async function markComMessagesReadInDb(messageIds: number[]): Promise<void> {
  await apiRequest('/api/com/messages/read', { method: 'POST', body: { messageIds } });
}

export async function sendComMessageToDb(payload: { message: string } & (
  { recipientTrainerId: number } | { recipientIsBase: true }
)): Promise<void> {
  await apiRequest('/api/com/messages', { method: 'POST', body: payload });
}

export async function sendAdminComMessage(payload: {
  message: string;
  senderTrainerId: number | null;
  recipientTrainerIds: number[];
}): Promise<{ ids: number[] }> {
  return apiRequest('/api/admin/com/messages', { method: 'POST', body: payload });
}

export async function deleteAdminComMessage(id: number): Promise<void> {
  await apiRequest(`/api/admin/com/messages/${id}`, { method: 'DELETE' });
}

export async function logDiceRollToCloudDb(payload: {
  moduleId?: string | null;
  actionName: string;
  diceCount: number;
  results: number[];
  successes: number;
  outcome?: string;
}): Promise<boolean> {
  if (!getBackendSessionToken()) return false;
  try {
    await apiRequest('/api/dice/logs', { method: 'POST', body: payload });
    return true;
  } catch {
    return false;
  }
}

export async function fetchDiceRollLogsFromDb(): Promise<any[]> {
  const res = await apiRequest<{ ok: boolean; logs: any[] }>('/api/dice/logs');
  return res.logs || [];
}

export interface OwnedPokelarModule {
  id: number;
  moduleId: string;
  name: string;
  level: number;
  equippedSlot: number | null;
}

export async function fetchMyPokelarModules(): Promise<OwnedPokelarModule[]> {
  return (await apiRequest<{ modules: OwnedPokelarModule[] }>('/api/trainers/me/modules')).modules ?? [];
}

export async function transferMyPokelarModule(id: number, targetTrainerId: number): Promise<void> {
  await apiRequest(`/api/trainers/me/modules/${id}/transfer`, { method: 'POST', body: { targetTrainerId } });
}

export async function fetchMyArchiveFromDb(): Promise<{ documents: ArchiveDocumentEntry[]; folders: string[] }> {
  const res = await apiRequest<{ documents: ArchiveDocumentEntry[]; folders: string[] }>('/api/archive/my');
  return { documents: res.documents ?? [], folders: res.folders ?? [] };
}

export async function copyArchiveDocumentInDb(docId: number, recipientTrainerId: number): Promise<number> {
  const res = await apiRequest<{ id: number }>(`/api/archive/${docId}/copy`, {
    method: 'POST', body: { recipientTrainerId }
  });
  return res.id;
}

export async function scanRocketTerminal() {
  return apiRequest<{ folder: string | null; documents: { id: number; title: string; category: string; available: boolean }[] }>('/api/rocket/terminal');
}

export async function acquireRocketDocuments(folder: string, documentIds: number[]) {
  return apiRequest<{ documentIds: number[] }>('/api/rocket/terminal', { method: 'POST', body: { folder, documentIds } });
}

export async function fetchPublishedLocationsFromDb(): Promise<LocationEntry[]> {
  const res = await apiRequest<{ ok: boolean; locations: LocationEntry[] }>('/api/locations/published');
  return res.locations || [];
}

export async function collectLocationLootInDb(lootId: number): Promise<{ itemName: string }> {
  return apiRequest(`/api/locations/loot/${lootId}/collect`, { method: 'POST', body: {} });
}

export async function transferMyInventoryItem(dbId: number, quantity: number, targetTrainerId?: number): Promise<void> {
  await apiRequest(`/api/trainers/me/inventory/${dbId}/transfer`, { method: 'POST', body: { quantity, targetTrainerId } });
  invalidateCloudMasterCache();
}

export async function moveMyInventoryItem(dbId: number, quantity: number, section: 'BORSA' | 'TASCA') {
  return apiRequest<{ items: BorsaItem[]; trainerId: number }>(
    `/api/trainers/me/inventory/${dbId}/pocket`, { method: 'POST', body: { quantity, section } }
  );
}

export async function moveAdminInventoryItem(trainerId: number, dbId: number, quantity: number, section: 'BORSA' | 'TASCA') {
  assertMasterSession();
  return apiRequest<{ items: BorsaItem[]; trainerId: number }>(
    `/api/admin/trainers/${trainerId}/inventory/${dbId}/pocket`, { method: 'POST', body: { quantity, section } }
  );
}

export async function acquireCatalogItem(
  source: 'mensa' | 'warehouse', itemName: string, quantity: number, section: BorsaItem['section']
): Promise<{ stockQty: number | null; totalPrice: number; trainer: CloudTrainerBundle }> {
  const result = await apiRequest<{ stockQty: number | null; totalPrice: number; trainer: CloudTrainerBundle }>(
    source === 'mensa' ? '/api/mensa/purchase' : '/api/warehouse/withdraw',
    { method: 'POST', body: { itemName, quantity, section } }
  );
  invalidateCloudMasterCache();
  return result;
}

export function uploadPlayerAvatar(file: File): Promise<UploadedMediaAsset> {
  return uploadFileToApi('/api/player/avatar-upload', file, 'trainer_avatar');
}

export async function resetPlayerAvatar(): Promise<void> {
  await apiRequest('/api/player/avatar', { method: 'DELETE' });
}

export async function uploadPlayerScreensaver(file: File): Promise<UploadedMediaAsset> {
  return uploadFileToApi('/api/player/screensaver-upload', file, 'screensaver');
}

export async function fetchAuthorizedMediaBlobUrl(url:string):Promise<string>{
  const m=/^\/api\/media\/(admin\/)?archive\/([1-9]\d*)$/.exec(url);
  if(!m)throw new Error('URL ARCHIVE non valida.');
  return getCampaignClient().archiveFile(Number(m[2]),!!m[1]);
}

// =========================================================================
// CONSOLE MASTER API (/api/admin/*)
// =========================================================================

function assertMasterSession() {
  if (!isCurrentUserMaster() || !getBackendSessionToken()) {
    throw new Error('Accesso riservato ai Game Master autenticati.');
  }
}

export async function uploadAdminMedia(
  file: File,
  kind:
    | 'trainer_avatar'
    | 'pokemon_sprite'
    | 'species_sprite'
    | 'item_icon'
    | 'location_map'
    | 'location_camera'
    | 'location_image'
    | 'screensaver'
    | 'archive_doc'
    | 'general'
): Promise<UploadedMediaAsset> {
  assertMasterSession();
  const mappedKind =
    kind === 'pokemon_sprite'
      ? 'species_sprite'
      : kind === 'location_map' || kind === 'location_camera'
        ? 'location_image'
        : kind;
  return uploadFileToApi('/api/admin/upload', file, mappedKind);
}

export async function fetchAdminDashboard(): Promise<{
  counts: Record<string, number>;
  pendingUsers: AdminUserRow[];
  recentLogs: OperationLogEntry[];
  campaign: { campaign_name: string; data_mode: string; updated_at?: string };
}> {
  assertMasterSession();
  return apiRequest('/api/admin/dashboard');
}

export async function fetchAdminUsers(): Promise<AdminUserRow[]> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; users: AdminUserRow[] }>('/api/admin/users');
  return res.users || [];
}

export async function upsertAdminUser(payload: {
  email: string;
  displayName?: string;
  role: UserRole;
  status: UserAccountStatus;
  trainerId: number | null;
  accessNote?: string;
}): Promise<void> {
  assertMasterSession();
  await apiRequest('/api/admin/users', { method: 'POST', body: payload });
}

export async function updateAdminUser(
  userId: number,
  payload: Partial<{
    role: UserRole;
    status: UserAccountStatus;
    trainerId: number | null;
    accessNote: string;
    displayName: string;
  }>
): Promise<void> {
  assertMasterSession();
  await apiRequest(`/api/admin/users/${userId}`, { method: 'PATCH', body: payload });
}

export async function deleteAdminUser(userId: number): Promise<void> {
  assertMasterSession();
  await apiRequest(`/api/admin/users/${userId}`, { method: 'DELETE' });
}

export async function fetchAdminTrainers(): Promise<AdminTrainerListRow[]> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; trainers: AdminTrainerListRow[] }>('/api/admin/trainers');
  return res.trainers || [];
}

export async function fetchAdminTrainerDetail(trainerId: number): Promise<CloudTrainerBundle> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; trainer: CloudTrainerBundle }>(
    `/api/admin/trainers/${trainerId}`
  );
  return res.trainer;
}

export async function createAdminTrainer(payload: Partial<TrainerStatus> & { pokelarConfig?: PokelarConfig }): Promise<CloudTrainerBundle> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; trainer: CloudTrainerBundle }>('/api/admin/trainers', {
    method: 'POST',
    body: payload
  });
  return res.trainer;
}

export async function updateAdminTrainer(
  trainerId: number,
  payload: Partial<TrainerStatus>
): Promise<CloudTrainerBundle> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; trainer: CloudTrainerBundle }>(
    `/api/admin/trainers/${trainerId}`,
    { method: 'PUT', body: { trainerStatus: payload } }
  );
  return res.trainer;
}

export async function duplicateAdminTrainer(trainerId: number): Promise<CloudTrainerBundle> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; trainer: CloudTrainerBundle }>(
    `/api/admin/trainers/${trainerId}/duplicate`,
    { method: 'POST', body: {} }
  );
  return res.trainer;
}

export async function archiveAdminTrainer(trainerId: number, isArchived: boolean): Promise<void> {
  assertMasterSession();
  await apiRequest(`/api/admin/trainers/${trainerId}/archive`, {
    method: 'PATCH',
    body: { isArchived }
  });
}

export async function deleteAdminTrainer(trainer: CloudTrainerBundle) {
  assertMasterSession();
  const result = await apiRequest<{released: number; removedItems: number}>(`/api/admin/trainers/${trainer.trainerId}`, {
    method: 'DELETE',
    body: {
      confirmTrainerId: trainer.trainerId,
      name: trainer.trainerStatus.name,
      pokemonIds: trainer.members.map(member => member.dbId).sort((a,b) => Number(a)-Number(b)),
      inventoryToken: trainer.inventorySnapshotToken,
    },
  });
  invalidateCloudMasterCache();
  return result;
}

export async function saveAdminTrainerSkills(
  trainerId: number,
  skillList: TrainerSkillEntry[],
  specializations?: string[]
): Promise<CloudTrainerBundle> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; trainer: CloudTrainerBundle }>(
    `/api/admin/trainers/${trainerId}/skills`,
    { method: 'PUT', body: { skillList, specializations } }
  );
  return res.trainer;
}

export async function saveAdminTrainerModules(
  trainerId: number,
  pokelarConfig: PokelarConfig
): Promise<CloudTrainerBundle> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; trainer: CloudTrainerBundle }>(
    `/api/admin/trainers/${trainerId}/modules`,
    { method: 'PUT', body: { pokelarConfig } }
  );
  return res.trainer;
}

export async function saveAdminTrainerPokedex(
  trainerId: number,
  entries: Array<{ speciesId: number; seen: boolean; caught: boolean; notes?: string }>
): Promise<CloudTrainerBundle> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; trainer: CloudTrainerBundle }>(
    `/api/admin/trainers/${trainerId}/pokedex`,
    { method: 'PUT', body: { entries } }
  );
  return res.trainer;
}

export async function addAdminTrainerInventoryItem(
  trainerId: number,
  payload: Partial<BorsaItem>
): Promise<CloudTrainerBundle> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; trainer: CloudTrainerBundle }>(
    `/api/admin/trainers/${trainerId}/inventory`,
    { method: 'POST', body: payload }
  );
  return res.trainer;
}

export async function updateAdminInventoryItem(
  inventoryId: number,
  payload: Partial<BorsaItem> & { quantityDelta?: number }
): Promise<CloudTrainerBundle> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; trainer: CloudTrainerBundle }>(
    `/api/admin/inventory/${inventoryId}`,
    { method: 'PATCH', body: payload }
  );
  return res.trainer;
}

export async function deleteAdminInventoryItem(inventoryId: number): Promise<CloudTrainerBundle | null> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; trainer: CloudTrainerBundle | null }>(
    `/api/admin/inventory/${inventoryId}`,
    { method: 'DELETE' }
  );
  return res.trainer || null;
}

export async function transferAdminInventoryItem(
  inventoryId: number,
  targetTrainerId: number
): Promise<void> {
  assertMasterSession();
  await apiRequest(`/api/admin/inventory/${inventoryId}/transfer`, {
    method: 'POST',
    body: { targetTrainerId }
  });
}

export async function equipAdminInventoryItem(
  inventoryId: number,
  pokemonDbId: number
): Promise<CloudTrainerBundle> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; trainer: CloudTrainerBundle }>(
    `/api/admin/inventory/${inventoryId}/equip`,
    { method: 'POST', body: { pokemonId: pokemonDbId } }
  );
  return res.trainer;
}

export async function fetchAdminPokemonDetail(id:number):Promise<PokemonMember>{
  assertMasterSession();
  const res=await apiRequest<{ok:boolean;pokemon:PokemonMember}>(`/api/admin/pokemon/${id}`);
  return res.pokemon;
}

export async function fetchAdminAllPokemon(): Promise<PokemonMember[]> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; pokemon: PokemonMember[] }>('/api/admin/pokemon');
  return res.pokemon || [];
}

export async function createAdminTrainerPokemon(
  trainerId: number | null,
  payload: Partial<PokemonMember> & { autoGenerate?: boolean }
): Promise<PokemonMember> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; pokemon: PokemonMember }>(
    trainerId === null ? '/api/admin/pokemon' : `/api/admin/trainers/${trainerId}/pokemon`,
    { method: 'POST', body: payload }
  );
  return res.pokemon;
}

export async function updateAdminPokemon(
  pokemonDbId: number,
  payload: Partial<PokemonMember>
): Promise<PokemonMember> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; pokemon: PokemonMember }>(
    `/api/admin/pokemon/${pokemonDbId}`,
    { method: 'PUT', body: payload }
  );
  return res.pokemon;
}

export async function deleteAdminPokemon(pokemonDbId: number): Promise<void> {
  assertMasterSession();
  await apiRequest(`/api/admin/pokemon/${pokemonDbId}`, { method: 'DELETE' });
}

export async function duplicateAdminPokemon(pokemonDbId: number): Promise<PokemonMember> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; pokemon: PokemonMember }>(
    `/api/admin/pokemon/${pokemonDbId}/duplicate`,
    { method: 'POST', body: {} }
  );
  return res.pokemon;
}

export async function transferAdminPokemon(
  pokemonDbId: number,
  targetTrainerId: number,
  isReserve: boolean = false
): Promise<PokemonMember> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; pokemon: PokemonMember }>(
    `/api/admin/pokemon/${pokemonDbId}/transfer`,
    { method: 'POST', body: { targetTrainerId, isReserve } }
  );
  return res.pokemon;
}

export async function reorderAdminTrainerPokemon(
  trainerId: number,
  order: Array<{ id: number; slotNumber: number; isReserve: boolean }>
): Promise<void> {
  assertMasterSession();
  await apiRequest(`/api/admin/trainers/${trainerId}/pokemon/reorder`, {
    method: 'PATCH',
    body: { order }
  });
}

// Enciclopedie CRUD + CSV
export async function saveAdminNature(payload: Partial<PokemonNatureEntry>): Promise<void> {
  assertMasterSession();
  await apiRequest('/api/admin/natures', { method: 'POST', body: payload });
  invalidateCloudMasterCache();
}

export async function saveAdminSpecies(payload: Partial<PokemonSpeciesEntry>): Promise<number> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; id: number }>('/api/admin/species', {
    method: 'POST',
    body: payload
  });
  invalidateCloudMasterCache();
  return res.id;
}

export async function deleteAdminSpecies(id: number): Promise<void> {
  assertMasterSession();
  await apiRequest(`/api/admin/species/${id}`, { method: 'DELETE' });
  invalidateCloudMasterCache();
}

export async function saveAdminMove(payload: any): Promise<number> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; dbId: number }>('/api/admin/moves', {
    method: 'POST',
    body: payload
  });
  invalidateCloudMasterCache();
  return res.dbId;
}

export async function deleteAdminMove(dbId: number): Promise<void> {
  assertMasterSession();
  await apiRequest(`/api/admin/moves/${dbId}`, { method: 'DELETE' });
  invalidateCloudMasterCache();
}

export async function saveAdminMoveProperty(payload: Partial<MovePropertyNoteEntry>): Promise<void> {
  assertMasterSession();
  await apiRequest('/api/admin/move-properties', { method: 'POST', body: payload });
  invalidateCloudMasterCache();
}

export async function deleteAdminMoveProperty(id: number): Promise<void> {
  assertMasterSession();
  await apiRequest(`/api/admin/move-properties/${id}`, { method: 'DELETE' });
  invalidateCloudMasterCache();
}

export async function saveAdminAbility(payload: any): Promise<number> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; dbId: number }>('/api/admin/abilities', {
    method: 'POST',
    body: payload
  });
  invalidateCloudMasterCache();
  return res.dbId;
}

export async function deleteAdminAbility(dbId: number): Promise<void> {
  assertMasterSession();
  await apiRequest(`/api/admin/abilities/${dbId}`, { method: 'DELETE' });
  invalidateCloudMasterCache();
}

export async function saveAdminItem(payload: any): Promise<number> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; dbId: number }>('/api/admin/items', {
    method: 'POST',
    body: payload
  });
  invalidateCloudMasterCache();
  return res.dbId;
}

export async function deleteAdminItem(dbId: number): Promise<void> {
  assertMasterSession();
  await apiRequest(`/api/admin/items/${dbId}`, { method: 'DELETE' });
  invalidateCloudMasterCache();
}

export async function importCsvEntityToCloudDb(
  entity: 'species' | 'moves' | 'abilities' | 'items' | 'warehouse' | 'mensa',
  rows: Array<Record<string, any>>
): Promise<number> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; imported: number }>(`/api/admin/import-csv/${entity}`, {
    method: 'POST',
    body: { rows }
  });
  invalidateCloudMasterCache();
  return res.imported;
}

// Magazzino & Mensa Admin
export async function saveAdminWarehouseItem(payload: Partial<WarehouseItemEntry>): Promise<number> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; dbId: number }>('/api/admin/warehouse', {
    method: 'POST',
    body: payload
  });
  invalidateCloudMasterCache();
  return res.dbId;
}

export async function deleteAdminWarehouseItem(dbId: number): Promise<void> {
  assertMasterSession();
  await apiRequest(`/api/admin/warehouse/${dbId}`, { method: 'DELETE' });
  invalidateCloudMasterCache();
}

export async function fetchAdminWarehouseMovements(): Promise<any[]> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; movements: any[] }>('/api/admin/warehouse/movements');
  return res.movements || [];
}

export async function saveAdminMensaItem(payload: Partial<MensaItemEntry>): Promise<number> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; dbId: number }>('/api/admin/mensa', {
    method: 'POST',
    body: payload
  });
  invalidateCloudMasterCache();
  return res.dbId;
}

export async function deleteAdminMensaItem(dbId: number): Promise<void> {
  assertMasterSession();
  await apiRequest(`/api/admin/mensa/${dbId}`, { method: 'DELETE' });
  invalidateCloudMasterCache();
}

export async function fetchAdminMensaTransactions(): Promise<any[]> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; transactions: any[] }>('/api/admin/mensa/transactions');
  return res.transactions || [];
}

// Moduli & Risposte Master & DEX
export async function saveAdminModuleDefinition(payload: Partial<ModuleDefinitionEntry>): Promise<void> {
  assertMasterSession();
  await apiRequest('/api/admin/modules', { method: 'POST', body: payload });
  invalidateCloudMasterCache();
}

export interface AdminModuleResponse {
  trainer_scope_id?: number;
  id: number;
  module_id: string;
  trainer_id: number | null;
  trainer_name: string | null;
  trnr_code: string | null;
  successes: number;
  success_label: string;
  title: string;
  description: string | null;
  telemetry: string | null;
  notes: string | null;
  is_secret: boolean | number;
  is_active: boolean | number;
}

export interface AdminModuleDevice {
  id: number;
  name: string;
  trnr_code: string;
  config: PokelarConfig;
}

export interface AdminModuleOperation {
  id: number;
  trainer_id: number | null;
  trainer_name: string | null;
  trnr_code: string | null;
  module_id: string;
  action_name: string;
  dice_count: number;
  successes: number;
  outcome: string | null;
  created_at: string;
}

export async function fetchAdminModules() {
  assertMasterSession();
  return apiRequest<{ definitions: ModuleDefinitionEntry[]; devices: AdminModuleDevice[]; owners: Record<string, number> }>('/api/admin/modules');
}

export async function fetchAdminModuleOperations(before?: number) {
  assertMasterSession();
  return apiRequest<{ operations: AdminModuleOperation[]; nextBefore: number | null }>(
    before ? `/api/admin/modules/operations?before=${before}` : '/api/admin/modules/operations'
  );
}

export async function fetchAdminModuleResponses(): Promise<AdminModuleResponse[]> {
  assertMasterSession();
  const res = await apiRequest<{ responses: AdminModuleResponse[] }>('/api/admin/responses');
  return res.responses || [];
}

export async function saveAdminModuleResponse(payload: {
  id?: number;
  createOnly?: boolean;
  moduleId: string;
  trainerId?: number | null;
  successes: number;
  successLabel: string;
  title: string;
  description: string;
  telemetry?: string | null;
  notes?: string | null;
  isSecret?: boolean;
  isActive?: boolean;
}): Promise<void> {
  assertMasterSession();
  await apiRequest('/api/admin/responses', { method: 'POST', body: payload });
  invalidateCloudMasterCache();
}

export async function deleteAdminModuleResponse(id: number): Promise<void> {
  assertMasterSession();
  await apiRequest(`/api/admin/responses/${id}`, { method: 'DELETE' });
  invalidateCloudMasterCache();
}

export async function saveAdminDexTarget(payload: Partial<MasterDexTarget>): Promise<void> {
  assertMasterSession();
  await apiRequest('/api/admin/dex-target', { method: 'PUT', body: payload });
  invalidateCloudMasterCache();
}

export async function fetchAdminDexLogs(): Promise<any[]> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; logs: any[] }>('/api/admin/dex-logs');
  return res.logs || [];
}

// ARCHIVE & Locations
export async function fetchAdminArchiveDocuments(): Promise<{
  documents: ArchiveDocumentEntry[];
  folders: string[];
  folderSettings?: ArchiveFolderEntry[];
  rocketFolder: string | null;
}> {
  assertMasterSession();
  return apiRequest('/api/admin/archive');
}

export async function selectAdminRocketFolder(folder: string | null) {
  assertMasterSession();
  return apiRequest<{ folder: string | null }>('/api/admin/archive/rocket-folder', { method: 'PUT', body: { folder } });
}

export async function saveAdminArchiveFolder(folder: ArchiveFolderEntry, editing: boolean): Promise<void> {
  assertMasterSession();
  await apiRequest('/api/admin/archive/folders', { method: editing ? 'PUT' : 'POST', body: folder });
}

export async function saveAdminArchiveDocument(
  payload: Pick<ArchiveDocumentEntry, 'title' | 'category' | 'folderLabel' | 'description' | 'assignedTrainerIds'>
    & { id?: number; assetId?: number }
): Promise<number> {
  assertMasterSession();
  const result = await apiRequest<{ id: number }>(
    payload.id ? `/api/admin/archive/${payload.id}` : '/api/admin/archive',
    { method: payload.id ? 'PUT' : 'POST', body: payload }
  );
  return result.id;
}

export async function assignAdminArchiveDocument(
  docId: number,
  trainerIds: number[]
): Promise<void> {
  assertMasterSession();
  await apiRequest(`/api/admin/archive/${docId}/assign`, {
    method: 'POST',
    body: { trainerIds }
  });
}

export async function deleteAdminArchiveDocument(docId: number): Promise<void> {
  assertMasterSession();
  await apiRequest(`/api/admin/archive/${docId}`, { method: 'DELETE' });
}

export async function fetchAdminLocations(): Promise<LocationEntry[]> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; locations: LocationEntry[] }>('/api/admin/locations');
  return res.locations || [];
}

export async function saveAdminLocation(payload: {
  id?: number;
  name: string;
  regionLabel?: string;
  description?: string;
  mapImageUrl?: string | null;
  cameraImageUrl?: string | null;
  radarNotes?: string;
  isPublished?: boolean;
  isSecret?: boolean;
  sortOrder?: number;
}): Promise<void> {
  assertMasterSession();
  if (payload.id) {
    await apiRequest(`/api/admin/locations/${payload.id}`, { method: 'PUT', body: payload });
  } else {
    await apiRequest('/api/admin/locations', { method: 'POST', body: payload });
  }
}

export async function deleteAdminLocation(id: number): Promise<void> {
  assertMasterSession();
  await apiRequest(`/api/admin/locations/${id}`, { method: 'DELETE' });
}

export async function addAdminLocationLoot(
  locationId: number,
  payload: { itemId?: number | null; itemName: string; quantity?: number; rarity?: string; notes?: string }
): Promise<number> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; id: number }>(`/api/admin/locations/${locationId}/loot`, {
    method: 'POST',
    body: payload
  });
  return res.id;
}

export async function updateAdminLocationLoot(
  lootId: number,
  payload: { isCollected: boolean; collectedByTrainerId?: number | null }
): Promise<void> {
  assertMasterSession();
  await apiRequest(`/api/admin/location-loot/${lootId}`, { method: 'PATCH', body: payload });
}

export async function deleteAdminLocationLoot(lootId: number): Promise<void> {
  assertMasterSession();
  await apiRequest(`/api/admin/location-loot/${lootId}`, { method: 'DELETE' });
}

// Campagna, Audit Logs & Diagnostica
export async function fetchAdminCampaignConfig(): Promise<any> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; campaign: any }>('/api/admin/campaign');
  return res.campaign;
}

export async function saveAdminCampaignConfig(payload: {
  campaignName: string;
  settings?: Record<string, any>;
}): Promise<void> {
  assertMasterSession();
  await apiRequest('/api/admin/campaign', { method: 'PUT', body: payload });
  invalidateCloudMasterCache();
}

export async function fetchAdminOperationLogs(): Promise<OperationLogEntry[]> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; logs: OperationLogEntry[] }>('/api/admin/logs');
  return res.logs || [];
}

export async function fetchAdminDiagnostics(): Promise<{
  dbVersion: string;
  phpVersion: string;
  uploadsDir: string;
  uploadsWritable: boolean;
  tableCount: number;
  tables: Array<{ TABLE_NAME: string; TABLE_ROWS: number; DATA_LENGTH: number; INDEX_LENGTH: number }>;
}> {
  assertMasterSession();
  return apiRequest('/api/admin/diagnostics');
}

export async function runAdminAdditiveMigrations(): Promise<string[]> {
  assertMasterSession();
  const res = await apiRequest<{ ok: boolean; applied: string[] }>('/api/admin/diagnostics/migrate', {
    method: 'POST',
    body: {}
  });
  return res.applied || [];
}
