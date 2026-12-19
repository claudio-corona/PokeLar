import {fail,membershipSQL,type Env,type Member} from './auth.ts';
import {stream} from './archive.ts';
import {poweredDevice,trainerActions,hostedPokemon,rocketAvailableSql} from './entity-actions.ts';
import type {Entity} from './entities.ts';
import {interactionContext} from './locations.ts';
import {terminalSupported,type Profile,type TerminalRow} from './terminals.ts';
import {terminalItems} from './entity-stock.ts';

type Document={id:number;title:string;folder:string|null;acquired:number;text?:string|null;contentType?:string|null;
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

export async function playerTerminal(env:Env,m:Member,account:string,id:number,req:Request,
  notify:(tags:string[])=>void,mediaDocument?:number){
  const t=m.trainerId,c=m.campaignId,db=env.DB;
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
  const granted=!!await db.prepare(`SELECT 1 WHERE ${grantSql}`).bind(...grantArgs).first();
  const assignmentKey='$."'+t+'"';

  if(req.method==='GET'&&mediaDocument===undefined){
    const policies=config.documents.filter(doc=>doc.titleVisible);
    const {results}=granted&&policies.length?await db.prepare(`SELECT d.id,d.metadata->>'$.title' title,d.metadata->>'$.folderLabel' folder,
      json_type(d.permissions,?) IS NOT NULL acquired FROM documents d WHERE ${docScope} AND ${contextSql} AND ${grantSql}
      AND d.id IN (SELECT value FROM json_each(?)) ORDER BY title,id`)
      .bind(assignmentKey,c,...contextArgs,...grantArgs,JSON.stringify(policies.map(doc=>doc.id))).all<Document>():{results:[]};
    const byId=new Map(policies.map(policy=>[policy.id,policy]));
    const items=!granted&&config.mode==='virtual_item'&&config.itemId!==null&&actions.some(a=>a.type==='ACCESS')
      ?await terminalItems(db,c,t,config.itemId):[];
    return {name:(entity.config.name as string)??'Terminale',requiredAccessLevel:actions.find(a=>a.type==='ACCESS')?.level??null,
      actions:actions.map(action=>({type:action.type,mode:action.mode,label:action.label,quantity:action.quantity,
        ...(action.mode==='test'?{pool:action.pool,formula:action.formula,pokemonOptions:action.pokemonOptions}:{})})),
      theme:config.theme,mode:config.mode,prompt:config.prompt,palette:config.palette,granted,items,
      documents:results.map(doc=>{
        const policy=byId.get(doc.id)!;
        return {id:doc.id,title:doc.title,folder:doc.folder,acquired:!!doc.acquired,readable:policy.readable,
          acquirable:policy.acquirable,replay:policy.replay,encrypted:!!policy.puzzles?.length};
      })};
  }
  if(mediaDocument===undefined?req.method!=='POST':req.method!=='GET')fail(405,'METHOD');
  if(!granted)return unavailable();
  const body=mediaDocument===undefined?await req.json<Record<string,unknown>>().catch(()=>null):{documentId:mediaDocument};
  if(!body||typeof body.documentId!=='number'||!Number.isSafeInteger(body.documentId)||
    body.replay!==undefined&&typeof body.replay!=='boolean')fail(400,'INVALID_TERMINAL_DOCUMENT');
  if(body.action==='decrypt')fail(501,'TERMINAL_DECRYPT_NOT_MIGRATED');
  const copy=body.action==='copy';
  if(body.action!==undefined&&!copy)fail(400,'INVALID_TERMINAL_ACTION');
  const policy=config.documents.find(doc=>doc.id===body.documentId&&doc.titleVisible&&doc.readable);
  if(!policy||policy.puzzles?.length||copy&&!policy.acquirable)fail(403,'TERMINAL_DOCUMENT_UNAVAILABLE');
  const accessSql=`${contextSql} AND ${grantSql}`;
  const accessArgs=[...contextArgs,...grantArgs];
  const revealKey=[c,id,terminal.revision,account,t,policy.id];
  const revealSql=`campaign=? AND entity=? AND profile_revision=? AND account=? AND trainer=? AND document=?`;
  const now=Math.floor(Date.now()/1000);
  if(mediaDocument===undefined){
    const expires=policy.reveal==='permanent'?null:now+policy.seconds;
    await db.prepare(`INSERT INTO scene_terminal_reveals(campaign,entity,profile_revision,account,trainer,document,expires)
      SELECT ?,?,?,?,?,?,? WHERE ${accessSql} AND EXISTS(SELECT 1 FROM documents d WHERE ${docScope} AND d.id=?)
      ON CONFLICT(campaign,entity,profile_revision,account,trainer,document) DO UPDATE SET expires=excluded.expires
      WHERE scene_terminal_reveals.expires<=? AND ?=1`)
      .bind(...revealKey,expires,...accessArgs,c,policy.id,now,Number(!copy&&policy.replay&&body.replay===true)).run();
  }
  const docGuard=`d.id=? AND ${docScope} AND ${accessSql} AND
    EXISTS(SELECT 1 FROM scene_terminal_reveals WHERE ${revealSql} AND (expires IS NULL OR expires>?))`;
  const docArgs=[policy.id,c,...accessArgs,...revealKey,now];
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
