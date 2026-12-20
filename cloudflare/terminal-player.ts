import {fail,membershipSQL,type Env,type Member} from './auth.ts';
import {stream} from './archive.ts';
import {poweredDevice,trainerActions,hostedPokemon,rocketAvailableSql} from './entity-actions.ts';
import type {Entity} from './entities.ts';
import {interactionContext} from './locations.ts';
import {terminalSupported,type Profile,type TerminalRow} from './terminals.ts';
import {terminalItems,entityComponents} from './entity-stock.ts';
import {bag} from './inventory.ts';
import {createPuzzle,puzzleChallenge,puzzleSequence,type PuzzleRun} from './entity-puzzles.ts';

type Document={id:number;title:string;folder:string|null;acquired:number;decrypted?:number;text?:string|null;contentType?:string|null;
  object_key?:string|null;mime?:string|null};
const docScope=`d.campaign=? AND d.metadata->>'$.ownerTrainerId' IS NULL`;
const grantSql=`EXISTS(SELECT 1 FROM scene_entity_operations o WHERE o.campaign=? AND o.entity_id=? AND
  o.requester=? AND o.trainer_id=? AND o.context_revision=? AND o.status='applied' AND
  EXISTS(SELECT 1 FROM json_each(?) j WHERE j.value->>'$.type'=o.interaction_type
    AND (o.interaction_type<>'PORYGON' OR o.result_json->>'$.pokemonId' IS NULL OR EXISTS(
      SELECT 1 FROM json_each(j.value,'$.pokemonOptions') k WHERE k.value->>'$.pokemonId'=o.result_json->>'$.pokemonId'
      AND EXISTS(SELECT 1 FROM holders h JOIN profiles p ON p.campaign=h.campaign AND p.pokemon=h.pokemon
        WHERE h.campaign=o.campaign AND h.trainer=o.trainer_id AND h.pokemon=k.value->>'$.pokemonId' AND p.porygon=1))))
  AND o.config_json->>'$.terminalRevision'=? AND o.result_json->>'$.terminalGranted'=1)`;
const unavailable=()=>fail(403,'TERMINAL_ACCESS_UNAVAILABLE','Terminale non disponibile nella tua scena.');

async function terminalContext(db:D1Database,m:Member,account:string,id:number){
  const c=m.campaignId,t=m.trainerId;
  if(m.role!=='trainer'||!t)fail(403,'TRAINER_REQUIRED');
  const [device,terminal]=await Promise.all([
    poweredDevice(db,m),
    db.prepare(`SELECT t.revision,t.config,i.record FROM scene_terminal_profiles t
      JOIN scene_entity_instances i USING(campaign,entity) WHERE t.campaign=? AND t.entity=?`)
      .bind(c,id).first<Omit<TerminalRow,'secret_verifier'>&{record:string}>()
  ]);
  if(!device||!terminal)return unavailable();
  const entity=JSON.parse(terminal.record) as Entity;
  const config=JSON.parse(terminal.config) as Profile;
  if(entity.category!=='terminal'||entity.state.power!=='on'||entity.state.integrity==='destroyed'||!entity.poi_id)return unavailable();
  const hasPorygon=entity.config.interactions?.some(action=>
    action&&typeof action==='object'&&'type' in action&&action.type==='PORYGON');
  const hosts=hasPorygon?await hostedPokemon(db,m,device.revision):[];
  const actions=trainerActions(entity.category,entity.config,JSON.parse(device.modules??'[]'),device,t,hosts,true)
    .filter(action=>action.type!=='ACCESS'||terminalSupported(config.mode));
  if(!actions.length)return unavailable();
  const scene=await interactionContext(db,m,Number(entity.poi_id),id);
  const grantArgs=[c,id,account,t,m.revision,JSON.stringify(actions),terminal.revision];
  const contextSql=`EXISTS(SELECT 1 FROM scene_master_state WHERE campaign=? AND data=?)
    AND EXISTS(SELECT 1 FROM scene_terminal_profiles WHERE campaign=? AND entity=? AND revision=?)
    AND EXISTS(SELECT 1 FROM scene_entity_instances WHERE campaign=? AND entity=? AND record=?)
    AND EXISTS(SELECT 1 FROM roster r JOIN trainers t ON t.campaign=r.campaign AND t.id=r.trainer
      WHERE r.campaign=? AND r.trainer=? AND r.revision=? AND t.powered=1)
    AND NOT EXISTS(SELECT 1 FROM audio_encounters b JOIN audio_participants p ON p.campaign=b.campaign AND p.battle=b.id
      WHERE p.campaign=? AND p.trainer=? AND b.status IN ('active','paused'))
    AND EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role='trainer'
      AND trainerId=? AND revision=?)
    AND ${rocketAvailableSql}=?`;
  const contextArgs=[c,scene.snapshot,c,id,terminal.revision,c,id,terminal.record,c,t,device.revision,c,t,c,account,t,m.revision,c,device.rocketEnabled];
  if(!await db.prepare(`SELECT 1 WHERE ${contextSql}`).bind(...contextArgs).first())return unavailable();
  const accessSql=`${contextSql} AND ${grantSql}`;
  const accessArgs=[...contextArgs,...grantArgs];
  return {entity,terminal,config,actions,scene,contextSql,contextArgs,accessSql,accessArgs};
}

