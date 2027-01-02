import {fail,hash,type Member} from './auth.ts';
import {config,type Module} from './devices.ts';

export async function battery(db:D1Database,m:Member,actor:string,path:string,req:Request){
  const c=m.campaignId;
  if(path==='/trainers/me/device'){
    if(!m.trainerId)fail(403,'TRAINER_REQUIRED');
    const device=await db.prepare(`SELECT b.charge batteryPercent,r.state->'modules' modules
      FROM batteries b JOIN roster r USING(campaign,trainer) WHERE b.campaign=? AND b.trainer=?`)
      .bind(c,m.trainerId).first<{batteryPercent:number|null;modules:string}>();
    if(!device)fail(404,'DEVICE_NOT_AVAILABLE');
    return {ready:true,batteryPercent:device.batteryPercent,accessLevel:config(JSON.parse(device.modules) as Module[]).accessLevel??null};
  }
  if(m.role!=='master')fail(403,'MASTER_ONLY');
  if(path==='/admin/campaign'){
    if(req.method!=='GET')fail(501,'CLOCK_WRITE_UNAVAILABLE');
    const row=await db.prepare(`SELECT c.id,c.name campaign_name,k.hour campaign_hour,k.revision campaign_time_revision,
      k.rate battery_drain_rate,(SELECT json_group_array(json_set(e.value,'$.target_name',
        CASE WHEN e.value->>'$.pokemon_id' IS NULL THEN coalesce(t.name,e.value->>'$.target_name')
          ELSE coalesce(h.name,a.card->>'$.name',e.value->>'$.target_name') END))
        FROM json_each(k.effects) e
        LEFT JOIN trainers t ON t.campaign=k.campaign AND t.id=e.value->>'$.trainer_id'
        LEFT JOIN holders h ON h.campaign=k.campaign AND h.pokemon=e.value->>'$.pokemon_id'
        LEFT JOIN admin_pokemon a ON a.campaign=k.campaign AND a.pokemon=e.value->>'$.pokemon_id'
        WHERE e.value->>'$.state' IN ('active','pending')) effects
      FROM campaigns c JOIN campaign_clock k ON c.id=k.campaign WHERE c.id=?`)
      .bind(c).first<{effects:string}>();
    const devices=await db.prepare(`SELECT t.id,t.name,b.charge battery_percent FROM batteries b JOIN trainers t
      ON t.campaign=b.campaign AND t.id=b.trainer WHERE b.campaign=? ORDER BY t.name,t.id`).bind(c).all();
    // A campaign without a clock row reads as "not set yet": the write path initializes it.
    if(!row)return {campaign:{campaign_hour:null,campaign_time_revision:0,battery_drain_rate:11},effects:[],devices:devices.results};
    const {effects,...campaign}=row;
    return {campaign,effects:JSON.parse(effects),devices:devices.results};
  }
  if(req.method!=='PUT')fail(405,'METHOD');
  const body=await req.json<Record<string,unknown>>();
  if(!body||typeof body!=='object')fail(400,'INVALID_REQUEST');
  if(path.endsWith('/battery-rate')){
    const rate=body.rate;
    if(typeof rate!=='number'||!Number.isInteger(rate)||rate<1||rate>100)fail(400,'INVALID_RATE');
    const result=await db.prepare('UPDATE campaign_clock SET rate=? WHERE campaign=?').bind(rate,c).run();
    if(!result.meta.changes)fail(404,'CLOCK_NOT_FOUND');
    return {rate};
  }
  const {trainerIds:ids,delta,requestKey}=body;
  if(!Array.isArray(ids)||!ids.length||ids.length>1000||new Set(ids).size!==ids.length||
    ids.some(id=>!Number.isSafeInteger(id)||id<1)||typeof delta!=='number'||!Number.isInteger(delta)||!delta||Math.abs(delta)>100||
    typeof requestKey!=='string'||!/^[-a-zA-Z0-9_]{16,128}$/.test(requestKey))fail(400,'INVALID_ADJUSTMENT');
  ids.sort((a,b)=>a-b);
  const receipt=await hash(requestKey),fingerprint=await hash(JSON.stringify([ids,delta]));
  // The receipt and all changes commit together. A repeated request never fires the trigger twice.
  const [insert,read]=await db.batch<{actor:string;fingerprint:string;adjustments:string}>([
    db.prepare(`INSERT INTO battery_receipts(campaign,receipt,actor,fingerprint,adjustments)
      SELECT ?,?,?,?,json_group_array(json_object('id',trainer,'before',charge,'after',max(0,min(100,charge+?))))
      FROM batteries WHERE campaign=? AND charge IS NOT NULL AND trainer IN (SELECT value FROM json_each(?))
      HAVING count(*)=? ON CONFLICT(campaign,receipt) DO NOTHING`)
      .bind(c,receipt,actor,fingerprint,delta,c,JSON.stringify(ids),ids.length),
    db.prepare('SELECT actor,fingerprint,adjustments FROM battery_receipts WHERE campaign=? AND receipt=?').bind(c,receipt)
  ]);
  const result=read.results[0];
  if(!result)fail(409,'DEVICE_NOT_AVAILABLE');
  if(result.actor!==actor||result.fingerprint!==fingerprint)fail(409,'REQUEST_REUSED');
  return {changes:JSON.parse(String(result.adjustments)),duplicate:!insert.meta.changes};
}

