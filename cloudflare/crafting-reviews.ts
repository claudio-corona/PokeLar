import {fail,membershipSQL,type Member} from './auth.ts';
import {prepareCrafting} from './crafting-preview.ts';

export type CraftingReviewRow={
  id:string;campaign:string;trainer:number;account:string;context_revision:string;day:number;
  command:string;token:string;summary:string;status:string;revision:number;note:string|null;created_at:string;
};
const requestKeyPattern=/^[A-Za-z0-9_-]{16,80}$/;
const reviewIdPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const activeMaster=`EXISTS(SELECT 1 FROM (${membershipSQL})
  WHERE campaignId=? AND account=? AND role='master' AND status='active' AND revision=?)`;

async function findCraftingReview(db:D1Database,campaign:string,id:string){
  const found=await db.prepare('SELECT * FROM crafting_reviews WHERE campaign=? AND id=?')
    .bind(campaign,id).first<CraftingReviewRow>();
  if(!found)fail(404,'CRAFTING_REVIEW_MISSING','Autorizzazione non disponibile.');
  return found;
}

export async function hasCraftingReview(db:D1Database,campaign:string,id:unknown):Promise<boolean>{
  if(typeof id!=='string'||!reviewIdPattern.test(id))return false;
  return !!(await db.prepare('SELECT 1 FROM crafting_reviews WHERE campaign=? AND id=?').bind(campaign,id).first());
}

export async function authorizedCrafting(db:D1Database,member:Member,account:string,kind:unknown,command:unknown){
  if(kind!=='crafting'||!command||typeof command!=='object'||Array.isArray(command))
    fail(400,'INVALID_CRAFTING_REQUEST');
  if(member.role!=='trainer'||!member.trainerId||member.status!=='active')fail(403,'TRAINER_REQUIRED');
  const {approvalId,...input}=command as Record<string,unknown>;
  if(approvalId===undefined)return {plan:await prepareCrafting(db,member,account,input,false),approval:null};
  if(typeof approvalId!=='string'||!reviewIdPattern.test(approvalId))fail(400,'CRAFTING_REVIEW_INVALID');
  const review=await findCraftingReview(db,member.campaignId,approvalId);
  if(String(review.trainer)!==String(member.trainerId)||review.account!==account)
    fail(404,'CRAFTING_REVIEW_MISSING','Autorizzazione non disponibile.');
  if(review.status!=='approved'||review.context_revision!==member.revision)
    fail(409,'CRAFTING_REVIEW_INVALID','Autorizzazione non valida o già utilizzata.');
  const plan=await prepareCrafting(db,member,account,input,true);
  if(plan.summary.token!==review.token||JSON.stringify(plan.command)!==review.command)
    fail(409,'CRAFTING_REVIEW_STALE','Condizioni modificate. Occorre una nuova autorizzazione.');
  return {plan,approval:review};
}

export async function requestCraftingReview(db:D1Database,member:Member,account:string,body:unknown){
  const value=body as {kind?:unknown;command?:unknown;requestKey?:unknown}|null;
  if(value?.kind!=='crafting'||typeof value?.requestKey!=='string'||!requestKeyPattern.test(value.requestKey))
    fail(400,'CRAFTING_REVIEW_INVALID');
  const plan=await prepareCrafting(db,member,account,value.command,true);
  const c=member.campaignId,t=member.trainerId;
  const command=JSON.stringify(plan.command);
  const summary={
    label:plan.recipe.name,
    recipeId:plan.recipe.recipe_id,
    costUT:plan.summary.costUT,
    pool:plan.summary.pool,
    mode:plan.command.mode,
    difficulty:plan.summary.difficulty,
    inputs:plan.summary.inputs,
    evidence:plan.command.evidence??null,
    pokemonName:plan.pokemon?.name??null,
    support:{
      pokemonId:plan.pokemon?.id??null,
      bonusDice:plan.supportMode==='die'?1:0,
      substitution:plan.substitution,
    },
  };
  await db.prepare(`INSERT INTO crafting_reviews(id,campaign,trainer,account,context_revision,request_key,day,command,token,summary)
    SELECT ?,?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM (${membershipSQL})
      WHERE campaignId=? AND account=? AND trainerId=? AND role='trainer' AND status='active' AND revision=?)
    ON CONFLICT(campaign,account,request_key) DO NOTHING`)
    .bind(crypto.randomUUID(),c,t,account,member.revision,value.requestKey,plan.command.day,command,plan.summary.token,
      JSON.stringify(summary),c,account,t,member.revision).run();
  const saved=await db.prepare('SELECT * FROM crafting_reviews WHERE campaign=? AND account=? AND request_key=?')
    .bind(c,account,value.requestKey).first<CraftingReviewRow>();
  if(!saved||saved.command!==command||String(saved.trainer)!==String(t))
    fail(409,'CRAFTING_REVIEW_CONFLICT','Richiesta già utilizzata.');
  return {id:saved.id,status:saved.status};
}

