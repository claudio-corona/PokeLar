<?php
declare(strict_types=1);
// Optional additive control migration. No public generic reconciliation.
// The original charged day is immutable; execution authorization is separate.
function pokelar_as_control_ready(PDO $pdo):bool{
    return strtolower((string)pokelar_cam_schema_table($pdo,'as_session_control'))==='innodb';
}
function pokelar_as_control_install(PDO $pdo,bool $approved=false):array{
    if(PHP_SAPI!=='cli'||$pdo->inTransaction()||!$approved)throw new LogicException('R05 explicit offline approval required');
    require_once __DIR__.'/campaign_activity_collaboration.php';
    $applied=pokelar_as_collaboration_install($pdo,true);
    $sql=file_get_contents(__DIR__.'/../../database/migrations/activities/05_control.sql');
    if($sql===false||!preg_match('/^CREATE TABLE IF NOT EXISTS as_session_control \(/D',$sql))throw new RuntimeException('Invalid AS control schema');
    if(!pokelar_cam_schema_table($pdo,'as_session_control')){
        // No guessed permissions or device dependency for old open sessions.
        if($pdo->query("SELECT 1 FROM as_operations WHERE status='started' AND kind IN ('repair','pokemon_training') LIMIT 1")->fetchColumn())
            throw new RuntimeException('Reconcile open AS sessions before control migration');
        $pdo->exec($sql);$applied[]='as_session_control';
    }
    if(!pokelar_as_control_ready($pdo))throw new RuntimeException('Invalid AS control storage');
    $t='as_session_control';
    pokelar_cam_assert_col($pdo,$t,'campaign_id','varchar(32)',false,'utf8mb4_unicode_ci');
    foreach(['operation_id','window_revision','budget_revision'] as $c)pokelar_cam_assert_col($pdo,$t,$c,'bigint unsigned',false);
    foreach(['canonical_day','execution_day'] as $c)pokelar_cam_assert_col($pdo,$t,$c,'int unsigned',false);
    pokelar_cam_assert_col($pdo,$t,'requires_device','tinyint unsigned',false);
    pokelar_cam_schema_index($pdo,$t,'PRIMARY',['campaign_id','operation_id'],true,$applied);
    pokelar_cam_schema_fk($pdo,$t,'fk_as_control_operation',['campaign_id','operation_id','canonical_day'],'as_operations',['campaign_id','id','canonical_day'],$applied);
    $q=$pdo->prepare("SELECT 1 FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND CONSTRAINT_NAME='ck_as_control_device' AND CONSTRAINT_TYPE='CHECK'");
    $q->execute([$t]);if(!$q->fetchColumn())throw new RuntimeException('Missing AS control check');
    return $applied;
}
function pokelar_as_control_row(PDO $pdo,string $scope,string $id):?array{
    if(!pokelar_cam_schema_table($pdo,'as_session_control'))return null;
    if(!pokelar_as_control_ready($pdo))throw new DomainException('Controllo sessioni da riconciliare.',409);
    $q=$pdo->prepare('SELECT * FROM as_session_control WHERE campaign_id=? AND operation_id=? FOR UPDATE');
    $q->execute([$scope,$id]);$r=$q->fetch(PDO::FETCH_ASSOC);
    if(!$r){
        $q=$pdo->prepare("SELECT status FROM as_operations WHERE campaign_id=? AND id=?");
        $q->execute([$scope,$id]);
        if($q->fetchColumn()==='started')throw new DomainException('Autorizzazione sessione mancante.',409);
        return null;
    }
    return $r;
}
function pokelar_as_control_start(PDO $pdo,string $scope,int $tid,string $id,int $day,array $window,array $plan):void{
    if(!pokelar_cam_schema_table($pdo,'as_session_control')){
        // Previous internal test slice only; no live adapter can be mounted
        // until control migration is installed.
        if(array_key_exists('requiresDevice',$plan))throw new DomainException('Controllo sessioni non inizializzato.',503);
        return;
    }
    if(!pokelar_as_control_ready($pdo)||!is_bool($plan['requiresDevice']??null))throw new LogicException('Missing server device policy');
    require_once __DIR__.'/campaign_device.php';
    if($plan['requiresDevice']){
        if(!pokelar_device_ready($pdo))throw new DomainException('Dispositivo non inizializzato.',503);
        pokelar_device_require_power($pdo,$tid,$scope);
    }
    $budget=pokelar_as_budget($pdo,$scope,$tid,$day); // revision AFTER debit
    $pdo->prepare('INSERT INTO as_session_control(campaign_id,operation_id,canonical_day,execution_day,window_revision,budget_revision,requires_device) VALUES(?,?,?,?,?,?,?)')
        ->execute([$scope,$id,$day,$day,$window['revision'],$budget['revision'],(int)$plan['requiresDevice']]);
}
function pokelar_as_control_blocked(PDO $pdo,string $scope,int $tid,array $control):bool{
    if($control['interruption']!==null)return true;
    $day=(int)$control['execution_day'];$root=pokelar_as_root($pdo,$scope);
    if($root['status']!=='active'||pokelar_as_day_from_hour($root['campaign_hour'])!==$day)return true;
    $w=pokelar_as_window($pdo,$scope,$day);$b=pokelar_as_budget($pdo,$scope,$tid,$day);
    if(!$w['enabled']||!$b['enabled']||$w['revision']!==(string)$control['window_revision']||$b['revision']!==(string)$control['budget_revision'])return true;
    if((bool)$control['requires_device']){
        require_once __DIR__.'/campaign_device.php';
        return !pokelar_device_ready($pdo)||!pokelar_device_powered($pdo,$tid,$scope);
    }
    return false;
}
function pokelar_as_control_device_zero(PDO $pdo,string $scope,int $tid):void{
    // Called inside the canonical battery writer. Optional R05 schema absent
    // must not change existing R04. Existing Entity cancellation stays intact.
    if(!pokelar_table_exists($pdo,'as_session_control'))return;
    if(!$pdo->inTransaction())throw new LogicException('AS battery interruption requires transaction');
    if(!function_exists('pokelar_cam_schema_table'))require_once __DIR__.'/campaign_schema.php';
    if(!pokelar_as_control_ready($pdo))throw new DomainException('Controllo sessioni da verificare.',409);
    $pdo->prepare("UPDATE as_session_control c JOIN as_operations o ON o.campaign_id=c.campaign_id AND o.id=c.operation_id SET c.interruption='device_zero' WHERE c.campaign_id=? AND o.trainer_id=? AND o.status='started' AND c.requires_device=1 AND c.interruption IS NULL")
        ->execute([$scope,$tid]);
    // Do not invent a failed roll or release a canonical Entity reservation
    // here. Latch blocks every step, even after charging. Domain-specific
    // cleanup and terminal receipt are handled by trusted Master reconciliation.
}
/** Internal Master boundary. No HTTP route and no arbitrary player cancellation.
 * Domain callback must verify real reason and canonical state; on forced close
 * perform canonical cleanup without awarding anything or rerolling. Resume
 * only reauthorizes unchanged phase. Callback returns true or throws.
 */