export async function pokemonCenter(db:D1Database,m:Member,req:Request,notify:(tags:string[])=>void){
  if(m.role!=='master')fail(403,'MASTER_ONLY');
  if(req.method!=='PUT')fail(405,'METHOD');
  const revision=(await req.json<{expectedRevision:number}>())?.expectedRevision;
  if(!Number.isSafeInteger(revision))fail(400,'INVALID_REVISION');
  const c=m.campaignId;
  // changes() binds healing to the clock update in this same D1 transaction.
  const [clock,teams]=await db.batch<{hour:number|null;trainer:number;n:number}>([
    db.prepare(`UPDATE campaign_clock SET revision=revision+1 WHERE campaign=? AND revision=?
      AND NOT EXISTS(SELECT 1 FROM audio_encounters WHERE campaign=? AND status IN ('active','paused'))
      RETURNING hour`).bind(c,revision,c),
    db.prepare(`UPDATE roster SET revision=revision+1,state=json_set(state,'$.pokemon',
        json((SELECT json_group_array(json_set(j.value,
          '$.values.hpCurrent',j.value->>'$.values.hpMax','$.values.hpPercent',100,
          '$.values.statusCondition','Sano','$.values.potionStabilized',json('false')))
          FROM json_each(roster.state,'$.pokemon') j)))
      WHERE campaign=? AND changes()=1 AND trainer IN (SELECT id FROM trainers WHERE campaign=? AND trainerType='PG')
      RETURNING trainer,json_array_length(state,'$.pokemon') n`).bind(c,c)
  ]);
  if(!clock.results.length)fail(409,'CENTER_UNAVAILABLE','Verifica che non ci siano lotte attive o sospese e aggiorna la campagna.');
  notify(['master',...teams.results.map(r=>String(r.trainer))]);
  return {hour:clock.results[0].hour,pokemonCount:teams.results.reduce((total,row)=>total+row.n,0)};
}

export async function collectiveMeal(db:D1Database,m:Member,req:Request,notify:(tags:string[])=>void){
  if(m.role!=='master')fail(403,'MASTER_ONLY');
  if(req.method!=='PUT')fail(405,'METHOD');
  const revision=(await req.json<{expectedRevision:number}>())?.expectedRevision;
  if(!Number.isSafeInteger(revision))fail(400,'INVALID_REVISION');
  const c=m.campaignId;
  const [clock,teams]=await db.batch<{hour:number;trainer:number}>([
    db.prepare(`UPDATE campaign_clock SET revision=revision+1,effects=(
      WITH targets AS (
        SELECT t.id trainer,t.name target_name,NULL pokemon FROM trainers t
        WHERE t.campaign=campaign_clock.campaign AND t.trainerType='PG'
        UNION ALL
        SELECT h.trainer,h.name,h.pokemon FROM holders h JOIN trainers t
        ON t.campaign=h.campaign AND t.id=h.trainer
        WHERE h.campaign=campaign_clock.campaign AND t.trainerType='PG'
      ), meal AS (
        SELECT json_object('id',offset+row_number() OVER (ORDER BY trainer,pokemon),
          'trainer_id',trainer,'pokemon_id',pokemon,'target_name',target_name,
          'item_name','Pasto collettivo del Master','state','active',
          'activate_hour',hour,'expire_hour',hour+8,'effect_json',
          '{"type":"satiety","durationHours":8,"delayHours":0}') value
        FROM targets CROSS JOIN (
          SELECT coalesce(max(value->>'$.id'),0) offset FROM json_each(campaign_clock.effects)
        )
      )
      SELECT json_group_array(json(value)) FROM (
        SELECT value FROM json_each(campaign_clock.effects) UNION ALL SELECT value FROM meal
      )
    ) WHERE campaign=? AND revision=? AND hour IS NOT NULL RETURNING hour`).bind(c,revision),
    db.prepare(`UPDATE roster SET revision=revision+1,state=json_set(state,'$.trainer.hungerPercent',100,'$.pokemon',
      json((SELECT json_group_array(json_set(value,'$.values.hungerPercent',100)) FROM json_each(roster.state,'$.pokemon'))))
      WHERE campaign=? AND changes()=1 AND trainer IN (SELECT id FROM trainers WHERE campaign=? AND trainerType='PG')
      RETURNING trainer`).bind(c,c)
  ]);
  if(!clock.results.length)fail(409,'CLOCK_STALE','Imposta il tempo della campagna oppure ricarica la regia.');
  notify(['master',...teams.results.map(r=>String(r.trainer))]);
  return {hour:clock.results[0].hour};
}

