import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {migrate} from './schema.mjs';
import {
  checkRepairPuzzleGuard,
  checkRepairStartGuard,
  classifyRepairRoute,
  planRepairConfigChange,
  planRepairFinish,
  planRepairPrepare,
  planRepairReconcile,
  validateRepairApiBody,
  validateRepairConfigInput,
} from './repair-planner.ts';

// 1. Verify migration 0082_repair.sql applies cleanly with FKs enabled in SQLite.
const db=new DatabaseSync(':memory:');
migrate(db);
assert.equal(db.prepare('PRAGMA foreign_key_check').get(),undefined);
const tables=db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('as_repair_config','as_repair_links') ORDER BY name").all().map(r=>r.name);
assert.deepEqual(tables,['as_repair_config','as_repair_links']);
assert.throws(()=>{
  db.prepare("INSERT INTO as_repair_config(campaign,entity_id,cost_ut,enabled,revision) VALUES ('missing',1,0,0,1)").run();
});
db.close();

// 2. Route classification matches PHP repair API.
assert.equal(classifyRepairRoute('GET','/activities/repair'),'read');
assert.equal(classifyRepairRoute('GET','/admin/activities/repair'),'master_read');
assert.equal(classifyRepairRoute('POST','/activities/repair/preview'),'trainer_write');
assert.equal(classifyRepairRoute('POST','/activities/repair/start'),'trainer_write');
assert.equal(classifyRepairRoute('PUT','/admin/activities/repair/config'),'master_write');
assert.equal(classifyRepairRoute('POST','/admin/activities/repair/finish'),'master_write');
assert.equal(classifyRepairRoute('POST','/admin/activities/repair/reconcile'),'master_write');
assert.equal(classifyRepairRoute('DELETE','/admin/activities/repair/config'),null);

// 3. Config validation and revision conflict checks.
const cfgInput=validateRepairConfigInput({entityId:12,costUT:2,enabled:true,expectedRevision:null});
assert.equal(cfgInput.ok,true);
assert.equal(validateRepairConfigInput({entityId:12,costUT:2,enabled:true,expectedRevision:null,extra:1}).ok,false);
assert.deepEqual(
  planRepairConfigChange({
    ready:true,campaignStatus:'active',costUT:2,enabled:true,expectedRevision:null,
    entityCategory:'machine',hasRepairInteraction:true,existingRevision:null,
  }),
  {ok:true,nextRevision:'1',costUT:2,enabled:1,auditAction:'as.repair.configure'},
);
assert.equal(
  planRepairConfigChange({
    ready:true,campaignStatus:'active',costUT:2,enabled:true,expectedRevision:'1',
    entityCategory:'machine',hasRepairInteraction:true,existingRevision:2,
  }).code,
  'configModified',
);
assert.equal(
  planRepairConfigChange({
    ready:true,campaignStatus:'active',costUT:0,enabled:true,expectedRevision:null,
    entityCategory:'machine',hasRepairInteraction:true,existingRevision:null,
  }).code,
  'invalidCost',
);

// 4. API envelope validation.
assert.equal(validateRepairApiBody({route:'/activities/repair/preview',master:false,body:{command:{day:1}}}).ok,true);
assert.equal(validateRepairApiBody({route:'/activities/repair/preview',master:false,body:{requestKey:'k',command:{}}}).ok,false);
assert.equal(validateRepairApiBody({route:'/admin/activities/repair/finish',master:true,body:{requestKey:'k',sessionId:'0',command:{}}}).code,'invalidSession');
assert.equal(validateRepairApiBody({route:'/admin/activities/repair/finish',master:true,body:{requestKey:'k',sessionId:'42',command:{}}}).ok,true);

