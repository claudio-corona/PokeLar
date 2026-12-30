import {Hono,type Context} from 'hono';
import {fail} from './auth.ts';
import {ok,type ApiEnv} from './http.ts';

// Master private workspace, port of public/api/master_private_workspace.php:
// per-account notes with revision CAS and private free d6 rolls, never joined
// to trainer/module/battle logs. D1 has no row locks, so writes use optimistic
// CAS on notes_revision/rolls_json with bounded retries, reproducing the PHP
// FOR UPDATE serialisation (same replay-on-exact-retry contract).
const ROLL_KEYS=['requestId','label','mode','base','modifier','difficulty'] as const;

type Ctx=Context<ApiEnv>;
type Roll={requestId:string;label:string;mode:string;base:number;modifier:number;difficulty:number;
 pool:number;dice:number[];successes:number;chanceTriggered:boolean;outcome:string;createdAt:string};
type Row={notes:string;notes_revision:number;rolls_json:string};

async function parseBody(c:Ctx):Promise<Record<string,unknown>>{
 const text=await c.req.text().catch(()=>null);
 if(text===null||!text.trim())return {};
 let body:unknown=null;
 try{body=JSON.parse(text);}catch{fail(400,'INVALID_JSON','Payload JSON non valido.');}
 if(typeof body!=='object'||body===null||Array.isArray(body))return {};
 return body as Record<string,unknown>;
}
function extraKeys(body:Record<string,unknown>,allowed:readonly string[]){
 return Object.keys(body).some(key=>!allowed.includes(key));
}

async function loadRow(db:D1Database,campaign:string,account:string){
 return db.prepare('SELECT notes,notes_revision,rolls_json FROM master_private_workspace WHERE campaign=? AND user_account=?')
  .bind(campaign,account).first<Row>();
}
async function ensureRow(db:D1Database,campaign:string,account:string){
 await db.prepare('INSERT OR IGNORE INTO master_private_workspace(campaign,user_account) VALUES (?,?)')
  .bind(campaign,account).run();
}
function parseRolls(raw:string):Record<string,unknown>[]{
 let rolls:unknown=null;
 try{rolls=JSON.parse(raw);}catch{}
 if(!Array.isArray(rolls))fail(409,'WORKSPACE_HISTORY','Storico privato da verificare.');
 return rolls as Record<string,unknown>[];
}

function rollInput(body:Record<string,unknown>){
 if(extraKeys(body,ROLL_KEYS))fail(400,'INVALID_ROLL_PARAMS','Parametri tiro non validi.');
 const {requestId:id,label,mode,base,modifier:mod,difficulty}=body;
 const baseN=base as number,modN=mod as number,diffN=difficulty as number;
 if(typeof id!=='string'||!/^[A-Za-z0-9_-]{16,80}$/.test(id)||typeof label!=='string'||[...label.trim()].length>160||
  !['test','chance','damage'].includes(mode as string)||!Number.isInteger(base)||baseN<1||baseN>50||
  !Number.isInteger(mod)||modN<-49||modN>49||baseN+modN<1||baseN+modN>50||
  !Number.isInteger(diffN)||diffN<1||diffN>50)
  fail(400,'INVALID_ROLL_RANGE','Riserva, modificatore o difficoltà non validi (1–50 dadi finali).');
 return {requestId:id as string,label:(label as string).trim()||'Tiro libero',mode:mode as string,
  base:baseN,modifier:modN,difficulty:diffN};
}
function rollDice(pool:number):number[]{
 const dice:number[]=[];
 const samples=new Uint8Array(pool*2);
 while(dice.length<pool){
  crypto.getRandomValues(samples);
  for(const byte of samples){
   if(byte>=252)continue;
   dice.push(byte%6+1);
   if(dice.length===pool)break;
  }
 }
 return dice;
}
function rollResult(input:ReturnType<typeof rollInput>,dice:number[]):Roll{
 const successes=dice.filter(face=>face>=4).length;
 const chance=dice.includes(6);
 const outcome=input.mode==='chance'?(chance?'triggered':'not_triggered')
  :input.mode==='damage'?'raw_successes'
  :successes>=input.difficulty?'success':successes===0&&dice.includes(1)?'critical_failure':'failure';
 return {...input,pool:input.base+input.modifier,dice,successes,chanceTriggered:chance,outcome,
  createdAt:new Date().toISOString().replace(/\.\d{3}Z$/,'+00:00')};
}

