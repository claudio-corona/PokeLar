import {fail,hash,type Member} from './auth.ts';
import type {Module} from './devices.ts';

export type SynergyField={key:string;label:string};
export type OperationalSynergy={
  id:string;
  modules:[string,string];
  name:string;
  effect:string;
  mode:'request'|'monitoring';
  state:'operational';
  access:'installed_enabled_authorized';
  resultType:'biological'|'detection'|'evidence'|'technical';
  archive:boolean;
  fields:SynergyField[];
  enabled?:boolean;
};

const OPERATIONAL_SYNERGIES:readonly OperationalSynergy[]=[
  {
    id:'DEX+MED',
    modules:['DEX','MED'],
    name:'Profilo biologico Pokémon',
    effect:'Riunisce le informazioni DEX autorizzate e le osservazioni mediche disponibili per lo stesso Pokémon.',
    mode:'request',
    state:'operational',
    access:'installed_enabled_authorized',
    resultType:'biological',
    archive:false,
    fields:[
      {key:'species',label:'Specie identificata'},
      {key:'dex',label:'Informazioni DEX autorizzate'},
      {key:'conditions',label:'Condizioni fisiche'},
      {key:'wounds',label:'Ferite osservabili'},
      {key:'consciousness',label:'Stato di coscienza'},
      {key:'medical',label:'Indicazioni mediche'},
      {key:'conclusion',label:'Conclusione'}
    ]
  },
  {
    id:'DEX+RADAR',
    modules:['DEX','RADAR'],
    name:'Identificazione a distanza',
    effect:'Combina le rilevazioni RADAR con le identificazioni DEX comunicate dal Master.',
    mode:'monitoring',
    state:'operational',
    access:'installed_enabled_authorized',
    resultType:'detection',
    archive:false,
    fields:[
      {key:'detection',label:'Stato della rilevazione'},
      {key:'presences',label:'Numero delle presenze'},
      {key:'distance',label:'Distanza stimata'},
      {key:'direction',label:'Direzione'},
      {key:'movement',label:'Movimento'},
      {key:'species',label:'Specie identificata'},
      {key:'threat',label:'Livello di minaccia'}
    ]
  },
  {
    id:'CAMERA+TRACE',
    modules:['CAMERA','TRACE'],
    name:'Evidenza visiva delle tracce',
    effect:'Associa immagini già disponibili alle tracce analizzate e permette di archiviare il risultato.',
    mode:'request',
    state:'operational',
    access:'installed_enabled_authorized',
    resultType:'evidence',
    archive:true,
    fields:[
      {key:'imageDocumentId',label:'Immagine autorizzata (ARCHIVE)'},
      {key:'trace',label:'Tipologia di traccia'},
      {key:'features',label:'Caratteristiche osservate'},
      {key:'origin',label:'Origine probabile'},
      {key:'timing',label:'Stima temporale'},
      {key:'reconstruction',label:'Ricostruzione basata sulle evidenze'},
      {key:'annotations',label:'Annotazioni per il giocatore'}
    ]
  },
  {
    id:'REPAIR+SCAN',
    modules:['SCAN','REPAIR'],
    name:'Diagnostica tecnica non invasiva',
    effect:'Riunisce le anomalie rilevate da SCAN e la diagnosi tecnica di REPAIR stabilita dal Master.',
    mode:'request',
    state:'operational',
    access:'installed_enabled_authorized',
    resultType:'technical',
    archive:false,
    fields:[
      {key:'energy',label:'Anomalie energetiche'},
      {key:'thermal',label:'Anomalie termiche'},
      {key:'component',label:'Componente interessato'},
      {key:'fault',label:'Natura del guasto'},
      {key:'intervention',label:'Intervento consigliato'},
      {key:'materials',label:'Materiali necessari'}
    ]
  }
];

const REGISTRY=new Map<string,OperationalSynergy>(OPERATIONAL_SYNERGIES.map(pair=>[pair.id,pair]));
const ALLOWED_IMAGE_MIMES=new Set(['image/png','image/jpeg','image/webp','image/gif']);
const DETECTION_STATES=new Set(['presence','identified','threat']);
const REQUEST_KEY_PATTERN=/^[a-zA-Z0-9_-]{8,64}$/;

type SynergySettingRow={synergy_id:string;description:string;is_enabled:number};
type SynergyOpRow={
  id:number;campaign:string;trainer_id:number;synergy_id:string;request_key:string;open_key:string|null;
  status:'pending'|'authorized'|'rolled'|'published'|'rejected'|'cancelled';
  target:string;intention:string;input_json:string|null;trial_json:string|null;roll_json:string|null;
  result_json:string|null;decision:string|null;archive_document_id:number|null;acknowledged_at:string|null;
  published_at:string|null;created_at:string;trainer_name?:string;trnr_code?:string|null;
};
type SynergyResultData={title:string;description:string;fields:Record<string,string|number>};
type SynergyResponseRow={
  id:number;synergy_id:string;trainer_id:number|null;trainer_scope_id:number;successes:number;
  success_label:string;title:string;description:string|null;telemetry:string|null;notes:string|null;
  is_secret:number;is_active:number;updated_at:string;
};
type ArchiveDocRow={id:number;metadata:string;permissions:string;file_ref:string|null;object_key:string|null;mime:string|null};
type ModuleDefRow={code:string;definition:string};
type Body=Record<string,unknown>;

