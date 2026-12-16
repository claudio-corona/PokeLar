import {fail,type Member} from './auth.ts';

export async function radio(db:D1Database,m:Member,req:Request,path:string,account:string,notify:(tags:string[])=>void){
  const admin=path.startsWith('/admin/');
  if(admin!==(m.role==='master'))fail(403,'ROLE_REQUIRED');
  const campaign=m.campaignId, me=m.trainerId?Number(m.trainerId):null;
  const query=(sql:string,...args:unknown[])=>db.prepare(sql).bind(campaign,...args);
  const write=async(sql:string,...args:unknown[])=>{
    const [result]=await db.batch<Record<string,unknown>>([
      query(sql,...args),
      query('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()>0',account,req.method+' '+path)
    ]);
    if(!result.results.length)fail(404,'COM_NOT_AVAILABLE');
    notify(['master',...result.results.flatMap(row=>[row.sender_trainer_id,row.recipient_trainer_id].filter(Boolean).map(String))]);
    return result.results.map(row=>row.id);
  };
  if(req.method==='GET' && path==='/com/unread'){
    return query(`SELECT count(*) FILTER(WHERE sender_trainer_id IS NULL OR recipient_is_base) base,
      count(*) FILTER(WHERE sender_trainer_id IS NOT NULL AND NOT recipient_is_base) direct
      FROM messages WHERE campaign=? AND recipient_trainer_id=? AND NOT recipient_has_read`,me).first();
  }
  const deletion=/^\/admin\/com\/messages\/([1-9]\d*)$/.exec(path);
  if(req.method==='DELETE' && deletion){
    await write('DELETE FROM messages WHERE campaign=? AND id=? RETURNING id,sender_trainer_id,recipient_trainer_id',deletion[1]);
    return {};
  }
  const body=req.method==='POST'?await req.json<Record<string,unknown>>():{};
  if(req.method==='POST' && path==='/com/messages/read'){
    const ids=body.messageIds;
    if(!Array.isArray(ids)||!ids.length||ids.length>120||ids.some(i=>!Number.isSafeInteger(i)||i<1))fail(400,'INVALID_IDS');
    await write(`WITH allowed AS MATERIALIZED (SELECT id FROM messages WHERE campaign=? AND recipient_trainer_id=?
      AND id IN (SELECT value FROM json_each(?))) UPDATE messages SET recipient_has_read=1
      WHERE id IN (SELECT id FROM allowed) AND (SELECT count(*) FROM allowed)=?
      RETURNING id,sender_trainer_id,recipient_trainer_id`,me,JSON.stringify(ids),new Set(ids).size);
    return {};
  }
  if(!/^\/(admin\/)?com\/messages$/.test(path))fail(404,'ROUTE_NOT_AVAILABLE');
  if(req.method==='GET'){
    const channel=new URL(req.url).searchParams.get('channel')?.trim()||'';
    const {results}=await query(`SELECT m.*,t.name recipient_name FROM messages m LEFT JOIN trainers t
      ON t.campaign=m.campaign AND t.id=m.recipient_trainer_id WHERE m.campaign=?
      AND (?='' OR m.channel=?) AND (? OR m.recipient_trainer_id=? OR
      (m.sender_trainer_id=? AND (m.recipient_trainer_id IS NOT NULL OR m.recipient_is_base)))
      ORDER BY CASE WHEN recipient_trainer_id=? AND NOT recipient_has_read THEN 1 ELSE 0 END DESC,m.id DESC LIMIT 120`,
      channel,channel,+admin,me,me,me).all();
    for(const row of results){
      delete row.campaign;
      if(admin||row.recipient_trainer_id!==me)delete row.recipient_has_read;
    }
    return {messages:results.sort((a,b)=>Number(a.id)-Number(b.id))};
  }
  if(req.method!=='POST')fail(405,'METHOD');
  const base=!admin&&body.recipientIsBase===true;
  const to=admin?body.recipientTrainerIds:base?[null]:[body.recipientTrainerId];
  const message=body.message,channel=body.channel??'COM Diretto';
  if(typeof message!=='string'||!message.trim()||[...message].length>4000||typeof channel!=='string'||!channel.trim()||
     [...channel].length>120||body.radioChannel!=null||!Array.isArray(to)||!to.length||to.length>120||
     (base&&body.recipientTrainerId!=null))fail(400,'INVALID_MESSAGE');
  const id=(v:unknown)=>{
    if(!['number','string'].includes(typeof v)||!Number.isSafeInteger(Number(v))||Number(v)<1)fail(400,'INVALID_TRAINER');
    return Number(v);
  };
  const sender=admin?(body.senderTrainerId==null?null:id(body.senderTrainerId)):me;
  const targets:(number|null)[]=base?[null]:[...new Set(to.map(id))];
  if(!admin&&!base&&targets.includes(me))fail(400,'INVALID_TRAINER');
  const ids=await write(`WITH ctx AS (SELECT ? campaign,? sender), recipients AS (
      SELECT value recipient FROM json_each(?),ctx WHERE value IS NULL OR EXISTS(
      SELECT 1 FROM trainers t WHERE t.id=value AND t.campaign=ctx.campaign AND t.trainerType='PG'))
    INSERT INTO messages(campaign,channel,sender_trainer_id,recipient_trainer_id,recipient_is_base,sender_name,message,recipient_has_read)
    SELECT ctx.campaign,?,sender,recipient,?,coalesce(t.name,'Campo Base'),?,? FROM ctx CROSS JOIN recipients
    LEFT JOIN trainers t ON t.id=sender AND t.campaign=ctx.campaign
    WHERE (sender IS NULL OR t.id IS NOT NULL) AND (SELECT count(*) FROM recipients)=?
    RETURNING id,sender_trainer_id,recipient_trainer_id`,sender,JSON.stringify(targets),channel.trim(),+base,message.trim(),+base,targets.length);
  return {id:ids[0],ids};
}
