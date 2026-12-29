// Shared types, limits, and exact PHP error contracts for Secondary Activity Repair (3.02).
// Mirrors public/api/campaign_activity_repair*.php and migrations/0082_repair.sql.

import type {TrainingInterruption} from './training-types.ts';

export const MIN_REPAIR_COST_UT=1;
export const MAX_REPAIR_COST_UT=2147483647;
export const MAX_REPAIR_REVISION=2147483647;

export type RepairRouteCapability=
  |'read'
  |'master_read'
  |'trainer_write'
  |'master_write';

export type RepairOutcome='success'|'failure';

export type RepairConfigRow={
  campaign:string;
  entity_id:number;
  cost_ut:number;
  enabled:0|1;
  revision:number;
};

export type RepairLinkRow={
  campaign:string;
  operation_id:string;
  canonical_day:number;
  entity_operation_id:number;
};

export type RepairErrorKey=keyof typeof REPAIR_ERRORS;

export const REPAIR_ERRORS={
  routeUnavailable:[404,'Operazione non disponibile.'],
  accessDenied:[403,'Accesso non disponibile.'],
  invalidConfig:[400,'Configurazione non valida.'],
  invalidRequest:[400,'Richiesta non valida.'],
  invalidSession:[400,'Sessione non valida.'],
  invalidCost:[400,'Costo non valido.'],
  invalidDay:[400,'Giorno non valido.'],
  invalidRepair:[400,'Riparazione non valida.'],
  invalidDecision:[400,'Decisione non valida.'],
  componentNotRequired:[400,'Componente non richiesto.'],
  repairsUnavailable:[409,'Riparazioni non disponibili.'],
  repairsNotInitialized:[503,'Riparazioni non inizializzate.'],
  entityRepairMissing:[409,'Riparazione non configurata nell’Entità.'],
  configModified:[409,'Configurazione modificata.'],
  repairUnavailable:[409,'Riparazione non disponibile.'],
  machineNotRepairable:[409,'Macchinario non riparabile o modificato.'],
  interactionUnavailable:[403,'Interazione non disponibile.'],
  stationNotAccessible:[403,'Postazione non accessibile.'],
  positionModified:[409,'Posizione modificata.'],
  attemptAlreadyOpen:[409,'Tentativo già aperto.'],
  activitiesClosed:[403,'Attività chiuse.'],
  contextModified:[409,'Contesto modificato.'],
  insufficientUt:[409,'UT insufficienti.'],
  repairNotFound:[404,'Riparazione non disponibile.'],
  requestAlreadyUsed:[409,'Richiesta già utilizzata.'],
  repairSuspendedOrModified:[409,'Riparazione sospesa o modificata.'],
  attemptNeedsReconcile:[409,'Tentativo da riconciliare.'],
  participationNeedsReconcile:[409,'Partecipazione da riconciliare.'],
  repairNeedsReconcile:[409,'Riparazione da riconciliare.'],
  repairSuspendedOrClosed:[409,'Riparazione sospesa o conclusa.'],
  trainerBusyInActivities:[409,'Allenatore impegnato nelle Attività Secondarie.'],
} as const satisfies Record<string,readonly [number,string]>;

export type RepairErrorResult={
  ok:false;
  status:number;
  code:RepairErrorKey;
  message:string;
};

export type RepairReconcileDecision={
  action:'resume'|'cancel';
  reason?:TrainingInterruption|string;
};

export type RepairActionSpec={
  label?:string;
  mode?:string;
  quantity?:number;
  pool?:number;
  formula?:string;
  itemId?:number|null;
  [key:string]:unknown;
};