export function resolveSynergyPair(rawId:string):OperationalSynergy{
  const parts=rawId.trim().toUpperCase().split('+').filter(Boolean).sort();
  const pair=parts.length===2?REGISTRY.get(parts.join('+')):undefined;
  if(!pair)fail(404,'SYNERGY_NOT_OPERATIONAL','Sinergia non operativa.');
  return pair;
}

function parseJsonObject<T extends Record<string,unknown>>(raw:string|null|undefined):T{
  if(!raw)return {} as T;
  try{
    const parsed=JSON.parse(raw) as unknown;
    return parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed as T:{} as T;
  }catch{
    return {} as T;
  }
}

function parseText(value:unknown,max=2000,required=false):string{
  if(value!==null&&value!==undefined&&typeof value!=='string')fail(400,'INVALID_TEXT','Testo non valido.');
  const text=(typeof value==='string'?value:'').trim();
  if([...text].length>max||(required&&!text))fail(400,'INVALID_TEXT','Compila i campi richiesti rispettando la lunghezza indicata.');
  return text;
}

function parseIntRange(value:unknown,min:number,max:number):number{
  const num=typeof value==='number'?value:typeof value==='string'&&/^\d+$/.test(value)?Number(value):NaN;
  if(!Number.isSafeInteger(num)||num<min||num>max)fail(400,'INVALID_NUMBER','Valore numerico fuori intervallo.');
  return num;
}

function parseRequestKey(body:Body):string{
  const key=body.requestKey;
  if(typeof key!=='string'||!REQUEST_KEY_PATTERN.test(key))fail(400,'INVALID_REQUEST_KEY','Identificativo richiesta non valido.');
  return key;
}

function normalizeForKey(text:string):string{
  return text.replace(/\s+/g,' ').toLowerCase();
}

function rollPool(diceCount:number):{dice:number[];successes:number}{
  const dice:number[]=[];
  const samples=new Uint8Array(diceCount*2);
  while(dice.length<diceCount){
    crypto.getRandomValues(samples);
    for(const byte of samples){
      if(byte>=252)continue;
      dice.push(byte%6+1);
      if(dice.length===diceCount)break;
    }
  }
  return {dice,successes:dice.filter(face=>face>=4).length};
}

async function readJsonBody(req:Request):Promise<Body>{
  const raw=await req.json<unknown>();
  if(!raw||typeof raw!=='object'||Array.isArray(raw))fail(400,'INVALID_BODY','Richiesta JSON non valida.');
  return raw as Body;
}

export async function synergySettings(db:D1Database,campaign:string):Promise<OperationalSynergy[]>{
  const {results}=await db.prepare('SELECT synergy_id,description,is_enabled FROM synergy_settings WHERE campaign=?')
    .bind(campaign).all<SynergySettingRow>();
  const saved=new Map(results.map(r=>[r.synergy_id,r]));
  return OPERATIONAL_SYNERGIES.map(pair=>{
    const row=saved.get(pair.id);
    return {
      ...pair,
      enabled:row?!!row.is_enabled:true,
      effect:row?row.description:pair.effect
    };
  });
}

async function availableSynergies(db:D1Database,campaign:string,trainerId:number):Promise<OperationalSynergy[]>{
  const [device,defs,settings]=await Promise.all([
    db.prepare(`SELECT t.powered,r.state->'modules' modules
      FROM trainers t JOIN roster r ON r.campaign=t.campaign AND r.trainer=t.id
      WHERE t.campaign=? AND t.id=? AND t.trainerType='PG'`)
      .bind(campaign,trainerId).first<{powered:number;modules:string|null}>(),
    db.prepare('SELECT code,definition FROM module_defs WHERE campaign=?').bind(campaign).all<ModuleDefRow>(),
    synergySettings(db,campaign)
  ]);
  if(!device?.powered)return [];
  const defMap=new Map<string,{isEnabled:boolean;isSecret:boolean}>();
  for(const row of defs.results){
    const d=parseJsonObject<{isEnabled?:boolean;isSecret?:boolean}>(row.definition);
    defMap.set(row.code.toUpperCase(),{isEnabled:d.isEnabled!==false,isSecret:!!d.isSecret});
  }
  const modules=JSON.parse(device.modules??'[]') as Module[];
  const slots=new Map<string,number>();
  for(const mod of modules){
    const code=String(mod.moduleId??'').toUpperCase();
    const def=defMap.get(code);
    if(!def||!def.isEnabled||def.isSecret)continue;
    if(!mod.enabled||mod.equippedSlot===null||![1,2,3].includes(mod.equippedSlot)||![1,2,3].includes(mod.level))continue;
    slots.set(code,mod.equippedSlot);
  }
  return settings.filter(pair=>{
    if(!pair.enabled)return false;
    const [a,b]=pair.modules;
    const slotA=slots.get(a),slotB=slots.get(b);
    return slotA!==undefined&&slotB!==undefined&&slotA!==slotB;
  });
}

async function requireHardware(db:D1Database,campaign:string,trainerId:number,synergyId:string):Promise<void>{
  const available=await availableSynergies(db,campaign,trainerId);
  if(!available.some(pair=>pair.id===synergyId)){
    fail(409,'SYNERGY_HARDWARE_REQUIRED','Servono entrambi i moduli installati, abilitati e autorizzati.');
  }
}