const decryptedGuard=(document:string)=>`EXISTS(SELECT 1 FROM scene_entity_operations o WHERE o.campaign=? AND o.entity_id=?
  AND o.requester=? AND o.trainer_id=? AND o.context_revision=? AND o.interaction_type='DECRYPT'
  AND o.status='applied' AND o.config_json->>'$.terminalRevision'=? AND o.config_json->>'$.documentId'=${document})`;
const decryptedSql=decryptedGuard('?');
const decryptedArgs=(m:Member,account:string,id:number,revision:number,document:number)=>{
  return [m.campaignId,id,account,m.trainerId,m.revision,revision,document];
};

export async function terminalPuzzleGuard(db:D1Database,m:Member,account:string,id:number,revision:number,
  document:number,entityRevision:number,location:number,positionRevision:number){
  const context=await terminalContext(db,m,account,id);
  const policy=context.config.documents.find(doc=>doc.id===document&&doc.titleVisible&&doc.readable);
  if(!policy?.puzzles?.length||context.terminal.revision!==revision||Number(context.entity.revision)!==entityRevision||
    context.scene.location!==location||context.scene.revision!==positionRevision)return unavailable();
  const sql=`${context.accessSql} AND EXISTS(SELECT 1 FROM documents d WHERE ${docScope} AND d.id=?)`;
  const params=[...context.accessArgs,m.campaignId,document];
  if(!await db.prepare(`SELECT 1 WHERE ${sql}`).bind(...params).first())return unavailable();
  return {sql,params};
}

async function startDocumentPuzzle(db:D1Database,m:Member,account:string,id:number,doc:Profile['documents'][number],
  context:Awaited<ReturnType<typeof terminalContext>>){
  const {terminal,entity,scene,accessSql,accessArgs}=context;
  const c=m.campaignId,t=m.trainerId;
  const puzzles=puzzleSequence(doc.puzzles,true);
  if(!puzzles)fail(501,'TERMINAL_PUZZLE_UNAVAILABLE','Minigioco non disponibile in questa versione.');
  const unlocked=decryptedArgs(m,account,id,terminal.revision,doc.id);
  if(await db.prepare(`SELECT 1 WHERE ${decryptedSql}`).bind(...unlocked).first())return {challenge:null};
  const source=await db.prepare(`SELECT d.metadata->>'$.title' title FROM documents d WHERE ${docScope} AND d.id=?
    AND ${accessSql}`).bind(c,doc.id,...accessArgs).first<{title:string}>();
  if(!source)return unavailable();
  const sameDocument=`campaign=? AND entity_id=? AND requester=? AND trainer_id=? AND context_revision=?
    AND interaction_type='DECRYPT' AND config_json->>'$.terminalRevision'=? AND config_json->>'$.documentId'=?`;
  const sameScene=`entity_revision=? AND location=? AND position_revision=? AND status='pending'`;
  const sceneArgs=[Number(entity.revision),scene.location,scene.revision];
  const pending=()=>db.prepare(`SELECT id,config_json,puzzle_json FROM scene_entity_operations WHERE ${sameDocument} AND ${sameScene}`)
    .bind(...unlocked,...sceneArgs).first<{id:number;config_json:string;puzzle_json:string}>();
  let row=await pending();
  if(!row){
    const previous=await db.prepare(`SELECT puzzle_json FROM scene_entity_operations WHERE ${sameDocument} ORDER BY id DESC LIMIT 1`)
      .bind(...unlocked).first<string>('puzzle_json');
    const config={terminalRevision:terminal.revision,documentId:doc.id,label:'Decifra · '+source.title};
    const run=createPuzzle(puzzles,previous?JSON.parse(previous) as PuzzleRun:undefined);
    await db.prepare(`INSERT INTO scene_entity_operations
      (campaign,entity_id,trainer_id,requester,context_revision,request_key,interaction_type,entity_revision,location,position_revision,config_json,puzzle_json)
      SELECT ?,?,?,?,?,?,'DECRYPT',?,?,?,?,? WHERE ${accessSql} AND
      EXISTS(SELECT 1 FROM documents d WHERE ${docScope} AND d.id=?) AND NOT ${decryptedSql} ON CONFLICT DO NOTHING`)
      .bind(c,id,t,account,m.revision,crypto.randomUUID(),...sceneArgs,JSON.stringify(config),JSON.stringify(run),
        ...accessArgs,c,doc.id,...unlocked).run();
    row=await pending();
  }
  if(!row){
    if(await db.prepare(`SELECT 1 WHERE ${accessSql} AND ${decryptedSql}`).bind(...accessArgs,...unlocked).first())return {challenge:null};
    return unavailable();
  }
  if(!await db.prepare(`SELECT 1 WHERE ${accessSql}`).bind(...accessArgs).first())return unavailable();
  return {challenge:puzzleChallenge(row.id,JSON.parse(row.config_json).label,JSON.parse(row.puzzle_json) as PuzzleRun)};
}

