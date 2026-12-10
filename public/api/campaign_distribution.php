<?php
declare(strict_types=1);
// Prompt 07 step 1. Preparation only: no player endpoint or live stock writer.
require_once __DIR__.'/campaign_entities.php';
require_once __DIR__.'/distribution_engine/v03/php/LegacyNormalize.php';
use Pokelar\Prototype\DistributionV03\LegacyNormalize;
function pokelar_distribution_ready(PDO $pdo):bool{
    return pokelar_entities_ready($pdo)&&pokelar_table_exists($pdo,'distribution_stations')&&pokelar_table_exists($pdo,'distribution_stock');
}
function pokelar_distribution_install(PDO $pdo,bool $approved=false):array{
    if(PHP_SAPI!=='cli'||$pdo->inTransaction()||!$approved)throw new LogicException('Distribution explicit offline approval required');
    pokelar_entities_install($pdo,true);
    $sql=file_get_contents(__DIR__.'/../../database/migrations/distribution/01_foundation.sql');
    if($sql===false)throw new RuntimeException('Missing distribution schema');
    $applied=[];
    foreach(explode(';',$sql) as $stmt){
        $stmt=trim($stmt);if($stmt==='')continue;
        if(!preg_match('/^CREATE TABLE IF NOT EXISTS (distribution_stations|distribution_stock) \(/D',$stmt,$m))throw new LogicException('Unexpected distribution DDL');
        if(!pokelar_table_exists($pdo,$m[1])){$pdo->exec($stmt);$applied[]=$m[1];}
    }
    foreach(['distribution_stations','distribution_stock'] as $table){
        if(strtolower((string)pokelar_cam_schema_table($pdo,$table))!=='innodb')throw new RuntimeException('Invalid distribution storage');
        pokelar_cam_assert_col($pdo,$table,'campaign_id','varchar(32)',false,'utf8mb4_unicode_ci');
        pokelar_cam_assert_col($pdo,$table,'entity_id','bigint unsigned',false);
        pokelar_cam_assert_col($pdo,$table,'revision','bigint unsigned',false);
    }
    pokelar_cam_schema_index($pdo,'distribution_stations','uq_distribution_legacy_station',['campaign_id','legacy_source'],true,$applied);
    pokelar_cam_schema_index($pdo,'distribution_stock','uq_distribution_origin',['campaign_id','legacy_source','legacy_id'],true,$applied);
    pokelar_cam_schema_index($pdo,'distribution_stock','uq_distribution_item',['campaign_id','entity_id','item_id'],true,$applied);
    pokelar_cam_schema_fk($pdo,'distribution_stations','fk_distribution_station_entity',['campaign_id','entity_id'],'entity_instances',['campaign_id','id'],$applied);
    pokelar_cam_schema_fk($pdo,'distribution_stock','fk_distribution_stock_station',['campaign_id','entity_id'],'distribution_stations',['campaign_id','entity_id'],$applied);
    return $applied;
}
function pokelar_distribution_private(PDO $pdo,array $ctx,bool $write=false):string{
    if(!$pdo->inTransaction()||($ctx['role']??null)!=='master'||($write&&empty($ctx['write']))||!pokelar_distribution_ready($pdo))throw new DomainException('Distribuzione non disponibile.',403);
    return $ctx['campaignId'];
}
function pokelar_distribution_table(string $source):string{
    return match($source){'warehouse'=>'warehouse_items','mensa'=>'mensa_items',default=>throw new DomainException('Origine non valida.',400)};
}
function pokelar_distribution_rows(PDO $pdo,string $sql,array $args):array{
    $q=$pdo->prepare($sql);$q->execute($args);return $q->fetchAll(PDO::FETCH_ASSOC);
}
function pokelar_distribution_legacy_row(array $r,string $source):array{
    foreach(['id','item_id','stock_qty',$source==='warehouse'?'max_limit_per_trainer':'daily_limit',$source==='warehouse'?'is_available':'available'] as $k)
        if($r[$k]!==null)$r[$k]=(int)$r[$k];
    return $r;
}
function pokelar_distribution_fingerprint(array $r):string{
    ksort($r);return hash('sha256',pokelar_entity_json($r));
}
function pokelar_distribution_preflight(PDO $pdo,array $ctx):array{
    $scope=pokelar_distribution_private($pdo,$ctx);$out=[];
    foreach(['warehouse','mensa'] as $source){
        $table=pokelar_distribution_table($source);
        $rows=pokelar_distribution_rows($pdo,"SELECT * FROM $table WHERE campaign_id=? ORDER BY id",[$scope]);
        $mapped=array_column(pokelar_distribution_rows($pdo,'SELECT * FROM distribution_stock WHERE campaign_id=? AND legacy_source=?',[$scope,$source]),null,'legacy_id');
        $counts=[];foreach($rows as $raw)if($raw['item_id']!==null)$counts[$raw['item_id']]=($counts[$raw['item_id']]??0)+1;
        $result=[];
        foreach($rows as $raw){
            $r=pokelar_distribution_legacy_row($raw,$source);$hash=pokelar_distribution_fingerprint($r);$issues=[];
            if($r['item_id']===null)$issues[]='item_reconcile';
            elseif(!pokelar_cam_item_access($pdo,['campaignId'=>$scope],$r['item_id']))$issues[]='catalog_scope';
            if($r['stock_qty']===null)$issues[]='confirm_unlimited';
            elseif($r['stock_qty']<0)$issues[]='stock_reconcile';
            if($r['price']!==null&&trim($r['price'])!=='')$issues[]='confirm_price';
            if($r['item_id']!==null&&($counts[$r['item_id']]??0)>1)$issues[]='duplicate_item';
            $m=$mapped[$r['id']]??null;
            $result[]=['legacy'=>$r,'fingerprint'=>$hash,'issues'=>$issues,'association'=>$m?['id'=>(int)$m['id'],'entityId'=>(int)$m['entity_id'],'stale'=>$m['legacy_fingerprint']!==$hash,'previousFingerprint'=>$m['legacy_fingerprint']]:null];
        }
        $history=$source==='warehouse'?'warehouse_movements':'mensa_transactions';
        $out[$source]=['rows'=>$result,'historyCount'=>(int)pokelar_distribution_rows($pdo,"SELECT COUNT(*) AS n FROM $history WHERE campaign_id=?",[$scope])[0]['n']];
    }return $out;
}
// No invented POI: Master chooses an existing distribution instance. Legacy
// origin remains the sole physical stock until the coordinated writer cutover.
function pokelar_distribution_bind(PDO $pdo,array $ctx,int $id,string $source,int $expectedRevision):array{
    $scope=pokelar_distribution_private($pdo,$ctx,true);pokelar_distribution_table($source);
    $e=pokelar_entity_row($pdo,$scope,'entity_instances',$id);
    if($e['category']!=='distribution'||$e['poi_id']===null)throw new DomainException('Distribuzione non collocata.',409);
    pokelar_entity_revision($e,['expectedRevision'=>$expectedRevision]);
    $old=pokelar_distribution_rows($pdo,'SELECT * FROM distribution_stations WHERE campaign_id=? AND (entity_id=? OR legacy_source=?) FOR UPDATE',[$scope,$id,$source]);
    if($old){
        if(count($old)===1&&(int)$old[0]['entity_id']===$id&&$old[0]['legacy_source']===$source)return ['ok'=>true,'duplicate'=>true];
        throw new DomainException('Origine già associata.',409);
    }
    $pdo->prepare('INSERT INTO distribution_stations(campaign_id,entity_id,legacy_source,operations_json) VALUES(?,?,?,?)')->execute([$scope,$id,$source,pokelar_entity_json(array_fill_keys(['withdraw','deposit','purchase','sell'],'disabled'))]);
    return ['ok'=>true];
}
function pokelar_distribution_associate_row(PDO $pdo,array $ctx,int $stationId,array $b):array{
    $scope=pokelar_distribution_private($pdo,$ctx,true);
    if(array_diff(array_keys($b),['legacyId','fingerprint','itemId','buyPrice','sellPrice','confirmUnlimited','previousFingerprint'])||
       array_diff(['legacyId','fingerprint','itemId','buyPrice','sellPrice','confirmUnlimited'],array_keys($b))||
       !is_int($b['legacyId'])||$b['legacyId']<1||!is_int($b['itemId'])||$b['itemId']<1||!is_string($b['fingerprint'])||!is_bool($b['confirmUnlimited']))
       throw new DomainException('Riconciliazione non valida.',400);
    foreach(['buyPrice','sellPrice'] as $k)if($b[$k]!==null&&(!is_int($b[$k])||$b[$k]<0||$b[$k]>2147483647))throw new DomainException('Prezzo non valido.',400);
    $e=pokelar_entity_row($pdo,$scope,'entity_instances',$stationId);
    if($e['category']!=='distribution'||$e['poi_id']===null)throw new DomainException('Distribuzione non collocata.',409);
    $s=pokelar_distribution_rows($pdo,'SELECT * FROM distribution_stations WHERE campaign_id=? AND entity_id=? FOR UPDATE',[$scope,$stationId])[0]??null;
    if(!$s||$s['legacy_source']===null)throw new DomainException('Origine non associata.',409);
    $source=$s['legacy_source'];$table=pokelar_distribution_table($source);
    $row=pokelar_distribution_rows($pdo,"SELECT * FROM $table WHERE campaign_id=? AND id=? FOR UPDATE",[$scope,$b['legacyId']])[0]??null;
    if(!$row)throw new DomainException('Riga non disponibile.',404);
    $row=pokelar_distribution_legacy_row($row,$source);$hash=pokelar_distribution_fingerprint($row);
    if(!hash_equals($hash,$b['fingerprint']))throw new DomainException('Scorte legacy cambiate: riconcilia nuovamente.',409);
    if($row['stock_qty']===null&&!$b['confirmUnlimited'])throw new DomainException('Conferma scorta illimitata.',409);
    if(!pokelar_cam_item_access($pdo,['campaignId'=>$scope],$b['itemId']))throw new DomainException('Articolo non disponibile.',404);
    try{$n=LegacyNormalize::row($source,$row,$b['itemId'],$b['buyPrice'],$b['sellPrice']);}catch(DomainException $x){throw new DomainException($x->getMessage(),409);}
    $old=pokelar_distribution_rows($pdo,'SELECT * FROM distribution_stock WHERE campaign_id=? AND ((legacy_source=? AND legacy_id=?) OR (entity_id=? AND item_id=?)) FOR UPDATE',[$scope,$source,$b['legacyId'],$stationId,$b['itemId']]);
    if($old){
        $o=$old[0];
        if(count($old)===1&&(int)$o['entity_id']===$stationId&&$o['legacy_source']===$source&&(int)$o['legacy_id']===$b['legacyId']&&(int)$o['item_id']===$b['itemId']&&$o['legacy_fingerprint']===$hash&&($o['buy_price']===null?null:(int)$o['buy_price'])===$b['buyPrice']&&($o['sell_price']===null?null:(int)$o['sell_price'])===$b['sellPrice'])return ['ok'=>true,'id'=>(int)$o['id'],'duplicate'=>true];
        // Explicit re-reconciliation: only same origin, same item and same station.
        if(count($old)===1&&(int)$o['entity_id']===$stationId&&$o['legacy_source']===$source&&(int)$o['legacy_id']===$b['legacyId']&&(int)$o['item_id']===$b['itemId']&&is_string($b['previousFingerprint']??null)&&hash_equals($o['legacy_fingerprint'],$b['previousFingerprint'])){
            $pdo->prepare('UPDATE distribution_stock SET legacy_snapshot_json=?,legacy_fingerprint=?,available=?,buy_price=?,sell_price=?,revision=revision+1 WHERE campaign_id=? AND id=?')->execute([pokelar_entity_json($row),$hash,(int)$n['available'],$n['buyPrice'],$n['sellPrice'],$scope,$o['id']]);
            $pdo->prepare('UPDATE distribution_stations SET revision=revision+1 WHERE campaign_id=? AND entity_id=?')->execute([$scope,$stationId]);
            return ['ok'=>true,'id'=>(int)$o['id']];
        }
        throw new DomainException('Conflitto origine/articolo: riconciliazione esplicita necessaria.',409);
    }
    // Snapshot for audit only; NEVER a second active stock balance.
    $pdo->prepare('INSERT INTO distribution_stock(campaign_id,entity_id,item_id,legacy_source,legacy_id,legacy_snapshot_json,legacy_fingerprint,available,buy_price,sell_price) VALUES(?,?,?,?,?,?,?,?,?,?)')->execute([$scope,$stationId,$n['itemId'],$source,$b['legacyId'],pokelar_entity_json($row),$hash,(int)$n['available'],$n['buyPrice'],$n['sellPrice']]);
    $id=(int)$pdo->lastInsertId();
    $pdo->prepare('UPDATE distribution_stations SET revision=revision+1 WHERE campaign_id=? AND entity_id=?')->execute([$scope,$stationId]);
    return ['ok'=>true,'id'=>$id];
}
