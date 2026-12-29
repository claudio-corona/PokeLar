// Shared types and contracts for the Pokémon Training (S01) port.
// Mirrors the PHP/MariaDB subsystem in public/api/campaign_activity_*.php and
// the D1 schema of migrations/0075_training.sql. Backend-only: no UI impact.

// ── Enums (TEXT+CHECK in D1) ────────────────────────────────────────────────

export type TrainingOperationKind = 'crafting' | 'foraging' | 'repair' | 'pokemon_training';
export type TrainingOperationStatus = 'started' | 'succeeded' | 'failed';
export type TrainingEntryStatus = 'requested' | 'approved' | 'declined' | 'started';
export type TrainingParticipantRole = 'principal' | 'helper';
export type TrainingInterruption = 'device_zero' | 'access_revoked' | 'domain_impossible';
export type TrainingObedience = 'none' | 'low' | 'high';
export type TrainingRollPhase = 'pokemon' | 'trainer' | 'failed' | 'complete';
export type TrainingRollMode = 'digital' | 'manual' | 'successes';

// ── Row shapes (migration 0075) ─────────────────────────────────────────────

export type AsOperationRow = {
  id: string;
  campaign: string;
  trainer: number;
  canonical_day: number;
  actor: string;
  request_key: string;
  payload_hash: string;
  kind: TrainingOperationKind;
  status: TrainingOperationStatus;
  cost_ut: number;
  result_json: string | null;
  created_at: string;
};

export type AsParticipantRow = {
  campaign: string;
  operation: string;
  canonical_day: number;
  trainer: number;
  participation_role: TrainingParticipantRole;
  debit_ut: number;
  open_trainer: number | null;
};

export type AsSessionStepRow = {
  campaign: string;
  operation: string;
  canonical_day: number;
  step_no: number;
  actor: string;
  request_key: string;
  payload_hash: string;
  status: TrainingOperationStatus;
  result_json: string;
  created_at: string;
};

export type AsSessionControlRow = {
  campaign: string;
  operation: string;
  canonical_day: number;
  execution_day: number;
  window_revision: number;
  budget_revision: number;
  requires_device: number;
  interruption: TrainingInterruption | null;
};

export type AsTrainingBatchRow = {
  id: string;
  campaign: string;
  trainer: number;
  actor: string;
  context_revision: string;
  canonical_day: number;
  request_key: string;
  payload_hash: string;
  description: string;
};

export type AsTrainingEntryRow = {
  id: string;
  campaign: string;
  batch: string;
  pokemon: number;
  canonical_day: number;
  status: TrainingEntryStatus;
  revision: number;
  approval_json: string | null;
  charged_day: number | null;
  operation: string | null;
};

// ── Approval / test contracts (decide) ──────────────────────────────────────

export type TrainingTest = {
  attribute: string;
  skill: string;
  modifier: number;
};

export type TrainingApproval = {
  activity: string;
  difficulty: number;
  pokemonTest: TrainingTest;
  trainerTest: TrainingTest;
};

// ── Request / decide contracts ──────────────────────────────────────────────

export type TrainingBatchEntry = {
  id: string;
  pokemonId: number;
  status: TrainingEntryStatus;
  revision: string;
  operationId: string | null;
};

export type TrainingBatchView = {
  ok: true;
  id: string;
  entries: TrainingBatchEntry[];
};

export type TrainingDecision = {
  ok: true;
  id: string;
  status: 'approved' | 'declined';
  revision: string;
};

// ── Roll / session state (persisted in as_session_steps.result_json) ────────

export type TrainingWillRecovery = {
  before: number;
  after: number;
  recovered: number;
  day: number;
};

export type TrainingWillSnapshot = {
  before: number;
  after: number;
  spent: number;
  automatic: number;
  protected: boolean;
  pokemonId: number | null;
  trainerId: number;
};

export type TrainingRollRecord = {
  mode: TrainingRollMode;
  dice: number[] | null;
  successes: number;
  phase: TrainingRollPhase;
  attempt: number;
  pool: number;
  rawSuccesses?: number;
  automatic?: number;
  willFate?: boolean;
  will?: Record<string, unknown>;
};

