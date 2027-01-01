export type ProgressionPending = { attributes: number; social: number; skills: number };
export type DerivedStats = Partial<{
  defense: number | null; specialDefense: number | null; evasion: number | null;
  physicalClash: number | null; specialClash: number | null; initiative: number | null;
  maxWill: number | null; maxHp: number | null; moveLimit: number | null; targetLimit: number | null;
  skillBonus: number; defenseMode: 'separate' | 'separate_hp_limit' | 'tabletop';
}>;
export type UserRole = 'master' | 'trainer';
export type UserAccountStatus = 'active' | 'pending' | 'disabled' | 'revoked';
export type TrainerType = 'PG' | 'PNG';

export interface AuthUser {
  uid: string;
  dbId?: number;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  emailVerified: boolean;
  role: UserRole;
  status: UserAccountStatus;
  trainerId: number | null;
}

export interface AuthGateState {
  status: 'pending' | 'disabled' | 'revoked';
  code: string;
  message: string;
  email?: string | null;
  displayName?: string | null;
}

export type BattleTargetMode = '' | 'self' | 'ally' | 'allies' | 'single' | 'singleEnemy' | 'randomEnemy' |
  'area' | 'enemies' | 'selfOrAlly' | 'selfAndAllies' | 'field' | 'alliedSide' | 'enemySide';

export interface PokemonMove {
  previewAccuracyPenalty?: number;
  previewAccuracyPool?: number;
  previewAccuracyDice?: number;
  previewAccuracyItem?: string | null;
  previewDamagePool?: number | null;
  targetMode?: BattleTargetMode;
  targetCandidates?: string[];
  effectiveContact?:boolean;
  manualRangeOverrideCandidates?:string[];
  chargeTargets?: string[];
  id?: number;
  moveId?: number | null;
  name: string;
  type: string;
  category: string;
  battleReaction?: string;
  accuracyFormula?: string | null;
  accuracyDice?: number | null;
  damageFormula?: string | null;
  damageDice?: number | null;
  effects?: string | null;
  isLearned?: boolean;
  isPrepared?: boolean;
}

export interface PokemonAbility {
  id?: number;
  abilityId?: number | null;
  name: string;
  description: string;
  isActive?: boolean;
  catalogName?: string | null;
  nameEn?: string | null;
  type?: string | null;
  trigger?: string | null;
  mechanicalEffects?: string | null;
  catalogDescription?: string | null;
}

export interface PokemonStats {
  str: number;
  dex: number;
  vit: number;
  spe: number;
  ins: number;
  acc?: number;
  tou?: number;
  coo?: number;
  bea?: number;
  cut?: number;
  cle?: number;
  def?: number;
  spDef?: number;
  evasion?: number;
  initiative?: string;
  clashP?: number;
  clashS?: number;
}

export interface PokemonAttrLimits {
  strMax?: number;
  dexMax?: number;
  vitMax?: number;
  speMax?: number;
  insMax?: number;
}

export interface PokemonSkills {
  brawl?: number;
  channel?: number;
  clash?: number;
  evasion?: number;
  alert?: number;
  athletic?: number;
  nature?: number;
  stealth?: number;
  charm?: number;
  etiquette?: number;
  intimidate?: number;
  perform?: number;
  [key: string]: number | undefined;
}

export type MegaSummary = {deviceName: string | null; invalidDevice: boolean; forms: {
  id: number; name: string; stoneName: string; stoneEquipped: boolean; profileStatus: string;
}[]};

export interface PokemonMember {
  megaSummary?: MegaSummary | null;
  campaignEffects?: import('../components/CampaignTime').CampaignEffect[];
  baseStats?: Record<string,number>;
  baseSocialStats?: Record<string,number>;

