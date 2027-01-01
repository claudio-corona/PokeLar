import {resolveDistribution} from './distribution-player.ts';
import {fail,hash,membershipSQL,type Member} from './auth.ts';
import {poweredDevice,trainerActions,hostedPokemon,rocketAvailableSql} from './entity-actions.ts';
import {nextState,type Entity} from './entities.ts';
import {interactionContext} from './locations.ts';
import {entityTestRoll} from './entity-rolls.ts';
import {acceptsTerminalAnswer,terminalSupported,type Profile,type TerminalRow} from './terminals.ts';
import {entityStock} from './entity-stock.ts';
import {evaluateMachine} from './machinery.ts';
import {terminalPuzzleGuard} from './terminal-player.ts';

import {createPuzzle,puzzleChallenge,memorySequence,checkPuzzle,directPuzzle,puzzleNow,type PuzzleRun,type PuzzleResult} from './entity-puzzles.ts';
import {controlBlocked} from './training-catalog.ts';
import {checkRepairPuzzleGuard,checkRepairStartGuard} from './repair-planner.ts';
import type {AsSessionControlRow} from './training-types.ts';

export type EntityOperationRow={id:number;entity_id:number;trainer_id:number;requester:string;context_revision:string;
  interaction_type:string;entity_revision:number;location:number;position_revision:number;status:string;
  puzzle_json:string|null;inventory_id:number|null;inventory_item:number|null;reserved_quantity:number;decision_key:string|null;roll_fingerprint:string|null;config_json:string;result_json:string|null};
type Input=Record<string,unknown>;
const validId=(id:unknown):id is number=>typeof id==='number'&&Number.isSafeInteger(id)&&id>0;
const grantKey=async(trainer:unknown,entity:unknown,type:string)=>hash(JSON.stringify([Number(trainer),Number(entity),type]));
const unavailable=()=>fail(409,'ENTITY_CONTEXT_CHANGED','Condizioni cambiate: rivaluta il tentativo.');
const publicOperation=(row:EntityOperationRow)=>({operation:{id:row.id,entityId:row.entity_id,type:row.interaction_type,
  status:row.status,result:row.result_json?JSON.parse(row.result_json):null}});

const memberGuard=`EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role=?
  AND (role='master' OR trainerId=?) AND status='active' AND revision=?)`;
const identity=(m:Member,account:string)=>[m.campaignId,account,m.role,m.trainerId,m.revision];

type RepairLinkMeta={operation_id:string;trainer_id:number;status:string;step_no:number|null};
async function repairLink(db:D1Database,campaign:string,attemptId:number){
  return db.prepare(`SELECT l.operation_id,o.trainer trainer_id,o.status,
      (SELECT MAX(s.step_no) FROM as_session_steps s WHERE s.campaign=l.campaign AND s.operation=l.operation_id) step_no
    FROM as_repair_links l
    JOIN as_operations o ON o.campaign=l.campaign AND o.id=l.operation_id
    WHERE l.campaign=? AND l.entity_operation_id=?`).bind(campaign,attemptId).first<RepairLinkMeta>();
}

async function repairSuspended(db:D1Database,campaign:string,operationId:string,trainerId:number,status:string){
  if(status!=='started')return {hasControl:false,blocked:false};
  const [control,root]=await Promise.all([
    db.prepare('SELECT * FROM as_session_control WHERE campaign=? AND operation=?').bind(campaign,operationId).first<AsSessionControlRow>(),
    db.prepare('SELECT c.status,k.hour FROM campaigns c LEFT JOIN campaign_clock k ON c.id=k.campaign WHERE c.id=?').bind(campaign).first<{status:string;hour:number|null}>()
  ]);
  if(!control||!root)return {hasControl:false,blocked:false};
  return {hasControl:true,blocked:await controlBlocked(db,campaign,trainerId,control,root)};
}

async function assertRepairPuzzleOpen(db:D1Database,m:Member,attemptId:number){
  const link=await repairLink(db,m.campaignId,attemptId);
  if(!link)return;
  const ctrl=await repairSuspended(db,m.campaignId,link.operation_id,link.trainer_id,link.status);
  const guard=checkRepairPuzzleGuard({linked:true,operationStatus:link.status,hasControl:ctrl.hasControl,controlBlocked:ctrl.blocked});
  if(!guard.ok)fail(guard.status,guard.code.toUpperCase(),guard.message);
  if(m.role==='trainer'){
    const battle=await db.prepare(`SELECT 1 FROM audio_encounters b JOIN audio_participants a
      ON a.campaign=b.campaign AND a.battle=b.id
      WHERE b.campaign=? AND a.trainer=? AND b.status IN ('active','paused') LIMIT 1`).bind(m.campaignId,link.trainer_id).first();
    if(battle)fail(409,'TRAINER_IN_BATTLE','Allenatore impegnato in uno scontro.');
  }
}

async function assertRepairStartGuard(db:D1Database,campaign:string,trainerId:string,authorizedOperationId:string|null){
  const open=await db.prepare(`SELECT o.id,o.kind FROM as_operations o JOIN as_participants p ON p.campaign=o.campaign AND p.operation=o.id
    WHERE o.campaign=? AND p.trainer=? AND o.status='started' LIMIT 1`).bind(campaign,Number(trainerId)).first<{id:string;kind:string}>();
  const guard=checkRepairStartGuard({
    openOperationId:open?open.id:null,
    openOperationKind:open?open.kind:null,
    authorizedOperationId
  });
  if(!guard.ok)fail(guard.status,guard.code.toUpperCase(),guard.message);
}

export function isMachineOperational(entity:Pick<Entity,'category'|'poi_id'|'state'>){
  return entity.category==='machine'&&entity.poi_id!==null&&entity.state.power==='on'&&entity.state.integrity==='intact';
}

