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
      k.rate battery_drain_rate,k.effects FROM campaigns c JOIN campaign_clock k ON c.id=k.campaign WHERE c.id=?`)
      .bind(c).first<{effects:string}>();
    if(!row)fail(404,'CLOCK_NOT_FOUND');
    const {effects,...campaign}=row;
    const devices=await db.prepare(`SELECT t.id,t.name,b.charge battery_percent FROM batteries b JOIN trainers t
      ON t.campaign=b.campaign AND t.id=b.trainer WHERE b.campaign=? ORDER BY t.name,t.id`).bind(c).all();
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