// 5. Prepare / preview guards & whitelisted action projection.
const prep=planRepairPrepare({
  ready:true,
  command:{day:3,windowRevision:1,budgetRevision:2,entityId:12,entityRevision:4,repairRevision:'1',positionRevision:7,inventoryId:99},
  currentDay:3,windowEnabled:true,windowRevision:1,budgetEnabled:true,budgetRevision:2,remainingUT:5,
  configCostUT:2,configEnabled:true,configRevision:'1',
  entityCategory:'machine',entityHasPoi:true,entityRevision:4,machineOperational:false,
  action:{label:'Ripara generatore',mode:'test',quantity:1,pool:4,formula:'dex+tech',itemId:50,secret:'drop'},
  interactionAllowed:true,presenceAccessible:true,positionRevision:7,hasPendingAttempt:false,checkBudgetAndDay:true,
});
assert.deepEqual(prep,{
  ok:true,
  entityId:12,
  costUT:2,
  requiresDevice:true,
  inventoryId:99,
  previewAction:{label:'Ripara generatore',mode:'test',quantity:1,pool:4,formula:'dex+tech'},
});
assert.equal(
  planRepairPrepare({
    ready:true,
    command:{day:3,windowRevision:1,budgetRevision:2,entityId:12,entityRevision:4,repairRevision:'1',positionRevision:7,inventoryId:99},
    currentDay:3,windowEnabled:true,windowRevision:1,budgetEnabled:true,budgetRevision:2,remainingUT:5,
    configCostUT:2,configEnabled:true,configRevision:'1',
    entityCategory:'machine',entityHasPoi:true,entityRevision:4,machineOperational:false,
    action:{label:'Ripara',mode:'test',itemId:null},
    interactionAllowed:true,presenceAccessible:true,positionRevision:7,hasPendingAttempt:false,checkBudgetAndDay:true,
  }).code,
  'componentNotRequired',
);

// 6. Finish planning & receipt shaping.
const fin=planRepairFinish({
  ready:true,campaignStatus:'active',
  command:{revision:1,outcome:'success',effects:['restore']},
  operationExists:true,operationStatus:'started',lastStepStatus:'started',lastStepNo:1,controlBlocked:false,
  attemptStatus:'pending',participantDebitUT:2,operationCostUT:2,entityOperationId:88,entityId:12,resolvedResult:{ok:true},
});
assert.deepEqual(fin,{
  ok:true,
  nextStatus:'succeeded',
  nextStepNo:2,
  outcome:'success',
  resolvePayload:{action:'resolve',id:88,decision:'approve',effects:['restore'],outcome:'success'},
  receiptResult:{entityOperationId:88,entityId:12,phase:'complete',result:{ok:true},outcome:'success'},
});
assert.equal(
  planRepairFinish({
    ready:true,campaignStatus:'active',
    command:{revision:1,outcome:'failure'},
    operationExists:true,operationStatus:'started',lastStepStatus:'started',lastStepNo:1,controlBlocked:false,
    attemptStatus:'pending',participantDebitUT:1,operationCostUT:2,entityOperationId:88,entityId:12,resolvedResult:null,
  }).code,
  'participationNeedsReconcile',
);

// 7. Reconcile predicate & guards.
assert.deepEqual(
  planRepairReconcile({
    operationKind:'repair',decision:{action:'resume'},attemptStatus:'pending',
    actorContextMatches:true,actorAccessRevoked:false,entityHasPoi:true,entityRevisionMatches:true,puzzleAccessible:true,
  }),
  {allowed:true,cancelEntityOperation:false},
);
assert.deepEqual(
  planRepairReconcile({
    operationKind:'repair',decision:{action:'cancel',reason:'device_zero'},attemptStatus:'pending',
    actorContextMatches:true,actorAccessRevoked:false,entityHasPoi:true,entityRevisionMatches:true,puzzleAccessible:true,
  }),
  {allowed:true,cancelEntityOperation:true},
);
assert.deepEqual(
  planRepairReconcile({
    operationKind:'repair',decision:{action:'cancel',reason:'domain_impossible'},attemptStatus:'pending',
    actorContextMatches:true,actorAccessRevoked:false,entityHasPoi:true,entityRevisionMatches:true,puzzleAccessible:true,
  }),
  {allowed:false,cancelEntityOperation:false},
);
assert.equal(checkRepairPuzzleGuard({linked:false}).ok,true);
assert.equal(checkRepairPuzzleGuard({linked:true,operationStatus:'started',hasControl:true,controlBlocked:true}).code,'repairSuspendedOrClosed');
assert.equal(checkRepairStartGuard({openOperationId:'10',openOperationKind:'crafting',authorizedOperationId:'10'}).code,'trainerBusyInActivities');
assert.equal(checkRepairStartGuard({openOperationId:'10',openOperationKind:'repair',authorizedOperationId:'10'}).ok,true);
assert.equal(checkRepairStartGuard({openOperationId:null,openOperationKind:null,authorizedOperationId:'10'}).code,'repairNeedsReconcile');

console.log('repair-planner.smoke: OK');