async function loadAction(db:D1Database,m:Member,id:number,type:unknown,terminalRequest=false){
  const [stored,device]=await Promise.all([
    db.prepare('SELECT record FROM scene_entity_instances WHERE campaign=? AND entity=?')
      .bind(m.campaignId,id).first<{record:string}>(),
    poweredDevice(db,m)
  ]);
  if(!stored)fail(404,'ENTITY_NOT_AVAILABLE');
  if(!device)fail(403,'DEVICE_OFF');
  const entity=JSON.parse(stored.record) as Entity;
  const terminal=terminalRequest?await db.prepare('SELECT revision,config,secret_verifier FROM scene_terminal_profiles WHERE campaign=? AND entity=?')
    .bind(m.campaignId,id).first<TerminalRow>():null;
  if(terminalRequest&&(entity.category!=='terminal'||entity.state.power!=='on'||entity.state.integrity==='destroyed'||!terminal||type==='ACCESS'&&!terminalSupported((JSON.parse(terminal.config) as Profile).mode)))
    fail(403,'TERMINAL_ACCESS_UNAVAILABLE');
  const hosts=type==='PORYGON'?await hostedPokemon(db,m,device.revision):[];
  const action=trainerActions(entity.category,entity.config,JSON.parse(device.modules??'[]'),device,m.trainerId!,hosts,!!terminal,entity.installed).find(a=>a.type===type);
  if(!entity.poi_id||!action)fail(403,'ENTITY_ACTION_UNAVAILABLE');
  const context=await interactionContext(db,m,Number(entity.poi_id),id);
  return {stored,entity,action,context,device,hosts,terminal};
}

function sceneGuard(m:Member,id:number,{stored,context,device,terminal,action}:Awaited<ReturnType<typeof loadAction>>,hostId?:number){
  const c=m.campaignId,t=m.trainerId;
  return {sql:`
    EXISTS(SELECT 1 FROM scene_master_state WHERE campaign=? AND data=?)
    AND EXISTS(SELECT 1 FROM scene_entity_instances WHERE campaign=? AND entity=? AND record=?)
    AND EXISTS(SELECT 1 FROM roster r JOIN trainers t ON t.campaign=r.campaign AND t.id=r.trainer
      WHERE r.campaign=? AND r.trainer=? AND r.revision=? AND t.powered=1)
    AND NOT EXISTS(SELECT 1 FROM audio_encounters b JOIN audio_participants a ON a.campaign=b.campaign AND a.battle=b.id
      WHERE b.campaign=? AND a.trainer=? AND b.status IN ('active','paused'))
    ${action.type==='NERO'?`AND ${rocketAvailableSql}`:''}
    ${terminal?'AND EXISTS(SELECT 1 FROM scene_terminal_profiles WHERE campaign=? AND entity=? AND revision=?)':''}
    ${hostId===undefined?'':`AND EXISTS(SELECT 1 FROM holders h JOIN profiles f ON f.campaign=h.campaign AND f.pokemon=h.pokemon
      WHERE h.campaign=? AND h.trainer=? AND h.pokemon=? AND f.porygon=1)`}`,
    params:[c,context.snapshot,c,id,stored.record,c,t,device.revision,c,t,...(action.type==='NERO'?[c]:[]),...(terminal?[c,id,terminal.revision]:[]),...(hostId===undefined?[]:[c,t,hostId])]};
}

export async function prepareEntityRepairStart(db:D1Database,m:Member,account:string,entityId:number,requestKey:string,b:Input){
  const c=m.campaignId,t=m.trainerId!;
  const stockId=b.inventoryId;
  if(stockId!=null&&!validId(stockId))fail(400,'INVALID_ENTITY_INVENTORY');
  const machineInput=b.machineValues===undefined&&b.circuitOverrides===undefined?null:
    await hash(JSON.stringify([b.machineValues,b.circuitOverrides]));
  const fingerprint=b.roll==null?machineInput:await hash(JSON.stringify(machineInput===null?b.roll:[b.roll,machineInput]));
  const planned=await loadAction(db,m,entityId,'REPAIR',false);
  const {entity,action,context,device,hosts}=planned;
  if(action.mode!=='test'&&b.roll!=null)fail(400,'ENTITY_TEST_NOT_CONFIGURED');
  const itemId=action.itemId,quantity=action.quantity;
  const needsItem=itemId!==null;
  if(needsItem?!validId(stockId):stockId!=null)
    fail(400,'ENTITY_COMPONENT_REQUIRED','Seleziona il componente richiesto.');
  const stock=needsItem?await entityStock(db,c,t,Number(stockId),itemId!,quantity):null;
  const machine=action.mode==='simple'?action.machinery:undefined;
  if(!machine&&machineInput)fail(400,'MACHINE_CONTROLS_NOT_CONFIGURED');
  const machineResult=machine?evaluateMachine(machine,b.machineValues,b.circuitOverrides,itemId,quantity):null;
  const testResult=action.mode==='test'?entityTestRoll(b.roll,device,t,action,undefined):null;
  let puzzle:PuzzleRun|null=null;
  if(action.mode==='minigame'){
    const prior=await db.prepare(`SELECT puzzle_json FROM scene_entity_operations WHERE campaign=? AND trainer_id=?
      AND entity_id=? AND interaction_type='REPAIR' AND puzzle_json IS NOT NULL ORDER BY id DESC LIMIT 1`).bind(c,t,entityId)
      .first<string>('puzzle_json');
    const component=stock&&action.puzzles.some(spec=>spec.type==='system_repair')
      ?{id:String(stockId),name:stock.item.name,description:'',imageUrl:'',quantity,category:'componente' as const,
        compatibilityTags:[],state:'integro' as const,consumable:false}:undefined;
    puzzle=createPuzzle(action.puzzles,prior?JSON.parse(prior) as PuzzleRun:undefined,component);
  }
  const result=puzzle?null:machineResult??testResult;
  const guard=sceneGuard(m,entityId,planned,hosts[0]?.id);
  const insertSql=`INSERT INTO scene_entity_operations
    (campaign,entity_id,trainer_id,requester,context_revision,request_key,interaction_type,entity_revision,location,position_revision,config_json,roll_fingerprint,result_json,inventory_id,inventory_item,puzzle_json,reserved_quantity)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?`;
  const insertValues=[c,entityId,t,account,m.revision,requestKey,'REPAIR',Number(entity.revision),context.location,context.revision,
    JSON.stringify(action),fingerprint,result?JSON.stringify(result):null,stockId??null,stock?itemId:null,
    puzzle?JSON.stringify(puzzle):null,stock?quantity:1];
  const whereSql=`${guard.sql} AND ${memberGuard}
    AND (? IS NULL OR (SELECT count(*) FROM scene_entity_operations
      WHERE campaign=? AND trainer_id=? AND entity_id=? AND interaction_type='REPAIR')<?)
    AND (? IS NULL OR EXISTS(SELECT 1 FROM bags WHERE campaign=? AND trainer=? AND token=?))
    AND (? IS NULL OR EXISTS(SELECT 1 FROM campaign_clock WHERE campaign=? AND revision=?))`;
  const whereParams=[...guard.params,...identity(m,account),action.limit,c,t,entityId,action.limit,
    stock?.token??null,c,t,stock?.token??null,result?device.clockRevision:null,c,device.clockRevision];
  return {planned,action,stock,testResult,result,puzzle,insertSql,insertValues,whereSql,whereParams,deviceRevision:device.revision};
}

