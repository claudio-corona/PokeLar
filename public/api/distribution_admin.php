<?php
declare(strict_types=1);
require_once __DIR__.'/campaign_distribution.php';
require_once __DIR__.'/distribution_engine/v02/php/Rules.php';
use Pokelar\Prototype\DistributionV02\Rules;
function pokelar_distribution_stock_admin(PDO $pdo,array $ctx,array $b):array{
    $scope=pokelar_distribution_private($pdo,$ctx,true);$id=pokelar_entity_id($b['stationId']??null);
    if(array_diff(array_keys($b),['action','stationId','rowId','expectedRevision','stock','requestKey'])||!array_key_exists('stock',$b)||!is_int($b['expectedRevision']??null)||$b['expectedRevision']<0||!is_string($b['requestKey']??null)||!preg_match('/^[A-Za-z0-9_-]{16,64}$/D',$b['requestKey']))throw new DomainException('Rifornimento non valido.',400);
    $rowId=pokelar_entity_id($b['rowId']??null);$quantity=$b['stock'];
    if($quantity!==null&&(!is_int($quantity)||$quantity<0||$quantity>Rules::MAX_QTY))throw new DomainException('Scorta non valida.',400);
    $e=pokelar_entity_row($pdo,$scope,'entity_instances',$id);
    if($e['category']!=='distribution')throw new DomainException('Distribuzione non disponibile.',404);
    $s=pokelar_distribution_rows($pdo,'SELECT * FROM distribution_stations WHERE campaign_id=? AND entity_id=? FOR UPDATE',[$scope,$id])[0]??null;
    if(!$s||$s['legacy_source']!==null)throw new DomainException('Migrazione legacy non completata.',409);
    $receipt=hash('sha256',$b['requestKey']);$hash=hash('sha256',pokelar_entity_json([$id,$rowId,$b['expectedRevision'],$quantity]));
    $old=pokelar_distribution_rows($pdo,"SELECT details_json,actor_user_id FROM operation_logs WHERE campaign_id=? AND action='distribution.restock_receipt' AND entity_id=?",[$scope,$receipt]);
    if($old){
        $d=json_decode($old[0]['details_json'],true,512,JSON_THROW_ON_ERROR);
        if(count($old)!==1||$d['hash']!==$hash||(string)$old[0]['actor_user_id']!==(string)$ctx['userId'])throw new DomainException('Ricevuta già utilizzata.',409);
        return ['ok'=>true,'duplicate'=>true,'stock'=>$d['after'],'revision'=>$d['revision']];
    }
    $r=pokelar_distribution_rows($pdo,'SELECT * FROM distribution_stock WHERE campaign_id=? AND entity_id=? AND id=? FOR UPDATE',[$scope,$id,$rowId])[0]??null;
    if(!$r||$r['legacy_source']!==null||!pokelar_cam_item_access($pdo,['campaignId'=>$scope],$r['item_id']))throw new DomainException('Articolo non disponibile.',404);
    if((int)$r['revision']!==$b['expectedRevision'])throw new DomainException('Scorta cambiata: aggiorna prima di rifornire.',409);
    $plan=Rules::restock(['role'=>'master','active'=>true,'userId'=>(int)$ctx['userId']],['id'=>$rowId,'stock'=>$r['stock_qty']===null?null:(int)$r['stock_qty']],$quantity);
    $clock=pokelar_distribution_rows($pdo,'SELECT campaign_hour FROM campaign_config WHERE id=?',[$scope])[0]['campaign_hour'];
    $hour=$clock===null?null:(int)$clock;
    $d=$plan+['stationId'=>$id,'itemId'=>(int)$r['item_id'],'operation'=>'restock','campaignHour'=>$hour,'campaignDay'=>$hour===null?null:intdiv($hour,24),'revision'=>(int)$r['revision']+1,'hash'=>$hash];
    $pdo->prepare('UPDATE distribution_stock SET stock_qty=?,revision=revision+1 WHERE campaign_id=? AND entity_id=? AND id=?')->execute([$quantity,$scope,$id,$rowId]);
    pokelar_cam_admin_audit($pdo,(string)$ctx['userId'],$scope,'distribution.restock','entity',(string)$id,$d);
    pokelar_cam_admin_audit($pdo,(string)$ctx['userId'],$scope,'distribution.restock_receipt','entity_operation',$receipt,$d);
    $pdo->prepare('UPDATE location_runtime SET revision=revision+1 WHERE campaign_id=?')->execute([$scope]);
    return ['ok'=>true,'stock'=>$quantity,'revision'=>$d['revision']];
}
// Called from the existing Entity duplication path, inside its transaction.
// Copy the CURRENT physical balance, policy and prices, never history/grants.
function pokelar_distribution_copy(PDO $pdo,array $ctx,int $source,int $destination):void{
    if(!pokelar_distribution_ready($pdo))return;
    $scope=pokelar_distribution_private($pdo,$ctx,true);
    $s=pokelar_distribution_rows($pdo,'SELECT * FROM distribution_stations WHERE campaign_id=? AND entity_id=? FOR UPDATE',[$scope,$source])[0]??null;
    if(!$s)return;
    if($s['legacy_source']!==null)throw new DomainException('Completa prima la migrazione della struttura.',409);
    $rows=pokelar_distribution_rows($pdo,'SELECT * FROM distribution_stock WHERE campaign_id=? AND entity_id=? ORDER BY id FOR UPDATE',[$scope,$source]);$dto=[];
    foreach($rows as $r){
        if($r['legacy_source']!==null||!pokelar_cam_item_access($pdo,['campaignId'=>$scope],$r['item_id']))throw new DomainException('Scorta da riconciliare.',409);
        $dto[]=['itemId'=>(int)$r['item_id'],'stock'=>$r['stock_qty']===null?null:(int)$r['stock_qty'],'available'=>(bool)$r['available'],'buyPrice'=>$r['buy_price']===null?null:(int)$r['buy_price'],'sellPrice'=>$r['sell_price']===null?null:(int)$r['sell_price'],'deliveries'=>$r['delivery']];
    }
    $copy=Rules::duplicateRows(['role'=>'master','active'=>true,'userId'=>(int)$ctx['userId']],$dto);
    $pdo->prepare('INSERT INTO distribution_stations(campaign_id,entity_id,operations_json,accept_unlisted) VALUES(?,?,?,?)')->execute([$scope,$destination,$s['operations_json'],$s['accept_unlisted']]);
    $q=$pdo->prepare('INSERT INTO distribution_stock(campaign_id,entity_id,item_id,stock_qty,available,buy_price,sell_price,delivery) VALUES(?,?,?,?,?,?,?,?)');
    foreach($copy as $r)$q->execute([$scope,$destination,$r['itemId'],$r['stock'],(int)$r['available'],$r['buyPrice'],$r['sellPrice'],$r['deliveries']]);
    pokelar_cam_admin_audit($pdo,(string)$ctx['userId'],$scope,'distribution.duplicate','entity',(string)$destination,['source'=>$source,'rows'=>count($copy)]);
}
function pokelar_distribution_inspect(PDO $pdo,array $ctx,array $b):array{
    $scope=pokelar_distribution_private($pdo,$ctx);$id=pokelar_entity_id($b['stationId']??null);
    if(array_diff(array_keys($b),['action','stationId','beforeId'])||isset($b['beforeId'])&&(!is_int($b['beforeId'])||$b['beforeId']<1))throw new DomainException('Richiesta non valida.',400);
    $e=pokelar_entity_row($pdo,$scope,'entity_instances',$id);
    if($e['category']!=='distribution')throw new DomainException('Distribuzione non disponibile.',404);
    $s=pokelar_distribution_rows($pdo,'SELECT * FROM distribution_stations WHERE campaign_id=? AND entity_id=?',[$scope,$id])[0]??null;
    $rows=$s?pokelar_distribution_rows($pdo,'SELECT s.*,i.name AS item_name FROM distribution_stock s JOIN items i ON i.id=s.item_id WHERE s.campaign_id=? AND s.entity_id=? ORDER BY s.id',[$scope,$id]):[];
    $rows=array_values(array_filter($rows,fn($r)=>pokelar_cam_item_access($pdo,['campaignId'=>$scope],$r['item_id'])));
    $logs=pokelar_distribution_rows($pdo,"SELECT id,actor_user_id,action,details_json,created_at FROM operation_logs WHERE campaign_id=? AND entity_type='entity' AND entity_id=? AND action IN ('distribution.withdraw','distribution.deposit','distribution.purchase','distribution.sell','distribution.restock','distribution.remove_row') AND id<? ORDER BY id DESC LIMIT 101",[$scope,(string)$id,$b['beforeId']??PHP_INT_MAX]);
    $more=count($logs)>100;if($more)array_pop($logs);
    foreach($logs as &$r){$r['event']=json_decode($r['details_json'],true,512,JSON_THROW_ON_ERROR);unset($r['details_json']);}unset($r);
    // Retain original logs without inventing their narrative day or price.
    // These are legacy campaign-wide station records, not replayed events.
    $legacy=[];
    if($s&&$s['legacy_source']==='warehouse')$legacy=pokelar_distribution_rows($pdo,'SELECT id,warehouse_item_id,item_name,trainer_id,delta_qty,reason,created_at FROM warehouse_movements WHERE campaign_id=? ORDER BY id DESC LIMIT 100',[$scope]);
    if($s&&$s['legacy_source']==='mensa')$legacy=pokelar_distribution_rows($pdo,'SELECT id,mensa_item_id,item_name,trainer_id,quantity,unit_price,total_price,created_at FROM mensa_transactions WHERE campaign_id=? ORDER BY id DESC LIMIT 100',[$scope]);
    return ['ok'=>true,'station'=>$s,'rows'=>$rows,'history'=>$logs,'nextBeforeId'=>$more?(int)end($logs)['id']:null,'legacyHistory'=>$legacy,'legacySource'=>$s['legacy_source']??null];
}

