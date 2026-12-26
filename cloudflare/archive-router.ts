import {Hono} from 'hono';
import {ok,notifyCampaign,type ApiEnv} from './http.ts';
import {fail,hash,type Member} from './auth.ts';
import {archive,upload} from './archive.ts';

export const archiveRouter=new Hono<ApiEnv>();

async function notes(db:D1Database,m:Member,req:Request){
  if(!m.trainerId)fail(403,'TRAINER_REQUIRED');
  const args=[m.campaignId,m.trainerId];
  const empty=await hash('');
  if(req.method==='GET'){
    return ok(await db.prepare('SELECT id,body text,version FROM notes WHERE campaign=? AND trainer=?').bind(...args).first()
      ?? {id:null,text:'',version:empty});
  }
  if(req.method!=='PUT')fail(405,'METHOD');
  const {text,version}=await req.json<{text:string;version:string}>();
  if(typeof text!=='string'||[...text].length>100000||typeof version!=='string')fail(400,'INVALID_NOTE');
  // Compare-and-swap also guards the first save racing another tab.
  const row=await db.prepare(`INSERT INTO notes(campaign,trainer,body,version)
    SELECT ?,?,?,? WHERE ?=? OR EXISTS(SELECT 1 FROM notes WHERE campaign=? AND trainer=?)
    ON CONFLICT(campaign,trainer) DO UPDATE SET body=excluded.body,version=excluded.version
    WHERE notes.version=? RETURNING id,body text,version`).bind(...args,text,await hash(text),version,empty,...args,version).first();
  if(!row)fail(409,'NOTE_CONFLICT','NOTE aggiornate in un’altra finestra. Riapri il documento prima di salvare.');
  return ok(row);
}

archiveRouter.all('/archive/notes',c=>notes(c.env.DB,c.get('member'),c.req.raw));
archiveRouter.all('/admin/upload',async c=>ok(await upload(c.env,c.get('member'),c.get('session').account.id,c.req.raw),201));
for(const path of ['/archive/*','/admin/archive/*','/media/archive/*','/media/admin/archive/*','/media/admin/attachment/*']){
  archiveRouter.all(path,async c=>{
    const result=await archive(c.env,c.get('member'),c.get('session').account.id,c.req.raw,c.req.path,notifyCampaign(c,'archive'));
    return result instanceof Response?result:ok(result);
  });
}
