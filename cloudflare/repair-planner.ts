/**
 * Pure TypeScript planners for Secondary Activity Repair (3.02).
 *
 * Ports:
 * - public/api/campaign_activity_repair.php
 * - public/api/campaign_activity_repair_api.php
 * - public/api/campaign_activity_repair_guard.php
 *
 * Purity contract:
 * - No D1, R2, network, filesystem, RNG, or clock access.
 * - Never mutates caller-supplied objects.
 */

import {
  MAX_REPAIR_COST_UT,
  MAX_REPAIR_REVISION,
  MIN_REPAIR_COST_UT,
  REPAIR_ERRORS,
  type RepairActionSpec,
  type RepairErrorKey,
  type RepairErrorResult,
  type RepairOutcome,
  type RepairReconcileDecision,
  type RepairRouteCapability,
} from './repair-types.ts';

function failRepair(code:RepairErrorKey):RepairErrorResult{
  const [status,message]=REPAIR_ERRORS[code];
  return {ok:false,status,code,message};
}

function isPlainObject(value:unknown):value is Record<string,unknown>{
  return value!==null&&typeof value==='object'&&!Array.isArray(value);
}

function isPositiveInt(value:unknown):value is number{
  return typeof value==='number'&&Number.isInteger(value)&&value>=1&&value<=MAX_REPAIR_COST_UT;
}

function isPositiveIdString(value:unknown):value is string{
  return typeof value==='string'&&/^[1-9]\d*$/.test(value);
}

function hasOnlyKeys(obj:Record<string,unknown>,allowed:ReadonlySet<string>):boolean{
  return Object.keys(obj).every((k)=>allowed.has(k));
}

/**
 * Pure port of pokelar_as_repair_route (campaign_activity_repair_api.php:4-11).
 */
export function classifyRepairRoute(method:string,route:string):RepairRouteCapability|null{
  if(method==='GET'&&route==='/activities/repair')return 'read';
  if(method==='GET'&&route==='/admin/activities/repair')return 'master_read';
  if(method==='POST'&&(route==='/activities/repair/preview'||route==='/activities/repair/start'))return 'trainer_write';
  if(method==='PUT'&&route==='/admin/activities/repair/config')return 'master_write';
  if(method==='POST'&&(route==='/admin/activities/repair/finish'||route==='/admin/activities/repair/reconcile'))return 'master_write';
  return null;
}

const CONFIG_ALLOWED_KEYS=new Set(['entityId','costUT','enabled','expectedRevision']);
const PREPARE_ALLOWED_KEYS=new Set([
  'day',
  'windowRevision',
  'budgetRevision',
  'entityId',
  'entityRevision',
  'repairRevision',
  'positionRevision',
  'inventoryId',
  'roll',
  'machineValues',
  'circuitOverrides',
]);
const FINISH_ALLOWED_KEYS=new Set(['revision','effects','consume','install','outcome']);
const PREVIEW_ACTION_FIELDS=['label','mode','quantity','pool','formula'] as const;

/**
 * Pure port of PUT /admin/activities/repair/config input validation
 * (campaign_activity_repair_api.php:63-66).
 */
export function validateRepairConfigInput(body:unknown):
  |RepairErrorResult
  |{
    ok:true;
    entityId:number;
    costUT:number;
    enabled:boolean;
    expectedRevision:string|null;
  }{
  if(!isPlainObject(body)||!hasOnlyKeys(body,CONFIG_ALLOWED_KEYS)){
    return failRepair('invalidConfig');
  }
  const {entityId,costUT,enabled,expectedRevision}=body;
  if(
    !isPositiveInt(entityId)
    ||typeof costUT!=='number'
    ||!Number.isInteger(costUT)
    ||typeof enabled!=='boolean'
    ||!Object.prototype.hasOwnProperty.call(body,'expectedRevision')
    ||(expectedRevision!==null&&typeof expectedRevision!=='string')
  ){
    return failRepair('invalidConfig');
  }
  return {ok:true,entityId,costUT,enabled,expectedRevision};
}

/**
 * Pure port of pokelar_as_repair_configure state checks
 * (campaign_activity_repair.php:27-39).
 */