function pokelar_distribution_edit_row(PDO $pdo,array $ctx,array $b):array{
    $scope=pokelar_distribution_private($pdo,$ctx,true);$id=pokelar_entity_id($b['stationId']??null);$row=pokelar_entity_id($b['rowId']??null);
    if(array_diff(array_keys($b),['action','stationId','rowId','expectedRevision','available','buyPrice','sellPrice','delivery'])||array_diff(['expectedRevision','available','buyPrice','sellPrice','delivery'],array_keys($b))||!is_int($b['expectedRevision'])||!is_bool($b['available'])||!in_array($b['delivery'],['bag','consume','both'],true))throw new DomainException('Articolo non valido.',400);
    foreach(['buyPrice','sellPrice'] as $k)if($b[$k]!==null&&(!is_int($b[$k])||$b[$k]<0||$b[$k]>2147483647))throw new DomainException('Prezzo non valido.',400);
    $e=pokelar_entity_row($pdo,$scope,'entity_instances',$id);
    $s=pokelar_distribution_rows($pdo,'SELECT * FROM distribution_stations WHERE campaign_id=? AND entity_id=? FOR UPDATE',[$scope,$id])[0]??null;
    $r=pokelar_distribution_rows($pdo,'SELECT * FROM distribution_stock WHERE campaign_id=? AND entity_id=? AND id=? FOR UPDATE',[$scope,$id,$row])[0]??null;
    if(!$s||!$r||$e['category']!=='distribution'||$s['legacy_source']!==null||$r['legacy_source']!==null||!pokelar_cam_item_access($pdo,['campaignId'=>$scope],$r['item_id']))throw new DomainException('Articolo non disponibile.',404);
    if((int)$r['revision']!==$b['expectedRevision'])throw new DomainException('Articolo cambiato.',409);
    $pdo->prepare('UPDATE distribution_stock SET available=?,buy_price=?,sell_price=?,delivery=?,revision=revision+1 WHERE campaign_id=? AND id=?')->execute([(int)$b['available'],$b['buyPrice'],$b['sellPrice'],$b['delivery'],$scope,$row]);
    pokelar_cam_admin_audit($pdo,(string)$ctx['userId'],$scope,'distribution.edit_row','entity',(string)$id,['rowId'=>$row,'before'=>array_intersect_key($r,array_flip(['available','buy_price','sell_price','delivery'])),'after'=>array_intersect_key($b,array_flip(['available','buyPrice','sellPrice','delivery']))]);
    return ['ok'=>true];
}