async function start(db:D1Database,m:Member,account:string,b:Input,onInventoryChanged:(trainerId:string)=>void){
  const {entityId:id,type,requestKey:key}=b;
  const terminalRequest=b.terminalPurpose==='unlock';
  if(!m.trainerId)fail(403,'TRAINER_REQUIRED');
  if(b.action!=='start'||!validId(id)||typeof type!=='string'||typeof key!=='string'||!/^[A-Za-z0-9_-]{16,80}$/.test(key)||
    Object.keys(b).some(k=>!['action','entityId','type','requestKey','roll','inventoryId','machineValues','circuitOverrides',...(terminalRequest?['terminalPurpose','answer']:[])].includes(k)))fail(400,'INVALID_ENTITY_OPERATION');
  const c=m.campaignId,t=m.trainerId;
  const stockId=b.inventoryId;
  if(stockId!=null&&!validId(stockId))fail(400,'INVALID_ENTITY_INVENTORY');
  const machineInput=b.machineValues===undefined&&b.circuitOverrides===undefined?null:
    await hash(JSON.stringify([b.machineValues,b.circuitOverrides]));
  const fingerprint=terminalRequest
    ?(b.roll==null?'terminal:unlock':'terminal:unlock:'+await hash(JSON.stringify(b.roll)))
    :b.roll==null?machineInput:await hash(JSON.stringify(machineInput===null?b.roll:[b.roll,machineInput]));
  const read=()=>db.prepare('SELECT * FROM scene_entity_operations WHERE campaign=? AND trainer_id=? AND request_key=?')
    .bind(c,t,key).first<EntityOperationRow>();
  const check=async(row:EntityOperationRow)=>{
    if(row.requester!==account||row.context_revision!==m.revision||row.entity_id!==id||row.interaction_type!==type||row.roll_fingerprint!==fingerprint||row.inventory_id!==(stockId??null))
      fail(409,'ENTITY_REQUEST_KEY_CONFLICT','Richiesta già utilizzata.');
    if(row.status==='pending'&&row.result_json===null&&row.puzzle_json){
      await livePuzzle(db,m,row,account);
      const run=JSON.parse(row.puzzle_json) as PuzzleRun;
      return {...publicOperation(row),challenge:puzzleChallenge(row.id,JSON.parse(row.config_json).label,run)};
    }
    return publicOperation(row);
  };
  const existing=await read();
  if(existing)return check(existing);
  if(type==='REPAIR')await assertRepairStartGuard(db,c,t,null);
  const planned=await loadAction(db,m,id,type,terminalRequest);
  const {entity,action,context,device,hosts,terminal}=planned;
  const extraGrants=await grantKey(t,id,type);
  if(action.mode!=='test'&&b.roll!=null)fail(400,'ENTITY_TEST_NOT_CONFIGURED');
  const input=(b.roll??null) as (Input&{pokemonId?:unknown})|null;
  const selected=input?.pokemonId;
  const option=action.mode==='test'&&action.type==='PORYGON'
    ?(selected===undefined?action.pokemonOptions?.[0]:action.pokemonOptions?.find(entry=>entry.pokemonId===selected)):undefined;
  if(action.mode==='test'&&action.type==='PORYGON'&&!option)fail(403,'PORYGON_NOT_HOSTED');
  const host=option?hosts.find(candidate=>candidate.id===option.pokemonId):undefined;
  const roll=host&&input?Object.fromEntries(Object.entries(input).filter(([key])=>key!=='pokemonId')):b.roll;
  if(terminal&&type!=='ACCESS'&&b.answer!=null)fail(400,'INVALID_TERMINAL_ANSWER');
  const profile=terminal?JSON.parse(terminal.config) as Profile:null;
  const virtualItem=type==='ACCESS'&&profile?.mode==='virtual_item';
  const itemId=virtualItem?profile!.itemId:action.itemId,quantity=virtualItem?1:action.quantity;
  const needsItem=itemId!==null;
  if(needsItem?!validId(stockId)||virtualItem&&b.answer!=null:stockId!=null)
    fail(400,'ENTITY_COMPONENT_REQUIRED','Seleziona il componente richiesto.');
  const stock=needsItem?await entityStock(db,c,t,Number(stockId),itemId!,quantity):null;
  const machine=action.mode==='simple'?action.machinery:undefined;
  if(!machine&&machineInput)fail(400,'MACHINE_CONTROLS_NOT_CONFIGURED');
  const machineResult=machine?evaluateMachine(machine,b.machineValues,b.circuitOverrides,itemId,quantity):null;
  const accepted=terminal&&type==='ACCESS'?(virtualItem?true:await acceptsTerminalAnswer(terminal,profile!.mode,b.answer)):null;
  const testResult=action.mode==='test'?{...option,...entityTestRoll(roll,device,t,
    option?{...action,pool:option.pool,formula:option.formula}:action,host)}:null;
  let puzzle:PuzzleRun|null=null;
  if(action.mode==='minigame'&&(!terminal||type!=='ACCESS'||accepted===true)){
    const prior=await db.prepare(`SELECT puzzle_json FROM scene_entity_operations WHERE campaign=? AND trainer_id=?
      AND entity_id=? AND interaction_type=? AND puzzle_json IS NOT NULL ORDER BY id DESC LIMIT 1`).bind(c,t,id,type)
      .first<string>('puzzle_json');
    const component=stock&&action.puzzles.some(spec=>spec.type==='system_repair')
      ?{id:String(stockId),name:stock.item.name,description:'',imageUrl:'',quantity,category:'componente' as const,
        compatibilityTags:[],state:'integro' as const,consumable:false}:undefined;
    puzzle=createPuzzle(action.puzzles,prior?JSON.parse(prior) as PuzzleRun:undefined,component);
  }
  const result=puzzle?null:terminal
    ?(type==='ACCESS'?{outcome:accepted?'success':'failure',credentialAccepted:accepted}:testResult??{outcome:'success'})
    :machineResult??testResult;
  const config=terminal?{...action,terminalRevision:terminal.revision,terminalCredential:accepted===true}:action;
  const guard=sceneGuard(m,id,planned,host?.id??hosts[0]?.id);
  const insert=db.prepare(`INSERT INTO scene_entity_operations
    (campaign,entity_id,trainer_id,requester,context_revision,request_key,interaction_type,entity_revision,location,position_revision,config_json,roll_fingerprint,result_json,inventory_id,inventory_item,puzzle_json,reserved_quantity)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ${guard.sql} AND ${memberGuard}
    AND NOT EXISTS(SELECT 1 FROM as_operations o WHERE o.campaign=? AND o.trainer=? AND o.status='started')
    AND (? IS NULL OR (SELECT count(*) FROM scene_entity_operations
      WHERE campaign=? AND trainer_id=? AND entity_id=? AND interaction_type=?)<?+(SELECT count(*) FROM audit WHERE campaign=? AND action LIKE 'entity.extra_attempt/'||?||'/%'))
    AND (? IS NULL OR EXISTS(SELECT 1 FROM bags WHERE campaign=? AND trainer=? AND token=?))
    AND (? IS NULL OR EXISTS(SELECT 1 FROM campaign_clock WHERE campaign=? AND revision=?))
    ON CONFLICT DO NOTHING`)
    .bind(c,id,t,account,m.revision,key,type,Number(entity.revision),context.location,context.revision,JSON.stringify(config),fingerprint,
      result?JSON.stringify(result):null,stockId??null,stock?itemId:null,puzzle?JSON.stringify(puzzle):null,stock?quantity:1,...guard.params,...identity(m,account),c,Number(t),action.limit,c,t,id,type,action.limit,c,extraGrants,
      stock?.token??null,c,t,stock?.token??null,result?device.clockRevision:null,c,device.clockRevision);
  if(testResult?.will){
    const [,will]=await db.batch([insert,db.prepare(`UPDATE roster SET revision=revision+1,state=json_set(state,?,?)
      WHERE campaign=? AND trainer=? AND revision=? AND changes()=1`).bind(
        host?`$.pokemon[${host.index}].values.willCurrent`:'$.trainer.willCurrent',testResult.will.after,c,t,device.revision)]);
    if(will.meta.changes)onInventoryChanged(t);
  }else{
    const added=await insert.run();
    if(stock&&added.meta.changes)onInventoryChanged(t);
  }
  const saved=await read();
  if(saved)return check(saved);
  fail(409,'ENTITY_OPERATION_NOT_STARTED','Tentativo già aperto, esaurito o condizioni cambiate.');
}

