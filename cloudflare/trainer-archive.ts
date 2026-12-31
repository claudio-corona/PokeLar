import {fail,type Member} from './auth.ts';

// PATCH /admin/trainers/:id/archive — parity with the campaign scope of
// public/api/admin_routes.php (is_archived toggle plus the archive_trainer /
// unarchive_trainer audit receipt). CF has no is_archived column on trainers:
// the flag lives in trainer_sheets.summary, which the trainer index order and
// the training filter read, and in the sheet trainerStatus exposed by the
// Master console bundle. PHP answers ok even for an unknown trainer; CF fails
// with 404 like every other trainer write.
export async function archiveTrainer(db:D1Database,m:Member,account:string,id:string,req:Request){
  if(req.method!=='PATCH')fail(405,'METHOD');
  if(m.role!=='master')fail(403,'MASTER_REQUIRED');
  let body:Record<string,unknown>={};
  const text=await req.text().catch(()=>'');
  if(text.trim()){
    let parsed:unknown=null;
    try{parsed=JSON.parse(text);}catch{fail(400,'INVALID_JSON','Payload JSON non valido.');}
    if(parsed===null||typeof parsed!=='object')fail(400,'INVALID_JSON','Payload JSON non valido.');
    body=parsed as Record<string,unknown>;
  }
  const archived=body.isArchived?1:0;
  const flag=archived?'true':'false';
  const result=await db.batch([
    // JSON booleans go through json(?) with a string bind: D1 accepts only
    // string/number parameters, and the sheets store booleans like createTrainer.
    db.prepare(`UPDATE trainer_sheets SET summary=json_set(summary,'$.is_archived',?),
      master_sheet=json_set(master_sheet,'$.trainerStatus.isArchived',json(?)),
      player_sheet=json_set(player_sheet,'$.trainerStatus.isArchived',json(?))
      WHERE campaign=? AND trainer=?`).bind(archived,flag,flag,m.campaignId,Number(id)),
    db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()>0')
      .bind(m.campaignId,account,archived?'archive_trainer':'unarchive_trainer'),
  ]);
  if(!result[0].meta.changes)fail(404,'TRAINER_NOT_AVAILABLE');
  return {isArchived:Boolean(archived)};
}