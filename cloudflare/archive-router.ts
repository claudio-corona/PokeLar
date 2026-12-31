import {Hono} from 'hono';
import {ok,notifyCampaign,type ApiEnv} from './http.ts';
import {fail,hash,type Member} from './auth.ts';
import {archive,upload,itemIcon,stream} from './archive.ts';

export const archiveRouter=new Hono<ApiEnv>();

async function notes(db:D1Database,m:Member,req:Request){
  if(m.role!=='trainer'||!m.trainerId)fail(403,'TRAINER_REQUIRED');
  const args=[m.campaignId,m.trainerId];
  const empty=await hash('');
  if(req.method==='GET'){
    const note=await db.prepare(`SELECT n.id,n.body text,n.version FROM trainers t
      LEFT JOIN notes n ON n.campaign=t.campaign AND n.trainer=CAST(t.id AS TEXT)
      WHERE t.campaign=? AND t.id=?`).bind(...args).first();
    if(!note)fail(403,'TRAINER_REQUIRED','Personaggio non disponibile.');
    return ok(note.id==null?{id:null,text:'',version:empty}:note);
  }
  if(req.method!=='PUT')fail(405,'METHOD');
  const body=await req.json<Record<string,unknown>>().catch(()=>null);
  const {text,version}=body??{};
  if(!body||Object.keys(body).some(k=>k!=='text'&&k!=='version')||
    typeof text!=='string'||[...text].length>100000||typeof version!=='string')
    fail(400,'INVALID_NOTE','Note non valide. Massimo 100.000 caratteri.');
  // Compare-and-swap also guards the first save racing another tab.
  const row=await db.prepare(`INSERT INTO notes(campaign,trainer,body,version)
    SELECT ?,?,?,? FROM trainers WHERE campaign=? AND id=? AND (?=? OR EXISTS(SELECT 1 FROM notes WHERE campaign=? AND trainer=?))
    ON CONFLICT(campaign,trainer) DO UPDATE SET body=excluded.body,version=excluded.version
    WHERE notes.version=? RETURNING id,body text,version`).bind(...args,text,await hash(text),...args,version,empty,...args,version).first();
  if(!row&&!await db.prepare('SELECT 1 FROM trainers WHERE campaign=? AND id=?').bind(...args).first())fail(403,'TRAINER_REQUIRED');
  if(!row)fail(409,'NOTE_CONFLICT','NOTE aggiornate in un’altra finestra. Riapri il documento prima di salvare.');
  return ok(row);
}

archiveRouter.all('/archive/notes',c=>notes(c.env.DB,c.get('member'),c.req.raw));
archiveRouter.get('/media/item/:id',async c=>stream(c.env,await itemIcon(c.env.DB,c.get('member'),c.get('session').account.id,'/api/media/item/'+c.req.param('id'))));
archiveRouter.all('/admin/upload',async c=>ok(await upload(c.env,c.get('member'),c.get('session').account.id,c.req.raw),201));
for(const path of ['/archive/*','/admin/archive/*','/media/archive/*','/media/admin/archive/*','/media/admin/attachment/*']){
  archiveRouter.all(path,async c=>{
    const result=await archive(c.env,c.get('member'),c.get('session').account.id,c.req.raw,c.req.path,notifyCampaign(c,'archive'));
    return result instanceof Response?result:ok(result);
  });
}