  progressionVersion?: string;
  disobedience?: 'none' | 'low' | 'high' | null;
  derived?: DerivedStats;
  pendingProgression?: ProgressionPending;
  trainingPoints?: number;
  id: string;
  dbId?: number;
  trainerId?: number | null;
  trainerName?: string | null;
  trnrCode?: string | null;
  speciesId?: number | null;
  name: string;
  nickname?: string | null;
  species?: string | null;
  formName?: string | null;
  dexNumber?: string | null;
  gender?: string | null;
  rank?: string | null;
  level?: number | string | null;
  nature?: string | null;
  types: string;
  size?: string | null;
  slotNumber?: number;
  isReserve?: boolean;
  hpCurrent: number;
  hpMax: number;
  hpBase?: number | null;
  hpPercent: number;
  potionStabilized?: boolean;
  willCurrent?: number;
  willMax?: number;
  willBase?: number | null;
  statusCondition: string;
  happiness?: string | null;
  loyalty?: string | null;
  hungerPercent?: number | null;
  pokeballItemId?: number | null;
  pokeballName?: string | null;
  pokeballImageUrl?: string | null;
  heldItemId?: number | null;
  heldItemName?: string | null;
  heldInventoryId?: number | null;
  heldEquipment?: HeldEquipment | null;
  stats?: PokemonStats;
  attrLimits?: PokemonAttrLimits;
  socialStats?: {
    tough?: number;
    cool?: number;
    beauty?: number;
    cute?: number;
    clever?: number;
  };
  skills?: PokemonSkills;
  modifiers?: Record<string, number | string>;
  typeMatchups?: {
    veryWeak?: string[];
    weak?: string[];
    resist?: string[];
    veryResisted?: string[];
    immune?: string[];
  };
  moves?: PokemonMove[];
  abilities?: PokemonAbility[];
  evolutionLine?: string | null;
  learnsetSummary?: string | null;
  spriteUrl?: string | null;
  notes?: string | null;
  masterNotes?: string | null;
}

export interface PokedexEntry {
  speciesId?: number;
  dexNumber: string;
  name: string;
  types: string;
  seen: boolean;
  caught: boolean;
  gen?: number;
  category?: string;
  notes?: string | null;
}

export interface PokelarConfig {
  accessLevel?: number;
  installableModuleIds: string[];
  moduleLevels: Record<string, number>;
  dexLevel: number;
  rawRowsCount?: number;
  installedSlots?: [string, string, string];
  hasBlackModule?: boolean;
  blackModuleLevel?: number;
}

export interface CatalogItemSource {
  dbId?: number;
  name: string;
  description: string;
  effect?: string;
  category?: string;
  imageUrl?: string;
  cost?: string;
}

export interface TrainerSkillEntry {
  name: string;
  key: string;
  value: number;
  category: 'FIGHT' | 'SURVIVE' | 'SOCIAL' | 'KNOW' | 'EXTRA' | string;
  baseAttrName: string;
  baseAttrVal: number;
}

export interface TrainerStatus {
  trainerAttributeLimits?: Record<string, Record<string, number>>;
  batteryPercent?: number | null;
  hungerPercent?:number|null;
  campaignHour?: number | null;
  campaignEffects?: import('../components/CampaignTime').CampaignEffect[];
  baseStats?: TrainerStatus['stats'];
  baseSocialStats?: TrainerStatus['socialStats'];

  derived?: DerivedStats;
  pendingProgression?: ProgressionPending;
  id?: number;
  trnrCode?: string;
  name: string;
  trainerType?: TrainerType;
  age?: string | number | null;
  rank?: string | null;
  nature?: string | null;
  concept?: string | null;
  imageUrl?: string | null;
  hpCurrent: number;
  hpMax: number;
  willCurrent: number;
  willMax: number;
  pokedollars?: number;
  stats: {
    strength: number;
    dexterity: number;
    vitality: number;
    special: number;
    insight: number;
    accuracy?: number;
  };
  socialStats: {
    tough: number;
    cool: number;
    beauty: number;
    cute: number;
    clever: number;
  };
  specializations?: string[];
  publicNotes?: string | null;
  masterNotes?: string | null;
  screensaverUrl?: string | null;
  porygonInsideIds?: string[];
  isArchived?: boolean;
  skills: Record<string, number>;
  skillList?: TrainerSkillEntry[];
}

export interface PotionUnit {
  unitIndex: number;
  maxUses: number;
  usedCount: number;
}

export interface ItemCatalogEntry {
  name: string;
  description: string;
  effect?: string;
  category?: string;
  imageUrl?: string;
  cost?: string;
}

export type EquipmentKind = 'held' | 'megaStone' | 'trainerMega';