async function ensureTrainerInCampaign(db:D1Database,campaign:string,trainerId:number):Promise<void>{
  const row=await db.prepare("SELECT 1 FROM trainers WHERE campaign=? AND id=? AND trainerType='PG'")
    .bind(campaign,trainerId).first();
  if(!row)fail(404,'TRAINER_NOT_FOUND','Allenatore non trovato.');
}

async function dexScanFields(db:D1Database,campaign:string,trainerId:number,scanId:number):Promise<Record<string,string>>{
  const row=await db.prepare(`SELECT s.name,sp.dex
    FROM dex_scans s LEFT JOIN species sp ON sp.id=s.species
    WHERE s.campaign=? AND s.trainer=? AND s.id=?`)
    .bind(campaign,trainerId,scanId).first<{name:string;dex:string|null}>();
  if(!row)return {};
  return {species:row.name,dex:row.dex?`Voce DEX ${row.dex}`:''};
}

async function reusedFields(db:D1Database,campaign:string,trainerId:number,subjectOpId:number):Promise<Record<string,string|number>>{
  const row=await db.prepare(`SELECT result_json FROM synergy_operations
    WHERE campaign=? AND id=? AND trainer_id=? AND status='published' AND synergy_id IN ('DEX+MED','DEX+RADAR')`)
    .bind(campaign,subjectOpId,trainerId).first<{result_json:string|null}>();
  const parsed=parseJsonObject<{fields?:Record<string,string|number>}>(row?.result_json);
  const out:Record<string,string|number>={};
  if(parsed.fields?.species!==undefined)out.species=parsed.fields.species;
  if(parsed.fields?.dex!==undefined)out.dex=parsed.fields.dex;
  return out;
}

async function inputFields(db:D1Database,campaign:string,trainerId:number,input:Record<string,unknown>):Promise<Record<string,string|number>>{
  if(typeof input.subjectOperationId==='number'){
    return reusedFields(db,campaign,trainerId,input.subjectOperationId);
  }
  if(typeof input.dexScanId==='number'){
    return dexScanFields(db,campaign,trainerId,input.dexScanId);
  }
  return {};
}

async function loadArchiveImage(db:D1Database,campaign:string,docId:number,trainerId:number,authorize:boolean):Promise<ArchiveDocRow|null>{
  const doc=await db.prepare(`SELECT d.id,d.metadata,d.permissions,d.file_ref,f.object_key,f.mime
    FROM documents d LEFT JOIN archive_files f ON f.campaign=d.campaign AND f.ref=d.file_ref
    WHERE d.campaign=? AND d.id=?`)
    .bind(campaign,docId).first<ArchiveDocRow>();
  if(!doc||!doc.object_key||!doc.mime||!ALLOWED_IMAGE_MIMES.has(doc.mime))return null;
  const meta=parseJsonObject<{category?:string}>(doc.metadata);
  if(meta.category!=='image')return null;
  const perms=parseJsonObject<Record<string,boolean>>(doc.permissions);
  const assigned=Object.hasOwn(perms,String(trainerId));
  if(!authorize&&!assigned)return null;
  return doc;
}

async function ensureArchiveImage(db:D1Database,campaign:string,docId:number,trainerId:number,authorize:boolean):Promise<number>{
  const doc=await loadArchiveImage(db,campaign,docId,trainerId,authorize);
  if(!doc)fail(400,'ARCHIVE_IMAGE_UNAVAILABLE','Immagine ARCHIVE non disponibile per questo allenatore.');
  const perms=parseJsonObject<Record<string,boolean>>(doc.permissions);
  if(Object.hasOwn(perms,String(trainerId)))return doc.id;
  const srcMeta=parseJsonObject<{contentType?:string;originalFilename?:string;fileSizeBytes?:number}>(doc.metadata);
  const copyMeta=JSON.stringify({
    title:'Immagine autorizzata · Evidenza TRACE',
    category:'image',
    visibility:'restricted',
    ownerTrainerId:trainerId,
    contentType:srcMeta.contentType??doc.mime,
    originalFilename:srcMeta.originalFilename??null,
    fileSizeBytes:srcMeta.fileSizeBytes??null,
    copiedFromDocId:doc.id,
    createdAt:new Date().toISOString()
  });
  const copyPerms=JSON.stringify({[String(trainerId)]:false});
  const created=await db.prepare(`INSERT INTO documents(campaign,metadata,permissions,file_ref,rev)
    VALUES(?,?,?,?,0) RETURNING id`)
    .bind(campaign,copyMeta,copyPerms,doc.file_ref).first<{id:number}>();
  if(!created)fail(500,'ARCHIVE_COPY_FAILED');
  return created.id;
}

async function parseResult(
  db:D1Database,
  campaign:string,
  pair:OperationalSynergy,
  body:Body,
  trainerId:number,
  defaults:Record<string,unknown>={}
):Promise<SynergyResultData>{
  const title=parseText(body.title,250,true);
  const description=parseText(body.description,12000,false);
  if(body.fields!==undefined&&(!body.fields||typeof body.fields!=='object'||Array.isArray(body.fields))){
    fail(400,'INVALID_RESULT_FIELDS','Campi risultato non validi.');
  }
  const raw={...defaults,...(body.fields as Record<string,unknown>??{})};
  const fields:Record<string,string|number>={};
  for(const entry of pair.fields){
    const val=raw[entry.key];
    if(val===null||val===undefined||val==='')continue;
    if(entry.key==='imageDocumentId'){
      fields[entry.key]=await ensureArchiveImage(db,campaign,parseIntRange(val,1,Number.MAX_SAFE_INTEGER),trainerId,true);
      continue;
    }
    if(entry.key==='presences'){
      fields[entry.key]=parseIntRange(val,1,999);
      continue;
    }
    fields[entry.key]=parseText(val);
  }
  const detection=fields.detection;
  if(detection!==undefined&&!DETECTION_STATES.has(String(detection))){
    fail(400,'INVALID_DETECTION_STATE','Stato rilevazione non valido.');
  }
  if(detection==='identified'&&!fields.species){
    fail(400,'MISSING_SPECIES','Indica la specie per pubblicare un’identificazione.');
  }
  if(detection==='presence'&&fields.species){
    fields.detection='identified';
  }
  if(!description&&Object.keys(fields).length===0){
    fail(400,'EMPTY_RESULT','Inserisci il contenuto del risultato.');
  }
  return {title,description,fields};
}

