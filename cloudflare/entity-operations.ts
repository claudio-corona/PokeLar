import {fail,hash,membershipSQL,type Member} from './auth.ts';
import {poweredDevice,trainerActions,hostedPokemon,rocketAvailableSql} from './entity-actions.ts';
import {nextState,type Entity} from './entities.ts';
import {interactionContext} from './locations.ts';
import {entityTestRoll} from './entity-rolls.ts';
import {acceptsTerminalAnswer,terminalSupported,type Profile,type TerminalRow} from './terminals.ts';
import {terminalStock} from './entity-stock.ts';

type Operation={id:number;entity_id:number;trainer_id:number;requester:string;context_revision:string;
  interaction_type:string;entity_revision:number;location:number;position_revision:number;status:string;
  inventory_id:number|null;inventory_item:number|null;decision_key:string|null;roll_fingerprint:string|null;config_json:string;result_json:string|null};
type Input=Record<string,unknown>;
const validId=(id:unknown):id is number=>typeof id==='number'&&Number.isSafeInteger(id)&&id>0;
const unavailable=()=>fail(409,'ENTITY_CONTEXT_CHANGED','Condizioni cambiate: rivaluta il tentativo.');
const publicOperation=(row:Operation)=>({operation:{id:row.id,entityId:row.entity_id,type:row.interaction_type,
  status:row.status,result:row.result_json?JSON.parse(row.result_json):null}});

const memberGuard=`EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role=?
  AND (role='master' OR trainerId=?) AND status='active' AND revision=?)`;
const identity=(m:Member,account:string)=>[m.campaignId,account,m.role,m.trainerId,m.revision];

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
  const action=trainerActions(entity.category,entity.config,JSON.parse(device.modules??'[]'),device,m.trainerId!,hosts,!!terminal).find(a=>a.type===type);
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