export interface HeldEquipment {
  name?: string;
  imageUrl?: string | null;
  description?: string | null;
  effectText?: string | null;
  kind?: EquipmentKind | null;
  status: 'linked' | 'direct' | 'unverified' | 'removed';
  heldEffects?: import('../components/ItemEffects').HeldEffect[];
  useProfile?: import('../components/ItemEffects').ItemProfile | null;
  berryRule?: {hp?: number; conditions?: string[]};
  manualAvailable?: boolean;
  manualReason?: string | null;
  blocked?: boolean;
  temporary?: boolean;
  consumable?: boolean | null;
  extraBerries?: Record<string, string>;
}

export interface BorsaItem {
  equipmentKind?: EquipmentKind | null;
  consumable?: boolean | null;
  equippedTo?: {pokemonId: number; name: string}[];
  availableQuantity?: number;
  heldEffects?: import('../components/ItemEffects').HeldEffect[];
  useAction?: 'Mangia'|'Bevi'|'Usa';
  medicine?: {kind:'drink'|'potion'|'full'|'cure'; capacity?:number; target:'either'|'pokemon'; note?:string} | null;
  useProfile?: import('../components/ItemEffects').ItemProfile | null;
  useRevision?: string | null;
  id: string;
  dbId?: number;
  itemId?: number | null;
  name: string;
  quantity: number;
  section: 'BORSA' | 'HEALING' | 'TASCA';
  isStackable?: boolean;
  category: string;
  description: string;
  slotIndex: number;
  cellLocation?: string;
  maxUses?: number | null;
  usedCount?: number;
  units?: PotionUnit[];
  imageUrl?: string | null;
  spriteUrl?: string | null;
  isFromItemCatalog?: boolean;
}

export interface ArchiveFolderEntry {
  label: string;
  assignedTrainerIds: number[];
}

export interface ArchiveDocumentEntry {
  id: number;
  ownerTrainerId?: number | null;
  ownerName?: string | null;
  ownerCode?: string | null;
  title: string;
  category: 'pdf' | 'image' | 'doc' | 'other' | string;
  folderLabel?: string | null;
  description?: string | null;
  contentType?: string | null;
  contentText?: string | null;
  externalUrl?: string | null;
  hasLocalFile?: boolean;
  fileUrl?: string | null;
  originalFilename?: string | null;
  fileSizeBytes?: number | null;
  copiedFromDocId?: number | null;
  canShare?: boolean;
  assignedTrainerIds?: number[];
  masterNotes?: string | null;
  createdAt: string;
}

export interface CloudTrainerBundle {
  trainerId: number;
  trnrCode: string;
  trainerType?: TrainerType;
  trainerStatus: TrainerStatus;
  members: PokemonMember[];
  borsaItems: BorsaItem[];
  inventorySnapshotToken?: string;
  teamVersion?: number;
  pokedexUpdates: Array<{
    speciesId?: number;
    dexNumber: string;
    name: string;
    gen?: number;
    seen: boolean;
    caught: boolean;
    notes?: string | null;
  }>;
  pokelarConfig: PokelarConfig;
  archiveDocuments: ArchiveDocumentEntry[];
  linkedUsers?: Array<{
    id: number;
    email: string;
    display_name: string | null;
    role: UserRole;
    status: UserAccountStatus;
    last_login_at: string | null;
  }>;
}

export interface ModuleResponseTier {
  id?: number;
  successes: number;
  successLabel: string;
  title: string;
  description: string;
  telemetry?: string | null;
  notes?: string | null;
  trainerId?: number | null;
  isSecret?: boolean;
  isActive?: boolean;
}

export interface ModuleDefinitionEntry {
  moduleId: string;
  displayName: string;
  description: string;
  iconName?: string | null;
  category?: string | null;
  behaviorType?: string | null;
  config?: Record<string, any>;
  isEnabled: boolean;
  isSecret: boolean;
  sortOrder: number;
}

export interface MasterDexStatEntry {
  label: string;
  base: number | string;
  max?: number | string;
}

export interface MasterDexHpInfo {
  current?: number | string;
  max?: number | string;
  willCurrent?: number | string;
  willMax?: number | string;
  def?: number | string;
  spDef?: number | string;
}

export interface MasterDexSkillEntry {
  name: string;
  rank: number | string;
}

export interface MasterDexMoveEntry {
  name: string;
  type?: string;
  category?: string;
  accuracy?: string;
  damage?: string;
  effect?: string;
}