export type TrainingSessionState = {
  pokemonId: number;
  activity: string;
  difficulty: number;
  phase: TrainingRollPhase;
  attempt: number;
  test: TrainingTest;
  pool: number;
  rolls: TrainingRollRecord[];
  reducedAward: boolean;
  earned: number;
  willRecovery?: { pokemon?: TrainingWillRecovery; trainer?: TrainingWillRecovery };
};

// ── API response shapes ─────────────────────────────────────────────────────

export type SessionProjection = {
  ok: true;
  id: string;
  kind: TrainingOperationKind;
  day: number;
  costUT: number;
  revision: number;
  status: TrainingOperationStatus;
  result: unknown;
};

export type TrainingDecisionResult = {
  ok: true;
  id: string;
  status: TrainingEntryStatus;
  revision: string;
};

export type TrainingStartResult = {
  costUT: number;
  requiresDevice: false;
  entry: AsTrainingEntryRow;
  approval: TrainingApproval;
  pool: number;
  obedience: TrainingObedience | null;
};

export type TrainingRollResult = {
  status: TrainingOperationStatus;
  result: TrainingSessionState;
};

// ── Request bodies (exact PHP key sets) ─────────────────────────────────────

export type TrainingRequestCommand = {
  pokemonIds: number[];
  description: string;
  day: number;
  windowRevision: string;
  budgetRevision: string;
};

export type TrainingStartCommand = {
  day: number;
  windowRevision: string;
  budgetRevision: string;
  entryId: string;
  entryRevision: string;
};

export type TrainingRollCommand = {
  revision: number;
  windowRevision: string;
  phase: TrainingRollPhase;
  attempt: number;
  mode: TrainingRollMode;
  evidence: number | number[] | null;
  pushFate?: boolean;
};

export type TrainingReconcileCommand = {
  action: 'resume' | 'force_close';
  reason?: string;
  note: string;
  revision: number;
};

export type TrainingRequestBody =
  | { kind: 'request'; requestKey: string; command: TrainingRequestCommand }
  | { kind: 'start'; requestKey: string; command: TrainingStartCommand }
  | { kind: 'roll'; requestKey: string; sessionId: string; command: TrainingRollCommand }
  | { kind: 'decide'; entryId: string; revision: string; approval: TrainingApproval | null }
  | { kind: 'reconcile'; sessionId: string; requestKey: string; command: TrainingReconcileCommand };

// ── Limits (PHP parity) ─────────────────────────────────────────────────────

export const TRAINING_COST_UT = 2;
export const TRAINING_POINTS_MAX = 4294967295;
export const TRAINING_DESCRIPTION_MAX = 1000;
export const TRAINING_NOTE_MAX = 2000;
export const TRAINING_DIFFICULTY_MAX = 50;
export const TRAINING_MODIFIER_MAX = 50;
export const TRAINING_POOL_MAX = 50;
export const TRAINING_RECOVERY_POINTS = 2;
export const TRAINING_RANK_BONUS_THRESHOLD = 6;
export const TRAINING_RANK_BONUS = 2;

// ── Error strings (exact PHP messages; codes per campaign_http.php mapping) ─