async function projectOperation(db:D1Database,campaign:string,row:SynergyOpRow,master:boolean){
  const input=parseJsonObject<Record<string,unknown>>(row.input_json);
  const trial=row.trial_json?parseJsonObject<Record<string,unknown>>(row.trial_json):null;
  const roll=row.roll_json?parseJsonObject<Record<string,unknown>>(row.roll_json):null;
  const result=row.status==='published'&&row.result_json?parseJsonObject<SynergyResultData>(row.result_json):null;
  const tid=row.trainer_id;

  if(typeof input.imageDocumentId==='number'){
    const img=await loadArchiveImage(db,campaign,input.imageDocumentId,tid,false);
    if(!img)delete input.imageDocumentId;
  }
  if(typeof input.dexScanId==='number'){
    const scan=await db.prepare('SELECT 1 FROM dex_scans WHERE campaign=? AND trainer=? AND id=?')
      .bind(campaign,tid,input.dexScanId).first();
    if(!scan)delete input.dexScanId;
  }
  if(typeof input.subjectOperationId==='number'){
    const subj=await db.prepare('SELECT 1 FROM synergy_operations WHERE campaign=? AND id=? AND trainer_id=?')
      .bind(campaign,input.subjectOperationId,tid).first();
    if(!subj)delete input.subjectOperationId;
  }
  if(result?.fields&&typeof result.fields.imageDocumentId==='number'){
    const img=await loadArchiveImage(db,campaign,result.fields.imageDocumentId,tid,false);
    if(!img)delete result.fields.imageDocumentId;
  }
  let archiveDocumentId=row.archive_document_id;
  if(archiveDocumentId!==null){
    const doc=await db.prepare('SELECT 1 FROM documents WHERE campaign=? AND id=? AND json_type(permissions,?) IS NOT NULL')
      .bind(campaign,archiveDocumentId,`$."${tid}"`).first();
    if(!doc)archiveDocumentId=null;
  }
  if(master){
    input.reusedFields=await inputFields(db,campaign,tid,input);
  }
  const payload:Record<string,unknown>={
    id:row.id,
    trainerId:tid,
    synergyId:row.synergy_id,
    target:row.target,
    intention:row.intention,
    status:row.status,
    createdAt:row.created_at,
    input,
    trial:trial&&Object.keys(trial).length?trial:null,
    roll:roll&&Object.keys(roll).length?roll:null,
    result:result?{...result,fields:result.fields??{}}:null,
    decision:row.decision,
    acknowledged:row.acknowledged_at!==null,
    archiveDocumentId
  };
  if(master){
    payload.trainerName=row.trainer_name??null;
    payload.trainerCode=row.trnr_code??null;
  }
  return payload;
}

