import {acceptedInviteContext,foragingInvite} from './foraging-invites.ts';
import {fail,hash,membershipSQL,type Member} from './auth.ts';
import {appendInventory,bag,snapshot as inventorySnapshot,type ComponentSnapshot} from './inventory.ts';
import {forageSnapshotSQL} from './foraging-preview.ts';
import {authorizedForaging} from './foraging-reviews.ts';

const validKey=(key:unknown):key is string=>typeof key==='string'&&/^[A-Za-z0-9_-]{16,80}$/.test(key);

function trainerAccess(member:Member):string{
  if(member.role!=='trainer'||member.status!=='active'||!member.trainerId)fail(403,'TRAINER_REQUIRED');
  return member.trainerId;
}

async function readReceipt(db:D1Database,campaign:string,trainer:string,account:string,key:string){
  return db.prepare(`SELECT fingerprint,receipt FROM foraging_receipts
    WHERE campaign=? AND account=? AND request_key=? AND trainer=?`)
    .bind(campaign,account,key,trainer).first<{fingerprint:string;receipt:string}>();
}

export async function foragingReceipt(db:D1Database,member:Member,account:string,key:string){
  const trainer=trainerAccess(member);
  if(!validKey(key))fail(404,'FORAGING_RECEIPT_MISSING','Ricevuta non disponibile.');
  const result=await readReceipt(db,member.campaignId,trainer,account,key);
  if(!result)fail(404,'FORAGING_RECEIPT_MISSING','Ricevuta non disponibile.');
  return JSON.parse(result.receipt);
}

function draw(size:number){
  const bound=4294967296-4294967296%size;
  const buffer=new Uint32Array(1);
  do{crypto.getRandomValues(buffer);}while(buffer[0]>=bound);
  return buffer[0]%size;
}