/** Remove only this station's stock row, never the canonical item or a PG inventory.
 * Pending requests are not reservations, but must be resolved explicitly first. */
function pokelar_distribution_remove_row(PDO $pdo,array $ctx,array $b):array{
    $scope=pokelar_distribution_private($pdo,$ctx,true);
    if(array_diff(array_keys($b),['action','stationId','rowId','expectedRevision'])||!is_int($b['expectedRevision']??null)||$b['expectedRevision']<0)throw new DomainException('Rimozione non valida.',400);
    $id=pokelar_entity_id($b['stationId']??null);$row=pokelar_entity_id($b['rowId']??null);
    // Same campaign lock as the distribution transaction; serialize against requests.
    pokelar_distribution_rows($pdo,'SELECT id FROM campaign_config WHERE id=? FOR UPDATE',[$scope]);
    $e=pokelar_entity_row($pdo,$scope,'entity_instances',$id);
    $s=pokelar_distribution_rows($pdo,'SELECT * FROM distribution_stations WHERE campaign_id=? AND entity_id=? FOR UPDATE',[$scope,$id])[0]??null;
    $r=pokelar_distribution_rows($pdo,'SELECT * FROM distribution_stock WHERE campaign_id=? AND entity_id=? AND id=? FOR UPDATE',[$scope,$id,$row])[0]??null;
    if(!$s||!$r||$e['category']!=='distribution'||$s['legacy_source']!==null||$r['legacy_source']!==null||!pokelar_cam_item_access($pdo,['campaignId'=>$scope],$r['item_id']))throw new DomainException('Articolo non disponibile.',404);
    if((int)$r['revision']!==$b['expectedRevision'])throw new DomainException('Articolo cambiato: aggiorna prima di rimuovere.',409);
    $pending=pokelar_distribution_rows($pdo,"SELECT config_json FROM entity_operations WHERE campaign_id=? AND entity_id=? AND interaction_type='distribution' AND status='pending' FOR UPDATE",[$scope,$id]);
    foreach($pending as $p){
        $receipt=json_decode($p['config_json'],true,512,JSON_THROW_ON_ERROR)['receipt']??null;
        if(!is_array($receipt)||!array_key_exists('rowId',$receipt)||((string)($receipt['rowId']??'')===(string)$row))
            throw new DomainException('Sono presenti richieste in sospeso per questo articolo. Risolvile prima di rimuoverlo.',409);
    }
    $clock=pokelar_distribution_rows($pdo,'SELECT campaign_hour FROM campaign_config WHERE id=?',[$scope])[0]['campaign_hour'];
    $hour=$clock===null?null:(int)$clock;
    $q=$pdo->prepare('DELETE FROM distribution_stock WHERE campaign_id=? AND entity_id=? AND id=? AND revision=? AND legacy_source IS NULL');
    $q->execute([$scope,$id,$row,$b['expectedRevision']]);
    if($q->rowCount()!==1)throw new DomainException('Articolo cambiato.',409);
    pokelar_cam_admin_audit($pdo,(string)$ctx['userId'],$scope,'distribution.remove_row','entity',(string)$id,[
        'operation'=>'remove_row','stationId'=>$id,'rowId'=>$row,'itemId'=>(int)$r['item_id'],
        'before'=>$r['stock_qty']===null?null:(int)$r['stock_qty'],'after'=>0,
        'buyPrice'=>$r['buy_price'],'sellPrice'=>$r['sell_price'],'delivery'=>$r['delivery'],
        'campaignHour'=>$hour,'campaignDay'=>$hour===null?null:intdiv($hour,24)
    ]);
    $pdo->prepare('UPDATE location_runtime SET revision=revision+1 WHERE campaign_id=?')->execute([$scope]);
    return ['ok'=>true];
}
