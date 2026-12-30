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
    const sources:Record<string,{historyCount:number;rows:Record<string,unknown>[]}>={};
    for(const row of results){
      const source=sources[row.source]??={historyCount:row.history_count,rows:[]};
      if(row.record)source.rows.push(JSON.parse(row.record));
    }
    // Association is live state; frozen import records keep legacy, fingerprint and issues.
    for(const [source,entry] of Object.entries(sources)){
      if(!entry.rows.length)continue;
      const {results:mapped}=await db.prepare(`SELECT id,entity_id,legacy_id,legacy_fingerprint FROM scene_distribution_stock
        WHERE campaign=? AND legacy_source=?`).bind(m.campaignId,source)
        .all<{id:number;entity_id:number;legacy_id:number;legacy_fingerprint:string}>();
      const byOrigin=new Map(mapped.map(row=>[row.legacy_id,row]));
      for(const item of entry.rows){
        const origin=(item.legacy as {id?:unknown}|null)?.id;
        const found=typeof origin==='number'?byOrigin.get(origin):undefined;
        item.association=found?{id:found.id,entityId:found.entity_id,
          stale:found.legacy_fingerprint!==item.fingerprint,previousFingerprint:found.legacy_fingerprint}:null;
      }
    }
    return {sources};
  }
  if(!entityId(id))fail(400,'INVALID_DISTRIBUTION_ID');
  const c=m.campaignId;
  if(action==='bind'){
    const source=body.source;
    if(source!=='warehouse'&&source!=='mensa')fail(400,'DISTRIBUTION_SOURCE_INVALID','Origine non valida.');
    const bound=await db.prepare('SELECT record FROM scene_entity_instances WHERE campaign=? AND entity=?')
      .bind(c,id).first<string>('record');
    if(!bound)fail(404,'DISTRIBUTION_NOT_AVAILABLE','Risorsa non disponibile.');
    const placed=JSON.parse(bound) as Entity;
    if(placed.category!=='distribution'||placed.poi_id===null)fail(409,'DISTRIBUTION_NOT_PLACED','Distribuzione non collocata.');
    if(!revision(expectedRevision)||placed.revision!==expectedRevision)fail(409,'ENTITY_CHANGED','Entità modificata. Aggiorna i dati.');
    const old=await db.prepare('SELECT entity_id,legacy_source FROM scene_distribution_stations WHERE campaign=? AND (entity_id=? OR legacy_source=?)')
      .bind(c,id,source).all<{entity_id:number;legacy_source:string|null}>();
    if(old.results.length===1&&old.results[0].entity_id===id&&old.results[0].legacy_source===source)return {ok:true,duplicate:true};
    if(old.results.length)fail(409,'LEGACY_SOURCE_TAKEN','Origine già associata.');
    const disabled=Object.fromEntries(operations.map(op=>[op,'disabled']));
    const [boundStation]=await db.batch([db.prepare(`INSERT INTO scene_distribution_stations(campaign,entity_id,legacy_source,operations_json,accept_unlisted)
      VALUES(?,?,?,?,0) ON CONFLICT DO NOTHING`)
      .bind(c,id,source,JSON.stringify(disabled))]);
    if(!boundStation.meta.changes)fail(409,'LEGACY_SOURCE_TAKEN','Origine già associata.');
    return {ok:true};
  }
  if(action==='associate'){
    const allowed=['legacyId','fingerprint','itemId','buyPrice','sellPrice','confirmUnlimited','previousFingerprint'];
    const keys=Object.keys(body).filter(key=>key!=='action'&&key!=='stationId');
    const {legacyId,itemId,fingerprint,confirmUnlimited,previousFingerprint,buyPrice,sellPrice}=body;
    if(keys.some(key=>!allowed.includes(key))||
      !['legacyId','fingerprint','itemId','buyPrice','sellPrice','confirmUnlimited'].every(key=>Object.hasOwn(body,key))||
      !revision(legacyId)||legacyId<1||!revision(itemId)||itemId<1||typeof fingerprint!=='string'||typeof confirmUnlimited!=='boolean')
      fail(400,'INVALID_RECONCILIATION','Riconciliazione non valida.');
    if(!amount(buyPrice)||!amount(sellPrice))fail(400,'INVALID_RECONCILIATION_PRICE','Prezzo non valido.');
    const [entityRow,stationRow]=await Promise.all([
      db.prepare('SELECT record FROM scene_entity_instances WHERE campaign=? AND entity=?').bind(c,id).first<string>('record'),
      db.prepare('SELECT legacy_source FROM scene_distribution_stations WHERE campaign=? AND entity_id=?').bind(c,id)
        .first<{legacy_source:string|null}>()
    ]);
    if(!entityRow)fail(404,'DISTRIBUTION_NOT_AVAILABLE','Risorsa non disponibile.');
    const placed=JSON.parse(entityRow) as Entity;
    if(placed.category!=='distribution'||placed.poi_id===null)fail(409,'DISTRIBUTION_NOT_PLACED','Distribuzione non collocata.');
    if(!stationRow||!stationRow.legacy_source)fail(409,'LEGACY_SOURCE_REQUIRED','Origine non associata.');
    const source=stationRow.legacy_source;
    const legacyEntry=await db.prepare('SELECT record FROM legacy_distribution_rows WHERE campaign=? AND source=? AND id=?')
      .bind(c,source,legacyId).first<string>('record');
    if(!legacyEntry)fail(404,'LEGACY_ROW_NOT_FOUND','Riga non disponibile.');
    const frozen=JSON.parse(legacyEntry) as {legacy:Record<string,unknown>;fingerprint:string};
    if(frozen.fingerprint!==fingerprint)fail(409,'LEGACY_STALE','Scorte legacy cambiate: riconcilia nuovamente.');
    // PHP contract order (campaign_distribution.php:105-108): fingerprint, unlimited-stock
    // confirmation, catalog access, then LegacyNormalize technical keys.
    if(frozen.legacy.stock_qty===null&&!confirmUnlimited)fail(409,'CONFIRM_UNLIMITED_STOCK','Conferma scorta illimitata.');
    if(!await db.prepare('SELECT 1 FROM scene_loot_catalog WHERE item=?').bind(itemId).first())
      fail(404,'ITEM_NOT_AVAILABLE','Articolo non disponibile.');
    const rowItem=frozen.legacy.item_id,rowStock=frozen.legacy.stock_qty,availability=frozen.legacy[source==='mensa'?'available':'is_available']??null;
    if(!revision(frozen.legacy.id)||frozen.legacy.id<1||!Object.hasOwn(frozen.legacy,'stock_qty')||!Object.hasOwn(frozen.legacy,'item_id')||
      !Object.hasOwn(frozen.legacy,'price')||!Object.hasOwn(frozen.legacy,source==='mensa'?'daily_limit':'max_limit_per_trainer'))
      fail(409,'LEGACY_RECONCILIATION','incomplete_source');
    if((rowStock===null&&source!=='mensa')||(rowStock!==null&&(!revision(rowStock)||rowStock>2147483647)))
      fail(409,'LEGACY_RECONCILIATION','stock_reconcile');
    if(rowItem!==null&&rowItem!==itemId)fail(409,'LEGACY_RECONCILIATION','item_reconcile');
    if(availability!==0&&availability!==1&&availability!==false&&availability!==true)
      fail(409,'LEGACY_RECONCILIATION','availability_reconcile');
    const conflict=()=>db.prepare(`SELECT id,entity_id,item_id,legacy_source,legacy_id,legacy_fingerprint,buy_price,sell_price FROM scene_distribution_stock
      WHERE campaign=? AND ((legacy_source=? AND legacy_id=?) OR (entity_id=? AND item_id=?))`)
      .bind(c,source,legacyId,id,itemId)
      .all<{id:number;entity_id:number;item_id:number;legacy_source:string|null;legacy_id:number|null;legacy_fingerprint:string|null;buy_price:number|null;sell_price:number|null}>();
    type StockRow={id:number;entity_id:number;item_id:number;legacy_source:string|null;legacy_id:number|null;legacy_fingerprint:string|null;buy_price:number|null;sell_price:number|null};
    const reconciled=(row:StockRow)=>row.entity_id===id&&row.legacy_source===source&&row.legacy_id===legacyId&&row.item_id===itemId&&
      row.legacy_fingerprint===fingerprint&&row.buy_price===buyPrice&&row.sell_price===sellPrice;
    const race=async():Promise<{ok:true;id:number;duplicate:true}>=>{
      const again=(await conflict()).results;
      if(again.length===1&&reconciled(again[0]))return {ok:true,id:again[0].id,duplicate:true};
      fail(409,'RECONCILIATION_CONFLICT','Conflitto origine/articolo: riconciliazione esplicita necessaria.');
    };
    const old=(await conflict()).results;
    if(old.length){
      const found=old[0];
      const sameOrigin=old.length===1&&found.entity_id===id&&found.legacy_source===source&&found.legacy_id===legacyId&&found.item_id===itemId;
      if(sameOrigin&&found.legacy_fingerprint===fingerprint&&found.buy_price===buyPrice&&found.sell_price===sellPrice)
        return {ok:true,id:found.id,duplicate:true};
      if(sameOrigin&&typeof previousFingerprint==='string'&&previousFingerprint===found.legacy_fingerprint){
        // Explicit re-reconciliation: refresh snapshot and fingerprint, station revision bumps once.
        const [updated]=await db.batch([
          db.prepare(`UPDATE scene_distribution_stock SET legacy_snapshot_json=?,legacy_fingerprint=?,available=?,buy_price=?,sell_price=?,revision=revision+1
            WHERE campaign=? AND id=? AND legacy_fingerprint=?`)
            .bind(JSON.stringify(frozen.legacy),fingerprint,Number(availability===true||availability===1),buyPrice,sellPrice,c,found.id,previousFingerprint),
          db.prepare('UPDATE scene_distribution_stations SET revision=revision+1 WHERE campaign=? AND entity_id=? AND changes()=1').bind(c,id)
        ]);
        if(!updated.meta.changes)return await race();
        return {ok:true,id:found.id};
      }
      fail(409,'RECONCILIATION_CONFLICT','Conflitto origine/articolo: riconciliazione esplicita necessaria.');
    }
    const rowId=crypto.getRandomValues(new Uint32Array(1))[0]+4294967296;
    const [inserted]=await db.batch([
      db.prepare(`INSERT INTO scene_distribution_stock(id,campaign,entity_id,item_id,legacy_source,legacy_id,legacy_snapshot_json,legacy_fingerprint,available,buy_price,sell_price,delivery)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,'bag') ON CONFLICT DO NOTHING`)
        .bind(rowId,c,id,itemId,source,legacyId,JSON.stringify(frozen.legacy),fingerprint,Number(availability===true||availability===1),buyPrice,sellPrice),
      db.prepare('UPDATE scene_distribution_stations SET revision=revision+1 WHERE campaign=? AND entity_id=? AND changes()=1').bind(c,id)
    ]);
    if(!inserted.meta.changes)return await race();
    return {ok:true,id:rowId};
  }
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
  if(station?.legacy_source)fail(409,'LEGACY_DISTRIBUTION_READ_ONLY','Migrazione legacy non completata.');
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