export async function resolveForaging(db:D1Database,member:Member,account:{id:string;email:string},body:unknown,notify:(helper?:string)=>void,cooperative=false){
  const trainer=trainerAccess(member),campaign=member.campaignId;
  if(!body||typeof body!=='object')fail(400,'INVALID_FORAGING_REQUEST');
  const input=body as Record<string,unknown>;
  const invite=cooperative?await foragingInvite(db,member,input.id):null;
  if(invite&&(String(invite.principal)!==String(trainer)||invite.principal_account!==account.id))
    fail(404,'FORAGING_INVITE_MISSING','Invito non disponibile.');
  const requestKey=input.requestKey;
  const {token,kind,command}=invite?{token:invite.token,kind:'foraging',command:JSON.parse(invite.command)}:input;
  if(!validKey(requestKey)||typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token)||kind!=='foraging'||
    !command||typeof command!=='object'||Array.isArray(command))fail(400,'INVALID_FORAGING_REQUEST');
  const fingerprint=await hash(JSON.stringify([...(invite?[invite.id]:[]),token,Object.entries(command).sort(([a],[b])=>a.localeCompare(b))]));
  const replay=(entry:{fingerprint:string;receipt:string})=>{
    if(entry.fingerprint!==fingerprint)fail(409,'FORAGING_REQUEST_CONFLICT','Identificativo già usato per una richiesta diversa.');
    return JSON.parse(entry.receipt);
  };
  const existing=await readReceipt(db,campaign,trainer,account.id,requestKey);
  if(existing)return replay(existing);

  let authorized:Awaited<ReturnType<typeof authorizedForaging>>;
  try{authorized=await authorizedForaging(db,member,account.id,kind,command);}
  catch(error){
    const raced=await readReceipt(db,campaign,trainer,account.id,requestKey);
    if(raced)return replay(raced);
    throw error;
  }
  const {plan,approval}=authorized;
  if(invite&&invite.principal_context!==member.revision)fail(409,'FORAGING_INVITE_CONFLICT','Contesto della collaborazione modificato.');
  const collaboration=invite?acceptedInviteContext(invite):null;
  if(plan.summary.token!==token)fail(409,'FORAGING_PREVIEW_STALE','Condizioni modificate. Calcola di nuovo l’anteprima.');
  const {summary,snapshot,tiers,models}=plan;
  const current=await bag(db,campaign,trainer);
  const dice=summary.mode==='digital'?Array.from({length:summary.pool+(invite?1:0)},()=>draw(6)+1):
    summary.mode==='manual'?plan.command.evidence as number[]:null;
  const rawSuccesses=dice?dice.filter(face=>face>=4).length:plan.command.evidence as number;
  const succeedsWithFate=Number(plan.command.pushFate);
  const successes=rawSuccesses+succeedsWithFate;
  const tier=Math.min(6,successes);
  const unlocked=plan.command.target
    ?tiers.filter(row=>row.tier<=tier&&row.slots.length).at(-1)
    :tiers.find(row=>row.tier===tier);
  const draws=[];
  const outputs:Record<string,number>={};
  if(tier>0){
    for(let i=0;i<summary.costUT;i++){
      const slots=unlocked?.slots??[];
      const slot=slots.length?slots[draw(slots.length)]:null;
      const slug=slot?.members[draw(slot.members.length)]??null;
      draws.push({tier:unlocked?.tier??tier,slot:slot?.slot??null,slug,quantity:slot?.quantity??0});
      if(slot&&slug)outputs[slug]=(outputs[slug]??0)+slot.quantity;
    }
  }
  for(const [slug,quantity] of Object.entries(outputs)){
    const model=models.find(item=>item.slug===slug)!;
    const metadata=JSON.parse(model.inventory??'{}') as Partial<ComponentSnapshot>;
    const item={...metadata,itemId:model.item,name:model.name,category:model.category??'Materiale',
      section:'BORSA',isStackable:metadata.isStackable??true,isFromItemCatalog:true};
    appendInventory(current,item,quantity,metadata.maxUses??null);
  }
  const next=await inventorySnapshot(current);
  const id=crypto.randomUUID();
  const status=Object.keys(outputs).length?'succeeded':'failed';
  const remainingAfter=snapshot.remaining===null?null:snapshot.remaining-summary.costUT;
  const willBefore=(JSON.parse(snapshot.vitals) as {willCurrent:number}).willCurrent;
  const roll={mode:summary.mode,dice,successes,...(plan.command.pushFate?{rawSuccesses,automatic:1,willFate:true,
    will:{before:willBefore,after:willBefore-1,spent:1,automatic:1,protected:true,trainerId:Number(trainer),pokemonId:null}}:{})};
  const receipt={id,requestKey,kind,day:plan.command.day,status,costUT:summary.costUT,
    result:{activity:plan.command.activity,profile:plan.profile,roll,outputs,draws,remainingAfter,...(invite?{helperBonus:1}:{})}};
  const written='EXISTS(SELECT 1 FROM foraging_receipts WHERE id=?)';
  const approvalGuard=approval?`AND EXISTS(SELECT 1 FROM foraging_reviews WHERE campaign=? AND id=?
    AND status='approved' AND revision=? AND token=?)`:'';
  const approvalArgs=approval?[campaign,approval.id,approval.revision,approval.token]:[];
  const supportGuard=plan.pokemon?`AND NOT EXISTS(SELECT 1 FROM scene_battle_subjects
    WHERE campaign=? AND kind='pokemon' AND subject=?)`:'';
  const supportArgs=plan.pokemon?[campaign,plan.pokemon.id]:[];
  const writes=[
    db.prepare(`INSERT INTO foraging_receipts(campaign,trainer,account,request_key,id,fingerprint,receipt)
      SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=?
        AND trainerId=? AND role='trainer' AND status='active' AND revision=?)
      AND EXISTS(SELECT 1 FROM (${forageSnapshotSQL}) WHERE suspended=0 AND day=? AND window_enabled=1 AND window_revision=?
        AND budget_enabled=1 AND budget_revision=? AND budget_remaining>=? AND resource_enabled=1 AND resource_revision=?
        AND remaining IS ? AND policies=? AND roster_revision=? AND clockRevision IS ? AND profile IS ? AND progression IS ?
        AND effects IS ? AND vitals=? AND modules IS ? AND powered=?)
      AND EXISTS(SELECT 1 FROM bags WHERE campaign=? AND trainer=? AND token=?)
      AND NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(
        SELECT 1 FROM activity_materials a JOIN scene_loot_catalog i ON i.item=a.item WHERE a.campaign=?
          AND a.slug=j.value->>'$.slug' AND a.item=j.value->>'$.item' AND i.name=j.value->>'$.name'
          AND i.category IS j.value->>'$.category' AND i.inventory IS j.value->>'$.inventory'))
      ${approvalGuard} ${supportGuard} ${collaboration?'AND '+collaboration.guard:''}
      ON CONFLICT(campaign,account,request_key) DO NOTHING`)
      .bind(campaign,trainer,account.id,requestKey,id,fingerprint,JSON.stringify(receipt),
        campaign,account.id,trainer,member.revision,...plan.snapshotArgs,plan.command.day,snapshot.window_revision,
        snapshot.budget_revision,summary.costUT,snapshot.resource_revision,snapshot.remaining,snapshot.policies,
        snapshot.roster_revision,snapshot.clockRevision,snapshot.profile,snapshot.progression,snapshot.effects,snapshot.vitals,
        snapshot.modules,snapshot.powered,campaign,trainer,current.token,JSON.stringify(models),campaign,...approvalArgs,...supportArgs,...collaboration?.args??[]),
    db.prepare(`UPDATE activity_budgets SET spent=spent+?,revision=revision+1
      WHERE campaign=? AND trainer=? AND day=? AND ${written}`).bind(summary.costUT,campaign,trainer,plan.command.day,id),
    db.prepare(`UPDATE activity_resources SET remaining=?,revision=revision+1
      WHERE campaign=? AND location=? AND ${written}`).bind(remainingAfter,campaign,plan.command.locationId,id),
    db.prepare(`INSERT INTO dice_rolls(campaign_id,trainer_id,user_email,module_id,action_name,dice_count,results_json,successes,outcome)
      SELECT ?,?,?,?,?,?,?,?,? WHERE ${written}`).bind(campaign,trainer,account.email,plan.command.module??'ACTIVITY',
        'Foraging · '+plan.command.activity,dice?.length??summary.pool,JSON.stringify(dice??[]),successes,status,id),
  ];
  if(status==='succeeded')writes.push(db.prepare(`UPDATE bags SET items=?,token=? WHERE campaign=? AND trainer=? AND ${written}`)
    .bind(next.items,next.token,campaign,trainer,id));
  if(plan.command.pushFate)writes.push(db.prepare(`UPDATE roster SET state=json_set(state,'$.trainer.willCurrent',?),revision=revision+1
    WHERE campaign=? AND trainer=? AND ${written}`).bind(willBefore-1,campaign,trainer,id));
  if(approval)writes.push(db.prepare(`UPDATE foraging_reviews SET status='used',receipt_id=?,revision=revision+1
    WHERE campaign=? AND id=? AND ${written}`).bind(id,campaign,approval.id,id));
  if(invite)writes.push(
    db.prepare(`UPDATE activity_budgets SET spent=spent+?,revision=revision+1
      WHERE campaign=? AND trainer=? AND day=? AND ${written}`).bind(summary.costUT,campaign,invite.helper,plan.command.day,id),
    db.prepare(`UPDATE foraging_invites SET status='used',receipt_id=? WHERE campaign=? AND id=? AND ${written}`)
      .bind(id,campaign,invite.id,id),
  );
  const [changed]=await db.batch(writes);
  if(!changed.meta.changes){
    const raced=await readReceipt(db,campaign,trainer,account.id,requestKey);
    if(raced)return replay(raced);
    fail(409,'FORAGING_PREVIEW_STALE','Condizioni modificate. Calcola di nuovo l’anteprima.');
  }
  notify(invite?String(invite.helper):undefined);
  return receipt;
}
