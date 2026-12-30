// Secondary Activity Repair (3.02) D1 backend.
// Reuses repair-planner.ts, repair-types.ts, training-catalog.ts, locations.ts,
// entity-actions.ts, entity-stock.ts, and entity-operations.ts with atomic D1 batches.

import {fail,hash,membershipSQL,type Member} from './auth.ts';
import {activityDay} from './activity-day.ts';
import {canonicalActivityCommandJson,isValidActivityRequestKey} from './battle-activity-operations-helpers.ts';
import type {Entity} from './entities.ts';
import {poweredDevice,trainerActions,hostedPokemon} from './entity-actions.ts';
import {
  isMachineOperational,
  livePuzzle,
  prepareEntityRepairResolve,
  prepareEntityRepairStart,
  type EntityOperationRow,
} from './entity-operations.ts';
import {entityComponents} from './entity-stock.ts';
import {bag} from './inventory.ts';
import {interactionScene,trainerInBattle} from './locations.ts';
import {
  planRepairConfigChange,
  planRepairFinish,
  planRepairPrepare,
  planRepairReconcile,
  validateRepairApiBody,
  validateRepairConfigInput,
} from './repair-planner.ts';
import {REPAIR_ERRORS,type RepairErrorKey,type RepairErrorResult} from './repair-types.ts';
import {controlBlocked,dayFromHour,trainingBudget,trainingWindow} from './training-catalog.ts';
import {TRAINING_NOTE_MAX,type AsOperationRow,type AsSessionControlRow,type AsSessionStepRow} from './training-types.ts';

type RootRow={status:string;hour:number|null};
type RepairConfigDbRow={entity_id:number;cost_ut:number;enabled:0|1;revision:number};
type RepairSessionDbRow=AsOperationRow&{
  attempt_id:number;
  attempt_status:string;
  attempt_result:string|null;
  entity_id:number;
  requester:string;
  trainer_name:string;
  poi_id:number|null;
  entity_config:string;
};

function repairErr(key:RepairErrorKey):never{
  const [status,message]=REPAIR_ERRORS[key];
  return fail(status,key.toUpperCase(),message);
}

function unwrap<T extends {ok:true}|RepairErrorResult>(result:T):Exclude<T,RepairErrorResult>{
  if(!result.ok)fail(result.status,result.code.toUpperCase(),result.message);
  return result as Exclude<T,RepairErrorResult>;
}

// Positive 62-bit decimal string matching both repair-planner.isPositiveIdString
// (/^[1-9]\d*$/) and training.camUint (<= uint64 max).
function newNumericSessionId():string{
  const words=crypto.getRandomValues(new Uint32Array(2));
  const val=((BigInt(words[0]&0x3fffffff)<<32n)|BigInt(words[1]))|1n;
  return val.toString();
}

const sessionProjection=(row:Pick<AsOperationRow,'id'|'kind'|'canonical_day'|'cost_ut'>,step:Pick<AsSessionStepRow,'step_no'|'status'|'result_json'>)=>({
  ok:true,
  id:row.id,
  kind:row.kind,
  day:row.canonical_day,
  costUT:row.cost_ut,
  revision:step.step_no,
  status:step.status,
  result:JSON.parse(step.result_json) as Record<string,unknown>,
});

async function loadRoot(db:D1Database,campaign:string):Promise<RootRow>{
  const root=await db.prepare('SELECT c.status,k.hour FROM campaigns c LEFT JOIN campaign_clock k ON c.id=k.campaign WHERE c.id=?')
    .bind(campaign).first<RootRow>();
  if(!root)repairErr('repairsUnavailable');
  return root;
}

function hasRepairInteraction(entity:Entity):boolean{
  return Array.isArray(entity.config.interactions)&&entity.config.interactions.some(
    entry=>!!entry&&typeof entry==='object'&&(entry as {type?:unknown}).type==='REPAIR'
  );
}

function poiNameMap(snapshot:string|null):Map<number,string>{
  const map=new Map<number,string>();
  if(!snapshot)return map;
  const parsed=JSON.parse(snapshot) as {pois?:{id:number;name?:string}[]};
  for(const poi of parsed.pois??[]){
    if(typeof poi.id==='number'&&typeof poi.name==='string'&&poi.name.trim())map.set(poi.id,poi.name);
  }
  return map;
}

async function assertNoTrainerBattle(db:D1Database,campaign:string,trainerId:number){
  const busy=await db.prepare(`SELECT 1 WHERE ${trainerInBattle}
    OR EXISTS(SELECT 1 FROM scene_battle_subjects sbs
      WHERE sbs.campaign=? AND sbs.kind='trainer' AND sbs.subject=?) LIMIT 1`)
    .bind(campaign,trainerId,campaign,trainerId).first();
  if(busy)fail(409,'TRAINER_IN_BATTLE','Allenatore impegnato in uno scontro.');
}

async function assertTrainerIdle(db:D1Database,campaign:string,trainerId:number){
  const busy=await db.prepare(`SELECT 1 FROM as_participants WHERE campaign=? AND open_trainer=? LIMIT 1`)
    .bind(campaign,trainerId).first();
  if(busy)repairErr('trainerBusyInActivities');
}

function assertValidRequestKey(key:string){
  if(!isValidActivityRequestKey(key))repairErr('invalidRequest');
}

function checkActorRole(member:Member,master:boolean){
  if(master?member.role!=='master':(member.role!=='trainer'||!member.trainerId)){
    repairErr('accessDenied');
  }
}

