import {isValidActivityRequestKey as validKey} from './battle-activity-operations-helpers.ts';
import {fail,hash,membershipSQL,type Member} from './auth.ts';
import {acceptedCraftingInviteContext,craftingInvite} from './crafting-invites.ts';
import {authorizedCrafting} from './crafting-reviews.ts';
import {craftingOutcome,type CraftingRollOverride,type OutcomeRecipe} from './crafting-outcome.ts';
import {appendInventory,snapshot as inventorySnapshot,type ComponentSnapshot} from './inventory.ts';
import {trainerInBattle,roomAllowed} from './locations.ts';

async function saved(db:D1Database,m:Member,account:string,key:string){
  return db.prepare('SELECT fingerprint,receipt FROM crafting_receipts WHERE campaign=? AND trainer=? AND account=? AND request_key=?')
    .bind(m.campaignId,m.trainerId,account,key).first<{fingerprint:string;receipt:string}>();
}
export async function craftingReceipt(db:D1Database,m:Member,account:string,key:string){
  if(m.role!=='trainer'||!m.trainerId||!validKey(key))fail(404,'CRAFTING_RECEIPT_MISSING');
  const row=await saved(db,m,account,key);
  return row?JSON.parse(row.receipt):null;
}

// Snapshot all mutable inputs used by the quote. Compare the same snapshot inside
// the receipt INSERT, before any budget, inventory or vitals update.
const stateSQL=`SELECT json_array(
 r.state,r.revision,t.powered,k.hour,k.revision,k.effects,p.profile,g.profile,
 (SELECT json_group_array(json_array(entity,record)) FROM (SELECT entity,record FROM scene_entity_instances WHERE campaign=t.campaign ORDER BY entity)),
 (SELECT json_group_array(json_array(entity,specialization,level,capabilities,enabled,revision)) FROM
   (SELECT * FROM crafting_stations WHERE campaign=t.campaign ORDER BY entity)),
 (SELECT json_group_array(json_array(recipe,revision,data)) FROM
   (SELECT recipe,revision,data FROM crafting_recipe_edits WHERE campaign=t.campaign ORDER BY recipe)),
 (SELECT json_group_array(json_array(slug,item)) FROM
   (SELECT slug,item FROM activity_materials WHERE campaign=t.campaign ORDER BY slug)),
 (SELECT json_group_array(json_array(item,name,category,inventory)) FROM
   (SELECT item,name,category,inventory FROM scene_loot_catalog ORDER BY item)),
 (SELECT json_group_array(json_array(item,slug,description,image_url)) FROM
   (SELECT * FROM crafting_item_refs ORDER BY item)),
 (SELECT json_group_array(json_array(slug,item,status)) FROM
   (SELECT * FROM activity_material_candidates ORDER BY slug)),
 (SELECT json_group_array(json_array(inventory,quantity)) FROM
   (SELECT inventory,quantity FROM reservations WHERE campaign=t.campaign AND trainer=t.id ORDER BY inventory)),
 (SELECT json_group_array(json_array(item,metadata)) FROM
   (SELECT item,metadata FROM held_catalog WHERE campaign=t.campaign ORDER BY item)),
 (SELECT json_group_array(json_array(device,rank_index)) FROM team_settings WHERE campaign=t.campaign AND trainer=t.id)
 ) value FROM trainers t JOIN roster r ON r.campaign=t.campaign AND r.trainer=t.id
 LEFT JOIN campaign_clock k ON k.campaign=t.campaign
 LEFT JOIN scene_trainer_roll_profiles p ON p.campaign=t.campaign AND p.trainer=t.id
 LEFT JOIN item_progression g ON g.campaign=t.campaign AND g.subject=t.id AND g.kind='trainer'
 WHERE t.campaign=? AND t.id=?`;