export async function getSynergyDashboard(db:D1Database,member:Member,master:boolean,req:Request){
  const campaign=member.campaignId;
  const trainerId=Number(member.trainerId??0);
  if(master?member.role!=='master':member.role!=='trainer'||!trainerId)fail(403,'ACCESS_DENIED');

  const url=new URL(req.url);
  const beforeRaw=url.searchParams.get('before');
  const before=beforeRaw!==null?parseIntRange(beforeRaw,1,Number.MAX_SAFE_INTEGER):null;
  const filterTrainer=master?'':' AND o.trainer_id=?';
  const args:unknown[]=master?[campaign]:[campaign,trainerId];

  const historySql=`SELECT o.*,t.name trainer_name,t.trnrCode trnr_code
    FROM synergy_operations o JOIN trainers t ON t.campaign=o.campaign AND t.id=o.trainer_id
    WHERE o.campaign=?${filterTrainer} AND o.status IN ('published','rejected','cancelled')
      ${before!==null?'AND o.id<?':''}
    ORDER BY o.id DESC LIMIT 51`;
  const historyRows=(await db.prepare(historySql).bind(...args,...(before!==null?[before]:[])).all<SynergyOpRow>()).results;
  const hasMore=historyRows.length>50;
  if(hasMore)historyRows.pop();
  const nextBefore=hasMore?historyRows[historyRows.length-1].id:null;

  let allRows=historyRows;
  if(before===null){
    const activeSql=`SELECT o.*,t.name trainer_name,t.trnrCode trnr_code
      FROM synergy_operations o JOIN trainers t ON t.campaign=o.campaign AND t.id=o.trainer_id
      WHERE o.campaign=?${filterTrainer} AND o.status IN ('pending','authorized','rolled')
      ORDER BY o.id DESC`;
    const activeRows=(await db.prepare(activeSql).bind(...args).all<SynergyOpRow>()).results;
    allRows=[...activeRows,...historyRows];
  }
  const operations=await Promise.all(allRows.map(row=>projectOperation(db,campaign,row,master)));

  if(master){
    return {
      ready:true,
      operations,
      nextBefore,
      definitions:await synergySettings(db,campaign)
    };
  }

  const [available,detectionRow]=await Promise.all([
    availableSynergies(db,campaign,trainerId),
    db.prepare(`SELECT o.*,t.name trainer_name,t.trnrCode trnr_code
      FROM synergy_operations o JOIN trainers t ON t.campaign=o.campaign AND t.id=o.trainer_id
      WHERE o.campaign=? AND o.trainer_id=? AND o.synergy_id='DEX+RADAR' AND o.status='published'
        AND json_extract(o.result_json,'$.fields.detection') IS NOT NULL
      ORDER BY coalesce(o.published_at,o.created_at) DESC,o.id DESC LIMIT 1`)
      .bind(campaign,trainerId).first<SynergyOpRow>()
  ]);

  const response:Record<string,unknown>={
    ready:true,
    operations,
    nextBefore,
    available,
    detection:detectionRow?await projectOperation(db,campaign,detectionRow,false):null
  };
  if(before===null){
    const recentRows=(await db.prepare(`SELECT * FROM (
      SELECT o.*,t.name trainer_name,t.trnrCode trnr_code,
        ROW_NUMBER() OVER (PARTITION BY o.synergy_id ORDER BY coalesce(o.published_at,o.created_at) DESC,o.id DESC) rn
      FROM synergy_operations o JOIN trainers t ON t.campaign=o.campaign AND t.id=o.trainer_id
      WHERE o.campaign=? AND o.trainer_id=? AND o.status='published'
    ) WHERE rn=1`).bind(campaign,trainerId).all<SynergyOpRow>()).results;
    response.latest=await Promise.all(recentRows.map(row=>projectOperation(db,campaign,row,false)));
  }
  return response;
}

export async function getSynergyDexScans(db:D1Database,member:Member){
  if(member.role!=='trainer'||!member.trainerId)fail(403,'TRAINER_REQUIRED');
  const {results}=await db.prepare(`SELECT s.id,s.name,sp.dex dexNumber,s.created_at createdAt
    FROM dex_scans s LEFT JOIN species sp ON sp.id=s.species
    WHERE s.campaign=? AND s.trainer=? ORDER BY s.id DESC LIMIT 50`)
    .bind(member.campaignId,Number(member.trainerId)).all();
  return {scans:results};
}