export async function advanceClock(db:D1Database,m:Member,req:Request,notify:(tags:string[])=>void){
  if(m.role!=='master')fail(403,'MASTER_ONLY');
  if(req.method!=='PUT')fail(405,'METHOD');
  const body=await req.json<{day:number;phase:number;expectedRevision:number}>();
  if(!body||!Number.isSafeInteger(body.day)||body.day<0||![0,1,2].includes(body.phase)||
    !Number.isSafeInteger(body.expectedRevision))fail(400,'INVALID_CLOCK');
  const hour=body.day*24+body.phase*8;
  if(!Number.isSafeInteger(hour))fail(400,'INVALID_CLOCK');
  const c=m.campaignId;
  const current=await db.prepare('SELECT hour,effects FROM campaign_clock WHERE campaign=?').bind(c)
    .first<{hour:number|null;effects:string}>();
  // Campaigns created before clocks existed self-heal on the first time write.
  await db.prepare(`INSERT INTO campaign_clock(campaign,hour,revision,rate,effects)
    VALUES (?,NULL,0,11,'[]') ON CONFLICT(campaign) DO NOTHING`).bind(c).run();
  const checkpoints=new Set<number>();
  if(current?.hour!=null&&hour>current.hour){
    const from=current.hour;
    for(const entry of JSON.parse(current.effects)){
      if(entry.state!=='pending'&&entry.state!=='active')continue;
      const effect=JSON.parse(entry.effect_json);
      if(effect.type!=='campaignTrait'||!['baseHp','willMax','vit','ins'].includes(effect.stat))continue;
      for(const event of [entry.state==='pending'?entry.activate_hour:null,entry.expire_hour]){
        const at=Number(event);
        if(Number.isSafeInteger(at)&&at>from&&at<hour)checkpoints.add(at);
      }
    }
  }
  if(checkpoints.size>90)fail(409,'CLOCK_EVENTS_LIMIT','Dividi l’avanzamento in intervalli più brevi.');
  const steps=[...checkpoints].sort((a,b)=>a-b).concat(hour);
  const [changed,...tail]=await db.batch<{hour:number;trainer:number;reason:string}>([
    db.prepare(`UPDATE campaign_clock SET hour=?4,revision=revision+1
      WHERE campaign=?2 AND revision=?3 AND (hour IS NULL OR (?1>hour AND ?1-hour<=8760 AND rate IS NOT NULL))
      AND NOT EXISTS(SELECT 1 FROM audio_encounters WHERE campaign=?2 AND status IN ('active','paused'))
      AND (hour IS NULL OR NOT EXISTS(
        SELECT 1 FROM json_each(effects) e
        WHERE (e.value->>'$.state'='pending' AND CAST(e.value->>'$.activate_hour' AS INTEGER)<=?1
            AND NOT (coalesce(json_extract(e.value->>'$.effect_json','$.type'),'')='campaignTrait'
              AND (coalesce(json_extract(e.value->>'$.effect_json','$.stat'),'') IN ('defense','specialDefense','tough','cool','beauty','cute','clever','str','dex','spe','vit','ins')
                OR json_extract(e.value->>'$.effect_json','$.stat') IN ('baseHp','willMax')
                   AND json_extract(e.value->>'$.effect_json','$.amount')<>0))
            AND (coalesce(json_extract(e.value->>'$.effect_json','$.type'),'') NOT IN ('satiety','restHealing')
              OR NOT EXISTS(SELECT 1 FROM trainers t WHERE t.campaign=?2 AND t.id=CAST(e.value->>'$.trainer_id' AS INTEGER))
              OR (e.value->>'$.pokemon_id' IS NOT NULL AND NOT EXISTS(
                SELECT 1 FROM holders h WHERE h.campaign=?2 AND h.pokemon=CAST(e.value->>'$.pokemon_id' AS INTEGER)))))
           OR (e.value->>'$.state'='active' AND CAST(e.value->>'$.expire_hour' AS INTEGER) BETWEEN hour AND ?1
               AND coalesce(json_extract(e.value->>'$.effect_json','$.type'),'') NOT IN ('satiety','healingBlock','campaignFlag')
               AND NOT (coalesce(json_extract(e.value->>'$.effect_json','$.type'),'')='campaignTrait'
                 AND (coalesce(json_extract(e.value->>'$.effect_json','$.stat'),'') IN ('defense','specialDefense','tough','cool','beauty','cute','clever','str','dex','spe','vit','ins')
                   OR json_extract(e.value->>'$.effect_json','$.stat') IN ('baseHp','willMax')
                     AND json_extract(e.value->>'$.effect_json','$.amount')<>0)))))
      RETURNING hour`).bind(hour,c,body.expectedRevision,steps[0]),
    ...steps.slice(1).map((next,index)=>db.prepare(`UPDATE campaign_clock SET hour=?
      WHERE campaign=? AND revision=? AND hour=? AND changes()=1 RETURNING hour`)
      .bind(next,c,body.expectedRevision+1,steps[index])),
    db.prepare(`SELECT CASE WHEN revision<>?1 THEN 'stale' WHEN hour=?2 THEN 'same'
      WHEN hour>?2 THEN 'back' WHEN ?2-hour>8760 THEN 'range' ELSE 'blocked' END reason
      FROM campaign_clock WHERE campaign=?3`).bind(body.expectedRevision,hour,c),
    db.prepare('SELECT trainer FROM roster WHERE campaign=?').bind(c)
  ]);
  const [reason,trainers]=tail.slice(-2);
  if(!changed.results.length){
    switch(reason.results[0]?.reason){
      case 'same': return {hour};
      case 'back': fail(409,'CLOCK_REWIND','Il tempo della campagna non può arretrare.');
      case 'range': fail(409,'CLOCK_RANGE','Puoi avanzare al massimo di 365 giorni per volta.');
      case 'stale': fail(409,'CLOCK_STALE','Il tempo della campagna è cambiato. Aggiorna la regia.');
      default: fail(409,'CLOCK_BLOCKED','Controlla le lotte aperte, il tasso di scarica e gli effetti programmati. Gli effetti diversi dalla sazietà richiedono ancora la migrazione.');
    }
  }
  notify(['master',...trainers.results.map(row=>String(row.trainer))]);
  return {hour};
}