export async function resolveCrafting(
  db:D1Database,
  m:Member,
  account:{id:string;email:string},
  body:unknown,
  notify:(helper?:string)=>void,
  cooperative=false
){
  if(m.role!=='trainer'||!m.trainerId||m.status!=='active')fail(403,'TRAINER_REQUIRED');
  const raw=body as {kind?:unknown;command?:unknown;token?:unknown;requestKey?:unknown;id?:unknown}|null;
  if(!raw||typeof raw!=='object')fail(400,'INVALID_CRAFTING_REQUEST');
  const invite=cooperative?await craftingInvite(db,m,raw.id):null;
  const c=m.campaignId,t=m.trainerId;
  if(invite&&(String(invite.principal)!==String(t)||invite.principal_account!==account.id))
    fail(404,'CRAFTING_INVITE_MISSING','Invito non disponibile.');
  const requestKey=raw.requestKey;
  const {kind,command,token}=invite
    ?{kind:'crafting' as const,command:JSON.parse(invite.command) as Record<string,unknown>,token:invite.token}
    :raw;
  if(kind!=='crafting'||!validKey(requestKey)||typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token)||
    !command||typeof command!=='object'||Array.isArray(command))fail(400,'INVALID_CRAFTING_REQUEST');
  const key=requestKey;
  const fingerprint=await hash(JSON.stringify([...(invite?[invite.id]:[]),token,Object.entries(command).sort(([a],[b])=>a.localeCompare(b))]));
  const replay=(row:{fingerprint:string;receipt:string})=>{
    if(row.fingerprint!==fingerprint)fail(409,'CRAFTING_REQUEST_CONFLICT');
    return JSON.parse(row.receipt);
  };
  const existing=await saved(db,m,account.id,key);
  if(existing)return replay(existing);
  const stateBefore=await db.prepare(stateSQL).bind(c,t).first<string>('value');
  let authorized:Awaited<ReturnType<typeof authorizedCrafting>>;
  try{authorized=await authorizedCrafting(db,m,account.id,kind,command);}
  catch(error){
    const raced=await saved(db,m,account.id,key);
    if(raced)return replay(raced);
    throw error;
  }
  const {plan,approval}=authorized;
  if(invite&&invite.principal_context!==m.revision)fail(409,'CRAFTING_INVITE_CONFLICT','Contesto della collaborazione modificato.');
  const collaboration=invite?acceptedCraftingInviteContext(invite):null;
  if(plan.summary.token!==token)fail(409,'CRAFTING_PREVIEW_STALE','Calcola di nuovo l’anteprima.');
  const stateAfter=await db.prepare(stateSQL).bind(c,t).first<string>('value');
  if(!stateBefore||stateBefore!==stateAfter)fail(409,'CRAFTING_PREVIEW_STALE','Condizioni modificate.');
  const {summary,recipe,stock,sheet,command:cmd,pokemon}=plan;
  if(!stock.inventory)fail(409,'INVENTORY_NOT_AVAILABLE');
  const rollOverride:CraftingRollOverride|undefined=(cmd.mode==='manual'||cmd.mode==='successes')
    ?{mode:cmd.mode as 'manual'|'successes',evidence:cmd.evidence as number|number[]}
    :undefined;
  const outcome=craftingOutcome(recipe as OutcomeRecipe,summary.inputs,summary.pool,cmd.pushFate,{
    rollOverride,
    extraDice:invite?1:0,
  });
  const remaining={...outcome.consumed};
  for(const allocated of plan.allocation){
    const take=Math.min(remaining[allocated.slug]??0,allocated.quantity);
    if(!take)continue;
    const item=stock.inventory.items.find(item=>item.dbId===allocated.id)!;
    item.quantity-=take;item.availableQuantity-=take;
    if(item.quantity>0&&item.useRevision!=null)item.useRevision=crypto.randomUUID();
    remaining[allocated.slug]-=take;
  }
  if(Object.values(remaining).some(quantity=>quantity!==0))fail(409,'CRAFTING_INVALID_ALLOCATION');
  stock.inventory.items=stock.inventory.items.filter(item=>item.quantity>0);
  for(const [slug,quantity] of Object.entries(outcome.outputs)){
    const model=stock.items.get(slug)!;
    const metadata=JSON.parse(model.inventory??'{}') as Partial<ComponentSnapshot>;
    appendInventory(stock.inventory,{...metadata,itemId:model.item,name:model.name,section:'BORSA',
      isStackable:metadata.isStackable??true},quantity,metadata.maxUses??null);
  }
  const next=await inventorySnapshot(stock.inventory);
  const willBefore=(JSON.parse(sheet.vitals) as {willCurrent:number}).willCurrent;
  const id=crypto.randomUUID();
  const receipt={id,requestKey:key,kind:'crafting',day:cmd.day,status:outcome.status,costUT:summary.costUT,
    result:{recipeId:recipe.recipe_id,...outcome,...(invite?{helperBonus:1}:{}),...(cmd.pushFate?{roll:{...outcome.roll,
      will:{before:willBefore,after:willBefore-1,spent:1,automatic:1,protected:true,trainerId:Number(t),pokemonId:null}}}:{})}};
  const written='EXISTS(SELECT 1 FROM crafting_receipts WHERE id=?)';
  const approvalGuard=approval?`AND EXISTS(SELECT 1 FROM crafting_reviews WHERE campaign=? AND id=?
    AND status='approved' AND revision=? AND token=?)`:'';
  const approvalArgs=approval?[c,approval.id,approval.revision,approval.token]:[];
  const supportGuard=pokemon?`AND NOT EXISTS(SELECT 1 FROM scene_battle_subjects
    WHERE campaign=? AND kind='pokemon' AND subject=?)`:'';
  const supportArgs=pokemon?[c,pokemon.id]:[];
  const writes=[
    db.prepare(`INSERT INTO crafting_receipts(campaign,trainer,account,request_key,id,fingerprint,receipt)
      SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND trainerId=?
        AND role='trainer' AND status='active' AND revision=?)
      AND (SELECT value FROM (${stateSQL}))=?
      AND NOT ${trainerInBattle}
      AND EXISTS(SELECT 1 FROM scene_positions p JOIN scene_master_state s USING(campaign)
        JOIN location_directory d USING(campaign,location) LEFT JOIN scene_location_acl a USING(campaign,trainer,location)
        WHERE p.campaign=? AND p.trainer=? AND p.revision=? AND p.location=? AND s.data=? AND ${roomAllowed('d','a')})
      AND EXISTS(SELECT 1 FROM activity_budgets b JOIN campaign_clock k USING(campaign)
        JOIN activity_windows w ON w.campaign=b.campaign AND w.day=b.day
        WHERE b.campaign=? AND b.trainer=? AND b.day=? AND CAST(k.hour/24 AS INTEGER)=b.day
          AND b.enabled=1 AND w.enabled=1 AND CAST(b.revision AS TEXT)=? AND CAST(w.revision AS TEXT)=? AND b.budget-b.spent>=?)
      AND EXISTS(SELECT 1 FROM bags WHERE campaign=? AND trainer=? AND token=?)
      ${approvalGuard} ${supportGuard} ${collaboration?'AND '+collaboration.guard:''}
      ON CONFLICT(campaign,account,request_key) DO NOTHING`)
      .bind(c,t,account.id,key,id,fingerprint,JSON.stringify(receipt),c,account.id,t,m.revision,c,t,stateAfter,c,t,
        c,t,cmd.positionRevision,plan.scene.location,plan.scene.snapshot,c,t,cmd.day,cmd.budgetRevision,
        cmd.windowRevision,summary.costUT,c,t,stock.inventory.token,...approvalArgs,...supportArgs,...collaboration?.args??[]),
    db.prepare(`UPDATE activity_budgets SET spent=spent+?,revision=revision+1 WHERE campaign=? AND trainer=? AND day=? AND ${written}`)
      .bind(summary.costUT,c,t,cmd.day,id),
    db.prepare(`UPDATE bags SET items=?,token=? WHERE campaign=? AND trainer=? AND ${written}`).bind(next.items,next.token,c,t,id),
    db.prepare(`INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE ${written}`).bind(c,account.id,'crafting.resolve/'+id,id),
  ];
  if(cmd.pushFate)writes.push(db.prepare(`UPDATE roster SET state=json_set(state,'$.trainer.willCurrent',?),revision=revision+1
    WHERE campaign=? AND trainer=? AND ${written}`).bind(willBefore-1,c,t,id));
  if(outcome.roll.dice)writes.push(db.prepare(`INSERT INTO dice_rolls(campaign_id,trainer_id,user_email,module_id,action_name,dice_count,results_json,successes,outcome)
    SELECT ?,?,?,?,?,?,?,?,? WHERE ${written}`).bind(c,t,account.email,cmd.module??'ACTIVITY','Crafting · '+recipe.name,
      outcome.roll.dice.length,JSON.stringify(outcome.roll.dice),outcome.roll.successes,outcome.status,id));
  if(approval)writes.push(db.prepare(`UPDATE crafting_reviews SET status='used',receipt_id=?,revision=revision+1
    WHERE campaign=? AND id=? AND ${written}`).bind(id,c,approval.id,id));
  if(invite)writes.push(
    db.prepare(`UPDATE activity_budgets SET spent=spent+?,revision=revision+1 WHERE campaign=? AND trainer=? AND day=? AND ${written}`)
      .bind(summary.costUT,c,invite.helper,cmd.day,id),
    db.prepare(`UPDATE crafting_invites SET status='used',receipt_id=? WHERE campaign=? AND id=? AND ${written}`)
      .bind(id,c,invite.id,id),
  );
  const [changed]=await db.batch(writes);
  if(!changed.meta.changes){
    const raced=await saved(db,m,account.id,key);
    if(raced)return replay(raced);
    fail(409,'CRAFTING_PREVIEW_STALE','Condizioni modificate. Calcola di nuovo l’anteprima.');
  }
  notify(invite?String(invite.helper):undefined);
  return receipt;
}