export async function createSynergyRequest(db:D1Database,member:Member,master:boolean,req:Request){
  const campaign=member.campaignId;
  if(master?member.role!=='master':member.role!=='trainer'||!member.trainerId)fail(403,'ACCESS_DENIED');
  const body=await readJsonBody(req);
  const pair=resolveSynergyPair(master?'DEX+RADAR':String(body.synergyId??''));
  const recipient=master?parseIntRange(body.trainerId,1,Number.MAX_SAFE_INTEGER):Number(member.trainerId);
  const key=parseRequestKey(body);
  await ensureTrainerInCampaign(db,campaign,recipient);

  const replay=await db.prepare(`SELECT o.id,o.synergy_id
    FROM synergy_request_replays r JOIN synergy_operations o ON o.id=r.operation_id
    WHERE r.campaign=? AND r.trainer_id=? AND r.request_key=?`)
    .bind(campaign,recipient,key).first<{id:number;synergy_id:string}>();
  const direct=replay??await db.prepare(`SELECT id,synergy_id FROM synergy_operations
    WHERE campaign=? AND trainer_id=? AND request_key=?`)
    .bind(campaign,recipient,key).first<{id:number;synergy_id:string}>();
  if(direct){
    if(direct.synergy_id!==pair.id)fail(409,'REQUEST_KEY_CONFLICT','Identificativo già utilizzato.');
    return {id:direct.id};
  }

  await requireHardware(db,campaign,recipient,pair.id);
  const target=parseText(body.target??(master?'Presenza RADAR':null),255,true);
  const intention=master?'Rilevazione inviata dal Master':parseText(body.intention,2000,true);
  const input:Record<string,unknown>={};

  if(pair.resultType==='evidence'&&body.imageDocumentId){
    const docId=parseIntRange(body.imageDocumentId,1,Number.MAX_SAFE_INTEGER);
    input.imageDocumentId=await ensureArchiveImage(db,campaign,docId,recipient,false);
  }
  if(pair.resultType==='biological'&&body.subjectOperationId){
    const sourceId=parseIntRange(body.subjectOperationId,1,Number.MAX_SAFE_INTEGER);
    const subj=await db.prepare(`SELECT target FROM synergy_operations
      WHERE campaign=? AND id=? AND trainer_id=? AND status='published' AND synergy_id IN ('DEX+MED','DEX+RADAR')`)
      .bind(campaign,sourceId,recipient).first<{target:string}>();
    if(!subj)fail(400,'SUBJECT_UNAVAILABLE','Referto del soggetto non disponibile.');
    input.subjectOperationId=sourceId;
  }
  if(pair.resultType==='biological'&&!input.subjectOperationId&&body.dexScanId){
    const scanId=parseIntRange(body.dexScanId,1,Number.MAX_SAFE_INTEGER);
    const fields=await dexScanFields(db,campaign,recipient,scanId);
    if(!Object.keys(fields).length)fail(400,'SCAN_UNAVAILABLE','Scansione DEX non disponibile.');
    input.dexScanId=scanId;
  }

  let effectiveTarget=target;
  if(typeof input.subjectOperationId==='number'){
    const subj=await db.prepare('SELECT target FROM synergy_operations WHERE campaign=? AND id=? AND trainer_id=?')
      .bind(campaign,input.subjectOperationId,recipient).first<{target:string}>();
    if(subj)effectiveTarget=subj.target;
  }

  const openKey=master?null:await hash(JSON.stringify([normalizeForKey(effectiveTarget),normalizeForKey(intention),input]));
  if(openKey!==null){
    const existing=await db.prepare(`SELECT id FROM synergy_operations
      WHERE campaign=? AND trainer_id=? AND synergy_id=? AND open_key=?`)
      .bind(campaign,recipient,pair.id,openKey).first<{id:number}>();
    if(existing){
      await db.prepare('INSERT OR IGNORE INTO synergy_request_replays(campaign,trainer_id,request_key,operation_id) VALUES(?,?,?,?)')
        .bind(campaign,recipient,key,existing.id).run();
      return {id:existing.id};
    }
  }

  let result:SynergyResultData|null=null;
  if(master){
    if(!body.result||typeof body.result!=='object'||Array.isArray(body.result))fail(400,'INVALID_RESULT','Risultato non valido.');
    result=await parseResult(db,campaign,pair,body.result as Body,recipient);
    if(!result.fields.detection)fail(400,'MISSING_DETECTION','Seleziona lo stato della rilevazione.');
  }

  try{
    const inserted=await db.prepare(`INSERT INTO synergy_operations
      (campaign,trainer_id,synergy_id,request_key,open_key,status,target,intention,input_json,result_json,published_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,CASE WHEN ?=1 THEN CURRENT_TIMESTAMP ELSE NULL END) RETURNING id`)
      .bind(campaign,recipient,pair.id,key,openKey,master?'published':'pending',effectiveTarget,intention,
        JSON.stringify(input),result?JSON.stringify(result):null,master?1:0)
      .first<{id:number}>();
    if(!inserted)fail(500,'SYNERGY_INSERT_FAILED');
    return {id:inserted.id};
  }catch(error){
    const race=await db.prepare(`SELECT id,synergy_id FROM synergy_operations
      WHERE campaign=? AND trainer_id=? AND request_key=?`)
      .bind(campaign,recipient,key).first<{id:number;synergy_id:string}>();
    if(race){
      if(race.synergy_id!==pair.id)fail(409,'REQUEST_KEY_CONFLICT','Identificativo già utilizzato.');
      return {id:race.id};
    }
    if(openKey!==null){
      const openRace=await db.prepare(`SELECT id FROM synergy_operations
        WHERE campaign=? AND trainer_id=? AND synergy_id=? AND open_key=?`)
        .bind(campaign,recipient,pair.id,openKey).first<{id:number}>();
      if(openRace){
        await db.prepare('INSERT OR IGNORE INTO synergy_request_replays(campaign,trainer_id,request_key,operation_id) VALUES(?,?,?,?)')
          .bind(campaign,recipient,key,openRace.id).run();
        return {id:openRace.id};
      }
    }
    throw error;
  }
}

