import {fail,membershipSQL,type Member} from './auth.ts';
import {sameValue,type Entity} from './entities.ts';

const catalog={
  themes:['corporate','scientific','industrial','security','medical','damaged','experimental','ancient'],
  accessModes:['free','password','pin','symbols','security_question','colors','external_clue','master_approval','virtual_item'],
  revealModes:['permanent','timed_hide','glitch_video','blinking_code','progressive_corrupt','simulated_delete','power_loss']
};
const secretModes=['password','pin','symbols','security_question','colors','external_clue'];
type Policy={id:number;titleVisible:boolean;readable:boolean;acquirable:boolean;reveal:string;seconds:number;replay:boolean;puzzles:unknown[]};
type Profile={theme:string;mode:string;prompt:string;palette:string[];itemId:number|null;documents:Policy[]};
type Row={revision:number;config:string;secret_verifier:string|null};
const isId=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>0;
const reject=()=>fail(400,'INVALID_TERMINAL_PROFILE','Profilo terminale non valido.');

function parseProfile(data:unknown,old:Profile|null):Profile{
  if(!data||typeof data!=='object'||Array.isArray(data))return reject();
  const {theme,mode,prompt,palette,itemId,documents}=data as Partial<Profile>;
  if(typeof theme!=='string'||!catalog.themes.includes(theme)||typeof mode!=='string'||!catalog.accessModes.includes(mode)||
    typeof prompt!=='string'||[...prompt].length>1000||!Array.isArray(palette)||palette.length>30||
    palette.some(value=>typeof value!=='string'||!value.trim()||[...value].length>30)||new Set(palette).size!==palette.length||
    (mode==='virtual_item'?!isId(itemId):itemId!==null)||!Array.isArray(documents)||documents.length>100)return reject();
  const seen=new Set<number>();
  const policies=documents.map(policy=>{
    if(!policy||typeof policy!=='object')return reject();
    const {id,titleVisible,readable,acquirable,reveal,seconds,replay}=policy;
    const puzzles=policy.puzzles??[];
    if(!isId(id)||seen.has(id)||typeof titleVisible!=='boolean'||typeof readable!=='boolean'||
      typeof acquirable!=='boolean'||typeof replay!=='boolean'||readable&&!titleVisible||acquirable&&!readable||
      !catalog.revealModes.includes(reveal)||!Number.isInteger(seconds)||
      (reveal==='permanent'?seconds!==0:seconds<1||seconds>86400)||!Array.isArray(puzzles)||puzzles.length&&!readable)return reject();
    if(puzzles.length&&!sameValue(puzzles,old?.documents.find(doc=>doc.id===id)?.puzzles))
      fail(501,'TERMINAL_PUZZLES_NOT_MIGRATED','La configurazione dei minigiochi dei documenti è ancora in migrazione.');
    seen.add(id);
    return {id,titleVisible,readable,acquirable,reveal,seconds,replay,puzzles};
  });
  return {theme,mode,prompt,palette,itemId:itemId??null,documents:policies};
}

async function verifier(answer:unknown,mode:string,previous:Row|null,old:Profile|null){
  if(!secretModes.includes(mode))return null;
  if(answer===''||answer==null){
    if(old?.mode===mode&&previous?.secret_verifier)return previous.secret_verifier;
    fail(400,'TERMINAL_ANSWER_REQUIRED','Imposta una risposta.');
  }
  const encoder=new TextEncoder();
  if(typeof answer!=='string'||!answer.trim()||encoder.encode(answer).length>72||
    mode==='pin'&&!/^\d{1,16}$/.test(answer))fail(400,'INVALID_TERMINAL_ANSWER','Risposta non valida.');
  const salt=crypto.getRandomValues(new Uint8Array(16));
  const iterations=600000;
  const key=await crypto.subtle.importKey('raw',encoder.encode(answer.trim()),'PBKDF2',false,['deriveBits']);
  const digest=await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations},key,256);
  const encode=(value:Uint8Array)=>btoa(String.fromCharCode(...value));
  return ['pbkdf2-sha256',iterations,encode(salt),encode(new Uint8Array(digest))].join('$');
}

