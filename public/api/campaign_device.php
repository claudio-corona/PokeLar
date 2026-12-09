<?php
declare(strict_types=1);
// R04.1: existing trainer, clock and module rows are the only device state.
function pokelar_device_ready(PDO $pdo):bool{
    return pokelar_col_exists($pdo,'trainers','battery_percent')&&pokelar_col_exists($pdo,'campaign_config','battery_drain_rate');
}
function pokelar_device_install(PDO $pdo,bool $offlineApproved=false):array{
    if(PHP_SAPI!=='cli'||$pdo->inTransaction()||!$offlineApproved)throw new LogicException('R04 explicit offline approval required');
    require_once __DIR__.'/location_foundation.php';
    pokelar_locations_assert_cam($pdo);pokelar_locations_assert_foundation($pdo);
    $applied=[];
    pokelar_cam_schema_add($pdo,'trainers','battery_percent','TINYINT UNSIGNED NULL','tinyint unsigned',true,null,$applied);
    pokelar_cam_schema_add($pdo,'campaign_config','battery_drain_rate','TINYINT UNSIGNED NULL DEFAULT 11','tinyint unsigned',true,null,$applied);
    if($pdo->query("SELECT 1 FROM trainers WHERE battery_percent>100 LIMIT 1")->fetchColumn()||
        $pdo->query("SELECT 1 FROM campaign_config WHERE battery_drain_rate NOT BETWEEN 1 AND 100 LIMIT 1")->fetchColumn()||
        $pdo->query("SELECT 1 FROM trainer_modules WHERE module_id='ACCESS' AND level NOT BETWEEN 1 AND 3 LIMIT 1")->fetchColumn())
        throw new RuntimeException('Reconcile invalid existing device state before activation');
    $pdo->beginTransaction();
    try{
        $pdo->exec("UPDATE campaign_config SET battery_drain_rate=11 WHERE battery_drain_rate IS NULL");
        $pdo->exec("UPDATE trainers SET battery_percent=100 WHERE trainer_type='PG' AND battery_percent IS NULL");
        $pdo->exec("INSERT IGNORE INTO module_definitions(module_id,display_name) VALUES('ACCESS','ACCESS')");
        $pdo->exec("INSERT INTO trainer_modules(trainer_id,module_id,is_unlocked,level,equipped_slot)
            SELECT id,'ACCESS',1,1,NULL FROM trainers WHERE trainer_type='PG'
            ON DUPLICATE KEY UPDATE is_unlocked=1,equipped_slot=NULL");
        $pdo->commit();
    }catch(Throwable $e){$pdo->rollBack();throw $e;}
    return $applied;
}
function pokelar_device_initialize_trainer(PDO $pdo,int $tid,?string $scope):void{
    if($scope===null||!pokelar_device_ready($pdo))return;
    if(!$pdo->inTransaction())throw new LogicException('Device initialization requires CAM transaction');
    $pdo->prepare("UPDATE trainers SET battery_percent=COALESCE(battery_percent,100) WHERE id=? AND campaign_id=? AND trainer_type='PG'")->execute([$tid,$scope]);
    $pdo->prepare("INSERT INTO trainer_modules(trainer_id,module_id,is_unlocked,level,equipped_slot)
        SELECT id,'ACCESS',1,1,NULL FROM trainers WHERE id=? AND campaign_id=? AND trainer_type='PG'
        ON DUPLICATE KEY UPDATE is_unlocked=1,equipped_slot=NULL")->execute([$tid,$scope]);
}
function pokelar_device_powered(PDO $pdo,?int $tid,?string $scope):bool{
    if($scope===null||!pokelar_device_ready($pdo))return true;
    if(!$tid)return false;
    $q=$pdo->prepare("SELECT battery_percent FROM trainers WHERE id=? AND campaign_id=? AND trainer_type='PG' AND is_archived=0");
    $q->execute([$tid,$scope]);$v=$q->fetchColumn();
    return $v!==false&&$v!==null&&(int)$v>0&&(int)$v<=100;
}
function pokelar_device_require_power(PDO $pdo,?int $tid,?string $scope):void{
    if(!pokelar_device_powered($pdo,$tid,$scope))throw new DomainException('PokéLar spento o non disponibile.',403);
}
function pokelar_device_access_level(PDO $pdo,int $tid,string $scope):?int{
    if(!pokelar_device_ready($pdo))return null;
    $q=$pdo->prepare("SELECT m.level FROM trainer_modules m JOIN trainers t ON t.id=m.trainer_id WHERE t.id=? AND t.campaign_id=? AND t.trainer_type='PG' AND t.is_archived=0 AND m.module_id='ACCESS' AND m.is_unlocked=1 AND m.equipped_slot IS NULL");
    $q->execute([$tid,$scope]);$v=$q->fetchColumn();return $v!==false&&(int)$v>=1&&(int)$v<=3?(int)$v:null;
}
function pokelar_device_cancel_open(PDO $pdo,string $scope,int $tid):void{
    // Existing synergy attempts have one canonical terminal cancellation.
    if(pokelar_table_exists($pdo,'entity_operations'))$pdo->prepare("UPDATE entity_operations SET status='cancelled',open_key=NULL WHERE campaign_id=? AND trainer_id=? AND status='pending'")->execute([$scope,$tid]);
    if(pokelar_table_exists($pdo,'synergy_operations')){
        $pdo->prepare("UPDATE synergy_operations o JOIN trainers t ON t.id=o.trainer_id SET o.status='cancelled',o.open_key=NULL,o.decision='Batteria esaurita' WHERE t.campaign_id=? AND t.id=? AND o.status IN ('pending','authorized','rolled')")->execute([$scope,$tid]);
    }
    require_once __DIR__.'/campaign_activity_control.php';
    pokelar_as_control_device_zero($pdo,$scope,$tid);
}
function pokelar_device_apply(PDO $pdo,string $scope,array $ids,int $delta):array{
    if(!$pdo->inTransaction())throw new LogicException('Device write requires CAM lock');
    sort($ids,SORT_NUMERIC);$rows=[];
    $q=$pdo->prepare("SELECT id,battery_percent FROM trainers WHERE id=? AND campaign_id=? AND trainer_type='PG' AND is_archived=0 FOR UPDATE");
    foreach($ids as $id){$q->execute([$id,$scope]);$r=$q->fetch(PDO::FETCH_ASSOC);
        if(!$r||$r['battery_percent']===null||(int)$r['battery_percent']>100)throw new DomainException('Dispositivo non disponibile.',409);
        $rows[]=['id'=>(int)$id,'before'=>(int)$r['battery_percent'],'after'=>max(0,min(100,(int)$r['battery_percent']+$delta))];
    }
    $write=$pdo->prepare('UPDATE trainers SET battery_percent=? WHERE id=? AND campaign_id=?');
    foreach($rows as $r){
        $write->execute([$r['after'],$r['id'],$scope]);
        if($r['after']===0)pokelar_device_cancel_open($pdo,$scope,$r['id']);
    }
    return $rows;
}
function pokelar_device_advance(PDO $pdo,string $scope,int $old,int $new):void{
    if(!pokelar_device_ready($pdo)||$new<=$old)return;
    $q=$pdo->prepare('SELECT battery_drain_rate FROM campaign_config WHERE id=? FOR UPDATE');
    $q->execute([$scope]);$rate=(int)$q->fetchColumn();
    if($rate<1||$rate>100)throw new DomainException('Configura la scarica del dispositivo.',409);
    $steps=intdiv($new-$old,8);if($steps<1)return;
    $q=$pdo->prepare("SELECT id FROM trainers WHERE campaign_id=? AND trainer_type='PG' AND is_archived=0 ORDER BY id FOR UPDATE");$q->execute([$scope]);
    pokelar_device_apply($pdo,$scope,array_map('intval',$q->fetchAll(PDO::FETCH_COLUMN)),-min(100,$steps)*$rate);
}
function pokelar_device_master(PDO $pdo,array $ctx,array $body,bool $rate):array{
    if(($ctx['role']??null)!=='master'||empty($ctx['write'])||!$pdo->inTransaction())throw new DomainException('Master richiesto.',403);
    if(!pokelar_device_ready($pdo))throw new DomainException('Dispositivo R04 non inizializzato.',409);
    $scope=$ctx['campaignId'];$actor=$ctx['userId'];
    if($rate){
        $v=$body['rate']??null;
        if(array_diff(array_keys($body),['rate'])||!is_int($v)||$v<1||$v>100)throw new DomainException('Scarica da 1 a 100.',400);
        $pdo->prepare('UPDATE campaign_config SET battery_drain_rate=? WHERE id=?')->execute([$v,$scope]);
        pokelar_cam_admin_audit($pdo,(string)$actor,$scope,'device.rate','campaign',$scope,['rate'=>$v]);
        return ['ok'=>true,'rate'=>$v];
    }
    $ids=$body['trainerIds']??null;$delta=$body['delta']??null;$key=$body['requestKey']??null;
    if(array_diff(array_keys($body),['trainerIds','delta','requestKey'])||!is_array($ids)||!array_is_list($ids)||!count($ids)||count($ids)>1000||
        array_filter($ids,fn($id)=>!is_int($id)||$id<1)||count(array_unique($ids))!==count($ids)||
        !is_int($delta)||$delta===0||$delta<-100||$delta>100||!is_string($key)||!preg_match('/^[A-Za-z0-9_-]{16,128}$/D',$key))
        throw new DomainException('Variazione batteria non valida.',400);
    sort($ids,SORT_NUMERIC);$fingerprint=hash('sha256',json_encode([$ids,$delta],JSON_THROW_ON_ERROR));$receipt=hash('sha256',$key);
    $q=$pdo->prepare("SELECT actor_user_id,details_json FROM operation_logs WHERE campaign_id=? AND scope_kind='campaign' AND action='device.adjust.receipt' AND entity_id=? LIMIT 2 FOR UPDATE");
    $q->execute([$scope,$receipt]);$rows=$q->fetchAll(PDO::FETCH_ASSOC);
    if($rows){
        $r=json_decode($rows[0]['details_json'],true,512,JSON_THROW_ON_ERROR);
        if(count($rows)!==1||(string)$rows[0]['actor_user_id']!==(string)$actor||($r['fingerprint']??null)!==$fingerprint)throw new DomainException('Richiesta già utilizzata.',409);
        return ['ok'=>true,'changes'=>$r['changes'],'duplicate'=>true];
    }
    $changes=pokelar_device_apply($pdo,$scope,$ids,$delta);
    pokelar_cam_admin_audit($pdo,(string)$actor,$scope,'device.adjust.receipt','device',$receipt,['fingerprint'=>$fingerprint,'delta'=>$delta,'changes'=>$changes]);
    return ['ok'=>true,'changes'=>$changes];
}