export async function repairCatalog(db:D1Database,member:Member,account:string,master:boolean){
  checkActorRole(member,master);
  const campaign=member.campaignId;
  const root=await loadRoot(db,campaign);
  const budget=master?null:await activityDay(db,member);
  const machines:Record<string,unknown>[]=[];
  const sceneSnapshot=await db.prepare('SELECT data FROM scene_master_state WHERE campaign=?')
    .bind(campaign).first<string>('data');
  const poisById=poiNameMap(sceneSnapshot);

  if(master){
    const {results}=await db.prepare(`SELECT e.entity,e.record,c.cost_ut,c.enabled,c.revision
      FROM scene_entity_instances e
      LEFT JOIN as_repair_config c ON c.campaign=e.campaign AND c.entity_id=e.entity
      WHERE e.campaign=? AND e.record->>'$.category'='machine'
      ORDER BY e.entity`).bind(campaign).all<{
        entity:number;record:string;cost_ut:number|null;enabled:number|null;revision:number|null;
      }>();
    for(const row of results){
      const entity=JSON.parse(row.record) as Entity;
      if(!hasRepairInteraction(entity))continue;
      const name=(entity.poi_id!==null?poisById.get(entity.poi_id):undefined)
        ??(typeof entity.config.name==='string'&&entity.config.name.trim()?entity.config.name:'Macchinario');
      machines.push({
        id:row.entity,
        name,
        costUT:row.cost_ut===null?null:row.cost_ut,
        enabled:!!row.enabled,
        revision:row.revision===null?null:String(row.revision),
      });
    }
    machines.sort((a,b)=>String(a.name).localeCompare(String(b.name))||Number(a.id)-Number(b.id));
  }else{
    const scene=await interactionScene(db,member);
    if(scene&&scene.pois.length>0){
      const device=await poweredDevice(db,member);
      if(device){
        const mods=JSON.parse(device.modules??'[]');
        const hosts=await hostedPokemon(db,member,device.revision);
        const poiEntityIds=scene.pois.flatMap(p=>p.entity?[p.entity.id]:[]);
        const configs=poiEntityIds.length?(await db.prepare(`SELECT entity_id,cost_ut,enabled,revision
          FROM as_repair_config
          WHERE campaign=? AND enabled=1 AND entity_id IN (SELECT value FROM json_each(?))`)
          .bind(campaign,JSON.stringify(poiEntityIds)).all<RepairConfigDbRow>()).results:[];
        const cfgById=new Map(configs.map(c=>[c.entity_id,c]));
        const entityRows=configs.length?(await db.prepare(`SELECT entity,record
          FROM scene_entity_instances
          WHERE campaign=? AND entity IN (SELECT value FROM json_each(?))`)
          .bind(campaign,JSON.stringify(configs.map(c=>c.entity_id))).all<{entity:number;record:string}>()).results:[];
        const entityById=new Map(entityRows.map(r=>[r.entity,JSON.parse(r.record) as Entity]));
        const inventory=await bag(db,campaign,member.trainerId!).catch(error=>{
          if(error instanceof Response&&error.status===404)return null;
          throw error;
        });
        for(const poi of scene.pois){
          const id=poi.entity?.id;
          if(!id)continue;
          const cfg=cfgById.get(id);
          const entity=entityById.get(id);
          if(!cfg||!entity||isMachineOperational(entity))continue;
          const action=trainerActions(entity.category,entity.config,mods,device,member.trainerId!,hosts,false,entity.installed)
            .find(a=>a.type==='REPAIR');
          if(!action)continue;
          const viewAction:Record<string,unknown>={
            type:action.type,
            label:action.label,
            mode:action.mode,
            subject:action.subject,
            quantity:action.quantity,
            ...(action.itemId!==null?{itemId:action.itemId,components:inventory?entityComponents(inventory,action.itemId,action.quantity):[]}:{}),
            ...(action.mode==='simple'&&action.machinery?{machinery:action.machinery}:{}),
            ...(action.mode==='test'?{pool:action.pool,formula:action.formula}:{}),
          };
          machines.push({
            id,
            name:poi.name,
            costUT:cfg.cost_ut,
            revision:String(cfg.revision),
            entityRevision:Number(entity.revision),
            positionRevision:scene.context.revision,
            action:viewAction,
          });
        }
      }
    }
  }

  const day=dayFromHour(root.hour);
  const baseSql=`SELECT o.*,e.id attempt_id,e.status attempt_status,e.result_json attempt_result,
      e.entity_id,e.requester,t.name trainer_name,
      i.record->>'$.poi_id' poi_id,i.record->>'$.config' entity_config
    FROM as_operations o
    JOIN as_repair_links l ON l.campaign=o.campaign AND l.operation_id=o.id
    JOIN scene_entity_operations e ON e.campaign=l.campaign AND e.id=l.entity_operation_id
    JOIN trainers t ON t.campaign=o.campaign AND t.id=o.trainer
    JOIN scene_entity_instances i ON i.campaign=e.campaign AND i.entity=e.entity_id
    WHERE o.campaign=? AND (o.status='started' OR (? IS NOT NULL AND o.canonical_day=?))`;
  const baseArgs=master
    ?[campaign,day,day]
    :[campaign,day,day,Number(member.trainerId),account];
  const scopeClause=master?'':' AND o.trainer=? AND e.requester=?';

  let rows:RepairSessionDbRow[];
  if(master){
    const [openRes,closedRes]=await Promise.all([
      db.prepare(`${baseSql} AND o.status='started' ORDER BY CAST(o.id AS INTEGER) DESC,o.id DESC`).bind(...baseArgs).all<RepairSessionDbRow>(),
      db.prepare(`${baseSql} AND o.status<>'started' ORDER BY CAST(o.id AS INTEGER) DESC,o.id DESC LIMIT 100`).bind(...baseArgs).all<RepairSessionDbRow>(),
    ]);
    rows=[...openRes.results,...closedRes.results];
  }else{
    rows=(await db.prepare(`${baseSql}${scopeClause} ORDER BY CAST(o.id AS INTEGER) DESC,o.id DESC LIMIT 100`)
      .bind(...baseArgs).all<RepairSessionDbRow>()).results;
  }

  const sessions:Record<string,unknown>[]=[];
  for(const r of rows){
    const [step,control]=await Promise.all([
      db.prepare('SELECT * FROM as_session_steps WHERE campaign=? AND operation=? ORDER BY step_no DESC LIMIT 1')
        .bind(campaign,r.id).first<AsSessionStepRow>(),
      db.prepare('SELECT * FROM as_session_control WHERE campaign=? AND operation=?')
        .bind(campaign,r.id).first<AsSessionControlRow>(),
    ]);
    if(!step||!control||step.status!==r.status)repairErr('repairNeedsReconcile');
    const suspended=r.status==='started'&&await controlBlocked(db,campaign,r.trainer,control,root);
    const parsedConfig=JSON.parse(r.entity_config??'{}') as {name?:string};
    const poiName=r.poi_id!==null?poisById.get(Number(r.poi_id)):undefined;
    sessions.push({
      ...sessionProjection(r,step),
      suspended,
      interruption:control.interruption,
      name:poiName??parsedConfig.name??'Macchinario',
      trainerName:r.trainer_name,
      attemptId:r.attempt_id,
      attemptStatus:r.attempt_status,
      evaluated:r.attempt_result!==null,
    });
  }

  return {
    ok:true,
    ready:true,
    writable:root.status==='active',
    machines,
    sessions,
    budget,
  };
}