export async function mutateSynergyOperation(
  db:D1Database,
  member:Member,
  accountId:string,
  master:boolean,
  operationId:number,
  action:string,
  req:Request,
  notifyArchive:(tags:string[])=>void
){
  const campaign=member.campaignId;
  const actorTrainer=Number(member.trainerId??0);
  if(master?member.role!=='master':member.role!=='trainer'||!actorTrainer)fail(403,'ACCESS_DENIED');
  const body=await readJsonBody(req);

  const row=await db.prepare(`SELECT * FROM synergy_operations WHERE campaign=? AND id=?`)
    .bind(campaign,operationId).first<SynergyOpRow>();
  if(!row||(!master&&row.trainer_id!==actorTrainer))fail(404,'OPERATION_NOT_FOUND','Operazione non trovata.');
  const pair=resolveSynergyPair(row.synergy_id);
  const trainerId=row.trainer_id;

  if(!master&&action==='ack'&&row.status==='published'&&pair.resultType==='detection'){
    await db.prepare('UPDATE synergy_operations SET acknowledged_at=coalesce(acknowledged_at,CURRENT_TIMESTAMP) WHERE campaign=? AND id=?')
      .bind(campaign,operationId).run();
  }else if(!master&&action==='archive'){
    if(!pair.archive||row.status!=='published')fail(409,'NOT_ARCHIVABLE','Questo risultato non è archiviabile.');
    if(row.archive_document_id!==null){
      const existing=await db.prepare('SELECT 1 FROM documents WHERE campaign=? AND id=? AND json_type(permissions,?) IS NOT NULL')
        .bind(campaign,row.archive_document_id,`$."${trainerId}"`).first();
      if(!existing)fail(404,'DOCUMENT_NOT_FOUND','Documento non disponibile.');
      return {};
    }
    const result=parseJsonObject<SynergyResultData>(row.result_json);
    const lines:string[]=[result.description].filter(Boolean);
    for(const field of pair.fields){
      if(field.key!=='imageDocumentId'&&result.fields?.[field.key]!==undefined){
        lines.push(`${field.label} · ${result.fields[field.key]}`);
      }
    }
    let image:ArchiveDocRow|null=null;
    if(typeof result.fields?.imageDocumentId==='number'){
      image=await loadArchiveImage(db,campaign,result.fields.imageDocumentId,trainerId,false);
      if(!image)fail(404,'ARCHIVE_IMAGE_UNAVAILABLE','Immagine non disponibile.');
    }
    const imgMeta=image?parseJsonObject<{contentType?:string;originalFilename?:string;fileSizeBytes?:number}>(image.metadata):null;
    const metadata=JSON.stringify({
      title:result.title,
      category:image?'image':'doc',
      visibility:'restricted',
      ownerTrainerId:trainerId,
      contentType:imgMeta?.contentType??image?.mime??'text/plain',
      contentText:lines.join('\n\n'),
      originalFilename:imgMeta?.originalFilename??null,
      fileSizeBytes:imgMeta?.fileSizeBytes??null,
      createdAt:new Date().toISOString()
    });
    const permissions=JSON.stringify({[String(trainerId)]:false});
    const res=await db.batch<{id:number}>([
      db.prepare(`INSERT INTO documents(campaign,metadata,permissions,file_ref,rev)
        SELECT ?,?,?,?,0 WHERE EXISTS(
          SELECT 1 FROM synergy_operations WHERE campaign=? AND id=? AND status='published' AND archive_document_id IS NULL
        ) RETURNING id`).bind(campaign,metadata,permissions,image?.file_ref??null,campaign,operationId),
      db.prepare(`UPDATE synergy_operations SET archive_document_id=last_insert_rowid()
        WHERE campaign=? AND id=? AND archive_document_id IS NULL AND changes()=1`).bind(campaign,operationId),
      db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1')
        .bind(campaign,accountId,`synergy_archive:${pair.id}`)
    ]);
    if(!res[0]?.results[0])return {};
    notifyArchive(['master',String(trainerId)]);
    return {};
  }else if(!master&&action==='roll'){
    if(row.roll_json)return {};
    if(row.status!=='authorized')fail(409,'TRIAL_NOT_AUTHORIZED','Prova non autorizzata.');
    await requireHardware(db,campaign,trainerId,pair.id);
    const trial=parseJsonObject<{dice:number;difficulty:number}>(row.trial_json);
    const rolled=rollPool(trial.dice);
    const roll={...rolled,passed:rolled.successes>=trial.difficulty};
    const updated=await db.prepare(`UPDATE synergy_operations SET status='rolled',roll_json=?
      WHERE campaign=? AND id=? AND status='authorized' AND roll_json IS NULL`)
      .bind(JSON.stringify(roll),campaign,operationId).run();
    if(!updated.meta.changes)return {};
  }else if(master&&action==='authorize'){
    if(row.status==='authorized'&&row.trial_json)return {};
    if(row.status!=='pending')fail(409,'NOT_PENDING','La richiesta non è in attesa.');
    await requireHardware(db,campaign,trainerId,pair.id);
    const trial={
      formula:parseText(body.formula,250,true),
      dice:parseIntRange(body.dice,1,50),
      difficulty:parseIntRange(body.difficulty,1,50),
      modifiers:parseText(body.modifiers,1000,false)
    };
    const updated=await db.prepare(`UPDATE synergy_operations SET status='authorized',trial_json=?
      WHERE campaign=? AND id=? AND status='pending'`)
      .bind(JSON.stringify(trial),campaign,operationId).run();
    if(!updated.meta.changes)fail(409,'OPERATION_STALE','Operazione aggiornata in un’altra finestra.');
  }else if(master&&action==='publish'){
    if(row.status==='published')return {};
    if(!['pending','authorized','rolled'].includes(row.status))fail(409,'OPERATION_CLOSED','Operazione già chiusa.');
    if(row.status!=='rolled')await requireHardware(db,campaign,trainerId,pair.id);
    const input=parseJsonObject<Record<string,unknown>>(row.input_json);
    const defaults:Record<string,unknown>={
      ...(typeof input.imageDocumentId==='number'?{imageDocumentId:input.imageDocumentId}:{}),
      ...await inputFields(db,campaign,trainerId,input)
    };
    if(!body.result||typeof body.result!=='object'||Array.isArray(body.result))fail(400,'INVALID_RESULT','Risultato non valido.');
    const result=await parseResult(db,campaign,pair,body.result as Body,trainerId,defaults);
    const updated=await db.prepare(`UPDATE synergy_operations SET status='published',open_key=NULL,result_json=?,published_at=CURRENT_TIMESTAMP
      WHERE campaign=? AND id=? AND status IN ('pending','authorized','rolled')`)
      .bind(JSON.stringify(result),campaign,operationId).run();
    if(!updated.meta.changes)fail(409,'OPERATION_STALE','Operazione aggiornata in un’altra finestra.');
  }else if(master&&(action==='reject'||action==='cancel')){
    const next=action==='reject'?'rejected':'cancelled';
    if(row.status===next)return {};
    if(!['pending','authorized','rolled'].includes(row.status))fail(409,'OPERATION_CLOSED','Operazione già chiusa.');
    const decision=parseText(body.reason,2000,next==='rejected');
    const updated=await db.prepare(`UPDATE synergy_operations SET status=?,open_key=NULL,decision=?
      WHERE campaign=? AND id=? AND status IN ('pending','authorized','rolled')`)
      .bind(next,decision,campaign,operationId).run();
    if(!updated.meta.changes)fail(409,'OPERATION_STALE','Operazione aggiornata in un’altra finestra.');
  }else{
    fail(403,'ACTION_FORBIDDEN','Azione non disponibile.');
  }
  await db.prepare('INSERT INTO audit(campaign,account,action) VALUES(?,?,?)')
    .bind(campaign,accountId,`synergy_${action}:${operationId}`).run();
  return {};
}