export async function playerTerminal(env:Env,m:Member,account:string,id:number,req:Request,
  notify:(tags:string[])=>void,mediaDocument?:number){
  const c=m.campaignId,t=m.trainerId!,db=env.DB;
  const context=await terminalContext(db,m,account,id);
  const {entity,terminal,config,actions,accessSql,accessArgs}=context;
  const granted=!!await db.prepare(`SELECT 1 WHERE ${accessSql}`).bind(...accessArgs).first();
  const assignmentKey='$."'+t+'"';

  if(req.method==='GET'&&mediaDocument===undefined){
    const policies=config.documents.filter(doc=>doc.titleVisible);
    const unlocked=decryptedArgs(m,account,id,terminal.revision,0).slice(0,-1);
    const {results}=granted&&policies.length?await db.prepare(`SELECT d.id,d.metadata->>'$.title' title,d.metadata->>'$.folderLabel' folder,
      json_type(d.permissions,?) IS NOT NULL acquired,
      ${decryptedGuard('d.id')} decrypted
      FROM documents d WHERE ${docScope} AND ${accessSql}
      AND d.id IN (SELECT value FROM json_each(?)) ORDER BY title,id`)
      .bind(assignmentKey,...unlocked,c,...accessArgs,JSON.stringify(policies.map(doc=>doc.id))).all<Document>():{results:[]};
    const byId=new Map(policies.map(policy=>[policy.id,policy]));
    const items=!granted&&config.mode==='virtual_item'&&config.itemId!==null&&actions.some(a=>a.type==='ACCESS')
      ?await terminalItems(db,c,t,config.itemId):[];
    const inventory=!granted&&actions.some(action=>action.itemId!==null)?await bag(db,c,t).catch(error=>{
      if(error instanceof Response&&error.status===404)return null;
      throw error;
    }):null;
    return {name:(entity.config.name as string)??'Terminale',requiredAccessLevel:actions.find(a=>a.type==='ACCESS')?.level??null,
      actions:actions.map(action=>({type:action.type,mode:action.mode,label:action.label,quantity:action.quantity,
        ...(action.itemId!==null?{components:inventory?entityComponents(inventory,action.itemId,action.quantity):[]}:{}),
        ...(action.mode==='test'?{pool:action.pool,formula:action.formula,pokemonOptions:action.pokemonOptions}:{})})),
      theme:config.theme,mode:config.mode,prompt:config.prompt,palette:config.palette,granted,items,
      documents:results.map(doc=>{
        const policy=byId.get(doc.id)!;
        return {id:doc.id,title:doc.title,folder:doc.folder,acquired:!!doc.acquired,readable:policy.readable,
          acquirable:policy.acquirable,replay:policy.replay,encrypted:!!policy.puzzles?.length&&!doc.decrypted};
      })};
  }
  if(mediaDocument===undefined?req.method!=='POST':req.method!=='GET')fail(405,'METHOD');
  if(!granted)return unavailable();
  const body=mediaDocument===undefined?await req.json<Record<string,unknown>>().catch(()=>null):{documentId:mediaDocument};
  if(!body||typeof body.documentId!=='number'||!Number.isSafeInteger(body.documentId)||
    body.replay!==undefined&&typeof body.replay!=='boolean')fail(400,'INVALID_TERMINAL_DOCUMENT');
  const decrypt=body.action==='decrypt',copy=body.action==='copy';
  if(body.action!==undefined&&!copy&&!decrypt)fail(400,'INVALID_TERMINAL_ACTION');
  const policy=config.documents.find(doc=>doc.id===body.documentId&&doc.titleVisible&&doc.readable);
  if(!policy||copy&&!policy.acquirable)fail(403,'TERMINAL_DOCUMENT_UNAVAILABLE');
  if(decrypt)return policy.puzzles?.length?startDocumentPuzzle(db,m,account,id,policy,context):{challenge:null};
  const encrypted=!!policy.puzzles?.length;
  const protectedSql=encrypted?`${accessSql} AND ${decryptedSql}`:accessSql;
  const protectedArgs=encrypted?[...accessArgs,...decryptedArgs(m,account,id,terminal.revision,policy.id)]:accessArgs;
  if(encrypted&&!await db.prepare(`SELECT 1 WHERE ${protectedSql}`).bind(...protectedArgs).first())
    fail(403,'TERMINAL_DOCUMENT_ENCRYPTED','Decifra prima il documento.');
  const revealKey=[c,id,terminal.revision,account,t,policy.id];
  const revealSql=`campaign=? AND entity=? AND profile_revision=? AND account=? AND trainer=? AND document=?`;
  const now=Math.floor(Date.now()/1000);
  if(mediaDocument===undefined){
    const expires=policy.reveal==='permanent'?null:now+policy.seconds;
    await db.prepare(`INSERT INTO scene_terminal_reveals(campaign,entity,profile_revision,account,trainer,document,expires)
      SELECT ?,?,?,?,?,?,? WHERE ${protectedSql} AND EXISTS(SELECT 1 FROM documents d WHERE ${docScope} AND d.id=?)
      ON CONFLICT(campaign,entity,profile_revision,account,trainer,document) DO UPDATE SET expires=excluded.expires
      WHERE scene_terminal_reveals.expires<=? AND ?=1`)
      .bind(...revealKey,expires,...protectedArgs,c,policy.id,now,Number(!copy&&policy.replay&&body.replay===true)).run();
  }
  const docGuard=`d.id=? AND ${docScope} AND ${protectedSql} AND
    EXISTS(SELECT 1 FROM scene_terminal_reveals WHERE ${revealSql} AND (expires IS NULL OR expires>?))`;
  const docArgs=[policy.id,c,...protectedArgs,...revealKey,now];
  if(copy){
    const updated=await db.prepare(`UPDATE documents AS d SET permissions=json_insert(CASE WHEN json_type(permissions)='object' THEN permissions ELSE '{}' END,?,json('false')),rev=rev+1
      WHERE ${docGuard} AND json_type(permissions,?) IS NULL RETURNING id`).bind(assignmentKey,...docArgs,assignmentKey).first();
    if(updated){
      notify(['master',t]);
      return {acquired:true,documentId:policy.id};
    }
    const already=await db.prepare(`SELECT 1 FROM documents d WHERE ${docGuard} AND json_type(permissions,?) IS NOT NULL`)
      .bind(...docArgs,assignmentKey).first();
    if(already)return {acquired:true,documentId:policy.id};
    fail(409,'TERMINAL_REVEAL_EXPIRED','Rivelazione scaduta o accesso modificato.');
  }
  const doc=await db.prepare(`SELECT d.id,d.metadata->>'$.title' title,d.metadata->>'$.contentText' text,
    d.metadata->>'$.contentType' contentType,f.object_key,f.mime FROM documents d
    LEFT JOIN archive_files f ON f.campaign=d.campaign AND f.ref=d.file_ref WHERE ${docGuard}`)
    .bind(...docArgs).first<Document>();
  if(!doc)fail(409,'TERMINAL_REVEAL_EXPIRED','Rivelazione scaduta o accesso modificato.');
  if(mediaDocument!==undefined){
    if(!doc.object_key||!doc.mime)fail(404,'TERMINAL_FILE_NOT_FOUND');
    return stream(env,{object_key:doc.object_key,mime:doc.mime});
  }
  const reveal=await db.prepare(`SELECT expires FROM scene_terminal_reveals WHERE ${revealSql}`)
    .bind(...revealKey).first<{expires:number|null}>();
  return {id:doc.id,title:doc.title,text:doc.text,contentType:doc.contentType,reveal:policy.reveal,expiresAt:reveal?.expires??null,
    serverNow:now,filePath:doc.object_key?'/api/media/terminal/'+id+'/'+doc.id:null};
}