export async function cancelCampaignEffects(db:D1Database,m:Member,req:Request,notify:(tags:string[])=>void){
  if(m.role!=='master')fail(403,'MASTER_ONLY');
  if(req.method!=='PUT')fail(405,'METHOD');
  const ids=(await req.json<{ids:number[]}>())?.ids;
  if(!Array.isArray(ids)||!ids.length||ids.length>10000||new Set(ids).size!==ids.length||
    ids.some(id=>!Number.isSafeInteger(id)||id<1))fail(400,'INVALID_EFFECTS');
  const [clock,teams]=await db.batch<{hour:number;trainer:number}>([
    db.prepare(`UPDATE campaign_clock SET revision=revision+1,effects=(
      SELECT json_group_array(json(CASE WHEN CAST(e.value->>'$.id' AS INTEGER) IN (SELECT value FROM json_each(?1))
        THEN json_set(e.value,'$.state','cancelled','$.ended_hour',hour) ELSE e.value END))
      FROM json_each(effects) e
    ) WHERE campaign=?2 AND hour IS NOT NULL AND ?3=(
      SELECT count(*) FROM json_each(effects) e
      WHERE CAST(e.value->>'$.id' AS INTEGER) IN (SELECT value FROM json_each(?1))
        AND e.value->>'$.state'='active'
        AND (e.value->>'$.expire_hour' IS NULL OR CAST(e.value->>'$.expire_hour' AS INTEGER)>hour)
        AND json_extract(e.value->>'$.effect_json','$.type')<>'restHealing'
    ) RETURNING hour`).bind(JSON.stringify(ids),m.campaignId,ids.length),
    db.prepare('UPDATE roster SET revision=revision+1 WHERE campaign=? AND changes()=1 RETURNING trainer')
      .bind(m.campaignId)
  ]);
  if(!clock.results.length)fail(409,'EFFECTS_UNAVAILABLE','La selezione è cambiata. Aggiorna gli effetti attivi e riprova.');
  notify(['master',...teams.results.map(row=>String(row.trainer))]);
  return {ids,hour:clock.results[0].hour};
}