export type DexPokemonDetails = Pick<PokemonMember, 'name'> & Partial<Pick<PokemonMember,
  'name' | 'nickname' | 'species' | 'speciesId' | 'formName' | 'dexNumber' | 'types' | 'rank' | 'nature' | 'level' |
  'spriteUrl' | 'notes' | 'evolutionLine' | 'learnsetSummary' | 'stats' | 'attrLimits' | 'socialStats' |
  'skills' | 'moves' | 'abilities' | 'hpCurrent' | 'hpMax' | 'hpBase' | 'willCurrent' | 'willMax' |
  'willBase' | 'statusCondition' | 'size' | 'gender' | 'trainingPoints' | 'derived'>>;

export interface MasterDexTarget {
  authorizedDexLevel?: 1 | 2 | 3;
  currentHp?: number;
  speciesId?: number | null;
  speciesProfile?: PokemonSpeciesEntry;
  pokemonId?: number | null;
  pokemon?: DexPokemonDetails;
  pokemonName: string;
  dexNumber: string;
  variant?: string | null;
  contextNotes?: string | null;
  rankNature?: string | null;
  rank?: string | null;
  nature?: string | null;
  dexLevel: number;
  levelStatus?: string | null;
  sheetStats?: MasterDexStatEntry[];
  sheetHp?: MasterDexHpInfo | null;
  sheetSkills?: MasterDexSkillEntry[];
  sheetMoves?: MasterDexMoveEntry[];
  lastUpdated?: string;
}

export type MasterDataSource = 'cloudways_db';

export interface MagazzinoSilphItem {
  id: string;
  dbId?: number;
  itemId?: number | null;
  name: string;
  category: string;
  reparto: string;
  scortaIniziale: number;
  impiego: string;
  description: string;
  effect: string;
  imageUrl?: string | null;
  cost?: string | null;
  isAvailable?: boolean;
  maxLimitPerTrainer?: number | null;
  notes?: string | null;
  matchedFromEncyclopedia?: boolean;
  isFromCatalog?: boolean;
}

export interface MasterEncyclopediasData {
  species?: PokemonSpeciesEntry[];
  items?: Array<{
    id: string;
    dbId?: number;
    name: string;
    category: string;
    description: string;
    effect?: string;
    cost?: string;
    imageUrl?: string;
    isHealingItem?: boolean;
    defaultMaxUses?: number | null;
    isConsumable?: boolean;
    isStackable?: boolean;
    healingUnits?: number | null;
    specialProperties?: string | null;
    isCustom?: boolean;
    isFromCatalog?: boolean;
  }>;
  warehouse?: MagazzinoSilphItem[];
  mensa?: MensaItemEntry[];
  moves?: Array<{
    id: string;
    dbId?: number;
    name: string;
    nameEn?: string;
    type: string;
    category: string;
    power?: number | string;
    accuracy?: number | string;
    pp?: number;
    priority?: number;
    accuracyStat?: string;
    accuracySkill?: string;
    accuracyFormula?: string;
    accuracyPenalty?: string | null;
    reaction?: string | null;
    moveGroup?: string | null;
    sourcePage?: string | null;
    damageStat?: string;
    damageFormula?: string;
    target?: string;
    effect: string;
    description?: string;
    properties?: string;
    comments?: string;
  }>;
  movePropertyNotes?: MovePropertyNoteEntry[];
  abilities?: Array<{
    id: string;
    dbId?: number;
    name: string;
    nameEn?: string;
    type: string;
    trigger: string;
    description: string;
    mechanicalEffects?: string | null;
    sourcePage?: string | null;
    isCustom?: boolean;
  }>;
  source: MasterDataSource;
  lastUpdated?: string;
  tabsConnected: {
    items: boolean;
    warehouse: boolean;
    mensa: boolean;
    moves: boolean;
    abilities: boolean;
  };
}

export interface PokemonNatureEntry {
  id: number;
  name: string;
  nameEn: string;
  temperament: string;
  description: string;
}