export async function prepareEntityRepairResolve(
  db:D1Database,m:Member,account:string,row:EntityOperationRow,b:Input
){
  const {decision}=b,effects=b.effects??[],outcome=b.outcome??'success',consume=b.consume??false,install=b.install??false;
  const id=row.id,c=m.campaignId;
  if((decision!=='approve'&&decision!=='reject'&&decision!=='cancel')||
    !Array.isArray(effects)||effects.length>30||typeof consume!=='boolean'||typeof install!=='boolean'||consume&&install||
    decision!=='approve'&&(effects.length||consume||install)||install&&outcome!=='success'||
    (outcome!=='success'&&outcome!=='failure'))fail(400,'INVALID_ENTITY_DECISION');
  const key=await hash(JSON.stringify(install?[decision,outcome,effects,'install']:consume?[decision,outcome,effects,consume]:[decision,outcome,effects]));
  if(decision==='approve'&&row.puzzle_json&&!row.result_json)fail(409,'PUZZLE_UNFINISHED','Minigioco non concluso.');
  const actor:Member={...m,role:'trainer',trainerId:String(row.trainer_id),revision:row.context_revision};
  const terminalRevision=(JSON.parse(row.config_json) as {terminalRevision?:number}).terminalRevision;
  const guard=decision==='approve'?await loadAction(db,actor,row.entity_id,row.interaction_type,terminalRevision!==undefined):null;
  if(guard?.terminal&&guard.terminal.revision!==terminalRevision)unavailable();
  if((consume||install)&&row.inventory_id===null)fail(400,'NO_RESERVED_TERMINAL_ITEM');
  const stock=guard&&row.inventory_id!==null?await entityStock(db,c,String(row.trainer_id),row.inventory_id,
    row.inventory_item!,row.reserved_quantity,{reserved:true,consume,install}):null;
  if(guard&&(Number(guard.entity.revision)!==row.entity_revision||guard.context.location!==row.location||
    guard.context.revision!==row.position_revision))unavailable();

  const ids=new Set<number>();
  for(const effect of effects){
    if(!effect||!validId(effect.entityId)||!Number.isSafeInteger(effect.expectedRevision)||!effect.state||
      typeof effect.state!=='object'||Array.isArray(effect.state)||!Object.keys(effect.state).length||ids.has(effect.entityId))
      fail(400,'INVALID_ENTITY_EFFECT');
    ids.add(effect.entityId);
  }
  const records=effects.length?(await db.prepare(`SELECT entity,record FROM scene_entity_instances
    WHERE campaign=? AND entity IN (SELECT value FROM json_each(?))`).bind(c,JSON.stringify([...ids]))
    .all<{entity:number;record:string}>()).results:[];
  const byId=new Map(records.map(record=>[record.entity,record.record]));
  const updates=effects.map(effect=>{
    const before=byId.get(effect.entityId);
    if(!before)fail(404,'ENTITY_NOT_AVAILABLE');
    const entity=JSON.parse(before) as Entity;
    if(Number(entity.revision)!==effect.expectedRevision)unavailable();
    entity.state=nextState(entity.category,entity.state,effect.state);
    entity.revision=Number(entity.revision)+1;
    return {id:effect.entityId,before,after:JSON.stringify(entity)};
  });
  const storedResult=row.result_json?JSON.parse(row.result_json):null;
  if(install){
    const machine=guard?.action.mode==='simple'?guard.action.machinery:undefined;
    const slots=storedResult?.slots;
    if(!guard||!stock||!machine||storedResult?.outcome!=='success'||!Array.isArray(slots)||
      !slots.length||slots.length!==row.reserved_quantity||new Set(slots).size!==slots.length)
      fail(409,'MACHINE_INSTALL_UNAVAILABLE');
    const update=updates.find(entry=>entry.id===row.entity_id);
    const before=guard.stored.record;
    const entity=JSON.parse(update?.after??before) as Entity;
    const installed={...entity.installed};
    const components={...entity.installedComponents};
    for(const slot of slots){
      if(typeof slot!=='string'||Object.hasOwn(installed,slot)||!machine.elements.some(element=>
        element.id===slot&&element.type==='item_slot'&&element.itemId===row.inventory_item))
        fail(409,'MACHINE_SLOT_CHANGED');
      Object.defineProperty(installed,slot,{value:row.inventory_item,enumerable:true});
      Object.defineProperty(components,slot,{value:stock.item,enumerable:true});
    }
    entity.installed=installed;
    entity.installedComponents=components;
    entity.revision=Number(guard.entity.revision)+1;
    const after=JSON.stringify(entity);
    if(update)update.after=after;
    else updates.push({id:row.entity_id,before,after});
  }
  const plan=JSON.stringify(updates);
  const hostId=guard?.action.type==='PORYGON'?(storedResult?.pokemonId??guard.hosts[0]?.id):undefined;
  if(hostId!==undefined&&!guard?.hosts.some(host=>host.id===hostId))unavailable();
  const current=guard?sceneGuard(actor,row.entity_id,guard,hostId):null;
  const status=decision==='approve'?'applied':decision==='reject'?'rejected':'cancelled';
  const moduleResponse=decision==='approve'&&['SCAN','TRACE','REPAIR'].includes(row.interaction_type);
  const generic=JSON.stringify({title:'Esito registrato',description:'Nessuna informazione aggiuntiva autorizzata.'});
  const earned=moduleResponse&&outcome==='success'&&storedResult?.outcome==='success';
  const resultSql=terminalRevision!==undefined&&decision==='approve'
    ?`json_set(result_json,'$.terminalGranted',json(?))`:earned?`CASE WHEN EXISTS(SELECT 1 FROM responses WHERE campaign=? AND module_id=? AND
      is_secret=0 AND is_active=1 AND trainer_scope_id IN (0,?) AND successes<=?)
    THEN json_set(result_json,'$.response',json((SELECT json_object('tier',successes,'label',success_label,
      'title',title,'description',description,'telemetry',telemetry) FROM responses WHERE campaign=? AND module_id=?
      AND is_secret=0 AND is_active=1 AND trainer_scope_id IN (0,?) AND successes<=?
      ORDER BY successes DESC,trainer_scope_id DESC LIMIT 1))) ELSE result_json END`
    :moduleResponse?`json_set(coalesce(result_json,'{}'),'$.response',json(?))`:'result_json';
  const tier=[c,row.interaction_type,row.trainer_id,storedResult?.successes??0];
  const resultParams=terminalRevision!==undefined&&decision==='approve'
    ?[JSON.stringify(outcome==='success'&&(storedResult?.outcome==='success'||storedResult?.requiresMasterReview===true)&&
      (row.interaction_type!=='ACCESS'||storedResult?.credentialAccepted===true))]:earned?[...tier,...tier]:moduleResponse?[generic]:[];
  const guardSql=`${memberGuard}
    ${current?`AND ${current.sql} AND ${memberGuard}`:''}
    ${stock?`AND EXISTS(SELECT 1 FROM bags WHERE campaign=? AND trainer=? AND token=?)
      AND EXISTS(SELECT 1 FROM reservations WHERE campaign=? AND trainer=? AND inventory=? AND quantity${install?'=':'>='}?)`:''}
    ${install?`AND NOT EXISTS(SELECT 1 FROM team_settings WHERE campaign=? AND trainer=? AND device=?)`:''}
    AND NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(SELECT 1 FROM scene_entity_instances e
      WHERE e.campaign=? AND e.entity=j.value->>'$.id' AND e.record=j.value->>'$.before'))`;
  const guardParams=[
    ...identity(m,account),
    ...(current?[...current.params,...identity(actor,row.requester)]:[]),
    ...(stock?[c,row.trainer_id,stock.token,c,row.trainer_id,row.inventory_id,row.reserved_quantity]:[]),
    ...(install?[c,row.trainer_id,row.inventory_id]:[]),
    plan,c
  ];
  return {
    key,status,resultSql,resultParams,guardSql,guardParams,
    stock,updates,plan,
    buildFollowUp:(gateSql:string,gateParams:unknown[])=>{
      const extra:D1PreparedStatement[]=[];
      extra.push(db.prepare(`UPDATE scene_entity_operations SET status=?,decision_key=?,result_json=${resultSql}
        WHERE campaign=? AND id=? AND status='pending' AND ${gateSql}`)
        .bind(status,key,...resultParams,c,id,...gateParams));
      if(stock?.next)extra.push(db.prepare(`UPDATE bags SET items=?,token=? WHERE campaign=? AND trainer=? AND ${gateSql}`)
        .bind(stock.next.items,stock.next.token,c,row.trainer_id,...gateParams));
      if(updates.length)extra.push(db.prepare(`UPDATE scene_entity_instances SET record=j.value->>'$.after'
        FROM json_each(?) j WHERE campaign=? AND entity=j.value->>'$.id' AND ${gateSql}`)
        .bind(plan,c,...gateParams));
      extra.push(db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE ${gateSql}`)
        .bind(c,account,'entity.operation.'+decision+'/'+id,...gateParams));
      return extra;
    }
  };
}

async function extraAttempt(db:D1Database,m:Member,account:string,b:Input){
  if(Object.keys(b).some(k=>!['action','id','requestKey'].includes(k)))fail(400,'INVALID_EXTRA_ATTEMPT');
  const {id,requestKey}=b;
  if(!validId(id)||typeof requestKey!=='string'||!/^[A-Za-z0-9_-]{16,80}$/.test(requestKey))fail(400,'INVALID_EXTRA_ATTEMPT');
  const c=m.campaignId;
  const row=await db.prepare('SELECT trainer_id,entity_id,interaction_type FROM scene_entity_operations WHERE campaign=? AND id=?')
    .bind(c,id).first<{trainer_id:number;entity_id:number;interaction_type:string}>();
  if(!row||row.interaction_type==='distribution')fail(404,'ENTITY_OPERATION_NOT_FOUND','Tentativo non disponibile.');
  const grant=await grantKey(row.trainer_id,row.entity_id,row.interaction_type);
  const receiptHash=await hash(requestKey);
  const receipt='entity.extra_receipt/'+receiptHash+'/'+grant;
  const old=await db.prepare(`SELECT action FROM audit WHERE campaign=? AND action LIKE 'entity.extra_receipt/'||?||'/%' LIMIT 2`)
    .bind(c,receiptHash).all<{action:string}>();
  if(old.results.length){
    if(old.results.length===1&&old.results[0].action===receipt)return {ok:true,duplicate:true};
    fail(409,'ENTITY_REQUEST_KEY_CONFLICT','Richiesta già utilizzata.');
  }
  await db.batch([
    db.prepare('INSERT INTO audit(campaign,account,action) VALUES(?,?,?)').bind(c,account,'entity.extra_attempt/'+grant+'/'+id),
    db.prepare('INSERT INTO audit(campaign,account,action) VALUES(?,?,?)').bind(c,account,receipt)
  ]);
  return {ok:true};
}

async function resolve(db:D1Database,m:Member,account:string,b:Input,onInventoryChanged:(trainerId:string)=>void,onSceneChanged:()=>void){
  const {id}=b;
  if(b.action!=='resolve'||!validId(id))fail(400,'INVALID_ENTITY_DECISION');
  const c=m.campaignId;
  const read=()=>db.prepare('SELECT * FROM scene_entity_operations WHERE campaign=? AND id=?').bind(c,id).first<EntityOperationRow>();
  const row=await read();
  if(!row||row.interaction_type==='DECRYPT')fail(404,'ENTITY_OPERATION_NOT_FOUND');
  if(row.interaction_type==='distribution')return resolveDistribution(db,m,account,b,onInventoryChanged);
  const linked=await repairLink(db,c,id);
  if(linked)fail(409,'LINKED_REPAIR_OPERATION','Riparazione da riconciliare nelle Attività Secondarie.');
  const {decision}=b,effects=b.effects??[],outcome=b.outcome??'success',consume=b.consume??false,install=b.install??false;
  if((decision!=='approve'&&decision!=='reject'&&decision!=='cancel')||
    !Array.isArray(effects)||effects.length>30||typeof consume!=='boolean'||typeof install!=='boolean'||consume&&install||
    decision!=='approve'&&(effects.length||consume||install)||install&&outcome!=='success'||
    (outcome!=='success'&&outcome!=='failure'))fail(400,'INVALID_ENTITY_DECISION');
  const replayKey=await hash(JSON.stringify(install?[decision,outcome,effects,'install']:consume?[decision,outcome,effects,consume]:[decision,outcome,effects]));
  const closed=(op:EntityOperationRow)=>{
    if(op.decision_key!==replayKey)fail(409,'ENTITY_OPERATION_CLOSED','Tentativo già chiuso.');
    return publicOperation(op);
  };
  if(row.status!=='pending')return closed(row);
  const {key,status,resultSql,resultParams,guardSql,guardParams,stock,updates,plan}=await prepareEntityRepairResolve(db,m,account,row,b);
  const statements=[
    db.prepare(`UPDATE scene_entity_operations SET status=?,decision_key=?,result_json=${resultSql}
      WHERE campaign=? AND id=? AND status='pending' AND ${guardSql}`)
      .bind(status,key,...resultParams,c,id,...guardParams)
  ];
  if(stock?.next)statements.push(db.prepare('UPDATE bags SET items=?,token=? WHERE campaign=? AND trainer=? AND changes()=1')
    .bind(stock.next.items,stock.next.token,c,row.trainer_id));
  if(updates.length)statements.push(db.prepare(`UPDATE scene_entity_instances SET record=j.value->>'$.after'
    FROM json_each(?) j WHERE campaign=? AND entity=j.value->>'$.id' AND changes()=1`).bind(plan,c));
  statements.push(db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()>0')
    .bind(c,account,'entity.operation.'+decision+'/'+id));
  const [changed]=await db.batch(statements);
  if(row.inventory_id!==null&&changed.meta.changes)onInventoryChanged(String(row.trainer_id));
  if(updates.length&&changed.meta.changes)onSceneChanged();
  const updated=await read();
  if(!updated||updated.status==='pending')unavailable();
  return closed(updated!);
}

export async function livePuzzle(db:D1Database,m:Member,row:EntityOperationRow,account:string){
  const stored=JSON.parse(row.config_json) as {terminalRevision?:number;documentId?:number};
  if(row.interaction_type==='DECRYPT'){
    if(stored.terminalRevision===undefined||!stored.documentId)fail(404,'PUZZLE_NOT_FOUND');
    return terminalPuzzleGuard(db,m,account,row.entity_id,stored.terminalRevision,stored.documentId,
      row.entity_revision,row.location,row.position_revision);
  }
  const action=await loadAction(db,m,row.entity_id,row.interaction_type,stored.terminalRevision!==undefined);
  if(action.action.mode!=='minigame'||Number(action.entity.revision)!==row.entity_revision||
    action.context.location!==row.location||action.context.revision!==row.position_revision||
    action.terminal&&action.terminal.revision!==stored.terminalRevision)unavailable();
  const guard=sceneGuard(m,row.entity_id,action,action.hosts[0]?.id);
  if(row.inventory_id!==null){
    const stock=await entityStock(db,m.campaignId,String(row.trainer_id),row.inventory_id,row.inventory_item!,
      row.reserved_quantity,{reserved:true});
    guard.sql+=` AND EXISTS(SELECT 1 FROM bags WHERE campaign=? AND trainer=? AND token=?)
      AND EXISTS(SELECT 1 FROM reservations WHERE campaign=? AND trainer=? AND inventory=? AND quantity>=?)`;
    guard.params.push(m.campaignId,m.trainerId,stock.token,m.campaignId,m.trainerId,row.inventory_id,row.reserved_quantity);
  }
  return guard;
}

async function playPuzzle(db:D1Database,m:Member,account:string,b:Input){
  const id=b.id;
  if(!validId(id))fail(400,'INVALID_PUZZLE_REQUEST');
  const c=m.campaignId;
  const row=await db.prepare('SELECT * FROM scene_entity_operations WHERE campaign=? AND id=?').bind(c,id).first<EntityOperationRow>();
  const isMaster=m.role==='master';
  if(!row?.puzzle_json||!isMaster&&(row.requester!==account||String(row.trainer_id)!==m.trainerId||row.context_revision!==m.revision))
    fail(404,'PUZZLE_NOT_FOUND');
  await assertRepairPuzzleOpen(db,m,row.id);
  const run=JSON.parse(row.puzzle_json) as PuzzleRun;
  const config=JSON.parse(row.config_json) as {label:string;terminalCredential?:boolean};
  const challenge=()=>puzzleChallenge(row.id,config.label,run);
  const now=puzzleNow();
  let evaluation:ReturnType<typeof checkPuzzle>['evaluation']|undefined;
  let result:PuzzleResult|null|undefined;
  let sequence:string[]|undefined;
  let guard:Awaited<ReturnType<typeof livePuzzle>>|null=null;
  if(isMaster){
    if(row.interaction_type==='DECRYPT')fail(404,'PUZZLE_NOT_FOUND');
    if(b.action!=='puzzle_direct'||typeof b.requestKey!=='string'||!/^[A-Za-z0-9_-]{16,80}$/.test(b.requestKey))
      fail(400,'INVALID_PUZZLE_REQUEST');
    const fingerprint=await hash(JSON.stringify([b.command,b.value]));
    if(run.directorReceipt?.key===b.requestKey){
      if(run.directorReceipt.hash!==fingerprint)fail(409,'PUZZLE_RECEIPT_CONFLICT');
      return {duplicate:true};
    }
    if(row.status!=='pending')fail(409,'ENTITY_OPERATION_CLOSED');
    result=directPuzzle(run,b.command,b.value,now,row.result_json!==null);
    run.directorReceipt={key:b.requestKey,hash:fingerprint};
  }else{
    let submission:Record<string,unknown>|null=null;
    let fingerprint:string|undefined;
    if(b.action==='puzzle_submit'){
      if(!Number.isSafeInteger(b.version)||typeof b.requestKey!=='string'||!/^[A-Za-z0-9_-]{16,80}$/.test(b.requestKey)||
        !b.submission||typeof b.submission!=='object'||Array.isArray(b.submission)||JSON.stringify(b.submission).length>20000)
        fail(400,'INVALID_PUZZLE_REQUEST');
      submission=b.submission as Record<string,unknown>;
      fingerprint=await hash(JSON.stringify([b.version,submission]));
      if(run.receipt?.key===b.requestKey){
        if(run.receipt.hash!==fingerprint)fail(409,'PUZZLE_RECEIPT_CONFLICT');
        if(row.status!=='pending'||row.result_json!==null)return {challenge:null,evaluation:run.receipt.evaluation};
        await livePuzzle(db,m,row,account);
        return {challenge:challenge(),evaluation:run.receipt.evaluation};
      }
    }
    if(row.status!=='pending'||row.result_json!==null)return {...publicOperation(row),challenge:null};
    guard=await livePuzzle(db,m,row,account);
    if(run.deadline!==null&&run.deadline<=now){
      result={outcome:'failure',reason:'timeout',completedSteps:run.step};
      evaluation={solved:false,message:'Tempo esaurito.'};
    }else if(b.action==='puzzle_poll'){
      return {challenge:challenge()};
    }else if(b.action==='puzzle_memory'){
      sequence=memorySequence(run);
      run.issued=true;
    }else if(submission&&b.action==='puzzle_submit'){
      if(b.version!==run.version)fail(409,'PUZZLE_CHANGED','Tentativo modificato.');
      ({result,evaluation}=checkPuzzle(run,submission,now));
      run.receipt={key:b.requestKey as string,hash:fingerprint!,evaluation};
    }else fail(400,'INVALID_PUZZLE_REQUEST');
  }
  const nextResult=result===undefined?row.result_json:result===null?null:JSON.stringify({
    ...result,...(config.terminalCredential?{credentialAccepted:true}:{})
  });
  const status=row.interaction_type==='DECRYPT'&&result
    ?(result.outcome==='success'?'applied':'rejected'):'pending';
  const sql=db.prepare(`UPDATE scene_entity_operations SET puzzle_json=?,result_json=?,status=?
    WHERE campaign=? AND id=? AND status='pending' AND puzzle_json=? AND result_json IS ? AND ${memberGuard}
    ${guard?`AND ${guard.sql}`:''}`)
    .bind(JSON.stringify(run),nextResult,status,c,id,row.puzzle_json,row.result_json,...identity(m,account),...(guard?.params??[]));
  if(isMaster){
    const [write]=await db.batch([sql,db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1')
      .bind(c,account,'entity.puzzle/'+id+'/'+String(b.command))]);
    if(!write.meta.changes)fail(409,'PUZZLE_CHANGED','Tentativo modificato.');
    return {};
  }
  if(!(await sql.run()).meta.changes)fail(409,'PUZZLE_CHANGED','Tentativo modificato.');
  if(sequence)return {sequence};
  return {challenge:nextResult===null?challenge():null,evaluation};
}

export async function entityOperations(db:D1Database,m:Member,account:string,req:Request,master:boolean,onInventoryChanged:(trainerId:string)=>void,onSceneChanged:()=>void){
  if(master!== (m.role==='master'))fail(403,'ACTION_DENIED');
  if(req.method==='GET'){
    const c=m.campaignId;
    if(master){
      const {results}=await db.prepare(`SELECT o.id,o.entity_id,t.name trainer_name,o.interaction_type,o.status,
        o.result_json,CASE WHEN o.puzzle_json IS NULL THEN o.config_json ELSE
        json_set(o.config_json,'$.puzzleRun',json(o.puzzle_json)) END config_json,CASE WHEN o.inventory_id IS NULL THEN 0 ELSE o.reserved_quantity END reserved_quantity FROM scene_entity_operations o LEFT JOIN trainers t
        ON t.campaign=o.campaign AND t.id=o.trainer_id WHERE o.campaign=? AND o.interaction_type<>'DECRYPT'
        ORDER BY (o.status='pending') DESC,o.id DESC LIMIT 300`).bind(c).all();
      const opIds=results.map(entry=>Number((entry as {id:number}).id)).filter(Number.isSafeInteger);
      const links=opIds.length?(await db.prepare(`SELECT l.entity_operation_id,l.operation_id,o.trainer,o.status,
          (SELECT MAX(s.step_no) FROM as_session_steps s WHERE s.campaign=l.campaign AND s.operation=l.operation_id) step_no,
          ctl.execution_day,ctl.window_revision,ctl.budget_revision,ctl.requires_device,ctl.interruption,ctl.canonical_day
        FROM as_repair_links l
        JOIN as_operations o ON o.campaign=l.campaign AND o.id=l.operation_id
        LEFT JOIN as_session_control ctl ON ctl.campaign=l.campaign AND ctl.operation=l.operation_id
        WHERE l.campaign=? AND l.entity_operation_id IN (SELECT value FROM json_each(?))`)
        .bind(c,JSON.stringify(opIds)).all<{
          entity_operation_id:number;operation_id:string;trainer:number;status:string;step_no:number|null;
          execution_day:number|null;window_revision:number|null;budget_revision:number|null;
          requires_device:number|null;interruption:string|null;canonical_day:number|null;
        }>()).results:[];
      const root=links.length?await db.prepare('SELECT c.status,k.hour FROM campaigns c LEFT JOIN campaign_clock k ON c.id=k.campaign WHERE c.id=?')
        .bind(c).first<{status:string;hour:number|null}>():null;
      const byAttempt=new Map<number,{id:string;revision:number|null;suspended:boolean}>();
      for(const link of links){
        const hasControl=link.execution_day!==null&&root!==null;
        const suspended=link.status==='started'&&(!hasControl||await controlBlocked(db,c,link.trainer,{
          campaign:c,operation:link.operation_id,canonical_day:link.canonical_day!,execution_day:link.execution_day!,
          window_revision:link.window_revision!,budget_revision:link.budget_revision!,
          requires_device:link.requires_device!,interruption:link.interruption as AsSessionControlRow['interruption']
        },root!));
        byAttempt.set(link.entity_operation_id,{id:link.operation_id,revision:link.step_no,suspended});
      }
      const enriched=results.map(entry=>{
        const rec=entry as Record<string,unknown>;
        const asRepair=byAttempt.get(Number(rec.id));
        return asRepair?{...rec,asRepair}:rec;
      });
      return {ready:true,operations:enriched};
    }
    const {results}=await db.prepare(`SELECT * FROM scene_entity_operations
      WHERE campaign=? AND trainer_id=? AND requester=? ORDER BY id DESC LIMIT 100`).bind(c,m.trainerId,account).all<EntityOperationRow>();
    return {ready:true,operations:results.map(row=>publicOperation(row).operation)};
  }
  if(req.method!=='POST')fail(405,'METHOD');
  const b=await req.json<Input>().catch(()=>null);
  if(!b||typeof b!=='object'||Array.isArray(b))fail(400,'INVALID_ENTITY_OPERATION');
  if(['puzzle_poll','puzzle_memory','puzzle_submit','puzzle_direct'].includes(String(b.action)))
    return playPuzzle(db,m,account,b);
  if(master&&b.action==='extra_attempt')return extraAttempt(db,m,account,b);
  return master?resolve(db,m,account,b,onInventoryChanged,onSceneChanged):start(db,m,account,b,onInventoryChanged);
}