async function start(db:D1Database,m:Member,account:string,b:Input,onInventoryChanged:(trainerId:string)=>void){
  const {entityId:id,type,requestKey:key}=b;
  const terminalRequest=b.terminalPurpose==='unlock';
  if(!m.trainerId)fail(403,'TRAINER_REQUIRED');
  if(b.action!=='start'||!validId(id)||typeof type!=='string'||typeof key!=='string'||!/^[A-Za-z0-9_-]{16,80}$/.test(key)||
    Object.keys(b).some(k=>!['action','entityId','type','requestKey','roll',...(terminalRequest?['terminalPurpose','answer','inventoryId']:[])].includes(k)))fail(400,'INVALID_ENTITY_OPERATION');
  const c=m.campaignId,t=m.trainerId;
  const stockId=b.inventoryId;
  if(stockId!=null&&!validId(stockId))fail(400,'INVALID_ENTITY_INVENTORY');
  const fingerprint=terminalRequest
    ?(b.roll==null?'terminal:unlock':'terminal:unlock:'+await hash(JSON.stringify(b.roll)))
    :b.roll==null?null:await hash(JSON.stringify(b.roll));
  const read=()=>db.prepare('SELECT * FROM scene_entity_operations WHERE campaign=? AND trainer_id=? AND request_key=?')
    .bind(c,t,key).first<Operation>();
  const check=(row:Operation)=>{
    if(row.requester!==account||row.context_revision!==m.revision||row.entity_id!==id||row.interaction_type!==type||row.roll_fingerprint!==fingerprint||row.inventory_id!==(stockId??null))
      fail(409,'ENTITY_REQUEST_KEY_CONFLICT','Richiesta già utilizzata.');
    return publicOperation(row);
  };
  const existing=await read();
  if(existing)return check(existing);
  const planned=await loadAction(db,m,id,type,terminalRequest);
  const {entity,action,context,device,hosts,terminal}=planned;
  if(action.mode==='simple'&&b.roll!=null)fail(400,'ENTITY_TEST_NOT_CONFIGURED');
  const input=(b.roll??null) as (Input&{pokemonId?:unknown})|null;
  const selected=input?.pokemonId;
  const option=action.mode==='test'&&action.type==='PORYGON'
    ?(selected===undefined?action.pokemonOptions?.[0]:action.pokemonOptions?.find(entry=>entry.pokemonId===selected)):undefined;
  if(action.mode==='test'&&action.type==='PORYGON'&&!option)fail(403,'PORYGON_NOT_HOSTED');
  const host=option?hosts.find(candidate=>candidate.id===option.pokemonId):undefined;
  const roll=host&&input?Object.fromEntries(Object.entries(input).filter(([key])=>key!=='pokemonId')):b.roll;
  if(terminal&&type!=='ACCESS'&&b.answer!=null)fail(400,'INVALID_TERMINAL_ANSWER');
  const profile=terminal?JSON.parse(terminal.config) as Profile:null;
  const needsItem=type==='ACCESS'&&profile?.mode==='virtual_item';
  if(needsItem?!validId(stockId)||!validId(profile?.itemId)||b.answer!=null:stockId!=null)
    fail(400,'TERMINAL_ITEM_REQUIRED','Seleziona l’oggetto richiesto dal terminale.');
  const stock=needsItem?await terminalStock(db,c,t,Number(stockId),profile!.itemId!):null;
  const accepted=terminal&&type==='ACCESS'?(needsItem?true:await acceptsTerminalAnswer(terminal,profile!.mode,b.answer)):null;
  const testResult=action.mode==='test'?{...option,...entityTestRoll(roll,device,t,
    option?{...action,pool:option.pool,formula:option.formula}:action,host)}:null;
  const result=terminal
    ?(type==='ACCESS'?{outcome:accepted?'success':'failure',credentialAccepted:accepted}:testResult??{outcome:'success'})
    :testResult;
  const config=terminal?{...action,terminalRevision:terminal.revision}:action;
  const guard=sceneGuard(m,id,planned,host?.id??hosts[0]?.id);
  const insert=db.prepare(`INSERT INTO scene_entity_operations
    (campaign,entity_id,trainer_id,requester,context_revision,request_key,interaction_type,entity_revision,location,position_revision,config_json,roll_fingerprint,result_json,inventory_id,inventory_item)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ${guard.sql} AND ${memberGuard}
    AND (? IS NULL OR (SELECT count(*) FROM scene_entity_operations
      WHERE campaign=? AND trainer_id=? AND entity_id=? AND interaction_type=?)<?)
    AND (? IS NULL OR EXISTS(SELECT 1 FROM bags WHERE campaign=? AND trainer=? AND token=?))
    AND (? IS NULL OR EXISTS(SELECT 1 FROM campaign_clock WHERE campaign=? AND revision=?))
    ON CONFLICT DO NOTHING`)
    .bind(c,id,t,account,m.revision,key,type,Number(entity.revision),context.location,context.revision,JSON.stringify(config),fingerprint,
      result?JSON.stringify(result):null,stockId??null,stock?profile!.itemId:null,...guard.params,...identity(m,account),action.limit,c,t,id,type,action.limit,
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

async function resolve(db:D1Database,m:Member,account:string,b:Input,onInventoryChanged:(trainerId:string)=>void){
  const {id,decision}=b,effects=b.effects??[],outcome=b.outcome??'success',consume=b.consume??false;
  if(b.action!=='resolve'||!validId(id)||(decision!=='approve'&&decision!=='reject'&&decision!=='cancel')||
    !Array.isArray(effects)||effects.length>30||typeof consume!=='boolean'||b.install||decision!=='approve'&&(effects.length||consume)||
    (outcome!=='success'&&outcome!=='failure'))fail(400,'INVALID_ENTITY_DECISION');
  const c=m.campaignId;
  const read=()=>db.prepare('SELECT * FROM scene_entity_operations WHERE campaign=? AND id=?').bind(c,id).first<Operation>();
  const row=await read();
  if(!row)fail(404,'ENTITY_OPERATION_NOT_FOUND');
  const key=await hash(JSON.stringify(consume?[decision,outcome,effects,consume]:[decision,outcome,effects]));
  const closed=(op:Operation)=>{
    if(op.decision_key!==key)fail(409,'ENTITY_OPERATION_CLOSED','Tentativo già chiuso.');
    return publicOperation(op);
  };
  if(row.status!=='pending')return closed(row);
  const actor:Member={...m,role:'trainer',trainerId:String(row.trainer_id),revision:row.context_revision};
  const terminalRevision=(JSON.parse(row.config_json) as {terminalRevision?:number}).terminalRevision;
  const guard=decision==='approve'?await loadAction(db,actor,row.entity_id,row.interaction_type,terminalRevision!==undefined):null;
  if(guard?.terminal&&guard.terminal.revision!==terminalRevision)unavailable();
  if(consume&&row.inventory_id===null)fail(400,'NO_RESERVED_TERMINAL_ITEM');
  const stock=guard&&row.inventory_id!==null?await terminalStock(db,c,String(row.trainer_id),row.inventory_id,
    row.inventory_item!,{reserved:true,consume}):null;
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
  const plan=JSON.stringify(updates);
  const storedResult=row.result_json?JSON.parse(row.result_json):null;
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
    ?[JSON.stringify(outcome==='success'&&storedResult?.outcome==='success'&&
      (row.interaction_type!=='ACCESS'||storedResult?.credentialAccepted===true))]:earned?[...tier,...tier]:moduleResponse?[generic]:[];
  const statements=[
    db.prepare(`UPDATE scene_entity_operations SET status=?,decision_key=?,result_json=${resultSql}
      WHERE campaign=? AND id=? AND status='pending' AND ${memberGuard}
      ${current?`AND ${current.sql} AND ${memberGuard}`:''}
      ${stock?`AND EXISTS(SELECT 1 FROM bags WHERE campaign=? AND trainer=? AND token=?)
        AND EXISTS(SELECT 1 FROM reservations WHERE campaign=? AND trainer=? AND inventory=? AND quantity>=1)`:''}
      AND NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(SELECT 1 FROM scene_entity_instances e
        WHERE e.campaign=? AND e.entity=j.value->>'$.id' AND e.record=j.value->>'$.before'))`)
      .bind(status,key,...resultParams,c,id,...identity(m,account),
        ...(current?[...current.params,...identity(actor,row.requester)]:[]),
        ...(stock?[c,row.trainer_id,stock.token,c,row.trainer_id,row.inventory_id]:[]),plan,c)
  ];
  if(stock?.next)statements.push(db.prepare('UPDATE bags SET items=?,token=? WHERE campaign=? AND trainer=? AND changes()=1')
    .bind(stock.next.items,stock.next.token,c,row.trainer_id));
  if(updates.length)statements.push(db.prepare(`UPDATE scene_entity_instances SET record=j.value->>'$.after'
    FROM json_each(?) j WHERE campaign=? AND entity=j.value->>'$.id' AND changes()=1`).bind(plan,c));
  statements.push(db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()>0')
    .bind(c,account,'entity.operation.'+decision+'/'+id));
  const [changed]=await db.batch(statements);
  if(row.inventory_id!==null&&changed.meta.changes)onInventoryChanged(String(row.trainer_id));
  const updated=await read();
  if(!updated||updated.status==='pending')unavailable();
  return closed(updated!);
}

export async function entityOperations(db:D1Database,m:Member,account:string,req:Request,master:boolean,onInventoryChanged:(trainerId:string)=>void){
  if(master!== (m.role==='master'))fail(403,'ACTION_DENIED');
  if(req.method==='GET'){
    const c=m.campaignId;
    if(master){
      const {results}=await db.prepare(`SELECT o.id,o.entity_id,t.name trainer_name,o.interaction_type,o.status,
        o.result_json,o.config_json,CASE WHEN o.inventory_id IS NULL THEN 0 ELSE 1 END reserved_quantity FROM scene_entity_operations o LEFT JOIN trainers t
        ON t.campaign=o.campaign AND t.id=o.trainer_id WHERE o.campaign=?
        ORDER BY (o.status='pending') DESC,o.id DESC LIMIT 300`).bind(c).all();
      return {ready:true,operations:results};
    }
    const {results}=await db.prepare(`SELECT * FROM scene_entity_operations
      WHERE campaign=? AND trainer_id=? AND requester=? ORDER BY id DESC LIMIT 100`).bind(c,m.trainerId,account).all<Operation>();
    return {ready:true,operations:results.map(row=>publicOperation(row).operation)};
  }
  if(req.method!=='POST')fail(405,'METHOD');
  const b=await req.json<Input>().catch(()=>null);
  if(!b||typeof b!=='object'||Array.isArray(b))fail(400,'INVALID_ENTITY_OPERATION');
  return master?resolve(db,m,account,b,onInventoryChanged):start(db,m,account,b,onInventoryChanged);
}