export interface PokemonSpeciesEntry {
  categoryIt?: string | null;
  pokedexDescriptionIt?: string | null;
  pokedexDescriptionSource?: string | null;
  cryAudioUrl?: string | null;
  pokeapiPokemonId?: number | null;
  id: number;
  dexNumber: string;
  name: string;
  formName?: string | null;
  catalogName?: string | null;
  heightM?: number | null;
  weightKg?: number | null;
  gen: number;
  types: string[];
  baseHp?: number | null;
  baseStats?: Record<string, any>;
  attrLimits?: Record<string, any>;
  socialBase?: Record<string, any>;
  abilities?: string[];
  learnset?: Array<Record<string, any> | string>;
  evolution?: Record<string, any>;
  spriteUrl?: string | null;
  isCustom?: boolean;
  notes?: string | null;
}

export interface MovePropertyNoteEntry {
  id?: number;
  key: string;
  label: string;
  comment: string;
  notes?: string | null;
}

export interface MensaItemEntry {
  id: string;
  itemId?: number | null;
  dbId?: number;
  name: string;
  category: string;
  cost?: string | null;
  scorta?: number | null;
  description: string;
  effect: string;
  imageUrl?: string | null;
  available: boolean;
  dailyLimit?: number | null;
  notes?: string | null;
}

export interface WarehouseItemEntry {
  id: string;
  dbId?: number;
  itemId?: number | null;
  name: string;
  category: string;
  reparto: string;
  scortaIniziale: number;
  impiego: string;
  description: string;
  effect: string;
  imageUrl?: string | null;
  cost?: string | null;
  isAvailable: boolean;
  maxLimitPerTrainer?: number | null;
  notes?: string | null;
}

export interface CampaignConfigEntry {
  campaignName: string;
  archiveFolderId?: string | null;
  dataMode: 'db_only' | 'hybrid';
  migrationCompletedAt?: string | null;
  settings?: Record<string, any>;
  updatedByEmail?: string | null;
  updatedAt?: string | null;
}

export interface LocationLootEntry {
  id: number;
  location_id: number;
  item_id: number | null;
  item_name: string;
  quantity: number;
  rarity: string | null;
  notes: string | null;
  is_collected: number | boolean;
  collected_by_trainer_id?: number | null;
  collected_by_name?: string | null;
  collected_at?: string | null;
}

export interface LocationEntry {
  id: number;
  slug: string;
  name: string;
  region_label: string | null;
  description: string | null;
  map_image_url: string | null;
  camera_image_url: string | null;
  radar_notes: string | null;
  is_published: number | boolean;
  is_secret: number | boolean;
  sort_order: number;
  loot: LocationLootEntry[];
}

export interface PeerTrainerSummary {
  id: number;
  trnrCode: string;
  name: string;
  trainerType: TrainerType;
  rank: string | null;
  imageUrl: string | null;
}

export interface ComMessageEntry {
  id: number;
  channel: string;
  sender_trainer_id: number | null;
  recipient_trainer_id: number | null;
  recipient_is_base: number | boolean;
  recipient_name: string | null;
  sender_name: string;
  message: string;
  is_master_broadcast: number | boolean;
  recipient_has_read?: number | boolean;
  created_at: string;
}

export interface ComUnreadCounts {
  base: number;
  direct: number;
}

export interface AdminUserRow {
  id: number;
  google_sub: string | null;
  email: string;
  display_name: string | null;
  avatar_url: string | null;
  role: UserRole;
  status: UserAccountStatus;
  trainer_id: number | null;
  access_note: string | null;
  invited_by_email: string | null;
  last_login_at: string | null;
  created_at: string;
  trnr_code: string | null;
  trainer_name: string | null;
}

export interface AdminTrainerListRow {
  id: number;
  trnr_code: string;
  name: string;
  trainer_type: TrainerType;
  age: string | null;
  rank_label: string | null;
  nature: string | null;
  image_url: string | null;
  hp_current: number;
  hp_max: number;
  will_current: number;
  will_max: number;
  pokedollars: number;
  is_archived: number | boolean;
  team_count: number;
  reserve_count: number;
  inventory_count: number;
  dex_caught_count: number;
  linked_emails: string | null;
  // 1 per gli allenatori residui (riga trainers senza scheda: residui di eliminazioni parziali).
  residual?: number;
}

export interface OperationLogEntry {
  id: number;
  actor_user_id: number | null;
  actor_email: string | null;
  actor_role: string | null;
  action: string;
  entity_type: string | null;
  entity_id: string | null;
  details_json: string | null;
  created_at: string;
}

export interface UploadedMediaAsset {
  id: number;
  kind: string;
  url: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  storagePath: string;
}