async function workspaceGet(c:Ctx){
 if(c.get('member').role!=='master')fail(403,'MASTER_REQUIRED');
 const db=c.env.DB,m=c.get('member'),account=c.get('session').account.id;
 const row=await loadRow(db,m.campaignId,account);
 return ok({notes:row?.notes??'',revision:row?.notes_revision??0,rolls:row?parseRolls(row.rolls_json):[]});
}

async function notesPut(c:Ctx){
 if(c.get('member').role!=='master')fail(403,'MASTER_REQUIRED');
 const db=c.env.DB,m=c.get('member'),account=c.get('session').account.id,body=await parseBody(c);
 if(extraKeys(body,['notes','expectedRevision'])||typeof body.notes!=='string'||[...body.notes].length>20000||
  !Number.isInteger(body.expectedRevision)||(body.expectedRevision as number)<0)
  fail(400,'INVALID_NOTES','Appunti non validi (massimo 20.000 caratteri).');
 const notes=body.notes as string,expected=body.expectedRevision as number;
 const conflict=()=>fail(409,'NOTES_CONFLICT','Appunti modificati in un’altra sessione. Conserva la bozza e ricarica la versione server.');
 await ensureRow(db,m.campaignId,account);
 for(let attempt=0;attempt<3;attempt++){
  const row=(await loadRow(db,m.campaignId,account))!;
  if(expected!==row.notes_revision){
   // Exact retry after an acknowledged write lost in transit is safe.
   if(notes===row.notes)return ok({notes:row.notes,revision:row.notes_revision});
   conflict();
  }
  if(notes===row.notes)return ok({notes,revision:row.notes_revision});
  const updated=await db.prepare('UPDATE master_private_workspace SET notes=?,notes_revision=notes_revision+1 WHERE campaign=? AND user_account=? AND notes_revision=?')
   .bind(notes,m.campaignId,account,row.notes_revision).run();
  if(updated.meta.changes)return ok({notes,revision:row.notes_revision+1});
  // Lost the CAS race: re-read and re-evaluate below.
 }
 conflict();
}

async function rollPost(c:Ctx){
 if(c.get('member').role!=='master')fail(403,'MASTER_REQUIRED');
 const db=c.env.DB,m=c.get('member'),account=c.get('session').account.id,body=await parseBody(c);
 const input=rollInput(body);
 await ensureRow(db,m.campaignId,account);
 for(let attempt=0;attempt<3;attempt++){
  const row=(await loadRow(db,m.campaignId,account))!;
  const rolls=parseRolls(row.rolls_json);
  for(const old of rolls){
   if(old.requestId!==input.requestId)continue;
   for(const key of ROLL_KEYS)if(old[key]!==input[key])
    fail(409,'ROLL_ID_CONFLICT','Identificativo tiro già usato per altri parametri.');
   return ok({roll:old,rolls});
  }
  const roll=rollResult(input,rollDice(input.base+input.modifier));
  const next=[roll,...rolls].slice(0,100);
  const updated=await db.prepare('UPDATE master_private_workspace SET rolls_json=? WHERE campaign=? AND user_account=? AND rolls_json=?')
   .bind(JSON.stringify(next),m.campaignId,account,row.rolls_json).run();
  if(updated.meta.changes)return ok({roll,rolls:next});
  // Lost the CAS race with a concurrent roll: re-read so replay/dedupe holds.
 }
 fail(409,'ROLL_ID_CONFLICT','Identificativo tiro già usato per altri parametri.');
}

export const adminWorkspaceRouter=new Hono<ApiEnv>();
adminWorkspaceRouter.get('/admin/private-workspace',workspaceGet);
adminWorkspaceRouter.put('/admin/private-workspace/notes',notesPut);
adminWorkspaceRouter.post('/admin/private-workspace/roll',rollPost);