export function planRepairConfigChange(opts:{
  ready:boolean;
  campaignStatus:string;
  costUT:number;
  enabled:boolean;
  expectedRevision:string|null;
  entityCategory:string|null;
  hasRepairInteraction:boolean;
  existingRevision:number|string|null;
}):
  |RepairErrorResult
  |{ok:true;nextRevision:string;costUT:number;enabled:0|1;auditAction:'as.repair.configure'}{
  if(!opts.ready||opts.campaignStatus!=='active'){
    return failRepair('repairsUnavailable');
  }
  if(!Number.isInteger(opts.costUT)||opts.costUT<MIN_REPAIR_COST_UT||opts.costUT>MAX_REPAIR_COST_UT){
    return failRepair('invalidCost');
  }
  if(opts.entityCategory!=='machine'||!opts.hasRepairInteraction){
    return failRepair('entityRepairMissing');
  }
  const oldRev=opts.existingRevision===null?null:String(opts.existingRevision);
  if(oldRev===null?opts.expectedRevision!==null:oldRev!==opts.expectedRevision){
    return failRepair('configModified');
  }
  const nextRevision=oldRev===null?'1':String(Number(oldRev)+1);
  return {
    ok:true,
    nextRevision,
    costUT:opts.costUT,
    enabled:opts.enabled?1:0,
    auditAction:'as.repair.configure',
  };
}

/**
 * Pure port of POST envelope validation in pokelar_as_repair_api
 * (campaign_activity_repair_api.php:67-77).
 */
export function validateRepairApiBody(opts:{
  route:string;
  master:boolean;
  body:unknown;
}):
  |RepairErrorResult
  |{
    ok:true;
    preview:boolean;
    requestKey:string|null;
    sessionId:string|null;
    command:Record<string,unknown>;
  }{
  const {route,master,body}=opts;
  const preview=route==='/activities/repair/preview';
  const allowed=new Set(
    preview
      ?['command']
      :master
        ?['requestKey','sessionId','command']
        :['requestKey','command'],
  );
  if(!isPlainObject(body)||!hasOnlyKeys(body,allowed)||!isPlainObject(body.command)){
    return failRepair('invalidRequest');
  }
  if(!preview&&typeof body.requestKey!=='string'){
    return failRepair('invalidRequest');
  }
  let sessionId:string|null=null;
  if(master&&!preview){
    if(!isPositiveIdString(body.sessionId)){
      return failRepair('invalidSession');
    }
    sessionId=body.sessionId;
  }
  return {
    ok:true,
    preview,
    requestKey:preview?null:(body.requestKey as string),
    sessionId,
    command:body.command,
  };
}

/**
 * Pure port of pokelar_as_repair_prepare + pokelar_as_repair_preview guards
 * (campaign_activity_repair.php:40-75).
 */
