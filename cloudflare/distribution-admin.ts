import {fail,hash,membershipSQL,type Member} from './auth.ts';
import {entityId,entityRecord} from './entity-config.ts';
import type {Entity} from './entities.ts';

const operations=['withdraw','deposit','purchase','sell'];
const revision=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0;
const amount=(value:unknown):value is number|null=>value===null||revision(value)&&value<=2147483647;
const masterGuard=`EXISTS(SELECT 1 FROM (${membershipSQL}) WHERE campaignId=? AND account=? AND role='master' AND status='active' AND revision=?)`;
const stale=()=>fail(409,'DISTRIBUTION_CHANGED','Configurazione o scorta modificata. Aggiorna i dati.');

export async function masterDistribution(db:D1Database,m:Member,account:string,req:Request){
  if(m.role!=='master')fail(403,'MASTER_ONLY');
  if(req.method!=='POST')fail(405,'METHOD');
  const body:unknown=await req.json().catch(()=>null);
  if(!entityRecord(body))fail(400,'INVALID_DISTRIBUTION');
  const {action,stationId:id,expectedRevision}=body;
  if(action==='preflight'){
    if(Object.keys(body).length!==1)fail(400,'INVALID_DISTRIBUTION');
    const {results}=await db.prepare(`SELECT s.source,s.history_count,r.record FROM legacy_distribution_sources s
      LEFT JOIN legacy_distribution_rows r USING(campaign,source)
      WHERE s.campaign=? ORDER BY s.source,r.id`).bind(m.campaignId)
      .all<{source:string;history_count:number;record:string|null}>();
    if(!results.length)fail(409,'LEGACY_DISTRIBUTION_NOT_IMPORTED');
    const sources:Record<string,{historyCount:number;rows:unknown[]}>={};
    for(const row of results){
      const source=sources[row.source]??={historyCount:row.history_count,rows:[]};
      if(row.record)source.rows.push(JSON.parse(row.record));
    }
    return {sources};
  }
  if(action==='bind'||action==='associate')fail(501,'LEGACY_DISTRIBUTION_RECONCILIATION_NOT_MIGRATED');
  if(!entityId(id))fail(400,'INVALID_DISTRIBUTION_ID');
  const c=m.campaignId;
  const [record,station]=await Promise.all([
    db.prepare(`SELECT record FROM scene_entity_instances WHERE campaign=? AND entity=? AND record->>'$.category'='distribution'`)
      .bind(c,id).first<string>('record'),
    db.prepare('SELECT * FROM scene_distribution_stations WHERE campaign=? AND entity_id=?')
      .bind(c,id).first<{legacy_source:string|null;revision:number}>()
  ]);
  if(!record)fail(404,'DISTRIBUTION_NOT_AVAILABLE');
  const entity=JSON.parse(record) as Entity;
  if(action==='inspect'){
    const {beforeId}=body;
    if(beforeId!==undefined&&!entityId(beforeId))fail(400,'INVALID_HISTORY_CURSOR');
    const [rows,history,legacy]=await Promise.all([
      db.prepare(`SELECT s.*,i.name item_name FROM scene_distribution_stock s JOIN scene_loot_catalog i ON i.item=s.item_id
        WHERE s.campaign=? AND s.entity_id=? ORDER BY s.id`).bind(c,id).all(),
      db.prepare(`SELECT id,actor_user_id,action,event,created_at FROM scene_distribution_history
        WHERE campaign=? AND entity_id=? AND id<? ORDER BY id DESC LIMIT 101`)
        .bind(c,id,beforeId??Number.MAX_SAFE_INTEGER).all<{id:number;event:string}>(),
      station?.legacy_source?db.prepare(`SELECT record FROM scene_distribution_legacy_history
        WHERE campaign=? AND source=? ORDER BY id DESC LIMIT 100`).bind(c,station.legacy_source).all<{record:string}>():null
    ]);
    const page=history.results.slice(0,100);
    return {station,rows:rows.results,history:page.map(row=>({...row,event:JSON.parse(row.event)})),
      nextBeforeId:history.results.length>100?page.at(-1)!.id:null,
      legacySource:station?.legacy_source??null,legacyHistory:legacy?.results.map(row=>JSON.parse(row.record))??[]};
  }
  if(station?.legacy_source)fail(409,'LEGACY_DISTRIBUTION_READ_ONLY');
  const guard=`${masterGuard} AND EXISTS(SELECT 1 FROM scene_entity_instances WHERE campaign=? AND entity=? AND record=?)`;
  const args=[c,account,m.revision,c,id,record];
  let write:D1PreparedStatement;
  let event:Record<string,unknown>|null=null;
  let requestKey:string|null=null,fingerprint:string|null=null;
  if(action==='policy'){
    const modes=body.operations;
    if(!entityRecord(modes)||Object.keys(modes).length!==operations.length||
      operations.some(op=>!Object.hasOwn(modes,op)||!(modes[op]==='disabled'||modes[op]==='free'||modes[op]==='request'))||
      typeof body.acceptUnlisted!=='boolean'||expectedRevision!==null&&!revision(expectedRevision))
      fail(400,'INVALID_DISTRIBUTION_POLICY');
    if(entity.poi_id===null)fail(409,'DISTRIBUTION_NOT_PLACED');
    if((station?.revision??null)!==expectedRevision)stale();
    const values=[JSON.stringify(modes),Number(body.acceptUnlisted)];
    write=station?db.prepare(`UPDATE scene_distribution_stations SET operations_json=?,accept_unlisted=?,revision=revision+1
      WHERE campaign=? AND entity_id=? AND revision=? AND legacy_source IS NULL AND ${guard}`)
      .bind(...values,c,id,expectedRevision,...args):
      db.prepare(`INSERT INTO scene_distribution_stations(campaign,entity_id,operations_json,accept_unlisted)
        SELECT ?,?,?,? WHERE ${guard} ON CONFLICT(campaign,entity_id) DO NOTHING`).bind(c,id,...values,...args);
  }else{
    if(!station)fail(409,'DISTRIBUTION_POLICY_REQUIRED');
    const stockGuard=`${guard} AND EXISTS(SELECT 1 FROM scene_distribution_stations
      WHERE campaign=? AND entity_id=? AND revision=? AND legacy_source IS NULL)`;
    const stockArgs=[...args,c,id,station.revision];
    const {stock,buyPrice,sellPrice,delivery,available,rowId,itemId}=body;
    if((action==='add_row'||action==='edit_row')&&(!amount(buyPrice)||!amount(sellPrice)||
      delivery!=='bag'&&delivery!=='consume'&&delivery!=='both'))fail(400,'INVALID_DISTRIBUTION_ROW');
    if(action==='add_row'){
      if(entity.poi_id===null)fail(409,'DISTRIBUTION_NOT_PLACED');
      if(!entityId(itemId)||!amount(stock))fail(400,'INVALID_DISTRIBUTION_ROW');
      write=db.prepare(`INSERT INTO scene_distribution_stock(id,campaign,entity_id,item_id,stock_qty,available,buy_price,sell_price,delivery)
        SELECT ?,?,?,?,?,1,?,?,?
        WHERE ${stockGuard} AND EXISTS(SELECT 1 FROM scene_loot_catalog WHERE item=?)
        ON CONFLICT(campaign,entity_id,item_id) DO NOTHING`).bind(crypto.getRandomValues(new Uint32Array(1))[0]+4294967296,c,id,itemId,stock,buyPrice,sellPrice,delivery,...stockArgs,itemId);
    }else{
      if(!entityId(rowId)||!revision(expectedRevision))fail(400,'INVALID_DISTRIBUTION_ROW');
      const where=`WHERE campaign=? AND entity_id=? AND id=? AND revision=? AND legacy_source IS NULL AND ${stockGuard}`;
      const bindings=[c,id,rowId,expectedRevision,...stockArgs];
      if(action==='edit_row'){
        if(typeof available!=='boolean')fail(400,'INVALID_DISTRIBUTION_ROW');
        write=db.prepare(`UPDATE scene_distribution_stock SET available=?,buy_price=?,sell_price=?,delivery=?,revision=revision+1 ${where}`)
          .bind(Number(available),buyPrice,sellPrice,delivery,...bindings);
      }else if(action==='restock'||action==='remove_row'){
        const readReceipt=(key:string)=>db.prepare(`SELECT fingerprint FROM scene_distribution_history
          WHERE campaign=? AND entity_id=? AND actor_user_id=? AND request_key=?`).bind(c,id,account,key).first<string>('fingerprint');
        if(action==='restock'){
          if(!amount(stock)||typeof body.requestKey!=='string'||!/^[A-Za-z0-9_-]{16,64}$/.test(body.requestKey))
            fail(400,'INVALID_DISTRIBUTION_RESTOCK');
          requestKey=body.requestKey;
          fingerprint=await hash(JSON.stringify([rowId,expectedRevision,stock]));
          const existing=await readReceipt(requestKey);
          if(existing){if(existing!==fingerprint)fail(409,'REQUEST_KEY_CONFLICT');return {duplicate:true};}
        }
        const row=await db.prepare(`SELECT item_id,stock_qty,revision FROM scene_distribution_stock
          WHERE campaign=? AND entity_id=? AND id=? AND legacy_source IS NULL`).bind(c,id,rowId)
          .first<{item_id:number;stock_qty:number|null;revision:number}>();
        if(!row||row.revision!==expectedRevision)stale();
        const hour=await db.prepare('SELECT hour FROM campaign_clock WHERE campaign=?').bind(c).first<number>('hour');
        event={operation:action,stationId:id,rowId,itemId:row!.item_id,before:row!.stock_qty,
          after:action==='restock'?stock:null,revision:expectedRevision+1,campaignHour:hour,campaignDay:hour===null?null:Math.floor(hour/24)};
        write=action==='restock'?db.prepare(`UPDATE scene_distribution_stock SET stock_qty=?,revision=revision+1 ${where}
          AND NOT EXISTS(SELECT 1 FROM scene_distribution_history WHERE campaign=? AND entity_id=? AND actor_user_id=? AND request_key=?)`)
          .bind(stock,...bindings,c,id,account,requestKey):db.prepare(`DELETE FROM scene_distribution_stock ${where}
          AND NOT EXISTS(SELECT 1 FROM scene_entity_operations WHERE campaign=? AND entity_id=? AND status='pending'
            AND interaction_type='distribution' AND config_json->>'$.receipt.itemId'=?)`).bind(...bindings,c,id,row!.item_id);
      }else fail(400,'INVALID_DISTRIBUTION_ACTION');
    }
  }
  const writes=[write];
  if(event)writes.push(db.prepare(`INSERT INTO scene_distribution_history
    SELECT ?,coalesce((SELECT max(id) FROM scene_distribution_history WHERE campaign=?),0)+1,?,?,?,?,datetime('now'),?,?
    WHERE changes()=1`).bind(c,c,id,account,'distribution.'+action,JSON.stringify(event),requestKey,fingerprint));
  writes.push(db.prepare('INSERT INTO audit(campaign,account,action) SELECT ?,?,? WHERE changes()=1')
    .bind(c,account,'distribution.'+action+'/'+id));
  const [changed]=await db.batch(writes);
  if(!changed.meta.changes){
    if(requestKey&&fingerprint===await db.prepare(`SELECT fingerprint FROM scene_distribution_history
      WHERE campaign=? AND entity_id=? AND actor_user_id=? AND request_key=?`).bind(c,id,account,requestKey).first<string>('fingerprint'))
      return {duplicate:true};
    stale();
  }
  return {};
}