export async function masterTerminal(db:D1Database,m:Member,account:string,id:number,req:Request){
  if(m.role!=='master')fail(403,'MASTER_ONLY');
  const c=m.campaignId;
  const [instance,previous]=await Promise.all([
    db.prepare(`SELECT record FROM scene_entity_instances WHERE campaign=? AND entity=? AND record->>'$.category'='terminal'`)
      .bind(c,id).first<{record:string}>(),
    db.prepare('SELECT revision,config,secret_verifier FROM scene_terminal_profiles WHERE campaign=? AND entity=?')
      .bind(c,id).first<Row>()
  ]);
  if(!instance)fail(404,'TERMINAL_NOT_FOUND','Terminale non disponibile.');
  const old=previous?JSON.parse(previous.config) as Profile:null;
  if(req.method==='GET'){
    const {results}=await db.prepare(`SELECT id,metadata->>'$.title' title,metadata->>'$.folderLabel' folder
      FROM documents WHERE campaign=? AND metadata->>'$.ownerTrainerId' IS NULL ORDER BY title,id`).bind(c).all();
    return {ready:true,revision:previous?.revision??null,config:old,hasSecret:!!previous?.secret_verifier,documents:results,catalog};
  }
  if(req.method!=='POST')fail(405,'METHOD');
  const b=await req.json<{expectedRevision?:unknown;config?:unknown;answer?:unknown}>().catch(()=>null);
  if(!b||b.expectedRevision!==(previous?.revision??null))fail(409,'TERMINAL_CHANGED','Profilo modificato. Aggiorna i dati.');
  const config=parseProfile(b.config,old);
  if(config.itemId!==null&&!await db.prepare('SELECT 1 FROM teaching_items WHERE id=?').bind(config.itemId).first())
    fail(400,'INVALID_TERMINAL_ITEM');
  const secret=await verifier(b.answer,config.mode,previous,old);
  const requested=JSON.stringify(config.documents.map(doc=>doc.id));
  const entity=JSON.parse(instance.record) as Entity;
  entity.revision=Number(entity.revision)+1;
  const [saved]=await db.batch([
    db.prepare(`INSERT INTO scene_terminal_profiles(campaign,entity,revision,config,secret_verifier)
      SELECT ?,?,0,?,? WHERE EXISTS(SELECT 1 FROM scene_entity_instances WHERE campaign=? AND entity=? AND record=?)
      AND EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role='master'
        AND status='active' AND revision=?)
      AND NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(SELECT 1 FROM documents d WHERE d.campaign=?
        AND d.id=j.value AND d.metadata->>'$.ownerTrainerId' IS NULL))
      AND (? IS NULL OR EXISTS(SELECT 1 FROM scene_terminal_profiles WHERE campaign=? AND entity=? AND revision=?))
      ON CONFLICT(campaign,entity) DO UPDATE SET config=excluded.config,secret_verifier=excluded.secret_verifier,
      revision=scene_terminal_profiles.revision+1 WHERE scene_terminal_profiles.revision=?`)
      .bind(c,id,JSON.stringify(config),secret,c,id,instance.record,c,account,m.revision,requested,c,
        b.expectedRevision,c,id,b.expectedRevision,b.expectedRevision),
    db.prepare('UPDATE scene_entity_instances SET record=? WHERE campaign=? AND entity=? AND changes()=1')
      .bind(JSON.stringify(entity),c,id),
    db.prepare("INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1")
      .bind(c,account,'terminal.configure/'+id)
  ]);
  if(!saved.meta.changes)fail(409,'TERMINAL_CHANGED','Profilo o documenti modificati. Aggiorna i dati.');
  return {};
}