export function planRepairPrepare(opts:{
  ready:boolean;
  command:Record<string,unknown>;
  currentDay:number;
  windowEnabled:boolean;
  windowRevision:number|string;
  budgetEnabled:boolean;
  budgetRevision:number|string;
  remainingUT:number;
  configCostUT:number|null;
  configEnabled:boolean;
  configRevision:number|string|null;
  entityCategory:string|null;
  entityHasPoi:boolean;
  entityRevision:number|null;
  machineOperational:boolean;
  action:RepairActionSpec|null;
  interactionAllowed:boolean;
  presenceAccessible:boolean;
  positionRevision:number|null;
  hasPendingAttempt:boolean;
  checkBudgetAndDay:boolean;
}):
  |RepairErrorResult
  |{
    ok:true;
    entityId:number;
    costUT:number;
    requiresDevice:true;
    inventoryId:number|null;
    previewAction:Record<string,unknown>;
  }{
  if(!opts.ready){
    return failRepair('repairsNotInitialized');
  }
  const cmd=opts.command;
  if(opts.checkBudgetAndDay){
    if(typeof cmd.day!=='number'||!Number.isInteger(cmd.day)||cmd.day<0){
      return failRepair('invalidDay');
    }
    if(cmd.day!==opts.currentDay){
      return failRepair('contextModified');
    }
    if(!opts.windowEnabled||!opts.budgetEnabled){
      return failRepair('activitiesClosed');
    }
    if(
      String(cmd.windowRevision??'')!==String(opts.windowRevision)
      ||String(cmd.budgetRevision??'')!==String(opts.budgetRevision)
    ){
      return failRepair('contextModified');
    }
  }
  if(
    !hasOnlyKeys(cmd,PREPARE_ALLOWED_KEYS)
    ||typeof cmd.repairRevision!=='string'
    ||typeof cmd.entityRevision!=='number'
    ||!Number.isInteger(cmd.entityRevision)
    ||typeof cmd.positionRevision!=='number'
    ||!Number.isInteger(cmd.positionRevision)
    ||!isPositiveInt(cmd.entityId)
  ){
    return failRepair('invalidRepair');
  }
  if(
    opts.configCostUT===null
    ||!opts.configEnabled
    ||opts.configRevision===null
    ||String(opts.configRevision)!==cmd.repairRevision
  ){
    return failRepair('repairUnavailable');
  }
  if(
    opts.entityCategory!=='machine'
    ||!opts.entityHasPoi
    ||opts.entityRevision!==cmd.entityRevision
    ||opts.machineOperational
  ){
    return failRepair('machineNotRepairable');
  }
  if(!opts.action||!opts.interactionAllowed){
    return failRepair('interactionUnavailable');
  }
  if(!opts.presenceAccessible){
    return failRepair('stationNotAccessible');
  }
  if(opts.positionRevision!==cmd.positionRevision){
    return failRepair('positionModified');
  }
  if(opts.hasPendingAttempt){
    return failRepair('attemptAlreadyOpen');
  }

  let inventoryId:number|null=null;
  const requiresItem=opts.action.itemId!==undefined&&opts.action.itemId!==null;
  const hasInventoryId=Object.prototype.hasOwnProperty.call(cmd,'inventoryId')&&cmd.inventoryId!==undefined;
  if(requiresItem){
    if(!isPositiveInt(cmd.inventoryId)){
      return failRepair('invalidRepair');
    }
    inventoryId=cmd.inventoryId;
  }else if(hasInventoryId){
    return failRepair('componentNotRequired');
  }

  if(opts.checkBudgetAndDay&&opts.configCostUT>opts.remainingUT){
    return failRepair('insufficientUt');
  }

  const previewAction:Record<string,unknown>={};
  for(const field of PREVIEW_ACTION_FIELDS){
    if(Object.prototype.hasOwnProperty.call(opts.action,field)){
      previewAction[field]=opts.action[field];
    }
  }
  return {
    ok:true,
    entityId:cmd.entityId,
    costUT:opts.configCostUT,
    requiresDevice:true,
    inventoryId,
    previewAction,
  };
}

/**
 * Pure port of pokelar_as_repair_finish validation and receipt shaping
 * (campaign_activity_repair.php:100-131).
 */
export function planRepairFinish(opts:{
  ready:boolean;
  campaignStatus:string;
  command:Record<string,unknown>;
  operationExists:boolean;
  operationStatus:string;
  lastStepStatus:string;
  lastStepNo:number;
  controlBlocked:boolean;
  attemptStatus:string;
  participantDebitUT:number;
  operationCostUT:number;
  entityOperationId:number;
  entityId:number;
  resolvedResult:unknown;
}):
  |RepairErrorResult
  |{
    ok:true;
    nextStatus:'succeeded'|'failed';
    nextStepNo:number;
    outcome:RepairOutcome;
    resolvePayload:Record<string,unknown>;
    receiptResult:{
      entityOperationId:number;
      entityId:number;
      phase:'complete';
      result:unknown;
      outcome:RepairOutcome;
    };
  }{
  if(!opts.ready||opts.campaignStatus!=='active'){
    return failRepair('repairsUnavailable');
  }
  const cmd=opts.command;
  if(
    !hasOnlyKeys(cmd,FINISH_ALLOWED_KEYS)
    ||typeof cmd.revision!=='number'
    ||!Number.isInteger(cmd.revision)
    ||cmd.revision<0
    ||cmd.revision>=MAX_REPAIR_REVISION
    ||(cmd.outcome!=='success'&&cmd.outcome!=='failure')
  ){
    return failRepair('invalidDecision');
  }
  if(!opts.operationExists){
    return failRepair('repairNotFound');
  }
  if(
    opts.operationStatus!=='started'
    ||opts.lastStepStatus!=='started'
    ||opts.lastStepNo!==cmd.revision
    ||opts.controlBlocked
  ){
    return failRepair('repairSuspendedOrModified');
  }
  if(opts.attemptStatus!=='pending'){
    return failRepair('attemptNeedsReconcile');
  }
  if(opts.participantDebitUT!==opts.operationCostUT){
    return failRepair('participationNeedsReconcile');
  }
  const resolvePayload:Record<string,unknown>={
    action:'resolve',
    id:opts.entityOperationId,
    decision:'approve',
  };
  for(const field of ['effects','consume','install','outcome'] as const){
    if(Object.prototype.hasOwnProperty.call(cmd,field)){
      resolvePayload[field]=cmd[field];
    }
  }
  const outcome=cmd.outcome as RepairOutcome;
  return {
    ok:true,
    nextStatus:outcome==='success'?'succeeded':'failed',
    nextStepNo:cmd.revision+1,
    outcome,
    resolvePayload,
    receiptResult:{
      entityOperationId:opts.entityOperationId,
      entityId:opts.entityId,
      phase:'complete',
      result:opts.resolvedResult,
      outcome,
    },
  };
}