export async function decideCraftingReview(db:D1Database,member:Member,account:string,body:unknown){
  if(member.role!=='master'||member.status!=='active')fail(403,'MASTER_ONLY');
  const value=body as {id?:unknown;revision?:unknown;approve?:unknown;note?:unknown}|null;
  if(typeof value?.id!=='string'||!reviewIdPattern.test(value.id)||typeof value.revision!=='string'||
    !/^[1-9]\d{0,19}$/.test(value.revision)||typeof value.approve!=='boolean'||typeof value.note!=='string'||
    !value.note.trim()||[...value.note].length>1000)fail(400,'CRAFTING_REVIEW_INVALID','Motivazione obbligatoria.');
  const c=member.campaignId;
  const review=await findCraftingReview(db,c,value.id);
  if(review.status!=='pending'||String(review.revision)!==value.revision)fail(409,'CRAFTING_REVIEW_CONFLICT','Richiesta modificata.');
  if(value.approve){
    const player=await db.prepare(`SELECT * FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND trainerId=?`)
      .bind(c,review.account,String(review.trainer)).first<Member>();
    if(!player||player.revision!==review.context_revision)fail(409,'CRAFTING_REVIEW_STALE','Contesto modificato.');
    const plan=await prepareCrafting(db,player,review.account,JSON.parse(review.command),true);
    if(plan.summary.token!==review.token)fail(409,'CRAFTING_REVIEW_STALE','Condizioni modificate.');
  }
  const status=value.approve?'approved':'declined';
  const [changed]=await db.batch([
    db.prepare(`UPDATE crafting_reviews SET status=?,note=?,revision=revision+1
      WHERE campaign=? AND id=? AND status='pending' AND revision=? AND ${activeMaster}`)
      .bind(status,value.note.trim(),c,review.id,review.revision,c,account,member.revision),
    db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1')
      .bind(c,account,'crafting.review.'+status+'/'+review.id),
  ]);
  if(!changed.meta.changes)fail(409,'CRAFTING_REVIEW_CONFLICT','Richiesta modificata.');
  return {id:review.id,status};
}

export async function listCraftingReviews(db:D1Database,member:Member,account:string,master:boolean){
  if(master?member.role!=='master':member.role!=='trainer'||!member.trainerId||member.status!=='active')
    fail(403,'CRAFTING_REVIEW_FORBIDDEN');
  const rows=await db.prepare(`SELECT r.*,t.name FROM crafting_reviews r JOIN trainers t ON t.campaign=r.campaign AND t.id=r.trainer
    WHERE r.campaign=? ${master?'':'AND r.account=? AND r.trainer=?'} ORDER BY (r.status='pending') DESC,r.created_at DESC,r.id DESC LIMIT 100`)
    .bind(member.campaignId,...(master?[]:[account,member.trainerId])).all<CraftingReviewRow&{name:string}>();
  return rows.results.map(row=>{
    const summary=JSON.parse(row.summary);
    return {
      id:row.id,
      kind:'crafting' as const,
      day:row.day,
      status:row.status,
      revision:String(row.revision),
      trainerName:row.name,
      pokemonName:summary.pokemonName,
      summary,
      note:row.note,
      createdAt:row.created_at,
      command:master?JSON.parse(row.command):row.status==='approved'?{...JSON.parse(row.command),approvalId:row.id}:null,
    };
  });
}