export async function repairConfigure(db:D1Database,member:Member,account:string,body:unknown){
  checkActorRole(member,true);
  const input=unwrap(validateRepairConfigInput(body));
  const campaign=member.campaignId;
  const [root,stored,existing]=await Promise.all([
    loadRoot(db,campaign),
    db.prepare('SELECT record FROM scene_entity_instances WHERE campaign=? AND entity=?')
      .bind(campaign,input.entityId).first<{record:string}>(),
    db.prepare('SELECT cost_ut,enabled,revision FROM as_repair_config WHERE campaign=? AND entity_id=?')
      .bind(campaign,input.entityId).first<{cost_ut:number;enabled:0|1;revision:number}>(),
  ]);
  const entity=stored?JSON.parse(stored.record) as Entity:null;
  const plan=unwrap(planRepairConfigChange({
    ready:true,
    campaignStatus:root.status,
    costUT:input.costUT,
    enabled:input.enabled,
    expectedRevision:input.expectedRevision,
    entityCategory:entity?.category??null,
    hasRepairInteraction:entity?hasRepairInteraction(entity):false,
    existingRevision:existing?.revision??null,
  }));

  const activeMaster=`EXISTS(SELECT 1 FROM (${membershipSQL})
    WHERE campaignId=? AND account=? AND role='master' AND status='active' AND revision=?)`;
  const entityGuard=`EXISTS(SELECT 1 FROM scene_entity_instances WHERE campaign=? AND entity=? AND record=?)`;
  const revGuard=existing
    ?`EXISTS(SELECT 1 FROM as_repair_config WHERE campaign=? AND entity_id=? AND revision=?)`
    :`NOT EXISTS(SELECT 1 FROM as_repair_config WHERE campaign=? AND entity_id=?)`;
  const revParams=existing?[campaign,input.entityId,existing.revision]:[campaign,input.entityId];

  const [write]=await db.batch([
    db.prepare(`INSERT INTO as_repair_config(campaign,entity_id,cost_ut,enabled,revision)
      SELECT ?,?,?,?,1
      WHERE ${activeMaster}
        AND EXISTS(SELECT 1 FROM campaigns WHERE id=? AND status='active')
        AND ${entityGuard}
        AND ${revGuard}
      ON CONFLICT(campaign,entity_id) DO UPDATE SET
        cost_ut=excluded.cost_ut,enabled=excluded.enabled,revision=as_repair_config.revision+1`)
      .bind(campaign,input.entityId,plan.costUT,plan.enabled,
        campaign,account,member.revision,
        campaign,
        campaign,input.entityId,stored!.record,
        ...revParams),
    db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1`)
      .bind(campaign,account,`${plan.auditAction}/${input.entityId}`),
  ]);
  if(!write.meta.changes)repairErr('configModified');
  const updated=await db.prepare('SELECT revision FROM as_repair_config WHERE campaign=? AND entity_id=?')
    .bind(campaign,input.entityId).first<number>('revision');
  return {ok:true,revision:String(updated??plan.nextRevision)};
}

async function loadPrepareContext(db:D1Database,member:Member,command:Record<string,unknown>,checkBudgetAndDay:boolean){
  const campaign=member.campaignId;
  const trainerId=Number(member.trainerId);
  const root=await loadRoot(db,campaign);
  const currentDay=dayFromHour(root.hour);
  if(currentDay===null)repairErr('repairsUnavailable');
  if(checkBudgetAndDay){
    if(typeof command.day!=='number'||!Number.isInteger(command.day)||command.day<0)repairErr('invalidDay');
    if(command.day!==currentDay)repairErr('contextModified');
  }
  const [window,budget]=await Promise.all([
    trainingWindow(db,campaign,currentDay),
    trainingBudget(db,campaign,trainerId,currentDay),
  ]);
  const entityId=typeof command.entityId==='number'&&Number.isInteger(command.entityId)&&command.entityId>0?command.entityId:0;
  const [cfg,stored,pending,scene,device]=await Promise.all([
    entityId?db.prepare('SELECT cost_ut,enabled,revision FROM as_repair_config WHERE campaign=? AND entity_id=?')
      .bind(campaign,entityId).first<{cost_ut:number;enabled:0|1;revision:number}>():null,
    entityId?db.prepare('SELECT record FROM scene_entity_instances WHERE campaign=? AND entity=?')
      .bind(campaign,entityId).first<{record:string}>():null,
    entityId?db.prepare(`SELECT 1 FROM scene_entity_operations
      WHERE campaign=? AND trainer_id=? AND entity_id=? AND interaction_type='REPAIR' AND status='pending' LIMIT 1`)
      .bind(campaign,trainerId,entityId).first():null,
    interactionScene(db,member),
    poweredDevice(db,member),
  ]);
  const entity=stored?JSON.parse(stored.record) as Entity:null;
  const hosts=device?await hostedPokemon(db,member,device.revision):[];
  const action=entity&&device
    ?trainerActions(entity.category,entity.config,JSON.parse(device.modules??'[]'),device,member.trainerId!,hosts,false,entity.installed)
      .find(a=>a.type==='REPAIR')??null
    :null;
  const presenceAccessible=!!(scene&&entity&&entity.poi_id!==null&&scene.pois.some(p=>p.id===Number(entity.poi_id)&&p.entity?.id===entityId));
  const planned=unwrap(planRepairPrepare({
    ready:true,
    command,
    currentDay,
    windowEnabled:window.enabled,
    windowRevision:window.revision,
    budgetEnabled:budget.enabled,
    budgetRevision:budget.revision,
    remainingUT:budget.remainingUT,
    configCostUT:cfg?.cost_ut??null,
    configEnabled:!!cfg?.enabled,
    configRevision:cfg?.revision??null,
    entityCategory:entity?.category??null,
    entityHasPoi:entity?entity.poi_id!==null:false,
    entityRevision:entity?Number(entity.revision):null,
    machineOperational:entity?isMachineOperational(entity):false,
    action:action?{
      label:action.label,
      mode:action.mode,
      quantity:action.quantity,
      itemId:action.itemId,
      ...(action.mode==='test'?{pool:action.pool,formula:action.formula}:{}),
    }:null,
    interactionAllowed:action!==null,
    presenceAccessible,
    positionRevision:scene?.context.revision??null,
    hasPendingAttempt:!!pending,
    checkBudgetAndDay,
  }));
  return {campaign,trainerId,root,currentDay,window,budget,cfg:cfg!,entity:entity!,action:action!,planned};
}

export async function repairPreview(db:D1Database,member:Member,body:unknown){
  checkActorRole(member,false);
  const env=unwrap(validateRepairApiBody({route:'/activities/repair/preview',master:false,body}));
  const ctx=await loadPrepareContext(db,member,env.command,true);
  await assertNoTrainerBattle(db,ctx.campaign,ctx.trainerId);
  await assertTrainerIdle(db,ctx.campaign,ctx.trainerId);
  if(ctx.planned.inventoryId!==null){
    const inv=await bag(db,ctx.campaign,member.trainerId!);
    const free=entityComponents(inv,ctx.action.itemId!,ctx.action.quantity);
    if(!free.some(item=>item.id===ctx.planned.inventoryId)){
      fail(409,'TERMINAL_ITEM_NOT_AVAILABLE','Oggetto richiesto non disponibile in Borsa.');
    }
  }
  return {
    ok:true,
    costUT:ctx.planned.costUT,
    entityId:ctx.planned.entityId,
    action:ctx.planned.previewAction,
  };
}

export async function repairStart(
  db:D1Database,
  member:Member,
  account:string,
  body:unknown,
  onInventoryChanged:(trainerId:string)=>void
){
  checkActorRole(member,false);
  const env=unwrap(validateRepairApiBody({route:'/activities/repair/start',master:false,body}));
  const requestKey=env.requestKey!;
  assertValidRequestKey(requestKey);
  const cmd=env.command;
  const campaign=member.campaignId;
  const trainerId=Number(member.trainerId);
  const canonical=canonicalActivityCommandJson('repair',cmd);
  if(!canonical.ok)repairErr('invalidRepair');
  const payloadHash=await hash(canonical.payload);

  // Replay check before mutable checks.
  const existing=await db.prepare('SELECT * FROM as_operations WHERE campaign=? AND actor=? AND request_key=?')
    .bind(campaign,account,requestKey).first<AsOperationRow>();
  if(existing){
    if(existing.trainer!==trainerId||existing.kind!=='repair'||existing.payload_hash!==payloadHash){
      repairErr('requestAlreadyUsed');
    }
    const step=await db.prepare('SELECT * FROM as_session_steps WHERE campaign=? AND operation=? AND actor=? AND request_key=?')
      .bind(campaign,existing.id,account,requestKey).first<AsSessionStepRow>();
    if(!step||step.step_no!==0||step.payload_hash!==payloadHash)repairErr('repairNeedsReconcile');
    return sessionProjection(existing,step);
  }

  const root=await loadRoot(db,campaign);
  if(root.status!=='active')repairErr('repairsUnavailable');
  const ctx=await loadPrepareContext(db,member,cmd,true);
  await assertNoTrainerBattle(db,campaign,trainerId);
  await assertTrainerIdle(db,campaign,trainerId);

  const opId=newNumericSessionId();
  const entityRequestKey=await hash(`as-repair:${campaign}:${opId}`);
  const entityPrep=await prepareEntityRepairStart(db,member,account,ctx.planned.entityId,entityRequestKey,{
    ...(ctx.planned.inventoryId!==null?{inventoryId:ctx.planned.inventoryId}:{}),
    ...('roll' in cmd?{roll:cmd.roll}:{}),
    ...('machineValues' in cmd?{machineValues:cmd.machineValues}:{}),
    ...('circuitOverrides' in cmd?{circuitOverrides:cmd.circuitOverrides}:{}),
  });

  const opWritten=`EXISTS(SELECT 1 FROM as_operations WHERE campaign=? AND id=?)`;
  const entityWritten=`EXISTS(SELECT 1 FROM scene_entity_operations WHERE campaign=? AND trainer_id=? AND request_key=? AND status='pending' AND interaction_type='REPAIR')`;
  const anchorWhere=`EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND trainerId=? AND role='trainer' AND status='active' AND revision=?)
    AND EXISTS(SELECT 1 FROM campaigns WHERE id=? AND status='active')
    AND EXISTS(SELECT 1 FROM activity_windows WHERE campaign=? AND day=? AND enabled=1 AND revision=?)
    AND EXISTS(SELECT 1 FROM activity_budgets WHERE campaign=? AND trainer=? AND day=? AND enabled=1 AND revision=? AND budget-spent>=?)
    AND EXISTS(SELECT 1 FROM trainers WHERE campaign=? AND id=? AND trainerType='PG')
    AND EXISTS(SELECT 1 FROM as_repair_config WHERE campaign=? AND entity_id=? AND enabled=1 AND revision=?)
    AND NOT (${trainerInBattle})
    AND NOT EXISTS(SELECT 1 FROM scene_battle_subjects sbs WHERE sbs.campaign=? AND sbs.kind='trainer' AND sbs.subject=?)
    AND NOT EXISTS(SELECT 1 FROM as_participants WHERE campaign=? AND open_trainer=?)
    AND NOT EXISTS(SELECT 1 FROM scene_entity_operations e WHERE e.campaign=? AND e.trainer_id=? AND e.entity_id=? AND e.interaction_type='REPAIR' AND e.status='pending')
    AND ${entityPrep.whereSql}`;
  const anchorParams=[
    campaign,account,String(trainerId),member.revision,
    campaign,
    campaign,ctx.currentDay,Number(cmd.windowRevision),
    campaign,trainerId,ctx.currentDay,Number(cmd.budgetRevision),ctx.planned.costUT,
    campaign,trainerId,
    campaign,ctx.planned.entityId,Number(cmd.repairRevision),
    campaign,trainerId,
    campaign,trainerId,
    campaign,trainerId,
    campaign,trainerId,ctx.planned.entityId,
    ...entityPrep.whereParams,
  ];

  const statements:D1PreparedStatement[]=[
    db.prepare(`INSERT INTO as_operations(id,campaign,trainer,canonical_day,actor,request_key,payload_hash,kind,status,cost_ut)
      SELECT ?,?,?,?,?,?,?,'repair','started',?
      WHERE ${anchorWhere}
      ON CONFLICT(campaign,actor,request_key) DO NOTHING`)
      .bind(opId,campaign,trainerId,ctx.currentDay,account,requestKey,payloadHash,ctx.planned.costUT,...anchorParams),
    db.prepare(`${entityPrep.insertSql} WHERE ${opWritten} ON CONFLICT DO NOTHING`)
      .bind(...entityPrep.insertValues,campaign,opId),
    db.prepare(`INSERT INTO as_repair_links(campaign,operation_id,canonical_day,entity_operation_id)
      SELECT ?,?,?,e.id FROM scene_entity_operations e
      WHERE e.campaign=? AND e.trainer_id=? AND e.request_key=? AND e.status='pending' AND e.interaction_type='REPAIR'
        AND ${opWritten}`)
      .bind(campaign,opId,ctx.currentDay,campaign,trainerId,entityRequestKey,campaign,opId),
    db.prepare(`UPDATE activity_budgets SET spent=spent+?,revision=revision+1
      WHERE campaign=? AND trainer=? AND day=? AND ${opWritten} AND ${entityWritten}`)
      .bind(ctx.planned.costUT,campaign,trainerId,ctx.currentDay,campaign,opId,campaign,trainerId,entityRequestKey),
    db.prepare(`INSERT INTO as_participants(campaign,operation,canonical_day,trainer,participation_role,debit_ut,open_trainer)
      SELECT ?,?,?,?,?,?,? WHERE ${opWritten} AND ${entityWritten}`)
      .bind(campaign,opId,ctx.currentDay,trainerId,'principal',ctx.planned.costUT,trainerId,campaign,opId,campaign,trainerId,entityRequestKey),
    db.prepare(`INSERT INTO as_session_control(campaign,operation,canonical_day,execution_day,window_revision,budget_revision,requires_device)
      SELECT ?,?,?,?,?,(SELECT revision FROM activity_budgets WHERE campaign=? AND trainer=? AND day=?),1
      WHERE ${opWritten} AND ${entityWritten}`)
      .bind(campaign,opId,ctx.currentDay,ctx.currentDay,Number(cmd.windowRevision),campaign,trainerId,ctx.currentDay,campaign,opId,campaign,trainerId,entityRequestKey),
    db.prepare(`INSERT INTO as_session_steps(campaign,operation,canonical_day,step_no,actor,request_key,payload_hash,status,result_json)
      SELECT ?,?,?,0,?,?,?,'started',
        json_object('entityOperationId',e.id,'entityId',?,'mode',?,'phase','awaiting_master',
          'result',CASE WHEN e.result_json IS NULL THEN json('null') ELSE json(e.result_json) END)
      FROM scene_entity_operations e
      WHERE e.campaign=? AND e.trainer_id=? AND e.request_key=? AND e.status='pending' AND e.interaction_type='REPAIR'
        AND ${opWritten}`)
      .bind(campaign,opId,ctx.currentDay,account,requestKey,payloadHash,
        ctx.planned.entityId,ctx.action.mode,
        campaign,trainerId,entityRequestKey,campaign,opId),
  ];
  if(entityPrep.testResult?.will){
    statements.push(db.prepare(`UPDATE roster SET revision=revision+1,state=json_set(state,'$.trainer.willCurrent',?)
      WHERE campaign=? AND trainer=? AND revision=? AND ${opWritten} AND ${entityWritten}`)
      .bind(entityPrep.testResult.will.after,campaign,trainerId,entityPrep.deviceRevision,
        campaign,opId,campaign,trainerId,entityRequestKey));
  }

  const [changed]=await db.batch(statements);
  if(!changed.meta.changes){
    const raced=await db.prepare('SELECT * FROM as_operations WHERE campaign=? AND actor=? AND request_key=?')
      .bind(campaign,account,requestKey).first<AsOperationRow>();
    if(raced){
      if(raced.trainer!==trainerId||raced.kind!=='repair'||raced.payload_hash!==payloadHash){
        repairErr('requestAlreadyUsed');
      }
      const step=await db.prepare('SELECT * FROM as_session_steps WHERE campaign=? AND operation=? AND actor=? AND request_key=?')
        .bind(campaign,raced.id,account,requestKey).first<AsSessionStepRow>();
      if(!step||step.step_no!==0||step.payload_hash!==payloadHash)repairErr('repairNeedsReconcile');
      return sessionProjection(raced,step);
    }
    repairErr('contextModified');
  }
  if(entityPrep.stock||entityPrep.testResult?.will)onInventoryChanged(member.trainerId!);
  const savedStep=await db.prepare('SELECT * FROM as_session_steps WHERE campaign=? AND operation=? AND step_no=0')
    .bind(campaign,opId).first<AsSessionStepRow>();
  if(!savedStep)repairErr('repairNeedsReconcile');
  return sessionProjection({id:opId,kind:'repair',canonical_day:ctx.currentDay,cost_ut:ctx.planned.costUT},savedStep);
}


export async function repairFinish(
  db:D1Database,
  member:Member,
  account:string,
  body:unknown,
  onInventoryChanged:(trainerId:string)=>void,
  onSceneChanged:()=>void
){
  checkActorRole(member,true);
  const env=unwrap(validateRepairApiBody({route:'/admin/activities/repair/finish',master:true,body}));
  const sessionId=env.sessionId!,requestKey=env.requestKey!,cmd=env.command;
  assertValidRequestKey(requestKey);
  const campaign=member.campaignId;
  const root=await loadRoot(db,campaign);
  if(root.status!=='active')repairErr('repairsUnavailable');
  const canonical=canonicalActivityCommandJson(`repair-finish:${sessionId}`,cmd);
  if(!canonical.ok)repairErr('invalidDecision');
  const payloadHash=await hash(canonical.payload);

  const op=await db.prepare(`SELECT * FROM as_operations WHERE campaign=? AND id=? AND kind='repair'`)
    .bind(campaign,sessionId).first<AsOperationRow>();
  if(!op)repairErr('repairNotFound');

  const replayed=await db.prepare('SELECT * FROM as_session_steps WHERE campaign=? AND operation=? AND actor=? AND request_key=?')
    .bind(campaign,sessionId,account,requestKey).first<AsSessionStepRow>();
  if(replayed){
    if(replayed.payload_hash!==payloadHash)repairErr('requestAlreadyUsed');
    return sessionProjection(op,replayed);
  }

  const [last,control,attempt,participant]=await Promise.all([
    db.prepare('SELECT * FROM as_session_steps WHERE campaign=? AND operation=? ORDER BY step_no DESC LIMIT 1')
      .bind(campaign,sessionId).first<AsSessionStepRow>(),
    db.prepare('SELECT * FROM as_session_control WHERE campaign=? AND operation=?')
      .bind(campaign,sessionId).first<AsSessionControlRow>(),
    db.prepare(`SELECT e.* FROM as_repair_links l
      JOIN scene_entity_operations e ON e.campaign=l.campaign AND e.id=l.entity_operation_id
      WHERE l.campaign=? AND l.operation_id=? AND e.trainer_id=? AND e.interaction_type='REPAIR'`)
      .bind(campaign,sessionId,op.trainer).first<EntityOperationRow>(),
    db.prepare(`SELECT debit_ut FROM as_participants
      WHERE campaign=? AND operation=? AND open_trainer=?`)
      .bind(campaign,sessionId,op.trainer).first<{debit_ut:number}>(),
  ]);
  const blocked=control?await controlBlocked(db,campaign,op.trainer,control,root):true;
  const plan=unwrap(planRepairFinish({
    ready:true,
    campaignStatus:root.status,
    command:cmd,
    operationExists:true,
    operationStatus:op.status,
    lastStepStatus:last?.status??'',
    lastStepNo:last?.step_no??-1,
    controlBlocked:blocked,
    attemptStatus:attempt?.status??'',
    participantDebitUT:participant?.debit_ut??-1,
    operationCostUT:op.cost_ut,
    entityOperationId:attempt?.id??0,
    entityId:attempt?.entity_id??0,
    resolvedResult:attempt?.result_json?JSON.parse(attempt.result_json):null,
  }));
  await assertNoTrainerBattle(db,campaign,op.trainer);

  const resolvePrep=await prepareEntityRepairResolve(db,member,account,attempt!,plan.resolvePayload);
  const stepWritten=`EXISTS(SELECT 1 FROM as_session_steps WHERE campaign=? AND operation=? AND step_no=? AND actor=? AND request_key=? AND payload_hash=?)`;
  const gateParams=[campaign,sessionId,plan.nextStepNo,account,requestKey,payloadHash];
  const initialReceipt=JSON.stringify(plan.receiptResult);

  const statements:D1PreparedStatement[]=[
    db.prepare(`INSERT INTO as_session_steps(campaign,operation,canonical_day,step_no,actor,request_key,payload_hash,status,result_json)
      SELECT ?,?,?,?,?,?,?,?,?
      WHERE EXISTS(SELECT 1 FROM as_operations WHERE campaign=? AND id=? AND kind='repair' AND status='started')
        AND (SELECT MAX(step_no) FROM as_session_steps WHERE campaign=? AND operation=?)=?
        AND EXISTS(SELECT 1 FROM as_participants WHERE campaign=? AND operation=? AND open_trainer=? AND debit_ut=?)
        AND EXISTS(SELECT 1 FROM scene_entity_operations WHERE campaign=? AND id=? AND status='pending')
        AND EXISTS(SELECT 1 FROM campaigns WHERE id=? AND status='active')
        AND NOT (${trainerInBattle})
        AND NOT EXISTS(SELECT 1 FROM scene_battle_subjects sbs WHERE sbs.campaign=? AND sbs.kind='trainer' AND sbs.subject=?)
        AND ${resolvePrep.guardSql}
      ON CONFLICT DO NOTHING`)
      .bind(
        campaign,sessionId,op.canonical_day,plan.nextStepNo,account,requestKey,payloadHash,plan.nextStatus,initialReceipt,
        campaign,sessionId,
        campaign,sessionId,plan.nextStepNo-1,
        campaign,sessionId,op.trainer,op.cost_ut,
        campaign,attempt!.id,
        campaign,
        campaign,op.trainer,
        campaign,op.trainer,
        ...resolvePrep.guardParams,
      ),
    ...resolvePrep.buildFollowUp(stepWritten,gateParams),
    db.prepare(`UPDATE as_operations SET status=?,
        result_json=json_object('entityOperationId',?,'entityId',?,'phase','complete',
          'result',(SELECT CASE WHEN result_json IS NULL THEN json('null') ELSE json(result_json) END
            FROM scene_entity_operations WHERE campaign=? AND id=?),'outcome',?)
      WHERE campaign=? AND id=? AND status='started' AND ${stepWritten}`)
      .bind(plan.nextStatus,attempt!.id,attempt!.entity_id,campaign,attempt!.id,plan.outcome,
        campaign,sessionId,...gateParams),
    db.prepare(`UPDATE as_session_steps SET result_json=
        json_object('entityOperationId',?,'entityId',?,'phase','complete',
          'result',(SELECT CASE WHEN result_json IS NULL THEN json('null') ELSE json(result_json) END
            FROM scene_entity_operations WHERE campaign=? AND id=?),'outcome',?)
      WHERE campaign=? AND operation=? AND step_no=? AND actor=? AND request_key=? AND payload_hash=?`)
      .bind(attempt!.id,attempt!.entity_id,campaign,attempt!.id,plan.outcome,...gateParams),
    db.prepare(`UPDATE as_participants SET open_trainer=NULL
      WHERE campaign=? AND operation=? AND open_trainer=? AND ${stepWritten}`)
      .bind(campaign,sessionId,op.trainer,...gateParams),
  ];

  const [changed]=await db.batch(statements);
  if(!changed.meta.changes){
    const raced=await db.prepare('SELECT * FROM as_session_steps WHERE campaign=? AND operation=? AND actor=? AND request_key=?')
      .bind(campaign,sessionId,account,requestKey).first<AsSessionStepRow>();
    if(raced){
      if(raced.payload_hash!==payloadHash)repairErr('requestAlreadyUsed');
      return sessionProjection(op,raced);
    }
    repairErr('repairSuspendedOrModified');
  }
  if(attempt!.inventory_id!==null)onInventoryChanged(String(op.trainer));
  if(resolvePrep.updates.length)onSceneChanged();
  const savedStep=await db.prepare('SELECT * FROM as_session_steps WHERE campaign=? AND operation=? AND step_no=?')
    .bind(campaign,sessionId,plan.nextStepNo).first<AsSessionStepRow>();
  if(!savedStep)repairErr('repairNeedsReconcile');
  return sessionProjection(op,savedStep);
}

export async function repairReconcile(
  db:D1Database,
  member:Member,
  account:string,
  body:unknown,
  onInventoryChanged:(trainerId:string)=>void
){
  checkActorRole(member,true);
  const env=unwrap(validateRepairApiBody({route:'/admin/activities/repair/reconcile',master:true,body}));
  const sessionId=env.sessionId!,requestKey=env.requestKey!,cmd=env.command;
  assertValidRequestKey(requestKey);
  const campaign=member.campaignId;
  const root=await loadRoot(db,campaign);
  if(root.status!=='active')fail(403,'RECONCILE_UNAVAILABLE','Riconciliazione non disponibile.');

  if(Object.keys(cmd).some(key=>!['action','reason','note','revision'].includes(key))||
    typeof cmd.revision!=='number'||!Number.isInteger(cmd.revision)||cmd.revision<0||cmd.revision>=2147483647||
    typeof cmd.note!=='string'||!cmd.note.trim()||cmd.note.length>TRAINING_NOTE_MAX||
    (cmd.action!=='resume'&&cmd.action!=='force_close')||
    (cmd.action==='resume'&&cmd.reason!=='window_or_day')||
    (cmd.action==='force_close'&&!['device_zero','access_revoked','domain_impossible'].includes(String(cmd.reason)))){
    fail(400,'INVALID_MASTER_DECISION','Decisione Master non valida.');
  }
  const action=cmd.action as 'resume'|'force_close';
  const reason=typeof cmd.reason==='string'?cmd.reason:undefined;
  const revision=cmd.revision as number;

  const canonical=canonicalActivityCommandJson(`master-reconcile:${sessionId}`,cmd);
  if(!canonical.ok)fail(400,'INVALID_MASTER_DECISION','Decisione Master non valida.');
  const payloadHash=await hash(canonical.payload);

  const op=await db.prepare(`SELECT * FROM as_operations WHERE campaign=? AND id=? AND kind='repair'`)
    .bind(campaign,sessionId).first<AsOperationRow>();
  if(!op)repairErr('repairNotFound');

  const replayed=await db.prepare('SELECT * FROM as_session_steps WHERE campaign=? AND operation=? AND actor=? AND request_key=?')
    .bind(campaign,sessionId,account,requestKey).first<AsSessionStepRow>();
  if(replayed){
    if(replayed.payload_hash!==payloadHash)repairErr('requestAlreadyUsed');
    return sessionProjection(op,replayed);
  }

  const [control,latest,attempt,participant]=await Promise.all([
    db.prepare('SELECT * FROM as_session_control WHERE campaign=? AND operation=?')
      .bind(campaign,sessionId).first<AsSessionControlRow>(),
    db.prepare('SELECT * FROM as_session_steps WHERE campaign=? AND operation=? ORDER BY step_no DESC LIMIT 1')
      .bind(campaign,sessionId).first<AsSessionStepRow>(),
    db.prepare(`SELECT e.* FROM as_repair_links l
      JOIN scene_entity_operations e ON e.campaign=l.campaign AND e.id=l.entity_operation_id
      WHERE l.campaign=? AND l.operation_id=? AND e.trainer_id=? AND e.interaction_type='REPAIR'`)
      .bind(campaign,sessionId,op.trainer).first<EntityOperationRow>(),
    db.prepare(`SELECT debit_ut FROM as_participants
      WHERE campaign=? AND operation=? AND trainer=? AND participation_role='principal'`)
      .bind(campaign,sessionId,op.trainer).first<{debit_ut:number}>(),
  ]);
  if(!control||!latest||op.status!=='started'||latest.status!=='started'||latest.step_no!==revision){
    repairErr('repairSuspendedOrClosed');
  }
  if(!attempt)repairErr('attemptNeedsReconcile');
  if(!participant||participant.debit_ut!==op.cost_ut)repairErr('participationNeedsReconcile');

  const day=dayFromHour(root.hour);
  if(action==='resume'){
    if(control.interruption!==null||day===null||!(await controlBlocked(db,campaign,op.trainer,control,root))){
      fail(409,'SESSION_NOT_RESUMABLE','Sessione non riautorizzabile.');
    }
    const pg=await db.prepare(`SELECT 1 FROM trainers WHERE campaign=? AND id=? AND trainerType='PG'`).bind(campaign,op.trainer).first();
    if(!pg)fail(404,'TRAINER_UNAVAILABLE','Allenatore non disponibile.');
    const [window,budget]=await Promise.all([trainingWindow(db,campaign,day),trainingBudget(db,campaign,op.trainer,day)]);
    if(!window.enabled||!budget.enabled)repairErr('activitiesClosed');
    if(control.requires_device){
      const battery=await db.prepare('SELECT charge FROM batteries WHERE campaign=? AND trainer=?')
        .bind(campaign,op.trainer).first<{charge:number|null}>();
      if(!battery||battery.charge===null||battery.charge<=0||battery.charge>100){
        fail(403,'DEVICE_OFF','PokéLar spento o non disponibile.');
      }
    }
    await assertNoTrainerBattle(db,campaign,op.trainer);
  }else if(control.interruption!==null&&reason!==control.interruption){
    fail(409,'INTERRUPTION_MISMATCH','Interruzione non coerente.');
  }else if(reason==='device_zero'&&control.interruption!=='device_zero'){
    fail(409,'BATTERY_NOT_RECORDED','Esaurimento batteria non registrato.');
  }

  const actorMember=await db.prepare(`${membershipSQL} AND m.account=? AND c.id=? AND m.trainer=?`)
    .bind(attempt.requester,campaign,String(op.trainer)).first<Member>();
  const actorAccessRevoked=!actorMember||actorMember.status!=='active'||actorMember.role!=='trainer';
  const actorContextMatches=!actorAccessRevoked&&actorMember.revision===attempt.context_revision;

  const storedEntity=await db.prepare('SELECT record FROM scene_entity_instances WHERE campaign=? AND entity=?')
    .bind(campaign,attempt.entity_id).first<{record:string}>();
  const entity=storedEntity?JSON.parse(storedEntity.record) as Entity:null;
  const entityHasPoi=!!entity&&entity.poi_id!==null;
  const entityRevisionMatches=!!entity&&Number(entity.revision)===attempt.entity_revision;

  let puzzleAccessible=false;
  if(action==='resume'&&actorContextMatches&&actorMember){
    try{
      if(attempt.puzzle_json){
        await livePuzzle(db,actorMember,attempt,attempt.requester);
      }
      puzzleAccessible=true;
    }catch(error){
      if(error instanceof Response)puzzleAccessible=false;
      else throw error;
    }
  }

  const domainPlan=planRepairReconcile({
    operationKind:op.kind,
    decision:{action:action==='resume'?'resume':'cancel',reason},
    attemptStatus:attempt.status,
    actorContextMatches,
    actorAccessRevoked,
    entityHasPoi,
    entityRevisionMatches,
    puzzleAccessible,
  });
  if(!domainPlan.allowed)fail(409,'CANONICAL_NOT_CONFIRMED','Condizione canonica non confermata.');

  const stepWritten=`EXISTS(SELECT 1 FROM as_session_steps WHERE campaign=? AND operation=? AND step_no=? AND actor=? AND request_key=? AND payload_hash=?)`;
  const gateParams=[campaign,sessionId,revision+1,account,requestKey,payloadHash];
  const resume=action==='resume';
  const result=resume
    ?JSON.parse(latest.result_json) as Record<string,unknown>
    :{...(JSON.parse(latest.result_json) as Record<string,unknown>),forcedClosure:reason};
  const stepResult=JSON.stringify(result);
  const status=resume?'started':'failed';

  const writes:D1PreparedStatement[]=[
    db.prepare(`INSERT INTO as_session_steps(campaign,operation,canonical_day,step_no,actor,request_key,payload_hash,status,result_json)
      SELECT ?,?,?,?,?,?,?,?,?
      WHERE EXISTS(SELECT 1 FROM as_operations WHERE campaign=? AND id=? AND kind='repair' AND status='started')
        AND (SELECT MAX(step_no) FROM as_session_steps WHERE campaign=? AND operation=?)=?
        AND EXISTS(SELECT 1 FROM campaigns WHERE id=? AND status='active')
        AND EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role='master' AND status='active' AND revision=?)
      ON CONFLICT DO NOTHING`)
      .bind(campaign,sessionId,op.canonical_day,revision+1,account,requestKey,payloadHash,status,stepResult,
        campaign,sessionId,campaign,sessionId,revision,campaign,campaign,account,member.revision),
    db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE ${stepWritten}`)
      .bind(campaign,account,'as.reconcile',...gateParams),
  ];

  if(resume){
    const [window,budget]=await Promise.all([
      trainingWindow(db,campaign,day as number),
      trainingBudget(db,campaign,op.trainer,day as number),
    ]);
    writes.push(db.prepare(`UPDATE as_session_control SET execution_day=?,window_revision=?,budget_revision=?
      WHERE campaign=? AND operation=? AND ${stepWritten}`)
      .bind(day,Number(window.revision),Number(budget.revision),campaign,sessionId,...gateParams));
  }else{
    if(domainPlan.cancelEntityOperation){
      const cancelKey=await hash(JSON.stringify(['cancel','success',[]]));
      writes.push(
        db.prepare(`UPDATE scene_entity_operations SET status='cancelled',decision_key=?
          WHERE campaign=? AND id=? AND status='pending' AND ${stepWritten}`)
          .bind(cancelKey,campaign,attempt.id,...gateParams),
        db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE ${stepWritten}`)
          .bind(campaign,account,'entity.operation.cancel/'+attempt.id,...gateParams),
      );
    }
    writes.push(
      db.prepare(`UPDATE as_session_control SET interruption=? WHERE campaign=? AND operation=? AND ${stepWritten}`)
        .bind(reason,campaign,sessionId,...gateParams),
      db.prepare(`UPDATE as_operations SET status='failed',result_json=? WHERE campaign=? AND id=? AND status='started' AND ${stepWritten}`)
        .bind(stepResult,campaign,sessionId,...gateParams),
      db.prepare(`UPDATE as_participants SET open_trainer=NULL WHERE campaign=? AND operation=? AND trainer=? AND ${stepWritten}`)
        .bind(campaign,sessionId,op.trainer,...gateParams),
    );
  }

  const [changed]=await db.batch(writes);
  if(!changed.meta.changes){
    const raced=await db.prepare('SELECT * FROM as_session_steps WHERE campaign=? AND operation=? AND actor=? AND request_key=?')
      .bind(campaign,sessionId,account,requestKey).first<AsSessionStepRow>();
    if(raced){
      if(raced.payload_hash!==payloadHash)repairErr('requestAlreadyUsed');
      return sessionProjection(op,raced);
    }
    repairErr('repairSuspendedOrClosed');
  }
  if(domainPlan.cancelEntityOperation&&attempt.inventory_id!==null){
    onInventoryChanged(String(op.trainer));
  }
  return sessionProjection(op,{...latest,step_no:revision+1,status,result_json:stepResult});
}