/**
 * Pure port of pokelar_as_repair_reconcile callback predicate
 * (campaign_activity_repair.php:132-154).
 */
export function planRepairReconcile(opts:{
  operationKind:string;
  decision:RepairReconcileDecision;
  attemptStatus:string;
  actorContextMatches:boolean;
  actorAccessRevoked:boolean;
  entityHasPoi:boolean;
  entityRevisionMatches:boolean;
  puzzleAccessible:boolean;
}):{
  allowed:boolean;
  cancelEntityOperation:boolean;
}{
  if(opts.operationKind!=='repair'){
    return {allowed:false,cancelEntityOperation:false};
  }
  if(opts.decision.action==='resume'){
    if(opts.attemptStatus!=='pending'||!opts.actorContextMatches||!opts.puzzleAccessible){
      return {allowed:false,cancelEntityOperation:false};
    }
    return {allowed:true,cancelEntityOperation:false};
  }
  const reason=opts.decision.reason;
  if(reason==='access_revoked'){
    if(!opts.actorAccessRevoked&&opts.actorContextMatches){
      return {allowed:false,cancelEntityOperation:false};
    }
  }else if(reason==='domain_impossible'){
    if(opts.entityHasPoi&&opts.entityRevisionMatches){
      return {allowed:false,cancelEntityOperation:false};
    }
  }else if(reason!=='device_zero'){
    return {allowed:false,cancelEntityOperation:false};
  }
  if(opts.attemptStatus==='cancelled'){
    return {allowed:true,cancelEntityOperation:false};
  }
  if(opts.attemptStatus!=='pending'){
    return {allowed:false,cancelEntityOperation:false};
  }
  return {allowed:true,cancelEntityOperation:true};
}

/**
 * Pure port of pokelar_as_repair_puzzle_guard (campaign_activity_repair_guard.php:9-15).
 */
export function checkRepairPuzzleGuard(opts:{
  linked:boolean;
  operationStatus?:string;
  hasControl?:boolean;
  controlBlocked?:boolean;
}):{ok:true}|RepairErrorResult{
  if(!opts.linked)return {ok:true};
  if(opts.operationStatus!=='started'||!opts.hasControl||opts.controlBlocked){
    return failRepair('repairSuspendedOrClosed');
  }
  return {ok:true};
}

/**
 * Pure port of pokelar_as_repair_start_guard (campaign_activity_repair_guard.php:16-23).
 */
export function checkRepairStartGuard(opts:{
  openOperationId:string|null;
  openOperationKind:string|null;
  authorizedOperationId:string|null;
}):{ok:true}|RepairErrorResult{
  if(opts.openOperationId!==null){
    if(opts.authorizedOperationId!==opts.openOperationId||opts.openOperationKind!=='repair'){
      return failRepair('trainerBusyInActivities');
    }
    return {ok:true};
  }
  if(opts.authorizedOperationId!==null){
    return failRepair('repairNeedsReconcile');
  }
  return {ok:true};
}