export async function updateSynergySettings(db:D1Database,member:Member,accountId:string,rawId:string,req:Request){
  if(member.role!=='master')fail(403,'MASTER_ONLY');
  const pair=resolveSynergyPair(rawId);
  const body=await readJsonBody(req);
  const description=parseText(body.description,2000,true);
  const enabled=body.enabled?1:0;
  await db.batch([
    db.prepare(`INSERT INTO synergy_settings(campaign,synergy_id,description,is_enabled,updated_at)
      VALUES(?,?,?,?,CURRENT_TIMESTAMP)
      ON CONFLICT(campaign,synergy_id) DO UPDATE SET description=excluded.description,is_enabled=excluded.is_enabled,updated_at=CURRENT_TIMESTAMP`)
      .bind(member.campaignId,pair.id,description,enabled),
    db.prepare('INSERT INTO audit(campaign,account,action) VALUES(?,?,?)')
      .bind(member.campaignId,accountId,`synergy_settings:${pair.id}`)
  ]);
  return {};
}

export async function listSynergyResponses(db:D1Database,member:Member,rawId:string){
  if(member.role!=='master')fail(403,'MASTER_ONLY');
  const pair=resolveSynergyPair(rawId);
  const {results}=await db.prepare(`SELECT r.*,r.synergy_id module_id
    FROM synergy_responses r
    WHERE r.campaign=? AND r.synergy_id=?
      AND ((r.trainer_id IS NULL AND r.trainer_scope_id=0)
        OR (r.trainer_id=r.trainer_scope_id AND EXISTS(SELECT 1 FROM trainers t WHERE t.campaign=r.campaign AND t.id=r.trainer_id)))
    ORDER BY r.trainer_scope_id,r.successes`)
    .bind(member.campaignId,pair.id).all<SynergyResponseRow>();
  return {responses:results};
}

export async function saveSynergyResponse(db:D1Database,member:Member,accountId:string,rawId:string,req:Request){
  if(member.role!=='master')fail(403,'MASTER_ONLY');
  const pair=resolveSynergyPair(rawId);
  const body=await readJsonBody(req);
  const campaign=member.campaignId;
  const scope=!body.trainerId?0:parseIntRange(body.trainerId,1,Number.MAX_SAFE_INTEGER);
  if(scope)await ensureTrainerInCampaign(db,campaign,scope);
  const tier=parseIntRange(body.successes,0,50);
  const successLabel=parseText(body.successLabel,120,true);
  const title=parseText(body.title,300,true);
  const description=parseText(body.description,12000,false);
  const telemetry=parseText(body.telemetry,500,false);
  const notes=parseText(body.notes,500,false);
  const isSecret=body.isSecret?1:0;
  const isActive=body.isActive===undefined||body.isActive?1:0;

  if(body.id!==undefined){
    const id=parseIntRange(body.id,1,Number.MAX_SAFE_INTEGER);
    const updated=await db.prepare(`UPDATE synergy_responses
      SET success_label=?,title=?,description=?,telemetry=?,notes=?,is_secret=?,is_active=?,updated_at=CURRENT_TIMESTAMP
      WHERE campaign=? AND id=? AND synergy_id=? AND trainer_scope_id=? AND successes=?`)
      .bind(successLabel,title,description,telemetry,notes,isSecret,isActive,campaign,id,pair.id,scope,tier).run();
    if(!updated.meta.changes)fail(409,'RESPONSE_STALE','Risposta cambiata. Aggiorna la scheda.');
  }else{
    try{
      await db.prepare(`INSERT INTO synergy_responses
        (campaign,synergy_id,trainer_id,trainer_scope_id,successes,success_label,title,description,telemetry,notes,is_secret,is_active)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`)
        .bind(campaign,pair.id,scope||null,scope,tier,successLabel,title,description,telemetry,notes,isSecret,isActive).run();
    }catch(error){
      if(error instanceof Error&&/UNIQUE constraint failed/i.test(error.message)){
        fail(409,'RESPONSE_EXISTS','Esiste già una risposta per questa soglia e destinatario.');
      }
      throw error;
    }
  }
  await db.prepare('INSERT INTO audit(campaign,account,action) VALUES(?,?,?)')
    .bind(campaign,accountId,`synergy_response_save:${pair.id}`).run();
  return {};
}

export async function deleteSynergyResponse(db:D1Database,member:Member,accountId:string,rawId:string,responseId:number){
  if(member.role!=='master')fail(403,'MASTER_ONLY');
  const pair=resolveSynergyPair(rawId);
  const deleted=await db.prepare('DELETE FROM synergy_responses WHERE campaign=? AND id=? AND synergy_id=?')
    .bind(member.campaignId,responseId,pair.id).run();
  if(!deleted.meta.changes)fail(404,'RESPONSE_NOT_FOUND','Risposta non disponibile.');
  await db.prepare('INSERT INTO audit(campaign,account,action) VALUES(?,?,?)')
    .bind(member.campaignId,accountId,`synergy_response_delete:${pair.id}`).run();
  return {};
}