export const TRAINING_ERRORS = {
  invalidRequest: [400, 'Richiesta allenamento non valida.'],
  invalidPokemon: [400, 'Pokémon non valido.'],
  duplicatePokemon: [400, 'Pokémon duplicato.'],
  requestUsed: [409, 'Richiesta già utilizzata.'],
  activitiesClosed: [403, 'Attività chiuse.'],
  contextChanged: [409, 'Budget o contesto modificato.'],
  invalidTest: [400, 'Prova non valida.'],
  invalidReserve: [409, 'Riserva non valida.'],
  entryChanged: [409, 'Richiesta modificata.'],
  invalidChallenge: [400, 'Sfida non valida.'],
  invalidTraining: [400, 'Allenamento non valido.'],
  entryUnavailable: [404, 'Richiesta non disponibile.'],
  authorizationStale: [409, 'Autorizzazione non più valida.'],
  pokemonAbsent: [409, 'Pokémon non presente.'],
  pokemonBusy: [409, 'Pokémon già allenato o impegnato.'],
  sessionUnavailable: [404, 'Sessione non disponibile.'],
  sessionReconcile: [409, 'Sessione da riconciliare.'],
  phaseChanged: [409, 'Fase modificata.'],
  reserveChanged: [409, 'Riserva modificata: riconciliazione Master necessaria.'],
  authorizationChanged: [409, 'Autorizzazione cambiata.'],
  pointsOutOfRange: [409, 'Saldo TP fuori intervallo.'],
  campaignUnavailable: [403, 'Campagna non disponibile.'],
  invalidDecision: [400, 'Decisione non valida.'],
  invalidBody: [400, 'Richiesta non valida.'],
  invalidSession: [400, 'Sessione non valida.'],
  invalidRequestKey: [400, 'Identificativo attività non valido.'],
  trainerBusy: [409, 'Allenatore già impegnato.'],
  willInsufficient: [409, 'Volontà insufficiente.'],
  budgetChanged: [409, 'Budget modificato.'],
  obedienceUndefined: [409, 'Rango non definito o disobbedienza estrema.'],
  skillNotAllowed: [409, 'Scegli l’attributo e la Skill previsti per la prova.'],
  fateUnavailable: [409, 'Pushing Fate non è disponibile per i Chance Dice.'],
  pokemonUnavailable: [404, 'Pokémon non disponibile.'],
  trainerUnavailable: [404, 'Allenatore non disponibile.'],
  readOnly: [403, 'Campagna in sola lettura.'],
  dayChanged: [409, 'Giorno cambiato o non impostato.'],
  ledgerReconcile: [409, 'Registro UT da riconciliare.'],
  willUnavailable: [409, 'Volontà non disponibile.'],
  invalidContext: [400, 'Contesto non valido.'],
  secondaryClosed: [403, 'Attività Secondarie chiuse.'],
  insufficientUT: [409, 'UT insufficienti.'],
  invalidSessionContext: [400, 'Contesto sessione non valido.'],
  sessionTerminated: [409, 'Sessione terminata o modificata.'],
  sessionSuspended: [409, 'Sessione sospesa: riconciliazione Master necessaria.'],
  sessionSuspendedSoft: [403, 'Sessione sospesa.'],
  windowChanged: [409, 'Finestra modificata.'],
  participationReconcile: [409, 'Partecipazione da riconciliare.'],
  reconcileUnavailable: [403, 'Riconciliazione non disponibile.'],
  invalidMasterDecision: [400, 'Decisione Master non valida.'],
  batteryNotRecorded: [409, 'Interruzione batteria non registrata.'],
  canonicalNotConfirmed: [409, 'Condizione canonica non confermata.'],
  trainerInBattle: [409, 'Partecipante impegnato in combattimento.'],
  sceneBattleCheck: [409, 'Scena di combattimento da verificare.'],
  sessionNotInitialized: [503, 'Sessioni non inizializzate.'],
  trainingNotInitialized: [503, 'Allenamento non ancora inizializzato.'],
  controlReconcile: [409, 'Controllo sessioni da riconciliare.'],
  sessionAuthMissing: [409, 'Autorizzazione sessione mancante.'],
  sessionNotResumable: [409, 'Sessione non riprendibile.'],
  interruptionMismatch: [409, 'Causa di interruzione non corrispondente.'],
  windowUnavailable: [403, 'Finestra non disponibile.'],
  invalidFate: [400, 'Pushing Fate non valido.'],
  operationUnavailable: [404, 'Operazione non disponibile.'],
  accessDenied: [403, 'Accesso non disponibile.'],
  campaignMissing: [404, 'Campagna non disponibile.'],
  invalidClock: [409, 'Clock non valido.'],
  sessionContextChanged: [409, 'Contesto modificato.'],
  commandNotNormalized: [400, 'Comando attività non normalizzato.'],
  deviceUnavailable: [403, 'Dispositivo non disponibile.'],
  deviceOff: [403, 'PokéLar spento o non disponibile.'],
} as const;