function pokelar_as_master_reconcile(PDO $pdo,array $ctx,string $id,string $key,array $command,callable $domain):array{
    $scope=pokelar_as_scope($pdo,$ctx,true);$root=pokelar_as_root($pdo,$scope);
    if($root['status']!=='active'||!pokelar_as_sessions_ready($pdo)||!pokelar_as_control_ready($pdo))
        throw new DomainException('Riconciliazione non disponibile.',403);
    $actor=pokelar_cam_uint($ctx['userId']??null);
    if($actor===null||$actor==='0'||pokelar_cam_uint($id)===null||$id==='0')throw new DomainException('Sessione non valida.',400);
    pokelar_as_request_key($key);
    $action=$command['action']??null;$reason=$command['reason']??null;$note=$command['note']??null;
    if(array_diff(array_keys($command),['action','reason','note','revision'])||
        !is_int($command['revision']??null)||$command['revision']<0||$command['revision']>=2147483647||
        !is_string($note)||trim($note)===''||strlen($note)>2000||
        !in_array($action,['resume','force_close'],true)||
        ($action==='resume'&&$reason!=='window_or_day')||
        ($action==='force_close'&&!in_array($reason,['device_zero','access_revoked','domain_impossible'],true)))
        throw new DomainException('Decisione Master non valida.',400);
    $q=$pdo->prepare("SELECT * FROM as_operations WHERE campaign_id=? AND id=? AND kind IN ('repair','pokemon_training') FOR UPDATE");
    $q->execute([$scope,$id]);$row=$q->fetch(PDO::FETCH_ASSOC);
    if(!$row)throw new DomainException('Sessione non disponibile.',404);
    $hash=pokelar_as_command_hash('master-reconcile:'.$id,$command);
    $old=pokelar_as_session_step_row($pdo,$scope,$id,$actor,$key);
    if($old){
        if(!hash_equals($old['payload_hash'],$hash))throw new DomainException('Richiesta già utilizzata.',409);
        return pokelar_as_session_projection($row,$old);
    }
    $control=pokelar_as_control_row($pdo,$scope,$id);$latest=pokelar_as_session_step_row($pdo,$scope,$id);
    if(!$control||!$latest||$row['status']!=='started'||$latest['status']!=='started'||(int)$latest['step_no']!==$command['revision'])
        throw new DomainException('Sessione terminata o modificata.',409);
    $tid=(int)$row['trainer_id'];$day=pokelar_as_day_from_hour($root['campaign_hour']);
    if($action==='resume'){
        if($control['interruption']!==null||$day===null||!pokelar_as_control_blocked($pdo,$scope,$tid,$control))
            throw new DomainException('Sessione non riprendibile.',409);
        pokelar_as_trainer($pdo,$ctx,$scope,$tid);
        $w=pokelar_as_window($pdo,$scope,$day);$b=pokelar_as_budget($pdo,$scope,$tid,$day);
        if(!$w['enabled']||!$b['enabled'])throw new DomainException('Finestra non disponibile.',403);
        if((bool)$control['requires_device']){
            require_once __DIR__.'/campaign_device.php';
            if(!pokelar_device_ready($pdo))throw new DomainException('Dispositivo non disponibile.',403);
            pokelar_device_require_power($pdo,$tid,$scope);
        }
        pokelar_as_assert_no_battle($pdo,$scope,$tid);
    }elseif($control['interruption']!==null&&$reason!==$control['interruption']){
        throw new DomainException('Causa di interruzione non corrispondente.',409);
    }elseif($reason==='device_zero'&&$control['interruption']!=='device_zero'){
        throw new DomainException('Interruzione batteria non registrata.',409);
    }
    $q=$pdo->prepare("SELECT debit_ut FROM as_participants WHERE campaign_id=? AND operation_id=? AND trainer_id=? AND participation_role='principal' FOR UPDATE");
    $q->execute([$scope,$id,$tid]);$part=$q->fetchColumn();
    if($part===false||(int)$part!==(int)$row['cost_ut'])throw new DomainException('Partecipazione da riconciliare.',409);
    $pdo->exec('SAVEPOINT as_master_reconcile');
    try{
        if($domain($pdo,$ctx,$row,$command)!==true)throw new DomainException('Condizione canonica non confermata.',409);
        $result=json_decode($latest['result_json'],true,512,JSON_THROW_ON_ERROR);
        $status='started';
        if($action==='resume'){
            $pdo->prepare('UPDATE as_session_control SET execution_day=?,window_revision=?,budget_revision=? WHERE campaign_id=? AND operation_id=?')
                ->execute([$day,$w['revision'],$b['revision'],$scope,$id]);
        }else{
            // Existing ledger terminal status; distinguish forced interruption
            // from a failed rules roll in the immutable public receipt.
            $status='failed';$result['forcedClosure']=$reason;
            $pdo->prepare('UPDATE as_session_control SET interruption=? WHERE campaign_id=? AND operation_id=?')->execute([$reason,$scope,$id]);
            $q=$pdo->prepare("UPDATE as_operations SET status='failed',result_json=? WHERE campaign_id=? AND id=? AND status='started'");
            $q->execute([json_encode($result,JSON_THROW_ON_ERROR|JSON_UNESCAPED_UNICODE),$scope,$id]);
            if($q->rowCount()!==1)throw new LogicException('Missing AS terminal operation');
            $q=$pdo->prepare('UPDATE as_participants SET open_trainer_id=NULL WHERE campaign_id=? AND operation_id=? AND trainer_id=?');
            $q->execute([$scope,$id,$tid]);if($q->rowCount()!==1&&$row['kind']!=='pokemon_training')throw new LogicException('Missing AS participant');
        }
        $receipt=pokelar_as_session_append($pdo,$row,$actor,$key,$hash,$command['revision']+1,$status,$result);
        pokelar_cam_admin_audit($pdo,$actor,$scope,'as.reconcile','as_operation',$id,
            ['action'=>$action,'reason'=>$reason,'note'=>$note,'chargedDay'=>(int)$row['canonical_day'],'executionDay'=>$day,'revision'=>$receipt['revision']]);
        $pdo->exec('RELEASE SAVEPOINT as_master_reconcile');return $receipt;
    }catch(Throwable $e){
        if($pdo->inTransaction()){$pdo->exec('ROLLBACK TO SAVEPOINT as_master_reconcile');$pdo->exec('RELEASE SAVEPOINT as_master_reconcile');}
        throw $e;
    }
}
